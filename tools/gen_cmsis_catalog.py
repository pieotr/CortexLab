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
_PARAM = re.compile(r"@param\[?(in|out|in,out|in, out)?\]?\s+(\w+)\s+(.*?)(?=@param|@return|@par|\Z)", re.S)
_TYPE = re.compile(r"_(f64|f32|q63|q31|q15|q7|u8|u32)(?:_|$)")


def squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def parse_doc(doc: str) -> tuple[str, list[dict], str]:
    """Brief, parameters and return description of a Doxygen comment."""
    text = re.sub(r"^\s*\*\s?", "", doc, flags=re.M)
    brief = re.search(r"@brief\s+(.*?)(?=\n\s*\n|@param|@return|@par|\Z)", text, re.S)
    brief_text = squash(brief.group(1)) if brief else squash(text.strip().split("\n\n")[0])[:240] if text else ""
    params = [
        {"dir": m.group(1) or "", "name": m.group(2), "desc": squash(m.group(3))[:160]} for m in _PARAM.finditer(text)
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


def collect() -> list[dict]:
    funcs: dict[str, dict] = {}
    for header in headers():  # declarations with a Doxygen comment in the header
        for m in _DOC_DECL.finditer(header.read_text(encoding="utf-8", errors="replace")):
            name = m.group(3)
            if "_f16" not in name and not name.endswith("_mve"):
                funcs.setdefault(name, entry(name, header.stem, m.group(2), m.group(1)))
    source_docs: dict[str, str] = {}
    for src in SOURCES.rglob("*.c"):
        for m in _DOC_DEF.finditer(src.read_text(encoding="utf-8", errors="replace")):
            source_docs.setdefault(m.group(2), m.group(1))
    for header in headers():  # plain declarations: description from the definition
        text = re.sub(r"/\*.*?\*/", "", header.read_text(encoding="utf-8", errors="replace"), flags=re.S)
        for m in _PLAIN_DECL.finditer(text):
            name = m.group(2)
            if name not in funcs and "_f16" not in name and "dynamic" not in name:
                funcs[name] = entry(name, header.stem, m.group(1), source_docs.get(name, ""))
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
