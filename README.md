# CortexLab

**Laboratorium wydajności dla mikrokontrolerów ARM Cortex-M.** CortexLab kompiluje Twój kod prawdziwym
kompilatorem (`arm-none-eabi-gcc` albo clang) w wielu konfiguracjach i dla wielu rdzeni, wykonuje każdy build
w emulatorze z modelem potoku i zestawia w jednym miejscu czas wykonania, rozmiar, przestoje potoku, koszt
przerwań i wyniki testów jednostkowych. Zakładki Przegląd i Analiza zamieniają te liczby we wnioski: co jest
wąskim gardłem, ile kosztuje wyrównanie kodu, jak czas zależy od zegara i flasha. Do tego zawiera lekcje, opis
instrukcji ARM, integrację z CMSIS-DSP i optymalizator.

> *English summary:* CortexLab is a local web app for Cortex-M performance work. It builds C code with
> arm-none-eabi-gcc or clang for many option sets and cores (M0, M0+, M3, M4F, M33, M7, M55 with Helium), runs every
> build in a Thumb-2/MVE emulator with per-core timing models, and compares cycles, code size, pipeline stalls, interrupt cost and
> unit-test results. The user interface and documentation are in Polish.

![Przegląd wyników](docs/img/przeglad.png)

## Najważniejsze możliwości

- **Przegląd i Analiza** (3.0): lista wniosków ze wszystkich buildów (porównania wariantów i opcji kompilatora,
  soft-float, przestoje, testy, wyjścia, przerwania) i analiza jednego buildu w głąb: przestoje według przyczyny
  z poradą, rodzaje instrukcji, najdroższe funkcje i pętle, cele skoków pod adresem 4n+2 z kosztem co do cykla,
  eksperymenty „co jeśli” (zegar 16…170 MHz z wait-states STM32G4, ART, kod w RAM), zmienność czasu i pewność
  modelu rdzenia.
- **Porównanie konfiguracji**: `-O0…-Ofast`, `-flto`, soft-float i hard-float, własne flagi; czas × rozmiar
  z frontem Pareto, ranking, rozmiary sekcji i funkcji, przestoje według przyczyny.
- **Wiele rdzeni naraz**: Cortex-M0, M0+, M3, M4F, M33, M7 i M55 (Helium/MVE, FP16, pętle LE/LETP, np. STM32N6);
  każdy wariant kodu może mieć własny rdzeń.
- **Model potoku**: diagram F/D/E z przyczyną każdego przestoju, dual-issue i predykcja skoków na M7, pary 16-bit
  i nakładanie taktów Helium na M55,
  tryby „bez potoku / zimny / rozgrzany / ideał”, wykorzystanie potoku i CPI.
- **Przerwania**: symulowane źródła IRQ, priorytety i wywłaszczanie, tail-chaining, leniwe odkładanie FPU,
  opóźnienie obsługi, czas ISR, obciążenie CPU i oś czasu.
- **Zgodność wyjść bez pisania testów**: wyniki każdego buildu i wariantu są porównywane z referencją. Liczby
  całkowite muszą się zgadzać bit w bit, float może różnić się o zaokrąglenia (VFMA, kolejność dodawania, soft-float).
  Podgląd wartości z wykresem różnic, tekst z `printf` i pliki z `fopen` też są porównywane.
- **Testy jednostkowe** (`TEST`, `EXPECT_*`) uruchamiane dla każdego buildu.
- **Rozrzut błędów względem dokładnego wzorca**: implementacje (np. q15, float, CMSIS-DSP) liczą w emulatorze na
  losowych danych z wybranego zakresu, wzorzec w C liczy to samo w binary128 na komputerze. Dla każdego wyjścia:
  średnia, σ, RMS, największy błąd, SNR, histogram i najgorszy przypadek z danymi wejściowymi. Iteracje liczą się
  równolegle w wielu wątkach, każda w całości w jednym wątku.
- **Projekty** zapamiętywane w przeglądarce, osobny projekt w każdej karcie, eksport i import do pliku `.json`,
  import plików `.c`/`.h` (także przeciągnięciem i całym folderem).
