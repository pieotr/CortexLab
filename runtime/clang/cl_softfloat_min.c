/* CortexLab — minimalna biblioteka soft-float (RTABI __aeabi_*) dla buildów clang bez compiler-rt.
 * Zaokrąglanie do najbliższej (ties-to-even), obsługa 0/inf/NaN/subnormali.
 * Z GCC używany jest libgcc (szybsze, ręcznie pisane w asm) — ten plik nie jest wtedy linkowany.
 * Funkcje używają konwencji AAPCS bazowej (argumenty w r0-r3), stąd typy całkowite. */
#include <stdint.h>
typedef uint32_t u32; typedef uint64_t u64; typedef int32_t i32; typedef int64_t i64;

/* ================= single ================= */
static u32 f_pack(u32 s, i32 e, u32 m)
{
  if (m == 0) return s;
  while (m < (1u << 26) && e > 1) { m <<= 1; e--; }
  while (m >= (1u << 27)) { m = (m >> 1) | (m & 1); e++; }
  if (e <= 0) { i32 sh = 1 - e; if (sh > 31) m = (m != 0); else m = (m >> sh) | ((m & ((1u << sh) - 1)) != 0); e = 1; }
  if (e >= 255) return s | 0x7F800000u;
  u32 r = m & 7; m >>= 3;
  if (r > 4 || (r == 4 && (m & 1))) m++;
  if (m >= (1u << 24)) { m >>= 1; e++; if (e >= 255) return s | 0x7F800000u; }
  if (m < (1u << 23)) e = 0;
  return s | ((u32)e << 23) | (m & 0x7FFFFFu);
}
static int f_nan(u32 a) { return ((a >> 23) & 0xFF) == 0xFF && (a << 9); }

u32 __aeabi_fadd(u32 a, u32 b)
{
  u32 ea = (a >> 23) & 0xFF, eb = (b >> 23) & 0xFF;
  if (ea == 0xFF || eb == 0xFF) {
    if (f_nan(a)) return a | 0x400000u; if (f_nan(b)) return b | 0x400000u;
    if (ea == 0xFF && eb == 0xFF && ((a ^ b) >> 31)) return 0x7FC00000u;
    return ea == 0xFF ? a : b;
  }
  if ((a << 1) < (b << 1)) { u32 t = a; a = b; b = t; t = ea; ea = eb; eb = t; }
  if ((b << 1) == 0) return ((a << 1) == 0) ? (a & b) : a;
  u32 ma = a & 0x7FFFFF, mb = b & 0x7FFFFF;
  if (ea) ma |= 0x800000; else ea = 1;
  if (eb) mb |= 0x800000; else eb = 1;
  ma <<= 3; mb <<= 3;
  u32 d = ea - eb;
  if (d) { if (d < 27) mb = (mb >> d) | ((mb & ((1u << d) - 1)) != 0); else mb = 1; }
  u32 m = ((a ^ b) >> 31) ? ma - mb : ma + mb;
  if (m == 0) return 0;
  return f_pack(a & 0x80000000u, (i32)ea, m);
}
u32 __aeabi_fsub(u32 a, u32 b) { return __aeabi_fadd(a, b ^ 0x80000000u); }
u32 __aeabi_frsub(u32 a, u32 b) { return __aeabi_fadd(b, a ^ 0x80000000u); }

u32 __aeabi_fmul(u32 a, u32 b)
{
  u32 s = (a ^ b) & 0x80000000u; i32 ea = (a >> 23) & 0xFF, eb = (b >> 23) & 0xFF; u32 ma = a & 0x7FFFFF, mb = b & 0x7FFFFF;
  if (ea == 0xFF) { if (ma) return a | 0x400000u; if (f_nan(b)) return b | 0x400000u; if ((b << 1) == 0) return 0x7FC00000u; return s | 0x7F800000u; }
  if (eb == 0xFF) { if (mb) return b | 0x400000u; if ((a << 1) == 0) return 0x7FC00000u; return s | 0x7F800000u; }
  if ((a << 1) == 0 || (b << 1) == 0) return s;
  if (ea) ma |= 0x800000; else { ea = 1; while (!(ma & 0x800000)) { ma <<= 1; ea--; } }
  if (eb) mb |= 0x800000; else { eb = 1; while (!(mb & 0x800000)) { mb <<= 1; eb--; } }
  u64 p = (u64)ma * mb;
  u32 m = (u32)(p >> 20) | ((p & 0xFFFFFu) != 0);
  return f_pack(s, ea + eb - 127, m);
}

