"""Benchmark builds: user code + CortexLab harness (+ CMSIS-DSP) linked for the emulator."""

from __future__ import annotations

import concurrent.futures as cf
import hashlib
import re
import shutil
from pathlib import Path

from . import cmsis, validate
from .cores import CORES
from .flags import cpu_flags, filter_project_flags, opt_flags
from .jobs import POOL, Job
from .paths import CLANG_RUNTIME_DIR, RUNTIME_DIR, WORK_DIR
from .procs import quote_cmd, run, sanitize_name, sanitize_names
from .toolchains import get as get_toolchain
from .toolchains import tool_path

_CLANG_RUNTIME_SOURCES = ("cl_libc_min.c", "cl_softfloat_min.c")
_CXX_SUFFIXES = (".cpp", ".cc", ".cxx")
_SOURCE_SUFFIXES = (".c", *_CXX_SUFFIXES, ".s", ".S")
_HEADER_SUFFIXES = (".h", ".hpp", ".hh", ".inc")
#: File names typed in the UI are kept as they are up to this length, so #include "name.h" finds them.
_SRC_NAME_LIMIT = 120
_CLANG_CXX_NOTE = (
    "clang w CortexLab nie ma biblioteki C++ (libstdc++, libsupc++): operator new/delete, wirtualne destruktory, "
    "wyjątki, RTTI i nagłówki biblioteki standardowej C++ nie zadziałają. Kod C++ buduj z GCC."
)
_GCC_NO_CXX_NOTE = (
    "Ten GCC nie ma biblioteki C++ dla arm-none-eabi (libstdc++). W Debianie i Ubuntu doinstaluj pakiet "
    "libstdc++-arm-none-eabi-newlib albo użyj GCC ze STM32CubeIDE, STM32CubeCLT, Arm GNU Toolchain lub "
    "przycisku „Pobierz GCC”."
)
_CLANG_LIBC_NOTE = (
    "clang w CortexLab nie ma biblioteki C (newlib): są tylko nagłówki kompilatora (stdint.h, stddef.h, stdbool.h, "
    "float.h, limits.h, arm_acle.h…) i minimalne string.h oraz math.h (sqrtf, fabsf, sinf, cosf). Kod z printf, "
    "plikami, malloc i resztą biblioteki C buduj z GCC."
)
#: C library headers that clang builds do not have (clang's own stdint.h, inttypes.h… need them too).
_LIBC_HEADER_RE = re.compile(
    r"'(assert|complex|ctype|errno|fenv|inttypes|locale|malloc|setjmp|signal|stdio|stdlib|strings|time|uchar|unistd|"
    r"wchar|wctype|sys/\w+)\.h' file not found"
)
#: GNU ld 2.39+ warns about the CortexLab linker script itself (constructors keep .init_array in FLASH next to code):
#: the warning says nothing about the user's code, so the log leaves it out.
_RWX_WARNING_RE = re.compile(r"^.*warning: .*has a LOAD segment with RWX permissions\s*$", re.M)
_UNDEFINED_RE = re.compile(r"undefined reference to [`'\"]([^`'\"\n]+)[`'\"]|undefined symbol: ([^\n]+)")


def is_cxx(path) -> bool:
    return Path(path).suffix in _CXX_SUFFIXES


def cxx_flags(flags: list[str]) -> list[str]:
    """``-fno-exceptions -fno-rtti`` for C++ typed in the UI, unless its flags choose otherwise.

    Firmware for Cortex-M is normally built this way; exceptions and RTTI would add tens of kB of libstdc++.
    """
    extra = []
    if not {"-fexceptions", "-fno-exceptions"} & set(flags):
        extra.append("-fno-exceptions")
    if not {"-frtti", "-fno-rtti"} & set(flags):
        extra.append("-fno-rtti")
    return extra


def cxx_link(tc: dict) -> tuple[str, list[str]]:
    """GCC driver and extra libraries for linking C++ objects.

    The gcc driver does not link the C++ runtime (vtables of ``__cxxabiv1``, ``operator new``), so the matching
    ``g++`` is used; without one, ``-lstdc++ -lsupc++`` are added.
    """
    if "g++" in Path(tc["path"]).name:
        return tc["path"], []
    gxx = tool_path(tc, "g++")
    if gxx != tc["path"] and (Path(gxx).is_file() or (not Path(gxx).is_absolute() and shutil.which(gxx))):
        return gxx, []
    return tc["path"], ["-lstdc++", "-lsupc++"]


