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


# ---------------------------------------------------------------- flags that must not come from a configuration
# A configuration travels in exported project files (.json), so its extra flags may come from someone else. These
# flags would let it run programs, load code into the compiler or linker, or write files outside the build folder.
_EXEC = "pozwala uruchomić dowolny program albo wczytać obcy kod do kompilatora lub linkera"
_WRITE = "zapisuje pliki poza folderem kompilacji"
_RESPONSE = "wczytuje dalsze flagi z pliku (@plik)"
_SPECS = "plik specs może uruchamiać programy; CortexLab sam linkuje z newlib-nano (nano.specs, nosys.specs)"
#: Specs files shipped with GCC for arm-none-eabi (found in the compiler's own folders).
_GCC_SPECS_RE = re.compile(r"^--?specs=(nano|nosys|rdimon(-v2m)?|rdpmon|redboot|pid|picolibc)\.specs$")
#: Options followed by a separate value that is part of the same problem.
_WITH_VALUE = {"-wrapper", "-B", "-o", "-MF", "-dumpdir", "-dumpbase", "-auxbase", "-specs", "--specs", "--config"}
_WRITE_PREFIXES = ("-o", "-MF", "-dumpdir", "-dumpbase", "-auxbase", "-save-temps")
#: ``-f…=<path>`` options that write a file (dumps, reports, profiles, traces) wherever the path points.
_WRITE_F = (
    "-fdump-",
    "-fopt-info",
    "-fprofile-generate",
    "-fprofile-instr-generate",
    "-fcs-profile-generate",
    "-fprofile-dir",
    "-fprofile-note",
    "-fdiagnostics-add-output",
    "-fdiagnostics-set-output",
    "-ftime-trace",
    "-foptimization-record-file",
    "-fcrash-diagnostics-dir",
    "-fmodules-cache-path",
)
_LINKER_WRITE = (
    "--output",
    "--dependency-file",
    "--reproduce",
    "--why-extract",
    "--print-archive-stats",
    "--lto-obj-path",
    "--thinlto-cache-dir",
    "--out-implib",
    "--save-temps",
    "-save-temps",
)
_CLANG_CC1 = (
    "-load",
    "-add-plugin",
    "-plugin",
    "-dependency-file",
    "-header-include-file",
    "-diagnostic-log-file",
    "-stats-file",
    "-o",
)


def _plugin(arg: str) -> bool:
    return "plugin" in arg.lower() and arg not in ("-fuse-linker-plugin", "-fno-use-linker-plugin")


def _linker_arg(arg: str) -> str | None:
    if arg.startswith("@"):
        return _RESPONSE
    if _plugin(arg) or arg.startswith("--error-handling-script"):
        return _EXEC
    if arg.startswith(("-o", *_LINKER_WRITE)) or arg.lower().startswith(("-map", "--map")):
        return _WRITE
    return None


def _assembler_arg(arg: str) -> str | None:
    if arg.startswith("@"):
        return _RESPONSE
    if arg.startswith(("-o", "--MD")) or (arg.startswith("-a") and "=" in arg):
        return _WRITE
    return None


def _preprocessor_arg(arg: str) -> str | None:
    if arg.startswith("@"):
        return _RESPONSE
    if arg.startswith(("-M", "-o", "-dumpbase", "-dumpdir")):
        return _WRITE
    return None


def _reason(arg: str) -> str | None:
    """Why ``arg`` (one argument of a compiler command line) is not allowed, or ``None``."""
    if arg.startswith("@"):
        return _RESPONSE
    if arg == "-wrapper" or arg.startswith(("-B", "--config", "-ccc-", "--ld-path")) or _plugin(arg):
        return _EXEC
    if arg in ("-load",) or arg.startswith("-load="):
        return _EXEC
    if arg.startswith("-fuse-ld=") and re.search(r"[\\/]", arg):
        return _EXEC
    if arg in ("-specs", "--specs") or (arg.startswith(("-specs=", "--specs=")) and not _GCC_SPECS_RE.match(arg)):
        return _SPECS
    if arg.startswith(_WRITE_PREFIXES) or (arg.startswith(_WRITE_F) and "=" in arg):
        return _WRITE
    if arg.startswith("-fdiagnostics-format=") and arg.endswith("-file"):
        return _WRITE
    sub = {"-Wl,": _linker_arg, "-Wa,": _assembler_arg, "-Wp,": _preprocessor_arg}.get(arg[:4])
    if sub:
        return next((r for r in map(sub, arg[4:].split(",")) if r), None)
    return None


def _value_reason(option: str, value: str) -> str | None:
    """Why the separate value of ``-Xlinker``, ``-Xclang``, ``-mllvm``… is not allowed, or ``None``."""
    if option == "-Xlinker":
        return _linker_arg(value)
    if option == "-Xassembler":
        return _assembler_arg(value)
    if option == "-Xpreprocessor":
        return _preprocessor_arg(value)
    if option == "-Xclang":
        return _EXEC if value.startswith(_CLANG_CC1) else _reason(value)
    if option == "-mllvm":
        return _WRITE if re.search(r"file|dir|output|plugin|load", value, re.I) else None
    return None