u32 __aeabi_fdiv(u32 a, u32 b)
{
  u32 s = (a ^ b) & 0x80000000u; i32 ea = (a >> 23) & 0xFF, eb = (b >> 23) & 0xFF; u32 ma = a & 0x7FFFFF, mb = b & 0x7FFFFF;
  if (f_nan(a)) return a | 0x400000u; if (f_nan(b)) return b | 0x400000u;
  if (ea == 0xFF) return (eb == 0xFF) ? 0x7FC00000u : (s | 0x7F800000u);
  if (eb == 0xFF) return s;
  if ((b << 1) == 0) return ((a << 1) == 0) ? 0x7FC00000u : (s | 0x7F800000u);
  if ((a << 1) == 0) return s;
  if (ea) ma |= 0x800000; else { ea = 1; while (!(ma & 0x800000)) { ma <<= 1; ea--; } }
  if (eb) mb |= 0x800000; else { eb = 1; while (!(mb & 0x800000)) { mb <<= 1; eb--; } }
  u32 q = 0, r = ma;
  for (int i = 0; i < 28; i++) { q <<= 1; if (r >= mb) { r -= mb; q |= 1; } r <<= 1; }
  return f_pack(s, ea - eb + 126, q | (r != 0));
}

static int f_cmp(u32 a, u32 b)
{
  if (f_nan(a) || f_nan(b)) return 2;
  if (((a | b) << 1) == 0) return 0;
  u32 sa = a >> 31, sb = b >> 31;
  if (sa != sb) return sa ? -1 : 1;
  if (a == b) return 0;
  int lt = a < b; if (sa) lt = !lt; return lt ? -1 : 1;
}
int __aeabi_fcmpeq(u32 a, u32 b) { return f_cmp(a, b) == 0; }
int __aeabi_fcmplt(u32 a, u32 b) { return f_cmp(a, b) == -1; }
int __aeabi_fcmple(u32 a, u32 b) { int c = f_cmp(a, b); return c == -1 || c == 0; }
int __aeabi_fcmpge(u32 a, u32 b) { int c = f_cmp(a, b); return c == 1 || c == 0; }
int __aeabi_fcmpgt(u32 a, u32 b) { return f_cmp(a, b) == 1; }
int __aeabi_fcmpun(u32 a, u32 b) { return f_cmp(a, b) == 2; }

static u32 f_from_u32(u32 s, u32 u)
{
  if (!u) return s;
  int pos = 31 - __builtin_clz(u);
  u32 m = pos > 26 ? (u >> (pos - 26)) | ((u & ((1u << (pos - 26)) - 1)) != 0) : u << (26 - pos);
  return f_pack(s, 127 + pos, m);
}
u32 __aeabi_i2f(i32 x) { return x < 0 ? f_from_u32(0x80000000u, (u32)0 - (u32)x) : f_from_u32(0, (u32)x); }
u32 __aeabi_ui2f(u32 x) { return f_from_u32(0, x); }
i32 __aeabi_f2iz(u32 a)
{
  i32 e = (a >> 23) & 0xFF; u32 m = (a & 0x7FFFFF) | 0x800000;
  if (f_nan(a)) return 0;
  if (e < 127) return 0;
  if (e >= 127 + 31) return (a >> 31) ? (i32)0x80000000 : 0x7FFFFFFF;
  i32 sh = e - 150; u32 v = sh >= 0 ? m << sh : m >> -sh;
  return (a >> 31) ? -(i32)v : (i32)v;
}
u32 __aeabi_f2uiz(u32 a)
{
  i32 e = (a >> 23) & 0xFF; u32 m = (a & 0x7FFFFF) | 0x800000;
  if ((a >> 31) || f_nan(a) || e < 127) return 0;
  if (e >= 127 + 32) return 0xFFFFFFFFu;
  i32 sh = e - 150; return sh >= 0 ? m << sh : m >> -sh;
}

