/*
 * CortexLab harness — testy jednostkowe, benchmarki i komunikacja z symulatorem.
 *
 * Kompilowane z -DCL_SIM=1 (robi to CortexLab): makra komunikują się z emulatorem
 * przez instrukcję BKPT (koszt 0 cykli w modelu).
 * Bez CL_SIM (np. na prawdziwej płytce): benchmarki mierzą czas licznikiem DWT->CYCCNT
 * (wyniki w cl_bench_cycles[]), testy zapisują liczniki cl_tests_failed/cl_checks_failed.
 *
 * Użycie w testach:
 *   TEST(nazwa) { EXPECT_NEAR(dot(a, b, 4), 30.0f, 1e-5f); }
 *   EXPECT_EQ(a, b)  EXPECT_NE(a, b)  EXPECT_TRUE(x)  EXPECT_FALSE(x)
 *   EXPECT_NEAR(a, b, tol)  EXPECT_NEAR_D(a, b, tol)  EXPECT_ARRAY_NEAR(a, b, n, tol)  EXPECT_ARRAY_EQ(a, b, n)
 *   SIM_EXTERNAL_WRITE("nazwa_globalnej", wartosc)  — zapis "z zewnątrz" (ISR/DMA/debugger),
 *                                                     kompilator go NIE widzi.
 */
#ifndef CL_HARNESS_H
#define CL_HARNESS_H

#include <stdint.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

#if defined(__GNUC__) && !defined(__clang__)
#  define CL_KEEP __attribute__((used, externally_visible))
#else
#  define CL_KEEP __attribute__((used))
#endif
#define CL_NOINLINE __attribute__((noinline))

#define CL_DWT_CTRL   (*(volatile uint32_t *)0xE0001000u)
#define CL_DWT_CYCCNT (*(volatile uint32_t *)0xE0001004u)
#define CL_DEMCR      (*(volatile uint32_t *)0xE000EDFCu)
#define CL_DWT_LAR    (*(volatile uint32_t *)0xE0001FB0u)

