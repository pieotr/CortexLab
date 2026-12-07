"""Background jobs polled by the UI (builds, downloads, self-tests)."""

from __future__ import annotations

import concurrent.futures as cf
import os
import threading
import time
import traceback
import uuid
from collections.abc import Callable

_LOG_KEEP = 400
_LOG_SEND = 60

#: Shared pool for compiler invocations.
POOL = cf.ThreadPoolExecutor(max_workers=max(2, os.cpu_count() or 4))


class Job:
    """State of one background task. ``total``/``done`` drive the progress bar."""

    def __init__(self, kind: str):
        self.id = uuid.uuid4().hex[:12]
        self.kind = kind
        self.state = "running"
        self.total = 0
        self.done = 0
        self.log: list[str] = []
        self.result = None
        self.error: str | None = None
        self.files: dict[str, str] = {}
        self.t0 = time.time()
        self.cancel = False
        self._lock = threading.Lock()

    def add_file(self, path, name: str) -> str:
        """Publish a file under ``/api/files/<job>/<name>``."""
        self.files[name] = str(path)
        return name

    def add_log(self, line: str) -> None:
        with self._lock:
            self.log.append(line)
            del self.log[:-_LOG_KEEP]

    def to_json(self) -> dict:
        with self._lock:
            return {
                "id": self.id,
                "kind": self.kind,
                "state": self.state,
                "total": self.total,
                "done": self.done,
                "log": self.log[-_LOG_SEND:],
                "result": self.result if self.state != "running" else None,
                "error": self.error,
                "elapsed": round(time.time() - self.t0, 1),
            }


JOBS: dict[str, Job] = {}


def start(kind: str, fn: Callable[..., object], *args) -> Job:
    """Run ``fn(job, *args)`` in a thread and register the job."""
    job = Job(kind)
    JOBS[job.id] = job

    def runner():
        try:
            job.result = fn(job, *args)
            job.state = "done"
        except Exception as exc:  # reported to the UI, never raised
            job.error = str(exc)
            job.add_log(traceback.format_exc())
            job.state = "error"

    threading.Thread(target=runner, daemon=True).start()
    return job
