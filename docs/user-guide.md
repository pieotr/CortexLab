# Przewodnik użytkownika

CortexLab składa się z dwóch części: **helpera** (lokalny serwer w Pythonie, który kompiluje kod) i **interfejsu
w przeglądarce** (emulator, modele czasowe, widoki). Ten dokument opisuje pracę z interfejsem.

## Uruchomienie

| System | Polecenie |
|---|---|
| Windows | `CortexLab.bat` |
| Linux, macOS | `./cortexlab.sh` |
| dowolny | `python -m cortexlab [--port 8765] [--no-browser]` |

Helper nasłuchuje wyłącznie na `127.0.0.1`. Jeśli port 8765 jest zajęty, wybiera następny wolny. Pliki tymczasowe
(obiekty, ELF-y, pamięć podręczna CMSIS-DSP) trafiają do katalogu systemowego `…/cortexlab`; inną lokalizację ustawia
zmienna środowiskowa `CORTEXLAB_WORK`.

### Kompilator

Helper wykrywa `arm-none-eabi-gcc` w `PATH`, w STM32CubeIDE, STM32CubeCLT, w instalacjach Arm GNU Toolchain
i w folderze `toolchains/` repozytorium. Clang z obsługą ARM (i `ld.lld`) też jest wykrywany; buildy clangiem
używają uproszczonej biblioteki C i soft-float z `runtime/clang` zamiast newlib i libgcc, więc czasy funkcji
programowych float/double różnią się od GCC.

Programy testowe są linkowane z newlib-nano (`--specs=nano.specs`). GCC ze STM32CubeIDE, STM32CubeCLT, Arm GNU
Toolchain i xPack („Pobierz GCC”) ma ją w komplecie. Z kompilatorami z pakietów dystrybucji bywa inaczej, a Ustawienia
pokazują wtedy kompilator z opisem braku i nie wybierają go domyślnie:

- **GCC bez biblioteki C** (`stdint.h: No such file or directory`): GCC szuka jej względem własnego katalogu
  instalacji, a dystrybucje dostarczają ją osobno. W wydaniach, w których `gcc-arm-none-eabi` używa newlib
  (np. Ubuntu 24.04, Debian 13), doinstaluj `libnewlib-arm-none-eabi`.
- **GCC z picolibc**: od 2026 roku Debian testing i unstable budują `gcc-arm-none-eabi` z biblioteką picolibc
  (pakiet `picolibc-arm-none-eabi`), a `libnewlib-arm-none-eabi` koliduje z tym kompilatorem. CortexLab nie obsługuje
  jeszcze picolibc, więc użyj jednego z kompilatorów wymienionych wyżej.
- **clang bez lld** (`invalid linker name in argument '-fuse-ld=lld'`): doinstaluj pakiet `lld`.

W zakładce **Ustawienia**:

- **Wskaż GCC**: ścieżka do pliku `arm-none-eabi-gcc` albo do folderu `bin` (przycisk „Przeglądaj…” otwiera
  przeglądarkę folderów).
- **Pobierz GCC**: po kliknięciu i potwierdzeniu pobiera xPack GNU Arm Embedded GCC (ok. 150–300 MB), sprawdza sumę
  SHA-256, rozpakowuje do `toolchains/` i ustawia jako domyślny. Gdy GitHub jest niedostępny, próbuje oficjalnych
  paczek Arm. Pobieranie można przerwać.
- **Autotest kompilatora**: kompiluje program testowy zaznaczonym kompilatorem dla każdego rdzenia (także z LTO,
  soft-float i `-Ofast`), uruchamia go w emulatorze i porównuje wyniki z oczekiwanymi. Przy błędzie pełny log
  i polecenia są pod „pełny log i polecenia”.

## Zakładka Kod

Tu wklejasz kod C. Aplikacja wykrywa funkcje, generuje dane wejściowe, pomiar i porównanie wyjść.

- **Warianty**: „+ wariant” kopiuje kod do zmian. Każdy wariant można przypiąć do własnego rdzenia (np. A na M4F,
  B na M0); bez przypięcia wariant jest budowany dla wszystkich zaznaczonych rdzeni.
- **Rdzenie i konfiguracje**: zaznacz rdzenie i konfiguracje kompilatora albo wybierz preset (Standard, Szybkie,
  LTO tak/nie, FPU kontra CPU, Wszystkie rdzenie). Każda konfiguracja to poziom optymalizacji, LTO, tryb FPU i dodatkowe
  flagi.
