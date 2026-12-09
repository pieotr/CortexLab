#include "arm_math.h"
#include "cl_harness.h"
#include <math.h>
#define N 256
/* st: the Helium (MVE) arm_fir_f32 keeps the history after ROUND_UP(blockSize, 4) extra samples,
   so its state buffer needs numTaps + 2 * blockSize - 1 floats (scalar versions: numTaps + blockSize - 1) */
float32_t x[N], y[N], spec[N], mag[N / 2], h[32], st[2 * N + 32], fout[N];
arm_rfft_fast_instance_f32 rf; arm_fir_instance_f32 fi;
q15_t xq[N], yq[N];
TEST(dot) { float32_t r, ref = 0; arm_dot_prod_f32(x, y, N, &r); for (int i = 0; i < N; i++) ref += x[i] * y[i]; EXPECT_NEAR(r, ref, 1e-2f); }
TEST(rfft_peak) {
  arm_rfft_fast_init_f32(&rf, N); float32_t tmp[N]; for (int i = 0; i < N; i++) tmp[i] = x[i];
  arm_rfft_fast_f32(&rf, tmp, spec, 0); arm_cmplx_mag_f32(spec, mag, N / 2);
  float32_t mx; uint32_t idx; arm_max_f32(mag + 1, N / 2 - 1, &mx, &idx); EXPECT_EQ(idx + 1, 10); EXPECT_NEAR(mx, N / 2.0f, 0.5f);
}
TEST(fir) {
  arm_fir_init_f32(&fi, 32, h, st, N); arm_fir_f32(&fi, x, fout, N);
  int bad = 0; for (int n = 0; n < N; n++) { float a = 0; for (int k = 0; k < 32; k++) if (n - k >= 0) a += h[k] * x[n - k]; if (fabsf(a - fout[n]) > 1e-4f) bad++; }
  EXPECT_EQ(bad, 0);
}
TEST(fast_sin) { float e = 0; for (int i = 0; i < 50; i++) { float a = (float)i * 0.123f; float d = fabsf(arm_sin_f32(a) - sinf(a)); if (d > e) e = d; } EXPECT_NEAR(e, 0.0f, 2e-4f); }
TEST(q15) { arm_float_to_q15(x, xq, N); arm_scale_q15(xq, 16384, 1, yq, N); float32_t back[N]; arm_q15_to_float(yq, back, N); EXPECT_NEAR(back[10], x[10], 2e-3f); }
TEST(stats) { float32_t m, r; arm_mean_f32(y, N, &m); arm_rms_f32(y, N, &r); EXPECT_NEAR(m, 0.5f, 0.02f); EXPECT_TRUE(r > m); }
static const cl_test_t tests[] = { { "dot", cl_test_dot }, { "rfft_peak", cl_test_rfft_peak }, { "fir", cl_test_fir }, { "fast_sin", cl_test_fast_sin }, { "q15", cl_test_q15 }, { "stats", cl_test_stats } };
int main(void)
{
  for (int i = 0; i < N; i++) { x[i] = arm_sin_f32(2.0f * PI * 10.0f * (float)i / N); y[i] = 0.5f + 0.25f * arm_cos_f32((float)i * 0.3f); }
  for (int k = 0; k < 32; k++) h[k] = 1.0f / 32.0f;
  arm_rfft_fast_init_f32(&rf, N);
  float32_t ytmp[N]; for (int i = 0; i < N; i++) ytmp[i] = y[i];
  CL_BENCH_BEGIN(0, "rfft256"); arm_rfft_fast_f32(&rf, ytmp, spec, 0); CL_BENCH_END(0);
  cl_run_tests(tests, 6);
  return 0;
}
