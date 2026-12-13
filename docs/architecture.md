# Architektura

```
przeglądarka (ui/)                                helper (cortexlab/, Python, tylko biblioteka standardowa)
┌───────────────────────────────────────┐  HTTP  ┌─────────────────────────────────────────────┐
│ widoki, lekcje, sugestie, optymalizator│◄──────►│ server.py   API JSON + pliki statyczne      │
│ app/runner.js  zlecenia, dane demo     │ 127.0.0.1 build.py   harness + kod + CMSIS → ELF    │
│ emu/thumb.js   dekoder i wykonanie     │        │ cmsis.py    potrzebne pliki CMSIS-DSP       │
│ emu/timing.js  modele czasowe rdzeni   │        │ projects.py CMake / CubeIDE / CubeMX         │
│ emu/nvic.js    wyjątki i przerwania    │        │ toolchains.py, provision.py  kompilatory    │
│ emu/machine.js uruchomienie ELF        │        └─────────────────────────────────────────────┘
└───────────────────────────────────────┘
```

Kompilacja odbywa się w helperze, a wszystko inne w przeglądarce. Dzięki temu interfejs działa też bez helpera
(lekcje, opis instrukcji, analiza ELF, gotowe wyniki przykładów), np. jako pojedynczy plik HTML.

## Interfejs (ui/)

Zwykły JavaScript bez bundlera. Każdy plik to funkcja natychmiastowa, która dodaje swój moduł do globalnego obiektu
`CL` (`CL.Thumb`, `CL.Timing`, `CL.Machine`, `CL.Views`…). Kolejność ładowania wyznacza `ui/index.html`.

| Katalog | Pliki | Rola |
|---|---|---|
| `emu/` | `thumb.js` | dekoder Thumb/Thumb-2 (ARMv6-M, ARMv7E-M z DSP, FPv4-SP, FPv5-DP, ARMv8-M Mainline, Armv8.1-M: pętle LE/LETP) i wykonanie instrukcji |
| | `mve_tab.js`, `mve.js` | Helium (MVE) i pozostałe instrukcje Armv8.1-M: tablica kodowań generowana z opisu instrukcji LLVM (`tools/gen_mve.py`) i semantyka (predykacja VPT, LETP, float32/float16, gather/scatter) |
| | `elf.js` | parser ELF32, symbole (z plikiem źródłowym z `STT_FILE`), linie DWARF (v2–v5), jednostki kompilacji z `.debug_info` (nazwa, katalog, `DW_AT_producer`), statystyki rozmiaru |
| | `timing.js` | modele czasowe rdzeni, predykcja skoków, pamięć, tryby potoku |
| | `nvic.js` | wyjątki, NVIC, SysTick, symulowane źródła przerwań, raport |
| | `machine.js` | mapa pamięci, rejestry systemowe, uruchomienie programu, protokół harnessu, profil |
| `app/` | `main.js` | stan aplikacji, nawigacja, uruchamianie porównań |
| | `shell.js` | powłoka interfejsu: panel zakładek w grupach z ikonami, paleta poleceń (Ctrl+K, `CL.Shell.search`), motyw jasny i ciemny, skróty klawiszowe, numer wersji (`CL.VERSION`) |
| | `insights.js` | silnik wniosków bez interfejsu (`CL.Insights`): ranking i front Pareto, pary buildów, przestoje, rodzaje instrukcji, funkcje i pętle, cele skoków pod 4n+2, instrukcje pamięci i FPU pod 4n+2 (górna granica kary, pętle do przesunięcia), eksperymenty „co jeśli” (ten sam ELF z kopią modelu rdzenia), pewność modelu, lista wniosków |
| | `views4.js` | zakładki Przegląd i Analiza |
| | `accuracy.js` | tryb dokładności bez interfejsu (`CL.Acc`): plan argumentów (role, formaty Q, zakresy), harness `cl_main.c` z pętlą `CL_ACC_NEXT`/`CL_ACC_DONE`, dane iteracji z generatora zależnego tylko od ziarna i numeru iteracji, wejścia wzorca, szablon wzorca, program `cl_acc_host.c` dla komputera |
| | `acc_worker.js` | Web Worker trybu dokładności: wykonuje w emulatorze całe iteracje z przydzielonego zakresu (`CL.Machine.loop`) i liczy wejścia wzorca; bez wątków liczy wątek główny |
| | `views5.js` | zakładka Dokładność (`CL.AccView`): wzorzec, dane i formaty, wybór implementacji, przebieg w trzech etapach, wyniki z histogramami, błędem według elementu i najgorszym przypadkiem |
| | `projects.js` | projekty w `localStorage`, projekt otwarty w karcie w `sessionStorage`, ostrzeżenia o innej karcie (`storage`, `BroadcastChannel`), eksport i import `.json`, import plików `.c`/`.h` |
| | `outputs.js` | zakładka Wyjścia: zgodność wyjść wszystkich buildów (klasy z `runner.js`), podgląd wartości, tekstu i plików |
| | `runner.js` | komunikacja z helperem, dane demo, metryki, porównanie wyjść (dopasowanie, klasy różnic, tekst) |
| | `harness.js`, `cparse.js` | generowanie `main()` z sygnatury funkcji, lekki parser C |
| | `views*.js`, `pipeline.js`, `charts.js`, `editor.js` | widoki zakładek |
| | `trace_worker.js` | Web Worker emulacji w tle: przebiegi buildów w puli (`R.analyzeAsync`, najwyżej 6 wątków, wyniki jak `R.analyze`) i ślad zakładki Potok (`R.traceSpanAsync`, `TraceBuf.pack`/`unpack`). W wersji jednoplikowej wątek powstaje z Bloba: `tools/build_standalone.py` zapisuje treść wątku w `<script type="text/plain" id="cl-trace-worker">`, a skrypty emulatora mają `data-cl-src`. Bez wątków przebiegi i ślad liczą się synchronicznie (`R.analyze`, `R.traceSpan`) |
| | `elfan.js` | analiza ELF bez interfejsu: kategorie funkcji, bloki podstawowe, dominatory i pętle naturalne, koszt bloków z modelu potoku, koszt linii C, reguły sugestii na kodzie maszynowym |
| | `elfview.js` | zakładka ELF: skład kodu, rankingi, gorące miejsca, widok funkcji w C/asm, źródła z folderu albo helpera |
| | `lessons.js`, `examples.js`, `suggest.js`, `optimizer.js` | lekcje, przykłady, reguły sugestii, Optymalizator |
| `data/` | `isa.js`, `cmsis_catalog.js` | opis instrukcji, katalog CMSIS-DSP |

