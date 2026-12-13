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
(obiekty, ELF-y, pamięć podręczna CMSIS-DSP) trafiają do prywatnego folderu użytkownika w katalogu tymczasowym
systemu (`…/cortexlab-<uid>` z prawami 0700 na Linuksie i macOS, `%TEMP%\cortexlab` na Windows); inną lokalizację
ustawia zmienna środowiskowa `CORTEXLAB_WORK`. Stare zadania są usuwane po godzinie.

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
- **GCC z GNU as 2.39–2.42** (np. GCC 13.2 z Ubuntu 24.04): kompiluje, ale źle koduje dwie instrukcje Helium
  (VQSHRNB/VQSHRUNB i VCVTB/VCVTT.F16.F32 na rejestrach Q), więc program dla Cortex-M55 da złe wyniki także na
  sprzęcie. Ustawienia pokazują przy nim ostrzeżenie, a build dla M55 przypomina o tym w logu. Dla Cortex-M55
  użyj GCC 14 lub nowszego albo clang.

W zakładce **Ustawienia**:

- **Wskaż GCC**: ścieżka do pliku `arm-none-eabi-gcc` albo do folderu `bin` (przycisk „Przeglądaj…” otwiera
  przeglądarkę folderów). Ścieżka jest sprawdzana przed zapisaniem (czy jest tam działający GCC). Dodane ręcznie
  ścieżki są na liście „Dodane ręcznie”, skąd można je usunąć, także gdy kompilator już nie działa.
- **Pobierz GCC**: po kliknięciu i potwierdzeniu pobiera xPack GNU Arm Embedded GCC (ok. 150–300 MB), sprawdza sumę
  SHA-256, rozpakowuje do `toolchains/` i ustawia jako domyślny. Gdy GitHub jest niedostępny, próbuje oficjalnych
  paczek Arm. Pobieranie można przerwać.
- **Autotest kompilatora**: kompiluje program testowy zaznaczonym kompilatorem dla każdego rdzenia (także z LTO,
  soft-float i `-Ofast`), uruchamia go w emulatorze i porównuje wyniki z oczekiwanymi. Przy błędzie pełny log
  i polecenia są pod „pełny log i polecenia”.

## Nawigacja

Zakładki są w panelu po lewej, w grupach: **Pomiar** (Kod, Przegląd, Porównanie, Analiza, Wyjścia, Dokładność,
Potok, Przerwania, Testy), **Optymalizacja** (Sugestie, Optymalizator), **Twój firmware** (Firmware, ELF)
i **Wiedza** (CMSIS-DSP, Instrukcje, Nauka), na końcu Ustawienia. Ctrl+B albo przycisk ☰ w nagłówku zwija panel do ikon
i aplikacja zapamiętuje ten wybór; bez niego panel zwija się sam w oknie węższym niż 1280 px. Poniżej 900 px
szerokości panel jest poziomym paskiem pod nagłówkiem. Przycisk **Kompiluj i porównaj** i postęp kompilacji są
w nagłówku na każdej zakładce. Obok jest przełącznik jasnego i ciemnego motywu (zapamiętywany w przeglądarce).

**Paleta poleceń** (Ctrl+K albo pole „Szukaj i polecenia” w nagłówku) przeszukuje zakładki, polecenia (uruchomienie,
motyw, panel), przykłady, buildy ostatniego porównania (otwiera Potok buildu), grupy instrukcji (np. „smlad”) i funkcje
CMSIS-DSP (np. „arm_fir_f32”). Wielkość liter i polskie znaki nie mają znaczenia. Strzałki wybierają, Enter otwiera,
Esc zamyka.

| Skrót | Działanie |
|---|---|
| Ctrl+K | paleta poleceń |
| Ctrl+Enter | kompiluj i porównaj |
| Alt+1…9 | zakładka o tym numerze w panelu |
| Ctrl+B | zwiń albo rozwiń panel zakładek (gdy fokus nie jest w polu tekstowym) |
| ← → / ↑ ↓ | poprzednia, następna zakładka (gdy fokus jest na panelu) |
| ? | lista skrótów |
| Esc | zamknij okno albo paletę |

## Zakładka Kod

Tu wklejasz kod C. Aplikacja wykrywa funkcje, generuje dane wejściowe, pomiar i porównanie wyjść.

- **Projekty**: pasek nad edytorem. Każdy projekt (kod, testy, konfiguracje, model rdzenia, przerwania) zapisuje się
  w przeglądarce automatycznie i zostaje po zamknięciu. Każda karta przeglądarki ma własny otwarty projekt; jeśli ten
  sam projekt jest otwarty w dwóch kartach albo zmieni się w innej karcie, pojawia się ostrzeżenie z wyborem: wczytać
  tamtą wersję, zapisać swoją jako kopię albo zostawić swoją. „Eksportuj” zapisuje projekt do pliku `.json`,
  „Importuj projekt” go wczytuje (można też przeciągnąć plik na edytor).
- **Projekt i przykład**: nagłówek zakładki to zawsze nazwa projektu, a pod nią widać, skąd jest kod
  („przykład CortexLab”, „przykład: …” albo „własny kod”) i czy jest „zmieniony”. „Otwórz przykład” w niezmienionym
  projekcie o nazwie nadanej przez aplikację (tytuł przykładu) po prostu go zastępuje, a nazwa projektu przechodzi na
  nowy przykład. Gdy kod różni się od przykładu albo projekt ma Twoją nazwę („Zmień nazwę”, „+ nowy projekt”),
  aplikacja pyta: nowy projekt nazwany od przykładu (domyślnie) albo wczytanie przykładu do bieżącego projektu (Twoja
  nazwa zostaje). Tak samo przy otwieraniu przykładów z lekcji, z zakładki CMSIS-DSP i przy kopiowaniu kodu
  z projektu na płytkę.
- **Import plików**: „importuj” (pliki), „folder” (wszystkie `.c`/`.h`/`.cpp`/`.hpp` z folderu, bez `Debug/`,
  `Release/` i `build/`) albo przeciągnięcie plików na edytor. Przy kilku wariantach wybierasz, czy pliki trafiają do
  wszystkich (wspólne nagłówki i dane), czy tylko do aktywnego (inna wersja algorytmu). Plik o tej samej nazwie
  i innym kodzie jest zastępowany po potwierdzeniu. Gdy mierzonej funkcji nie ma w kodzie, aplikacja wybiera pierwszą
  funkcję z importowanych plików i zgaduje jej argumenty. Pliki o nazwach plików generowanych (`testy.c`, `cl_main.c`,
  `cl_user.h`, `cl_harness.h`, `cl_startup.c`) są dodawane jako `user_…`, z poprawionymi `#include`. Wklejony cały
  program z własnym `main()` też działa: jego `main` jest kompilowany pod inną nazwą, a mierzy harness. Kod C++
  (`.cpp`) jest linkowany przez `g++` (domyślnie `-fno-exceptions -fno-rtti`); mierzona funkcja dostaje `extern "C"`.
  clang nie ma biblioteki C++, więc dla `.cpp` potrzebny jest GCC.
