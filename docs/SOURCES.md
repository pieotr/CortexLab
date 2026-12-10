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
| Cortex-M3 Technical Reference Manual r2p0 (DDI 0337G), rozdz. 1.4 „Prefetch Unit”, 1.5 „Branch target forwarding”, rys. 1-2 | skoki PC + stała (B, B&lt;war&gt;, CBZ, BL) i przez LR (BX LR) są „forwardowane” z dekodowania, cykl przed wykonaniem; skoki liczone w ALU nie są („ALU branch not forwarded”), skoki przez odczyt dostają adres z LSU. Stąd w modelu P = 1 / 2 / 3. Kopia: [arm.com DDI0337G](https://developer.arm.com/documentation/ddi0337/g) |
| Cortex-M3 Technical Reference Manual (100165, r2p1), tabela 3-1 i rozdz. 3.3.2 | MUL 1, MLA 2, UMULL/SMULL 3–5, UMLAL/SMLAL 4–7 (wcześniejsze zakończenie dla małych argumentów), SDIV/UDIV 2–12, B 1+P, ISB 1+P; LDR PC co najmniej 5 cykli, TBB/TBH co najmniej 6; STREX nakłada się jak LDR; niewyrównany LDR/STR +1 albo +2; tail-chaining 6 cykli |
| Cortex-M4 Technical Reference Manual (DDI 0439) z erratą 01 | MUL/MLA 1 cykl (errata poprawia tabelę), długie mnożenia 1, B 1+P, POP z PC 1+N+P, P = 1…3; rozdz. 3.3.3 (jak 3.3.2 w M3): LDR PC 5, TBB/TBH 6 (tabela 3-1 podaje skrótowo 2+P), nakładanie sąsiednich LDR (N odczytów = N+1 cykli), STR z przesunięciem stałym 1 cykl, LDRD/LDM bez nakładania; FPU (tabela 7-1): VADD/VMUL 1 cykl (+1 gdy wynik użyty od razu), VMLA/VFMA 3, VDIV/VSQRT 14, VLDR 2, VSTR 2, VMOV rejestr rdzenia ↔ rejestr S 2, połówka D 1, VMRS/VMSR 1, instrukcje całkowite wykonują się w cieniu VDIV (uwaga 1), +1 gdy wynik zużywa następna instrukcja (uwaga 2), akumulator VMLA/VFMA czytany cykl później (uwaga 3); rozdz. 3.3.3: adres zależny od wyniku poprzedniej instrukcji ALU +1 („There is no forwarding path”), LDR Rx,[PC,#imm] może kosztować cykl więcej; tabela 4-2: ACTLR.DISOOFP (bit 9) wyłącza kończenie instrukcji FPU poza kolejnością względem całkowitych, czyli domyślnie (0) instrukcje całkowite biegną w cieniu każdej instrukcji FPU. Wersja r0p1 (100166_0001_00): [arm.com](https://developer.arm.com/documentation/100166/0001/), tabela FPU: [FPU instruction set table](https://developer.arm.com/documentation/100166/0001/Floating-Point-Unit/FPU-functional-description/FPU-instruction-set-table) |
| Blog Arm „A Beginner's Guide on Interrupt Latency” (2016) | opóźnienie wejścia w przerwanie: M0 16, M0+ 15, M3 12, M4 12 cykli (pamięć bez wait-state'ów); tail-chaining ok. 6 cykli |
| White paper Arm „Cortex-M for Beginners” (2017), tabela 8 | M7: typowo 12, najgorzej 14 cykli; M33: 12; M23: 15; DSP i FPU w M33 opcjonalne; M0+ ma jednocyklowy port I/O |
| Arm Cortex-M55 Software Optimization Guide (tabele latencji i wydawania instrukcji, rozdz. 3) | M55: klasy slotów i pary instrukcji 16-bitowych, kary skoków (B, BL, BX, CBZ, LE, WLS), latencje ALU/MUL/LDR/CSEL, LDM ⌊(N+1)/2⌋, wzór czasu dzielenia, FPU F16/F32/F64, takty Helium i reguły nakładania instrukcji wektorowych, gather, konflikty banków TCM |
| Arm v8-M Architecture Reference Manual (DDI 0553), pseudokod MVE | semantyka instrukcji Helium: predykacja bajtowa, VPT, LETP, StandardFPSCRValue (FZ i DN dla float32) |
| Odpowiedzi Arm na forum community.arm.com | M7: brak publicznej tabeli czasów instrukcji; poprawnie przewidziany skok zajmuje 1 cykl i może iść w parze z inną instrukcją; M4F (Joseph Yiu): czasy FPU według tabeli TRM, „most FPU instruction range from 1 to 3 clock cycles (except divide)” |
| Karta katalogowa Cortex-M33 i Cortex-M33 Generic User Guide (r1p0) | M33: trzyetapowy potok, „limited dual issue” par instrukcji 16-bitowych, kolejka 5 instrukcji 16-bitowych; brak tabel czasów i reguł parowania (dlatego model M33 = M4, parowanie niemodelowane) |
| Cortex-M33 Technical Reference Manual r0p4 (100230_0004_00_en), rozdz. B2.2 „Auxiliary Control Register” | M33: ACTLR.DISOOFP (bit 9) jak w M4, ACTLR.DISFOLD (bit 2) wyłącza dual issue; przebiegi kalibracji na płytce z tymi bitami ([calibration.md](calibration.md)) |
| Cortex-M3 TRM (100165) i Cortex-M4 TRM (100166), rozdz. 4.3.1 „Auxiliary Control Register”; CMSIS `core_cm7.h` (bity `SCnSCB_ACTLR`) | ACTLR.DISFOLD (bit 2) wyłącza składanie IT na M3/M4; M7 nie ma DISOOFP (bit 9 zarezerwowany, jego ACTLR ma inne bity: DISFOLD, DISDI, DISBTACREAD …), więc kalibracja M7 ma tylko przebieg zwykły |
| White paper Arm „DSP capabilities of Cortex-M4 and Cortex-M7” (2016), rys. 4 i 8 | wyniki CMSIS-DSP (bez podanego kompilatora, wersji biblioteki i pamięci), używane tylko do porównania rzędu wielkości: M4 RFFT F32 32…1024: 1697, 3487, 5909, 14285, 30457, 55538 cykli; CFFT Q31: 2577, 5282, 13823, 28000, 69253, 139898; M3 CFFT Q31: 3374…187204 |

## Modele potoku w GCC

Pliki `gcc/config/arm/cortex-m4.md`, `cortex-m4-fpu.md` i `cortex-m7.md` (gałąź master GCC):

- M4: ALU i mnożenie 1 cykl; wynik ALU użyty jako adres odczytu/zapisu w następnej instrukcji: +1 cykl;
  `fadds`/`fmuls` latencja 2; `fmacs` latencja 4, zajmuje FPU 3 cykle, łańcuch przez akumulator 3; `fdivs` latencja 15,
  FPU zajęte 14 cykli; VLDR 2 (nakłada się z sąsiednim odczytem jak LDR), VSTR 1. Komentarz w `cortex-m4-fpu.md`:
  „Integer instructions following multiply-accumulate instructions complete out-of-order”. Opis potoku FPU M4 zmienił
  Terry Guo (Arm) w 2013 r. (commit [dad89f7c03](https://github.com/gcc-mirror/gcc/commit/dad89f7c03), r198084):
  wcześniej VMLA blokowała cały rdzeń na 3 cykle, VLDR nie nakładał się, VSTR miał 2 cykle.
  [cortex-m4-fpu.md](https://github.com/gcc-mirror/gcc/blob/master/gcc/config/arm/cortex-m4-fpu.md),
  [cortex-m4.md](https://github.com/gcc-mirror/gcc/blob/master/gcc/config/arm/cortex-m4.md).
- M7: odczyt z pamięci latencja 2; VFMA/VMLA zajmuje FPU 1 cykl (potok); VFMA.F64 zajmuje FPU 4 cykle.

LLVM (`llvm/lib/Target/ARM/ARMScheduleM4.td`, `ARMProcessors.td`): M4 i M33 mają ten sam model (`CortexM4Model`)
i cechy `FeatureHasSlowFPVMLx`/`FeatureHasSlowFPVFMx` (clang nie tworzy VMLA/VFMA, bo VMUL + VADD jest szybsze);
VFMA latencja 3, VLDR 2, VSTR 1. [ARMScheduleM4.td](https://github.com/llvm/llvm-project/blob/main/llvm/lib/Target/ARM/ARMScheduleM4.td)

## Niezależne pomiary Cortex-M3/M4

- Forum RealWorldTech, wątek „Understanding Cortex M4F instructions timing” (2020,
  [realworldtech.com/forum/?threadid=192032](https://www.realworldtech.com/forum/?threadid=192032)), pomiary
  Michaela S. na STM32F303 (kod w SRAM bez wait-state'ów i we flashu z 2 WS): filtr FIR z VFMA ok. 1,3× wolniejszy
  niż z VMUL + VADD przy tym samym kodzie źródłowym; kilka VLDR pod rząd zajmuje mniej niż 2 cykle każdy; rdzeń jest
  wrażliwy na wyrównanie 32-bitowych instrukcji. Wilco Dijkstra (Arm): VFMA i VMUL + VADD mają tę samą latencję
  i przepustowość, ale rozbicie zwalnia jedno miejsce wydawania na każdą operację.
- Biblioteka modm, strojenie pętli opóźniającej `SUBS` + wykonany `BPL` dla każdej rodziny STM32
  ([src/modm/platform/core/stm32/module.lb](https://github.com/modm-io/modm/blob/develop/src/modm/platform/core/stm32/module.lb),
  komentarze „tested on …”): **3 cykle** na obrót na M4 z kodem w pamięci na magistrali ICode (G476 „in RAM”,
  F334/F303 w CCM RAM), na M33 (H563, L552, U385, U575 w RAM) i na M0+ (C031, L031, G072, U083); **4 cykle** na M4
  i M3 z kodem w SRAM na magistrali System (F401/F411/F446, L432 SRAM1, F103, F207, L152) i na M0 (F071); 6 na L4R5.
  Stąd P = 1 dla skoków PC + stała na M3/M4/M33 (zgodne z opisem branch forwarding w TRM M3) i dodatkowy cykl na skok
  przy pobieraniu instrukcji przez magistralę System, którego model nie liczy.
- ST AN4841 (rev. 2), tabela 5: czasy CMSIS-DSP CFFT Q15/Q31 na STM32F4/F3/F7 z MDK-ARM 5.14, flash z ART; podane
  tylko jako tło (inny kompilator i pamięć z wait-state'ami).

Zestaw `tests/calib` ([calibration.md](calibration.md)) pozwala zmierzyć te same przypadki na własnej płytce.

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
| Pliki SVD z STM32CubeCLT 1.21 (`STMicroelectronics_CMSIS_SVD`) i podręczniki referencyjne (RM0440 G4, RM0481 H5, RM0433 i RM0455 H7) | adresy i wartości FLASH_ACR po resecie dla F0, F1, F2, F3, F4, F7, G0, C0, G4, L0, L1, L4, L5, U0, U5, H5, H7, WB, WL, WBA, U3 (LATENCY po resecie: G4 1, H5 3, H74x 7, H7A3 3, WBA i U3 1, reszta 0); bit FLASH_ACR.EMPTY (16) w C0, G0, U0, WB, WL; RCC_CR.HSIDIV (bity 4:3) i HSIDIVF (bit 5) w H5 i H7; 0 WS przy 16 MHz w zakresie napięcia po resecie: HSI16 w G4, HSI/4 w H5 i H7 — tabela w [calibration.md](calibration.md#wait-statey-i-zegar-po-resecie) |
| UM2237 (STM32CubeProgrammer) i UM2576 (ST-LINK GDB server) | polecenia `board.py`: `-c port=SWD mode=HOTPLUG/UR/NORMAL`, `-r32`, `-w32` z kilkoma słowami, `-w` + `-v`, `-rst`, format wyniku `-r32` i informacji o połączeniu; `ST-LINK_gdbserver -p -d -s -e -cp`, `monitor reset` (reset z zatrzymaniem na wektorze resetu) |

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
- M3/M4/M33: POP/LDM z PC P = 3 (jak LDR PC), +1 za 32-bitowy cel skoku pod adresem 4n+2 (TRM wymienia wyrównanie
  celu jako czynnik P, bez liczby);
- M3/M4: MRS/MSR i DMB/DSB 1 cykl (dokumentacja: „1 albo 2” i 1+B), VSTR 1 cykl (GCC; tabela TRM M4 podaje 2),
  odczyt z zapisem bazy nie nakłada się z poprzednim LDR, próg wcześniejszego zakończenia długich mnożeń na M3
  (oba argumenty w ±2¹⁶);
- wszystkie czasy M33 (przyjęte jak M4) i czasy M7 niezmierzone w źródłach powyżej (np. VABS, VCVT, VSEL);
- M55: kara za skok przez zapis PC (LDR PC, POP {PC}, TBB: 3 cykle), zegar 800 MHz (STM32N6);
- czas dzielenia na M3/M4 w zakresie 2–12 cykli zależny od liczby bitów argumentów;
- model pamięci: wait-state'y, rozmiar ART, kara za chybienie cache.
