"""Detection of installed ARM compilers.

A toolchain is described by a plain dict (it is sent to the UI as JSON)::

    {"id": "gcc:1a2b3c4d", "kind": "gcc" | "clang", "path": ..., "version": "14.2.1",
     "banner": first line of --version, "source": where it was found,
     "problem": None or why builds will fail (missing newlib or lld)}

Incomplete toolchains stay in the list, so the user sees what to install, but are never chosen by default.
"""

from __future__ import annotations

import hashlib
import re
import shutil
import tempfile
import time
from pathlib import Path

from . import settings
from .paths import EXE, IS_WIN, TOOLCHAIN_DIR
from .procs import run

_CACHE_SECONDS = 30
_cache: dict = {"t": 0.0, "list": []}

_GCC = "arm-none-eabi-gcc" + EXE


def _gcc_banner(gcc: str) -> str | None:
    code, out, _ = run([gcc, "--version"], timeout=20)
    if code != 0:
        return None
    return out.splitlines()[0].strip() if out else "?"


_USE_COMPLETE_GCC = "Użyj GCC ze STM32CubeIDE, STM32CubeCLT, Arm GNU Toolchain albo przycisku „Pobierz GCC”."


def _gcc_problem(gcc: str) -> str | None:
    """Why this GCC cannot build CortexLab benchmarks, or ``None``.

    CortexLab links with newlib-nano (``nano.specs``). GCC looks for the C library relative to its own install
    folder, and distribution packages ship it separately: ``libnewlib-arm-none-eabi`` in older releases, while
    newer Debian packages build ``gcc-arm-none-eabi`` around picolibc, which CortexLab does not support.
    """
    with tempfile.TemporaryDirectory() as tmp:
        src, out = Path(tmp) / "probe.c", Path(tmp) / "probe.i"
        src.write_text("#include <stdint.h>\n#include <string.h>\n#ifdef __PICOLIBC__\nCL_PICOLIBC\n#endif\n")
        code, _, _ = run([gcc, "-E", "-P", str(src), "-o", str(out)], timeout=20)
        picolibc = code == 0 and out.exists() and "CL_PICOLIBC" in out.read_text(encoding="utf-8", errors="replace")
    if code != 0:
        return (
            "brak biblioteki C dla arm-none-eabi (stdint.h). Jeśli dystrybucja ma pakiet libnewlib-arm-none-eabi, "
            "doinstaluj go. Jeśli koliduje on z gcc-arm-none-eabi (Debian testing i unstable), ten GCC używa "
            "picolibc, której CortexLab nie obsługuje. " + _USE_COMPLETE_GCC
        )
    if picolibc:
        return "ten GCC używa biblioteki picolibc, a CortexLab linkuje z newlib-nano. " + _USE_COMPLETE_GCC
    code, out_text, _ = run([gcc, "-print-file-name=nano.specs"], timeout=20)
    found = out_text.strip().splitlines()[-1] if code == 0 and out_text.strip() else ""
    if not (Path(found).is_absolute() and Path(found).exists()):
        return "brak newlib-nano (nano.specs), z którym CortexLab linkuje programy testowe. " + _USE_COMPLETE_GCC
    return None


# GNU as 2.39 to 2.42 (Arm GNU Toolchain 12.2 to 13.3, gcc-arm-none-eabi of Ubuntu 24.04) encodes two Helium
# instructions wrongly: VQSHRNB as the rounding VQRSHRNB, and the Q form of VCVTB/VCVTT.F16.F32 with bit 4 set, which
# is UNDEFINED. Programs built this way give the same wrong results on the hardware as in the emulator. The probe
# assembles both instructions and looks for their correct encodings (Armv8.1-M ARM; GNU as 2.44, LLVM).
_MVE_PROBE = (
    ("vqshrnb.s16 q0, q0, #4", "VQSHRNB/VQSHRUNB (zaokrągla jak VQRSHRNB)", bytes.fromhex("8cee400f")),
    ("vcvtb.f16.f32 q0, q0", "VCVTB/VCVTT.F16.F32 (instrukcja niezdefiniowana)", bytes.fromhex("3fee010e")),
)
_mve_cache: dict[str, str | None] = {}