/* ================= double ================= */
#define DM 0x000FFFFFFFFFFFFFull
#define DH 0x0010000000000000ull
#define DS 0x8000000000000000ull
static int d_nan(u64 a) { return ((a >> 52) & 0x7FF) == 0x7FF && (a & DM); }
static u64 d_pack(u64 s, i32 e, u64 m)
{
  if (m == 0) return s;
  while (m < (1ull << 55) && e > 1) { m <<= 1; e--; }
  while (m >= (1ull << 56)) { m = (m >> 1) | (m & 1); e++; }
  if (e <= 0) { i32 sh = 1 - e; if (sh > 63) m = (m != 0); else m = (m >> sh) | ((m & ((1ull << sh) - 1)) != 0); e = 1; }
  if (e >= 2047) return s | 0x7FF0000000000000ull;
  u32 r = (u32)(m & 7); m >>= 3;
  if (r > 4 || (r == 4 && (m & 1))) m++;
  if (m >= (1ull << 53)) { m >>= 1; e++; if (e >= 2047) return s | 0x7FF0000000000000ull; }
  if (m < DH) e = 0;
  return s | ((u64)e << 52) | (m & DM);
}
u64 __aeabi_dadd(u64 a, u64 b)
{
  u32 ea = (a >> 52) & 0x7FF, eb = (b >> 52) & 0x7FF;
  if (ea == 0x7FF || eb == 0x7FF) {
    if (d_nan(a)) return a | (1ull << 51); if (d_nan(b)) return b | (1ull << 51);
    if (ea == 0x7FF && eb == 0x7FF && ((a ^ b) >> 63)) return 0x7FF8000000000000ull;
    return ea == 0x7FF ? a : b;
  }
  if ((a << 1) < (b << 1)) { u64 t = a; a = b; b = t; u32 te = ea; ea = eb; eb = te; }
  if ((b << 1) == 0) return ((a << 1) == 0) ? (a & b) : a;
  u64 ma = a & DM, mb = b & DM;
  if (ea) ma |= DH; else ea = 1;
  if (eb) mb |= DH; else eb = 1;
  ma <<= 3; mb <<= 3;
  u32 d = ea - eb;
  if (d) { if (d < 56) mb = (mb >> d) | ((mb & ((1ull << d) - 1)) != 0); else mb = 1; }
  u64 m = ((a ^ b) >> 63) ? ma - mb : ma + mb;
  if (m == 0) return 0;
  return d_pack(a & DS, (i32)ea, m);
}
u64 __aeabi_dsub(u64 a, u64 b) { return __aeabi_dadd(a, b ^ DS); }
u64 __aeabi_drsub(u64 a, u64 b) { return __aeabi_dadd(b, a ^ DS); }
static void mul64x64(u64 a, u64 b, u64 *hi, u64 *lo)
{
  u64 a0 = (u32)a, a1 = a >> 32, b0 = (u32)b, b1 = b >> 32;
  u64 p00 = a0 * b0, p01 = a0 * b1, p10 = a1 * b0, p11 = a1 * b1;
  u64 mid = (p00 >> 32) + (u32)p01 + (u32)p10;
  *lo = (mid << 32) | (u32)p00;
  *hi = p11 + (p01 >> 32) + (p10 >> 32) + (mid >> 32);
}
u64 __aeabi_dmul(u64 a, u64 b)
{
  u64 s = (a ^ b) & DS; i32 ea = (a >> 52) & 0x7FF, eb = (b >> 52) & 0x7FF; u64 ma = a & DM, mb = b & DM;
  if (ea == 0x7FF) { if (ma) return a | (1ull << 51); if (d_nan(b)) return b | (1ull << 51); if ((b << 1) == 0) return 0x7FF8000000000000ull; return s | 0x7FF0000000000000ull; }
  if (eb == 0x7FF) { if (mb) return b | (1ull << 51); if ((a << 1) == 0) return 0x7FF8000000000000ull; return s | 0x7FF0000000000000ull; }
  if ((a << 1) == 0 || (b << 1) == 0) return s;
  if (ea) ma |= DH; else { ea = 1; while (!(ma & DH)) { ma <<= 1; ea--; } }
  if (eb) mb |= DH; else { eb = 1; while (!(mb & DH)) { mb <<= 1; eb--; } }
  u64 hi, lo; mul64x64(ma, mb, &hi, &lo);
  u64 m = (hi << 15) | (lo >> 49) | ((lo & ((1ull << 49) - 1)) != 0);
  return d_pack(s, ea + eb - 1023, m);
}
u64 __aeabi_ddiv(u64 a, u64 b)
{
  u64 s = (a ^ b) & DS; i32 ea = (a >> 52) & 0x7FF, eb = (b >> 52) & 0x7FF; u64 ma = a & DM, mb = b & DM;
  if (d_nan(a)) return a | (1ull << 51); if (d_nan(b)) return b | (1ull << 51);
  if (ea == 0x7FF) return (eb == 0x7FF) ? 0x7FF8000000000000ull : (s | 0x7FF0000000000000ull);
  if (eb == 0x7FF) return s;
  if ((b << 1) == 0) return ((a << 1) == 0) ? 0x7FF8000000000000ull : (s | 0x7FF0000000000000ull);
  if ((a << 1) == 0) return s;
  if (ea) ma |= DH; else { ea = 1; while (!(ma & DH)) { ma <<= 1; ea--; } }
  if (eb) mb |= DH; else { eb = 1; while (!(mb & DH)) { mb <<= 1; eb--; } }
  u64 q = 0, r = ma;
  for (int i = 0; i < 56; i++) { q <<= 1; if (r >= mb) { r -= mb; q |= 1; } r <<= 1; }
  return d_pack(s, ea - eb + 1023, q | (r != 0));
}
static int d_cmp(u64 a, u64 b)
{
  if (d_nan(a) || d_nan(b)) return 2;
  if (((a | b) << 1) == 0) return 0;
  u32 sa = a >> 63, sb = b >> 63;
  if (sa != sb) return sa ? -1 : 1;
  if (a == b) return 0;
  int lt = a < b; if (sa) lt = !lt; return lt ? -1 : 1;
}
int __aeabi_dcmpeq(u64 a, u64 b) { return d_cmp(a, b) == 0; }
int __aeabi_dcmplt(u64 a, u64 b) { return d_cmp(a, b) == -1; }
int __aeabi_dcmple(u64 a, u64 b) { int c = d_cmp(a, b); return c == -1 || c == 0; }
int __aeabi_dcmpge(u64 a, u64 b) { int c = d_cmp(a, b); return c == 1 || c == 0; }
int __aeabi_dcmpgt(u64 a, u64 b) { return d_cmp(a, b) == 1; }
int __aeabi_dcmpun(u64 a, u64 b) { return d_cmp(a, b) == 2; }
static u64 d_from_u32(u64 s, u32 u)
{
  if (!u) return s;
  int pos = 31 - __builtin_clz(u);
  return s | ((u64)(1023 + pos) << 52) | (((u64)u << (52 - pos)) & DM);
}
u64 __aeabi_i2d(i32 x) { return x < 0 ? d_from_u32(DS, (u32)0 - (u32)x) : d_from_u32(0, (u32)x); }
u64 __aeabi_ui2d(u32 x) { return d_from_u32(0, x); }
i32 __aeabi_d2iz(u64 a)
{
  i32 e = (a >> 52) & 0x7FF; u64 m = (a & DM) | DH;
  if (d_nan(a) || e < 1023) return 0;
  if (e >= 1023 + 31) return (a >> 63) ? (i32)0x80000000 : 0x7FFFFFFF;
  u32 v = (u32)(m >> (1075 - e));
  return (a >> 63) ? -(i32)v : (i32)v;
}
u32 __aeabi_d2uiz(u64 a)
{
  i32 e = (a >> 52) & 0x7FF; u64 m = (a & DM) | DH;
  if ((a >> 63) || d_nan(a) || e < 1023) return 0;
  if (e >= 1023 + 32) return 0xFFFFFFFFu;
  return (u32)(m >> (1075 - e));
}
u64 __aeabi_f2d(u32 a)
{
  u64 s = (u64)(a >> 31) << 63; i32 e = (a >> 23) & 0xFF; u32 m = a & 0x7FFFFF;
  if (e == 0xFF) return s | 0x7FF0000000000000ull | ((u64)m << 29) | (m ? (1ull << 51) : 0);
  if (e == 0) { if (!m) return s; e = 1; while (!(m & 0x800000)) { m <<= 1; e--; } m &= 0x7FFFFF; }
  return s | ((u64)(e - 127 + 1023) << 52) | ((u64)m << 29);
}
u32 __aeabi_d2f(u64 a)
{
  u32 s = (u32)(a >> 63) << 31; i32 e = (a >> 52) & 0x7FF; u64 m = a & DM;
  if (e == 0x7FF) return s | 0x7F800000u | (m ? 0x400000u | (u32)(m >> 29) : 0);
  if (e == 0) return s; /* subnormal double -> 0 in float */
  m |= DH;
  u32 mm = (u32)(m >> 26) | ((m & ((1ull << 26) - 1)) != 0);
  return f_pack(s, e - 1023 + 127, mm);
}