def undefined_symbols(linker_output: str) -> list[str]:
    """Symbols the linker could not find (GNU ld and lld), C++ names as the linker demangled them."""
    return sorted({(a or b).strip() for a, b in _UNDEFINED_RE.findall(linker_output)})


def clang_runtime_objs(tc: dict, cfg: dict) -> list[str]:
    """Minimal libc and soft-float for clang builds (clang ships no newlib). Cached per CPU/FPU flags."""
    src_hash = hashlib.sha1(b"".join((CLANG_RUNTIME_DIR / name).read_bytes() for name in _CLANG_RUNTIME_SOURCES))
    cpu = "_".join(cpu_flags(cfg, tc))
    key = f"{sanitize_name(cpu)[:40]}_{hashlib.sha1(cpu.encode()).hexdigest()[:8]}_{src_hash.hexdigest()[:8]}"
    out_dir = WORK_DIR / "clang_rt" / key
    out_dir.mkdir(parents=True, exist_ok=True)
    objs = []
    for name in _CLANG_RUNTIME_SOURCES:
        obj = out_dir / (name + ".o")
        if not obj.exists():
            cmd = [
                tc["path"],
                *cpu_flags(cfg, tc),
                "-O2",
                "-ffreestanding",
                "-fno-builtin",
                "-ffunction-sections",
                "-c",
                str(CLANG_RUNTIME_DIR / name),
                "-o",
                str(obj),
            ]
            code, out, _ = run(cmd)
            if code != 0:
                raise RuntimeError("Błąd kompilacji runtime clang: " + out)
        objs.append(str(obj))
    return objs


def _common_flags(tc: dict, cfg: dict) -> list[str]:
    flags = cpu_flags(cfg, tc) + opt_flags(cfg, tc)
    flags += ["-g", "-ffunction-sections", "-fdata-sections", "-DCL_SIM=1", "-I", str(RUNTIME_DIR)]
    if tc["kind"] == "clang":
        # without a C library: -ffreestanding keeps loops as loops (hosted clang turns the delay-line shift of the
        # qfloat example into a memmove call to the byte-copying runtime, M4F 7667 -> 44254 cycles). It also means
        # -fno-builtin; runtime/clang/include/string.h maps memcpy & co. to __builtin_ (memcpy(&v, p, 4) = one LDR).
        flags += ["-ffreestanding", "-fno-math-errno", "-I", str(CLANG_RUNTIME_DIR / "include")]
    return flags


def _project_source_flags(tc: dict, cfg: dict, project_args: list[str]) -> list[str]:
    """Flags for a file taken from a user project: keep its includes/defines, override CPU and -O."""
    flags = cpu_flags(cfg, tc) + opt_flags(cfg, tc) + filter_project_flags(project_args)
    flags += ["-g", "-DCL_SIM=1", "-I", str(RUNTIME_DIR)]
    if tc["kind"] == "clang":
        flags += ["-ffreestanding", "-I", str(CLANG_RUNTIME_DIR / "include")]
    return flags


def startup_source(cfg: dict) -> dict:
    """cl_startup.c with ``-DCL_LOB=1`` on Armv8.1-M cores: the startup then enables the loop and branch
    info cache (CCR.LOB, off after reset). GCC 14 defines ``__ARM_ARCH_8M_MAIN__`` for both v8.0-M and
    v8.1-M, so the startup cannot tell them apart by itself."""
    src = {"path": str(RUNTIME_DIR / "cl_startup.c")}
    if CORES.get(cfg.get("core", "m4"), {}).get("arch") == "armv8.1-m.main":
        src["defines"] = ["-DCL_LOB=1"]
    return src