#ifdef CL_SIM
#  define CL__SIM0(code) __asm volatile ("bkpt #" #code ::: "memory")
#  define CL__SIM1(code, a) do { register uint32_t _cl_r0 __asm("r0") = (uint32_t)(uintptr_t)(a); \
     __asm volatile ("bkpt #" #code :: "r"(_cl_r0) : "memory"); } while (0)
#  define CL__SIM2(code, a, b) do { register uint32_t _cl_r0 __asm("r0") = (uint32_t)(uintptr_t)(a); \
     register uint32_t _cl_r1 __asm("r1") = (uint32_t)(uintptr_t)(b); \
     __asm volatile ("bkpt #" #code :: "r"(_cl_r0), "r"(_cl_r1) : "memory"); } while (0)
#  define CL__SIM4(code, a, b, c, d) do { register uint32_t _cl_r0 __asm("r0") = (uint32_t)(uintptr_t)(a); \
     register uint32_t _cl_r1 __asm("r1") = (uint32_t)(uintptr_t)(b); \
     register uint32_t _cl_r2 __asm("r2") = (uint32_t)(uintptr_t)(c); \
     register uint32_t _cl_r3 __asm("r3") = (uint32_t)(uintptr_t)(d); \
     __asm volatile ("bkpt #" #code :: "r"(_cl_r0), "r"(_cl_r1), "r"(_cl_r2), "r"(_cl_r3) : "memory"); } while (0)
#else
#  define CL__SIM0(code) ((void)0)
#  define CL__SIM1(code, a) ((void)(a))
#  define CL__SIM2(code, a, b) ((void)(a), (void)(b))
#  define CL__SIM4(code, a, b, c, d) ((void)(a), (void)(b), (void)(c), (void)(d))
#endif

/* ---------------- przerwania (symulowane źródła IRQ) ---------------- */
#define CL_IRQ_ENABLE(n)   (*(volatile uint32_t *)(0xE000E100u + 4u * ((n) >> 5)) = 1u << ((n) & 31))
#define CL_IRQ_DISABLE(n)  (*(volatile uint32_t *)(0xE000E180u + 4u * ((n) >> 5)) = 1u << ((n) & 31))
/* zgłoszenie przez NVIC_ISPR (działa na każdym rdzeniu; rejestru STIR nie ma w ARMv6-M) */
#define CL_IRQ_PEND(n)     (*(volatile uint32_t *)(0xE000E200u + 4u * ((n) >> 5)) = 1u << ((n) & 31))
/* priorytet 0–15 w 4 najstarszych bitach (STM32 z M3/M4/M7/M33); M0/M0+ używa tylko 2 najstarszych bitów */
#define CL_IRQ_PRIO(n, p)  (*(volatile uint8_t *)(0xE000E400u + (n)) = (uint8_t)((p) << 4))

/* ---------------- benchmarki ---------------- */
extern volatile uint32_t cl_bench_cycles[16];
extern volatile uint32_t cl__bench_t0[16];
#ifdef CL_SIM
#  define CL_BENCH_BEGIN(id, name) CL__SIM2(0x10, (id), (name))
#  define CL_BENCH_END(id)         CL__SIM1(0x11, (id))
#else
#  define CL_BENCH_BEGIN(id, name) do { (void)(name); __asm volatile ("" ::: "memory"); cl__bench_t0[(id)] = CL_DWT_CYCCNT; } while (0)
#  define CL_BENCH_END(id)         do { cl_bench_cycles[(id)] = CL_DWT_CYCCNT - cl__bench_t0[(id)]; __asm volatile ("" ::: "memory"); } while (0)
#endif

/* ---------------- wyjścia do porównań między wariantami ---------------- */
#define CL_T_F32 0
#define CL_T_I32 1
#define CL_T_I16 2
#define CL_T_U32 3
#define CL_T_F64 4
#define CL_T_I8  5
#define CL_T_U16 6
#define CL_T_U8  7
#define CL_T_I64 8
#define CL_T_U64 9
#define CL_OUTPUT(name, ptr, count, type) CL__SIM4(0x50, (name), (ptr), (count), (type))
#define CL_OUTPUT_F32(name, p, n) CL_OUTPUT(name, p, n, 0)
#define CL_OUTPUT_I32(name, p, n) CL_OUTPUT(name, p, n, 1)
#define CL_OUTPUT_Q15(name, p, n) CL_OUTPUT(name, p, n, 2)
#define CL_OUTPUT_F64(name, p, n) CL_OUTPUT(name, p, n, 4)
#define CL_LOG(str) CL__SIM1(0x60, (str))

/* ---------------- dokładność (rozrzut błędów względem wzorca) ----------------
 * Harness dokładności woła mierzoną funkcję w pętli. CL_ACC_NEXT(): emulator wpisuje dane kolejnej iteracji do
 * buforów cl_acc_* i zwraca 1 (0 = koniec); CL_ACC_DONE(): emulator czyta wyniki. Na płytce pętla się nie wykonuje. */
#ifdef CL_SIM
static inline uint32_t cl__acc_next(void)
{
  register uint32_t _cl_r0 __asm("r0") = 0;
  __asm volatile ("bkpt #0x70" : "+r"(_cl_r0) :: "memory");
  return _cl_r0;
}
#  define CL_ACC_NEXT() cl__acc_next()
#  define CL_ACC_DONE() CL__SIM0(0x71)
#else
#  define CL_ACC_NEXT() 0u
#  define CL_ACC_DONE() ((void)0)
#endif

/* ---------------- zapis "z zewnątrz" (ISR / DMA / debugger / bootloader) ---------------- */
#define SIM_EXTERNAL_WRITE(name_str, value) CL__SIM4(0x20, (name_str), (value), 4, 0)

/* ---------------- testy ---------------- */
typedef void (*cl_test_fn)(void);
typedef struct { const char *name; cl_test_fn fn; } cl_test_t;
typedef struct {
  uint32_t kind, line; const char *expr; const char *file; uint32_t pass;
  uint32_t a_lo, a_hi, b_lo, b_hi, t_lo, t_hi;
} cl_check_t;

extern volatile uint32_t cl_tests_failed, cl_checks_failed;

void cl__check_i(uint32_t kind, uint32_t line, const char *expr, int pass, int64_t a, int64_t b);
void cl__check_f(uint32_t line, const char *expr, int pass, float a, float b, float tol);
void cl__check_d(uint32_t line, const char *expr, int pass, double a, double b, double tol);
void cl__check_arr(uint32_t line, const char *expr, int bad, int first, float tol);
void cl_run_tests(const cl_test_t *tests, int n);
void cl_dwt_init(void);
void cl_exit(int code) __attribute__((noreturn));

#define TEST(name) void cl_test_##name(void)

#define EXPECT_EQ(a, b) do { int64_t _cl_a = (int64_t)(a), _cl_b = (int64_t)(b); \
  cl__check_i(1, __LINE__, #a " == " #b, _cl_a == _cl_b, _cl_a, _cl_b); } while (0)
#define EXPECT_NE(a, b) do { int64_t _cl_a = (int64_t)(a), _cl_b = (int64_t)(b); \
  cl__check_i(7, __LINE__, #a " != " #b, _cl_a != _cl_b, _cl_a, _cl_b); } while (0)
#define EXPECT_TRUE(x)  do { int _cl_v = !!(x); cl__check_i(4, __LINE__, #x, _cl_v, _cl_v, 1); } while (0)
#define EXPECT_FALSE(x) do { int _cl_v = !!(x); cl__check_i(4, __LINE__, "!(" #x ")", !_cl_v, _cl_v, 0); } while (0)
#define EXPECT_NEAR(a, b, tol) do { float _cl_a = (float)(a), _cl_b = (float)(b), _cl_t = (float)(tol); \
  float _cl_d = _cl_a > _cl_b ? _cl_a - _cl_b : _cl_b - _cl_a; \
  cl__check_f(__LINE__, #a " ~= " #b, _cl_d <= _cl_t, _cl_a, _cl_b, _cl_t); } while (0)
#define EXPECT_NEAR_D(a, b, tol) do { double _cl_a = (double)(a), _cl_b = (double)(b), _cl_t = (double)(tol); \
  double _cl_d = _cl_a > _cl_b ? _cl_a - _cl_b : _cl_b - _cl_a; \
  cl__check_d(__LINE__, #a " ~= " #b, _cl_d <= _cl_t, _cl_a, _cl_b, _cl_t); } while (0)
#define EXPECT_ARRAY_NEAR(a, b, n, tol) do { const float *_cl_pa = (a), *_cl_pb = (b); int _cl_bad = 0, _cl_f = -1; \
  for (int _cl_i = 0; _cl_i < (int)(n); _cl_i++) { float _cl_d = _cl_pa[_cl_i] - _cl_pb[_cl_i]; if (_cl_d < 0) _cl_d = -_cl_d; \
    if (!(_cl_d <= (float)(tol))) { if (_cl_f < 0) _cl_f = _cl_i; _cl_bad++; } } \
  cl__check_arr(__LINE__, #a " ~= " #b, _cl_bad, _cl_f, (float)(tol)); } while (0)
#define EXPECT_ARRAY_EQ(a, b, n) do { int _cl_bad = 0, _cl_f = -1; \
  for (int _cl_i = 0; _cl_i < (int)(n); _cl_i++) if ((a)[_cl_i] != (b)[_cl_i]) { if (_cl_f < 0) _cl_f = _cl_i; _cl_bad++; } \
  cl__check_arr(__LINE__, #a " == " #b, _cl_bad, _cl_f, 0.0f); } while (0)

/* ---------------- DSP intrinsics (zgodne z CMSIS, gdy CMSIS nie jest dołączony) ---------------- */
#if !defined(__CMSIS_COMPILER_H) && !defined(__CMSIS_GCC_H) && !defined(__CMSIS_CLANG_H) && !defined(__CMSIS_ARMCLANG_H) && !defined(ARM_MATH_H) && !defined(_ARM_MATH_H) && !defined(CL_NO_INTRINSICS)
#  if defined(__ARM_FEATURE_DSP) && __ARM_FEATURE_DSP
static inline __attribute__((always_inline)) uint32_t __SMLAD(uint32_t x, uint32_t y, uint32_t acc)
{ uint32_t r; __asm volatile ("smlad %0, %1, %2, %3" : "=r"(r) : "r"(x), "r"(y), "r"(acc)); return r; }
static inline __attribute__((always_inline)) uint32_t __SMUAD(uint32_t x, uint32_t y)
{ uint32_t r; __asm volatile ("smuad %0, %1, %2" : "=r"(r) : "r"(x), "r"(y)); return r; }
static inline __attribute__((always_inline)) uint32_t __QADD16(uint32_t x, uint32_t y)
{ uint32_t r; __asm volatile ("qadd16 %0, %1, %2" : "=r"(r) : "r"(x), "r"(y)); return r; }
#  else
static inline uint32_t __SMLAD(uint32_t x, uint32_t y, uint32_t acc)
{ return acc + (int32_t)(int16_t)x * (int16_t)y + (int32_t)(int16_t)(x >> 16) * (int16_t)(y >> 16); }
static inline uint32_t __SMUAD(uint32_t x, uint32_t y)
{ return (uint32_t)((int32_t)(int16_t)x * (int16_t)y) + (uint32_t)((int32_t)(int16_t)(x >> 16) * (int16_t)(y >> 16)); } /* suma bez znaku: 0x8000*0x8000 dwa razy nie przepełnia int */
static inline int32_t cl__sat16(int32_t v) { return v > 32767 ? 32767 : (v < -32768 ? -32768 : v); }
static inline uint32_t __QADD16(uint32_t x, uint32_t y)
{ return ((uint32_t)(uint16_t)cl__sat16((int16_t)x + (int16_t)y)) | ((uint32_t)(uint16_t)cl__sat16((int16_t)(x >> 16) + (int16_t)(y >> 16)) << 16); }
#  endif
#  if defined(__ARM_ARCH_7EM__) || defined(__ARM_ARCH_7M__) || defined(__ARM_ARCH_8M_MAIN__)
#    define __SSAT(ARG1, ARG2) __extension__({ int32_t __cl_r, __cl_a = (ARG1); \
       __asm volatile ("ssat %0, %1, %2" : "=r"(__cl_r) : "I"(ARG2), "r"(__cl_a)); __cl_r; })
#  else
#    define __SSAT(ARG1, ARG2) __extension__({ int32_t __cl_a = (ARG1), __cl_m = (int32_t)((1u << ((ARG2) - 1)) - 1); \
       __cl_a > __cl_m ? __cl_m : (__cl_a < -__cl_m - 1 ? -__cl_m - 1 : __cl_a); })
#  endif
#endif
/* odczyt dwóch próbek q15 naraz (jak read_q15x2 w CMSIS): jeden LDR na rdzeniach z dostępem
   niewyrównanym (M3 i nowsze); na M0/M0+ kompilator składa słowo z mniejszych odczytów */
static inline __attribute__((always_inline)) int32_t cl_read_q15x2(const int16_t *p)
{ int32_t v; __builtin_memcpy(&v, p, 4); return v; }

#ifdef __cplusplus
}
#endif
#endif /* CL_HARNESS_H */
