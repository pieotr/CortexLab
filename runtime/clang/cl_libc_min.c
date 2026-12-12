/* CortexLab — minimalne libc dla buildów clang bez newlib (używane tylko gdy toolchain nie ma bibliotek).
 * Z GCC (arm-none-eabi) używany jest newlib-nano i ten plik nie jest linkowany. */
#include <stddef.h>
#include <stdint.h>

__attribute__((weak)) void *memcpy(void *d, const void *s, size_t n)
{ uint8_t *dd = d; const uint8_t *ss = s;
  if ((((uintptr_t)dd | (uintptr_t)ss) & 3) == 0) { while (n >= 4) { *(uint32_t *)dd = *(const uint32_t *)ss; dd += 4; ss += 4; n -= 4; } }
  while (n--) *dd++ = *ss++; return d; }
__attribute__((weak)) void *memmove(void *d, const void *s, size_t n)
{ uint8_t *dd = d; const uint8_t *ss = s; if (dd < ss) while (n--) *dd++ = *ss++; else { dd += n; ss += n; while (n--) *--dd = *--ss; } return d; }
__attribute__((weak)) void *memset(void *d, int c, size_t n)
{ uint8_t *dd = d; while (n--) *dd++ = (uint8_t)c; return d; }
__attribute__((weak)) int memcmp(const void *a, const void *b, size_t n)
{ const uint8_t *x = a, *y = b; for (; n; n--, x++, y++) if (*x != *y) return *x - *y; return 0; }
__attribute__((weak)) size_t strlen(const char *s) { size_t n = 0; while (s[n]) n++; return n; }

void __aeabi_memcpy(void *d, const void *s, size_t n) { memcpy(d, s, n); }
void __aeabi_memcpy4(void *d, const void *s, size_t n) { memcpy(d, s, n); }
void __aeabi_memcpy8(void *d, const void *s, size_t n) { memcpy(d, s, n); }
void __aeabi_memmove(void *d, const void *s, size_t n) { memmove(d, s, n); }
void __aeabi_memmove4(void *d, const void *s, size_t n) { memmove(d, s, n); }
void __aeabi_memmove8(void *d, const void *s, size_t n) { memmove(d, s, n); }
void __aeabi_memset(void *d, size_t n, int c) { memset(d, c, n); }
void __aeabi_memset4(void *d, size_t n, int c) { memset(d, c, n); }
void __aeabi_memset8(void *d, size_t n, int c) { memset(d, c, n); }
void __aeabi_memclr(void *d, size_t n) { memset(d, 0, n); }
void __aeabi_memclr4(void *d, size_t n) { memset(d, 0, n); }
void __aeabi_memclr8(void *d, size_t n) { memset(d, 0, n); }

/* AEABI: odczyt i zapis 4/8 bajtów pod adresem bez wyrównania (clang -Oz na M0/M0+ zamienia na nie kopie struktur
 * i memcpy). Dostęp bajt po bajcie przez volatile, żeby kompilator nie złożył go z powrotem w wywołanie tych funkcji. */
int __aeabi_uread4(void *p)
{ const volatile uint8_t *b = (const volatile uint8_t *)p;
  return (int)((uint32_t)b[0] | ((uint32_t)b[1] << 8) | ((uint32_t)b[2] << 16) | ((uint32_t)b[3] << 24)); }
int __aeabi_uwrite4(int v, void *p)
{ volatile uint8_t *b = (volatile uint8_t *)p; uint32_t u = (uint32_t)v;
  b[0] = (uint8_t)u; b[1] = (uint8_t)(u >> 8); b[2] = (uint8_t)(u >> 16); b[3] = (uint8_t)(u >> 24); return v; }
long long __aeabi_uread8(void *p)
{ uint32_t lo = (uint32_t)__aeabi_uread4(p), hi = (uint32_t)__aeabi_uread4((uint8_t *)p + 4);
  return (long long)(((uint64_t)hi << 32) | lo); }
long long __aeabi_uwrite8(long long v, void *p)
{ __aeabi_uwrite4((int)(uint32_t)(uint64_t)v, p); __aeabi_uwrite4((int)(uint32_t)((uint64_t)v >> 32), (uint8_t *)p + 4); return v; }

/* ---- matematyka (podstawowa) ---- */
float sqrtf(float x)
{
#if defined(__ARM_FP) && (__ARM_FP & 4)
  float r; __asm ("vsqrt.f32 %0, %1" : "=t"(r) : "t"(x)); return r;
#else
  if (x <= 0.0f) return x == 0.0f ? x : (0.0f / 0.0f);
  union { float f; uint32_t u; } v = { x }; v.u = (v.u >> 1) + 0x1FC00000u;
  float y = v.f; for (int i = 0; i < 4; i++) y = 0.5f * (y + x / y); return y;
#endif
}
/* Pierwsze przybliżenie z sqrtf: poza zakresem float (|x| < 2^-126 albo ≥ 2^127) liczba jest najpierw skalowana
 * parzystą potęgą dwójki, inaczej (float)x dałby 0 albo nieskończoność, a wynik inf albo NaN. */
