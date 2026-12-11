import unittest
from unittest import mock

from cortexlab import procs
from cortexlab.flags import cpu_flags, filter_project_flags, opt_flags

GCC = {"kind": "gcc"}
CLANG = {"kind": "clang"}


class CpuFlags(unittest.TestCase):
    def test_hard_float_core(self):
        self.assertEqual(
            cpu_flags({"core": "m4"}, GCC), ["-mcpu=cortex-m4", "-mthumb", "-mfloat-abi=hard", "-mfpu=fpv4-sp-d16"]
        )

    def test_cores_without_fpu_are_always_soft(self):
        for core in ("m0", "m0p", "m3"):
            self.assertIn("-mfloat-abi=soft", cpu_flags({"core": core, "fpu": "hard"}, GCC))

    def test_m7_single_precision_option(self):
        self.assertIn("-mfpu=fpv5-sp-d16", cpu_flags({"core": "m7", "fpu_sp": True}, GCC))
        self.assertIn("-mfpu=fpv5-d16", cpu_flags({"core": "m7"}, GCC))

    def test_clang_gets_target(self):
        self.assertEqual(cpu_flags({"core": "m33"}, CLANG)[0], "--target=arm-none-eabi")

    def test_m55_fpu_and_helium_follow_mcpu(self):
        self.assertEqual(
            cpu_flags({"core": "m55"}, GCC), ["-mcpu=cortex-m55", "-mthumb", "-mfloat-abi=hard", "-mfpu=auto"]
        )
        self.assertEqual(
            cpu_flags({"core": "m55"}, CLANG),
            ["--target=arm-none-eabi", "-mcpu=cortex-m55", "-mthumb", "-mfloat-abi=hard"],
        )


class OptFlags(unittest.TestCase):
    def test_ofast_per_compiler(self):
        self.assertEqual(opt_flags({"opt": "Ofast"}, GCC), ["-Ofast"])
        self.assertEqual(opt_flags({"opt": "Ofast"}, CLANG), ["-O3", "-ffast-math"])

    def test_lto_and_extra_flags(self):
        self.assertEqual(
            opt_flags({"opt": "O2", "lto": True, "flags": "-funroll-loops -DX=1"}, GCC),
            ["-O2", "-flto", "-funroll-loops", "-DX=1"],
        )

    def test_unbalanced_quote_is_a_clear_error(self):
        with self.assertRaisesRegex(RuntimeError, "Niepoprawne dodatkowe flagi"):
            opt_flags({"opt": "O2", "flags": '-DX="a'}, GCC)
        with self.assertRaisesRegex(RuntimeError, "Niepoprawne dodatkowe flagi"):
            opt_flags({"opt": "O2", "flags": r'-I"C:\inc'}, GCC)

    def test_windows_paths_in_extra_flags_keep_backslashes(self):
        flags = opt_flags({"opt": "O2", "flags": r'-I C:\Users\Paweł\inc -DNAME="a b" -include D:\cfg\board.h'}, GCC)
        self.assertEqual(flags, ["-O2", "-I", r"C:\Users\Paweł\inc", "-DNAME=a b", "-include", r"D:\cfg\board.h"])
        self.assertEqual(
            opt_flags({"opt": "O2", "flags": r'-I"C:\Program Files\x\\"'}, GCC), ["-O2", "-IC:\\Program Files\\x\\"]
        )

    def test_extra_flags_follow_windows_rules_on_windows(self):
        with mock.patch.object(procs, "IS_WIN", True):
            self.assertEqual(opt_flags({"opt": "O2", "flags": r"-Iinc\sub -DX=1"}, GCC), ["-O2", r"-Iinc\sub", "-DX=1"])
        self.assertEqual(opt_flags({"opt": "O2", "flags": r"-DX=\"s\""}, GCC), ["-O2", '-DX="s"'])


class ProjectFlags(unittest.TestCase):
    def test_keeps_includes_and_defines_only(self):
        args = [
            "-mcpu=cortex-m4",
            "-mthumb",
            "-mfpu=fpv4-sp-d16",
            "-mfloat-abi=hard",
            "-O2",
            "-flto",
            "-DUSE_HAL",
            "-Iinc",
            "-c",
            "-o",
            "x.o",
            "-MF",
            "x.d",
            "-MMD",
            "-MP",
            "-std=gnu11",
            "-fstack-usage",
            "-g3",
        ]
        self.assertEqual(filter_project_flags(args), ["-DUSE_HAL", "-Iinc", "-std=gnu11", "-g3"])


if __name__ == "__main__":
    unittest.main()
