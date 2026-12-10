#!/usr/bin/env python3
"""Build the calibration firmware for STM32 boards (tests/calib/board): one ELF per core class.

Uses only the Python standard library and an ARM compiler: arm-none-eabi-gcc (PATH, STM32CubeCLT
~/st/stm32cubeclt_*/GNU-tools-for-STM32/bin or STM32CubeIDE) or clang + ld.lld (--toolchain clang).
The ELFs go to tests/calib/board/build/<toolchain>/calib_<core>.elf; tests/calib/board.py builds them
itself when they are missing or older than the sources.

Examples:
  python3 tests/calib/board/build.py                       # gcc, every core
  python3 tests/calib/board/build.py --toolchain clang --cores m4,m33
"""

from __future__ import annotations

import argparse
import glob
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALIB_DIR = HERE.parent
SOURCES = [HERE / "board.c", HERE / "link.ld", CALIB_DIR / "calib.c", CALIB_DIR / "calib.h", Path(__file__).resolve()]

# Core classes. flash / ram (KiB): the smallest typical STM32 with that core, so that one ELF fits every board:
# M0 STM32F030F4 (16/4), M0+ STM32L011/C011 (16/2..6), M3 STM32F100C4 (16/4), M4 STM32F301K6/G431K6 (32/16),
# STM32F303K6 (32/12), M33 STM32H503 (128/32), M7 STM32F730 / H7B0 (64..128 / DTCM 64..128).
CORES: dict[str, dict] = {
    "m0": dict(cpu="cortex-m0", fpu=None, flash=16, ram=2, stack=512, name="Cortex-M0 (STM32F0)"),
    "m0p": dict(cpu="cortex-m0plus", fpu=None, flash=16, ram=2, stack=512, name="Cortex-M0+ (STM32G0/C0/L0/U0)"),
    "m3": dict(cpu="cortex-m3", fpu=None, flash=16, ram=4, stack=1024, name="Cortex-M3 (STM32F1/F2/L1)"),
    "m4": dict(cpu="cortex-m4", fpu="fpv4-sp-d16", flash=32, ram=12, stack=1024, name="Cortex-M4F (F3/F4/G4/L4/WB)"),
    "m4nofp": dict(cpu="cortex-m4", fpu=None, flash=32, ram=12, stack=1024, name="Cortex-M4 bez FPU (STM32WL)"),
    "m33": dict(cpu="cortex-m33", fpu="fpv5-sp-d16", flash=64, ram=16, stack=1024, name="Cortex-M33 (L5/U5/H5/WBA)"),
    # FPv5-SP: STM32F72x/F74x have a single-precision FPU; the cases use only f32 (and VLDR of a D register)
    "m7": dict(cpu="cortex-m7", fpu="fpv5-sp-d16", flash=64, ram=16, stack=1024, m7=True, name="Cortex-M7 (F7/H7)"),
}
DEFAULT_OUT = HERE / "build"


def _cubeclt_dirs(sub: str) -> list[str]:
    home = Path.home()
    pats = [
        str(home / "st" / "stm32cubeclt_*" / sub),
        "/opt/st/stm32cubeclt_*/" + sub,
        "C:/ST/STM32CubeCLT_*/" + sub,
        str(home / "st" / "stm32cubeide_*" / "plugins" / "*gnu-tools-for-stm32*" / "tools" / "bin"),
        "/opt/st/stm32cubeide_*/plugins/*gnu-tools-for-stm32*/tools/bin",
    ]
    found: list[str] = []
    for p in pats:
        found += sorted(glob.glob(p), reverse=True)
    return found


def find_tool(name: str, sub: str = "GNU-tools-for-STM32/bin") -> str | None:
    """A tool from PATH, else from STM32CubeCLT / STM32CubeIDE (newest version first)."""
    path = shutil.which(name)
    if path:
        return path
    exe = name + (".exe" if os.name == "nt" else "")
    for d in _cubeclt_dirs(sub):
        cand = Path(d) / exe
        if cand.is_file():
            return str(cand)
    return None


def find_compiler(toolchain: str = "gcc") -> dict | None:
    """{"kind": "gcc"|"clang", "cc": path} or None. toolchain: gcc, clang or a path to a compiler."""
    if toolchain not in ("gcc", "clang"):
        kind = "clang" if "clang" in Path(toolchain).name else "gcc"
        return {"kind": kind, "cc": toolchain} if Path(toolchain).exists() or shutil.which(toolchain) else None
    if toolchain == "gcc":
        cc = find_tool("arm-none-eabi-gcc")
        return {"kind": "gcc", "cc": cc} if cc else None
    cc = shutil.which("clang")
    if cc and shutil.which("ld.lld"):
        return {"kind": "clang", "cc": cc}
    cc = find_tool("starm-clang", "st-arm-clang/bin")
    return {"kind": "clang", "cc": cc} if cc else None


