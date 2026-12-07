# Historia zmian

Format według [Keep a Changelog](https://keepachangelog.com/pl/1.1.0/), numeracja według
[Semantic Versioning](https://semver.org/lang/pl/).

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