def build_bench(
    tc: dict,
    cfg: dict,
    sources: list[dict],
    outdir: Path,
    include_dirs=(),
    defines=(),
    extra_objs=(),
    stub_src: str | None = None,
    use_cmsis: bool | None = None,
) -> dict:
    """Compile and link one benchmark ELF.

    ``sources``: ``[{"path", "flags"?: project flags, "cwd"?, "nolto"?}]``.
    Returns ``{"ok", "elf"?, "log", "cmds", "stage"?, "undefined"?}``.
    """
    outdir.mkdir(parents=True, exist_ok=True)
    log: list[str] = []
    cmds: list[str] = []
    common = _common_flags(tc, cfg)
    common += [f for d in include_dirs for f in ("-I", str(d))]
    common += ["-D" + d for d in defines]

    user_texts = []
    for src in sources:
        try:
            user_texts.append(Path(src["path"]).read_text(encoding="utf-8", errors="replace"))
        except OSError:
            pass
    if use_cmsis is None:
        use_cmsis = cmsis.available() and cmsis.uses_cmsis(user_texts)
    if use_cmsis:
        common += cmsis.compile_flags()

    harness = [startup_source(cfg), {"path": str(RUNTIME_DIR / "cl_harness.c")}]
    all_sources = harness + list(sources)
    if stub_src:
        stub_path = outdir / "cl_stubs.c"
        stub_path.write_text(stub_src, encoding="utf-8")
        all_sources.append({"path": str(stub_path), "nolto": True})

    def compile_one(i: int, src: dict):
        path = Path(src["path"])
        obj = outdir / f"{i:02d}_{sanitize_name(path.stem)}.o"
        flags = _project_source_flags(tc, cfg, src["flags"]) if src.get("flags") else list(common)
        flags += src.get("defines", [])
        if is_cxx(path) and not src.get("flags"):  # project sources keep the project's choice
            flags += cxx_flags(flags)
        if src.get("nolto"):
            flags = [f for f in flags if not f.startswith("-flto")]
        cmd = [tc["path"], *flags, "-c", str(path), "-o", str(obj)]
        code, out, _ = run(cmd, cwd=src.get("cwd"))
        return code, out, str(obj), quote_cmd(cmd), path.name

    cxx = any(is_cxx(src["path"]) for src in all_sources)
    clang_cxx = cxx and tc["kind"] == "clang"
    objs: list[str] = []
    with cf.ThreadPoolExecutor(max_workers=4) as pool:
        for code, out, obj, cmd, name in pool.map(lambda a: compile_one(*a), enumerate(all_sources)):
            cmds.append(cmd)
            if out.strip():
                log.append(f"[{name}] {out.strip()}")
            if code != 0:
                if clang_cxx and is_cxx(name) and "file not found" in out:
                    log.append(_CLANG_CXX_NOTE)
                elif tc["kind"] == "clang" and not is_cxx(name) and _LIBC_HEADER_RE.search(out):
                    log.append(_CLANG_LIBC_NOTE)
                return {"ok": False, "stage": "compile", "log": "\n".join(log), "cmds": cmds}
            objs.append(obj)

    if use_cmsis:
        try:
            extra_objs = list(extra_objs) + cmsis.objects(tc, cfg, objs[len(harness) :], user_texts, log)
        except (RuntimeError, OSError) as exc:
            log.append(str(exc))
            return {"ok": False, "stage": "cmsis", "log": "\n".join(log), "cmds": cmds}

    elf = outdir / "bench.elf"
    link = cpu_flags(cfg, tc) + opt_flags(cfg, tc)
    link += ["-T", str(RUNTIME_DIR / "cl_link.ld"), "-Wl,--gc-sections", f"-Wl,-Map={outdir / 'bench.map'}"]
    if tc["kind"] == "clang":
        link += ["-nostdlib", "-fuse-ld=lld", "-Wl,-n"]
        cmd = [tc["path"], *link, *objs, *extra_objs, *clang_runtime_objs(tc, cfg), "-o", str(elf)]
    else:
        link += ["-nostartfiles", "--specs=nano.specs", "--specs=nosys.specs"]
        if uses_float_printf(user_texts):
            link += ["-u", "_printf_float"]  # newlib-nano bez tego pomija %f/%e/%g
        driver, cxx_libs = cxx_link(tc) if cxx else (tc["path"], [])
        if cxx:  # destructors of global objects refer to __dso_handle, which -nostartfiles leaves out (crtbegin.o)
            link += ["-Wl,--defsym=__dso_handle=0"]
        cmd = [driver, *link, *objs, *extra_objs, *cxx_libs, "-lm", "-o", str(elf)]
    code, out, _ = run(cmd)
    cmds.append(quote_cmd(cmd))
    out = _RWX_WARNING_RE.sub("", out)
    if out.strip():
        log.append("[link] " + out.strip())
    if code != 0:
        if clang_cxx:
            log.append(_CLANG_CXX_NOTE)
        elif cxx and re.search(r"cannot find -l(stdc|supc)\+\+", out):
            log.append(_GCC_NO_CXX_NOTE)
        undefined = undefined_symbols(out)
        return {"ok": False, "stage": "link", "log": "\n".join(log), "cmds": cmds, "undefined": undefined}
    return {"ok": True, "elf": str(elf), "log": "\n".join(log), "cmds": cmds}


