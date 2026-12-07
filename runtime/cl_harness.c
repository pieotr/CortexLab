/* CortexLab harness — implementacja raportowania (patrz cl_harness.h) */
#include "cl_harness.h"

CL_KEEP volatile uint32_t cl_bench_cycles[16];
CL_KEEP volatile uint32_t cl__bench_t0[16];
CL_KEEP volatile uint32_t cl_tests_failed, cl_checks_failed;
static int cl__cur_failed;

static void cl__report(cl_check_t *c)
{
  if (!c->pass) { cl_checks_failed++; cl__cur_failed = 1; }
  CL__SIM1(0x30, c);
  (void)c;
}

CL_NOINLINE void cl__check_i(uint32_t kind, uint32_t line, const char *expr, int pass, int64_t a, int64_t b)
{
  cl_check_t c;
  c.kind = kind; c.line = line; c.expr = expr; c.file = ""; c.pass = (uint32_t)pass;
  c.a_lo = (uint32_t)a; c.a_hi = (uint32_t)((uint64_t)a >> 32);
  c.b_lo = (uint32_t)b; c.b_hi = (uint32_t)((uint64_t)b >> 32);
  c.t_lo = c.t_hi = 0;
  cl__report(&c);
}

CL_NOINLINE void cl__check_f(uint32_t line, const char *expr, int pass, float a, float b, float tol)
{
  cl_check_t c; union { float f; uint32_t u; } ua, ub, ut;
  ua.f = a; ub.f = b; ut.f = tol;
  c.kind = 2; c.line = line; c.expr = expr; c.file = ""; c.pass = (uint32_t)pass;
  c.a_lo = ua.u; c.b_lo = ub.u; c.t_lo = ut.u; c.a_hi = c.b_hi = c.t_hi = 0;
  cl__report(&c);
}

CL_NOINLINE void cl__check_d(uint32_t line, const char *expr, int pass, double a, double b, double tol)
{
  cl_check_t c; union { double d; uint32_t u[2]; } ua, ub, ut;
  ua.d = a; ub.d = b; ut.d = tol;
  c.kind = 3; c.line = line; c.expr = expr; c.file = ""; c.pass = (uint32_t)pass;
  c.a_lo = ua.u[0]; c.a_hi = ua.u[1]; c.b_lo = ub.u[0]; c.b_hi = ub.u[1]; c.t_lo = ut.u[0]; c.t_hi = ut.u[1];
  cl__report(&c);
}

CL_NOINLINE void cl__check_arr(uint32_t line, const char *expr, int bad, int first, float tol)
{
  cl_check_t c; union { float f; uint32_t u; } ut; ut.f = tol;
  c.kind = 5; c.line = line; c.expr = expr; c.file = ""; c.pass = (uint32_t)(bad == 0);
  c.a_lo = (uint32_t)first; c.b_lo = (uint32_t)bad; c.t_lo = ut.u; c.a_hi = c.b_hi = c.t_hi = 0;
  cl__report(&c);
}

void cl_run_tests(const cl_test_t *tests, int n)
{
  for (int i = 0; i < n; i++) {
    cl__cur_failed = 0;
    CL__SIM1(0x40, tests[i].name);
    tests[i].fn();
    CL__SIM0(0x41);
    if (cl__cur_failed) cl_tests_failed++;
  }
}

void cl_dwt_init(void)
{
#ifndef CL_SIM
  CL_DEMCR |= (1u << 24);   /* TRCENA */
  CL_DWT_CYCCNT = 0;
  CL_DWT_CTRL |= 1u;        /* CYCCNTENA */
#endif
}

void cl_exit(int code)
{
  CL__SIM1(0x00, code);
  for (;;) { __asm volatile ("" ::: "memory"); }
}
