/* Helium (MVE) instructions through the ACLE intrinsics of arm_mve.h, compared with a scalar reference.
 * On Cortex-M55 the vector branch runs in the emulator; on the host (no __ARM_FEATURE_MVE) the same values are
 * computed by the plain C reference below. run.py compares both outputs value by value. */
#include "cl_harness.h"
#include <stdint.h>
#include <string.h>
#if defined(__ARM_FEATURE_MVE) && (__ARM_FEATURE_MVE & 2)
#include <arm_mve.h>
#define VEC 1
#else
#include <float.h>
#include <math.h>
#endif

static int32_t R[1400];
static int nr;
static void put(const void *p, int bytes) { memcpy(&R[nr], p, bytes); nr += (bytes + 3) / 4; }
static void put1(int32_t x) { R[nr++] = x; }
static void put64(int64_t x) { put1((int32_t)x); put1((int32_t)(x >> 32)); }
static void putf(const float *p, int n) {
  for (int i = 0; i < n; i++) { uint32_t u; memcpy(&u, &p[i], 4); if (p[i] != p[i]) u = 0x7fc00000u; put1((int32_t)u); }
}

static int8_t A8[16], B8[16], D8[16], S8[16];
static int16_t A16[8], B16[8], D16[8], S16[8];
static int32_t A32[4], B32[4], D32[4], S32[4];
static float F1[4], F2[4], F3[4];
static uint16_t H1[8], H2[8], H3[8];
static int32_t MEM[64] __attribute__((aligned(16)));
static int8_t W8[40] __attribute__((aligned(16)));
static int16_t W16[40] __attribute__((aligned(16)));

static uint32_t seed = 2463534242u;
static uint32_t rnd(void) { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return seed; }

#ifndef VEC
/* ---- scalar reference ---------------------------------------------------------------------------------- */
static int64_t sats(int64_t x, int bits) {
  int64_t mx = (1LL << (bits - 1)) - 1, mn = -(1LL << (bits - 1));
  return x > mx ? mx : x < mn ? mn : x;
}
static int64_t satu(int64_t x, int bits) {
  int64_t mx = (int64_t)((1ULL << bits) - 1);
  return x > mx ? mx : x < 0 ? 0 : x;
}
static int64_t trunc_bits(int64_t x, int bits, int sgn) {
  uint64_t m = bits == 64 ? ~0ULL : (1ULL << bits) - 1, u = (uint64_t)x & m;
  if (sgn && bits < 64 && (u >> (bits - 1)) & 1) return (int64_t)(u | ~m);
  return (int64_t)u;
}
/* VSHL/VRSHL/VQSHL/VQRSHL by a signed shift amount (bottom byte of the element) */
static int64_t shl_ref(int64_t a, int64_t sh, int E, int sgn, int rnd_, int sat) {
  int s = (int8_t)sh;
  if (s >= 0) {
    if (!sat) return s >= E ? 0 : trunc_bits(a << s, E, sgn);
    if (a == 0) return 0;
    if (s >= E) return sgn ? (a < 0 ? sats(INT64_MIN / 2, E) : sats(INT64_MAX / 2, E)) : satu(INT64_MAX / 2, E);
    return sgn ? sats(a << s, E) : satu(a << s, E);
  }
  int n = -s;
  if (n > E + 1) n = E + 1;
  int64_t r = rnd_ ? (a + (1LL << (n - 1))) >> n : a >> n;
  return trunc_bits(r, E, sgn);
}
static int abs8(int x) { return x < 0 ? -x : x; }
static int clz_n(uint32_t x, int E) { int n = 0; for (int b = E - 1; b >= 0 && !((x >> b) & 1); b--) n++; return n; }
static int cls_n(int32_t x, int E) { int s = (x >> (E - 1)) & 1, n = 0; for (int b = E - 2; b >= 0 && ((x >> b) & 1) == s; b--) n++; return n; }
static uint32_t pmul8(uint32_t a, uint32_t b) { uint32_t r = 0; for (int i = 0; i < 8; i++) if ((b >> i) & 1) r ^= a << i; return r; }
static float fz(float x) { return (x != 0.0f && fabsf(x) < FLT_MIN) ? copysignf(0.0f, x) : x; }
static float maxnm(float a, float b) {
  if (a != a) return b;
  if (b != b) return a;
  if (a == 0 && b == 0) return (signbit(a) && signbit(b)) ? -0.0f : 0.0f;
  return a > b ? a : b;
}
static float minnm(float a, float b) {
  if (a != a) return b;
  if (b != b) return a;
  if (a == 0 && b == 0) return (signbit(a) || signbit(b)) ? -0.0f : 0.0f;
  return a < b ? a : b;
}
static int64_t f2i(double x, int bits, int sgn) {
  if (x != x) return 0;
  if (sgn) return x >= 2147483647.0 ? 2147483647 : x <= -2147483648.0 ? -2147483648LL : (int64_t)x;
  (void)bits;
  return x >= 4294967295.0 ? 4294967295LL : x <= 0 ? 0 : (int64_t)x;
}
static double rhaway(double x) { return x < 0 ? -floor(-x + 0.5) : floor(x + 0.5); }
static float h2f(uint16_t h) { _Float16 v; memcpy(&v, &h, 2); return (float)v; }
static uint16_t f2h(double x) { _Float16 v = (_Float16)x; uint16_t h; memcpy(&h, &v, 2); if (x != x) h = 0x7e00; return h; }
#endif

/* ---- element-wise test macros: a, b, d are the lanes of A/B/D (64-bit), i the lane number ---------- */
#ifdef VEC
#define T8S(v, s) do { int8_t t[16]; vst1q_s8(t, (v)); put(t, 16); } while (0)
#define T8U(v, s) do { uint8_t t[16]; vst1q_u8(t, (v)); put(t, 16); } while (0)
#define T16S(v, s) do { int16_t t[8]; vst1q_s16(t, (v)); put(t, 16); } while (0)
#define T16U(v, s) do { uint16_t t[8]; vst1q_u16(t, (v)); put(t, 16); } while (0)
#define T32S(v, s) do { int32_t t[4]; vst1q_s32(t, (v)); put(t, 16); } while (0)
#define T32U(v, s) do { uint32_t t[4]; vst1q_u32(t, (v)); put(t, 16); } while (0)
#define TF(v, s) do { float t[4]; vst1q_f32(t, (v)); putf(t, 4); } while (0)
#define TH(v, s) do { float16_t t[8]; vst1q_f16(t, (v)); put(t, 16); } while (0)
#define TFR(v, s) TF(v, s)
#define TS(v, s) put1((int32_t)(v))
#define TSF(v, s) do { float t_ = (v); putf(&t_, 1); } while (0)
#define TS64(v, s) put64((int64_t)(v))
#else
#define LOOP(N, T, IA, IB, ID, s)                                                                         \
  do {                                                                                                    \
    T t[N];                                                                                               \
    for (int i = 0; i < N; i++) {                                                                         \
      int64_t a = (T)IA[i], b = (T)IB[i], d = (T)ID[i];                                                   \
      (void)a; (void)b; (void)d;                                                                          \
      t[i] = (T)(s);                                                                                      \
    }                                                                                                     \
    put(t, 16);                                                                                           \
  } while (0)
