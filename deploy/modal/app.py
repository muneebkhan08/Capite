"""Deploy with modal deploy deploy/modal/app.py from the repository root."""

import os
from pathlib import Path

import modal

app = modal.App("capite-media")
backend_dir = Path(__file__).resolve().parents[2] / "backend"
gpu = os.environ.get("CAPITE_MODAL_GPU")
dockerfile = "Dockerfile.worker.gpu" if gpu else "Dockerfile.worker"
image = modal.Image.from_dockerfile(backend_dir / dockerfile, context_dir=backend_dir)
worker_settings = modal.Secret.from_name("capite-media-runtime")


@app.function(image=image, secrets=[worker_settings], timeout=1860, retries=0, gpu=gpu)
def process(execution: dict):
    import subprocess
    import json

    # Run as the image's dedicated worker UID regardless of the Modal runtime user.
    options = {"user": 10001, "group": 10001, "extra_groups": []} if os.getuid() == 0 else {}
    subprocess.run(
        ["python", "-m", "media_worker.entrypoints", "batch"],
        cwd="/app", env={**os.environ, "HOME": "/home/worker", "MEDIA_EXECUTION": json.dumps(execution)},
        check=True, timeout=1830, **options,
    )


@app.function(image=modal.Image.debian_slim().pip_install("fastapi"))
@modal.fastapi_endpoint(method="POST", requires_proxy_auth=True)
def execute(execution: dict):
    from uuid import UUID

    if set(execution) != {"attemptId", "token"} or not isinstance(execution["token"], str):
        raise ValueError("Invalid execution envelope")
    UUID(execution["attemptId"])
    if not 32 <= len(execution["token"]) <= 4096:
        raise ValueError("Invalid execution token")
    return {"id": process.spawn(execution).object_id}
