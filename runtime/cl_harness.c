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
    if (!tests[i].fn) continue;   /* test wyłączony przez #if w testy.c: słaba deklaracja bez definicji */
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
#  if defined(__ARM_ARCH_7EM__) || defined(__ARM_ARCH_7M__) || defined(__ARM_ARCH_8M_MAIN__) || defined(__ARM_ARCH_8_1M_MAIN__)
  CL_DWT_LAR = 0xC5ACCE55u; /* Cortex-M7: DWT zablokowany po resecie (Lock Access Register); gdzie indziej RAZ/WI */
#  endif
  CL_DWT_CYCCNT = 0;
  CL_DWT_CTRL |= 1u;        /* CYCCNTENA */
#endif
}

/* ---------------- printf / fopen → podgląd „Wyjścia” w CortexLab ----------------
 * newlib (nano) woła _write/_open/_close. Te wersje przekazują dane do emulatora; są słabe (weak),
 * więc własne syscalls.c projektu (np. z CubeIDE) ma pierwszeństwo. Nieużywane wycina --gc-sections. */
#if defined(CL_SIM) && defined(__has_include)
#  if __has_include(<newlib.h>) && __has_include(<sys/stat.h>)
#    define CL__STDIO 1
#  endif
#endif
#ifdef CL__STDIO
#include <sys/stat.h>
#define CL__SIMR(code, a, b, c) __extension__({ \
    register uint32_t _cl_r0 __asm("r0") = (uint32_t)(uintptr_t)(a); \
    register uint32_t _cl_r1 __asm("r1") = (uint32_t)(uintptr_t)(b); \
    register uint32_t _cl_r2 __asm("r2") = (uint32_t)(uintptr_t)(c); \
    __asm volatile ("bkpt #" #code : "+r"(_cl_r0) : "r"(_cl_r1), "r"(_cl_r2) : "memory"); \
    (int)_cl_r0; })

__attribute__((weak)) CL_KEEP int _write(int fd, const char *buf, int len) { return CL__SIMR(0x61, fd, buf, len); }
__attribute__((weak)) CL_KEEP int _open(const char *name, int flags, ...) { return CL__SIMR(0x62, name, flags, 0); }
__attribute__((weak)) CL_KEEP int _close(int fd) { return CL__SIMR(0x63, fd, 0, 0); }
__attribute__((weak)) CL_KEEP int _read(int fd, char *buf, int len) { (void)fd; (void)buf; (void)len; return 0; }
__attribute__((weak)) CL_KEEP int _lseek(int fd, int off, int whence) { (void)fd; (void)off; (void)whence; return 0; }
__attribute__((weak)) CL_KEEP int _isatty(int fd) { return fd >= 0 && fd < 3; }
__attribute__((weak)) CL_KEEP int _fstat(int fd, struct stat *st)
{
  __builtin_memset(st, 0, sizeof *st);
  st->st_mode = (fd >= 0 && fd < 3) ? S_IFCHR : S_IFREG;   /* terminal: stdout buforowany liniami */
  return 0;
}
/* exit() z kodu (newlib: funkcje atexit, opróżnienie stdio, potem _exit) kończy program w emulatorze; _exit z libnosys
 * kręciłby się w pętli do limitu instrukcji. */
__attribute__((weak)) CL_KEEP void _exit(int code) { cl_exit(code); }
/* Powrót z main() działa jak exit() w C: tekst bez '\n' na końcu i pliki bez fclose trafiają do emulatora. Słaba
 * referencja: program bez stdio nie dołącza przez to fflush; zostaje samo sprawdzenie adresu po main (ok. 20 bajtów,
 * kilka cykli, poza oknami pomiaru). void * zamiast FILE *: typ FILE (z _reent) nie trafia do informacji debugowych
 * każdego programu. */
extern int cl__fflush(void *) __asm__("fflush") __attribute__((weak));
#define CL__FLUSH() do { if (&cl__fflush != 0) cl__fflush(0); } while (0)
/* Funkcje atexit i destruktory obiektów globalnych C++ (__cxa_atexit) woła newlib w __call_exitprocs; dołącza go każdy
 * program, który coś rejestruje (__atexit.o), słaba referencja nie dołącza go innym. */
extern void cl__call_exitprocs(int, void *) __asm__("__call_exitprocs") __attribute__((weak));
#define CL__ATEXIT(code) do { if (&cl__call_exitprocs != 0) cl__call_exitprocs((code), 0); } while (0)
#else
#define CL__FLUSH() do { } while (0)
#define CL__ATEXIT(code) do { } while (0)
#endif
extern void (*__fini_array_start[])(void);
extern void (*__fini_array_end[])(void);

/* Koniec programu jak exit() w C (C11 7.22.4.4 i 5.1.2.2.3: powrót z main to exit): funkcje atexit od ostatniej,
 * destruktory (.fini_array, __attribute__((destructor))) od ostatniego, opróżnienie stdio. Po exit() z kodu newlib
 * wywołał już funkcje atexit i zdjął je z listy, więc tu nic nie wywoła drugi raz. */
void cl_exit(int code)
{
  CL__ATEXIT(code);
  for (void (**f)(void) = __fini_array_end; f != __fini_array_start;) (*--f)();
  CL__FLUSH();
  CL__SIM1(0x00, code);
  for (;;) { __asm volatile ("" ::: "memory"); }
}

#ifdef CL__STDIO
/* malloc (newlib) bierze pamięć przez _sbrk. Sterta rośnie od końca .bss (_end) do dolnej granicy stosu
 * (_estack - _Min_Stack_Size z cl_link.ld), jak w sysmem.c z STM32CubeMX. _sbrk z libnosys nie sprawdza żadnej granicy:
 * malloc(1 MB) przy 512 KB RAM zwracał wskaźnik zamiast NULL, a duża sterta nadpisywała stos. */
#include <errno.h>
#include <stddef.h>
extern char _end, _Min_Stack_Size;   /* _end: nazwa zastrzeżona, „end” może być zmienną programu */
extern uint32_t _estack;   /* typ jak w cl_startup.c: inny dałby ostrzeżenie -Wlto-type-mismatch przy -flto */
__attribute__((weak)) CL_KEEP void *_sbrk(ptrdiff_t incr)
{
  static char *cl__heap;
  char *prev = cl__heap ? cl__heap : &_end;
  uintptr_t limit = (uintptr_t)&_estack - (uintptr_t)&_Min_Stack_Size;
  if (incr > (ptrdiff_t)(limit - (uintptr_t)prev) || incr < (ptrdiff_t)((uintptr_t)&_end - (uintptr_t)prev)) {
    errno = ENOMEM;
    return (void *)-1;
  }
  cl__heap = prev + incr;
  return prev;
}
#endif
