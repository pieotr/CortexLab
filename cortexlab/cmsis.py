"""On-demand compilation of the vendored CMSIS-DSP library.

Only the library files that the benchmark actually needs are compiled. Needed symbols are
taken from ``nm`` (undefined symbols of the user objects); the dependency closure is followed
until no new CMSIS symbols appear. Objects are cached per toolchain and flag set.
"""

from __future__ import annotations

import concurrent.futures as cf
import hashlib
import os
import re
import threading
from pathlib import Path

from .flags import cpu_flags, opt_flags
from .paths import CLANG_RUNTIME_DIR, CMSIS_CORE_INC, CMSIS_DSP_DIR, WORK_DIR
from .procs import run, sanitize_name
from .toolchains import tool_path

VERSION_TEXT = "CMSIS-DSP 1.18.0 + CMSIS-Core 6.4"

_index: dict | None = None
_index_lock = threading.Lock()

_FN_DEF_RE = re.compile(r"^(?:[A-Za-z_]\w*[\s*]+)+?\**\s*([A-Za-z_]\w*)\s*\(([^;{]*?)\)\s*\{", re.M | re.S)
_DATA_DEF_RE = re.compile(
    r"^(?:const\s+|static\s+)*(?:[A-Za-z_]\w*\s+)+?\**\s*([A-Za-z_]\w*)\s*(?:\[[^\]]*\]\s*)*"
    r"(?:ARM_DSP_TABLE_ATTRIBUTE\s*)?=",
    re.M,
)
#: Identifiers that can refer to CMSIS-DSP functions or tables.
IDENT_RE = re.compile(
    r"\b(arm_\w+|twiddleCoef\w*|armBitRevIndexTable\w*|armBitRevTable\w*|realCoef\w*|sinTable_\w+|sqrtTable\w*"
    r"|armRecipTable\w*|sin_cos_table\w*|cos_factors\w*|WeightsQ\w*|Weights_\w*|sinCosTable\w*|rearranged_twiddle\w*)\b"
)
_KEYWORDS = {"if", "for", "while", "switch", "return", "sizeof"}
_MACRO_DEF_RE = re.compile(r"#\s*define\s+(\w+)\(([^)]*)\)((?:[^\n]*\\\n)*[^\n]*)")


def available() -> bool:
    return (CMSIS_DSP_DIR / "Include" / "arm_math.h").exists() and CMSIS_CORE_INC.exists()


def status() -> dict:
    if not available():
        return {"available": False}
    return {"available": True, "version": VERSION_TEXT, "dir": str(CMSIS_DSP_DIR)}


def _strip_comments(text: str) -> str:
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return re.sub(r"//[^\n]*", "", text)


def _skip_source(path: Path) -> bool:
    """Skip aggregate files (``BasicMathFunctions.c``…) and half-precision sources."""
    name = path.name
    return name == path.parent.name + ".c" or name.endswith("Functions.c") or name.endswith("F16.c") or "_f16" in name


def _macro_generated(text: str, body: str) -> set[str]:
    """Names produced by token pasting, e.g. ``CFFTINIT_F32(1024, …)`` -> ``arm_cfft_init_1024_f32``."""
    names: set[str] = set()
    for macro in _MACRO_DEF_RE.finditer(text):
        mname = macro.group(1)
        params = [p.strip() for p in macro.group(2).split(",")]
        pasted = re.findall(r"\b(\w*(?:##\s*\w+\s*##?)+\w*)\s*\(", macro.group(3))
        if not pasted:
            continue
        for call in re.finditer(r"^\s*" + re.escape(mname) + r"\s*\(([^)]*)\)", body, re.M):
            args = [a.strip() for a in call.group(1).split(",")]
            for pattern in pasted:
                name = pattern
                for param, arg in zip(params, args, strict=False):
                    name = re.sub(r"\b" + re.escape(param) + r"\b", arg, name)
                name = re.sub(r"\s*##\s*", "", name)
                if re.fullmatch(r"[A-Za-z_]\w*", name):
                    names.add(name)
    return names


