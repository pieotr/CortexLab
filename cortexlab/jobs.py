"""Background jobs polled by the UI (builds, downloads, self-tests)."""

from __future__ import annotations

import concurrent.futures as cf
import os
import shutil
import threading
import time
import traceback
import uuid
from collections.abc import Callable
from pathlib import Path

from . import paths

_LOG_KEEP = 400
_LOG_SEND = 60
#: Finished jobs (and their folders under ``WORK_DIR/jobs``) are kept for an hour, at most the 20 newest ones.
#: The UI downloads the ELF files as soon as a job ends, so older ones are not needed. Folders of earlier runs
#: of the helper (not in ``JOBS``) go when nothing in them changed for an hour: a running build writes files
#: far more often (every compiler call has a 600 s timeout), so a second copy of CortexLab sharing the work
#: folder never loses a running job.
_KEEP_SECONDS = 3600
_KEEP_NEWEST = 20
_PRUNE_EVERY = 60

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
        self.t1: float | None = None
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
_prune_lock = threading.Lock()
_last_prune = [0.0]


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
        job.t1 = time.time()

    if time.time() - _last_prune[0] > _PRUNE_EVERY:
        _last_prune[0] = time.time()
        threading.Thread(target=prune, daemon=True).start()
    threading.Thread(target=runner, daemon=True).start()
    return job


def _newest_mtime(folder: Path) -> float:
    newest = 0.0
    for dirpath, _dirs, files in os.walk(folder):
        for name in [dirpath, *(os.path.join(dirpath, f) for f in files)]:
            try:
                newest = max(newest, os.lstat(name).st_mtime)
            except OSError:
                pass
    return newest


def prune(now: float | None = None) -> list[str]:
    """Forget old finished jobs and delete their folders under ``WORK_DIR/jobs``; return the removed job ids.

    Running jobs are never touched. Called at startup and, at most once a minute, when a job starts.
    """
    now = time.time() if now is None else now
    removed: list[str] = []
    with _prune_lock:
        finished = sorted(
            (j for j in list(JOBS.values()) if j.state != "running"), key=lambda j: j.t1 or j.t0, reverse=True
        )
        for i, job in enumerate(finished):
            if i >= _KEEP_NEWEST or now - (job.t1 or job.t0) > _KEEP_SECONDS:
                JOBS.pop(job.id, None)
                removed.append(job.id)
        root = paths.WORK_DIR / "jobs"
        try:
            folders = list(root.iterdir())
        except OSError:
            return removed
        for folder in folders:
            if folder.name in JOBS or not folder.is_dir():
                continue
            if folder.name in removed or now - _newest_mtime(folder) > _KEEP_SECONDS:
                shutil.rmtree(folder, ignore_errors=True)
                if folder.name not in removed:
                    removed.append(folder.name)
    return removed