_PRINTF_RE = re.compile(r"\bv?(?:[sfd]|sn|as)?printf\s*\(")  # printf, sprintf, …, vsnprintf, vfprintf, asprintf
_FLOAT_FMT_RE = re.compile(r"%[-+ #0]*(?:\d+|\*)?(?:\.(?:\d+|\*))?l?[fFeEgGaA]")
_STRING_RE = re.compile(r'"(?:[^"\\\n]|\\.)*"')


def uses_float_printf(texts: list[str]) -> bool:
    """True when user code formats floats with printf-family functions (needs ``-u _printf_float``).

    Linkowany jest cały program: wywołanie (np. vsnprintf w log.c) i format "%f" (w main.c)
    mogą leżeć w różnych plikach. Format szukamy tylko w literałach napisowych, żeby
    komentarz w rodzaju "50% faster" nie dokładał kodu _printf_float do rozmiaru."""
    calls = any(_PRINTF_RE.search(t) for t in texts)
    return calls and any(_FLOAT_FMT_RE.search(lit) for t in texts for lit in _STRING_RE.findall(t))


def make_stubs(names: list[str]) -> str:
    """Weak stubs for symbols missing in a project benchmark (HAL handles become data arrays)."""
    lines = [
        "/* CortexLab: automatyczne stuby dla brakujących symboli (build benchmarkowy bez HAL). */",
        "#include <stdint.h>",
    ]
    for name in names:
        if not re.match(r"^[A-Za-z_]\w*$", name):  # np. foo.part.0 z LTO: nie da się zdefiniować w C
            continue
        if re.match(r"^h[a-z]+\d*$", name):
            lines.append(f"__attribute__((weak)) uint32_t {name}[64];")
        else:
            lines.append(f"__attribute__((weak)) uint32_t {name}(void) {{ return 0; }}")
    return "\n".join(lines) + "\n"


def check_fragment_request(req: dict) -> None:
    """``RequestError`` with a Polish message when a field of a build request has the wrong type or two variants
    (configurations) share an identifier: they would share a folder, and one build would overwrite the other."""
    variants = validate.items(req, "variants", "wariantów")
    configs = validate.items(req, "configs", "konfiguracji")
    twins = {
        "wariantu": "Dwa warianty mają ten sam identyfikator „{}”: jeden nadpisałby pliki i wyniki drugiego. "
        "Usuń jeden z nich.",
        "konfiguracji": "Dwie konfiguracje mają ten sam identyfikator „{}” (te same opcje). Usuń jedną z nich.",
    }
    for kind, entries in (("wariantu", variants), ("konfiguracji", configs)):
        seen: set[str] = set()
        for entry in entries:
            ident = validate.ident(entry.get("id"), kind)
            if ident in seen:
                raise validate.RequestError(twins[kind].format(ident))
            seen.add(ident)
            if kind == "wariantu":
                validate.files(entry.get("files"), f"wariantu „{ident}”")
                only = entry.get("only")
                if only is not None and not isinstance(only, list):
                    raise validate.RequestError(
                        f"Pole „only” wariantu „{ident}” musi być listą konfiguracji. " + validate.FIX_FILE
                    )
            else:
                validate.optional_text(entry, "flags", f"konfiguracji „{ident}”")
    validate.files(req.get("shared"), "wspólne")


