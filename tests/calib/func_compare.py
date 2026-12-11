#!/usr/bin/env python3
"""Porównanie funkcjonalnego testu instrukcji Cortex-M4F: płytka vs emulator, słowo po słowie.

Wejście: metadane tests/calib/board/g474_func.json (generuje je tests/calib/board/gen_func.py) i dwa zrzuty bufora
wyjściowego g4_func_run (32-bitowe słowa little endian): z płytki i z emulatora CortexLab dla tego samego ELF-u.

Rozbieżności są rozdzielone na grupy:
  result        — słowo wyniku (rejestr r*/s*, adres po zapisie zwrotnym "wb", maska wykonanych warunków …),
  apsr_nzcv, apsr_q, apsr_ge, apsr_other — pola APSR (N Z C V, Q, GE[3:0], reszta bitów),
  fpscr_nzcv, fpscr_exc, fpscr_ctrl, fpscr_other — FPSCR: N Z C V, skumulowane flagi wyjątków
                  (IOC DZC OFC UFC IXC IDC), pola sterujące (AHP DN FZ RMode), reszta bitów.
Każda rozbieżność jest błędem: wykluczeń nie ma (emulator modeluje też flagi wyjątków, RMode, FZ, DN i AHP; pola
"known" i "known_fields" z metadanych w wersji 1 są pomijane).

Użycie: python3 tests/calib/func_compare.py META.json BOARD.bin EMU.bin [--all] [--json WYNIK.json]
Kod wyjścia: 0 — brak rozbieżności, 1 — są rozbieżności, 2 — złe dane wejściowe.
"""

from __future__ import annotations

import argparse
import json
import struct
import sys
from collections import Counter
from pathlib import Path

GROUPS = [
    "result",
    "apsr_nzcv",
    "apsr_q",
    "apsr_ge",
    "apsr_other",
    "fpscr_nzcv",
    "fpscr_exc",
    "fpscr_ctrl",
    "fpscr_other",
]
GROUP_PL = {
    "result": "wynik",
    "apsr_nzcv": "APSR NZCV",
    "apsr_q": "APSR Q",
    "apsr_ge": "APSR GE",
    "apsr_other": "APSR inne bity",
    "fpscr_nzcv": "FPSCR NZCV",
    "fpscr_exc": "FPSCR flagi wyjątków",
    "fpscr_ctrl": "FPSCR pola sterujące",
    "fpscr_other": "FPSCR inne bity",
}
# [DDI0403E B1.4.2] APSR, [A2.5.3] FPSCR
APSR_MASKS = [("apsr_nzcv", 0xF0000000), ("apsr_q", 0x08000000), ("apsr_ge", 0x000F0000)]
FPSCR_MASKS = [("fpscr_nzcv", 0xF0000000), ("fpscr_exc", 0x0000009F), ("fpscr_ctrl", 0x07C00000)]
APSR_BITS = {31: "N", 30: "Z", 29: "C", 28: "V", 27: "Q", 19: "GE3", 18: "GE2", 17: "GE1", 16: "GE0"}
FPSCR_BITS = {31: "N", 30: "Z", 29: "C", 28: "V", 26: "AHP", 25: "DN", 24: "FZ", 23: "RMode1", 22: "RMode0"}
FPSCR_BITS.update({7: "IDC", 4: "IXC", 3: "UFC", 2: "OFC", 1: "DZC", 0: "IOC"})


def to_words(data) -> list[int]:
    """bytes/bytearray (LE) albo lista liczb -> lista słów 32-bitowych."""
    if isinstance(data, (bytes, bytearray, memoryview)):
        b = bytes(data)
        n = len(b) // 4
        return list(struct.unpack(f"<{n}I", b[: 4 * n]))
    return [int(x) & 0xFFFFFFFF for x in data]


def split_field(field: str) -> list[tuple[str, int]]:
    if field == "apsr":
        rest = 0xFFFFFFFF
        for _, m in APSR_MASKS:
            rest &= ~m
        return APSR_MASKS + [("apsr_other", rest)]
    if field == "fpscr":
        rest = 0xFFFFFFFF
        for _, m in FPSCR_MASKS:
            rest &= ~m
        return FPSCR_MASKS + [("fpscr_other", rest)]
    return [("result", 0xFFFFFFFF)]


def bit_names(field: str, diff: int, test: dict) -> list[str]:
    names = (test.get("bits") or {}).get(field)
    table = APSR_BITS if field == "apsr" else FPSCR_BITS if field == "fpscr" else None
    out = []
    for b in range(31, -1, -1):
        if diff >> b & 1:
            if names and b < len(names) and names[b]:
                out.append(names[b])
            elif table and b in table:
                out.append(table[b])
            else:
                out.append(f"bit{b}")
    return out


def layout(meta: dict) -> list[tuple[int, int]]:
    """(indeks testu, przesunięcie pierwszego słowa) dla każdego testu."""
    off, res = 0, []
    for i, t in enumerate(meta["tests"]):
        res.append((i, off))
        off += len(t["out"])
    return res


