"""Compiler flags for one benchmark configuration.

A configuration (``cfg``) comes from the UI: ``{"id", "core", "opt", "lto", "fpu", "flags"}``.
"""

from __future__ import annotations

import re

from .cores import CORES
from .procs import split_cmd

OPT_RE = re.compile(r"^-O(0|1|2|3|s|g|z|fast)?$")


def cpu_flags(cfg: dict, tc: dict) -> list[str]:
    """``-mcpu``/``-mfpu``/``-mfloat-abi`` for the configured core. Cores without FPU are always soft."""
    core_id = cfg.get("core", "m4")
    core = dict(CORES.get(core_id, CORES["m4"]))
    if core_id == "m7" and cfg.get("fpu_sp"):
        core["fpu"] = "fpv5-sp-d16"
    flags = [f"-mcpu={core['cpu']}", "-mthumb"]
    abi = cfg.get("fpu", "hard") if core["fpu"] else "soft"
    if abi in ("hard", "softfp"):
        flags.append(f"-mfloat-abi={abi}")
        if core["fpu"] != "auto" or tc["kind"] != "clang":  # clang has no -mfpu=auto: -mcpu implies the FPU
            flags.append(f"-mfpu={core['fpu']}")
    else:
        flags.append("-mfloat-abi=soft")
    if tc["kind"] == "clang":
        flags.insert(0, "--target=arm-none-eabi")
    return flags


def opt_flags(cfg: dict, tc: dict) -> list[str]:
    """Optimisation level, LTO and extra user flags.

    ``Ofast`` is passed to GCC as ``-Ofast`` (which also enables ``-fallow-store-data-races``).
    Clang 19+ deprecates ``-Ofast``, so clang gets the documented replacement ``-O3 -ffast-math``.
    Extra flags are split like a command line of this system: on Windows backslashes stay path separators
    (``-I C:\\Users\\x\\inc``).
    """
    level = cfg.get("opt", "O2")
    flags = ["-O3", "-ffast-math"] if level == "Ofast" and tc["kind"] == "clang" else ["-" + level]
    if cfg.get("lto"):
        flags.append("-flto")
    extra = (cfg.get("flags") or "").strip()
    if extra:
        try:
            flags += split_cmd(extra, strict=True)
        except ValueError as exc:  # np. niezamknięty cudzysłów
            raise RuntimeError(f"Niepoprawne dodatkowe flagi „{extra}”: {exc}") from exc
    return flags


_DROP_WITH_VALUE = {"-o", "-MF", "-MT", "-MQ"}
_DROP_PREFIXES = ("-mcpu=", "-mfpu=", "-mfloat-abi=", "-march=", "-MF", "-MT", "-fcyclomatic", "-fstack-usage")


def filter_project_flags(args: list[str]) -> list[str]:
    """Keep includes, defines, language and warning flags from a project command line.

    Optimisation, LTO, CPU/FPU selection, dependency generation and ``-c``/``-o`` are dropped,
    because every benchmark configuration sets them itself.
    """
    out: list[str] = []
    skip_next = False
    for arg in args:
        if skip_next:
            skip_next = False
            continue
        if arg in _DROP_WITH_VALUE:
            skip_next = True
            continue
        if arg in ("-c", "-mthumb", "-marm", "-MD", "-MMD", "-MP", "-ffat-lto-objects"):
            continue
        if OPT_RE.match(arg) or arg.startswith("-flto") or arg.startswith(_DROP_PREFIXES):
            continue
        out.append(arg)
    return out