Pliki generowane (nie edytuj ręcznie): `ui/js/demo_data.js`, `ui/js/app/lessons_data.js`,
`ui/js/data/cmsis_catalog.js`. Sposób generowania: [development.md](development.md).

## Helper (cortexlab/)

| Moduł | Rola |
|---|---|
| `cli.py`, `__main__.py` | wiersz poleceń: serwer albo `--get-gcc` |
| `server.py` | serwer HTTP: pliki interfejsu i API |
| `toolchains.py` | wykrywanie GCC (PATH, CubeIDE, CubeCLT, Arm GNU Toolchain, `toolchains/`) i clanga |
| `provision.py` | pobieranie GCC na żądanie użytkownika, SHA-256, bezpieczne rozpakowanie |
| `flags.py`, `cores.py` | flagi kompilatora dla konfiguracji i rdzenia |
| `build.py` | build benchmarku (harness + kod + CMSIS-DSP), build fragmentów z UI |
| `cmsis.py` | indeks symboli CMSIS-DSP i kompilacja potrzebnych plików z pamięcią podręczną |
| `projects.py` | import projektów i ich buildy |
| `selftest.py` | autotest kompilatora |
| `accuracy.py` | tryb dokładności: sprawdzenie i kompilacja wzorca kompilatorem komputera (`cl_real` = `__float128`, wymuszony prototyp), zapis przesłanych danych, wzorzec w kawałkach iteracji równolegle na wszystkich rdzeniach, scalanie statystyk (Welford/Chan) i histogramów |
| `jobs.py` | zadania w tle (postęp, log, anulowanie) |
| `settings.py`, `paths.py`, `procs.py` | ustawienia użytkownika, ścieżki, uruchamianie procesów |

