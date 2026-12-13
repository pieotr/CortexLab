# Historia zmian

Format według [Keep a Changelog](https://keepachangelog.com/pl/1.1.0/), numeracja według
[Semantic Versioning](https://semver.org/lang/pl/).

## [4.0.0] - 2026-12-13

Przegląd całej aplikacji pod kątem zgodności z prawdą i odporności na dane użytkownika. Sprawdziliśmy każdy przycisk,
pole i ścieżkę edycji, wszystkie 17 przykładów i ok. 2100 twierdzeń w tekstach. Emulator porównaliśmy z Unicorn
i QEMU. Emulacja buildów działa teraz w wątkach roboczych, więc strona nie zamiera, a emulator jest o ok. 20 % szybszy.
Doszedł gotowiec q31/q15 kontra float.

### Dodane

- **Gotowiec „q31 i q15 kontra float: ten sam filtr FIR”** (qfloat): trzy warianty na M0, M4F i M7 z -O2 i -O3 -flto,
  testy impulsu i stałej oraz gotowy wzorzec w zakładce Dokładność (binary128).
- **Edytor**: Tab i Shift+Tab wcinają albo cofają wcięcie (także bloku zaznaczonych linii). Po Esc następny Tab
  wychodzi z edytora, więc klawiatura nie zostaje w nim uwięziona. Enter zachowuje wcięcie, a Ctrl+Z cofa je razem
  z nową linią. Makra rozpisane na kilka linii są podświetlone w całości. Opis klawiszy jest w skrótach klawiszowych
  i w opisie pola dla czytników ekranu.
- **Przerwania**: „+ źródło” proponuje procedurę obsługi, która jest w kodzie, a nie jest jeszcze użyta. Wiersz
  źródła bez procedury ostrzega i mówi, których wariantów to dotyczy; przycisk „Wstaw szablon procedury” dopisuje ją
  (w plikach .cpp z `extern "C"`). Pola mają zakresy (częstotliwość 1 Hz…1 GHz, priorytet 0–15, jitter 0–50 %), a zła
  wartość wraca do poprzedniej z komunikatem. Podpowiedź wyjaśnia, że na M0 priorytet ma 2 bity (4 = 0). Kalkulator
  obciążenia mówi wprost o przeciążeniu ponad 100 %.
- **Ustawienia modelu rdzenia**: osobne pola P dla BL i dla CBZ/CBNZ (parametry były w modelu, ale nie dało się ich
  zmienić).
- **Import projektu (.json)**: ostrzeżenie o własnych flagach kompilatora w pliku. Wzorzec Dokładności z cudzego
  projektu (program uruchamiany na komputerze, nie w emulatorze) wymaga potwierdzenia przed pierwszym sprawdzeniem.
- `exit()` w kodzie kończy program w emulatorze (z funkcjami `atexit`); wcześniej `_exit` z libnosys kręcił się
  w pętli aż do limitu instrukcji.

### Zmienione

- **Emulacja buildów w puli wątków** (`R.analyzeAsync`, najwyżej 6 wątków). Wyniki są bit w bit takie same jak
  wcześniej (sprawdzone na 391 buildach demo), a strona reaguje w czasie emulacji. Wszystkie buildy demo liczą się
  w 7 s zamiast 27 s; otwarcie cm_fft nie blokuje już interfejsu na kilka sekund. Wersja jednoplikowa (z dysku
  i na GitHub Pages) też liczy w wątkach: wątek powstaje z tekstu emulatora zapisanego w stronie. Gdy wątków nie da
  się uruchomić, emulacja idzie po kolei, a pasek postępu nadal się odświeża.
- **Emulator** jest o ok. 20 % szybszy (np. cm_fft na M4 132 → 106 ms, na M0 5,1 → 4,1 s) przy niezmienionych liczbach
  cykli.
- **clang**: memcpy, memmove, memset, memcmp i strlen idą przez `__builtin_*` mimo `-ffreestanding`. CMSIS q15/q7 nie
  kopiuje już danych pętlą bajt po bajcie: cm_q15 CMSIS na M4F zajmuje 2595 cykli zamiast 32 685. Zmieniły się dane
  demo i wyniki clanga w testach firmware t_cmsis i t_mve.
- Koniec programu (powrót z `main` albo `exit()`) opróżnia bufory stdio jak w C. Ostatnia linia printf bez `\n`
  i pliki bez `fclose` trafiają do zakładki Wyjścia; wcześniej ginęły. Buildy GCC z newlib mają na końcu programu ok.
  10 cykli i 20 bajtów więcej; pomiary benchmarków się nie zmieniają.
- Teksty przykładów zmierzone na nowo i poprawione: tytuł „clone” (żadna kopia funkcji nie powstaje), opisy cm_dot,
  cm_sin (szybki sinus; tolerancja wyjścia 5e-5, bo błąd `arm_sin_f32` sięga 1,9e-5), cm_biquad, cm_fft (rozmiary
  tablic), lto, irq, q15, double, dot, fir. Chipy presetów konfiguracji liczą konfiguracje dla wybranych rdzeni.
- Rady w Przeglądzie zależą od rdzenia. Na M4 i M33 więcej akumulatorów nie skraca łańcucha VFMA (3 cykle), a pomaga
  przy VADD i VMUL; „load” na rdzeniach bez opóźnienia LDR mówi o dostępach do PPB.
- Zatrzymanie w `Default_Handler` to „Przerwanie bez procedury obsługi: SysTick_Handler…” z odnośnikiem do zakładki
  Przerwania, a nie „HardFault (kod 1)”.
- Podgląd ELF „do porównania” pokazuje nazwę pliku i liczy go modelem jego rdzenia (plik M7 był liczony jako M4).
  Przed zastąpieniem wyników porównania pyta.
- Tytuły z flagami („-O3 -flto”) nie łamią się po myślniku; kilka łańcuchów „a · b · c” to teraz zdania.

### Poprawione

- **Bezpieczeństwo**:
  - podpowiedzi przechodzą przez listę dozwolonych znaczników, więc nazwa wariantu, flaga albo funkcja z cudzego
    projektu nie wstawi aktywnego HTML;
  - helper odrzuca flagi, które uruchamiają programy albo zapisują pliki poza buildem: `-wrapper`, `-fplugin`,
    `-B`, `@plik`, nieznane `-specs`, `-o`, `-MF`, `-save-temps`, `-fdump-*`, `-Wl,--plugin`, `-Xlinker` i podobne.
    Flagi użytkownika są odrzucane z komunikatem, a flagi z projektu pomijane.
- **Import projektu** przyjmuje tylko pola projektu, bez stanu sesji. Odrzuca pliki bez tekstu i konfiguracje
  z nieznanym poziomem -O, usuwa duplikaty, a nieznany rdzeń zamienia na M4. Ręcznie poprawiony albo uszkodzony plik
  nie psuje już stanu aplikacji. Nazwa projektu jest przycinana; nazwa zajęta dostaje „(2)”.
- **Kompilacja w toku a zmiana projektu albo przykładu**: wyniki starego kodu są odrzucane. Wcześniej trafiały do
  nowego projektu, a przerwane ponowne przeliczenie mieszało stare i nowe wyniki. Przykład otwarty w trakcie
  przebiegu dostaje własny przebieg zaraz po nim, nie zostaje bez wyników.
- **Parser C i generator harnessu**:
  - `int a __attribute__((unused))` nie jest już brany za funkcję;
  - `int a, b;` daje obie zmienne;
  - `float buf[N]` ma nazwę `buf`;
  - niezbalansowane nawiasy w `#if 0` albo w gałęziach `#ifdef` nie połykają dalszych funkcji;
  - parametr `const float v[N]` z `#define N 16` użytkownika dostaje bufor 16 elementów. Wcześniej dostawał N
    harnessu i funkcja czytała poza buforem;
  - typedef tablic i wskaźników do const są rozpoznawane;
  - funkcje statyczne przez makro (`__STATIC_INLINE`) i nieobsługiwane konstrukcje C++ (przeciążenia, szablony,
    referencje, argumenty domyślne) nie trafiają na listę funkcji do mierzenia;
  - enum zdefiniowany w liście parametrów kompiluje się.
- **Emulator**:
  - zaokrąglanie VCVTA w Helium;
  - WFI przy PRIMASK=1 budzi się, gdy czeka przerwanie;
  - ICSR (NMIPENDSET, RETTOBASE, ISRPENDING);
  - priorytet wykonania po obniżeniu własnego priorytetu przez procedurę;
  - zapis SYST_RVR w trakcie odliczania działa od następnego przeładowania;
  - odczyt CVR zatrzymanego SysTick;
  - źródło przerwania bez procedury nie działa już jako NMI;
  - ELF z ogromnymi segmentami albo program potrzebujący ponad 256 MiB pamięci daje polski komunikat zamiast
    RangeError.

  Porównanie z Unicorn (ok. 170 tys. przypadków, M0…M33) i QEMU (ok. 10 tys. instrukcji MVE): 0 różnic.
- **Zakładka Wyjścia**:
  - −0 i NaN są porównywane po bitach;
  - ULP dla f64 liczy się dokładnie;
  - po zmianie rodzaju tolerancji domyślne progi są takie jak w konfiguratorze;
  - w wydrukach `nan` i `-nan` liczą się jako ten sam wynik;
  - podgląd mówi, gdy wyjście miało ponad 100 000 wartości i zostało obcięte.
- **Dokładność**:
  - części liczone na komputerze są scalane w kolejności iteracji, więc statystyki są takie same w każdym przebiegu;
  - błąd jednej części zatrzymuje pozostałe;
  - nieliczby w statystykach nie psują odpowiedzi;
  - log wzorca podaje ścieżki względne;
  - pomiar po ponownym otwarciu tego samego przykładu nie kończy się błędem „Cannot read properties of undefined”;
  - wiersz zakresu danych nie wychodzi poza panel.
- **Ustawienia**: pola modelu rdzenia przyjmują tylko liczby całkowite z zakresu. Zła wartość daje komunikat przy
  polu, a model się nie zmienia; wcześniej przyjmowały 2.5, 1e12 i −5. Prośba o poprawienie pola znika po zmianie
  rdzenia, poprawnym zastosowaniu albo resecie, a błąd skanowania projektu po następnym skanowaniu. „Wykryj ponownie”
  toolchainy nie zostawia błędu bez obsługi, gdy helper nie odpowiada.
- **Helper**:
  - zatrzymanie zadania zabija całe drzewo procesów;
  - komunikaty po polsku przy braku miejsca na dysku, braku uprawnień i za długiej ścieżce;
  - zajęty port opisany wprost;
  - chwilowy błąd sieci nie przerywa czekania na kompilację;
  - helper, który nie odpowiada na `/api/status`, nie blokuje startu strony;
  - brak pliku źródłowego dla widoku ELF nie daje błędu 400;
  - pobieranie GCC sprawdza SHA-256, gdy Arm go publikuje.
- **Wykresy**: etykiety punktów nie nachodzą na siebie (szerokość tekstu jest mierzona, a nie szacowana). Znacznik
  buildu bazowego poza przyciętą skalą słupków jest pokazany przy krawędzi.
- Polskie formy przy jednym buildzie („1 z 1 buildu”, „w jedynym buildzie”, „Build się nie skompilował”).
- **Nauka** przy szerokości ≤ 820 px: przyciski lekcji nie nachodzą na siebie.
- Nazwa pliku eksportu projektu bez znaków niedozwolonych w nazwach plików.
- `tools/build_demo.py` daje te same dane przy każdym uruchomieniu.
- **Teksty**: poprawione twierdzenia w opisach instrukcji, lekcjach, dokumentacji i README. Obejmują czasy instrukcji
  zgodne z modelem, składnię Armv6-M, odwołania do TRM i RM, rozmiary enumów (GCC 1/2/4 bajty, clang 4) oraz
  `-falign-loops` przy -O1…-O3. Testy `tests/js/facts_*.test.js` pilnują ich zgodności z modelem.
- **Druga runda weryfikacji** (przed wydaniem 4.0.0):
  - nieczytelny plik ELF jednego buildu (np. obcięty) przerywał cały przebieg i przepadały wyniki pozostałych.
    Teraz tylko ten build ma błąd „nieczytelny plik ELF”, a reszta ma wyniki;
  - „Zastosuj” w Ustawieniach modelu w trakcie kompilacji: cały przebieg liczy się modelem z chwili uruchomienia,
    a zaraz po nim wyniki są przeliczane nowym. Dwa szybkie „Zastosuj” nie zostawiają starszego wyniku;
  - program zakończony kodem różnym od zera (`exit(N)`, `abort()`, niespełniony `assert`) dostaje ostrzeżenie
    w wynikach i w komunikacie po przebiegu; wcześniej liczył się jak poprawne zakończenie;
  - powrót z `main` działa jak `exit()` (C11 5.1.2.2.3): wywołuje funkcje `atexit` i funkcje
    z `__attribute__((destructor))`; wcześniej robiło to tylko `exit()` wywołane z kodu, a destruktorów nie wywoływało
    nic. Każdy build ma przez to ok. 40 bajtów kodu więcej na końcu programu, poza oknami pomiaru;
  - helper, który przestał odpowiadać w trakcie przebiegu, zmienia stan na „tryb offline”; licznik postępu nie
    pokazuje „0/0”;
  - jednostki dobierane po zaokrągleniu: 9,996 µs to „10,0 µs”, 999,96 µs to „1,00 ms”, 999,7 Hz to „1,0 kHz”;
    odmiana przy liczbach niecałkowitych zgadza się z pokazaną liczbą;
  - tryb „bez potoku” nie bywa już krótszy niż czas do gotowego wyniku (VDIV, VSQRT na M4/M33/M7, F64 na M55),
    a suma cykli klas instrukcji na M55 równa się cyklom minus przestoje;
  - pochodzenie parametrów M4 `popPcP` i `alignP`: „pomiary” (płytka NUCLEO-G474RE), a nie „model”; opis M55
    mówi, które czasy pochodzą z Software Optimization Guide, a które są założeniem;
  - emulator: UNPREDICTABLE LDM/STM/PUSH.W/POP.W zatrzymuje program; LDRB/LDRH rejestrów systemowych zwracają
    8/16 bitów; skok do obszaru urządzeń daje MemManage (na M0 HardFault) zamiast wielosekundowego zawieszenia;
    SVC w procedurze obsługi, powrót z T=0 (INVSTATE) i niezgodny IPSR (INVPC), FPCCR.LSPACT, SLEEPONEXIT,
    STIR z trybu nieuprzywilejowanego, SysTick z RVR=0; odporny odczyt ELF (rozszerzona numeracja sekcji,
    uszkodzone `.debug_line`, segmenty powyżej 4 GB);
  - harness: `char*` dostaje napis zakończony zerem, tablice o rozmiarze z parametru (VLA), enum powyżej 32 bitów,
    `int64_t` powyżej 2^53 bez utraty dokładności, uwaga przy funkcjach z „...”, C++ `constexpr` pomijane;
  - porównanie obciętych wyjść różnej długości mówi „inna liczba elementów”; ranking przy remisie we flashu
    wybiera szybszy build; pary w Przeglądzie pomijają buildy z nieudanymi testami;
  - interfejs: kod zapisuje się przy zamknięciu karty (wcześniej ginęły ostatnie znaki); zakładki z wynikami mówią,
    że kod zmienił się po kompilacji; okna dialogowe trzymają fokus, Enter w polu nie otwiera okna drugi raz, Ctrl+Enter w oknie nie kompiluje,
    a przy usuwaniu domyślny jest przycisk „Anuluj”; nazwy projektów i wariantów w jednej linii (do 80 znaków);
    strefa upuszczania ELF działa z klawiatury; kontrast znaku ∥ 5,8:1;
  - helper blokuje kolejne obejścia listy flag (`-Wl,-error-handling-script`, `-Wp,-load`, `--prefix`,
    `--gcc-toolchain`, `-MJ`, `-mllvm -info-output-file` i podobne), także w bibliotekach i ścieżkach linkera
    z importowanego projektu; pola żądań mają sprawdzane typy; „Pobierz GCC” przyjmuje tylko wbudowane źródło;
    `malloc` po wyczerpaniu sterty zwraca NULL zamiast nadpisywać stos;
  - testy JavaScript nie zostawiają już katalogów tymczasowych (ok. 30 przy każdym `npm test`);
  - dwa testy z wartościami zmierzonymi na płytce, których model jeszcze nie liczy (zapis do PPB, a zaraz po nim
    dostęp do SRAM1; pary LDR.W/STR.W pod adresem 4n+2), mają status `todo` z opisem potrzebnej poprawki modelu:
    uruchamiają się i pokazują wynik, ale nie oblewają przebiegu;
  - porównanie ELF nie pisze już „Różne kompilatory” dla dwóch buildów clanga, z których jeden pochodzi od
    dostawcy (np. „Ubuntu clang version 18.1.3” i „clang version 23.1.7”);
  - CI: gdy krok testów nie przejdzie, nazwy padających testów i komunikaty pojawiają się jako adnotacje
    w podsumowaniu przebiegu (`tools/ci_failures.py`);
  - testy: pliki nazwane od tematu, oczekiwane wartości ze specyfikacji i pomiarów, mutacje kodu wykrywane przez
    testy (aplikacja: przeżywa 14 z ok. 100 wcześniej, helper: 38 z 38 wykrytych).

## [3.1.0] - 2026-12-12

Nowa zakładka Dokładność porównuje rozrzut błędów kilku implementacji tej samej funkcji z dokładnym wzorcem. Przykład:
q15, float i CMSIS-DSP przeciw wzorcowi w binary128. Do tego poprawki interfejsu z przeglądu UI/UX: wykresy słupkowe
na wspólnej osi, Przegląd liczony względem buildu bazowego, łatwiejsze znalezienie błędu kompilacji, kontrast jasnego
motywu i obsługa klawiaturą.

### Dodane

- **Zakładka Dokładność** (grupa Pomiar). Implementacje f1 (warianty kodu w wybranych konfiguracjach) liczą
  w emulatorze na losowych danych z ustawionego zakresu. Wzorzec f0 to funkcja w C, która liczy to samo w typie
  `cl_real` (binary128, `__float128`) na komputerze. Dla każdego elementu każdego wyjścia aplikacja liczy statystyki
  e = f1 − f0:
  - **wzorzec**: edytor z oczekiwanym prototypem i szablonem; `runtime/host/cl_ref.h` z funkcjami matematycznymi
    w pełnej precyzji (`cl_sin`, `cl_atan2`, `cl_exp`, `cl_pow`…), stałymi i `CL_R(0.1)`. „Sprawdź kompilację”
    kompiluje go kompilatorem komputera (gcc, clang, cc, MinGW-w64 albo `CORTEXLAB_HOST_CC`). Wzorzec z innymi
    typami parametrów niż prototyp nie kompiluje się (prototyp jest dołączany wymuszonym `-include`);
  - **dane**: dla każdego wejścia losowe albo stałe dane, format Q (do Q15 dla int16, do Q31 dla int32) i zakres.
    Wyjścia całkowite dostają format z wejścia tego samego typu. Wzorzec może dostać te same liczby co implementacja
    albo wartości przed kwantyzacją;
  - **równoległość**: dane iteracji zależą tylko od jej numeru (generator sfc32), więc każdy wątek liczy całe
    iteracje, a wiele iteracji liczy się naraz. Emulator działa w Web Workerach (liczba rdzeni − 1, najwyżej 16).
    Wzorzec liczy się w kawałkach na wszystkich rdzeniach komputera, a statystyki są scalane metodą Welforda/Chana.
    Do 10 mln iteracji, z postępem w trzech etapach, szacowanym czasem do końca i przyciskiem „Przerwij”;
  - **wyniki**: średnia, σ, RMS, największy błąd, zakres, SNR i nieliczby. Błąd w LSB albo w wartości.
    Histogram na wspólnej skali albo osobno dla każdej implementacji (wybierany sam, gdy rozrzuty różnią się ponad
    20 razy). Błąd według elementu wyjścia, z automatyczną skalą logarytmiczną. Najgorszy przypadek z danymi
    wejściowymi odtworzonymi w emulatorze i „Kopiuj dane jako C”. Uwagi o wyniku całkowitym bez formatu przy
    ułamkowych danych, o przepełnieniu (błąd od połowy zakresu formatu), o implementacjach z identycznymi błędami
    i o nieaktualnych wynikach (także po zmianie kodu, ustawień, liczby iteracji albo rdzenia wariantu). Eksport CSV;
  - ustawienia zakładki zapisują się w projekcie i w eksporcie `.json`.
- Harness: `CL_ACC_NEXT()` i `CL_ACC_DONE()` (BKPT 0x70/0x71) oraz `CL.Machine.loop` w emulatorze: jedno
  załadowanie ELF i wiele wywołań funkcji.
- API helpera: `/api/acc/check`, `/api/acc/blob`, `/api/acc/run`, `/api/acc/drop`. `/api/status` podaje kompilator
  komputera i liczbę rdzeni.
- Wykresy: histogram (`CL.Charts.hist`) i skala logarytmiczna w wykresie liniowym.

### Zmienione

- **Przegląd** porównuje najszybszy build z buildem bazowym (jak Porównanie), a nie z najwolniejszym. Zakres czasów
  jest w opisie pod nagłówkiem. Krotności mają jeden zapis: „1,09×” (dwa miejsca po przecinku poniżej 10×, jedno do
  100×), a „=” oznacza ten sam czas co build bazowy.
- **Błąd kompilacji**: panel błędów jest na górze bocznej kolumny Kodu. Powiadomienie podaje pierwszy błąd i ma
  przycisk „Pokaż błąd”, a wniosek w Przeglądzie cytuje pierwszą linię komunikatu i prowadzi do Kodu. Kafelek Testy
  mówi, w ilu buildach przeszły testy, gdy część buildów nie dała wyniku.
- **Puste zakładki** (Porównanie, Wyjścia, Potok, Testy, Przerwania) mówią, co się w nich pojawi, i mają przycisk
  uruchomienia. Wszystkie przyciski uruchomienia mają ten sam napis co przycisk w nagłówku.
- Kafelki Porównania: w kafelku sama krotność, słowo „szybciej/wolniej” w podpisie („-flto względem bez LTO”,
  „soft-float względem FPU”).
- Nazwy: zakładka Projekt to teraz **Firmware** (grupa „Twój firmware”), Autooptymalizator to Optymalizator,
  przycisk w Analizie to „Przelicz 8 ustawień zegara i pamięci”.
- Znaczek z liczbą ostrzeżeń jest tylko przy Przeglądzie (Analiza pokazuje jeden build, a ostrzeżenie może dotyczyć
  innego).
- Analiza: akapit „Poza modelem” jest zwinięty, gdy kara na płytce nie przekracza 1 %. Notatka o kodzie wstawionym
  do harnessu (LTO) pojawia się przy każdej funkcji harnessu z ponad połową czasu, nie tylko przy `main`.

### Poprawione

- Wykresy słupkowe: wszystkie wiersze mają wspólną oś (wspólna siatka z subgrid), więc słupki o tej samej wartości
  mają tę samą długość, a kreska buildu bazowego jest w jednej linii.
- Czas benchmarku przy mieszanych rdzeniach: słupki odstające są przycinane względem mediany, a nie trzeciego
  kwartyla. Wcześniej buildy M4F i M7 przy buildach M0 miały 1–2 piksele.
- Wartości w kafelkach nie wychodzą poza kafelek.
- Jasny motyw: kolory `--faint`, `--good` i `--warn` mają kontrast co najmniej 4,5:1 (WCAG AA).
- Tabela różnic wyjść nie podświetla na żółto wierszy w tolerancji (tylko wiersze ponad progiem).
- Wykres punktowy: oś logarytmiczna ma etykietę „(skala log.)”, a cykle na osi mają jeden zapis (2 k, 5 k, 10 k).
  Ostatnia liczba osi czasu przerwań nie jest ucinana. Częstotliwość od 1000 kHz jest w MHz.
- Tytuł okna logu pokazuje nazwę buildu („B · M4F -O0”), a nie wewnętrzny klucz.
- Odmiana „cykl/cykle/cykli” w lekcjach i kosztach przerwań. Wybór rdzenia wariantu nie jest ucinany.
- Okna dialogowe: fokus przechodzi do okna, Tab nie wychodzi poza nie, a po zamknięciu fokus wraca na miejsce.
  Esc zamyka każde okno i kończy oczekiwanie na odpowiedź. Podpowiedzi (`data-tip`) pokazują się też przy fokusie
  z klawiatury. Zakładki wariantów mają role ARIA zakładek.
- Powiadomienia o błędach znikają przy nowym uruchomieniu i po zmianie projektu.

## [3.0.0] - 2026-12-11

Nowy interfejs i dużo szersza analiza wyników. Aplikacja ma boczny panel zakładek w grupach (Pomiar, Optymalizacja,
Twój projekt, Wiedza), paletę poleceń (Ctrl+K), stały przycisk uruchomienia w nagłówku i jasny motyw. Dwie nowe
zakładki zbierają wnioski: Przegląd (pulpit wszystkich buildów) i Analiza (jeden build w głąb). Wnioski opierają się na
pomiarach z NUCLEO-G474RE: model pokazuje, co sprawdzono na płytce, a analiza szacuje to, czego model jeszcze nie
liczy.

### Dodane

- **Przegląd**: najważniejsze liczby (najszybszy build, najmniejszy flash, testy, wyjścia, liczba spraw do
  sprawdzenia), lista wniosków od najważniejszych z przejściem do szczegółów, ranking buildów z frontem Pareto
  (czas zamiast cykli, gdy buildy mają różne rdzenie i zegary) oraz skrót wybranego buildu. Wnioski:
  - błędy kompilacji i emulacji, niezaliczone testy, różne wyjścia, przeciążenie przerwaniami;
  - porównania par buildów różniących się jednym elementem: wariant kodu (średnia geometryczna, zakres, liczba par
    na korzyść), `-flto`, `-O2` kontra `-Os`, FPU kontra soft-float; kompromis rozmiar–czas;
  - programowa arytmetyka float/double w pomiarze (`__aeabi_*`, libgcc) z poradą zależną od rdzenia;
  - dominujący przestój potoku z poradą, co z nim zrobić;
  - skoki do niewyrównanych 32-bitowych instrukcji, czas zależny od danych, wolne pierwsze wywołanie;
  - rdzenie, których model nie był sprawdzany na płytce.
  Znaczek przy zakładce pokazuje liczbę błędów i ostrzeżeń.
- **Analiza** wybranego buildu i benchmarku:
  - gdzie idą cykle: wykonanie i przestoje według przyczyny, z poradą przy każdej;
  - rodzaje instrukcji (ALU, mnożenie i dzielenie, odczyty, zapisy, skoki, FPU, Helium);
  - najdroższe funkcje z kategorią (Twój kod, CMSIS-DSP, biblioteki, harness…) i czas według kategorii;
  - pętle w najdroższych funkcjach: iteracje, cykle na obieg, udział w czasie;
  - wyrównanie celów skoków: każda 32-bitowa instrukcja pod adresem 4n+2, do której skacze program (początek pętli,
    wejście do funkcji, powrót z wywołania), z liczbą wykonań i kosztem. Suma zgadza się co do cykla z eksperymentem
    „ten sam program z wyrównanymi celami” (przycisk w panelu). Porada sprawdzona kompilatorami: GCC 14 przy `-O2`
    zostawia część pętli pod 4n+2, `-falign-loops=4` je wyrównuje (przy `-Os` GCC ignoruje wyrównanie), clang
    wyrównuje pętle sam;
  - poza modelem: 32-bitowe odczyty, zapisy i VMUL/VADD pod 4n+2 policzone w pomiarze, z górną granicą, o ile płytka
    może być wolniejsza (do 0,3 cyklu na wykonanie; granica sprawdzona na kernelach programu płytki, gcc i clang),
    oraz pętle, które warto przesunąć o 2 bajty (ile takich instrukcji zostanie pod 4n+2 po przesunięciu);
  - co jeśli, zegar i flash: ten sam program przy 16, 34, 68, 102, 136 i 170 MHz z wait-states STM32G4 (RM0440,
    zakres 1 boost), przy 170 MHz także bez ART i z kodem w RAM; cykle, czas i przestoje pobierania;
  - zmienność czasu: zimny i rozgrzany potok, rozrzut między zestawami danych, czas każdego pomiaru;
  - pewność modelu rdzenia: co sprawdzono na płytce, a co pochodzi z TRM i innych dokumentów Arm (liczba
    parametrów według źródła).
- Paleta poleceń (Ctrl+K): zakładki, polecenia, przykłady, buildy, grupy instrukcji ISA i funkcje CMSIS-DSP,
  wyszukiwanie bez polskich znaków. Skróty: Alt+1…9 (zakładki), Ctrl+B (zwinięcie panelu), ? (lista skrótów).
- Jasny motyw (przełącznik w nagłówku, zapamiętywany), z własnymi odcieniami serii danych i kolorami składni.
- Lekcja „Co pokazała płytka NUCLEO-G474RE” (rdzeń M4): wyniki kalibracji, różnice z TRM i ich przyczyna,
  wyrównanie kodu, czego model nie liczy.
- Testy `tests/js/insights.test.js`: analizy na buildach demo, w tym zgodność kosztu wyrównania z eksperymentem,
  wait-states STM32G4, porównania par, wyszukiwanie palety i jeden numer wersji w całym projekcie.

- Kalibracja na NUCLEO-G474RE, noc 10/11.12:
  - cztery przykłady z TRM M4 3.3.3 zmierzone dokładnie w tej postaci: trzy są zgodne z TRM, a
    `LDR R0,[R1,R2]; STR R0,[R3,#20]` trwa 2 cykle zamiast „zwykle trzech” (model liczy 2);
  - program płytki zbudowany także clangiem: te same sumy kontrolne kerneli, a różnice czasu wynikają z 32-bitowych
    instrukcji pod 4n+2;
  - prawdziwy sen WFI/WFE budzony przez SysTick: procedura startuje 12 cykli po przeładowaniu, tak jak bez snu,
    a CYCCNT liczy we śnie;
  - zmierzone ciągi 32-bitowych odczytów, zapisów i VMUL pod 4n+2 (opis w „Niepewnościach” modelu czasowego);
  - 349 przypadków dodatkowych i 178 pozycji fazy G; sprawozdanie i oczyszczone wyniki obu przebiegów
    w `tests/calib/measurements/`.
- **Model pamięci STM32G4** (preset „STM32G4 (NUCLEO-G474RE)” w Ustawieniach, rdzeń M4): pobieranie kodu jak
  w układzie: bufor pobrań rdzenia (3 słowa), flash czytany po 64 bity (ws + 1 cykli na odczyt), ART z I-cache 1 KB,
  D-cache 8 × 32 B i prefetchem, kod w SRAM1 pobierany magistralą S oraz cykl za zmianę pamięci na matrycy magistral.
  Wait-state'y według zegara modelu (RM0440). Parametry są w Ustawieniach (rozwijana sekcja „Zaawansowane”)
  z zakresem i źródłem (RM0440 albo pomiar). Zgodność z płytką przy 170 MHz: bez ART 84 z 91 przypadków (było 21),
  kod w SRAM1 79 z 91 (wcześniej bez modelu), przypadki dodatkowe z ART 293 z 349 (było 256), bez ART 240 z 349
  (było 42); `arm_cfft_f32` różni się od płytki o 201 cykli zamiast 583. Eksperyment „zegar i flash” w Analizie
  używa tego modelu. Program kalibracyjny porównuje teraz fazę F (kod w SRAM1) z emulatorem.
- Test `tests/js/fpexc.test.js`: skalarne FPU emulatora porównane z niezależnym modelem BigInt (flagi, zaokrąglanie,
  FZ, DN, połowa precyzji). Test `tests/js/memory.test.js`: model pamięci STM32G4.

### Poprawione

- **Skalarne FPU jak w sprzęcie.** Emulator liczy skumulowane flagi wyjątków FPSCR (IOC, DZC, OFC, UFC, IXC, IDC),
  stosuje tryb zaokrąglania RMode we wszystkich skalarnych operacjach FP i obsługuje FZ (zerowanie liczb
  podnormalnych, z IDC i UFC), DN (domyślny NaN) i AHP (alternatywna połowa precyzji). Działa to dla FPv4-SP (M4F,
  M33) i FPv5 (M7 SP i DP, skalarne M55 z FP16). Wyniki są dokładne, bez podwójnego zaokrąglania. Test funkcjonalny
  na NUCLEO-G474RE zgadza się bit po bicie we wszystkich 2622 testach, bez wykluczeń (w 2.5 było 370 różnic we
  flagach, zaokrąglaniu, FZ i DN). Pola „known” w metadanych testu zniknęły (wersja 2 formatu).
- Przerwany LDM/STM jest dokańczany, a nie wykonywany od nowa (sprawdzone na płytce w każdym z 9 cykli LDM):
  emulator nie liczy już drugi raz cykli wykonanych przed przerwaniem.
- `board.py` czyta wyniki płytki w częściach po 32 KB (tyle STM32_Programmer_CLI odczytuje naraz).
- Ranking w Przeglądzie: przy czasach różniących się ponad ×20 (np. M0 obok M7) paski w skali logarytmicznej.
- **Zmiana nazwy funkcji w kilku wariantach.** Po zmianie nazwy w kodzie `testy.c` dalej wywoływał starą nazwę
  (błąd kompilacji „implicit declaration of function”), a wybranie nowej nazwy z listy kasowało ustawienia pomiaru.
  Przy dwóch wariantach (A i B) wszystkie buildy kończyły się błędem nawet po zmianie nazwy w obu. Teraz CortexLab
  śledzi nazwy funkcji w każdym wariancie osobno, przy każdej edycji, także gdy nazwę usunięto i wpisano od nowa.
  Gdy starej nazwy nie ma już w żadnym wariancie, nowa przechodzi na `testy.c` (wywołania, prototypy, wskaźniki,
  `#define`; komentarze i napisy bez zmian), na harness pisany ręcznie i na ustawienia pomiaru, które zostają.
  Gdy nazwa zmieniła się tylko w części wariantów, panel „Co mierzymy” mówi, który wariant się nie skompiluje,
  i ma przycisk „Zmień … w wariancie B”. Wybranie nowej nazwy z listy też zachowuje ustawienia.
- **Kontrola przed kompilacją.** Kompilacja najpierw sprawdza, czy `testy.c`, harness i mierzona funkcja pasują do
  każdego wariantu. Gdy któryś wariant by się nie skompilował, okno proponuje poprawkę jednym kliknięciem albo
  „Kompiluj mimo to”. Panel „Co mierzymy” pokazuje też błędy pozostałych wariantów (z ich nazwą), nie tylko tego
  w edytorze, i nie mówi „gotowe”, gdy build się nie uda. Nowe błędy: ta sama funkcja zdefiniowana w dwóch plikach
  jednego wariantu („multiple definition”), funkcja `inline` bez `static` (w C nie ma wtedy zwykłej definicji),
  funkcja referencyjna o innych parametrach niż mierzona (kompilowała się bez ostrzeżeń i psuła porównanie).
  Wykrywa też projekt zepsuty przed tą poprawką i otwarty ponownie: `testy.c` woła funkcję, której nie ma w żadnym
  wariancie ani w bibliotece, a mierzona funkcja przyjmuje tyle samo argumentów i `testy.c` jej nie używa, więc
  poprawka zmienia nazwę w `testy.c`. Przycisk „Kompiluj mimo to” jest zawsze, bo ocena może być błędna.
- **Lista funkcji** nie proponuje funkcji, których nie da się zmierzyć: z gałęzi `#if 0` (albo z warunkiem, który
  się nie spełnia) i z nagłówka, którego nie dołącza dokładnie jeden plik `.c`. Tak samo wybiera funkcję import.
- **Ustawienia parametrów.** Bufor wyjściowy, któremu w kodzie dopisano `const`, staje się wejściem z danymi
  (wcześniej dostawał zera i znikał z panelu). Typ parametru skalarnego zawsze pochodzi z kodu (wcześniej po zmianie
  `uint8_t` na `int32_t` zostawał stary typ). Przejście do wariantu z mniejszą liczbą parametrów nie kasuje ustawień
  pozostałych (np. współczynników CSV): wracają, gdy parametr znowu jest w sygnaturze.
- **Pliki o nazwach generowanych** (`testy.c`, `cl_main.c`, `cl_user.h`, `cl_harness.h`, `cl_startup.c`) były
  po cichu zastępowane przez pliki harnessu. „+ plik” ich nie przyjmuje, a import dodaje je jako `user_…`
  z poprawionymi `#include`.
- **Pusty projekt po przykładzie „irq”** miał włączone przerwania (SysTick 1 kHz bez procedury w kodzie), więc
  dłuższa funkcja kończyła się HardFault. Przerwania z przykładu wyłączają się też w pustym projekcie, a emulator
  nie podpina SysTick, gdy program go nie definiuje. „+ wariant” kopiuje też rdzeń przypięty do wariantu.
- **Generator harnessu** (przegląd całej aplikacji po zgłoszeniu zmiany nazwy):
  - typy z nagłówków z blokiem `extern "C" { … }` są widoczne (wcześniej bufory dostawały zera, a wyjścia float
    były porównywane bajt po bajcie);
  - nazwy zmiennych harnessu z nazw parametrów już się nie powtarzają (`x` / `x_p`, `n_v` / `n`, `state` /
    `state_init`: wcześniej złe wyjście albo błąd kompilacji);
  - typ wyniku za makrem atrybutów (`RAMFUNC`, `FAST_CODE`), pustym makrem, `[[…]]` czy `_Noreturn` jest rozpoznawany
    poprawnie (wcześniej `double` był obcinany do `int32_t`);
  - stałe i długości liczone jak w C: dzielenie całkowite, liczby ósemkowe, szesnastkowe, binarne i znakowe,
    przesunięcia i operatory bitowe (`n - n/2`, `010`, `1 << LOG2N`); wartość parametru może być tylko nazwą, którą
    widzi `cl_main.c` (makro, stała), a nie polem struktury;
  - definicje K&R, funkcje zwracające wskaźnik na funkcję i `#ifdef` w liście parametrów nie wklejają już ciał funkcji
    do `cl_user.h`;
  - `testy.c` dołącza `<math.h>` i `<string.h>` tylko dla testów, które ich używają; funkcje i zmienne o nazwach
    z biblioteki C (`y1`, `j0`, `index`, `log2`, `gamma`, `round`…) nie gryzą się z jej nagłówkami w plikach
    generowanych, także gdy dołącza je nagłówek z projektu (bez ostrzeżeń GCC w `cl_user.h`);
  - własne `typedef` dla `uint32_t` i `q31_t` działają, także w nagłówku dołączanym przez kod albo tylko przez
    `testy.c`;
  - struktury z polem `const` i z tablicą elastyczną się kompilują (wypełnianie i zwracany wynik);
  - funkcje z plików C++ linkują się z harnessem (`extern "C"`), także gdy nagłówek deklaruje je bez `extern "C"`,
    a własny `main()` w kodzie nie daje „multiple definition”;
  - tabela testów jest w `testy.c`: test wyłączony przez `#if` jest pomijany, a ręczny harness widzi nowe testy;
  - wypełnienie „impuls” dla typów bez znaku daje zera, a nie środek zakresu.
- **Wyniki i analiza:**
  - po zmianie projektu albo liczby benchmarków zakładki z wynikami nie są już puste (wybór benchmarku jest odnajdywany
    po nazwie albo przycinany); buildy bez pomiaru albo z 0 cyklami dostają wyjaśnienie zamiast pustej zakładki;
  - wnioski odświeżają się po zmianie tolerancji, buildu odniesienia, zegara i modelu rdzenia; zakładka ELF pokazuje
    nowy przebieg emulatora po „Przelicz”;
  - przeciążenie przerwaniami nie jest liczone jako nieudany build, a błąd w emulatorze (np. HardFault) nie jest
    opisywany jako błąd kompilatora;
  - Porównanie: przy różnych rdzeniach ranking, „vs baza”, wykresy i nagłówek liczą czas, a nie cykle; -flto
    i soft-float są zestawiane tylko w parach z tym samym rdzeniem, poziomem optymalizacji i flagami; tak samo panel
    „Ostatni wynik” w zakładce Kod;
  - procent przestojów jest taki sam w Porównaniu, Analizie i Potoku (tam był „Przestoje + skoki” bez wejścia
    do przerwań i braku pary dual-issue), a przerwania nie są liczone dwa razy;
  - rady o soft-float, FPU, pobieraniu instrukcji i przerwaniach podają liczby z modelu wybranego rdzenia
    i uwzględniają konfigurację soft-float; eksperyment G4 (ART, CCM) jest tylko dla M4/M33;
  - brak fałszywych zwycięzców przy remisie, „×1,0”, zysku −0 % rozmiaru i „∞” przy 0 cyklach; jeden build ma osobny
    opis wyjść;
  - porównanie wyjść: −0 i +0 są rozróżniane, Inf nie jest bliskie FLT_MAX, oczekiwana wartość jest dopasowana do typu;
  - wyjścia typu enum i struktury z polem enum są porównywalne między GCC i clangiem: GCC dla arm-none-eabi skraca
    enum do 1–2 bajtów, clang ma 4, więc bufory enumów idą element po elemencie w typie wybranym przez kompilator,
    a takie struktury pole po polu (wcześniej wynik „różne” albo zły rozmiar); enum 64-bitowy też działa;
  - poprawna odmiana liczebników (1 build, 2 buildy, 5 buildów; cykl, cykle, cykli), także w opisie przeciążenia
    przerwaniami i w poradach;
  - podpowiedź „restrict” dopisuje słowo w miejscu: `#ifdef` i komentarze w liście parametrów zostają (wcześniej
    znikały), tablica dostaje `x[restrict]`, plik C++ `__restrict`, a definicja K&R nie jest przepisywana.
- **Pliki ELF:**
  - uszkodzona sekcja `.ARM.attributes` albo `.debug_line` nie zawiesza już karty;
  - linie kodu usuniętego przez `--gc-sections` nie nakładają się na prawdziwe funkcje, gdy flash zaczyna się od 0;
  - funkcje kopiowane do RAM (`.RamFunc`, ITCM) są analizowane z prawdziwego kodu, a nie jako zera, a emulator nie
    zajmuje już ok. 1 GB pamięci, gdy kod leży i we flashu, i w RAM;
  - jeden ELF, którego analiza się nie udała, dostaje znacznik „błąd analizy” i nie psuje karty;
  - plik `.o`, ucięty albo uszkodzony ELF daje jasny komunikat po polsku; ELF po strip wczytuje się z ostrzeżeniem;
  - funkcje z rozmiarem 0 (np. z asemblera) i funkcje `$Sub$$…`/`$Ven$…` nie znikają już z analizy;
  - skompresowane sekcje debug (zlib, `.zdebug`) są rozpakowywane; przy zstd jest podpowiedź
    `objcopy --decompress-debug-sections` zamiast „dodaj -g”;
  - duże pliki ELF analizują się ponad 2× szybciej i zajmują ponad 2× mniej pamięci (ELF 20 MB: ok. 1,1 GB → 0,5 GB);
    analiza idzie w tle z paskiem postępu, więc strona się nie zawiesza;
  - lista „Build z porównania” w zakładce ELF obejmuje też buildy z 0 cykli, bez okna pomiaru i z przeciążeniem
    przerwaniami;
  - `.data` z funkcjami w RAM nie jest liczone jako kod, a zapisywalna tablica wektorów we flashu jako RAM;
  - kod z pico-sdk, PlatformIO i rdzenia Arduino trafia do SDK, a aplikacja w drzewie Zephyra nie jest liczona jako
    middleware; Armv7-A/R nie jest opisywany jako Armv7-M; ELF z `-gsplit-dwarf` jest rozpoznawany.
- **Helper:**
  - własna ścieżka do GCC bez prawa wykonania albo z programem dla innego systemu nie wyłącza już helpera; ścieżka jest
    sprawdzana przed zapisaniem, a zapisaną można usunąć w Ustawieniach („Dodane ręcznie”);
  - błąd uruchomienia programu mówi, czego brakuje: programu, folderu roboczego, prawa wykonania albo formatu pliku;
  - ustawienia są zapisywane atomowo i pod blokadą (równoczesne zmiany nie gubią ścieżek kompilatorów), a uszkodzony
    plik konfiguracji zostaje zachowany jako `cortexlab_config.json.bad-<czas>`;
  - pliki o długich nazwach są kompilowane i znajdowane przez `#include`;
  - wiszące dowiązanie `compile_commands.json` nie psuje przeglądarki folderów ani skanowania projektu; projekty
    STM32CubeIDE ze ścieżkami z literą dysku i polecenia z ccache/sccache/distcc są rozpoznawane;
  - dodatkowe flagi na Windows zachowują ukośniki wsteczne w ścieżkach (`-I C:\Users\…\inc`);
  - przerwane pobieranie GCC jest wykrywane, nieudane rozpakowanie nie zostawia niepełnego kompilatora, a opis
    problemu z GCC zawiera komunikat kompilatora;
  - przekroczenie czasu kompilacji zatrzymuje też procesy potomne (cc1, lto1); Ctrl+C albo SIGTERM kończy helpera
    od razu i zatrzymuje kompilacje w toku (wcześniej helper czekał na wszystkie zakolejkowane);
  - pliki robocze są w prywatnym folderze użytkownika (`…/cortexlab-<uid>`, prawa 0700), stare zadania są usuwane,
    dwa jednoczesne autotesty kompilatora nie kasują sobie plików, a pamięć podręczna CMSIS-DSP uwzględnia wersję
    źródeł;
  - kod C++ z funkcjami wirtualnymi, `new`/`delete` i obiektami globalnymi linkuje się (`g++`); dla clang i GCC bez
    libstdc++ jest jasny komunikat;
  - serwer odrzuca ujemny albo zbyt duży `Content-Length` i niepoprawny nagłówek Origin zamiast się zawieszać;
    na Windows lista dysków obejmuje litery A–Z.
- **GCC ze starszym asemblerem a Helium.** GNU as 2.39–2.42 (np. GCC 13.2 z Ubuntu 24.04, Arm GNU Toolchain
  12.2–13.3) źle koduje dwie instrukcje MVE: VQSHRNB/VQSHRUNB jako zaokrąglające VQRSHRNB/VQRSHRUNB, a VCVTB/VCVTT
  .F16.F32 na rejestrach Q jako słowo niezdefiniowane. Taki program działa źle także na sprzęcie. CortexLab sprawdza
  asembler przy wykrywaniu toolchainów i ostrzega w Ustawieniach, w logu i po buildzie dla Cortex-M55, a komunikat
  emulatora o niezdefiniowanej instrukcji podaje przyczynę. Test `t_mve` pomija takie GCC.
- Testy przechodzą z narzędziami Ubuntu 24.04 (CI): build programu płytki nie podaje clangowi 18 zbędnej flagi
  `-nostartfiles`, a test pętli sprzętowych M55 porównuje dekoder z GNU objdump tego samego pliku, zamiast zakładać,
  że GCC wygeneruje DLS/LE (GCC 13 przy `-Os` ich nie generuje).

### Znane ograniczenia

- 32-bitowe instrukcje pamięci i FPU pod adresem 4n+2: model ich nie liczy (Analiza podaje górną granicę).
- CCM SRAM: +1 cykl w części dostępów; zapisy do PPB tuż przed dostępem do SRAM +1–2.
- Wyjątki przy 170 MHz z ART: 133 ze 178 pozycji (było 139): I-cache ART wymienia linie inaczej niż LRU modelu.
- MVE (Helium): wektorowe instrukcje FP nie ustawiają skumulowanych flag FPSCR; FP16 (FZ16, VCVT stałoprzecinkowe
  do f16) według pseudokodu Arm, niesprawdzone na sprzęcie.
- Unia z polem enum jest porównywana bajt po bajcie. GCC dla arm-none-eabi i clang dają jej różny rozmiar
  i zawartość (zapis enuma zmienia 1 albo 4 bajty), więc wynik między nimi może się różnić; to cecha kompilatorów.

### Zmienione

- Nawigacja: pionowy panel zakładek z ikonami w grupach zamiast poziomego paska; zwijany do ikon, a poniżej 900 px
  znów poziomy. Przycisk „Kompiluj i porównaj” i postęp kompilacji są w nagłówku na każdej zakładce.
- Stopka i nagłówek pokazują wersję aplikacji.

## [2.5.0] - 2026-12-10

Cały program sprawdzony ponownie z dokumentacją procesorów (TRM, podręczniki architektury Armv6-M/v7-M/v8-M,
Software Optimization Guide M55, ABI Arm, DWARF, RM0440): poprawione czasy przerwań i kilku instrukcji, semantyka
wyjątków i FPU, dekoder, Helium, analiza ELF-a, sugestie i treści. Nowy program testowy na NUCLEO-G474RE porównuje
z emulatorem czasy instrukcji, pamięci flash, przerwań i prawdziwych funkcji; model Cortex-M4 jest z nim zgodny
w 91 z 91 przypadków kalibracji przy 0 WS, a sumy kontrolne wszystkich funkcji testowych i wyniki 2622 testów instrukcji
zgadzają się z płytką (poza tym, czego emulator z założenia nie liczy: flagi wyjątków FPSCR, tryby zaokrąglania,
FZ i DN).

### Dodane

- Kalibracja na NUCLEO-G474RE jednym programem (`python3 tests/calib/board/build.py --board nucleo-g474re`;
  `board.py` wybiera go sam po DEV_ID 0x469). Fazy:
  - przypadki kalibracji przy 16 MHz (0 WS, z ART i bez) oraz przy 170 MHz (4 WS z ART i bez, kod z CCM i SRAM1);
  - czasy przerwań (wejście, wyjście, tail-chaining, wywłaszczanie, leniwe odkładanie FPU, ASPEN, SysTick);
  - 14 wywołań kerneli w C i CMSIS-DSP z sumami kontrolnymi (`arm_fir_f32` także z 8 i 24 współczynnikami);
  - 307 przypadków dodatkowych (`tests/calib/board/g474_cases.h`) przy 16 MHz i 170 MHz z ART i bez: LDRD/STRD,
    LDM/STM, TBB/TBH, niewyrównane zapisy, stałe we flashu, dane w CCM SRAM, SRAM2 i PPB, bariery, VMRS, odmiany
    VFMA i dane szczególne FPU (subnormalne, NaN, nieskończoności), fragmenty pętli kerneli i ciągi 32-bitowych
    instrukcji pod 4n i 4n+2;
  - wyjątki także przy 170 MHz, z nowymi pozycjami (późne zgłoszenie, zgłoszenie tuż przed powrotem, PendSV przez
    ICSR, SysTick w trakcie UDIV, LDM i VDIV);
  - test funkcjonalny: 2622 testy instrukcji (rejestry, APSR, FPSCR) z `g474_func.S` porównane słowo po słowie
    z emulatorem (`gen_func.py`, `func_compare.py`): 2252 zgodne w całości, 370 różni się tylko polami, których
    emulator z założenia nie liczy, nieoczekiwanych różnic 0.

  Każda faza jest porównana z emulatorem uruchomionym na tym samym pliku ELF.
- Wyniki programu płytki także na wirtualnym porcie COM ST-LINK: czytelne podsumowanie i zrzut z CRC32. Opcje
  `board.py`: `--uart-log PLIK` (zapisany log terminala, np. po wgraniu przez STM32CubeProgrammer albo przeciągnięciu
  `.bin`) i `--uart PORT`. Dioda LD2 pokazuje postęp, koniec i błąd; przycisk B1 wypisuje wyniki ponownie.
- `board.py --simulate --board nucleo-g474re`: cały program płytki w emulatorze z modelem używanych peryferiów
  STM32G4 i parametrami modelu dla każdej fazy. Blok wyników w wersji 2 (opisy faz, zegar, skrót programu);
  bloki wersji 1 są dalej czytane.
- `tests/firmware/disasm_diff.js`: porównanie deasemblacji emulatora z GNU objdump albo llvm-objdump na ELF-ach.

### Poprawione

**Model czasowy i przerwania**

- Powrót z przerwania na Cortex-M4 trwa 10 cykli (było 12), z ramką FPU 27 (TRM M4 3.9.2); wejście bez leniwego
  odkładania z kontekstem FPU 29. Koszt zapisu rejestrów FPU w statystykach narzutu liczony raz (był doliczany
  podwójnie przy FPCCR.LSPEN = 0). Zakładka Przerwania podaje źródło kosztu powrotu i ramki FPU dla M3/M4.
- Późne zgłoszenie o wyższym priorytecie przejmuje rozpoczęte wejście bez drugiej ramki, a zgłoszenie w czasie
  powrotu przechodzi przez tail-chaining (było: pełne zagnieżdżone wejście albo wyjście + wejście); zapis leniwy FPU
  wyzwala także procedura wywłaszczająca; tail-chaining zeruje CONTROL.FPCA.
- M3: SMLAL o cykl dłuższe od UMLAL (UMLAL 4/6, SMLAL 5/7), próg wcześniejszego zakończenia długich mnożeń
  |x| < 2¹⁶ według TRM; dzielenie przez 0 na M3/M4/M33 trwa minimum (2 cykle); czas SDIV/UDIV liczony z dzielnej
  także dla `sdiv r0, r0, r1` (wcześniej z ilorazu).
- Cortex-M7: poprawnie przewidziany niewykonany skok warunkowy (`B<war>`, CBZ/CBNZ) idzie w parze z następną
  instrukcją (TRM M7, tabela 3-3, ACTLR.DISDI).
- Cache M7 i M55: instrukcji dwudrożny, danych czterodrożny, linia 32 B (TRM M7 5.9, TRM M55 10.9) zamiast
  w pełni asocjacyjnego; model „cache” pokazuje chybienia z konfliktu zbiorów.
- Cortex-M55: tryb „bez potoku” liczy 5 etapów dla instrukcji FPU i Helium (SOG 2.2); startup włącza bufor pętli
  i skoków (CCR.LOB, po resecie wyłączony; TRM M55 5.6, jak `SystemInit` w CMSIS), więc kod uruchomiony na płytce
  działa tak, jak liczy model.
- Źródła parametrów w Ustawieniach: wyjście z przerwania M3/M4, ramka FPU M4, skoki M3 i czasy FPU M4 oznaczone
  „TRM”; wartości M7 zmierzone i z GCC oznaczone zgodnie z pochodzeniem; założenia M55 (m.in. wejście w przerwanie)
  nie są już oznaczone jako dane Arm.
- Modele rdzeni zapamiętane w przeglądarce i w projektach z wcześniejszych wersji są zastępowane poprawionymi
  wartościami (wersja modelu 4); własne zmiany parametrów w Ustawieniach trzeba wprowadzić ponownie.

**Kalibracja na płytce** (pomiar NUCLEO-G474RE, Cortex-M4F r0p1:
`tests/calib/measurements/nucleo_g474re_2026-12-10.md`, opis przebiegu testów w
`nucleo_g474re_2026-12-10_sprawozdanie.md`; M33 dostaje te wartości jako założenie, jak resztę czasów M4)

- STR z przesunięciem stałym i VSTR zaraz po odczycie trwają 0 cykli (TRM M3 3.3.2, M4 3.3.3; LDR + STR 2 cykle,
  było 3), także na M3. Na M4 odczyty z zapisem bazy (`ldrh r0, [r3, #2]!`) nakładają się jak inne: pętla
  `dot_q15_c` wychodziła o 255 cykli za wolno, teraz różnica to 1 cykl.
- VMOV między rejestrem rdzenia a rejestrem S trwa 1 cykl (tabela TRM M4 7-1 podaje 2). UDIV/SDIV na M4 trwa
  4 + ⌈q/4⌉ cykli, gdzie q to długość ilorazu w bitach (1000/7: 6, było 4; 0xFFFFFFFF/3: 12, było 10), przy ilorazie 0
  3 cykle.
- Przerwania na M3/M4/M33: wejście liczone od początku CPSIE i albo MSR, a 4 bajty instrukcji po nich wykonują się
  jeszcze przed procedurą (AN321 4.7; CPSID już nie). Powrót i tail-chaining liczone od początku BX LR: sama
  instrukcja i napełnienie potoku mieszczą się w 10 i 6 cyklach z TRM (na M4 od startu BX LR do wątku 10 cykli,
  było 12).
  Leniwy zapis FPU trwa 19 cykli (było 17). POP {pc} do 32-bitowej instrukcji pod 4n+2 jest o cykl dłuższy niż do 4n;
  po ISB 32-bitowa instrukcja pod 4n+2 też płaci tę karę.
- Odczyt z obszaru PPB (DWT_CYCCNT, SysTick) czeka na poprzedni zapis i trwa cykl dłużej; emulowany CYCCNT podaje
  czas, w którym odczyt naprawdę startuje.
- Zestaw kalibracyjny: 10 nowych przypadków (STR po LDR, dzielenie, dwa odczyty z zapisem bazy, VMOV par rejestrów
  i połówek D, VSTR + VLDR). Faza G mierzy okno po CPSIE/MSR, powrót przez POP {r4, pc} i wyrównanie adresu powrotu,
  a kod jej sekwencji jest przypięty do adresów. Na płytce zgadza się 91 z 91 przypadków przy 0 WS, przy 170 MHz z ART
  i z kodem w CCM.
- Druga seria pomiarów (przypadki dodatkowe i rozszerzona faza G) dała reguły, które model M4 liczy teraz
  (parametry w `timing.js`, źródło „pomiary”):
  - baza zapisana przez `LDR r0, [r3], #4` od razu jest adresem następnego odczytu (`wbAgu`); niewyrównany zapis
    kosztuje jak odczyt (`stUnalLd`);
  - wykonany CBZ/CBNZ 3 cykle (`cbP`), STR + DSB 3 (`dsbSt`), WFI/WFE bez uśpienia 2 (`wfiCycles`), VMRS czeka
    na wynik arytmetyki FPU (`vmrsWait`);
  - po zapisie do PPB instrukcja zapisująca rejestr czeka cykl (`ppbSt`); skok, który czekał za VSTMIA/VLDMIA, nie
    płaci kary za cel pod 4n+2 (`brSpec`): pętla `matmul_f32_c` była w modelu o 131 cykli za wolna, teraz +1;
  - przerwania: przyjęcie w środku instrukcji (UDIV/SDIV przerwane, LDM/STM wykonane ponownie; `irqAtPend`), PendSV
    ustawiony przez ICSR po następnej instrukcji (`ppbPend`), start SysTick (`stStart`), późne zgłoszenie 8 cykli po
    przyjściu (`irqLate`, `lateCut`, `firstCut`), zgłoszenie tuż przed BX LR obsługiwane przez tail-chaining
    (`retLook`).

  Faza G: 158 ze 162 pozycji zgodnych, przypadki dodatkowe przy 16 MHz: 261 z 307. Kernele w C przy 16 MHz różnią
  się od emulatora o 1–2 cykle (`biquad_f32_c` o 13). Czego model nie liczy (32-bitowe odczyty i zapisy pod 4n+2, które
  dają +57 do +248 cykli w funkcjach CMSIS-DSP, przejścia między pamięciami STM32G4, przepustowość flasha przy
  170 MHz), opisuje `docs/timing-model.md`, „Niepewności”.
- Ustawienia: nowy parametr „leniwe odłożenie FPU w ISR” (`irqLazySave`), wartości z płytki mają źródło „pomiary”.
  Opisy LDR, STR, SDIV, VMOV i VLDR oraz lekcja o przerwaniach podają zmierzone czasy. Dokumentacja: nowe reguły,
  zachowanie flasha bez ART i kodu w SRAM przy 170 MHz, otwarte pytania (`docs/timing-model.md`), pomiar, AN321
  i sprzeczności z TRM (`docs/SOURCES.md`), tabele i faza G (`docs/calibration.md`).

**Emulator i dekoder**

- Skok do adresu z bitem 0 = 0 (BX, BLX, POP/LDM/LDR do PC, wektor przerwania) kończy się jak na sprzęcie błędem
  INVSTATE (UsageFault, na M0 HardFault); powrót z wyjątku rozpoznaje tylko BX i ładowanie PC, a EXC_RETURN z bitem
  0 = 0 to INVPC.
- M33 i M55: LR w procedurze obsługi ma wartości Armv8-M bez TrustZone (0xFFFFFFB8, 0xFFFFFFBC, 0xFFFFFFA8…);
  powrót z wyjątku kasuje FAULTMASK; SVC przy PRIMASK = 1 to HardFault.
- Pierwsza instrukcja FPU lub Helium w przerwaniu tworzy nowy kontekst FP (FPSCR z FPDSCR, VPR = 0, LTPSIZE = 4)
  zgodnie z FPCCR.ASPEN: instrukcje wektorowe w przerwaniu nie dziedziczą predykacji przerwanego kodu, a pętla `le`
  w przerwaniu wewnątrz pętli z predykcją ogona nie kończy się fałszywym INVSTATE.
- Rejestr CCR (DIV_0_TRP, UNALIGN_TRP, wartości resetu rdzeni) i FPDSCR; tryb nieuprzywilejowany: MSR i CPS nie
  zmieniają masek, stosów ani CONTROL; Cortex-M0 nie ma nPRIV. VRINTR i VRINTX zaokrąglają według FPSCR.RMode.
- Dekoder: CLREX na M0/M0+, LDR/STR z P = 0 i W = 0, VSEL i VRINTA/N/P/M z niedozwolonymi bitami oraz LDM/STM.W
  z pustą listą są niezdefiniowane; Helium zmiennoprzecinkowe wymaga FPU; komunikat podaje wyjątek, który wziąłby
  rdzeń (UsageFault UNDEFINSTR/NOCP, HardFault na M0). Deasemblacja: `#-0` w przesunięciach, na M55
  `vmov.32 q1[3], r2` jak w llvm-objdump.
- Helium: VLD2/VLD4/VST2/VST4 wymagają tylko wyrównania elementu (DDI0553B.z B7.6) — `vld2q_s8`/`vst2q_s8`
  z adresu nieparzystego i `vld4q_s16` z adresu podzielnego tylko przez 2 nie kończą się już fałszywym UsageFault;
  VCTP z bitem 0 = 0 jest niezdefiniowane.

**Analiza ELF-a, sugestie, budowanie**

- Analiza ELF-a z clangiem: wiersze programu linii DWARF 5 przed pierwszą zmianą pliku trafiały do pliku 0 zamiast 1
  (DWARF 5, 6.2.2), więc kod bywał przypisany do złego pliku; kod wstawiony przez LTO jest klasyfikowany według
  pliku jednostki.
- Atrybuty budowania: znaczniki nieużywane przez CortexLab (dostawcy, Tag_compatibility) są pomijane według typów
  z Addenda do ABI Arm i nie psują odczytu rdzenia, FPU i DSP; build GCC dla Cortex-M7 (Armv7E-M z FPv5) nie jest
  już brany za M4.
- Wskazówki o FPU i DSP biorą się z atrybutów buildu: M7 z `-mfloat-abi=soft`, double na FPU tylko float i M33 bez
  DSP dostają właściwy opis; konwersje long long ↔ float/double (`__aeabi_l2f`, `__aeabi_d2lz`…) nie są już
  „programowym float” (VCVT zamienia tylko liczby 32-bitowe); rozpoznawane są porównania `__aeabi_cdcmp*`/`cfcmp*`.
- Klasyfikacja kodu: newlib ze ścieżek `newlib-cygwin` i `newlib_lock_glue.c` oraz runtime CortexLab dla clanga to
  biblioteka.
- Sugestie przepisania pętli nie zmieniają już wyniku: zachowują typ akumulatora i deklarację zmiennej pętli, SMLAD
  tylko dla danych ze znakiem, rozwinięcie tylko przy stałej granicy pętli; zamiana na CMSIS-DSP tylko dla funkcji,
  która jest samą pętlą.
- `printf` z `%f` przez `vsnprintf`/`vfprintf` (np. własna funkcja log w innym pliku) działa w buildach GCC, a znak
  procentu w komentarzu nie powiększa już kodu. Zastępcze `__SMUAD` na rdzeniach bez DSP nie ma niezdefiniowanego
  przepełnienia dla 0x8000·0x8000.

**Treści**

- Katalog CMSIS-DSP pokazuje API dla Cortex-M: generator pomijał gałęzie `ARM_MATH_NEON` nagłówków, więc 31 funkcji
  (m.in. `arm_cfft_f32`, `arm_rfft_fast_f32`, `arm_rfft_q15/q31`, `arm_mfcc_*`) miało sygnatury z Cortex-A, a katalog
  zawierał funkcję tylko dla Neon. Funkcje dostępne tylko w wersji Helium są oznaczone, opisy i parametry FFT
  uzupełnione.
- Opis instrukcji: formy Thumb-2 przy instrukcjach ARMv6-M oznaczone „M3+” (`LDR [Rn, Rm, LSL #n]`, `CPSID f`,
  `LDMDB/STMDB`), przykład `VCMP` z `BMI` zamiast `BLT` (BLT skacze też dla NaN), uwaga o bicie `CCR.LOB` przy `LE`,
  F64 także na M55, poprawione flagi SADD16/SHADD16 i SMUAD, UDF, NOP, CSEL (clang vs GCC 14).
- Lekcje: przerwania z osobnymi wierszami M3 i M4 według TRM (M55 oznaczony jako szacunek); M55: takt Helium
  (64 bity) a beat (32 bity), potok 4 etapy (FPU i Helium: 5), autowektoryzacja Helium w GCC 14 dopiero przy `-O3`
  (clang przy `-O2`); M33: TrustZone, DSP i FPU są opcjonalne, model nie liczy ograniczonego dual issue.
- CMSIS-DSP: `arm_dot_prod_f32` na M55 z Helium sumuje w czterech torach wektora (wynik może się różnić w ostatnich
  bitach); wymagania wersji Helium `arm_fir_f32` (stan numTaps + 2·blockSize − 1, współczynniki do wielokrotności 4).
- Opis modelu (`docs/timing-model.md`): wartości EXC_RETURN Armv6-M/v7-M/v8-M, potok M33 (etapy według karty
  katalogowej Arm), czas LDM na M55, ograniczenia FPU (flagi wyjątków nie są ustawiane, także przez Helium).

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