#define T8S(v, s) LOOP(16, int8_t, A8, B8, D8, s)
#define T8U(v, s) LOOP(16, uint8_t, A8, B8, D8, s)
#define T16S(v, s) LOOP(8, int16_t, A16, B16, D16, s)
#define T16U(v, s) LOOP(8, uint16_t, A16, B16, D16, s)
#define T32S(v, s) LOOP(4, int32_t, A32, B32, D32, s)
#define T32U(v, s) LOOP(4, uint32_t, A32, B32, D32, s)
#define TF(v, s)                                                                                          \
  do {                                                                                                    \
    float t[4];                                                                                           \
    for (int i = 0; i < 4; i++) { float a = fz(F1[i]), b = fz(F2[i]), d = fz(F3[i]); (void)a; (void)b; (void)d; t[i] = fz(s); } \
    putf(t, 4);                                                                                           \
  } while (0)
#define TH(v, s)                                                                                          \
  do {                                                                                                    \
    uint16_t t[8];                                                                                        \
    for (int i = 0; i < 8; i++) { double a = h2f(H1[i]), b = h2f(H2[i]), d = h2f(H3[i]); (void)a; (void)b; (void)d; t[i] = f2h(s); } \
    put(t, 16);                                                                                           \
  } while (0)
#define TFR(v, s)                                                                                         \
  do {                                                                                                    \
    float t[4];                                                                                           \
    for (int i = 0; i < 4; i++) t[i] = (s);                                                               \
    putf(t, 4);                                                                                           \
  } while (0)
#define TS(v, s) put1((int32_t)(s))
#define TSF(v, s) do { float t_ = (s); putf(&t_, 1); } while (0)
#define TS64(v, s) put64((int64_t)(s))
#endif

static void init(void) {
  for (int i = 0; i < 16; i++) { A8[i] = (int8_t)rnd(); B8[i] = (int8_t)rnd(); D8[i] = (int8_t)rnd(); S8[i] = (int8_t)((int)(rnd() % 23) - 11); }
  for (int i = 0; i < 8; i++) { A16[i] = (int16_t)rnd(); B16[i] = (int16_t)rnd(); D16[i] = (int16_t)rnd(); S16[i] = (int16_t)((int)(rnd() % 39) - 19); }
  for (int i = 0; i < 4; i++) { A32[i] = (int32_t)rnd(); B32[i] = (int32_t)rnd(); D32[i] = (int32_t)rnd(); S32[i] = (int32_t)((int)(rnd() % 71) - 35); }
  A8[0] = -128; B8[0] = -128; A8[1] = 127; B8[1] = 127; A8[2] = -128; B8[2] = 1; A8[3] = 0; B8[3] = -1;
  A16[0] = -32768; B16[0] = -32768; A16[1] = 32767; B16[1] = -1;
  A32[0] = INT32_MIN; B32[0] = INT32_MIN; A32[1] = INT32_MAX; B32[1] = 2;
  S8[0] = 0; S8[1] = 7; S8[2] = 8; S8[3] = -8; S8[4] = -9; S16[0] = 16; S16[1] = -16; S32[0] = 32; S32[1] = -33;
  static const float f1[4] = { 1.5f, -2.25f, 3.0e-39f, 1.0e20f }, f2[4] = { 0.75f, 4.0f, -1.0f, -3.0e19f },
                     f3[4] = { 0.1f, -1.0e-3f, 2.5f, 7.0f };
  for (int i = 0; i < 4; i++) { F1[i] = f1[i]; F2[i] = f2[i]; F3[i] = f3[i]; }
  F1[0] = (float)(int32_t)rnd() / 65536.0f; F2[1] = (float)(int32_t)rnd() / 1.0e6f; F3[3] = (float)(int32_t)rnd() * 1e-12f;
  static const uint16_t h1[8] = { 0x3c00, 0xc000, 0x3555, 0x7bff, 0x0001, 0x4248, 0xb800, 0x5640 },
                        h2[8] = { 0x3800, 0x4400, 0xc155, 0x3c01, 0x3c00, 0x2e66, 0x3e00, 0xd000 },
                        h3[8] = { 0x0000, 0x3c00, 0x8001, 0x4000, 0x3555, 0xc248, 0x1400, 0x6000 };
  for (int i = 0; i < 8; i++) { H1[i] = h1[i]; H2[i] = h2[i]; H3[i] = h3[i]; }
  for (int i = 0; i < 64; i++) MEM[i] = (int32_t)rnd();
}