- **Warianty**: „+ wariant” kopiuje kod do zmian. Każdy wariant można przypiąć do własnego rdzenia (np. A na M4F,
  B na M0); bez przypięcia wariant jest budowany dla wszystkich zaznaczonych rdzeni.
- **Rdzenie i konfiguracje**: zaznacz rdzenie i konfiguracje kompilatora albo wybierz preset (Standard, Szybkie,
  LTO tak/nie, FPU kontra CPU, Wszystkie rdzenie albo „M0, M4F, M7”). Każda konfiguracja to poziom optymalizacji,
  LTO, tryb FPU i dodatkowe flagi. Flagi, które uruchamiają inne programy, ładują kod albo zapisują pliki poza
  folderem buildu (`-wrapper`, `-fplugin`, `-B`, `@plik`, `-o`, `-save-temps`, `-Xclang -load`, nieznane `-specs`),
  helper odrzuca z komunikatem, a z flag importowanego projektu je pomija. Projekt `.json` z własnymi flagami
  albo z wzorcem Dokładności pokazuje po imporcie ostrzeżenie.
- **Co mierzymy** (panel obok edytora) to konfigurator pomiaru. Po wybraniu funkcji generator sam proponuje kompletną
  konfigurację z typów parametrów, a wygenerowany program pomiarowy (harness `cl_main.c`) zawsze się kompiluje.
  Opis poniżej, w części „Co mierzymy”.
- **Ctrl+Enter** albo „Kompiluj i porównaj” uruchamia wszystkie buildy.
- **Błędy**: gdy build się nie uda, pod przyciskiem pojawiają się pierwsze komunikaty kompilatora lub linkera
  (jednakowe błędy wielu konfiguracji są zgrupowane), a „pełny log” pokazuje całe wyjście i polecenia. Przeciążenie
  przerwaniami (zakładka Przerwania) nie jest błędem buildu: ma osobny, żółty panel z przyczyną i przejściem do
  przerwań tego buildu.
- **Cykle na linii**: kolumna przy numerach linii pokazuje cykle każdej linii w pomiarze wybranego buildu (lista pod
  edytorem), pasek to udział względem najdroższej linii, różowy kolor: co najmniej 25% czasu linii to przestoje
  potoku. Legenda jest pod edytorem, a szczegóły linii po najechaniu na jej numer.
- **Powiadomienia** pojawiają się w prawym dolnym rogu (na zakładce Kod nad paskiem „Kompiluj i porównaj”); błędy
  i ostrzeżenia zostają dłużej, każde można zamknąć, a najechanie myszą wstrzymuje znikanie.

### Co mierzymy

- **Funkcja**: lista funkcji z kodu w edytorze (bez `static` i bez `main`). Odświeża się przy każdym otwarciu listy
  i chwilę po zmianie kodu, bez kompilacji. Pod listą widać sygnaturę wybranej funkcji.
  Lista pomija funkcje, których nie da się zmierzyć: z gałęzi `#if 0` i z nagłówka, którego nie dołącza dokładnie
  jeden plik `.c`.
  Zmiana nazwy funkcji w kodzie nie kasuje ustawień. CortexLab śledzi nazwy funkcji w każdym wariancie osobno:
  gdy starej nazwy nie ma już w żadnym wariancie, nowa przechodzi sama na `testy.c`, harness pisany ręcznie
  i ustawienia pomiaru. Gdy nazwa zmieniła się tylko w części wariantów, panel pokazuje, który wariant się nie
  skompiluje, i ma przycisk „Zmień … w wariancie B”. Wybranie nowej nazwy z listy też zachowuje ustawienia.
  Przed kompilacją CortexLab sprawdza, czy `testy.c`, harness i mierzona funkcja pasują do każdego wariantu,
  i proponuje poprawkę, zanim buildy się nie udadzą. Rozpoznaje też projekt zapisany przed zmianą nazwy w innej
  sesji: `testy.c` woła funkcję, której nie ma w żadnym wariancie ani w bibliotece C, a mierzona funkcja ma tyle samo
  parametrów. Okno zawsze ma też „Kompiluj mimo to”. Okno logu buildu (`pełny log`) też ma przycisk poprawki
  wywołań w `testy.c`.
- **Rozmiar danych N**: długość buforów i wartość parametrów rozmiaru (`n`, `len`, `count`, `blockSize`…); parametry
  liczby współczynników (`taps`, `numTaps`, `h_len`…) dostają 32, a bufor wejściowy filtra `n + taps - 1`.
- **Zestawy danych** (domyślnie 3): funkcja jest wywoływana z kilkoma zestawami danych. Zestaw 1 to Twoje ustawienia
  i to jego czas jest mierzony; zestaw 2 ma losowe dane z zakresu, zestaw 3 wartości skrajne (min, max, 0), dalsze
  znów losowe. Wyniki każdego zestawu są porównywane między buildami (wyjścia „f → y”, „f → y [zestaw 2]”…).
- **Wejścia**: każdy argument, który funkcja czyta. Role z typów: `const T *` to wejście, wskaźnik bez `const`
  z nazwą wyniku (`out`, `dst`, `y`, `res`, `wynik`…) to wyjście, inny wskaźnik bez `const` to we/wy (dostaje dane
  i jest porównywany), skalar to wartość. Dla bufora liczb wybierasz długość i dane: losowe, sinus (dwa tony, inne
  w każdym buforze), rampę, stałą albo własne dane CSV, oraz zakres „od–do” (puste = domyślny zakres typu: ±1 dla
  float; dla liczb 8- i 16-bitowych mniej więcej połowa zakresu: `int8_t` ±63, `uint8_t` 0–126, `int16_t` ±16383,
  `uint16_t` 0–32766; dla 32- i 64-bitowych ±100 000, bez znaku 0–100 000, żeby sumy iloczynów się nie przepełniały).
  Parametr `char *` albo `const char *` (także przez typedef) to napis: każdy zestaw kończy się `'\0'`, a dane
  losowe, sinus i rampa bez własnego zakresu to znaki drukowalne (32–126); `signed char`, `unsigned char`, `int8_t`
  i `uint8_t` zostają bajtami. Tablica o zmiennej długości (`int m[n][n]`, `const float a[rows][cols]`, `float x[n]`)
  bierze wymiar z parametru całkowitego, który ma wtedy tę samą wartość we wszystkich zestawach. Parametry `int64_t`
  i `uint64_t` trafiają do C dokładnie w pełnym zakresie typu; dane buforów 64-bitowych (stała, CSV, od–do) są
  dokładne do ±(2⁵³ − 1). Funkcja z „...” dostaje tylko parametry nazwane (uwaga w panelu). Enum: lista stałych
  z kodu albo „każda stała po kolei” (zestaw 1 pierwsza, zestaw 2 druga…). Skalar może „zmieniać się w zestawach”
  (zakres od–do); parametr, od którego zależy długość bufora, ma stałą wartość. Struktura (wskaźnik albo wartość)
  dostaje „pola: typowe wartości”: float od −1 do 1, liczby całkowite 0–15, `bool` 0/1, enum jedną ze stałych,
  liczniki i indeksy (`count`, `idx`, `len`, `head`…) 0, wskaźniki, pola bitowe i unie zostają zerami. Pojedyncze
  pole ustalisz w „pola struktury”; zamiast pól można podać bajty (zera, losowe, stała, CSV).
