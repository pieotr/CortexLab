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


def build(out: Path) -> Path:
    html = (UI / "index.html").read_text(encoding="utf-8")
    css = (UI / "css" / "app.css").read_text(encoding="utf-8")
    html = re.sub(r'<link rel="stylesheet" href="css/app.css"\s*/?>', lambda _: f"<style>\n{css}\n</style>", html)

    def inline(match: re.Match) -> str:
        source = (UI / match.group(1)).read_text(encoding="utf-8").replace("</script", "<\\/script")
        return f"<script>\n{source}\n</script>"

    html = re.sub(r'<script src="([^"]+)"></script>', inline, html)
    if 'src="js/' in html or 'href="css/' in html:
        raise RuntimeError("index.html references files that were not inlined")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    return out


if __name__ == "__main__":
    target = build(Path(sys.argv[1]) if len(sys.argv) > 1 else UI.parent / "dist" / "cortexlab.html")
    print(target, target.stat().st_size // 1024, "KiB")
