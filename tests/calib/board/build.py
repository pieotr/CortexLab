#!/usr/bin/env python3
"""Build the calibration firmware for STM32 boards (tests/calib/board): one ELF per core class, plus programs for
particular boards (--board) that measure more than the generic ELF (clock and flash settings, code in RAM, interrupts,
workloads).

Uses only the Python standard library and an ARM compiler: arm-none-eabi-gcc (PATH, STM32CubeCLT
~/st/stm32cubeclt_*/GNU-tools-for-STM32/bin or STM32CubeIDE) or clang + ld.lld (--toolchain clang).
The ELFs go to tests/calib/board/build/<toolchain>/calib_<core>.elf (board programs: calib_<board>.elf with .bin,
.hex and .map); tests/calib/board.py builds them itself when they are missing or older than the sources.

Examples:
  python3 tests/calib/board/build.py                       # gcc, every core
  python3 tests/calib/board/build.py --toolchain clang --cores m4,m33
  python3 tests/calib/board/build.py --board nucleo-g474re # NUCLEO-G474RE: one ELF with every phase
"""

from __future__ import annotations

import argparse
import glob
import os
import shutil
import struct
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALIB_DIR = HERE.parent
ROOT = HERE.parents[2]
CMSIS_DSP = ROOT / "third_party" / "CMSIS-DSP"
CMSIS_CORE = ROOT / "third_party" / "CMSIS" / "Core" / "Include"
CLANG_INCLUDE = ROOT / "runtime" / "clang" / "include"  # string.h, math.h for CMSIS-DSP with clang (no libc)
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

# Programs for one board (docs/calibration.md, "NUCLEO-G474RE"). regions: (start, size) of the memory regions of the
# linker script, for the size report; cmsis: CMSIS-DSP sources the workloads call (same flags as the program).
BOARDS: dict[str, dict] = {
    "nucleo-g474re": dict(
        core="m4",
        stem="calib_nucleo_g474re",
        ld="link_g474.ld",
        sources=["g474.c", "g474_kernels.c"],
        name="NUCLEO-G474RE (STM32G474RET6, Cortex-M4F)",
        regions={
            "flash": (0x08000000, 512 * 1024),
            "ram": (0x20000000, 48 * 1024),
            "sram_code": (0x2000C000, 32 * 1024),
            "ccm": (0x10000000, 32 * 1024),
        },
        # calib.c compiled two more times: code copies for phase E (CCM SRAM) and F (SRAM1), see link_g474.ld
        copies={"g474_calib_ccm.o": "_ccm", "g474_calib_sram.o": "_sram"},
        cmsis=[
            "BasicMathFunctions/arm_dot_prod_q15.c",
            "FilteringFunctions/arm_fir_f32.c",
            "FilteringFunctions/arm_fir_init_f32.c",
            "FilteringFunctions/arm_biquad_cascade_df1_f32.c",
            "FilteringFunctions/arm_biquad_cascade_df1_init_f32.c",
            "TransformFunctions/arm_cfft_f32.c",
            "TransformFunctions/arm_cfft_radix8_f32.c",
            "TransformFunctions/arm_bitreversal2.c",
            "CommonTables/arm_const_structs.c",
            "CommonTables/arm_common_tables.c",
        ],
    ),
}
# global symbols of calib.c: renamed in the code copies (-Dname=name<suffix>), so that they link next to the original
CALIB_GLOBALS = (
    "calib_run",
    "calib_cycles",
    "calib_buf",
    "calib_leaf",
    "calib_leaf_pp",
    "calib_names",
    "calib_name_blob",
    "calib_name_blob_size",
    "calib_ncases",
)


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


def is_stale(elf: Path, sources: list[Path] | None = None) -> bool:
    """The ELF is missing or older than any source."""
    if not elf.exists():
        return True
    t = elf.stat().st_mtime
    return any(s.exists() and s.stat().st_mtime > t for s in (SOURCES if sources is None else sources))


def board_elf_path(board: str, kind: str = "gcc", base: Path = DEFAULT_OUT) -> Path:
    return out_dir(kind, base) / f"{BOARDS[board]['stem']}.elf"


def board_sources(board: str) -> list[Path]:
    b = BOARDS[board]
    files = [HERE / f for f in b["sources"]] + [HERE / b["ld"], HERE / "g474.h"] + SOURCES
    return files + [CMSIS_DSP / "Source" / rel for rel in b["cmsis"]]


