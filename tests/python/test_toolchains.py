"""Detection of incomplete toolchains (GCC without newlib, clang without lld) with fake compilers."""

import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

from cortexlab import toolchains


def fake_tool(folder: Path, name: str, body: str) -> str:
    """A shell script standing in for a compiler; ``body`` sees the arguments as "$@"."""
    path = folder / name
    path.write_text("#!/bin/sh\n" + body + "\n", encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IXUSR)
    return str(path)


@unittest.skipIf(sys.platform == "win32", "fake compilers are shell scripts")
class IncompleteToolchains(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.specs = self.dir / "nano.specs"
        self.specs.write_text("", encoding="utf-8")

    def tearDown(self):
        self.tmp.cleanup()

    def test_gcc_without_newlib_headers(self):
        gcc = fake_tool(self.dir, "gcc", 'echo "fatal error: stdint.h: No such file or directory" >&2; exit 1')
        self.assertIn("libnewlib-arm-none-eabi", toolchains._gcc_problem(gcc))

    def test_gcc_with_picolibc(self):
        # -E writes the preprocessed probe; picolibc defines __PICOLIBC__ in its headers
        gcc = fake_tool(
            self.dir,
            "gcc",
            'out=""; prev=""; for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done\n'
            '[ -n "$out" ] && echo CL_PICOLIBC > "$out"; exit 0',
        )
        self.assertIn("picolibc", toolchains._gcc_problem(gcc))

    def test_gcc_without_nano_specs(self):
        gcc = fake_tool(self.dir, "gcc", 'case "$1" in -print-file-name=*) echo nano.specs;; esac; exit 0')
        self.assertIn("nano.specs", toolchains._gcc_problem(gcc))

    def test_complete_gcc(self):
        gcc = fake_tool(self.dir, "gcc", f'case "$1" in -print-file-name=*) echo "{self.specs}";; esac; exit 0')
        self.assertIsNone(toolchains._gcc_problem(gcc))

    def test_clang_without_lld(self):
        clang = fake_tool(self.dir, "clang", "echo ld.lld")
        old_path = os.environ.get("PATH", "")
        os.environ["PATH"] = str(self.dir)  # no ld.lld anywhere
        try:
            self.assertIn("lld", toolchains._clang_problem(clang))
        finally:
            os.environ["PATH"] = old_path

    def test_clang_with_lld(self):
        lld = fake_tool(self.dir, "ld.lld", "exit 0")
        clang = fake_tool(self.dir, "clang", f'echo "{lld}"')
        self.assertIsNone(toolchains._clang_problem(clang))


@unittest.skipIf(sys.platform == "win32", "fake compilers are shell scripts")
class HeliumAssembler(unittest.TestCase):
    """GNU as 2.39-2.42 encodes VQSHRNB as VQRSHRNB and VCVTB.F16.F32 (Q form) with bit 4 set (UNDEFINED)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def gcc(self, name: str, octal_bytes: str) -> str:
        """A GCC whose assembler writes these bytes as the object of the probe (printf octal escapes)."""
        return fake_tool(
            self.dir,
            name,
            'out=""; prev=""; for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done\n'
            f"printf '\\177ELF{octal_bytes}' > \"$out\"; exit 0",
        )

    def test_correct_encodings(self):
        # vqshrnb.s16 q0, q0, #4 = ee8c 0f40; vcvtb.f16.f32 q0, q0 = ee3f 0e01 (halfwords stored little-endian)
        gcc = self.gcc("gcc-good", "\\214\\356\\100\\017\\077\\356\\001\\016")
        self.assertIsNone(toolchains._gcc_mve_problem(gcc))

    def test_gnu_as_2_42(self):
        # what Ubuntu 24.04's GCC 13.2 (GNU as 2.42) produced in CI: ee8c 0f41 (VQRSHRNB) and ee3f 0e11
        gcc = self.gcc("gcc-bad", "\\214\\356\\101\\017\\077\\356\\021\\016")
        problem = toolchains._gcc_mve_problem(gcc)
        self.assertIn("VQSHRNB", problem)
        self.assertIn("VCVTB/VCVTT", problem)
        self.assertIn("GCC 14", problem)

    def test_assembler_without_helium(self):
        gcc = fake_tool(self.dir, "gcc-old", 'echo "unknown cpu cortex-m55" >&2; exit 1')
        self.assertIsNone(toolchains._gcc_mve_problem(gcc))


class DefaultChoice(unittest.TestCase):
    def test_incomplete_toolchain_is_not_the_default(self):
        listed = [
            {"id": "gcc:a", "kind": "gcc", "problem": "brak newlib"},
            {"id": "gcc:b", "kind": "gcc", "problem": None},
            {"id": "clang:c", "kind": "clang", "problem": None},
        ]
        saved = (toolchains.detect, toolchains.settings.load)
        toolchains.detect = lambda force=False: listed
        toolchains.settings.load = lambda: {"default_toolchain": None, "custom_toolchains": []}
        try:
            self.assertEqual(toolchains.get(None)["id"], "gcc:b")
            self.assertEqual(toolchains.get("gcc:a")["id"], "gcc:a")  # an explicit choice is respected
        finally:
            toolchains.detect, toolchains.settings.load = saved


if __name__ == "__main__":
    unittest.main()
