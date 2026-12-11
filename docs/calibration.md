# Kalibracja modelu czasowego na płytce (`tests/calib`)

Zestaw mikrobenchmarków, które mierzą na prawdziwym układzie te same przypadki, które model czasowy
([timing-model.md](timing-model.md)) liczy z dokumentacji, z GCC i z cudzych pomiarów. Ten sam kod działa w emulatorze
CortexLab (wartości oczekiwane niżej) i na płytce STM32 bez żadnych zmian. Różnica między płytką a tabelą to
konkretna liczba cykli w konkretnym przypadku, więc wiadomo, który parametr modelu poprawić.

## Szybki start na płytce

**Potrzebne:** płytka STM32 z ST-LINK (Nucleo, Discovery albo osobny ST-LINK na złączu SWD), kabel USB,
[STM32CubeCLT](https://www.st.com/en/development-tools/stm32cubeclt.html) (STM32_Programmer_CLI, arm-none-eabi-gcc,
ST-LINK_gdbserver i GDB w jednym pakiecie; wystarczy też STM32CubeProgrammer + arm-none-eabi-gcc) i Python 3.10+.
Obsługiwane rdzenie: Cortex-M0, M0+, M3, M4 (z FPU i bez), M33, M7. Układy z TrustZone (L5, U5, H5, WBA) muszą mieć
TZEN = 0 (stan fabryczny płytek), a żaden układ nie może mieć włączonego zabezpieczenia odczytu (RDP).

**Podłączenie:** tylko kabel USB do złącza ST-LINK (na Nucleo gniazdo przy przycisku RESET, nie USB „user”).
Zworki w ustawieniu fabrycznym (ST-LINK połączony z układem, zworka pomiaru prądu IDD założona), BOOT0 w pozycji
domyślnej. Zamknij inne
programy połączone z sondą (sesja debug w STM32CubeIDE, STM32CubeProgrammer). Na Linuksie potrzebne są reguły udev
ST-LINK (instaluje je STM32CubeCLT).

**Polecenie** (w katalogu repozytorium):

```sh
python3 tests/calib/board.py
```

**Co się dzieje** (całość 20–40 s, sam pomiar na płytce poniżej 5 s):

1. skrypt znajduje STM32_Programmer_CLI (PATH, `~/st/stm32cubeclt_*`, `/opt/st`, `C:\ST`) i łączy się przez SWD
   w trybie hot-plug, bez resetu;
