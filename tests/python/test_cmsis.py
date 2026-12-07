import unittest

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


if __name__ == "__main__":
    unittest.main()
