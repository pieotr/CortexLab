"""tools/gen_cmsis_catalog.py: the catalog shows the Cortex-M API of CMSIS-DSP, not the Neon (Cortex-A) one."""

import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("gen_cmsis_catalog", ROOT / "tools/gen_cmsis_catalog.py")
gen = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gen)


class CortexMView(unittest.TestCase):
    HEADER = "\n".join(
        [
            "#if defined(ARM_MATH_NEON)",
            "void arm_cfft_f32(const S *s, const float *pIn, float *pOut, float *pBuffer, uint8_t ifftFlag);",
            "#else",
            "void arm_cfft_f32(const S *s, float *p1, uint8_t ifftFlag, uint8_t bitReverseFlag);",
            "#endif",
            "#if (defined(ARM_MATH_NEON) || defined(DOXYGEN))",
            "void arm_neon_only_f32(void);",
            "#endif",
            "#if defined(ARM_MATH_MVEF) && !defined(ARM_MATH_AUTOVECTORIZE)",
            "void arm_helium_only_f32(void);",
            "#else",
            "void arm_scalar_f32(void);",
            "#endif",
        ]
    )

    def test_neon_branches_dropped_helium_marked(self):
        text, helium = gen.cortex_m_view(self.HEADER)
        self.assertIn("p1, uint8_t ifftFlag, uint8_t bitReverseFlag", text)
        self.assertNotIn("pBuffer", text)
        self.assertNotIn("arm_neon_only_f32", text)
        self.assertNotIn("#if defined(ARM_MATH_NEON)", text)  # resolved directives do not split Doxygen blocks
        self.assertIn("arm_helium_only_f32", text)
        self.assertIn("arm_scalar_f32", text)  # unknown condition: both branches stay
        self.assertEqual(helium, {"arm_helium_only_f32"})

    def test_condition_values(self):
        known = {"ARM_MATH_NEON": False, "DOXYGEN": False}
        self.assertIs(gen._cond_value("!defined(ARM_MATH_NEON)", known), True)
        self.assertIs(gen._cond_value("defined(ARM_MATH_NEON) && defined(X)", known), False)
        self.assertIsNone(gen._cond_value("defined(ARM_MATH_MVEF)", known))
        self.assertIsNone(gen._cond_value("__ARM_FEATURE_MVE & 2", known))

    @unittest.skipUnless((ROOT / "third_party/CMSIS-DSP/Include/dsp").is_dir(), "CMSIS-DSP not vendored")
    def test_catalog_signatures_are_cortex_m(self):
        funcs = {f["n"]: f for f in gen.collect()}
        self.assertEqual(
            funcs["arm_rfft_fast_f32"]["s"],
            "void arm_rfft_fast_f32( const arm_rfft_fast_instance_f32 * S, float32_t * p, float32_t * pOut, "
            "uint8_t ifftFlag);",
        )
        self.assertIn("uint8_t bitReverseFlag", funcs["arm_cfft_q31"]["s"])
        self.assertEqual([p["name"] for p in funcs["arm_rfft_q15"]["p"]], ["S", "pSrc", "pDst"])
        self.assertNotIn("arm_biquad_cascade_df2T_compute_coefs_f32", funcs)  # Neon only
        self.assertIn("Helium", funcs["arm_biquad_cascade_df1_mve_init_f32"]["b"])
        self.assertEqual(
            funcs["arm_mfcc_f32"]["p"][-1],
            {"dir": "in,out", "name": "pTmp", "desc": funcs["arm_mfcc_f32"]["p"][-1]["desc"]},
        )


if __name__ == "__main__":
    unittest.main()