- **Co mierzymy**: funkcja benchmarku i jej argumenty. Bufory wypełniane są deterministycznie (sinus, szum, rampa,
  zera albo własne dane CSV), więc każdy build dostaje te same dane. Parametry o nazwach rozmiaru (`n`, `len`,
  `n_len`, `blockSize`…) dostają wartość `N`, a liczba współczynników (`taps`, `numTaps`, `c_len`, `h_len`…) 32.
  Sprawdź te wartości przed pomiarem: dla innych nazw parametr dostaje 1.
- **Powtórzenia**: przy wartości 2 lub większej pierwsze wywołanie mierzy potok „zimny”, kolejne „rozgrzany”
  (predyktor skoków M7, ART, cache).
- **Ctrl+Enter** albo „Kompiluj i porównaj” uruchamia wszystkie buildy.
- **Błędy**: gdy build się nie uda, pod przyciskiem pojawiają się pierwsze komunikaty kompilatora lub linkera
  (jednakowe błędy wielu konfiguracji są zgrupowane), a „pełny log” pokazuje całe wyjście i polecenia.

### Testy jednostkowe

```c
TEST(sumowanie) {
    float a[4] = { 1, 2, 3, 4 };
    EXPECT_NEAR(suma(a, 4), 10.0f, 1e-6f);
}
```

Dostępne makra: `EXPECT_EQ`, `EXPECT_NE`, `EXPECT_TRUE`, `EXPECT_FALSE`, `EXPECT_NEAR`, `EXPECT_NEAR_D`,
`EXPECT_ARRAY_NEAR`, `EXPECT_ARRAY_EQ`. `SIM_EXTERNAL_WRITE("zmienna", wartość)` zapisuje zmienną globalną „z zewnątrz”
(jak ISR, DMA albo debugger), czego kompilator nie widzi; pozwala wykryć pułapkę `-flto` opisaną w lekcjach.

Ten sam harness (`runtime/cl_harness.h`) skompilowany bez `CL_SIM` działa na płytce: benchmark mierzy czas licznikiem
`DWT->CYCCNT` (M3, M4, M7, M33), a liczba nieudanych testów trafia do `cl_tests_failed`.

## Zakładka Porównanie

- **Czas kontra rozmiar flash**: każdy punkt to build; linia łączy front Pareto.
- **Cykle benchmarku**: ranking z kreską bazowego buildu (wybór w prawym górnym rogu).
- **Tryby potoku**: bez potoku, potok zimny, rozgrzany i ideał. Różnica „bez potoku” – „rozgrzany” to zysk z potoku,
  „rozgrzany” – „ideał” to zapas do odzyskania. Opis w lekcji „Bez potoku, zimny, rozgrzany, ideał”.
- **Porównanie rdzeni w µs** przy taktowaniu z Ustawień, rozmiary sekcji i funkcji (np. klony `.constprop` po LTO),
  przestoje według przyczyny i tabela wszystkich buildów z poleceniami kompilacji.

## Zakładka Potok

Diagram etapów F/D/E dla wybranego fragmentu wykonania: kolor przestoju oznacza przyczynę (dane z pamięci, wynik
mnożenia, FPU zajęte, skok…), na M7 symbol ∥ oznacza instrukcję wydaną w parze. Pod diagramem deasemblacja z liczbą
cykli i przestojów na instrukcję, linie źródła (DWARF) i profil funkcji. Po najechaniu na instrukcję pojawia się
jej opis z zakładki Instrukcje.

## Zakładka Przerwania

Symulowane źródła przerwań dla funkcji `*_IRQHandler` i `SysTick_Handler` z Twojego kodu: częstotliwość albo okres,
priorytet (0 = najwyższy), liczba zgłoszeń i jitter. Numery IRQ odpowiadają STM32F4 (np. TIM2 = 28, ADC = 18).

Wyniki: opóźnienie obsługi (min, średnie, maks.), czas procedury, narzut wejścia i wyjścia, tail-chaining,
wywłaszczenia, zgubione zgłoszenia, obciążenie CPU, wpływ na benchmark (z przerwaniami i bez) oraz oś czasu.
Gdy procedury zajmują cały czas procesora, build kończy się komunikatem o przeciążeniu.

Makra harnessu: `CL_IRQ_ENABLE(n)`, `CL_IRQ_DISABLE(n)`, `CL_IRQ_PEND(n)`, `CL_IRQ_PRIO(n, p)`.

## Zakładka Testy

Macierz test × konfiguracja. Wiersz „wyjścia” porównuje wyniki benchmarku z buildem referencyjnym: `=` oznacza
identyczne bity, `≈n` różnicę o n ULP skali wyjścia (np. inna kolejność dodawania przy `-ffast-math` albo VFMA zamiast
VMUL+VADD).

