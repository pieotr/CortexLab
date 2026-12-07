#include "cl_harness.h"
#include <stdint.h>
int16_t qa[128], qb[128]; int32_t Q[64]; int nq = 0;
CL_NOINLINE int32_t dot_q15_c(const int16_t *a, const int16_t *b, int n) { int32_t s = 0; for (int i = 0; i < n; i++) s += (int32_t)a[i] * b[i]; return s; }
CL_NOINLINE int32_t dot_q15_simd(const int16_t *a, const int16_t *b, int n) {
  uint32_t s = 0; for (int i = 0; i < n; i += 2) s = __SMLAD(cl_read_q15x2(a + i), cl_read_q15x2(b + i), s); return (int32_t)s; }
CL_NOINLINE int32_t sat(int32_t v) { return __SSAT(v, 16); }
int main(void) {
  for (int i = 0; i < 128; i++) { qa[i] = (int16_t)((i * 977) % 6000 - 3000); qb[i] = (int16_t)((i * 331) % 4000 - 2000); }
  Q[nq++] = dot_q15_c(qa, qb, 128); Q[nq++] = dot_q15_simd(qa, qb, 128);
  Q[nq++] = sat(40000); Q[nq++] = sat(-40000); Q[nq++] = sat(1234);
  CL_OUTPUT_I32("Q", Q, nq);
  return 0;
}