- **CMSIS-DSP 1.18.0** w zestawie: kompilowane są tylko potrzebne pliki biblioteki, tymi samymi flagami co Twój kod.
- **Sugestie i optymalizator**: transformacje źródła (akumulatory, rozwijanie, SMLAD, odwrotność zamiast
  dzielenia, `restrict`, `volatile`), przeszukiwanie flag i zamiany pętli na CMSIS-DSP, każdy kandydat sprawdzany testami.
- **Import projektów**: CMake (`compile_commands.json`), STM32CubeIDE i Makefile z STM32CubeMX.
- **Analiza ELF**: podział funkcji na Twój kod, HAL/CMSIS, RTOS, CMSIS-DSP i biblioteki; ranking rozmiaru i cykli;
  kod C z bajtami i cyklami każdej linii; gorące pętle; sugestie z analizy kodu maszynowego (programowy double,
  dzielenie i wywołania w pętli, `-O0`, printf z float, tablice bez `const`). Działa też offline, bez helpera.
- **Nauka i dokumentacja**: lekcje wspólne i dla poszczególnych rdzeni (asembler z kosztem każdej linii
  i odpowiednikiem w C), opis 113 grup instrukcji Thumb/Thumb-2/DSP/FPU/Helium, katalog ponad 600 funkcji CMSIS-DSP.

## Szybki start

1. Zainstaluj **Python 3.10 lub nowszy** (Windows: python.org, zaznacz „Add python.exe to PATH”). Dodatkowe pakiety
   nie są potrzebne.
2. Uruchom aplikację:
   - Windows: `CortexLab.bat`
   - Linux / macOS: `./cortexlab.sh`
   - albo w dowolnym systemie: `python -m cortexlab`

   Interfejs otworzy się w przeglądarce pod `http://127.0.0.1:8765/`.
3. **Kompilator.** CortexLab szuka `arm-none-eabi-gcc` w `PATH`, w STM32CubeIDE, w STM32CubeCLT, w instalacjach
   Arm GNU Toolchain i w folderze `toolchains/`. Jeśli go nie znajdzie, w zakładce **Ustawienia** możesz:
   - **wskazać GCC** (plik `arm-none-eabi-gcc` albo folder `bin`),
   - **pobrać GCC** przyciskiem: xPack GNU Arm Embedded GCC jest pobierany z GitHub dopiero po kliknięciu,
     weryfikowany sumą SHA-256 i rozpakowywany do `toolchains/`. Z wiersza poleceń: `python -m cortexlab --get-gcc`.

   Nic nie jest pobierane automatycznie. **Autotest kompilatora** (przycisk „Uruchom autotest” w Ustawieniach)
   sprawdza wybrany kompilator na wszystkich rdzeniach (z LTO, soft-float i `-Ofast`).

Bez helpera (sam plik HTML, np. z GitHub Pages albo `dist/cortexlab.html`) działają lekcje, opis instrukcji,
katalog CMSIS-DSP, analiza plików ELF (z kodem C, jeśli wskażesz źródła) i gotowe wyniki przykładów. Kompilacja własnego kodu wymaga uruchomionej
aplikacji, bo strona w przeglądarce nie może wywołać kompilatora.

## Dokładność

- **Wyniki obliczeń** pochodzą z wykonania prawdziwego kodu maszynowego ARM w emulatorze; aplikacja niczego nie
  kompiluje na PC. Sam emulator jest sprawdzany w repozytorium bit w bit z tym samym kodem skompilowanym na komputer,
  na wszystkich rdzeniach i poziomach optymalizacji (`tests/firmware`).
