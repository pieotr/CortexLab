# Historia zmian

Format według [Keep a Changelog](https://keepachangelog.com/pl/1.1.0/), numeracja według
[Semantic Versioning](https://semver.org/lang/pl/).

## [2.3.1] - 2026-12-09

Emulator zgodny z dokumentacją Arm także w przypadkach brzegowych (sprawdzony różnicowo z QEMU), szybszy
o połowę, z opisem każdej instrukcji, którą pokazuje deasemblacja.

### Dodane

- Instrukcje Armv8-M LDA/STL/LDAEX/STLEX (także wersje B i H) oraz LDREXB/LDREXH/STREXB/STREXH.
- Opis instrukcji: 12 nowych wpisów (Helium: arytmetyka całkowita, nasycanie, przesunięcia, zawężanie, logika,
  max/min, przenoszenie danych, VIDUP, liczby zespolone; LDA/STL, BF, CLRM). Podpowiedź rozpoznaje każdy mnemonik
  z deasemblacji (bloki IT i VPT z dowolną maską, sufiksy predykacji t/e, warianty B/H/T…) i odróżnia skalarne FPU
  od Helium po argumentach (`vadd.f32 s0, …` i `vadd.f32 q0, …`).
- Testy: przypadki brzegowe FPU, wyrównania i monitora wyłączności z wartościami sprawdzonymi w QEMU
  (`tests/js/fpu.test.js`), pokrycie opisów instrukcji, składanie przykładów z opisu dla deklarowanego poziomu ISA.

### Zmienione

- Emulator ok. dwa razy szybszy (stronicowana pamięć podręczna dekodera, stałe kształty obiektów instrukcji,
  liczniki modelu czasowego w tablicach): długi przebieg na M0 7,4 → 11 mln instrukcji/s, zestaw testów JS
  35 → 21 s.

### Poprawione

- VFMA/VFMS/VFNMA/VFNMS na double liczyły jak osobne mnożenie i dodawanie; teraz z jednym zaokrągleniem, a na float
  bez błędu podwójnego zaokrąglenia. VMLA/VMLS zostają z dwoma zaokrągleniami, jak w sprzęcie.
- NaN jak w sprzęcie: sygnalizujący NaN ma pierwszeństwo i jest wyciszany, ładunek zostaje, ∞ − ∞ i 0 × ∞ dają
  domyślny NaN; także w FP16, VCVT, VMAXNM/VMINNM i VRINT. VABS/VNEG zmieniają tylko bit znaku.
- VRINT zachowuje znak zera (−0,4 → −0). VCVT między double a liczbą stałoprzecinkową (wcześniej tylko float).
- Wyrównanie: LDM/STM, LDRD/STRD, LDREX/STREX, LDA/STL, VLDR/VSTR/VLDM/VSTM i dostępy Helium pod niewyrównany
  adres zatrzymują program z komunikatem (UsageFault) na każdym rdzeniu, nie tylko na M0.
- STREX zapisywał zawsze. Teraz zapisuje tylko po LDREX z tego samego adresu, a CLREX, wejście do przerwania
  i powrót z niego kasują zaznaczenie, więc pętla atomowa przerwana przez ISR powtarza próbę.
- UBFX/SBFX z lsb + width > 32 (UNPREDICTABLE) zatrzymują program zamiast zwracać przypadkowy wynik.
- Helium: zapis wektora adresów po VLDRD/VSTRD z zapisem bazy zerował górne słowo elementu.
- Opis instrukcji: przykłady wpisów oznaczonych „ARMv6-M (wszystkie)” używały form Thumb-2, których M0 nie ma
  (`and r0, r0, #0xFF`, post-inkrementacja, `msr basepri`); formy dostępne od M3 są oznaczone. Przykład LDREX
  skakał wstecz przez CBNZ, co jest niemożliwe. ASRL/LSLL należą do MVE.
- Podpowiedź z opisem instrukcji nie pojawiała się w mapie cieplnej (Potok, ELF).
- Serwer: na Windows druga kopia CortexLab mogła zająć port działającej (`SO_REUSEADDR`); nazwy `.` i `..` jako
  nazwa wariantu albo pliku wychodziły z katalogu zadania; niezamknięty cudzysłów w dodatkowych flagach daje
  czytelny błąd; automatyczne stuby projektu pomijają symbole, które nie są identyfikatorami C.

## [2.3.0] - 2026-12-09

Cortex-M55 z Helium, automatyczne porównanie wyjść wszystkich buildów bez pisania testów i projekty zapamiętywane
w przeglądarce.

### Dodane

- Cortex-M55 (Armv8.1-M, np. STM32N6): emulacja Helium/MVE (predykacja VPT i bajtowa, pętle `DLSTP`/`LETP`,
  gather/scatter, float16 i float32 z FTZ, redukcje z zaokrąglaniem jak w sprzęcie), pętle `WLS`/`DLS`/`LE`,
  instrukcje skalarne v8.1-M (`CSEL`, `ASRL`, `LSLL`…), FP16 i FPU z podwójną precyzją. Model czasowy według
  Software Optimization Guide: pary instrukcji 16-bitowych, nakładanie taktów Helium, koszt pętli LE. Konfiguracje,
  presety, lekcje (Helium, pętle sprzętowe, pary 16-bit), opis instrukcji i parametry modelu w Ustawieniach.
  Kod firmware sprawdzany bit w bit z referencją na PC (nowy zestaw `t_mve`, GCC i clang).
- Zakładka Wyjścia: wyniki każdego buildu i wariantu są porównywane z referencją zawsze, także bez testów. Liczby
  całkowite muszą być identyczne; float może różnić się o zaokrąglenia (domyślnie do 16 ULP skali wyjścia, VFMA
  zamiast VMUL + VADD, kolejność dodawania, soft-float). Macierz wyjście × build, zgodność konfiguracji w obrębie
  wariantu i wariantów względem referencji, opis możliwych przyczyn różnic, podgląd wartości z wykresem wartości
  i różnicy, tabela różniących się elementów i eksport CSV.
- Tekst z `printf` i pliki zapisane przez `fopen`/`fprintf` są przechwytywane w emulatorze, pokazywane w podglądzie
  i porównywane między buildami (liczby całkowite dokładnie, wypisane float z dokładnością do ostatniej cyfry).
  Z GCC aplikacja dodaje `-u _printf_float`, gdy kod formatuje float.
- Projekty: zapis automatyczny w przeglądarce, wiele projektów, osobny projekt w każdej karcie, ostrzeżenie, gdy ten
  sam projekt zmieni się w innej karcie, kopia, eksport i import do pliku `.json`. Dotychczasowy zapisany stan staje
  się pierwszym projektem.
- Import plików `.c`/`.h`/`.cpp`/`.hpp`: przycisk, cały folder albo przeciągnięcie na edytor, do wszystkich wariantów
  albo do jednego; mierzona funkcja zgadywana z importowanego kodu.
- Opcja „argumenty nieznane kompilatorowi” w zakładce Kod: harness przekazuje argumenty przez zmienne `volatile`, więc
  `-flto` nie optymalizuje funkcji pod stałe z harnessu. Porównanie wyjaśnia duże różnice czasu z `-flto`.
- Zakładka ELF: kategoria pliku działa jako filtr, wyraźne ostrzeżenie o braku informacji o liniach (ELF bez `-g`)
  w widoku C, przyciski „pokaż wszystkie” w rankingach i rozpoznawanie rdzenia z atrybutów ELF (`Tag_CPU_name`,
  architektura, FPU, MVE) z informacją, gdy rdzeń nie ma jeszcze dokładnego modelu i użyto najbliższego.

### Zmienione

- Wybór przykładu (także z lekcji i zakładki CMSIS-DSP) nie kasuje zmienionego kodu: aplikacja proponuje otwarcie
  przykładu jako nowego projektu.
- Zakładka Testy bez żadnego testu mówi, że porównywane są tylko wyjścia (wcześniej: „Wszystkie testy przechodzą”).
  Wiersz „wyjścia” korzysta z tych samych klas co zakładka Wyjścia i otwiera podgląd wartości.
- Dane demo przebudowane clangiem 23.1.5 z buildami M55.

### Poprawione

- Przykład FIR CMSIS-DSP: bufor stanu filtra z zapasem wymaganym przez wersję Helium funkcji `arm_fir_f32`.

## [2.2.0] - 2026-12-08

Nowa zakładka ELF: analiza gotowego programu z podziałem na Twój kod i biblioteki, kodem C i sugestiami.

### Dodane

- Kategorie funkcji: Twój kod, HAL/CMSIS/startup, RTOS i middleware, CMSIS-DSP, biblioteki C i kompilatora, harness
  CortexLab. Rozpoznawane po ścieżce źródła z informacji debug, a bez niej po nazwie, pliku obiektowym (`STT_FILE`)
  i sąsiedztwie w pamięci. Kategorię pliku można zmienić ręcznie.
- Pasek składu kodu (rozmiar i cykle według kategorii), ranking największych funkcji i funkcji o największej liczbie
  cykli, gorące linie C i pętle.
- Widok funkcji w C z bajtami i cyklami każdej linii, tryb C + asm i sam asembler; kod wstawiony z innych plików
  zebrany osobno. Źródła z upuszczonych plików, z wybranego folderu albo doczytane przez helper z dysku.
- Cykle z emulatora dla buildów z Porównania (nowy przycisk „ELF” w tabeli) i dla ELF-ów z harnessem („profiluj”);
  dla pozostałych szacunek statyczny z modelu potoku: bloki podstawowe, pętle naturalne z dominatorów, wybrana liczba
  iteracji.
- Sugestie z analizy kodu maszynowego: programowy double i float w pętli, dzielenie w pętli (także programowe na M0),
  wywołanie małej funkcji w pętli, łańcuch zależności FPU, czekanie na dane, krótka pętla do rozwinięcia, mnożenie
  16-bitowe bez `SMLAD`, przetwarzanie bajt po bajcie, zmienne na stosie, `if` w pętli, pliki zbudowane z `-O0`
  (z opcji zapisanych przez GCC w `DW_AT_producer`), printf z float, biblioteka double, zainicjalizowane tablice
  w RAM bez `const`, duży udział HAL. Z profilem wpływ wynika z udziału w cyklach (pętla razem z wywoływanymi
  funkcjami).
- Parser ELF czyta jednostki kompilacji z `.debug_info` (DWARF 2–5, także `strx` clanga) i plik źródłowy symboli
  lokalnych z `STT_FILE`.

### Zmienione

- Dotychczasowa analiza statyczna pętli w zakładce ELF jest częścią widoku funkcji; tabela różnic rozmiaru między
  plikami pokazuje kategorię funkcji.

### Dokumentacja

- Przewodnik: opis zakładki ELF i reguł sugestii. Architektura: moduły `elfan.js` i `elfview.js`.

## [2.1.2] - 2026-12-08

Poprawki po pierwszych testach na Debianie (GCC ze STM32CubeIDE, GCC i clang z pakietów systemu).

### Poprawione

- Przycisk „log” na stronie „Wszystkie buildy się nie powiodły” nic nie robił (brak obsługi kliknięcia). Przyciski
  logu w całej aplikacji obsługuje teraz jeden wspólny mechanizm.
- Błędy kompilacji są widoczne od razu: pod przyciskiem „Kompiluj i porównaj” i na górze Porównania pojawiają się
  pierwsze komunikaty kompilatora lub linkera (ścieżki skrócone do nazw plików, jednakowe błędy wielu konfiguracji
  zgrupowane). Wcześniej przy częściowo udanym przebiegu porównanie pokazywało udane buildy, a błąd był tylko w wierszu
  tabeli. Powiadomienie mówi, ile buildów się nie udało; przerwana kompilacja zostawia komunikat nad poprzednimi
  wynikami.
- Okno logu pokazuje najpierw pierwsze błędy i niezdefiniowane symbole z podpowiedzią, polecenia są zwinięte.
- Autotest kompilatora używał kompilatora zaznaczonego przy otwarciu Ustawień, a nie aktualnie zaznaczonego. Przy błędzie
  pokazuje pełny log i polecenia.
- Wykrywanie kompilatorów sprawdza, czy da się nimi zbudować program testowy: GCC bez biblioteki C (`stdint.h: No
  such file or directory`), GCC z picolibc (nowe pakiety Debiana) albo bez `nano.specs` oraz clang bez `ld.lld` są
  pokazywane z opisem braku i nie są wybierane domyślnie.
- Zakładka Kod rozpoznaje więcej nazw parametrów rozmiaru (`n_len`, `x_len`, `numSamples`…) i liczby współczynników
  (`c_len`, `h_len`, `numCoeffs`…). Wcześniej dostawały wartość 1, więc pomiar obejmował pustą pętlę.
- Zakładka Testy: komórka `≈n` i tabela wyjść pokazują „ULP skali” (największa różnica w odstępach float32 przy
  największej wartości wyjścia) obok ULP najgorszego elementu. Sam ULP elementu przy wynikach bliskich zera dochodził do
  setek milionów (np. prążki FFT), choć różnica była pomijalna; notka nie twierdzi już, że duża wartość zawsze oznacza
  błąd.

### Dokumentacja

- Przewodnik: kompilatory z pakietów dystrybucji (newlib, picolibc, lld), panel błędów, rozpoznawanie parametrów,
  ULP skali.

## [2.1.1] - 2026-12-07

Poprawki CI; aplikacja i jej treść bez zmian.

### Poprawione

- Lint w CI: ESLint i Prettier są przypięte do wersji, którymi sformatowano kod (10.1.0 i 3.8.1). Wcześniej zakres
  `^3.8.1` instalował Prettier 3.9, który inaczej formatuje `ui/js/emu/thumb.js`. ruff w CI przypięty do 0.16.9.
- Workflowy używają akcji na Node 24 (`checkout@v6`, `setup-node@v6`, `setup-python@v6`, `upload-artifact@v7`,
  `configure-pages@v6`, `upload-pages-artifact@v5`, `deploy-pages@v5`, `action-gh-release@v3`); Node 20 nie jest już
  dostępny na runnerach GitHub.
- `pages.yml` pomija publikację, gdy GitHub Pages nie jest włączone, zamiast kończyć się błędem.
- `pages.yml` wysyła artefakt i publikuje go w osobnych jobach. `deploy-pages` uruchomione w tym samym jobie zaraz po
  `upload-pages-artifact` czasem nie widziało artefaktu (`No artifacts named "github-pages" were found`).

## [2.1.0] - 2026-12-07

Pełna weryfikacja treści z dokumentacją Arm, modelami GCC, pomiarami i kodem CMSIS-DSP oraz repozytorium gotowe
do publikacji.

### Poprawione (treść)

- Opóźnienie przerwania M33 to 12 cykli według Arm (wcześniej oznaczone jako szacunek).
- Lekcje: dzielenie przez stałą na M0/M0+ zwykle wywołuje `__aeabi_uidiv` (brak UMULL); skok na M7 przy trafionej
  predykcji to 1 cykl i może iść w parze; czasy M33 opisane jako założenie (Arm ich nie publikuje); CMSIS-DSP na M3
  wybiera ścieżki bez SIMD (nie `none.h`); pułapka niewyrównanego dostępu i struktur `packed` opisana dokładniej;
  przykład pomiaru używa `DCB->DEMCR` z CMSIS 6 i wspomina odblokowanie DWT na STM32F7.
- `-ffp-contract`: GCC domyślnie łączy `a*b+c` w VFMA, clang dla M4/M33 nie; `-Ofast` w GCC i clang 19+.
- VFMA na M4 zajmuje FPU 3 cykle, więc niezależne akumulatory nie przyspieszają VFMA; pomagają przy VMUL + VADD.
- Tabela kosztów soft-float bez nieudokumentowanych liczb; wyraźna informacja, że dane demo i buildy clangiem
  używają uproszczonego soft-float CortexLab zamiast libgcc.
- CMSIS-DSP: `ARM_DSP_CONFIG_TABLES` nie jest już obsługiwane; rozmiar tablic FFT zmierzony (ok. 79 KB bez LTO,
  ok. 2,5 KB z LTO albo z `arm_rfft_fast_init_256_f32`); sprawdzanie wymiarów macierzy tylko z
  `ARM_MATH_MATRIX_CHECK`; transformacja Clarke przyjmuje prądy dwóch faz.
- Opis instrukcji: czasy M7 według pomiarów albo oznaczone jako szacunek, czasy M33 jako założenie, poprawki
  dla UMULL/UMLAL, LDM/STM/PUSH/POP, DMB na M0+, VCVTA.

### Poprawione (model i emulator)

- M7: brak kary za adres z wyniku ALU (pomiary), +1 cykl dla odczytu użytego jako adres, przesunięcie wyniku
  poprzedniej instrukcji +1, UMULL/UMLAL latencja 2 i łańcuch przez akumulator 1/cykl, VFMA/VMLA w potoku
  (zajętość FPU 1 cykl, łańcuch przez akumulator 3), VMLA.F64 11 cykli.
- Akumulator VMLA/VFMA rozróżniany od mnożnych (zależność przez mnożną kosztuje pełną latencję).
- Lekcje: fragmenty z instrukcjami Thumb-2 są oznaczone jako niedostępne na M0/M0+ (wcześniej liczone mimo braku
  tych instrukcji), pula literałów nie jest już dekodowana jako kod, „najszybciej” porównuje tylko warianty tego
  samego rodzaju.
- Przeciążenie przerwaniami zgłaszane czytelnym komunikatem zamiast ogólnego limitu instrukcji.
- Sugestia „niezależne akumulatory” nie powiela deklaracji lokalnych w rozwiniętej pętli.
- Przykład FFT: prosta DFT z tablicą cos/sin (na M0 przekraczała limit emulatora).
- `CL_IRQ_PEND` używa NVIC_ISPR (STIR nie istnieje w ARMv6-M).
- GCC pobrany przyciskiem jest wykrywany (archiwum z katalogiem nadrzędnym).
- `Ofast` przekazywane do GCC jako `-Ofast`, do clanga jako `-O3 -ffast-math`.

### Dodane

- Źródło wartości domyślnej przy każdym parametrze modelu w Ustawieniach; dokument `docs/SOURCES.md`.
- Testy: model czasowy względem źródeł, treści lekcji, wszystkie buildy demo w emulatorze, dekoder kontra
  `llvm-objdump`, sugestie, helper (Python), regresja firmware dla GCC i clanga.
- Dokumentacja: przewodnik użytkownika, model czasowy, architektura, rozwój, bezpieczeństwo.
- GitHub Actions: CI, GitHub Pages z wersją jednoplikową, wydania.
- Interfejs działa w pełni offline (bez czcionek z sieci).

### Zmienione

- Helper podzielony na pakiet `cortexlab/` (uruchomienie: `python -m cortexlab`, `CortexLab.bat`, `cortexlab.sh`).
- Kod JavaScript sformatowany (Prettier) i sprawdzany ESLintem, Python ruffem.
- Testy przeniesione do `tests/`.
- Licencja Apache 2.0.

## [2.0.0] - 2026-12-06

- Rdzenie M0, M0+, M3, M4F, M33, M7 z modelami czasowymi i porównaniem między rdzeniami.
- CMSIS-DSP 1.18.0 w zestawie, przewodnik i katalog funkcji.
- Model NVIC: priorytety, wywłaszczanie, tail-chaining, leniwe odkładanie FPU, symulowane źródła przerwań.
- Tryby potoku, autooptymalizator, opis instrukcji, lekcje wspólne i dla rdzeni z odpowiednikami w C.
- Import projektów STM32CubeIDE i Makefile z CubeMX, pobieranie GCC na żądanie z weryfikacją SHA-256.

## [1.0.0]

- Porównanie konfiguracji kompilatora dla Cortex-M4 (czas, rozmiar), emulator z modelem potoku, testy jednostkowe,
  sugestie optymalizacji, lekcje o potoku i FPU, import projektów CMake.
