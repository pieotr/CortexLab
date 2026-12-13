#!/usr/bin/env python3
"""Firmware regression suite: build the C test programs, run them in the emulator, compare results.

Suites (tests/firmware/src):
  t_int, t_float, t_dsp, t_newlib  numeric results compared with the same code compiled for the host
  t_unit                           unit tests (TEST/EXPECT) executed in the emulator
  t_irq                            results with simulated interrupts must equal results without them
  t_cmsis                          CMSIS-DSP functions checked by unit tests
  t_mve                            Helium (MVE) intrinsics compared with a scalar host reference (MVE cores only)

Examples:
  python tests/firmware/run.py                       # first GCC found, else clang
  python tests/firmware/run.py --toolchain clang --cores m0,m4,m7
  python tests/firmware/run.py --gcc-libs ~/xpack-arm-none-eabi-gcc-15.2.1-1.1
      (compiles with clang and links the newlib/libgcc archives of that GCC package: tests the
       GCC runtime libraries on machines where the GCC binaries themselves cannot run)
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
SRC = HERE / "src"
RUNTIME = ROOT / "runtime"
ALL_CORES = ["m0", "m0p", "m3", "m4", "m33", "m7", "m55"]
NUMERIC = ["t_int", "t_float", "t_dsp"]
FPU_CORES = {"m4", "m33", "m7", "m55"}
MVE_CORES = {"m55"}


def configs(core: str) -> list[dict]:
    cfgs = [
        dict(id=f"{core}_{opt}{'_lto' if lto else ''}", core=core, opt=opt, lto=lto, fpu="hard")
        for opt, lto in [("O0", False), ("O2", False), ("O3", True), ("Os", False), ("Ofast", False)]
    ]
    if core in FPU_CORES:
        cfgs.append(dict(id=f"{core}_O2_soft", core=core, opt="O2", lto=False, fpu="soft"))
    return cfgs


def build_with_toolchain(tc: dict, cores: list[str], out: Path) -> dict[str, str | None]:
    numeric = NUMERIC + (["t_newlib"] if tc["kind"] == "gcc" else [])  # clang has no newlib
    jobs = [(suite, cfg) for core in cores for cfg in configs(core) for suite in numeric + ["t_unit"]]
    jobs += [
        ("t_irq", dict(id=f"{c}_O2{'_lto' if lto else ''}", core=c, opt="O2", lto=lto, fpu="hard"))
        for c in cores
        if c != "m0p"
        for lto in (False, True)
    ]
    jobs += [
        ("t_cmsis", dict(id=f"{c}_O2{'_lto' if lto else ''}", core=c, opt="O2", lto=lto, fpu="hard"))
        for c in cores
        for lto in (False, True)
    ]
    mve = [("t_mve", cfg) for c in cores if c in MVE_CORES for cfg in configs(c) if cfg["fpu"] == "hard"]
    if mve and tc.get("mve_problem"):
        # the emulator would be right and the test would still fail: the hardware runs these encodings the same way
        print(f"POMINIĘTO t_mve ({len(mve)} buildów): {tc['mve_problem']}", flush=True)
    else:
        jobs += mve
    index = {}
    for suite, cfg in jobs:
        res = build.build_bench(tc, cfg, [{"path": str(SRC / f"{suite}.c")}], out / suite / cfg["id"])
        index[f"{suite}/{cfg['id']}"] = res.get("elf") if res["ok"] else None
        if not res["ok"]:
            print(f"BUILD FAIL {suite}/{cfg['id']}\n{res['log'][-1500:]}")
    return index


_MULTILIB = {  # core: (mcpu, float ABI, mfpu, multilib directory)
    "m0": ("cortex-m0", "soft", None, "v6-m/nofp"),
    "m0p": ("cortex-m0plus", "soft", None, "v6-m/nofp"),
    "m3": ("cortex-m3", "soft", None, "v7-m/nofp"),
    "m4": ("cortex-m4", "hard", "fpv4-sp-d16", "v7e-m+fp/hard"),
    "m33": ("cortex-m33", "hard", "fpv5-sp-d16", "v8-m.main+fp/hard"),
    "m7": ("cortex-m7", "hard", "fpv5-d16", "v7e-m+dp/hard"),
    "m55": ("cortex-m55", "hard", None, "v8.1-m.main+mve/hard"),
}


def build_with_gcc_libs(gcc_root: Path, cores: list[str], out: Path) -> dict[str, str | None]:
    """clang + ld.lld, linked against newlib-nano, libm, libnosys and libgcc from a GCC package."""
    gcc_lib = sorted((gcc_root / "lib/gcc/arm-none-eabi").glob("*"))[-1]
    index = {}
    for core in cores:
        cpu, abi, fpu, multilib = _MULTILIB[core]
        for opt in ("-O0", "-O2", "-Os"):
            for suite in NUMERIC + ["t_unit", "t_newlib"]:
                key = f"{suite}/{core}_{opt[1:]}"
                odir = out / "gcclibs" / core / opt[1:] / suite
                odir.mkdir(parents=True, exist_ok=True)
                flags = [
                    "--target=arm-none-eabi",
                    f"-mcpu={cpu}",
                    "-mthumb",
                    f"-mfloat-abi={abi}",
                    *([f"-mfpu={fpu}"] if fpu else []),
                    opt,
                    "-g",
                    "-ffunction-sections",
                    "-fdata-sections",
                    "-DCL_SIM=1",
                    "-I",
                    str(RUNTIME),
                    "-isystem",
                    str(gcc_root / "arm-none-eabi/include"),
                ]
                objs = []
                for src in (RUNTIME / "cl_startup.c", RUNTIME / "cl_harness.c", SRC / f"{suite}.c"):
                    obj = odir / f"{src.stem}.o"
                    res = subprocess.run(
                        ["clang", *flags, "-c", str(src), "-o", str(obj)], capture_output=True, text=True
                    )
                    if res.returncode:
                        print(f"CC FAIL {key} {src.name}\n{res.stderr[:800]}")
                        break
                    objs.append(str(obj))
                else:
                    libs = gcc_root / "arm-none-eabi/lib/thumb" / multilib
                    elf = odir / "bench.elf"
                    res = subprocess.run(
                        [
                            "ld.lld",
                            "-T",
                            str(RUNTIME / "cl_link.ld"),
                            "--gc-sections",
                            "-n",
                            *objs,
                            "--start-group",
                            str(libs / "libc_nano.a"),
                            str(libs / "libm.a"),
                            str(libs / "libnosys.a"),
                            str(gcc_lib / "thumb" / multilib / "libgcc.a"),
                            "--end-group",
                            "-o",
                            str(elf),
                        ],
                        capture_output=True,
                        text=True,
                    )
                    index[key] = str(elf) if res.returncode == 0 else None
                    if res.returncode:
                        print(f"LD FAIL {key}\n{res.stderr[:1200]}")
                    continue
                index[key] = None
    return index


def host_references(out: Path) -> dict[str, dict[str, list[float]]]:
    """Compile the numeric suites for the host (cc) and collect their printed outputs."""
    cc = shutil.which("cc") or shutil.which("gcc") or shutil.which("clang")
    if not cc:
        # check.js reports every suite without reference values as an error: an unchecked result is not a pass
        print("Brak kompilatora hosta (cc): nie ma z czym porównać wyników liczbowych. Zainstaluj gcc albo clang.")
        return {}
    refs = {}
    for suite in NUMERIC + ["t_newlib", "t_mve"]:
        exe = out / f"{suite}_host"
        res = subprocess.run(
            [cc, "-O1", "-I", str(HERE / "host"), "-o", str(exe), str(SRC / f"{suite}.c"), "-lm"],
            capture_output=True,
            text=True,
        )
        if res.returncode:
            print(f"HOST BUILD FAIL {suite}\n{res.stderr[:800]}")
            continue
        lines = subprocess.run([str(exe)], capture_output=True, text=True, check=True).stdout.split("\n")
        refs[suite] = {p[0]: [float(x) for x in p[1:]] for p in (line.split() for line in lines) if p}
    return refs


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--toolchain", help="gcc, clang or a toolchain id (default: first GCC, else clang)")
    ap.add_argument("--gcc-libs", type=Path, help="GCC package whose runtime libraries are linked with clang")
    ap.add_argument("--cores", default=",".join(ALL_CORES), help="comma separated cores (default: all)")
    ap.add_argument("--keep", action="store_true", help="keep the build directory")
    args = ap.parse_args()
    cores = [c for c in args.cores.split(",") if c]
    out = Path(tempfile.mkdtemp(prefix="cl-firmware-"))
    try:
        if args.gcc_libs:
            label, index = f"clang + biblioteki z {args.gcc_libs.name}", build_with_gcc_libs(args.gcc_libs, cores, out)
        else:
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
            label, index = tc["banner"], build_with_toolchain(tc, cores, out)
        print(f"{label}: zbudowano {sum(1 for v in index.values() if v)} / {len(index)}", flush=True)
        (out / "index.json").write_text(json.dumps(index, indent=1))
        (out / "refs.json").write_text(json.dumps(host_references(out)))
        code = subprocess.run(
            ["node", str(HERE / "check.js"), str(out / "index.json"), str(out / "refs.json")]
        ).returncode
        return code or (1 if not all(index.values()) else 0)
    finally:
        if args.keep:
            print("Pliki:", out)
        else:
            shutil.rmtree(out, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
