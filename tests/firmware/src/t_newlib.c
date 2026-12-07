/* funkcje z newlib-nano / libm / libgcc używane typowo w firmware */
#include "cl_harness.h"
#include <stdint.h>
#include <string.h>
#include <math.h>
#include <stdlib.h>
float F[64]; int nf;
#define PF(v) (F[nf++] = (float)(v))
volatile float vin = 0.73f; volatile double din = 1.234567; volatile int64_t lin = -98765432123LL; volatile uint32_t uin = 4000000123u;
static int cmp(const void *a, const void *b) { return *(const int *)a - *(const int *)b; }
int main(void)
{
  char a[40], b[40]; memset(a, 'x', sizeof a); memcpy(b, "ARM Cortex-M newlib test", 25);
  memmove(a + 3, b, 25); PF(strlen(a + 3)); PF(memcmp(a + 3, b, 25)); PF(strcmp("abc", "abd"));
  float x = vin; double d = din;
  PF(sinf(x)); PF(cosf(x)); PF(expf(x)); PF(logf(x + 1.0f)); PF(sqrtf(x)); PF(atan2f(x, 0.4f)); PF(powf(x, 2.5f)); PF(fabsf(-x)); PF(floorf(x * 10.0f)); PF(roundf(x * 3.0f));
  PF(sin(d)); PF(exp(d)); PF(log(d)); PF(sqrt(d)); PF(pow(d, 1.7)); PF(fmod(d * 10.0, 3.0));
  int64_t l = lin; PF((float)(l / 1000)); PF((float)(l % 1000)); PF((float)((uint64_t)l >> 7 & 0xFFFF)); PF((float)(l * 3 / 7));
  uint32_t u = uin; PF((float)(u / 13u)); PF((float)(u % 13u)); PF((float)((int32_t)u / -17)); PF((float)(d * 1e3)); PF((float)(int)(x * -1000.0f));
  int arr[9] = { 5, 3, 9, 1, 7, 2, 8, 6, 4 }; qsort(arr, 9, sizeof(int), cmp); for (int i = 0; i < 9; i++) PF(arr[i]);
  PF(atoi("12345")); PF(strtol("-0x1F", 0, 16)); PF(abs(-42));
  CL_OUTPUT_F32("F", F, nf);
  return 0;
}