2. czyta nazwę i ID układu, CPUID (0xE000ED00) i MVFR0 (czy jest FPU), wybiera program dla rdzenia i rodzinę STM32
   (adres FLASH_ACR, zegar po resecie); na STM32G474 (DEV_ID 0x469, np. NUCLEO-G474RE) wybiera program z fazami
   ([niżej](#nucleo-g474re-jeden-program-wszystkie-fazy));
3. przy pierwszym uruchomieniu buduje program (`tests/calib/board/build/gcc/calib_<rdzeń>.elf`, kilka sekund);
4. wgrywa go, zapisuje do SRAM pod 0x2000_0000 skrzynkę z parametrami rodziny (w C0, G0, U0, WB, WL kasuje też bit
   FLASH_ACR.EMPTY, żeby układ pusty przed wgraniem nie wystartował z bootloadera) i resetuje układ;
5. czeka na flagę „gotowe” (odczyty hot-plug co 0,5 s), czyta blok wyników i nazwy przypadków;
6. porównuje wyniki z modelem (`expected.json`), drukuje tabelę różnic i proponuje parametry do `--set`;
7. zapisuje raport `tests/calib/out/calib_<układ>_<data>.json` i `.md`.

**Co odesłać:** oba pliki raportu z `tests/calib/out/`. Plik `.json` zawiera surowy blok wyników, więc po zmianie
modelu można go porównać ponownie: `python3 tests/calib/board.py --reanalyze plik.json`. Program kalibracyjny
zastępuje program na płytce (option bytes zostają bez zmian); po pomiarze wgraj swój program z powrotem.

| Opcja | Działanie |
|---|---|
| `--dry-run` | pokaż polecenia i zawartość skrzynki, nie dotykaj płytki |
| `--no-flash` | tylko odczytaj blok wyników programu, który już działa (np. po odłączeniu zasilania) |
| `--elf PLIK`, `--toolchain clang` | własny build programu albo build clangiem (`ld.lld` albo `starm-clang` z CubeCLT) |
| `--core m4nofp`, `--family H5` | wymuś wariant programu albo rodzinę; `--family none`: bez zmian zegara i FLASH_ACR |
| `--no-ws`, `--one-pass`, `--no-cache` | pomiar w stanie po resecie; tylko przebieg zwykły; M7 bez I-cache |
| `--sn`, `--freq`, `--mode UR` | wybór sondy, częstotliwość SWD (kHz), połączenie pod resetem |
| `--gdb`, `--gdb-remote HOST:PORT` | ścieżka GDB (niżej) |
| `--block B.bin --names N.bin` (albo `--elf`) | analiza bloku zrzuconego ręcznie |
| `--emu --set p=v` | porównanie ze świeżym przebiegiem emulatora z innymi parametrami (`run.py`) |
| `--simulate` | cała ścieżka w emulatorze CortexLab zamiast płytki (test bez sprzętu) |
| `--board nucleo-g474re`, `--generic` | program z fazami dla NUCLEO-G474RE (na STM32G474 wybierany sam); `--generic`: zwykły `calib_m4` także na G474 |
| `--phases A,C,G` | program NUCLEO-G474RE: tylko te fazy |
| `--uart-log LOG`, `--uart PORT` | program NUCLEO-G474RE: wyniki z zapisanego logu terminala albo prosto z portu ST-LINK VCP (bez SWD) |
| `-v` | pokaż polecenia i odpowiedzi narzędzi |

| Komunikat | Co zrobić |
|---|---|
| Nie znaleziono sondy ST-LINK | kabel w złączu ST-LINK, reguły udev, lista sond: `STM32_Programmer_CLI -l st-link` |
| Sonda jest, ale nie widzi układu | zworki ST-LINK ↔ układ, zasilanie; program wyłącza SWD albo usypia rdzeń: `--mode UR`; RDP |
| Rdzeń … nie jest obsługiwany | Cortex-M23, M55, M85: brak wariantu programu i modelu w tej kalibracji |
| … bez FPU | M4 bez FPU (STM32WL) dostaje wariant `m4nofp` sam; M7 albo M33 bez FPU: brak wariantu |
| Program nie zgłosił zakończenia | bez bloku wyników program nie wystartował: BOOT0, opcja nBOOT0/nSWBOOT0; układ pusty przed wgraniem może startować z bootloadera (skrypt kasuje bit FLASH_ACR.EMPTY w C0, G0, U0, WB, WL, ale gdy to nie wystarczy: odłącz i podłącz zasilanie, potem `--no-flash`); z blokiem: odeślij raport z `--no-flash` |
| PROGRAM ZGŁOSIŁ BŁĄD: wyjątek … | raport ma rejestry wyjątku (CFSR, HFSR, BFAR) i funkcję, w której wystąpił — odeślij go |

### Ścieżka GDB

`python3 tests/calib/board.py --gdb` używa ST-LINK_gdbserver i arm-none-eabi-gdb z STM32CubeCLT: GDB wgrywa
program, zapisuje skrzynkę, resetuje, czeka na pułapce sprzętowej w `calib_board_done` i zrzuca `calib_result` oraz
`calib_name_blob` do plików. Z inną sondą (J-Link, CMSIS-DAP) uruchom jej serwer GDB i podaj adres, np.
`--gdb-remote localhost:3333 --family F4` (OpenOCD, pyOCD); rodzinę warto podać, bo przez GDB skrypt zna tylko
DBGMCU_IDCODE. Polecenie resetu zmienia `--gdb-reset` (domyślnie `monitor reset halt` dla serwera zdalnego).

Ręcznie w dowolnym GDB (bez skrzynki program nie zmienia zegara ani FLASH_ACR, jak przy `--no-ws`):

```
arm-none-eabi-gdb tests/calib/board/build/gcc/calib_m4.elf
(gdb) target extended-remote localhost:61234
(gdb) monitor reset
(gdb) load
(gdb) monitor reset
(gdb) hbreak calib_board_done
(gdb) continue
(gdb) dump binary memory block.bin &calib_result ((char *)&calib_result) + sizeof(calib_result)
python3 tests/calib/board.py --block block.bin --elf tests/calib/board/build/gcc/calib_m4.elf --family F4
```

Blok można też zrzucić z okna Memory w STM32CubeIDE albo STM32CubeProgrammer (adres 0x2000_0040, rozmiar
`sizeof(calib_result)`, zapis binarny).

### Ścieżka ręczna: STM32CubeIDE

Wystarczy dowolna płytka z M4 (STM32F4, G4, L4, F3), dla pozostałych przypadków M0/M0+ (F0, G0, L0, C0), M3 (F1,
F2, L1) albo M33 (L5, U5, H5).

1. **Projekt.** STM32CubeIDE → New STM32 Project → wybrany układ, *Targeted Project Type: Empty*. Skopiuj
   `calib.c`, `calib.h` i `calib_main.c` do `Src/`, usuń wygenerowany `main.c` (albo zostaw swój `main()` i wywołaj
   w nim dwa razy `calib_run()`). Konfiguracja Debug (`-O0`) i Release (`-O2`) dają ten sam mierzony kod.
   `calib_main.c` włącza FPU (CPACR), bo pusty projekt tego nie robi. W projekcie z CubeMX/HAL wywołaj `calib_run()`
   **przed** `SystemClock_Config()` (patrz punkt 2).
2. **0 wait-state'ów.** Model domyślnie liczy pamięć bez wait-state'ów. Po resecie większość STM32 pracuje na
   wewnętrznym oscylatorze z zerowym opóźnieniem flash (F4 i G4: HSI 16 MHz, L4: MSI 4 MHz, F1: HSI 8 MHz), więc nie
   konfiguruj PLL. Wyjątki (H5, H7, G4) w tabeli [wait-state'ów](#wait-statey-i-zegar-po-resecie). Przy wyższym
   taktowaniu flash ma wait-state'y (F4 przy 168 MHz: 5) i wyniki przypadków ze skokami wzrosną mimo akceleratora ART.
3. **Kod we flashu, nie w SRAM.** Na M3/M4 instrukcje z SRAM pod 0x2000_0000 idą magistralą System: każdy wykonany
   skok kosztuje co najmniej cykl więcej (biblioteka modm mierzy pętlę SUBS + BPL: 3 cykle z flasha/CCM, 4 z SRAM na
   STM32F4/L4). Dane (`calib_buf`) zostają w SRAM, tak jak w emulatorze.
4. **Odczyt wyników.** Uruchom w debuggerze, po chwili zatrzymaj (program kręci się w pętli na końcu `main()`)
   i odczytaj `calib_count`, `calib_names` i `calib_cycles` w oknie Expressions. W GDB:
   `p calib_count`, `p *calib_names@calib_count`, `p/u *calib_cycles@calib_count`. Z `-DCALIB_PRINTF=1` wyniki
   są też wypisywane przez `printf` (np. na SWO: w `syscalls.c`/`_write()` przekieruj znaki do `ITM_SendChar()`).
5. **Eksperyment DISOOFP (M4, M33).** Zbuduj z `-DCALIB_DISOOFP=1`: drugi przebieg idzie z ustawionym bitem
   ACTLR.DISOOFP (instrukcje FPU nie kończą się poza kolejnością). Porównaj `vfma_2alu`, `vfma_ldr_alu`,
   `vfma_mul_alu` i `vdiv_8alu` z wynikami bez tej opcji. Odpowiednik w emulatorze: `--set fpOoo=0`. Cortex-M7 nie
   ma tego bitu (bit 9 ACTLR jest tam zarezerwowany), więc na M7 opcja nic nie zmienia.

## NUCLEO-G474RE: jeden program, wszystkie fazy

Płytka NUCLEO-G474RE (STM32G474RET6: Cortex-M4F r0p1, FPv4-SP, DSP; 512 KB flash, SRAM1 80 KB + SRAM2 16 KB pod
0x2000_0000, CCM SRAM 32 KB pod 0x1000_0000; STLINK-V3E z wirtualnym portem COM) ma własny program
`calib_nucleo_g474re.elf`. W jednym uruchomieniu mierzy wszystko, co CortexLab modeluje dla tego rdzenia: przypadki
`calib.c` przy różnych zegarach i ustawieniach flasha, kod w CCM i w SRAM, czasy wyjątków i kernele w C i CMSIS-DSP.
Wyniki zostają w RAM (odczyt przez SWD jak w programie ogólnym) i są wypisywane na port szeregowy ST-LINK, więc
pomiar da się zrobić także bez STM32_Programmer_CLI.

```sh
python3 tests/calib/board/build.py --board nucleo-g474re                    # gcc; --toolchain clang: clang
# -> tests/calib/board/build/gcc/calib_nucleo_g474re.elf, .bin, .hex, .map (flash ok. 100 KB z 512 KB)
```

### Fazy

| Faza | Warunki | Porównanie | Po co |
|---|---|---|---|
| A | 16 MHz (HSI16), LATENCY 0, ART jak po resecie (I-cache, D-cache, bez prefetchu), kod we flashu; przebiegi zwykły, ACTLR.DISOOFP, ACTLR.DISFOLD | model idealny (`expected.json`: `m4`, `m4:fpOoo=0`, `m4:itFold=0`) | potok rdzenia bez wpływu pamięci, jak program ogólny |
| B | 16 MHz, LATENCY 0, prefetch, I-cache i D-cache wyłączone | model idealny (= A) | czy przy 0 WS akcelerator cokolwiek zmienia |
| G | 16 MHz, LATENCY 0: wejście i wyjście z przerwania, tail-chaining, wywłaszczenie, ramka FPU (LSPEN, ASPEN, leniwe odkładanie), SysTick | emulator (model NVIC) | czasy wyjątków (model: 12 / 12 / 6 cykli, +17 za rejestry FPU) |
| H16 | 12 kerneli (`g474_kernels.c`, -O2, hard-float), 16 MHz, LATENCY 0 | emulator (model idealny), sumy kontrolne wyników | całe funkcje i poprawność obliczeń emulatora |
| C | 170 MHz (PLL), LATENCY 4, ART włączony (prefetch, I-cache, D-cache) | emulator: flash ws=4 z ART | model akceleratora flash |
| D | 170 MHz, LATENCY 4, ART wyłączony | emulator: flash ws=4 bez ART | koszt wait-state'ów bez akceleratora |
| E | 170 MHz, kod przypadków skopiowany do CCM SRAM (magistrale I-Code/D-Code), dane w SRAM1 | model idealny (= A) | 0 WS przy pełnym zegarze |
| F | 170 MHz, kod przypadków w SRAM1 pod 0x2000_C000 (magistrala S) | tylko raport: różnica względem A | kara za pobieranie instrukcji przez magistralę S (model jej nie ma) |
| H170 | kernele przy 170 MHz, LATENCY 4, ART | emulator: flash ws=4 z ART | realny kod z wait-state'ami |

Kolejność: A, B, G, H16, przełączenie na 170 MHz, C, D, E, F, H170. Pomiar trwa poniżej 1 s, wypisanie wyników na
UART około 6 s (ok. 60 KB przy 115200 bodach). Przerwania są zablokowane (PRIMASK) poza sekwencjami fazy G, a między
fazami program czeka na koniec nadawania (LPUART1 TC), więc UART nie nadaje w trakcie pomiaru. Każdy przypadek
i kernel: rozgrzewka i 5 powtórzeń; raport bierze minimum, UART pokazuje medianę.

- **Zegar 170 MHz** (RM0440 Rev 9, 6.1.5 „Range 1 normal mode → Range 1 boost mode”): preskaler AHB /2,
  PWR_CR5.R1MODE = 0 (boost, tabela 38), FLASH_ACR.LATENCY = 4 z odczytem kontrolnym (3.3.3, tabela 9: 4 WS do
  170 MHz w zakresie 1 boost), PLL z HSI16: M = 4, N = 85, R = 2, VCO 340 MHz (7.4.4; te same wartości ma
  `SystemClock_Config` w przykładzie STM32CubeG4 `Examples_LL/UTILS/UTILS_ConfigureSystemClock`), PLLON i czekanie na
  PLLRDY, SW = PLL i czekanie na SWS, co najmniej 1 µs, AHB /1. Każde oczekiwanie ma limit czasu; gdy któryś krok się
  nie uda, program wraca na HSI16, fazy C, D, E, F i H170 mają stan „pominięta: zegar 170 MHz nie ustawiony”, a
  raport podaje krok (HSI16, regulator, LATENCY, PLL, SWS, preskaler).
- **FLASH_ACR** (3.7.1) przed każdą fazą: wyłączenie prefetchu i obu cache, reset cache (ICRST, DCRST — wolno je
  ustawić tylko przy wyłączonym cache, 3.3.4), LATENCY i bity ART fazy, odczyt kontrolny (inna wartość: faza
  pominięta). Faza A zostawia I-cache i D-cache jak po resecie (FLASH_ACR 0x0004_0601: LATENCY 1, ICEN, DCEN), tylko
  z LATENCY 0 (16 MHz w zakresie 1: 0 WS do 30 MHz, tabela 9).
- **ART G474** (3.3.4): przy DBANK = 1 (stan fabryczny, FLASH_OPTR 0xFFEF_F8AA, 3.4.1) flash czyta 64 bity naraz,
  I-cache ma 32 linie po 4 × 64 bity, D-cache 8 linii. Model emulatora ma linie 16-bajtowe (64 dla instrukcji, 8 dla
  danych) — fazy C, D i H170 pokażą, ile to zmienia.
- **Faza G — metoda.** Przy PRIMASK = 1 wątek ustawia oczekiwanie przerwań 54 i 55 (TIM6_DACUNDER, TIM7_DACUNDER,
  RM0440 14.3, tabela 100; peryferia wyłączone, przerwania wyzwalane tylko zapisem do NVIC_STIR), DSB + ISB,
  odczytuje CYCCNT i wykonuje CPSIE i: przerwanie wchodzi przed następną instrukcją. Pierwsza instrukcja procedury
  czyta CYCCNT — adres licznika i tablicy czasów są w r1 i r12, których wejście w wyjątek nie zmienia (zapisuje je
  tylko na stos). Narzut samego pomiaru odejmują pozycje bazowe: `cpsie_base` (ten sam kod bez przerwania),
  `ret_base` (zwykłe wywołanie z takim samym końcem jak procedura), `fp_use_nolazy` (ta sama instrukcja FPU bez
  zaległego zapisu), a dla SysTick LOAD + 1 = 200 taktów. Wartość netto to czas samego mechanizmu wyjątku.

  | Pozycja | Co mierzy | Odejmowane | Emulator: surowo / netto |
  |---|---|---|---|
  | `cpsie_base` | CPSIE i + odczyt CYCCNT bez przerwania | — | 4 |
  | `ret_base` | wywołanie, odczyt CYCCNT, BX LR, odczyt w wątku | — | 5 |
  | `entry` | od CPSIE do pierwszej instrukcji procedury | `cpsie_base` | 16 / 12 |
  | `exit` | od BX LR procedury do pierwszej instrukcji wątku | `ret_base` | 17 / 12 |
  | `tail`, `tail_exit` | tail-chaining A → B (równe priorytety), wyjście po nim | `ret_base` | 11 / 6, 17 / 12 |
  | `preempt`, `preempt_exit` | B (wyższy priorytet) wywłaszcza A po CPSIE w A; powrót do A | `cpsie_base`, `ret_base` | 16 / 12, 17 / 12 |
  | `fp_entry_lazy`, `fp_exit_lazy` | FPCA = 1, LSPEN = 1: ramka z miejscem na FPU bez zapisu | j.w. | 16 / 12, 17 / 12 |
  | `fp_lazy_save` | pierwsza instrukcja FPU w procedurze: leniwy zapis S0–S15, FPSCR | `fp_use_nolazy` (3) | 20 / 17 |
  | `fp_exit_saved` | wyjście z ramki z zapisanymi rejestrami FPU | `ret_base` | 34 / 29 |
  | `fp_entry_full`, `fp_exit_full` | FPCA = 1, LSPEN = 0: pełny zapis przy wejściu | `cpsie_base`, `ret_base` | 33 / 29, 34 / 29 |
  | `fp_entry_aspen0` | ASPEN = 0: instrukcja FPU nie ustawia FPCA, więc ramka podstawowa | `cpsie_base` | 33 / 29 (płytka: oczekiwane 12) |
  | `systick` | od włączenia SysTick (LOAD = 199, zegar procesora) do procedury | LOAD + 1 | 214 / 14 |

  `fp_entry_aspen0` pokazuje znane uproszczenie emulatora: instrukcja FPU zawsze ustawia w nim FPCA (FPCCR.ASPEN nie
  jest modelowany), więc liczy pełną ramkę FPU tam, gdzie rdzeń odkłada ramkę podstawową (PM0214 Rev 10, 4.6.2:
  ASPEN = 0 wyłącza ustawianie CONTROL.FPCA przez instrukcję FPU).
- **Kernele (H16, H170)**: `dot_q15_c`, `fir_f32_c` (16 współczynników, 128 próbek), `biquad_f32_c` (DF2T, 2 sekcje),
  `matmul_f32_c` (12 × 12), `crc32_bitwise` (256 B), `fib_rec` (rekurencja, n = 15), `copy_xor` (512 słów),
  `insertion_sort` (64 liczby), z CMSIS-DSP: `arm_dot_prod_q15` (256), `arm_fir_f32`, `arm_cfft_f32` (64 punkty),
  `arm_biquad_cascade_df1_f32`. Dane wejściowe z generatora LCG o stałym ziarnie, przed każdym powtórzeniem od nowa;
  wynik to cykle jednego wywołania i suma kontrolna FNV-1a wyjścia. Emulator wykonuje ten sam ELF, więc suma inna
  niż w emulatorze oznacza błąd funkcjonalny emulatora, a nie modelu czasu.
- **Na innym układzie** (DEV_ID ≠ 0x469, RM0440 47.6.1) program nie dotyka zegara ani peryferiów i wykonuje zwykły
  pomiar `board.c` (blok wersji 1, jak `calib_m4.elf`), o ile układ ma M4 z FPU i co najmniej 48 KB RAM.

### Dioda, przycisk, UART

- **LD2** (PA5, UM2505 Rev 7, 7.6.1): miga wolno (co 250 ms) w trakcie pomiaru i wypisywania, świeci po
  zakończeniu, miga szybko (10 Hz) po błędzie.
- **B1** (PC13, 7.6.2): po zakończeniu wypisuje wyniki jeszcze raz (np. gdy terminal był otwarty za późno).
- **UART:** LPUART1 na PA2 (TX) / PA3 (RX), AF12 — w ustawieniu fabrycznym (SB17, SB23 ON) połączony z wirtualnym
  portem COM STLINK-V3E (7.6.5, tabela 11). 115200 bodów, 8N1. LPUART1 jest taktowany z HSI16
  (RCC_CCIPR.LPUART1SEL = 10, RM0440 7.4.26), więc BRR = 256 × 16 MHz / 115200 = 35556 (41.4.7) nie zależy od
  SYSCLK: po przełączeniu zegara program przelicza BRR i zostawia go bez zmian (przed każdą zmianą zegara czeka na
  TC). Każde oczekiwanie na UART ma limit (10 ms na TEACK, 20 ms na znak); gdy nadajnik nie działa, program mierzy
  dalej bez UART.
- **Wyjście:** nagłówek (IDCODE, CPUID, FLASH_OPTR, skrót programu), linia po każdej fazie, po zakończeniu
  podsumowanie (tabela fazy A, różnice B–F względem A, fazy G i kernele) i zrzut maszynowy:

  ```
  CLCB2 BEGIN 1 4
  CLCB2 R 20000040 00000E69            obszar: adres, liczba słów
  CLCB2 D 20000040 42434C43 … 5772795C  adres, do 8 słów, CRC-32 adresu i słów linii
  CLCB2 E 20000040 1A2B3C4D             CRC-32 całego obszaru
  …                                     nazwy przypadków, kerneli i pozycji fazy G
  CLCB2 END
  ```

  CRC-32 jak `zlib.crc32` (słowa little endian). `board.py --uart-log` bierze najnowszy poprawny zrzut z logu, a linię
  uszkodzoną w transmisji uzupełnia z wcześniejszego zrzutu (B1), jeśli wtedy zgadza się CRC całego obszaru.
- **Błąd** (HardFault i każdy inny nieobsłużony wyjątek, brak FPU, licznik nie liczy): `BLAD: kod …`, rejestry
  IPSR, CFSR, HFSR, MMFAR, BFAR, PC, LR, xPSR z ramki wyjątku, postęp (faza, przebieg, powtórzenie) i zrzut bloku.

### Blok wyników wersji 2

Pod 0x2000_0040, jak w programie ogólnym: nagłówek wersji 1 (44 słowa; wersja = 2, liczniki przebiegów dotyczą fazy
A), rozszerzenie `g4_ext_t` (32 słowa: płytka `G474`, rozmiar bloku, DBGMCU_IDCODE, FLASH_OPTR, skrót FNV-1a kodu
programu, flagi i maska faz ze skrzynki, wynik przełączenia zegara, RCC_CR, RCC_CFGR, RCC_PLLCFGR, PWR_CR5, BRR,
FPCCR po resecie, adresy nazw kerneli i pozycji fazy G, adresy kopii kodu w CCM i SRAM, SysTick LOAD, stan UART),
9 opisów faz `g4_phase_t` (16 słów: nazwa, rodzaj, stan, HCLK, FLASH_ACR, adres mierzonego kodu, przebiegi,
powtórzenia, pozycje, przesunięcie i rozmiar danych, czas całej fazy, ACTLR przebiegów, LOAD SysTick) i dane faz.
Układ musi się zgadzać z `G4_EXT_FIELDS` i `G4_PHASE_FIELDS` w `board.py` (test). Skrzynka ma dwie nowe flagi:
MB_F_PHASES (bit 4, maska faz w słowie 12: `--phases`) i MB_F_NOUART (bit 5, bez wypisywania); program zeruje jej
magic po odczycie, więc ręczny reset uruchamia zawsze pełny pomiar. `board.py` czyta nadal bloki wersji 1.

Skrót programu (FNV-1a po słowach `.text` z `.rodata`, `__hash_start` … `__hash_end`) `board.py` liczy też z pliku
ELF: inny wynik oznacza, że na płytce jest inny build niż ELF, z którego emulator liczy przewidywania.

### Trzy sposoby uruchomienia

Każdy z nich **zastępuje program na płytce** (flash od 0x0800_0000, ok. 100 KB; option bytes bez zmian). Po pomiarze
wgraj swój program z powrotem.

**a) `python3 tests/calib/board.py`** (STM32CubeCLT albo STM32CubeProgrammer, Python 3.10+). Skrypt rozpoznaje
DEV_ID 0x469 i sam wybiera program płytki (buduje go, gdy go brak), wgrywa, czyta blok przez SWD, uruchamia emulator
na tym samym pliku ELF (node albo deno; bez nich używa zapisanego obok ELF-a `calib_nucleo_g474re.emu.json`, a bez
niego porównuje tylko fazy A, B, E z `expected.json`) i zapisuje raport. Opcje: `--phases A,G` (część faz),
`--generic` (zwykły `calib_m4`), `--uart /dev/ttyACM0` (odczyt z portu szeregowego zamiast SWD).

**b) STM32CubeProgrammer (GUI), bez wiersza poleceń przy płytce:**

1. Połącz się (ST-LINK, SWD, *Connect*).
2. *Open file* → `tests/calib/board/build/gcc/calib_nucleo_g474re.elf` → *Download* (albo zakładka *Erasing &
   Programming*, *Start Programming*). Rozłącz się (*Disconnect*).
3. Otwórz terminal na porcie ST-LINK VCP (Windows: *STMicroelectronics STLink Virtual COM Port*, COMx; Linux:
   `/dev/ttyACM0`; macOS: `/dev/cu.usbmodem…`), 115200 8N1, z zapisem do pliku (PuTTY: *Session → Logging → All
   session output*; Tera Term: *File → Log*; `minicom -D /dev/ttyACM0 -b 115200 -C log.txt`).
4. Naciśnij czarny przycisk RESET (B2): program mierzy i wypisuje wyniki. Poczekaj na linię `CLCB2 END` (ok. 10 s;
   dioda LD2 przestaje migać i świeci) i zamknij log. Gdy terminal wystartował za późno: naciśnij niebieski B1.
5. `python3 tests/calib/board.py --uart-log log.txt` (na dowolnym komputerze z repozytorium; z node albo deno
   dołącza przewidywania emulatora).

**c) Przeciągnij i upuść:** skopiuj `calib_nucleo_g474re.bin` (nie `.elf`) na dysk USB, który STLINK-V3E pokazuje
po podłączeniu płytki (UM2505: „mass storage”; nazwa dysku zwykle `NOD_G474RE`). ST-LINK zapisze go od 0x0800_0000
i zresetuje układ. Dalej jak w b) od punktu 3. Bez terminala: `python3 tests/calib/board.py --no-flash` odczyta
wyniki działającego programu przez SWD.