ULP to odstęp między sąsiednimi liczbami float32 i rośnie razem z wartością. „ULP skali” dzieli największą różnicę
|Δ| przez ten odstęp przy największej wartości danego wyjścia. „Max ULP elementu” liczy kroki dla każdej liczby osobno
i przy wynikach bliskich zera bywa bardzo duży mimo pomijalnej różnicy: w przykładzie FFT prążki bliskie zera dają
setki milionów ULP elementu, a ULP skali wynosi ok. 5.

## Zakładki Sugestie i Optymalizator

**Sugestie** szukają wzorców w kodzie (łańcuchy akumulacji, double zamiast float, dzielenie w pętli przez stałą,
brak `restrict`, MAC na q15, zmienne zapisywane tylko „z zewnątrz” przy LTO) i biorą pod uwagę profil z emulatora.
Każda sugestia tworzy nowy wariant, który można od razu porównać.

**Optymalizator** sam przeszukuje flagi kompilatora, transformacje źródła i ich kombinacje oraz zamiany prostych
pętli na funkcje CMSIS-DSP. Każdy kandydat jest kompilowany, uruchamiany i weryfikowany (tolerancja wyników względem
oryginału, testy jednostkowe). Wynik to ranking i front Pareto; „Zastosuj” dodaje zwycięzcę jako wariant
i konfigurację. Wymaga helpera i kompilatora.

## Zakładka CMSIS-DSP

Przewodnik po najważniejszych grupach funkcji z przykładami „zwykłe C kontra CMSIS” (iloczyn skalarny, FIR, biquad,
FFT, szybki sinus, q15, statystyka, macierze, PID z transformacjami Clarke i Park) oraz katalog ponad 600 funkcji
z opisem parametrów. Kod z `#include "arm_math.h"` jest budowany razem z potrzebnymi plikami biblioteki.

## Zakładka Projekt

Wskaż folder projektu. Obsługiwane formaty:

| Format | Co jest potrzebne |
|---|---|
| CMake (CubeMX, VS Code, CLion) | `compile_commands.json` (`cmake -B build -DCMAKE_EXPORT_COMPILE_COMMANDS=ON`) oraz `build.ninja` albo `CMakeFiles/*/link.txt` |
| STM32CubeIDE | zbudowany raz folder konfiguracji (`Debug/`, `Release/`) z `makefile`, `subdir.mk` i `objects.list` |
| Makefile z STM32CubeMX | zmienne `C_SOURCES`, `CFLAGS`, `LDSCRIPT` |

Flagi, ścieżki include, definicje, linker script i rdzeń (`-mcpu`) są odczytywane automatycznie. Cały firmware jest
budowany w każdej konfiguracji (porównanie rozmiaru), a czas mierzy się na wybranych plikach z algorytmami; brakujące
symbole (np. HAL) dostają puste zaślepki. Przykładowe projekty są w `examples/`.

## Zakładka ELF

Przeciągnij gotowe pliki ELF (np. Debug i Release z CubeIDE): porównanie sekcji i funkcji, deasemblacja i statyczny
szacunek cykli na iterację pętli. ELF zbudowany z harnessem CortexLab można też uruchomić w emulatorze.

## Zakładki Instrukcje i Nauka

**Instrukcje**: opis instrukcji Thumb/Thumb-2, DSP, FPU i FPv5 prostym językiem, z odpowiednikiem w C, przykładem,
flagami, dostępnością na rdzeniach i orientacyjnymi czasami (źródło przy każdej wartości dla M7 i M33).

**Nauka**: część wspólna (potok, odczyty z pamięci, skoki, tryby potoku, opcje kompilatora, przerwania, liczby Q15,
pomiar na płytce) i lekcje dla konkretnych rdzeni (M0/M0+, M3, M4, M7, M33). Każdy widżet pokazuje asembler z kosztem
każdej linii, odpowiednik linii w C, wersję w C i wyjaśnienie „Dlaczego tyle?”. Fragmenty z instrukcjami Thumb-2 są
oznaczone jako niedostępne na M0/M0+.

## Zakładka Ustawienia

Kompilatory, parametry modeli rdzeni (z oznaczeniem źródła każdej wartości domyślnej) i model pamięci:
idealna, flash z wait-state'ami i akceleratorem ART, cache I/D (M7) albo TCM. Zmiana modelu przelicza wyniki
bez ponownej kompilacji. Opis modeli: [timing-model.md](timing-model.md).
