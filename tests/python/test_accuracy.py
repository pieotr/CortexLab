"""Accuracy mode: statistics merge, histogram ranges, session files, the reference program and the whole host pass."""

import json
import math
import random
import struct
import sys
import tempfile
import threading
import time
import unittest
from fractions import Fraction
from pathlib import Path
from unittest import mock

from cortexlab import accuracy, jobs, paths

TCODE_I16, TCODE_I32 = 4, 6

HOST = """#include "cl_ref.h"
#include <stdint.h>
cl_real mul_wzorzec(cl_real a, cl_real b);
#define CL_NIN 2
#define CL_NOUT 1
static void cl_call(const double *in, cl_real *out) { out[0] = (cl_real)mul_wzorzec((cl_real)in[0], (cl_real)in[1]); }
#include "cl_acc_host.h"
"""
REF = '#include "cl_ref.h"\ncl_real mul_wzorzec(cl_real a, cl_real b)\n{\n    return a * b;\n}\n'
PROTO = "cl_real mul_wzorzec(cl_real a, cl_real b)"


def acc_of(errs: list[float], refs: list[float] | None = None, i0: int = 0) -> dict:
    """Accumulator row as the reference program prints it, from a list of errors."""
    n = len(errs)
    mean = sum(errs) / n
    mn, mx = min(errs), max(errs)
    row = [
        n,
        0,
        mean,
        sum((e - mean) ** 2 for e in errs),
        mn,
        i0 + errs.index(mn),
        mx,
        i0 + errs.index(mx),
        sum(abs(e) for e in errs),
        sum(e * e for e in errs),
        sum(r * r for r in (refs or [1.0] * n)),
    ]
    return accuracy._acc(row)


class Statistics(unittest.TestCase):
    def test_merge_matches_one_pass(self):
        rnd = random.Random(3)
        errs = [rnd.gauss(0.2, 1.5) for _ in range(1000)]
        whole = acc_of(errs)
        merged = None
        for lo, hi in ((0, 1), (1, 400), (400, 401), (401, 1000)):
            merged = accuracy.merge(merged, acc_of(errs[lo:hi], i0=lo))
        for key in ("n", "mean", "m2", "min", "max", "sabs", "se2", "imin", "imax"):
            self.assertAlmostEqual(merged[key], whole[key], places=9, msg=key)
        # pusta część (same nieliczby) nie zmienia statystyki
        empty = dict(acc_of([1.0]), n=0, bad=3)
        self.assertEqual(accuracy.merge(merged, empty)["bad"], 3)
        self.assertEqual(accuracy.merge(merged, empty)["n"], 1000)

    def test_finish(self):
        s = accuracy.finish(acc_of([0.0, 1.0, -3.0, 2.0], refs=[10.0] * 4))
        self.assertEqual(s["n"], 4)
        self.assertAlmostEqual(s["mean"], 0.0)
        self.assertAlmostEqual(s["std"], math.sqrt(14 / 3))
        self.assertAlmostEqual(s["rms"], math.sqrt(14 / 4))
        self.assertEqual((s["maxabs"], s["iworst"]), (3.0, 2))
        self.assertAlmostEqual(s["snr"], 10 * math.log10(400 / 14))
        self.assertFalse(s["exact"])
        exact = accuracy.finish(acc_of([0.0, 0.0]))
        self.assertTrue(exact["exact"])
        self.assertIsNone(exact["snr"])
        self.assertEqual(accuracy.finish({"n": 0, "bad": 2}), {"n": 0, "bad": 2})

    def test_hist_ranges_shared_and_own(self):
        acc = [[acc_of([-1.0, 1.0])], [acc_of([-1e-6, 3e-6])]]
        outs = [{"key": "@ret", "e0": 0, "e1": 1, "lsb": None}]
        hist = accuracy.hist_ranges(acc, outs)
        self.assertEqual([h["k"] for h in hist], [-1, 0, 1])
        self.assertAlmostEqual(hist[0]["lo"], -1.2)
        self.assertAlmostEqual(hist[0]["hi"], 1.2)
        self.assertAlmostEqual(hist[2]["lo"], -1.4e-6)
        self.assertAlmostEqual(hist[2]["hi"], 3.4e-6)
        # wszystkie błędy równe: zakres ±½ LSB wokół wartości
        same = accuracy.hist_ranges([[acc_of([0.0, 0.0])]], [{"key": "", "e0": 0, "e1": 1, "lsb": 2**-15}])
        self.assertEqual((same[0]["lo"], same[0]["hi"]), (-(2**-16), 2**-16))
        self.assertTrue(all(h["bins"] == accuracy.HIST_BINS for h in hist))


