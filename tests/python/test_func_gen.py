"""Funkcjonalny test instrukcji Cortex-M4F: generator (tests/calib/board/gen_func.py) i porównanie
(tests/calib/func_compare.py) — bez płytki i bez toolchainu."""

import contextlib
import importlib.util
import io
import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _load(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


gen = _load("calib_gen_func", ROOT / "tests" / "calib" / "board" / "gen_func.py")
fc = _load("calib_func_compare", ROOT / "tests" / "calib" / "func_compare.py")


class GeneratorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.asm, cls.meta = gen.build()

    def test_files_up_to_date(self):
        self.assertEqual(gen.ASM_FILE.read_text(), self.asm, "g474_func.S nieaktualny: uruchom gen_func.py")
        self.assertEqual(gen.META_FILE.read_text(), gen.meta_text(self.meta), "g474_func.json nieaktualny")
        self.assertEqual(json.loads(gen.META_FILE.read_text()), self.meta)

    def test_deterministic(self):
        asm2, meta2 = gen.build()
        self.assertEqual(asm2, self.asm)
        self.assertEqual(meta2, self.meta)

    def test_word_count(self):
        words = sum(len(t["out"]) for t in self.meta["tests"])
        self.assertEqual(self.meta["words"], words)
        self.assertLessEqual(words, gen.MAX_WORDS)
        self.assertEqual(self.meta["version"], 2)
        self.assertIn(f"({words} słów", self.asm)

    def test_metadata_fields(self):
        cats = set()
        # no exclusions: every word of every test is compared (metadata version 2)
        self.assertNotIn("known_fields", self.meta)
        for t in self.meta["tests"]:
            self.assertTrue({"form", "cat", "in", "out", "asm"} <= set(t), t)
            self.assertNotIn("known", t)
            self.assertTrue(t["out"])
            for v in t["in"].values():
                self.assertRegex(v, r"^0x[0-9a-f]{8}$")
            cats.add(t["cat"])
        self.assertTrue({"int", "shift", "mul", "div", "dsp", "sat", "simd", "bit", "mem", "cond", "fp"} <= cats)

    def test_table_matches_inputs(self):
        # tablica wejść: każde wejście testu (oraz wzorce scratch) dokładnie raz, w kolejności testów
        words = [
            int(x, 16) for line in self.asm.splitlines() if ".word" in line for x in line.split(".word")[1].split(",")
        ]
        self.assertEqual(len(words), self.meta["table_words"])
        n_in = sum(len(t["in"]) for t in self.meta["tests"])
        resets = self.asm.count("@ scratch[0..15] = wzorzec")
        self.assertEqual(n_in + 16 * resets, len(words))

    def test_coverage(self):
        forms = {t["form"] for t in self.meta["tests"]}
        par = {
            p + o for p in ("s", "q", "sh", "u", "uq", "uh") for o in ("add16", "sub16", "asx", "sax", "add8", "sub8")
        }
        self.assertTrue(par <= forms)
        for f in ("umaal", "sdiv", "udiv", "smlaldx", "smmlsr", "qdsub", "ssat16", "usada8", "sel", "pkhtb"):
            self.assertIn(f, forms)
        for f in ("vfnms.f32", "vcvtr.s32.f32", "vcvtt.f16.f32", "vcmpe.f32.z", "strex.clrex", "tbh", "it.cond"):
            self.assertIn(f, forms)
        conds = [t for t in self.meta["tests"] if t["form"] == "it.cond"]
        self.assertEqual(sorted(int(t["in"]["apsr"], 16) >> 28 for t in conds), list(range(16)))


class CompareTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.meta = json.loads(gen.META_FILE.read_text())
        cls.n = cls.meta["words"]
        cls.base = [(0x9E3779B9 * (i + 1)) & 0xFFFFFFFF for i in range(cls.n)]
        cls.offs = {}
        off = 0
        for i, t in enumerate(cls.meta["tests"]):
            cls.offs[i] = off
            off += len(t["out"])

    def find(self, pred):
        for i, t in enumerate(self.meta["tests"]):
            if pred(t):
                return i, t
        self.fail("brak testu")

    def word(self, i, field):
        return self.offs[i] + self.meta["tests"][i]["out"].index(field)

    def test_identical(self):
        res = fc.compare(self.meta, self.base, list(self.base))
        self.assertTrue(res["ok"])
        self.assertEqual(res["mismatches"], [])
        self.assertEqual(res["tests_failed"], 0)
        self.assertEqual(res["layout_words"], self.n)

    def test_groups(self):
        emu = list(self.base)
        i_int, _ = self.find(lambda t: t["cat"] == "int" and t["out"] == ["r0", "apsr"])
        emu[self.word(i_int, "r0")] ^= 1
        emu[self.word(i_int, "apsr")] ^= (1 << 29) | (1 << 27) | (1 << 17)  # C, Q, GE1
        i_fp, _ = self.find(lambda t: t["cat"] == "fp" and "fpscr" in t["out"])
        emu[self.word(i_fp, "fpscr")] ^= (1 << 31) | (1 << 4) | (1 << 24)  # N, IXC, FZ
        # a directed-rounding test (FPSCR.RMode = RP) counts like any other
        i_rm, _ = self.find(lambda t: t["cat"] == "fpmode" and t["in"].get("fpscr") == "0x00400000")
        emu[self.word(i_rm, "s0")] ^= 1
        res = fc.compare(self.meta, self.base, emu)
        c = res["counts"]
        self.assertEqual(c["result"], 2)
        self.assertEqual((c["apsr_nzcv"], c["apsr_q"], c["apsr_ge"], c["apsr_other"]), (1, 1, 1, 0))
        self.assertEqual((c["fpscr_nzcv"], c["fpscr_exc"], c["fpscr_ctrl"]), (1, 1, 1))
        self.assertEqual(res["tests_failed"], 3)
        self.assertFalse(res["ok"])
        self.assertNotIn("known", res)
        ge = next(m for m in res["mismatches"] if m["group"] == "apsr_ge")
        self.assertEqual(ge["bits"], ["GE1"])
        self.assertEqual(ge["board"], f"0x{self.base[self.word(i_int, 'apsr')]:08x}")
        exc = next(m for m in res["mismatches"] if m["group"] == "fpscr_exc")
        self.assertEqual(exc["bits"], ["IXC"])
        self.assertIn(i_rm, [m["test"] for m in res["mismatches"] if m["group"] == "result"])

    def test_old_known_tags_are_ignored(self):
        # metadata version 1 marked tests "known" (and FPSCR flags as "fpflags"): every difference counts now
        meta = json.loads(json.dumps(self.meta))
        meta["known_fields"] = {"fpscr_exc": "fpflags"}
        i_fp, _ = self.find(lambda t: t["cat"] == "fp" and "fpscr" in t["out"])
        meta["tests"][i_fp]["known"] = "rmode"
        emu = list(self.base)
        emu[self.word(i_fp, "fpscr")] ^= 1 << 4
        res = fc.compare(meta, self.base, emu)
        self.assertEqual((res["tests_failed"], res["counts"]["fpscr_exc"]), (1, 1))
        self.assertIn("WYNIK: są rozbieżności", fc.report(res))

    def test_condition_bits(self):
        emu = list(self.base)
        i, _ = self.find(lambda t: t["form"] == "it.cond")
        emu[self.word(i, "r0")] ^= 1 << 2
        res = fc.compare(self.meta, self.base, emu)
        self.assertEqual(res["mismatches"][0]["bits"], ["it.cs"])

    def test_bytes_and_short_dump(self):
        raw = struct.pack(f"<{self.n}I", *self.base)
        res = fc.compare(self.meta, raw, raw[:-8])
        self.assertEqual(res["missing_words"], 2)
        self.assertFalse(res["ok"])

    def test_cli(self):
        emu = list(self.base)
        emu[0] ^= 0x80000000
        with tempfile.TemporaryDirectory() as d:
            b, e, j = Path(d) / "b.bin", Path(d) / "e.bin", Path(d) / "r.json"
            b.write_bytes(struct.pack(f"<{self.n}I", *self.base))
            e.write_bytes(struct.pack(f"<{self.n}I", *emu))
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                rc = fc.main([str(gen.META_FILE), str(b), str(e), "--json", str(j)])
            self.assertEqual(rc, 1)
            self.assertIn("z rozbieżnością: 1", out.getvalue())
            self.assertEqual(json.loads(j.read_text())["tests_failed"], 1)
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(fc.main([str(gen.META_FILE), str(b), str(b)]), 0)


if __name__ == "__main__":
    unittest.main()