def index() -> dict:
    """``{"sym": symbol -> source file, "deps": source file -> referenced CMSIS identifiers}``."""
    global _index
    with _index_lock:
        if _index is not None:
            return _index
        symbols: dict[str, str] = {}
        deps: dict[str, list[str]] = {}
        if available():
            for path in sorted((CMSIS_DSP_DIR / "Source").rglob("*.c")):
                if _skip_source(path):
                    continue
                rel = path.relative_to(CMSIS_DSP_DIR).as_posix()
                text = path.read_text(encoding="utf-8", errors="replace")
                body = _strip_comments(text)
                for m in _FN_DEF_RE.finditer(body):
                    sym = m.group(1)
                    if sym not in _KEYWORDS and not sym.startswith("__"):
                        symbols.setdefault(sym, rel)
                if "CommonTables" in rel:
                    for m in _DATA_DEF_RE.finditer(body):
                        symbols.setdefault(m.group(1), rel)
                for sym in _macro_generated(text, body):
                    symbols.setdefault(sym, rel)
                deps[rel] = sorted(set(IDENT_RE.findall(body)))
        _index = {"sym": symbols, "deps": deps}
        return _index


def uses_cmsis(texts) -> bool:
    """True when source text includes a CMSIS-DSP header or calls an ``arm_*`` function."""
    for text in texts:
        if re.search(r"#\s*include\s*[<\"](arm_math\w*|dsp/\w+)\.h[>\"]", text) or re.search(
            r"\barm_[a-z0-9_]+\s*\(", text
        ):
            return True
    return False


def compile_flags() -> list[str]:
    """Include paths and defines used for user code and for the library.

    ``ARM_MATH_LOOPUNROLL`` matches the default of the official CMSIS-DSP build.
    ``CL_NO_INTRINSICS`` stops the CortexLab harness from defining its own fallbacks.
    """
    return [
        "-DARM_MATH_LOOPUNROLL",
        "-DCL_NO_INTRINSICS=1",
        "-I",
        str(CMSIS_DSP_DIR / "Include"),
        "-I",
        str(CMSIS_DSP_DIR / "PrivateInclude"),
        "-I",
        str(CMSIS_CORE_INC),
    ]


def _undefined_symbols(tc: dict, objs: list[str]) -> set[str]:
    """Undefined global symbols of ``objs`` (``gcc-nm`` understands GCC LTO objects)."""
    tools = [tool_path(tc, "gcc-nm"), tool_path(tc, "nm")] if tc["kind"] == "gcc" else [tool_path(tc, "nm")]
    for nm in tools:
        code, out, _ = run([nm, "-g"] + objs)
        if code != 0:
            continue
        defined, undefined = set(), set()
        for line in out.splitlines():
            parts = line.split()
            if len(parts) >= 2 and parts[-2] in ("U", "u"):
                undefined.add(parts[-1])
            elif len(parts) >= 3:
                defined.add(parts[-1])
        return undefined - defined
    raise RuntimeError("nm niedostępny")


def lib_flags(tc: dict, cfg: dict) -> list[str]:
    """Flags of the library objects: those of the user code (core, FPU, ``-O``, ``-flto``) plus ``-g``.

    ``-g`` gives the library DWARF lines, so the pipeline view and the ELF tab can show which line of a CMSIS-DSP
    source an instruction comes from (also after LTO). It does not change the generated code.
    With clang the library is freestanding like user code (``build._common_flags``); the 4-byte ``memcpy`` of
    ``read_q15x2`` stays one LDR thanks to the ``__builtin_memcpy`` macro in ``runtime/clang/include/string.h``.
    """
    flags = cpu_flags(cfg, tc) + opt_flags(cfg, tc) + ["-g", "-ffunction-sections", "-fdata-sections"]
    flags += compile_flags()
    if tc["kind"] == "clang":
        flags += ["-ffreestanding", "-I", str(CLANG_RUNTIME_DIR / "include")]
    return flags


_sources_hash: list[str] = []


