# Rozwój

## Wymagania

| Narzędzie | Do czego |
|---|---|
| Python 3.10+ | helper, testy helpera, generatory |
| Node.js 20+ | testy JavaScript, ESLint, Prettier, generator lekcji |
| `arm-none-eabi-gcc` z newlib | regresja firmware z GCC (np. pakiety `gcc-arm-none-eabi libnewlib-arm-none-eabi` w Ubuntu 24.04; GCC z picolibc nie jest obsługiwany) |
| clang z obsługą ARM, `ld.lld`, `llvm-mc`, `llvm-objcopy`, `llvm-objdump` | lekcje, dane demo, testy modelu czasowego i dekodera |
| ruff 0.16.9 | lint i formatowanie Pythona |

Helper nie ma zależności poza biblioteką standardową. `npm install` instaluje tylko ESLint i Prettier, w wersjach
przypiętych w `package.json`. Wersje narzędzi do stylu są przypięte (także ruff w `ci.yml`), bo nowsze wydania
potrafią inaczej formatować ten sam kod. Podnosząc którąś z nich, sformatuj całe repozytorium w jednym commicie.

## Testy

```sh
python -m unittest discover -s tests/python -t .      # helper: flagi, importy projektów, serwer, pobieranie, CMSIS
npm test                                              # = node --test tests/js/*.test.js
python tests/firmware/run.py                          # regresja firmware: pierwszy znaleziony GCC, inaczej clang
python tests/firmware/run.py --toolchain clang --cores m0,m4,m7
```

Pliki testów nazywa się od tematu, nie od wersji. Oczekiwane wartości biorą się z dokumentacji Arm,
pomiarów na płytce albo specyfikacji funkcji; gdy test nie przechodzi, poprawia się kod, nie test. Test z wartością
zmierzoną na płytce, której model jeszcze nie liczy, dostaje opcję `todo` z opisem, co trzeba zmienić w kodzie
(`{ todo: 'TODO timing.js: …' }`): `node --test` go uruchamia i pokazuje wynik, ale nie oblewa przez niego przebiegu.
Oczekiwanej wartości się nie zmienia; po poprawce modelu `todo` się usuwa. Teraz są dwa takie testy:
`tests/js/memory.test.js` (zapis do PPB, a zaraz po nim dostęp do SRAM1) i `tests/js/timing.test.js` (pary LDR.W/STR.W
pod adresem 4n+2); opis obu różnic jest w [timing-model.md](timing-model.md), sekcja „Niepewności”.

| Zestaw | Co sprawdza |
|---|---|
| `tests/js/timing*.test.js` | model czasowy względem dokumentacji Arm, modeli GCC i pomiarów na płytkach (każda asercja podaje źródło); pochodzenie parametrów; sumy klas instrukcji i tryb „bez potoku” |
| `tests/js/memory.test.js`, `pipeline*.test.js`, `irqload.test.js` | pamięć i magistrale, widok potoku, obciążenie przerwaniami |
| `tests/js/emulator.test.js`, `emu_*.test.js`, `fpu.test.js`, `fpexc.test.js`, `mve.test.js` | każdy build demo (zakończenie, testy jednostkowe, zgodność wyników), przypadki brzegowe LDM/STM, maszyny, wyjątków, FPU i Helium, uszkodzone pliki ELF |
| `tests/js/decoder.test.js` | dekoder kontra `llvm-objdump` na wszystkich instrukcjach buildów demo |
| `tests/js/elf*.test.js` | odczyt ELF, analiza funkcji i linii, porównanie dwóch ELF, widok ELF |
| `tests/js/harness*.test.js`, `logic_harness_types.test.js`, `headers.test.js` | parser deklaracji C, generator harnessu, nagłówki |
| `tests/js/outputs.test.js`, `outedge.test.js`, `outtol.test.js`, `accuracy*.test.js`, `logic_*.test.js` | porównanie wyników i tolerancje, karta Dokładność, wnioski, ścieżki plików |
| `tests/js/runner*.test.js`, `run_robustness.test.js` | przebieg „Uruchom”: postęp, błędy kompilacji i odczytu, zmiana modelu w trakcie, utrata połączenia z helperem, kod wyjścia |
| `tests/js/*_ui.test.js`, `tabs_ui.test.js`, `charts.test.js`, `util_format.test.js`, `results_ui.test.js`, `configurator.test.js`, `projects.test.js` | widoki, nazwy i skróty klawiszowe, nieaktualne wyniki, wykresy, formaty liczb i liczebników, projekty |
| `tests/js/content.test.js`, `facts_*.test.js`, `docs.test.js`, `insights.test.js`, `estimate.test.js` | lekcje, opis instrukcji, przykłady, zgodność dokumentacji z kodem, wersja, oszacowania |
| `tests/js/suggest.test.js` | reguły sugestii wykrywają wzorce, a przepisany kod się kompiluje |
| `tests/python/test_helper_*.py`, `test_server.py`, `test_flags.py`, `test_projects.py`, … | helper: flagi, żądania, serwer, importy projektów, runtime, CLI, build samodzielnej strony |
| `tests/calib/run.py --expect` | programy kalibracyjne w emulatorze względem `tests/calib/expected.json` |
| `tests/firmware/run.py` | programy z `tests/firmware/src` na wszystkich rdzeniach i poziomach optymalizacji: wyniki bit w bit z tym samym kodem na komputerze, testy jednostkowe, przerwania nie zmieniają wyników, funkcje CMSIS-DSP |

