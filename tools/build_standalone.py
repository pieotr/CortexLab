#!/usr/bin/env python3
"""Inline ui/index.html, its stylesheet and scripts into one HTML file.

The result runs without the helper (offline demo: precompiled examples, lessons, ISA reference)
and is what the GitHub Pages workflow publishes.

Usage: python tools/build_standalone.py [output.html]   (default: dist/cortexlab.html)
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

UI = Path(__file__).resolve().parent.parent / "ui"


def escape(source: str) -> str:
    """Script text safe inside an inline <script>: "</script" would end it early."""
    return re.sub(r"</(script)", r"<\\/\1", source, flags=re.I)


def worker_text() -> str:
    """trace_worker.js as an inert script for a Blob worker: a page opened from disk (file://) or served as one file
    cannot start a worker from js/app/trace_worker.js. Its importScripts list becomes data-imports (the marked
    emulator scripts of the page); runner.js puts their text in front of the worker code."""
    source = (UI / "js" / "app" / "trace_worker.js").read_text(encoding="utf-8")
    m = re.search(r"self\.importScripts\(([^)]*)\);", source)
    if not m:
        raise RuntimeError("trace_worker.js: importScripts(...) not found")
    imports = [p.removeprefix("../") for p in re.findall(r"'([^']+)'", m.group(1))]
    for p in imports:
        if not (UI / "js" / p).is_file():
            raise RuntimeError(f"trace_worker.js imports a missing file: {p}")
    body = escape(source[: m.start()] + source[m.end() :])
    return f'<script type="text/plain" id="cl-trace-worker" data-imports="{",".join(imports)}">\n{body}\n</script>'


def build(out: Path) -> Path:
    html = (UI / "index.html").read_text(encoding="utf-8")
    css = (UI / "css" / "app.css").read_text(encoding="utf-8")
    html = re.sub(r'<link rel="stylesheet" href="css/app.css"\s*/?>', lambda _: f"<style>\n{css}\n</style>", html)

    def inline(match: re.Match) -> str:
        src = match.group(1)
        source = escape((UI / src).read_text(encoding="utf-8"))
        # emulator scripts are marked: runner.js builds the emulation worker from their text (no second copy)
        name = src.removeprefix("js/")  # emu/thumb.js: 'src="js/' would look like a file left out (check below)
        mark = f' data-cl-src="{name}"' if name.startswith("emu/") else ""
        return f"<script{mark}>\n{source}\n</script>"

    html = re.sub(r'<script src="([^"]+)"></script>', inline, html)
    if 'src="js/' in html or 'href="css/' in html:
        raise RuntimeError("index.html references files that were not inlined")
    end = html.rindex("</body>")  # the last one: script text may contain "</body>"
    html = html[:end] + worker_text() + "\n" + html[end:]
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    return out


if __name__ == "__main__":
    target = build(Path(sys.argv[1]) if len(sys.argv) > 1 else UI.parent / "dist" / "cortexlab.html")
    print(target, target.stat().st_size // 1024, "KiB")
