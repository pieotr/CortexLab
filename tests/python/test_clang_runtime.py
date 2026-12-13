"""The clang runtime (runtime/clang): no C library, so its own sqrt and memcpy/memset must be right and cheap."""

import math
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from cortexlab import accuracy, build, cmsis, paths


@unittest.skipUnless(accuracy.host_cc(), "no C compiler for this computer")
class ClangRuntimeSqrt(unittest.TestCase):
    """sqrt(double) of the clang runtime (runtime/clang/cl_libc_min.c), compiled for this computer."""

    def test_doubles_outside_the_float_range(self):
        src = (paths.CLANG_RUNTIME_DIR / "cl_libc_min.c").read_text(encoding="utf-8")
        part = src[src.index("float sqrtf(float x)") : src.index("float fabsf(")]
        values = [5e-324, 1e-320, 1e-50, 1.1e-38, 1.2e-38, 0.5, 2.0, 3.0e38, 3.4e38, 3.5e38, 1e39, 1e300, 1.7e308]
        prog = (
            "#include <stdint.h>\n#include <stdio.h>\n#include <math.h>\n"
            "#define sqrtf cl_sqrtf\n#define sqrt cl_sqrt\n" + part + "#undef sqrt\n"
            "int main(void) { static const double v[] = {" + ", ".join(map(repr, values)) + ", INFINITY, 0.0, -0.0};\n"
            '  for (unsigned i = 0; i < sizeof v / sizeof v[0]; i++) printf("%a %a\\n", cl_sqrt(v[i]), sqrt(v[i]));\n'
            '  printf("%d %d\\n", isnan(cl_sqrt(-1.0)), isnan(cl_sqrt(NAN)));\n  return 0; }\n'
        )
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "t.c").write_text(prog, encoding="utf-8")
            exe = Path(tmp) / "t"
            res = subprocess.run(
                [accuracy.host_cc(), "-O1", "t.c", "-o", exe.name, "-lm"], cwd=tmp, capture_output=True
            )
            self.assertEqual(res.returncode, 0, res.stderr)
            out = subprocess.run([str(exe)], capture_output=True, text=True, check=True).stdout.split("\n")
        for x, line in zip([*values, math.inf, 0.0, -0.0], out, strict=False):
            got, want = (float.fromhex(t) for t in line.split())
            with self.subTest(x=x):
                self.assertTrue(got == want or abs(got - want) <= 2e-16 * want, f"{got} != {want}")
        self.assertEqual(out[len(values) + 3], "1 1")


def _arm_clang() -> str | None:
    clang = shutil.which("clang")
    if not clang or not shutil.which("llvm-objdump"):
        return None
    res = subprocess.run(
        [clang, "--target=arm-none-eabi", "-mcpu=cortex-m4", "-x", "c", "-c", "-", "-o", os.devnull],
        input=b"int x;",
        capture_output=True,
    )
    return clang if res.returncode == 0 else None


class ClangMemBuiltins(unittest.TestCase):
    """clang builds without a C library: -ffreestanding (loops stay loops), but memcpy(&v, p, 4) stays one LDR.

    Before: -ffreestanding means -fno-builtin, so read_q15x2 of CMSIS-DSP called the byte-copying runtime memcpy
    (cm_q15 CMSIS on M4F -O2: 32685 cycles, plain C 2723). Hosted mode instead turned the delay-line shift of the
    qfloat example into a memmove call (7667 -> 44254 cycles).
    """

    SRC = (
        "#include <stdint.h>\n#include <string.h>\n"
        "int32_t rd(const int16_t *p) { int32_t v; memcpy(&v, p, 4); return v; }\n"
        "void wr(int16_t *p, int32_t v) { memcpy(p, &v, 4); }\n"
        "void clr(int32_t *p) { memset(p, 0, 12); }\n"
        "void shift(float *d, float x) { for (int k = 7; k > 0; k--) d[k] = d[k - 1]; d[0] = x; }\n"
    )

    def test_flags(self):
        tc = {"kind": "clang", "path": "/opt/llvm/bin/clang", "version": "21.1.0"}
        cfg = {"core": "m4", "opt": "O2"}
        self.assertIn("-g", cmsis.lib_flags(tc, cfg))
        for f in (cmsis.lib_flags(tc, cfg), build._common_flags(tc, cfg)):
            self.assertIn("-ffreestanding", f)
            self.assertIn(str(paths.CLANG_RUNTIME_DIR / "include"), f)
        self.assertNotIn("-ffreestanding", cmsis.lib_flags({"kind": "gcc", "path": "gcc"}, cfg))

    def test_cmsis_cache_follows_the_clang_headers(self):
        saved = list(cmsis._sources_hash)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                inc = Path(tmp) / "include"
                inc.mkdir()
                hashes = []
                for text in ("#define memcpy(d, s, n) memcpy(d, s, n)\n", "#define memcpy __builtin_memcpy\n"):
                    (inc / "string.h").write_text(text, encoding="utf-8")
                    cmsis._sources_hash.clear()
                    with mock.patch.object(cmsis, "CLANG_RUNTIME_DIR", Path(tmp)):
                        hashes.append(cmsis.sources_hash())
                self.assertNotEqual(hashes[0], hashes[1])
        finally:
            cmsis._sources_hash[:] = saved

    def test_no_library_calls_in_the_code(self):
        clang = _arm_clang()
        if not clang:
            self.skipTest("brak clang z celem ARM albo llvm-objdump")
        tc = {"kind": "clang", "path": clang, "version": ""}
        for core in ("m4", "m7", "m0"):
            for flags_of in (cmsis.lib_flags, build._common_flags):
                with self.subTest(core=core, flags=flags_of.__name__), tempfile.TemporaryDirectory() as tmp:
                    src, obj = Path(tmp) / "t.c", Path(tmp) / "t.o"
                    src.write_text(self.SRC, encoding="utf-8")
                    cmd = [clang, *flags_of(tc, {"core": core, "opt": "O2"}), "-c", str(src), "-o", str(obj)]
                    res = subprocess.run(cmd, capture_output=True, text=True)
                    self.assertEqual(res.returncode, 0, res.stderr)
                    dis = subprocess.run(["llvm-objdump", "-dr", str(obj)], capture_output=True, text=True).stdout
                    self.assertNotRegex(dis, r"R_ARM_\w+\s+(__aeabi_)?mem(cpy|set|move|clr)")


if __name__ == "__main__":
    unittest.main()
