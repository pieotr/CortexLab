import re
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from cortexlab import build, jobs, toolchains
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

    def test_m55_startup_defines_lob(self):
        # SCB->CCR (0xE000ED14) |= LOB: only on Armv8.1-M, also with GCC (no __ARM_ARCH_8_1M_MAIN__) and soft-float
        for cfg in (
            {"id": "l1", "core": "m55", "opt": "O2", "fpu": "hard"},
            {"id": "l2", "core": "m55", "opt": "O1", "fpu": "soft"},
        ):
            res = self.build("t_unit.c", cfg)
            self.assertIn("-DCL_LOB=1", next(c for c in res["cmds"] if "cl_startup.c" in c))

    def test_m55_startup_enables_loop_branch_cache(self):
        """The Reset_Handler code itself: ORR #(1 << 19) (CCR.LOB, Armv8.1-M ARM D1.2.4) stored to 0xE000ED14."""
        tc = next((t for t in AVAILABLE if t["kind"] == "gcc"), None)
        objdump = tc and Path(tc["path"]).with_name(Path(tc["path"]).name.replace("gcc", "objdump"))
        if not objdump or not objdump.exists():
            self.skipTest("no GCC with arm-none-eabi-objdump next to it")
        with tempfile.TemporaryDirectory() as tmp:
            for core, want in (("m55", True), ("m33", False), ("m4", False)):
                cfg = {"id": "l" + core, "core": core, "opt": "O2", "fpu": "hard"}
                res = build.build_bench(tc, cfg, [{"path": str(FIRMWARE / "t_unit.c")}], Path(tmp) / core)
                self.assertTrue(res["ok"], res.get("log"))
                dis = subprocess.run(
                    [str(objdump), "-d", "--disassemble=Reset_Handler", res["elf"]], capture_output=True, text=True
                ).stdout
                orr = re.search(r"orr\.w\s+(r\d+), \1, #524288", dis)  # bit 19 (LOB)
                lob = orr and re.search(r"\bstr(\.w)?\s.*(0xd14|0xe000ed14)", dis)  # to CCR
                self.assertEqual(bool(lob), want, core + "\n" + dis[:1500])

    def test_cmsis_dependencies_are_linked(self):
        res = self.build("t_cmsis.c", {"id": "c", "core": "m7", "opt": "O2", "fpu": "hard"})
        self.assertIn("[CMSIS-DSP] dołączono", res["log"])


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


CXX_SOURCE = r"""
#include "cl_harness.h"
struct Filter { virtual int step(int x) = 0; virtual ~Filter() {} };
struct Gain : Filter { int g; Gain(int g) : g(g) {} int step(int x) override { return g * x; } };
struct Global { int v; Global() : v(7) {} ~Global() { v = 0; } };
Global global;  /* destructor registered with __cxa_atexit (needs __dso_handle) */
extern "C" int main(void)
{
  Filter *f = new Gain(3);
  CL_BENCH_BEGIN(0, "cpp");
  volatile int r = f->step(5) + global.v;
  CL_BENCH_END(0);
  delete f;
  return r;
}
"""


class Cxx(unittest.TestCase):
    def test_flags_follow_the_user(self):
        self.assertEqual(build.cxx_flags(["-O2"]), ["-fno-exceptions", "-fno-rtti"])
        self.assertEqual(build.cxx_flags(["-O2", "-fexceptions", "-frtti"]), [])
        self.assertEqual(build.cxx_flags(["-fno-rtti"]), ["-fno-exceptions"])

    def test_link_driver(self):
        with tempfile.TemporaryDirectory() as tmp:
            gcc = Path(tmp) / "arm-none-eabi-gcc"
            gcc.write_text("")
            tc = {"kind": "gcc", "path": str(gcc)}
            self.assertEqual(build.cxx_link(tc), (str(gcc), ["-lstdc++", "-lsupc++"]))
            (Path(tmp) / "arm-none-eabi-g++").write_text("")
            self.assertEqual(build.cxx_link(tc), (str(Path(tmp) / "arm-none-eabi-g++"), []))
        self.assertEqual(build.cxx_link({"kind": "gcc", "path": "/x/arm-none-eabi-g++"}), ("/x/arm-none-eabi-g++", []))

    def test_undefined_symbols_keep_whole_cxx_names(self):
        out = (
            "ld: f.o:(.rodata._ZTI6Filter+0x0): undefined reference to `vtable for __cxxabiv1::__class_type_info'\n"
            "ld: f.o: in function `main': f.cpp:9: undefined reference to `operator new(unsigned int)'\n"
            "ld: undefined reference to `HAL_Delay'\n"
            "ld.lld: error: undefined symbol: huart2\n>>> referenced by main.c\n"
        )
        self.assertEqual(
            build.undefined_symbols(out),
            ["HAL_Delay", "huart2", "operator new(unsigned int)", "vtable for __cxxabiv1::__class_type_info"],
        )
        self.assertNotIn("operator", build.make_stubs(build.undefined_symbols(out)))

    def build_cxx(self, tc: dict) -> dict:
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "filtr.cpp"
            src.write_text(CXX_SOURCE)
            cfg = {"id": "cpp", "core": "m4", "opt": "O2", "fpu": "hard"}
            return build.build_bench(tc, cfg, [{"path": str(src)}], Path(tmp) / "out")

    @unittest.skipUnless(any(t["kind"] == "gcc" for t in AVAILABLE), "no GCC installed")
    def test_classes_with_virtual_functions_and_new_link_with_gcc(self):
        tc = next(t for t in AVAILABLE if t["kind"] == "gcc")
        _, out, _ = build.run([tc["path"], "-print-prog-name=cc1plus"])
        if not Path(out.strip()).is_absolute():
            self.skipTest("this GCC has no C++ compiler")
        res = self.build_cxx(tc)
        # either it links, or the log says which package is missing (never just "undefined vtable for …")
        if not res["ok"]:
            self.assertIn("libstdc++-arm-none-eabi-newlib", res["log"])
            return
        self.assertIn("-fno-exceptions", next(c for c in res["cmds"] if "filtr.cpp" in c))
        self.assertIn("-Wl,--defsym=__dso_handle=0", res["cmds"][-1])

    @unittest.skipUnless(any(t["kind"] == "clang" and not t["problem"] for t in AVAILABLE), "no clang with lld")
    def test_clang_explains_the_missing_cxx_runtime(self):
        res = self.build_cxx(next(t for t in AVAILABLE if t["kind"] == "clang" and not t["problem"]))
        self.assertFalse(res["ok"])
        self.assertIn("Kod C++ buduj z GCC", res["log"])


