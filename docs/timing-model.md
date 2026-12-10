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
   forwardingu; TRM M4 3.3.3: „There is no forwarding path for this scenario”).
4. Sąsiednie odczyty LDR nakładają fazy adresu i danych: N niezależnych odczytów kosztuje N+1 cykli. Tak samo po
   LDR nakładają się STR z przesunięciem rejestrowym i LDREX/STREX (TRM M3 3.3.2, M4 3.3.3). Nakładanie przerywa odczyt
   z zapisem bazy (założenie modelu), adres zależny od poprzedniego odczytu, LDR PC, a po STR z przesunięciem
   rejestrowym nic się nie nakłada. Pojedynczo: STR z przesunięciem stałym 1 cykl, STR z przesunięciem rejestrowym
   2, STREX 2.
5. Niewyrównany LDR/STR/LDRH/STRH (M3/M4/M33) kosztuje +1 cykl (słowo pod adresem parzystym, półsłowo pod
   nieparzystym) albo +2 (słowo pod adresem nieparzystym).
6. Wykonany skok kosztuje 1+P cykli (P = ponowne napełnienie potoku). Tabele TRM M3/M4 podają P = 1…3 „zależnie od
   wyrównania i szerokości instrukcji docelowej oraz od tego, czy procesor zdąży wcześniej wyznaczyć adres”. Model
   (M3, M4 i, z braku danych, M33):
   - **P = 1** dla skoków, których adres jest znany w dekodowaniu (*branch forwarding*, TRM M3 r2p0 1.4–1.5): B,
     skoki warunkowe (BNE…), CBZ/CBNZ, BL (PC + stała) i BX LR. Gdy LR zmieniła instrukcja tuż przed BX LR, adres
     nie jest jeszcze gotowy: P = 2. Zgadza się z pomiarami: pętla SUBS + BPL kosztuje 3 cykle na obrót (strojenie
     pętli opóźniającej w bibliotece modm: M4 z kodem na magistrali ICode, STM32F303 i G476, oraz M33). Z kodem
     w SRAM pobieranym przez magistralę System (np. STM32F4, L4) ta sama pętla trwa 4 cykle; model tej kary nie liczy.
   - **P = 2** dla skoków liczonych w ALU („ALU branch not forwarded”, TRM M3 rys. 1-2): BX Rm, BLX Rm, MOV/ADD PC;
     ISB opróżnia potok tak samo (3 cykle).
   - **P = 3** dla skoków przez odczyt: LDR PC 2 + 3 = 5 cykli, TBB/TBH 2 + 1 + 3 = 6 (TRM M3 3.3.2, M4 3.3.3);
     POP/LDM z PC 1+N+3 przez analogię do LDR PC (założenie).
   - **+1**, gdy instrukcją docelową jest 32-bitowa instrukcja pod adresem 4n+2 (potrzebne drugie słowo pobrania),
     przy czym P nie przekracza 3 (założenie wyprowadzone z opisu TRM).

   Poprzednia wersja modelu przyjmowała P = 2 dla wszystkich skoków (parametry `branchP`, `blP`, `bxP`, `popPcP`,
   `alignP` w Ustawieniach pozwalają ją odtworzyć). Nowe wartości dają od 0,4 % mniej cykli (arm_rfft_fast_f32 na M4)
   przez 4,5 % (ta sama funkcja na M3, soft-float) do 11 % (krótka pętla iloczynu skalarnego na M4).
   Blok IT po 16-bitowej instrukcji nie kosztuje nic (folding). DMB/DSB i MRS/MSR 1 cykl (TRM: 1+B oraz „1 albo 2”;
   model przyjmuje minimum), WFI/WFE 1 cykl plus czas uśpienia.
