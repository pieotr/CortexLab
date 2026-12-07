# Model czasowy

Emulator (`ui/js/emu/thumb.js`) wykonuje kod maszynowy instrukcja po instrukcji. Po każdej instrukcji model czasowy
(`ui/js/emu/timing.js`) liczy, kiedy mogła ona wystartować i ile trwała. Wynik funkcjonalny nie zależy od modelu;
od modelu zależą tylko cykle. Źródła wszystkich liczb: [SOURCES.md](SOURCES.md).

## Rdzenie in-order: M0, M0+, M3, M4, M33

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
Niewyrównany dostęp na ARMv6-M kończy się HardFaultem (emulator zatrzymuje program z komunikatem).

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
  pobranie wektora. Koszt: M0 16, M0+ 15, M3/M4/M33 12, M7 12 cykli (dane Arm dla pamięci bez wait-state'ów).
- **Ramka FPU**: gdy przerwany kod używał FPU, ramka ma 26 słów (S0–S15, FPSCR); rejestry są naprawdę zapisywane
  i odtwarzane. Przy leniwym odkładaniu (domyślnie włączone) koszt zapisu jest doliczany dopiero przy pierwszej
  instrukcji FPU w procedurze.
- **Tail-chaining** (6 cykli), **wywłaszczanie** przez wyższy priorytet, **WFI** (czas bezczynności do następnego
  zdarzenia), zgubione zgłoszenia (NVIC pamięta jedno oczekujące zgłoszenie na przerwanie).
- **Wyjście**: zdjęcie ramki; koszt równy wejściu (założenie).

Gdy przerwania zajmują cały czas procesora i program nie kończy się w limicie instrukcji, build jest oznaczony jako
przeciążony.

## Czego model nie obejmuje

- Helium/MVE (M55, M85), FP16, TrustZone w czasie wykonania (instrukcje SG/BXNS są opisane, ale nie symulowane),
  przełączanie kontekstu RTOS przez PSP.
- Peryferia: odczyty z obszaru 0x4000_0000–0x5FFF_FFFF zwracają 0, zapisy są ignorowane i liczone.
- Rywalizacja o magistralę (DMA, drugi rdzeń), stany uśpienia głębsze niż WFI.
- Dokładne czasy funkcji bibliotecznych zależą od użytej biblioteki: GCC linkuje newlib-nano i libgcc, clang
  uproszczony runtime z `runtime/clang`.
