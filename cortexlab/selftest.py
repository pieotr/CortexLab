"""Toolchain self-test: one small program per core, checked in the browser emulator."""

from __future__ import annotations

import shutil

from .build import build_bench
from .jobs import Job
from .paths import WORK_DIR
from .procs import sanitize_name
from .toolchains import get as get_toolchain

# Expected values are computed by the UI with the same formulas (ui/js/app/views2.js).
SOURCE = r"""
#include "cl_harness.h"
#include <stdint.h>
#include <string.h>
#include <math.h>
volatile int cl_st_sel = 3;
CL_NOINLINE float st_dot(const float *a, const float *b, int n) { float s = 0; for (int i = 0; i < n; i++) s += a[i] * b[i]; return s; }
CL_NOINLINE int32_t st_div(int32_t a, int32_t b) { return a / b + a % b; }
CL_NOINLINE uint64_t st_mul64(uint64_t a, uint64_t b) { return a * b + a / (b | 1); }
CL_NOINLINE double st_d(double x) { return x * 1.25 + 3.0 / x; }
float a[32], b[32];
int main(void)
{
  for (int i = 0; i < 32; i++) { a[i] = (float)i * 0.5f; b[i] = 1.0f / (float)(i + 1); }
  char buf[16]; memset(buf, 0, sizeof buf); memcpy(buf, "cortexlab", 9);
  float r[6];
  CL_BENCH_BEGIN(0, "selftest");
  r[0] = st_dot(a, b, 32);
  r[1] = (float)st_div(1000003, cl_st_sel + 4);
  r[2] = (float)(st_mul64(123456789u, 1000u) % 1000003u);
  r[3] = (float)st_d(2.0);
  r[4] = sqrtf(r[0]);
  r[5] = (float)strlen(buf);
  CL_BENCH_END(0);
  CL_OUTPUT_F32("r", r, 6);
  return 0;
}
"""

CONFIGS = [
    dict(id=f"{c}_O2", core=c, opt="O2", fpu="hard", lto=False) for c in ("m0", "m0p", "m3", "m4", "m33", "m7", "m55")
] + [
    dict(id="m4_O3_lto", core="m4", opt="O3", fpu="hard", lto=True),
    dict(id="m4_O2_soft", core="m4", opt="O2", fpu="soft", lto=False),
    dict(id="m4_Ofast", core="m4", opt="Ofast", fpu="hard", lto=False),
    dict(id="m7_Os", core="m7", opt="Os", fpu="hard", lto=False),
]


def run_selftest(job: Job, req: dict) -> dict:
    """Compile the test program for every configuration (compiler, newlib-nano, libgcc, LTO, soft-float)."""
    tc = get_toolchain(req.get("toolchain"))
    root = WORK_DIR / "selftest" / sanitize_name(tc["id"])
    shutil.rmtree(root, ignore_errors=True)
    root.mkdir(parents=True, exist_ok=True)
    src = root / "selftest.c"
    src.write_text(SOURCE, encoding="utf-8")
    job.total = len(CONFIGS)
    results = []
    for cfg in CONFIGS:
        res = build_bench(tc, cfg, [{"path": str(src)}], root / cfg["id"])
        item = {
            "cfg": cfg,
            "ok": res["ok"],
            "log": res.get("log", ""),
            "cmds": res.get("cmds", [])[-1:],
            "stage": res.get("stage"),
        }
        if res["ok"]:
            item["file"] = job.add_file(res["elf"], f"selftest_{cfg['id']}.elf")
        results.append(item)
        job.done += 1
        job.add_log(f"{cfg['id']}: " + ("OK" if res["ok"] else f"BŁĄD ({res.get('stage')})"))
    return {"toolchain": tc, "results": results}
