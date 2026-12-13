"""Detection of incomplete toolchains (GCC without newlib, clang without lld) with fake compilers."""

import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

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
        problem = toolchains._gcc_problem(gcc)
        self.assertIn("libnewlib-arm-none-eabi", problem)
        self.assertIn("stdint.h: No such file", problem)

    def test_other_gcc_failures_show_the_compiler_message(self):
        gcc = fake_tool(
            self.dir, "gcc", "echo \"arm-none-eabi-gcc: fatal error: cannot execute 'cc1': execvp\" >&2; exit 1"
        )
        problem = toolchains._gcc_problem(gcc)
        self.assertIn("cannot execute 'cc1'", problem)
        self.assertNotIn("libnewlib", problem)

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


@unittest.skipIf(sys.platform == "win32", "fake compilers are shell scripts")
class CustomPaths(unittest.TestCase):
    """A custom path that cannot run must not break detection (it used to make /api/status fail)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.good = self.dir / "good" / "bin"
        self.good.mkdir(parents=True)
        fake_tool(self.good, "arm-none-eabi-gcc", 'echo "arm-none-eabi-gcc (fake) 14.2.1"')
        self.no_exec = self.dir / "noexec" / "arm-none-eabi-gcc"
        self.no_exec.parent.mkdir()
        self.no_exec.write_text("#!/bin/sh\necho x\n")
        self.no_exec.chmod(0o644)
        self.wrong_format = self.dir / "other" / "arm-none-eabi-gcc"
        self.wrong_format.parent.mkdir()
        self.wrong_format.write_bytes(b"\x00\x01 no magic number any loader knows")
        self.wrong_format.chmod(0o755)
        self.saved_cache = dict(toolchains._cache)

    def tearDown(self):
        toolchains._cache.update(self.saved_cache)
        self.tmp.cleanup()

    def test_broken_entries_are_skipped(self):
        custom = [str(self.no_exec), str(self.wrong_format), str(self.dir / "missing"), str(self.good.parent)]
        with (
            mock.patch.object(toolchains.settings, "load", return_value={"custom_toolchains": custom}),
            mock.patch.object(toolchains, "_candidate_gcc_paths", return_value=[]),
            mock.patch.object(toolchains.shutil, "which", return_value=None),
        ):
            found = toolchains.detect(force=True)
        self.assertEqual([t["path"] for t in found], [str(self.good / "arm-none-eabi-gcc")])

    def test_path_is_checked_before_it_is_saved(self):
        with self.assertRaisesRegex(RuntimeError, "nie ma pliku"):
            toolchains.check_custom_path(str(self.dir / "missing"))
        with self.assertRaisesRegex(RuntimeError, "Nie można uruchomić.*brak prawa do wykonania"):
            toolchains.check_custom_path(str(self.no_exec))
        with self.assertRaisesRegex(RuntimeError, "Nie można uruchomić.*nie jest program dla tego systemu"):
            toolchains.check_custom_path(str(self.wrong_format.parent))
        self.assertEqual(toolchains.check_custom_path(str(self.good)), str(self.good))
        with mock.patch.dict(os.environ, {"HOME": str(self.dir)}):
            self.assertEqual(toolchains.check_custom_path("~/good"), str(self.dir / "good"))

    def test_same_path_in_another_spelling(self):
        gcc = str(self.good / "arm-none-eabi-gcc")
        self.assertTrue(toolchains.same_custom_path(str(self.good.parent), gcc))
        self.assertTrue(toolchains.same_custom_path(str(self.good), gcc))
        self.assertFalse(toolchains.same_custom_path(str(self.no_exec), gcc))


class SearchRoots(unittest.TestCase):
    @unittest.skipIf(sys.platform == "win32", "POSIX install folders")
    def test_cubeclt_on_macos_is_searched(self):
        with mock.patch.object(toolchains, "IS_WIN", False):
            roots = toolchains._search_roots()
        self.assertIn(("/opt/ST", "STM32CubeCLT*/GNU-tools-for-STM32/bin/arm-none-eabi-gcc", "STM32CubeCLT"), roots)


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