- **Wyjścia**: wynik funkcji i bufory, które funkcja może zmienić. Pole wyboru przy nazwie wyjścia decyduje, czy
  wyjście jest porównywane między buildami. **Tolerancja** jest osobna dla każdego wyjścia: dokładnie (domyślnie dla
  liczb całkowitych), względna (domyślnie dla float: 1e-5 największej wartości wyjścia, dla double 1e-12), bezwzględna
  albo w ULP. Struktury są porównywane bajt po bajcie (bez wypełnienia między polami i bez wskaźników). Enum ma w GCC
  dla arm-none-eabi najmniejszy rozmiar, który mieści jego stałe (1, 2 albo 4 bajty), a w clangu zawsze 4, więc bufory
  enumów są porównywane element po elemencie, a struktury z polem enum pole po polu (enum i pole bitowe jako liczba 4- albo 8-bajtowa). Dzięki temu buildy GCC i clang dają te same
  wyjścia.
- **Zaawansowane** (zwinięte): **Powtórzenia** (to samo wywołanie na tych samych, przywracanych danych: pierwszy
  pomiar to zimny start, wynikiem jest najszybszy z kolejnych), **Ziarno danych** (ta sama liczba daje te same dane),
  **Mierz czas** zestawu 1 albo każdego zestawu (wtedy wynikiem jest mediana), **Ukryj wartości argumentów przed
  kompilatorem** (domyślnie włączone: argumenty są czytane ze zmiennych `volatile` tuż przed wywołaniem, więc
  kompilator, także z `-flto`, nie zna ich wartości i nie policzy wyniku z góry; wyłącz, żeby zobaczyć, ile zyskuje,
  gdy je zna, jak w przykładzie „Pułapka -flto”), **Rola buforów**, **Funkcja referencyjna w C** (funkcja z tą samą
  sygnaturą w kodzie albo w testy.c, np. prosta wersja algorytmu; dostaje te same dane, a jej wyniki są porównywane
  z mierzoną funkcją w każdym buildzie; przycisk „szablon w testy.c” dopisuje pustą funkcję) i **Oczekiwane wartości**
  zestawu 1 (jedna liczba dla wszystkich elementów albo lista).
- **Błędy konfiguracji** są pokazywane przy polu, zanim cokolwiek się skompiluje: wartość spoza typu (np. 300 dla
  `int8_t`), nieznana stała, długość, której nie da się policzyć, „od” większe niż „do”, CSV z tekstem albo liczbami
  spoza typu, tolerancja ULP dla liczb całkowitych, za dużo danych na RAM, funkcja referencyjna, której nie ma.
  Nagłówek panelu mówi „gotowe” albo ile błędów zostało, a „Kompiluj i porównaj” najpierw prosi o poprawki. Uwagi
  (np. bufor krótszy niż `n + taps - 1`, CSV krótsze niż bufor) nie blokują kompilacji; przy wielu jest przycisk
  z poprawką.
- **Zgodność wstecz**: projekty i przykłady zapisane przed tą wersją otwierają się z jednym zestawem danych
  i argumentami takimi jak wcześniej; dawna globalna tolerancja N ULP, jeśli była zmieniona, staje się tolerancją
  względną wyjść float (N · 2⁻²³), a domyślna (16 ULP) nową domyślną (względna 1e-5).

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

Tabela testów powstaje w `testy.c` (test wyłączony przez `#if 0` jest pomijany), więc harness pisany ręcznie, który
wywołuje `cl_run_tests(cl_test_list, cl_test_count)`, widzi też testy dopisane później. `<math.h>` i `<string.h>` są
dołączane do `testy.c` tylko wtedy, gdy testy ich używają.

Ten sam harness (`runtime/cl_harness.h`) skompilowany bez `CL_SIM` działa na płytce: benchmark mierzy czas licznikiem
`DWT->CYCCNT` (M3, M4, M7, M33, M55), a liczba nieudanych testów trafia do `cl_tests_failed`.

## Zakładka Przegląd

Pulpit ostatniego porównania. Bez wyników pokazuje trzy kroki na start i przykłady do otwarcia jednym kliknięciem.

![Przegląd](img/przeglad.png)

- **Liczby na górze**: najszybszy build (cykle, czas przy zegarze rdzenia), najmniejszy flash, testy, zgodność wyjść
  i liczba spraw do sprawdzenia (błędy i ostrzeżenia; ta sama liczba jest na znaczku przy zakładce).
- **Wnioski**, od najważniejszych: nieudane buildy, niezaliczone testy, różne wyjścia, przeciążenie przerwaniami;
  potem najszybszy build, porównania wariantów kodu (para buildów z tą samą konfiguracją: średnia geometryczna
  przyspieszenia, zakres, liczba par na korzyść), wpływ opcji (`-flto`, `-O2` kontra `-Os`, FPU kontra soft-float:
  pary buildów różniące się tylko tą opcją) i kompromis rozmiar–czas. Dla wybranego buildu także programowa
  arytmetyka float/double, dominujący przestój, skoki do niewyrównanych instrukcji, zapisy pod adresem 4n+2 (poza
  modelem), czas zależny od danych i wolne pierwsze wywołanie. Każdy wniosek prowadzi do zakładki ze szczegółami.
- **Ranking**: 16 najszybszych buildów z krotnością najszybszego, flashem, testami i oznaczeniem frontu Pareto
  (żaden inny build nie jest jednocześnie szybszy i mniejszy). Gdy buildy mają różne rdzenie, ranking porównuje czas,
  nie cykle. Kliknięcie wiersza wybiera build do analizy.
- **Skrót wybranego buildu**: podział cykli (wykonanie i przestoje) i rodzaje instrukcji.

## Zakładka Analiza

Jeden build (wybór w prawym górnym rogu, domyślnie najszybszy) i jeden benchmark w głąb.

![Analiza](img/analiza.png)

- **Gdzie idą cykle**: wykonanie instrukcji i przestoje potoku według przyczyny, przy każdej przyczynie porada.
- **Rodzaje instrukcji**: cykle wykonania (bez przestojów) według rodzaju: ALU, mnożenie i dzielenie, odczyty,
  zapisy, skoki, FPU (obliczenia oraz pamięć i przesłania), Helium. Na M7 suma bywa większa niż czas (dual-issue).
  Pod tabelą udział programowej arytmetyki float/double (`__aeabi_*`), jeśli jest.
