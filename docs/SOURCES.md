# Źródła liczb w CortexLab

Każda liczba w modelach czasowych, lekcjach i opisie instrukcji pochodzi z jednego z poniższych źródeł albo jest
oznaczona jako założenie modelu. W Ustawieniach przy każdym parametrze rdzenia widać jego źródło
(`ui/js/emu/timing.js`, obiekt `PROVENANCE`), a testy w `tests/js/timing.test.js` sprawdzają model względem tych
wartości.

## Dokumentacja Arm

| Źródło | Co z niego pochodzi |
|---|---|
| Cortex-M0 Technical Reference Manual (DDI 0432), tabela 3-1 | czasy instrukcji M0: LDR/STR 2, B wykonany 3, BL 4, BX 3, POP z PC 4+N, MRS/MSR 4, DMB/DSB/ISB 4, MUL 1 lub 32 (zależnie od konfiguracji układu) |
| Cortex-M0+ Technical Reference Manual (DDI 0484), tabela 3-1 | czasy M0+: LDR/STR 2 (1 przez port I/O), B 2, BL 3, BX 2, POP z PC 3+N, MRS/MSR 3, DMB/DSB/ISB 3; opóźnienie przerwania 15 |
| Cortex-M3 Technical Reference Manual | MUL 1, MLA 2, UMULL/SMULL 3–5, UMLAL/SMLAL 4–7, SDIV/UDIV 2–12, B 1+P; tail-chaining 6 cykli |
| Cortex-M4 Technical Reference Manual (DDI 0439) z erratą 01 | MUL/MLA 1 cykl (errata poprawia tabelę), długie mnożenia 1, B 1+P, TBB/TBH 2+P, POP z PC 1+N+P, P = 1…3; nakładanie sąsiednich LDR (N odczytów = N+1 cykli), STR z przesunięciem stałym 1 cykl, LDRD/LDM bez nakładania; FPU: VADD/VMUL 1 cykl (+1 gdy wynik użyty od razu), VMLA/VFMA 3, VDIV/VSQRT 14, instrukcje całkowite wykonują się w cieniu VDIV |
| Blog Arm „A Beginner's Guide on Interrupt Latency” (2016) | opóźnienie wejścia w przerwanie: M0 16, M0+ 15, M3 12, M4 12 cykli (pamięć bez wait-state'ów); tail-chaining ok. 6 cykli |
| White paper Arm „Cortex-M for Beginners” (2017), tabela 8 | M7: typowo 12, najgorzej 14 cykli; M33: 12; M23: 15; DSP i FPU w M33 opcjonalne; M0+ ma jednocyklowy port I/O |
| Arm Cortex-M55 Software Optimization Guide (tabele latencji i wydawania instrukcji, rozdz. 3) | M55: klasy slotów i pary instrukcji 16-bitowych, kary skoków (B, BL, BX, CBZ, LE, WLS), latencje ALU/MUL/LDR/CSEL, LDM ⌊(N+1)/2⌋, wzór czasu dzielenia, FPU F16/F32/F64, takty Helium i reguły nakładania instrukcji wektorowych, gather, konflikty banków TCM |
| Arm v8-M Architecture Reference Manual (DDI 0553), pseudokod MVE | semantyka instrukcji Helium: predykacja bajtowa, VPT, LETP, StandardFPSCRValue (FZ i DN dla float32) |
| Odpowiedzi Arm na forum community.arm.com | M7: brak publicznej tabeli czasów instrukcji; poprawnie przewidziany skok zajmuje 1 cykl i może iść w parze z inną instrukcją |

## Modele potoku w GCC

Pliki `gcc/config/arm/cortex-m4.md`, `cortex-m4-fpu.md` i `cortex-m7.md` (gałąź master GCC):

- M4: ALU i mnożenie 1 cykl; wynik ALU użyty jako adres odczytu/zapisu w następnej instrukcji: +1 cykl;
  `fadds`/`fmuls` latencja 2; `fmacs` latencja 4, zajmuje FPU 3 cykle, łańcuch przez akumulator 3; `fdivs` latencja 15,
  FPU zajęte 14 cykli; VLDR 2, VSTR 1.
- M7: odczyt z pamięci latencja 2; VFMA/VMLA zajmuje FPU 1 cykl (potok); VFMA.F64 zajmuje FPU 4 cykle.

## Niezależne pomiary Cortex-M7

Mark Owen, „Cortex-M7 instruction cycle counts”, quinapalus.com/cm7cycles.html (STM32H730, 480 MHz, kod i dane
w cache, pomiar SysTickiem, średnia z 1000 przebiegów):