def flags(core: str, kind: str) -> tuple[list[str], list[str]]:
    """(compile flags, link flags) for one core class."""
    c = CORES[core]
    cpu = [f"-mcpu={c['cpu']}", "-mthumb"]
    cpu += ["-mfloat-abi=hard", f"-mfpu={c['fpu']}"] if c["fpu"] else ["-mfloat-abi=soft"]
    if kind == "clang":
        cpu.insert(0, "--target=arm-none-eabi")
    cflags = cpu + ["-O2", "-g", "-std=gnu11", "-ffreestanding", "-fno-builtin", "-fno-common"]
    cflags += ["-ffunction-sections", "-fdata-sections", "-Wall", "-Wextra", "-I", str(CALIB_DIR)]
    cflags += [f'-DCB_CORE_NAME="{core}"']
    if c.get("m7"):
        cflags.append("-DCB_M7=1")
    if kind == "gcc":
        cflags.append("-fno-tree-loop-distribute-patterns")  # no memset/memcpy calls: there is no libc
    ldflags = cpu + ["-nostdlib", "-nostartfiles", "-T", str(HERE / "link.ld"), "-Wl,--gc-sections"]
    ldflags += [f"-Wl,--defsym=__cl_flash={c['flash'] * 1024}", f"-Wl,--defsym=__cl_ram={c['ram'] * 1024}"]
    ldflags += [f"-Wl,--defsym=__cl_stack={c['stack']}"]
    if kind == "clang":
        ldflags.append("-fuse-ld=lld")
    return cflags, ldflags


def out_dir(kind: str, base: Path = DEFAULT_OUT) -> Path:
    return base / kind


def elf_path(core: str, kind: str = "gcc", base: Path = DEFAULT_OUT) -> Path:
    return out_dir(kind, base) / f"calib_{core}.elf"


def is_stale(elf: Path) -> bool:
    """The ELF is missing or older than any source."""
    if not elf.exists():
        return True
    t = elf.stat().st_mtime
    return any(s.exists() and s.stat().st_mtime > t for s in SOURCES)


def build_one(core: str, comp: dict, base: Path = DEFAULT_OUT) -> dict:
    """Compile and link calib_<core>.elf. Returns {"ok", "elf", "log", "sizes"}."""
    out = out_dir(comp["kind"], base)
    out.mkdir(parents=True, exist_ok=True)
    elf = out / f"calib_{core}.elf"
    cflags, ldflags = flags(core, comp["kind"])
    cmd = [comp["cc"], *cflags, *ldflags, f"-Wl,-Map={out / f'calib_{core}.map'}"]
    cmd += [str(HERE / "board.c"), "-o", str(elf)]
    if comp["kind"] == "gcc":
        cmd.append("-lgcc")
    p = subprocess.run(cmd, capture_output=True, text=True)
    log = (p.stdout + p.stderr).strip()
    if p.returncode != 0:
        return {"ok": False, "elf": str(elf), "log": log, "cmd": cmd}
    return {"ok": True, "elf": str(elf), "log": log, "cmd": cmd, "sizes": section_sizes(elf)}


def section_sizes(elf: Path) -> dict:
    """{"flash": bytes, "ram": bytes} from the ELF section headers (ALLOC sections)."""
    from struct import unpack_from

    data = elf.read_bytes()
    shoff, shentsize, shnum = unpack_from("<I", data, 0x20)[0], *unpack_from("<HH", data, 0x2E)
    flash = ram = 0
    for i in range(shnum):
        _, typ, fl, addr, _, size = unpack_from("<IIIIII", data, shoff + i * shentsize)
        if not fl & 2 or not size:  # SHF_ALLOC
            continue
        if addr >= 0x20000000:
            ram += size
            if typ != 8:  # .data: also in flash
                flash += size
        else:
            flash += size
    return {"flash": flash, "ram": ram}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--toolchain", default="gcc", help="gcc (default), clang or a path to a compiler")
    ap.add_argument("--cores", default=",".join(CORES), help="comma separated (default: %(default)s)")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT, help="output directory (default: %(default)s)")
    args = ap.parse_args(argv)
    comp = find_compiler(args.toolchain)
    if not comp:
        print(
            f"Nie znaleziono kompilatora ({args.toolchain}). Zainstaluj STM32CubeCLT (arm-none-eabi-gcc) "
            "albo dodaj kompilator do PATH."
        )
        return 2
    bad = 0
    for core in [c for c in args.cores.split(",") if c]:
        if core not in CORES:
            print(f"Nieznany rdzeń: {core} (dostępne: {', '.join(CORES)})")
            return 2
        res = build_one(core, comp, args.out)
        c = CORES[core]
        if not res["ok"]:
            bad += 1
            print(f"BŁĄD {core}:\n{res['log'][-3000:]}")
            continue
        s = res["sizes"]
        print(
            f"{core:7s} {s['flash']:6d} B flash / {c['flash']} KiB, {s['ram']:5d} B RAM (ze stosem) / {c['ram']} KiB"
            f"  {c['name']}  {res['elf']}"
        )
        if res["log"]:
            print("  " + res["log"].replace("\n", "\n  "))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
