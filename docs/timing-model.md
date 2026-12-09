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
   forwardingu).
4. Sąsiednie odczyty LDR nakładają fazy adresu i danych: N niezależnych odczytów kosztuje N+1 cykli. Nakładanie
   przerywa odczyt z zapisem bazy, adres zależny od poprzedniego odczytu i zapis z przesunięciem rejestrowym.
5. Wykonany skok kosztuje 1+P cykli (P = ponowne napełnienie potoku). Dokumentacja M3/M4 podaje P = 1…3, model
   przyjmuje 2. Blok IT po 16-bitowej instrukcji nie kosztuje nic (folding).
6. Instrukcje wielocyklowe: LDM/STM/PUSH/POP 1+N, LDRD/STRD 3, dzielenie 2–12 (M3/M4; zależnie od liczby bitów
   argumentów), długie mnożenia na M3 3–7.
7. FPU M4 (FPv4-SP): VADD/VMUL 1 cykl wykonania i wynik po 2 cyklach; VFMA/VMLA zajmują FPU 3 cykle; VDIV/VSQRT
   14 cykli, w tym czasie mogą wykonywać się instrukcje całkowite.

M0 i M0+ nie nakładają odczytów (każdy LDR 2 cykle), skok kosztuje 3 (M0) albo 2 (M0+) cykle, BL 4 albo 3.
Niewyrównany dostęp na ARMv6-M kończy się HardFaultem (emulator zatrzymuje program z komunikatem). Na każdym rdzeniu
wyrównania do rozmiaru dostępu wymagają LDM/STM, LDRD/STRD, LDREX/STREX, LDA/STL, VLDR/VSTR/VLDM/VSTM i odczyty
oraz zapisy Helium (w sprzęcie UsageFault); zwykłe LDR/STR/LDRH/STRH od M3 mogą być niewyrównane.

**M33**: ARM nie publikuje czasów instrukcji. Model używa wartości M4 (ten sam trzyetapowy potok, jednocyklowy MAC)
i FPv5 zamiast FPv4.

## Cortex-M7: dual-issue

Model M7 wydaje do dwóch instrukcji w cyklu, jeśli:

- druga nie zależy od wyniku ani flag pierwszej,
- nie są to dwa odczyty/zapisy, dwa mnożenia, dwie operacje FPU, dwie instrukcje z przesuniętym argumentem,
  dzielenie, LDM/STM ani operacje podwójnej precyzji,
- skok jest drugą instrukcją pary.

Latencje (pomiary na STM32H730): ALU 1, przesunięcie wyniku poprzedniej instrukcji +1, odczyt 2, MUL/UMULL 2,
MLA przez akumulator 1, UDIV 3 + ⌈s/2⌉; FPU F32: VADD/VMUL 3, VFMA 5, VMLA 6, łańcuch przez akumulator 3, VDIV 18,
VSQRT 16; F64: VADD 4, VMUL 7, VFMA 10, VMLA 11, VDIV 32, VSQRT 30. LDM ładuje dwa słowa na cykl.

Predykcja skoków: 2-bitowy licznik dla skoków warunkowych (skok wstecz domyślnie przewidywany jako wykonany),
BTAC dla bezwarunkowych, prosty stos powrotów. Poprawnie przewidziany skok kosztuje 0 dodatkowych cykli, błędnie
przewidziany 7 (założenie, ARM nie publikuje tej wartości).

## Cortex-M55: Helium i pętle LE

Źródło: Arm Cortex-M55 Software Optimization Guide (SOG). Wartości domyślne są edytowalne w Ustawieniach.

**Część skalarna.** Czteroetapowy potok w kolejności. Dwie instrukcje w jednym cyklu tylko dla pary instrukcji
16-bitowych z klas slotów 11/01/00 SOG: druga musi być z klasy 11, niezależna od pierwszej, a para czyta najwyżej
3 rejestry. Latencje: ALU 1, argument z przesunięciem 2, zapis SP 2 (zajmuje 2 cykle), CSEL/CSINC… 2, MUL 2,
LDR 2; LDM/STM/PUSH/POP/CLRM zajmują ⌊(N+1)/2⌋ cykli, wynik po N+1. Dzielenie według wzoru SOG
(4 + ⌈różnica długości argumentów / 4⌉) z zajętością dzielnika.

**Skoki.** B wykonany 1+1, a po raz drugi przewidziany skok wstecz bez kary; BL 2, BX LR 2, BX/BLX z rejestru 3,
CBZ wykonany 3. Pętla sprzętowa: `LE` kosztuje 3 dodatkowe cykle w pierwszej iteracji, potem nic; `WLS`, które
pomija pętlę, 3. Skok przez zapis PC (LDR PC, POP {PC}, TBB) +3: założenie modelu.

**FPU skalarne** (FPv5 SP+DP, FP16): VADD/VMUL/VFMA latencja 2, VMLA 4 (FPU zajęte 3), VDIV/VSQRT F32 16 (15),
F16 9 (8). Podwójna precyzja jest iteracyjna: VADD.F64 15 (14), VMUL.F64 21 (20), VFMA.F64 24 (23), VDIV.F64 29 (28).

**Helium (MVE).** Wektor 128-bit jest liczony w dwóch taktach (beatach) po 64 bity. Model śledzi zajętość czterech
potoków wektorowych (odczyt/zapis, liczby całkowite, FPU/mnożenie, inne). Pierwszy takt instrukcji może nałożyć się
na ostatni takt poprzedniej, jeśli używają różnych potoków i nie ma zależności przez rejestr Q (z wyjątkiem
VCMP zmiennoprzecinkowego, po którym idzie instrukcja całkowita). Instrukcje skalarne nakładają się z drugim
taktem wektorowej, z wyjątkiem dzielenia, CSEL, LDM/STM, CLRM, TBB, zapisów PC i SP oraz ALU po odczycie/zapisie
wektora z zapisem bazy. Latencje: operacja całkowita +1, mnożenie +2, odczyt +1, odczyt z przeplotem (VLD2/VLD4) +2,
redukcja (VADDV, VMLADAV) 3, łańcuch akumulatora 2. Gather/scatter: 64/rozmiar elementu taktów; gather bajtowy
czeka 4 cykle na offsety; konflikt banku TCM +1. Zapis wektora czeka tylko na pierwszy takt danych. W bloku VPT
instrukcja czeka na gotowy predykat.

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
| idealna | brak oczekiwania (RAM, trafienia w ART) |
| flash | wait-state'y (domyślnie 5, jak STM32F4 przy 168 MHz) dla linii 128-bitowych; akcelerator ART (bufor instrukcji 64 linie, danych 8 linii) ukrywa je przy powtórnym dostępie; dostęp sekwencyjny jest częściowo ukryty przez prefetch |
| cache | M7: cache I i D (domyślnie 16 KB, linia 32 B, LRU), kara za chybienie 10 cykli; dotyczy flash, AXI SRAM, SRAM1–3 i pamięci zewnętrznej |
| TCM | brak oczekiwania (domyślny dla M7) |

Wartości są edytowalne w Ustawieniach.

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
