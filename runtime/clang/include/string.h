/* CortexLab — minimalny string.h dla buildów clang bez newlib */
#ifndef CL_MIN_STRING_H
#define CL_MIN_STRING_H
#include <stddef.h>
void *memcpy(void *, const void *, size_t); void *memmove(void *, const void *, size_t);
void *memset(void *, int, size_t); int memcmp(const void *, const void *, size_t); size_t strlen(const char *);
#endif