- **Najdroższe funkcje** z kategorią jak w zakładce ELF i czas według kategorii (Twój kod, CMSIS-DSP, biblioteki,
  harness). Po LTO kod benchmarku bywa wstawiony do `main` z harnessu; Potok pokazuje go z liniami Twojego pliku.
- **Pętle** w najdroższych funkcjach (skoki wstecz): liczba instrukcji, iteracji (wykonania skoku zamykającego
  pętlę), cykle na obieg i udział w czasie.
- **Wyrównanie celów skoków**: skok do 32-bitowej instrukcji leżącej pod adresem 4n+2 trwa o cykl dłużej (TRM M4,
  sprawdzone na NUCLEO-G474RE). Tabela pokazuje każde takie miejsce w pomiarze (początek pętli, wejście do funkcji,
  powrót z wywołania, inny cel skoku), liczbę wykonań i koszt. „Sprawdź eksperymentem” przelicza program z modelem bez
  tej kary; zysk równa się sumie z tabeli. Jak poprawić: GCC `-falign-loops=4` (działa przy `-O1`…`-O3`; przy `-Os`
  i `-Oz` GCC tę opcję pomija), clang wyrównuje początki pętli sam (poza `-Oz`).
- **Poza modelem: instrukcje pamięci i FPU pod 4n+2** (M4, M33): na płytce ciągi 32-bitowych odczytów, zapisów
  i VMUL (LDR.W, STR.W, VLDR, VSTR) leżące pod adresem 4n+2 trwały dłużej niż pod 4n. Panel liczy wykonania takich
  instrukcji i podaje górną granicę, o ile płytka może być wolniejsza: do 0,3 cyklu na wykonanie (w kernelach
  zmierzonych na płytce od 0 do 0,26). Tabela pętli pokazuje, ile takich instrukcji na obieg leży pod 4n+2 teraz
  i ile zostałoby po przesunięciu pętli o 2 bajty. Przy flashu bez ART granicy nie ma (płytka nie pokazała tam kary).
- **Co jeśli: zegar i pamięć flash**: przycisk przelicza ten sam program przy 16, 34, 68, 102, 136 i 170 MHz
  z wait-states STM32G4 (RM0440, zakres 1 w trybie boost: 0 WS do 34 MHz, potem +1 co 34 MHz) i akceleratorem ART,
  przy 170 MHz także bez ART i z kodem w pamięci bez opóźnień (jak CCM SRAM; kod w SRAM1 jest na płytce wolniejszy,
  bo idzie magistralą S). Flash liczy model pamięci STM32G4 (jak preset w Ustawieniach). Tabela:
  cykle, czas, przestoje pobierania. Model buildu się nie zmienia.
- **Zmienność i budżet czasu**: przy kilku pomiarach (Co mierzymy → Zaawansowane) min, średnia, max, pierwszy
  (zimny) pomiar i czas każdego pomiaru. Kalkulator budżetu: przy podanej liczbie wywołań na sekundę obciążenie CPU
  (także w najgorszym przypadku) i największa liczba wywołań, na jaką starczy czasu.
- **Pewność modelu**: co dla rdzenia buildu sprawdzono na płytce, a co pochodzi z TRM, innych dokumentów Arm, modelu
  potoku GCC albo założeń (liczba parametrów według źródła; szczegóły w Ustawieniach).

## Zakładka Porównanie

- **Czas kontra rozmiar flash**: każdy punkt to build; linia łączy front Pareto. Etykiety nie nachodzą na siebie ani
  na punkty; punkt, dla którego zabrakło miejsca, ma przerywaną obwódkę, a nazwę pokazuje podpowiedź.
- **Wszystkie buildy**: tabela zaraz pod wykresami, z przejściem do Potoku, ELF, różnic i logu każdego buildu.
  Niżej szczegóły: rozmiar programu, przestoje, tryby potoku i porównanie rdzeni.
- **Cykle benchmarku**: ranking z kreską bazowego buildu (wybór w prawym górnym rogu).
- **Tryby potoku**: bez potoku, potok zimny, rozgrzany i ideał. Różnica „bez potoku” – „rozgrzany” to zysk z potoku,
  „rozgrzany” – „ideał” to zapas do odzyskania. Opis w lekcji „Bez potoku, zimny, rozgrzany, ideał”. Potok rozgrzany
  istnieje tylko przy powtórzeniach pomiaru („Powtórzenia” ≥ 2 w Co mierzymy → Zaawansowane); bez nich kolumny nie ma.
- **-flto**: gdy LTO zmienia czas o 30% lub więcej, nad wykresami pojawia się wyjaśnienie. Najczęściej LTO wstawia
  mierzoną funkcję do `main` z harnessu; gdy opcja „Ukryj wartości argumentów przed kompilatorem” (Co mierzymy →
  Zaawansowane) jest wyłączona, optymalizuje ją też pod stałe argumenty.
- **Porównanie rdzeni w µs** przy taktowaniu z Ustawień, rozmiary sekcji i funkcji (np. klony `.constprop` po LTO),
  przestoje według przyczyny i tabela wszystkich buildów z poleceniami kompilacji.
- **różnice** w wierszu tabeli buildów: otwiera w zakładce ELF porównanie tego buildu z bazowym (opis niżej, w części
  „Porównanie dwóch plików”).

## Zakładka Wyjścia

Każdy build i każdy wariant powinien liczyć to samo, więc aplikacja porównuje wyjścia zawsze, także bez testów.
Wyjścia to wartość zwracana i bufory „wyjście” mierzonej funkcji, `CL_OUTPUT_*` z własnego harnessu, tekst
wypisany przez `printf` (stdout) i pliki zapisane przez `fopen` + `fprintf`/`fwrite`.

- **Klasy różnic** względem buildu referencyjnego (wybór w prawym górnym rogu), przy kryterium danego wyjścia
  (pod nazwą wyjścia, ustawiane w „Co mierzymy” albo w podglądzie, bez ponownej kompilacji):
  - `=`: identyczne bity;
  - `≈`: różnica w tolerancji wyjścia. Dla float to zwykłe zaokrąglenia: VFMA zamiast VMUL + VADD, inna kolejność
    dodawania, soft-float zamiast FPU;
  - `≉`: float poza tolerancją: inny algorytm (np. `arm_sin_f32` z tablicy), `-ffast-math` albo błąd;
  - `≠`: inne liczby całkowite albo inny tekst. Liczby całkowite domyślnie muszą się zgadzać bit w bit, więc różnica
    oznacza zachowanie niezdefiniowane w C (przepełnienie `int`, przesunięcie poza zakres, odczyt poza tablicą,
    niezainicjalizowana zmienna) albo brak `volatile` przy zmiennej zmienianej przez przerwanie;
  - `✗`: brak wyjścia albo inna liczba elementów.
- **Kryteria**: „dokładnie”, bezwzględna `|Δ| ≤ v`, względna `|Δ| ≤ v × max|ref|` (największa różnica podzielona przez
  największą wartość bezwzględną wyjścia w referencji, więc elementy bliskie zera nie dają sztucznie wielkich błędów)
  albo `≤ v ULP` (kroki float, osobno dla każdego elementu). Werdykt, podpowiedź komórki i kolumna „błąd” w podglądzie
  liczą błąd w tej samej mierze co próg.
