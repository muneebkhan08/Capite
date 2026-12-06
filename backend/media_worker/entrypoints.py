"""Batch, internal HTTP and self-hosted RabbitMQ execution entry points."""

import hmac
import os
import sys
from threading import Lock

from pydantic import ValidationError

from .contracts import Execution
from .executor import execute

active = Lock()


def batch():
    if os.environ.get("WORKER_MODE") == "http":
        timeout = str(int(os.environ.get("JOB_MAX_SECONDS", "1800")) + 60)
        os.execvp("gunicorn", [
            "gunicorn", "--bind", "0.0.0.0:8080", "--workers", "1", "--threads", "2",
            "--timeout", timeout, "media_worker.entrypoints:http",
        ])
    execute(Execution.model_validate_json(os.environ["MEDIA_EXECUTION"]))


def http(environ, start_response):
    def respond(status):
        start_response(status, [("Content-Type", "application/json")])
        return [b"{}"]

    if environ["PATH_INFO"] == "/health" and environ["REQUEST_METHOD"] == "GET":
        return respond("200 OK")
    if environ["PATH_INFO"] != "/internal/execute" or environ["REQUEST_METHOD"] != "POST":
        return respond("404 Not Found")
    secret = os.environ.get("WORKER_INTERNAL_TOKEN")
    expected = f"Bearer {secret}"
    supplied = environ.get("HTTP_AUTHORIZATION", "")
    if not secret or not hmac.compare_digest(supplied.encode(), expected.encode()):
        return respond("401 Unauthorized")
    try:
        length = int(environ.get("CONTENT_LENGTH", "0"))
        if not 0 < length <= 8192:
            return respond("413 Content Too Large")
        execution = Execution.model_validate_json(environ["wsgi.input"].read(length))
    except (ValueError, ValidationError):
        return respond("400 Bad Request")
    if not active.acquire(blocking=False):
        return respond("409 Conflict")
    try:
        execute(execution)
    finally:
        active.release()
    return respond("200 OK")


def consume():
    import pika
    from concurrent.futures import ThreadPoolExecutor

    connection = pika.BlockingConnection(pika.URLParameters(os.environ["AMQP_URL"]))
    channel = connection.channel()
    queue = os.environ.get("WORKER_QUEUE", "media.selfhosted")
    channel.queue_declare(queue=queue, passive=True)
    channel.basic_qos(prefetch_count=1)

    with ThreadPoolExecutor(max_workers=1) as pool:
        def receive(ch, method, properties, body):
            tag = method.delivery_tag
            try:
                execution = Execution.model_validate_json(body)
            except ValidationError:
                ch.basic_nack(tag, requeue=False)
                return

            def finish(future):
                def acknowledge():
                    if ch.is_open:
                        if future.exception() is None:
                            ch.basic_ack(tag)
                        else:
                            ch.basic_nack(tag, requeue=False)
                connection.add_callback_threadsafe(acknowledge)

            pool.submit(execute, execution).add_done_callback(finish)

        channel.basic_consume(queue, receive, auto_ack=False)
        channel.start_consuming()


if __name__ == "__main__":
    commands = {"batch": batch, "consume": consume}
    if len(sys.argv) != 2 or sys.argv[1] not in commands:
        sys.exit("Usage: python -m media_worker.entrypoints {batch|consume}")
    commands[sys.argv[1]]()