- **Cykle pochodzą z modeli.** Dla M0, M0+, M3 i M4 z tabel w dokumentacji technicznej ARM (TRM) i modeli potoku
  w GCC; model M4 jest dodatkowo sprawdzony na płytce NUCLEO-G474RE: 91 z 91 przypadków kalibracji, 294 z 349
  dłuższych ciągów i 171 ze 178 pomiarów przerwań zgodnych co do cykla, wyniki 2622 testów instrukcji (z flagami FPU)
  bit w bit, funkcje w C z gcc w granicach 1–11 cykli, zmiennoprzecinkowe funkcje CMSIS-DSP na płytce o 1,3–4,4 %
  wolniejsze (32-bitowe instrukcje pod adresem 4n+2, których model nie liczy; zakładka Analiza podaje górną granicę),
  szczegóły w [tests/calib/measurements](tests/calib/measurements). Pamięć flash STM32G4 z ART przy 170 MHz ma własny
  preset dopasowany do pomiarów (te funkcje o 1,8–4,1 % wolniejsze niż model). Tam, gdzie płytka i TRM się różnią
  (np. VSTR i VMOV między rejestrami: 1 cykl zamiast 2), model idzie za płytką. Dla M55 czasy instrukcji pochodzą
  z Software Optimization Guide Arm, a koszty przerwań i instrukcji systemowych (MRS, MSR, bariery, WFI, SVC), których
  ten dokument nie podaje, to założenia. ARM nie publikuje czasów instrukcji dla M33 (model używa wartości M4) ani
  pełnych tabel dla M7 (model oparty na niezależnych pomiarach i modelu GCC). Przy każdym parametrze modelu w Ustawieniach widać źródło jego wartości: TRM,
  publikacja ARM, model GCC, pomiary albo założenie.
- Trend i różnice między wariantami są wiarygodne; bezwzględne liczby cykli sprawdzaj na płytce licznikiem
  `DWT->CYCCNT`. Pełna lista źródeł i ograniczeń: [docs/SOURCES.md](docs/SOURCES.md) i
  [docs/timing-model.md](docs/timing-model.md).

## Dokumentacja

| Dokument | Zawartość |
|---|---|
| [Przewodnik użytkownika](docs/user-guide.md) | zakładki, tryby pracy, harness i testy, przerwania, import projektów |
| [Model czasowy](docs/timing-model.md) | jak liczone są cykle na każdym rdzeniu, przerwania, pamięć, ograniczenia |
| [Źródła](docs/SOURCES.md) | skąd pochodzi każda liczba w aplikacji |
| [Architektura](docs/architecture.md) | budowa aplikacji, API helpera, protokół harnessu, generowane pliki |
| [Rozwój](docs/development.md) | środowisko, testy, lint, regenerowanie danych, wydania |
| [CONTRIBUTING](CONTRIBUTING.md) · [CHANGELOG](CHANGELOG.md) · [SECURITY](SECURITY.md) | zasady współpracy, historia zmian, bezpieczeństwo |

## Struktura repozytorium

```
cortexlab/          helper w Pythonie: serwer lokalny, wykrywanie i pobieranie GCC, buildy, CMSIS-DSP, import projektów
ui/                 aplikacja w przeglądarce: emulator (ui/js/emu), widoki i lekcje (ui/js/app), dane (ui/js/data)
runtime/            harness benchmarków, startup, linker script, minimalny runtime dla clang
third_party/        CMSIS-DSP i CMSIS-Core (Apache-2.0, bez zmian)
examples/           przykładowe projekty: CMake, STM32CubeIDE, Makefile z STM32CubeMX
tests/              testy: Python (helper), JavaScript (model czasowy, emulator, treści), firmware (regresja)
tools/              generatory: lekcje, dane demo, katalog CMSIS, wersja jednoplikowa
docs/               dokumentacja
```

## Rozwój

```sh
python -m unittest discover -s tests/python -t .   # helper
npm test                                           # model czasowy, treści, emulator, dekoder
python tests/firmware/run.py                       # regresja firmware (wymaga GCC albo clang)
npm run lint && ruff check .                       # styl kodu
```

Szczegóły w [docs/development.md](docs/development.md).

## Licencja

CortexLab jest udostępniony na licencji [Apache 2.0](LICENSE). Katalog `third_party/` zawiera CMSIS-DSP i CMSIS-Core
firmy Arm, również na licencji Apache 2.0 (patrz [NOTICE](NOTICE)).

Arm i Cortex są znakami towarowymi Arm Limited. STM32, STM32CubeIDE i STM32CubeMX są znakami towarowymi
STMicroelectronics. Projekt nie jest powiązany z tymi firmami.
