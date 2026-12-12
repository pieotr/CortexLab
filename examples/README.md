# Przykłady

## Przykłady wbudowane w interfejs

Są zdefiniowane w `ui/js/app/examples.js` i dostępne z listy „Przykład” w zakładce Kod. Każdy ma warianty kodu,
testy jednostkowe i specyfikację benchmarku; dla niezmienionych przykładów interfejs ma gotowe wyniki (dane demo).

| id | Temat | Co pokazuje |
|---|---|---|
| `dot` | iloczyn skalarny f32 | łańcuch akumulacji kontra 4 niezależne akumulatory |
| `fir` | FIR f32 | 4 wyjścia naraz (styl CMSIS), ponowne użycie współczynnika |
| `q15` | q15 | zwykłe C kontra `__SMLAD` (SIMD) |
| `qfloat` | q31 i q15 kontra float | ten sam filtr FIR w trzech formatach; czas na M0/M4F/M7 i rozrzut błędów w zakładce Dokładność |
| `lto` | pułapka `-flto` | zmienna zapisywana tylko „z zewnątrz” wycięta przez LTO, rozwiązanie `volatile` |
| `double` | FPU kontra CPU | `0.5` i `sqrt()` przenoszą obliczenia na double liczony programowo |
| `clone` | LTO: stały argument przez granicę plików | wywołanie ze stałym argumentem między plikami, wpływ na czas i rozmiar |
| `cm_*` | CMSIS-DSP | iloczyn skalarny, FIR, biquad, FFT, sinus, q15, statystyka, macierze, PID i transformacje Clarke/Parka |
| `irq` | przerwania | koszt ISR, obciążenie CPU, przeciążenie na M0 |

## Projekty do zakładki Projekt

| Folder | Format | Uwagi |
|---|---|---|
| `projekt_cmake/` | CMake (styl STM32CubeMX) | przed importem wygeneruj `compile_commands.json`: `cmake -B build -G Ninja -DCMAKE_TOOLCHAIN_FILE=cmake/gcc-arm-none-eabi.cmake -DCMAKE_EXPORT_COMPILE_COMMANDS=ON` |
| `projekt_cubeide/` | STM32CubeIDE, zarządzany build | zawiera folder `Debug/` z `makefile`, `subdir.mk` i `objects.list` |
| `projekt_cubemx_makefile/` | Makefile z STM32CubeMX | zmienne `C_SOURCES`, `CFLAGS`, `LDSCRIPT` |

Wszystkie trzy to ten sam mały program dla STM32F407 (Cortex-M4F) z funkcjami DSP do benchmarku.
