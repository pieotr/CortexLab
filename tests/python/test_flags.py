import unittest
from unittest import mock

from cortexlab import procs
from cortexlab.flags import cpu_flags, drop_unsafe_flags, filter_project_flags, opt_flags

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


class UnsafeFlags(unittest.TestCase):
    """A configuration comes in exported project files: its flags must not run programs or write files elsewhere.

    Each flag below does one of those things according to the GCC, clang, GNU ld/as or lld manuals."""

    BAD = (
        "-wrapper /bin/sh,-c,touch\\ /tmp/x",
        "-fplugin=/tmp/x.so",
        "-fplugin-arg-x-y=1",
        "-fpass-plugin=/tmp/x.so",
        "-Xclang -load -Xclang /tmp/x.so",
        "-Xclang -plugin -Xclang x",
        "-Xclang -dependency-file -Xclang /tmp/deps",
        "-Xclang -stats-file=/tmp/stats",
        "-Xclang -o -Xclang /tmp/x",
        "-specs=/tmp/evil.specs",
        "--specs evil.specs",
        "-B/tmp/bin",
        "-B /tmp/bin",
        "-ccc-install-dir /tmp/bin",
        "@/tmp/args.txt",
        "-o /home/u/.bashrc",
        "-dumpdir /tmp/d",
        "-save-temps",
        "-save-temps=cwd",
        "-MF /tmp/deps",
        "-fdump-tree-all=/tmp/dump",
        "-fprofile-generate=/tmp/p",
        "-fprofile-instr-generate=/tmp/p",
        "-ftime-trace=/tmp/t",
        "-foptimization-record-file=/tmp/r",
        "-fcrash-diagnostics-dir=/tmp/c",
        "-fdiagnostics-format=sarif-file",
        "-fuse-ld=/tmp/ld",
        "--ld-path=/tmp/ld",
        "--config=/tmp/x.cfg",
        "-Wl,--plugin=/tmp/x.so",
        "-Wl,-Map=/home/u/.profile",
        "-Wl,--gc-sections,-o,/tmp/x",
        "-Wl,--error-handling-script=/tmp/x.sh",
        "-Wl,@/tmp/args",
        "-Wl,--dependency-file=/tmp/d",
        "-Wl,--reproduce=/tmp/r.tar",
        "-Xlinker -Map -Xlinker /tmp/m",
        "-Xlinker --plugin -Xlinker /tmp/x.so",
        "-Wa,-adhln=/tmp/listing",
        "-Wa,-o,/tmp/x.o",
        "-Xassembler -o -Xassembler /tmp/x.o",
        "-Wp,-MD,/tmp/deps",
        "-Xpreprocessor -MF -Xpreprocessor /tmp/deps",
        "-mllvm -info-output-file=/tmp/x",
    )
    #: Long spellings the GCC driver translates to short options (gcc/gcc.cc, option_map); checked with
    #: arm-none-eabi-gcc 14.3: --prefix=DIR/ runs DIR/as, the others write the named file.
    GCC_ALIASES = (
        "--prefix=/tmp/bin/",
        "--prefix /tmp/bin/",
        "--output /home/u/.bashrc",
        "--output=/home/u/.bashrc",
        "--for-assembler=-adhln=/tmp/listing",
        "--for-linker=-Map=/home/u/.profile",
        "--for-linker -Map=/home/u/.profile",
        "--save-temps",
    )
    GOOD = (
        "-funroll-loops -fno-tree-vectorize -DX=1 -DNAME=a -UY -Iinc -isystem sys -include cfg.h -ffast-math "
        "-mno-unaligned-access -mslow-flash-data -std=gnu11 -Wall -Wextra -Wno-unused --param max-unroll-times=4 "
        "-fdump-tree-optimized -fopt-info-vec-missed -fuse-linker-plugin -fno-use-linker-plugin -fuse-ld=lld "
        "-mllvm -unroll-count=8 -Wl,--gc-sections,--print-memory-usage -Xlinker --no-relax -g3 "
        "--specs=nano.specs -fstack-usage -flto-partition=one -ffp-contract=fast"
    )

    def test_flags_that_run_programs_or_write_files_are_refused(self):
        for line in self.BAD:
            with self.subTest(line=line), self.assertRaisesRegex(RuntimeError, "niedozwolona w CortexLab"):
                opt_flags({"opt": "O2", "flags": line}, GCC)

    def test_gcc_long_option_aliases_are_refused(self):
        for line in self.GCC_ALIASES:
            with self.subTest(line=line), self.assertRaisesRegex(RuntimeError, "niedozwolona w CortexLab"):
                opt_flags({"opt": "O2", "flags": line}, GCC)

    def test_the_message_names_the_flag(self):
        with self.assertRaisesRegex(RuntimeError, "Flaga „-wrapper /bin/sh,-c,x”"):
            opt_flags({"opt": "O2", "flags": "-funroll-loops -wrapper /bin/sh,-c,x"}, GCC)

    def test_usual_flags_still_work(self):
        out = opt_flags({"opt": "O2", "flags": self.GOOD}, GCC)
        self.assertEqual(out, ["-O2", *procs.split_cmd(self.GOOD)])

    def test_only_known_optimisation_levels(self):
        for level in ("fplugin=/tmp/x.so", "wrapper", "O4", "", None, "O2 -fplugin=x"):
            with self.subTest(level=level), self.assertRaisesRegex(RuntimeError, "Nieznany poziom optymalizacji"):
                opt_flags({"opt": level}, GCC)
        for level in ("O0", "O1", "O2", "O3", "Os", "Oz", "Og"):
            self.assertEqual(opt_flags({"opt": level}, CLANG), ["-" + level])

    def test_project_command_lines_lose_unsafe_flags(self):
        args = ["-DX", "-fplugin=x.so", "-B", "/tmp/b", "@f.rsp", "-Iinc", "--specs=nano.specs", "-specs=my.specs"]
        self.assertEqual(filter_project_flags(args), ["-DX", "-Iinc", "--specs=nano.specs"])

    def test_gcc_long_option_aliases_leave_project_command_lines(self):
        """compile_commands.json and makefiles of an opened project go through the same filter."""
        args = ["-DX", "--prefix=/tmp/bin/", "--output", "/tmp/x.o", "--for-assembler=-adhln=/tmp/l", "-Iinc"]
        self.assertEqual(filter_project_flags(args), ["-DX", "-Iinc"])
        link = ["--for-linker=-Map=/tmp/m.map", "--output", "/tmp/x.elf", "--save-temps", "-T", "a.ld"]
        self.assertEqual(drop_unsafe_flags(link), ["-T", "a.ld"])

    def test_project_link_flags_keep_the_safe_parts(self):
        args = ["-Wl,--gc-sections,-Map=fw.map,--cref", "-Wl,-Map,fw.map,--gc-sections", "-Wl,-Map=x.map", "-T", "a.ld"]
        self.assertEqual(drop_unsafe_flags(args), ["-Wl,--gc-sections,--cref", "-Wl,--gc-sections", "-T", "a.ld"])


if __name__ == "__main__":
    unittest.main()
