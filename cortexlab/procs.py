"""Process execution and command-line helpers."""

from __future__ import annotations

import atexit
import errno
import hashlib
import os
import re
import shlex
import signal
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Iterable, Sequence

from .paths import IS_WIN

_CREATE_NO_WINDOW = 0x08000000
_CREATE_NEW_PROCESS_GROUP = 0x00000200
#: The compiler driver and its children (cc1, as, lto1, ld) form one process group, so a timeout stops all of them.
_POPEN_GROUP: dict = (
    {"creationflags": _CREATE_NO_WINDOW | _CREATE_NEW_PROCESS_GROUP} if IS_WIN else {"start_new_session": True}
)


#: Running process groups. Compilers start in their own session (see ``_POPEN_GROUP``), so Ctrl+C in the terminal
#: does not reach them: ``stop_all`` kills them when the helper quits.
_LIVE: set[subprocess.Popen] = set()
_LIVE_LOCK = threading.Lock()
_STOPPING = threading.Event()
#: Exit code of a program not started or killed because the helper is quitting (like a shell after SIGINT).
STOPPED = 130


def stop_all() -> None:
    """Kill every running process tree and start no new one: the helper is quitting.

    Builds run in the job pool, whose threads Python waits for on exit; without this a Ctrl+C would wait for
    every queued compiler call to finish.
    """
    _STOPPING.set()
    with _LIVE_LOCK:
        live = list(_LIVE)
    for proc in live:
        _kill_tree(proc)


atexit.register(stop_all)


#: How often a running program is checked against ``run(stop=…)``.
_STOP_POLL = 0.2


def run(
    cmd: Sequence[str], cwd=None, timeout: float = 600, env=None, stop: Callable[[], bool] | None = None
) -> tuple[int, str, float]:
    """Run ``cmd`` and return ``(exit code, stdout + stderr, seconds)``.

    Programs (or working folders) that do not exist return exit code 127, programs that cannot be executed
    (no execute permission, a file for another system) 126 and timeouts 124, so callers never have to catch
    subprocess exceptions. On a timeout the whole process tree is killed, not only the compiler driver.
    ``stop`` (e.g. ``lambda: job.cancel``) is checked while the program runs: when it returns true, the tree is
    killed and the exit code is ``STOPPED``.
    """
    args = [str(c) for c in cmd]
    if _STOPPING.is_set():
        return STOPPED, f"Przerwano: CortexLab kończy pracę (nie uruchomiono {args[0] if args else '?'})", 0.0
    if stop is not None and stop():
        return STOPPED, f"Przerwano (nie uruchomiono {args[0] if args else '?'})", 0.0
    t0 = time.time()
    try:
        proc = subprocess.Popen(
            args,
            cwd=cwd,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            env=env,
            encoding="utf-8",
            errors="replace",
            **_POPEN_GROUP,
        )
    except OSError as exc:
        code, message = _start_error(args, cwd, exc)
        return code, message, 0.0
    with _LIVE_LOCK:
        _LIVE.add(proc)
    try:
        if _STOPPING.is_set():  # stop_all ran between the check above and the start
            _kill_tree(proc)
        return _wait(proc, args, timeout, t0, stop)
    finally:
        with _LIVE_LOCK:
            _LIVE.discard(proc)


def _communicate(proc: subprocess.Popen, timeout: float, stop: Callable[[], bool] | None) -> tuple[str, str] | None:
    """``proc.communicate`` that also ends when ``stop()`` becomes true (then the result is ``None``).

    A ``TimeoutExpired`` from a short wait is retried: ``communicate`` keeps the output read so far.
    """
    if stop is None:
        return proc.communicate(timeout=timeout)
    deadline = time.monotonic() + timeout
    while True:
        left = deadline - time.monotonic()
        try:
            return proc.communicate(timeout=max(0.0, min(_STOP_POLL, left)))
        except subprocess.TimeoutExpired:
            if left <= _STOP_POLL:
                raise
            if stop():
                return None