def sources_hash() -> str:
    """Hash of the vendored CMSIS-DSP and CMSIS-Core sources (computed once, ~20 ms).

    Part of the cache key, so objects compiled from an older CMSIS-DSP are never linked after an update. Includes
    the headers of the minimal clang libc: CMSIS-DSP includes its string.h (memcpy as __builtin_memcpy).
    """
    with _index_lock:
        if not _sources_hash:
            digest = hashlib.sha1(VERSION_TEXT.encode())
            folders = [CMSIS_DSP_DIR / d for d in ("Source", "Include", "PrivateInclude")] + [CMSIS_CORE_INC]
            folders.append(CLANG_RUNTIME_DIR / "include")
            for folder in folders:
                for path in sorted(folder.rglob("*")) if folder.is_dir() else []:
                    if path.is_file() and path.suffix in (".c", ".h"):
                        digest.update(path.relative_to(folder).as_posix().encode() + b"\0" + path.read_bytes())
            _sources_hash.append(digest.hexdigest()[:12])
        return _sources_hash[0]


def cache_key(tc: dict, flags: list[str]) -> str:
    """Cache directory of the library objects: one per CMSIS sources, compiler and flag set."""
    parts = [sources_hash(), tc["path"], tc.get("version", "")] + flags
    return hashlib.sha1("|".join(parts).encode()).hexdigest()[:16]


def objects(tc: dict, cfg: dict, user_objs: list[str], user_texts: list[str], log: list[str]) -> list[str]:
    """Compile (with cache) the CMSIS-DSP files needed by ``user_objs`` and return their objects."""
    ix = index()
    sym_to_file, deps = ix["sym"], ix["deps"]
    flags = lib_flags(tc, cfg)
    cache = WORK_DIR / "cmsis_obj" / cache_key(tc, flags)
    cache.mkdir(parents=True, exist_ok=True)

    def obj_for(rel: str) -> str:
        obj = cache / (sanitize_name(rel.replace("/", "_").replace("\\", "_")) + ".o")
        if not obj.exists():
            tmp = obj.with_name(f"{obj.stem}.{os.getpid()}.{threading.get_ident()}.tmp.o")
            code, out, _ = run([tc["path"]] + flags + ["-c", str(CMSIS_DSP_DIR / rel), "-o", str(tmp)])
            if code != 0:
                tmp.unlink(missing_ok=True)  # e.g. half written when the disk filled up
                raise RuntimeError(f"Błąd kompilacji CMSIS-DSP ({rel}):\n{out[-3000:]}")
            # never replace an object another build may be linking right now: GCC LTO objects differ between
            # compilations, and swapping one under a running link gives "lto1: resolution sub id … not in object file"
            try:
                os.link(tmp, obj)
            except FileExistsError:
                pass
            except OSError:  # file system without hard links
                if not obj.exists():
                    tmp.replace(obj)
            finally:
                tmp.unlink(missing_ok=True)
        return str(obj)

    try:
        need = _undefined_symbols(tc, user_objs)
        use_nm = True
    except RuntimeError:
        need = set().union(*(set(IDENT_RE.findall(t)) for t in user_texts)) if user_texts else set()
        use_nm = False

    chosen: dict[str, str] = {}
    seen: set[str] = set()
    for _ in range(12):
        todo = sorted({rel for s in need if (rel := sym_to_file.get(s)) and rel not in chosen})
        if not todo:
            break
        with cf.ThreadPoolExecutor(max_workers=max(2, min(8, os.cpu_count() or 4))) as pool:
            chosen.update(zip(todo, pool.map(obj_for, todo), strict=True))
        seen |= need
        if use_nm:
            need = _undefined_symbols(tc, user_objs + list(chosen.values())) - seen
        else:
            need = set().union(*(set(deps.get(rel, [])) for rel in todo)) - seen
    if chosen:
        names = ", ".join(Path(r).stem for r in sorted(chosen))
        log.append(f"[CMSIS-DSP] dołączono {len(chosen)} plik(ów): {names[:600]}")
    return list(chosen.values())