**Co odesłać:** oba pliki raportu z `tests/calib/out/` (`calib_…json` i `.md`), a przy b) i c) także log terminala.
Raport `.json` zawiera surowy blok, więc `python3 tests/calib/board.py --reanalyze plik.json` porówna go ponownie
po zmianie modelu.

**Symulacja bez płytki:** `python3 tests/calib/board.py --simulate --board nucleo-g474re` wykonuje cały program
w emulatorze (`board_emu.js` z modelem peryferiów, które program używa: DBGMCU_IDCODE, RCC, PWR, FLASH_ACR, GPIO,
LPUART1) w pięciu przebiegach z parametrami modelu faz (model idealny; `fpOoo = 0`; `itFold = 0`; flash ws=4 z ART;
ws=4 bez ART), skleja fazy w jeden blok i robi pełny raport; tekst UART tego przebiegu przechodzi przez parser logu.

### Źródła (adresy, bity, sekwencje)

| Fakt | Źródło |
|---|---|
| DBGMCU_IDCODE 0xE004_2000, DEV_ID 0x469 = kategoria 3 (G471/473/474/483/484), REV_ID | RM0440 Rev 9, 47.6.1 |
| pamięć: SRAM1 80 KB + SRAM2 16 KB od 0x2000_0000, CCM SRAM 32 KB pod 0x1000_0000 | RM0440 2.4, 2.2.2 |
| FLASH_ACR 0x4002_2000 (reset 0x0004_0601; LATENCY 3:0, PRFTEN 8, ICEN 9, DCEN 10, ICRST 11, DCRST 12) | RM0440 3.7.1 |
| wait-state'y: 0 WS ≤ 30 MHz (zakres 1 normalny), 4 WS ≤ 170 MHz (boost); odczyt kontrolny LATENCY | RM0440 3.3.3, tabela 9 |
| ART: 64-bitowy odczyt przy DBANK = 1, I-cache 32 × 4 × 64 bity, D-cache 8 linii, ICRST/DCRST | RM0440 3.3.4 |
| FLASH_OPTR 0x4002_2020, DBANK bit 22, wartość fabryczna 0xFFEF_F8AA | RM0440 3.7.8, 3.4.1 |
| RCC 0x4002_1000: CR (HSION 8, HSIRDY 10, PLLON 24, PLLRDY 25; reset 0x0000_0500), CFGR (SW, SWS, HPRE, PPRE1/2; reset 0x5), PLLCFGR (reset 0x0000_1000) | RM0440 7.4.1, 7.4.3, 7.4.4 |
| AHB2ENR (GPIOAEN 0, GPIOCEN 2), APB1ENR1 (PWREN 28), APB1ENR2 (LPUART1EN 0), CCIPR (LPUART1SEL 11:10) | RM0440 7.4.15, 7.4.17, 7.4.18, 7.4.26 |
| PWR_CR1 VOS 10:9 (reset 0x0000_0200), PWR_CR5 R1MODE 8 (reset 0x0000_0100), sekwencja zakres 1 → boost | RM0440 6.4.1, 6.4.22, 6.1.5 (tabela 38) |
| PLL M = 4, N = 85, R = 2 z HSI16 | STM32CubeG4 `Projects/NUCLEO-G474RE/Examples_LL/UTILS/UTILS_ConfigureSystemClock` (`SystemClock_Config`) |
| kolejność LATENCY → przełączenie → AHB, HPRE /2 przy przejściu na PLL | STM32CubeG4 HAL `HAL_RCC_ClockConfig`, `HAL_PWREx_ControlVoltageScaling` |
| GPIO: MODER (reset GPIOA 0xABFF_FFFF), PUPDR, IDR, BSRR, AFRL | RM0440 9.4.1, 9.4.4, 9.4.5, 9.4.7, 9.4.9 |
| LPUART1 0x4000_8000: CR1, CR2, CR3, BRR (≥ 0x300, zapis przy UE = 0), ISR (TC 6, TXE 7, TEACK 21), TDR, PRESC; BRR = 256 × fCK / baud | RM0440 41.7.1–41.7.7, 41.4.7 |
| przerwania 54 TIM6_DACUNDER, 55 TIM7_DACUNDER; 102 przerwania; 4 bity priorytetu | RM0440 14.3 (tabela 100), 14.1 |
| LD2 = PA5 (stan wysoki świeci), B1 = PC13 (wciśnięty = 1), VCP = LPUART1 PA2/PA3 (SB17, SB23 ON) | UM2505 Rev 7, 7.6.1, 7.6.2, 7.6.5 (tabela 11); BSP `stm32g4xx_nucleo.h` (LED2, BUTTON_USER, COM1 = AF12) |
| NVIC (ISER, ICER, ICPR, IPR, STIR), SysTick (okres LOAD + 1), VTOR, CPACR, FPCCR (ASPEN 31, LSPEN 30), DSB/ISB | PM0214 Rev 10 (STM32 Cortex-M4 programming manual), 4.3.2–4.3.8, 4.5.1–4.5.2, 4.4.4, 4.6.1–4.6.2, 3.11.4–3.11.5; adresy: CMSIS `core_cm4.h` |