def _wait(
    proc: subprocess.Popen, args: list[str], timeout: float, t0: float, stop: Callable[[], bool] | None = None
) -> tuple[int, str, float]:
    """Output and exit code of a started ``proc``; the tree is killed on a timeout, a stop or an exception."""
    try:
        got = _communicate(proc, timeout, stop)
        if got is None:  # stop() asked to end the program
            _kill_tree(proc)
            try:
                proc.communicate(timeout=5)
            except subprocess.TimeoutExpired:
                pass
            return STOPPED, f"Przerwano: {' '.join(args)[:200]}", time.time() - t0
        out, err = got
    except subprocess.TimeoutExpired:
        _kill_tree(proc)
        try:
            proc.communicate(timeout=5)
        except subprocess.TimeoutExpired:  # a process outside the group still holds the pipes
            pass
        return 124, f"Przekroczono czas ({timeout}s): {' '.join(args)[:200]}", float(timeout)
    except BaseException:
        _kill_tree(proc)
        raise
    if _STOPPING.is_set() and proc.returncode != 0:
        return STOPPED, "Przerwano: CortexLab kończy pracę\n" + (out or "") + (err or ""), time.time() - t0
    return proc.returncode, (out or "") + (err or ""), time.time() - t0


def _start_error(args: list[str], cwd, exc: OSError) -> tuple[int, str]:
    """Exit code and message for a program that could not be started at all."""
    prog = args[0] if args else "?"
    if cwd is not None and (str(exc.filename) == str(cwd) or not os.path.isdir(cwd)):
        return 127, f"Folder roboczy nie istnieje albo nie jest folderem: {cwd} (nie uruchomiono {prog})"
    if isinstance(exc, FileNotFoundError):
        return 127, f"Nie znaleziono programu: {prog} ({exc})"
    if isinstance(exc, PermissionError):
        return 126, (
            f"Nie można uruchomić {prog}: brak prawa do wykonania (plik bez atrybutu wykonywalności albo folder "
            f"na dysku zamontowanym z noexec) ({exc})"
        )
    if exc.errno == errno.ENOEXEC:
        return 126, (
            f"Nie można uruchomić {prog}: to nie jest program dla tego systemu (inny system operacyjny "
            f"albo architektura procesora, uszkodzony plik) ({exc})"
        )
    return 126, f"Nie można uruchomić {prog}: {exc}"


def _kill_tree(proc: subprocess.Popen) -> None:
    """Kill ``proc`` and everything it started (cc1, lto1 and lto-wrapper outlive a killed gcc driver)."""
    if IS_WIN:
        try:
            subprocess.run(
                ["taskkill", "/T", "/F", "/PID", str(proc.pid)],
                stdin=subprocess.DEVNULL,
                capture_output=True,
                timeout=30,
                creationflags=_CREATE_NO_WINDOW,
            )
        except (OSError, subprocess.SubprocessError):
            pass
    else:
        try:
            os.killpg(proc.pid, signal.SIGKILL)  # start_new_session: the group id is the driver's pid
        except OSError:
            pass
    try:
        proc.kill()
    except OSError:
        pass


def quote_cmd(cmd: Sequence[str]) -> str:
    """Render a command as a copy-pasteable line for this system's shell (cmd.exe quoting on Windows: POSIX
    single quotes would not work there for ``C:\\Program Files\\…``)."""
    if IS_WIN:
        return subprocess.list2cmdline([str(c) for c in cmd])
    return " ".join(shlex.quote(str(c)) for c in cmd)


