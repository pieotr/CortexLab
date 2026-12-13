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
_WITH_VALUE = {
    "-wrapper",
    "-B",
    "-o",
    "-MF",
    "-MJ",
    "-dumpdir",
    "-dumpbase",
    "-auxbase",
    "-aux-info",
    "-specs",
    "--specs",
    "--config",
    "-dependency-dot",
    "-dependency-file",
    "-serialize-diagnostics",
    "-gcc-toolchain",
}
_WRITE_PREFIXES = (
    "-o",
    "-MF",
    "-MJ",
    "-dumpdir",
    "-dumpbase",
    "-auxbase",
    "-aux-info",
    "-save-temps",
    "-time=",
    "-fcompare-debug",
    "-fdump-ada-spec",
    "-dependency-dot",
    "-dependency-file",
    "-serialize-diagnostics",
)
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
    "-fdeps-file",
    "-fproc-stat-report",
)
#: ``--name`` options of the GCC and clang drivers. GCC also takes a unique abbreviation (``--sav`` is
#: ``--save-temps``), so a name that starts one of these counts as well.
_DRIVER_LONG = {
    "output": _WRITE,
    "save-temps": _WRITE,
    "dumpdir": _WRITE,
    "dumpbase": _WRITE,
    "serialize-diagnostics": _WRITE,
    "prefix": _EXEC,
    "config": _EXEC,
    "ld-path": _EXEC,
    "gcc-toolchain": _EXEC,
    "gcc-install-dir": _EXEC,
    "wrapper": _EXEC,
    "specs": _SPECS,
}
#: Long options of GNU ld and lld that write a file or run code. Both linkers take them after one dash or two, and
#: GNU ld also takes a unique abbreviation (``--outp`` is ``--output``, ``-Ma`` is ``-Map``).
_LD_LONG = {
    "output": _WRITE,
    "out-implib": _WRITE,
    "dependency-file": _WRITE,
    "map": _WRITE,
    "reproduce": _WRITE,
    "why-extract": _WRITE,
    "print-archive-stats": _WRITE,
    "print-symbol-order": _WRITE,
    "time-trace-file": _WRITE,
    "opt-remarks-filename": _WRITE,
    "lto-obj-path": _WRITE,
    "lto-cs-profile-file": _WRITE,
    "lto-cs-profile-generate": _WRITE,
    "thinlto-cache-dir": _WRITE,
    "thinlto-index-only": _WRITE,
    "thinlto-emit-index-files": _WRITE,
    "thinlto-emit-imports-files": _WRITE,
    "save-temps": _WRITE,
    "pdb": _WRITE,
    "error-handling-script": _EXEC,
}
#: Options of the compiler proper (cc1, clang -cc1) reached through ``-Xclang``, ``-Wp,`` and ``-Xpreprocessor``
#: that run code or write a file; ``_CC1_NAME_RE`` catches the rest of the writers by their name.
_CLANG_CC1 = (
    "-load",
    "-add-plugin",
    "-plugin",
    "-dependency-file",
    "-dependency-dot",
    "-header-include-file",
    "-diagnostic-log-file",
    "-serialize-diagnostic-file",
    "-stats-file",
    "-opt-record-file",
    "-split-dwarf-output",
    "-module-dependency-dir",
    "-o",
)
_CC1_NAME_RE = re.compile(r"(^|[-_])(file|filename|dir|directory|output|plugin|load|path)([-_]|$)")
#: cc1 options that only name a place to read from or a path to record (include folders, prefix maps).
_CC1_READ_RE = re.compile(r"^-(i[a-z]|f(debug|macro|file|profile|coverage)-prefix-map|fdebug-compilation-dir)")


def _plugin(arg: str) -> bool:
    return "plugin" in arg.lower() and arg not in ("-fuse-linker-plugin", "-fno-use-linker-plugin")


def _long_name(arg: str) -> str:
    """``--Name=value`` → ``name`` (the option name without dashes and value, in lower case)."""
    return arg.lstrip("-").split("=", 1)[0].lower()


def _long_full(arg: str, table: dict[str, str], min_len: int) -> str | None:
    """The name in ``table`` that an option names, starts with or abbreviates (``--outp`` → ``output``), or ``None``."""
    name = _long_name(arg)
    if len(name) < min_len:
        return None
    return next((full for full in table if full.startswith(name) or name.startswith(full)), None)


