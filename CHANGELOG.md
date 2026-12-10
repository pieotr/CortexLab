# Historia zmian

Format według [Keep a Changelog](https://keepachangelog.com/pl/1.1.0/), numeracja według
[Semantic Versioning](https://semver.org/lang/pl/).

## [2.4.0] - 2026-12-10

Pomiar liczy tylko mierzoną funkcję, model cykli i dekoder są sprawdzone z dokumentacją Arm, pomiarami i QEMU,
testy konfigurują się same z typów funkcji, a Potok pokazuje dowolną funkcję (także CMSIS-DSP i kod wstawiony
przez LTO) z kodem C obok asemblera.

### Dodane

- Porównanie dwóch ELF-ów („Co się zmieniło?”, zakładka ELF i przycisk „różnice” w Porównaniu): podsumowanie od
  największego wpływu (rozwinięcie i wektoryzacja pętli, wstawienie funkcji, nowe wywołania programowego float,
  stos, rozmiar), różnice opcji kompilatora z DWARF, tabele funkcji, pętli, instrukcji i przestojów oraz widok
  funkcji obok siebie wyrównany po liniach C.
- Potok: wybór, co analizować — cały pomiar, dowolna funkcja wykonana w pomiarze (także CMSIS-DSP) z wyborem
  n-tego wywołania albo kod wstawiony przez LTO; ślad całego pomiaru bez limitu 4000 instrukcji; zwijanie
  powtarzających się iteracji pętli i wywołań bibliotek (cykle na iterację min/śr./maks.); kolumna „kod C”;
  nawigacja (pętla, wywołanie, najdroższe miejsce); dwuklik w tabeli kosztu przewija diagram do instrukcji.
- Konfigurator „Co mierzymy” od nowa: propozycja z typów funkcji (wejścia, wyjścia, rozmiary, enum, struktury),
  zakres i rodzaj danych dla każdego wejścia, kilka zestawów danych (Twoje, losowe, skrajne), „obserwuj” i osobna
  tolerancja dla każdego wyjścia (dokładnie, bezwzględna, względna, ULP), funkcja referencyjna w C, błędy
  konfiguracji pokazywane przy polu przed kompilacją. Lista funkcji odświeża się przy otwarciu.
- Typy w generowanych plikach: `#include`, `typedef`, `enum`, `struct`, `union` i `#define` z Twoich plików trafiają
  do `cl_user.h`; funkcje z argumentami lub wynikiem typu enum i struktura dają się testować i mierzyć.
- Zestaw kalibracyjny (`tests/calib`, `docs/calibration.md`): mikrobenchmarki mierzone licznikiem cykli
  w emulatorze i na płytce STM32, z wynikami oczekiwanymi według modelu.
- Kalibracja na płytce jednym poleceniem: `python3 tests/calib/board.py` rozpoznaje układ przez ST-LINK
  (STM32_Programmer_CLI albo GDB), wgrywa program bez CubeIDE (`tests/calib/board`: M0, M0+, M3, M4 z FPU i bez,
  M33, M7; GCC albo clang), ustawia 0 wait-state'ów według rodziny STM32 (H5 i H7: najpierw niższy zegar), mierzy
  przebieg zwykły i z ACTLR.DISOOFP / DISFOLD po 5 razy, zapisuje przyczynę HardFault, porównuje wyniki z modelem,
  proponuje parametry do `--set` i zapisuje raport JSON + Markdown do odesłania. `--simulate` przechodzi całą
  ścieżkę w emulatorze.
- Nowe przypadki kalibracji: cień VFMA dla 1–4 instrukcji całkowitych, VSTR wyniku VFMA/VADD po 0–2 instrukcjach,
  VCMP + VMRS z użyciem flag, pary M33 do dual issue (ADD+ADD, ADD+LDR, LDR+LDR, ADD+STR, MOV+B, ADD+ADD.W),
  LDR po LDR i skoki do 4n+2; wyniki oczekiwane także dla M7 i dla wariantów `fpOoo=0` i `itFold=0`.
- Ustawienia modelu: kara skoku przez ALU i przez odczyt, wyrównanie celu skoku, nakładanie instrukcji całkowitych
  na operacje FPU (ACTLR.DISOOFP).
- Oznaczenia szacunku statycznego w zakładce ELF i w porównaniu ELF-ów: „rekurencja”, „zależne od danych” (pętla
  liczona raz, z górną granicą z licznika, jeśli jest) i „górna granica” (trzecia zagnieżdżona pętla zależna od
  rozmiaru liczona raz zamiast N³), z podpowiedzią, co szacunek pominął.
- Przejścia między zakładkami: z Kodu do Potoku i ELF najszybszego buildu, z Porównania do tabeli buildów, lista
  „Build z porównania” w zakładce ELF. Zakładki obsługiwane z klawiatury (strzałki, Home/End).
- Przeciążenie przerwaniami pokazywane jako wynik, nie błąd buildu: osobny panel i powiadomienie z przyczyną
  („TIM2_IRQHandler trwa 469 cykli, a przerwanie przychodzi co 240 cykli”), lista przeciążonych buildów
  w zakładce Przerwania i przejście do nich z Kodu i Porównania.
- Legenda kolumny cykli w edytorze (co znaczy liczba, pasek i kolor) i podpowiedź z kosztem każdej linii.
- CMSIS-DSP: spis treści, sekcje zwijane (katalog domyślnie zwinięty) i katalog funkcji w porcjach po 40
  (strona 7300 → 1900 px).

### Zmienione

- Pomiar benchmarku obejmuje samo wywołanie funkcji (od pierwszej instrukcji do powrotu); BKPT harnessu i ramka
  wywołania nie są liczone, a funkcja wstawiona przez LTO jest mierzona całym oknem. Potok, koszty linii
  w edytorze, sugestie i porównanie ELF liczą z okna pomiaru, nie z całego programu (start, kopiowanie danych,
  testy). Przy pomiarach różnych danych wynikiem jest mediana, a nie najszybszy przebieg.
- Emulator wykonuje tylko instrukcje wybranego rdzenia: instrukcja spoza jego zestawu (np. SDIV na M0, Helium na
  M4) zatrzymuje program z komunikatem.
- CMSIS-DSP jest kompilowane z informacją debug, więc Potok i ELF pokazują linie C biblioteki.
- Szacunek statyczny w zakładce ELF czyta liczbę iteracji z kodu i dolicza wołane funkcje: mediana błędu dla
  typowych pętli 87% → 0%, 82% przypadków w ±10% (wcześniej M55 1,5×, pętle rozwinięte przez clang 4×, Helium 10×
  za dużo).
- Sugestie dopasowane do rdzenia i zmierzone: nie proponują przeróbek, które na danym rdzeniu spowalniają
  (`SMLAD` na M0, ręczne MAC na M55, `restrict` przy typach, które nie mogą się aliasować).
- Przykłady mają trzy zestawy danych, a „Ukryj wartości argumentów przed kompilatorem” jest domyślnie włączone
  (przykład „lto” wyłącza, żeby pokazać efekt LTO).
- Potok: oś czasu dopasowana do szerokości okna (strona 48 wierszy bez przewijania w poziomie, z wyborem „szczegółowa”),
  ślad liczony w tle (Web Worker) z paskiem postępu — daleki fragment długiego śladu nie blokuje strony
  (1,7 s → 0,06 s), tryb demo pokazuje linie C z CMSIS-DSP i runtime.
- Układ: pasek zakładek mieści się przy 1440 px (grupy zakładek, także w trybie offline), „Kompiluj i porównaj”
  zostaje w zasięgu wzroku, wyrównane pola i podpowiedzi w Przerwaniach, Optymalizatorze i Ustawieniach pamięci, stan
  pusty w Testach mówi, co kliknąć, spójne nazwy wariantów.
- Projekt i przykład: nagłówek zakładki Kod to zawsze nazwa projektu, pod nią pochodzenie kodu („przykład: …”,
  „zmieniony”, „własny kod”). Nazwa nadana przez aplikację podąża za wczytanym przykładem, a wczytanie przykładu do
  projektu ze zmienionym kodem albo z Twoją nazwą jest zawsze pytaniem (domyślnie nowy projekt nazwany od przykładu).
  Zapisane projekty wczytują się bez zmian.
- Powiadomienia: stos w prawym dolnym rogu (nad paskiem „Kompiluj i porównaj”), z przyciskiem zamknięcia; błędy
  i ostrzeżenia zostają dłużej, najechanie wstrzymuje znikanie. Stopka to jedna linia z odsyłaczami do Nauki
  i parametrów modelu.
- Porównanie: tabela „Wszystkie buildy” zaraz pod wykresami; etykiety wykresu czas/rozmiar nie nachodzą na siebie ani
  na punkty (bez miejsca: nazwa w podpowiedzi, punkt z obwódką); kolumna „rozgrzany” tylko przy powtórzeniach pomiaru.
- Potok: jeden rząd liczb, gdy wybrany kod obejmuje prawie cały pomiar (np. funkcja wstawiona przez LTO). Testy: panel
  szczegółów testu pojawia się po kliknięciu komórki. Ustawienia: parametry modelu w grupach (skoki, pamięć, FPU,
  przerwania…). Nauka: kolumna „rdzeń” bez łamania.
- Przeciążenie przerwaniami rozpoznawane po 20 000 kolejnych tail-chainach przerwań ze źródeł okresowych: przykład
  „Przerwania” na M0 liczy się 0,55 s zamiast 4,4 s na build.

### Poprawione

- `calib_main.c` z `-DCALIB_DISOOFP=1` ustawiał bit 9 ACTLR także na Cortex-M7, gdzie bit jest zarezerwowany;
  teraz tylko na M4 i M33 (według CPUID).
- Model cykli M0/M0+: MRS/MSR i bariery 4 cykle na M0, 3 na M0+ (było 1), WFI 2; jednocyklowy port I/O M0+.
- Model cykli M3/M4/M33: wykonany skok B/BL/BX LR kosztuje 2 cykle (było 3), skok przez ALU 3, przez odczyt
  (LDR PC 5, POP {pc}, TBB 6); STREX, niewyrównane zapisy, ISB 3; długie mnożenie na M3 kończy się wcześniej według
  własnych argumentów; VMOV rejestr rdzenia ↔ FPU 2 cykle. VFMA/VMLA na M4 potwierdzone jako niepotokowane
  (3 cykle także dla niezależnych akumulatorów).
- Model cykli M7: parowanie stałej z obrotem, łańcuch akumulatora MLA/SMLA, VFMA/VMLA.F64 (10/11 cykli zamiast 4),
  LDM po operacji F64. M55: 13 poprawek według Software Optimization Guide (pamięć jednej pętli LE, POP z PC,
  latencje przesunięć i STREX, nakładanie instrukcji skalarnych i wektorowych, porty zapisu, VABAV, gather bajtowy).
- Dekoder (porównany z llvm-mc na 14 mln kodowań, 0 niewyjaśnionych różnic): adresy BF/BFCSEL, VMOV linii 8/16 bit
  Helium, rejestry D16–D31 (nie ma ich w Cortex-M), TT i SG dekodowane jako inne instrukcje, tryby adresowania
  PLD/PLI, maski MSR, opcje DMB/DSB, kodowania UNPREDICTABLE zatrzymują program jak w QEMU.
- Wykonanie (sprawdzone różnicowo z QEMU, ok. 330 tys. przypadków): FPSCR.QC tylko z aktywnych linii, VQDMULL,
  gather 64-bit, VMAXNM/VMINNM z NaN, FPSCR.FZ16 i AHP, konwersje F16, maska zapisu FPSCR, LTPSIZE w pętlach
  z predykcją ogona, FLDMX/FSTMX. Przerwania: osobne stosy MSP/PSP, wybór stosu z EXC_RETURN, ramka FP, VPR na M55,
  INVPC, PRIGROUP i BASEPRI.
- Pomiar: BKPT harnessu liczony do benchmarku (+1 instrukcja w każdym pomiarze), dryf stosu wywołań na Thumb-1,
  ślad potoku i porównanie „bez przerwań” z innego przebiegu niż wynik, DWT na M7 bez odblokowania (tryb płytki),
  przy kilku zestawach danych koniec pomiaru na płytce nadpisywał czas.
- Sugestia o zmiennej na stosie pokazywała inny rejestr niż w asemblerze; numery linii pętli różniły się między
  listą a sugestią; sugestie wskazywały kod startowy i harness.
- Informacje debug: funkcje biblioteczne bez linii C dostawały ostatnią linię poprzedniej funkcji.
- Pętla z testem na dole przy `-O0` liczyła się jako 1025 obrotów zamiast 1024.
- Szacunek statyczny nie myli się już o rzędy wielkości: granice pętli z pól struktury wypełnianej przez funkcję
  `_init` (CMSIS-DSP `arm_mat_init_f32`, `arm_fir_init_f32`: było do 3700× za dużo), rzadkie ścieżki (`abort`,
  `Error_Handler`, redukcja dużego argumentu w `sinf`: było do 490× za dużo) z małą wagą i bez rozmiaru N,
  rekurencja ze znanymi argumentami śledzona do końca (`fib(12)`: było 500× za mało), zmienna globalna zapisywana
  tylko przez kod startowy ma wartość początkową, pętle 2D z krokiem wiersza z pamięci, programowy float bez
  znanych argumentów liczony dla zwykłych liczb (nie dla przypadków specjalnych). Na 2262 pomiarach (6 rdzeni, GCC
  i clang): mediana błędu 6% → 1%, w ±10% 57% → 78% (pętle z licznikiem 82% → 92%), w ±50% 76% → 96%, poza
  zakresem 0,1×–10× 194 → 5 przypadków; czas analizy dużego ELF-a bez zmian (ok. 0,4 s na 600 funkcji).
- Równoległe buildy z LTO mogły podmienić obiekt CMSIS w pamięci podręcznej w trakcie linkowania (błąd `lto1`).
- clang na M0 z `-Oz`: brak `__aeabi_uread4/uwrite4`; tryb projektu: wygenerowane pliki nie widziały nagłówków
  dołączanych przez `""` obok źródeł.
- Dane demo (`ui/js/demo_data.js`) zawierały w tablicach linii bezwzględne ścieżki maszyny, na której je zbudowano
  (katalog domowy, repozytorium); teraz są to ścieżki względne tej samej długości.
- Ustawienia przyjmowały 0 cykli dla odczytu, zapisu, mnożenia i dzielenia (np. „LDR po LDR” = 0 dawało darmowe
  odczyty); te parametry mają teraz minimum 1.
- Profil emulatora: czas „z wywołanymi” funkcji rekurencyjnej sumował każde zagnieżdżone wywołanie (fib(12) na M0:
  226 tys. cykli przy 28 tys. całego programu); liczy się teraz tylko najbardziej zewnętrzne.
- Długi program z lekkimi przerwaniami, który doszedł do limitu instrukcji, był opisywany jako „przeciążenie
  przerwaniami”; średni czas procedury liczył też wywołanie przerwane końcem programu.
- Stopka podawała wersję 2.3.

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
