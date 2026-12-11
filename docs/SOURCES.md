# Źródła liczb w CortexLab

Każda liczba w modelach czasowych, lekcjach i opisie instrukcji pochodzi z jednego z poniższych źródeł albo jest
oznaczona jako założenie modelu. W Ustawieniach przy każdym parametrze rdzenia widać jego źródło
(`ui/js/emu/timing.js`, obiekt `PROVENANCE`), a testy w `tests/js/timing.test.js` sprawdzają model względem tych
wartości.

## Dokumentacja Arm

| Źródło | Co z niego pochodzi |
|---|---|
| Cortex-M0 Technical Reference Manual (DDI 0432C), tabela 3-1 i rozdz. 3.6.1 | czasy instrukcji M0: LDR/STR 2, LDM/STM/PUSH/POP 1+N, B wykonany 3, BL 4, BX/BLX 3, POP z PC 4+N, MRS/MSR 4, DMB/DSB/ISB 4, WFI/WFE 2, MUL 1 lub 32 (zależnie od konfiguracji układu); rozdz. 3.6.1: late arrival i tail-chaining są zaimplementowane (bez liczby cykli) |
| Cortex-M0+ Technical Reference Manual (DDI 0484C), tabela 3-1 i rozdz. 3.6.1 | czasy M0+: LDR/STR 2 (1 przez port I/O), B 2, BL 3, BX/BLX 2, POP z PC 3+N, MRS/MSR 3, DMB/DSB/ISB 3, WFI/WFE 2; rozdz. 3.6.1: opóźnienie przerwania w najgorszym przypadku 15 cykli (0 WS, bez *jitter suppression*) |
| Cortex-M3 Technical Reference Manual r2p0 (DDI 0337G), rozdz. 1.4 „Prefetch Unit”, 1.5 „Branch target forwarding”, rys. 1-2 | skoki PC + stała (B, B&lt;war&gt;, CBZ, BL) i przez LR (BX LR) są „forwardowane” z dekodowania, cykl przed wykonaniem; skoki liczone w ALU nie są („ALU branch not forwarded”), skoki przez odczyt dostają adres z LSU. Stąd w modelu P = 1 / 2 / 3. Rozdz. 1.3: „address generation forwarding for pointer indirection” (wynik odczytu jako adres bez dodatkowego cyklu). Tabela 18-1, uwaga a: skok ze stałą „normally 1 cycle of pipeline reload”, z rejestrem 2, dłużej przy celu w niewyrównanej instrukcji 32-bitowej; uwaga c: wcześniejsze zakończenie długich mnożeń „ABS(inputs) < 64K”, MLAL ze znakiem o cykl dłuższe od bez znaku; uwaga e: dzielenie najkrótsze przy dzielniku większym od dzielnej i przy dzielniku 0; uwaga g: ISB „acts as branch”. Rozdz. 18.3: „LDR Rx!,[any] is not normally pipelined”. Rozdz. 5.7: późne zgłoszenie przejmuje rozpoczęte wejście bez ponownego odkładania ramki; rozdz. 5.8.1: zgłoszenie w czasie zdejmowania ramki przerywa je i jest obsługiwane jak tail-chaining. Kopia: [arm.com DDI0337G](https://developer.arm.com/documentation/ddi0337/g) |
| Cortex-M3 Technical Reference Manual (100165, r2p1), tabela 3-1 i rozdz. 3.3.2 | MUL 1, MLA 2, UMULL/SMULL 3–5, UMLAL/SMLAL 4–7 (wcześniejsze zakończenie dla małych argumentów), SDIV/UDIV 2–12, B 1+P, ISB 1+P; LDR PC co najmniej 5 cykli, TBB/TBH co najmniej 6; STREX nakłada się jak LDR; niewyrównany LDR/STR +1 albo +2; rozdz. 3.9.2: wejście w przerwanie 12 cykli, powrót 12 („Returns from interrupts similarly take twelve cycles”), tail-chaining 6 |
| Cortex-M4 Technical Reference Manual (DDI 0439) z erratą 01 | MUL/MLA 1 cykl (errata poprawia tabelę), długie mnożenia 1, B 1+P, POP z PC 1+N+P, P = 1…3; rozdz. 3.3.3 (jak 3.3.2 w M3): LDR PC 5, TBB/TBH 6 (tabela 3-1 podaje skrótowo 2+P), nakładanie sąsiednich LDR (N odczytów = N+1 cykli), STR z przesunięciem stałym 1 cykl, LDRD/LDM bez nakładania; FPU (tabela 7-1): VADD/VMUL 1 cykl (+1 gdy wynik użyty od razu), VMLA/VFMA 3, VDIV/VSQRT 14, VLDR 2, VSTR 2, VMOV rejestr rdzenia ↔ rejestr S 2, połówka D 1, VMRS/VMSR 1, instrukcje całkowite wykonują się w cieniu VDIV (uwaga 1), +1 gdy wynik zużywa następna instrukcja (uwaga 2), akumulator VMLA/VFMA czytany cykl później (uwaga 3); rozdz. 3.3.3: adres zależny od wyniku poprzedniej instrukcji ALU +1 („There is no forwarding path”), LDR Rx,[PC,#imm] może kosztować cykl więcej; tabela 4-2: ACTLR.DISOOFP (bit 9) wyłącza kończenie instrukcji FPU poza kolejnością względem całkowitych, czyli domyślnie (0) instrukcje całkowite biegną w cieniu każdej instrukcji FPU; rozdz. 3.9.2 (r0p1): wejście w przerwanie 12 cykli, z aktywnym kontekstem FPU bez leniwego odkładania 29, powrót 10, z ramką FPU 27, tail-chaining 6. Wersja r0p1 (100166_0001_00): [arm.com](https://developer.arm.com/documentation/100166/0001/), tabela FPU: [FPU instruction set table](https://developer.arm.com/documentation/100166/0001/Floating-Point-Unit/FPU-functional-description/FPU-instruction-set-table) |
| Application Note 298 „Cortex-M4(F) Lazy Stacking and Context Switching” (DAI0298A) | leniwe odkładanie: FPCCR.LSPEN/ASPEN (tabela 2), LSPACT, FPCAR; procesor wstrzymuje się przy pierwszej instrukcji FPU w procedurze na czas zapisu rejestrów; bez zapisu leniwego powrót nie odtwarza rejestrów FPU; rozdz. 3, rys. 5: pierwszą instrukcję FPU może wykonać procedura o wyższym priorytecie, a zapis trafia do ramki niższej (FPCAR). Liczb cykli nie podaje |
| ARMv7-M Architecture Reference Manual (DDI 0403E.b) i ARMv6-M Architecture Reference Manual (DDI 0419C), rozdz. B1.5.6, B1.5.8, B1.5.11, B1.5.12 | ARMv7-M: ExceptionTaken zeruje CONTROL.FPCA (także przy tail-chainingu, bo TailChain wywołuje ExceptionTaken), powrót ustawia FPCA = NOT(EXC_RETURN[4]); oba: późne zgłoszenie przejmuje rozpoczęte wejście, pierwotne przerwanie zostaje oczekujące; wyjątek może przyjść w czasie powrotu i wtedy następuje tail-chaining |
| Blog Arm „A Beginner's Guide on Interrupt Latency” (2016) | opóźnienie wejścia w przerwanie: M0 16, M0+ 15, M3 12, M4 12 cykli (pamięć bez wait-state'ów); tail-chaining ok. 6 cykli |
| White paper Arm „Cortex-M for Beginners” (2017), tabela 8 | M7: typowo 12, najgorzej 14 cykli; M33: 12; M23: 15; DSP i FPU w M33 opcjonalne; M0+ ma jednocyklowy port I/O; M33 ma, w odróżnieniu od M3/M4, „redesigned efficient pipeline which supports limited dual-issues” |
| Arm Cortex-M55 Software Optimization Guide (102692_0101_03, wydanie 03, r1p1), rozdz. 2.2 (tabela 2-2), tabele 3-1…3-21, rozdz. 4.1 | M55: 4 etapy potoku dla instrukcji całkowitych i 5 dla FPU/Helium, klasy slotów i pary instrukcji 16-bitowych, kary skoków (B, BL, BX, CBZ, LE, WLS), latencje ALU/MUL/LDR/CSEL, LDM ⌊(N+1)/2⌋, wzór czasu dzielenia, FPU F16/F32/F64, takty Helium i reguły nakładania instrukcji wektorowych, gather, konflikty banków TCM (4.1.3: 4 banki, bity adresu [3:2], +1 cykl). Niespójności: zapis SP (16-bitowe SUB SP, #imm 1/1, ADD SP, #imm 2 z bańką), VLDM „(N/2)+1” bez definicji N |
| Cortex-M55 Technical Reference Manual r1p1 (101051_0101_03) | „Single cycle branch latency in most instances”; DTCM: 4 banki po 32 bity; cache I dwudrożny, D czterodrożny, linia 32 B (rozdz. 10.9); ACTLR: DISLOBR („Disable branch prediction using low overhead loops”), DISLOLEP, DISOLAP/DISOLAPS (nakładanie taktów), DISDI; brak liczby cykli wejścia w przerwanie (tylko opcjonalny dodatkowy cykl dla wybranych przerwań) |
| Cortex-M7 Technical Reference Manual r1p2 (DDI 0489F) | rozdz. 1.1: „many instructions can be dual-issued, including load/load and load/store instruction pairs” (pomiar i GCC temu przeczą, patrz niżej); 1.2.1: MAC z latencją wyniku 2 cykle i przepustowością 1; 1.2.2: BTAC, statyczny predyktor, forwarding flag do wczesnego rozstrzygania skoków; 1.2.3: dwa 32-bitowe kanały odczytu, jeden 64-bitowy kanał zapisu; 2.4.2: niewyrównany dostęp dzielony na wyrównane (bez liczby cykli); tabela 3-3 ACTLR: DISDI[20:16] („Nothing can be dual-issued when this instruction type is in channel 0”: VFP, MAC/MUL, odczyt do PC, skoki pośrednie i bezpośrednie), DISBTACREAD, DISDYNADD; 5.9: cache D czterodrożny, I dwudrożny, linia 32 B. Kopia: [arm.com DDI0489F](https://developer.arm.com/documentation/ddi0489/f) |
| Arm v8-M Architecture Reference Manual (DDI 0553, wydanie B.z), pseudokod MVE | semantyka instrukcji Helium: predykacja bajtowa, VPT, LETP, StandardFPSCRValue (FZ i DN dla float32); VLD2/VLD4/VST2/VST4 wymagają tylko wyrównania elementu (B7.6, pseudokod VLD2/VLD4: `MemA_MVE[address, esize DIV 8]`, tu QEMU wymaga słowa); bit 0 kodowania VCTP T1 ustalony na 1 (LLVM oznacza go jako SoftFail) |
| Cortex-M55 Technical Reference Manual r0p2 (101051_0002_02_en), rozdz. 5.6 „Enabling the branch cache”; CMSIS `system_ARMCM55.c` (Cortex_DFP, V1.1.0) i `core_cm55.h` (CMSIS 6, `SCB_CCR_LOB_Pos` = 19) | bufor pętli i skoków (LOB) jest po resecie wyłączony; włączenie: CCR (0xE000ED14) bit 19, potem DSB i ISB. `runtime/cl_startup.c` robi to na Armv8.1-M jak `SystemInit` w CMSIS, bo model czasów M55 zakłada włączony bufor |
| ELF for the Arm Architecture (AAELF32): symbole mapujące i STT_FUNC; Addenda to, and Errata in, the ABI for the Arm Architecture (2026Q3): atrybuty budowania | bit 0 adresu funkcji Thumb, `$t`/`$d`; Tag_CPU_arch (10 v7, 11 v6-M, 12 v6S-M, 13 v7E-M, 16 v8-M.base, 17 v8-M.main, 21 v8.1-M.main), Tag_FP_arch, Tag_ABI_HardFP_use, Tag_ABI_VFP_args, Tag_DSP_extension (46), Tag_MVE_arch (48); typy parametrów: Tag_compatibility (32) to ULEB i napis, nieznany znacznik powyżej 32: nieparzysty napis, parzysty ULEB |
| Run-time ABI for the Arm Architecture (RTABI32) | funkcje pomocnicze soft-float rozpoznawane przez analizę ELF-a: porównania `__aeabi_cdcmpeq/cdcmple/cdrcmple`, `__aeabi_cfcmp*`, konwersje 64-bitowe `__aeabi_l2f/l2d/ul2f/ul2d/f2lz/d2lz/f2ulz/d2ulz`. Te ostatnie zostają wywołaniami także z FPU (VCVT zamienia tylko liczby 32-bitowe; sprawdzone na GCC 14.3 i clang 23 dla M4, M7, M33, M55) |
| Odpowiedzi Arm na forum community.arm.com | M7: brak publicznej tabeli czasów instrukcji; poprawnie przewidziany skok zajmuje 1 cykl i może iść w parze z inną instrukcją; M4F (Joseph Yiu): czasy FPU według tabeli TRM, „most FPU instruction range from 1 to 3 clock cycles (except divide)” |
| Karta katalogowa Arm Cortex-M33 (rys. 3) i Cortex-M33 Generic User Guide (r1p0) | M33: trzyetapowy potok: pobranie i wstępne dekodowanie z kolejką 5 instrukcji 16-bitowych, „Decode and Simple Execute” (ALU, przesunięcia, generowanie adresu), „Complex Execute” (SIMD, MAC, dzielenie, mnożenie 32×32); „limited dual issue” par instrukcji 16-bitowych; brak tabel czasów i reguł parowania (dlatego model M33 = M4, parowanie niemodelowane; podział etapów sugeruje inne latencje MUL/MAC i AGU niż w M4, patrz [timing-model.md](timing-model.md)) |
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
- M7: odczyt z pamięci latencja 2; jedna jednostka `cm7_lsu` (dwa odczyty ani odczyt z zapisem nie idą w parze);
  `cortex_m7_fpalu` (VADD, VMUL, VABS/VNEG, VMOV, VCMP, VCVT) latencja 3, FPU zajęte 1 cykl; VFMA/VMLA zajmuje FPU
  1 cykl (potok); VFMA.F64 zajmuje FPU 4 cykle. ALU ma tu latencję 2, pomiar pokazuje 1 (model trzyma się pomiaru).

LLVM (`llvm/lib/Target/ARM/ARMScheduleM4.td`, `ARMProcessors.td`): M4 i M33 mają ten sam model (`CortexM4Model`;
to wybór kompilatora, nie dane o rdzeniu)
i cechy `FeatureHasSlowFPVMLx`/`FeatureHasSlowFPVFMx` (clang nie tworzy VMLA/VFMA, bo VMUL + VADD jest szybsze);
VFMA latencja 3, VLDR 2, VSTR 1. [ARMScheduleM4.td](https://github.com/llvm/llvm-project/blob/main/llvm/lib/Target/ARM/ARMScheduleM4.td)
`ARMScheduleM55.td` (napisany w Arm, źródło pomocnicze): MUL latencja 2, gather odczytuje offsety o 4 cykle
wcześniej niż zwykłe instrukcje, VDIV/VSQRT zajmują potok FP tylko 1 cykl (model CortexLab blokuje potok F na cały
czas dzielenia; patrz założenia).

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

Model odtwarza wszystkie wiersze tej strony (test „Cortex-M7: every quinapalus.com measurement is reproduced”).
Biblioteka modm (`module.lb`, `delay_ns.cpp.in`): pętla opóźniająca M7 `SUBS` + 6 × `NOP` + `BPL` trwa 4 cykle
na obrót („CM7 tested on F767 / H743 in ITCM”: NOP-y idą w parach, przewidziany BPL paruje jako druga instrukcja);
model daje 4.

## Kompilatory i biblioteki

| Źródło | Co z niego pochodzi |
|---|---|
| Dokumentacja GCC (Optimize Options) | znaczenie -O0…-Ofast, `-funroll-loops`, `-fvariable-expansion-in-unroller`, `-funswitch-loops` od -O3, `-ffp-contract` (domyślnie `fast` poza trybem ISO C) |
| GCC Bugzilla 79436 | GCC dla Cortex-M4F domyślnie tworzy VFMA z `a*b+c` |
| Testy LLVM `test/CodeGen/ARM/fusedMAC.ll` | clang dla M4 i M33 nie łączy `a*b+c` w VFMA (zostawia VMUL+VADD), dla M7 łączy |
| Informacje o wydaniu clang 19 | `-Ofast` oznaczone jako przestarzałe, zalecane `-O3 -ffast-math` |
| DWARF Debugging Information Format, wersja 5 (dwarfstd.org), rozdz. 6.2.2, tabela 6.4 | rejestr `file` programu linii zaczyna się od 1; w DWARF 5 plik 0 to główny plik jednostki kompilacji (clang), w wersjach 2–4 pliki numerowane od 1 (GCC: wersja 3) |
| newlib-nano (`--specs=nano.specs`), sprawdzone na GCC 14.3 z STM32CubeCLT | `%f`/`%e`/`%g` w całej rodzinie printf (także `vsnprintf`, `vfprintf`) wymagają `-u _printf_float`, inaczej kod formatowania liczb float nie trafia do ELF-a |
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

- koszt wyjścia z przerwania na M0, M0+, M33, M7 i M55 (równy wejściu), tail-chaining na rdzeniach innych niż M3/M4
  (6 cykli), zapis kontekstu FPU na M33, M7 (17 cykli, jak M4) i M55 (18), koszt późnego zgłoszenia i zgłoszenia
  w czasie powrotu (procedura startuje 6 cykli po zgłoszeniu);
- kara za błędnie przewidziany skok na M7 (7 cykli) i pierwszy skok przy zimnym BTAC;
- M7: pierwszy skok przy zimnym BTAC +2, powrót (BX LR, POP z PC) pierwszy raz +3, potem +1 (TRM M7 nie opisuje
  stosu adresów powrotu); adres z wyniku odczytu +1 cykl, VMOV Sd, Sm latencja 1 (GCC: 3), niewyrównany LDR/STR
  +1/+2 (jak M3/M4), odczyt + odczyt i odczyt + zapis nie idą w parze (pomiar i GCC; TRM 1.1 twierdzi inaczej);
- cache M7/M55: wymiana LRU w zbiorze (Arm podaje tylko liczbę dróg i długość linii);
- M3/M4/M33: POP/LDM z PC P = 3 (jak LDR PC), +1 za 32-bitowy cel skoku pod adresem 4n+2 (TRM wymienia wyrównanie
  celu jako czynnik P, bez liczby), ISB P = 2;
- M3/M4: MRS/MSR i DMB/DSB 1 cykl (dokumentacja: „1 albo 2” i 1+B), VSTR 1 cykl (GCC; tabela TRM M4 podaje 2),
  na M3 tylko skrajne czasy długich mnożeń (3/5, 4/6, 5/7);
- wszystkie czasy M33 (przyjęte jak M4) i czasy M7 niezmierzone w źródłach powyżej (np. VABS, VCVT, VSEL);
- M55: kara za skok przez zapis PC (LDR PC, POP {PC}, TBB: 3 cykle), zegar 800 MHz (STM32N6), wejście
  w przerwanie 12 cykli (SOG i TRM M55 nie podają liczby), każdy zapis SP 2 cykle, VDIV/VSQRT blokują cały potok F,
  przewidywanie skoku wstecz osobno dla każdego adresu, włączony CCR.LOB;
- czas dzielenia na M3/M4 w zakresie 2–12 cykli zależny od liczby bitów argumentów;
- model pamięci: wait-state'y, rozmiar ART, kara za chybienie cache.