`tests/firmware/run.py --gcc-libs <paczka GCC>` kompiluje testy clangiem i linkuje je z newlib-nano, libm i libgcc
z podanej paczki GCC: tak sprawdza się biblioteki GCC na maszynie, na której same programy GCC nie mogą działać.

## Styl kodu

```sh
npm run lint          # ESLint + Prettier --check (JavaScript, CSS, HTML)
npm run format        # Prettier --write
ruff check .          # lint Pythona
ruff format cortexlab tools tests
```

Zasady:

- JavaScript bez bundlera: moduł to funkcja natychmiastowa rejestrująca się w `CL`; bez zależności z sieci.
- Python tylko z biblioteką standardową, z adnotacjami typów i docstringami w modułach.
- Teksty interfejsu po polsku, bez anegdot i odniesień osobistych.
- Każda liczba w treści ma źródło w [SOURCES.md](SOURCES.md) albo jest wyraźnie oznaczona jako założenie modelu;
  wartości domyślne parametrów rdzeni mają wpis w `PROVENANCE` w `ui/js/emu/timing.js`.

## Pliki generowane

| Plik | Polecenie | Kiedy |
|---|---|---|
| `ui/js/app/lessons_data.js` | `node tools/build_lessons.js` | po zmianie asemblera w `ui/js/app/lessons.js` |
| `ui/js/demo_data.js` | `npm run build:demo` | po zmianie kodu przykładów, harnessu albo runtime (hash wariantów musi się zgadzać, inaczej UI nie użyje danych demo) |
| `ui/js/data/cmsis_catalog.js` | `python tools/gen_cmsis_catalog.py` | po aktualizacji CMSIS-DSP |
| `ui/js/emu/mve_tab.js` | `python tools/gen_mve.py arm.json` (`arm.json`: rekordy TableGen ARM z `llvm-tblgen --dump-json`, opis w nagłówku skryptu) | po zmianie listy instrukcji Armv8.1-M albo wersji LLVM |
| `dist/cortexlab.html` | `npm run build:standalone` | wersja jednoplikowa (Pages, wydania) |

CI sprawdza, czy `lessons_data.js` odpowiada źródłom lekcji.

## Aktualizacja CMSIS-DSP

1. Skopiuj `Include/`, `PrivateInclude/`, `Source/` i `LICENSE` z repozytorium ARM-software/CMSIS-DSP do
   `third_party/CMSIS-DSP/` (bez plików CMake), a nagłówki `CMSIS/Core/Include` z CMSIS_6.
2. Zaktualizuj wersje w `third_party/README.md` i `cortexlab/cmsis.py` (`VERSION_TEXT`).
3. `python tools/gen_cmsis_catalog.py`, `npm run build:demo`, pełne testy.

## Wydanie

1. Zaktualizuj `__version__` w `cortexlab/__init__.py`, `version` w `package.json` i `pyproject.toml`, `CL.VERSION`
   w `ui/js/app/shell.js`, numer wersji w nagłówku i stopce `ui/index.html` (`ver-txt`) i
   [CHANGELOG.md](../CHANGELOG.md). Test w `tests/js/insights.test.js` sprawdza, że wszystkie są równe.
2. Uruchom wszystkie testy i lint.
3. Utwórz tag `vX.Y.Z` i wypchnij go: workflow `release.yml` dołączy do wydania `cortexlab.html` i archiwum źródeł.

## CI (GitHub Actions)

| Workflow | Działanie |
|---|---|
| `ci.yml` | lint (ESLint, Prettier, ruff), testy Pythona i JavaScript, regresja firmware z GCC i clangiem, artefakt `cortexlab.html`; gdy krok testów nie przejdzie, `tools/ci_failures.py` zapisuje nazwy padających testów i komunikaty jako adnotacje w podsumowaniu przebiegu |
| `pages.yml` | publikuje wersję jednoplikową na GitHub Pages (włącz w Settings → Pages → Source: GitHub Actions); bez włączonego Pages publikacja jest pomijana |
| `release.yml` | po wypchnięciu tagu `v*` tworzy wydanie z plikiem HTML i archiwum źródeł |
