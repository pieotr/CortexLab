/*
 * CortexLab — program kalibracyjny NUCLEO-G474RE: interfejs między g474.c (fazy, blok wyników, UART) i g474_kernels.c
 * (obciążenia fazy H: kernele C i funkcje CMSIS-DSP). Opis: docs/calibration.md, „NUCLEO-G474RE”.
 */
#ifndef G474_H
#define G474_H

#include <stdint.h>

/* liczba kerneli fazy H (g474_kernels.c: g4_kern_run[], nazwy w g4_kern_names) */
#define G4_NKERN 12u

typedef void (*g4_kern_fn)(void);
/* kernele: każdy czyta przygotowane dane wejściowe i zapisuje wynik w swoim buforze */
extern const g4_kern_fn g4_kern_run[G4_NKERN];
/* nazwy jedna po drugiej, każda zakończona zerem (jak calib_name_blob) */
extern const char g4_kern_names[];
extern const uint32_t g4_kern_names_size;
/* dane wejściowe kernela k (generator LCG, zawsze te same), poza pomiarem */
void g4_kern_prepare(uint32_t k);
/* suma kontrolna wyniku kernela k: FNV-1a po słowach 32-bit wyniku */
uint32_t g4_kern_checksum(uint32_t k);

#endif /* G474_H */
