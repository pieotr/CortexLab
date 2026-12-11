#!/usr/bin/env python3
"""Generator funkcjonalnego (bit-exact) testu instrukcji Cortex-M4F: g474_func.S i g474_func.json.

Ten sam ELF wykonuje test na płytce NUCLEO-G474RE (STM32G474RE, Cortex-M4F r0p1, FPv4-SP-D16, rozszerzenie DSP) i w
emulatorze CortexLab; func_compare.py porównuje oba zrzuty słowo po słowie.

Funkcja (AAPCS):  uint32_t g4_func_run(uint32_t *out, uint32_t *scratch);
  r0 = out (wyrównany do 8 B), r1 = scratch (64 słowa, wyrównany do 8 B, zawartość dowolna). Zwraca liczbę słów
  zapisanych do out. Zachowuje r4–r11, sp, s16–s31; przy powrocie FPSCR = 0. Wywołujący wyłącza przerwania.

Układ rejestrów w czasie testu: r11 = wskaźnik wyjścia (post-inkrementacja), r10 = wskaźnik tablicy wejść
(g4_func_tab we flashu, czytana LDM/VLDM z zapisem zwrotnym), r9 = scratch, r12 = flagi (APSR/FPSCR); operandy i
wyniki w r0–r8 oraz s0–s7. Każdy test: wejścia z tablicy (LDM r10!), MSR APSR_nzcvqg / VMSR FPSCR, badana
instrukcja, MRS/VMRS, zapis wyników (STM/VSTM r11!). Słowa testu i jest kolejność opisuje g474_func.json
(pole "out"; przesunięcie testu = suma len(out) poprzednich testów).

Każde słowo wyniku liczy się w porównaniu, bez wyjątków: emulator modeluje skumulowane flagi wyjątków FPSCR
(IOC DZC OFC UFC IXC IDC), FPSCR.RMode, FZ, DN i AHP (wersja 2 metadanych; wersja 1 miała pola "known" i
"known_fields" dla tego, czego emulator wtedy nie modelował).

Użycie: python3 tests/calib/board/gen_func.py [--check]   (--check: tylko sprawdza, czy pliki są aktualne)
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ASM_FILE = HERE / "g474_func.S"
META_FILE = HERE / "g474_func.json"
MAX_WORDS = 8192
META_VERSION = 2

# APSR: N Z C V Q (31..27), GE (19..16) [DDI0403E B1.4.2]
N, Z, C, V, Q = 1 << 31, 1 << 30, 1 << 29, 1 << 28, 1 << 27


def ge(x: int) -> int:
    return (x & 15) << 16


# FPSCR [DDI0403E A2.5.3]: N Z C V (31..28), AHP 26, DN 25, FZ 24, RMode 23..22, IDC 7, IXC 4, UFC 3, OFC 2, DZC 1,
# IOC 0
AHP, DN, FZ = 1 << 26, 1 << 25, 1 << 24
RN, RP, RM, RZ = 0, 1 << 22, 2 << 22, 3 << 22

# tło flag dla instrukcji, które ich nie zmieniają (sprawdza, że zostają) — kolejne testy dostają kolejne wzorce
BG = [0x00000000, N | Z | C | V | Q | ge(0b1010), C | ge(0b0101), Z | V | Q | ge(0b0011)]

# wartości brzegowe i dwie pseudolosowe
R1, R2, R3 = 0x3C9A51E7, 0xA5F0961B, 0x6B1D2C83
PAIRS = [
    (0, 0),
    (1, 1),
    (0x7FFFFFFF, 1),
    (0x80000000, 0xFFFFFFFF),
    (0xFFFFFFFF, 1),
    (0x80000000, 0x80000000),
    (0x7FFFFFFF, 0x7FFFFFFF),
    (0, 1),
    (1, 0),
    (0x12345678, 0xFEDCBA98),
    (0x8000, 0x7FFF),
    (0xFFFF8000, 0x80017FFF),
    (0x00FF00FF, 0xFFFFFFFF),
    (R1, R2),
    (0x80000000, 1),
    (0x7FFFFFFF, 0xFFFFFFFF),
]

# liczby f32 (bity)
F_PZ, F_NZ = 0x00000000, 0x80000000
F_ONE, F_MONE, F_HALF, F_TWO, F_THREE, F_SEVEN = 0x3F800000, 0xBF800000, 0x3F000000, 0x40000000, 0x40400000, 0x40E00000
F_ONEP = 0x3F800001  # 1 + 2^-23
F_MAXN, F_NMAXN = 0x7F7FFFFF, 0xFF7FFFFF
F_MINN, F_NMINN = 0x00800000, 0x80800000
F_MINS, F_MAXS = 0x00000001, 0x007FFFFF
F_PINF, F_NINF = 0x7F800000, 0xFF800000
F_QNAN, F_SNAN, F_NQNAN, F_NSNAN = 0x7FC12345, 0x7F812345, 0xFFC54321, 0xFF800001
F_THIRD = 0x3EAAAAAB
F_PI, F_R2 = 0x40490FDB, 0xC2F6E979  # pi, -123.456
F_TINY = 0x0C000000  # ~9.86e-32: kwadrat poniżej najmniejszej liczby subnormalnej
F_BIG = 0x7F000000  # 2^127
F_DEST = 0xDEADBEEF  # tło rejestru wynikowego

CONDS = ["eq", "ne", "cs", "cc", "mi", "pl", "vs", "vc", "hi", "ls", "ge", "lt", "gt", "le"]


def hx(v: int) -> str:
    return f"0x{v & 0xFFFFFFFF:08x}"


class Gen:
    """Zbiera kod testów, tablicę wejść i metadane."""

    def __init__(self) -> None:
        self.code: list[str] = []
        self.tab: list[int] = []
        self.tests: list[dict] = []
        self.words = 0
        self.nlabel = 0

    def label(self) -> str:
        self.nlabel += 1
        return f".Lf{self.nlabel}"

    def emit(self, line: str) -> None:
        self.code.append(line if line.endswith(":") or line.startswith(("@", ".")) else "    " + line)

    def test(
        self,
        form: str,
        cat: str,
        body: str | list[str],
        regs: dict[str, int] | None = None,
        apsr: int | None = None,
        sregs: list[int] | None = None,
        fpscr: int | None = None,
        out: tuple[str, ...] = ("r0", "apsr"),
        names: dict[str, str] | None = None,
        extra: dict | None = None,
    ) -> None:
        """Jeden test. regs: rejestry r0–r8 z tablicy; apsr: flagi wejściowe; sregs: s0, s1, … z tablicy; fpscr:
        FPSCR wejściowy; out: zapisywane słowa (r*, s*, "apsr", "fpscr") — kolejność w pamięci: s*, r* (rosnąco),
        apsr, fpscr; names: nazwy słów w metadanych (np. "r1" -> "wb")."""
        regs = regs or {}
        body_lines = body.split("\n") if isinstance(body, str) else body
        idx = len(self.tests)
        self.emit(f"@ {idx}: {form}")
        inp: dict[str, str] = {}
        if fpscr is not None:
            self.tab.append(fpscr)
            self.emit("ldr r12, [r10], #4")
            self.emit("vmsr fpscr, r12")
            inp["fpscr"] = hx(fpscr)
        if sregs:
            self.tab.extend(sregs)
            self.emit(f"vldmia r10!, {{s0-s{len(sregs) - 1}}}" if len(sregs) > 1 else "vldmia r10!, {s0}")
            for i, v in enumerate(sregs):
                inp[f"s{i}"] = hx(v)
        load = sorted(regs, key=lambda r: int(r[1:]))
        for r in load:
            assert r in {f"r{i}" for i in range(9)}, r
            self.tab.append(regs[r])
            inp[r] = hx(regs[r])
        if apsr is not None:
            load.append("r12")
            self.tab.append(apsr)
            inp["apsr"] = hx(apsr)
        if len(load) == 1:
            self.emit(f"ldr {load[0]}, [r10], #4")
        elif load:
            self.emit(f"ldmia r10!, {{{', '.join(load)}}}")
        if apsr is not None:
            self.emit("msr APSR_nzcvqg, r12")
        for line in body_lines:
            self.emit(line.strip())
        souts = [o for o in out if o.startswith("s")]
        routs = sorted((o for o in out if o.startswith("r")), key=lambda r: int(r[1:]))
        order = souts + routs
        if "apsr" in out:
            self.emit("mrs r12, APSR")
            routs.append("r12")
            order.append("apsr")
        for s in souts:
            self.emit(f"vstmia r11!, {{{s}}}")
        if len(routs) == 1:
            self.emit(f"str {routs[0]}, [r11], #4")
        elif routs:
            self.emit(f"stmia r11!, {{{', '.join(routs)}}}")
        if "fpscr" in out:
            self.emit("vmrs r12, fpscr")
            self.emit("str r12, [r11], #4")
            order.append("fpscr")
        assert len(order) == len(out), (form, out)
        names = names or {}
        t = {
            "form": form,
            "cat": cat,
            "asm": "; ".join(x.strip() for x in body_lines if x.strip() and not x.strip().endswith(":")),
            "in": inp,
            "out": [names.get(o, o) for o in order],
        }
        if extra:
            t.update(extra)
        self.tests.append(t)
        self.words += len(order)

    def mem_reset(self, words: list[int]) -> None:
        """Wypełnia scratch[0..15] wzorcem (bez słów wyjściowych)."""
        assert len(words) == 16
        self.emit("@ scratch[0..15] = wzorzec")
        self.tab.extend(words)
        self.emit("ldmia r10!, {r0-r7}")
        self.emit("stmia r9, {r0-r7}")
        self.emit("ldmia r10!, {r0-r7}")
        self.emit("add r12, r9, #32")
        self.emit("stmia r12, {r0-r7}")


# ---------------------------------------------------------------------------------------------------------------
# liczby całkowite


def gen_alu(g: Gen) -> None:
    # dodawanie/odejmowanie (rejestry): przeniesienie wejściowe C = 0/1 dla ADC/SBC
    for form in ("adds", "subs", "rsbs", "adcs", "sbcs", "cmp", "cmn"):
        for i, (a, b) in enumerate(PAIRS):
            cins = (0, C) if form in ("adcs", "sbcs") else (None,)
            for cin in cins:
                fl = BG[i % 4] if cin is None else (BG[i % 4] & ~C) | cin
                if form in ("cmp", "cmn"):
                    g.test(form, "int", f"{form} r1, r2", {"r1": a, "r2": b}, fl, out=("apsr",))
                else:
                    g.test(form, "int", f"{form} r0, r1, r2", {"r1": a, "r2": b}, fl)
    # logiczne (rejestry): C i V bez zmian
    for form in ("ands", "orrs", "eors", "bics", "orns", "mvns", "tst", "teq"):
        for i, (a, b) in enumerate(PAIRS[:10]):
            fl = BG[(i + 1) % 4]
            if form in ("tst", "teq"):
                g.test(form, "int", f"{form} r1, r2", {"r1": a, "r2": b}, fl, out=("apsr",))
            elif form == "mvns":
                g.test(form, "int", "mvns r0, r2", {"r2": b}, fl)
            else:
                g.test(form, "int", f"{form} r0, r1, r2", {"r1": a, "r2": b}, fl)


def gen_encodings(g: Gen) -> None:
    """16- i 32-bitowe kodowania: 16-bitowe instrukcje ustawiają flagi tylko poza blokiem IT [DDI0403E A6.7]."""
    pairs = [(0x7FFFFFFF, 1), (0xFFFFFFFF, 1), (0, 0), (0x80000000, 0x80000000)]
    forms = [
        ("adds.n", "adds.n r0, r1, r2", False),
        ("adds.w", "adds.w r0, r1, r2", False),
        ("add.w", "add.w r0, r1, r2", False),
        ("add.n/it", "add{c}.n r0, r1, r2", True),
        ("adds.w/it", "adds{c}.w r0, r1, r2", True),
        ("subs.n/it", "sub{c}.n r0, r1, r2", True),
        ("sub.w", "sub.w r0, r1, r2", False),
        ("adds.imm3/it", "add{c}.n r0, r1, #7", True),
        ("lsls.n/it", "lsl{c}.n r0, r1, #3", True),
        ("lsrs.reg.n/it", "lsr{c}.n r0, r0, r2", True),
        ("ands.n/it", "and{c}.n r0, r0, r2", True),
        ("mvns.n/it", "mvn{c}.n r0, r2", True),
        ("negs.n/it", "rsb{c}.n r0, r2, #0", True),
        ("muls.n/it", "mul{c}.n r0, r2, r0", True),
        ("movs.n/it", "mov{c}.n r0, #0", True),
        ("adcs.n/it", "adc{c}.n r0, r0, r2", True),
    ]
    for form, tmpl, in_it in forms:
        for i, (a, b) in enumerate(pairs):
            fl = BG[i % 4]
            cond = "cs" if fl & C else "cc"
            body = [f"it {cond}", tmpl.format(c=cond)] if in_it else [tmpl]
            regs = {"r1": a, "r2": b}
            if "r0, r0" in tmpl or "r2, r0" in tmpl:
                regs["r0"] = a
            g.test(form, "int", body, regs, fl)


SHIFTS_IMM = ["lsl #1", "lsl #31", "lsr #1", "lsr #32", "asr #31", "asr #32", "ror #1", "ror #31", "rrx"]
MOVS_SHIFTS = ["lsl #0", "lsl #1", "lsl #31", "lsr #1", "lsr #31", "lsr #32", "asr #1", "asr #31", "asr #32", "ror #1"]
MOVS_SHIFTS += ["ror #16", "ror #31", "rrx"]
# MOVS.W Rd, Rm, <shift> #n = LSLS/LSRS/ASRS/RORS.W Rd, Rm, #n, RRXS (GNU as nie przyjmuje formy MOVS.W z przesunięciem)
MOVS_ASM = {sh: f"{sh[:3]}s.w r0, r1, {sh[4:]}" for sh in MOVS_SHIFTS[1:-1]}
MOVS_ASM.update({"lsl #0": "movs.w r0, r1", "rrx": "rrxs r0, r1"})


def gen_shifts(g: Gen) -> None:
    # MOVS z przesunięciem o stałą (C = ostatni wysunięty bit; LSL #0 i RRX zależą od C wejściowego)
    for sh in MOVS_SHIFTS:
        for v in (0x80000001, 0x7FFFFFFE, 0, 0xFEDCBA98):
            for cin in (0, C):
                g.test("movs." + sh.split()[0], "shift", MOVS_ASM[sh], {"r1": v}, Q | ge(0b1001) | cin)
    # przesunięcia o rejestr (bajt 7..0 rejestru): 0, 1, 31, 32, 33, 255, 256 (= 0), 0x101 (= 1)
    for op in ("lsls", "lsrs", "asrs", "rors"):
        for amt in (0, 1, 31, 32, 33, 255, 256, 0x101):
            for v in (0x80000001, 0x7FFFFFFE):
                for cin in (0, C):
                    g.test(op + ".reg", "shift", f"{op}.w r0, r1, r2", {"r1": v, "r2": amt}, V | cin)
        # 16-bitowe Rdn poza IT
        for amt in (0, 32, 33):
            g.test(op + ".reg.n", "shift", f"{op}.n r0, r0, r2", {"r0": 0x80000001, "r2": amt}, C | ge(0b0110))
        # bez S: flagi bez zmian
        for amt in (1, 32):
            g.test(op[:3] + ".reg", "shift", f"{op[:3]}.w r0, r1, r2", {"r1": 0xC0000003, "r2": amt}, BG[1])
    # drugi operand przesunięty o stałą (C z przesuwnika dla operacji logicznych, z dodawania dla ADDS/SUBS)
    full = ("ands", "orns", "mvns", "tst", "teq", "adds")
    part = ("orrs", "eors", "bics", "subs")
    for form in full + part:
        shifts = SHIFTS_IMM if form in full else ["lsl #31", "lsr #32", "asr #32", "ror #1", "rrx"]
        for sh in shifts:
            for cin in (0, C):
                fl = cin | (Z if cin else N | V)
                regs = {"r1": 0xF0F0FF00, "r2": 0x80000001}
                if form in ("tst", "teq"):
                    g.test(f"{form}.sr", "shift", f"{form}.w r1, r2, {sh}", regs, fl, out=("apsr",))
                elif form == "mvns":
                    g.test(f"{form}.sr", "shift", f"mvns.w r0, r2, {sh}", {"r2": 0x80000001}, fl)
                else:
                    g.test(f"{form}.sr", "shift", f"{form}.w r0, r1, r2, {sh}", regs, fl)


def gen_imm(g: Gen) -> None:
    # stała zmodyfikowana (ThumbExpandImm_C): wzorce 00XY/00XY00XY/XY00XY00/XYXYXYXY nie zmieniają C, stała obrócona
    # daje C = bit 31 [DDI0403E A5.3.2]
    imms = [0x000000FF, 0x00FF00FF, 0xFF00FF00, 0xFFFFFFFF, 0x80000000, 0x7F800000, 0x000003FC, 0xFF000000, 0x00000100]
    for form in ("ands", "orrs", "eors", "bics", "orns", "movs", "mvns", "tst", "teq"):
        for k, imm in enumerate(imms):
            for cin in (0, C):
                fl = cin | (V if k & 1 else N | Q)
                if form in ("tst", "teq"):
                    g.test(form + ".imm", "imm", f"{form} r1, #{hx(imm)}", {"r1": 0x80017FFF}, fl, out=("apsr",))
                elif form in ("movs", "mvns"):
                    g.test(form + ".imm", "imm", f"{form}.w r0, #{hx(imm)}", {}, fl)
                else:
                    g.test(form + ".imm", "imm", f"{form} r0, r1, #{hx(imm)}", {"r1": 0x80017FFF}, fl)
    for form in ("adds", "adcs", "subs", "sbcs", "rsbs", "cmp", "cmn"):
        for imm in (1, 0xFF, 0x80000000, 0xFFFFFFFF):
            for k, a in enumerate((0, 0x7FFFFFFF, 0x80000000, 0xFFFFFFFF)):
                fl = BG[k] | (C if form in ("adcs", "sbcs") and k & 1 else 0)
                if form in ("cmp", "cmn"):
                    g.test(form + ".imm", "imm", f"{form}.w r1, #{hx(imm)}", {"r1": a}, fl, out=("apsr",))
                else:
                    w = "" if form in ("adcs", "sbcs") else ".w"  # clang: ADC/SBC (stała) bez przyrostka .w
                    g.test(form + ".imm", "imm", f"{form}{w} r0, r1, #{hx(imm)}", {"r1": a}, fl)
    for k, a in enumerate((0xFFFFF001, 0x00000FFF)):
        g.test("addw", "imm", "addw r0, r1, #4095", {"r1": a}, BG[k + 1])
        g.test("subw", "imm", "subw r0, r1, #4095", {"r1": a}, BG[k + 1])
        g.test("adds.imm8", "imm", "adds.n r0, #200", {"r0": a}, BG[k])
        g.test("subs.imm8", "imm", "subs.n r0, #255", {"r0": a}, BG[k])
        g.test("adds.imm3", "imm", "adds.n r0, r1, #7", {"r1": a}, BG[k])
        g.test("rsbs.0", "imm", "rsbs.n r0, r1, #0", {"r1": a ^ 0x80000FFF}, BG[k])
    for v in (0, 0x80000000):
        g.test("rsbs.0", "imm", "rsbs.n r0, r1, #0", {"r1": v}, BG[1])


def gen_mul(g: Gen) -> None:
    mp = [
        (0xFFFFFFFF, 0xFFFFFFFF),
        (0x80000000, 0x80000000),
        (0x7FFFFFFF, 0x7FFFFFFF),
        (0x80000000, 0xFFFFFFFF),
        (0x12345678, 0xFEDCBA98),
        (0, 0xFFFFFFFF),
        (0x10000, 0x10000),
        (R1, R2),
    ]
    acc = [(0xFFFFFFFF, 0xFFFFFFFF), (1, 0), (0x80000000, 0x7FFFFFFF), (0, 0x80000000), (0x12345678, 0x9ABCDEF0)]
    for i, (a, b) in enumerate(mp):
        lo, hi = acc[i % len(acc)]
        fl = BG[i % 4]
        g.test("mul.w", "mul", "mul r0, r1, r2", {"r1": a, "r2": b}, fl)
        g.test("muls", "mul", "muls.n r0, r1, r0", {"r0": b, "r1": a}, fl)
        g.test("mla", "mul", "mla r0, r1, r2, r3", {"r1": a, "r2": b, "r3": lo}, fl)
        g.test("mls", "mul", "mls r0, r1, r2, r3", {"r1": a, "r2": b, "r3": hi}, fl)
        g.test("umull", "mul", "umull r0, r1, r2, r3", {"r2": a, "r3": b}, fl, out=("r0", "r1", "apsr"))
        g.test("smull", "mul", "smull r0, r1, r2, r3", {"r2": a, "r3": b}, fl, out=("r0", "r1", "apsr"))
        for form in ("umlal", "smlal", "umaal"):
            g.test(
                form,
                "mul",
                f"{form} r0, r1, r2, r3",
                {"r0": lo, "r1": hi, "r2": a, "r3": b},
                fl,
                out=("r0", "r1", "apsr"),
            )


def gen_div(g: Gen) -> None:
    dp = [
        (7, 2),
        (0xFFFFFFF9, 2),
        (7, 0xFFFFFFFE),
        (0xFFFFFFF9, 0xFFFFFFFE),
        (0x80000000, 0xFFFFFFFF),
        (0x80000000, 1),
        (0x12345678, 0),
        (0, 0),
        (0xFFFFFFFF, 0xFFFFFFFF),
        (0xFFFFFFFF, 1),
        (1, 0xFFFFFFFF),
        (0x12345678, 0x1234),
        (0x80000000, 2),
    ]
    for form in ("sdiv", "udiv"):
        for i, (a, b) in enumerate(dp):
            g.test(form, "div", f"{form} r0, r1, r2", {"r1": a, "r2": b}, BG[i % 4])


D16 = [
    (0x80008000, 0x80008000),
    (0x7FFF7FFF, 0x80018001),
    (0x00017FFF, 0xFFFF8000),
    (0x12345678, 0xFEDCBA98),
    (0x7FFF8000, 0x80007FFF),
    (R1, R2),
]
ACC = [0x7FFFFFFF, 0x80000000, 0, 0xFFFFFFFF, 0x40000000, R3]


def gen_dsp_mul(g: Gen) -> None:
    for xy in ("bb", "bt", "tb", "tt"):
        for i, (a, b) in enumerate(D16):
            g.test("smul" + xy, "dsp", f"smul{xy} r0, r1, r2", {"r1": a, "r2": b}, BG[i % 4])
        for i, (a, b) in enumerate(D16):
            fl = Q if i == 2 else BG[i % 4] & ~Q
            g.test("smla" + xy, "dsp", f"smla{xy} r0, r1, r2, r3", {"r1": a, "r2": b, "r3": ACC[i]}, fl)
        for i, (a, b) in enumerate(D16[:4]):
            lo, hi = (0xFFFFFFFF, 0x7FFFFFFF) if i == 0 else (ACC[i], ACC[i + 1])
            g.test(
                "smlal" + xy,
                "dsp",
                f"smlal{xy} r0, r1, r2, r3",
                {"r0": lo, "r1": hi, "r2": a, "r3": b},
                BG[i % 4],
                out=("r0", "r1", "apsr"),
            )
    wp = [(0x7FFFFFFF, 0x7FFF7FFF), (0x80000000, 0x80008000), (0xFFFFFFFF, 0x00010001), (0x12345678, 0xFEDCBA98)]
    wp += [(R1, R2), (0x80000000, 0x7FFF8000)]
    for x in ("b", "t"):
        for i, (a, b) in enumerate(wp):
            g.test("smulw" + x, "dsp", f"smulw{x} r0, r1, r2", {"r1": a, "r2": b}, BG[i % 4])
            fl = Q if i == 3 else BG[i % 4] & ~Q
            g.test("smlaw" + x, "dsp", f"smlaw{x} r0, r1, r2, r3", {"r1": a, "r2": b, "r3": ACC[i]}, fl)
    for form in ("smuad", "smuadx", "smusd", "smusdx"):
        for i, (a, b) in enumerate(D16):
            fl = Q if i == 3 else BG[i % 4] & ~Q
            g.test(form, "dsp", f"{form} r0, r1, r2", {"r1": a, "r2": b}, fl)
    for form in ("smlad", "smladx", "smlsd", "smlsdx"):
        for i, (a, b) in enumerate(D16):
            fl = Q if i == 3 else BG[i % 4] & ~Q
            g.test(form, "dsp", f"{form} r0, r1, r2, r3", {"r1": a, "r2": b, "r3": ACC[(i + 1) % 6]}, fl)
    for form in ("smlald", "smlaldx", "smlsld", "smlsldx"):
        for i, (a, b) in enumerate(D16[:5]):
            lo, hi = (0xFFFFFFFF, 0x7FFFFFFF) if i == 0 else (ACC[i], ACC[i - 1])
            g.test(
                form,
                "dsp",
                f"{form} r0, r1, r2, r3",
                {"r0": lo, "r1": hi, "r2": a, "r3": b},
                BG[i % 4],
                out=("r0", "r1", "apsr"),
            )
    mm = [(0x80000000, 0x80000000), (0x7FFFFFFF, 0x7FFFFFFF), (0xFFFFFFFF, 1), (0x12345678, 0xFEDCBA98), (R1, R2)]
    mm += [(0x00010000, 0x00008000)]
    for form in ("smmul", "smmulr", "smmla", "smmlar", "smmls", "smmlsr"):
        for i, (a, b) in enumerate(mm):
            if form.startswith("smmul"):
                g.test(form, "dsp", f"{form} r0, r1, r2", {"r1": a, "r2": b}, BG[i % 4])
            else:
                g.test(form, "dsp", f"{form} r0, r1, r2, r3", {"r1": a, "r2": b, "r3": ACC[i]}, BG[i % 4])


def gen_sat(g: Gen) -> None:
    qp = [
        (0x7FFFFFFF, 1),
        (0x80000000, 0xFFFFFFFF),
        (0x80000000, 1),
        (0x40000000, 0x40000000),
        (0xC0000000, 0xC0000000),
        (0x12345678, 0xFEDCBA98),
        (0, 0x80000000),
        (0x60000000, 0x20000000),
    ]
    for form in ("qadd", "qsub", "qdadd", "qdsub"):
        for i, (a, b) in enumerate(qp):
            fl = (BG[i % 4] & ~Q) | (Q if i == 5 else 0)
            g.test(form, "sat", f"{form} r0, r1, r2", {"r1": a, "r2": b}, fl)
    sv = [0, 0x7F, 0x80, 0xFFFFFF80, 0xFFFFFF7F, 0x7FFFFFFF, 0x80000000, 0x8000, 0xFFFF8000, 0x12345678]
    for sat in (1, 8, 16, 32):
        for i, v in enumerate(sv):
            g.test("ssat", "sat", f"ssat r0, #{sat}, r1", {"r1": v}, (BG[i % 4] & ~Q) | (Q if i == 0 else 0))
    for sat in (0, 8, 16, 31):
        for i, v in enumerate(sv):
            g.test("usat", "sat", f"usat r0, #{sat}, r1", {"r1": v}, (BG[i % 4] & ~Q) | (Q if i == 0 else 0))
    for sh in ("lsl #4", "asr #1", "asr #31", "lsl #31"):
        for v in (0x08000000, 0xF7FFFFFF, 0x7FFFFFFF):
            g.test("ssat.sh", "sat", f"ssat r0, #16, r1, {sh}", {"r1": v}, 0)
            g.test("usat.sh", "sat", f"usat r0, #16, r1, {sh}", {"r1": v}, 0)
    s16 = [0x7FFF8000, 0x007FFF80, 0x0100FEFF, 0x12345678, 0x00000000, 0x80017FFF]
    for sat in (1, 8, 16):
        for i, v in enumerate(s16):
            g.test("ssat16", "sat", f"ssat16 r0, #{sat}, r1", {"r1": v}, BG[i % 4] & ~Q)
    for sat in (0, 8, 15):
        for i, v in enumerate(s16):
            g.test("usat16", "sat", f"usat16 r0, #{sat}, r1", {"r1": v}, BG[i % 4] & ~Q)


PAR_PAIRS = [
    (0x7FFF8000, 0x00010001),
    (0x80007FFF, 0x0001FFFF),
    (0xFFFF0000, 0xFFFF0001),
    (0x807F01FF, 0x7F80FF01),
    (0x12345678, 0xFEDCBA98),
    (0x00FF00FF, 0x80017FFF),
    (R1, R2),
]


def gen_simd(g: Gen) -> None:
    # 36 form równoległych: S/Q/SH/U/UQ/UH × ADD16/SUB16/ASX/SAX/ADD8/SUB8; GE ustawiają tylko S i U
    for pre in ("s", "q", "sh", "u", "uq", "uh"):
        for op in ("add16", "sub16", "asx", "sax", "add8", "sub8"):
            form = pre + op
            for i, (a, b) in enumerate(PAR_PAIRS):
                fl = N | Z | C | V | Q | ge(0b1010) if i & 1 else ge(0b0101)
                g.test(form, "simd", f"{form} r0, r1, r2", {"r1": a, "r2": b}, fl)
    for gev in range(16):
        g.test("sel", "simd", "sel r0, r1, r2", {"r1": 0x11223344, "r2": 0xAABBCCDD}, ge(gev) | (Q if gev & 1 else 0))
    for i, (a, b) in enumerate([(0x00FF00FF, 0xFF00FF00), (0x12345678, 0xFEDCBA98), (R1, R2), (0, 0)]):
        g.test("usad8", "simd", "usad8 r0, r1, r2", {"r1": a, "r2": b}, BG[i])
        g.test("usada8", "simd", "usada8 r0, r1, r2, r3", {"r1": a, "r2": b, "r3": 0xFFFFFF00 + i}, BG[i])
    for sh in ("", ", lsl #1", ", lsl #16", ", lsl #31"):
        for a, b in ((0x12345678, 0xFEDCBA98), (0x80017FFF, 0x7FFF8000)):
            g.test("pkhbt", "simd", f"pkhbt r0, r1, r2{sh}", {"r1": a, "r2": b}, BG[1])
    for sh in (", asr #1", ", asr #16", ", asr #31", ", asr #32"):
        for a, b in ((0x12345678, 0xFEDCBA98), (0x80017FFF, 0x7FFF8000)):
            g.test("pkhtb", "simd", f"pkhtb r0, r1, r2{sh}", {"r1": a, "r2": b}, BG[2])
    for form in ("sxtb", "sxth", "uxtb", "uxth", "sxtb16", "uxtb16"):
        for rot in (0, 8, 16, 24):
            for v in (0x80FF7F01, 0x7F8001FE):
                rs = f", ror #{rot}" if rot else ""
                g.test(form, "simd", f"{form}.w r0, r1{rs}" if "16" not in form else f"{form} r0, r1{rs}", {"r1": v}, 0)
    for form in ("sxtab", "sxtah", "uxtab", "uxtah", "sxtab16", "uxtab16"):
        for rot in (0, 8, 16, 24):
            rs = f", ror #{rot}" if rot else ""
            g.test(form, "simd", f"{form} r0, r1, r2{rs}", {"r1": 0x7FFF80FF, "r2": 0x80FF7F01}, 0)


def gen_bits(g: Gen) -> None:
    for i, v in enumerate((0, 1, 0x80000000, 0xFFFFFFFF, 0x00010000, 0x7FFFFFFF)):
        g.test("clz", "bit", "clz r0, r1", {"r1": v}, BG[i % 4])
    for form in ("rbit", "rev", "rev16", "revsh"):
        for i, v in enumerate((0x12345678, 0x80000001, 0x0000FF80, 0xFEDC7FBA)):
            g.test(form, "bit", f"{form}.w r0, r1" if form != "rbit" else "rbit r0, r1", {"r1": v}, BG[i % 4])
    for lsb, w in ((0, 1), (0, 32), (31, 1), (8, 16), (4, 4)):
        for d in (0xFFFFFFFF, 0x12345678):
            g.test("bfi", "bit", f"bfi r0, r1, #{lsb}, #{w}", {"r0": d, "r1": 0xA5A5A5A5}, 0)
    for lsb, w in ((0, 1), (31, 1), (0, 32), (8, 8)):
        g.test("bfc", "bit", f"bfc r0, #{lsb}, #{w}", {"r0": 0xFFFFFFFF}, 0)
    for lsb, w in ((0, 1), (0, 32), (31, 1), (15, 2), (8, 16), (4, 12)):
        for form in ("ubfx", "sbfx"):
            g.test(form, "bit", f"{form} r0, r1, #{lsb}, #{w}", {"r1": 0x80017FFF}, 0)
    g.test("movw", "bit", "movw r0, #0xffff", {"r0": 0x12345678}, BG[1])
    g.test("movw", "bit", "movw r0, #0", {"r0": 0x12345678}, BG[1])
    g.test("movt", "bit", "movt r0, #0x8000", {"r0": 0x12345678}, BG[2])
    g.test("movt", "bit", "movt r0, #0", {"r0": 0xFFFFFFFF}, BG[2])


# ---------------------------------------------------------------------------------------------------------------
# pamięć (bufor scratch: r9)

MEM = [
    0x8081FF7F,
    0x12345678,
    0xFEDCBA98,
    0x7FFF8000,
    0x00FF00FF,
    0x80017FFF,
    0xDEADBEEF,
    0x01020304,
    0x05060708,
    0x090A0B0C,
    0xF0E0D0C0,
    0xB0A09080,
    0x11223344,
    0x55667788,
    0x99AABBCC,
    0xDDEEFF00,
]


def gen_mem(g: Gen) -> None:
    g.mem_reset(MEM)
    for off in range(8):
        g.test("ldrb", "mem", f"ldrb r0, [r9, #{off}]", out=("r0",))
        g.test("ldrsb", "mem", f"ldrsb r0, [r9, #{off}]", out=("r0",))
    for off in (0, 1, 2, 3, 6, 7):
        g.test("ldrh", "mem", f"ldrh r0, [r9, #{off}]", out=("r0",))
        g.test("ldrsh", "mem", f"ldrsh r0, [r9, #{off}]", out=("r0",))
    for off in (0, 1, 2, 3, 5, 7):
        g.test("ldr", "mem", f"ldr r0, [r9, #{off}]", out=("r0",))
    # przesunięcie w rejestrze
    g.test("ldr.reg", "mem", "ldr r0, [r9, r2, lsl #2]", {"r2": 3}, out=("r0",))
    g.test("ldrh.reg", "mem", "ldrh r0, [r9, r2, lsl #1]", {"r2": 3}, out=("r0",))
    g.test("ldrsb.reg", "mem", "ldrsb r0, [r9, r2]", {"r2": 1}, out=("r0",))
    g.test("ldrsh.reg", "mem", "ldrsh r0, [r9, r2, lsl #3]", {"r2": 1}, out=("r0",))
    # zapis zwrotny: w metadanych "wb" = adres bazowy po instrukcji minus scratch
    wb = {"r1": "wb"}
    for body in (
        ["add r1, r9, #8", "ldr r0, [r1, #4]!"],
        ["add r1, r9, #8", "ldr r0, [r1], #-4"],
        ["add r1, r9, #8", "ldrb r0, [r1, #-3]!"],
        ["add r1, r9, #8", "ldrsb r0, [r1], #3"],
        ["add r1, r9, #8", "ldrsh r0, [r1, #-2]!"],
        ["add r1, r9, #8", "ldrh r0, [r1], #255"],
        ["add r1, r9, #8", "ldr r0, [r1, #-8]!"],
    ):
        g.test(body[1].split()[0] + ".wb", "mem", body + ["sub r1, r1, r9"], out=("r0", "r1"), names=wb)
    g.test("ldrt", "mem", "ldrt r0, [r9, #4]", out=("r0",))
    g.test("ldrd", "mem", "ldrd r0, r1, [r9, #8]", out=("r0", "r1"))
    g.test("ldrd.wb", "mem", ["add r2, r9, #16", "ldrd r0, r1, [r2, #-8]!", "sub r2, r2, r9"], out=("r0", "r1", "r2"))
    g.test("ldrd.post", "mem", ["add r2, r9, #16", "ldrd r0, r1, [r2], #8", "sub r2, r2, r9"], out=("r0", "r1", "r2"))
    g.test("ldm.wb", "mem", ["mov r8, r9", "ldmia r8!, {r0-r3}", "sub r8, r8, r9"], out=("r0", "r1", "r2", "r3", "r8"))
    g.test(
        "ldmdb.wb",
        "mem",
        ["add r8, r9, #32", "ldmdb r8!, {r0, r2, r4}", "sub r8, r8, r9"],
        out=("r0", "r2", "r4", "r8"),
    )
    g.test("ldm", "mem", ["add r8, r9, #4", "ldmia r8, {r1, r5, r7}"], out=("r1", "r5", "r7"))
    # zapisy (odczyt zwrotny słów 0..2 lub 0..1)
    back3 = ["ldmia r9, {r4-r6}"]
    stores = [
        ("str.u1", ["str r1, [r9, #1]"], {"r1": 0xA1B2C3D4}),
        ("str.u3", ["str r1, [r9, #3]"], {"r1": 0xA1B2C3D4}),
        ("strh.u3", ["strh r1, [r9, #3]"], {"r1": 0xA1B2C3D4}),
        ("strh.u1", ["strh r1, [r9, #1]"], {"r1": 0xA1B2C3D4}),
        ("strb", ["strb r1, [r9, #6]"], {"r1": 0xA1B2C3D4}),
        ("strd", ["strd r1, r2, [r9, #0]"], {"r1": 0xA1B2C3D4, "r2": 0x55AA33CC}),
    ]
    for form, body, regs in stores:
        g.mem_reset(MEM)
        g.test(form, "mem", body + back3, regs, out=("r4", "r5", "r6"))
    g.mem_reset(MEM)
    g.test(
        "str.wb",
        "mem",
        ["add r2, r9, #4", "str r1, [r2, #4]!", "strb r1, [r2], #-7", "sub r2, r2, r9"] + back3,
        {"r1": 0xA1B2C3D4},
        out=("r2", "r4", "r5", "r6"),
        names={"r2": "wb"},
    )
    g.mem_reset(MEM)
    g.test(
        "strd.wb",
        "mem",
        ["add r3, r9, #8", "strd r1, r2, [r3, #-8]!", "sub r3, r3, r9"] + back3,
        {"r1": 0xA1B2C3D4, "r2": 0x55AA33CC},
        out=("r3", "r4", "r5", "r6"),
        names={"r3": "wb"},
    )
    g.mem_reset(MEM)
    g.test(
        "stm.wb",
        "mem",
        ["mov r8, r9", "stmia r8!, {r1-r3}", "sub r8, r8, r9"] + back3,
        {"r1": 1, "r2": 2, "r3": 3},
        out=("r4", "r5", "r6", "r8"),
        names={"r8": "wb"},
    )
    g.mem_reset(MEM)
    g.test(
        "stmdb.wb",
        "mem",
        ["add r8, r9, #12", "stmdb r8!, {r1, r3}", "sub r8, r8, r9"] + back3,
        {"r1": 1, "r3": 3},
        out=("r4", "r5", "r6", "r8"),
        names={"r8": "wb"},
    )
    # wyłączny dostęp: STREX po LDREX -> 0 (zapis), po CLREX -> 1 (bez zapisu)
    g.mem_reset(MEM)
    g.test(
        "strex",
        "mem",
        ["ldrex r0, [r9, #4]", "strex r1, r2, [r9, #4]", "ldr r3, [r9, #4]"],
        {"r2": 0xCAFEF00D},
        out=("r0", "r1", "r3"),
    )
    g.test(
        "strex.clrex",
        "mem",
        ["ldrex r0, [r9, #8]", "clrex", "strex r1, r2, [r9, #8]", "ldr r3, [r9, #8]"],
        {"r2": 0xCAFEF00D},
        out=("r0", "r1", "r3"),
    )
    g.test(
        "strex.twice",
        "mem",
        ["ldrex r0, [r9, #12]", "strex r1, r2, [r9, #12]", "strex r4, r2, [r9, #12]", "ldr r3, [r9, #12]"],
        {"r2": 0x13572468},
        out=("r0", "r1", "r3", "r4"),
    )
    g.test(
        "strexb",
        "mem",
        ["add r5, r9, #17", "ldrexb r0, [r5]", "strexb r1, r2, [r5]", "ldr r3, [r9, #16]"],
        {"r2": 0xCAFEF0AB},
        out=("r0", "r1", "r3"),
    )
    g.test(
        "strexh",
        "mem",
        ["add r5, r9, #22", "ldrexh r0, [r5]", "strexh r1, r2, [r5]", "ldr r3, [r9, #20]"],
        {"r2": 0xCAFE89AB},
        out=("r0", "r1", "r3"),
    )
    # TBB/TBH: numer wykonanej ścieżki w r0
    for form, unit in (("tbb", ".byte"), ("tbh", ".hword")):
        for idx in range(3):
            base, l0, l1, l2, end = (g.label() for _ in range(5))
            lsl = ", lsl #1" if form == "tbh" else ""
            body = [
                "mov.w r0, #0",
                f"{form} [pc, r1{lsl}]",
                f"{base}:",
                f"{unit} ({l0}-{base})/2, ({l1}-{base})/2, ({l2}-{base})/2",
                ".balign 2",
                f"{l0}:",
                "add.w r0, r0, #1",
                f"b.w {end}",
                f"{l1}:",
                "add.w r0, r0, #2",
                f"b.w {end}",
                f"{l2}:",
                "add.w r0, r0, #3",
                f"{end}:",
            ]
            g.test(form, "mem", body, {"r1": idx}, out=("r0",))


# ---------------------------------------------------------------------------------------------------------------
# wykonanie warunkowe


def gen_cond(g: Gen) -> None:
    names = [f"it.{c}" for c in CONDS]
    for nzcv in range(16):
        body = ["mov.w r0, #0"]
        for i, c in enumerate(CONDS):
            body += [f"it {c}", f"orr{c} r0, r0, #{1 << i}"]
        g.test("it.cond", "cond", body, {}, nzcv << 28, extra={"bits": {"r0": names}})
    bnames = [f"b.n.{c}" for c in CONDS] + [""] * 2 + [f"b.w.{c}" for c in CONDS]
    for nzcv in range(16):
        body = ["mov.w r0, #0"]
        for i, c in enumerate(CONDS):
            for w, bit in ((".n", i), (".w", 16 + i)):
                lab = g.label()
                body += [f"b{c}{w} {lab}", f"orr.w r0, r0, #{1 << bit}", f"{lab}:"]
        g.test("bcc", "cond", body, {}, nzcv << 28, extra={"bits": {"r0": bnames}})
    # bloki IT z kilkoma instrukcjami; instrukcja ustawiająca flagi zmienia warunek następnych
    blocks = [
        ["ittt eq", "moveq r0, #16", "cmpeq r1, r2", "addeq r0, r0, #32"],
        ["itete ne", "addne r0, r0, #16", "addeq r0, r0, #32", "addne r0, r0, #64", "addeq r0, r0, #128"],
        ["itttt cs", "addcs r0, r0, #16", "subscs r3, r1, r2", "addcs r0, r0, #32", "addcs r0, r0, #64"],
        ["ite mi", "addsmi r0, r1, r2", "subpl r0, r1, r2"],
        ["itee gt", "movgt r0, #1", "movle r0, #2", "movle r0, #3"],
    ]
    for k, blk in enumerate(blocks):
        for fl in (0, Z, C, N | V, Z | C, N):
            g.test(
                "it.block" + str(k),
                "cond",
                blk,
                {"r0": 0x100, "r1": 5, "r2": 7, "r3": 0x55},
                fl,
                out=("r0", "r3", "apsr"),
            )
    for form in ("cbz", "cbnz"):
        for v in (0, 1, 0x80000000):
            lab = g.label()
            g.test(form, "cond", ["movs.n r0, #0", f"{form} r1, {lab}", "movs.n r0, #1", f"{lab}:"], {"r1": v}, BG[1])


# ---------------------------------------------------------------------------------------------------------------
# zmiennoprzecinkowe (FPv4-SP)

BIN_PAIRS = [
    (F_ONE, F_ONE),
    (F_ONE, F_MONE),
    (F_PZ, F_NZ),
    (F_NZ, F_NZ),
    (F_THREE, F_SEVEN),
    (F_ONEP, F_ONEP),
    (F_THIRD, F_THREE),
    (F_MAXN, F_MAXN),
    (F_MAXN, F_NMAXN),
    (F_MINN, F_HALF),
    (F_MINS, F_MINS),
    (F_MAXS, F_MINS),
    (F_MINN, F_NMINN),
    (F_PINF, F_NINF),
    (F_PINF, F_PZ),
    (F_PZ, F_PZ),
    (F_ONE, F_PZ),
    (F_QNAN, F_ONE),
    (F_ONE, F_SNAN),
    (F_QNAN, F_SNAN),
    (F_NQNAN, F_QNAN),
    (F_PI, F_R2),
    (F_TINY, F_TINY),
    (F_SEVEN, F_THIRD),
    (F_BIG, F_TWO),
]

MAC_TRIPLES = [
    (F_ONE, F_THREE, F_SEVEN),
    (0xBF800002, F_ONEP, F_ONEP),  # -(1+2^-22) + (1+2^-23)^2: niezłożone 0, złożone 2^-46
    (F_ONE, F_THIRD, F_THREE),  # 1 - 3 * fl(1/3): niezłożone 0, złożone ±2.98e-8
    (F_PINF, F_PZ, F_PINF),
    (F_QNAN, F_PZ, F_PINF),
    (F_SNAN, F_ONE, F_ONE),
    (F_ONE, F_QNAN, F_SNAN),
    (F_MAXN, F_MAXN, F_TWO),
    (F_NZ, F_PZ, F_ONE),
    (F_PZ, F_MINN, F_MINN),
    (F_PI, F_R2, F_THIRD),
]


def fp_test(g: Gen, form: str, cat: str, body: str, s: list[int], fpscr: int = 0, out=("s0", "fpscr")):
    g.test(form, cat, body, sregs=s, fpscr=fpscr, out=out)


def gen_fp(g: Gen) -> None:
    for op in ("vadd", "vsub", "vmul", "vnmul", "vdiv"):
        for a, b in BIN_PAIRS:
            fp_test(g, op + ".f32", "fp", f"{op}.f32 s0, s1, s2", [F_DEST, a, b])
    for v in (F_PZ, F_NZ, F_ONE, F_MONE, F_TWO, F_THREE, F_MAXN, F_MINS, F_MAXS, F_PINF, F_NINF, F_QNAN, F_SNAN):
        fp_test(g, "vsqrt.f32", "fp", "vsqrt.f32 s0, s1", [F_DEST, v])
    for op in ("vabs", "vneg"):
        for v in (F_NZ, F_ONE, F_MONE, F_PINF, F_SNAN, F_NQNAN, F_MINS):
            fp_test(g, op + ".f32", "fp", f"{op}.f32 s0, s1", [F_DEST, v])
    for op in ("vmla", "vmls", "vnmla", "vnmls", "vfma", "vfms", "vfnma", "vfnms"):
        for d, n, m in MAC_TRIPLES:
            fp_test(g, op + ".f32", "fp", f"{op}.f32 s0, s1, s2", [d, n, m])
    cmp_pairs = [
        (F_ONE, F_ONE),
        (F_ONE, F_THREE),
        (F_THREE, F_ONE),
        (F_PZ, F_NZ),
        (F_PINF, F_MAXN),
        (F_NINF, F_NINF),
        (F_QNAN, F_ONE),
        (F_ONE, F_SNAN),
        (F_MINS, F_PZ),
        (F_NQNAN, F_NQNAN),
    ]
    for op in ("vcmp", "vcmpe"):
        for a, b in cmp_pairs:
            fp_test(g, op + ".f32", "fpcmp", f"{op}.f32 s0, s1", [a, b], out=("fpscr",))
        for a in (F_PZ, F_NZ, F_MINS, F_NMINN, F_QNAN, F_SNAN, F_NINF):
            fp_test(g, op + ".f32.z", "fpcmp", f"{op}.f32 s0, #0.0", [a], out=("fpscr",))
    for a, b in ((F_ONE, F_THREE), (F_QNAN, F_ONE), (F_ONE, F_ONE), (F_SEVEN, F_THREE)):
        g.test(
            "vmrs.apsr",
            "fpcmp",
            ["vcmp.f32 s0, s1", "vmrs APSR_nzcv, fpscr"],
            sregs=[a, b],
            fpscr=0,
            apsr=Q | ge(0b1100),
            out=("apsr", "fpscr"),
        )
    # f32 -> int (w stronę zera; VCVTR: FPSCR.RMode), int -> f32
    cv = [
        F_PZ,
        F_NZ,
        F_HALF,
        0xBF000000,
        0x3FC00000,
        0xBFC00000,
        0x40200000,
        0x4F000000,
        0xCF000000,
        0x4F800000,
        0x4F7FFFFF,
        F_MONE,
        F_PINF,
        F_NINF,
        F_QNAN,
        F_SNAN,
        F_MAXN,
        F_MINS,
    ]
    for op in ("vcvt.s32.f32", "vcvt.u32.f32", "vcvtr.s32.f32", "vcvtr.u32.f32"):
        for v in cv:
            fp_test(g, op, "fpconv", f"{op} s0, s1", [F_DEST, v])
    for op in ("vcvt.f32.s32", "vcvt.f32.u32"):
        for v in (0, 1, 0x7FFFFFFF, 0x80000000, 0xFFFFFFFF, 0x01000001, 0x12345678, 0xFFFFFF01):
            fp_test(g, op, "fpconv", f"{op} s0, s1", [F_DEST, v])
    # stałoprzecinkowe (w miejscu): do stałego przecinka w stronę zera z nasyceniem, z niego zgodnie z RMode
    fixv = [F_ONE, F_MONE, 0x46FFFE00, 0x47000000, 0xC7000000, F_QNAN, 0x3F7FFFFF]
    for ty, fbs in (("s16", (1, 8, 16)), ("u16", (1, 8, 16)), ("s32", (1, 16, 32)), ("u32", (1, 16, 32))):
        for fb in fbs:
            for v in fixv:
                op = f"vcvt.{ty}.f32"
                fp_test(g, op + ".fix", "fpconv", f"{op} s0, s0, #{fb}", [v])
        for fb in fbs[::2]:
            for v in (0x7FFF, 0x8000, 0xFFFF8001, 0x7FFFFFFF):
                op = f"vcvt.f32.{ty}"
                fp_test(g, op + ".fix", "fpconv", f"{op} s0, s0, #{fb}", [v])
    # połowa precyzji: VCVTB/VCVTT zostawiają drugą połowę rejestru
    h_in = [F_ONE, 0x477FE000, 0x477FF000, 0x477FEFFF, F_MINN, 0x33800000, 0x33000000, 0x33000001]
    h_in += [F_PINF, F_QNAN, F_SNAN, F_NZ, F_THIRD]
    for op in ("vcvtb", "vcvtt"):
        for v in h_in:
            fp_test(g, op + ".f16.f32", "fpconv", f"{op}.f16.f32 s0, s1", [F_DEST, v])
        for v in (0x7BFF3C00, 0x84000001, 0xFC007C00, 0x7C017E01, 0x35550000):
            fp_test(g, op + ".f32.f16", "fpconv", f"{op}.f32.f16 s0, s1", [F_DEST, v])
    for imm in ("1.0", "-2.0", "0.125", "31.0", "-1.9375", "0.1328125"):
        g.test("vmov.imm", "fp", f"vmov.f32 s0, #{imm}", sregs=[F_DEST], out=("s0",))
    g.test("vmov.rs", "fp", ["vmov s0, r1", "vmov r0, s1"], {"r1": F_SNAN}, sregs=[F_DEST, F_NQNAN], out=("s0", "r0"))
    g.test(
        "vmov.rrss",
        "fp",
        ["vmov s0, s1, r1, r2", "vmov r3, r4, s2, s3"],
        {"r1": F_SNAN, "r2": 0x12345678},
        sregs=[F_DEST, F_DEST, F_QNAN, F_MINS],
        out=("s0", "s1", "r3", "r4"),
    )
    g.test(
        "vldr.vstr",
        "fp",
        ["vstr s1, [r9, #4]", "vldr s0, [r9, #8]", "ldr r0, [r9, #4]"],
        sregs=[F_DEST, F_SNAN],
        out=("s0", "r0"),
    )


def gen_fp_modes(g: Gen) -> None:
    """Niestandardowy FPSCR: RMode RP/RM/RZ, FZ, DN, AHP."""
    ops_r = [
        ("vadd.f32", "vadd.f32 s0, s1, s2", [F_ONE, 0x33800000]),  # remis w połowie ULP
        ("vadd.f32", "vadd.f32 s0, s1, s2", [F_MONE, 0xB3000000]),
        ("vsub.f32", "vsub.f32 s0, s1, s2", [F_ONE, F_MINS]),
        ("vmul.f32", "vmul.f32 s0, s1, s2", [F_THIRD, F_THREE]),
        ("vmul.f32", "vmul.f32 s0, s1, s2", [F_MAXN, F_TWO]),
        ("vmul.f32", "vmul.f32 s0, s1, s2", [F_MINN, 0xBF000001]),
        ("vdiv.f32", "vdiv.f32 s0, s1, s2", [F_ONE, F_THREE]),
        ("vdiv.f32", "vdiv.f32 s0, s1, s2", [F_MONE, F_THREE]),
        ("vsqrt.f32", "vsqrt.f32 s0, s1", [F_TWO]),
        ("vfma.f32", "vfma.f32 s0, s1, s2", [F_ONEP, F_ONEP]),
        ("vmla.f32", "vmla.f32 s0, s1, s2", [F_THIRD, F_THREE]),
        ("vcvt.f32.s32", "vcvt.f32.s32 s0, s1", [0x7FFFFFFF]),
        ("vcvt.f32.s32", "vcvt.f32.s32 s0, s1", [0xFEFFFFFF]),
        ("vcvt.f32.u32", "vcvt.f32.u32 s0, s1", [0x01000001]),
        ("vcvtr.s32.f32", "vcvtr.s32.f32 s0, s1", [0x40200000]),
        ("vcvtr.s32.f32", "vcvtr.s32.f32 s0, s1", [0xC0200000]),
        ("vcvtr.u32.f32", "vcvtr.u32.f32 s0, s1", [0x3FC00000]),
        ("vcvt.s32.f32", "vcvt.s32.f32 s0, s1", [0xBFC00000]),
        ("vcvtb.f16.f32", "vcvtb.f16.f32 s0, s1", [F_THIRD]),
        ("vcvtb.f16.f32", "vcvtb.f16.f32 s0, s1", [0x477FF000]),
        ("vcvt.f32.u32.fix", "vcvt.f32.u32 s0, s0, #1", []),
    ]
    for mode in (RP, RM, RZ):
        for form, body, vals in ops_r:
            if form.endswith(".fix"):
                fp_test(g, form, "fpmode", body, [0x7FFFFFFF], fpscr=mode)
            else:
                s = [F_MONE if "vfma" in form else F_ONE if "vmla" in form else F_DEST] + vals
                fp_test(g, form, "fpmode", body, s, fpscr=mode)
    ops_fz = [
        ("vadd.f32", "vadd.f32 s0, s1, s2", [F_MINS, F_MINS]),
        ("vadd.f32", "vadd.f32 s0, s1, s2", [F_MINS, F_ONE]),
        ("vadd.f32", "vadd.f32 s0, s1, s2", [F_MAXS, F_MINS]),
        ("vmul.f32", "vmul.f32 s0, s1, s2", [F_MINN, F_HALF]),
        ("vdiv.f32", "vdiv.f32 s0, s1, s2", [F_MINN, F_THREE]),
        ("vsqrt.f32", "vsqrt.f32 s0, s1", [F_MAXS]),
        ("vfma.f32", "vfma.f32 s0, s1, s2", [F_MINS, F_ONE]),
        ("vcmp.f32", "vcmp.f32 s1, s2", [F_MINS, F_PZ]),
        ("vcvt.s32.f32", "vcvt.s32.f32 s0, s1", [0x80000001]),
        ("vabs.f32", "vabs.f32 s0, s1", [0x80000001]),
        ("vneg.f32", "vneg.f32 s0, s1", [F_MINS]),
        ("vcvtb.f16.f32", "vcvtb.f16.f32 s0, s1", [0x33800000]),
        ("vcvtb.f32.f16", "vcvtb.f32.f16 s0, s1", [0x00000001]),
    ]
    # FZ nie dotyczy VABS/VNEG ani połowy precyzji (FPUnpack/FPRound dla N = 16 [DDI0403E A2.5.4])
    for form, body, vals in ops_fz:
        dest = F_PZ if form.startswith("vfma") else F_DEST  # VFMA: składnik 0, żeby spłaszczenie iloczynu było widać
        fp_test(g, form, "fpmode", body, [dest] + vals, fpscr=FZ)
    ops_dn = [
        ("vadd.f32", "vadd.f32 s0, s1, s2", [F_QNAN, F_ONE]),
        ("vmul.f32", "vmul.f32 s0, s1, s2", [F_ONE, F_SNAN]),
        ("vdiv.f32", "vdiv.f32 s0, s1, s2", [F_PZ, F_PZ]),
        ("vsqrt.f32", "vsqrt.f32 s0, s1", [F_NQNAN]),
        ("vfma.f32", "vfma.f32 s0, s1, s2", [F_QNAN, F_ONE]),
        ("vmla.f32", "vmla.f32 s0, s1, s2", [F_ONE, F_SNAN]),
        ("vabs.f32", "vabs.f32 s0, s1", [F_NQNAN]),
        ("vcvtb.f16.f32", "vcvtb.f16.f32 s0, s1", [F_QNAN]),
        ("vcvtb.f32.f16", "vcvtb.f32.f16 s0, s1", [0x00007E01]),
        ("vcvt.s32.f32", "vcvt.s32.f32 s0, s1", [F_QNAN]),
    ]
    for form, body, vals in ops_dn:
        fp_test(g, form, "fpmode", body, [F_DEST] + vals, fpscr=DN)
    fp_test(g, "vadd.f32", "fpmode", "vadd.f32 s0, s1, s2", [F_DEST, F_MINS, F_SNAN], fpscr=FZ | DN | RZ)
    fp_test(g, "vmul.f32", "fpmode", "vmul.f32 s0, s1, s2", [F_DEST, F_MAXN, F_THREE], fpscr=FZ | DN | RZ)
    # AHP: alternatywna połowa precyzji (wykładnik 31 = liczba, bez inf/NaN)
    for v in (0x477FE000, 0x477FF000, 0x47FFE000, 0x48000000, F_PINF, F_QNAN, F_NZ, F_MONE):
        fp_test(g, "vcvtb.f16.f32.ahp", "fpmode", "vcvtb.f16.f32 s0, s1", [F_DEST, v], fpscr=AHP)
    for v in (0x00007C00, 0x00007FFF, 0x0000FC01):
        fp_test(g, "vcvtb.f32.f16.ahp", "fpmode", "vcvtb.f32.f16 s0, s1", [F_DEST, v], fpscr=AHP)
    # skumulowane flagi zostają (bit IXC ustawiony na wejściu, działanie dokładne)
    fp_test(g, "vadd.f32", "fpmode", "vadd.f32 s0, s1, s2", [F_DEST, F_ONE, F_ONE], fpscr=0x9F)


# ---------------------------------------------------------------------------------------------------------------


def build() -> tuple[str, dict]:
    g = Gen()
    gen_alu(g)
    gen_encodings(g)
    gen_shifts(g)
    gen_imm(g)
    gen_mul(g)
    gen_div(g)
    gen_dsp_mul(g)
    gen_sat(g)
    gen_simd(g)
    gen_bits(g)
    gen_mem(g)
    gen_cond(g)
    gen_fp(g)
    gen_fp_modes(g)
    assert g.words <= MAX_WORDS, g.words
    head = [
        "/* CortexLab — funkcjonalny test instrukcji Cortex-M4F (Armv7-M + DSP + FPv4-SP), NUCLEO-G474RE i emulator.",
        " * PLIK GENEROWANY przez tests/calib/board/gen_func.py — nie edytować ręcznie.",
        " * uint32_t g4_func_run(uint32_t *out, uint32_t *scratch): zwraca liczbę słów zapisanych do out",
        f" * ({g.words} słów, {len(g.tests)} testów; opis słów: g474_func.json). */",
        ".syntax unified",
        ".thumb",
        "",
        '.section .text.g4_func_run, "ax", %progbits',
        ".balign 4",
        ".global g4_func_run",
        ".type g4_func_run, %function",
        ".thumb_func",
        "g4_func_run:",
        "    push {r3-r11, lr}",
        "    vpush {s16-s31}",
        "    push {r0, r1}",
        "    mov r11, r0",
        "    mov r9, r1",
        "    movw r10, #:lower16:g4_func_tab",
        "    movt r10, #:upper16:g4_func_tab",
    ]
    tail = [
        "@ koniec: liczba słów, FPSCR = 0",
        "    ldr r1, [sp]",
        "    sub r0, r11, r1",
        "    lsrs r0, r0, #2",
        "    movs r1, #0",
        "    vmsr fpscr, r1",
        "    add sp, sp, #8",
        "    vpop {s16-s31}",
        "    pop {r3-r11, pc}",
        ".size g4_func_run, . - g4_func_run",
        "",
        '.section .rodata.g4_func_tab, "a", %progbits',
        ".balign 4",
        "g4_func_tab:",
    ]
    for i in range(0, len(g.tab), 8):
        tail.append("    .word " + ", ".join(hx(v) for v in g.tab[i : i + 8]))
    tail.append(".size g4_func_tab, . - g4_func_tab")
    asm = "\n".join(head + g.code + tail) + "\n"
    meta = {
        "version": META_VERSION,
        "function": "g4_func_run",
        "words": g.words,
        "table_words": len(g.tab),
        "tests": g.tests,
    }
    return asm, meta


def meta_text(meta: dict) -> str:
    """JSON: jeden test na wiersz (czytelne różnice w gicie)."""
    lines = ["{"]
    for k, v in meta.items():
        if k != "tests":
            lines.append(f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)},")
    lines.append('  "tests": [')
    tests = [json.dumps(t, ensure_ascii=False, separators=(", ", ": ")) for t in meta["tests"]]
    lines.append(",\n".join("    " + t for t in tests))
    lines.append("  ]")
    lines.append("}")
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="tylko sprawdź, czy g474_func.S/.json są aktualne")
    args = ap.parse_args(argv)
    asm, meta = build()
    mt = meta_text(meta)
    if args.check:
        ok = ASM_FILE.exists() and ASM_FILE.read_text() == asm and META_FILE.exists() and META_FILE.read_text() == mt
        print("aktualne" if ok else "NIEAKTUALNE: uruchom python3 tests/calib/board/gen_func.py")
        return 0 if ok else 1
    ASM_FILE.write_text(asm)
    META_FILE.write_text(mt)
    print(f"{ASM_FILE.name}: {len(meta['tests'])} testów, {meta['words']} słów wyjścia, {len(asm)} B tekstu")
    return 0


if __name__ == "__main__":
    sys.exit(main())
