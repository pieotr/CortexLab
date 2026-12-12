/* CortexLab: typ i funkcje wzorca (program na komputerze, tryb dokładności).
 *
 * cl_real to binary128 (__float128, 113 bitów mantysy), gdy kompilator go ma (GCC i clang na x86-64, MinGW);
 * inaczej long double (np. 80 bitów x87 albo binary128 na aarch64 Linux). CL_REAL_MANT mówi, ile bitów mantysy
 * ma cl_real naprawdę; CortexLab pokazuje to przy wynikach.
 *
 * Funkcje: cl_sin, cl_cos, cl_tan, cl_asin, cl_acos, cl_atan, cl_atan2, cl_sinh, cl_cosh, cl_tanh, cl_exp, cl_exp2,
 * cl_expm1, cl_log, cl_log2, cl_log10, cl_log1p, cl_pow, cl_sqrt, cl_cbrt, cl_hypot, cl_fabs, cl_floor, cl_ceil,
 * cl_round, cl_trunc, cl_fmod, cl_fmin, cl_fmax, cl_ldexp. Stałe: CL_PI, CL_2PI, CL_PI_2, CL_E, CL_SQRT2, CL_LN2.
 * Stała ułamkowa z pełną precyzją: CL_R(0.1) (samo 0.1 to double, czyli 53 bity). */
#ifndef CL_REF_H
#define CL_REF_H

#include <float.h>
#include <stdint.h>

#if defined(__SIZEOF_FLOAT128__) && !defined(CL_REF_NO_QUADMATH)
#  include <quadmath.h>
typedef __float128 cl_real;
#  define CL_REAL_NAME "__float128"
#  define CL_REAL_MANT 113
#  define CL_R(x) x##Q
#  define CL__F(f) f##q
#else
#  include <math.h>
typedef long double cl_real;
#  define CL_REAL_NAME "long double"
#  define CL_REAL_MANT LDBL_MANT_DIG
#  define CL_R(x) x##L
#  define CL__F(f) f##l
#endif

#define CL_PI CL_R(3.14159265358979323846264338327950288)
#define CL_2PI CL_R(6.28318530717958647692528676655900577)
#define CL_PI_2 CL_R(1.57079632679489661923132169163975144)
#define CL_E CL_R(2.71828182845904523536028747135266250)
#define CL_SQRT2 CL_R(1.41421356237309504880168872420969808)
#define CL_LN2 CL_R(0.693147180559945309417232121458176568)

#define CL__U(name) \
  static inline cl_real cl_##name(cl_real x) { return CL__F(name)(x); }
#define CL__B(name) \
  static inline cl_real cl_##name(cl_real x, cl_real y) { return CL__F(name)(x, y); }
CL__U(sin)
CL__U(cos)
CL__U(tan)
CL__U(asin)
CL__U(acos)
CL__U(atan)
CL__U(sinh)
CL__U(cosh)
CL__U(tanh)
CL__U(exp)
CL__U(exp2)
CL__U(expm1)
CL__U(log)
CL__U(log2)
CL__U(log10)
CL__U(log1p)
CL__U(sqrt)
CL__U(cbrt)
CL__U(fabs)
CL__U(floor)
CL__U(ceil)
CL__U(round)
CL__U(trunc)
CL__B(atan2)
CL__B(pow)
CL__B(hypot)
CL__B(fmod)
CL__B(fmin)
CL__B(fmax)
static inline cl_real cl_ldexp(cl_real x, int e) { return CL__F(ldexp)(x, e); }
#undef CL__U
#undef CL__B

#endif
