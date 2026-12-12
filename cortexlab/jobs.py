"""Background jobs polled by the UI (builds, downloads, self-tests)."""

from __future__ import annotations

import concurrent.futures as cf
import errno
import os
import shutil
import threading
import time
import traceback
import uuid
from collections.abc import Callable
from pathlib import Path

from . import paths
from .paths import IS_WIN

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
        #: Folder under ``WORK_DIR/jobs`` used by the job besides its own (accuracy session); prune leaves it alone.
        self.folder: str | None = None
        self._lock = threading.Lock()

    def advance(self, n: int = 1) -> None:
        """``done += n`` from any thread (a plain ``+=`` from several pool threads can lose steps)."""
        with self._lock:
            self.done += n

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


def error_text(exc: BaseException) -> str:
    """Message for the UI: file system errors in Polish, with what to do (else ``str(exc)``)."""
    if not isinstance(exc, OSError) or isinstance(exc, (ConnectionError, TimeoutError)):
        return str(exc)
    name = exc.filename or ""
    where = f" ({name})" if name else ""
    work = f"folder roboczy {paths.WORK_DIR}; inny ustawisz zmienną CORTEXLAB_WORK"
    code = exc.errno
    if code in (errno.ENOSPC, getattr(errno, "EDQUOT", -1)) or getattr(exc, "winerror", None) == 112:
        return f"Brak miejsca na dysku{where}. Zwolnij miejsce i spróbuj jeszcze raz ({work})."
    if code == errno.EROFS:
        return f"Dysk jest tylko do odczytu{where}. Uruchom CortexLab z folderu z prawem zapisu ({work})."
    if isinstance(exc, PermissionError):
        hint = " albo plik jest otwarty w innym programie (np. antywirus)" if IS_WIN else ""
        return f"Brak uprawnień do zapisu lub odczytu{where}{hint}. Sprawdź prawa dostępu ({work})."
    if code == errno.ENAMETOOLONG or (getattr(exc, "winerror", None) in (3, 206) and len(str(name)) > 240):
        return (
            f"Ścieżka jest za długa{where}. Przenieś CortexLab do krótszej ścieżki (np. C:\\CortexLab) "
            "albo ustaw CORTEXLAB_WORK na krótki folder."
        )
    if isinstance(exc, FileNotFoundError):
        return f"Nie ma takiego pliku ani folderu{where}."
    if isinstance(exc, NotADirectoryError):
        return f"To nie jest folder{where}."
    if isinstance(exc, IsADirectoryError):
        return f"To jest folder, a nie plik{where}."
    return str(exc)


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
            job.error = error_text(exc)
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
        busy = {j.folder for j in list(JOBS.values()) if j.state == "running" and j.folder}
        root = paths.WORK_DIR / "jobs"
        try:
            folders = list(root.iterdir())
        except OSError:
            return removed
        for folder in folders:
            if folder.name in JOBS or folder.name in busy or not folder.is_dir():
                continue
            if folder.name in removed or now - _newest_mtime(folder) > _KEEP_SECONDS:
                shutil.rmtree(folder, ignore_errors=True)
                if folder.name not in removed:
                    removed.append(folder.name)
    return removed