static void t_int8(void) {
#ifdef VEC
  int8x16_t va = vld1q_s8(A8), vb = vld1q_s8(B8), vd = vld1q_s8(D8), vs = vld1q_s8(S8);
  uint8x16_t ua = vreinterpretq_u8_s8(va), ub = vreinterpretq_u8_s8(vb), ud = vreinterpretq_u8_s8(vd);
#endif
  T8S(vaddq_s8(va, vb), a + b);
  T8S(vsubq_s8(va, vb), a - b);
  T8S(vmulq_s8(va, vb), a * b);
  T8S(vhaddq_s8(va, vb), (a + b) >> 1);
  T8U(vhaddq_u8(ua, ub), ((uint8_t)a + (uint8_t)b) >> 1);
  T8S(vhsubq_s8(va, vb), (a - b) >> 1);
  T8S(vrhaddq_s8(va, vb), (a + b + 1) >> 1);
  T8U(vrhaddq_u8(ua, ub), ((uint8_t)a + (uint8_t)b + 1) >> 1);
  T8S(vqaddq_s8(va, vb), sats(a + b, 8));
  T8U(vqaddq_u8(ua, ub), satu((uint8_t)a + (uint8_t)b, 8));
  T8S(vqsubq_s8(va, vb), sats(a - b, 8));
  T8U(vqsubq_u8(ua, ub), satu((int64_t)(uint8_t)a - (uint8_t)b, 8));
  T8S(vabdq_s8(va, vb), a > b ? a - b : b - a);
  T8U(vabdq_u8(ua, ub), (uint8_t)a > (uint8_t)b ? (uint8_t)a - (uint8_t)b : (uint8_t)b - (uint8_t)a);
  T8S(vmaxq_s8(va, vb), a > b ? a : b);
  T8U(vminq_u8(ua, ub), (uint8_t)a < (uint8_t)b ? (uint8_t)a : (uint8_t)b);
  T8S(vmulhq_s8(va, vb), (a * b) >> 8);
  T8U(vmulhq_u8(ua, ub), ((uint8_t)a * (uint8_t)b) >> 8);
  T8S(vrmulhq_s8(va, vb), (a * b + 128) >> 8);
  T8S(vqdmulhq_s8(va, vb), sats((2 * a * b) >> 8, 8));
  T8S(vqrdmulhq_s8(va, vb), sats((2 * a * b + 128) >> 8, 8));
  T8S(vandq_s8(va, vb), a & b);
  T8S(vorrq_s8(va, vb), a | b);
  T8S(veorq_s8(va, vb), a ^ b);
  T8S(vbicq_s8(va, vb), a & ~b);
  T8S(vornq_s8(va, vb), a | ~b);
  T8S(vmvnq_s8(va), ~a);
  T8S(vaddq_n_s8(va, -77), a - 77);
  T8S(vqsubq_n_s8(va, 100), sats(a - 100, 8));
  T8S(vmulq_n_s8(va, 9), a * 9);
  T8S(vqrdmulhq_n_s8(va, -100), sats((2 * a * -100 + 128) >> 8, 8));
  T8S(vabsq_s8(va), a < 0 ? -a : a);
  T8S(vnegq_s8(va), -a);
  T8S(vqabsq_s8(va), sats(a < 0 ? -a : a, 8));
  T8S(vqnegq_s8(va), sats(-a, 8));
  T8S(vclzq_s8(va), clz_n((uint8_t)a, 8));
  T8S(vclsq_s8(va), cls_n((int32_t)a, 8));
  T8S(vshrq_n_s8(va, 3), a >> 3);
  T8U(vshrq_n_u8(ua, 8), 0);
  T8S(vshlq_n_s8(va, 5), a << 5);
  T8S(vrshrq_n_s8(va, 2), (a + 2) >> 2);
  T8S(vqshlq_n_s8(va, 2), sats(a * 4, 8));
  T8U(vqshluq_n_s8(va, 1), satu(A8[i] * 2, 8)); /* signed input: use A8, not the unsigned lane */
  T8S(vsliq_n_s8(vd, va, 3), ((a << 3) & 0xf8) | (d & 7));
  T8S(vsriq_n_s8(vd, va, 3), (((uint8_t)a >> 3) & 0x1f) | (d & 0xe0));
  T8S(vshlq_s8(va, vs), shl_ref(a, S8[i], 8, 1, 0, 0));
  T8U(vshlq_u8(ua, vs), shl_ref((uint8_t)a, S8[i], 8, 0, 0, 0));
  T8S(vrshlq_s8(va, vs), shl_ref(a, S8[i], 8, 1, 1, 0));
  T8S(vqshlq_s8(va, vs), shl_ref(a, S8[i], 8, 1, 0, 1));
  T8U(vqrshlq_u8(ua, vs), shl_ref((uint8_t)a, S8[i], 8, 0, 1, 1));
  T8S(vshlq_r_s8(va, -3), a >> 3);
  T8S(vqrshlq_n_s8(va, 2), sats(a * 4, 8));
  T8S(vrev16q_s8(va), A8[i ^ 1]);
  T8S(vrev32q_s8(va), A8[i ^ 3]);
  T8S(vrev64q_s8(va), A8[i ^ 7]);
  T8U(vmaxaq_s8(ud, va), d > abs8(A8[i]) ? d : abs8(A8[i]));
  T8U(vminaq_s8(ud, va), d < abs8(A8[i]) ? d : abs8(A8[i]));
  T8S(vcaddq_rot90_s8(va, vb), (i & 1) ? a + B8[i - 1] : a - B8[i + 1]);
  T8S(vcaddq_rot270_s8(va, vb), (i & 1) ? a - B8[i - 1] : a + B8[i + 1]);
  T8S(vhcaddq_rot90_s8(va, vb), (i & 1) ? (a + B8[i - 1]) >> 1 : (a - B8[i + 1]) >> 1);
  T8S(vmlaq_n_s8(vd, va, 13), d + a * 13);
  T8S(vmlasq_n_s8(va, vb, 13), a * b + 13);
  T8S(vqdmlahq_n_s8(vd, va, -77), sats((2 * a * -77 + (d << 8)) >> 8, 8));
  T8S(vqrdmlahq_n_s8(vd, va, 91), sats((2 * a * 91 + (d << 8) + 128) >> 8, 8));
  T8S(vqdmlashq_n_s8(va, vb, 33), sats((2 * a * b + (33 << 8)) >> 8, 8));
  T8S(vqdmladhq_s8(vd, va, vb), (i & 1) ? d : sats((2 * (a * b + (int64_t)A8[i + 1] * B8[i + 1])) >> 8, 8));
  T8S(vqdmladhxq_s8(vd, va, vb), (i & 1) ? sats((2 * (a * B8[i - 1] + (int64_t)A8[i - 1] * b)) >> 8, 8) : d);
  T8S(vqrdmlsdhq_s8(vd, va, vb), (i & 1) ? d : sats((2 * (a * b - (int64_t)A8[i + 1] * B8[i + 1]) + 128) >> 8, 8));
  T8U(vbrsrq_n_u8(ua, 5), ({ uint32_t x = (uint8_t)a, r = 0; for (int k = 0; k < 5; k++) r |= ((x >> k) & 1) << (4 - k); r; }));
  /* across-vector reductions */
  TS(vaddvq_s8(va), ({ int64_t s = 0; for (int i = 0; i < 16; i++) s += A8[i]; s; }));
  TS(vaddvaq_u8(1000, ua), ({ int64_t s = 1000; for (int i = 0; i < 16; i++) s += (uint8_t)A8[i]; s; }));
  TS(vmaxvq_s8(-100, va), ({ int64_t s = -100; for (int i = 0; i < 16; i++) if (A8[i] > s) s = A8[i]; s; }));
  TS(vminvq_u8(200, ua), ({ int64_t s = 200; for (int i = 0; i < 16; i++) if ((uint8_t)A8[i] < s) s = (uint8_t)A8[i]; s; }));
  TS(vmaxavq_s8(5, va), ({ int64_t s = 5; for (int i = 0; i < 16; i++) { int64_t x = A8[i] < 0 ? -A8[i] : A8[i]; if (x > s) s = x; } s; }));
  TS(vabavq_s8(7, va, vb), ({ int64_t s = 7; for (int i = 0; i < 16; i++) s += A8[i] > B8[i] ? A8[i] - B8[i] : B8[i] - A8[i]; s; }));
  TS(vmladavq_s8(va, vb), ({ int64_t s = 0; for (int i = 0; i < 16; i++) s += A8[i] * B8[i]; s; }));
  TS(vmladavxq_s8(va, vb), ({ int64_t s = 0; for (int i = 0; i < 16; i++) s += A8[i ^ 1] * B8[i]; s; }));
  TS(vmlsdavq_s8(va, vb), ({ int64_t s = 0; for (int i = 0; i < 16; i++) s += (i & 1 ? -1 : 1) * A8[i] * B8[i]; s; }));
  TS(vmlsdavxq_s8(va, vb), ({ int64_t s = 0; for (int i = 0; i < 16; i++) s += (i & 1 ? -1 : 1) * A8[i ^ 1] * B8[i]; s; }));
  TS(vmladavaq_u8(123456, ua, ub), ({ int64_t s = 123456; for (int i = 0; i < 16; i++) s += (uint8_t)A8[i] * (uint8_t)B8[i]; s; }));
}