7. Instrukcje wielocyklowe: LDM/STM/PUSH/POP 1+N, LDRD/STRD 3 (bez nakładania z sąsiadami), dzielenie 2–12 (M3/M4;
   model: 2 + ⌈b/4⌉, gdzie b to różnica długości dzielnej i dzielnika w bitach; Arm nie publikuje wzoru). Na M3
   MUL 1, MLA/MLS 2, a długie mnożenia kończą się wcześniej dla małych argumentów: UMULL/SMULL 3, UMLAL/SMLAL
   4 cykle, gdy oba argumenty mnożenia mieszczą się w ±2¹⁶ (próg to założenie modelu), w przeciwnym razie 5 i 7.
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
   VLDM/VSTM/VPUSH/VPOP 1+N (N = liczba słów), VSTR 1 (model GCC; tabela TRM podaje 2, do sprawdzenia na płytce).
   VMOV między rejestrem rdzenia a rejestrem FPU 2 cykle (także para rejestrów ↔ dwa rejestry S albo jeden D),
   połówka rejestru D (VMOV.32 Dd[x]) 1, VCMP 1, VMRS/VMSR 1.

M0 i M0+ nie nakładają odczytów (każdy LDR/STR 2 cykle), skok kosztuje 3 (M0) albo 2 (M0+) cykle, BL 4 albo 3,
POP z PC 4+N albo 3+N (N liczy także PC). MRS/MSR, DMB/DSB/ISB trwają 4 (M0) albo 3 (M0+) cykle, WFI/WFE 2, MULS 1
(szybki mnożnik, jak w układach STM32; wariant z mnożnikiem 32-cyklowym to parametr modelu `mul32`). M0+ ma
jednocyklowy port I/O: LDR/STR pod adresami 0x5000_0000–0x5FFF_FFFF (GPIO w STM32G0/L0/C0/U0) trwa 1 cykl.
Niewyrównany dostęp na ARMv6-M kończy się HardFaultem (emulator zatrzymuje program z komunikatem). Na każdym rdzeniu
wyrównania do rozmiaru dostępu wymagają LDM/STM, LDRD/STRD, LDREX/STREX, LDA/STL, VLDR/VSTR/VLDM/VSTM i odczyty
oraz zapisy Helium (w sprzęcie UsageFault); zwykłe LDR/STR/LDRH/STRH od M3 mogą być niewyrównane.

**M33**: ARM nie publikuje czasów instrukcji. Model używa wartości M4 (ten sam trzyetapowy potok, jednocyklowy MAC,
te same reguły P i nakładania FPU) i FPv5 zamiast FPv4. Ograniczone równoległe wydawanie par instrukcji 16-bitowych
(„limited dual issue”, karta katalogowa M33 i Generic User Guide) nie jest modelowane, bo Arm nie publikuje reguł
parowania. Oszacowanie górne na śladach z emulatora: gdyby M33 parował jak M55 (druga instrukcja z klasy „11” SOG M55,
bez zależności), w arm_rfft_fast_f32, arm_cfft_q31, arm_fir_f32 i arm_dot_prod_f32 odpadłoby 0,1–1,3 % cykli; gdyby
parował każde dwie niezależne jednocyklowe instrukcje 16-bitowe (poza parą odczyt/zapis), do 9 % (cfft_q31). Dla
kodu sterującego z wieloma krótkimi instrukcjami różnica może być większa. Model M33 może więc zawyżać liczbę cykli;
przypadek `alu_pair` w zestawie kalibracyjnym pokazuje, czy rdzeń paruje.

## Cortex-M7: dual-issue

