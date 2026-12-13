#include "cl_harness.h"
#include <stdint.h>
int16_t qa[128], qb[128]; int32_t Q[64]; int nq = 0;
CL_NOINLINE int32_t dot_q15_c(const int16_t *a, const int16_t *b, int n) { int32_t s = 0; for (int i = 0; i < n; i++) s += (int32_t)a[i] * b[i]; return s; }
CL_NOINLINE int32_t dot_q15_simd(const int16_t *a, const int16_t *b, int n) {
  uint32_t s = 0; for (int i = 0; i < n; i += 2) s = __SMLAD(cl_read_q15x2(a + i), cl_read_q15x2(b + i), s); return (int32_t)s; }
CL_NOINLINE int32_t sat(int32_t v) { return __SSAT(v, 16); }
#if defined(CL_SIM) && defined(__ARM_FEATURE_DSP) && __ARM_FEATURE_DSP
/* APSR.Q (not compared with the host, which has no flags): SMLAD sets it when the final addition overflows (Armv7-M ARM
   A7.7.123: "if result != SInt(result<31:0>) then APSR.Q = '1'"); it stays set until MSR APSR_nzcvq clears it. */
static uint32_t q_flag(void) { uint32_t a; __asm volatile ("mrs %0, apsr" : "=r"(a)); return (a >> 27) & 1u; }
static void q_clear(void) { __asm volatile ("msr APSR_nzcvq, %0" : : "r"(0u) : "cc"); }
TEST(q_flag) {
  volatile uint32_t x = 0x40004000u, y = 0x7FFF7FFFu, big = 0x7FFFFFFFu, one = 1u;
  q_clear(); (void)__SMLAD(x, y, one); EXPECT_EQ(q_flag(), 0);  /* 1 + 2 * 16384 * 32767 fits in int32 */
  (void)__SMLAD(x, y, big); EXPECT_EQ(q_flag(), 1);             /* 2^31 - 1 + 1073709056 does not */
  (void)__SMLAD(x, y, one); EXPECT_EQ(q_flag(), 1);             /* sticky */
  q_clear(); EXPECT_EQ(q_flag(), 0);
}
static const cl_test_t tests[] = { {"q_flag", cl_test_q_flag} };
#endif
int main(void) {
  for (int i = 0; i < 128; i++) { qa[i] = (int16_t)((i * 977) % 6000 - 3000); qb[i] = (int16_t)((i * 331) % 4000 - 2000); }
  Q[nq++] = dot_q15_c(qa, qb, 128); Q[nq++] = dot_q15_simd(qa, qb, 128);
  Q[nq++] = sat(40000); Q[nq++] = sat(-40000); Q[nq++] = sat(1234);
  CL_OUTPUT_I32("Q", Q, nq);
#if defined(CL_SIM) && defined(__ARM_FEATURE_DSP) && __ARM_FEATURE_DSP
  cl_run_tests(tests, 1);
#endif
  return 0;
}