def _long_hit(arg: str, table: dict[str, str], min_len: int) -> str | None:
    """Reason from ``table`` for an option whose name is one of its names, starts with one, or abbreviates one."""
    full = _long_full(arg, table, min_len)
    return table[full] if full else None


def _linker_arg(arg: str) -> str | None:
    if arg.startswith("@"):
        return _RESPONSE
    if _plugin(arg):
        return _EXEC
    if not arg.startswith("-"):  # an input file or the value of the previous option
        return None
    if arg.startswith("-o"):  # -o file, -ofile (also -oformat: one dash and "o" is the short option there)
        return _WRITE
    # one dash and one letter is a short option (-M prints the map to the terminal); longer names are long options
    return _long_hit(arg, _LD_LONG, 1 if arg.startswith("--") else 2)


def _assembler_arg(arg: str) -> str | None:
    if arg.startswith("@"):
        return _RESPONSE
    if arg.startswith("-o") or (arg.startswith("-a") and "=" in arg):  # object file, listing -a[cdhlmns]=file
        return _WRITE
    # --MD file (dependencies); GNU as reads long options after one dash too (-MD) and takes abbreviations (--M)
    name = _long_name(arg) if arg.startswith("-") else ""
    if name == "md" or arg.startswith("--MD") or (arg.startswith("--") and name == "m"):
        return _WRITE
    return None


def _cc1_arg(arg: str) -> str | None:
    """Why an option given straight to the compiler proper (``-Wp,``, ``-Xpreprocessor``, ``-Xclang``) is not
    allowed. GCC's cc1 and clang's cc1 take more options than the drivers, plugins (``-load``) among them."""
    if arg.startswith(_CLANG_CC1):
        return _EXEC if _plugin(arg) or arg.startswith("-load") else _WRITE
    reason = _reason(arg)
    if reason:
        return reason
    if arg.startswith("-M") and arg not in ("-MT", "-MQ", "-MP") and not arg.startswith(("-MT", "-MQ")):
        return _WRITE  # -MD file, -MMD file, -MF file
    name = re.match(r"-([a-z][a-z0-9_-]+)", arg)
    if name and _CC1_NAME_RE.search(name.group(1)) and not _CC1_READ_RE.match(arg):
        return _WRITE
    return None


def _mllvm_reason(value: str) -> str | None:
    """Why an LLVM option (``-mllvm value``) is not allowed: those that name a file or folder write there."""
    return _WRITE if re.search(r"file|dir|output|plugin|load|path", value, re.I) else None


def _part_reasons(check, parts: list[str]) -> list[tuple[int, int, str]]:
    """``(index, count, reason)`` of the parts of ``-Wl,a,b`` (``-Wa,``, ``-Wp,``) that are not allowed; count 2
    when the part takes the next part as its value (``-Map,fw.map``, ``-mllvm,-info-output-file=x``)."""
    out = []
    i = 0
    while i < len(parts):
        part = parts[i]
        nxt = parts[i + 1] if i + 1 < len(parts) else None
        if check is _cc1_arg and part == "-mllvm":
            reason = _mllvm_reason(nxt or "")
            if reason:
                out.append((i, 2, reason))
            i += 2
            continue
        reason = check(part)
        if reason:
            joined = "=" in part or (part.startswith("-o") and part != "-o" and not part.startswith("--"))
            count = 2 if nxt is not None and not joined and not nxt.startswith("-") else 1
            out.append((i, count, reason))
            i += count
            continue
        i += 1
    return out


_PASS_THROUGH = {"-Wl,": _linker_arg, "-Wa,": _assembler_arg, "-Wp,": _cc1_arg}
#: Options whose next argument goes to another program: the check for that argument.
_X_OPTIONS = {"-Xlinker": _linker_arg, "-Xassembler": _assembler_arg, "-Xpreprocessor": _cc1_arg, "-Xclang": _cc1_arg}


def _x_option(arg: str) -> str | None:
    """``-Xlinker``… for ``arg``, also for GCC's ``--for-linker``/``--for-assembler`` (and their abbreviations)."""
    if arg in _X_OPTIONS:
        return arg
    if arg.startswith("--") and "=" not in arg and len(arg) > 2:
        name = arg[2:]
        if "for-linker".startswith(name) and len(name) >= 5:
            return "-Xlinker"
        if "for-assembler".startswith(name) and len(name) >= 5:
            return "-Xassembler"
    return None