def fragment_build(job: Job, req: dict) -> dict:
    """Build every (variant × configuration) pair of code typed into the UI."""
    check_fragment_request(req)
    tc = get_toolchain(req.get("toolchain"))
    variants, configs = req["variants"], req["configs"]
    root = WORK_DIR / "jobs" / job.id
    root.mkdir(parents=True, exist_ok=True)
    job.add_log(f"Toolchain: {tc['banner']} ({tc['source']})")
    mve_note = f"UWAGA (Cortex-M55): {tc['mve_problem']}" if tc.get("mve_problem") else ""
    if mve_note and any(x.get("core") == "m55" for x in configs + variants):
        job.add_log(mve_note)

    prepared: dict[str, tuple[Path, Path, list[dict]]] = {}
    shared = list((req.get("shared") or {}).items())
    renamed: dict[str, str] = {}
    # ids that differ only in characters a file name cannot have would share a folder and an ELF name
    vnames = _folder_names([str(v["id"]) for v in variants], "wariantów")
    cnames = _folder_names([str(c["id"]) for c in configs], "konfiguracji")
    for variant in variants:  # write the sources once, before the parallel builds
        vdir = root / vnames[str(variant["id"])]
        src_dir = vdir / "src"
        src_dir.mkdir(parents=True, exist_ok=True)
        sources = []
        files = dict(
            list((variant.get("files") or {}).items()) + shared
        )  # a shared file replaces a variant file of that name
        names = sanitize_names(files, limit=_SRC_NAME_LIMIT)
        for fname, code in files.items():
            path = src_dir / names[fname]
            path.write_text(code, encoding="utf-8")
            if path.suffix in _SOURCE_SUFFIXES:
                sources.append({"path": str(path)})
            elif path.suffix in _HEADER_SUFFIXES and path.name != fname:
                renamed[fname] = path.name
        prepared[variant["id"]] = (vdir, src_dir, sources)
    for fname, saved in renamed.items():
        job.add_log(f"UWAGA: plik „{fname}” zapisano jako „{saved}”; #include z pierwotną nazwą go nie znajdzie.")

    def one(variant: dict, cfg: dict) -> dict:
        vdir, src_dir, sources = prepared[variant["id"]]
        if variant.get("core") in CORES:  # variant pinned to one core
            cfg = dict(cfg, core=variant["core"])
        cdir = cnames[str(cfg["id"])]
        if job.cancel:  # cancelled in the UI: builds still waiting in the pool do not start
            res = {"ok": False, "stage": "cancelled", "log": "Przerwano.", "cmds": []}
        else:
            res = build_bench(tc, cfg, sources, vdir / cdir, include_dirs=[src_dir])
        name = f"{vnames[str(variant['id'])]}__{cdir}.elf"
        if res.get("ok"):
            job.add_file(res["elf"], name)
        job.advance()
        job.add_log(
            ("OK   " if res.get("ok") else "BŁĄD ")
            + f"{variant.get('name', variant['id'])} @ {cfg.get('label', cfg['id'])}"
        )
        return {
            "variant": variant["id"],
            "config": cfg["id"],
            "ok": res.get("ok", False),
            "stage": res.get("stage"),
            "log": "\n".join(x for x in (mve_note if cfg.get("core") == "m55" else "", res.get("log", "")) if x),
            "cmds": res.get("cmds", []),
            "elf": f"/api/files/{job.id}/{name}" if res.get("ok") else None,
            "undefined": res.get("undefined", []),
        }

    pairs = [(v, c) for v in variants for c in configs if not v.get("only") or c["id"] in v["only"]]
    job.total = len(pairs)
    results = [f.result() for f in [POOL.submit(one, v, c) for v, c in pairs]]
    if job.cancel:
        raise RuntimeError("Przerwano.")
    return {"toolchain": tc, "builds": results}


def _folder_names(ids: list[str], what: str) -> dict[str, str]:
    """``sanitize_name`` of each id; ``RuntimeError`` when two different ids would get the same folder."""
    try:
        return sanitize_names(ids)
    except RuntimeError as exc:
        raise RuntimeError(
            f"Identyfikatory {what} muszą się różnić także po zamianie znaków specjalnych: {exc}"
        ) from exc
