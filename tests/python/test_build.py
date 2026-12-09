import tempfile
import unittest
from pathlib import Path

from cortexlab import build, toolchains
from cortexlab.paths import APP_DIR

FIRMWARE = APP_DIR / "tests" / "firmware" / "src"
AVAILABLE = toolchains.detect(force=True)


@unittest.skipUnless(AVAILABLE, "no ARM toolchain installed")
class Build(unittest.TestCase):
    def build(self, source, cfg):
        tc = next((t for t in AVAILABLE if t["kind"] == "gcc"), AVAILABLE[0])
        with tempfile.TemporaryDirectory() as tmp:
            res = build.build_bench(tc, cfg, [{"path": str(FIRMWARE / source)}], Path(tmp))
            self.assertTrue(res["ok"], res.get("log"))
            self.assertTrue(Path(res["elf"]).read_bytes().startswith(b"\x7fELF"))
            return res

    def test_plain(self):
        self.build("t_unit.c", {"id": "a", "core": "m4", "opt": "O2", "fpu": "hard"})

    def test_lto_on_m0(self):
        self.build("t_int.c", {"id": "b", "core": "m0", "opt": "O3", "lto": True})

    def test_cmsis_dependencies_are_linked(self):
        res = self.build("t_cmsis.c", {"id": "c", "core": "m7", "opt": "O2", "fpu": "hard"})
        self.assertIn("[CMSIS-DSP] dołączono", res["log"])


if __name__ == "__main__":
    unittest.main()


class FloatPrintf(unittest.TestCase):
    def test_detects_float_formats_in_printf_family(self):
        self.assertTrue(build.uses_float_printf(['fprintf(f, "%d;%.4f\\n", i, x);']))
        self.assertTrue(build.uses_float_printf(['snprintf(buf, 16, "%8.3e", x);']))
        self.assertTrue(build.uses_float_printf(['printf("%lf", d);']))

    def test_ignores_integer_printf_and_percent_in_comments(self):
        self.assertFalse(build.uses_float_printf(['printf("%d %u %x\\n", a, b, c);']))
        self.assertFalse(build.uses_float_printf(["int x; /* 50% faster */"]))


class Stubs(unittest.TestCase):
    def test_handles_become_arrays_and_functions_return_zero(self):
        src = build.make_stubs(["huart2", "HAL_Delay"])
        self.assertIn("uint32_t huart2[64];", src)
        self.assertIn("uint32_t HAL_Delay(void) { return 0; }", src)

    def test_names_that_are_not_c_identifiers_are_skipped(self):
        src = build.make_stubs(["foo.part.0", "ok_name"])
        self.assertNotIn("foo.part", src)
        self.assertIn("ok_name", src)
