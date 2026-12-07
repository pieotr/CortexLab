#include "cl_harness.h"
#include <stdint.h>
static uint32_t seed = 12345u;
static uint32_t rnd(void) { seed = seed * 1103515245u + 12345u; return seed ^ (seed >> 15); }
int32_t R[1200]; int n = 0;
#define P(x) (R[n++] = (int32_t)(x))
CL_NOINLINE int32_t f_div(int32_t a, int32_t b) { return a / b; }
CL_NOINLINE uint32_t f_udiv(uint32_t a, uint32_t b) { return a / b; }
CL_NOINLINE int sw(int x) { switch (x) { case 0: return 11; case 1: return 22; case 2: return 33; case 3: return 47; case 4: return 51; case 5: return 69; case 6: return 71; case 7: return 89; case 8: return 93; default: return -1; } }
CL_NOINLINE int64_t mac64(const int32_t *a, const int32_t *b, int n) { int64_t s = 0; for (int i = 0; i < n; i++) s += (int64_t)a[i] * b[i]; return s; }
struct bf { unsigned x:5, y:11, z:7; int w:6; };
CL_NOINLINE int clampi(int v, int lo, int hi) { return v < lo ? lo : (v > hi ? hi : v); }
int main(void) {
  int32_t va[16], vb[16];
  for (int i = 0; i < 40; i++) {
    uint32_t a = rnd(), b = rnd() >> (i & 15);
    P(a + b); P(a - b); P((int32_t)a >> (i & 31)); P(a >> (i & 31)); P(a << (i & 31)); P(a * b);
    int64_t m = (int64_t)(int32_t)a * (int32_t)b; P((int32_t)(m >> 32)); P((int32_t)m);
    uint64_t um = (uint64_t)a * b; P((uint32_t)(um >> 32));
    P(f_div((int32_t)a, (int32_t)(b | 1))); P(f_udiv(a, b | 1)); P(a % (b | 1));
    P(__builtin_clz(a | 1)); P(__builtin_popcount(a)); P(__builtin_bswap32(a)); P(sw(i % 10));
    P((a & 0xF0F0u) | ((b >> 3) & 0x0F0Fu)); P((int16_t)a * (int16_t)b); P((int8_t)b); P((uint16_t)(a ^ b));
    P(a < b); P((int32_t)a < (int32_t)b); P(a >= b ? 7 : -7);
    struct bf s; s.x = a; s.y = b; s.z = a >> 3; s.w = (int)b; P(s.x + s.y + s.z + s.w);
    P(clampi((int32_t)a >> 20, -1000, 1000));
    uint64_t sh = ((uint64_t)a << 32 | b); P((uint32_t)(sh >> (i % 63))); P((uint32_t)((sh << (i % 63)) >> 32));
    int64_t sa = (int64_t)sh; P((int32_t)(sa >> (i % 63)));
    va[i & 15] = (int32_t)a; vb[i & 15] = (int32_t)b >> 4;
  }
  int64_t s = mac64(va, vb, 16); P((int32_t)s); P((int32_t)(s >> 32));
  CL_OUTPUT_I32("R", R, n);
  return 0;
}
