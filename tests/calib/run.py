#!/usr/bin/env python3
"""Calibration microbenchmarks (tests/calib): build calib.c + calib_main.c and run them in the emulator.

Prints the model's cycles per copy for every case and core; with --expect also checks them against
expected.json (the values documented in docs/calibration.md). See docs/calibration.md for running the
same code on a real board.

Examples:
  python tests/calib/run.py                          # first GCC found, else clang; m0, m0p, m3, m4, m33, m7
  python tests/calib/run.py --toolchain clang --cores m4 --set fpOoo=0
  python tests/calib/run.py --cores m4 --variant m4:fpOoo=0     # extra column: the same ELF, fpOoo = 0
  python tests/calib/run.py --expect                 # compare with expected.json (exit code 1 on mismatch)
  python tests/calib/run.py --sensitivity tests/calib/sensitivity.json   # parameter -> cases (for board.py)

Keys like "m4:fpOoo=0" in expected.json are variants (model parameters changed for the same ELF, e.g. the board
pass with ACTLR.DISOOFP); --expect checks them too.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from cortexlab import build, toolchains  # noqa: E402

HERE = Path(__file__).resolve().parent
CORES = ["m0", "m0p", "m3", "m4", "m33", "m7"]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--toolchain", help="gcc, clang or a toolchain id (default: first GCC, else clang)")
    ap.add_argument("--cores", default=",".join(CORES), help="comma separated cores (default: %(default)s)")
    ap.add_argument("--opt", default="O2", help="optimisation level (the measured code is assembler anyway)")
    ap.add_argument("--set", action="append", default=[], help="timing parameter override, e.g. fpOoo=0")
    ap.add_argument("--variant", action="append", default=[], help="extra run, e.g. m4:fpOoo=0 or m33:fpOoo=0,itFold=0")
    ap.add_argument("--expect", action="store_true", help="compare with expected.json")
    ap.add_argument("--sensitivity", type=Path, help="write parameter sensitivity (sensitivity.js) to this file")
    ap.add_argument("--json", type=Path, help="write the results to this file")
    ap.add_argument("--keep", action="store_true", help="keep the build directory")
    args = ap.parse_args()
    found = toolchains.detect(force=True)
    want = args.toolchain
    tc = (
        next((t for t in found if want in (t["kind"], t["id"])), None)
        if want
        else next((t for t in found if t["kind"] == "gcc"), found[0] if found else None)
    )
    if not tc:
        print("Nie znaleziono kompilatora ARM.")
        return 2
    out = Path(tempfile.mkdtemp(prefix="cl-calib-"))
    try:
        index = {}
        for core in [c for c in args.cores.split(",") if c]:
            cfg = dict(id=f"calib_{core}", core=core, opt=args.opt, lto=False, fpu="hard")
            srcs = [{"path": str(HERE / "calib.c")}, {"path": str(HERE / "calib_main.c")}]
            res = build.build_bench(tc, cfg, srcs, out / core, include_dirs=[HERE])
            index[core] = res.get("elf") if res["ok"] else None
            if not res["ok"]:
                print(f"BUILD FAIL {core}\n{res['log'][-2000:]}")
        print(f"{tc['banner']}: zbudowano {sum(1 for v in index.values() if v)} / {len(index)}", flush=True)
        (out / "index.json").write_text(json.dumps(index))
        if args.sensitivity:
            cmd = ["node", str(HERE / "sensitivity.js"), str(out / "index.json"), str(args.sensitivity.resolve())]
            return subprocess.run(cmd).returncode or (1 if not all(index.values()) else 0)
        cmd = ["node", str(HERE / "check.js"), str(out / "index.json")]
        cmd += ["--set=" + s for s in args.set]
        cmd += ["--variant=" + v for v in args.variant]
        if args.expect:
            cmd.append("--expect=" + str(HERE / "expected.json"))
        if args.json:
            cmd.append("--json=" + str(args.json.resolve()))
        code = subprocess.run(cmd).returncode
        return code or (1 if not all(index.values()) else 0)
    finally:
        if args.keep:
            print("Pliki:", out)
        else:
            shutil.rmtree(out, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