- latencja ALU 1, przesunięcie wyniku poprzedniej instrukcji +1;
- nie idą w parze: dwa odczyty, dwa mnożenia, dwie operacje FPU, dwie instrukcje z przesuniętym argumentem;
- MUL/UMULL latencja 2, MLA/UMLAL przez akumulator 1; UDIV 3 + ⌈s/2⌉ (s = liczba bitów znaczących wyniku);
- LDM: dwa słowa na cykl; zależność dane→adres (LDR, ADD, LDR) 3 cykle;
- F32: VADD/VMUL latencja 3, VFMA 5 (przez akumulator 3), VMLA 6, VDIV 18 (zajętość 16), VSQRT 16 (14);
- F64: VADD 4, VMUL 7, VDIV 32, VSQRT 30, VFMA 10, VMLA 11.

## Kompilatory i biblioteki

| Źródło | Co z niego pochodzi |
|---|---|
| Dokumentacja GCC (Optimize Options) | znaczenie -O0…-Ofast, `-funroll-loops`, `-fvariable-expansion-in-unroller`, `-funswitch-loops` od -O3, `-ffp-contract` (domyślnie `fast` poza trybem ISO C) |
| GCC Bugzilla 79436 | GCC dla Cortex-M4F domyślnie tworzy VFMA z `a*b+c` |
| Testy LLVM `test/CodeGen/ARM/fusedMAC.ll` | clang dla M4 i M33 nie łączy `a*b+c` w VFMA (zostawia VMUL+VADD), dla M7 łączy |
| Informacje o wydaniu clang 19 | `-Ofast` oznaczone jako przestarzałe, zalecane `-O3 -ffast-math` |
| Kod CMSIS-DSP (`third_party/CMSIS-DSP`) | opisy funkcji: pojedynczy akumulator w `arm_dot_prod_f32`, `arm_rms_f32`, `arm_mat_mult_f32`; 8 akumulatorów w `arm_fir_f32`; tablica 512 punktów w `arm_sin_f32`; SSAT/PKHBT w `arm_scale_q15`, QADD16 w `arm_add_q15`; `ARM_DSP_CONFIG_TABLES` nieobsługiwane; sprawdzanie wymiarów macierzy tylko z `ARM_MATH_MATRIX_CHECK` |
| QEMU `target/arm/tcg/mve_helper.c` i `translate-mve.c` | odniesienie przy niejasnościach pseudokodu MVE: VRMLALDAVH zaokrągla w każdym takcie, VMOV dwóch rejestrów do dwóch linii (Rt do niższej linii), VMAXA/VMINA, kolejność obrotów VCMUL/VCMLA |
| CMSIS-DSP, wersja Helium `arm_fir_f32` | bufor stanu musi mieć `numTaps + 2·blockSize − 1` elementów (skalarnie `numTaps + blockSize − 1`) |
| Dokumentacja STMicroelectronics | 5 wait-state'ów flash przy 168 MHz (STM32F4, 2,7–3,6 V); GPIO na porcie IOPORT w STM32G0 i STM32L0; rozmiary cache M7 (STM32F74x/75x 4+4 KB, F76x/77x i H74x/75x 16+16 KB, H72x/73x 32+32 KB) |

## Pomiary w CortexLab

Kilka liczb w treści zmierzono w tym repozytorium (clang 18, Cortex-M4F) i podano z tym zastrzeżeniem:

- `arm_rfft_fast_init_f32` bez LTO dołącza tablice wszystkich długości (ok. 79 KB `.rodata`), z `-flto` albo
  z `arm_rfft_fast_init_256_f32` tylko potrzebną (ok. 2,5 KB);
- maksymalny błąd `arm_sin_f32` ok. 1,9·10⁻⁵;
- clang 18 dla M0 wywołuje `__aeabi_uidiv` także dla dzielenia przez stałą (`x / 10`), dla M3 używa UMULL.

## Założenia modelu

ARM nie podaje tych wartości jedną liczbą; są edytowalne w Ustawieniach i oznaczone jako „założenie”:

- koszt wyjścia z przerwania (domyślnie równy wejściu), tail-chaining na rdzeniach innych niż M3/M4 (6 cykli),
  odłożenie kontekstu FPU przy leniwym odkładaniu (17 cykli: S0–S15 i FPSCR);
- kara za błędnie przewidziany skok na M7 (7 cykli) i pierwszy skok przy zimnym BTAC;
- P = 2 dla M3/M4 (dokumentacja podaje zakres 1…3);
- wszystkie czasy M33 (przyjęte jak M4) i czasy M7 niezmierzone w źródłach powyżej (np. VABS, VCVT, VSEL);
- M55: kara za skok przez zapis PC (LDR PC, POP {PC}, TBB: 3 cykle), zegar 800 MHz (STM32N6);
- czas dzielenia na M3/M4 w zakresie 2–12 cykli zależny od liczby bitów argumentów;
- model pamięci: wait-state'y, rozmiar ART, kara za chybienie cache.
