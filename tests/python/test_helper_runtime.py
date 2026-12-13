"""Runtime of the benchmark builds (runtime/cl_harness.c, cl_startup.c) built with the real compilers and run in the
CortexLab emulator (tests/js/helpers.js via node or deno). Skipped without arm-none-eabi-gcc / clang or a JS runtime.

Expected values come from the C standard and the memory map of runtime/cl_link.ld (512 KB RAM, 16 KB stack):
C11 7.22.3 "If the space cannot be allocated, a null pointer is returned"; 5.1.2.2.3 "a return from the initial call
to the main function is equivalent to calling the exit function"; 7.22.4.4 exit calls the atexit functions "in the
reverse order of their registration", then flushes the streams. Functions with GCC's destructor attribute run
"after main () completes or exit () is called" (GCC manual, Common Function Attributes); host gcc with glibc prints
the same "main b a d" for both programs below.
"""

import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from cortexlab import build, paths, toolchains

RUNNER = r"""
const [root, list] = process.argv.slice(2);
const fs = require('fs');
const { CL, load } = require(root + '/tests/js/helpers.js');
load(['app/util.js', 'app/runner.js']);
const out = {};
for (const [name, core, elf] of JSON.parse(fs.readFileSync(list, 'utf8'))) {
  const r = CL.Runner.analyze(new Uint8Array(fs.readFileSync(elf)), CL.Timing.CORES[core], null);
  out[name] = { error: r.error || null, files: (r.run.files || []).map((f) => [f.name, f.text]),
    exit: r.run.exitCode !== undefined ? r.run.exitCode : r.run.halted,
    outputs: (r.run.outputs || []).map((o) => [o.name, Array.from(o.values || [])]) };
}
console.log('@@' + JSON.stringify(out));
"""

HEAP = r"""#include <stdio.h>
#include <stdlib.h>
#include <string.h>
int main(void)
{
  void *big = malloc(1u << 20);          /* more than the whole RAM */
  char *a = malloc(65536);
  if (a) memset(a, 1, 65536);
  free(a);
  char *b = malloc(65536);
  char *c = malloc(400u * 1024);          /* fits: 512 KB - 16 KB stack - .data/.bss - b */
  void *huge = malloc(0x7fffffffu);
  printf("big=%d a=%d b=%d c=%d huge=%d", big != 0, a != 0, b != 0, c != 0, huge != 0);
  return 0;
}
"""

#: A program variable called "end" (an ordinary identifier in C) must not become the start of the heap.
END_VAR = r"""#include <stdio.h>
#include <stdlib.h>
#include <string.h>
int end[4] = {1, 2, 3, 4};
int after = 7;
int main(void)
{
  char *p = malloc(64);
  if (p) memset(p, 0, 64);
  printf("%d %d %d %d %d %d", end[0], end[1], end[2], end[3], after, p != 0);
  return 0;
}
"""

CTOR = r"""#include <stdio.h>
static int v;
__attribute__((constructor)) static void hi(void) { v = 5; }
int main(void) { printf("v=%d", v); return 0; }
"""

#: atexit functions and a destructor function at the end of the program: by return from main and by exit(3).
EXIT_HANDLERS = r"""#include <stdio.h>
#include <stdlib.h>
static void a(void) { printf(" a"); }
static void b(void) { printf(" b"); }
__attribute__((destructor)) static void d(void) { printf(" d"); }
static void quit(int c) { if (c) exit(c); }
int main(void) { atexit(a); atexit(b); printf("main"); quit(CODE); return 0; }
"""

#: Without the C library (clang): a destructor function still runs after main and its output is recorded.
DTOR_OUTPUT = r"""#include "cl_harness.h"
static int v[1];
__attribute__((destructor)) static void d(void) { v[0] = 7; CL_OUTPUT_I32("D", v, 1); }
int main(void) { v[0] = 1; CL_OUTPUT_I32("M", v, 1); return 0; }
"""


def _node() -> list[str] | None:
    if shutil.which("node"):
        return ["node"]
    if shutil.which("deno"):
        return ["deno", "run", "-A", "--unstable-detect-cjs"]
    return None


def _toolchain(kind: str) -> dict | None:
    return next((t for t in toolchains.detect() if t["kind"] == kind and not t.get("problem")), None)