def split_cmd(line: str, *, windows: bool | None = None, strict: bool = False) -> list[str]:
    """Split a command line.

    Windows rules (backslashes are path separators, see ``_split_windows``) apply on Windows and to lines with
    Windows paths (``C:\\``), POSIX shell rules elsewhere; ``windows`` forces one of them. An unclosed quote
    raises ``ValueError`` with ``strict``, otherwise the line is split on whitespace.
    """
    if windows is None:
        windows = IS_WIN or bool(re.search(r"[A-Za-z]:\\", line))
    if windows:
        return _split_windows(line, strict)
    try:
        return shlex.split(line, posix=True)
    except ValueError:
        if strict:
            raise
        return line.split()


def _split_windows(line: str, strict: bool = False) -> list[str]:
    """Split like the Microsoft C runtime (``CommandLineToArgvW``).

    Backslashes are literal unless they precede a double quote: 2n backslashes + ``"`` give n backslashes and the
    quote opens or closes a quoted part, 2n+1 backslashes + ``"`` give n backslashes and a literal ``"``.
    ``-I"C:\\dir\\\\"`` is therefore ``-IC:\\dir\\``.
    """
    out: list[str] = []
    cur: list[str] = []
    in_arg = quoted = False
    i, n = 0, len(line)
    while i < n:
        ch = line[i]
        if ch == "\\":
            j = i
            while j < n and line[j] == "\\":
                j += 1
            count = j - i
            in_arg = True
            if j < n and line[j] == '"':
                cur.append("\\" * (count // 2))
                if count % 2:
                    cur.append('"')
                    j += 1
            else:
                cur.append("\\" * count)
            i = j
            continue
        if ch == '"':
            quoted = not quoted
            in_arg = True
        elif ch.isspace() and not quoted:
            if in_arg:
                out.append("".join(cur))
                cur, in_arg = [], False
        else:
            cur.append(ch)
            in_arg = True
        i += 1
    if quoted and strict:
        raise ValueError("No closing quotation")
    if in_arg:
        out.append("".join(cur))
    return out


#: Device names of Windows: "nul.c" or "con.h" there would not be files (also with any extension).
_WIN_DEVICE_RE = re.compile(r"^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)", re.I)


def sanitize_name(text: str, limit: int = 60) -> str:
    """Turn arbitrary text into a safe file name (the same on every system).

    Names longer than ``limit`` keep their extension (``.c`` stays a C source, ``.h`` a header) and the shortened
    part ends with a hash of ``text``, so different long names stay different. Windows device names (``nul.c``)
    get a ``_`` in front and trailing dots (which Windows drops) become ``_``.
    """
    name = re.sub(r"[^A-Za-z0-9_.-]+", "_", text) or "x"
    if not name.strip("."):  # "." i ".." wskazywałyby katalog bieżący albo nadrzędny
        name = name.replace(".", "_")
    if _WIN_DEVICE_RE.match(name):
        name = "_" + name
    if name.endswith("."):
        stem = name.rstrip(".")
        name = stem + "_" * (len(name) - len(stem))
    if len(name) > limit:
        dot = name.rfind(".")
        suffix = name[dot:] if dot > 0 and len(name) - dot <= 10 else ""
        digest = hashlib.sha1(text.encode("utf-8", "surrogatepass")).hexdigest()[:8]
        name = name[: max(1, limit - len(suffix) - 9)] + "_" + digest + suffix
    return name


def sanitize_names(names: Iterable[str], limit: int = 60) -> dict[str, str]:
    """``sanitize_name`` for files written to one folder: ``{name: file name}``.

    Raises ``RuntimeError`` when two different names would end up in the same file (on Windows and macOS also
    when they differ only in letter case).
    """
    fold = IS_WIN or sys.platform == "darwin"
    out: dict[str, str] = {}
    owner: dict[str, str] = {}
    for name in names:
        safe = sanitize_name(name, limit)
        key = safe.lower() if fold else safe
        other = owner.setdefault(key, name)
        if other != name:
            raise RuntimeError(
                f"Pliki „{other}” i „{name}” trafiłyby do tego samego pliku {safe}. Zmień nazwę jednego z nich."
            )
        out[name] = safe
    return out