class SourceNames(unittest.TestCase):
    """File names typed in the UI: long names keep the extension, two names for one file are an error."""

    def fragment(self, files: dict) -> tuple[list, list, Path]:
        seen, logs = [], []

        def fake_build(tc, cfg, sources, out_dir, include_dirs=()):
            seen.append(sources)
            return {"ok": False, "stage": "compile", "log": ""}

        job = mock.Mock(id="names", done=0, cancel=False)
        job.add_log.side_effect = logs.append
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        with (
            mock.patch.object(build, "get_toolchain", return_value={"kind": "gcc", "banner": "gcc", "source": "x"}),
            mock.patch.object(build, "build_bench", side_effect=fake_build),
            mock.patch.object(build, "WORK_DIR", Path(tmp.name)),
        ):
            build.fragment_build(job, {"variants": [{"id": "A", "files": files}], "configs": [{"id": "c"}]})
        return seen[0], logs, Path(tmp.name) / "jobs" / "names" / "A" / "src"

    def test_long_names_are_compiled_and_included(self):
        long_c = "filtr_fir_q15_dolnoprzepustowy_zoptymalizowany_dla_cortex_m4.c"
        long_h = long_c[:-2] + ".h"
        sources, logs, src_dir = self.fragment({"main.c": "", long_c: "", long_h: ""})
        self.assertEqual(sorted(Path(s["path"]).name for s in sources), sorted(["main.c", long_c]))
        self.assertTrue((src_dir / long_h).exists())
        self.assertFalse([line for line in logs if "#include" in line], "nothing was renamed")

    def test_renamed_header_is_reported(self):
        _, logs, _ = self.fragment({"main.c": "", "filtr łódź.h": ""})
        self.assertTrue(any("filtr łódź.h" in line and "#include" in line for line in logs), logs)

    def test_names_for_the_same_file_are_an_error(self):
        with self.assertRaisesRegex(RuntimeError, "tego samego pliku"):
            self.fragment({"a b.c": "", "a_b.c": ""})


class FragmentBuild(unittest.TestCase):
    """Folder names of variants and configurations, and cancelling a comparison that is still building."""

    def run_fragment(self, req: dict, job=None, build_bench=None):
        job = job or jobs.Job("fragment")
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        fake = build_bench or (lambda tc, cfg, sources, out_dir, include_dirs=(): {"ok": False, "log": ""})
        with (
            mock.patch.object(build, "get_toolchain", return_value={"kind": "gcc", "banner": "gcc", "source": "x"}),
            mock.patch.object(build, "build_bench", side_effect=fake),
            mock.patch.object(build, "WORK_DIR", Path(tmp.name)),
        ):
            return build.fragment_build(job, req)

    def test_variant_ids_that_meet_in_one_folder_are_an_error(self):
        req = {"variants": [{"id": "a b", "files": {}}, {"id": "a_b", "files": {}}], "configs": [{"id": "c"}]}
        with self.assertRaisesRegex(RuntimeError, "Identyfikatory wariantów"):
            self.run_fragment(req)
        req = {"variants": [{"id": "A", "files": {}}], "configs": [{"id": "O2/x"}, {"id": "O2:x"}]}
        with self.assertRaisesRegex(RuntimeError, "Identyfikatory konfiguracji"):
            self.run_fragment(req)

    def test_cancel_skips_builds_that_have_not_started(self):
        job = jobs.Job("fragment")
        started = []

        def slow(tc, cfg, sources, out_dir, include_dirs=()):
            started.append(cfg["id"])
            job.cancel = True
            return {"ok": False, "log": ""}

        configs = [{"id": f"c{i}"} for i in range(40)]
        with self.assertRaisesRegex(RuntimeError, "Przerwano"):
            self.run_fragment({"variants": [{"id": "A", "files": {}}], "configs": configs}, job, slow)
        self.assertLess(len(started), 40)


if __name__ == "__main__":
    unittest.main()
