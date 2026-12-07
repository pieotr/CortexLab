# Biblioteki zewnętrzne

| Katalog | Źródło | Wersja | Licencja |
|---|---|---|---|
| `CMSIS-DSP/` | https://github.com/ARM-software/CMSIS-DSP | 1.18.0 (gałąź main z 19.11.2026) | Apache-2.0 (`CMSIS-DSP/LICENSE`) |
| `CMSIS/Core/Include` | https://github.com/ARM-software/CMSIS_6 | CMSIS-Core 6.4 (gałąź main) | Apache-2.0 (`CMSIS/LICENSE`) |

Pliki źródłowe są niezmienione; usunięto tylko pliki budowania CMake/Make oraz nagłówki rdzeni Cortex-A/R.

CortexLab kompiluje z biblioteki tylko te pliki, których używa testowany kod: zależności są rozwiązywane po symbolach
(`nm`), a obiekty trafiają do pamięci podręcznej osobno dla każdego kompilatora, rdzenia i zestawu flag. Opis
procesu: [docs/architecture.md](../docs/architecture.md#buildy-cmsis-dsp), aktualizacja:
[docs/development.md](../docs/development.md#aktualizacja-cmsis-dsp).