static void t_int16(void) {
#ifdef VEC
  int16x8_t va = vld1q_s16(A16), vb = vld1q_s16(B16), vd = vld1q_s16(D16), vs = vld1q_s16(S16);
  uint16x8_t ua = vreinterpretq_u16_s16(va), ub = vreinterpretq_u16_s16(vb);
  int8x16_t va8 = vld1q_s8(A8), vd8 = vld1q_s8(D8);
  uint8x16_t ua8 = vreinterpretq_u8_s8(va8), ub8 = vreinterpretq_u8_s8(vld1q_s8(B8)), ud8 = vreinterpretq_u8_s8(vd8);
#endif
  T16S(vaddq_s16(va, vb), a + b);
  T16S(vmulq_s16(va, vb), a * b);
  T16S(vqaddq_s16(va, vb), sats(a + b, 16));
  T16U(vqsubq_u16(ua, ub), satu((int64_t)(uint16_t)a - (uint16_t)b, 16));
  T16S(vqdmulhq_s16(va, vb), sats((2 * a * b) >> 16, 16));
  T16S(vqrdmulhq_s16(va, vb), sats((2 * a * b + 32768) >> 16, 16));
  T16S(vrmulhq_s16(va, vb), (a * b + 32768) >> 16);
  T16S(vclsq_s16(va), cls_n((int32_t)a, 16));
  T16S(vshlq_s16(va, vs), shl_ref(a, S16[i], 16, 1, 0, 0));
  T16S(vqrshlq_s16(va, vs), shl_ref(a, S16[i], 16, 1, 1, 1));
  T16U(vrshlq_u16(ua, vs), shl_ref((uint16_t)a, S16[i], 16, 0, 1, 0));
  T16S(vrev32q_s16(va), A16[i ^ 1]);
  T16S(vrev64q_s16(va), A16[i ^ 3]);
  T16S(vmovlbq_s8(va8), A8[2 * i]);
  T16U(vmovltq_u8(ua8), (uint8_t)A8[2 * i + 1]);
  T16S(vshllbq_n_s8(va8, 3), A8[2 * i] * 8);
  T16S(vshlltq_n_s8(va8, 8), A8[2 * i + 1] * 256);
  T16S(vmullbq_int_s8(va8, vld1q_s8(B8)), A8[2 * i] * B8[2 * i]);
  T16U(vmulltq_int_u8(ua8, ub8), (uint8_t)A8[2 * i + 1] * (uint8_t)B8[2 * i + 1]);
  T16U(vmullbq_poly_p8(ua8, ub8), pmul8((uint8_t)A8[2 * i], (uint8_t)B8[2 * i]));
  T16S(vqdmladhq_s16(vd, va, vb), (i & 1) ? d : sats((2 * (a * b + (int64_t)A16[i + 1] * B16[i + 1])) >> 16, 16));
  T16S(vqdmlsdhxq_s16(vd, va, vb), (i & 1) ? sats((2 * (a * B16[i - 1] - (int64_t)A16[i - 1] * b)) >> 16, 16) : d);
  T16S(vhcaddq_rot270_s16(va, vb), (i & 1) ? (a - B16[i - 1]) >> 1 : (a + B16[i + 1]) >> 1);
  /* narrowing into 8-bit lanes (bottom = even lanes, top = odd lanes) */
#ifdef VEC
  T8S(vmovnbq_s16(vd8, va), 0);
  T8S(vmovntq_s16(vd8, va), 0);
  T8S(vqmovnbq_s16(vd8, va), 0);
  T8U(vqmovuntq_s16(ud8, va), 0);
  T8S(vshrnbq_n_s16(vd8, va, 5), 0);
  T8S(vrshrntq_n_s16(vd8, va, 7), 0);
  T8S(vqshrnbq_n_s16(vd8, va, 4), 0);
  T8S(vqrshrntq_n_s16(vd8, va, 3), 0);
  T8U(vqshrunbq_n_s16(ud8, va, 6), 0);
#else
  {
    int8_t t[16];
#define NARROW(BOT, EXPR) do { for (int i = 0; i < 16; i++) { int64_t a = A16[i >> 1]; t[i] = ((i & 1) == !(BOT)) ? (int8_t)(EXPR) : D8[i]; } put(t, 16); } while (0)
    NARROW(1, a);
    NARROW(0, a);
    NARROW(1, sats(a, 8));
    NARROW(0, satu(a, 8));
    NARROW(1, a >> 5);
    NARROW(0, (a + 64) >> 7);
    NARROW(1, sats(a >> 4, 8));
    NARROW(0, sats((a + 4) >> 3, 8));
    NARROW(1, satu(a >> 6, 8));
  }
#endif
  TS64(vmlaldavq_s16(va, vb), ({ int64_t s = 0; for (int i = 0; i < 8; i++) s += (int64_t)A16[i] * B16[i]; s; }));
  TS64(vmlsldavxq_s16(va, vb), ({ int64_t s = 0; for (int i = 0; i < 8; i++) s += (i & 1 ? -1 : 1) * (int64_t)A16[i ^ 1] * B16[i]; s; }));
  TS64(vmlaldavaq_u16(-5LL, ua, ub), ({ uint64_t s = (uint64_t)-5LL; for (int i = 0; i < 8; i++) s += (uint64_t)(uint16_t)A16[i] * (uint16_t)B16[i]; (int64_t)s; }));
  TS(vmaxavq_s16(3, va), ({ int64_t s = 3; for (int i = 0; i < 8; i++) { int64_t x = A16[i] < 0 ? -A16[i] : A16[i]; if (x > s) s = x; } s; }));
}

