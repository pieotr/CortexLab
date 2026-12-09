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

- **Projekty**: pasek nad edytorem. Każdy projekt (kod, testy, konfiguracje, model rdzenia, przerwania) zapisuje się
  w przeglądarce automatycznie i zostaje po zamknięciu. Każda karta przeglądarki ma własny otwarty projekt; jeśli ten
  sam projekt jest otwarty w dwóch kartach albo zmieni się w innej karcie, pojawia się ostrzeżenie z wyborem: wczytać
  tamtą wersję, zapisać swoją jako kopię albo zostawić swoją. „Eksportuj” zapisuje projekt do pliku `.json`,
  „Importuj projekt” go wczytuje (można też przeciągnąć plik na edytor).
- **Przykłady**: wybór przykładu w niezmienionym projekcie po prostu go zastępuje. Gdy kod różni się od przykładu,
  aplikacja pyta, czy otworzyć przykład jako nowy projekt (domyślnie), czy zastąpić nim bieżący kod. Tak samo przy
  otwieraniu przykładów z lekcji, z zakładki CMSIS-DSP i przy kopiowaniu kodu z projektu na płytkę.
- **Import plików**: „importuj” (pliki), „folder” (wszystkie `.c`/`.h`/`.cpp`/`.hpp` z folderu, bez `Debug/`,
  `Release/` i `build/`) albo przeciągnięcie plików na edytor. Przy kilku wariantach wybierasz, czy pliki trafiają do
  wszystkich (wspólne nagłówki i dane), czy tylko do aktywnego (inna wersja algorytmu). Plik o tej samej nazwie
  i innym kodzie jest zastępowany po potwierdzeniu. Gdy mierzonej funkcji nie ma w kodzie, aplikacja wybiera pierwszą
  funkcję z importowanych plików i zgaduje jej argumenty.
- **Warianty**: „+ wariant” kopiuje kod do zmian. Każdy wariant można przypiąć do własnego rdzenia (np. A na M4F,
  B na M0); bez przypięcia wariant jest budowany dla wszystkich zaznaczonych rdzeni.
- **Rdzenie i konfiguracje**: zaznacz rdzenie i konfiguracje kompilatora albo wybierz preset (Standard, Szybkie,
  LTO tak/nie, FPU kontra CPU, Wszystkie rdzenie). Każda konfiguracja to poziom optymalizacji, LTO, tryb FPU i dodatkowe
  flagi.
- **Co mierzymy**: funkcja benchmarku i jej argumenty. Bufory wypełniane są deterministycznie (sinus, szum, rampa,
  zera albo własne dane CSV), więc każdy build dostaje te same dane. Parametry o nazwach rozmiaru (`n`, `len`,
  `n_len`, `blockSize`…) dostają wartość `N`, a liczba współczynników (`taps`, `numTaps`, `c_len`, `h_len`…) 32.
  Sprawdź te wartości przed pomiarem: dla innych nazw parametr dostaje 1.
- **Argumenty nieznane kompilatorowi**: domyślnie harness woła funkcję ze stałymi (np. `n = 256`) i osobnymi
  tablicami globalnymi. Z `-flto` kompilator wstawia wtedy funkcję do `main` i optymalizuje ją pod te stałe (zna
  długość pętli i wie, że tablice się nie nakładają), czego w prawdziwym programie zwykle nie zrobi. Po zaznaczeniu
  argumenty przechodzą przez zmienne `volatile`, jak wywołanie z innego modułu w czasie działania.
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
`DWT->CYCCNT` (M3, M4, M7, M33, M55), a liczba nieudanych testów trafia do `cl_tests_failed`.

## Zakładka Porównanie

- **Czas kontra rozmiar flash**: każdy punkt to build; linia łączy front Pareto.
- **Cykle benchmarku**: ranking z kreską bazowego buildu (wybór w prawym górnym rogu).
- **Tryby potoku**: bez potoku, potok zimny, rozgrzany i ideał. Różnica „bez potoku” – „rozgrzany” to zysk z potoku,
  „rozgrzany” – „ideał” to zapas do odzyskania. Opis w lekcji „Bez potoku, zimny, rozgrzany, ideał”.
