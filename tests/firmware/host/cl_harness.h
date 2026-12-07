/* host shim: CL_OUTPUT_* prints values for comparison with the emulator */
#ifndef CL_HARNESS_H
#define CL_HARNESS_H
#include <stdint.h>
#include <stdio.h>
#define CL_NOINLINE __attribute__((noinline))
#define CL_KEEP __attribute__((used))
static inline void cl__out_i(const char *n, const int32_t *p, int c){ printf("%s", n); for(int i=0;i<c;i++) printf(" %d", p[i]); printf("\n"); }
static inline void cl__out_f(const char *n, const float *p, int c){ printf("%s", n); for(int i=0;i<c;i++) printf(" %.9g", (double)p[i]); printf("\n"); }
static inline void cl__out_q(const char *n, const int16_t *p, int c){ printf("%s", n); for(int i=0;i<c;i++) printf(" %d", p[i]); printf("\n"); }
#define CL_OUTPUT_I32(n,p,c) cl__out_i(n,(const int32_t*)(p),c)
#define CL_OUTPUT_F32(n,p,c) cl__out_f(n,(const float*)(p),c)
#define CL_OUTPUT_Q15(n,p,c) cl__out_q(n,(const int16_t*)(p),c)
#define CL_BENCH_BEGIN(id,name) ((void)0)
#define CL_BENCH_END(id) ((void)0)
static inline uint32_t __SMLAD(uint32_t x, uint32_t y, uint32_t acc){ return acc + (int32_t)(int16_t)x*(int16_t)y + (int32_t)(int16_t)(x>>16)*(int16_t)(y>>16); }
static inline int32_t cl_read_q15x2(const int16_t *p){ int32_t v; __builtin_memcpy(&v,p,4); return v; }
#define __SSAT(x,n) ({ int32_t _v=(x), _mx=(1<<((n)-1))-1, _mn=-(1<<((n)-1)); _v>_mx?_mx:(_v<_mn?_mn:_v); })
#endif