static void t_int32(void) {
#ifdef VEC
  int32x4_t va = vld1q_s32(A32), vb = vld1q_s32(B32), vd = vld1q_s32(D32), vs = vld1q_s32(S32);
  uint32x4_t ua = vreinterpretq_u32_s32(va), ub = vreinterpretq_u32_s32(vb);
  int16x8_t va16 = vld1q_s16(A16), vb16 = vld1q_s16(B16);
#endif
  T32S(vaddq_s32(va, vb), a + b);
  T32S(vmulq_s32(va, vb), a * b);
  T32S(vhaddq_s32(va, vb), (a + b) >> 1);
  T32U(vhsubq_u32(ua, ub), ((int64_t)(uint32_t)a - (uint32_t)b) >> 1);
  T32S(vqaddq_s32(va, vb), sats(a + b, 32));
  T32S(vqdmulhq_s32(va, vb), sats((int64_t)(((__int128)2 * a * b) >> 32), 32));
  T32S(vqrdmulhq_s32(va, vb), sats((int64_t)(((__int128)2 * a * b + (1LL << 31)) >> 32), 32));
  T32S(vmulhq_s32(va, vb), (a * b) >> 32);
  T32U(vmulhq_u32(ua, ub), ((uint64_t)(uint32_t)a * (uint32_t)b) >> 32);
  T32S(vabdq_s32(va, vb), a > b ? a - b : b - a);
  T32S(vclzq_s32(va), clz_n((uint32_t)a, 32));
  T32S(vshlq_s32(va, vs), shl_ref(a, S32[i], 32, 1, 0, 0));
  T32S(vqrshlq_s32(va, vs), shl_ref(a, S32[i], 32, 1, 1, 1));
  T32U(vqshlq_u32(ua, vs), shl_ref((uint32_t)a, S32[i], 32, 0, 0, 1));
  T32S(vrshrq_n_s32(va, 31), (a + (1LL << 30)) >> 31);
  T32S(vqshlq_n_s32(va, 3), sats(a * 8, 32));
  T32S(vrev64q_s32(va), A32[i ^ 1]);
  T32S(vmovlbq_s16(va16), A16[2 * i]);
  T32S(vqdmullbq_s16(va16, vb16), sats(2 * (int64_t)A16[2 * i] * B16[2 * i], 32));
  T32S(vqdmulltq_n_s16(va16, -32768), sats(2 * (int64_t)A16[2 * i + 1] * -32768, 32));
  T32S(vcaddq_rot90_s32(va, vb), (i & 1) ? a + B32[i - 1] : a - B32[i + 1]);
  T32S(vqdmlahq_n_s32(vd, va, 0x40000001), sats((int64_t)(((__int128)2 * a * 0x40000001 + ((__int128)d << 32)) >> 32), 32));
  T32S(vqrdmladhxq_s32(vd, va, vb),
       (i & 1) ? sats((int64_t)(((__int128)2 * ((__int128)a * B32[i - 1] + (__int128)A32[i - 1] * b) + (1LL << 31)) >> 32), 32) : d);
  TS64(vaddlvq_s32(va), ({ int64_t s = 0; for (int i = 0; i < 4; i++) s += A32[i]; s; }));
  TS64(vaddlvaq_u32(1ULL << 40, ua), ({ uint64_t s = 1ULL << 40; for (int i = 0; i < 4; i++) s += (uint32_t)A32[i]; (int64_t)s; }));
  TS64(vmlaldavq_s32(va, vb), ({ int64_t s = 0; for (int i = 0; i < 4; i++) s += (int64_t)A32[i] * B32[i]; s; }));
  TS64(vrmlaldavhq_s32(va, vb), ({ int64_t s = 0; for (int i = 0; i < 4; i++) s += (int64_t)((((__int128)A32[i] * B32[i]) + 128) >> 8); s; }));
  TS64(vrmlsldavhxq_s32(va, vb), ({ int64_t s = 0; for (int i = 0; i < 4; i++) s += (int64_t)((((i & 1 ? -1 : 1) * (__int128)A32[i ^ 1] * B32[i]) + 128) >> 8); s; }));
  TS64(vrmlaldavhaq_s32(-12345678901LL, va, vb),
       ({ int64_t s = -12345678901LL; for (int i = 0; i < 4; i++) s += (int64_t)((((__int128)A32[i] * B32[i]) + 128) >> 8); s; }));
  TS(vmaxvq_s32(INT32_MIN, va), ({ int64_t s = INT32_MIN; for (int i = 0; i < 4; i++) if (A32[i] > s) s = A32[i]; s; }));
  TS(vminavq_s32(0xffffffffu, va), ({ uint64_t s = 0xffffffffu; for (int i = 0; i < 4; i++) { uint64_t x = A32[i] < 0 ? -(int64_t)A32[i] : A32[i]; x &= 0xffffffffu; if (x < s) s = x; } (int64_t)s; }));
  /* carry chains and whole-vector shifts */
  {
#ifdef VEC
    unsigned c1, c2 = 1, c3;
    T32S(vadciq_s32(va, vb, &c1), 0);
    T32S(vadcq_s32(va, vb, &c2), 0);
    T32S(vsbciq_s32(va, vb, &c3), 0);
    put1((int32_t)c1); put1((int32_t)c2); put1((int32_t)c3);
    uint32_t sc = 0xdeadbeef;
    T32S(vshlcq_s32(va, &sc, 7), 0);
    put1((int32_t)sc);
#else
    uint32_t t[4];
    uint64_t c = 0;
    for (int i = 0; i < 4; i++) { uint64_t s = (uint64_t)(uint32_t)A32[i] + (uint32_t)B32[i] + c; t[i] = (uint32_t)s; c = s >> 32; }
    put(t, 16);
    uint32_t c1 = (uint32_t)c;
    c = 1;
    for (int i = 0; i < 4; i++) { uint64_t s = (uint64_t)(uint32_t)A32[i] + (uint32_t)B32[i] + c; t[i] = (uint32_t)s; c = s >> 32; }
    put(t, 16);
    uint32_t c2 = (uint32_t)c;
    c = 1;
    for (int i = 0; i < 4; i++) { uint64_t s = (uint64_t)(uint32_t)A32[i] + (uint32_t)~B32[i] + c; t[i] = (uint32_t)s; c = s >> 32; }
    put(t, 16);
    put1((int32_t)c1); put1((int32_t)c2); put1((int32_t)c);
    uint32_t rdm = 0xdeadbeef;
    for (int i = 0; i < 4; i++) { uint32_t x = (uint32_t)A32[i]; t[i] = (x << 7) | (rdm & 0x7f); rdm = x >> 25; }
    put(t, 16);
    put1((int32_t)rdm);
#endif
  }
  /* incrementing / decrementing / wrapping duplicates */
#ifdef VEC
  {
    uint32_t st = 250;
    T8U(vidupq_n_u8(250, 2), 0);
    T16U(vddupq_n_u16(5, 4), 0);
    T32U(viwdupq_n_u32(4, 12, 2), 0);
    T8U(vdwdupq_n_u8(2, 6, 1), 0);
    T16U(vidupq_wb_u16(&st, 8), 0);
    put1((int32_t)st);
  }
#else
  {
    uint8_t t8[16]; uint16_t t16[8]; uint32_t t32[4];
    uint32_t o = 250;
    for (int i = 0; i < 16; i++) { t8[i] = (uint8_t)o; o += 2; }
    put(t8, 16);
    o = 5;
    for (int i = 0; i < 8; i++) { t16[i] = (uint16_t)o; o -= 4; }
    put(t16, 16);
    o = 4;
    for (int i = 0; i < 4; i++) { t32[i] = o; o += 2; if (o == 12) o = 0; }
    put(t32, 16);
    o = 2;
    for (int i = 0; i < 16; i++) { t8[i] = (uint8_t)o; if (o == 0) o = 6; o -= 1; }
    put(t8, 16);
    o = 250;
    for (int i = 0; i < 8; i++) { t16[i] = (uint16_t)o; o += 8; }
    put(t16, 16);
    put1((int32_t)o);
  }
#endif
}

