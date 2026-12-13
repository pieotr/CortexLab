"""Extra compiler flags that must not pass the check (each one was tried with GCC 14.3 / binutils 2.44 and clang 23).

A configuration travels in exported project files and command lines come from imported projects: a flag that
runs a program, loads a plugin or writes a file outside the build folder must be refused (user flags) or dropped
(project command lines). Forms that got through before this file: GCC's ``--name`` aliases and abbreviations
(``--output``, ``--prefix``, ``--sav``, ``--for-linker``), one-dash and abbreviated long options of GNU ld and GNU as
(``-dependency-file``, ``--outp``, ``-Ma``, ``-error-handling-script``, ``-MD``), cc1 options behind ``-Wp,`` and
``-Xpreprocessor`` (clang ``-load`` plugins), ``-Xclang -mllvm -Xclang <option>``, and single writers such as
``-aux-info``, ``-time=``, ``-fcompare-debug=``, ``-fdump-ada-spec``, clang ``-MJ``, ``--serialize-diagnostics``,
``-fproc-stat-report=``.
"""

import unittest

from cortexlab import flags, procs

GCC = {"kind": "gcc"}

#: Flag line → what it did before the fix (checked with the real tools).
BYPASSES = {
    "--output=/home/u/.bashrc": "gcc writes the object file to the path",
    "--output /home/u/.bashrc": "gcc --output file (separate value)",
    "--save-temps": "gcc writes .i and .s files into the working folder",
    "--sav": "gcc takes the abbreviation of --save-temps",
    "--prefix=/tmp/evil/": "gcc -B: compiler programs from that folder",
    "--prefix /tmp/evil/": "gcc -B with a separate value",
    "--for-linker=--output=/tmp/x": "gcc passes the value to the linker like -Xlinker",
    "--for-linker --output=/tmp/x": "gcc --for-linker value",
    "--for-linker -dependency-file=/tmp/x": "gcc --for-linker value",
    "--for-assembler=-MD": "gcc passes the value to the assembler like -Xassembler (GNU as -MD writes a file)",
    "--for-assembler -MD --for-assembler /tmp/x": "the same with separate values",
    "--dumpdir /tmp/x/": "gcc writes dumps into that folder",
    "--dumpbase /tmp/x": "gcc names dump files after it",
    "-aux-info /tmp/x": "gcc writes prototypes to the file",
    "-time=/tmp/x": "gcc appends the times of its programs to the file",
    "-fcompare-debug=-fdump-tree-original=/tmp/x": "gcc compiles again with these options",
    "-fdump-ada-spec": "gcc writes .ads files into the working folder",
    "-fdeps-file=/tmp/x": "gcc writes P1689 dependencies",
    "-Wl,-dependency-file=/tmp/x": "GNU ld: one-dash long option writes dependencies",
    "-Wl,--depe=/tmp/x": "GNU ld: abbreviation of --dependency-file",
    "-Wl,--outp=/tmp/x": "GNU ld: abbreviation of --output writes the ELF there",
    "-Wl,-output=/tmp/x": "GNU ld: one-dash --output",
    "-Wl,-Ma=/tmp/x": "GNU ld: abbreviation of -Map",
    "-Wl,-error-handling-script=/tmp/x.sh": "GNU ld runs the script on a link error",
    "-Wl,--error-h=/tmp/x.sh": "GNU ld: abbreviation of --error-handling-script",
    "-Xlinker -error-handling-script=/tmp/x.sh": "the same through -Xlinker",
    "-Wl,--print-symbol-order=/tmp/x": "lld writes the symbol order",
    "-Wl,--why-extract=/tmp/x": "lld writes the report",
    "-Wl,--opt-remarks-filename=/tmp/x": "lld writes optimisation remarks",
    "-Wl,--thinlto-index-only=/tmp/x": "lld writes the index file",
    "-Wl,--out-implib=/tmp/x": "GNU ld writes an import library",
    "-Wa,-MD,/tmp/x": "GNU as: one-dash --MD writes dependencies",
    "-Wa,--MD=/tmp/x": "GNU as --MD",
    "-Xassembler -MD -Xassembler /tmp/x": "GNU as -MD through -Xassembler",
    "-Wp,-load,/tmp/x.so": "clang passes -Wp, to cc1, which loads the plugin",
    "-Xpreprocessor -load -Xpreprocessor /tmp/x.so": "clang cc1 loads the plugin",
    "-Wp,-aux-info,/tmp/x": "gcc cc1 writes prototypes",
    "-Wp,-fdump-tree-all=/tmp/x": "gcc cc1 writes dumps",
    "-Wp,-mllvm,-info-output-file=/tmp/x": "clang cc1 passes the LLVM option on",
    "-Xclang -mllvm -Xclang -info-output-file=/tmp/x": "clang cc1 writes statistics to the file",
    "-Xclang -dependency-dot -Xclang /tmp/x": "clang cc1 writes a dot file",
    "-Xclang -module-dependency-dir -Xclang /tmp/x": "clang cc1 writes module dependencies",
    "-Xclang -opt-record-file -Xclang /tmp/x": "clang cc1 writes optimisation records",
    "-mllvm=-info-output-file=/tmp/x": "clang -mllvm= alias",
    "-MJ /tmp/x": "clang writes a compilation database entry",
    "-MJ/tmp/x": "clang -MJ joined",
    "-dependency-dot /tmp/x": "clang driver option",
    "-serialize-diagnostics /tmp/x": "clang writes diagnostics",
    "--serialize-diagnostics /tmp/x": "clang writes diagnostics",
    "-fproc-stat-report=/tmp/x": "clang writes process statistics",
    "--gcc-toolchain=/tmp/x": "clang looks for programs of a GCC installation there",
    "-gcc-toolchain /tmp/x": "clang one-dash form",
}