- **Oczekiwane wartości i funkcja referencyjna**: osobna tabela sprawdza w każdym buildzie wynik zestawu 1 z wartością
  wpisaną w „Co mierzymy” i wyniki każdego zestawu z funkcją referencyjną w C.
- **Warianty**: tabela pokazuje osobno zgodność konfiguracji jednego wariantu między sobą i wariantu względem
  referencji. Wyjścia wariantów z inną nazwą funkcji są dopasowywane po nazwie parametru, a potem po kolejności.
- **Podgląd**: kliknij komórkę macierzy. Dla tablic: wykres wartości (referencja przerywaną linią), wykres różnicy
  build − referencja i tabela różniących się elementów od największego błędu: numer elementu wyjścia (0 = pierwszy
  element bufora; to nie jest numer pomiaru ani zestawu), wartości, Δ i błąd w mierze kryterium (wiersze ponad progiem
  są wyróżnione); „Pobierz CSV” zapisuje wartości. Dla tekstu i plików:
  treść albo różnice linia po linii. Wiersze `CL_LOG` wybranego buildu są pod podglądem.
- **Tekst w wydrukach**: liczby całkowite muszą się zgadzać, liczby z kropką mogą różnić się o ostatnią wypisaną cyfrę
  albo o 16 ULP liczby float (przy wielu wypisanych cyfrach różnica zaokrągleń między buildami, np. VFMA zamiast
  VMUL + VADD, bywa większa niż ostatnia cyfra; `nan` i `-nan` to ten sam wynik, jak dwa NaN w wyjściach binarnych). Z GCC (newlib-nano) aplikacja sama dodaje
  `-u _printf_float`, gdy kod formatuje float. Koniec programu (powrót z `main` albo `exit()`) działa jak `exit()` w C:
  najpierw funkcje zarejestrowane przez `atexit` (od ostatniej), potem funkcje z `__attribute__((destructor))`, na
  końcu opróżnienie buforów: ostatnia linia bez `\n` i pliki bez `fclose` też trafiają do podglądu; program, który się
  nie kończy, musi wywołać `fflush`. Destruktory globalnych obiektów C++ newlib-nano rejestruje tylko w programie, który
  dołącza `exit()` albo `atexit()`; w innym programie po powrocie z `main` się nie wywołują (tak samo w firmware
  z tą biblioteką). Odczyt plików nie jest symulowany, a buildy demo (clang bez newlib) nie mają `printf`.
- **Długie wyjścia**: emulator zapisuje pierwsze 100 000 wartości jednego `CL_OUTPUT`; podgląd mówi, gdy wyjście było
  dłuższe.

Status wyjść widać też w Porównaniu (kafelek „Wyjścia między buildami” i ostrzeżenie nad wykresami), w zakładce
Testy i pod przyciskiem „Kompiluj i porównaj”.

## Zakładka Dokładność

Porównuje rozrzut błędów kilku implementacji tej samej funkcji, np. wersji q15, float i CMSIS-DSP, z dokładnym
wzorcem. Każda implementacja f1 liczy w emulatorze, tak jak w porównaniu czasu. Wzorzec f0 to funkcja w C, którą
piszesz sam: liczy to samo w typie `cl_real` (binary128, 113 bitów mantysy) na komputerze. Wzorzec może liczyć
inaczej niż implementacja, byle dawał dokładny wynik. Dla każdego elementu każdego wyjścia aplikacja liczy statystyki
błędu e = f1 − f0 ze wszystkich iteracji.

Zakładka potrzebuje helpera i kompilatora C dla komputera (gcc, clang albo cc; na Windows MinGW-w64). Ścieżkę można
podać w zmiennej `CORTEXLAB_HOST_CC`. Bez helpera zakładka mówi, czego brakuje.

1. **Wzorzec**. Pod edytorem widać prototyp, którego oczekuje aplikacja, np.
   `cl_real cl_ref_dot_f32(const cl_real *a, const cl_real *b, int n)`. „Wstaw szablon” wpisuje gotowy szkielet
   z komentarzem o wejściach. Pozostaje wpisać algorytm. Dane przychodzą jako wartości rzeczywiste: element Q15 to
   już liczba / 2¹⁵. `cl_ref.h` daje funkcje matematyczne w pełnej precyzji (`cl_sin`, `cl_cos`, `cl_atan2`,
   `cl_sqrt`, `cl_exp`, `cl_log`, `cl_pow`…) i stałe (`CL_PI`, `CL_E`, `CL_SQRT2`). Stałą ułamkową zapisz jako
   `CL_R(0.1)`, bo samo `0.1` ma tylko 53 bity. „Sprawdź kompilację” kompiluje wzorzec na komputerze. Wzorzec
   z innymi typami parametrów niż prototyp kończy się błędem kompilacji, a nie cichym rzutowaniem.
2. **Dane i formaty**. Dla każdego wejścia ustawiasz:
   - rodzaj danych: losowe albo stałe (stałe biorą wartości z „Co mierzymy”);
   - format stałoprzecinkowy (Q15, Q31…) dla typów całkowitych;
   - zakres losowania.
   Dla wyjść całkowitych ustawiasz format, w którym aplikacja zamienia wynik na liczbę rzeczywistą. Domyślnie bierze
   format z wejścia tego samego typu. Wzorzec może dostać te same liczby co implementacja (błąd samych obliczeń) albo
   wartości przed zaokrągleniem do formatu (błąd obliczeń i kwantyzacji wejść).
3. **Uruchom**. Zaznacz implementacje: każdy wariant w wybranych konfiguracjach kompilatora i rdzenia. Potem ustaw
   liczbę iteracji (do 10 mln) i kliknij „Policz rozrzut błędów”. Jedna iteracja to jedno wywołanie funkcji na nowych
   losowych danych. Dane iteracji zależą tylko od jej numeru, więc wynik jest powtarzalny. Emulator liczy w kilku
   wątkach przeglądarki. Każdy wątek wykonuje całe iteracje od początku do końca, a wiele iteracji liczy się
   jednocześnie. Wzorzec liczy się równolegle na wszystkich rdzeniach komputera. Pasek postępu pokazuje etapy
   (kompilacja, emulator, wzorzec) i szacowany czas do końca. „Przerwij” zatrzymuje obliczenia.

**Wyniki** dotyczą jednego wyjścia naraz (wybór nad tabelą):

- **Tabela**: średnia (stałe przesunięcie, np. z obcinania zamiast zaokrąglania), σ, RMS, największy błąd
  bezwzględny, zakres, SNR w dB (około 6 dB na bit) i liczba nieliczb (NaN, nieskończoność). Dla wyjść
  stałoprzecinkowych błąd można pokazać w LSB albo w wartości.