/* compares, predicates, predicated operations */
static void t_pred(void) {
#ifdef VEC
  int8x16_t va = vld1q_s8(A8), vb = vld1q_s8(B8), vd = vld1q_s8(D8);
  int16x8_t va16 = vld1q_s16(A16), vb16 = vld1q_s16(B16), vd16 = vld1q_s16(D16);
  int32x4_t va32 = vld1q_s32(A32), vb32 = vld1q_s32(B32);
  uint32x4_t ua32 = vreinterpretq_u32_s32(va32), ub32 = vreinterpretq_u32_s32(vb32);
  float32x4_t fa = vld1q_f32(F1), fb = vld1q_f32(F2);
  mve_pred16_t p8 = vcmpgtq_s8(va, vb), p16 = vcmpleq_s16(va16, vb16), p32 = vcmphiq_u32(ua32, ub32);
  put1(p8); put1(p16); put1(p32);
  put1(vcmpeqq_n_s8(va, -128)); put1(vcmpgeq_n_s16(va16, 0)); put1(vcmpcsq_n_u32(ua32, 0x80000000u));
  put1(vcmpltq_f32(fa, fb)); put1(vcmpneq_n_f32(fa, 4.0f));
  put1(vctp8q(5)); put1(vctp16q(3)); put1(vctp32q(9)); put1(vpnot(p8));
  T8S(vpselq_s8(va, vb, 0x5a3c), 0);
  T8S(vaddq_m_s8(vd, va, vb, p8), 0);
  volatile mve_pred16_t bytewise = 0x5a5a; /* a constant would be rounded to whole lanes by GCC */
  T16S(vmulq_m_s16(vd16, va16, vb16, bytewise), 0);
  T8S(vldrbq_z_s8(A8, vctp8q(11)), 0);
  {
    int16_t t[8];
    memcpy(t, D16, 16);
    vstrhq_p_s16(t, va16, p16);
    put(t, 16);
  }
  TS(vaddvq_p_s8(va, p8), 0);
  TS(vmaxvq_p_s16(-5, va16, vctp16q(5)), 0);
#else
  uint32_t p8 = 0, p16 = 0, p32 = 0, q;
  for (int i = 0; i < 16; i++) if (A8[i] > B8[i]) p8 |= 1u << i;
  for (int i = 0; i < 8; i++) if (A16[i] <= B16[i]) p16 |= 3u << (2 * i);
  for (int i = 0; i < 4; i++) if ((uint32_t)A32[i] > (uint32_t)B32[i]) p32 |= 15u << (4 * i);
  put1(p8); put1(p16); put1(p32);
  q = 0; for (int i = 0; i < 16; i++) if (A8[i] == -128) q |= 1u << i;
  put1(q);
  q = 0; for (int i = 0; i < 8; i++) if (A16[i] >= 0) q |= 3u << (2 * i);
  put1(q);
  q = 0; for (int i = 0; i < 4; i++) if ((uint32_t)A32[i] >= 0x80000000u) q |= 15u << (4 * i);
  put1(q);
  q = 0; for (int i = 0; i < 4; i++) { float a = fz(F1[i]), b = fz(F2[i]); if (!(a >= b)) q |= 15u << (4 * i); }
  put1(q);
  q = 0; for (int i = 0; i < 4; i++) if (fz(F1[i]) != 4.0f) q |= 15u << (4 * i);
  put1(q);
  put1(0x1f); put1(0x3f); put1(0xffff); put1(~p8 & 0xffff);
  int8_t t8[16]; int16_t t16[8];
  for (int i = 0; i < 16; i++) t8[i] = ((0x5a3c >> i) & 1) ? A8[i] : B8[i];
  put(t8, 16);
  for (int i = 0; i < 16; i++) t8[i] = ((p8 >> i) & 1) ? (int8_t)(A8[i] + B8[i]) : D8[i];
  put(t8, 16);
  for (int i = 0; i < 8; i++) {
    uint16_t r = (uint16_t)(A16[i] * B16[i]), o = (uint16_t)D16[i];
    uint16_t m = (uint16_t)((((0x5a5a >> (2 * i)) & 1) ? 0x00ff : 0) | (((0x5a5a >> (2 * i + 1)) & 1) ? 0xff00 : 0));
    t16[i] = (int16_t)((r & m) | (o & ~m));
  }
  put(t16, 16);
  for (int i = 0; i < 16; i++) t8[i] = i < 11 ? A8[i] : 0;
  put(t8, 16);
  for (int i = 0; i < 8; i++) t16[i] = ((p16 >> (2 * i)) & 1) ? A16[i] : D16[i];
  put(t16, 16);
  { int64_t s = 0; for (int i = 0; i < 16; i++) if ((p8 >> i) & 1) s += A8[i]; put1((int32_t)s); }
  { int64_t s = -5; for (int i = 0; i < 5; i++) if (A16[i] > s) s = A16[i]; put1((int32_t)s); }
#endif
}

/* contiguous, gather/scatter and interleaving memory accesses */
static void t_mem(void) {
#ifdef VEC
  uint32x4_t off = { 12, 0, 40, 4 };
  uint16x8_t off16 = { 3, 0, 7, 1, 2, 9, 4, 5 };
  uint8x16_t off8 = { 0, 5, 17, 3, 60, 2, 1, 33, 8, 9, 10, 11, 63, 13, 14, 15 };
  T32S(vldrwq_gather_offset_s32(MEM, off), 0);
  T32S(vldrwq_gather_shifted_offset_s32(MEM, off), 0);
  T16S(vldrhq_gather_shifted_offset_s16((const int16_t *)MEM, off16), 0);
  T32U(vldrhq_gather_offset_u32((const uint16_t *)MEM, off), 0);
  T8S(vldrbq_gather_offset_s8((const int8_t *)MEM, off8), 0);
  T16S(vldrbq_gather_offset_s16((const int8_t *)MEM, off16), 0);
  {
    uint32x4_t base = vaddq_n_u32(vmulq_n_u32(off, 1), (uint32_t)(uintptr_t)MEM);
    T32S(vldrwq_gather_base_s32(base, 8), 0);
    T32S(vldrwq_gather_base_wb_s32(&base, 16), 0);
    T32U(vsubq_n_u32(base, (uint32_t)(uintptr_t)MEM), 0); /* written-back base, relative to MEM */
    uint64x2_t o64 = { 8, 0 };
    T32S(vreinterpretq_s32_s64(vldrdq_gather_offset_s64((const int64_t *)MEM, o64)), 0);
  }
  {
    int32_t t[16] = { 0 };
    const uint32x4_t so = { 3, 9, 0, 14 };
    const uint8x16_t rev = { 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0 };
    vstrwq_scatter_shifted_offset_s32(t, so, vld1q_s32(A32));
    vstrbq_scatter_offset_s8((int8_t *)t + 16, rev, vld1q_s8(A8));
    put(t, 64);
  }
  {
    int8x16x2_t v2 = vld2q_s8((const int8_t *)MEM);
    T8S(v2.val[0], 0);
    T8S(v2.val[1], 0);
    int16x8x4_t v4 = vld4q_s16((const int16_t *)MEM);
    T16S(v4.val[0], 0);
    T16S(v4.val[3], 0);
    int32x4x4_t w4 = vld4q_s32(MEM);
    T32S(w4.val[1], 0);
    int32_t t[16];
    int32x4x2_t s2 = { { vld1q_s32(A32), vld1q_s32(B32) } };
    vst2q_s32(t, s2);
    put(t, 32);
    int8_t t8[64];
    int8x16x4_t s4 = { { vld1q_s8(A8), vld1q_s8(B8), vld1q_s8(D8), vld1q_s8(S8) } };
    vst4q_s8(t8, s4);
    put(t8, 64);
  }
  {
    /* VLD2/VLD4/VST2/VST4 wymagają tylko wyrównania elementu (DDI0553B.z B7.6, pseudokod VLD2/VLD4) */
    const int8_t *m8 = (const int8_t *)MEM + 1;
    const int16_t *m16 = (const int16_t *)MEM + 1;
    int8x16x2_t a2 = vld2q_s8(m8);
    T8S(a2.val[0], 0);
    T8S(a2.val[1], 0);
    uint16x8x2_t h2 = vld2q_u16((const uint16_t *)m16);
    T16U(h2.val[0], 0);
    T16U(h2.val[1], 0);
    int16x8x4_t h4 = vld4q_s16(m16);
    for (int k = 0; k < 4; k++) T16S(h4.val[k], 0);
    int32x4x4_t w4 = vld4q_s32(MEM + 1);
    T32S(w4.val[0], 0);
    T32S(w4.val[2], 0);
    int8x16x2_t s2 = { { vld1q_s8(A8), vld1q_s8(B8) } };
    vst2q_s8(W8 + 1, s2);
    put(W8, 36);
    int16x8x4_t s4 = { { vld1q_s16(A16), vld1q_s16(B16), vld1q_s16(D16), vld1q_s16(S16) } };
    vst4q_s16(W16 + 1, s4);
    put(W16, 68);
  }
#else
  static const uint32_t off[4] = { 12, 0, 40, 4 };
  static const uint16_t off16[8] = { 3, 0, 7, 1, 2, 9, 4, 5 };
  static const uint8_t off8[16] = { 0, 5, 17, 3, 60, 2, 1, 33, 8, 9, 10, 11, 63, 13, 14, 15 };
  const uint8_t *mb = (const uint8_t *)MEM;
  int32_t t32[4]; int16_t t16[8]; int8_t t8[16]; uint32_t u32[4];
  for (int i = 0; i < 4; i++) memcpy(&t32[i], mb + off[i], 4);
  put(t32, 16);
  for (int i = 0; i < 4; i++) t32[i] = MEM[off[i]];
  put(t32, 16);
  for (int i = 0; i < 8; i++) memcpy(&t16[i], mb + 2 * off16[i], 2);
  put(t16, 16);
  for (int i = 0; i < 4; i++) { uint16_t h; memcpy(&h, mb + off[i], 2); u32[i] = h; }
  put(u32, 16);
  for (int i = 0; i < 16; i++) t8[i] = (int8_t)mb[off8[i]];
  put(t8, 16);
  for (int i = 0; i < 8; i++) t16[i] = (int8_t)mb[off16[i]];
  put(t16, 16);
  for (int i = 0; i < 4; i++) memcpy(&t32[i], mb + off[i] + 8, 4);
  put(t32, 16);
  for (int i = 0; i < 4; i++) memcpy(&t32[i], mb + off[i] + 16, 4);
  put(t32, 16);
  for (int i = 0; i < 4; i++) put1((int32_t)(off[i] + 16));
  { int64_t t64[2]; memcpy(&t64[0], mb + 8, 8); memcpy(&t64[1], mb, 8); put(t64, 16); }
  {
    int32_t t[16] = { 0 };
    static const uint32_t so[4] = { 3, 9, 0, 14 };
    for (int i = 0; i < 4; i++) t[so[i]] = A32[i];
    for (int i = 0; i < 16; i++) ((int8_t *)t)[16 + 15 - i] = A8[i];
    put(t, 64);
  }
  {
    for (int i = 0; i < 16; i++) t8[i] = (int8_t)mb[2 * i];
    put(t8, 16);
    for (int i = 0; i < 16; i++) t8[i] = (int8_t)mb[2 * i + 1];
    put(t8, 16);
    const int16_t *mh = (const int16_t *)MEM;
    for (int i = 0; i < 8; i++) t16[i] = mh[4 * i];
    put(t16, 16);
    for (int i = 0; i < 8; i++) t16[i] = mh[4 * i + 3];
    put(t16, 16);
    for (int i = 0; i < 4; i++) t32[i] = MEM[4 * i + 1];
    put(t32, 16);
    int32_t t[8];
    for (int i = 0; i < 4; i++) { t[2 * i] = A32[i]; t[2 * i + 1] = B32[i]; }
    put(t, 32);
    int8_t s[64];
    for (int i = 0; i < 16; i++) { s[4 * i] = A8[i]; s[4 * i + 1] = B8[i]; s[4 * i + 2] = D8[i]; s[4 * i + 3] = S8[i]; }
    put(s, 64);
  }
  {
    const int8_t *m8 = (const int8_t *)MEM + 1;
    const int16_t *m16 = (const int16_t *)MEM + 1;
    for (int k = 0; k < 2; k++) {
      for (int i = 0; i < 16; i++) t8[i] = m8[2 * i + k];
      put(t8, 16);
    }
    for (int k = 0; k < 2; k++) {
      for (int i = 0; i < 8; i++) t16[i] = m16[2 * i + k];
      put(t16, 16);
    }
    for (int k = 0; k < 4; k++) {
      for (int i = 0; i < 8; i++) t16[i] = m16[4 * i + k];
      put(t16, 16);
    }
    for (int k = 0; k < 4; k += 2) {
      for (int i = 0; i < 4; i++) t32[i] = MEM[1 + 4 * i + k];
      put(t32, 16);
    }
    for (int i = 0; i < 16; i++) { W8[1 + 2 * i] = A8[i]; W8[2 + 2 * i] = B8[i]; }
    put(W8, 36);
    for (int i = 0; i < 8; i++) {
      W16[1 + 4 * i] = A16[i]; W16[2 + 4 * i] = B16[i]; W16[3 + 4 * i] = D16[i]; W16[4 + 4 * i] = S16[i];
    }
    put(W16, 68);
  }
#endif
}