- **-flto**: gdy LTO zmienia czas o 30% lub więcej, nad wykresami pojawia się wyjaśnienie. Najczęściej LTO wstawia
  mierzoną funkcję do `main` z harnessu i optymalizuje ją pod stałe argumenty; opcja „argumenty nieznane kompilatorowi”
  w zakładce Kod mierzy wariant bez tej wiedzy.
- **Porównanie rdzeni w µs** przy taktowaniu z Ustawień, rozmiary sekcji i funkcji (np. klony `.constprop` po LTO),
  przestoje według przyczyny i tabela wszystkich buildów z poleceniami kompilacji.

## Zakładka Wyjścia

Każdy build i każdy wariant powinien liczyć to samo, więc aplikacja porównuje wyjścia zawsze, także bez testów.
Wyjścia to wartość zwracana i bufory „wyjście” mierzonej funkcji, `CL_OUTPUT_*` z własnego harnessu, tekst
wypisany przez `printf` (stdout) i pliki zapisane przez `fopen` + `fprintf`/`fwrite`.

- **Klasy różnic** względem buildu referencyjnego (wybór w prawym górnym rogu):
  - `=`: identyczne bity;
  - `≈n`: float różni się o n ULP skali wyjścia, w granicach tolerancji (domyślnie 16). To zwykłe zaokrąglenia: VFMA
    zamiast VMUL + VADD, inna kolejność dodawania, soft-float zamiast FPU;
  - `≉n`: float poza tolerancją: inny algorytm (np. `arm_sin_f32` z tablicy), `-ffast-math` albo błąd;
  - `≠`: inne liczby całkowite albo inny tekst. Liczby całkowite muszą się zgadzać bit w bit, więc różnica oznacza
    zachowanie niezdefiniowane w C (przepełnienie `int`, przesunięcie poza zakres, odczyt poza tablicą,
    niezainicjalizowana zmienna) albo brak `volatile` przy zmiennej zmienianej przez przerwanie;
  - `✗`: brak wyjścia albo inna liczba elementów.
- **Warianty**: tabela pokazuje osobno zgodność konfiguracji jednego wariantu między sobą i wariantu względem
  referencji. Wyjścia wariantów z inną nazwą funkcji są dopasowywane po nazwie parametru, a potem po kolejności.
- **Podgląd**: kliknij komórkę macierzy. Dla tablic: wykres wartości (referencja przerywaną linią), wykres różnicy
  build − referencja i tabela różniących się elementów z Δ i ULP; „Pobierz CSV” zapisuje wartości. Dla tekstu i plików:
  treść albo różnice linia po linii. Wiersze `CL_LOG` wybranego buildu są pod podglądem.
- **Tekst w wydrukach**: liczby całkowite muszą się zgadzać, liczby z kropką mogą różnić się o ostatnią wypisaną cyfrę.
  Z GCC (newlib-nano) aplikacja sama dodaje `-u _printf_float`, gdy kod formatuje float. Ostatnia linia bez `\n`
  pojawia się dopiero po `fflush(stdout)`. Odczyt plików nie jest symulowany, a buildy demo (clang bez newlib) nie mają
  `printf`.

Status wyjść widać też w Porównaniu (kafelek „Wyjścia między buildami” i ostrzeżenie nad wykresami), w zakładce
Testy i pod przyciskiem „Kompiluj i porównaj”.

## Zakładka Potok

Diagram etapów F/D/E dla wybranego fragmentu wykonania: kolor przestoju oznacza przyczynę (dane z pamięci, wynik
mnożenia, FPU zajęte, skok…), na M7 symbol ∥ oznacza instrukcję wydaną w parze. Pod diagramem deasemblacja z liczbą
cykli i przestojów na instrukcję, linie źródła (DWARF) i profil funkcji. Po najechaniu na instrukcję pojawia się
jej opis z zakładki Instrukcje (w mapie cieplnej pod liczbą wykonań i cykli). Opis rozróżnia skalarne FPU od Helium
po argumentach: `vadd.f32 s0, s1, s2` to FPU, `vadd.f32 q0, q1, q2` to wektor.