## Pliki

| Plik | Zawartość |
|---|---|
| `tests/calib/calib.h` | interfejs: `calib_run()`, wyniki `calib_cycles[]`, nazwy `calib_names[]` i `calib_name_blob` |
| `tests/calib/calib.c` | jedna lista przypadków (C + wstawki asemblera), pomiar DWT->CYCCNT albo SysTick |
| `tests/calib/calib_main.c` | `main()` dla emulatora i projektu CubeIDE: rozgrzewka, pomiar, wyniki (`CL_OUTPUT_I32`, tablica, `printf`) |
| `tests/calib/board/board.c` | program płytkowy: tablica wektorów, Reset_Handler, skrzynka, przebiegi ACTLR, blok wyników, HardFault |
| `tests/calib/board/link.ld`, `build.py` | skrypt linkera (flash 0x0800_0000, RAM 0x2000_0000) i build ELF-ów dla każdej klasy rdzenia |
| `tests/calib/board/g474.c`, `g474_kernels.c`, `g474.h`, `link_g474.ld` | program NUCLEO-G474RE (fazy A–H, UART, blok wersji 2), kernele, skrypt linkera z kopiami kodu w CCM i SRAM (`build.py --board nucleo-g474re`) |
| `tests/calib/board.py` | host: rozpoznanie układu, wgranie, odczyt, porównanie, raport (tylko biblioteka standardowa Pythona) |
| `tests/calib/board_emu.js` | program płytkowy w emulatorze CortexLab (`board.py --simulate`, testy); dla NUCLEO-G474RE z modelem używanych peryferiów i przebiegami z parametrami faz |
| `tests/calib/run.py`, `check.js` | build `calib_main.c` dla M0, M0+, M3, M4, M33, M7 (GCC albo clang) i uruchomienie w emulatorze |
| `tests/calib/expected.json` | wyniki emulatora (cykle na kopię), z którymi porównuje `run.py --expect`; klucze `rdzeń:parametr=wartość` to warianty (np. `m4:fpOoo=0` = przebieg z ACTLR.DISOOFP) |
| `tests/calib/sensitivity.js`, `sensitivity.json` | wpływ zmiany każdego parametru modelu o ±1 na przypadki; z tego `board.py` wybiera propozycje `--set` |

