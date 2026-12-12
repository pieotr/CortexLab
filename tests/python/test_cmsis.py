import unittest
from unittest import mock

from cortexlab import cmsis


@unittest.skipUnless(cmsis.available(), "CMSIS-DSP not vendored")
class Index(unittest.TestCase):
    def test_functions_and_tables(self):
        sym = cmsis.index()["sym"]
        for name in ("arm_dot_prod_f32", "arm_fir_f32", "arm_rfft_fast_f32", "twiddleCoef_256"):
            self.assertIn(name, sym)

    def test_macro_generated_init_functions(self):
        sym = cmsis.index()["sym"]
        self.assertIn("arm_cfft_init_256_f32", sym)
        self.assertIn("arm_rfft_fast_init_256_f32", sym)

    def test_detection(self):
        self.assertTrue(cmsis.uses_cmsis(['#include "arm_math.h"']))
        self.assertTrue(cmsis.uses_cmsis(["arm_scale_q15(a, 1, 0, b, n);"]))
        self.assertFalse(cmsis.uses_cmsis(["int arm = 1;"]))


GCC = {"kind": "gcc", "path": "/opt/arm/bin/arm-none-eabi-gcc", "version": "14.3.1"}
M4_O2 = {"core": "m4", "opt": "O2"}


class LibraryFlags(unittest.TestCase):
    """Library objects are built with -g (DWARF lines for the pipeline view) and cached per flag set."""

    def test_debug_lines(self):
        flags = cmsis.lib_flags(GCC, M4_O2)
        self.assertIn("-g", flags)
        self.assertIn("-O2", flags)
        self.assertIn("-ffunction-sections", flags)

    def test_cache_key_follows_flags(self):
        flags = cmsis.lib_flags(GCC, M4_O2)
        key = cmsis.cache_key(GCC, flags)
        self.assertEqual(key, cmsis.cache_key(GCC, list(flags)))
        # objects compiled without -g (older cache) are not reused
        self.assertNotEqual(key, cmsis.cache_key(GCC, [f for f in flags if f != "-g"]))
        self.assertNotEqual(key, cmsis.cache_key(GCC, cmsis.lib_flags(GCC, dict(M4_O2, opt="O3"))))

    def test_cache_key_follows_the_library_sources(self):
        flags = cmsis.lib_flags(GCC, M4_O2)
        with mock.patch.object(cmsis, "sources_hash", return_value="a"):
            key_a = cmsis.cache_key(GCC, flags)
        with mock.patch.object(cmsis, "sources_hash", return_value="b"):
            key_b = cmsis.cache_key(GCC, flags)
        self.assertNotEqual(key_a, key_b)
        if cmsis.available():
            self.assertRegex(cmsis.sources_hash(), r"^[0-9a-f]{12}$")
            self.assertEqual(cmsis.sources_hash(), cmsis.sources_hash())

    def test_clang_runtime_headers(self):
        tc = {"kind": "clang", "path": "/opt/llvm/bin/clang", "version": "21.1.0"}
        flags = cmsis.lib_flags(tc, M4_O2)
        self.assertIn("-g", flags)
        self.assertIn("-ffreestanding", flags)
        self.assertIn(str(cmsis.CLANG_RUNTIME_DIR / "include"), flags)


if __name__ == "__main__":
    unittest.main()