- **Rozkład błędu**: histogram każdej implementacji. „Wspólna skala” nakłada je na jedną oś. „Każda osobno” daje
  osobny wykres z własną osią na każdą implementację. Aplikacja wybiera ten tryb sama, gdy rozrzuty różnią się
  więcej niż 20 razy.
- **Błąd według elementu** (dla wyjść tablicowych): RMS, średnia albo maksimum w funkcji numeru elementu. Przy dużych
  różnicach oś przechodzi na skalę logarytmiczną.
- **Najgorszy przypadek**: numer iteracji z największym błędem. „Pokaż dane wejściowe” odtwarza tę iterację
  w emulatorze i pokazuje f1, f0 oraz wejścia. „Kopiuj dane jako C” daje gotowe tablice, np. do testu w `testy.c`.
- **Uwagi** pod nagłówkiem mówią, gdy wynik całkowity nie ma formatu, a dane są ułamkowe (ustaw format wyjścia,
  np. Q30 dla sumy iloczynów Q15), gdy błąd sięga połowy zakresu formatu (przepełnienie, np. akumulatora int32),
  gdy kilka implementacji daje identyczne błędy i gdy wyniki nie odpowiadają już bieżącemu kodowi, ustawieniom,
  liczbie iteracji albo rdzeniowi wariantu.
- **Pobierz CSV** zapisuje statystyki wszystkich implementacji i elementów.

Ustawienia zakładki zapisują się w projekcie. Wzorzec z zaimportowanego pliku projektu (nie Twój i nie z gotowego
przykładu) przed pierwszym sprawdzeniem albo uruchomieniem wymaga potwierdzenia, bo program wzorca działa na
komputerze, a nie w emulatorze.

Gotowy przykład: **„q31 i q15 kontra float: ten sam filtr FIR”** (lista przykładów w zakładce Kod). Ma trzy warianty
tego samego filtru z 8 współczynnikami i od razu wpisany wzorzec, więc wystarczy kliknąć „Policz rozrzut błędów”.
Wariant q15 ma błąd rzędu 10⁻⁵ i ujemną średnią z obcinania wyniku, a q31 i float są o kilka rzędów dokładniejsze.
W zakładce Porównanie ten sam przykład pokazuje drugą stronę: na Cortex-M0 bez FPU wersje stałoprzecinkowe są
szybsze (q15 od 3 do 3,7 razy), a na Cortex-M7 z FPU najszybszy jest float: z clangiem i z GCC przy `-O3 -flto`.
GCC przy `-O2` zamienia przesuwanie linii opóźniającej na wywołanie `memmove`, które zajmuje większość czasu, więc
tam wygrywa q15 (najkrótsza linia).

## Zakładka Potok

Widok jednego pomiaru, od góry: co analizuję → liczby pomiaru i wybranego kodu → diagram potoku z kodem C →
deasemblacja z kosztem → profil i przyczyny przestojów.

- **Co analizuję**: domyślnie cały pomiar (mierzone wywołanie albo, gdy LTO wstawiło funkcję do harnessu, całe okno
  pomiaru). Z listy można wybrać dowolną funkcję wykonaną w pomiarze (Twoją, z CMSIS-DSP, bibliotek, startupu)
  i jej n-te wywołanie (‹ › albo numer): ślad zaczyna się na pierwszej instrukcji funkcji i kończy na jej powrocie.
  Przy LTO lista ma też grupę „Kod wstawiony”: instrukcje, które DWARF przypisuje liniom funkcji z Twojego pliku
  (np. „fir — wstawiona (fir.c:7–14)”) albo plikowi CMSIS-DSP, choć leżą w innej funkcji. Ślad biegnie wtedy od
  n-tego wejścia w te instrukcje do końca okna pomiaru, a pozostałe instrukcje są wyszarzone. Zdanie pod listą mówi,
  co dokładnie jest analizowane.
- **Liczby**: cykle, instrukcje, przestoje i zakres pomiaru („wywołanie” z narzutem wywołania albo „całe okno”),
  dla wielu pomiarów min/średnia/maks. albo zimny → rozgrzany; dla wybranej funkcji koszt tego wywołania
  i koszt w całym pomiarze. Gdy wybrany kod obejmuje prawie cały pomiar (różnica do 2%, np. funkcja wstawiona przez
  LTO), oba rzędy liczb łączą się w jeden z dopiskiem „= kod wstawiony …”.
- **Diagram**: etapy F/D/E, kolor przestoju oznacza przyczynę (dane z pamięci, wynik mnożenia, FPU zajęte, skok…),
  na M7 i M55 symbol ∥ oznacza instrukcję wydaną w parze. Kolumna „kod C” pokazuje plik:linię i tekst linii przy
  każdej zmianie linii (źródła CMSIS-DSP czyta helper; w trybie demo bez helpera użyte linie CMSIS-DSP i runtime
  są w danych demo, dla innych plików widać plik:linię i nazwę funkcji). Wiersze „h”
  (wyszarzone) to ramka harnessu w oknie pomiaru: przygotowanie argumentów, BL i zapis wyniku, poza wynikiem.
  **Oś czasu** „dopasowana do szerokości” dobiera szerokość cyklu tak, żeby strona 48 wierszy zmieściła się bez
  przewijania w poziomie (przy wąskich komórkach bez liter F/D/E, kolor i opis po najechaniu zostają);
  „szczegółowa” to stałe 22 px na cykl.
  Środkowe iteracje pętli (od 5 iteracji) są zwinięte w jeden wiersz z liczbą iteracji, instrukcji i cyklami na
  iterację (min/średnio/maks.), a wywołania funkcji bibliotecznych (np. programowy float, memset) w jeden wiersz
  z ich kosztem; „rozwiń” pokazuje instrukcje. Przyciski: ‹ › strony, ◂ pętla ▸, następne wywołanie, najdroższe
  miejsce (instrukcja z największą sumą przestojów). Ślad liczony jest na żądanie, do 200 000 wierszy na fragment;
  dłuższy zakres ma przyciski „następny/poprzedni fragment”. Obliczenie idzie w tle (Web Worker), więc dalekie
  wywołanie (miliony instrukcji do przeliczenia) nie blokuje strony (także w wersji jednoplikowej); tylko w `ui/index.html` otwartym
  z file:// liczy się w oknie, bo przeglądarka nie uruchamia tam wątków z plików.
- **Deasemblacja i koszt**: instrukcje wybranej funkcji z liczbą wykonań, cyklami i przestojami w zakresie pomiaru
  (albo w tym śladzie, albo w całym programie), z liniami źródła. Dwuklik na wierszu przewija diagram do pierwszego
  wykonania tej instrukcji (gdy go nie ma we wczytanym fragmencie, ślad jest liczony od tego adresu). Kliknięcie
  wiersza diagramu zaznacza instrukcję w tabeli.
- Po najechaniu na instrukcję pojawia się jej opis z zakładki Instrukcje. Opis rozróżnia skalarne FPU od Helium
  po argumentach: `vadd.f32 s0, s1, s2` to FPU, `vadd.f32 q0, q1, q2` to wektor.

