import re
import subprocess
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

    def test_m55_startup_enables_loop_branch_cache(self):
        # SCB->CCR (0xE000ED14) |= LOB: tylko na Armv8.1-M, także z GCC (bez __ARM_ARCH_8_1M_MAIN__) i soft-float
        for cfg in (
            {"id": "l1", "core": "m55", "opt": "O2", "fpu": "hard"},
            {"id": "l2", "core": "m55", "opt": "O1", "fpu": "soft"},
        ):
            res = self.build("t_unit.c", cfg)
            self.assertIn("-DCL_LOB=1", next(c for c in res["cmds"] if "cl_startup.c" in c))
        tc = next((t for t in AVAILABLE if t["kind"] == "gcc"), None)
        objdump = tc and Path(tc["path"]).with_name(Path(tc["path"]).name.replace("gcc", "objdump"))
        if not objdump or not objdump.exists():
            return
        with tempfile.TemporaryDirectory() as tmp:
            for core, want in (("m55", True), ("m33", False), ("m4", False)):
                cfg = {"id": "l" + core, "core": core, "opt": "O2", "fpu": "hard"}
                res = build.build_bench(tc, cfg, [{"path": str(FIRMWARE / "t_unit.c")}], Path(tmp) / core)
                self.assertTrue(res["ok"], res.get("log"))
                dis = subprocess.run(
                    [str(objdump), "-d", "--disassemble=Reset_Handler", res["elf"]], capture_output=True, text=True
                ).stdout
                orr = re.search(r"orr\.w\s+(r\d+), \1, #524288", dis)  # bit 19 (LOB)
                lob = orr and re.search(r"\bstr(\.w)?\s.*(0xd14|0xe000ed14)", dis)  # do CCR
                self.assertEqual(bool(lob), want, core + "\n" + dis[:1500])

    def test_cmsis_dependencies_are_linked(self):
        res = self.build("t_cmsis.c", {"id": "c", "core": "m7", "opt": "O2", "fpu": "hard"})
        self.assertIn("[CMSIS-DSP] dołączono", res["log"])


if __name__ == "__main__":
    unittest.main()


class Startup(unittest.TestCase):
    def test_lob_define_only_for_armv8_1m(self):
        self.assertEqual(build.startup_source({"core": "m55"}).get("defines"), ["-DCL_LOB=1"])
        for core in ("m0", "m0p", "m3", "m4", "m7", "m33"):
            self.assertNotIn("defines", build.startup_source({"core": core}), core)
        self.assertTrue(build.startup_source({"core": "m55"})["path"].endswith("cl_startup.c"))


class FloatPrintf(unittest.TestCase):
    def test_detects_float_formats_in_printf_family(self):
        self.assertTrue(build.uses_float_printf(['fprintf(f, "%d;%.4f\\n", i, x);']))
        self.assertTrue(build.uses_float_printf(['snprintf(buf, 16, "%8.3e", x);']))
        self.assertTrue(build.uses_float_printf(['printf("%lf", d);']))
        # vsnprintf/vfprintf (np. własna funkcja log) też idą przez _printf_float w newlib-nano
        wrapper = "void log(const char *f, ...) { vsnprintf(b, 64, f, a); }"
        self.assertTrue(build.uses_float_printf([wrapper, 'log("%f", x);']))
        self.assertTrue(build.uses_float_printf(['vfprintf(stderr, "%g", ap);']))
        self.assertTrue(build.uses_float_printf(['vsprintf(b, "%.2e", ap);']))
        self.assertFalse(build.uses_float_printf(['my_xprintf("%f", x);']))

    def test_ignores_integer_printf_and_percent_in_comments(self):
        self.assertFalse(build.uses_float_printf(['printf("%d %u %x\\n", a, b, c);']))
        self.assertFalse(build.uses_float_printf(["int x; /* 50% faster */"]))
        self.assertFalse(build.uses_float_printf(['printf("%d", n); /* 50% faster */', "// 20% f"]))


class Stubs(unittest.TestCase):
    def test_handles_become_arrays_and_functions_return_zero(self):
        src = build.make_stubs(["huart2", "HAL_Delay"])
        self.assertIn("uint32_t huart2[64];", src)
        self.assertIn("uint32_t HAL_Delay(void) { return 0; }", src)

    def test_names_that_are_not_c_identifiers_are_skipped(self):
        src = build.make_stubs(["foo.part.0", "ok_name"])
        self.assertNotIn("foo.part", src)
        self.assertIn("ok_name", src)