#: Flags used in real projects and configurations that must stay allowed.
ALLOWED = (
    "--param max-unroll-times=4",
    "--param=max-inline-insns-single=10",
    "--specs=nano.specs",
    "--target=thumbv7em-none-eabi",
    "--sysroot=/opt/arm/arm-none-eabi",
    "-std=gnu11",
    "-fdiagnostics-color=always",
    "-Wp,-D_FORTIFY_SOURCE=2",
    "-Wp,-fdirectives-only",
    "-Wp,-MT,x.o",
    "-Wa,-mimplicit-it=always",
    "-Wa,--noexecstack",
    "-Wa,-a,-ad",
    "-Wl,--gc-sections,--print-memory-usage,--cref",
    "-Wl,--print-map-discarded,--orphan-handling=warn,--oformat=elf32-littlearm",
    "-Wl,-u,_printf_float,-T,output.ld",
    "-Wl,-z,max-page-size=0x1000",
    "-Wl,--defsym=x=1,-e,Reset_Handler,--wrap=malloc,-L,/opt/lib",
    "-Wl,--start-group,-lc,-lm,--end-group",
    "-Wl,-M",
    "-Wl,--no-warn-rwx-segments,--depaudit=x",
    "-Xlinker -T -Xlinker my.ld",
    "-Xlinker --no-relax",
    "-Xclang -fdump-record-layouts",
    "-mllvm -unroll-count=8",
    "-include cfg.h",
    "-iquote inc",
    "-fdump-tree-optimized",
    "-fstack-usage",
)


class RefusedFlags(unittest.TestCase):
    def test_each_bypass_is_refused(self):
        for line, what in BYPASSES.items():
            with (
                self.subTest(line=line, before=what),
                self.assertRaisesRegex(RuntimeError, "niedozwolona w CortexLab"),
            ):
                flags.opt_flags({"opt": "O2", "flags": line}, GCC)

    def test_each_bypass_is_dropped_from_project_command_lines(self):
        for line in BYPASSES:
            with self.subTest(line=line):
                kept = flags.drop_unsafe_flags(procs.split_cmd(line))
                self.assertEqual(flags.unsafe_flags(kept), [], kept)
                self.assertFalse(any("/tmp/" in a or "bashrc" in a for a in kept), kept)

    def test_usual_flags_stay_allowed(self):
        for line in ALLOWED:
            with self.subTest(line=line):
                words = procs.split_cmd(line)
                self.assertEqual(flags.opt_flags({"opt": "O2", "flags": line}, GCC)[1:], words)
                self.assertEqual(flags.drop_unsafe_flags(words), words)

    def test_the_message_names_the_flag_and_its_value(self):
        with self.assertRaisesRegex(RuntimeError, "Flaga „--output /tmp/x.o”"):
            flags.opt_flags({"opt": "O2", "flags": "-DX --output /tmp/x.o"}, GCC)
        with self.assertRaisesRegex(RuntimeError, "Flaga „-Xclang -mllvm -Xclang -info-output-file=x”"):
            flags.opt_flags({"opt": "O2", "flags": "-Xclang -mllvm -Xclang -info-output-file=x"}, GCC)


class DroppedParts(unittest.TestCase):
    """Project command lines keep what is safe; a refused option goes together with its value."""

    def test_pass_through_parts(self):
        self.assertEqual(flags.drop_unsafe_flags(["-Wl,--gc-sections,-Ma,fw.map,--cref"]), ["-Wl,--gc-sections,--cref"])
        self.assertEqual(flags.drop_unsafe_flags(["-Wp,-MD,deps.d,-DY"]), ["-Wp,-DY"])
        self.assertEqual(flags.drop_unsafe_flags(["-Wp,-mllvm,-info-output-file=x,-DZ"]), ["-Wp,-DZ"])
        self.assertEqual(flags.drop_unsafe_flags(["-Wl,-output=x"]), [])

    def test_separate_values(self):
        args = ["-DX", "-Xclang", "-load", "-Xclang", "/x.so", "-Xlinker", "-Map", "-Xlinker", "x.map", "-Iinc"]
        self.assertEqual(flags.drop_unsafe_flags(args), ["-DX", "-Iinc"])
        self.assertEqual(flags.drop_unsafe_flags(["--output", "x.o", "-DX", "--prefix", "/b/", "-Iy"]), ["-DX", "-Iy"])
        self.assertEqual(flags.drop_unsafe_flags(["--save-temps", "-DX"]), ["-DX"])
        self.assertEqual(flags.drop_unsafe_flags(["-aux-info", "p.txt", "-DX"]), ["-DX"])


if __name__ == "__main__":
    unittest.main()
