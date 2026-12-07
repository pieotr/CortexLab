#!/usr/bin/env python3
"""Precompile the examples for the offline demo (ui/js/demo_data.js).

The demo lets the browser UI run every unchanged example without the helper. Builds use clang
(available on CI runners); the UI labels them as clang builds.

Usage:
    node tools/gen_requests.js /tmp/demo_req.json
    python tools/build_demo.py /tmp/demo_req.json
"""

from __future__ import annotations

import base64
import gzip
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from cortexlab import toolchains  # noqa: E402
from cortexlab.build import fragment_build  # noqa: E402
from cortexlab.jobs import Job  # noqa: E402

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


def strip(elf: str, objcopy: str) -> bytes:
    """Remove debug sections (line tables stay, so the UI can map code to source lines)."""
    out = elf + ".demo"
    subprocess.run([objcopy, *[f"--remove-section={s}" for s in DEBUG_SECTIONS], elf, out], check=True)
    return Path(out).read_bytes()


def main() -> int:
    requests = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    clang = next((t for t in toolchains.detect(force=True) if t["kind"] == "clang"), None)
    objcopy = shutil.which("llvm-objcopy")
    if not clang or not objcopy:
        print("Potrzebny clang z obsługą ARM i llvm-objcopy.")
        return 2
    demo = {"toolchain": clang["banner"], "examples": {}}
    failures = 0
    for req in requests:
        job = Job("demo")
        res = fragment_build(job, {"variants": req["variants"], "configs": req["configs"], "toolchain": clang["id"]})
        builds = {}
        for b in res["builds"]:
            if not b["ok"]:
                failures += 1
                print("FAIL", req["example"], b["variant"], b["config"], b["log"][:800])
                continue
            elf = job.files[b["elf"].rsplit("/", 1)[-1]]
            builds[f"{b['variant']}|{b['config']}"] = base64.b64encode(gzip.compress(strip(elf, objcopy), 9)).decode()
        demo["examples"][req["example"]] = {"hash": req["hash"], "builds": builds}
        print(f"{req['example']}: {len(builds)} ELF, {sum(map(len, builds.values())) // 1024} KiB base64")
    out = ROOT / "ui" / "js" / "demo_data.js"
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