### API

Odpowiedzi API to JSON, poza `/api/files` (plik ELF) i `/runtime` (pliki tekstowe). `/api/acc/blob` przyjmuje
surowe bajty zamiast JSON. Zapytania POST muszą mieć nagłówek `X-CortexLab: 1` (patrz [SECURITY.md](../SECURITY.md)).

| Metoda i ścieżka | Opis |
|---|---|
| `GET /api/status[?refresh=1]` | wersja, kompilatory, domyślny kompilator, rdzenie, stan pobierania GCC, CMSIS-DSP |
| `POST /api/build/fragment` | buildy wariantów × konfiguracji; zwraca zadanie |
| `GET /api/jobs/<id>` | stan zadania (postęp, log, wynik) |
| `POST /api/jobs/<id>/cancel` | anulowanie zadania |
| `GET /api/files/<job>/<plik>` | ELF zbudowany w zadaniu |
| `POST /api/project/scan` | rozpoznanie projektu w folderze |
| `POST /api/project/build`, `/api/project/bench` | build całego firmware'u albo benchmark wybranych plików |
| `POST /api/toolchains/add`, `/remove`, `/default`, `/download`, `/selftest` | dodanie ścieżki, usunięcie dodanej ścieżki, wybór domyślnego, pobranie GCC, autotest |
| `POST /api/fs/list`, `/api/fs/read` | przeglądarka folderów i odczyt pliku (do wyboru projektu i kompilatora) |
| `GET /runtime/<plik>` | pliki harnessu (podgląd w UI) |
| `POST /api/acc/check` | kompilacja wzorca trybu dokładności na komputerze; zwraca zadanie (precyzja `cl_real`, błędy kompilatora) |
| `POST /api/acc/blob?sid&name&offset` | surowe bajty danych sesji: wejścia wzorca `in_<g>.bin` i wyniki implementacji `f1_<k>.bin`, w kawałkach do 8 MB |
| `POST /api/acc/run` | wzorzec na przesłanych wejściach i statystyki e = f1 − f0 dla każdego elementu każdego wyjścia; zwraca zadanie |
| `POST /api/acc/drop` | usunięcie danych sesji |

Żądanie buildu:

```json
{
  "variants": [{ "id": "A", "name": "Oryginał", "core": "m4", "only": ["O2_hard"], "files": { "kod.c": "…", "cl_main.c": "…" } }],
  "configs": [{ "id": "O2_hard", "core": "m4", "opt": "O2", "lto": false, "fpu": "hard", "flags": "" }],
  "toolchain": "gcc:1a2b3c4d"
}
```

## Harness i protokół z emulatorem

Benchmark to program z `runtime/cl_startup.c`, `runtime/cl_harness.c`, kodem użytkownika i wygenerowanym `main()`,
linkowany skryptem `runtime/cl_link.ld` (flash 0x0800_0000, RAM 0x2000_0000). Z `-DCL_SIM=1` makra harnessu
komunikują się z emulatorem instrukcją `BKPT #kod` z argumentami w R0–R3. Te BKPT nie należą do mierzonego programu
(na płytce w tym miejscu jest odczyt `DWT->CYCCNT`), więc model czasu ich nie widzi: nie kosztują cykli, nie są
liczone jako instrukcje (`run.ins` też ich nie zawiera; jest ich `run.bkpts`) i nie zmieniają stanu potoku.

| Kod | Znaczenie |
|---|---|
| 0x00 / 0x01 | koniec programu / błąd |
| 0x10 / 0x11 | początek / koniec pomiaru (`CL_BENCH_BEGIN`, `CL_BENCH_END`) |
| 0x20 | zapis zmiennej „z zewnątrz” (`SIM_EXTERNAL_WRITE`) |
| 0x30 | wynik sprawdzenia (`EXPECT_*`) |
| 0x40 / 0x41 | początek / koniec testu (`TEST`) |
| 0x50 | wyjście danych (`CL_OUTPUT_*`) |
| 0x60 | komunikat tekstowy (`CL_LOG`) |
| 0x61 / 0x62 / 0x63 | `_write(fd, bufor, długość)` / `_open(nazwa, flagi)` → fd / `_close(fd)`: `printf` i pliki z newlib |
| 0x70 / 0x71 | tryb dokładności: dane następnej iteracji, R0 = 1 albo 0 na końcu (`CL_ACC_NEXT`) / wyniki iteracji gotowe (`CL_ACC_DONE`) |