def cmsis_flags(kind: str) -> list[str]:
    """Include paths and defines of CMSIS-DSP, as cortexlab/cmsis.py compiles the library for CortexLab projects."""
    f = ["-DARM_MATH_LOOPUNROLL", "-I", str(CMSIS_DSP / "Include"), "-I", str(CMSIS_DSP / "PrivateInclude")]
    f += ["-I", str(CMSIS_CORE)]
    if kind == "clang":
        f += ["-I", str(CLANG_INCLUDE)]
    return f


def find_objcopy(comp: dict) -> str | None:
    """objcopy for .bin and .hex: next to the compiler (arm-none-eabi-objcopy, llvm-objcopy), else from PATH."""
    cc = Path(comp["cc"])
    names = (
        ["arm-none-eabi-objcopy", "llvm-objcopy"]
        if comp["kind"] == "gcc"
        else ["llvm-objcopy", "arm-none-eabi-objcopy"]
    )
    exe = ".exe" if os.name == "nt" else ""
    for n in names:
        cand = cc.parent / (n + exe)
        if cand.is_file():
            return str(cand)
    for n in names:
        path = find_tool(n) if n.startswith("arm-") else shutil.which(n)
        if path:
            return path
    return None


def demote_ram_functions(elf: Path) -> int:
    """FUNC symbols in RAM (code copies: CCM SRAM, SRAM1) become NOTYPE. The CortexLab emulator and app index
    functions by address from the lowest to the highest one (machine.js funcIndex): code at 0x0800_0000, 0x1000_0000
    and 0x2000_C000 would need an index of hundreds of MB. Code and addresses stay unchanged. Returns the count."""
    data = bytearray(elf.read_bytes())
    shoff = struct.unpack_from("<I", data, 0x20)[0]
    shentsize, shnum = struct.unpack_from("<HH", data, 0x2E)
    n = 0
    for i in range(shnum):
        _, typ, _, _, off, size, _, _, _, entsize = struct.unpack_from("<IIIIIIIIII", data, shoff + i * shentsize)
        if typ != 2 or not entsize:  # SHT_SYMTAB
            continue
        for k in range(size // entsize):
            at = off + k * entsize
            value, info = struct.unpack_from("<I", data, at + 4)[0], data[at + 12]
            if info & 0xF == 2 and (0x10000000 <= value < 0x18000000 or 0x20000000 <= value < 0x40000000):
                data[at + 12] = info & 0xF0  # STT_NOTYPE, binding kept
                n += 1
    elf.write_bytes(bytes(data))
    return n


def region_usage(elf: Path, regions: dict) -> dict:
    """Bytes used in each region of the linker script (ALLOC sections by run address; flash: load image)."""
    data = elf.read_bytes()
    phoff = struct.unpack_from("<I", data, 0x1C)[0]
    phentsize, phnum = struct.unpack_from("<HH", data, 0x2A)
    used = dict.fromkeys(regions, 0)
    for i in range(phnum):
        typ, _, vaddr, paddr, filesz, memsz = struct.unpack_from("<IIIIII", data, phoff + i * phentsize)
        if typ != 1:  # PT_LOAD
            continue
        for name, (start, size) in regions.items():
            if filesz and name == "flash" and start <= paddr < start + size:
                used[name] = max(used[name], paddr + filesz - start)
            if name != "flash" and memsz and start <= vaddr < start + size:
                used[name] = max(used[name], vaddr + memsz - start)
    return used


def build_board(board: str, comp: dict, base: Path = DEFAULT_OUT) -> dict:
    """Compile and link the program of a board (calib_<board>.elf, .bin, .hex, .map).
    Returns {"ok", "elf", "log", "usage", "files"}."""
    b = BOARDS[board]
    kind = comp["kind"]
    out = out_dir(kind, base)
    objdir = out / f"{b['stem']}_obj"
    objdir.mkdir(parents=True, exist_ok=True)
    cflags, ldflags = flags(b["core"], kind)
    cpu = [f for f in ldflags if f.startswith(("-m", "--target"))]
    # Kernels and CMSIS-DSP as in an application (hosted C: memcpy(&v, p, 4) of read_q15x2 is one load, not a call);
    # the program itself stays freestanding (its own memset/memcpy, no libc).
    kern = [f for f in cflags if f not in ("-ffreestanding", "-fno-builtin")] + cmsis_flags(kind)
    units: list[tuple[Path, str, list[str]]] = [(HERE / b["sources"][0], "g474.o", cflags)]
    units += [(HERE / src, Path(src).stem + ".o", kern) for src in b["sources"][1:]]
    for obj, suffix in b["copies"].items():
        defs = ["-DCAL_CASE_RUNS=2"] + [f"-D{n}={n}{suffix}" for n in CALIB_GLOBALS]
        units.append((CALIB_DIR / "calib.c", obj, cflags + defs))
    units += [(CMSIS_DSP / "Source" / rel, "cmsis_" + Path(rel).stem + ".o", kern + ["-w"]) for rel in b["cmsis"]]
    log, objs, cmds = [], [], []
    for src, obj, uflags in units:
        cmd = [comp["cc"], *uflags, "-c", str(src), "-o", str(objdir / obj)]
        cmds.append(cmd)
        p = subprocess.run(cmd, capture_output=True, text=True)
        text = (p.stdout + p.stderr).strip()
        if text:
            log.append(text)
        if p.returncode != 0:
            return {"ok": False, "elf": None, "log": "\n".join(log), "cmd": cmd}
        objs.append(str(objdir / obj))
    elf = out / f"{b['stem']}.elf"
    link = [comp["cc"], *cpu, "-nostdlib", "-nostartfiles", "-T", str(HERE / b["ld"]), "-Wl,--gc-sections"]
    link += [f"-Wl,-Map={out / (b['stem'] + '.map')}", *objs, "-o", str(elf)]
    link += ["-lgcc"] if kind == "gcc" else ["-fuse-ld=lld"]
    cmds.append(link)
    p = subprocess.run(link, capture_output=True, text=True)
    text = (p.stdout + p.stderr).strip()
    if text:
        log.append(text)
    if p.returncode != 0:
        return {"ok": False, "elf": str(elf), "log": "\n".join(log), "cmd": link}
    demoted = demote_ram_functions(elf)
    files = {"elf": str(elf)}
    objcopy = find_objcopy(comp)
    if objcopy:
        for fmt, ext in (("binary", ".bin"), ("ihex", ".hex")):
            dst = out / (b["stem"] + ext)
            q = subprocess.run([objcopy, "-O", fmt, str(elf), str(dst)], capture_output=True, text=True)
            if q.returncode != 0:
                return {"ok": False, "elf": str(elf), "log": (q.stdout + q.stderr).strip(), "cmd": [objcopy]}
            files[ext[1:]] = str(dst)
    else:
        log.append("UWAGA: brak objcopy (arm-none-eabi-objcopy / llvm-objcopy): bez plików .bin i .hex")
    files["map"] = str(out / (b["stem"] + ".map"))
    usage = region_usage(elf, b["regions"])
    if "bin" in files and Path(files["bin"]).stat().st_size != usage["flash"]:
        return {
            "ok": False,
            "elf": str(elf),
            "log": f".bin ma {Path(files['bin']).stat().st_size} B, a obraz flasha "
            f"{usage['flash']} B (sekcja z adresem ładowania poza flashem?)",
            "cmd": [objcopy],
        }
    return {
        "ok": True,
        "elf": str(elf),
        "log": "\n".join(log),
        "usage": usage,
        "files": files,
        "cmds": cmds,
        "demoted": demoted,
    }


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
    ap.add_argument("--board", help=f"program for one board instead of the cores: {', '.join(BOARDS)}")
    args = ap.parse_args(argv)
    comp = find_compiler(args.toolchain)
    if not comp:
        print(
            f"Nie znaleziono kompilatora ({args.toolchain}). Zainstaluj STM32CubeCLT (arm-none-eabi-gcc) "
            "albo dodaj kompilator do PATH."
        )
        return 2
    if args.board:
        return main_board(args.board, comp, args.out)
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


def main_board(board: str, comp: dict, base: Path) -> int:
    if board not in BOARDS:
        print(f"Nieznana płytka: {board} (dostępne: {', '.join(BOARDS)})")
        return 2
    res = build_board(board, comp, base)
    if not res["ok"]:
        print(f"BŁĄD {board}:\n{res['log'][-3000:]}")
        return 1
    b = BOARDS[board]
    print(f"{board}: {b['name']}")
    for name, (start, size) in b["regions"].items():
        used = res["usage"][name]
        print(f"  {name:10s} 0x{start:08X}  {used:6d} B / {size // 1024} KiB")
    for k, v in res["files"].items():
        print(f"  {k:4s} {v}")
    if res["log"]:
        print("  " + res["log"].replace("\n", "\n  "))
    return 0


if __name__ == "__main__":
    sys.exit(main())