def _gcc_mve_problem(gcc: str) -> str | None:
    """Helium instructions this GCC's assembler encodes wrongly, as a sentence, or ``None``."""
    try:
        key = f"{gcc}:{Path(gcc).stat().st_mtime_ns}"
    except OSError:
        key = gcc
    if key in _mve_cache:
        return _mve_cache[key]
    with tempfile.TemporaryDirectory() as tmp:
        src, obj = Path(tmp) / "mve.s", Path(tmp) / "mve.o"
        src.write_text(".syntax unified\n.thumb\n" + "\n".join(p[0] for p in _MVE_PROBE) + "\n", encoding="utf-8")
        code, _, _ = run(
            [gcc, "-c", "-mcpu=cortex-m55", "-mthumb", "-mfloat-abi=hard", str(src), "-o", str(obj)], timeout=20
        )
        data = obj.read_bytes() if code == 0 and obj.exists() else None
    bad = [label for _, label, good in _MVE_PROBE if data is not None and good not in data]
    problem = (
        "asembler tego GCC (GNU as 2.39–2.42) źle koduje instrukcje Helium: "
        + ", ".join(bad)
        + ". Program dla Cortex-M55 z tymi instrukcjami da złe wyniki także na sprzęcie, nie tylko w emulatorze. "
        "Dla Cortex-M55 użyj GCC 14 lub nowszego albo clang."
        if bad
        else None
    )
    _mve_cache[key] = problem
    return problem


def _clang_problem(clang: str) -> str | None:
    """Why this clang cannot link CortexLab benchmarks (they need ``ld.lld``), or ``None``."""
    code, out, _ = run([clang, "-print-prog-name=ld.lld"], timeout=20)
    found = out.strip().splitlines()[-1] if code == 0 and out.strip() else "ld.lld"
    if (Path(found).is_absolute() and Path(found).exists()) or shutil.which(found):
        return None
    return "brak linkera lld (ld.lld). W Debianie i Ubuntu doinstaluj pakiet lld."


def _clang_banner(clang: str) -> str | None:
    """Return the clang banner when it can target Thumb (needs the ARM backend)."""
    code, out, _ = run([clang, "--version"], timeout=20)
    if code != 0:
        return None
    _, targets, _ = run([clang, "-print-targets"], timeout=20)
    if "thumb" not in targets:
        return None
    return out.splitlines()[0].strip()


def _search_roots() -> list[tuple[str, str, str]]:
    """(root folder, glob pattern, label) for the usual GCC install locations."""
    home = Path.home()
    roots: list[tuple[str, str, str]] = []
    if IS_WIN:
        st_roots = [
            "C:/ST",
            "D:/ST",
            "C:/Program Files/STMicroelectronics",
            "C:/Program Files (x86)/STMicroelectronics",
            str(home / "AppData/Local/Programs"),
        ]
        for root in st_roots:
            roots += [
                (
                    root,
                    "STM32CubeIDE*/STM32CubeIDE/plugins/com.st.stm32cube.ide.mcu.externaltools."
                    "gnu-tools-for-stm32*/tools/bin/arm-none-eabi-gcc.exe",
                    "STM32CubeIDE",
                ),
                (root, "STM32CubeCLT*/GNU-tools-for-STM32/bin/arm-none-eabi-gcc.exe", "STM32CubeCLT"),
            ]
        arm_roots = [
            "C:/Program Files (x86)/GNU Arm Embedded Toolchain",
            "C:/Program Files/Arm GNU Toolchain arm-none-eabi",
            "C:/Program Files (x86)/Arm GNU Toolchain arm-none-eabi",
            "C:/Program Files/Arm",
        ]
        roots += [(root, "**/bin/arm-none-eabi-gcc.exe", "ARM GNU Toolchain") for root in arm_roots]
    else:
        for root in ["/opt/st", str(home / "st"), "/Applications"]:
            roots += [
                (
                    root,
                    "stm32cubeide*/plugins/com.st.stm32cube.ide.mcu.externaltools.gnu-tools-for-stm32*/tools/bin/"
                    "arm-none-eabi-gcc",
                    "STM32CubeIDE",
                ),
                (
                    root,
                    "STM32CubeIDE.app/Contents/Eclipse/plugins/com.st.stm32cube.ide.mcu.externaltools."
                    "gnu-tools-for-stm32*/tools/bin/arm-none-eabi-gcc",
                    "STM32CubeIDE",
                ),
                (root, "stm32cubeclt*/GNU-tools-for-STM32/bin/arm-none-eabi-gcc", "STM32CubeCLT"),
            ]
        for root in ["/opt", "/usr/local", str(home / "opt"), "/Applications/ArmGNUToolchain"]:
            roots += [
                (root, "*arm-none-eabi*/bin/arm-none-eabi-gcc", "ARM GNU Toolchain"),
                (root, "*/arm-none-eabi/bin/arm-none-eabi-gcc", "ARM GNU Toolchain"),
            ]
    roots.append((str(TOOLCHAIN_DIR), "*/bin/" + _GCC, "pobrany przez CortexLab"))
    roots.append((str(TOOLCHAIN_DIR), "*/*/bin/" + _GCC, "pobrany przez CortexLab"))
    return roots