/* ---- konwersje 64-bit int <-> float/double (AEABI, wywoływane też przy FPU sprzętowym) ---- */
static uint32_t cl_u64_to_f32bits(uint64_t v)
{
  if (!v) return 0;
  int msb = 63 - __builtin_clzll(v);
  uint64_t m;
  if (msb <= 23) m = v << (23 - msb);
  else {
    int sh = msb - 23; m = v >> sh;
    uint64_t rem = v & (((uint64_t)1 << sh) - 1), half = (uint64_t)1 << (sh - 1);
    if (rem > half || (rem == half && (m & 1))) { m++; if (m >> 24) { m >>= 1; msb++; } }
  }
  return ((uint32_t)(msb + 127) << 23) | ((uint32_t)m & 0x7FFFFFu);
}
static uint64_t cl_u64_to_f64bits(uint64_t v)
{
  if (!v) return 0;
  int msb = 63 - __builtin_clzll(v);
  uint64_t m;
  if (msb <= 52) m = v << (52 - msb);
  else {
    int sh = msb - 52; m = v >> sh;
    uint64_t rem = v & (((uint64_t)1 << sh) - 1), half = (uint64_t)1 << (sh - 1);
    if (rem > half || (rem == half && (m & 1))) { m++; if (m >> 53) { m >>= 1; msb++; } }
  }
  return ((uint64_t)(msb + 1023) << 52) | (m & 0xFFFFFFFFFFFFFull);
}
uint32_t __aeabi_ul2f(uint64_t v) { return cl_u64_to_f32bits(v); }
uint32_t __aeabi_l2f(int64_t v) { return v < 0 ? (cl_u64_to_f32bits(0ull - (uint64_t)v) | 0x80000000u) : cl_u64_to_f32bits((uint64_t)v); }
uint64_t __aeabi_ul2d(uint64_t v) { return cl_u64_to_f64bits(v); }
uint64_t __aeabi_l2d(int64_t v) { return v < 0 ? (cl_u64_to_f64bits(0ull - (uint64_t)v) | 0x8000000000000000ull) : cl_u64_to_f64bits((uint64_t)v); }
static uint64_t cl_f32bits_to_u64(uint32_t b, int *neg)
{
  *neg = (int)(b >> 31); int e = (int)((b >> 23) & 0xFF) - 127; uint64_t m = (b & 0x7FFFFFu) | 0x800000u;
  if (e < 0) return 0; if (e > 63) return ~0ull;
  return e >= 23 ? m << (e - 23) : m >> (23 - e);
}
static uint64_t cl_f64bits_to_u64(uint64_t b, int *neg)
{
  *neg = (int)(b >> 63); int e = (int)((b >> 52) & 0x7FF) - 1023; uint64_t m = (b & 0xFFFFFFFFFFFFFull) | 0x10000000000000ull;
  if (e < 0) return 0; if (e > 63) return ~0ull;
  return e >= 52 ? m << (e - 52) : m >> (52 - e);
}
int64_t __aeabi_f2lz(uint32_t b) { int n; uint64_t u = cl_f32bits_to_u64(b, &n); if (u > 0x7FFFFFFFFFFFFFFFull) return n ? (int64_t)0x8000000000000000ull : 0x7FFFFFFFFFFFFFFFll; return n ? -(int64_t)u : (int64_t)u; }
uint64_t __aeabi_f2ulz(uint32_t b) { int n; uint64_t u = cl_f32bits_to_u64(b, &n); return n ? 0 : u; }
int64_t __aeabi_d2lz(uint64_t b) { int n; uint64_t u = cl_f64bits_to_u64(b, &n); if (u > 0x7FFFFFFFFFFFFFFFull) return n ? (int64_t)0x8000000000000000ull : 0x7FFFFFFFFFFFFFFFll; return n ? -(int64_t)u : (int64_t)u; }
uint64_t __aeabi_d2ulz(uint64_t b) { int n; uint64_t u = cl_f64bits_to_u64(b, &n); return n ? 0 : u; }