## Jak mierzy

Każdy przypadek to fragment asemblera powtórzony `.rept N` razy między dwoma odczytami licznika. Funkcja przypadku
mierzy dwa bloki, z N1 = 4 i N2 = 20 kopiami, i zwraca różnicę. Wynik to czas **16 kopii** bez narzutu pomiaru (odczyt
licznika, przygotowanie rejestrów, wejście w kod po poprzedniej instrukcji) i bez efektów brzegowych: oba bloki mają
identyczny początek i koniec, a różnią się tylko liczbą kopii w środku. **Cykle na kopię = wynik / 16.**

- Licznik: DWT->CYCCNT (M3, M4, M33, M7, M55; `calib_run()` sam go włącza) albo, na M0/M0+, które go nie mają,
  SysTick->VAL taktowany zegarem procesora (24 bity, w dół). Ustawienia SysTick są zapamiętywane i odtwarzane.
- Przerwania są zablokowane (PRIMASK) na czas `calib_run()`, więc tick HAL-a nie zakłóca wyników.
- Kod pomiaru jest wyrównany do 4 bajtów, więc układ instrukcji (wyrównanie 32-bitowych instrukcji i celów skoków)
  nie zależy od kompilatora ani od opcji `-O`. Sprawdzone: GCC 14.3 i clang 23 z `-O0`, `-O2`, `-Os`, `-O3` dają te
  same liczby w emulatorze.
- Rejestry w przypadkach: r2 = `calib_buf` (dane do odczytów i zapisów, w SRAM), s8 = 1,0, s9 = 0,5. Przypadki FPU
  powstają tylko dla rdzeni z FPU (`__ARM_FP`), DSP tylko z `__ARM_FEATURE_DSP`, Thumb-2 tylko poza ARMv6-M.
- Przed każdym pomiarem wykonuje się to samo przygotowanie rejestrów (także FPU), bo model M7 zależy od kilku
  instrukcji przed pierwszym odczytem licznika.

## Program płytkowy (`tests/calib/board`)

Program bez CubeIDE i bez HAL-a, budowany jednym poleceniem `python3 tests/calib/board/build.py`
(`--toolchain clang` dla clanga; `board.py` buduje sam, gdy ELF-a brakuje albo jest starszy od źródeł). Przypadki
i `calib_run()` pochodzą z tego samego `calib.c` co w emulatorze (`board.c` go dołącza).

- **Start:** własna tablica wektorów (16 wpisów), Reset_Handler włącza FPU przez CPACR (wersje z FPU), kopiuje
  `.data`, zeruje `.bss`; zegara nie konfiguruje. HardFault, NMI, MemManage, BusFault, UsageFault i SecureFault
  zapisują do bloku IPSR, CFSR, HFSR, MMFAR, BFAR, PC, LR i xPSR z ramki wyjątku i stan „błąd”.
- **Pamięć:** flash od 0x0800_0000, RAM od 0x2000_0000; rozmiary dobrane do najmniejszego typowego STM32 z danym
  rdzeniem, więc jeden ELF pasuje do każdej płytki tej klasy:

  | Wariant | Rdzeń, FPU | Flash (GCC / clang) | RAM ze stosem | Przykładowe układy |
  |---|---|---|---|---|
  | `m0` | Cortex-M0 | 4,6 / 5,3 KB z 16 KB | 1,5 KB z 2 KB | STM32F0 |
  | `m0p` | Cortex-M0+ | 4,6 / 5,3 KB z 16 KB | 1,5 KB z 2 KB | STM32G0, C0, L0, U0 |
  | `m3` | Cortex-M3 | 7,3 / 8,3 KB z 16 KB | 3 KB z 4 KB | STM32F1, F2, L1 |
  | `m4` | Cortex-M4, FPv4-SP | 27,9 / 29,0 KB z 32 KB | 6,6 KB z 12 KB | STM32F3, F4, G4, L4, WB |
  | `m4nofp` | Cortex-M4 bez FPU | 7,6 / 8,9 KB z 32 KB | 3,1 KB z 12 KB | STM32WL |
  | `m33` | Cortex-M33, FPv5-SP, DSP | 27,9 / 29,0 KB z 64 KB | 6,6 KB z 16 KB | STM32L5, U5, H5, WBA |
  | `m7` | Cortex-M7, FPv5-SP | 27,8 / 29,4 KB z 64 KB | 3,4 KB z 16 KB | STM32F7, H7 |

  STM32F334x4 i inne M4 z 16 KB flasha się nie zmieszczą (przypadki FPU zajmują większość programu).
- **Przebiegi:** zwykły, potem z bitami ACTLR: DISOOFP (bit 9, M4 z FPU i M33) wyłącza kończenie instrukcji FPU poza
  kolejnością (w modelu `fpOoo = 0`), DISFOLD (bit 2, M3, M4, M33) wyłącza na M3/M4 składanie IT, a na M33 dual
  issue (TRM M33 r0p4, B2.2); model nie ma dual issue, więc ten przebieg porównuje się z wariantem `itFold = 0`.
  Bit jest odczytywany z powrotem, a raport mówi, czy rdzeń go przyjął. M0/M0+ nie mają ACTLR, M7 ma w nim inne bity
  (patrz niżej) — tam jest tylko przebieg zwykły.
- **Powtórzenia:** jedna rozgrzewka i 5 powtórzeń całego `calib_run()` w każdym przebiegu; każdy przypadek jest
  wywoływany dwa razy z rzędu i zapisany jest drugi wynik (`CAL_CASE_RUNS 2`: kod przypadku już w I-cache M7
  i w akceleratorze flash). Raport podaje min i max z 5 powtórzeń; min ≠ max oznacza niestabilny pomiar.
- **Skrzynka** (64 B pod 0x2000_0000, sekcja bez inicjalizacji, więc przetrwa reset systemowy): magic `CLMB`,
  wersja, kod rodziny, flagi (zmień FLASH_ACR, zmień zegar, jeden przebieg, M7 bez I-cache), adres FLASH_ACR i maski,
  rejestr zegara, maski i warunek oczekiwania, suma kontrolna `~(suma słów 0..14)`. Zła suma albo wersja: skrzynka
  jest ignorowana. Dzięki skrzynce jeden ELF działa na każdej rodzinie, a wiedza o rodzinach jest w `board.py`.
- **Blok wyników** pod 0x2000_0040 (`calib_result`, słowa 32-bit, little endian): 44 słowa nagłówka, potem
  `wyniki[przebieg][powtórzenie][przypadek]` (cykle 16 kopii). Nagłówek: magic `CLCB`, wersja, rozmiar nagłówka,
  stan (1 start, 2 pomiar, 3 gotowe, 4 błąd), kod błędu (1 wyjątek, 2 brak FPU, 3 licznik nie liczy), postęp
  (przebieg i powtórzenie), CPUID, cechy (FPU, DSP, CYCCNT, skrzynka, ACR, zegar, I-cache, ACTLR), nazwa wariantu,
  liczba przypadków, powtórzeń, przebiegów i kopii, adres i rozmiar `calib_name_blob` (nazwy przypadków w flashu,
  oddzielone zerami), rodzina i stan skrzynki, FLASH_ACR (adres, wartość po resecie i w czasie pomiaru), rejestr
  zegara (adres, przed i po), ACTLR po resecie, kontrola licznika (64 × NOP), ACTLR zadany i odczytany dla każdego
  przebiegu, rejestry wyjątku. Układ musi się zgadzać z `BLOCK_FIELDS` w `board.py` (sprawdza to test).