def _candidate_gcc_paths() -> list[tuple[str, str]]:
    found: list[tuple[str, str]] = []
    on_path = shutil.which("arm-none-eabi-gcc")
    if on_path:
        found.append((on_path, "PATH"))
    for root, pattern, label in _search_roots():
        base = Path(root)
        if not base.exists():
            continue
        try:
            found += [(str(p), label) for p in sorted(base.glob(pattern))]
        except OSError:
            continue
    return found


def _resolve_gcc(path: str) -> Path:
    """Accept a path to the gcc binary, to its ``bin`` folder or to the toolchain root."""
    p = Path(path)
    if p.is_dir():
        p = p / _GCC if (p / _GCC).exists() else p / "bin" / _GCC
    return p


def _short_id(kind: str, key: str) -> str:
    return f"{kind}:" + hashlib.md5(key.encode()).hexdigest()[:8]


def _version(banner: str) -> str:
    m = re.search(r"(\d+\.\d+\.\d+)", banner)
    return m.group(1) if m else banner


def detect(force: bool = False) -> list[dict]:
    """List working toolchains: GCC first (custom paths, PATH, IDEs, downloaded), then clang."""
    if not force and time.time() - _cache["t"] < _CACHE_SECONDS:
        return _cache["list"]
    seen: set[str] = set()
    found: list[dict] = []
    candidates = [(p, "własna ścieżka") for p in settings.load()["custom_toolchains"]] + _candidate_gcc_paths()
    for raw, source in candidates:
        gcc = _resolve_gcc(raw)
        if not gcc.exists():
            continue
        key = str(gcc.resolve())
        if key in seen:
            continue
        seen.add(key)
        banner = _gcc_banner(str(gcc))
        if banner:
            found.append(
                {
                    "id": _short_id("gcc", key),
                    "kind": "gcc",
                    "path": str(gcc),
                    "version": _version(banner),
                    "banner": banner,
                    "source": source,
                    "problem": _gcc_problem(str(gcc)),
                    "mve_problem": _gcc_mve_problem(str(gcc)),
                }
            )
    clang = shutil.which("clang")
    if clang:
        banner = _clang_banner(clang)
        if banner:
            found.append(
                {
                    "id": _short_id("clang", clang),
                    "kind": "clang",
                    "path": clang,
                    "version": _version(banner),
                    "banner": banner,
                    "source": "PATH (clang + lld)",
                    "problem": _clang_problem(clang),
                }
            )
    _cache.update(t=time.time(), list=found)
    return found


def get(tc_id: str | None) -> dict:
    """Return the requested toolchain, else the saved default, else the first complete GCC, else anything."""
    available = detect()
    if not available:
        raise RuntimeError(
            "Nie znaleziono kompilatora ARM. Pobierz GCC w Ustawieniach albo wskaż ścieżkę do arm-none-eabi-gcc."
        )
    wanted = [tc_id, settings.load().get("default_toolchain")]
    for want in wanted:
        if want:
            match = next((t for t in available if t["id"] == want), None)
            if match:
                return match
    complete = [t for t in available if not t.get("problem")] or available
    return next((t for t in complete if t["kind"] == "gcc"), complete[0])


def tool_path(tc: dict, name: str) -> str:
    """Path of a binutils tool (``nm``, ``objdump``…) that matches the toolchain."""
    if tc["kind"] == "gcc":
        gcc = Path(tc["path"])
        return str(gcc.with_name(gcc.name.replace("gcc", name)))
    return shutil.which("llvm-" + name) or name