`cl_harness.c` definiuje słabe (`weak`) `_write`, `_open`, `_close`, `_read`, `_lseek`, `_isatty` i `_fstat`, gdy
kompilator ma newlib, więc własne `syscalls.c` projektu ma pierwszeństwo, a nieużywane funkcje wycina
`--gc-sections`. Emulator zbiera stdout, stderr i zapisane pliki (do 1 MiB każdy) w `run.files`.

Bez `CL_SIM` te same makra mierzą czas licznikiem `DWT->CYCCNT`, więc benchmark można uruchomić na płytce.

### Tryb dokładności

Implementacja f1 jest tym samym kodem co w porównaniu czasu, ale z innym `cl_main.c`. Pętla
`while (CL_ACC_NEXT()) { wywołanie; CL_ACC_DONE(); }` przy każdym `CL_ACC_NEXT` dostaje od emulatora dane kolejnej
iteracji w buforach `cl_acc_*`, a przy `CL_ACC_DONE` emulator odczytuje wyniki. Dane iteracji i pochodzą
z generatora sfc32 z ziarnem zależnym od i, więc dowolny wątek liczy dowolną iterację z tym samym wynikiem.
Przeglądarka dzieli iteracje między Web Workery (`acc_worker.js`): każdy wykonuje całe iteracje, a wiele iteracji
liczy się naraz. Surowe wyniki trafiają do helpera przez `/api/acc/blob`. Wzorzec f0 to program na komputerze:
`runtime/host/cl_ref.h` (typ `cl_real` i funkcje matematyczne w pełnej precyzji), `runtime/host/cl_acc_host.h`
(odczyt danych, statystyki, histogramy), wygenerowany `cl_acc_host.c` i `wzorzec.c` użytkownika. `accuracy.py`
uruchamia go równolegle na kawałkach iteracji i scala statystyki.

### Pomiar benchmarku

Wygenerowany `main()` (`ui/js/app/harness.js`) dla każdej mierzonej funkcji: dane wejściowe są w `.data` (z
„Powtórzeniami” ≥ 2: wzorzec w `.rodata` kopiowany `memcpy` przed każdym przebiegiem), potem
`CL_BENCH_BEGIN(i, "funkcja")`, wywołanie, zapis wyniku do zmiennej `volatile`, `CL_BENCH_END(i)`, a po wszystkich
przebiegach `CL_OUTPUT` wyniku (1 wartość) i buforów wyjściowych (tyle wartości, ile elementów bufora, np. `N`).
Przy kilku zestawach danych (format `v: 2`, domyślnie 3) wzorce wszystkich zestawów są w `.rodata`, a pętla
`for (cl_s …)` ładuje zestaw (`cl_<i>_load(cl_s)`), wywołuje funkcję i wysyła wyjścia z nazwą „f → y [zestaw 2]”.
Mierzony jest zestaw 1 (`if (cl_s == 0)` przy obu znacznikach), a przy „Mierz czas: każdy zestaw” każdy zestaw
z tym samym `i`. Z „Ukryj wartości argumentów” wskaźniki i skalary są czytane ze zmiennych `volatile` tuż przed
wywołaniem. Funkcja referencyjna (`ref`) dostaje po pomiarze te same dane, a jej wyjścia mają dopisek „[ref C]”.
Testy (`cl_run_tests`) wykonują się na końcu, poza pomiarem.

`ui/js/emu/machine.js` daje dla każdej pary BKPT 0x10…0x11 jeden wpis `run.benches`:

- **okno** (`window: {cycles, ins}`): instrukcje wykonane między dwoma BKPT, bez nich samych;
- **zakres pomiaru** (`scope`): `'call'`, gdy w oknie jest wywołanie (BL/BLX z ramki harnessu) funkcji o nazwie
  benchmarku (także klonu `.constprop`/`.isra`/`.part` albo aliasu). Wtedy liczby obejmują samo wywołanie: od pierwszej
  instrukcji funkcji do jej powrotu włącznie, z funkcjami wywoływanymi i przerwaniami w tym czasie; przygotowanie
  argumentów, BL i zapis wyniku to `overhead`. Gdy takiego wywołania nie ma (LTO wstawiło funkcję do `main`, własny
  harness mierzy fragment kodu), `scope` = `'window'` i liczy się całe okno;
- `cycles`, `ins`, `stall`, `branch`, `nonPipe`, `ideal`, `reasons`, `classes`, `irq` (wejścia i wyjścia z przerwań),
  `idle` (WFI) dotyczą zakresu pomiaru; `profile` to cykle własne funkcji, `stats` (`Map` adres →
  `{n, cyc, stall, br, why, pair}`, jak `run.stats`) koszt instrukcji, `irqIns` instrukcje procedur przerwań, wszystko
  w tym samym zakresie. Zachodzi Σ `profile.self` + `irq` + `idle` = `cycles` i Σ `stats.n` = `ins`;
- `trace` (gdy `traceBench`): ślad okna; wpisy ramki harnessu mają `h: 1`.

Zakładka Potok liczy ślad osobno, na żądanie (`R.traceSpan`, opcja `trace` w `Machine.run`): jeden zakres okna
pomiaru (całe okno, n-te wywołanie funkcji `fn` do jej powrotu albo n-te wejście w zakresy adresów `ranges` kodu
wstawionego przez LTO do końca okna), od pozycji `skip` lub adresu `seek`, najwyżej `limit` wierszy. Wynik to
`res.trace`: `TraceBuf` z tablicami typowanymi (adres, start, przestój, wykonanie, skok, koszt `c` jak w profilu,
przyczyna, flagi `TF`, głębokość wywołań), więc ślad z setek tysięcy instrukcji mieści się w pamięci. Pomiar się
nie zmienia; z `halt` program zatrzymuje się zaraz po zapisaniu śladu.

`run.stats` i `run.funcs` dotyczą całego programu (start, dane, testy, wyjścia), a nie benchmarku.

`R.groupBenches` (`ui/js/app/runner.js`) łączy pomiary o tym samym id (surowe zostają w `run.benchRuns`):
`kind` = `'single'` (1 pomiar), `'repeat'` (powtórzenia: ta sama liczba instrukcji poza procedurami przerwań;
pierwszy przebieg to potok zimny, reprezentatywny jest najszybszy z kolejnych) albo `'samples'` (pomiary różnią się
ścieżką programu, np. własny harness mierzy funkcję w pętli po próbkach; reprezentatywny jest pomiar z medianą
cykli). Wszystkie pola wpisu pochodzą z pomiaru reprezentatywnego (`repIndex`); `runs`, `min`, `avg`, `max` i `total`
opisują wszystkie pomiary. `R.trace` i `R.withoutIrq` powtarzają przebieg z tymi samymi opcjami co `R.analyze`.

Tablica przerwań urządzenia jest generowana przy kompilacji w sekcji `.isr_vector.irq` (numery IRQ jak w STM32F4);
emulator mapuje procedury obsługi przez przeszukanie tablicy wektorów.

## Buildy CMSIS-DSP

Gdy kod dołącza `arm_math.h` albo wywołuje `arm_*`, helper:

1. indeksuje symbole biblioteki (definicje funkcji, tablice, funkcje tworzone makrami, np. `arm_cfft_init_256_f32`);
2. kompiluje kod użytkownika i odczytuje jego niezdefiniowane symbole (`nm`, dla GCC z LTO `gcc-nm`);
3. kompiluje tylko pliki biblioteki, które je definiują, i powtarza krok 2, aż zależności się zamkną;
4. przechowuje obiekty w pamięci podręcznej osobno dla każdego kompilatora i zestawu flag.

Biblioteka dostaje te same flagi co kod użytkownika (rdzeń, FPU, `-O`, `-flto`) oraz `-DARM_MATH_LOOPUNROLL`,
jak w domyślnej kompilacji CMSIS-DSP.
