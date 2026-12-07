"""Detection of installed ARM compilers.

A toolchain is described by a plain dict (it is sent to the UI as JSON)::

    {"id": "gcc:1a2b3c4d", "kind": "gcc" | "clang", "path": ..., "version": "14.2.1",
     "banner": first line of --version, "source": where it was found}
"""

from __future__ import annotations

import hashlib
import re
import shutil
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
                }
            )
    _cache.update(t=time.time(), list=found)
    return found


def get(tc_id: str | None) -> dict:
    """Return the requested toolchain, else the saved default, else the first GCC, else anything."""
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
    return next((t for t in available if t["kind"] == "gcc"), available[0])


def tool_path(tc: dict, name: str) -> str:
    """Path of a binutils tool (``nm``, ``objdump``…) that matches the toolchain."""
    if tc["kind"] == "gcc":
        gcc = Path(tc["path"])
        return str(gcc.with_name(gcc.name.replace("gcc", name)))
    return shutil.which("llvm-" + name) or name
