"""Test failures from a CI log as GitHub Actions annotations (``::error``).

Annotations show in the run summary and come through the public API without the raw log. Usage, after a failed step:

    python tools/ci_failures.py LOG [TITLE]

Recognises ``node --test`` TAP (``not ok`` lines that are not ``# TODO`` or ``# SKIP``, with their YAML block),
``unittest`` (``FAIL:`` and ``ERROR:`` sections with the end of the traceback) and the firmware suite (``BŁĄD``,
``BUILD FAIL``, ``CC FAIL``, ``LD FAIL``, ``BRAK BUILDU``). A log with none of these gets its last lines.
"""

import re
import sys
from pathlib import Path

#: GitHub shows at most 10 error annotations of one step.
MAX_ANNOTATIONS = 10
TAIL_LINES = 40

_TAP = re.compile(r"^\s*not ok \d+ - (.*)$")
_UNITTEST = re.compile(r"^(FAIL|ERROR): (.+)$")
_FIRMWARE = re.compile(r"\bBŁĄD\b|\b(?:HOST )?BUILD FAIL\b|\bCC FAIL\b|\bLD FAIL\b|\bBRAK BUILDU\b")


def failures(text: str) -> list[tuple[str, str]]:
    """(title, details) of every failure in the log, in log order."""
    lines = text.splitlines()
    out = []
    for i, line in enumerate(lines):
        m = _TAP.match(line)
        if m:
            name = m.group(1).strip()
            if re.search(r"#\s*(TODO|SKIP)\b", name, re.I):
                continue
            body = []
            for x in lines[i + 1 : i + 60]:
                if x.strip() in ("...", "stack: |-"):  # the stack is node internals: location says where
                    break
                if not x.strip().startswith(("duration_ms:", "type:")):
                    body.append(x.strip())
            if any("subtestsFailed" in x for x in body):  # a file or parent test: its subtest is listed itself
                continue
            out.append((name, "\n".join(x for x in body if x and x != "---")))
            continue
        m = _UNITTEST.match(line)
        if m:
            body = []
            for x in lines[i + 2 : i + 80]:
                if x.startswith(("======", "------")):
                    break
                body.append(x)
            while body and not body[-1].strip():
                body.pop()
            out.append((f"{m.group(1)}: {m.group(2)}", "\n".join(body[-15:])))
            continue
        if _FIRMWARE.search(line):
            out.append((line.strip()[:150], "\n".join(lines[i : i + 12])))
    return out


def _escape(s: str, title: bool = False) -> str:
    s = s.replace("%", "%25").replace("\r", "").replace("\n", "%0A")
    return s.replace(":", "%3A").replace(",", "%2C") if title else s


def annotations(text: str, title: str = "") -> list[str]:
    """``::error`` lines for a failed step's log."""
    found = failures(text)
    if not found:
        tail = "\n".join(text.splitlines()[-TAIL_LINES:])
        return [f"::error title={_escape(title or 'log', True)}::{_escape(tail)}"]
    rows = [f"::error title={_escape(t[:200], True)}::{_escape(d or t)}" for t, d in found[:MAX_ANNOTATIONS]]
    if len(found) > MAX_ANNOTATIONS:
        rest = "\n".join(t for t, _ in found[MAX_ANNOTATIONS - 1 :])
        rows[-1] = f"::error title={_escape(f'{len(found) - MAX_ANNOTATIONS + 1} more', True)}::{_escape(rest)}"
    return rows


def main(argv: list[str]) -> int:
    if not argv:
        print(__doc__)
        return 2
    path = Path(argv[0])
    text = path.read_text(encoding="utf-8", errors="replace") if path.is_file() else f"no log: {path}"
    for row in annotations(text, argv[1] if len(argv) > 1 else path.name):
        print(row)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
