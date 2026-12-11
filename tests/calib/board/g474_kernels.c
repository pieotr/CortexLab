/*
 * CortexLab — obciążenia fazy H programu NUCLEO-G474RE (g474.c): 8 kerneli w C i 4 funkcje CMSIS-DSP
 * (third_party/CMSIS-DSP, te same flagi co reszta programu: -O2, -mfpu=fpv4-sp-d16 -mfloat-abi=hard). g474.c mierzy
 * każdy kernel licznikiem DWT->CYCCNT (wywołanie przez wskaźnik, razem z narzutem wywołania) i zapisuje sumę
 * kontrolną wyniku. Ten sam ELF działa w emulatorze CortexLab (tests/calib/board_emu.js), więc raport porównuje cykle
 * zmierzone z przewidywanymi i sumy kontrolne (poprawność emulacji na prawdziwym krzemie).
 *
 * Dane wejściowe tworzy generator LCG (Numerical Recipes: a = 1664525, c = 1013904223) przed każdym pomiarem, więc
 * każdy przebieg liczy dokładnie to samo. Tylko float (single precision), bez double i bez biblioteki C.
 */
#include <stdint.h>
#include "arm_math.h"
#include "arm_const_structs.h"
#include "g474.h"

#define KN 128u   /* próbki: FIR, biquad */
#define KTAPS 16u /* współczynniki FIR */
#define KTAPS_MAX 24u /* cmsis_fir_f32_t24: arm_fir_f32 z 8 i 24 współczynnikami (obiegi pętli wewnętrznej) */
#define KDOT 256u /* długość iloczynu skalarnego */
#define KMAT 12u  /* macierz KMAT × KMAT */
#define KCRC 256u /* bajty CRC32 */
#define KCOPY 512u
#define KSORT 64u
#define KFFT 64u /* punkty CFFT (zespolone) */
#define KFIB 15u /* fib(15) = 610, 1973 wywołania */

#define K_NOINLINE __attribute__((noinline, used))

static uint32_t lcg_state;
static void lcg_seed(uint32_t s) { lcg_state = s; }
static uint32_t lcg(void)
{
  lcg_state = lcg_state * 1664525u + 1013904223u;
  return lcg_state;
}
/* liczba z przedziału [-1, 1): 24 bity, dokładnie reprezentowalna we float */
static float frand(void) { return (float)((int32_t)lcg() >> 8) * (1.0f / 8388608.0f); }
static q15_t qrand(void) { return (q15_t)(int16_t)(lcg() >> 16); }

/* ------------------------------------------------------------------ dane */
static q15_t k_qa[KDOT], k_qb[KDOT];
static int64_t k_dot_c;
static q63_t k_dot_cmsis;
static float32_t k_x[KN + KTAPS_MAX], k_y[KN], k_h[KTAPS_MAX];
static float32_t k_ma[KMAT * KMAT], k_mb[KMAT * KMAT], k_mc[KMAT * KMAT];
static uint8_t k_bytes[KCRC];
static uint32_t k_crc;
static volatile uint32_t k_fib_n;
static uint32_t k_fib;
static uint32_t k_src[KCOPY], k_dst[KCOPY];
static int32_t k_sort[KSORT];
static float32_t k_fft[2 * KFFT];
static float32_t k_fir_state[KTAPS_MAX + KN];
static arm_fir_instance_f32 k_fir;
/* 2 sekcje biquad: {b0, b1, b2, a1, a2}; CMSIS DF1: y = b0 x + b1 x1 + b2 x2 + a1 y1 + a2 y2 (znak a jak w CMSIS) */
static const float32_t k_bq_coef[10] = {0.2f, 0.4f, 0.2f, 0.3f, -0.1f, 0.25f, -0.5f, 0.25f, 0.5f, -0.25f};
static float32_t k_bq_state[4 * 2];
static float32_t k_bq_z[2 * 2]; /* DF2T w C: z1, z2 na sekcję */
static arm_biquad_casd_df1_inst_f32 k_bq;

/* ------------------------------------------------------------------ kernele w C */
static K_NOINLINE int64_t dot_q15_c(const int16_t *a, const int16_t *b, uint32_t n)
{
  int64_t s = 0;
  for (uint32_t i = 0; i < n; i++) s += (int32_t)a[i] * b[i];
  return s;
}
static void k_dot_q15_c(void) { k_dot_c = dot_q15_c(k_qa, k_qb, KDOT); }