def compare(meta: dict, board_words, emu_words) -> dict:
    board, emu = to_words(board_words), to_words(emu_words)
    tests = meta["tests"]
    total = sum(len(t["out"]) for t in tests)
    res = {
        "tests": len(tests),
        "words": meta.get("words", total),
        "layout_words": total,
        "board_words": len(board),
        "emu_words": len(emu),
        "missing_words": 0,
        "counts": dict.fromkeys(GROUPS, 0),
        "tests_failed": 0,
        "failed_forms": {},
        "mismatches": [],
    }
    failed_forms: Counter = Counter()
    for i, off in layout(meta):
        t = tests[i]
        real = False
        for j, field in enumerate(t["out"]):
            k = off + j
            if k >= len(board) or k >= len(emu):
                res["missing_words"] += 1
                continue
            b, e = board[k], emu[k]
            if b == e:
                continue
            for group, mask in split_field(field):
                d = (b ^ e) & mask
                if not d:
                    continue
                entry = {
                    "test": i,
                    "word": k,
                    "form": t["form"],
                    "cat": t["cat"],
                    "asm": t.get("asm", ""),
                    "in": t["in"],
                    "field": field,
                    "group": group,
                    "board": f"0x{b:08x}",
                    "emu": f"0x{e:08x}",
                    "bits": bit_names(field, d, t) if field in ("apsr", "fpscr") or t.get("bits") else [],
                }
                res["mismatches"].append(entry)
                res["counts"][group] += 1
                real = True
        if real:
            res["tests_failed"] += 1
            failed_forms[t["form"]] += 1
    res["failed_forms"] = dict(failed_forms.most_common())
    res["ok"] = not res["mismatches"] and not res["missing_words"]
    return res


def _fmt_entry(m: dict) -> str:
    ins = ", ".join(f"{k}={v}" for k, v in m["in"].items())
    bits = f" [{' '.join(m['bits'])}]" if m["bits"] else ""
    return (
        f"  #{m['test']} {m['form']}: {m['asm']}\n"
        f"      wejście: {ins}\n"
        f"      {m['field']}: płytka {m['board']}, emulator {m['emu']}{bits}"
    )


def report(res: dict, limit: int | None = 20) -> str:
    lines = [
        f"Test funkcjonalny: {res['tests']} testów, {res['words']} słów "
        f"(płytka: {res['board_words']}, emulator: {res['emu_words']})",
    ]
    if res["layout_words"] != res["words"]:
        lines.append(f"UWAGA: metadane niespójne — suma len(out) = {res['layout_words']}, words = {res['words']}")
    if res["missing_words"]:
        lines.append(f"UWAGA: brak {res['missing_words']} słów w jednym ze zrzutów (zrzut za krótki)")
    lines.append(f"Zgodne testy: {res['tests'] - res['tests_failed']}; z rozbieżnością: {res['tests_failed']}")
    lines.append("Rozbieżności (błędy) według pola:")
    for g in GROUPS:
        lines.append(f"  {GROUP_PL[g]:<22} {res['counts'][g]}")
    if res["failed_forms"]:
        ff = ", ".join(f"{k} ({v})" for k, v in res["failed_forms"].items())
        lines.append(f"Formy z rozbieżnościami: {ff}")
    for g in GROUPS:
        ms = [m for m in res["mismatches"] if m["group"] == g]
        if not ms:
            continue
        lines.append("")
        lines.append(f"{GROUP_PL[g]} — {len(ms)} rozbieżności:")
        for m in ms[:limit] if limit else ms:
            lines.append(_fmt_entry(m))
        if limit and len(ms) > limit:
            lines.append(f"  … i {len(ms) - limit} więcej (--all)")
    lines.append("")
    lines.append("WYNIK: zgodne" if res["ok"] else "WYNIK: są rozbieżności")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Porównanie testu funkcjonalnego: płytka vs emulator")
    ap.add_argument("meta", help="g474_func.json")
    ap.add_argument("board", help="zrzut z płytki (słowa LE)")
    ap.add_argument("emu", help="zrzut z emulatora (słowa LE)")
    ap.add_argument("--all", action="store_true", help="wszystkie rozbieżności (domyślnie 20 na grupę)")
    ap.add_argument("--json", help="zapisz pełny wynik jako JSON")
    args = ap.parse_args(argv)
    try:
        meta = json.loads(Path(args.meta).read_text(encoding="utf-8"))
        board = Path(args.board).read_bytes()
        emu = Path(args.emu).read_bytes()
    except (OSError, ValueError) as e:
        print(f"błąd: {e}", file=sys.stderr)
        return 2
    res = compare(meta, board, emu)
    print(report(res, None if args.all else 20))
    if args.json:
        Path(args.json).write_text(json.dumps(res, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
