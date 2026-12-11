#!/usr/bin/env python3
"""Generate ui/js/data/cmsis_catalog.js: CMSIS-DSP functions (signature, group, Doxygen brief, parameters).

Descriptions come from the Doxygen comments of the vendored headers; functions declared without a
comment take it from the definition in the library sources.

Usage: python tools/gen_cmsis_catalog.py
"""

from __future__ import annotations

import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INC = ROOT / "third_party/CMSIS-DSP/Include/dsp"
SOURCES = ROOT / "third_party/CMSIS-DSP/Source"
OUT = ROOT / "ui/js/data/cmsis_catalog.js"
GROUPS = {
    "basic_math_functions": "Matematyka podstawowa (wektory)",
    "fast_math_functions": "Szybka matematyka (sin, cos, sqrt, exp, log)",
    "complex_math_functions": "Liczby zespolone",
    "filtering_functions": "Filtry (FIR, IIR/biquad, LMS, korelacja, konwolucja)",
    "matrix_functions": "Macierze",
    "transform_functions": "Transformaty (FFT, DCT, MFCC)",
    "controller_functions": "Sterowanie (PID, Clarke, Park)",
    "statistics_functions": "Statystyka",
    "support_functions": "Wsparcie (konwersje Q, kopiowanie, sortowanie)",
    "interpolation_functions": "Interpolacja",
    "bayes_functions": "Klasyfikator Bayesa",
    "svm_functions": "SVM",
    "distance_functions": "Odległości",
    "quaternion_math_functions": "Kwaterniony",
    "window_functions": "Okna (Hann, Hamming, Blackman…)",
    "utils": "Narzędzia",
}
_DOC_DECL = re.compile(r"/\*\*((?:(?!\*/).)*)\*/\s*((?:[A-Za-z_][\w\s\*]*?)\s+(arm_\w+)\s*\(([^;{]*?)\)\s*[;{])", re.S)
_DOC_DEF = re.compile(r"/\*\*((?:(?!\*/).)*)\*/\s*(?:ARM_DSP_ATTRIBUTE\s+)?[A-Za-z_][\w\s\*]*?\b(arm_\w+)\s*\(", re.S)
_PLAIN_DECL = re.compile(r"(?:^|\n)\s*((?:extern\s+)?[A-Za-z_][\w\s\*]*?\s+\**(arm_\w+)\s*\(([^;{]*?)\)\s*;)")
_PARAM = re.compile(r"@param(?:\[(in, ?out|inout|in|out)\w*\])?\s+(\w+)\s+(.*?)(?=@param|@return|@par|\Z)", re.S)
_TYPE = re.compile(r"_(f64|f32|q63|q31|q15|q7|u8|u32)(?:_|$)")


def squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def parse_doc(doc: str) -> tuple[str, list[dict], str]:
    """Brief, parameters and return description of a Doxygen comment."""
    text = re.sub(r"^\s*\*\s?", "", doc, flags=re.M)
    brief = re.search(r"@brief\s+(.*?)(?=\n\s*\n|@param|@return|@par|\Z)", text, re.S)
    brief_text = squash(brief.group(1)) if brief else squash(text.strip().split("\n\n")[0])[:240] if text else ""
    params = [
        {
            "dir": {"inout": "in,out", "in, out": "in,out"}.get(m.group(1), m.group(1) or ""),
            "name": m.group(2),
            "desc": squash(m.group(3))[:160],
        }
        for m in _PARAM.finditer(text)
    ]
    ret = re.search(r"@return\s+(.*?)(?=@par|@param|\Z)", text, re.S)
    return brief_text, params, squash(ret.group(1))[:200] if ret else ""


def entry(name: str, group: str, signature: str, doc: str) -> dict:
    brief, params, ret = parse_doc(doc)
    sig = squash(signature).rstrip("{").strip()
    sig = re.sub(r"\b(ARM_DSP_ATTRIBUTE|__STATIC_FORCEINLINE|__STATIC_INLINE)\s*", "", sig)
    if not sig.endswith(";"):
        sig += ";"
    kind = _TYPE.search(name)
    return {
        "n": name,
        "g": group,
        "t": kind.group(1) if kind else "",
        "b": brief[:300],
        "s": sig[:400],
        "p": params[:8],
        "r": ret,
    }


def headers():
    return [h for h in sorted(INC.glob("*.h")) if h.stem in GROUPS]


# Macros whose value is known for every Cortex-M build: the Neon (Cortex-A) branches of the headers declare other
# signatures (e.g. arm_cfft_f32 with pIn, pOut and pBuffer) and must not reach the catalog. Everything else (Helium,
# MFCC options) is unknown, and both branches are kept, as before.
_FALSE_MACROS = {"ARM_MATH_NEON", "ARM_MATH_NEON_EXPERIMENTAL", "DOXYGEN"}
_HELIUM_MACROS = {"ARM_MATH_MVEF", "ARM_MATH_MVEI", "ARM_MATH_HELIUM"}
_DEFINED = re.compile(r"defined\s*\(\s*(\w+)\s*\)|defined\s+(\w+)")


