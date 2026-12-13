# Model czasowy

Emulator (`ui/js/emu/thumb.js`) wykonuje kod maszynowy instrukcja po instrukcji. Po każdej instrukcji model czasowy
(`ui/js/emu/timing.js`) liczy, kiedy mogła ona wystartować i ile trwała. Wynik funkcjonalny nie zależy od modelu;
od modelu zależą tylko cykle. Źródła wszystkich liczb: [SOURCES.md](SOURCES.md).

## Rdzenie in-order: M0, M0+, M3, M4, M33

(Cortex-M55 ma osobny opis niżej.)

Model to scoreboard:

1. Instrukcja startuje, gdy wolny jest etap wykonania (E), a dla instrukcji FPU także jednostka FPU.
2. Każdy rejestr ma czas, od którego jego wartość jest gotowa. Instrukcja czeka na najpóźniejszy z argumentów.
   Wynik ALU jest dostępny w następnym cyklu (forwarding), więc łańcuch zależnych ADD idzie z prędkością 1 instrukcji
   na cykl.
3. Na M3/M4 wynik ALU użyty jako **adres** odczytu lub zapisu kosztuje dodatkowy cykl (generator adresu nie ma ścieżki
   forwardingu; TRM M4 3.3.3: „There is no forwarding path for this scenario”). Wynik **odczytu** użyty jako adres
   następnego odczytu nie kosztuje dodatkowego cyklu (TRM M3 r2p0 1.3: „address generation forwarding for pointer
   indirection”); taki odczyt tylko nie nakłada się z poprzednim (punkt 4).
4. Sąsiednie odczyty LDR nakładają fazy adresu i danych: N niezależnych odczytów kosztuje N+1 cykli. Tak samo po
   odczycie nakładają się zapisy i LDREX/STREX (TRM M3 3.3.2, M4 3.3.3: „if the next instruction is an LDR or STR … one
   cycle is removed from the cost of the next instruction”): STR z przesunięciem stałym i VSTR zaraz po LDR/VLDR
   kosztują 0 cykli, STR z przesunięciem rejestrowym 1. Pomiar na NUCLEO-G474RE (M4): LDR + STR 2 cykle, LDR + STR +
   ADDS 3, STR + LDR 2, 32-bitowe LDR.W + STR.W 2, VLDR + VSTR 2. Cztery przykłady z TRM M4 3.3.3 zmierzone w tej
   samej postaci (przypadki `trm_*`): trzy się zgadzają (3, 3 i 4 cykle), a `LDR R0,[R1,R2]; STR R0,[R3,#20]` trwa
   2 cykle, nie „normally three cycles total” (szczegóły w [SOURCES.md](SOURCES.md)). Nakładanie
   przerywa adres zależny od poprzedniego odczytu i LDR PC; po zapisie nic się nie nakłada. Odczyt z zapisem bazy
   (`[Rn,#imm]!`, `[Rn],#imm`) na M3 się nie nakłada (TRM M3 DDI0337I 3.3.2 i r2p0 18.3: „LDR Rx!,[any] is not normally
   pipelined”), na M4 i M33 tak jak inne odczyty: TRM M4 3.3.3 nie ma tego wyjątku, a pomiar daje 2 cykle za dwa LDRH z
   zapisem bazy (pętla `dot_q15_c`, przypadek `ldrh_wb2`). Zapisana baza trafia od razu do adresu następnego odczytu: na
   M4 i M33 seria `LDR r0, [r3], #4` kosztuje 1 cykl na instrukcję (pomiar; parametr `wbAgu` = 0, na M3 model liczy
   dodatkowy cykl jak dla adresu z ALU). Pojedynczo: STR z przesunięciem stałym 1 cykl, STR z przesunięciem rejestrowym
   2, STREX 2. Odczyt z obszaru PPB (0xE000_0000–0xE00F_FFFF: DWT, SysTick, NVIC, SCB) na M4 i M33 czeka na zakończenie
   poprzedniego zapisu i zajmuje jednostkę odczytu/zapisu cykl dłużej (pomiar: LDR DWT_CYCCNT + STR 3 cykle, LDR
   DWT_CYCCNT + VADD 3, LDR + STR po STR 4); emulowany DWT_CYCCNT zwraca czas, w którym odczyt naprawdę startuje. Po
   zapisie do PPB następna instrukcja czeka cykl, jeśli zapisuje rejestr rdzenia i nie jest odczytem ani zapisem
   (pomiar: STR do NVIC_IPR24 + ADDS albo MOV 3 cykle, + NOP 2, przypadki `pst_*`; parametr `ppbSt`).
5. Niewyrównany LDR/STR/LDRH/STRH (M3/M4/M33) kosztuje +1 cykl (słowo pod adresem parzystym, półsłowo pod
   nieparzystym) albo +2 (słowo pod adresem nieparzystym). Na M4 i M33 niewyrównany STR/STRH nie trafia do bufora
   zapisu: kosztuje tyle co odczyt plus ta kara, a następny odczyt albo zapis nakłada się na niego (pomiar: STR.W pod
   4n+1 + ADDS 5 cykli, dwa takie STR.W 6, STRH.W pod adres nieparzysty + ADDS 4; parametr `stUnalLd`).
6. Wykonany skok kosztuje 1+P cykli (P = ponowne napełnienie potoku). Tabele TRM M3/M4 podają P = 1…3 „zależnie od
   wyrównania i szerokości instrukcji docelowej oraz od tego, czy procesor zdąży wcześniej wyznaczyć adres”. Model
   (M3, M4 i, z braku danych, M33):
   - **P = 1** dla skoków, których adres jest znany w dekodowaniu (*branch forwarding*, TRM M3 r2p0 1.4–1.5; tab. 18-1
     uwaga a: „Taken branches with an immediate are normally 1 cycle of pipeline reload”): B, skoki warunkowe (BNE…),
     CBZ/CBNZ, BL (PC + stała) i BX LR. Gdy LR zmieniła instrukcja tuż przed BX LR, adres nie jest jeszcze gotowy:
     P = 2. Na M4 i M33 wykonany CBZ/CBNZ też ma P = 2 (pomiar: wykonany CBNZ 3 cykle, wykonany B&lt;war&gt; 2;
     parametr `cbP`). Zgadza się z pomiarami: pętla SUBS + BPL kosztuje 3 cykle na obrót (strojenie pętli opóźniającej w
     bibliotece modm: M4 z kodem na magistrali ICode, STM32F303 i G476, oraz M33). Z kodem w SRAM pobieranym przez
     magistralę System (np. STM32F4, L4) ta sama pętla trwa 4 cykle; model tej kary nie liczy.
   - **P = 2** dla skoków liczonych w ALU („ALU branch not forwarded”, TRM M3 rys. 1-2; tab. 18-1 uwaga a: „Taken
     branches with register operand are normally 2 cycles of pipeline reload”): BX Rm, BLX Rm, MOV/ADD PC;
     ISB opróżnia potok tak samo (3 cykle; TRM M4 tab. 3-1: ISB 1+B, „For ISB, the minimum number of cycles is
     equivalent to the number required for a pipeline refill”; TRM M3 r2p0 tab. 18-1 uwaga g: „acts as branch”;
     pomiar na M4: 3 cykle).
   - **P = 3** dla skoków przez odczyt: LDR PC 2 + 3 = 5 cykli, TBB/TBH 2 + 1 + 3 = 6 (TRM M3 3.3.2, M4 3.3.3);
     POP/LDM z PC 1+N+3 przez analogię do LDR PC (założenie).
   - **+1**, gdy instrukcją docelową jest 32-bitowa instrukcja pod adresem 4n+2 (potrzebne drugie słowo pobrania),
     przy czym P nie przekracza 3 (na M4 i M33 4: POP {r4, pc} do LDR.W pod 4n+2 trwa na NUCLEO-G474RE cykl dłużej
     niż do 4n). TRM M3 r2p0 tab. 18-1 uwaga a: „Pipeline reload is longer when branching to unaligned 32-bit
     instructions”; wielkość kary (+1) potwierdza pomiar na M4 dla celu ALU (`b_unal32`, `loop_unal32`) i dla celu,
     który jest odczytem (LDR.W i VLDR, także względem PC: przypadki `b42_*` o 1 cykl dłuższe od `b40_*`). Wyjątek:
     skok, który czekał w dekodowaniu za VSTMIA albo VLDMIA, tej kary nie płaci (`vstm_b42_*`, pętla
     `matmul_f32_c`; parametr `brSpec`); po pojedynczym VSTR albo STR kara jest (`vstr_b42_*`, `str_b42_ldrw`).
     Tak samo po ISB.

   Poprzednia wersja modelu przyjmowała P = 2 dla wszystkich skoków (parametry `branchP`, `blP`, `bxP`, `popPcP`,
   `alignP` w Ustawieniach pozwalają ją odtworzyć). Nowe wartości dają od 0,4 % mniej cykli (arm_rfft_fast_f32 na M4)
   przez 4,5 % (ta sama funkcja na M3, soft-float) do 11 % (krótka pętla iloczynu skalarnego na M4).
   Blok IT po 16-bitowej instrukcji nie kosztuje nic (folding). DMB/DSB i MRS/MSR 1 cykl (TRM: 1+B oraz „1 albo 2”;
   model przyjmuje minimum), WFI/WFE 1 cykl plus czas uśpienia. Na M4 i M33 (pomiar): DSB czeka na zakończenie
   wcześniejszych zapisów (STR + DSB 3 cykle, STR + DMB 2; parametr `dsbSt`), a WFI/WFE, które nie usypia (zdarzenie
   już czeka), trwa 2 cykle (`wfiCycles`). Prawdziwy sen nie ma kosztu budzenia (pomiar na M4, noc 10/11.12): WFI
   i WFE przy DBGMCU_CR.DBG_SLEEP = 0 i przy DBG_SLEEP = 1, obudzone przez SysTick, wchodzą w procedurę 12 taktów po
   przeładowaniu licznika (LOAD − SYST_CVR w pierwszej instrukcji procedury), tak samo jak bez snu, przy 16 i 170 MHz.
   CYCCNT liczy także we śnie. Model tak samo: WFI przeskakuje do zdarzenia i od razu zaczyna wejście.