/* floating point (single and half precision) */
static void t_float(void) {
#ifdef VEC
  float32x4_t fa = vld1q_f32(F1), fb = vld1q_f32(F2), fd = vld1q_f32(F3);
  float16x8_t ha = vld1q_f16((const float16_t *)H1), hb = vld1q_f16((const float16_t *)H2),
              hd = vld1q_f16((const float16_t *)H3);
  int32x4_t ia = vld1q_s32(A32);
#endif
  TF(vaddq_f32(fa, fb), a + b);
  TF(vsubq_f32(fa, fb), a - b);
  TF(vmulq_f32(fa, fb), a * b);
  TF(vfmaq_f32(fd, fa, fb), fmaf(a, b, d));
  TF(vfmsq_f32(fd, fa, fb), fmaf(-a, b, d));
  TF(vfmaq_n_f32(fd, fa, 3.0f), fmaf(a, 3.0f, d));
  TF(vfmasq_n_f32(fa, fb, 0.5f), fmaf(a, b, 0.5f));
  TFR(vabsq_f32(fa), fabsf(F1[i]));
  TFR(vnegq_f32(fa), -F1[i]);
  TF(vabdq_f32(fa, fb), fabsf(a - b));
  TF(vmaxnmq_f32(fa, fb), maxnm(a, b));
  TF(vminnmq_f32(fa, fb), minnm(a, b));
  TF(vmaxnmaq_f32(fa, fb), maxnm(fabsf(a), fabsf(b)));
  TF(vaddq_n_f32(fa, 0.125f), a + 0.125f);
  TF(vcmulq_f32(fa, fb), (i & 1) ? fz(F1[i - 1]) * b : a * b);
  TF(vcmulq_rot90_f32(fa, fb), (i & 1) ? fz(F1[i]) * fz(F2[i - 1]) : -(fz(F1[i + 1]) * fz(F2[i + 1])));
  TF(vcmulq_rot180_f32(fa, fb), (i & 1) ? -(fz(F1[i - 1]) * b) : -(a * b));
  TF(vcmulq_rot270_f32(fa, fb), (i & 1) ? -(fz(F1[i]) * fz(F2[i - 1])) : fz(F1[i + 1]) * fz(F2[i + 1]));
  TF(vcmlaq_f32(fd, fa, fb), (i & 1) ? fmaf(fz(F1[i - 1]), b, d) : fmaf(a, b, d));
  TF(vcmlaq_rot90_f32(fd, fa, fb), (i & 1) ? fmaf(fz(F1[i]), fz(F2[i - 1]), d) : fmaf(fz(F1[i + 1]), -fz(F2[i + 1]), d));
  TF(vcaddq_rot90_f32(fa, fb), (i & 1) ? a + fz(F2[i - 1]) : a - fz(F2[i + 1]));
  TF(vcvtq_f32_s32(ia), (float)A32[i]);
  TF(vcvtq_n_f32_s32(ia, 20), (float)((double)A32[i] / 1048576.0));
  T32S(vcvtq_s32_f32(fa), f2i(fz(F1[i]), 32, 1));
  T32U(vcvtq_u32_f32(fb), f2i(fz(F2[i]), 32, 0));
  T32S(vcvtq_n_s32_f32(fb, 8), f2i((double)fz(F2[i]) * 256.0, 32, 1));
  T32S(vcvtaq_s32_f32(fa), f2i(rhaway(fz(F1[i])), 32, 1));
  T32S(vcvtnq_s32_f32(fa), f2i(nearbyint(fz(F1[i])), 32, 1));
  T32S(vcvtpq_s32_f32(fb), f2i(ceil(fz(F2[i])), 32, 1));
  T32U(vcvtmq_u32_f32(fd), f2i(floor(fz(F3[i])), 32, 0));
  TF(vrndq_f32(fa), truncf(a));
  TF(vrndaq_f32(fb), (float)rhaway(b));
  TF(vrndnq_f32(fa), nearbyintf(a));
  TF(vrndpq_f32(fb), ceilf(b));
  TF(vrndmq_f32(fd), floorf(d));
  TSF(vmaxnmvq_f32(-1.0f, fa), maxnm(maxnm(maxnm(maxnm(-1.0f, fz(F1[0])), fz(F1[1])), fz(F1[2])), fz(F1[3])));
  TSF(vminnmavq_f32(100.0f, fb), minnm(minnm(minnm(minnm(100.0f, fabsf(fz(F2[0]))), fabsf(fz(F2[1]))), fabsf(fz(F2[2]))), fabsf(fz(F2[3]))));
  /* half precision */
  TH(vaddq_f16(ha, hb), a + b);
  TH(vmulq_f16(ha, hb), a * b);
  TH(vfmaq_f16(hd, ha, hb), a * b + d);
  TH(vsubq_f16(ha, hb), a - b);
  TH(vmaxnmq_f16(ha, hb), maxnm((float)a, (float)b));
  TH(vrndnq_f16(ha), nearbyint(a));
  TH(vcvtq_f16_s16(vld1q_s16(A16)), (double)A16[i]);
  T16S(vcvtq_s16_f16(hb), ({ double x = trunc(h2f(H2[i])); x > 32767 ? 32767 : x < -32768 ? -32768 : x; }));
#ifdef VEC
  TH(vcvtbq_f16_f32(hd, fa), 0);
  TH(vcvttq_f16_f32(hd, fb), 0);
  TF(vcvtbq_f32_f16(ha), 0);
  TF(vcvttq_f32_f16(hb), 0);
#else
  {
    uint16_t t[8];
    for (int i = 0; i < 8; i++) t[i] = (i & 1) ? H3[i] : f2h(fz(F1[i >> 1]));
    put(t, 16);
    for (int i = 0; i < 8; i++) t[i] = (i & 1) ? f2h(fz(F2[i >> 1])) : H3[i];
    put(t, 16);
    float f[4];
    for (int i = 0; i < 4; i++) f[i] = h2f(H1[2 * i]);
    putf(f, 4);
    for (int i = 0; i < 4; i++) f[i] = h2f(H2[2 * i + 1]);
    putf(f, 4);
  }
#endif
}

