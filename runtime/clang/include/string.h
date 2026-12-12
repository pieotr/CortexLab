/* CortexLab — minimalny string.h dla buildów clang bez newlib */
#ifndef CL_MIN_STRING_H
#define CL_MIN_STRING_H
#include <stddef.h>
void *memcpy(void *, const void *, size_t); void *memmove(void *, const void *, size_t);
void *memset(void *, int, size_t); int memcmp(const void *, const void *, size_t); size_t strlen(const char *);
/* Kod użytkownika i CMSIS-DSP kompilujemy z -ffreestanding (clang nie zamienia wtedy pętli na wywołania
 * memmove/memset z prostego runtime). -ffreestanding oznacza jednak -fno-builtin: memcpy(&v, p, 4) z read_q15x2
 * zostałoby wywołaniem funkcji zamiast jednego LDR. Wersje __builtin_ rozwija kompilator, jak w zwykłym buildzie;
 * przy zmiennej długości i tak wołają memcpy/memset z runtime. Własną funkcję o tej nazwie zdefiniuj po
 * #define CL_NO_BUILTIN_MEM albo bez dołączania string.h. */
#ifndef CL_NO_BUILTIN_MEM
#define memcpy(d, s, n) __builtin_memcpy((d), (s), (n))
#define memmove(d, s, n) __builtin_memmove((d), (s), (n))
#define memset(d, c, n) __builtin_memset((d), (c), (n))
#define memcmp(a, b, n) __builtin_memcmp((a), (b), (n))
#define strlen(s) __builtin_strlen((s))
#endif
#endif