7. Instrukcje wielocyklowe: LDM/STM/PUSH/POP 1+N, LDRD/STRD 3 (bez nakładania z sąsiadami), dzielenie 2–12 (M3/M4;
   Arm nie publikuje wzoru). M4 i M33 (pomiar na NUCLEO-G474RE): 4 + ⌈q/4⌉, gdzie q to liczba bitów ilorazu
   (1000/999 → 5, 1000/7 → 6, 0xFFFF/0xFF → 7, 0xFFFFFF/0xFF → 9, 0xFFFFFFFF/3 → 12), 3 przy ilorazie 0 (dzielnik
   większy od dzielnej), 2 przy dzielniku 0; SDIV liczy z modułów (−1000/7 → 6). M3 (bez pomiaru): 2 + ⌈b/4⌉, gdzie
   b to różnica długości dzielnej i dzielnika w bitach, minimum 2 cykle przy dzielniku większym od dzielnej i przy
   dzielniku 0 (TRM M3 r2p0 tab. 18-1 uwaga e: „Minimum time is for cases of divisor larger than dividend and divisor
   of zero”; na M4 pierwszy z tych przypadków trwa 3). Na M3 MUL 1, MLA/MLS 2, a długie mnożenia kończą
   się wcześniej, gdy oba argumenty mnożenia mają moduł mniejszy niż 2¹⁶ (TRM M3 r2p0 tab. 18-1 uwaga c:
   „ABS(inputs) < 64K terminates early”): UMULL/SMULL 3, w przeciwnym razie 5; UMLAL 4 albo 6, SMLAL 5 albo 7
   (uwaga c: MLAL 4–7, „the signed version is one cycle longer than the unsigned”). Model zna tylko wartości skrajne;
   czasy pośrednie (np. jeden argument mały) Arm opisuje tylko zakresem.
   Na M4 i M33 wszystkie mnożenia, także długie, trwają 1 cykl.
8. FPU M4 (FPv4-SP, osobny trzyetapowy potok): VADD/VMUL/VCVT 1 cykl wykonania i wynik po 2 cyklach (TRM tab. 7-1
   uwaga 2: „+1, gdy wynik zużywa następna instrukcja”). VDIV/VSQRT zajmują FPU 14 cykli.
   **VFMA/VMLA/VFMS/VMLS** (i wersje N): FPU zajęte 3 cykle, kolejne VFMA nie nakładają się, także przy niezależnych
   akumulatorach: 8 niezależnych VFMA = 24 cykle. Łańcuch przez akumulator kosztuje 3 cykle na VFMA (akumulator jest
   czytany cykl później, TRM uwaga 3), wynik użyty jako mnożna 4. VMLA ma te same czasy. Mnożenie z akumulacją
   rozbite na VMUL + VADD z co najmniej dwoma akumulatorami daje 2 cykle na element (zgodne z pomiarami FIR na
   STM32F303 z forum RealWorldTech: wersja z VFMA wolniejsza o ok. 30 %).
   **Nakładanie z instrukcjami całkowitymi**: po VFMA/VMLA/VDIV/VSQRT instrukcje całkowite (ALU, MUL, LDR/STR,
   skoki) wykonują się dalej, gdy FPU liczy (ACTLR.DISOOFP = 0 po resecie, TRM M4 tab. 4-2; GCC cortex-m4-fpu.md:
   „Integer instructions following multiply-accumulate instructions complete out-of-order”), więc w cieniu VFMA
   mieszczą się 2 cykle pracy całkowitej. Każda instrukcja FPU, także VLDR/VSTR/VMOV/VMRS, czeka, aż FPU się zwolni.
   Parametr `fpOoo` = 0 odtwarza ACTLR.DISOOFP = 1 (wszystko czeka na FPU).
   VLDR.32 2 (kolejny odczyt LDR/VLDR bez zależności adresu: 1, jak LDR; GCC i pomiary), VLDR.64 3,
   VLDM/VSTM/VPUSH/VPOP 1+N (N = liczba słów), VSTR 1 (pomiar: 4 VSTR = 4 cykle; GCC też 1, tabela TRM podaje 2),
   zaraz po odczycie 0 (punkt 4).
   VMOV między jednym rejestrem rdzenia a rejestrem S 1 cykl (pomiar na NUCLEO-G474RE: VMOV r0, s8 + ADDS z r0
   2 cykle, dwa VMOV 2, VMOV s0, r1 + VADD 2; tabela TRM M4 7-1 podaje 2), para rejestrów rdzenia ↔ dwa rejestry S
   albo jeden D 2 (TRM; pomiar VMOV r0, r1, d4 + ADDS 3), połówka rejestru D (VMOV.32 Dd[x]) 1 (TRM; pomiar
   z ADDS 2), VCMP 1, VMRS/VMSR 1. VMRS czeka na wynik każdej wcześniejszej operacji arytmetycznej FPU, bo ta może
   ustawić flagi FPSCR (pomiar na M4: VADD + VMRS r0, FPSCR 3 cykle, VDIV + VMRS 16; parametr `vmrsWait`; bez niego
   tylko na VCMP i VMSR).

M0 i M0+ nie nakładają odczytów (każdy LDR/STR 2 cykle), skok kosztuje 3 (M0) albo 2 (M0+) cykle, BL 4 albo 3,
POP z PC 4+N albo 3+N (N liczy także PC). MRS/MSR, DMB/DSB/ISB trwają 4 (M0) albo 3 (M0+) cykle, WFI/WFE 2, MULS 1
(szybki mnożnik, jak w układach STM32; wariant z mnożnikiem 32-cyklowym to parametr modelu `mul32`). M0+ ma
jednocyklowy port I/O: LDR/STR pod adresami 0x5000_0000–0x5FFF_FFFF (GPIO w STM32G0/L0/C0/U0) trwa 1 cykl.
Niewyrównany dostęp na ARMv6-M kończy się HardFaultem (emulator zatrzymuje program z komunikatem). Na każdym rdzeniu
wyrównania do rozmiaru dostępu wymagają LDM/STM, LDRD/STRD, LDREX/STREX, LDA/STL, VLDR/VSTR/VLDM/VSTM i odczyty
oraz zapisy Helium (w sprzęcie UsageFault); zwykłe LDR/STR/LDRH/STRH od M3 mogą być niewyrównane.

**M33**: ARM nie publikuje czasów instrukcji. Model używa wartości M4 (jednocyklowy MAC, +1 za adres z wyniku ALU, te
same reguły P i nakładania FPU, także wartości zmierzone na NUCLEO-G474RE: VMOV, dzielenie, odczyty z zapisem bazy, PPB,
leniwe odkładanie FPU, liczenie wejścia i powrotu z przerwania) i FPv5 zamiast FPv4. Potok M33 też ma trzy etapy, ale
podzielone inaczej niż w M4 (karta katalogowa Arm Cortex-M33, rys. 3; „Cortex-M for Beginners”: „redesigned efficient
pipeline”): pobranie z kolejką 5 instrukcji 16-bitowych, „Decode and Simple Execute” (ALU, przesunięcia, generowanie
adresu) i „Complex Execute” (SIMD, MAC, dzielenie, jednocyklowe mnożenie 32×32). Wynik MUL/MAC i instrukcji SIMD może
więc być gotowy cykl później niż w M4, a adres z wyniku ALU bez kary. Arm nie podaje tego liczbami, więc model zostaje
przy wartościach M4; rozstrzygną to przypadki kalibracyjne `muls`, `mla`, `smlad`, `agu` i `lsl_use`. Ograniczone
równoległe wydawanie par instrukcji 16-bitowych („limited dual issue”, karta katalogowa M33 i Generic User Guide) nie
jest modelowane, bo Arm nie publikuje reguł parowania. Oszacowanie górne na śladach z emulatora: gdyby M33 parował jak
M55 (druga instrukcja z klasy „11” SOG M55, bez zależności), w arm_rfft_fast_f32, arm_cfft_q31, arm_fir_f32 i
arm_dot_prod_f32 odpadłoby 0,1–1,3 % cykli; gdyby parował każde dwie niezależne jednocyklowe instrukcje 16-bitowe (poza
parą odczyt/zapis), do 9 % (cfft_q31). Dla kodu sterującego z wieloma krótkimi instrukcjami różnica może być większa.
Model M33 może więc zawyżać liczbę cykli; przypadek `alu_pair` w zestawie kalibracyjnym pokazuje, czy rdzeń paruje.

