"""Process execution and command-line helpers."""

from __future__ import annotations

import hashlib
import re
import shlex
import subprocess
import time
from collections.abc import Sequence

from .paths import IS_WIN

_CREATE_NO_WINDOW = 0x08000000


def run(cmd: Sequence[str], cwd=None, timeout: float = 600, env=None) -> tuple[int, str, float]:
    """Run ``cmd`` and return ``(exit code, stdout + stderr, seconds)``.

    Missing programs return exit code 127 and timeouts 124, so callers never have to catch
    subprocess exceptions.
    """
    t0 = time.time()
    try:
        proc = subprocess.run(
            [str(c) for c in cmd],
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=timeout,
            env=env,
            encoding="utf-8",
            errors="replace",
            creationflags=_CREATE_NO_WINDOW if IS_WIN else 0,
        )
        return proc.returncode, (proc.stdout or "") + (proc.stderr or ""), time.time() - t0
    except FileNotFoundError as exc:
        return 127, f"Nie znaleziono programu: {cmd[0]} ({exc})", 0.0
    except subprocess.TimeoutExpired:
        return 124, f"Przekroczono czas ({timeout}s): {' '.join(map(str, cmd))[:200]}", float(timeout)


def quote_cmd(cmd: Sequence[str]) -> str:
    """Render a command as a copy-pasteable shell line."""
    return " ".join(shlex.quote(str(c)) for c in cmd)


def split_cmd(line: str) -> list[str]:
    """Split a command line. Windows-style paths (backslashes) are not treated as escapes."""
    if IS_WIN or re.search(r"[A-Za-z]:\\", line):
        return _split_windows(line)
    try:
        return shlex.split(line, posix=True)
    except ValueError:
        return line.split()


def _split_windows(line: str) -> list[str]:
    out: list[str] = []
    cur, quoted, i = "", False, 0
    while i < len(line):
        ch = line[i]
        if ch == "\\" and i + 1 < len(line) and line[i + 1] == '"':
            cur += '"'
            i += 2
            continue
        if ch == '"':
            quoted = not quoted
        elif ch.isspace() and not quoted:
            if cur:
                out.append(cur)
                cur = ""
        else:
            cur += ch
        i += 1
    if cur:
        out.append(cur)
    return out


def sanitize_name(text: str) -> str:
    """Turn arbitrary text into a safe file name; long names get a hash suffix to stay unique."""
    name = re.sub(r"[^A-Za-z0-9_.-]+", "_", text) or "x"
    if not name.strip("."):  # "." i ".." wskazywałyby katalog bieżący albo nadrzędny
        name = name.replace(".", "_")
    if len(name) > 60:
        name = name[:51] + "_" + hashlib.sha1(text.encode("utf-8")).hexdigest()[:8]
    return name