def _reason(arg: str) -> str | None:
    """Why ``arg`` (one argument of a compiler command line) is not allowed, or ``None``."""
    if arg.startswith("@"):
        return _RESPONSE
    if arg == "-wrapper" or arg.startswith(("-B", "--config", "-ccc-", "--ld-path", "-gcc-toolchain")) or _plugin(arg):
        return _EXEC
    if arg in ("-load",) or arg.startswith("-load="):
        return _EXEC
    if arg.startswith("-fuse-ld=") and re.search(r"[\\/]", arg):
        return _EXEC
    if arg in ("-specs", "--specs") or (arg.startswith(("-specs=", "--specs=")) and not _GCC_SPECS_RE.match(arg)):
        return _SPECS
    if arg.startswith("--for-linker=") or arg.startswith("--for-assembler="):  # GCC: -Xlinker/-Xassembler value
        value = arg.split("=", 1)[1]
        return (_linker_arg if arg.startswith("--for-linker") else _assembler_arg)(value) or None
    if arg.startswith("--") and not _GCC_SPECS_RE.match(arg):
        hit = _long_hit(arg, _DRIVER_LONG, 1)
        if hit:
            return hit
    if arg.startswith(_WRITE_PREFIXES) or (arg.startswith(_WRITE_F) and "=" in arg):
        return _WRITE
    if arg.startswith("-fdiagnostics-format=") and arg.endswith("-file"):
        return _WRITE
    if arg.startswith("-mllvm="):  # clang: the same as -mllvm value
        return _mllvm_reason(arg[len("-mllvm=") :])
    sub = _PASS_THROUGH.get(arg[:4])
    if sub:
        found = _part_reasons(sub, arg[4:].split(","))
        return found[0][2] if found else None
    return None


def _value_reason(option: str, value: str) -> str | None:
    """Why the separate value of ``-Xlinker``, ``-Xclang``, ``-mllvm``… is not allowed, or ``None``."""
    if option == "-mllvm":
        return _mllvm_reason(value)
    check = _X_OPTIONS.get(option)
    return check(value) if check else None


def _takes_value(arg: str) -> bool:
    """True when a refused ``arg`` takes the next argument as its value (``-o file``, ``--output file``)."""
    if arg in _WITH_VALUE:
        return True
    if not arg.startswith("--") or "=" in arg:
        return False
    return _long_full(arg, _DRIVER_LONG, 1) not in (None, "save-temps")


def unsafe_flags(args: list[str]) -> list[tuple[int, int, str]]:
    """``(index, count, reason)`` of each argument (with its separate value) that a configuration must not use."""
    out = []
    i = 0
    while i < len(args):
        arg = args[i]
        value = args[i + 1] if i + 1 < len(args) else ""
        option = _x_option(arg)
        if option or arg == "-mllvm":
            option = option or arg
            # -Xclang -mllvm -Xclang <LLVM option> (also with -Xpreprocessor): the LLVM option is the fourth argument
            if (
                option in ("-Xclang", "-Xpreprocessor")
                and value == "-mllvm"
                and i + 3 < len(args)
                and args[i + 2] == arg
            ):
                reason = _mllvm_reason(args[i + 3])
                if reason:
                    out.append((i, 4, reason))
                i += 4
                continue
            reason = _value_reason(option, value)
            if reason:
                # -Xclang -load -Xclang x.so, -Xlinker -Map -Xlinker x.map: the value goes with the option
                pair = option != "-mllvm" and i + 3 < len(args) and args[i + 2] == arg
                count = 4 if pair and "=" not in value and not args[i + 3].startswith("-") else 2
                out.append((i, count, reason))
            i += 2
            continue
        reason = _reason(arg)
        if reason:
            count = 2 if _takes_value(arg) and i + 1 < len(args) else 1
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
    parts = arg[4:].split(",")
    drop = {j for i, count, _ in _part_reasons(_PASS_THROUGH[arg[:4]], parts) for j in range(i, i + count)}
    kept = [p for j, p in enumerate(parts) if j not in drop]
    return arg[:4] + ",".join(kept) if kept else None


def drop_unsafe_flags(args: list[str]) -> list[str]:
    """``args`` without the flags ``unsafe_flags`` names (used for command lines taken from a project)."""
    skip: set[int] = set()
    cleaned: dict[int, str | None] = {}
    for i, count, _ in unsafe_flags(args):
        if args[i][:4] in _PASS_THROUGH:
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