## Cortex-M7: dual-issue

ARM nie publikuje tabeli czasów instrukcji M7. TRM (Cortex-M7 Technical Reference Manual r1p2, DDI 0489F) opisuje
tylko budowę rdzenia: MAC z latencją wyniku 2 cykle (rozdz. 1.2.1), BTAC i forwarding flag do wczesnego
rozstrzygania skoków (1.2.2), dwa 32-bitowe kanały odczytu i jeden 64-bitowy kanał zapisu (1.2.3), cache instrukcji
dwudrożny i danych czterodrożny z linią 32 B (5.9). Liczby pochodzą z pomiarów na STM32H730
([quinapalus.com/cm7cycles.html](https://www.quinapalus.com/cm7cycles.html)) i z opisu potoku w GCC
([gcc/config/arm/cortex-m7.md](https://github.com/gcc-mirror/gcc/blob/master/gcc/config/arm/cortex-m7.md)). Model
odtwarza wszystkie pomiary z quinapalus.com oraz pętlę opóźniającą biblioteki modm (`SUBS`, 6 × `NOP`, `BPL`:
4 cykle na obrót na STM32F767 i H743 z kodem w ITCM).

Model M7 wydaje do dwóch instrukcji w cyklu, jeśli:

- druga nie zależy od wyniku ani flag pierwszej,
- nie są to dwa odczyty/zapisy, dwa mnożenia, dwie operacje FPU, dwie instrukcje używające układu przesuwającego
  (argument z przesunięciem, samo przesunięcie albo stała Thumb-2 zakodowana z obrotem, np. `#0x124`; `#2` i
  `#0x00ab00ab` obrotu nie wymagają), dzielenie, LDM/STM, LDRD/STRD ani operacje podwójnej precyzji,
- pierwsza nie jest skokiem wykonanym ani źle przewidzianym (następną instrukcję pobiera się spod nowego adresu),
  BL ani TBB/TBH. Poprawnie przewidziany niewykonany skok warunkowy (B&lt;war&gt;, CBZ/CBNZ) idzie w parze
  z następną instrukcją: bity ACTLR.DISDI[17:16] (TRM, tabela 3-3) „Nothing can be dual-issued when this instruction
  type is in channel 0” wyłączają to dla skoków, więc domyślnie skok w kanale 0 paruje. Skok jako druga instrukcja
  pary paruje zawsze.

Odczyt + odczyt i odczyt + zapis: TRM (1.1) pisze, że „many instructions can be dual-issued, including load/load and
load/store instruction pairs”, ale pomiar z quinapalus.com (dwa LDR nie idą w parze) i GCC (jedna jednostka
`cm7_lsu`) temu przeczą. Model trzyma się pomiaru. Pary odczyt + zapis nikt publicznie nie zmierzył; rozstrzygną to
przypadki kalibracyjne `dual_ldr_ldr`, `ldr_x4` i `ldr_str` zmierzone na płytce.

Latencje (pomiary): ALU 1, przesunięcie wyniku poprzedniej instrukcji +1, odczyt 2, MUL/UMULL 2, łańcuch przez
akumulator (MLA, MLS, SMLAL, SMLAD… po mnożeniu) 1, UDIV 3 + ⌈s/2⌉; FPU F32: VADD/VMUL 3, VFMA 5, VMLA 6, łańcuch
przez akumulator 3, VDIV 18, VSQRT 16; F64: VADD 4, VMUL 7, VFMA 10, VMLA 11 (także przez akumulator), VDIV 32,
VSQRT 30. Operacja F64 zajmuje FPU (VADD 2, VMUL 5, VDIV 30, VSQRT 28 według pomiaru, VFMA/VMLA 4 cykle według GCC)
i do tego czasu czeka też LDM/STM (pomiar: VADD.F64 + LDM = 3 cykle). LDM ładuje dwa słowa na cykl. Według GCC
(`cortex_m7_fpalu`): VABS/VNEG, VCVT i VCMP latencja 3. Założenia modelu (brak pomiaru): VMOV Sd, Sm latencja 1
(GCC podaje 3), adres z wyniku odczytu (LDR, potem LDR [Rn]) +1 cykl (zmierzono tylko LDR → ADD → LDR: 3 cykle),
niewyrównany LDR/STR +1 albo +2 jak na M3/M4 (TRM 2.4.2 mówi tylko, że dostęp dzieli się na dwa lub więcej
wyrównanych).

Predykcja skoków (ARM nie publikuje kar; liczby są założeniami modelu): skok warunkowy ma 2-bitowy licznik na adres
(za pierwszym razem skok wstecz jest przewidywany jako wykonany, w przód jako niewykonany); trafienie kosztuje 0
dodatkowych cykli, chybienie 7. Skoki bezwarunkowe (B, BL, BX/BLX z rejestru, MOV PC) przewiduje BTAC: pierwsze
wykonanie +2, kolejne 0. Powrót (BX LR, POP/LDM z PC): pierwszy +3, kolejne +1. TRM nie opisuje stosu adresów
powrotu, więc powrót do zmieniającego się miejsca wywołania może w sprzęcie kosztować więcej. LDR PC i TBB/TBH:
zawsze +7.

## Cortex-M55: Helium i pętle LE

Źródło: Arm Cortex-M55 Software Optimization Guide (SOG, dokument 102692, wydanie 03,
[developer.arm.com/documentation/102692](https://developer.arm.com/documentation/102692/latest/)); budowa rdzenia
i rejestr ACTLR z Cortex-M55 Technical Reference Manual (101051, r1p1). Wartości domyślne są edytowalne
w Ustawieniach.

**Część skalarna.** Czteroetapowy potok w kolejności. Dwie instrukcje w jednym cyklu tylko dla pary instrukcji
16-bitowych z klas slotów 11/01/00 SOG: druga musi być z klasy 11, niezależna od pierwszej, a para czyta najwyżej
3 rejestry. Latencje: ALU 1; argument z niezerowym przesunięciem w operacji na danych (ADD, AND, CMP… z rejestrem) 2,
ale SXTB/UXTB z obrotem, SSAT/USAT i same przesunięcia 1; zapis SP 2 (zajmuje 2 cykle; SOG jest tu niespójny:
16-bitowe SUB SP, #imm i 32-bitowe ADD/SUB SP, #imm mają w tabelach latencję 1 i przepustowość 1, a 16-bitowe
ADD SP, #imm i ADD SP, Rm 2 z bańką, choć uwaga o sprawdzaniu limitu stosu w EX dotyczy wszystkich; model liczy
każdy zapis SP jak te drugie); SIMD i arytmetyka
nasycana (QADD, SADD16…), PKH, SEL, SXTA*/UXTA*, TT 2; CSEL/CSINC… 1; MUL/MLA 2; LDR/LDA 2; status STREX 2;
LDM/STM/PUSH/POP/CLRM z R rejestrami zajmują ⌊(R+1)/2⌋ cykli (dwa rejestry na cykl), a wynik jest gotowy po
⌊(R+1)/2⌋ + 1 cyklach (SOG: latencja N+1, przepustowość 1/N, N = ⌊(R+1)/2⌋). Dzielenie według wzoru SOG
(4 + ⌈różnica długości argumentów / 4⌉) z zajętością dzielnika.

**Skoki.** B wykonany 1+1, a po raz drugi przewidziany skok wstecz bez kary (model pamięta każdy skok wstecz osobno; TRM
opisuje bit ACTLR.DISLOBR jako „Disable branch prediction using low overhead loops”, więc sprzęt może przewidywać zwykłe
skoki wstecz tym samym jednym wpisem LO_BRANCH_INFO co `LE`; to niepewne); BL 2, BX LR 2, BX/BLX z rejestru 3, CBZ
wykonany 3, MOV PC 4. Pętla sprzętowa: `LE` kosztuje 3 cykle w pierwszej iteracji, potem nic. Rdzeń pamięta tylko jedną
pętlę (LO_BRANCH_INFO), więc po wykonaniu innego `LE` (pętla wewnętrzna) zewnętrzne `LE` znów płaci 3. `WLS`, które
pomija pętlę, 3. Model zakłada włączony bufor LO_BRANCH_INFO: po resecie jest wyłączony (TRM M55 3.6 i 6.6), włącza go
bit CCR.LOB (bit 19, 0xE000ED14, osobno dla stanu Secure i Non-secure) i ISB. `SystemInit()` z pakietu Arm CMSIS dla M55
(`Cortex_DFP`, `system_ARMCM55.c`) ustawia ten bit, ale szablon ST dla STM32N6 (`system_stm32n6xx_fsbl.c` w
`cmsis-device-n6`) nie. Bez CCR.LOB każde `LE` działa jak zwykły skok wstecz w każdej iteracji; Arm nie podaje tego
kosztu, a model nie ma takiej opcji. Skok z wyniku odczytu (LDR PC, POP {PC}, TBB/TBH) rozstrzyga się w etapie CX: kara
3 to założenie modelu (SOG podaje tylko etap). POP/LDM z PC czyta PC jako pierwszy, więc trwa max(⌊(R+1)/2⌋, 4).

**FPU skalarne** (FPv5 SP+DP, FP16): VADD/VMUL/VFMA latencja 2, VMLA 4 (FPU zajęte 3), VDIV/VSQRT F32 16 (15),
F16 9 (8). Podwójna precyzja jest iteracyjna: VADD.F64 15 (14), VMUL.F64 21 (20), VFMA.F64 24 (23), VMLA.F64 36 (35),
VDIV.F64 29 (28). Na czas VDIV/VSQRT model blokuje cały potok F (15, 8 albo 28 cykli). SOG (tabela 3-15, uwaga 3)
pisze tylko, że dzielenie „block[s] any subsequent divide operations until complete”, a model LLVM
(`ARMScheduleM55.td`) zajmuje potok F na 1 cykl, więc niezależne instrukcje FP i MVE po VDIV mogą w sprzęcie ruszyć
wcześniej. To niepewne; dzielenie całkowite (SDIV/UDIV) blokuje w modelu tylko kolejne dzielenia.

**Helium (MVE).** Wektor 128-bit to 4 beaty po 32 bity; M55 wykonuje 2 beaty na takt („2-beat per tick machine”,
słownik SOG), więc instrukcja wektorowa trwa 2 takty po 64 bity. Model śledzi zajętość czterech
potoków wektorowych (LS odczyt/zapis, I liczby całkowite, F FPU i mnożenie, SY systemowe). Pierwszy takt instrukcji
może nałożyć się na ostatni takt poprzedniej, jeśli używają różnych potoków i nie ma zależności przez rejestr Q.
Nie nakładają się: instrukcja potoku I po zmiennoprzecinkowym VPT; dwie kolejne instrukcje, które przeplatają te same
dwa potoki (VABAV: I/F, VLDRW/VSTRW [Q, #imm]: LS/I), dzięki czemu zachowują przepustowość SOG 1/4 i 1/2; dwie
instrukcje zapisujące rejestr skalarny w tym samym etapie (port zapisu SRF w E2 albo E3: VMOV z linii do rejestru,
VMAXV, VADDV, VMLADAV, VIDUP…); skalarne przesunięcia 64-bit (ASRL, LSLL…). Instrukcje skalarne nakładają się
z drugim taktem wektorowej, z wyjątkiem dzielenia, CSEL, LDM/STM, LDRD/STRD, CLRM, TBB, instrukcji systemowych
(MRS, MSR, bariery, CPS, SVC, WFI…), skoków innych niż natychmiastowe, zapisów SP, ALU po odczycie/zapisie wektora
z zapisem bazy oraz każdej instrukcji po wektorowej, która kończy pętlę z niejawnym LE. Latencje: operacja
całkowita +1, mnożenie +2, odczyt +1, odczyt z przeplotem (VLD2/VLD4) +2, redukcja (VADDV, VMLADAV) 3, łańcuch
akumulatora 2, VABAV 5, VMAXV/VMINV (64/rozmiar elementu)+1. Gather/scatter: 64/rozmiar elementu taktów
(2 elementy na cykl); gather bajtowy (VLDRB) nie korzysta z forwardingu, więc na offsety z poprzedniej instrukcji
czeka 4 cykle dłużej; konflikt banku TCM +1. VMOV z rejestru do linii idzie potokiem F, gdy I jest zajęty. Zapis
wektora czeka tylko na pierwszy takt danych. W bloku VPT instrukcja czeka na gotowy predykat.

Model nie uwzględnia: braku forwardingu w E1 między wektorowymi instrukcjami FP i całkowitymi (SOG nie podaje
kosztu), błędnej predykcji skoku wstecz przy wyjściu z pętli i krótszego VDIV/VSQRT dla zera, nieskończoności i NaN.

Tryb „bez potoku” liczy dla M55 4 etapy dla instrukcji całkowitych i 5 dla instrukcji FPU i Helium (SOG 2.2,
tabela 2-2). Cache I jest dwudrożny, D czterodrożny, linia 32 B (TRM 10.9); domyślny model pamięci M55 to TCM bez
oczekiwania, z konfliktem banków DTCM (4 banki po 32 bity, bity adresu [3:2]). Czasy przerwań M55 (wejście 12 cykli,
wyjście 12, tail-chaining 6, odłożenie kontekstu FPU 18) to założenia modelu: ani SOG, ani TRM M55 nie podają tych
liczb; TRM wspomina tylko, że wybrane przerwania mogą mieć jeden dodatkowy cykl opóźnienia.

Emulator wykonuje wszystkie instrukcje MVE (liczby całkowite, float32 i float16), predykację VPT/VPST z maskami
bajtowymi, predykację ogona DLSTP/LETP, gather/scatter, przeplot VLD2/VLD4 i skalarne przesunięcia 64-bitowe
(ASRL, LSLL, SQRSHRL…). Semantyka według pseudokodu Arm i QEMU (`target/arm/tcg/mve_helper.c`): float32 w Helium
zawsze zeruje liczby subnormalne (FZ = 1, domyślny NaN), float16 według FPSCR.FZ16, VFMA i VCMLA mają jedno
zaokrąglenie. Test `tests/firmware/src/t_mve.c` porównuje ok. 950 słów wyników intrinsics z `arm_mve.h` z
referencją skalarną skompilowaną na komputerze (GCC i clang, -O0…-Ofast, LTO).

## Tryby potoku

Każdy pomiar daje cztery liczby:

| Tryb | Definicja w modelu |
|---|---|
| bez potoku | suma (liczba etapów − 1 + cykle wykonania) każdej instrukcji (M55: 4 etapy dla instrukcji całkowitych, 5 dla FPU i Helium), ale nie mniej niż czas do gotowego wyniku, plus czekanie na pobranie kodu z pamięci (wait-state'y, chybienia cache) i cykle wejścia i wyjścia z przerwań: instrukcja przechodzi wszystkie etapy, zanim ruszy następna. Cykle wykonania obejmują zajętość jednostki: VDIV.F32 na M4 to 14 cykli (TRM), VMUL.F64 na M55 20 (SOG) |
| potok zimny | pierwszy pomiar: pusty potok, zimny predyktor (M7, skoki wstecz M55), pusta pamięć pętli `LE` (M55), puste ART/cache |
| potok rozgrzany | najszybszy z kolejnych pomiarów tego samego wywołania (opcja „Powtórzenia” ≥ 2) |
| ideał | suma minimalnych czasów wykonania bez przestojów i kar za skoki (M7: pełne parowanie, M55: pary instrukcji 16-bitowych i nakładanie taktów Helium) plus cykle przerwań |

„Bez potoku”, „ideał”, wykorzystanie potoku (ideał / cykle), CPI (cykle / instrukcje) i zysk z potoku (bez potoku /
cykle) pochodzą z tego samego pomiaru co cykle benchmarku: z rozgrzanego, gdy są powtórzenia, bez nich z jedynego
(zimnego) pomiaru, a przy pomiarach o różnej liczbie instrukcji z pomiaru z medianą cykli.

Dzięki temu „bez potoku” nigdy nie wychodzi mniej niż cykle z potokiem, także przy łańcuchach zależnych instrukcji
o długim czasie (VDIV, VSQRT, działania na double). Test: `tests/js/timing_accounting.test.js`.

„Rodzaje instrukcji” w Analizie to cykle wykonania bez przestojów i kar za skoki, więc na rdzeniach wykonujących jedną
instrukcję naraz ich suma to cykle − przestoje. Na M55 liczy się to, o ile instrukcja przesuwa zegar: druga instrukcja
pary 16-bitowej 0, instrukcja Helium, której takt nakłada się na następną, 1, VLDM i VSTM cały transfer. M7 wykonuje do
dwóch instrukcji w cyklu i liczy zajętość każdej z nich, więc tam suma bywa większa niż czas (Analiza ma o tym notkę).

## Pamięć

| Model | Zachowanie |
|---|---|
| idealna | brak oczekiwania (RAM, trafienia w ART); **domyślna dla M0–M33**: wszystkie liczby w tym opisie zakładają kod i dane w pamięci bez wait-state'ów (0 WS) |
| flash | wait-state'y (domyślnie 5, jak STM32F4 przy 168 MHz). Bez bufora pobrań (`fetchQ` = 0, domyślnie): linie 128-bitowe, akcelerator ART (bufor instrukcji 64 linie, danych 8 linii) ukrywa wait-state'y przy powtórnym dostępie, dostęp sekwencyjny jest częściowo ukryty przez prefetch. Z buforem pobrań (`fetchQ` > 0, ustawienie „STM32G4”): model jednostki pobierania rdzenia, flasha 64-bitowego, ART i magistral, opisany niżej |
| cache | M7 i M55: cache I dwudrożny i D czterodrożny (TRM M7 5.9, TRM M55 10.9; domyślnie po 16 KB, linia 32 B, w zbiorze LRU — założenie, Arm nie opisuje algorytmu wymiany), kara za chybienie 10 cykli; dotyczy flash, AXI SRAM, SRAM1–3 i pamięci zewnętrznej (mapa adresów STM32H7) |
| TCM | brak oczekiwania (domyślny dla M7) |

Wartości są edytowalne w Ustawieniach. Na płytce flash ma wait-state'y przy wyższych taktowaniach (STM32F4 przy
168 MHz: 5, G4 przy 170 MHz: 4, L4 przy 80 MHz: 4); prefetch i ART ukrywają je w kodzie liniowym i w małych pętlach,
ale nie po każdym skoku. Wyniki z płytki porównuj z modelem „idealna” przy 0 WS (niskie taktowanie albo kod
w CCM), a na STM32G4 przy 170 MHz z ustawieniem „STM32G4”, patrz [calibration.md](calibration.md).

### STM32G4: flash 64-bitowy, ART, magistrale

Ustawienie „STM32G4” (`CL.Timing.MEM_G4`: ws = 4, ART włączony, `fetchQ` = 3) liczy dostęp do pamięci tak jak
układ: rdzeń pobiera kod słowami 32-bitowymi z jednego źródła naraz, a flash, ART i magistrale odpowiadają z własnymi
opóźnieniami. Reguły i ich źródła (RM = RM0440; „pomiar” = przypadki z [calibration.md](calibration.md),
NUCLEO-G474RE, 10/11.12.2026; parametry z etykietami i źródłami w `CL.Timing.MEM_META`):

- **Bufor pobrań rdzenia**: 3 słowa 32-bitowe (`fetchQ`; pomiar, faza D: `b_al32`, `b_unal16`, `dual_mov_b`,
  `loop_al32`, `loop_unal32`; 2 i 4 słowa pasują gorzej). Rdzeń pobiera jedno słowo naraz i nie przerywa
  rozpoczętego pobrania; wykonany skok kasuje słowa pobrane naprzód i żąda celu cykl przed swoim wykonaniem (wcześniej,
  gdy skok czekał w dekodowaniu: `brHide`).
- **Flash**: odczyt ma 64 bity (`fline` = 8 B, RM 3.3.1) i trwa ws + 1 cykli (RM 3.3.3); ostatnio przeczytana linia
  zostaje w buforze (trafienie: 1 cykl). Kod liniowy bez ART kosztuje 6 cykli na 8 B (D: `alu` 1,5 cykla na ADDS,
  `add32` 3 na ADD.W).
- **ART** (RM 3.3.3, 3.3.4): I-cache 1 KB (`artLines` = 64 × 16 B; model: LRU w kawałkach 64-bitowych; XC najlepiej
  zgadza się właśnie przy 1 KB), prefetch następnej linii, gdy port flasha jest wolny (kod liniowy spoza cache: 8 B na
  5 cykli, XC: `cl_fir4` 60, `cl_mm4` 50 cykli na obieg). D-cache 8 linii × 4 × 64 bity (`dLines`, `dcLine` = 32 B;
  bity ważności co 64 bity, LRU linii). Odczyt danych z flasha wyprzedza prefetch, który jeszcze nie ruszył, a czeka
  na odczyt już trwający (założenie dopasowane do `ldr_flash*`, `vldr_flash`). Bez ART dane mają własny bufor jednej
  linii.
- **Kod w SRAM1 przez magistralę S** (faza F): jedno pobranie naraz, słowo kodu kosztuje 1 + `sFetch` cykli
  (`sFetch` = 1; pomiar: `add32` 2 cykle, `vadd_x4` 8, `b_fwd` 4), faza adresu pobrania wypada `sOff` = 1 cykl po
  żądaniu. Dane na magistrali S czekają na wolny slot pobrania (`vldr_x4` 8, `ldr_x4` 6, `ldr_use` 4); przy kodzie
  w SRAM kolejne dostępy do danych też idą po kolei (`str_ldr`, `ldr_str` 3).
- **Matryca magistral** (`swPen` = 1; w kalibracji także w modelu „idealna” fazy X16): dostęp, którego faza adresu
  wypada w fazie danych poprzedniego dostępu do innego slave'a (flash, CCM SRAM, SRAM1, SRAM2, peryferia; mapa
  pamięci RM 2.1, 2.2), czeka 1 cykl, jeśli poprzedni dostęp też był nakładany albo bieżący jest zapisem (pomiar X16:
  `ldr_flash_ldr`, `str_ldr_flash`, `s2_s_ld`, `s_s2_st`, `l_s_st`; bez kary: `f_s_ld`, `s_f_ld`). PPB nie jest
  slave'em matrycy (prywatna magistrala rdzenia) i nie płaci (faza G: przypadki `la_*`).

Zgodność z płytką (raport gcc z 11.12.2026, ponowna analiza `board.py --reanalyze`; w nawiasach program z clanga):

| Faza | Warunki | Wcześniej | Model „STM32G4” |
|---|---|---|---|
| C | 170 MHz, 4 WS, ART | 91/91 | 91/91 |
| D | 170 MHz, 4 WS, bez ART | 21/91 | 84/91 (84) |
| E | 170 MHz, kod w CCM SRAM (ICode/DCode), ART | 91/91 | 91/91 |
| F | 170 MHz, kod w SRAM1 | 31/91 (model „idealna”) | 79/91 (82) |
| X16 | 16 MHz, 0 WS (`swPen`) | 284/349 | 294/349 (296) |
| XC | 170 MHz, 4 WS, ART | 256/349 | 293/349 (297) |
| XD | 170 MHz, 4 WS, bez ART | 42/349 | 240/349 (257) |
| G170 | wyjątki, 170 MHz, ART | 139/178 | 133/178 (132) |

Kernele przy 170 MHz z ART (H170, płytka − model, gcc): `arm_fir_f32` +337 → +211, `arm_cfft_f32` +583 → +201,
`arm_biquad_cascade_df1_f32` +145 → +133, funkcje w C −7…+21 → +1…+13. Program z clanga: `arm_cfft_f32` +935 → +241,
`arm_biquad_cascade_df1_f32` +252 → −1, `arm_fir_f32` +829 → +545. Reszta to głównie kara za 32-bitowe instrukcje pod
4n+2, widoczna też przy 0 WS (H16: `arm_fir_f32` +213, `arm_biquad_cascade_df1_f32` +131; sekcja „Niepewności”).

Różnice, które zostały:

- D (7): `bl_pushpop` −3 (model wolniejszy), `b_unal32` −0,5, `ldrh_wb2` +0,4, `ldr_unal` +0,25, reszta ±0,1.
- F (12): dostępy wielosłowowe (`vldm4`, `vldr64` +1, `vpush_vpop4` +2), `ldr_unal` +2,5, `str_x2` +0,75, odczyt
  zależny od odczytu (`ldr_ldr_dep`, `dual_add_ldr` +1), `bl_pushpop` +1.
- XD (109): 77 różni się o najwyżej 0,5 cykla na kopię. To skutki brzegowe: koszt kopii liczony jest z różnicy bloków
  N1 i N2, a położenie granic linii 8 B względem początku bloku zmienia pobieranie pierwszej i ostatniej kopii.
  Większe: literały (`ldr_lit` +2, `ldr_litw`, `ldr_lit_x2` +1), `tbb` +2, `tbh` +3, `fir_outer8` +17.
- XC (56): CCM SRAM +1 w 16 przypadkach i ciągi pod 4n+2 (`u_*`, `a_*`; te same różnice co X16, sekcja
  „Niepewności”), `crc_iter` +11, `fir_outer8` +13…+19, literał po skoku (`b42_vldr_pc`, `b42_ldrw_pc` +4), `tbb` +3,
  `ldr_flash_s32` i `ldr_flash_s128` +2,4.
- G170: pozycje bazowe `cpsie_base` i `ret_base`, od których liczy się kilkanaście pozostałych. Kod jednej rundy
  pomiaru wyjątków jest większy niż 1 KB, więc LRU modelu usuwa go z I-cache między rozgrzewką a pomiarem (`ret_base`:
  model 21, płytka 8; z I-cache ≥ 8 KB model daje 5). Na płytce część kodu przetrwa, czyli wymiana w I-cache ART nie
  działa jak czyste LRU; algorytmu wymiany nie ustalono.

## Przerwania (NVIC)

`ui/js/emu/nvic.js` modeluje: priorytety (2 bity na M0/M0+, 4 bity na pozostałych), PRIMASK, BASEPRI, FAULTMASK,
SysTick, SVC i PendSV, rejestry ISER/ICER/ISPR/ICPR/IPR/STIR/SHPR/ICSR/VTOR/FPCCR.

- **Wejście**: odłożenie ramki 8 słów (R0–R3, R12, LR, PC, xPSR) z wyrównaniem do 8 bajtów, EXC_RETURN w LR, pobranie
  wektora. Koszt (pamięć bez wait-state'ów): M0 16 (blog Arm o opóźnieniu przerwań), M0+ 15 (TRM M0+ 3.6.1: „The worst
  case interrupt latency … is 15 cycles”), M3 i M4 12 (TRM M3 i M4 3.9.2), M33 12 i M7 12 (dane Arm), M55 12
  (założenie). Na M3, M4 i M33 czas wejścia liczy się od początku instrukcji, przy której przerwanie zostało przyjęte;
  gdy czekało zablokowane przez PRIMASK, BASEPRI albo FAULTMASK, od początku odblokowującego CPSIE i albo MSR. Zanim
  procesor wejdzie do procedury, wykonują się jeszcze instrukcje z następnych 4 bajtów (dwie 16-bitowe, jedna 32-bitowa,
  także ISB), ale nie CPSID: przerwanie między CPSIE i a CPSID i jest przyjmowane (AN321 §4.7: „can execute up to TWO
  additional instructions before entering the interrupt service routine”). Pomiar na NUCLEO-G474RE: pierwsza instrukcja
  procedury startuje 12 cykli po początku CPSIE i albo MSR PRIMASK, niezależnie od tego, czy w tym czasie wykonały się
  dwie instrukcje 16-bitowe, LDR.W czy ISB. Na M3 model robi to samo (założenie, ten sam tekst TRM). EXC_RETURN w LR:
  Armv6-M i Armv7-M 0xFFFFFFF1 / F9 / FD (procedura / wątek z MSP / wątek z PSP; z ramką FPU E1 / E9 / ED), Armv8-M bez
  TrustZone (M33, M55, stan Non-secure) 0xFFFFFFB0 / B8 / BC, z ramką FPU A0 / A8 / AC (ARMv7-M ARM B1.5.8, Armv8-M ARM
  DDI0553B.z, pseudokod `PushStack` i `ExceptionTaken`). Powrót rozpoznaje instrukcja (BX, POP, LDM, LDR do PC w trybie
  procedury), a nie sam adres; niepoprawna wartość daje UsageFault INVPC.
- **Wyjście**: zdjęcie ramki. M3 12 cykli (TRM M3 3.9.2: „Returns from interrupts similarly take twelve cycles”),
  M4 10 (TRM M4 3.9.2: „ten cycles”). Na M0, M0+, M33, M7 i M55 Arm nie podaje liczby: model przyjmuje koszt równy
  wejściu (założenie). Na M3, M4 i M33 ten czas obejmuje samą instrukcję powrotu i napełnienie potoku: liczy się
  od początku BX LR, a przy POP/LDM z PC od końca odczytów (1+N cykli). Pomiar na NUCLEO-G474RE: wątek wraca 10 cykli
  po starcie BX LR i 10 po odczytach POP {r4, pc}, tail-chaining zaczyna procedurę 6 cykli po starcie BX LR;
  wyrównanie adresu powrotu nie zmienia czasu.
- **Ramka FPU**: gdy przerwany kod używał FPU (CONTROL.FPCA = 1), ramka ma 26 słów (S0–S15, FPSCR i słowo
  rezerwowe); rejestry są naprawdę zapisywane i odtwarzane. Zapis i odczyt rejestrów FPU kosztują po 17 cykli
  (M4: TRM 3.9.2 podaje wejście 29 = 12 + 17 przy aktywnym kontekście FPU bez leniwego odkładania i powrót 27 = 10 + 17;
  na M33 i M7 17, na M55 18 to założenia). Pomiar na NUCLEO-G474RE potwierdza 29 i 27.
  - Leniwe odkładanie (FPCCR.LSPEN = 1, domyślnie): wejście rezerwuje miejsce, a zapis następuje dopiero przy pierwszej
    instrukcji FPU w procedurze. Trwa on 19 cykli na M4 (pomiar na NUCLEO-G474RE: pierwsza instrukcja FPU procedury trwa
    o 19 cykli dłużej niż bez zapisu; parametr `irqLazySave`) i, przez analogię, na M33; na M7 i M55 tyle co zapis przy
    wejściu. Wyzwala go także pierwsza instrukcja FPU procedury o wyższym priorytecie, która wywłaszczyła procedurę bez
    FPU: FPCAR wciąż wskazuje miejsce w pierwszej ramce (AN298, rozdz. 3, rys. 5). Gdy procedura nie użyła FPU, powrót
    nie odtwarza rejestrów FPU i kosztuje tyle, co zwykły (AN298: LSPACT).
  - FPCCR.LSPEN = 0: rejestry FPU zapisywane przy wejściu (M4: 29 cykli) i odtwarzane przy powrocie (27).
  - Tail-chaining zeruje CONTROL.FPCA tak jak zwykłe wejście (ARMv7-M ARM B1.5.6 i B1.5.12: TailChain wywołuje
    ExceptionTaken), więc procedura, do której przeszedł tail-chaining, zaczyna bez kontekstu FPU.
- **Monitor wyłączności**: wejście do procedury obsługi i powrót z niej kasują zaznaczenie LDREX, więc STREX
  przerwany przez przerwanie zwraca 1 i pętla atomowa powtarza próbę.
- **Tail-chaining**: 6 cykli od końca procedury do pierwszej instrukcji następnej, bez zdejmowania i odkładania ramki
  (TRM M3 i M4 3.9.2; na M0/M0+/M33/M7/M55 6 to założenie). Dalej: **wywłaszczanie** przez wyższy priorytet,
  **WFI** (czas bezczynności do następnego zdarzenia), zgubione zgłoszenia (NVIC pamięta jedno oczekujące zgłoszenie
  na przerwanie).
- **Późne zgłoszenie** (*late arrival*): zgłoszenie o wyższym priorytecie grupowym, które przyjdzie w czasie wejścia
  (zanim ruszy pierwsza instrukcja procedury), przejmuje rozpoczęte wejście: ramka nie jest odkładana drugi raz,
  procesor pobiera nowy wektor, a pierwotne przerwanie czeka i wchodzi potem przez tail-chaining (TRM M3 r2p0 5.7,
  ARMv7-M i ARMv6-M ARM B1.5.11). Koszt: procedura późnego przerwania startuje po pełnym czasie wejścia, ale nie
  wcześniej niż 8 cykli po zgłoszeniu na M4 (pomiar na NUCLEO-G474RE, pozycje `la_NN`: SysTick przychodzi w czasie
  wejścia do przerwania o niższym priorytecie; parametr `irqLate`) i przez analogię na M33, a 6 cykli (jak
  tail-chaining, założenie; Arm nie podaje liczby) na pozostałych rdzeniach. Na M4 zgłoszenie w ostatnich 2 cyklach
  wejścia nie jest już późnym zgłoszeniem (`lateCut`): wywłaszcza nową procedurę drugim odłożeniem ramki, 12 cykli
  po zgłoszeniu, przed jej pierwszą instrukcją, a w ostatnim cyklu wejścia po niej (`firstCut`).
- **Zgłoszenie w czasie powrotu** (*pop pre-emption*): przerwanie, które przyjdzie w czasie zdejmowania ramki
  i może wywłaszczyć przerwany kod, przerywa powrót i jest obsługiwane jak tail-chaining (TRM M3 r2p0 5.8.1: „abandons
  the stack pop, rewinds the stack pointer, and services the exception as a tail-chain case”; ARMv7-M ARM B1.5.12).
  Procedura startuje 8 cykli po zgłoszeniu na M4 (pomiar `la_NN`) i M33, 6 na pozostałych rdzeniach (założenie).
  Na M0/M0+ model postępuje tak samo; ARMv6-M ARM na to pozwala, TRM M0/M0+ tego nie opisuje.
- **Zgłoszenie tuż przed powrotem** (M4, pomiar `la_31`–`la_33`; M33 przez analogię): przerwanie o wyższym
  priorytecie, które przyjdzie, gdy jedną z dwóch następnych instrukcji procedury jest jej powrót (BX LR,
  POP {…, pc}), nie wywłaszcza jej. Procedura kończy się, a przerwanie wchodzi przez tail-chaining 8 cykli po
  zgłoszeniu (parametr `retLook`). Na płytce: SysTick 1–3 cykle przed BX LR procedury kończącej się
  LDR.W (DWT), STR, BX LR.
- **Moment przyjęcia** (M4, pomiar; M33 przez analogię): wejście zaczyna się w chwili zgłoszenia, także w środku
  instrukcji albo w czasie jej oczekiwania (np. VDIV czekającej na FPU). UDIV/SDIV są porzucane i po powrocie
  wykonują się od nowa. LDM/STM/PUSH/POP są przerywane i po powrocie dokańczane (adres powrotu wskazuje na nie):
  cykle wykonane przed wejściem nie powtarzają się. Pomiar 2026-12-11 (`st_ldm_N.end`: SysTick w każdym z 9 cykli
  LDM z 8 rejestrami w ciągu 40 takich LDM): cały ciąg trwa na płytce 401 cykli niezależnie od miejsca przerwania,
  tylko przy dwóch miejscach 398 i 399. Gdyby LDM wykonywał się od nowa, trwałby 402–409. Model liczy 401 (emulator
  wykonuje LDM jeszcze raz, ale bez cykli sprzed wejścia: `contCredit` w `nvic.js` i `timing.js`; test w
  `tests/js/emulator.test.js`). Skąd 2–3 cykle mniej w dwóch miejscach, pomiar nie mówi. Pozostałe instrukcje kończą się
  w czasie odkładania ramki (parametr `irqAtPend`; pozycje `win_*` i `st_*`: opóźnienie SysTick jest stałe w ciągach
  UDIV, LDM i VDIV). Zapis ustawiający oczekiwanie (ISPR, ICPR, ICSR, STIR) działa 2 cykle po starcie zapisu
  (`ppbPend`), więc PendSV ustawiony przez ICSR wchodzi po następnej instrukcji. SysTick liczy od cyklu po zapisie
  włączającym (`stStart`): procedura startuje LOAD + 16 cykli po starcie tego zapisu.
- **Statystyki narzutu** (wejście, wyjście, zapis FPU) liczą koszt rejestrów FPU tylko raz, w pozycji „zapis FPU”;
  ich suma równa się cyklom spędzonym na obsłudze wyjątków.

Gdy przerwania zajmują cały czas procesora, build jest oznaczony jako przeciążony: po 20 000 tail-chainach z rzędu
do procedur źródeł okresowych bez limitu liczby zgłoszeń (`STARVED_CHAIN` w `nvic.js`; emulator kończy wtedy przebieg)
albo gdy program dojdzie do limitu instrukcji po co najmniej 100 tail-chainach z rzędu lub przy obciążeniu przerwaniami
co najmniej 90 % (`machine.js`). Limit instrukcji przy lekkich przerwaniach zostaje zwykłym komunikatem o limicie.

## Niepewności (M3/M4/M33) i kalibracja

Zestaw `tests/calib` mierzy na płytce to, czego nie rozstrzygają dokumenty ([calibration.md](calibration.md)).
Pomiar na NUCLEO-G474RE (STM32G474RE, Cortex-M4F r0p1, 2026-12-10;
[wyniki](../tests/calib/measurements/nucleo_g474re_2026-12-10.md),
[sprawozdanie](../tests/calib/measurements/nucleo_g474re_2026-12-10_sprawozdanie.md), noc 10/11.12:
[sprawozdanie](../tests/calib/measurements/nucleo_g474re_2026-12-11_sprawozdanie.md)) rozstrzygnął dla M4: VSTR
1 cykl, VMOV 1, dzielenie, STR i VSTR po odczycie, odczyty z zapisem bazy, PPB, P = 3 dla POP z PC, ISB 3 cykle,
VCMP + VMRS, 2 cykle pracy całkowitej (także LDR/STR) w cieniu VFMA, VSTR po VFMA, karę za 32-bitowy cel skoku pod
4n+2 także dla odczytów, niewyrównane zapisy, wejście 12, wyjście 10 i tail-chaining 6 cykli, późne zgłoszenie
i zgłoszenie w czasie powrotu (8 cykli). Wszystkie 91 przypadków zestawu zgadzają się z modelem co do cykla
(przy 16 MHz, przy 170 MHz z ART i z kodem w CCM), także w przebiegach ACTLR.DISOOFP i DISFOLD; z 307 przypadków
dodatkowych (faza X16) 261, z 162 pozycji wyjątków 158 (w nocy 10/11.12, z nowymi przypadkami: 294 z 349 i 171
ze 178; nowe różnice to prawie wyłącznie ciągi pod 4n+2 opisane niżej). Test funkcjonalny (2622 testy instrukcji: rejestry, flagi,
FPSCR) zgadza się bit po bicie we wszystkich 2622 testach, bez wykluczeń: emulator liczy też flagi wyjątków FPSCR,
tryby zaokrąglania, FZ, DN i AHP (przed wersją 3.0 370 testów różniło się tylko tymi polami). Otwarte zostają:

- **32-bitowe instrukcje pod adresem 4n+2** (instrukcja zaczyna się w połowie słowa). Na płytce zależą od
  wyrównania, model tego nie liczy. Ciągi N jednocyklowych 32-bitowych instrukcji z NOP przed albo za nimi, cykle na
  kopię (przypadki `a_*` pod 4n, `u_*` pod 4n+2; długości 3–8, VMUL i pojedyncze odczyty `al_*` doszły w nocy
  10/11.12):

  | Ciąg | N | płytka 4n | płytka 4n+2 | model |
  |---|---|---|---|---|
  | ADD.W | 4, 8 | 6, 10 | 6, 10 | 6, 10 |
  | VFMA (3 cykle) | 4 | 12 | 12 | 12 |
  | LDR.W | 3, 4, 5, 6, 8 | 5, 6, –, –, 10 | 5, 7, 8, 10, 13 | 6, 7, 8, 9, 11 |
  | STR.W | 3, 4, 5, 6, 8 | 5, 6, –, –, 10 | 5, 7, 8, 9, 12 | 5, 6, 7, 8, 10 |
  | VMUL | 4, 6, 8 | 6, –, 10 | 7, 9, 12 | 6, 8, 10 |
  | VLDR, VSTR, VSTR i VLDR na przemian | 4 | 6, 6, 6 | 7, 7, 7 | 7, 6, 7 |
  | (LDR.W, STR.W) × 4, (STR.W, LDR.W) × 4 | 8 | 10, 10 | 13, 12 | 10, 11 |
  | (LDR.W, ADD.W) × 2 | 4 | 8 | 8 | 8 |

  Dwie rzeczy naraz. Po pierwsze NOP zaraz po odczycie z SRAM1 nie kosztuje cyklu: LDR + NOP 2 cykle, LDR.W + NOP +
  NOP 3, VLDR + NOP + NOP 3, także pod 4n+2 i po odczycie nakładanym na poprzedni (`al_*`); po ADDS, STR albo drugim
  NOP-ie NOP kosztuje 1. Model liczy 1, stąd −1 w ciągach odczytów pod 4n. Reguły nie dodano: po odczycie z flasha
  albo z CCM i po parze odczytów z różnych pamięci NOP kosztuje cykl (`c_ld_nop`, `ldr_ccm_nop2`, `f_s_ld`, `vf_vs`,
  `l_s_ld`, `pst_s_ld`), a bez kary pod 4n+2 zepsułyby się `u_ldr4`, `u_vldr4`, `u_vstr_vldr` (próba: 13 przypadków
  poprawionych, 13 zepsutych). Po drugie pod 4n+2 dochodzi kara zależna od długości ciągu: do 3 instrukcji nic, potem
  przy odczytach 1 cykl na każde 2 następne (⌊(N−2)/2⌋: 4 → 1, 6 → 2, 8 → 3, licząc od kosztu z darmowym NOP), przy
  zapisach i VMUL 1 na każde 3 (⌊(N−1)/3⌋: 4 → 1, 6 → 1, 8 → 2). ADD.W pod 4n+2 kary nie ma (8 po sobie), VFMA też nie
  (3 cykle, pobieranie nadąża), a ADD.W między odczytami ją usuwa. Wygląda to na ograniczenie pobierania kodu:
  instrukcja odczytu, zapisu albo FPU pod 4n+2 potrzebuje dwóch słów kodu, a przy jednej instrukcji na cykl
  pobieranie nie nadąża. Dlaczego ADD.W tego nie ma, pomiary nie mówią.

  To tłumaczy różnice kerneli przy 0 WS (raport gcc z 11.12, faza H16). W `arm_biquad_cascade_df1_f32` cała pętla
  (VLDR, VMUL/VFMA, VSTR) leży pod 4n+2: płytka +131 cykli (2,7 %), z czego 64 obiegi × 2 = 128. Ta sama pętla
  przepisana jako przypadek pomiaru daje +2 na obieg pod 4n+2 (`bq_iter_b42s`) i 0 pod 4n (`bq_iter_b40`).
  W `arm_fir_f32` (+213, przy 16 współczynnikach 2,6 %; 10.12, przed zmianami modelu z nocy: +245…+248) nadwyżka
  nie zależy od liczby współczynników (8, 16 i 24: ta sama w każdym przebiegu), więc nie leży w pętli wewnętrznej
  (przypadek `fir_iter` zgadza się z modelem), tylko w zewnętrznej (16 obiegów, kopiowanie stanu parami LDR.W/STR.W
  i 8 × VSTR pod 4n+2): jeden jej obieg odtworzony z tymi samymi wyrównaniami trwa na płytce 15–17 cykli dłużej niż
  w modelu (`fir_outer8`), także z literałem w SRAM zamiast we flashu. `arm_cfft_f32` (64 punkty, +55,
  1,3 %) nie był rozbijany; ma wiele VLDR/VSTR pod 4n+2 i czyta współczynniki z flasha. Kernele C skompilowane
  clangiem (noc 10/11.12): clang na M4 nie używa VFMA (VMUL + VADD) i częściej kładzie 32-bitowe instrukcje FPU pod
  4n+2; `biquad_f32_c` +260 cykli (5,3 %), `matmul_f32_c` +508 (2,7 %), `fir_f32_c` +641 (2,9 %), z gcc +11, +1, +2.
  Pętle wewnętrzne odtworzone jako przypadki (`cl_*`: ciąg kopii, `lp_*`: prawdziwa pętla ze skokiem wstecz): w fir
  wszystko leży pod 4n i obieg zgadza się z modelem (33 i 35 cykli), w matmul płytka +1 na obieg (432 obiegi), w biquad
  +4 na obieg (64 obiegi, czyli 256 z 260). Nadwyżka `fir_f32_c` leży poza pętlą wewnętrzną (w zewnętrznej są LDR.W
  i ADD.W pod 4n+2), nie była rozbijana. Pary VMUL/VADD z VLDR, VSTR albo ALU pomiędzy (10 przypadków) zgadzają się
  z modelem, więc reguły potoku FPU są dobre. Reguły dla 4n+2 nie dodano: do niej potrzebny jest model bufora
  pobierania instrukcji, który zgadza się też z przypadkami mieszanymi (przeplot odczytów z zapisami, pętle kerneli).
  Model bufora pobrań z sekcji „Pamięć” liczy tylko czekanie na pamięć (flash z wait-state'ami, kod w SRAM), więc tej
  kary nie daje: przy 170 MHz z ART różnice są te same co przy 16 MHz, a bez ART (XD) płytka i model zgadzają się, bo
  tempo i tak wyznacza flash.
- **Dostępy do różnych pamięci STM32G4 po sobie** (dane, przy 16 MHz i 0 WS; tak samo przy 170 MHz). Przejścia
  flash ↔ SRAM1, SRAM2 ↔ SRAM1 i zapis po dostępie do innej pamięci liczy reguła matrycy magistral (`swPen`, sekcja
  „Pamięć”). Otwarte zostają CCM SRAM (0x1000_0000, 16 przypadków, model o 1 za szybki) i PPB:
  - odczyt z CCM, po którym następna instrukcja zapisuje rejestr: +1 (`ldr_ccm`, `ldr_ccm_use`, `c_ld_mov`,
    `vldr_ccm`, `c_alu_c`, `c_alu2_c`); z NOP-em zamiast niej 0 (`c_ld_nop`, `ldr_ccm_nop2`), z odczytem z SRAM1 po
    ADDS też 0 (`c_alu_s_ld`);
  - CCM nakładany z inną pamięcią: +1 w obie strony (`c_s_ld`, `s_c_ld`, `c_f_ld`, `f_c_ld`, po zapisie do CCM:
    `cst_s_ld`, `cst_sst`), ale zapis do CCM po innej pamięci bez kary (`s_cst`, `sst_cst`); para CCM + SRAM1
    powtarzana bez przerwy kosztuje 5 cykli (`ldr_ccm_ldr`, `ldr_ldr_ccm`, `ldr_ccm_str`, `ldr_sram_str_ccm`; model 4);
  - zapis do PPB i zaraz dostęp do SRAM1 +2 (`str_ppb_str`, `str_ppb_ldr`), odczyt z SRAM1 albo zapis do SRAM1 i zaraz
    zapis do PPB +1 (`s_pst`, `sst_pst`).

  Jednej prostej reguły dla CCM nie znaleziono. Część przypadków nakłada się z efektem potoku „LDR, ALU, LDR”, który
  na płytce bywa o cykl szybszy od modelu (`f_alu_s_ld` −1, `pst_nop_s_ld` −1).
- Pozycje wyjątków różniące się o ±1 cykl zależnie od ułożenia kodu: `exit` (płytka 9, model 8), `win_udiv_entry`,
  `st_udiv_0`, `st_vdiv_13`. Przy 170 MHz z ART (faza G170) 133 ze 178 z modelem „STM32G4” (139 z prostszym modelem
  linii 128-bitowych): wejście, wyjście i tail-chaining są dłuższe o czas pobierania wektora i kodu procedury,
  a pozycje bazowe zależą od tego, ile kodu rundy pomiaru zostaje w I-cache ART (sekcja „Pamięć”).
- M3: reguła STR po odczycie (stPipe) i liczenie wejścia i powrotu od CPSIE/BX pochodzą z TRM i z pomiaru M4, nie
  z pomiaru M3. Bez pomiaru zostają też: odczyty z zapisem bazy bez nakładania (TRM M3 DDI0337I), wzór dzielenia
  (2 + ⌈b/4⌉), P najwyżej 3, odczyty z PPB bez dodatkowego cyklu, czasy pośrednie długich mnożeń (Arm podaje zakresy
  3–5 i 4–7; model zna tylko skrajne wartości), niewyrównane zapisy (model: jak zapis wyrównany plus kara).
- M33: wszystkie czasy (brak danych Arm; model używa wartości M4, także zmierzonych na G474), w tym parowanie
  instrukcji 16-bitowych.
- Kod wykonywany z SRAM przez magistralę System i flash 64-bitowy z wait-state'ami bez ART liczy tylko ustawienie
  „STM32G4” (pomiar na G474). Inne układy (np. STM32F4: linie 128-bitowe, inny ART) mają tylko prostszy model „flash”
  bez pomiaru.
- Przerwania na M0/M0+: wyjście (model: równe wejściu), tail-chaining, późne zgłoszenie i zgłoszenie w czasie powrotu
  (model: 6 cykli).

## Czego model nie obejmuje

- TrustZone w czasie wykonania (instrukcje SG/BXNS są opisane, ale nie symulowane),
  przełączanie kontekstu RTOS przez PSP.
- Peryferia: odczyty z obszaru 0x4000_0000–0x5FFF_FFFF zwracają 0, zapisy są ignorowane i liczone.
- Rywalizacja o magistralę (DMA, drugi rdzeń), stany uśpienia głębsze niż WFI.
- Instrukcje zmiennoprzecinkowe Helium (MVE) nie ustawiają skumulowanych flag wyjątków FPSCR (IOC, DZC, OFC, UFC,
  IXC, IDC). Sprzęt je ustawia (pseudokod FPProcessException w DDI 0553), tylko dla aktywnych pasów; qemu-arm
  `-cpu cortex-m55` robi to samo. Na wyniki obliczeń i cykle nie ma to wpływu, różni się tylko odczyt FPSCR.
  Skalarne FPU (M4, M7, M33, M55) liczy wszystkie te flagi, FPSCR.RMode, FZ, DN i AHP według pseudokodu Arm (DDI 0403E
  A2.7, DDI 0553): na NUCLEO-G474RE zgadza się 2622 z 2622 testów fazy I. Skalarna połowa precyzji M55 (FZ16 zeruje
  subnormalne bez IDC) jest sprawdzona tylko z pseudokodem, nie na sprzęcie.
- Kodowania, które Arm opisuje jako UNPREDICTABLE, nie naśladują konkretnego układu: część zatrzymuje program (np. UBFX
  z lsb + width > 32), część liczy wynik tak, jakby ograniczenia nie było (np. VQDMULLT z Qd = Qn). Kompilatory ich nie
  generują.
- Dokładne czasy funkcji bibliotecznych zależą od użytej biblioteki: GCC linkuje newlib-nano i libgcc, clang
  uproszczony runtime z `runtime/clang`.