def unsafe_flags(args: list[str]) -> list[tuple[int, int, str]]:
    """``(index, count, reason)`` of each argument (with its separate value) that a configuration must not use."""
    out = []
    i = 0
    while i < len(args):
        arg = args[i]
        value = args[i + 1] if i + 1 < len(args) else ""
        if arg in ("-Xlinker", "-Xassembler", "-Xpreprocessor", "-Xclang", "-mllvm"):
            reason = _value_reason(arg, value)
            if reason:
                out.append((i, 2, reason))
            i += 2
            continue
        reason = _reason(arg)
        if reason:
            count = 2 if arg in _WITH_VALUE and i + 1 < len(args) else 1
            out.append((i, count, reason))
            i += count
            continue
        i += 1
    return out


def check_user_flags(args: list[str]) -> list[str]:
    """``args`` when every one is allowed, else ``RuntimeError`` naming the first flag that is not."""
    bad = unsafe_flags(args)
    if bad:
        i, count, reason = bad[0]
        shown = " ".join(args[i : i + count])
        raise RuntimeError(
            f"Flaga „{shown}” jest niedozwolona w CortexLab: {reason}. Usuń ją z dodatkowych flag konfiguracji."
        )
    return args


def _clean_pass_through(arg: str) -> str | None:
    """``-Wl,a,b,…`` (``-Wa,``/``-Wp,``) without the parts that are not allowed (and the value of such a part:
    ``-Wl,-Map,x.map``); ``None`` when nothing is left."""
    check = {"-Wl,": _linker_arg, "-Wa,": _assembler_arg, "-Wp,": _preprocessor_arg}[arg[:4]]
    parts = arg[4:].split(",")
    kept, i = [], 0
    while i < len(parts):
        part = parts[i]
        if check(part):
            i += 2 if part in ("-o", "-Map", "--Map", "--output", "--dependency-file", "-MF", "-MD", "-MMD") else 1
            continue
        kept.append(part)
        i += 1
    return arg[:4] + ",".join(kept) if kept else None


def drop_unsafe_flags(args: list[str]) -> list[str]:
    """``args`` without the flags ``unsafe_flags`` names (used for command lines taken from a project)."""
    skip: set[int] = set()
    cleaned: dict[int, str | None] = {}
    for i, count, _ in unsafe_flags(args):
        if args[i][:4] in ("-Wl,", "-Wa,", "-Wp,"):
            cleaned[i] = _clean_pass_through(args[i])
        else:
            skip.update(range(i, i + count))
    out = []
    for i, arg in enumerate(args):
        if i in cleaned:
            arg = cleaned[i]
        if i not in skip and arg is not None:
            out.append(arg)
    return out


def opt_flags(cfg: dict, tc: dict) -> list[str]:
    """Optimisation level, LTO and extra user flags.

    ``Ofast`` is passed to GCC as ``-Ofast`` (which also enables ``-fallow-store-data-races``).
    Clang 19+ deprecates ``-Ofast``, so clang gets the documented replacement ``-O3 -ffast-math``.
    Extra flags are split like a command line of this system: on Windows backslashes stay path separators
    (``-I C:\\Users\\x\\inc``). Flags that could run programs or write files elsewhere are refused
    (``check_user_flags``): a configuration may come from an imported project file.
    """
    level = cfg.get("opt", "O2")
    if not isinstance(level, str) or not OPT_RE.match("-" + level) or level == "":
        raise RuntimeError(f"Nieznany poziom optymalizacji „{level}”. Wybierz O0, O1, O2, O3, Os, Oz, Og albo Ofast.")
    flags = ["-O3", "-ffast-math"] if level == "Ofast" and tc["kind"] == "clang" else ["-" + level]
    if cfg.get("lto"):
        flags.append("-flto")
    extra = (cfg.get("flags") or "").strip()
    if extra:
        try:
            words = split_cmd(extra, strict=True)
        except ValueError as exc:  # np. niezamknięty cudzysłów
            raise RuntimeError(f"Niepoprawne dodatkowe flagi „{extra}”: {exc}") from exc
        flags += check_user_flags(words)
    return flags


_DROP_WITH_VALUE = {"-o", "-MF", "-MT", "-MQ"}
_DROP_PREFIXES = ("-mcpu=", "-mfpu=", "-mfloat-abi=", "-march=", "-MF", "-MT", "-fcyclomatic", "-fstack-usage")


def filter_project_flags(args: list[str]) -> list[str]:
    """Keep includes, defines, language and warning flags from a project command line.

    Optimisation, LTO, CPU/FPU selection, dependency generation and ``-c``/``-o`` are dropped,
    because every benchmark configuration sets them itself; so are flags that could run programs or write files
    elsewhere (``unsafe_flags``).
    """
    out: list[str] = []
    skip_next = False
    for arg in drop_unsafe_flags(args):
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