class ExtremeValues(unittest.TestCase):
    """Garbage output of an implementation (huge or tiny errors) must give valid JSON and honest statistics."""

    @staticmethod
    def part(lo: int, errs: list[float]) -> dict:
        n = len(errs)
        mean = sum(errs) / n
        row = [n, 0, mean, sum((e - mean) ** 2 for e in errs), min(errs), lo + errs.index(min(errs))]
        row += [max(errs), lo + errs.index(max(errs)), sum(map(abs, errs)), sum(e * e for e in errs), float(n)]
        return {"from": lo, "to": lo + n, "impls": [{"el": [row], "hist": []}]}

    def test_merge_does_not_depend_on_the_order_chunks_finish(self):
        """Equal extremes in several chunks: the first iteration is reported, whichever chunk ended first."""
        errs = [(i % 5) - 2 for i in range(300)]  # min -2 first at i = 0, max 2 first at i = 4
        parts = [self.part(lo, errs[lo : lo + 100]) for lo in (0, 100, 200)]
        for order in (parts, parts[::-1], [parts[1], parts[2], parts[0]]):
            s = accuracy._merge_parts(order, 1, 1)[0][0]
            self.assertEqual((s["imax"], s["imin"]), (4, 0))

    def test_values_outside_double_never_reach_the_browser_as_nan(self):
        """Huge errors: the sums overflow; the answer stays valid JSON and is not "bez błędu"."""
        big = accuracy._acc([2, 0, 1e300, 1e400, -1e300, 0, 1e300, 1, 2e300, None, 1.0])
        s = accuracy.finish(accuracy.merge(None, big))
        json.dumps(s, allow_nan=False)
        self.assertFalse(s["exact"])
        self.assertIsNone(s["rms"])
        self.assertIsNone(s["std"])
        self.assertIsNone(s["snr"])
        self.assertEqual(s["maxabs"], 1e300)

    def test_tiny_errors_are_not_exact(self):
        """se2 below the double range reads as 0, but the errors are not zero."""
        s = accuracy.finish(accuracy._acc([1, 0, 1e-200, 0.0, 1e-200, 0, 1e-200, 0, 1e-200, 1e-400, 1.0]))
        self.assertFalse(s["exact"])

    def test_snr_of_extreme_ratios(self):
        """SNR = 10·log10(Σref² / Σerr²) = 10·log10(1e300 / 1e-320) = 6200 dB, although the ratio overflows."""
        s = accuracy.finish(accuracy._acc([1, 0, 1e-160, 0.0, 1e-160, 0, 1e-160, 0, 1e-160, 1e-320, 1e300]))
        self.assertAlmostEqual(s["snr"], 6200.0, delta=1e-3)  # 1e-320 is subnormal: 6200.00005

    def test_histogram_range_stays_finite(self):
        stats = [accuracy._acc([2, 0, 0.0, 0.0, -1.7e308, 0, 1.7e308, 1, 1.0, 1.0, 1.0])]
        lo, hi = accuracy._span(stats, {"lsb": None})
        self.assertTrue(math.isfinite(lo) and math.isfinite(hi) and hi > lo)
        same = [accuracy._acc([2, 0, 1.0, 0.0, 1.0, 0, 1.0, 1, 2.0, 2.0, 1.0])]
        for lsb in (0, -1, "x", None, 2**-15):
            lo, hi = accuracy._span(same, {"lsb": lsb})
            self.assertTrue(hi > lo, lsb)