### Wait-state'y i zegar po resecie

Model liczy flash bez wait-state'ów. Wartości FLASH_ACR po resecie z plików SVD w STM32CubeCLT 1.21
(STMicroelectronics_CMSIS_SVD), zegar po resecie i dopuszczalne 0 WS z podręczników referencyjnych (RM).
`board.py` rozpoznaje rodzinę z nazwy układu (STM32_Programmer_CLI) albo z DEV_ID i przekazuje ją w skrzynce;
program zapisuje FLASH_ACR po resecie i w czasie pomiaru, a raport podaje LATENCY i ostrzega, gdy nie jest 0.

| Rodzina | Rdzeń | FLASH_ACR | po resecie | LATENCY | zegar po resecie | program |
|---|---|---|---|---|---|---|
| F0 | M0 | 0x4002_2000 | 0x0000_0030 | 0 | HSI 8 MHz | LATENCY = 0 (bez zmian) |
| F1 | M3 | 0x4002_2000 | 0x0000_0030 | 0 | HSI 8 MHz | j.w. |
| F2 | M3 | 0x4002_3C00 | 0x0000_0000 | 0 | HSI 16 MHz | j.w. |
| F3 | M4 | 0x4002_2000 | 0x0000_0030 | 0 | HSI 8 MHz | j.w. |
| F4 | M4 | 0x4002_3C00 | 0x0000_0000 | 0 | HSI 16 MHz | j.w. |
| F7 | M7 | 0x4002_3C00 | 0x0000_0000 | 0 | HSI 16 MHz | j.w. |
| G0 | M0+ | 0x4002_2000 | 0x0000_0600 | 0 | HSI16 16 MHz | j.w. |
| C0 | M0+ | 0x4002_2000 | 0x0004_0600 | 0 | HSI48 / 4 = 12 MHz | j.w. |
| L0 | M0+ | 0x4002_2000 | 0x0000_0000 | 0 | MSI 2,1 MHz | j.w. |
| L1 | M3 | 0x4002_3C00 | 0x0000_0000 | 0 | MSI 2,1 MHz | j.w. |
| L4 | M4 | 0x4002_2000 | 0x0000_0600 | 0 | MSI 4 MHz | j.w. |
| L5 | M33 | 0x4002_2000 | 0x0000_0000 | 0 | MSI 4 MHz | j.w. |
| U0 | M0+ | 0x4002_2000 | 0x0004_0600 | 0 | MSI 4 MHz | j.w. |
| U5 | M33 | 0x4002_2000 | 0x0000_0000 | 0 | MSIS 4 MHz | j.w. |
| WB, WL | M4 / M4 bez FPU | 0x5800_4000 | 0x0000_0600 | 0 | MSI 4 MHz | j.w. |
| **G4** | M4 | 0x4002_2000 | 0x0004_0601 | **1** | HSI16 16 MHz | LATENCY = 0 (zakres napięcia 1 po resecie: 16 MHz bez wait-state'ów) |
| **H5** | M33 | 0x4002_2000 | 0x0000_0013 | **3** | HSI 64 MHz | HSIDIV = /4 (16 MHz, czeka na HSIDIVF), potem LATENCY = 0 |
| **H7** (H74x/75x, H72x/73x) | M7 | 0x5200_2000 | 0x0000_0037 | **7** | HSI 64 MHz | j.w. (RCC_CR 0x5802_4400) |
| **H7** (H7A3/B0) | M7 | 0x5200_2000 | 0x0000_0013 | **3** | HSI 64 MHz | j.w. |
| WBA, U3 | M33 | 0x4002_2000 | 0x0000_0001 | **1** | HSI16 / MSIS | tylko odczyt: 0 WS wymaga zmiany zakresu napięcia |

Każdy zapis jest sprawdzany: FLASH_ACR odczytany po zapisie musi mieć nową wartość (inaczej stan skrzynki
„FLASH_ACR po zapisie ma inną wartość”), a gdy HSIDIVF nie potwierdzi dzielnika w czasie ok. 10⁶ pętli, program
zostawia wait-state'y bez zmian. Opcja `--no-ws` mierzy w stanie po resecie (np. żeby zobaczyć wpływ wait-state'ów).

### Cortex-M7 (F7, H7): ograniczenia

- **ACTLR:** M7 nie ma DISOOFP (bit 9 zarezerwowany, CMSIS `core_cm7.h`), a jego bity (DISFOLD, DISDI, DISBTACREAD
  i inne) nie mają odpowiedników w modelu, więc jest tylko przebieg zwykły.
- **Pobieranie instrukcji:** kod wykonuje się z flasha pod 0x0800_0000 przez AXI z włączonym I-cache (`--no-cache`
  wyłącza). Każdy przypadek jest wywoływany dwa razy z rzędu, więc drugie wywołanie zastaje swój kod w I-cache (4 KB
  w F74x/75x, 16 KB w F76x/77x i H74x/75x). Ścieżka ITCM (0x0020_0000) z akceleratorem ART nie jest używana. D-cache
  zostaje wyłączony: dane (`calib_buf`) i stos są w DTCM pod 0x2000_0000.
- **Predyktor skoków (BTAC)** jest zawsze włączony i po pierwszym wywołaniu zna skoki przypadku: przypadki `b_*`,
  `bl_*` i pętle mogą wyjść krócej niż w modelu M7 (P = 2 dla każdego skoku).
- **Zegar:** F7 pracuje po resecie na HSI 16 MHz z 0 WS; H7 ma 7 (H74x) albo 3 (H7A3) wait-state'y przy HSI 64 MHz,
  więc program dzieli HSI przez 4 i ustawia 0 WS.
- Model M7 to najmniej pewny model w CortexLab (Arm nie publikuje czasów instrukcji M7) — ta płytka da najwięcej
  nowych informacji, ale też najwięcej różnic.

## Uruchomienie w emulatorze

```sh
python3 tests/calib/run.py                        # pierwszy znaleziony GCC (albo clang), M0, M0+, M3, M4, M33, M7
python3 tests/calib/run.py --toolchain clang --cores m4,m33
python3 tests/calib/run.py --cores m4 --set fpOoo=0          # jak z ACTLR.DISOOFP = 1
python3 tests/calib/run.py --cores m4 --variant m4:fpOoo=0   # dodatkowa kolumna z tym samym ELF-em
python3 tests/calib/run.py --cores m4 --set branchP=2 --set blP=2 --set bxP=2 --set popPcP=2 --set alignP=0
                                                             # poprzedni model skoków (P = 2)
python3 tests/calib/run.py --expect               # porównanie z expected.json (także warianty; kod wyjścia 1 przy różnicy)
python3 tests/calib/run.py --sensitivity tests/calib/sensitivity.json   # odśwież tabelę wpływu parametrów
python3 tests/calib/board.py --simulate --core m33            # program płytkowy w emulatorze, z raportem
```

Skrypt drukuje tabelę cykli na kopię dla każdego rdzenia. Opcja `--set` zmienia parametry modelu tak jak
Ustawienia w aplikacji. `--keep` zostawia zbudowane pliki `bench.elf`: można je przeciągnąć do zakładki **ELF**
w aplikacji (profil funkcji `cal_*`, potok instrukcji).

## Jak porównać