double sqrt(double x)
{
  if (x <= 0.0) return x == 0.0 ? x : (0.0 / 0.0);
  union { double d; uint64_t u; } v = { x };
  int e = (int)(v.u >> 52), k = 0;
  if (e == 0x7FF) return x; /* +inf, NaN */
  if (e < 0x381 || e > 0x47D) {
    if (e == 0) { v.d = x * 18014398509481984.0; e = (int)(v.u >> 52) - 54; } /* liczba zdenormalizowana: · 2^54 */
    k = (e - 1023) >> 1; /* x = m · 2^(2k + 0 albo 1), m w [1, 2) */
    v.u = (v.u & 0x000FFFFFFFFFFFFFull) | ((uint64_t)(e - 2 * k) << 52);
    x = v.d;
  }
  double y = (double)sqrtf((float)x);
  for (int i = 0; i < 3; i++) y = 0.5 * (y + x / y);
  if (k) { v.d = y; v.u += (uint64_t)(int64_t)k << 52; y = v.d; }
  return y;
}
float fabsf(float x) { union { float f; uint32_t u; } v = { x }; v.u &= 0x7FFFFFFFu; return v.f; }
double fabs(double x) { union { double d; uint64_t u; } v = { x }; v.u &= 0x7FFFFFFFFFFFFFFFull; return v.d; }
static float cl_sin_core(float x) { float x2 = x * x; return x * (1.0f + x2 * (-1.0f / 6 + x2 * (1.0f / 120 + x2 * (-1.0f / 5040 + x2 * (1.0f / 362880))))); }
float sinf(float x)
{ const float PI = 3.14159265358979f; int k = (int)(x / (2 * PI)); x -= k * 2 * PI; if (x > PI) x -= 2 * PI; if (x < -PI) x += 2 * PI;
  if (x > PI / 2) x = PI - x; else if (x < -PI / 2) x = -PI - x; return cl_sin_core(x); }
float cosf(float x) { return sinf(x + 1.57079632679f); }