ARM nie publikuje czasów instrukcji M7. Źródła: pomiary na STM32H730
([quinapalus.com/cm7cycles.html](https://www.quinapalus.com/cm7cycles.html)) i opis potoku w GCC
([gcc/config/arm/cortex-m7.md](https://github.com/gcc-mirror/gcc/blob/master/gcc/config/arm/cortex-m7.md)).

Model M7 wydaje do dwóch instrukcji w cyklu, jeśli:

- druga nie zależy od wyniku ani flag pierwszej,
- nie są to dwa odczyty/zapisy, dwa mnożenia, dwie operacje FPU, dwie instrukcje używające układu przesuwającego
  (argument z przesunięciem, samo przesunięcie albo stała Thumb-2 zakodowana z obrotem, np. `#0x124`; `#2` i
  `#0x00ab00ab` obrotu nie wymagają), dzielenie, LDM/STM, LDRD/STRD ani operacje podwójnej precyzji,
- skok jest drugą instrukcją pary.

Latencje (pomiary): ALU 1, przesunięcie wyniku poprzedniej instrukcji +1, odczyt 2, MUL/UMULL 2, łańcuch przez
akumulator (MLA, MLS, SMLAL, SMLAD… po mnożeniu) 1, UDIV 3 + ⌈s/2⌉; FPU F32: VADD/VMUL 3, VFMA 5, VMLA 6, łańcuch
przez akumulator 3, VDIV 18, VSQRT 16; F64: VADD 4, VMUL 7, VFMA 10, VMLA 11 (także przez akumulator), VDIV 32,
VSQRT 30. Operacja F64 zajmuje FPU (VADD 2, VMUL 5, VFMA/VMLA 4 cykle według GCC) i do tego czasu czeka też LDM/STM
(pomiar: VADD.F64 + LDM = 3 cykle). LDM ładuje dwa słowa na cykl.

Predykcja skoków (ARM nie publikuje kar; liczby są założeniami modelu): skok warunkowy ma 2-bitowy licznik na adres
(za pierwszym razem skok wstecz jest przewidywany jako wykonany, w przód jako niewykonany); trafienie kosztuje 0
dodatkowych cykli, chybienie 7. Skoki bezwarunkowe (B, BL, BX/BLX z rejestru, MOV PC) przewiduje BTAC: pierwsze
wykonanie +2, kolejne 0. Powrót (BX LR, POP/LDM z PC): pierwszy +3, kolejne +1. LDR PC i TBB/TBH: zawsze +7.

## Cortex-M55: Helium i pętle LE

Źródło: Arm Cortex-M55 Software Optimization Guide (SOG, dokument 102692, wydanie 03,
[developer.arm.com/documentation/102692](https://developer.arm.com/documentation/102692/latest/)). Wartości domyślne
są edytowalne w Ustawieniach.

**Część skalarna.** Czteroetapowy potok w kolejności. Dwie instrukcje w jednym cyklu tylko dla pary instrukcji
16-bitowych z klas slotów 11/01/00 SOG: druga musi być z klasy 11, niezależna od pierwszej, a para czyta najwyżej
3 rejestry. Latencje: ALU 1; argument z niezerowym przesunięciem w operacji na danych (ADD, AND, CMP… z rejestrem) 2,
ale SXTB/UXTB z obrotem, SSAT/USAT i same przesunięcia 1; zapis SP 2 (zajmuje 2 cykle); SIMD i arytmetyka
nasycana (QADD, SADD16…), PKH, SEL, SXTA*/UXTA*, TT 2; CSEL/CSINC… 1; MUL/MLA 2; LDR/LDA 2; status STREX 2;
LDM/STM/PUSH/POP/CLRM zajmują ⌊(N+1)/2⌋ cykli, wynik po N+1. Dzielenie według wzoru SOG
(4 + ⌈różnica długości argumentów / 4⌉) z zajętością dzielnika.

**Skoki.** B wykonany 1+1, a po raz drugi przewidziany skok wstecz bez kary; BL 2, BX LR 2, BX/BLX z rejestru 3,
CBZ wykonany 3, MOV PC 4. Pętla sprzętowa: `LE` kosztuje 3 cykle w pierwszej iteracji, potem nic. Rdzeń
pamięta tylko jedną pętlę (LO_BRANCH_INFO), więc po wykonaniu innego `LE` (pętla wewnętrzna) zewnętrzne `LE` znów
płaci 3. `WLS`, które pomija pętlę, 3. Skok z wyniku odczytu (LDR PC, POP {PC}, TBB/TBH) rozstrzyga się w etapie CX:
kara 3 to założenie modelu (SOG podaje tylko etap). POP/LDM z PC czyta PC jako pierwszy, więc trwa
max(⌊(N+1)/2⌋, 4).

**FPU skalarne** (FPv5 SP+DP, FP16): VADD/VMUL/VFMA latencja 2, VMLA 4 (FPU zajęte 3), VDIV/VSQRT F32 16 (15),
F16 9 (8). Podwójna precyzja jest iteracyjna: VADD.F64 15 (14), VMUL.F64 21 (20), VFMA.F64 24 (23), VMLA.F64 36 (35),
VDIV.F64 29 (28).

**Helium (MVE).** Wektor 128-bit jest liczony w dwóch taktach (beatach) po 64 bity. Model śledzi zajętość czterech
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
| bez potoku | suma (liczba etapów − 1 + cykle wykonania) każdej instrukcji: instrukcja przechodzi wszystkie etapy, zanim ruszy następna |
| potok zimny | pierwsze wykonanie: pusty potok, zimny predyktor (M7), puste ART/cache |
| potok rozgrzany | kolejne wykonania (opcja „Powtórzenia” ≥ 2) |
| ideał | suma minimalnych czasów wykonania bez przestojów i kar za skoki (M7: pełne parowanie) |

Wykorzystanie potoku = ideał / rozgrzany, CPI = cykle / instrukcje.

## Pamięć

| Model | Zachowanie |
|---|---|
| idealna | brak oczekiwania (RAM, trafienia w ART); **domyślna dla M0–M33**: wszystkie liczby w tym opisie zakładają kod i dane w pamięci bez wait-state'ów (0 WS) |
| flash | wait-state'y (domyślnie 5, jak STM32F4 przy 168 MHz) dla linii 128-bitowych; akcelerator ART (bufor instrukcji 64 linie, danych 8 linii) ukrywa je przy powtórnym dostępie; dostęp sekwencyjny jest częściowo ukryty przez prefetch |
| cache | M7: cache I i D (domyślnie 16 KB, linia 32 B, LRU), kara za chybienie 10 cykli; dotyczy flash, AXI SRAM, SRAM1–3 i pamięci zewnętrznej |
| TCM | brak oczekiwania (domyślny dla M7) |

Wartości są edytowalne w Ustawieniach. Na płytce flash ma wait-state'y przy wyższych taktowaniach (STM32F4 przy
168 MHz: 5, G4 przy 170 MHz: 4, L4 przy 80 MHz: 4); prefetch i ART ukrywają je w kodzie liniowym i w małych pętlach,
ale nie po każdym skoku. Wyniki z płytki porównuj z modelem „idealna” tylko przy 0 WS (niskie taktowanie albo kod
w SRAM/CCM), patrz [calibration.md](calibration.md).

## Przerwania (NVIC)

`ui/js/emu/nvic.js` modeluje: priorytety (2 bity na M0/M0+, 4 bity na pozostałych), PRIMASK, BASEPRI, FAULTMASK,
SysTick, SVC i PendSV, rejestry ISER/ICER/ISPR/ICPR/IPR/STIR/SHPR/ICSR/VTOR/FPCCR.

- **Wejście**: odłożenie ramki 8 słów (R0–R3, R12, LR, PC, xPSR) z wyrównaniem do 8 bajtów, EXC_RETURN w LR,
  pobranie wektora. Koszt: M0 16, M0+ 15, M3/M4/M33/M55 12, M7 12 cykli (dane Arm dla pamięci bez wait-state'ów).
- **Ramka FPU**: gdy przerwany kod używał FPU, ramka ma 26 słów (S0–S15, FPSCR); rejestry są naprawdę zapisywane
  i odtwarzane. Przy leniwym odkładaniu (domyślnie włączone) koszt zapisu jest doliczany dopiero przy pierwszej
  instrukcji FPU w procedurze.
- **Monitor wyłączności**: wejście do procedury obsługi i powrót z niej kasują zaznaczenie LDREX, więc STREX
  przerwany przez przerwanie zwraca 1 i pętla atomowa powtarza próbę.
- **Tail-chaining** (6 cykli), **wywłaszczanie** przez wyższy priorytet, **WFI** (czas bezczynności do następnego
  zdarzenia), zgubione zgłoszenia (NVIC pamięta jedno oczekujące zgłoszenie na przerwanie).
- **Wyjście**: zdjęcie ramki; koszt równy wejściu (założenie).

Gdy przerwania zajmują cały czas procesora i program nie kończy się w limicie instrukcji, build jest oznaczony jako
przeciążony.

## Niepewności (M3/M4/M33) i kalibracja

Rzeczy, których nie rozstrzygają dokumenty ani dostępne pomiary; zestaw `tests/calib` mierzy je na płytce
([calibration.md](calibration.md)):

- VSTR: 1 cykl (GCC) czy 2 (tabela TRM); VCMP + VMRS: czy VMRS czeka cykl na flagi.
- Liczba cykli pracy całkowitej w cieniu VFMA (model: 2) i to, czy LDR/STR też się w nim mieszczą.
- POP/LDM z PC (model: P = 3 jak LDR PC), kara za 32-bitowy cel pod adresem 4n+2 (model: +1).
- Kod wykonywany z SRAM przez magistralę System (M3/M4, adresy 0x2000_0000…): każdy wykonany skok co najmniej +1
  (modm: 4 zamiast 3 cykli na obrót pętli na STM32F4/L4), dostępy do danych w tej samej SRAM rywalizują
  z pobieraniem instrukcji. Model liczy kod tak, jakby był pobierany przez ICode.
- LDR Rx,[PC,#imm] może kosztować cykl więcej przez rywalizację z pobieraniem instrukcji (TRM M4 3.3.3), model tego
  nie liczy; tak samo przestojów pobierania przy wielu 32-bitowych instrukcjach odczytu/zapisu po sobie (TRM M3 1.5).
- Czas UDIV/SDIV (Arm podaje tylko zakres 2–12) i progi wcześniejszego zakończenia długich mnożeń na M3.
- M33: wszystkie czasy (brak danych Arm), w tym parowanie instrukcji 16-bitowych.

## Czego model nie obejmuje

- TrustZone w czasie wykonania (instrukcje SG/BXNS są opisane, ale nie symulowane),
  przełączanie kontekstu RTOS przez PSP.
- Peryferia: odczyty z obszaru 0x4000_0000–0x5FFF_FFFF zwracają 0, zapisy są ignorowane i liczone.
- Rywalizacja o magistralę (DMA, drugi rdzeń), stany uśpienia głębsze niż WFI.
- Skalarne FPU zaokrągla zawsze do najbliższej (FPSCR.RMode uwzględnia tylko VCVTR), nie stosuje bitów FZ i DN
  i nie ustawia skumulowanych flag wyjątków (IOC, DZC, OFC, UFC, IXC). NaN zachowują się jak w sprzęcie po resecie
  (DN = 0): sygnalizujący NaN ma pierwszeństwo i jest wyciszany, ładunek zostaje. VFMA/VFMS/VFNMA/VFNMS mają jedno
  zaokrąglenie także dla double.
- Kodowania, które Arm opisuje jako UNPREDICTABLE, nie naśladują konkretnego układu: część zatrzymuje program
  (np. UBFX z lsb + width > 32), część liczy wynik tak, jakby ograniczenia nie było (np. VQDMULLT z Qd = Qn). Kompilatory ich
  nie generują.
- Dokładne czasy funkcji bibliotecznych zależą od użytej biblioteki: GCC linkuje newlib-nano i libgcc, clang
  uproszczony runtime z `runtime/clang`.