static K_NOINLINE void fir_f32_c(const float *x, const float *h, float *y, uint32_t n, uint32_t taps)
{
  for (uint32_t i = 0; i < n; i++) {
    float acc = 0.0f;
    for (uint32_t k = 0; k < taps; k++) acc += h[k] * x[i + taps - 1u - k];
    y[i] = acc;
  }
}
static void k_fir_f32_c(void) { fir_f32_c(k_x, k_h, k_y, KN, KTAPS); }

/* biquad DF2T (2 sekcje), te same współczynniki co CMSIS DF1 */
static K_NOINLINE void biquad_f32_c(const float *c, float *z, const float *x, float *y, uint32_t n, uint32_t stages)
{
  for (uint32_t s = 0; s < stages; s++) {
    const float b0 = c[5 * s], b1 = c[5 * s + 1], b2 = c[5 * s + 2], a1 = c[5 * s + 3], a2 = c[5 * s + 4];
    float z1 = z[2 * s], z2 = z[2 * s + 1];
    const float *in = s ? y : x;
    for (uint32_t i = 0; i < n; i++) {
      const float v = in[i];
      const float out = b0 * v + z1;
      z1 = b1 * v + a1 * out + z2;
      z2 = b2 * v + a2 * out;
      y[i] = out;
    }
    z[2 * s] = z1;
    z[2 * s + 1] = z2;
  }
}
static void k_biquad_f32_c(void) { biquad_f32_c(k_bq_coef, k_bq_z, k_x, k_y, KN, 2); }

static K_NOINLINE void matmul_f32_c(const float *a, const float *b, float *c, uint32_t n)
{
  for (uint32_t i = 0; i < n; i++)
    for (uint32_t j = 0; j < n; j++) {
      float acc = 0.0f;
      for (uint32_t k = 0; k < n; k++) acc += a[i * n + k] * b[k * n + j];
      c[i * n + j] = acc;
    }
}
static void k_matmul_f32_c(void) { matmul_f32_c(k_ma, k_mb, k_mc, KMAT); }

/* CRC-32 (IEEE 802.3, odbity wielomian 0xEDB88320) bit po bicie */
static K_NOINLINE uint32_t crc32_bitwise(const uint8_t *p, uint32_t n)
{
  uint32_t crc = 0xFFFFFFFFu;
  for (uint32_t i = 0; i < n; i++) {
    crc ^= p[i];
    for (int b = 0; b < 8; b++) crc = (crc >> 1) ^ (0xEDB88320u & (0u - (crc & 1u)));
  }
  return ~crc;
}
static void k_crc32_bitwise(void) { k_crc = crc32_bitwise(k_bytes, KCRC); }

static K_NOINLINE uint32_t fib_rec(uint32_t n) { return n < 2u ? n : fib_rec(n - 1u) + fib_rec(n - 2u); }
static void k_fib_rec(void) { k_fib = fib_rec(k_fib_n); }

/* kopiowanie słów z XOR (pętla jak memcpy; XOR nie pozwala kompilatorowi zamienić jej na wywołanie memcpy) */
static K_NOINLINE void copy_xor(uint32_t *dst, const uint32_t *src, uint32_t n, uint32_t key)
{
  for (uint32_t i = 0; i < n; i++) dst[i] = src[i] ^ key;
}
static void k_copy_xor(void) { copy_xor(k_dst, k_src, KCOPY, 0x5A5A5A5Au); }

static K_NOINLINE void insertion_sort(int32_t *a, uint32_t n)
{
  for (uint32_t i = 1; i < n; i++) {
    const int32_t v = a[i];
    uint32_t j = i;
    while (j > 0 && a[j - 1u] > v) {
      a[j] = a[j - 1u];
      j--;
    }
    a[j] = v;
  }
}
static void k_insertion_sort(void) { insertion_sort(k_sort, KSORT); }

/* ------------------------------------------------------------------ CMSIS-DSP */
static void k_cmsis_dot_q15(void) { arm_dot_prod_q15(k_qa, k_qb, KDOT, &k_dot_cmsis); }
static void k_cmsis_fir_f32(void) { arm_fir_f32(&k_fir, k_x, k_y, KN); }
static void k_cmsis_cfft_f32(void) { arm_cfft_f32(&arm_cfft_sR_f32_len64, k_fft, 0, 1); }
static void k_cmsis_biquad_f32(void) { arm_biquad_cascade_df1_f32(&k_bq, k_x, k_y, KN); }

