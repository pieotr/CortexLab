/* CortexLab — minimalny startup dla buildów benchmarkowych (bez HAL).
 * Włącza FPU (i bufor pętli LOB na Armv8.1-M), kopiuje .data, zeruje .bss, woła konstruktory, potem main(). */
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
#if defined(__ARM_FP) || (defined(__ARM_FEATURE_MVE) && __ARM_FEATURE_MVE > 0)
  (*(volatile uint32_t *)0xE000ED88u) |= (0xFu << 20);   /* CPACR: CP10, CP11 full access (FPU i Helium) */
  __asm volatile ("dsb\n\tisb" ::: "memory");
#endif
#if defined(__ARM_ARCH_8_1M_MAIN__) || defined(CL_LOB)
  /* Armv8.1-M (Cortex-M55): bufor pętli i skoków (LOB) jest po resecie wyłączony (M55 TRM 101051,
   * rozdz. 5.6 „Enabling the branch cache”), a model czasów zakłada go włączonego. Tak samo robi
   * SystemInit w CMSIS (system_ARMCM55.c): SCB->CCR |= SCB_CCR_LOB_Msk (bit 19), potem DSB i ISB.
   * GCC 14 nie definiuje __ARM_ARCH_8_1M_MAIN__, więc CortexLab podaje -DCL_LOB=1 dla takich rdzeni. */
  (*(volatile uint32_t *)0xE000ED14u) |= (1u << 19);     /* SCB->CCR.LOB */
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