Pliki CMSIS-DSP są kompilowane z `-g`, więc ich instrukcje mają linie C także po LTO (kod nie zmienia się od `-g`).

## Zakładka Przerwania

Symulowane źródła przerwań dla funkcji `*_IRQHandler` i `SysTick_Handler` z Twojego kodu: częstotliwość albo okres,
priorytet (0 = najwyższy), liczba zgłoszeń i jitter. Numery IRQ odpowiadają STM32F4 (np. TIM2 = 28, ADC = 18).

Wyniki: opóźnienie obsługi (min, średnie, maks.), czas procedury (średnia z zakończonych wywołań), narzut wejścia
i wyjścia, tail-chaining,
wywłaszczenia, zgubione zgłoszenia, obciążenie CPU, wpływ na benchmark (z przerwaniami i bez) oraz oś czasu.
Gdy procedura obsługi trwa dłużej niż odstęp między przerwaniami, każdy powrót zastaje kolejne zgłoszenie
(tail-chaining), część zgłoszeń przepada, a program główny nie dostaje ani jednego cyklu. Emulator rozpoznaje to po
20 000 kolejnych tail-chainach przerwań ze źródeł okresowych bez limitu liczby i kończy przebieg (zamiast liczyć do
limitu 40 mln instrukcji). Taki build ma żółty panel „Przeciążenie przerwaniami” z czasem procedury i okresem źródła
(np. przykład „Przerwania” na M0: `TIM2_IRQHandler` trwa 469 cykli w buildzie demo z clangiem i 839 z GCC 14.3,
a przerwanie przychodzi co 240 cykli przy 48 MHz i 200 kHz);
w zakładce Przerwania lista przeciążonych buildów prowadzi do ich wyników. Limit instrukcji przy lekkich przerwaniach
to zwykły komunikat o limicie, nie przeciążenie.

Makra harnessu: `CL_IRQ_ENABLE(n)`, `CL_IRQ_DISABLE(n)`, `CL_IRQ_PEND(n)`, `CL_IRQ_PRIO(n, p)`.

## Zakładka Testy

Macierz sprawdzenie × konfiguracja w trzech częściach: testy `TEST(…)` z testy.c (jeśli są), każde wyjście mierzonej
funkcji w każdym zestawie danych względem buildu referencyjnego (z kryterium pod nazwą; kliknięcie otwiera podgląd
wartości w zakładce Wyjścia) oraz oczekiwane wartości i funkcja referencyjna w C. Wiersz „wszystkie wyjścia” to
podsumowanie buildu. Testy są dodatkiem: zgodność wyników CortexLab sprawdza zawsze. Kliknięcie komórki testu
otwiera pod tabelą panel ze sprawdzeniami `EXPECT_*` tego testu w wybranym buildzie.

Tabela „Pomiar czasu w każdym buildzie” mówi, skąd jest liczba cykli: jeden pomiar, powtórzenia (pierwszy zimny,
wynik to najszybszy rozgrzany) albo pomiary z różną liczbą instrukcji (np. „Mierz czas każdego zestawu” albo własna
pętla w harnessie: wynik to mediana, obok min, średnia i max).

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
FFT, szybki sinus, q15, statystyka, macierze, PID z transformacjami Clarke i Parka) oraz katalog ponad 600 funkcji
z opisem parametrów. Kod z `#include "arm_math.h"` jest budowany razem z potrzebnymi plikami biblioteki. Spis treści
u góry prowadzi do sekcji; przewodnik jest rozwinięty, katalog zwinięty (rozwija się sam przy wyszukiwaniu) i pokazuje
wyniki po 40 („Pokaż kolejne”).

## Zakładka Firmware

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
**ELF** w tabeli: wtedy analiza ma źródła wariantu i profil z emulatora. Lista buildów z porównania obejmuje każdy
build, który się skompilował, także bez pomiaru (0 cykli, przeciążenie przerwaniami). Duży plik (dziesiątki tysięcy
funkcji) jest analizowany w tle z paskiem postępu; strona w tym czasie działa normalnie.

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
statyczny jednego wywołania każdej funkcji: koszt każdego bloku kodu z modelu potoku razy liczba jego wykonań.
Liczbę iteracji pętli szacunek odczytuje z kodu (licznik, granica, krok, także po rozwinięciu i w pętlach Helium):
stała granica daje dokładną liczbę („8 iteracji z kodu”), granica z argumentu albo z pamięci przyjmuje wybrany
**rozmiar danych N** („256 iteracji dla rozmiaru 256”). Granica w polu struktury, którą wypełnia funkcja `_init`
(instancje CMSIS-DSP: `arm_mat_init_f32`, `arm_fir_init_f32`), pochodzi z wywołania tej funkcji, a zmienna globalna,
do której pisze tylko kod startowy, ma swoją wartość początkową. Pętla zależna od danych (koniec napisu,
wyszukiwanie, `while` na wartości z pamięci) jest liczona **raz** i oznaczona „zależne od danych, w szacunku 1”
(z górną granicą z licznika, jeśli jest). Trzecia zagnieżdżona pętla, której liczba iteracji też wynika z N, liczy
się raz z oznaczeniem „górna granica” (N³ przebiegów byłoby nierealne). Rzadkie ścieżki — wywołanie `abort` czy
`Error_Handler`, redukcja dużego argumentu w `sinf` (`__kernel_rem_pio2f`) — mają małą wagę i nie przyjmują N.
Wartość „z wołanymi” dodaje koszt wywoływanych funkcji (np. programowego float `__aeabi_fmul`, bez znanych
argumentów liczonego dla zwykłych liczb, nie dla zera czy NaN), a wywołanie ze stałymi argumentami
(`fill(buf, 40)`) liczy się dla tych argumentów. Funkcja rekurencyjna ma oznaczenie
„rekurencja”: przy znanych argumentach (`fib(12)`) wywołania są śledzone do końca (najwyżej 64 poziomy), w innym
wypadku wywołanie rekurencyjne liczy się raz. Wywołania przez wskaźnik nie są liczone; podpowiedź przy funkcji to
mówi. Szacunek nie wie, jak często funkcja jest wywoływana, dlatego rankingi cykli pokazują wtedy domyślnie tylko
Twój kod. Typowy błąd dla pętli z licznikiem to kilka procent; większy jest, gdy kod rozgałęzia się zależnie od
danych albo funkcja ma jedno z oznaczeń powyżej.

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

**Porównanie dwóch plików.** Gdy w zakładce są co najmniej dwa ELF-y, panel „Porównaj dwa pliki” pozwala wybrać
plik A (przed) i B (po), a przycisk **Co się zmieniło?** zamienia analizę jednego pliku na porównanie. Ten sam widok
otwiera przycisk **różnice** w tabeli zakładki Porównanie: A to bazowy build, B to build z wiersza. Typowe pary:
`-O2` i `-O2 -funroll-loops`, `-O2` i `-O3`, build z LTO i bez, GCC i clang, Debug i Release.

