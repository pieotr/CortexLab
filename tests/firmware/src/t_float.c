#include "cl_harness.h"
#include <stdint.h>
#include <math.h>
float x[64], h[16], y[64], F[400]; int nf = 0;
#define PF(v) (F[nf++] = (float)(v))
CL_NOINLINE float dot(const float *a, const float *b, int n) { float s = 0; for (int i = 0; i < n; i++) s += a[i] * b[i]; return s; }
CL_NOINLINE void fir(const float *in, const float *c, float *out, int n, int taps) {
  for (int i = 0; i < n; i++) { float acc = 0; for (int k = 0; k < taps; k++) { int j = i - k; if (j >= 0) acc += in[j] * c[k]; } out[i] = acc; } }
CL_NOINLINE float fmaxx(float a, float b) { return a > b ? a : b; }
CL_NOINLINE double dpoly(double v) { return ((v * 1.5 + 0.25) * v - 3.0) / 7.0; }
int main(void) {
  for (int i = 0; i < 64; i++) x[i] = (float)((i * 37) % 23) * 0.125f - 1.3f;
  for (int k = 0; k < 16; k++) h[k] = 1.0f / (float)(k + 2);
  PF(dot(x, x, 64)); PF(dot(x, h, 16));
  fir(x, h, y, 64, 16);
  for (int i = 0; i < 64; i += 3) PF(y[i]);
  for (int i = 0; i < 20; i++) {
    float a = x[i], b = x[63 - i] + 0.5f;
    PF(a / b); PF(sqrtf(fabsf(a) + 1.0f)); PF((float)(int)(a * 100.0f)); PF((float)(unsigned)(fabsf(a) * 1000.0f));
    PF(fmaxx(a, b)); PF(a < b ? 1.0f : -1.0f); PF(-a); PF(fabsf(b));
    PF((float)dpoly((double)a)); PF((float)((double)a * (double)b));
    int32_t q = (int32_t)(a * 32768.0f); PF((float)q / 32768.0f);
  }
  CL_OUTPUT_F32("F", F, nf);
  return 0;
}