`board.py` robi to sam: dzieli wyniki przez 16, porównuje min z 5 powtórzeń z modelem dla każdego przebiegu, a dla
przypadków, które się różnią, szuka w `sensitivity.json` zmiany jednego parametru o ±1, która je wyjaśnia, i podaje,
ile przypadków naprawia i ile psuje, razem z poleceniem `run.py --set …` do sprawdzenia. Przy 0 WS i kodzie we
flashu wyniki są powtarzalne co do cyklu; liczba niecałkowita (np. 4,06) oznacza zwykle efekt pobierania instrukcji
albo magistrali, a nie samego potoku. Gdy przypadek konsekwentnie różni się o całe cykle, popraw parametr
w Ustawieniach (np. `fpStCycles`, `popPcP`, `alignP`, `fpOoo`, `branchP`), uruchom `run.py --set …`, aż tabela się
zgodzi, i opisz pomiar (układ, zegar, wait-state'y, kompilator) w [SOURCES.md](SOURCES.md). Różnice bez parametru
(np. dual issue M33) wymagają zmiany modelu, nie ustawień.

## Oczekiwane wyniki (emulator, cykle na kopię)

Grupy: a = VFMA/VMLA, b = instrukcje całkowite i odczyty w czasie VFMA/VDIV, c = zależności i przesłania FPU,
d = odczyty/zapisy FPU, e = M33 dual issue, f = rdzeń całkowity i skoki. „–” = przypadek nie istnieje na tym rdzeniu.
Wartości „przed zmianą” to model sprzed przeglądu potoku (P = 2 dla każdego skoku); „DISOOFP” to M4/M33
z `fpOoo = 0`. Przebieg DISFOLD różni się od zwykłego tylko w `it_fold` (2 → 3).

| przypadek | gr. | kod jednej kopii | M0 | M0+ | M3 | M4 | M33 | M7 | źródło / pytanie |
|---|---|---|---|---|---|---|---|---|---|
| `alu` | f | ADDS | 1 | 1 | 1 | 1 | 1 | 1 | kontrola pomiaru: 1 cykl |
| `alu_pair` | e | ADDS + ADDS (niezależne) | 2 | 2 | 2 | 2 | 2 | 1 | M33: czy para 16-bit idzie razem (dual issue) — model nie paruje |
| `ldr_x4` | f | 4× LDR (niezależne) | 8 | 8 | 4 | 4 | 4 | 4 | TRM M4 3.3.3: N odczytów = N+1 (w ciągu kopii: 1 na odczyt) |
| `ldr_use` | f | LDR + ADDS z wynikiem | 3 | 3 | 3 | 3 | 3 | 2 | LDR 2, wynik od razu użyty bez przestoju |
| `agu` | f | ADDS → LDR [adres z ADDS] | 3 | 3 | 4 | 4 | 4 | 1 | TRM M4 3.3.3: +1 (brak forwardingu do adresu) |
| `str_x2` | f | 2× STR | 4 | 4 | 2 | 2 | 2 | 2 | STR 1 (M0: 2) |
| `muls` | f | MULS (łańcuch) | 1 | 1 | 1 | 1 | 1 | 2 | 1 cykl (M0/M0+: szybki mnożnik) |
| `b_fwd` | f | B do następnej instrukcji | 3 | 2 | 2 | 2 | 2 | 1 | 1+P; P = 1 (M3/M4/M33), M0 3, M0+ 2; przed zmianą M4: 3 |
| `bl_bxlr` | f | BL + BX LR | 7 | 5 | 4 | 4 | 4 | 3 | BL 1+P, BX LR 1+P (P = 1); przed zmianą M4: 6 |
| `blx_bxlr` | f | BLX Rm + BX LR | 6 | 4 | 5 | 5 | 5 | 3 | BLX Rm: P = 2 (skok z ALU), BX LR: P = 1; przed zmianą M4: 6 |
| `bl_pushpop` | f | BL + PUSH {r4,lr} + POP {r4,pc} | 13 | 11 | 11 | 11 | 11 | 4 | POP z PC: 1+N+3 (założenie: jak LDR PC) |
| `loop_subs_bne` | f | pętla SUBS + BNE (na obrót) | 4 | 3 | 3 | 3 | 3 | 2 | modm: 3 na M4 (ICode) i M33, 4 z SRAM przez magistralę System; przed zmianą M4: 4 |
| `ldr_ldr_dep` | f | LDR → LDR [adres z pierwszego] | 4 | 4 | 3 | 3 | 3 | 4 | adres z wyniku LDR: model bez kary (`ldAguPenalty` = 0, M7: 1); z karą 4 |
| `ldr_alu_ldr` | f | LDR + ADDS + LDR (niezależne) | 5 | 5 | 4 | 4 | 4 | 2 | czy ADDS między odczytami rozdziela potokowanie LDR (`ldPipelined`) |
| `b_unal16` | f | B.N → ADDS pod 4n+2 | 4 | 3 | 3 | 3 | 3 | 1 | cel 16-bit pod 4n+2: bez kary (`alignP` tylko dla celów 32-bit) |
| `dual_add_dep` | e | ADDS r0 + ADDS r0 (zależne) | 2 | 2 | 2 | 2 | 2 | 2 | kontrola: zależne nigdy nie idą razem |
| `dual_add_ldr` | e | ADDS + LDR | 3 | 3 | 3 | 3 | 3 | 1 | M33 dual issue: 2? (model nie paruje) |
| `dual_ldr_add` | e | LDR + ADDS | 3 | 3 | 3 | 3 | 3 | 1 | j.w., odwrotna kolejność |
| `dual_ldr_ldr` | e | LDR + LDR (niezależne) | 4 | 4 | 2 | 2 | 2 | 2 | M3/M4: potokowane (1 + 1); M33: czy jeszcze szybciej? |
| `dual_add_str` | e | ADDS + STR | 3 | 3 | 2 | 2 | 2 | 1 | M33 dual issue: 1? |
| `dual_mov_b` | e | MOVS + B do następnej | 4 | 3 | 3 | 3 | 3 | 1 | M33: MOV razem ze skokiem? |
| `add32` | f | ADD.W | – | – | 1 | 1 | 1 | 1 | 32-bit: 1 na cykl przy 0 WS |
| `b_al32` | f | NOP + B.N → ADD.W pod 4n | – | – | 4 | 4 | 4 | 2 | cel wyrównany; przed zmianą M4: 5 |
| `b_unal32` | f | (NOP) + B.N → ADD.W pod 4n+2 | – | – | 5 | 5 | 5 | 2 | cel 32-bit pod 4n+2: +1 (założenie z opisu TRM) |
| `mla` | f | MLA (łańcuch przez akumulator) | – | – | 2 | 1 | 1 | 1 | M3 2, M4/M33 1 |
| `umull` | f | UMULL (małe argumenty) | – | – | 3 | 1 | 1 | 1 | M3 3–5 (wcześniejsze zakończenie), M4 1 |
| `udiv_small` | f | UDIV 1000/7 | – | – | 4 | 4 | 4 | 7 | TRM 2–12; model 2 + ⌈b/4⌉ |
| `udiv_big` | f | UDIV 0xFFFFFFFF/3 | – | – | 10 | 10 | 10 | 19 | j.w. |
| `lsl_use` | f | LSLS + ADDS z wynikiem | – | – | 2 | 2 | 2 | 1 | bez przestoju |
| `ldr_unal` | f | LDR.W niewyrównany + ADDS | – | – | 5 | 5 | 5 | 3 | TRM: +1/+2 za niewyrównanie |
| `ldr_str` | f | LDR + STR wczytanej wartości | – | – | 3 | 3 | 3 | 3 | TRM M4 3.3.3: 3 cykle |
| `it_fold` | f | CMP + IT + ADDEQ | – | – | 2 | 2 | 2 | 1 | IT po 16-bit: 0 cykli (folding) |
| `loop_al32` | f | pętla SUBS.W + BNE, cel pod 4n | – | – | 3 | 3 | 3 | 2 | jak `loop_subs_bne`, instrukcja 32-bit na celu skoku |
| `loop_unal32` | f | pętla SUBS.W + BNE, cel pod 4n+2 | – | – | 4 | 4 | 4 | 2 | cel 32-bit pod 4n+2 w pętli: `alignP` = 1 (+1) |
| `dual_add_w` | e | ADDS + ADD.W (niezależne) | – | – | 2 | 2 | 2 | 1 | para 16 + 32 bit: M33 dual issue? |
| `smlad` | f | SMLAD (łańcuch) | – | – | – | 1 | 1 | 1 | TRM: 1 |
| `smlal` | f | SMLAL (łańcuch) | – | – | – | 1 | 1 | 1 | TRM: 1 |
| `vfma_acc` | a | VFMA, łańcuch przez akumulator | – | – | – | 3 | 3 | 3 | TRM 3, uwaga 3; GCC: łańcuch 3 |
| `vfma_x4` | a | 4× VFMA, niezależne akumulatory | – | – | – | 12 | 12 | 4 | nie nakładają się: 4×3 |
| `vfma_x8` | a | 8× VFMA, niezależne akumulatory | – | – | – | 24 | 24 | 8 | j.w.: 8×3 |
| `vfma_mul` | a | VFMA → VFMA (wynik jako mnożna) ×2 | – | – | – | 8 | 8 | 10 | GCC: latencja 4 |
| `vmla_acc` | a | VMLA, łańcuch | – | – | – | 3 | 3 | 3 | jak VFMA |
| `vmla_x4` | a | 4× VMLA, niezależne | – | – | – | 12 | 12 | 4 | jak VFMA |
| `vmul_vadd` | a | VMUL → VADD (1 akumulator) | – | – | – | 3 | 3 | 4 | VMUL 1 + VADD 1 + 1 (uwaga 2) |
| `vmul_vadd_x2` | a | 2× VMUL + 2× VADD (2 akumulatory) | – | – | – | 4 | 4 | 5 | 2 cykle na MAC |
| `vfma_2alu` | b | VFMA + 2× ADDS | – | – | – | 3 | 3 | 3 | ADDS w cieniu VFMA (DISOOFP = 0); DISOOFP: 5 |
| `vfma_ldr_alu` | b | VFMA + LDR + ADDS | – | – | – | 4 | 4 | 3 | LDR 2 + ADDS 1: jeden cykl ponad cień; DISOOFP: 6 |
| `vfma_mul_alu` | b | VFMA + MULS + ADDS | – | – | – | 3 | 3 | 3 | MUL w cieniu; DISOOFP: 5 |
| `vfma_vldr` | b | VFMA + VLDR | – | – | – | 5 | 5 | 3 | VLDR czeka na FPU (GCC), potem 2 |
| `vfma_vstr` | b | VFMA + VSTR | – | – | – | 4 | 4 | 3 | VSTR czeka; 1 (GCC) czy 2 (TRM)? |
| `vfma_vadd` | b | VFMA + VADD (niezależny) | – | – | – | 4 | 4 | 3 | VADD czeka na FPU |
| `vdiv_8alu` | b | VDIV + 8× ADDS | – | – | – | 14 | 14 | 16 | TRM uwaga 1: całkowite w cieniu VDIV; DISOOFP: 22 |
| `vdiv_vadd` | b | VDIV + VADD | – | – | – | 15 | 15 | 17 | VADD czeka 14 |
| `vsqrt` | b | VSQRT (niezależne) | – | – | – | 14 | 14 | 14 | TRM: 14 |
| `vadd_x4` | c | 4× VADD niezależne | – | – | – | 4 | 4 | 4 | 1 każdy |
| `vadd_dep` | c | VADD łańcuch | – | – | – | 2 | 2 | 3 | TRM uwaga 2: +1 |
| `vmul_dep` | c | VMUL łańcuch | – | – | – | 2 | 2 | 3 | j.w. |
| `vadd_vstr` | c | VADD → VSTR wyniku | – | – | – | 3 | 3 | 3 | VADD 1 + 1 + VSTR 1 |
| `vldr_vadd` | c | VLDR → VADD | – | – | – | 3 | 3 | 2 | VLDR 2, wynik od razu |
| `vmov_rs_use` | c | VMOV r0, s8 → ADDS | – | – | – | 3 | 3 | 1 | VMOV 2 (TRM) |
| `vmov_sr_use` | c | VMOV s0, r1 → VADD | – | – | – | 3 | 3 | 2 | VMOV 2 |
| `vmov_rs_x2` | c | 2× VMOV r, s | – | – | – | 4 | 4 | 1 | 2 + 2 |
| `vcmp_vmrs` | c | VCMP + VMRS APSR | – | – | – | 2 | 2 | 4 | 1 + 1; czy VMRS czeka na flagi? |
| `vcvt_use` | c | VCVT → VMOV wyniku | – | – | – | 4 | 4 | 3 | VCVT 1 + 1 (uwaga 2) + VMOV 2 |
| `vcvt_x4` | c | 4× VCVT niezależne | – | – | – | 4 | 4 | 4 | 1 każdy |
| `vldr_x4` | d | 4× VLDR | – | – | – | 4 | 4 | 4 | nakładają się jak LDR (GCC, pomiary RWT) |
| `vstr_x4` | d | 4× VSTR | – | – | – | 4 | 4 | 4 | GCC 1 każdy; TRM 2 każdy |
| `ldr_vldr` | d | LDR + VLDR | – | – | – | 2 | 2 | 2 | nakładają się |
| `vldm4` | d | VLDM {s0-s3} | – | – | – | 5 | 5 | 4 | TRM: 1+N |
| `vpush_vpop4` | d | VPUSH + VPOP {s0-s3} | – | – | – | 10 | 10 | 9 | TRM: 1+N każde |
| `vldr64` | d | VLDR d4 | – | – | – | 3 | 3 | 2 | TRM: 3 |
| `vfma_1alu` | b | VFMA + ADDS | – | – | – | 3 | 3 | 3 | cień VFMA (DISOOFP = 0); DISOOFP: 4 |
| `vfma_3alu` | b | VFMA + 3× ADDS | – | – | – | 4 | 4 | 3 | cień mieści 2 instrukcje (model); DISOOFP: 6 |
| `vfma_4alu` | b | VFMA + 4× ADDS | – | – | – | 5 | 5 | 3 | j.w.; DISOOFP: 7 |
| `vfma_vstr_dep` | c | VFMA → VSTR wyniku | – | – | – | 5 | 5 | 5 | VSTR czeka na wynik VFMA; `fpStCycles` = 2: 6 |
| `vfma_alu_vstr` | c | VFMA + ADDS + VSTR wyniku | – | – | – | 5 | 5 | 5 | ADDS w cieniu, VSTR dalej czeka; `fpStCycles` = 2: 6 |
| `vfma_2alu_vstr` | c | VFMA + 2× ADDS + VSTR wyniku | – | – | – | 5 | 5 | 5 | j.w.; DISOOFP: 6; `fpStCycles` = 2: 6 |
| `vadd_alu_vstr` | c | VADD + ADDS + VSTR wyniku | – | – | – | 3 | 3 | 3 | ADDS zasłania latencję VADD; `fpStCycles` = 2: 4 |
| `vadd_2alu_vstr` | c | VADD + 2× ADDS + VSTR wyniku | – | – | – | 4 | 4 | 3 | VSTR bez czekania; `fpStCycles` = 2: 5 |
| `vcmp_vmrs_use` | c | VCMP + VMRS APSR + ADCS (użycie C) | – | – | – | 3 | 3 | 4 | flagi od razu po VMRS; `fpCmpLat` = 2: 4 |
| `vcmp_alu_vmrs` | c | VCMP + ADDS + VMRS APSR | – | – | – | 3 | 3 | 4 | VMRS jedną instrukcję dalej |

## Co mają rozstrzygnąć pomiary

| Pytanie | Przypadki | Model (M4) | Alternatywa |
|---|---|---|---|
| Czy 8 niezależnych VFMA na M4 nadal kosztuje 3 cykle każda? | `vfma_x8`, `vfma_acc`, `vmla_x4` | 3 / 3 / 3 | gdyby FPU był potokowy dla MAC: 1 |
| Ile instrukcji całkowitych mieści się w cieniu VFMA? | `vfma_1alu`, `vfma_2alu`, `vfma_3alu`, `vfma_4alu` | 3, 3, 4, 5 | bez nakładania (DISOOFP): 4, 5, 6, 7 |
| Czy LDR i MUL też idą w cieniu VFMA? | `vfma_ldr_alu`, `vfma_mul_alu` | 4, 3 | DISOOFP: 6, 5 |
| VSTR 1 czy 2 cykle? | `vstr_x4`, `vfma_vstr`, `vadd_vstr` | 4, 4, 3 | TRM (`fpStCycles = 2`): 8, 5, 4 |
| VSTR wyniku VFMA/VADD po 0, 1, 2 instrukcjach | `vfma_vstr_dep`, `vfma_alu_vstr`, `vfma_2alu_vstr`, `vadd_alu_vstr`, `vadd_2alu_vstr` | 5, 5, 5, 3, 4 | `fpStCycles = 2`: 6, 6, 6, 4, 5 |
| Czy VMRS czeka na flagi z VCMP i kiedy można ich użyć? | `vcmp_vmrs`, `vcmp_vmrs_use`, `vcmp_alu_vmrs` | 2, 3, 3 | `fpCmpLat = 2`: 3, 4, 3 |
| POP {pc} i cel skoku pod 4n+2 | `bl_pushpop`, `b_unal16`, `b_unal32`, `loop_al32`, `loop_unal32` | 11, 3, 5, 3, 4 | bez kary za wyrównanie (`alignP = 0`): `b_unal32` 4, `loop_unal32` 3 |
| BL/BX LR i BLX Rm | `bl_bxlr`, `blx_bxlr`, `b_fwd`, `loop_subs_bne` | 4, 5, 2, 3 | stary model (P = 2): 6, 6, 3, 4 |
| LDR po LDR | `ldr_ldr_dep`, `ldr_alu_ldr`, `dual_ldr_ldr`, `ldr_x4` | 3, 4, 2, 4 | adres z wyniku LDR z karą (`ldAguPenalty = 1`): `ldr_ldr_dep` 4 |
| M33: które pary idą razem (dual issue)? | `alu_pair`, `dual_add_ldr`, `dual_ldr_add`, `dual_ldr_ldr`, `dual_add_str`, `dual_mov_b`, `dual_add_w` | 2, 3, 3, 2, 2, 3, 2 | para w 1 cyklu: o 1 mniej; `dual_add_dep` (zależne) zawsze 2; przebieg DISFOLD wyłącza dual issue i pokazuje różnicę wprost |
| Dzielenie i długie mnożenie na M3 | `udiv_small`, `udiv_big`, `umull` | 4, 10, 3 | Arm podaje tylko zakresy |
