#include "cl_harness.h"
#include <stdint.h>
volatile uint32_t ticks, tim_count, nest_seen; volatile float acc_f;
void SysTick_Handler(void) { ticks++; for (volatile int i = 0; i < 20; i++) { } }
void TIM2_IRQHandler(void) { tim_count++; acc_f += 1.5f; if (*(volatile uint32_t *)0xE000ED04u & 0x1FFu) nest_seen = *(volatile uint32_t *)0xE000ED04u & 0x1FFu; }
__attribute__((section(".isr_vector.irq"), used)) void (* const cl_irq_table[])(void) = { [28] = TIM2_IRQHandler };
CL_NOINLINE float work(const float *a, int n) { float s = 0; for (int i = 0; i < n; i++) s += a[i] * a[i] + (float)i; return s; }
float buf[256];
int main(void)
{
  for (int i = 0; i < 256; i++) buf[i] = (float)i * 0.01f;
  *(volatile uint8_t *)(0xE000ED23u) = 0xF0;            /* SysTick: najniższy priorytet */
  *(volatile uint32_t *)0xE000E014u = 999;
  *(volatile uint32_t *)0xE000E018u = 0;
  *(volatile uint32_t *)0xE000E010u = 7;
  CL_BENCH_BEGIN(0, "work");
  float r = work(buf, 256);
  CL_BENCH_END(0);
  uint32_t t0 = ticks;
  while (ticks < t0 + 3) __asm volatile ("wfi");
  uint32_t o[4] = { ticks, tim_count, nest_seen, 0 };
  CL_OUTPUT_F32("r", &r, 1);
  CL_OUTPUT(("o"), o, 3, CL_T_U32);
  return 0;
}
