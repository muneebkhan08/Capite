"""Execution lifecycle and bounded transfers shared by all deployment adapters."""

import json
import logging
import os
import subprocess
import tempfile
import time
from pathlib import Path
from threading import Event, Thread, Timer
from urllib.parse import urlsplit

import requests

from .contracts import Execution, Manifest
from .processors import PROCESSORS

logger = logging.getLogger(__name__)
ARTIFACT_TYPES = {
    ".json": "application/json",
    ".mp4": "video/mp4",
    ".jpg": "image/jpeg",
    ".vtt": "text/vtt; charset=utf-8",
}


class LeaseLost(Exception):
    pass


class ControlPlane:
    def __init__(self, execution):
        self.execution = execution
        self.base = os.environ["CONTROL_PLANE_URL"].rstrip("/")
        parsed = urlsplit(self.base)
        if parsed.scheme != "https" and os.environ.get("ALLOW_INSECURE_CONTROL_PLANE") != "1":
            raise ValueError("The control plane must use HTTPS")
        self.headers = {"Authorization": f"Bearer {execution.token}"}

    def post(self, action, payload=None):
        response = requests.post(
            f"{self.base}/internal/attempts/{self.execution.attemptId}/{action}",
            headers=self.headers, json=payload or {}, timeout=(5, 15), allow_redirects=False,
        )
        if response.status_code in (404, 409, 410):
            raise LeaseLost()
        if not 200 <= response.status_code < 300:
            raise RuntimeError("Control plane rejected request")
        return response.json()


def storage_url(url):
    parsed = urlsplit(url)
    if (parsed.scheme != "https" or parsed.netloc != os.environ["ARTIFACT_HOST"]
            or parsed.fragment or parsed.username or not parsed.query):
        raise ValueError("Invalid artifact endpoint")
    return url


def require_success(response):
    if not 200 <= response.status_code < 300:
        raise RuntimeError("Artifact transfer failed")


class Job:
    def __init__(self, manifest, control, directory):
        self.manifest = manifest
        self.control = control
        self.directory = directory
        self.inputs = {}
        self.artifacts = {}
        self.stop = Event()
        self.lost = Event()
        self.max_duration = int(os.environ.get("MEDIA_MAX_SECONDS", "1800"))
        self.max_disk = int(os.environ.get("MEDIA_MAX_DISK_BYTES", str(2 * 1024**3)))
        self.max_input = int(os.environ.get("MEDIA_MAX_FILE_BYTES", str(500 * 1024**2)))
        self.deadline = time.monotonic() + int(os.environ.get("JOB_MAX_SECONDS", "1800"))
        self.last_progress = 0
        self.last_update = 0.0

    def heartbeat(self):
        while not self.stop.wait(10):
            try:
                result = self.control.post("heartbeat", {"fence": self.manifest.fence})
                if result.get("cancelled"):
                    self.lost.set()
                    return
            except Exception:
                self.lost.set()
                return

    def check(self):
        if self.lost.is_set():
            raise LeaseLost()
        if time.monotonic() >= self.deadline:
            raise TimeoutError("Job exceeded its processing deadline")
        if sum(path.stat().st_size for path in self.directory.iterdir()) > self.max_disk:
            raise ValueError("Job exceeded its workspace allowance")

    def progress(self, percent):
        self.check()
        now = time.monotonic()
        if percent > self.last_progress and (percent >= 85 or now - self.last_update >= 5):
            self.control.post("progress", {"fence": self.manifest.fence, "progress": percent})
            self.last_progress = percent
            self.last_update = now

    def command(self, arguments):
        self.check()
        with tempfile.TemporaryFile() as output:
            with subprocess.Popen(
                arguments, cwd=self.directory, stdin=subprocess.DEVNULL,
                stdout=output, stderr=subprocess.DEVNULL,
            ) as process:
                try:
                    while process.poll() is None:
                        self.check()
                        time.sleep(0.1)
                finally:
                    if process.poll() is None:
                        process.kill()
                        process.wait()
                if process.returncode:
                    raise RuntimeError(f"{arguments[0]} failed")
                output.seek(0)
                return output.read(1024 * 1024)

    def download(self, name, url):
        path = self.directory / name
        maximum = self.max_input if name == "media" else min(self.max_input, 20 * 1024**2)
        with requests.get(storage_url(url), stream=True, timeout=(5, 30), allow_redirects=False) as response:
            require_success(response)
            size = 0
            with path.open("xb") as handle:
                for chunk in response.iter_content(1024 * 1024):
                    self.check()
                    size += len(chunk)
                    if size > maximum:
                        raise ValueError("Input exceeded its byte allowance")
                    handle.write(chunk)
        self.inputs[name] = path

    def output(self, name):
        if name not in self.manifest.outputs:
            raise ValueError("Unexpected output")
        path = self.directory / name
        self.artifacts[name] = path
        return path

    def write_json(self, name, value):
        self.output(name).write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")

    def publish(self):
        if self.artifacts.keys() != self.manifest.outputs.keys():
            raise ValueError("Processor output did not match its manifest")
        sizes = {}
        for name, path in self.artifacts.items():
            self.check()
            size = path.stat().st_size
            with path.open("rb") as handle:
                def chunks():
                    while chunk := handle.read(1024 * 1024):
                        self.check()
                        yield chunk

                with requests.put(
                    storage_url(self.manifest.outputs[name]), data=_SizedBody(chunks(), size),
                    headers={
                        "If-None-Match": "*",
                        "Content-Type": ARTIFACT_TYPES.get(path.suffix, "text/plain; charset=utf-8"),
                    },
                    timeout=(5, 30), allow_redirects=False,
                ) as response:
                    require_success(response)
            sizes[name] = size
        return sizes


class _SizedBody:
    def __init__(self, chunks, size):
        self.chunks = chunks
        self.size = size

    def __len__(self):
        return self.size

    def __iter__(self):
        return self.chunks


def execute(execution: Execution):
    control = ControlPlane(execution)
    try:
        manifest = Manifest.model_validate(control.post("claim"))
    except LeaseLost:
        return
    if manifest.attemptId != execution.attemptId:
        raise ValueError("Attempt mismatch")

    with tempfile.TemporaryDirectory(prefix="capite-") as directory:
        job = Job(manifest, control, Path(directory))
        heartbeat = Thread(target=job.heartbeat, daemon=True)
        heartbeat.start()
        # Each adapter permits one active job per process. Crash the process if a
        # native model call fails to return after the cooperative deadline.
        shutdown = Timer(max(1, job.deadline - time.monotonic()) + 20, os._exit, args=(124,))
        shutdown.daemon = True
        shutdown.start()
        try:
            for name, url in manifest.inputs.items():
                job.download(name, url)
            job.progress(15)
            PROCESSORS[manifest.kind](job)
            job.progress(85)
            sizes = job.publish()
            job.check()
            control.post("complete", {"fence": manifest.fence, "sizes": sizes})
        except LeaseLost:
            logger.info("Execution lease ended for attempt %s", execution.attemptId)
        except Exception as error:
            # Transfer exceptions can contain signed URLs. Log only the class.
            logger.warning("Attempt %s failed (%s)", execution.attemptId, type(error).__name__)
            if not job.lost.is_set():
                try:
                    control.post("fail", {
                        "fence": manifest.fence,
                        "code": "PROCESSING_TIMEOUT" if isinstance(error, TimeoutError) else "PROCESSING_FAILED",
                    })
                except LeaseLost:
                    pass
        finally:
            job.stop.set()
            heartbeat.join(timeout=16)
            shutdown.cancel()