/* scalar long shifts and saturating shifts of Armv8.1-M */
static void t_scalar(void) {
  volatile int64_t x = (int64_t)(((uint64_t)(uint32_t)A32[2] << 32) | (uint32_t)B32[2]);
  /* shift amounts come from volatile variables: GCC's arm_mve.h defines lsll(v, s) as v << s, so a
   * negative constant would be folded as undefined C instead of executing LSLL */
  volatile int32_t y = A32[3], sh = 13, nsh = -7, nsh40 = -40;
  (void)sh;
  (void)nsh;
  (void)nsh40;
#ifdef VEC
  TS64(asrl(x, sh), 0);
  TS64(asrl(x, nsh), 0);
  TS64(lsll((uint64_t)x, sh), 0);
  TS64(lsll((uint64_t)x, nsh40), 0);
  TS64(sqrshrl(x, 5), 0);
  TS64(sqrshrl(x, -20), 0);
  TS64(sqrshrl_sat48(x, -3), 0);
  TS64(sqshll(x, 9), 0);
  TS64(srshrl(x, 17), 0);
  TS64(uqrshll((uint64_t)x, 3), 0);
  TS64(uqrshll_sat48((uint64_t)x & 0xffffffffffffULL, 2), 0);
  TS64(uqshll((uint64_t)x, 1), 0);
  TS64(urshrl((uint64_t)x, 31), 0);
  TS(sqrshr(y, sh), 0);
  TS(sqrshr(y, nsh), 0);
  TS(sqshl(y, 4), 0);
  TS(srshr(y, 6), 0);
  TS(uqrshl((uint32_t)y, 2), 0);
  TS(uqrshl((uint32_t)y, -9), 0);
  TS(uqshl((uint32_t)y, 3), 0);
  TS(urshr((uint32_t)y, 1), 0);
#else
  const __int128 X = x;
  const unsigned __int128 U = (uint64_t)x;
#define SSAT(v, b) ((v) > (((__int128)1 << ((b) - 1)) - 1) ? (((__int128)1 << ((b) - 1)) - 1) : (v) < -((__int128)1 << ((b) - 1)) ? -((__int128)1 << ((b) - 1)) : (v))
#define USAT(v, b) ((v) > (((unsigned __int128)1 << (b)) - 1) ? (((unsigned __int128)1 << (b)) - 1) : (v))
  TS64(0, X >> 13);
  TS64(0, (int64_t)((uint64_t)x << 7));
  TS64(0, (uint64_t)x << 13);
  TS64(0, (uint64_t)x >> 40);
  TS64(0, (int64_t)((X + 16) >> 5));
  TS64(0, (int64_t)SSAT(X * ((__int128)1 << 20), 64));
  TS64(0, (int64_t)SSAT(X * 8, 48));
  TS64(0, (int64_t)SSAT(X * 512, 64));
  TS64(0, (int64_t)((X + (1 << 16)) >> 17));
  TS64(0, (int64_t)(uint64_t)USAT(U * 8, 64));
  TS64(0, (int64_t)(uint64_t)USAT((U & 0xffffffffffffULL) * 4, 48));
  TS64(0, (int64_t)(uint64_t)USAT(U * 2, 64));
  TS64(0, (int64_t)((U + (1U << 30)) >> 31));
  TS(0, ((int64_t)y + (1 << 12)) >> 13);
  TS(0, sats((int64_t)y * 128, 32));
  TS(0, sats((int64_t)y * 16, 32));
  TS(0, ((int64_t)y + 32) >> 6);
  TS(0, satu((int64_t)(uint32_t)y * 4, 32));
  TS(0, ((uint64_t)(uint32_t)y + 256) >> 9);
  TS(0, satu((int64_t)(uint32_t)y * 8, 32));
  TS(0, ((uint64_t)(uint32_t)y + 1) >> 1);
#endif
}

/* tail-predicated loops (DLSTP/LETP) through the intrinsics */
static void t_loops(void) {
  static int16_t src[37], dst[37];
  for (int i = 0; i < 37; i++) { src[i] = (int16_t)(i * 1000 - 17000); dst[i] = 7; }
#ifdef VEC
  int32_t acc = 0;
  for (int n = 37, k = 0; n > 0; n -= 8, k += 8) {
    mve_pred16_t p = vctp16q((uint32_t)n);
    int16x8_t v = vldrhq_z_s16(src + k, p);
    acc = vmladavaq_p_s16(acc, v, v, p);
    vstrhq_p_s16(dst + k, vqaddq_m_s16(v, v, vdupq_n_s16(20000), p), p);
  }
  put1(acc);
#else
  int64_t acc = 0;
  for (int i = 0; i < 37; i++) { acc += src[i] * src[i]; dst[i] = (int16_t)sats(src[i] + 20000, 16); }
  put1((int32_t)acc);
#endif
  put(dst, 74);
}

int main(void) {
  init();
  t_int8();
  t_int16();
  t_int32();
  t_pred();
  t_mem();
  t_float();
  t_scalar();
  t_loops();
  CL_OUTPUT_I32("V", R, nr);
  return 0;
}
