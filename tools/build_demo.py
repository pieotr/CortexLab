#!/usr/bin/env python3
"""Precompile the examples for the offline demo (ui/js/demo_data.js).

The demo lets the browser UI run every unchanged example without the helper. Builds use clang
(available on CI runners); the UI labels them as clang builds.

Usage:
    node tools/gen_requests.js /tmp/demo_req.json
    python tools/build_demo.py /tmp/demo_req.json [output.js]   (default: ui/js/demo_data.js)

The output is the same byte for byte when nothing changed: every example builds in a folder named after it (the
DWARF line table keeps the folder path) and gzip gets no time stamp.
"""

from __future__ import annotations

import base64
import gzip
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from cortexlab import paths, toolchains  # noqa: E402
from cortexlab.build import fragment_build  # noqa: E402
from cortexlab.jobs import Job  # noqa: E402
from cortexlab.procs import sanitize_name  # noqa: E402

DEBUG_SECTIONS = [
    ".debug_info",
    ".debug_abbrev",
    ".debug_str",
    ".debug_frame",
    ".debug_loclists",
    ".debug_rnglists",
    ".debug_aranges",
    ".debug_ranges",
    ".debug_loc",
    ".debug_str_offsets",
    ".debug_addr",
    ".comment",
]


def neutral_prefix(n: int) -> bytes:
    """A relative path of exactly n bytes that names the current directory ("./././." …)."""
    return (b"./" * (n // 2) + b"." * (n % 2))[:n]


def anonymize(data: bytes) -> bytes:
    """Hide the build machine's absolute paths (repo checkout, home folder, work folder) in a demo ELF.

    The line table keeps directory strings such as /home/<user>/…/cortexlab-repo/third_party/…; the demo is
    published, so they become same-length relative paths (././…/third_party/…). Same length means no offset in
    .debug_line or .debug_line_str moves; the UI finds shipped sources by the third_party/ or runtime/ suffix.
    """
    for prefix in sorted({str(ROOT), str(Path.home()), str(paths.WORK_DIR)}, key=len, reverse=True):
        p = prefix.rstrip("/").encode()
        if len(p) > 1:
            data = data.replace(p + b"/", neutral_prefix(len(p)) + b"/")
            data = data.replace(p + b"\0", neutral_prefix(len(p)) + b"\0")
    return data


def strip(elf: str, objcopy: str) -> bytes:
    """Remove debug sections (line tables stay, so the UI can map code to source lines)."""
    out = elf + ".demo"
    subprocess.run([objcopy, *[f"--remove-section={s}" for s in DEBUG_SECTIONS], elf, out], check=True)
    return anonymize(Path(out).read_bytes())


# Sources shipped with CortexLab whose lines the demo carries (the helper reads them from disk; without it the
# pipeline view would show no C text for CMSIS-DSP or the runtime).
SHIPPED_SRC = re.compile(r"(?:^|/)((?:third_party|runtime)/.+)$")
ROW = re.compile(r"^0x[0-9a-fA-F]+\s+(\d+)\s+\d+\s+(\d+)\s")


def used_lines(elf: str, dwarfdump: str) -> dict[str, set[int]]:
    """Source lines of shipped files referenced by the ELF line table: {path relative to the repo: {line, …}}."""
    text = subprocess.run([dwarfdump, "--debug-line", elf], check=True, capture_output=True, text=True).stdout
    out: dict[str, set[int]] = {}
    dirs: dict[int, str] = {}
    files: dict[int, dict[str, str]] = {}
    cur = -1
    for ln in text.splitlines():
        s = ln.strip()
        if ln.startswith("debug_line["):
            dirs, files, cur = {}, {}, -1
        elif s.startswith("include_directories["):
            dirs[int(s[s.index("[") + 1 : s.index("]")])] = s.split("=", 1)[1].strip().strip('"')
        elif s.startswith("file_names["):
            cur = int(s[s.index("[") + 1 : s.index("]")])
            files[cur] = {}
        elif cur >= 0 and s.startswith(("name:", "dir_index:")):
            key, val = s.split(":", 1)
            files[cur][key] = val.strip().strip('"')
        else:
            m = ROW.match(ln)
            if not m or m.group(1) == "0" or int(m.group(2)) not in files:
                continue
            f = files[int(m.group(2))]
            name = f.get("name", "")
            if not name.startswith("/"):
                d = dirs.get(int(f.get("dir_index") or 0), "")
                if d and not d.startswith("/"):
                    d = dirs.get(0, "") + "/" + d
                name = d + "/" + name
            rel = SHIPPED_SRC.search(name.replace("\\", "/"))
            if rel and (ROOT / rel.group(1)).is_file():
                out.setdefault(rel.group(1), set()).add(int(m.group(1)))
    return out


def source_lines(lines: dict[str, set[int]]) -> dict[str, dict[str, str]]:
    """Text of the used lines: {path: {line number: text}} (a few KB instead of whole CMSIS-DSP files)."""
    out = {}
    for path, nums in sorted(lines.items()):
        src = (ROOT / path).read_text(encoding="utf-8", errors="replace").splitlines()
        out[path] = {str(n): src[n - 1].rstrip() for n in sorted(nums) if 0 < n <= len(src)}
    return out


def demo_job(example: str) -> Job:
    """Job with a fixed id (and an empty folder) for one example: a random job id would land in the line table."""
    job = Job("demo")
    job.id = "demo_" + sanitize_name(example)
    shutil.rmtree(paths.WORK_DIR / "jobs" / job.id, ignore_errors=True)
    return job


def pack(elf: bytes) -> str:
    """gzip without a time stamp (mtime=0), as base64."""
    return base64.b64encode(gzip.compress(elf, 9, mtime=0)).decode()


def main() -> int:
    requests = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    out = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / "ui" / "js" / "demo_data.js"
    clang = next((t for t in toolchains.detect(force=True) if t["kind"] == "clang"), None)
    objcopy = shutil.which("llvm-objcopy")
    dwarfdump = shutil.which("llvm-dwarfdump")
    if not clang or not objcopy:
        print("Potrzebny clang z obsługą ARM i llvm-objcopy.")
        return 2
    if not dwarfdump:
        print("Brak llvm-dwarfdump: demo bez tekstu linii CMSIS-DSP w zakładce Potok.")
    demo = {"toolchain": clang["banner"], "examples": {}}
    lines: dict[str, set[int]] = {}
    failures = 0
    for req in requests:
        job = demo_job(req["example"])
        res = fragment_build(job, {"variants": req["variants"], "configs": req["configs"], "toolchain": clang["id"]})
        builds = {}
        for b in res["builds"]:
            if not b["ok"]:
                failures += 1
                print("FAIL", req["example"], b["variant"], b["config"], b["log"][:800])
                continue
            elf = job.files[b["elf"].rsplit("/", 1)[-1]]
            builds[f"{b['variant']}|{b['config']}"] = pack(strip(elf, objcopy))
            if dwarfdump:
                for path, nums in used_lines(elf, dwarfdump).items():
                    lines.setdefault(path, set()).update(nums)
        demo["examples"][req["example"]] = {"hash": req["hash"], "builds": builds}
        shutil.rmtree(paths.WORK_DIR / "jobs" / job.id, ignore_errors=True)
        print(f"{req['example']}: {len(builds)} ELF, {sum(map(len, builds.values())) // 1024} KiB base64")
    demo["src"] = source_lines(lines)
    print(f"linie źródeł CMSIS-DSP i runtime: {sum(map(len, demo['src'].values()))} w {len(demo['src'])} plikach")
    out.write_text(
        "/* CortexLab: przykłady skompilowane wcześniej clangiem (tryb demo bez helpera). "
        "Plik generowany przez tools/build_demo.py. */\n"
        "(function(CL){CL.DEMO=" + json.dumps(demo, separators=(",", ":")) + ";})"
        "(typeof window!=='undefined'?(window.CL=window.CL||{}):(global.CL=global.CL||{}));\n",
        encoding="utf-8",
    )
    print("zapisano", out, out.stat().st_size // 1024, "KiB")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