/* ---- arytmetyka całkowita bez sprzętowego dzielenia (ARMv6-M) i operacje 64-bit (AEABI) ---- */
int __clzsi2(uint32_t x) { int n = 0; if (!x) return 32; while (!(x & 0x80000000u)) { x <<= 1; n++; } return n; }
int __ctzsi2(uint32_t x) { int n = 0; if (!x) return 32; while (!(x & 1u)) { x >>= 1; n++; } return n; }
int __clzdi2(uint64_t x) { uint32_t hi = (uint32_t)(x >> 32); return hi ? __clzsi2(hi) : 32 + __clzsi2((uint32_t)x); }
static uint32_t cl_udiv32(uint32_t n, uint32_t d, uint32_t *rem)
{
  uint32_t q = 0, r = 0;
  if (d == 0) { if (rem) *rem = 0; return 0; }
  for (int i = 31; i >= 0; i--) { r = (r << 1) | ((n >> i) & 1u); if (r >= d) { r -= d; q |= 1u << i; } }
  if (rem) *rem = r;
  return q;
}
uint32_t __aeabi_uidiv(uint32_t n, uint32_t d) { return cl_udiv32(n, d, 0); }
int32_t __aeabi_idiv(int32_t n, int32_t d)
{
  uint32_t un = n < 0 ? 0u - (uint32_t)n : (uint32_t)n, ud = d < 0 ? 0u - (uint32_t)d : (uint32_t)d;
  uint32_t q = cl_udiv32(un, ud, 0);
  return ((n < 0) != (d < 0)) ? -(int32_t)q : (int32_t)q;
}
/* {iloraz, reszta} w r0, r1 */
uint64_t __aeabi_uidivmod(uint32_t n, uint32_t d) { uint32_t r; uint32_t q = cl_udiv32(n, d, &r); return ((uint64_t)r << 32) | q; }
uint64_t __aeabi_idivmod(int32_t n, int32_t d)
{
  uint32_t un = n < 0 ? 0u - (uint32_t)n : (uint32_t)n, ud = d < 0 ? 0u - (uint32_t)d : (uint32_t)d, r;
  uint32_t q = cl_udiv32(un, ud, &r);
  int32_t sq = ((n < 0) != (d < 0)) ? -(int32_t)q : (int32_t)q, sr = n < 0 ? -(int32_t)r : (int32_t)r;
  return ((uint64_t)(uint32_t)sr << 32) | (uint32_t)sq;
}
static uint64_t cl_mul32x32(uint32_t a, uint32_t b)
{
  uint32_t a0 = a & 0xFFFFu, a1 = a >> 16, b0 = b & 0xFFFFu, b1 = b >> 16;
  uint32_t p00 = a0 * b0, p01 = a0 * b1, p10 = a1 * b0, p11 = a1 * b1;
  uint32_t mid = (p00 >> 16) + (p01 & 0xFFFFu) + (p10 & 0xFFFFu);
  uint32_t lo = (p00 & 0xFFFFu) | (mid << 16), hi = p11 + (p01 >> 16) + (p10 >> 16) + (mid >> 16);
  return ((uint64_t)hi << 32) | lo;
}
uint64_t __aeabi_lmul(uint64_t a, uint64_t b)
{
  uint32_t al = (uint32_t)a, ah = (uint32_t)(a >> 32), bl = (uint32_t)b, bh = (uint32_t)(b >> 32);
  uint64_t r = cl_mul32x32(al, bl);
  uint32_t cross = al * bh + ah * bl;
  return r + ((uint64_t)cross << 32);
}
uint64_t __aeabi_llsl(uint64_t v, int n) { uint32_t lo = (uint32_t)v, hi = (uint32_t)(v >> 32); if (n >= 64) return 0; if (n >= 32) { hi = lo << (n - 32); lo = 0; } else if (n) { hi = (hi << n) | (lo >> (32 - n)); lo <<= n; } return ((uint64_t)hi << 32) | lo; }
uint64_t __aeabi_llsr(uint64_t v, int n) { uint32_t lo = (uint32_t)v, hi = (uint32_t)(v >> 32); if (n >= 64) return 0; if (n >= 32) { lo = hi >> (n - 32); hi = 0; } else if (n) { lo = (lo >> n) | (hi << (32 - n)); hi >>= n; } return ((uint64_t)hi << 32) | lo; }
int64_t __aeabi_lasr(int64_t v, int n) { uint32_t lo = (uint32_t)v; int32_t hi = (int32_t)((uint64_t)v >> 32); if (n >= 64) n = 63; if (n >= 32) { lo = (uint32_t)(hi >> (n - 32)); hi = hi >> 31; } else if (n) { lo = (lo >> n) | ((uint32_t)hi << (32 - n)); hi >>= n; } return (int64_t)(((uint64_t)(uint32_t)hi << 32) | lo); }
uint64_t cl_udivmod64(uint64_t n, uint64_t d, uint64_t *rem)
{
  uint64_t q = 0, r = 0;
  if (d == 0) { *rem = 0; return 0; }
  if ((d >> 32) == 0 && (n >> 32) == 0) { uint32_t r32; q = cl_udiv32((uint32_t)n, (uint32_t)d, &r32); *rem = r32; return q; }
  for (int i = 63; i >= 0; i--) {
    r = (r << 1) | ((n >> i) & 1u);
    if (r >= d) { r -= d; q |= (uint64_t)1 << i; }
  }
  *rem = r;
  return q;
}
int64_t cl_sdivmod64(int64_t n, int64_t d, int64_t *rem)
{
  uint64_t un = n < 0 ? 0ull - (uint64_t)n : (uint64_t)n, ud = d < 0 ? 0ull - (uint64_t)d : (uint64_t)d, ur;
  uint64_t q = cl_udivmod64(un, ud, &ur);
  *rem = n < 0 ? -(int64_t)ur : (int64_t)ur;
  return ((n < 0) != (d < 0)) ? -(int64_t)q : (int64_t)q;
}
/* AEABI: iloraz w r0:r1, reszta w r2:r3 */
__attribute__((naked)) void __aeabi_uldivmod(void)
{
  __asm volatile ("push {r4, lr}\n\tsub sp, sp, #16\n\tadd r4, sp, #8\n\tstr r4, [sp]\n\tbl cl_udivmod64\n\t"
                  "ldr r2, [sp, #8]\n\tldr r3, [sp, #12]\n\tadd sp, sp, #16\n\tpop {r4, pc}");
}
__attribute__((naked)) void __aeabi_ldivmod(void)
{
  __asm volatile ("push {r4, lr}\n\tsub sp, sp, #16\n\tadd r4, sp, #8\n\tstr r4, [sp]\n\tbl cl_sdivmod64\n\t"
                  "ldr r2, [sp, #8]\n\tldr r3, [sp, #12]\n\tadd sp, sp, #16\n\tpop {r4, pc}");
}