- **Najważniejsze zmiany**: podsumowanie zdaniami, od największego wpływu, np. „Pętla w dot (kod.c:5) rozwinięta ×8:
  1024 → 128 iteracji, skoki −88%, funkcja +206 B, cykle pętli −49%”, „Funkcja helper wstawiona w process”, „Nowe
  wywołania `__aeabi_fmul` z dot_f32”, „Więcej dostępów do stosu w fir()”. Zmiana dotycząca funkcji ma przycisk
  „kod obok siebie”.
- **Rozmiar** (sekcje, flash, RAM, kod z Twoich plików) i **kategorie kodu**.
- **Funkcje**: nowe, usunięte, zmienione (bajty, instrukcje, cykle, wykonania). Usunięta funkcja jest opisana jako
  wstawiona (inline) w konkretne funkcje, gdy jej linie C pojawiają się w B w innej funkcji; klony `.constprop`,
  `.isra`, `.part` i `.cold` są opisane jako klony.
- **Pętle**: ta sama pętla to pętla z tych samych linii C, także po wstawieniu funkcji w inną. Rodzaj zmiany:
  rozwinięcie ×k (z liczby iteracji i z ilości pracy na iterację), cofnięte rozwinięcie, wektoryzacja Helium,
  rozdzielenie na wersje (loop unswitching), pętla rozwinięta całkowicie albo zastąpiona wywołaniem biblioteki, inna
  liczba iteracji, inny koszt iteracji. Cykle na iterację są liczone na iterację pętli pierwotnej.
- **Rodzaje instrukcji** (odczyty i zapisy, stos, skoki, wywołania, mnożenie, dzielenie, FPU, DSP, MVE) w Twoim kodzie
  albo w całym programie, **przestoje potoku** według przyczyny i **wywołania bibliotek** z Twojego kodu.
- **Funkcja obok siebie**: A i B wyrównane po liniach C (tryby C, C + asm, asm). Dla funkcji wstawionej w B pokazuje
  instrukcje z jej linii w funkcjach, w które trafiła.
- Opcje kompilacji: różnice opcji zapisanych przez GCC w informacjach debug (clang ich nie zapisuje).

**Pomiar czy szacunek.** Cykle, iteracje i wykonania są zmierzone tylko wtedy, gdy oba pliki mają profil z emulatora
(build z Porównania albo ELF z harnessem po „profiluj”). Gdy profil ma jeden plik albo żaden, wszystkie cykle są
szacunkiem statycznym obu plików (jedno wywołanie każdej funkcji, iteracje z kodu albo z rozmiaru N); rozwinięcie
jest wtedy rozpoznawane z samego kodu. Gdy oba pliki mają ten sam benchmark (`CL_BENCH_BEGIN`…`CL_BENCH_END`),
porównanie liczy cykle, iteracje i wykonania **w pomiarze benchmarku**, tak jak tabela Porównania; opis nad wynikami
mówi, który pomiar.
Bez wspólnego benchmarku profil obejmuje cały przebieg (testy, rozgrzewka i benchmarki), a iteracje pętli w funkcji
wstawionej liczą się ze wszystkich wywołań. Przy szacunku nagłówek funkcji w widoku obok siebie ma te same
oznaczenia co zakładka ELF („rekurencja”, „zależne od danych”, „górna granica”): tam różnica cykli jest mniej pewna.

**Kiedy porównanie jest niemiarodajne.** Nad wynikami pojawia się ostrzeżenie, gdy:

- pliki są na różne rdzenie (różnice w cyklach wynikają wtedy głównie z rdzenia; na Cortex-M0 inny jest też zestaw
  instrukcji);
- pliki pochodzą z różnych przebiegów, więc nie wiadomo, czy dostały te same dane wejściowe;
- pętla wykonała się inną liczbę razy, choć nie jest rozwinięta (inne dane, inny warunek albo inny kod);
- kod źródłowy A i B jest różny (np. warianty A i B z zakładki Kod): wtedy pętle w zmienionych plikach są dopasowane
  po kolejności, a nie po liniach C;
- brakuje informacji o liniach (build bez `-g`), kompilatory są różne albo różni się ABI liczb zmiennoprzecinkowych.

## Zakładki Instrukcje i Nauka

**Instrukcje**: opis instrukcji Thumb/Thumb-2, DSP, FPU i FPv5 prostym językiem, z odpowiednikiem w C, przykładem,
flagami, dostępnością na rdzeniach i orientacyjnymi czasami, także instrukcje Armv8.1-M i Helium. Czasy M0, M0+, M3
i M4 pochodzą z TRM (M4 także z pomiarów na NUCLEO-G474RE; gdzie płytka i TRM się różnią, opis podaje oba), M55
z Software Optimization Guide Arm (instrukcje systemowe, których ten dokument nie opisuje, mają dopisek „założenie”).
Dla M7 ARM nie publikuje tabeli: czasy pochodzą z niezależnych pomiarów i modelu
potoku GCC, a szacunki są oznaczone. Dla M33 ARM też nie publikuje czasów i model przyjmuje wartości M4, więc wiersz
M33 jest tylko przy instrukcjach, których M4 nie ma.

**Nauka**: część wspólna (potok, odczyty z pamięci, skoki, tryby potoku, opcje kompilatora, przerwania, liczby Q15,
pomiar na płytce) i lekcje dla konkretnych rdzeni (M0/M0+, M3, M4, M7, M33, M55). Każdy widżet pokazuje asembler z kosztem
każdej linii, odpowiednik linii w C, wersję w C i wyjaśnienie „Dlaczego tyle?”. Fragmenty z instrukcjami Thumb-2 są
oznaczone jako niedostępne na M0/M0+.

## Zakładka Ustawienia

Kompilatory, parametry modeli rdzeni (z oznaczeniem źródła każdej wartości domyślnej, w grupach: zegar, skoki,
pamięć i magistrala, mnożenie/dzielenie/ALU, FPU, Helium, przerwania) i model pamięci: idealna, flash
z wait-state'ami i akceleratorem ART, cache I/D (M7, M55) albo TCM. Zmiana modelu przelicza wyniki bez ponownej
kompilacji. Opis modeli: [timing-model.md](timing-model.md).

Dla Cortex-M4 przycisk **STM32G4 (NUCLEO-G474RE)** ustawia model pamięci dopasowany do pomiarów na tej płytce:
flash czytany po 64 bity, ART z I-cache 1 KB i D-cache 256 B, bufor pobrań rdzenia (3 słowa), kod w SRAM1 przez
magistralę S i cykl za zmianę pamięci na matrycy magistral; wait-state'y według zegara modelu. Rozwijana sekcja
„Zaawansowane” pokazuje te parametry z zakresem, wartością STM32G4 i źródłem (RM0440 albo pomiar). Bufor pobrań 0
wyłącza model jednostki pobierania (prostszy model linii 128-bit, jak przed wersją 3.0).