class RuntimeInEmulator(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.dir = Path(cls.tmp.name)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def build(self, tc: dict, name: str, code: str, cfg: dict) -> dict:
        src = self.dir / name / "kod.c"
        src.parent.mkdir(parents=True, exist_ok=True)
        src.write_text(code, encoding="utf-8")
        return build.build_bench(tc, cfg, [{"path": str(src)}], self.dir / name / cfg["id"], include_dirs=[src.parent])

    def run_elfs(self, items: list[tuple[str, str, str]]) -> dict:
        node = _node()
        if not node:
            self.skipTest("brak node i deno")
        script = self.dir / "run.js"
        script.write_text(RUNNER, encoding="utf-8")
        listing = self.dir / "list.json"
        listing.write_text(json.dumps(items), encoding="utf-8")
        p = subprocess.run(
            [*node, str(script), str(paths.APP_DIR), str(listing)], capture_output=True, text=True, timeout=300
        )
        line = next((x for x in p.stdout.splitlines() if x.startswith("@@")), None)
        self.assertIsNotNone(line, p.stdout[-2000:] + p.stderr[-2000:])
        return json.loads(line[2:])

    def test_malloc_returns_null_when_the_ram_is_full(self):
        tc = _toolchain("gcc")
        if not tc:
            self.skipTest("brak arm-none-eabi-gcc z newlib-nano")
        items = []
        for core in ("m0", "m4", "m7", "m55"):
            for cfg in (
                {"id": f"{core}_O2", "core": core, "opt": "O2"},
                {"id": f"{core}_L", "core": core, "lto": True},
            ):
                res = self.build(tc, "heap", HEAP, cfg)
                self.assertTrue(res["ok"], res["log"])
                self.assertNotIn("warning", res["log"])
                items.append((cfg["id"], core, res["elf"]))
        for name, run in self.run_elfs(items).items():
            with self.subTest(cfg=name):
                self.assertIsNone(run["error"])
                self.assertEqual(run["files"], [["stdout", "big=0 a=1 b=1 c=1 huge=0"]])
                self.assertEqual(run["exit"], {"kind": "exit", "code": 0})

    def test_a_variable_called_end_is_not_the_heap(self):
        tc = _toolchain("gcc")
        if not tc:
            self.skipTest("brak arm-none-eabi-gcc z newlib-nano")
        res = self.build(tc, "endvar", END_VAR, {"id": "m4_O2", "core": "m4", "opt": "O2"})
        self.assertTrue(res["ok"], res["log"])
        run = self.run_elfs([("endvar", "m4", res["elf"])])["endvar"]
        self.assertEqual(run["files"], [["stdout", "1 2 3 4 7 1"]])

    def test_constructors_build_without_a_linker_script_warning(self):
        tc = _toolchain("gcc")
        if not tc:
            self.skipTest("brak arm-none-eabi-gcc z newlib-nano")
        res = self.build(tc, "ctor", CTOR, {"id": "m4_O2", "core": "m4", "opt": "O2"})
        self.assertTrue(res["ok"], res["log"])
        self.assertNotIn("RWX", res["log"])
        run = self.run_elfs([("ctor", "m4", res["elf"])])["ctor"]
        self.assertEqual(run["files"], [["stdout", "v=5"]])

    def test_return_from_main_ends_the_program_like_exit(self):
        tc = _toolchain("gcc")
        if not tc:
            self.skipTest("brak arm-none-eabi-gcc z newlib-nano")
        items = []
        for code in (0, 3):
            for core in ("m0", "m4", "m7"):
                cfg = {"id": f"{core}_O2_{code}", "core": core, "opt": "O2"}
                res = self.build(tc, f"exit{code}", EXIT_HANDLERS.replace("CODE", str(code)), cfg)
                self.assertTrue(res["ok"], res["log"])
                items.append((f"{code}/{core}", core, res["elf"]))
        for name, run in self.run_elfs(items).items():
            with self.subTest(run=name):
                self.assertEqual(run["files"], [["stdout", "main b a d"]])
                self.assertEqual(run["exit"], {"kind": "exit", "code": int(name.split("/")[0])})

    def test_destructor_functions_run_after_main_without_the_c_library(self):
        tc = _toolchain("clang")
        if not tc:
            self.skipTest("brak clang z lld")
        res = self.build(tc, "dtor", DTOR_OUTPUT, {"id": "m4_O2", "core": "m4", "opt": "O2"})
        self.assertTrue(res["ok"], res["log"])
        run = self.run_elfs([("dtor", "m4", res["elf"])])["dtor"]
        self.assertEqual(run["outputs"], [["M", [1]], ["D", [7]]])
        self.assertEqual(run["exit"], {"kind": "exit", "code": 0})

    def test_clang_without_the_c_library_says_what_to_do(self):
        tc = _toolchain("clang")
        if not tc:
            self.skipTest("brak clang z lld")
        res = self.build(tc, "clang_stdio", CTOR, {"id": "m4_O2", "core": "m4", "opt": "O2"})
        self.assertFalse(res["ok"])
        self.assertIn("nie ma biblioteki C (newlib)", res["log"])
        self.assertIn("buduj z GCC", res["log"])
        missing = '#include "nie_ma_takiego.h"\nint main(void) { return 0; }\n'
        res = self.build(tc, "clang_own", missing, {"id": "m4_O2", "core": "m4", "opt": "O2"})
        self.assertFalse(res["ok"])
        self.assertNotIn("newlib", res["log"])  # a missing header of the user is not about the C library


if __name__ == "__main__":
    unittest.main()