/* ------------------------------------------------------------------ tablice */
const g4_kern_fn g4_kern_run[G4_NKERN] = {
    k_dot_q15_c,  k_fir_f32_c,      k_biquad_f32_c,  k_matmul_f32_c,  k_crc32_bitwise,  k_fib_rec,
    k_copy_xor,   k_insertion_sort, k_cmsis_dot_q15, k_cmsis_fir_f32, k_cmsis_cfft_f32, k_cmsis_biquad_f32,
    k_cmsis_fir_f32, k_cmsis_fir_f32, /* 8 i 24 współczynniki (g4_kern_prepare) */
};
const char g4_kern_names[] = "dot_q15_c\0fir_f32_c\0biquad_f32_c\0matmul_f32_c\0crc32_bitwise\0fib_rec\0"
                             "copy_xor\0insertion_sort\0cmsis_dot_prod_q15\0cmsis_fir_f32\0cmsis_cfft_f32_64\0"
                             "cmsis_biquad_df1_f32\0cmsis_fir_f32_t8\0cmsis_fir_f32_t24\0";
const uint32_t g4_kern_names_size = sizeof g4_kern_names;

void g4_kern_prepare(uint32_t k)
{
  lcg_seed(0x12345678u + 0x9E3779B9u * k);
  switch (k) {
  case 0:
  case 8:
    for (uint32_t i = 0; i < KDOT; i++) {
      k_qa[i] = qrand();
      k_qb[i] = qrand();
    }
    break;
  case 1:
  case 2:
  case 9:
  case 11:
    for (uint32_t i = 0; i < KN + KTAPS; i++) k_x[i] = frand();
    for (uint32_t i = 0; i < KTAPS; i++) k_h[i] = frand() * 0.125f;
    for (uint32_t i = 0; i < KN; i++) k_y[i] = 0.0f;
    for (uint32_t i = 0; i < 4u; i++) k_bq_z[i] = 0.0f;
    if (k == 9) arm_fir_init_f32(&k_fir, KTAPS, k_h, k_fir_state, KN);
    if (k == 11) arm_biquad_cascade_df1_init_f32(&k_bq, 2, k_bq_coef, k_bq_state);
    break;
  case 12:
  case 13:
    for (uint32_t i = 0; i < KN + KTAPS_MAX; i++) k_x[i] = frand();
    for (uint32_t i = 0; i < KTAPS_MAX; i++) k_h[i] = frand() * 0.125f;
    for (uint32_t i = 0; i < KN; i++) k_y[i] = 0.0f;
    arm_fir_init_f32(&k_fir, k == 12u ? 8u : KTAPS_MAX, k_h, k_fir_state, KN);
    break;
  case 3:
    for (uint32_t i = 0; i < KMAT * KMAT; i++) {
      k_ma[i] = frand();
      k_mb[i] = frand();
      k_mc[i] = 0.0f;
    }
    break;
  case 4:
    for (uint32_t i = 0; i < KCRC; i++) k_bytes[i] = (uint8_t)(lcg() >> 24);
    break;
  case 5:
    k_fib_n = KFIB;
    break;
  case 6:
    for (uint32_t i = 0; i < KCOPY; i++) {
      k_src[i] = lcg();
      k_dst[i] = 0;
    }
    break;
  case 7:
    for (uint32_t i = 0; i < KSORT; i++) k_sort[i] = (int32_t)lcg() >> 8;
    break;
  case 10:
    for (uint32_t i = 0; i < 2u * KFFT; i++) k_fft[i] = frand();
    break;
  default:
    break;
  }
}

static uint32_t fnv(uint32_t h, const void *p, uint32_t nwords)
{
  const uint32_t *w = (const uint32_t *)p;
  for (uint32_t i = 0; i < nwords; i++) {
    h ^= w[i];
    h *= 16777619u;
  }
  return h;
}

uint32_t g4_kern_checksum(uint32_t k)
{
  const uint32_t h = 2166136261u;
  switch (k) {
  case 0:
    return fnv(h, &k_dot_c, 2);
  case 8:
    return fnv(h, &k_dot_cmsis, 2);
  case 1:
  case 2:
  case 9:
  case 11:
  case 12:
  case 13:
    return fnv(h, k_y, KN);
  case 3:
    return fnv(h, k_mc, KMAT * KMAT);
  case 4:
    return fnv(h, &k_crc, 1);
  case 5:
    return fnv(h, &k_fib, 1);
  case 6:
    return fnv(h, k_dst, KCOPY);
  case 7:
    return fnv(h, k_sort, KSORT);
  case 10:
    return fnv(h, k_fft, 2u * KFFT);
  default:
    return 0;
  }
}
