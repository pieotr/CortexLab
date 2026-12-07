/* CortexLab — minimalny startup dla buildów benchmarkowych (bez HAL).
 * Włącza FPU, kopiuje .data, zeruje .bss, woła konstruktory, potem main(). */
#include <stdint.h>
#include "cl_harness.h"

extern uint32_t _estack, _sidata, _sdata, _edata, _sbss, _ebss;
extern void (*__preinit_array_start[])(void);
extern void (*__preinit_array_end[])(void);
extern void (*__init_array_start[])(void);
extern void (*__init_array_end[])(void);
int main(void);

void Reset_Handler(void) __attribute__((noreturn, used));
void cl_Default_Handler(void) __attribute__((used));
void cl_HardFault(void) __attribute__((used));
#define CL_WEAK_HANDLER(n) void n(void) __attribute__((weak, alias("cl_Default_Handler")))
void HardFault_Handler(void) __attribute__((weak, alias("cl_HardFault")));
CL_WEAK_HANDLER(NMI_Handler);
CL_WEAK_HANDLER(MemManage_Handler);
CL_WEAK_HANDLER(BusFault_Handler);
CL_WEAK_HANDLER(UsageFault_Handler);
CL_WEAK_HANDLER(SVC_Handler);
CL_WEAK_HANDLER(DebugMon_Handler);
CL_WEAK_HANDLER(PendSV_Handler);
CL_WEAK_HANDLER(SysTick_Handler);

void cl_Default_Handler(void) { CL__SIM1(0x01, 1); for (;;) { } }
void cl_HardFault(void) { CL__SIM1(0x01, 3); for (;;) { } }

/* 16 wyjątków systemowych; tablica przerwań zewnętrznych (IRQ0…) jest generowana przez CortexLab
 * w sekcji .isr_vector.irq zaraz za nią (patrz cl_main.c), więc numery IRQ są jak w STM32. */
__attribute__((section(".isr_vector"), used))
void (* const cl_vector_table[16])(void) = {
  (void (*)(void))(&_estack), Reset_Handler, NMI_Handler, HardFault_Handler,
  MemManage_Handler, BusFault_Handler, UsageFault_Handler, 0, 0, 0, 0,
  SVC_Handler, DebugMon_Handler, 0, PendSV_Handler, SysTick_Handler
};

void Reset_Handler(void)
{
#if defined(__ARM_FP)
  (*(volatile uint32_t *)0xE000ED88u) |= (0xFu << 20);   /* CPACR: CP10, CP11 full access */
  __asm volatile ("dsb\n\tisb" ::: "memory");
#endif
  volatile uint32_t *src = &_sidata, *dst = &_sdata;
  while (dst < &_edata) *dst++ = *src++;
  for (dst = &_sbss; dst < &_ebss;) *dst++ = 0;
  for (void (**f)(void) = __preinit_array_start; f < __preinit_array_end; f++) (*f)();
  for (void (**f)(void) = __init_array_start; f < __init_array_end; f++) (*f)();
  cl_dwt_init();
  int rc = main();
  cl_exit(rc);
}