## Zakładka Przerwania

Symulowane źródła przerwań dla funkcji `*_IRQHandler` i `SysTick_Handler` z Twojego kodu: częstotliwość albo okres,
priorytet (0 = najwyższy), liczba zgłoszeń i jitter. Numery IRQ odpowiadają STM32F4 (np. TIM2 = 28, ADC = 18).

Wyniki: opóźnienie obsługi (min, średnie, maks.), czas procedury, narzut wejścia i wyjścia, tail-chaining,
wywłaszczenia, zgubione zgłoszenia, obciążenie CPU, wpływ na benchmark (z przerwaniami i bez) oraz oś czasu.
Gdy procedury zajmują cały czas procesora, build kończy się komunikatem o przeciążeniu.

Makra harnessu: `CL_IRQ_ENABLE(n)`, `CL_IRQ_DISABLE(n)`, `CL_IRQ_PEND(n)`, `CL_IRQ_PRIO(n, p)`.

## Zakładka Testy

Macierz test × konfiguracja. Wiersz „wyjścia” to podsumowanie z zakładki Wyjścia: `=` oznacza identyczne bity, `≈n`
różnicę o n ULP skali wyjścia (np. inna kolejność dodawania przy `-ffast-math` albo VFMA zamiast VMUL+VADD); kliknięcie
otwiera podgląd wartości. Bez żadnego `TEST(…)` w testy.c tabela ma tylko ten wiersz i nagłówek mówi, że porównywane
są tylko wyjścia.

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

Analiza gotowego programu: co zajmuje miejsce, gdzie idą cykle i co można poprawić. Działa także bez helpera
(np. na GitHub Pages), bo cała analiza odbywa się w przeglądarce.

**Skąd brać pliki.** Przeciągnij pliki ELF (np. Debug i Release z CubeIDE) i, jeśli chcesz widzieć kod C, ich źródła:
pliki `.c`/`.h` albo cały folder projektu przyciskiem „Wskaż folder ze źródłami”. Źródła są dopasowywane do ścieżek
zapisanych w informacjach debug po najdłuższej wspólnej końcówce ścieżki. Gdy helper działa, sam doczytuje źródła
z dysku (ELF zbudowany na tym komputerze ma w sobie pełne ścieżki). Build z zakładki Porównanie otwiera przycisk
**ELF** w tabeli: wtedy analiza ma źródła wariantu i profil z emulatora.

**Kategorie funkcji.** Każda funkcja trafia do jednej kategorii: Twój kod, HAL/CMSIS/startup, RTOS i middleware,
CMSIS-DSP, biblioteki C i kompilatora (newlib, libgcc) albo harness CortexLab. Kategorię wyznacza ścieżka pliku
źródłowego z informacji debug (`Drivers/…_HAL_Driver`, `Middlewares/`, `CMSIS/DSP`…). Funkcje bez informacji debug są
rozpoznawane po nazwie (`HAL_…`, `__aeabi_…`, `memcpy`, `xTask…`), po pliku obiektowym z tablicy symboli albo po
sąsiadach w pamięci, bo linker trzyma funkcje jednej biblioteki razem. Pliki generowane przez CubeMX do uzupełnienia
(`*_hal_msp.c`, `*_it.c`, `*_hal_timebase_*.c`) liczą się jako Twój kod. Kategorię pliku można zmienić ręcznie
w szczegółach funkcji. Podpowiedź „dlaczego?” pokazuje, która reguła zadziałała.

**Przegląd.** Pasek składu kodu (rozmiar, a z profilem także cykle) według kategorii, ranking największych funkcji
i funkcji o największej liczbie cykli, gorące linie C i pętle, sugestie. Kliknięcie kategorii ukrywa ją w rankingach.

