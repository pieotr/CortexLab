/*
 * CortexLab — mikrobenchmarki kalibracyjne potoku (M0, M0+, M3, M4, M33; kompilują się też dla M7 i M55).
 * Opis, oczekiwane wyniki i sposób uruchomienia na płytce: docs/calibration.md.
 *
 * Każdy przypadek to fragment asemblera powtórzony CALIB_N1 i CALIB_N2 razy między dwoma odczytami DWT->CYCCNT.
 * Wynik = (cykle dla N2 kopii) − (cykle dla N1 kopii), czyli koszt CALIB_N2 − CALIB_N1 = 16 kopii bez narzutu
 * pomiaru i bez efektów brzegowych. Cykle na jedną kopię = wynik / 16. Przypadki „pętla” mierzą tak samo pętlę
 * wykonaną N1 i N2 razy.
 */
#ifndef CALIB_H
#define CALIB_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define CALIB_N1 4
#define CALIB_N2 20
#ifndef CALIB_MAX
#  define CALIB_MAX 128 /* górna granica liczby przypadków (faktyczna: calib_ncases); g474_cases.h: 384 */
#endif

/* liczba przypadków na tym rdzeniu (zależy od -mcpu/-mfpu: Thumb-2, DSP, FPU) */
extern const uint32_t calib_ncases;
/* nazwy przypadków (indeks jak w calib_cycles); NULL kończy listę */
extern const char *const calib_names[];
/* te same nazwy jako jeden blok we flashu: "alu\0alu_pair\0…\0\0" (czyta go tests/calib/board.py) */
extern const char calib_name_blob[];
extern const uint32_t calib_name_blob_size;
/* wyniki ostatniego calib_run(): cykle dla CALIB_N2 − CALIB_N1 kopii, calib_ncases elementów */
extern volatile uint32_t calib_cycles[];
/* bufor danych dla odczytów i zapisów (wyrównany do 8 bajtów) */
extern uint32_t calib_buf[64];

/* Uruchamia wszystkie przypadki dostępne na tym rdzeniu; zwraca ich liczbę. Wymaga włączonego DWT->CYCCNT
 * (M3 i nowsze) i włączonego FPU (CPACR), jeśli rdzeń go ma. Na M0/M0+ (bez CYCCNT) zobacz calib_main.c. */
int calib_run(void);

#ifdef __cplusplus
}
#endif
#endif /* CALIB_H */