class Session(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.object(paths, "WORK_DIR", Path(self.tmp.name))
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_put_blob_positioned_and_validated(self):
        sid = "ab12cd34"
        accuracy.put_blob(sid, "f1_0.bin", 4, b"WXYZ")
        r = accuracy.put_blob(sid, "f1_0.bin", 0, b"abcd")
        self.assertEqual(r["size"], 8)
        self.assertEqual((accuracy.session_dir(sid) / "f1_0.bin").read_bytes(), b"abcdWXYZ")
        for bad_sid in ("", "../x", "ABCDEF12", "a" * 40, None):
            with self.assertRaises(RuntimeError):
                accuracy.put_blob(bad_sid, "in_0.bin", 0, b"x")
        for bad_name in ("x.bin", "../in_0.bin", "in_0.txt", "in_1234.bin"):
            with self.assertRaises(RuntimeError):
                accuracy.put_blob(sid, bad_name, 0, b"x")
        with self.assertRaises(RuntimeError):
            accuracy.put_blob(sid, "in_0.bin", accuracy.MAX_FILE, b"x")
        with self.assertRaises(RuntimeError):
            accuracy.put_blob(sid, "in_0.bin", -1, b"x")
        accuracy.drop({"sid": sid})
        self.assertFalse(accuracy.session_dir(sid).exists())

    def test_run_rejects_missing_or_short_files(self):
        job = jobs.Job("acc")
        with self.assertRaisesRegex(RuntimeError, "brak danych sesji"):
            accuracy.run_job(job, {"sid": "00000000"})
        sid = "11112222"
        accuracy.put_blob(sid, "in_0.bin", 0, b"\0" * 16)
        accuracy.put_blob(sid, "f1_0.bin", 0, b"\0" * 4)
        req = {
            "sid": sid,
            "iters": 2,
            "nin": 2,
            "nout": 1,
            "groups": ["in_0.bin"],
            "impls": [{"id": "A", "file": "f1_0.bin", "group": 0, "row": 4, "fmt": [TCODE_I32, 30]}],
            "files": {"wzorzec.c": REF},
            "host": HOST,
        }
        with self.assertRaisesRegex(RuntimeError, "plik wejść in_0.bin ma złą długość"):
            accuracy.run_job(job, req)
        self.assertFalse(accuracy.session_dir(sid).exists(), "session folder removed after a failed run")

    def test_description_names_data_files_relative_to_the_session_folder(self):
        """A C program on Windows opens paths in the ANSI code page: %TEMP% of "Paweł" would not open."""
        folder = Path(self.tmp.name) / "Paweł łódź"
        folder.mkdir()
        impls = [{"file": "f1_0.bin", "group": 0, "row": 4, "fmt": [6, 30]}]
        desc = accuracy._desc(folder, 1, 0, 10, ["in_0.bin"], impls, [])
        text = desc.read_text(encoding="utf-8")
        self.assertNotIn(str(folder), text)
        self.assertEqual(text.splitlines()[2], "in_0.bin")
        self.assertEqual(text.splitlines()[4], "f1_0.bin")

    def test_a_new_file_written_twice_at_once_keeps_both_chunks(self):
        """Two chunks of a new file arriving together: the second must not truncate the first."""
        with mock.patch.object(Path, "exists", return_value=False):
            accuracy.put_blob("abcdef01", "in_0.bin", 4, b"BBBB")
            accuracy.put_blob("abcdef01", "in_0.bin", 0, b"AAAA")
        self.assertEqual((accuracy.session_dir("abcdef01") / "in_0.bin").read_bytes(), b"AAAABBBB")

    @unittest.skipIf(sys.platform == "win32", "uses a shell script")
    def test_cancel_stops_a_running_reference_chunk(self):
        folder = Path(self.tmp.name)
        exe = folder / "wzorzec"
        exe.write_text("#!/bin/sh\nsleep 30\n")
        exe.chmod(0o755)
        job = jobs.Job("acc")
        threading.Timer(0.4, lambda: setattr(job, "cancel", True)).start()
        t0 = time.time()
        impls = [{"file": "f1_0.bin", "group": 0, "row": 4, "fmt": [6, 30]}]
        with self.assertRaisesRegex(RuntimeError, "Przerwano"):
            accuracy._chunk(exe, folder, 1, 0, 10, ["in_0.bin"], impls, [], job)
        self.assertLess(time.time() - t0, 5)


@unittest.skipUnless(accuracy.host_cc(), "no C compiler for this computer")
class HostProgram(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.object(paths, "WORK_DIR", Path(self.tmp.name))
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_check_reports_precision_and_compile_errors(self):
        res = accuracy.check(jobs.Job("acc-check"), {"files": {"wzorzec.c": REF}, "host": HOST, "proto": PROTO})
        self.assertGreaterEqual(res["info"]["mant"], 64)
        self.assertIn(res["info"]["type"], ("__float128", "long double"))
        bad = {"files": {"wzorzec.c": REF.replace("return a * b;", "return a * ;")}, "host": HOST}
        with self.assertRaisesRegex(RuntimeError, "Wzorzec się nie kompiluje") as err:
            accuracy.check(jobs.Job("acc-check"), bad)
        # the log names the file as the build logs do ("wzorzec.c:4:…"), without the job folder
        self.assertRegex(str(err.exception), r"(?m)^wzorzec\.c:4:\d+: error")
        self.assertNotIn(str(paths.WORK_DIR), str(err.exception))
        # prototyp inny niż w programie wzorca: błąd kompilatora, nie zły wynik
        other = {"files": {"wzorzec.c": REF.replace("cl_real b)", "double b)")}, "host": HOST, "proto": PROTO}
        with self.assertRaisesRegex(RuntimeError, "Wzorzec się nie kompiluje"):
            accuracy.check(jobs.Job("acc-check"), other)

    def test_run_job_exact_statistics(self):
        """Two implementations of a × b (Q15 inputs): int32 Q30 with known errors and int16 Q15 rounded."""
        rnd = random.Random(7)
        iters = 3000
        sid = "c0ffee00"
        a = [rnd.randint(-32768, 32767) for _ in range(iters)]
        b = [rnd.randint(-32768, 32767) for _ in range(iters)]
        ins = b"".join(struct.pack("<dd", x / 32768, y / 32768) for x, y in zip(a, b, strict=True))
        e1 = [(i % 5) - 2 for i in range(iters)]  # błąd Q30 w LSB
        f1 = b"".join(struct.pack("<i", x * y + e) for x, y, e in zip(a, b, e1, strict=True))
        q15 = [max(-32768, min(32767, round(Fraction(x * y, 32768)))) for x, y in zip(a, b, strict=True)]
        f2 = b"".join(struct.pack("<h", v) for v in q15)
        # w dowolnej kolejności i kawałkami, jak z kilku wątków przeglądarki
        accuracy.put_blob(sid, "in_0.bin", 8000, ins[8000:])
        accuracy.put_blob(sid, "in_0.bin", 0, ins[:8000])
        accuracy.put_blob(sid, "f1_0.bin", 0, f1)
        accuracy.put_blob(sid, "f1_1.bin", 0, f2)
        req = {
            "sid": sid,
            "iters": iters,
            "nin": 2,
            "nout": 1,
            "threads": 4,
            "groups": ["in_0.bin"],
            "impls": [
                {"id": "A", "file": "f1_0.bin", "group": 0, "row": 4, "fmt": [TCODE_I32, 30]},
                {"id": "B", "file": "f1_1.bin", "group": 0, "row": 2, "fmt": [TCODE_I16, 15]},
            ],
            "outs": [{"key": "@ret", "e0": 0, "e1": 1, "lsb": 2**-30}],
            "files": {"wzorzec.c": REF},
            "host": HOST,
            "proto": PROTO,
        }
        job = jobs.Job("acc")
        res = accuracy.run_job(job, req)
        self.assertEqual(job.done, job.total)
        self.assertFalse(accuracy.session_dir(sid).exists())
        self.assertEqual(res["iters"], iters)
        exact_a = [Fraction(e, 2**30) for e in e1]
        exact_b = [Fraction(v, 2**15) - Fraction(x * y, 2**30) for v, x, y in zip(q15, a, b, strict=True)]
        for k, errs in enumerate((exact_a, exact_b)):
            out = res["impls"][k]["outs"][0]
            s = out["all"]
            n = len(errs)
            mean = sum(errs) / n
            self.assertEqual((s["n"], s["bad"]), (iters, 0))
            self.assertAlmostEqual(s["mean"], float(mean), delta=1e-15)
            self.assertAlmostEqual(s["min"], float(min(errs)), delta=1e-18)
            self.assertAlmostEqual(s["max"], float(max(errs)), delta=1e-18)
            self.assertEqual(s["imax"], errs.index(max(errs)))
            self.assertAlmostEqual(s["rms"], math.sqrt(float(sum(e * e for e in errs) / n)), delta=1e-15)
            var = float(sum((e - mean) ** 2 for e in errs) / (n - 1))
            self.assertAlmostEqual(s["std"], math.sqrt(var), delta=1e-15)
            for h in (out["hist"], out["own"]):
                self.assertEqual(sum(h["counts"]) + h["under"] + h["over"], iters)
                self.assertEqual(len(h["counts"]), accuracy.HIST_BINS)
            self.assertEqual(len(out["el"]), 1)
        # B zaokrągla do Q15: |błąd| ≤ ½ LSB Q15 (i wynik nasycony przy −1 · −1)
        sat = [i for i, (x, y) in enumerate(zip(a, b, strict=True)) if x * y >= 2**30]
        if not sat:
            self.assertLessEqual(res["impls"][1]["outs"][0]["all"]["maxabs"], 2**-16)
        # wspólny zakres histogramu obejmuje oba rozrzuty, własny zakres A jest węższy niż B
        ha, hb = res["impls"][0]["outs"][0]["own"], res["impls"][1]["outs"][0]["own"]
        self.assertLess(ha["hi"] - ha["lo"], hb["hi"] - hb["lo"])
        self.assertEqual(res["impls"][0]["outs"][0]["hist"]["lo"], res["impls"][1]["outs"][0]["hist"]["lo"])
        json.dumps(res)  # wynik idzie do przeglądarki jako JSON

    def test_nan_results_are_counted_not_compared(self):
        sid = "deadbeef"
        accuracy.put_blob(sid, "in_0.bin", 0, struct.pack("<dddd", 0.5, 0.5, 0.25, 2.0))
        accuracy.put_blob(sid, "f1_0.bin", 0, struct.pack("<ff", float("nan"), 0.5))
        req = {
            "sid": sid,
            "iters": 2,
            "nin": 2,
            "nout": 1,
            "groups": ["in_0.bin"],
            "impls": [{"id": "A", "file": "f1_0.bin", "group": 0, "row": 4, "fmt": [0, 0]}],
            "files": {"wzorzec.c": REF},
            "host": HOST,
        }
        s = accuracy.run_job(jobs.Job("acc"), req)["impls"][0]["outs"][0]["all"]
        self.assertEqual((s["n"], s["bad"]), (1, 1))
        self.assertTrue(s["exact"])


if __name__ == "__main__":
    unittest.main()
