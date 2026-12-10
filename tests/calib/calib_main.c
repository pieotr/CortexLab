/*
 * CortexLab — program uruchamiający mikrobenchmarki kalibracyjne (calib.c). Opis: docs/calibration.md.
 *
 * W emulatorze CortexLab (-DCL_SIM=1, runtime/cl_startup.c + cl_harness.c): każdy wynik trafia do zakładki
 * wyników jako osobna wartość (CL_OUTPUT_I32) o nazwie przypadku.
 * W projekcie STM32CubeIDE (bez CL_SIM): wyniki zostają w tablicy calib_cycles[] (odczyt debuggerem: Expressions /
 * Live Expressions albo „p/u *calib_cycles@calib_count” w GDB), nazwy w calib_names[]. Z -DCALIB_PRINTF=1 są też
 * wypisywane przez printf (np. przekierowany na SWO albo UART w _write()). Gotowy program na płytkę bez CubeIDE
 * (wszystkie przebiegi, powtórzenia, odczyt przez ST-LINK jednym poleceniem): tests/calib/board.py.
 * -DCALIB_DISOOFP=1 (Cortex-M4 i Cortex-M33): przed drugim przebiegiem ustawia ACTLR.DISOOFP (bit 9) — instrukcje
 * FPU przestają kończyć się poza kolejnością względem instrukcji całkowitych (TRM Cortex-M4 r0p1, 4.3.1; TRM
 * Cortex-M33 r0p4, B2.2). Cortex-M7 nie ma tego bitu (tam bit 9 jest zarezerwowany), więc na M7 opcja nic nie robi.
 * Różnica vfma_2alu / vfma_ldr_alu z i bez tej opcji pokazuje, ile pracy całkowitej wykonuje się „w cieniu” VFMA.
 */
#include <stdint.h>
#include "calib.h"
#ifdef CL_SIM
#  include "cl_harness.h"
#endif
#if defined(CALIB_PRINTF) && CALIB_PRINTF
#  include <stdio.h>
#endif

volatile uint32_t calib_count; /* liczba przypadków z ostatniego przebiegu */

int main(void)
{
#if defined(__ARM_FP) && !defined(CL_SIM)
  /* pusty projekt CubeIDE nie włącza FPU (w CortexLab robi to runtime/cl_startup.c): CPACR, CP10 i CP11 */
  (*(volatile uint32_t *)0xE000ED88u) |= 0xFu << 20;
  __asm volatile("dsb\n\tisb" ::: "memory");
#endif
  (void)calib_run(); /* rozgrzewka: pamięć podręczna / akcelerator flash (ART), predykcja pobierania */
#if defined(CALIB_DISOOFP) && CALIB_DISOOFP && !defined(__ARM_ARCH_6M__)
  {
    /* CPUID.PARTNO: 0xC24 = Cortex-M4, 0xD21 = Cortex-M33 (tylko one mają ACTLR.DISOOFP) */
    const uint32_t part = ((*(volatile uint32_t *)0xE000ED00u) >> 4) & 0xFFFu;
    if (part == 0xC24u || part == 0xD21u) {
      (*(volatile uint32_t *)0xE000E008u) |= 1u << 9; /* ACTLR.DISOOFP */
      __asm volatile("dsb\n\tisb" ::: "memory");
    }
  }
#endif
  calib_count = (uint32_t)calib_run();
#ifdef CL_SIM
  for (uint32_t i = 0; i < calib_count; i++) CL_OUTPUT_I32(calib_names[i], &calib_cycles[i], 1);
#endif
#if defined(CALIB_PRINTF) && CALIB_PRINTF
  printf("calib: %u przypadkow, cykle dla %d kopii (N2-N1)\n", (unsigned)calib_count, CALIB_N2 - CALIB_N1);
  for (uint32_t i = 0; i < calib_count; i++)
    printf("%-14s %5u  (%u.%02u/kopie)\n", calib_names[i], (unsigned)calib_cycles[i],
           (unsigned)(calib_cycles[i] / (CALIB_N2 - CALIB_N1)),
           (unsigned)(calib_cycles[i] % (CALIB_N2 - CALIB_N1) * 100u / (CALIB_N2 - CALIB_N1)));
#endif
#ifdef CL_SIM
  return 0;
#else
  for (;;) {
  } /* zatrzymaj debugger tutaj i odczytaj calib_cycles[] */
#endif
}