def _cond_value(expr: str, assume: dict[str, bool]) -> bool | None:
    """Value of a preprocessor condition when the macros in ``assume`` are fixed and the rest may be anything
    (``None``: depends on them, or the condition is not a plain ``defined()`` expression)."""
    names = sorted({a or b for a, b in _DEFINED.findall(expr)} - assume.keys())
    py = re.sub(r"!(?!=)", " not ", expr.replace("&&", " and ").replace("||", " or "))
    results = set()
    for bits in range(1 << len(names)):
        env = dict(assume, **{n: bool(bits >> i & 1) for i, n in enumerate(names)})
        code = _DEFINED.sub(lambda m, env=env: str(env[m.group(1) or m.group(2)]), py)
        if not code.strip() or not re.fullmatch(r"(?:\s|\(|\)|True|False|and|or|not)*", code):
            return None
        results.add(bool(eval(code, {"__builtins__": {}})))  # only True/False/and/or/not and parentheses
    return results.pop() if len(results) == 1 else None


def cortex_m_view(text: str) -> tuple[str, set[str]]:
    """Header text without the branches that a Cortex-M build never compiles (Neon), and the names of functions
    declared only for Helium (``#if defined(ARM_MATH_MVEF) ...``)."""
    out: list[str] = []
    helium_only: set[str] = set()
    known = {m: False for m in _FALSE_MACROS}
    no_helium = {**known, **{m: False for m in _HELIUM_MACROS}}
    # per open #if: [branch active, an earlier branch is known true, all earlier branches are known false,
    # Helium-only, the #if condition is known]
    stack: list[list[bool]] = []
    for line in text.split("\n"):
        d = re.match(r"\s*#\s*(if|ifdef|ifndef|elif|else|endif)\b(.*)", line)
        if not d:
            if all(f[0] for f in stack):
                out.append(line)
                if any(f[3] for f in stack):
                    helium_only.update(re.findall(r"\b(arm_\w+)\s*\(", line))
            continue
        kind, expr = d.group(1), re.sub(r"/\*.*|//.*", "", d.group(2)).strip()
        if kind in ("ifdef", "ifndef"):
            expr = ("" if kind == "ifdef" else "!") + f"defined({expr})"
        if kind in ("if", "ifdef", "ifndef"):
            val = _cond_value(expr, known)
            helium = val is not False and _cond_value(expr, no_helium) is False
            stack.append([val is not False, val is True, val is False, helium, val is not None])
        elif kind == "elif" and stack:
            f = stack[-1]
            val = False if f[1] else _cond_value(expr, known)
            if not f[2] and val is True:
                val = None
            stack[-1] = [val is not False, f[1] or val is True, f[2] and val is False, False, f[4]]
        elif kind == "else" and stack:
            f = stack[-1]
            stack[-1] = [not f[1], f[1], f[2], False, f[4]]
        frame = stack.pop() if kind == "endif" and stack else stack[-1] if stack else None
        if not (frame and frame[4]):  # a resolved #if/#else/#endif would separate a Doxygen comment from its function
            out.append(line)
    return "\n".join(out), helium_only


def collect() -> list[dict]:
    funcs: dict[str, dict] = {}
    texts = {h: cortex_m_view(h.read_text(encoding="utf-8", errors="replace")) for h in headers()}
    helium_only = set().union(*(h for _, h in texts.values()))
    for header, (text, _) in texts.items():  # declarations with a Doxygen comment in the header
        for m in _DOC_DECL.finditer(text):
            name = m.group(3)
            if "_f16" not in name and not name.endswith("_mve"):
                funcs.setdefault(name, entry(name, header.stem, m.group(2), m.group(1)))
    source_docs: dict[str, str] = {}
    for src in sorted(SOURCES.rglob("*.c")):
        for m in _DOC_DEF.finditer(cortex_m_view(src.read_text(encoding="utf-8", errors="replace"))[0]):
            source_docs.setdefault(m.group(2), m.group(1))
    for header, (text, _) in texts.items():  # plain declarations: description from the definition
        text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
        for m in _PLAIN_DECL.finditer(text):
            name = m.group(2)
            if name not in funcs and "_f16" not in name and "dynamic" not in name:
                funcs[name] = entry(name, header.stem, m.group(1), source_docs.get(name, ""))
    for name in helium_only & funcs.keys():
        f = funcs[name]
        f["b"] = (f["b"] + " " if f["b"] else "") + "Helium (MVE) build only: ARM_MATH_MVEF/ARM_MATH_MVEI."
    return list(funcs.values())


def main() -> None:
    funcs = collect()
    data = json.dumps({"groups": GROUPS, "funcs": funcs}, ensure_ascii=False, separators=(",", ":"))
    OUT.write_text(
        "/* CortexLab: katalog funkcji CMSIS-DSP (Apache-2.0). Plik generowany przez tools/gen_cmsis_catalog.py. */\n"
        f"(function(CL){{CL.CMSIS_CATALOG={data};}})"
        "(typeof window!=='undefined'?(window.CL=window.CL||{}):(global.CL=global.CL||{}));\n",
        encoding="utf-8",
    )
    print(len(funcs), "funkcji,", OUT.stat().st_size // 1024, "KiB")
    print(dict(Counter(f["g"] for f in funcs)))


if __name__ == "__main__":
    main()
