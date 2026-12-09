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
| | `projects.js` | projekty w `localStorage`, projekt otwarty w karcie w `sessionStorage`, ostrzeżenia o innej karcie (`storage`, `BroadcastChannel`), eksport i import `.json`, import plików `.c`/`.h` |
| | `outputs.js` | zakładka Wyjścia: zgodność wyjść wszystkich buildów (klasy z `runner.js`), podgląd wartości, tekstu i plików |
| | `runner.js` | komunikacja z helperem, dane demo, metryki, porównanie wyjść (dopasowanie, klasy różnic, tekst) |
| | `harness.js`, `cparse.js` | generowanie `main()` z sygnatury funkcji, lekki parser C |
| | `views*.js`, `pipeline.js`, `charts.js`, `editor.js` | widoki zakładek |
| | `elfan.js` | analiza ELF bez interfejsu: kategorie funkcji, bloki podstawowe, dominatory i pętle naturalne, koszt bloków z modelu potoku, koszt linii C, reguły sugestii na kodzie maszynowym |
| | `elfview.js` | zakładka ELF: skład kodu, rankingi, gorące miejsca, widok funkcji w C/asm, źródła z folderu albo helpera |
| | `lessons.js`, `examples.js`, `suggest.js`, `optimizer.js` | lekcje, przykłady, reguły sugestii, autooptymalizator |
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
| `jobs.py` | zadania w tle (postęp, log, anulowanie) |
| `settings.py`, `paths.py`, `procs.py` | ustawienia użytkownika, ścieżki, uruchamianie procesów |

### API

Wszystkie odpowiedzi to JSON. Zapytania POST muszą mieć nagłówek `X-CortexLab: 1` (patrz [SECURITY.md](../SECURITY.md)).

| Metoda i ścieżka | Opis |
|---|---|
| `GET /api/status[?refresh=1]` | wersja, kompilatory, domyślny kompilator, rdzenie, stan pobierania GCC, CMSIS-DSP |
| `POST /api/build/fragment` | buildy wariantów × konfiguracji; zwraca zadanie |
| `GET /api/jobs/<id>` | stan zadania (postęp, log, wynik) |
| `POST /api/jobs/<id>/cancel` | anulowanie zadania |
| `GET /api/files/<job>/<plik>` | ELF zbudowany w zadaniu |
| `POST /api/project/scan` | rozpoznanie projektu w folderze |
| `POST /api/project/build`, `/api/project/bench` | build całego firmware'u albo benchmark wybranych plików |
| `POST /api/toolchains/add`, `/default`, `/download`, `/selftest` | dodanie ścieżki, wybór domyślnego, pobranie GCC, autotest |
| `POST /api/fs/list`, `/api/fs/read` | przeglądarka folderów i odczyt pliku (do wyboru projektu i kompilatora) |
| `GET /runtime/<plik>` | pliki harnessu (podgląd w UI) |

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
komunikują się z emulatorem instrukcją `BKPT #kod` z argumentami w R0–R3; emulator nie liczy jej do czasu.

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

`cl_harness.c` definiuje słabe (`weak`) `_write`, `_open`, `_close`, `_read`, `_lseek`, `_isatty` i `_fstat`, gdy
kompilator ma newlib, więc własne `syscalls.c` projektu ma pierwszeństwo, a nieużywane funkcje wycina
`--gc-sections`. Emulator zbiera stdout, stderr i zapisane pliki (do 1 MiB każdy) w `run.files`.

Bez `CL_SIM` te same makra mierzą czas licznikiem `DWT->CYCCNT`, więc benchmark można uruchomić na płytce.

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