**Cykle: emulator albo szacunek.** Build z Porównania i ELF z harnessem po kliknięciu „profiluj” mają cykle
z emulatora: dla każdej instrukcji, linii, pętli i funkcji. Pozostałe ELF-y (np. firmware z HAL) dostają szacunek
statyczny: koszt każdego bloku kodu z modelu potoku, pętle po wybranej liczbie iteracji (pętla w pętli: kwadrat).
Szacunek mówi, ile kosztuje jedno wywołanie funkcji, ale nie, jak często jest wywoływana, dlatego rankingi cykli
pokazują wtedy domyślnie tylko Twój kod.

**Widok funkcji.** Trzy tryby: **C** (kod źródłowy z bajtami i cyklami każdej linii, kliknięcie linii rozwija jej
instrukcje), **C + asm** (wszystkie linie rozwinięte) i **asm** (sama deasemblacja z kosztem instrukcji). Kod wstawiony
z innych plików (inline) jest zebrany na końcu. Pod spodem są pętle funkcji z modelem potoku 4 iteracji (diagram po
rozwinięciu). Bez źródła widok pokazuje numery linii i asembler.

**Sugestie.** Reguły czytają kod maszynowy, więc działają także bez źródeł:

| Reguła | Co wykrywa |
|---|---|
| double / float programowo w pętli | wywołania `__aeabi_d…`, `__adddf3`, `sqrt` itp. w pętli Twojego kodu |
| dzielenie w pętli | `SDIV`/`UDIV`, `VDIV`, programowe `__aeabi_idiv` (M0) |
| wywołanie małej funkcji w pętli | `BL` do funkcji do 48 bajtów: kandydat na `static inline` albo LTO |
| łańcuch zależności FPU | przestoje „latencja FPU” przez wspólny akumulator |
| czekanie na dane | przestoje „dane z pamięci” i „adres z poprzedniej instrukcji” |
| krótka pętla | skok wstecz to duża część iteracji: rozwinięcie |
| mnożenie 16-bitowe | `LDRSH` + `MUL`/`MLA` na rdzeniu z DSP bez `SMLAD` |
| bajt po bajcie, zmienne na stosie, `if` w pętli | `LDRB`/`STRB`, odczyty stosu, rozgałęzienie wewnątrz pętli |
| `-O0` | opcje kompilacji zapisane przez GCC w informacjach debug (`DW_AT_producer`) |
| rozmiar | printf z float, biblioteka double, zainicjalizowane tablice w RAM (brak `const`), udział HAL |

Z profilem z emulatora wpływ sugestii wynika z udziału w cyklach przebiegu (pętla liczy się razem z wywoływanymi
funkcjami, np. programowym double). Bez profilu wpływ jest oceniany po rodzaju problemu.

Przy kilku plikach tabela „różnice rozmiaru” zestawia funkcje wszystkich ELF-ów (np. Debug i Release). ELF z harnessem
CortexLab można też przenieść do porównania przyciskiem „do porównania”.

## Zakładki Instrukcje i Nauka

**Instrukcje**: opis instrukcji Thumb/Thumb-2, DSP, FPU i FPv5 prostym językiem, z odpowiednikiem w C, przykładem,
flagami, dostępnością na rdzeniach i orientacyjnymi czasami (źródło przy każdej wartości dla M7, M33 i M55), także instrukcje Armv8.1-M i Helium.

**Nauka**: część wspólna (potok, odczyty z pamięci, skoki, tryby potoku, opcje kompilatora, przerwania, liczby Q15,
pomiar na płytce) i lekcje dla konkretnych rdzeni (M0/M0+, M3, M4, M7, M33, M55). Każdy widżet pokazuje asembler z kosztem
każdej linii, odpowiednik linii w C, wersję w C i wyjaśnienie „Dlaczego tyle?”. Fragmenty z instrukcjami Thumb-2 są
oznaczone jako niedostępne na M0/M0+.

## Zakładka Ustawienia

Kompilatory, parametry modeli rdzeni (z oznaczeniem źródła każdej wartości domyślnej) i model pamięci:
idealna, flash z wait-state'ami i akceleratorem ART, cache I/D (M7) albo TCM. Zmiana modelu przelicza wyniki
bez ponownej kompilacji. Opis modeli: [timing-model.md](timing-model.md).
