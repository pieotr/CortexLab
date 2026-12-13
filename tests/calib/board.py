#!/usr/bin/env python3
"""Calibration on a real STM32 board: flash the firmware, read the results, compare them with the model.

One command (Python standard library only; STM32CubeCLT or STM32CubeProgrammer installed):

  python3 tests/calib/board.py

finds STM32_Programmer_CLI, connects over SWD (ST-LINK), reads the device ID and CPUID, picks the firmware for the
core (tests/calib/board/build/<toolchain>/calib_<core>.elf, built on the fly with arm-none-eabi-gcc when missing),
writes the mailbox (device family: FLASH_ACR and clock for 0 wait states), flashes, resets, waits for the "done" flag
(hot-plug reads), decodes the result block, compares it with the emulator (expected.json) and writes a JSON and a
Markdown report to tests/calib/out/ — the two files to send back. Details: docs/calibration.md.

Other paths:
  --gdb                 ST-LINK_gdbserver + arm-none-eabi-gdb instead of STM32_Programmer_CLI for flashing and reading
  --gdb-remote H:P      an already running GDB server (OpenOCD, pyOCD, J-Link GDB server)
  --no-flash            only read the result block of the firmware that is already running
  --dry-run             print what would be done (commands), do not touch the board
  --simulate            run the firmware in the CortexLab emulator instead of a board (needs node or deno)
  --reanalyze R.json    decode and compare a saved report again (e.g. after a model change)
  --block B.bin         decode a block dumped by hand (GDB, STM32CubeProgrammer); names from --names or --elf
"""

from __future__ import annotations

import argparse
import datetime
import glob
import hashlib
import importlib.util
import json
import os
import platform
import re
import shlex
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FW_DIR = HERE / "board"
OUT_DIR = HERE / "out"
EXPECTED = HERE / "expected.json"
SENSITIVITY = HERE / "sensitivity.json"
REPORT_FORMAT = "cortexlab-calib-board/1"
HELP = """Kalibracja modelu czasowego CortexLab na płytce STM32 (docs/calibration.md, „Szybki start na płytce”).

Podłącz płytkę z ST-LINK przez USB i uruchom bez opcji: skrypt rozpozna układ, wgra program kalibracyjny, odczyta
wyniki i zapisze raport do tests/calib/out/ (pliki .json i .md — odeślij oba)."""

# ---- firmware interface (tests/calib/board/board.c) ------------------------------------------------------------
MBOX_ADDR = 0x20000000
BLOCK_ADDR = 0x20000040
CB_MAGIC = 0x42434C43  # "CLCB"
MB_MAGIC = 0x424D4C43  # "CLMB"
CB_VERSION = 1
MB_VERSION = 1
HEADER_SIZE = 176
# header words of cb_result_t, in order
BLOCK_FIELDS = (  # noqa: SIM905
    "magic version header_size state error progress cpuid features core0 core1 ncases nreps npasses copies "
    "names_addr names_size family mbox_status acr_addr acr_reset acr_run clk_addr clk_reset clk_run actlr_reset "
    "timer_check pass_req0 pass_req1 pass_req2 pass_req3 pass_actlr0 pass_actlr1 pass_actlr2 pass_actlr3 "
    "fault_ipsr fault_cfsr fault_hfsr fault_mmfar fault_bfar fault_pc fault_lr fault_xpsr reserved0 reserved1"
).split()
assert len(BLOCK_FIELDS) * 4 == HEADER_SIZE
STATES = {0: "brak", 1: "start", 2: "pomiar w toku", 3: "gotowe", 4: "błąd"}
ERRORS = {
    0: "",
    1: "wyjątek procesora (HardFault albo inny)",
    2: "brak FPU (CPACR nie przyjmuje CP10/CP11)",
    3: "licznik cykli nie liczy (DWT->CYCCNT / SysTick)",
}
FEATURES = {
    0: "FPU",
    1: "DSP",
    2: "DWT->CYCCNT",
    3: "skrzynka od hosta",
    4: "FLASH_ACR zmieniony",
    5: "zegar zmieniony",
    6: "I-cache (M7)",
    7: "ACTLR",
}
MBOX_STATUS = {
    0: "brak (program uruchomiony bez hosta)",
    1: "przyjęta",
    2: "odrzucona (wersja albo suma kontrolna)",
    3: "dzielnik zegara nie potwierdzony — wait-state'y bez zmian",
    4: "FLASH_ACR po zapisie ma inną wartość",
}
MB_F_ACR, MB_F_CLK, MB_F_ONEPASS, MB_F_NOCACHE = 1, 2, 4, 8
ACTLR_DISFOLD, ACTLR_DISOOFP = 1 << 2, 1 << 9
# ACTLR bit of a pass -> (name, model parameters standing for it). The same mapping is in board_emu.js.
ACTLR_PASSES = {
    ACTLR_DISOOFP: ("DISOOFP", "fpOoo=0"),
    ACTLR_DISFOLD: ("DISFOLD", "itFold=0"),
}

# ---- NUCLEO-G474RE program (tests/calib/board/g474.c): block version 2 ---------------------------------------------
# Version 2 = header of version 1 + extension g4_ext_t (32 words) + 14 phase descriptors g4_phase_t (16 words each)
# + data of the phases (offset/words in the descriptor; phase I: its words at the address in "code", outside the
# block). Field order must match the structs in g474.c (tested).
G4_VERSION = 2
G4_BOARD = 0x34373447  # "G474"
G4_DEV_ID = 0x469  # DBGMCU_IDCODE.DEV_ID of category 3 (STM32G471/473/474/483/484), RM0440 47.6.1
G4_BOARD_ID = "nucleo-g474re"
G4_BOARD_NAME = "NUCLEO-G474RE"
G4_EXT_WORDS, G4_PH_WORDS = 32, 16
G4_EXT_FIELDS = (  # noqa: SIM905
    "board ext_size nphases phase_size block_words idcode flash_optr flash_hash hash_addr hash_size mb_flags "
    "phase_mask clk_status rcc_cr rcc_cfgr rcc_pllcfgr pwr_cr5 uart_brr uart_kclk fpccr_reset kern_names_addr "
    "kern_names_size irq_names_addr irq_names_size nkern nirq ccm_code sram_code systick_load uart_status "
    "xnames_addr xnames_size"
).split()
G4_PHASE_FIELDS = (  # noqa: SIM905
    "id kind status hclk acr code npasses nreps nitems offset words cycles actlr0 actlr1 actlr2 aux"
).split()
assert len(G4_EXT_FIELDS) == G4_EXT_WORDS and len(G4_PHASE_FIELDS) == G4_PH_WORDS
# g474.c: enum PH_A … PH_I (run order)
G4_PHASES = ("A", "B", "G", "H16", "X16", "C", "D", "E", "F", "H170", "XC", "XD", "G170", "I")
G4_KINDS = {1: "calib", 2: "irq", 3: "kern", 4: "calibx", 5: "func"}
G4_FUNC_OUT, G4_FUNC_MAX = 0x2000C000, 8192  # g474.c: phase I writes up to G4_FUNC_MAX words at G4_FUNC_OUT
G4_STATUS = {
    0: "nie wykonana",
    1: "OK",
    2: "pominięta (maska faz)",
    3: "pominięta: zegar 170 MHz nie ustawiony",
    4: "pominięta: FLASH_ACR nie przyjął wartości",
}
G4_CLK = {
    0: "nie próbowano",
    1: "OK (PLL 170 MHz, boost, LATENCY 4)",
    2: "HSI16 nie gotowy albo SYSCLK nie z HSI16",
    3: "regulator nie w zakresie 1",
    4: "LATENCY 4 nie przyjęte",
    5: "PLL nie zsynchronizował się",
    6: "SYSCLK nie przełączył się na PLL",
    7: "preskaler AHB nie przyjęty",
}
G4_UART = {0: "nieużywany", 1: "OK", 2: "nadajnik nie potwierdził włączenia (TEACK)", 3: "nadajnik nie wysyła (TXE)"}
MB_F_PHASES, MB_F_NOUART = 1 << 4, 1 << 5
# phase G: item names and the item whose value is the measurement overhead (net = raw - raw[base]; "LOAD": SysTick
# LOAD + 1 cycles of the counter; None: no subtraction) — g4_irq_names and g4_irq_base in g474.c
G4_IRQ_ITEMS = (
    ("cpsie_base", None),
    ("ret_base", None),
    ("entry", "cpsie_base"),
    ("exit", "ret_base"),
    ("tail", "ret_base"),
    ("tail_exit", "ret_base"),
    ("preempt", "cpsie_base"),
    ("preempt_exit", "ret_base"),
    ("fp_entry_lazy", "cpsie_base"),
    ("fp_exit_lazy", "ret_base"),
    ("fp_lazy_save", "fp_use_nolazy"),
    ("fp_use_nolazy", None),
    ("fp_exit_saved", "ret_base"),
    ("fp_entry_full", "cpsie_base"),
    ("fp_exit_full", "ret_base"),
    ("fp_entry_aspen0", "cpsie_base"),
    ("systick", "LOAD"),
    ("cpsie_ret_noisb", None),
    ("cpsie_ret_isb", None),
    ("cpsie_noisb_base", None),
    ("entry_noisb", None),
    ("cpsie_ret_16", None),
    ("entry_16", None),
    ("cpsie_ret_cpsid", None),
    ("msr_ret", None),
    ("entry_msr", None),
    ("pop_base", None),
    ("exit_pop", "pop_base"),
    ("exit_al", "ret_base"),
    ("exit_pop_al", "pop_base_al"),
    ("pop_base_al", None),
    ("win_udiv_ret", None),
    ("win_udiv_entry", None),
    ("win_ldm_ret", None),
    ("win_ldm_entry", None),
    ("win_vdiv_ret", None),
    ("win_vdiv_entry", None),
    ("svc_entry", None),
    ("svc_exit", None),
    ("pendsv_entry", None),
    ("pendsv_ret", None),
    ("entry_sp4", "cpsie_base"),
    ("exit_sp4", "ret_base"),
    ("wfi_pend", None),
    ("wfi_systick", "LOAD"),
    *((f"st_udiv_{i}", None) for i in range(12)),
    *((f"st_ldm_{i}", None) for i in range(9)),
    *((f"st_vdiv_{i}", None) for i in range(14)),
    *((f"la_{i:02d}", None) for i in range(1, 41)),
    ("a_body", None),
    ("systick_body", None),
    *((n, None) for n in ("wfi_sl_cyc", "wfi_sl_val", "wfi_dbg_val", "busy_val", "wfe_sl_val", "busy_cyc")),
    ("wfi_dbg_cyc", None),
)
# two 16-bit values in one word: la_NN (g474.c g4_la_seq) shown as la_NN.st and la_NN.a; st_ldm_N (g4_st_stream)
# as st_ldm_N.st (entry delay) and st_ldm_N.end (whole LDM stream: restart or continuation of the interrupted LDM)
G4_IRQ_PACKED = {"la_": ("st", "a"), "st_ldm_": ("st", "end")}
G4_ST_LOAD = 199
G4_IRQ_INFO = {
    "cpsie_base": "narzut: CPSIE i odczyt CYCCNT bez przerwania",
    "ret_base": "narzut: wywołanie procedury z odczytem CYCCNT i powrót (BX LR)",
    "entry": "wejście w przerwanie (ramka podstawowa)",
    "exit": "wyjście z przerwania do wątku",
    "tail": "tail-chaining do drugiego oczekującego przerwania",
    "tail_exit": "wyjście po tail-chainingu",
    "preempt": "wywłaszczenie przez przerwanie o wyższym priorytecie",
    "preempt_exit": "powrót z wywłaszczenia do pierwszej procedury",
    "fp_entry_lazy": "wejście z FPCA = 1, LSPEN = 1 (miejsce na rejestry FPU, bez zapisu)",
    "fp_exit_lazy": "wyjście z ramki FPU bez zapisanych rejestrów",
    "fp_lazy_save": "pierwsza instrukcja FPU w procedurze: leniwy zapis S0–S15, FPSCR",
    "fp_use_nolazy": "ta sama instrukcja FPU bez zaległego zapisu (narzut)",
    "fp_exit_saved": "wyjście z ramki FPU z zapisanymi rejestrami",
    "fp_entry_full": "wejście z FPCA = 1, LSPEN = 0 (pełny zapis rejestrów FPU)",
    "fp_exit_full": "wyjście z pełnej ramki FPU",
    "fp_entry_aspen0": "ASPEN = 0: instrukcja FPU nie ustawia FPCA, ramka podstawowa",
    "systick": "SysTick: od włączenia licznika do procedury (minus LOAD + 1)",
    "cpsie_ret_noisb": "bajty kodu od CPSIE i do adresu powrotu "
    "(2: przerwanie zaraz po CPSIE; AN321 4.7: M3/M4 do 2 instrukcji więcej)",
    "cpsie_ret_isb": "to samo z ISB po CPSIE i (2: przed ISB, 6: po ISB)",
    "cpsie_noisb_base": "narzut: CPSIE i bez ISB i odczyt CYCCNT bez przerwania",
    "entry_noisb": "od odczytu przed CPSIE i do procedury, bez ISB (po CPSIE 32-bitowy LDR)",
    "cpsie_ret_16": "bajty kodu od CPSIE i do adresu powrotu, po CPSIE 16-bitowe ADDS (2: żadna, 4: jedna, 6: dwie)",
    "entry_16": "od odczytu przed CPSIE i do procedury, po CPSIE 16-bitowe ADDS",
    "cpsie_ret_cpsid": "CPSIE i, CPSID i: bajty do adresu powrotu "
    "(2: przed CPSID, 4: po CPSID; brak: przerwanie nie weszło)",
    "msr_ret": "MSR PRIMASK zamiast CPSIE i: bajty do adresu powrotu (4: zaraz po MSR, 8: po następnym LDR)",
    "entry_msr": "od odczytu przed MSR PRIMASK do procedury",
    "pop_base": "narzut: wywołanie funkcji z odczytem CYCCNT i powrót przez POP {r4, pc}",
    "exit_pop": "wyjście z przerwania przez POP {r4, pc} (EXC_RETURN)",
    "exit_al": "wyjście z przerwania (BX LR) do 32-bitowej instrukcji pod adresem 4n (exit: 4n+2)",
    "exit_pop_al": "wyjście przez POP {r4, pc} do instrukcji pod adresem 4n",
    "pop_base_al": "narzut exit_pop_al: zwykły powrót przez POP {r4, pc} do instrukcji pod adresem 4n",
    "win_udiv_ret": "UDIV 0xFFFFFFFF / 3 tuż po CPSIE i, A oczekuje: bajty od CPSIE i do adresu powrotu "
    "(2: UDIV porzucona albo niezaczęta, 6: wykonana przed wejściem)",
    "win_udiv_entry": "to samo: od odczytu przed CPSIE i do procedury A",
    "win_ldm_ret": "LDM 7 rejestrów tuż po CPSIE i: bajty do adresu powrotu (2: LDM przerwana albo niezaczęta, "
    "6: wykonana)",
    "win_ldm_entry": "to samo: od odczytu przed CPSIE i do procedury A",
    "win_vdiv_ret": "VDIV.F32 tuż po CPSIE i (FPCA = 1, leniwy zapis): bajty do adresu powrotu (2 / 6)",
    "win_vdiv_entry": "to samo: od odczytu przed CPSIE i do procedury A",
    "svc_entry": "SVC: od odczytu przed SVC do procedury SVCall",
    "svc_exit": "SVCall: od odczytu przed BX LR do instrukcji po SVC",
    "pendsv_entry": "PendSV przez zapis ICSR.PENDSVSET (bez ISB): od odczytu przed zapisem do procedury",
    "pendsv_ret": "to samo: bajty od zapisu ICSR do adresu powrotu (2: zaraz po zapisie, 6: po następnym LDR)",
    "entry_sp4": "wejście przy SP mod 8 = 4 (ramka z wyrównaniem, CCR.STKALIGN = 1)",
    "exit_sp4": "wyjście z ramki z wyrównaniem do 8 bajtów",
    "wfi_pend": "WFI przy PRIMASK = 1 i oczekującym przerwaniu: od odczytu przed WFI do odczytu po WFI",
    "wfi_systick": "SysTick budzi z WFI: od startu licznika do procedury (minus LOAD + 1)",
    **{
        f"st_{k}_{i}": f"SysTick w ciągu {what}, LOAD = {G4_ST_LOAD + i}: opóźnienie wejścia ponad LOAD + 1"
        for k, n, what in (
            ("udiv", 12, "32 × UDIV 0xFFFFFFFF / 3"),
            ("ldm", 9, "40 × LDM 8 rejestrów"),
            ("vdiv", 14, "32 × VDIV.F32"),
        )
        for i in range(n)
    },
    **{
        f"la_{i:02d}.{x}": f"A oczekuje, SysTick (wyższy priorytet) zgłoszony {i + 1} taktów po starcie: "
        + ("od startu do procedury SysTick" if x == "st" else "od startu do procedury A")
        for i in range(1, 41)
        for x in ("st", "a")
    },
    **{
        f"st_ldm_{i}.{x}": f"SysTick w ciągu 40 × LDM 8 rejestrów, LOAD = {G4_ST_LOAD + i}: "
        + (
            "opóźnienie wejścia ponad LOAD + 1"
            if x == "st"
            else "cały ciąg od startu licznika (przerwany LDM od nowa albo dokończony)"
        )
        for i in range(9)
        for x in ("st", "end")
    },
    "a_body": "procedura A od pierwszej instrukcji do odczytu przed BX LR (ścieżka z la_NN)",
    "systick_body": "procedura SysTick od pierwszej instrukcji do odczytu przed BX LR "
    "(LDR → CBNZ, zapis SYST_CSR, zapis flagi)",
    "wfi_sl_cyc": "WFI przy DBG_SLEEP = 0, budzi SysTick: CYCCNT od startu licznika do procedury (z LOAD + 1; "
    "mniej niż LOAD + 1, jeśli CYCCNT stoi we śnie)",
    "wfi_sl_val": "WFI przy DBG_SLEEP = 0, budzi SysTick: LOAD − SYST_CVR w procedurze (takty od przeładowania)",
    "wfi_dbg_val": "WFI przy DBG_SLEEP = 1 (zegar rdzenia biegnie we śnie): LOAD − SYST_CVR w procedurze",
    "busy_val": "bez snu (pętla na fladze): LOAD − SYST_CVR w procedurze SysTick",
    "wfe_sl_val": "WFE przy DBG_SLEEP = 0 (SEV i WFE kasują zdarzenie, drugi WFE usypia): LOAD − SYST_CVR w procedurze",
    "busy_cyc": "bez snu (ten sam kod co wfi_sl_cyc): CYCCNT od startu SysTick do procedury (z LOAD + 1)",
    "wfi_dbg_cyc": "WFI przy DBG_SLEEP = 1: CYCCNT od startu SysTick do procedury (z LOAD + 1)",
}
G4_KERNELS = (  # noqa: SIM905 — g4_kern_names in g474_kernels.c
    "dot_q15_c fir_f32_c biquad_f32_c matmul_f32_c crc32_bitwise fib_rec copy_xor insertion_sort "
    "cmsis_dot_prod_q15 cmsis_fir_f32 cmsis_cfft_f32_64 cmsis_biquad_df1_f32 cmsis_fir_f32_t8 cmsis_fir_f32_t24"
).split()
G4_NONE = 0xFFFFFFFF  # phase G: the event did not happen
# what each phase measures and what it is compared with (docs/calibration.md, "NUCLEO-G474RE")
G4_PHASE_INFO = {
    "A": (
        "16 MHz (HSI16), 0 WS, I/D-cache ART jak po resecie, kod we flashu; przebiegi zwykły, DISOOFP, DISFOLD",
        "model idealny (expected.json)",
    ),
    "B": ("16 MHz, 0 WS, prefetch i I/D-cache wyłączone", "model idealny (= faza A)"),
    "G": (
        "wyjątki przy 16 MHz, 0 WS: wejście, wyjście, tail-chaining, wywłaszczenie, leniwe FPU, SysTick",
        "emulator (model NVIC)",
    ),
    "H16": ("kernele C i CMSIS-DSP przy 16 MHz, 0 WS", "emulator, model idealny"),
    "C": ("170 MHz (PLL, boost), 4 WS, ART: prefetch, I-cache, D-cache", "emulator: flash ws=4 z ART"),
    "D": ("170 MHz, 4 WS, ART wyłączony", "emulator: flash ws=4 bez ART"),
    "E": ("170 MHz, kod przypadków w CCM SRAM (0x1000_0000), dane w SRAM1", "model idealny (= faza A)"),
    "F": ("170 MHz, kod przypadków w SRAM1 (0x2000_C000, magistrala S)", "emulator: pobieranie kodu magistralą S"),
    "H170": ("kernele przy 170 MHz, 4 WS, ART", "emulator: flash ws=4 z ART"),
    "X16": (
        "dodatkowe przypadki (pamięć, stałe we flashu i CCM, bariery, FPU, dane szczególne FPU) przy 16 MHz, 0 WS",
        "emulator: flash ws=0",
    ),
    "XC": ("dodatkowe przypadki przy 170 MHz, 4 WS, ART", "emulator: flash ws=4 z ART"),
    "XD": ("dodatkowe przypadki przy 170 MHz, 4 WS, ART wyłączony", "emulator: flash ws=4 bez ART"),
    "G170": ("wyjątki jak w fazie G, przy 170 MHz, 4 WS, ART", "emulator: flash ws=4 z ART"),
    "I": ("test funkcjonalny: wyniki instrukcji (rejestry, flagi, FPSCR) bit po bicie", "emulator (ten sam ELF)"),
}

# ---- cores -------------------------------------------------------------------------------------------------------
# CPUID.PARTNO -> CortexLab core id (None: no model in CortexLab)
PARTS = {
    0xC20: ("m0", "Cortex-M0"),
    0xC60: ("m0p", "Cortex-M0+"),
    0xC23: ("m3", "Cortex-M3"),
    0xC24: ("m4", "Cortex-M4"),
    0xC27: ("m7", "Cortex-M7"),
    0xD21: ("m33", "Cortex-M33"),
    0xC21: (None, "Cortex-M1"),
    0xD20: (None, "Cortex-M23"),
    0xD22: (None, "Cortex-M55"),
    0xD23: (None, "Cortex-M85"),
    0xD24: (None, "Cortex-M52"),
}
FP_CORES = ("m4", "m7", "m33")
# firmware variant -> core id of the emulator model / expected.json
MODEL_CORE = {"m4nofp": "m4"}
# CPUID of each firmware variant in the emulator (--simulate), as CL.Machine reports it
SIM_CPUID = {
    "m0": 0x410CC200,
    "m0p": 0x410CC601,
    "m3": 0x412FC231,
    "m4": 0x410FC241,
    "m4nofp": 0x410FC241,
    "m7": 0x411FC272,
    "m33": 0x410FD210,
}

# ---- STM32 families -----------------------------------------------------------------------------------------------
# acr: FLASH_ACR address (non-secure alias), lat: LATENCY field, reset: LATENCY after reset according to the SVD files
# of STM32CubeCLT 1.21 (STMicroelectronics_CMSIS_SVD), clock: system clock after reset (reference manuals),
# fix: firmware may set LATENCY = 0 (the reset clock allows 0 WS), clk: (RCC_CR, clear, set, wait mask, wait value):
# lower the clock first (H5, H7: HSIDIV = /4, HSI 64 -> 16 MHz, wait for HSIDIVF), then LATENCY = 0.
# empty: FLASH_ACR value (the reset value) the host writes before the reset that starts the firmware. These families
# have FLASH_ACR.EMPTY (bit 16, set at option byte loading when the flash was empty: boot from the system bootloader);
# a system reset does not reload it, so a first-time flashed chip would not start the firmware without this write.
_HSIDIV4 = (0x18, 0x10, 0x20, 0x20)
FAMILIES: dict[str, dict] = {
    "F0": dict(acr=0x40022000, lat=0x7, reset=0, clock="HSI 8 MHz", fix=True),
    "F1": dict(acr=0x40022000, lat=0x7, reset=0, clock="HSI 8 MHz", fix=True),
    "F2": dict(acr=0x40023C00, lat=0x7, reset=0, clock="HSI 16 MHz", fix=True),
    "F3": dict(acr=0x40022000, lat=0x7, reset=0, clock="HSI 8 MHz", fix=True),
    "F4": dict(acr=0x40023C00, lat=0xF, reset=0, clock="HSI 16 MHz", fix=True),
    "F7": dict(acr=0x40023C00, lat=0xF, reset=0, clock="HSI 16 MHz", fix=True),
    "G0": dict(acr=0x40022000, lat=0x7, reset=0, clock="HSI16 16 MHz", fix=True, empty=0x600),
    "C0": dict(acr=0x40022000, lat=0x7, reset=0, clock="HSI48/4 12 MHz", fix=True, empty=0x40600),
    "G4": dict(acr=0x40022000, lat=0xF, reset=1, clock="HSI16 16 MHz", fix=True),
    "L0": dict(acr=0x40022000, lat=0x1, reset=0, clock="MSI 2,1 MHz", fix=True),
    "L1": dict(acr=0x40023C00, lat=0x1, reset=0, clock="MSI 2,1 MHz", fix=True),
    "L4": dict(acr=0x40022000, lat=0x7, reset=0, clock="MSI 4 MHz", fix=True),
    "L5": dict(acr=0x40022000, lat=0xF, reset=0, clock="MSI 4 MHz", fix=True),
    "U0": dict(acr=0x40022000, lat=0x7, reset=0, clock="MSI 4 MHz", fix=True, empty=0x40600),
    "U5": dict(acr=0x40022000, lat=0xF, reset=0, clock="MSIS 4 MHz", fix=True),
    "WB": dict(acr=0x58004000, lat=0x7, reset=0, clock="MSI 4 MHz", fix=True, empty=0x600),
    "WL": dict(acr=0x58004000, lat=0x7, reset=0, clock="MSI 4 MHz", fix=True, empty=0x600),
    "H5": dict(acr=0x40022000, lat=0xF, reset=3, clock="HSI 64 MHz", fix=True, clk=(0x44020C00, *_HSIDIV4)),
    "H7": dict(acr=0x52002000, lat=0xF, reset=7, clock="HSI 64 MHz", fix=True, clk=(0x58024400, *_HSIDIV4)),
    # 0 WS after reset needs another voltage range or clock tree change: only reported
    "U3": dict(acr=0x40022000, lat=0xF, reset=1, clock="MSIS", fix=False),
    "WBA": dict(acr=0x40022000, lat=0xF, reset=1, clock="HSI16 16 MHz", fix=False),
    "C5": dict(acr=0x40022000, lat=0xF, reset=4, clock="?", fix=False),
}
FAMILY_CODES = {name: i + 1 for i, name in enumerate(FAMILIES)}
# DBGMCU_IDCODE.DEV_ID -> family (reference manuals, section "Device ID")
DEV_IDS = {
    **dict.fromkeys((0x440, 0x442, 0x444, 0x445, 0x448), "F0"),
    **dict.fromkeys((0x410, 0x412, 0x414, 0x418, 0x420, 0x428, 0x430), "F1"),
    0x411: "F2",
    **dict.fromkeys((0x422, 0x432, 0x438, 0x439, 0x446), "F3"),
    **dict.fromkeys((0x413, 0x419, 0x421, 0x423, 0x431, 0x433, 0x434, 0x441, 0x458, 0x463), "F4"),
    **dict.fromkeys((0x449, 0x451, 0x452), "F7"),
    **dict.fromkeys((0x456, 0x460, 0x466, 0x467), "G0"),
    **dict.fromkeys((0x468, 0x469, 0x479), "G4"),
    **dict.fromkeys((0x443, 0x453, 0x44C, 0x493, 0x44D), "C0"),
    **dict.fromkeys((0x417, 0x425, 0x447, 0x457), "L0"),
    **dict.fromkeys((0x416, 0x427, 0x429, 0x436, 0x437), "L1"),
    **dict.fromkeys((0x415, 0x435, 0x461, 0x462, 0x464, 0x470, 0x471), "L4"),
    0x472: "L5",
    **dict.fromkeys((0x455, 0x476, 0x481, 0x482), "U5"),
    **dict.fromkeys((0x459, 0x489), "U0"),
    **dict.fromkeys((0x474, 0x478, 0x484), "H5"),
    **dict.fromkeys((0x450, 0x480, 0x483, 0x485), "H7"),
    **dict.fromkeys((0x494, 0x495, 0x496), "WB"),
    0x497: "WL",
    0x492: "WBA",
}
# DBGMCU_IDCODE addresses to try over GDB (--gdb-remote), per core class
DBGMCU_ADDRS = {
    "m0": (0x40015800,),
    "m0p": (0x40015800,),
    "m3": (0xE0042000,),
    "m4": (0xE0042000,),
    "m7": (0xE0042000, 0x5C001000),
    "m33": (0xE0044000, 0x44024000),
}


class CalibError(Exception):
    """An error with a message for the user (Polish)."""


# ================================================================================================ helpers
def decode_cpuid(v: int) -> dict:
    part = (v >> 4) & 0xFFF
    core, name = PARTS.get(part, (None, f"nieznany rdzeń (PARTNO 0x{part:03X})"))
    return {
        "value": f"0x{v:08X}",
        "implementer": f"0x{(v >> 24) & 0xFF:02X}",
        "part": f"0x{part:03X}",
        "name": name,
        "rev": f"r{(v >> 20) & 0xF}p{v & 0xF}",
        "core": core,
    }


def select_core(cpuid: int, mvfr0: int | None) -> tuple[str, list[str]]:
    """Firmware variant for the CPUID (and MVFR0: FPU present?). Returns (core, notes)."""
    info = decode_cpuid(cpuid)
    if (cpuid >> 24) & 0xFF != 0x41:
        raise CalibError(f"CPUID {info['value']} nie pochodzi od Arm (odczyt nieudany?). Sprawdź połączenie SWD.")
    core = info["core"]
    if not core:
        raise CalibError(
            f"Rdzeń {info['name']} (CPUID {info['value']}) nie jest obsługiwany: CortexLab nie ma jego modelu. "
            "Obsługiwane: Cortex-M0, M0+, M3, M4, M7, M33."
        )
    notes = []
    if core in FP_CORES and mvfr0 is not None and not mvfr0 & 0xF0:  # MVFR0.SinglePrecision
        if core == "m4":
            notes.append(
                "Układ ma Cortex-M4 bez FPU (MVFR0 = 0, np. STM32WL): wariant m4nofp, tylko przypadki całkowite."
            )
            core = "m4nofp"
        else:
            raise CalibError(
                f"{info['name']} bez FPU (MVFR0 = 0x{mvfr0:08X}): nie ma wariantu programu bez FPU dla tego rdzenia."
            )
    return core, notes


def family_from(device_id: int | None, device_name: str | None) -> str | None:
    """Family ("F4", "H5", …) from the device name printed by STM32_Programmer_CLI, else from DEV_ID."""
    if device_name:
        m = re.search(r"STM32\s*(?:(WBA|WB|WL)|(MP|[A-Z])(\d))", device_name.upper())
        if m:
            fam = m.group(1) or m.group(2) + m.group(3)
            if fam in FAMILIES:
                return fam
    if device_id is not None:
        return DEV_IDS.get(device_id & 0xFFF)
    return None


def mailbox_words(family: str | None, flags: int = 0, no_ws: bool = False) -> list[int]:
    """The 16 words of the mailbox (board.c cb_mbox_t) for the family."""
    w = [0] * 16
    w[0], w[1], w[3] = MB_MAGIC, MB_VERSION, flags
    fam = FAMILIES.get(family or "")
    if fam:
        w[2] = FAMILY_CODES[family]
        w[4] = fam["acr"]  # FLASH_ACR is always read and reported
        if fam["fix"] and not no_ws:
            w[3] |= MB_F_ACR
            w[5], w[6] = fam["lat"], 0
            if fam.get("clk"):
                w[3] |= MB_F_CLK
                w[7], w[8], w[9], w[10], w[11] = fam["clk"]
        elif fam.get("clk"):
            w[7] = fam["clk"][0]
    w[15] = ~sum(w[:15]) & 0xFFFFFFFF
    return w


def pre_reset_writes(family: str | None) -> list[tuple[int, int]]:
    """(address, word) written by the host after flashing, before the reset: FLASH_ACR with EMPTY = 0."""
    fam = FAMILIES.get(family or "")
    return [(fam["acr"], fam["empty"])] if fam and "empty" in fam else []


def words_to_bytes(words: list[int]) -> bytes:
    return struct.pack(f"<{len(words)}I", *[x & 0xFFFFFFFF for x in words])


# ---- ELF (symbols, .comment) --------------------------------------------------------------------------------------
def elf_info(path: Path) -> dict:
    """{"symbols": {name: (addr, size, type)}, "comment", "sha256", "sections": [(addr, bytes)]} of a 32-bit LE ELF."""
    data = Path(path).read_bytes()
    if data[:4] != b"\x7fELF" or data[4] != 1 or data[5] != 1:
        raise CalibError(f"{path}: to nie jest 32-bitowy plik ELF (little endian).")
    shoff = struct.unpack_from("<I", data, 0x20)[0]
    shentsize, shnum, shstrndx = struct.unpack_from("<HHH", data, 0x2E)
    secs = [struct.unpack_from("<IIIIIIIIII", data, shoff + i * shentsize) for i in range(shnum)]

    def sname(off: int) -> str:
        base = secs[shstrndx][4]
        end = data.index(b"\0", base + off)
        return data[base + off : end].decode("latin-1")

    symbols: dict[str, tuple[int, int, int]] = {}
    comment = ""
    sections = []
    for name_off, typ, flags, addr, off, size, link, _info, _al, entsize in secs:
        if typ == 1 and flags & 2 and size:  # SHT_PROGBITS, SHF_ALLOC: contents in flash (code, constants)
            sections.append((addr, data[off : off + size]))
        if typ == 2 and entsize:  # SHT_SYMTAB
            stroff = secs[link][4]
            for k in range(size // entsize):
                st_name, value, st_size, st_info = struct.unpack_from("<IIIB", data, off + k * entsize)
                if not st_name:
                    continue
                end = data.index(b"\0", stroff + st_name)
                symbols.setdefault(data[stroff + st_name : end].decode("latin-1"), (value, st_size, st_info & 0xF))
        elif sname(name_off) == ".comment":
            comment = data[off : off + size].replace(b"\0", b" ").decode("latin-1").strip()
    return {"symbols": symbols, "comment": comment, "sha256": hashlib.sha256(data).hexdigest(), "sections": sections}


def elf_read(info: dict, addr: int, size: int) -> bytes | None:
    """Initialised memory of the ELF (e.g. the name blob in flash), None when no section holds it."""
    for base, blob in info["sections"]:
        if base <= addr and addr + size <= base + len(blob):
            return blob[addr - base : addr - base + size]
    return None


def symbol_at(symbols: dict, addr: int) -> str | None:
    """Function containing addr (Thumb bit ignored)."""
    addr &= ~1
    for name, (value, size, typ) in symbols.items():
        if typ == 2 and (value & ~1) <= addr < (value & ~1) + max(size, 2):
            return name
    return None


# ================================================================================================ result block
def decode_block(
    data: bytes,
    names_blob: bytes | None,
    kern_names: bytes | None = None,
    irq_names: bytes | None = None,
    xnames: bytes | None = None,
    func: bytes | None = None,
) -> dict:
    """Decode the result block (bytes read from BLOCK_ADDR) and the name blob (bytes from names_addr).

    Version 1: generic program (board.c). Version 2: NUCLEO-G474RE program (g474.c), with the names of the kernels,
    of the items of phase G (kern_names, irq_names; G4_KERNELS / G4_IRQ_ITEMS when missing), of the cases of phases
    X16, XC, XD (xnames) and the words of phase I (func: bytes from the address in its descriptor)."""
    if len(data) < HEADER_SIZE:
        raise CalibError(f"Za mało danych bloku wyników ({len(data)} B, potrzeba {HEADER_SIZE}).")
    h = dict(zip(BLOCK_FIELDS, struct.unpack_from(f"<{len(BLOCK_FIELDS)}I", data, 0), strict=True))
    if h["magic"] != CB_MAGIC:
        raise CalibError(
            f"Brak bloku wyników pod 0x{BLOCK_ADDR:08X} (magic 0x{h['magic']:08X}): program kalibracyjny "
            "nie wystartował albo na płytce jest inny program."
        )
    if h["version"] == G4_VERSION and h["header_size"] == HEADER_SIZE:
        return decode_block_v2(data, h, names_blob, kern_names, irq_names, xnames, func)
    if h["version"] != CB_VERSION or h["header_size"] != HEADER_SIZE:
        raise CalibError(
            f"Nieznana wersja bloku wyników ({h['version']}, nagłówek {h['header_size']} B): zaktualizuj board.py."
        )
    core = data[32:40].split(b"\0")[0].decode("ascii", "replace")
    ncases, nreps, npasses = h["ncases"], h["nreps"], h["npasses"]
    names: list[str] = []
    if names_blob:
        names = [n.decode("ascii", "replace") for n in names_blob.split(b"\0")[:ncases]]
    if len(names) < ncases:
        names += [f"case{i}" for i in range(len(names), ncases)]
    nvals = npasses * nreps * ncases
    have = max(0, min(nvals, (len(data) - HEADER_SIZE) // 4))
    vals = list(struct.unpack_from(f"<{have}I", data, HEADER_SIZE)) if have else []
    passes = []
    for p in range(npasses):
        req = h[f"pass_req{p}"] if p < 4 else 0
        cases = {}
        for i, n in enumerate(names):
            reps = [vals[(p * nreps + r) * ncases + i] for r in range(nreps) if (p * nreps + r) * ncases + i < have]
            cases[n] = reps
        passes.append({"index": p, "req": req, "actlr": h[f"pass_actlr{p}"] if p < 4 else 0, "cases": cases})
    return {"header": h, "version": 1, "core": core, "names": names, "passes": passes, "complete": have == nvals}


def blob_names(blob: bytes | None, n: int, default: list[str] | tuple[str, ...] = ()) -> list[str]:
    """n names from a blob of NUL-terminated strings; missing ones from default, else numbered."""
    names = [x.decode("ascii", "replace") for x in blob.split(b"\0")[:n]] if blob else []
    names += [default[i] if i < len(default) else f"#{i}" for i in range(len(names), n)]
    return names


def phase_id(word: int) -> str:
    """Phase name packed as up to 4 ASCII characters (g474.c: g4_header_init)."""
    return struct.pack("<I", word).split(b"\0")[0].decode("ascii", "replace")


def decode_raw(raw: dict) -> dict:
    """decode_block of a raw input (block and blobs: run, UART dump, saved report)."""
    return decode_block(
        raw["block"], raw.get("names"), raw.get("kern_names"), raw.get("irq_names"), raw.get("xnames"), raw.get("func")
    )


def decode_block_v2(
    data: bytes,
    h: dict,
    names_blob: bytes | None,
    kern_names: bytes | None,
    irq_names: bytes | None,
    xnames: bytes | None = None,
    func: bytes | None = None,
) -> dict:
    """Block version 2 (g474.c): header, extension, phase descriptors, data of the phases."""
    ext_off = HEADER_SIZE
    ph_off = ext_off + 4 * G4_EXT_WORDS
    if len(data) < ph_off:
        raise CalibError(f"Za mało danych bloku wersji 2 ({len(data)} B, potrzeba co najmniej {ph_off}).")
    ext = dict(zip(G4_EXT_FIELDS, struct.unpack_from(f"<{G4_EXT_WORDS}I", data, ext_off), strict=True))
    if ext["board"] != G4_BOARD or ext["ext_size"] != 4 * G4_EXT_WORDS or ext["phase_size"] != 4 * G4_PH_WORDS:
        raise CalibError(
            f"Blok wersji 2 nieznanego programu (płytka 0x{ext['board']:08X}, rozszerzenie {ext['ext_size']} B): "
            "zaktualizuj board.py."
        )
    nph = min(ext["nphases"], 32)
    if len(data) < ph_off + nph * 4 * G4_PH_WORDS:
        raise CalibError(f"Za mało danych bloku wersji 2 ({len(data)} B): brak opisów faz.")
    nwords = len(data) // 4
    words = struct.unpack_from(f"<{nwords}I", data, 0)
    core = data[32:40].split(b"\0")[0].decode("ascii", "replace")
    names = blob_names(names_blob, h["ncases"])
    knames = blob_names(kern_names, ext["nkern"], G4_KERNELS)
    inames = blob_names(irq_names, ext["nirq"], [n for n, _ in G4_IRQ_ITEMS])
    phases = []
    complete = True
    for p in range(nph):
        d = dict(zip(G4_PHASE_FIELDS, words[(ph_off // 4) + p * G4_PH_WORDS :][:G4_PH_WORDS], strict=True))
        ph = {
            "id": phase_id(d["id"]),
            "kind": G4_KINDS.get(d["kind"], str(d["kind"])),
            "status": d["status"],
            "desc": d,
            "complete": False,
        }
        off, nreps, nitems = d["offset"], d["nreps"], d["nitems"]
        if ph["kind"] == "func":  # words outside the block, at d["code"]
            n = min(d["words"], G4_FUNC_MAX)
            ph["addr"] = d["code"]
            if d["status"] == 1:
                ph["complete"] = func is not None and len(func) >= 4 * n
                ph["words"] = list(struct.unpack_from(f"<{n}I", func, 0)) if ph["complete"] else None
        elif d["status"] == 1 and off + d["words"] <= nwords and nreps:
            ph["complete"] = True
            if ph["kind"] in ("calib", "calibx"):
                cnames = names if ph["kind"] == "calib" else blob_names(xnames, nitems)
                ph["passes"] = []
                for ps in range(min(d["npasses"], 3)):
                    cases = {
                        n: [words[off + (ps * nreps + r) * nitems + i] for r in range(nreps)]
                        for i, n in enumerate(cnames[:nitems])
                    }
                    ph["passes"].append({"index": ps, "actlr": d[f"actlr{ps}"], "cases": cases})
            elif ph["kind"] == "irq":
                ph["items"] = {n: [words[off + r * nitems + i] for r in range(nreps)] for i, n in enumerate(inames)}
            elif ph["kind"] == "kern":
                ph["kernels"] = {
                    n: {
                        "cycles": [words[off + k * (nreps + 1) + r] for r in range(nreps)],
                        "checksum": words[off + k * (nreps + 1) + nreps],
                    }
                    for k, n in enumerate(knames[:nitems])
                }
        elif d["status"] == 1:
            complete = False  # block read too short
        phases.append(ph)
    # phase A in the shape of version 1 (compare(), suggestions, ACTLR effects)
    pa = next((ph for ph in phases if ph["id"] == "A"), None)
    passes = []
    if pa and pa.get("passes"):
        for ps in pa["passes"]:
            req = h[f"pass_req{ps['index']}"]
            passes.append({"index": ps["index"], "req": req, "actlr": ps["actlr"], "cases": ps["cases"]})
    return {
        "header": h,
        "version": 2,
        "ext": ext,
        "core": core,
        "names": names,
        "kern_names": knames,
        "irq_names": inames,
        "phases": phases,
        "passes": passes,
        "complete": complete and h["state"] == 3,
    }


# ---- NUCLEO-G474RE: UART log, mailbox, program identity ----------------------------------------------------------
UART_RE = re.compile(r"CLCB2 (BEGIN|R|D|E|END)\b([0-9A-Fa-f ]*)")


def crc32_words(words: list[int], crc: int = 0) -> int:
    """CRC-32 (zlib, IEEE 802.3) of 32-bit words in little-endian order: g474.c g4_crc."""
    return zlib.crc32(struct.pack(f"<{len(words)}I", *words), crc) & 0xFFFFFFFF


def parse_uart_log(text: str) -> dict:
    """Memory dump of the G474 program ("CLCB2 …" lines of g474.c g4_dump) from a saved terminal log.

    Every D line ends with the CRC-32 of its address and words, every region with the CRC-32 of all its words. The
    newest dump whose regions all check is used; a damaged or missing line is taken from another dump in the log
    (button B1 prints the results again) when the CRC of the whole region then matches. Returns
    {"regions": {address: bytes}, "dumps", "used", "repaired", "errors"}; CalibError when no dump is usable.
    """
    dumps: list[dict] = []
    errors: list[str] = []
    cur = reg = None
    for lineno, line in enumerate(text.replace("\r", "\n").split("\n"), 1):
        m = UART_RE.search(line)
        if not m:
            continue
        kind, rest = m.group(1), m.group(2).split()
        try:
            vals = [int(x, 16) for x in rest]
        except ValueError:
            errors.append(f"linia {lineno}: nieczytelna")
            continue
        if kind == "BEGIN":
            cur = {"regions": {}, "order": [], "end": False, "line": lineno}
            dumps.append(cur)
            reg = None
        elif cur is None:
            continue
        elif kind == "R" and len(vals) == 2 and vals[1] <= 0x10000:
            reg = {"base": vals[0], "n": vals[1], "lines": {}, "crc": None}
            cur["regions"][vals[0]] = reg
            cur["order"].append(vals[0])
        elif kind == "D" and reg is not None and 3 <= len(vals) <= 10:
            addr, ws, crc = vals[0], vals[1:-1], vals[-1]
            if crc32_words(ws, crc32_words([addr])) == crc and reg["base"] <= addr < reg["base"] + 4 * reg["n"]:
                reg["lines"][addr] = ws
            else:
                errors.append(f"linia {lineno}: zła suma CRC (adres 0x{addr:08X})")
        elif kind == "E" and reg is not None and len(vals) == 2 and vals[0] == reg["base"]:
            reg["crc"] = vals[1]
        elif kind == "END":
            cur["end"] = True
            cur = reg = None
        else:
            errors.append(f"linia {lineno}: niepełna albo nieoczekiwana ({kind})")
    if not dumps:
        raise CalibError(
            "W logu UART nie ma zrzutu wyników (linii „CLCB2 BEGIN”). Zapisz cały log terminala od resetu płytki "
            "do linii „CLCB2 END” (albo naciśnij B1, program wypisze wyniki jeszcze raz)."
        )

    def assemble(k: int) -> tuple[dict, int] | None:
        out, repaired = {}, 0
        for base in dumps[k]["order"]:
            reg = dumps[k]["regions"][base]
            if reg["crc"] is None:
                return None
            words: list[int] = []
            for i in range(0, reg["n"], 8):
                addr, want = base + 4 * i, min(8, reg["n"] - i)
                got = reg["lines"].get(addr)
                if got is None or len(got) != want:
                    others = (d["regions"].get(base) for j, d in reversed(list(enumerate(dumps))) if j != k)
                    got = next((o["lines"][addr] for o in others if o and len(o["lines"].get(addr, ())) == want), None)
                    if got is None:
                        return None
                    repaired += 1
                words += got
            if crc32_words(words) != reg["crc"]:
                return None
            out[base] = struct.pack(f"<{len(words)}I", *words)
        return out, repaired

    for k in sorted(range(len(dumps)), key=lambda j: (dumps[j]["end"], j), reverse=True):
        got = assemble(k)
        if got and BLOCK_ADDR in got[0]:
            return {"regions": got[0], "dumps": len(dumps), "used": k + 1, "repaired": got[1], "errors": errors}
    raise CalibError(
        f"Zrzut wyników w logu UART niepełny albo uszkodzony ({len(dumps)} zrzut(y), "
        + (", ".join(errors[:5]) + (" …" if len(errors) > 5 else "") if errors else "brak linii końcowych")
        + "). Naciśnij B1 na płytce (program wypisze wyniki jeszcze raz), zapisz cały log i spróbuj ponownie."
    )


def raw_from_regions(regions: dict[int, bytes]) -> dict:
    """Block and name blobs (raw input of analyze()) from memory regions: UART dump, emulator."""
    block = regions[BLOCK_ADDR]
    h = dict(zip(BLOCK_FIELDS, struct.unpack_from(f"<{len(BLOCK_FIELDS)}I", block, 0), strict=True))

    def get(addr: int, size: int) -> bytes:
        for base, data in regions.items():
            if base <= addr and addr + size <= base + len(data):
                return data[addr - base : addr - base + size]
        return b""

    raw = {"block": block, "names": get(h["names_addr"], h["names_size"])}
    if h["version"] == G4_VERSION and len(block) >= HEADER_SIZE + 4 * G4_EXT_WORDS:
        ext = dict(zip(G4_EXT_FIELDS, struct.unpack_from(f"<{G4_EXT_WORDS}I", block, HEADER_SIZE), strict=True))
        raw["kern_names"] = get(ext["kern_names_addr"], ext["kern_names_size"])
        raw["irq_names"] = get(ext["irq_names_addr"], ext["irq_names_size"])
        raw["xnames"] = get(ext["xnames_addr"], ext["xnames_size"])
        fd = g4_func_desc(block)
        func = get(fd[0], 4 * fd[1]) if fd else b""
        if func:
            raw["func"] = func
    return raw


def g4_func_desc(block: bytes) -> tuple[int, int] | None:
    """(address, words) of the result of phase I (test funkcjonalny) from its descriptor; None: not run."""
    off = HEADER_SIZE + 4 * G4_EXT_WORDS
    if len(block) < off:
        return None
    ext = dict(zip(G4_EXT_FIELDS, struct.unpack_from(f"<{G4_EXT_WORDS}I", block, HEADER_SIZE), strict=True))
    for p in range(min(ext["nphases"], 32)):
        if len(block) < off + 4 * G4_PH_WORDS * (p + 1):
            return None
        d = dict(
            zip(G4_PHASE_FIELDS, struct.unpack_from(f"<{G4_PH_WORDS}I", block, off + 4 * G4_PH_WORDS * p), strict=True)
        )
        if d["kind"] == 5 and d["status"] == 1 and d["code"] and 0 < d["words"] <= G4_FUNC_MAX:
            return d["code"], d["words"]
    return None


def g4_mailbox_words(mask: int | None = None, flags: int = 0) -> list[int]:
    """Mailbox for the G474 program: phase mask (MB_F_PHASES), MB_F_ONEPASS. Clock and FLASH_ACR are set by the
    program itself (phases A–H), so MB_F_ACR / MB_F_CLK are not used."""
    w = [0] * 16
    w[0], w[1], w[2], w[3] = MB_MAGIC, MB_VERSION, FAMILY_CODES["G4"], flags
    w[4] = FAMILIES["G4"]["acr"]
    if mask is not None:
        w[3] |= MB_F_PHASES
        w[12] = mask & ((1 << len(G4_PHASES)) - 1)
    w[15] = ~sum(w[:15]) & 0xFFFFFFFF
    return w


def parse_phases(text: str) -> int:
    """'A,C,G' -> phase mask of the G474 program."""
    mask = 0
    for x in re.split(r"[,\s]+", text.strip()):
        if not x:
            continue
        if x.upper() not in G4_PHASES:
            raise CalibError(f"Nieznana faza {x} (fazy programu {G4_BOARD_NAME}: {', '.join(G4_PHASES)}).")
        mask |= 1 << G4_PHASES.index(x.upper())
    if not mask:
        raise CalibError("--phases: podaj co najmniej jedną fazę, np. A,C,G.")
    return mask


def fnv1a_words(data: bytes) -> int:
    """FNV-1a 32 over little-endian words: g474.c g4_hash (flash_hash of the program)."""
    h = 2166136261
    for (w,) in struct.iter_unpack("<I", data[: len(data) // 4 * 4]):
        h = ((h ^ w) * 16777619) & 0xFFFFFFFF
    return h


def is_g474_elf(info: dict | None) -> bool:
    return bool(info) and "g4_vectors" in info["symbols"]


def pass_name(req: int) -> str:
    bits = [ACTLR_PASSES[b][0] for b in ACTLR_PASSES if req & b]
    return "ACTLR." + "+".join(bits) if bits else "zwykły"


def describe_fault(h: dict, symbols: dict | None) -> str:
    exc = {2: "NMI", 3: "HardFault", 4: "MemManage", 5: "BusFault", 6: "UsageFault", 7: "SecureFault", 11: "SVCall"}
    ipsr = h["fault_ipsr"]
    parts = [f"wyjątek {exc.get(ipsr, ipsr)}"]
    cfsr = h["fault_cfsr"]
    bits = {
        0: "IACCVIOL",
        1: "DACCVIOL",
        8: "IBUSERR",
        9: "PRECISERR",
        10: "IMPRECISERR",
        16: "UNDEFINSTR",
        17: "INVSTATE",
        18: "INVPC",
        19: "NOCP (instrukcja FPU przy wyłączonym FPU)",
        24: "UNALIGNED",
        25: "DIVBYZERO",
    }
    names = [v for b, v in bits.items() if cfsr >> b & 1]
    if cfsr:
        parts.append(f"CFSR 0x{cfsr:08X} ({', '.join(names) or '?'})")
    if h["fault_hfsr"]:
        parts.append(f"HFSR 0x{h['fault_hfsr']:08X}")
    if cfsr >> 15 & 1:
        parts.append(f"BFAR 0x{h['fault_bfar']:08X}")
    pc = h["fault_pc"]
    fn = symbol_at(symbols, pc) if symbols else None
    parts.append(f"PC 0x{pc:08X}" + (f" ({fn})" if fn else ""))
    return ", ".join(parts)


# ================================================================================================ model comparison
def load_json(path: Path) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def model_key(core: str, req: int, expected: dict) -> tuple[str, str]:
    """(key in expected.json for the pass, note). The ACTLR bits of the pass map to model parameter variants."""
    base = MODEL_CORE.get(core, core)
    sets = [ACTLR_PASSES[b][1] for b in ACTLR_PASSES if req & b]
    if not sets:
        return base, ""
    key = f"{base}:{','.join(sets)}"
    if key in expected:
        return key, ""
    return base, f"brak wariantu {key} w danych modelu — porównanie z przebiegiem zwykłym modelu"


def compare(result: dict, expected: dict) -> list[dict]:
    """One row per (pass, case): board min/max per copy vs the model."""
    core = result["core"]
    copies = result["header"]["copies"] or 16
    rows = []
    for ps in result["passes"]:
        key, note = model_key(core, ps["req"], expected)
        applied = (ps["actlr"] & ps["req"]) == ps["req"]
        model = expected.get(key, {})
        for case, reps in ps["cases"].items():
            if not reps:
                continue
            lo, hi = min(reps) / copies, max(reps) / copies
            m = model.get(case)
            rows.append(
                {
                    "pass": ps["index"],
                    "pass_name": pass_name(ps["req"]),
                    "applied": applied,
                    "model_key": key,
                    "model_note": note,
                    "case": case,
                    "board": lo,
                    "board_max": hi,
                    "reps": reps,
                    "stable": lo == hi,
                    "model": m,
                    "diff": None if m is None else round(lo - m, 4),
                }
            )
    return rows


def suggest(rows: list[dict], sensitivity: dict, core: str, limit: int = 8) -> list[dict]:
    """Model parameter changes (sensitivity.json: one parameter ±1) that explain the differences of the normal pass."""
    base = MODEL_CORE.get(core, core)
    table = sensitivity.get(base) or {}
    normal = {r["case"]: r for r in rows if r["pass"] == 0 and r["model"] is not None}
    wrong = {c for c, r in normal.items() if r["diff"]}
    if not wrong:
        return []
    out = []
    for alt, changes in table.items():
        param, _, value = alt.partition("=")
        fixed = sorted(c for c in wrong if c in changes and changes[c] == normal[c]["board"])
        if not fixed:
            continue
        broken = sorted(c for c, v in changes.items() if c in normal and c not in wrong and v != normal[c]["board"])
        closer = sorted(
            c
            for c in wrong
            if c in changes and c not in fixed and abs(changes[c] - normal[c]["board"]) < abs(normal[c]["diff"])
        )
        current = (sensitivity.get("_base", {}).get(base) or {}).get(param)
        out.append(
            {
                "param": param,
                "from": current,
                "to": float(value) if "." in value else int(value),
                "fixes": fixed,
                "closer": closer,
                "breaks": broken,
                "score": len(fixed) - len(broken),
                "command": f"python3 tests/calib/run.py --cores {base} --set {alt}",
            }
        )
    out.sort(key=lambda s: (-s["score"], -len(s["fixes"]), s["param"]))
    return [s for s in out if s["score"] > 0][:limit]


# cases a model parameter cannot explain (no ±1 change fixes them): what the difference means
CASE_HINTS = {
    "alu_pair": "M33: dwie niezależne instrukcje 16-bit w 1 cyklu = dual issue (model M33 nie paruje: zmiana modelu)",
    "dual_": "M33: para instrukcji szybciej niż suma = dual issue (model M33 nie paruje: zmiana modelu)",
    "vfma_x8": "czy FPU M4 jest potokowy dla VFMA (fpMacOcc)",
    "udiv": "dzielenie: model 2 + ⌈b/4⌉ (divMin, divMax) — Arm podaje tylko zakres 2–12",
    "umull": "długie mnożenie M3: longMulFast / longMulSlow",
}


def hint_for(case: str) -> str | None:
    for k, v in CASE_HINTS.items():
        if case == k or (k.endswith("_") and case.startswith(k)):
            return v
    return None


# ================================================================================================ backends
def strip_ansi(text: str) -> str:
    return re.sub(r"\x1b\[[0-9;]*[A-Za-z]", "", text)


INFO_KEYS = (
    "ST-LINK SN",
    "ST-LINK FW",
    "Board",
    "Voltage",
    "SWD freq",
    "Connect mode",
    "Reset mode",
    "Device ID",
    "Revision ID",
    "Device name",
    "Flash size",
    "Device type",
    "Device CPU",
    "BL Version",
)


def parse_connect_info(text: str) -> dict:
    """Connection info printed by STM32_Programmer_CLI -c (UM2237): {"Device ID": "0x413", …}."""
    info = {}
    for line in strip_ansi(text).splitlines():
        m = re.match(r"\s*([A-Za-z][A-Za-z -]*?)\s*:\s*(.*?)\s*$", line)
        if m and m.group(1) in INFO_KEYS and m.group(1) not in info:
            info[m.group(1)] = m.group(2)
    return info


def parse_words(text: str) -> dict[int, int]:
    """Memory read with -r32: lines "0x20000040 : 42434C43 00000001 …" -> {address: word}."""
    out = {}
    for line in strip_ansi(text).splitlines():
        m = re.match(r"\s*0x([0-9A-Fa-f]{8})\s*:\s*((?:[0-9A-Fa-f]{8}\s*)+)$", line)
        if not m:
            continue
        addr = int(m.group(1), 16)
        for i, w in enumerate(m.group(2).split()):
            out[addr + 4 * i] = int(w, 16)
    return out


def words_from(mem: dict[int, int], addr: int, n: int) -> list[int]:
    missing = [a for a in range(addr, addr + 4 * n, 4) if a not in mem]
    if missing:
        raise CalibError(f"Odczyt pamięci niepełny: brak słowa pod 0x{missing[0]:08X}.")
    return [mem[a] for a in range(addr, addr + 4 * n, 4)]


def cli_error_message(text: str) -> str | None:
    """Polish explanation of a failed STM32_Programmer_CLI run (None: no error found)."""
    t = strip_ansi(text)
    low = t.lower()
    errors = [ln.strip() for ln in t.splitlines() if re.match(r"\s*error\b", ln, re.I)]
    if re.search(r"no (debug probe|st-?link)|st-?link.*not (found|detected)|no stlink", low):
        return (
            "Nie znaleziono sondy ST-LINK. Podłącz płytkę kablem USB do złącza ST-LINK (na Nucleo: USB przy "
            "przycisku RESET, nie USB „user”) i sprawdź uprawnienia (Linux: reguły udev z STM32CubeCLT, "
            "pliki 49-stlinkv*.rules w STLink-gdb-server/bin, potem ponowne podłączenie). "
            "Lista sond: STM32_Programmer_CLI -l st-link."
        )
    if re.search(r"no stm32 target|target not found|unable to get core id|cannot connect to target", low):
        return (
            "Sonda ST-LINK jest, ale nie widzi układu. Sprawdź zasilanie płytki, zworki między ST-LINK a układem "
            "(ustawienie fabryczne), czy program na układzie nie wyłącza SWD albo nie usypia rdzenia (spróbuj "
            "--mode UR, połączenie pod resetem) i czy układ nie jest zabezpieczony (RDP)."
        )
    if errors and re.search(r"read ?out protection|\brdp\b", low):
        return "Układ ma włączone zabezpieczenie odczytu (RDP): zdejmij je w STM32CubeProgrammer (to kasuje flash)."
    if errors and re.search(r"held under reset|dev_target_held", low):
        return "Układ jest trzymany w resecie (przycisk RESET, zworka NRST?)."
    if errors:
        return "STM32_Programmer_CLI zgłosił błąd: " + " / ".join(errors[:3])
    return None


def find_cli(explicit: str | None = None) -> str | None:
    if explicit:
        return explicit if Path(explicit).exists() or shutil.which(explicit) else None
    exe = "STM32_Programmer_CLI" + (".exe" if os.name == "nt" else "")
    path = shutil.which(exe)
    if path:
        return path
    home = Path.home()
    pats = [
        str(home / "st" / "stm32cubeclt_*" / "STM32CubeProgrammer" / "bin" / exe),
        "/opt/st/stm32cubeclt_*/STM32CubeProgrammer/bin/" + exe,
        str(home / "STMicroelectronics" / "STM32Cube" / "STM32CubeProgrammer" / "bin" / exe),
        "/usr/local/STMicroelectronics/STM32Cube/STM32CubeProgrammer/bin/" + exe,
        "C:/ST/STM32CubeCLT_*/STM32CubeProgrammer/bin/" + exe,
        "C:/Program Files/STMicroelectronics/STM32Cube/STM32CubeProgrammer/bin/" + exe,
        str(home / "st" / "stm32cubeide_*" / "plugins" / "*cubeprogrammer*" / "tools" / "bin" / exe),
    ]
    for p in pats:
        hits = sorted(glob.glob(p), reverse=True)
        if hits:
            return hits[0]
    return None


def find_near_cli(cli: str | None, rel: str, name: str) -> str | None:
    """A tool next to STM32CubeProgrammer in the same STM32CubeCLT (ST-LINK_gdbserver, arm-none-eabi-gdb)."""
    exe = name + (".exe" if os.name == "nt" else "")
    if shutil.which(exe):
        return shutil.which(exe)
    roots = []
    if cli:
        roots.append(Path(cli).resolve().parents[2])
    roots += [Path(p) for p in sorted(glob.glob(str(Path.home() / "st" / "stm32cubeclt_*")), reverse=True)]
    for r in roots:
        cand = r / rel / exe
        if cand.is_file():
            return str(cand)
    return None


class Console:
    def __init__(self, verbose: bool = False):
        self.verbose = verbose

    def say(self, msg: str) -> None:
        print(msg, flush=True)

    def debug(self, msg: str) -> None:
        if self.verbose:
            print("  " + msg.replace("\n", "\n  "), flush=True)


class CliBackend:
    """STM32_Programmer_CLI over SWD (ST-LINK)."""

    name = "STM32_Programmer_CLI"

    def __init__(self, cli: str, ui: Console, sn: str | None = None, freq: int | None = None, mode: str | None = None):
        self.cli, self.ui, self.sn, self.freq, self.mode = cli, ui, sn, freq, mode
        self.dry = False
        self.commands: list[list[str]] = []
        self.connect_mode = None
        self.pre_reset: list[tuple[int, int]] = []

    def conn(self, mode: str) -> list[str]:
        c = ["-c", "port=SWD", f"mode={mode}"]
        if self.sn:
            c.append(f"sn={self.sn}")
        if self.freq:
            c.append(f"freq={self.freq}")
        return c

    def run(self, args: list[str], timeout: float = 120, check: bool = True) -> str:
        cmd = [self.cli, *args]
        self.commands.append(cmd)
        self.ui.debug("$ " + shlex.join(cmd))
        if self.dry:
            return ""
        try:
            p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, errors="replace")
        except subprocess.TimeoutExpired as exc:
            raise CalibError(f"STM32_Programmer_CLI nie odpowiedział w {timeout:.0f} s ({shlex.join(cmd)}).") from exc
        except OSError as exc:
            raise CalibError(f"Nie można uruchomić {self.cli}: {exc}") from exc
        out = strip_ansi(p.stdout + p.stderr)
        self.ui.debug(out.strip()[-4000:])
        if check:
            msg = cli_error_message(out)
            if msg or p.returncode != 0:
                raise CalibError(msg or f"STM32_Programmer_CLI zakończył się kodem {p.returncode}.")
        return out

    def version(self) -> str:
        m = re.search(r"version:?\s*v?([\d.]+)", self.run(["--version"], timeout=30, check=False), re.I)
        return m.group(1) if m else "?"

    def read(self, addr: int, nwords: int, mode: str = "HOTPLUG") -> tuple[list[int], str]:
        # -r32 reads at most 32 KB at a time ("Read 32-bit max size allowed is 32Kbytes"): larger blocks in parts
        if nwords > 8192:
            parts = [self.read(addr + 4 * k, min(8192, nwords - k), mode) for k in range(0, nwords, 8192)]
            return [w for p in parts for w in p[0]], "\n".join(p[1] for p in parts)
        out = self.run(self.conn(mode) + ["-r32", f"0x{addr:08X}", str(nwords * 4)])
        if self.dry:
            return [0] * nwords, out
        return words_from(parse_words(out), addr, nwords), out

    def identify(self) -> dict:
        """Connect without disturbing the core (hot-plug; under reset if that fails): device info, CPUID, MVFR0."""
        modes = [self.mode] if self.mode else ["HOTPLUG", "UR"]
        last = None
        for mode in modes:
            try:
                (cpuid,), out = self.read(0xE000ED00, 1, mode)
                self.connect_mode = mode
                break
            except CalibError as exc:
                last = exc
                if "Nie znaleziono sondy" in str(exc):
                    raise
        else:
            raise last or CalibError("Połączenie nieudane.")
        info = parse_connect_info(out)
        mvfr0 = None
        if decode_cpuid(cpuid)["core"] in FP_CORES:
            (mvfr0,), _ = self.read(0xE000EF40, 1, self.connect_mode)
        dev = info.get("Device ID")
        return {
            "cpuid": cpuid,
            "mvfr0": mvfr0,
            "info": info,
            "device_id": int(dev, 16) if dev and re.match(r"0x[0-9a-fA-F]+$", dev) else None,
            "device_name": info.get("Device name"),
        }

    def flash_and_start(self, elf: Path, mbox: list[int]) -> None:
        """Download the ELF, write the mailbox into RAM, reset (the firmware starts and reads the mailbox)."""
        args = ["-w", str(elf), "-v", "-w32", f"0x{MBOX_ADDR:08X}", *[f"0x{w:08X}" for w in mbox]]
        for addr, word in self.pre_reset:
            args += ["-w32", f"0x{addr:08X}", f"0x{word:08X}"]
        args.append("-rst")
        modes = [self.mode] if self.mode else ["NORMAL", "UR"]
        last = None
        for mode in modes:
            try:
                out = self.run(["-q", *self.conn(mode), *args], timeout=180)
                if not self.dry and not re.search(r"download (complete|verified)|file download complete", out, re.I):
                    self.ui.debug("(brak komunikatu o zakończeniu wgrywania — sprawdzam blok wyników)")
                return
            except CalibError as exc:
                last = exc
                if "Nie znaleziono sondy" in str(exc):
                    raise
        raise last or CalibError("Wgrywanie nieudane.")

    def read_header(self) -> bytes:
        words, _ = self.read(BLOCK_ADDR, HEADER_SIZE // 4)
        return words_to_bytes(words)

    def read_bytes(self, addr: int, size: int) -> bytes:
        words, _ = self.read(addr, (size + 3) // 4)
        return words_to_bytes(words)[:size]

    def run_firmware(self, elf: Path | None, mbox: list[int], timeout: float, no_flash: bool) -> dict:
        if not no_flash:
            self.ui.say(f"Wgrywam {elf} i uruchamiam (reset)…")
            self.flash_and_start(elf, mbox)
        if self.dry:
            self.read(BLOCK_ADDR, HEADER_SIZE // 4)
            return {}
        return poll_until_done(self.read_header, self.read_bytes, timeout, self.ui, first_delay=0 if no_flash else 1.0)

    def close(self) -> None:
        pass


def poll_until_done(
    read_header, read_bytes, timeout: float, ui: Console, interval: float = 0.5, first_delay: float = 0
) -> dict:
    """Poll the header until state is done or error, then read the whole block and the name blob.

    Every read is a debug access to SRAM while the core runs, so it may steal a bus cycle from a measurement: the
    first read waits first_delay (most of the run at 4-16 MHz), and the report takes the minimum of the repetitions.
    """
    t0 = time.monotonic()
    time.sleep(first_delay)
    hdr = b""
    while True:
        try:
            hdr = read_header()
            h = dict(zip(BLOCK_FIELDS, struct.unpack_from(f"<{len(BLOCK_FIELDS)}I", hdr), strict=True))
        except CalibError as exc:
            if time.monotonic() - t0 > timeout:
                raise
            ui.debug(f"odczyt nieudany: {exc}")
            h = {"magic": 0, "state": 0}
        if h["magic"] == CB_MAGIC and h["state"] in (3, 4):
            break
        if time.monotonic() - t0 > timeout:
            st = STATES.get(h.get("state", 0), h.get("state"))
            prog = h.get("progress", 0)
            where = f", przebieg {prog >> 8 & 0xFF}, powtórzenie {prog & 0xFF}" if h["magic"] == CB_MAGIC else ""
            if h["magic"] == CB_MAGIC and h.get("version") == G4_VERSION and (prog >> 16) < len(G4_PHASES):
                where = f", faza {G4_PHASES[prog >> 16]}" + where
            raise CalibError(
                f"Program nie zgłosił zakończenia w {timeout:.0f} s (stan: {st}{where}). "
                + (
                    "Blok wyników nie istnieje: program nie wystartował. Sprawdź BOOT0 (zworka, przycisk) i opcję "
                    "nBOOT0/nSWBOOT0. Układ, który był pusty przed wgraniem, może startować z bootloadera: odłącz "
                    "i podłącz zasilanie, potem uruchom z --no-flash (pomiar bez zmiany wait-state'ów)."
                    if h["magic"] != CB_MAGIC
                    else "Pomiar trwa za długo — zgłoś to z plikiem raportu (--no-flash zapisze stan)."
                )
            )
        time.sleep(interval)
    h = dict(zip(BLOCK_FIELDS, struct.unpack_from(f"<{len(BLOCK_FIELDS)}I", hdr), strict=True))
    ext = None
    if h["version"] == G4_VERSION:  # NUCLEO-G474RE program: block size and name blobs from the extension
        e = read_bytes(BLOCK_ADDR + HEADER_SIZE, 4 * G4_EXT_WORDS)
        ext = dict(zip(G4_EXT_FIELDS, struct.unpack_from(f"<{G4_EXT_WORDS}I", e), strict=True))
        size = 4 * min(ext["block_words"], 0x4000) if ext["board"] == G4_BOARD else HEADER_SIZE + len(e)
    else:
        size = HEADER_SIZE + 4 * h["npasses"] * h["nreps"] * h["ncases"]
    block = read_bytes(BLOCK_ADDR, size) if h["state"] == 3 or h["ncases"] else hdr
    names = read_bytes(h["names_addr"], h["names_size"]) if h["names_addr"] and h["names_size"] else b""
    raw = {"block": block, "names": names, "seconds": round(time.monotonic() - t0, 1)}
    if ext and ext["board"] == G4_BOARD:
        for key in ("kern_names", "irq_names", "xnames"):
            addr, n = ext[key + "_addr"], ext[key + "_size"]
            raw[key] = read_bytes(addr, n) if addr and 0 < n <= 4096 else b""
        fd = g4_func_desc(block) if h["state"] == 3 else None
        if fd:
            raw["func"] = read_bytes(fd[0], 4 * fd[1])
    return raw


class GdbBackend:
    """arm-none-eabi-gdb with ST-LINK_gdbserver (started here) or with a running GDB server (--gdb-remote)."""

    name = "GDB"

    def __init__(
        self,
        gdb: str,
        ui: Console,
        server: str | None = None,
        cli: str | None = None,
        remote: str | None = None,
        port: int = 61234,
        sn: str | None = None,
        reset_cmd: str | None = None,
    ):
        self.gdb, self.ui, self.server, self.cli = gdb, ui, server, cli
        self.remote, self.port, self.sn = remote, port, sn
        self.reset_cmd = reset_cmd or ("monitor reset" if not remote else "monitor reset halt")
        self.proc = None
        self.pre_reset: list[tuple[int, int]] = []
        self.started = False
        self.dry = False
        self.commands: list[list[str]] = []
        self.work = Path(tempfile.mkdtemp(prefix="cl-calib-gdb-"))

    @property
    def target(self) -> str:
        return self.remote or f"localhost:{self.port}"

    def server_cmd(self) -> list[str]:
        cmd = [self.server, "-p", str(self.port), "-d", "-s", "-e"]
        if self.cli:
            cmd += ["-cp", str(Path(self.cli).parent)]
        if self.sn:
            cmd += ["-i", self.sn]
        return cmd

    def start_server(self) -> None:
        if self.remote or self.started:
            return
        self.started = True
        cmd = self.server_cmd()
        self.commands.append(cmd)
        self.ui.debug("$ " + shlex.join(cmd) + " &")
        if self.dry:
            return
        log = open(self.work / "gdbserver.log", "w")  # noqa: SIM115 — kept open while the server runs
        self.proc = subprocess.Popen(cmd, stdout=log, stderr=subprocess.STDOUT, cwd=self.work)
        t0 = time.monotonic()
        while time.monotonic() - t0 < 20:
            if self.proc.poll() is not None:
                tail = (self.work / "gdbserver.log").read_text(errors="replace")[-1500:]
                raise CalibError("ST-LINK_gdbserver zakończył się:\n" + tail + "\n" + (cli_error_message(tail) or ""))
            try:
                with socket.create_connection(("127.0.0.1", self.port), timeout=0.5):
                    return
            except OSError:
                time.sleep(0.3)
        raise CalibError(f"ST-LINK_gdbserver nie nasłuchuje na porcie {self.port} po 20 s.")

    def gdb_run(self, elf: Path | None, cmds: list[str], timeout: float) -> str:
        argv = [self.gdb, "-nx", "-batch", "-q"]
        if elf:
            argv.append(str(elf))
        pre = ["set pagination off", "set confirm off", f"target extended-remote {self.target}"]
        for c in pre + cmds:
            argv += ["-ex", c]
        self.commands.append(argv)
        self.ui.debug("$ " + shlex.join(argv))
        if self.dry:
            return ""
        try:
            p = subprocess.run(argv, capture_output=True, text=True, timeout=timeout, errors="replace")
        except subprocess.TimeoutExpired as exc:
            raise CalibError(
                f"GDB: program nie dotarł do calib_board_done w {timeout:.0f} s (zawieszony? zły ELF?)."
            ) from exc
        out = p.stdout + p.stderr
        self.ui.debug(out.strip()[-4000:])
        if re.search(r"Connection refused|Remote connection closed|could not connect", out, re.I):
            raise CalibError(f"GDB nie połączył się z serwerem {self.target}:\n{out.strip()[-800:]}")
        return out

    @staticmethod
    def parse_x(out: str) -> dict[int, int]:
        """Values of "x/wx ADDR" lines: 0xe000ed00:\t0x410fc241."""
        vals = {}
        for m in re.finditer(r"^0x([0-9a-f]+)(?: <[^>]*>)?:\s+0x([0-9a-f]+)", out, re.M | re.I):
            vals[int(m.group(1), 16)] = int(m.group(2), 16)
        return vals

    def identify(self) -> dict:
        self.start_server()
        addrs = [0xE000ED00, 0xE000EF40] + sorted({a for v in DBGMCU_ADDRS.values() for a in v})
        out = self.gdb_run(None, [f"x/wx 0x{a:08X}" for a in addrs] + ["detach"], timeout=60)
        if self.dry:
            return {"cpuid": 0, "mvfr0": None, "info": {}, "device_id": None, "device_name": None}
        vals = self.parse_x(out)
        if 0xE000ED00 not in vals:
            raise CalibError("GDB: nie udało się odczytać CPUID (0xE000ED00):\n" + out.strip()[-800:])
        cpuid = vals[0xE000ED00]
        core = decode_cpuid(cpuid)["core"]
        dev = None
        for a in DBGMCU_ADDRS.get(core or "", ()):
            if a in vals and (vals[a] & 0xFFF) in DEV_IDS:
                dev = vals[a] & 0xFFF
                break
        return {
            "cpuid": cpuid,
            "mvfr0": vals.get(0xE000EF40) if core in FP_CORES else None,
            "info": {"Device ID": f"0x{dev:03X}" if dev else "?"},
            "device_id": dev,
            "device_name": None,
        }

    def run_firmware(self, elf: Path | None, mbox: list[int], timeout: float, no_flash: bool) -> dict:
        if elf is None:
            raise CalibError("Ścieżka GDB potrzebuje pliku ELF (symbole calib_result, calib_name_blob).")
        self.start_server()
        blk, nam = self.work / "block.bin", self.work / "names.bin"
        cmds = []
        if not no_flash:
            self.ui.say(f"GDB: wgrywam {elf} i uruchamiam…")
            cmds += [self.reset_cmd, "load"]
            cmds += [f"set {{unsigned int}}0x{MBOX_ADDR + 4 * i:08X} = 0x{w:08X}" for i, w in enumerate(mbox)]
            cmds += [f"set {{unsigned int}}0x{a:08X} = 0x{w:08X}" for a, w in self.pre_reset]
            cmds += [self.reset_cmd, "hbreak calib_board_done", "continue"]
        cmds += [
            f"dump binary memory {blk} &calib_result ((char *)&calib_result) + sizeof(calib_result)",
            f"dump binary memory {nam} &calib_name_blob[0] &calib_name_blob[0] + sizeof(calib_name_blob)",
        ]
        extra = {}
        if is_g474_elf(elf_info(elf)):  # names of the kernels and of the items of phase G
            for key, sym in (
                ("kern_names", "g4_kern_names"),
                ("irq_names", "g4_irq_names"),
                ("xnames", "calib_name_blob_x"),
            ):
                extra[key] = self.work / f"{key}.bin"
                cmds.append(f"dump binary memory {extra[key]} &{sym}[0] &{sym}[0] + sizeof({sym})")
            extra["func"] = self.work / "func.bin"  # phase I: the whole output area, cut to its length in decode
            end = G4_FUNC_OUT + 4 * G4_FUNC_MAX
            cmds.append(f"dump binary memory {extra['func']} 0x{G4_FUNC_OUT:08X} 0x{end:08X}")
        cmds += ["delete", "detach"]
        out = self.gdb_run(elf, cmds, timeout=timeout + 120)
        if self.dry:
            return {}
        if not blk.exists():
            raise CalibError("GDB nie zapisał bloku wyników:\n" + out.strip()[-800:])
        raw = {"block": blk.read_bytes(), "names": nam.read_bytes() if nam.exists() else b""}
        for key, path in extra.items():
            raw[key] = path.read_bytes() if path.exists() else b""
        return raw

    def close(self) -> None:
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.proc.kill()
        shutil.rmtree(self.work, ignore_errors=True)


def node_cmd() -> list[str] | None:
    if shutil.which("node"):
        return ["node"]
    if shutil.which("deno"):
        return ["deno", "run", "-A", "--unstable-detect-cjs"]
    return None


class SimBackend:
    """The CortexLab emulator instead of a board (tests/calib/board_emu.js): tests the whole path without hardware."""

    name = "emulator CortexLab"

    def __init__(self, core: str, ui: Console, board: str | None = None):
        self.core, self.ui, self.board = core, ui, board
        self.dry = False
        self.commands: list[list[str]] = []
        self.node = node_cmd()
        if not self.node:
            raise CalibError("--simulate potrzebuje node albo deno (emulator CortexLab w JavaScripcie).")

    def identify(self) -> dict:
        fp = self.core in FP_CORES
        info = {"Device name": f"emulator CortexLab ({self.core})", "Board": "symulacja"}
        if self.board:
            info = {"Device name": f"emulator CortexLab ({G4_BOARD_NAME}, STM32G474)", "Board": "symulacja"}
        return {
            "cpuid": SIM_CPUID[self.core],
            "mvfr0": 0x10110021 if fp else (0 if self.core == "m4nofp" else None),
            "info": info,
            "device_id": G4_DEV_ID if self.board else None,
            "device_name": None,
        }

    def run_firmware(self, elf: Path | None, mbox: list[int], timeout: float, no_flash: bool) -> dict:
        d = run_board_emu(self.node, elf, MODEL_CORE.get(self.core, self.core), mbox, self.ui, self.commands, timeout)
        if d.get("board"):
            regions = {int(k): words_to_bytes(v) for k, v in d["regions"].items()}
            regions[BLOCK_ADDR] = words_to_bytes(d["block"])
            raw = raw_from_regions(regions)
            if d.get("func"):
                raw["func"] = words_to_bytes(d["func"]["words"])
            raw["emulator"] = d["runs"]
            raw["uart_text"] = d.get("uart", "")
            raw["predictions"] = emu_predictions(d, "ten sam przebieg emulatora (--simulate)")
            return raw
        return {"block": words_to_bytes(d["block"]), "names": words_to_bytes(d["names"]), "emulator": d["passes"]}

    def close(self) -> None:
        pass


def run_board_emu(
    node: list[str], elf: Path, core: str, mbox: list[int] | None, ui: Console, log: list | None = None, timeout=300
) -> dict:
    """tests/calib/board_emu.js on the ELF: the result block as the emulator writes it (JSON)."""
    cmd = [*node, str(HERE / "board_emu.js"), str(elf), f"--core={core}"]
    if mbox:
        cmd.append("--mbox=" + ",".join(str(w) for w in mbox))
    if log is not None:
        log.append(cmd)
    ui.debug("$ " + shlex.join(cmd))
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=max(timeout, 300))
    except subprocess.TimeoutExpired as exc:
        raise CalibError("Emulator nie skończył w czasie (board_emu.js).") from exc
    if p.returncode != 0:
        raise CalibError("Emulator: " + (p.stderr or p.stdout).strip()[-1500:])
    return json.loads(p.stdout)


def emu_predictions(d: dict, source: str) -> dict:
    """Emulator output of the G474 program -> predictions for analyze_g474 (decoded block, runs)."""
    regions = {int(k): words_to_bytes(v) for k, v in d["regions"].items()}
    regions[BLOCK_ADDR] = words_to_bytes(d["block"])
    raw = raw_from_regions(regions)
    if d.get("func"):
        raw["func"] = words_to_bytes(d["func"]["words"])
    result = decode_raw(raw)
    runs = [{k: r.get(k) for k in ("label", "params", "phases", "state", "stop", "cycles", "ins")} for r in d["runs"]]
    return {
        "source": source,
        "runs": runs,
        "result": result,
        "block_hex": raw["block"].hex(),
        "func_hex": (raw.get("func") or b"").hex(),
    }


EMU_CACHE_FORMAT = "cortexlab-g474-emu/1"


def g4_predictions(elf: Path | None, ui: Console, run: bool = True) -> dict | None:
    """Emulator values of every phase of the G474 program for this ELF: a fresh board_emu.js run (node or deno;
    saved next to the ELF as <name>.emu.json) or, without node, the saved file of the same ELF (SHA-256)."""
    if not elf or not Path(elf).exists():
        return None
    elf = Path(elf)
    sha = hashlib.sha256(elf.read_bytes()).hexdigest()
    cache = elf.with_name(elf.stem + ".emu.json")
    node = node_cmd() if run else None
    if node:
        ui.say("Przewidywania: emulator CortexLab na tym samym pliku ELF (board_emu.js)…")
        try:
            d = run_board_emu(node, elf, "m4", None, ui)
        except CalibError as exc:
            ui.say(f"UWAGA: {exc}")
        else:
            try:
                cache.write_text(json.dumps({"format": EMU_CACHE_FORMAT, "sha256": sha, "emu": d}) + "\n")
            except OSError:
                pass
            return emu_predictions(d, "emulator CortexLab (board_emu.js, ten sam ELF)")
    if cache.exists():
        try:
            c = load_json(cache)
        except (OSError, ValueError):
            c = {}
        if c.get("format") == EMU_CACHE_FORMAT and c.get("sha256") == sha:
            return emu_predictions(c["emu"], f"zapisany przebieg emulatora ({cache.name})")
        ui.say(f"UWAGA: {cache.name} dotyczy innego pliku ELF: pominięty.")
    return None


# ================================================================================================ firmware
def load_fw_build():
    spec = importlib.util.spec_from_file_location("calib_board_build", FW_DIR / "build.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def ensure_elf(core: str, toolchain: str, ui: Console, rebuild: bool = False) -> Path:
    fw = load_fw_build()
    comp = fw.find_compiler(toolchain)
    kind = comp["kind"] if comp else ("clang" if "clang" in toolchain else "gcc")
    elf = fw.elf_path(core, kind)
    if not rebuild and not fw.is_stale(elf):
        return elf
    if not comp:
        if elf.exists():
            ui.say(f"UWAGA: brak kompilatora ({toolchain}), używam starszego {elf}.")
            return elf
        raise CalibError(
            f"Brak programu {elf} i kompilatora ({toolchain}) do jego zbudowania. Zainstaluj STM32CubeCLT "
            "(arm-none-eabi-gcc) albo podaj gotowy plik przez --elf."
        )
    ui.say(f"Buduję program kalibracyjny dla {core} ({kind})…")
    res = fw.build_one(core, comp)
    if not res["ok"]:
        raise CalibError(f"Budowanie {core} nieudane:\n{res['log'][-2500:]}")
    return Path(res["elf"])


def ensure_board_elf(board: str, toolchain: str, ui: Console, rebuild: bool = False) -> Path:
    """Program of a board (tests/calib/board/build/<toolchain>/calib_<board>.elf), built when missing or stale."""
    fw = load_fw_build()
    comp = fw.find_compiler(toolchain)
    kind = comp["kind"] if comp else ("clang" if "clang" in toolchain else "gcc")
    elf = fw.board_elf_path(board, kind)
    if not rebuild and not fw.is_stale(elf, fw.board_sources(board)):
        return elf
    if not comp:
        if elf.exists():
            ui.say(f"UWAGA: brak kompilatora ({toolchain}), używam starszego {elf}.")
            return elf
        raise CalibError(
            f"Brak programu {elf} i kompilatora ({toolchain}) do jego zbudowania. Zainstaluj STM32CubeCLT "
            "(arm-none-eabi-gcc) albo podaj gotowy plik przez --elf."
        )
    ui.say(f"Buduję program kalibracyjny dla {G4_BOARD_NAME} ({kind})…")
    res = fw.build_board(board, comp)
    if not res["ok"]:
        raise CalibError(f"Budowanie {board} nieudane:\n{res['log'][-2500:]}")
    return Path(res["elf"])


# ================================================================================================ UART (VCP)
def read_uart(port: str, timeout: float, ui: Console, baud: int = 115200) -> str:
    """Text from the ST-LINK virtual COM port until the end of a complete dump ("CLCB2 END") or the timeout.

    Linux and macOS: termios (standard library). Windows: pyserial (pip install pyserial) when installed."""
    ui.say(f"Czytam {port} ({baud} 8N1). Naciśnij RESET (pełny pomiar, ok. 10 s) albo B1 (ponowne wypisanie wyników)…")
    chunks: list[bytes] = []

    def done() -> bool:
        text = b"".join(chunks).decode("latin-1")
        return "CLCB2 END" in text[text.rfind("CLCB2 BEGIN") :] if "CLCB2 BEGIN" in text else False

    t0 = time.monotonic()
    if os.name == "nt":
        try:
            import serial  # type: ignore[import-not-found]  # pyserial, optional
        except ImportError as exc:
            raise CalibError(
                "--uart na Windows potrzebuje modułu pyserial (pip install pyserial). Bez niego: otwórz port ST-Link "
                "VCP w terminalu (np. PuTTY, Tera Term, terminal STM32CubeIDE), 115200 8N1, zapisz cały log do pliku "
                "i uruchom board.py --uart-log PLIK."
            ) from exc
        with serial.Serial(port, baud, timeout=0.2) as ser:
            while time.monotonic() - t0 < timeout and not done():
                chunks.append(ser.read(4096))
    else:
        import select
        import termios
        import tty

        try:
            fd = os.open(port, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
        except OSError as exc:
            raise CalibError(
                f"Nie można otworzyć {port}: {exc}. Linux: port to zwykle /dev/ttyACM0 i wymaga grupy dialout "
                "(albo uucp); macOS: /dev/cu.usbmodem…"
            ) from exc
        try:
            old = termios.tcgetattr(fd)
            tty.setraw(fd)
            attrs = termios.tcgetattr(fd)
            speed = getattr(termios, f"B{baud}")
            attrs[4] = attrs[5] = speed  # ispeed, ospeed
            attrs[2] = (attrs[2] & ~(termios.PARENB | termios.CSTOPB | termios.CSIZE)) | termios.CS8 | termios.CLOCAL
            attrs[2] |= termios.CREAD
            termios.tcsetattr(fd, termios.TCSANOW, attrs)
            termios.tcflush(fd, termios.TCIFLUSH)
            while time.monotonic() - t0 < timeout and not done():
                r, _, _ = select.select([fd], [], [], 0.2)
                if r:
                    try:
                        chunks.append(os.read(fd, 4096))
                    except BlockingIOError:
                        pass
            termios.tcsetattr(fd, termios.TCSANOW, old)
        finally:
            os.close(fd)
    text = b"".join(chunks).decode("latin-1")
    if not done():
        raise CalibError(
            f"W {timeout:.0f} s z {port} nie przyszedł pełny zrzut wyników"
            + (f" (odebrano {len(text)} znaków)" if text else " (nic nie odebrano: zły port albo program nie działa)")
            + ". Naciśnij RESET albo B1 na płytce w czasie czytania, albo zwiększ --timeout."
        )
    return text


# ================================================================================================ report
def latency_of(family: str | None, acr: int) -> int | None:
    fam = FAMILIES.get(family or "")
    if not fam:
        return None
    lat = fam["lat"]
    return (acr & lat) >> ((lat & -lat).bit_length() - 1)


def analyze(
    raw: dict,
    ident: dict,
    family: str | None,
    core: str,
    elf: Path | None,
    expected: dict,
    sensitivity: dict,
    backend: str,
    notes: list[str],
    model_source: str,
) -> dict:
    result = decode_raw(raw)
    h = result["header"]
    warnings = list(notes)
    elfd = None
    if elf and Path(elf).exists():
        try:
            elfd = elf_info(Path(elf))
        except CalibError:
            elfd = None
    symbols = elfd["symbols"] if elfd else None
    if symbols and "calib_result" in symbols and symbols["calib_result"][0] != BLOCK_ADDR:
        warnings.append(f"ELF: calib_result pod 0x{symbols['calib_result'][0]:08X}, a nie 0x{BLOCK_ADDR:08X}.")
    if result["core"] and result["core"] != core:
        warnings.append(f"Program na płytce był zbudowany dla „{result['core']}”, a układ to „{core}”.")
    fw_core = result["core"] or core
    cpu = decode_cpuid(h["cpuid"]) if h["cpuid"] else decode_cpuid(ident.get("cpuid") or 0)
    if h["state"] == 4:
        msg = ERRORS.get(h["error"], f"błąd {h['error']}")
        if h["error"] == 1:
            msg += ": " + describe_fault(h, symbols)
        if h["error"] == 2:
            msg += ". Uruchom ponownie z --core m4nofp (wariant bez FPU)."
        warnings.insert(0, "PROGRAM ZGŁOSIŁ BŁĄD: " + msg)
    elif not result["complete"]:
        warnings.insert(0, "Blok wyników niepełny (pomiar nie zakończył się).")
    # flash wait states and clock
    flash = {"acr_addr": f"0x{h['acr_addr']:08X}" if h["acr_addr"] else None}
    if h["acr_addr"]:
        lat0, lat1 = latency_of(family, h["acr_reset"]), latency_of(family, h["acr_run"])
        flash.update(
            acr_reset=f"0x{h['acr_reset']:08X}",
            acr_run=f"0x{h['acr_run']:08X}",
            latency_reset=lat0,
            latency_run=lat1,
        )
        if lat1:
            warnings.append(
                f"Flash z {lat1} wait-state'ami (FLASH_ACR 0x{h['acr_run']:08X}): model liczy 0 WS, więc przypadki "
                "ze skokami i odczytami z flasha mogą wyjść większe niż w modelu."
            )
    else:
        warnings.append("FLASH_ACR nieznany (rodzina nierozpoznana albo program bez skrzynki): wait-state'y nieznane.")
    if h["clk_addr"]:
        flash["clock_reg"] = f"0x{h['clk_addr']:08X}"
        flash["clock_reset"] = f"0x{h['clk_reset']:08X}"
        flash["clock_run"] = f"0x{h['clk_run']:08X}"
    if h["mbox_status"] not in (0, 1):
        warnings.append("Skrzynka od hosta: " + MBOX_STATUS.get(h["mbox_status"], str(h["mbox_status"])))
    rows = compare(result, expected)
    if raw.get("emulator") and any(ps["req"] for ps in result["passes"]):
        warnings.append(
            "Symulacja: emulator nie modeluje ACTLR, przebiegi z bitami ACTLR liczy z parametrami modelu "
            + ", ".join(f"{n} → {p}" for n, p in ACTLR_PASSES.values())
            + "."
        )
    for ps in result["passes"]:
        if ps["req"] and (ps["actlr"] & ps["req"]) != ps["req"] and not raw.get("emulator"):
            warnings.append(
                f"Przebieg {pass_name(ps['req'])}: rdzeń nie przyjął bitu (ACTLR = 0x{ps['actlr']:08X}) — "
                "ten przebieg to w praktyce przebieg zwykły."
            )
    notes_model = {r["model_note"] for r in rows if r["model_note"]}
    warnings += sorted(notes_model)
    normal = [r for r in rows if r["pass"] == 0]
    diffs = [r for r in rows if r["diff"]]
    unstable = [r for r in rows if not r["stable"]]
    fractional = [r for r in rows if r["pass"] == 0 and r["board"] != int(r["board"])]
    if fractional:
        warnings.append(
            "Wyniki niecałkowite (na kopię) w: "
            + ", ".join(r["case"] for r in fractional[:12])
            + " — zwykle efekt pobierania instrukcji albo magistrali, nie samego potoku."
        )
    sugg = suggest(rows, sensitivity, fw_core)
    unexplained = sorted({r["case"] for r in normal if r["diff"]} - {c for s in sugg for c in s["fixes"]})
    hints = {c: hint_for(c) for c in unexplained if hint_for(c)}
    # effect of the ACTLR passes on the board itself
    effects = []
    by = {(r["pass"], r["case"]): r for r in rows}
    for ps in result["passes"][1:]:
        for case in result["names"]:
            a, b = by.get((0, case)), by.get((ps["index"], case))
            if a and b and (a["board"] != b["board"] or a["model"] != b["model"]):
                effects.append(
                    {
                        "pass": pass_name(ps["req"]),
                        "case": case,
                        "board_normal": a["board"],
                        "board_pass": b["board"],
                        "model_normal": a["model"],
                        "model_pass": b["model"],
                    }
                )
    g4 = None
    if result["version"] == G4_VERSION:
        g4, w = analyze_g474(result, raw.get("predictions"), expected, fw_core, elfd)
        warnings += w
    info = ident.get("info") or {}
    report = {
        "format": REPORT_FORMAT,
        "created": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
        "host": {"platform": platform.platform(), "python": platform.python_version(), "backend": backend},
        "probe": {k: info[k] for k in INFO_KEYS if k in info and not k.startswith("Device")},
        "device": {
            "name": ident.get("device_name") or info.get("Device name"),
            "id": f"0x{ident['device_id']:03X}" if ident.get("device_id") is not None else None,
            "family": family,
            "family_info": {k: v for k, v in FAMILIES.get(family or "", {}).items() if k in ("clock", "reset", "fix")},
            "cpu_cli": info.get("Device CPU"),
            "flash_size": info.get("Flash size"),
            "revision": info.get("Revision ID"),
        },
        "cpuid": cpu,
        "mvfr0": f"0x{ident['mvfr0']:08X}" if ident.get("mvfr0") is not None else None,
        "firmware": {
            "core": fw_core,
            "elf": str(elf) if elf else None,
            "sha256": elfd["sha256"] if elfd else None,
            "compiler": elfd["comment"] if elfd else None,
        },
        "run": {
            "state": STATES.get(h["state"], h["state"]),
            "error": ERRORS.get(h["error"], h["error"]),
            "features": [v for b, v in FEATURES.items() if h["features"] >> b & 1],
            "mailbox": MBOX_STATUS.get(h["mbox_status"], h["mbox_status"]),
            "cases": h["ncases"],
            "reps": h["nreps"],
            "passes": [
                {"name": pass_name(p["req"]), "actlr_req": f"0x{p['req']:08X}", "actlr": f"0x{p['actlr']:08X}"}
                for p in result["passes"]
            ],
            "actlr_reset": f"0x{h['actlr_reset']:08X}",
            "timer_check": h["timer_check"],
            "copies": h["copies"],
            "seconds": raw.get("seconds"),
        },
        "flash": flash,
        "model": model_source,
        "summary": {
            "compared": sum(1 for r in normal if r["model"] is not None),
            "match": sum(1 for r in normal if r["model"] is not None and not r["diff"]),
            "differ": sum(1 for r in normal if r["diff"]),
            "differ_all_passes": len(diffs),
            "unstable": len(unstable),
            "no_model": sorted({r["case"] for r in normal if r["model"] is None}),
        },
        "differences": [{k: r[k] for k in ("pass_name", "case", "model", "board", "board_max", "diff")} for r in diffs],
        "suggestions": sugg,
        "hints": hints,
        "actlr_effects": effects,
        "warnings": warnings,
        "results": rows,
        "raw": {"block": raw["block"].hex(), "names": (raw.get("names") or b"").hex()},
    }
    if g4:
        report["g474"] = g4
        report["raw"].update({k: (raw.get(k) or b"").hex() for k in ("kern_names", "irq_names", "xnames", "func")})
        if raw.get("uart_log"):
            report["raw"]["uart_log"] = raw["uart_log"]
    return report


# ---- NUCLEO-G474RE: analysis of the phases ------------------------------------------------------------------------
G4_REV = {0x1000: "A", 0x1001: "Z", 0x2000: "B", 0x2001: "Z", 0x2002: "Y", 0x2003: "X"}  # RM0440 47.6.1


def code_region(addr: int) -> str:
    a = addr & ~1
    if 0x08000000 <= a < 0x08080000:
        return "flash"
    if 0x10000000 <= a < 0x10008000:
        return "CCM SRAM"
    if 0x20000000 <= a < 0x20018000:
        return "SRAM1/2"
    return "?"


def acr_bits(acr: int) -> str:
    bits = [n for b, n in ((8, "PRFTEN"), (9, "ICEN"), (10, "DCEN")) if acr >> b & 1]
    return f"LATENCY {acr & 0xF}" + (", " + ", ".join(bits) if bits else ", ART wyłączony")


def g4_phase(result: dict | None, pid: str) -> dict | None:
    if not result or result.get("version") != 2:
        return None
    ph = next((x for x in result["phases"] if x["id"] == pid), None)
    return ph if ph and ph["complete"] else None


def per_copy(reps: list[int], copies: int) -> tuple[float, float] | None:
    return (min(reps) / copies, max(reps) / copies) if reps else None


def g4_calib_rows(ph: dict, model: dict | None, board_a: dict | None, copies: int, pass_index: int = 0) -> list[dict]:
    """Rows of a calib phase: board (min, max per copy) vs the model ({case: cycles per copy}) and vs phase A."""
    rows = []
    for case, reps in ph["passes"][pass_index]["cases"].items():
        v = per_copy(reps, copies)
        if v is None:
            continue
        m = (model or {}).get(case)
        a = board_a.get(case) if board_a else None
        rows.append(
            {
                "case": case,
                "board": v[0],
                "board_max": v[1],
                "stable": v[0] == v[1],
                "model": m,
                "diff": None if m is None else round(v[0] - m, 4),
                "a": a,
                "vs_a": None if a is None else round(v[0] - a, 4),
            }
        )
    return rows


def g4_irq_values(ph: dict, load: int) -> dict:
    """{item: (min raw, max raw, net)} of phase G; net = min raw - min raw of the base item (G4_IRQ_ITEMS). A packed
    item (G4_IRQ_PACKED) gives two: e.g. la_NN.st (low half) and la_NN.a (high half); st_ldm_N only when the
    program packs it (reports before 2026-12-11 have the entry delay alone)."""
    base_of = dict(G4_IRQ_ITEMS)
    mins = {}
    for n, reps in ph["items"].items():
        ok = [x for x in reps if x != G4_NONE]
        sfx = next((v for k, v in G4_IRQ_PACKED.items() if n.startswith(k)), None)
        if sfx and (sfx[1] == "a" or any(x >> 16 for x in ok)):
            for key, part in ((f"{n}.{sfx[0]}", [x & 0xFFFF for x in ok]), (f"{n}.{sfx[1]}", [x >> 16 for x in ok])):
                mins[key] = (min(part), max(part)) if part else None
            continue
        mins[n] = (min(ok), max(ok)) if ok else None
    out = {}
    for n, mm in mins.items():
        net = None
        b = base_of.get(n)
        if mm and b == "LOAD":
            net = mm[0] - (load + 1)
        elif mm and b and mins.get(b):
            net = mm[0] - mins[b][0]
        out[n] = (mm[0] if mm else None, mm[1] if mm else None, net)
    return out


FUNC_META = HERE / "board" / "g474_func.json"  # tests of phase I (gen_func.py)


def load_func_compare():
    spec = importlib.util.spec_from_file_location("calib_func_compare", HERE / "func_compare.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def g4_func_entry(ph: dict, emu_ph: dict | None) -> dict:
    """Phase I: results of the instruction tests on the board against the emulator (func_compare.py), per test."""
    words = ph.get("words") or []
    out: dict = {"func_words": len(words), "rows": []}
    none = {"compared": 0, "match": 0, "differ": 0, "unstable": 0}
    if not emu_ph or emu_ph.get("words") is None:
        return out | {
            "note": "brak przewidywań emulatora (node/deno albo zapisany przebieg board_emu.js)",
            "summary": none,
        }
    emu = emu_ph["words"]
    try:
        meta = load_json(FUNC_META)
    except (OSError, ValueError):
        meta = None
    if not meta or meta.get("words") != len(words):
        diff = sum(1 for a, b in zip(words, emu, strict=False) if a != b) + abs(len(words) - len(emu))
        out["note"] = f"{FUNC_META.name} nie pasuje do programu na płytce: porównanie tylko słowo po słowie"
        n = max(len(words), len(emu))
        out["summary"] = {"compared": n, "match": n - diff, "differ": diff}
        out["summary"]["unstable"] = 0
        if diff:
            out["func_warning"] = f"{diff} słów wyniku testu funkcjonalnego innych niż w emulatorze."
        return out
    res = load_func_compare().compare(meta, words, emu)
    keys = ("tests", "words", "counts", "tests_failed", "failed_forms", "ok")
    out["func"] = {k: res[k] for k in keys} | {"missing_words": res["missing_words"]}
    out["rows"] = res["mismatches"][:300]
    # every word counts (no "known" exclusions since metadata version 2)
    n = res["tests"]
    out["summary"] = {"compared": n, "match": n - res["tests_failed"], "differ": res["tests_failed"]}
    out["summary"]["unstable"] = 0
    if res["tests_failed"] or res["missing_words"]:
        forms = ", ".join(f"{f} ({n})" for f, n in list(res["failed_forms"].items())[:12])
        out["func_warning"] = (
            f"test funkcjonalny: {res['tests_failed']} z {res['tests']} testów daje na płytce inny wynik niż w "
            f"emulatorze ({forms or 'brak słów wyniku'}) — błąd funkcjonalny emulatora (szczegóły w raporcie)."
        )
    return out


def summarize(rows: list[dict], key: str = "diff") -> dict:
    cmp = [r for r in rows if r.get(key) is not None]
    return {
        "compared": len(cmp),
        "match": sum(1 for r in cmp if not r[key]),
        "differ": sum(1 for r in cmp if r[key]),
        "unstable": sum(1 for r in rows if r.get("stable") is False),
    }


def analyze_g474(result: dict, emu: dict | None, expected: dict, core: str, elfd: dict | None) -> tuple[dict, list]:
    """Section "g474" of the report: every phase against its model (G4_PHASE_INFO); warnings."""
    h, ext = result["header"], result["ext"]
    copies = h["copies"] or 16
    warnings: list[str] = []
    emu_res = emu.get("result") if emu else None
    idcode = ext["idcode"]
    elf_hash = None
    if elfd and ext["hash_size"]:
        data = elf_read(elfd, ext["hash_addr"], ext["hash_size"])
        elf_hash = fnv1a_words(data) if data else None
    same = None if elf_hash is None else elf_hash == ext["flash_hash"]
    if same is False:
        warnings.append(
            f"Program na płytce (skrót 0x{ext['flash_hash']:08X}) nie jest tym plikiem ELF (0x{elf_hash:08X}): "
            "przewidywania emulatora dotyczą innego kodu. Wgraj ten ELF albo podaj właściwy przez --elf."
        )
    if (idcode & 0xFFF) != G4_DEV_ID:
        warnings.append(f"DBGMCU_IDCODE 0x{idcode:08X}: to nie jest STM32G474 (DEV_ID 0x469).")
    if ext["clk_status"] not in (0, 1):
        warnings.append(
            "Zegar 170 MHz: " + G4_CLK.get(ext["clk_status"], str(ext["clk_status"])) + " — fazy C–F, H170 pominięte."
        )
    if ext["uart_status"] not in (0, 1):
        warnings.append("UART: " + G4_UART.get(ext["uart_status"], str(ext["uart_status"])) + ".")
    model_m4 = expected.get(MODEL_CORE.get(core, core), {})
    pa = g4_phase(result, "A")
    board_a = {c: per_copy(r, copies)[0] for c, r in pa["passes"][0]["cases"].items() if r} if pa else None
    px = g4_phase(result, "X16")
    board_x = {c: per_copy(r, copies)[0] for c, r in px["passes"][0]["cases"].items() if r} if px else None
    phases = []
    for ph in result["phases"]:
        pid, d = ph["id"], ph["desc"]
        title, model_name = G4_PHASE_INFO.get(pid, ("?", "?"))
        entry = {
            "id": pid,
            "title": title,
            "model": model_name,
            "status": G4_STATUS.get(ph["status"], str(ph["status"])),
            "ok": ph["complete"],
            "hclk_mhz": round(d["hclk"] / 1e6, 3) if d["hclk"] else None,
            "acr": f"0x{d['acr']:08X}" if d["acr"] else None,
            "flash": acr_bits(d["acr"]) if d["acr"] else None,
            "code": f"0x{d['code']:08X}" if d["code"] else None,
            "code_region": code_region(d["code"]) if d["code"] else None,
            "ms": round(d["cycles"] / d["hclk"] * 1000, 1) if d["hclk"] and ph["complete"] else None,
            "rows": [],
        }
        if not ph["complete"]:
            phases.append(entry)
            continue
        emu_ph = g4_phase(emu_res, pid)
        if ph["kind"] == "calib":
            if pid == "A":
                entry["passes"] = []
                for ps in ph["passes"]:
                    req = h[f"pass_req{ps['index']}"]
                    key, _ = model_key(core, req, expected)
                    rows = g4_calib_rows(ph, expected.get(key), None, copies, ps["index"])
                    entry["passes"].append({"name": pass_name(req), "model_key": key, **summarize(rows)})
                    if ps["index"] == 0:
                        entry["rows"] = rows
            elif pid in ("B", "E"):
                entry["rows"] = g4_calib_rows(ph, model_m4, board_a, copies)
            else:  # C, D, F: the emulator with the memory of the phase; F also against phase A
                model = None
                if emu_ph:
                    model = {c: per_copy(r, copies)[0] for c, r in emu_ph["passes"][0]["cases"].items() if r}
                else:
                    entry["note"] = "brak przewidywań emulatora (node/deno albo zapisany przebieg board_emu.js)"
                entry["rows"] = g4_calib_rows(ph, model, board_a, copies)
                if pid == "F":
                    entry["vs_a"] = summarize(entry["rows"], "vs_a")
        elif ph["kind"] == "calibx":  # X16, XC, XD: emulator of the same phase; XC, XD also against X16
            model = None
            if emu_ph:
                model = {c: per_copy(r, copies)[0] for c, r in emu_ph["passes"][0]["cases"].items() if r}
            else:
                entry["note"] = "brak przewidywań emulatora (node/deno albo zapisany przebieg board_emu.js)"
            entry["rows"] = g4_calib_rows(ph, model, None if pid == "X16" else board_x, copies)
        elif ph["kind"] == "func":
            entry.update(g4_func_entry(ph, emu_ph))
            if entry.get("func_warning"):
                warnings.append(f"Faza {pid}: {entry['func_warning']}")
            phases.append(entry)
            continue
        elif ph["kind"] == "irq":
            load = d["aux"] or ext["systick_load"]
            b = g4_irq_values(ph, load)
            m = g4_irq_values(emu_ph, emu_ph["desc"]["aux"] or load) if emu_ph else {}
            base_of = dict(G4_IRQ_ITEMS)
            for item, (lo, hi, net) in b.items():
                mlo, _mhi, mnet = m.get(item, (None, None, None))
                cmp_b, cmp_m = (net, mnet) if base_of.get(item) else (lo, mlo)
                entry["rows"].append(
                    {
                        "item": item,
                        "info": G4_IRQ_INFO.get(item, ""),
                        "base": base_of.get(item),
                        "board_raw": lo,
                        "board_max": hi,
                        "board_net": net,
                        "model_raw": mlo,
                        "model_net": mnet,
                        "stable": lo == hi,
                        "diff": None if cmp_b is None or cmp_m is None else cmp_b - cmp_m,
                    }
                )
            if not emu_ph:
                entry["note"] = "brak przewidywań emulatora (node/deno albo zapisany przebieg board_emu.js)"
        elif ph["kind"] == "kern":
            other = g4_phase(result, "H170" if pid == "H16" else "H16")
            for name, k in ph["kernels"].items():
                mk = emu_ph["kernels"].get(name) if emu_ph else None
                lo = min(k["cycles"]) if k["cycles"] else None
                mlo = min(mk["cycles"]) if mk and mk["cycles"] else None
                entry["rows"].append(
                    {
                        "kernel": name,
                        "board": lo,
                        "board_max": max(k["cycles"]) if k["cycles"] else None,
                        "stable": len(set(k["cycles"])) == 1,
                        "model": mlo,
                        "diff": None if lo is None or mlo is None else lo - mlo,
                        "checksum": f"0x{k['checksum']:08X}",
                        "model_checksum": f"0x{mk['checksum']:08X}" if mk else None,
                        "checksum_ok": None if not mk else mk["checksum"] == k["checksum"],
                        "same_as_other": None if not other else other["kernels"][name]["checksum"] == k["checksum"],
                    }
                )
            bad = [r["kernel"] for r in entry["rows"] if r["checksum_ok"] is False]
            if bad:
                warnings.append(
                    f"Faza {pid}: suma kontrolna wyniku inna niż w emulatorze: {', '.join(bad)} — emulator liczy "
                    "te instrukcje inaczej niż rdzeń (błąd funkcjonalny, nie czasowy)."
                )
            if not emu_ph:
                entry["note"] = "brak przewidywań emulatora (node/deno albo zapisany przebieg board_emu.js)"
        entry["summary"] = (
            summarize(entry["rows"])
            if any(r.get("model") is not None for r in entry["rows"])
            else (entry.get("vs_a") or summarize(entry["rows"]))
        )
        phases.append(entry)
    rev = idcode >> 16
    optr = ext["flash_optr"]
    g4 = {
        "board": G4_BOARD_NAME,
        "idcode": f"0x{idcode:08X}",
        "dev_id": f"0x{idcode & 0xFFF:03X}",
        "revision": f"0x{rev:04X}" + (f" (rev {G4_REV[rev]})" if rev in G4_REV else ""),
        "flash_optr": f"0x{optr:08X}",
        "dbank": bool(optr >> 22 & 1),
        "flash_hash": f"0x{ext['flash_hash']:08X}",
        "elf_hash": None if elf_hash is None else f"0x{elf_hash:08X}",
        "same_program": same,
        "clock": {
            "status": G4_CLK.get(ext["clk_status"], str(ext["clk_status"])),
            "rcc_cr": f"0x{ext['rcc_cr']:08X}",
            "rcc_cfgr": f"0x{ext['rcc_cfgr']:08X}",
            "rcc_pllcfgr": f"0x{ext['rcc_pllcfgr']:08X}",
            "pwr_cr5": f"0x{ext['pwr_cr5']:08X}",
        },
        "uart": {
            "status": G4_UART.get(ext["uart_status"], str(ext["uart_status"])),
            "brr": ext["uart_brr"],
            "baud": round(256 * ext["uart_kclk"] / ext["uart_brr"], 1) if ext["uart_brr"] else None,
        },
        "fpccr_reset": f"0x{ext['fpccr_reset']:08X}",
        "mailbox_flags": f"0x{ext['mb_flags']:08X}",
        "phase_mask": [G4_PHASES[i] for i in range(len(G4_PHASES)) if ext["phase_mask"] >> i & 1],
        "predictions": None
        if not emu
        else {
            "source": emu.get("source"),
            "runs": emu.get("runs"),
            "block": emu.get("block_hex"),
            "func": emu.get("func_hex") or None,
        },
        "phases": phases,
    }
    if not emu:
        warnings.append(
            "Brak przewidywań emulatora dla faz C, D, G, H, X, G170, I (potrzebny node albo deno, albo zapisany plik "
            "<ELF>.emu.json): fazy A, B, E porównane z expected.json, reszta tylko zapisana."
        )
    return g4, warnings


def fmt(v) -> str:
    if v is None:
        return "–"
    if isinstance(v, float):
        return str(int(v)) if v == int(v) else f"{v:.2f}".replace(".", ",")
    return str(v)


def signed(v) -> str:
    return ("+" if v > 0 else "") + fmt(v)


def device_label(report: dict) -> str:
    d = report["device"]
    return d.get("name") or (f"STM32 (ID {d['id']})" if d.get("id") else report["cpuid"]["name"])


def g4_markdown(g4: dict) -> list[str]:
    """Sections of the Markdown report for the NUCLEO-G474RE program (block version 2)."""
    pred = g4.get("predictions") or {}
    lines = [
        f"## {g4['board']}: fazy pomiaru",
        "",
        f"IDCODE {g4['idcode']} (DEV_ID {g4['dev_id']}, REV_ID {g4['revision']}), FLASH_OPTR {g4['flash_optr']} "
        f"(DBANK {int(g4['dbank'])}), FPCCR po resecie {g4['fpccr_reset']}. Zegar 170 MHz: {g4['clock']['status']} "
        f"(RCC_CR {g4['clock']['rcc_cr']}, RCC_CFGR {g4['clock']['rcc_cfgr']}, "
        f"RCC_PLLCFGR {g4['clock']['rcc_pllcfgr']}, "
        f"PWR_CR5 {g4['clock']['pwr_cr5']}). UART: {g4['uart']['status']}"
        + (f", BRR {g4['uart']['brr']} ({fmt(g4['uart']['baud'])} bodów)" if g4["uart"]["brr"] else "")
        + ".",
        "",
        f"Program: skrót flasha {g4['flash_hash']}"
        + (
            ""
            if g4["same_program"] is None
            else (", zgodny z plikiem ELF" if g4["same_program"] else f", ELF ma {g4['elf_hash']} — INNY PROGRAM")
        )
        + f". Przewidywania emulatora: {pred.get('source') or 'brak'}.",
        "",
        "| faza | warunki | stan | zegar | flash | kod | porównanie | zgodne | różne |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for ph in g4["phases"]:
        sm = ph.get("summary") or {}
        lines.append(
            f"| {ph['id']} | {ph['title']} | {ph['status']} | {fmt(ph['hclk_mhz'])} MHz | {ph.get('flash') or '–'} "
            f"| {ph.get('code_region') or '–'} | {ph['model']} | {fmt(sm.get('match'))} / {fmt(sm.get('compared'))} "
            f"| {fmt(sm.get('differ'))} |"
        )
    lines.append("")
    for ph in g4["phases"]:
        if not ph["ok"]:
            continue
        head = f"### Faza {ph['id']} — {ph['title']}"
        if ph.get("note"):
            head += f" ({ph['note']})"
        if ph.get("func") is not None or ph["id"] == "I":
            lines += [head, ""] + g4_func_markdown(ph)
        elif ph["id"] == "A":
            lines += [head, ""]
            lines += [
                f"- przebieg {x['name']} (model {x['model_key']}): zgodne {x['match']} / {x['compared']}, "
                f"różne {x['differ']}, niestabilne {x['unstable']}"
                for x in ph.get("passes", [])
            ]
            lines += ["", "Szczegóły przebiegów fazy A: sekcje „Różnice” i „Wszystkie wyniki” niżej.", ""]
        elif ph["rows"] and "case" in ph["rows"][0]:
            diff = [r for r in ph["rows"] if r["diff"] or (r["model"] is None and r["vs_a"])]
            lines += [head, "", f"Różne od modelu albo od fazy A: {len(diff)} z {len(ph['rows'])}.", ""]
            if diff:
                lines += [
                    "| przypadek | model | płytka (min) | max | różnica | faza A | względem A |",
                    "|---|---|---|---|---|---|---|",
                ]
                for r in diff:
                    lines.append(
                        f"| `{r['case']}` | {fmt(r['model'])} | {fmt(r['board'])} | {fmt(r['board_max'])} "
                        f"| {signed(r['diff']) if r['diff'] is not None else '–'} | {fmt(r['a'])} "
                        f"| {signed(r['vs_a']) if r['vs_a'] is not None else '–'} |"
                    )
                lines.append("")
        elif ph["rows"] and "item" in ph["rows"][0]:
            lines += [
                head,
                "",
                "Cykle CYCCNT; netto = surowo − pozycja bazowa (narzut pomiaru) albo − (LOAD + 1) dla SysTick.",
                "",
                "| pozycja | co mierzy | płytka surowo | max | płytka netto | emulator surowo | emulator netto "
                "| różnica |",
                "|---|---|---|---|---|---|---|---|",
            ]
            for r in ph["rows"]:
                lines.append(
                    f"| `{r['item']}` | {r['info']} | {fmt(r['board_raw'])} | {fmt(r['board_max'])} "
                    f"| {fmt(r['board_net'])} | {fmt(r['model_raw'])} | {fmt(r['model_net'])} "
                    f"| {signed(r['diff']) if r['diff'] is not None else '–'} |"
                )
            lines.append("")
        elif ph["rows"]:
            lines += [
                head,
                "",
                "| kernel | płytka (min) | max | emulator | różnica | suma płytka | suma emulator | zgodna |",
                "|---|---|---|---|---|---|---|---|",
            ]
            for r in ph["rows"]:
                ok = {True: "tak", False: "**NIE**", None: "–"}[r["checksum_ok"]]
                lines.append(
                    f"| `{r['kernel']}` | {fmt(r['board'])} | {fmt(r['board_max'])} | {fmt(r['model'])} "
                    f"| {signed(r['diff']) if r['diff'] is not None else '–'} | {r['checksum']} "
                    f"| {r['model_checksum'] or '–'} | {ok} |"
                )
            lines.append("")
    return lines


def g4_func_markdown(ph: dict) -> list[str]:
    """Phase I in the Markdown report: counts per group and the differing tests."""
    f = ph.get("func")
    if not f:
        return [f"Słów wyniku: {ph.get('func_words', 0)}. {ph.get('note') or ''}".strip(), ""]
    sm = ph["summary"]
    lines = [
        f"{f['tests']} testów ({f['words']} słów): zgodne {sm['match']}, różne {sm['differ']}"
        + (f"; brak {f['missing_words']} słów" if f["missing_words"] else "")
        + ".",
        "",
    ]

    def table(rows: list[dict]) -> list[str]:
        t = ["| test | instrukcja | wejście | pole | płytka | emulator | bity |", "|---|---|---|---|---|---|---|"]
        for m in rows:
            ins = ", ".join(f"{k}={v}" for k, v in m["in"].items())
            t.append(
                f"| {m['test']} | `{m['asm']}` | {ins} | {m['field']} | {m['board']} | {m['emu']} "
                f"| {' '.join(m['bits']) or '–'} |"
            )
        return t + [""]

    if ph["rows"]:
        lines += ["Różne wyniki (płytka ≠ emulator):", ""] + table(ph["rows"][:120])
    return lines


def markdown(report: dict) -> str:
    d, c, run, fl, s = report["device"], report["cpuid"], report["run"], report["flash"], report["summary"]
    lines = [
        f"# Kalibracja CortexLab na płytce — {device_label(report)}",
        "",
        f"Data: {report['created']}. Ścieżka: {report['host']['backend']}. Model: {report['model']}.",
        "",
        "## Układ i warunki pomiaru",
        "",
        "| | |",
        "|---|---|",
        f"| Układ | {d.get('name') or '?'} (ID {d.get('id') or '?'}, rodzina {d.get('family') or '?'}) |",
        f"| Rdzeń | {c['name']} {c['rev']} (CPUID {c['value']}), MVFR0 {report.get('mvfr0') or '–'} |",
        f"| Program | {report['firmware']['core']}, {report['firmware'].get('compiler') or '?'} |",
        f"| Sonda | {', '.join(f'{k}: {v}' for k, v in report['probe'].items()) or '–'} |",
        f"| Flash | FLASH_ACR {fl.get('acr_run') or '?'} (po resecie {fl.get('acr_reset') or '?'}), "
        f"LATENCY {fmt(fl.get('latency_run'))} (po resecie {fmt(fl.get('latency_reset'))}) |",
        f"| Zegar | {d.get('family_info', {}).get('clock') or '?'} po resecie"
        + (f"; rejestr {fl['clock_reg']}: {fl['clock_reset']} → {fl['clock_run']}" if fl.get("clock_reg") else "")
        + " |",
        f"| Przebiegi | {', '.join(p['name'] + ' (ACTLR ' + p['actlr'] + ')' for p in run['passes'])} |",
        f"| Pomiar | {run['cases']} przypadków × {run['reps']} powtórzeń, wynik = cykle {run['copies']} kopii; "
        f"stan: {run['state']}; {', '.join(run['features'])} |",
        "",
        "## Podsumowanie",
        "",
        f"Przebieg zwykły: zgodne z modelem {s['match']} / {s['compared']}, różne {s['differ']}; "
        f"niestabilne (min ≠ max) we wszystkich przebiegach: {s['unstable']}.",
        "",
    ]
    if report["warnings"]:
        lines += ["## Uwagi", ""] + [f"- {w}" for w in report["warnings"]] + [""]
    if report.get("g474"):
        lines += g4_markdown(report["g474"])
    if report["differences"]:
        lines += [
            "## Różnice (cykle na kopię)",
            "",
            "| przebieg | przypadek | model | płytka (min) | max | różnica |",
            "|---|---|---|---|---|---|",
        ]
        for r in report["differences"]:
            lines.append(
                f"| {r['pass_name']} | `{r['case']}` | {fmt(r['model'])} | {fmt(r['board'])} | {fmt(r['board_max'])} "
                f"| {signed(r['diff'])} |"
            )
        lines.append("")
    if report["suggestions"]:
        lines += ["## Sugerowane zmiany parametrów modelu", ""]
        for sg in report["suggestions"]:
            lines.append(
                f"- `{sg['param']}` {fmt(sg['from'])} → {fmt(sg['to'])}: wyjaśnia {', '.join(sg['fixes'])}"
                + (f"; zbliża {', '.join(sg['closer'])}" if sg["closer"] else "")
                + (f"; psuje {', '.join(sg['breaks'])}" if sg["breaks"] else "")
                + f". Sprawdź: `{sg['command']}`"
            )
        lines.append("")
    if report["hints"]:
        lines += ["## Różnice bez parametru do zmiany", ""]
        lines += [f"- `{k}`: {v}" for k, v in report["hints"].items()] + [""]
    if report["actlr_effects"]:
        lines += [
            "## Wpływ ACTLR na płytce (przebieg zwykły → przebieg z bitem)",
            "",
            "| przebieg | przypadek | płytka zwykły | płytka z bitem | model zwykły | model z bitem |",
            "|---|---|---|---|---|---|",
        ]
        for e in report["actlr_effects"]:
            lines.append(
                f"| {e['pass']} | `{e['case']}` | {fmt(e['board_normal'])} | {fmt(e['board_pass'])} "
                f"| {fmt(e['model_normal'])} | {fmt(e['model_pass'])} |"
            )
        lines.append("")
    lines += [
        "## Wszystkie wyniki",
        "",
        "| przebieg | przypadek | model | płytka min | max | powtórzenia (cykle 16 kopii) |",
        "|---|---|---|---|---|---|",
    ]
    for r in report["results"]:
        mark = "" if not r["diff"] else " **≠**"
        lines.append(
            f"| {r['pass_name']} | `{r['case']}` | {fmt(r['model'])} | {fmt(r['board'])}{mark} | {fmt(r['board_max'])} "
            f"| {' '.join(str(x) for x in r['reps'])} |"
        )
    lines += [
        "",
        "Odeślij oba pliki raportu (.json i .md). Plik .json zawiera surowy blok wyników: "
        "`python3 tests/calib/board.py --reanalyze <plik.json>` porówna go ponownie z modelem.",
        "",
    ]
    return "\n".join(lines)


def print_summary(report: dict, ui: Console) -> None:
    d, c, fl, s = report["device"], report["cpuid"], report["flash"], report["summary"]
    ui.say("")
    ui.say(
        f"Układ: {d.get('name') or '?'} (ID {d.get('id') or '?'}, rodzina {d.get('family') or '?'}), "
        f"{c['name']} {c['rev']}"
    )
    ui.say(
        f"Flash: FLASH_ACR {fl.get('acr_run') or '?'}, LATENCY {fmt(fl.get('latency_run'))}"
        f" (po resecie {fmt(fl.get('latency_reset'))})"
    )
    ui.say(
        f"Przebieg zwykły: zgodne z modelem {s['match']}/{s['compared']}, różne {s['differ']}, "
        f"niestabilne {s['unstable']}"
    )
    for w in report["warnings"]:
        ui.say("UWAGA: " + w)
    g4 = report.get("g474")
    if g4:
        ui.say("")
        ui.say(f"{g4['board']}: IDCODE {g4['idcode']}, zegar 170 MHz: {g4['clock']['status']}")
        for ph in g4["phases"]:
            sm = ph.get("summary") or {}
            res = f"zgodne {sm['match']}/{sm['compared']}" if sm.get("compared") else (ph.get("note") or "")
            if ph["id"] == "F" and ph.get("vs_a"):
                va = f"równe fazie A {ph['vs_a']['match']}/{ph['vs_a']['compared']}"
                res = f"{res}, {va}" if sm is not ph["vs_a"] and sm.get("compared") else va
            ui.say(f"  faza {ph['id']:5s} {ph['status']:12s} {res}   ({ph['model']})")
            for m in [r for r in ph["rows"] if "field" in r][:6]:
                ui.say(f"      {m['asm']:30s} {m['field']:6s} płytka {m['board']}  emulator {m['emu']}")
            for r in [r for r in ph["rows"] if r.get("diff")][:6]:
                name = r.get("case") or r.get("item") or r.get("kernel")
                b = r.get("board_net") if r.get("board_net") is not None else r.get("board", r.get("board_raw"))
                m = r.get("model_net") if r.get("model_net") is not None else r.get("model", r.get("model_raw"))
                ui.say(f"      {name:22s} płytka {fmt(b):>8s}  model {fmt(m):>8s}  różnica {signed(r['diff'])}")
    if report["differences"]:
        ui.say("")
        ui.say(f"{'przebieg':16s} {'przypadek':16s} {'model':>6s} {'płytka':>7s} {'max':>6s} {'różnica':>8s}")
        for r in report["differences"]:
            ui.say(
                f"{r['pass_name']:16s} {r['case']:16s} {fmt(r['model']):>6s} {fmt(r['board']):>7s} "
                f"{fmt(r['board_max']):>6s} {signed(r['diff']):>8s}"
            )
    if report["suggestions"]:
        ui.say("")
        ui.say("Sugerowane parametry modelu:")
        for sg in report["suggestions"]:
            ui.say(
                f"  {sg['param']} {fmt(sg['from'])} → {fmt(sg['to'])}: wyjaśnia {', '.join(sg['fixes'])}"
                + (f" (psuje: {', '.join(sg['breaks'])})" if sg["breaks"] else "")
            )
            ui.say(f"    sprawdź: {sg['command']}")
    for k, v in report["hints"].items():
        ui.say(f"  {k}: {v}")
    if report["actlr_effects"]:
        ui.say("")
        ui.say("Wpływ ACTLR na płytce (zwykły → z bitem; model zwykły → z bitem):")
        for e in report["actlr_effects"]:
            ui.say(
                f"  {e['pass']:16s} {e['case']:16s} {fmt(e['board_normal'])} → {fmt(e['board_pass'])}"
                f"   (model {fmt(e['model_normal'])} → {fmt(e['model_pass'])})"
            )


def write_report(report: dict, out_dir: Path) -> tuple[Path, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    label = re.sub(r"[^A-Za-z0-9._+-]+", "_", device_label(report)).strip("_") or "uklad"
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    base = out_dir / f"calib_{label}_{stamp}"
    js, md = base.with_suffix(".json"), base.with_suffix(".md")
    js.write_text(json.dumps(report, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    md.write_text(markdown(report), encoding="utf-8")
    return js, md


def fresh_model(core: str, sets: list[str], ui: Console) -> dict:
    """Model values from a fresh emulator run (run.py; needs a compiler and node)."""
    base = MODEL_CORE.get(core, core)
    variants = [f"{base}:{v}" for _, v in ACTLR_PASSES.values()]
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "model.json"
        cmd = [sys.executable, str(HERE / "run.py"), "--cores", base, "--json", str(out)]
        cmd += [x for s in sets for x in ("--set", s)] + [x for v in variants for x in ("--variant", v)]
        ui.say("Model: świeży przebieg emulatora (" + shlex.join(cmd[1:]) + ")")
        p = subprocess.run(cmd, capture_output=True, text=True)
        if p.returncode not in (0, 1) or not out.exists():
            raise CalibError("run.py nieudany:\n" + (p.stdout + p.stderr)[-2000:])
        return load_json(out)


# ================================================================================================ main
def parse_args(argv: list[str] | None) -> argparse.Namespace:
    ap = argparse.ArgumentParser(description=HELP, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--elf", type=Path, help="własny ELF zamiast tests/calib/board/build/<toolchain>/calib_<rdzeń>.elf")
    ap.add_argument("--core", help="wymuś wariant programu: m0, m0p, m3, m4, m4nofp, m33, m7")
    ap.add_argument("--family", help="wymuś rodzinę STM32 (F4, G4, H5, …; 'none' = bez zmian zegara i FLASH_ACR)")
    ap.add_argument("--toolchain", default="gcc", help="kompilator do budowania programu: gcc (domyślnie) albo clang")
    ap.add_argument("--rebuild", action="store_true", help="zbuduj program od nowa")
    ap.add_argument("--no-flash", action="store_true", help="tylko odczyt bloku wyników działającego programu")
    ap.add_argument(
        "--gdb", action="store_true", help="ST-LINK_gdbserver + arm-none-eabi-gdb zamiast STM32_Programmer_CLI"
    )
    ap.add_argument("--gdb-remote", metavar="HOST:PORT", help="działający serwer GDB (OpenOCD, pyOCD, J-Link)")
    ap.add_argument(
        "--gdb-reset", help="polecenie resetu w GDB (domyślnie 'monitor reset'; zdalnie 'monitor reset halt')"
    )
    ap.add_argument("--gdb-port", type=int, default=61234, help="port ST-LINK_gdbserver (domyślnie %(default)s)")
    ap.add_argument("--dry-run", action="store_true", help="pokaż polecenia, nie dotykaj płytki")
    ap.add_argument("--simulate", action="store_true", help="emulator CortexLab zamiast płytki (node albo deno)")
    ap.add_argument("--reanalyze", type=Path, metavar="RAPORT.json", help="porównaj zapisany raport ponownie")
    ap.add_argument(
        "--block", type=Path, metavar="BLOK.bin", help="blok wyników zrzucony ręcznie (GDB, CubeProgrammer)"
    )
    ap.add_argument(
        "--names", type=Path, metavar="NAZWY.bin", help="z --block: zrzut calib_name_blob (albo podaj --elf)"
    )
    ap.add_argument(
        "--board",
        choices=[G4_BOARD_ID],
        help="program dla płytki (fazy A–H); na STM32G474 (DEV_ID 0x469) wybierany automatycznie",
    )
    ap.add_argument("--generic", action="store_true", help="na STM32G474 też zwykły program calib_m4 (bez faz)")
    ap.add_argument("--phases", help=f"program {G4_BOARD_NAME}: tylko te fazy, np. A,C,G (domyślnie wszystkie)")
    ap.add_argument(
        "--uart-log", type=Path, metavar="LOG.txt", help=f"wyniki z zapisanego logu terminala (program {G4_BOARD_NAME})"
    )
    ap.add_argument(
        "--uart", metavar="PORT", help="wyniki z portu ST-LINK VCP (np. /dev/ttyACM0, COM5) zamiast przez SWD"
    )
    ap.add_argument("--cli", help="ścieżka do STM32_Programmer_CLI")
    ap.add_argument("--sn", help="numer seryjny ST-LINK (gdy podłączonych jest kilka)")
    ap.add_argument("--freq", type=int, help="częstotliwość SWD w kHz")
    ap.add_argument("--mode", choices=["NORMAL", "UR", "HOTPLUG"], help="tryb połączenia (domyślnie: automatycznie)")
    ap.add_argument("--no-ws", action="store_true", help="nie zmieniaj zegara ani wait-state'ów (stan po resecie)")
    ap.add_argument("--one-pass", action="store_true", help="tylko przebieg zwykły (bez ACTLR.DISOOFP/DISFOLD)")
    ap.add_argument("--no-cache", action="store_true", help="Cortex-M7: nie włączaj I-cache")
    ap.add_argument("--timeout", type=float, default=30, help="ile sekund czekać na koniec pomiaru (%(default)s)")
    ap.add_argument("--out", type=Path, default=OUT_DIR, help="katalog raportów (domyślnie %(default)s)")
    ap.add_argument("--emu", action="store_true", help="porównaj ze świeżym przebiegiem emulatora (run.py, node)")
    ap.add_argument("--set", action="append", default=[], help="z --emu: parametr modelu, np. fpStCycles=2")
    ap.add_argument("-v", "--verbose", action="store_true", help="pokaż polecenia i odpowiedzi narzędzi")
    return ap.parse_args(argv)


def make_backend(args: argparse.Namespace, ui: Console, sim_core: str | None):
    if args.simulate:
        return SimBackend(sim_core or args.core or "m4", ui, None if args.generic else args.board)
    cli = find_cli(args.cli)
    if args.gdb or args.gdb_remote:
        gdb = find_near_cli(cli, "GNU-tools-for-STM32/bin", "arm-none-eabi-gdb")
        if not gdb:
            raise CalibError("Nie znaleziono arm-none-eabi-gdb (STM32CubeCLT: GNU-tools-for-STM32/bin).")
        server = None
        if not args.gdb_remote:
            server = find_near_cli(cli, "STLink-gdb-server/bin", "ST-LINK_gdbserver")
            if not server:
                raise CalibError("Nie znaleziono ST-LINK_gdbserver (STM32CubeCLT: STLink-gdb-server/bin).")
        return GdbBackend(gdb, ui, server, cli, args.gdb_remote, args.gdb_port, args.sn, args.gdb_reset)
    if not cli:
        raise CalibError(
            "Nie znaleziono STM32_Programmer_CLI. Zainstaluj STM32CubeCLT albo STM32CubeProgrammer "
            "(albo dodaj katalog bin do PATH, albo podaj --cli ŚCIEŻKA)."
        )
    return CliBackend(cli, ui, args.sn, args.freq, args.mode)


def run(args: argparse.Namespace, ui: Console) -> int:
    expected = load_json(EXPECTED)
    # sensitivity.json is relative to the default model: no suggestions against a model changed with --set
    sensitivity = load_json(SENSITIVITY) if SENSITIVITY.exists() and not (args.emu and args.set) else {}
    if args.family and args.family.lower() != "none":
        args.family = args.family.upper()
    mask = parse_phases(args.phases) if args.phases else None
    if args.block:
        return from_files(args, ui, expected, sensitivity)
    if args.reanalyze:
        return reanalyze(args, ui, expected, sensitivity)
    if args.uart_log or args.uart:
        return from_uart(args, ui, expected, sensitivity)

    backend = make_backend(args, ui, args.core)
    backend.dry = args.dry_run
    try:
        ui.say(
            f"Ścieżka: {backend.name}"
            + (f" ({getattr(backend, 'cli', '')})" if isinstance(backend, CliBackend) else "")
        )
        if args.dry_run and not args.core:
            ui.say("--dry-run: płytka nie jest odczytywana, przyjmuję rdzeń m4 (zmień przez --core).")
        ident = backend.identify()
        notes: list[str] = []
        if args.dry_run:
            core = args.core or "m4"
        else:
            cpu = decode_cpuid(ident["cpuid"])
            core, notes = select_core(ident["cpuid"], ident.get("mvfr0"))
            if args.core and args.core != core:
                notes.append(f"Wariant programu wymuszony: {args.core} (układ: {core}).")
                core = args.core
            ui.say(
                f"Układ: {ident.get('device_name') or ident['info'].get('Device name') or '?'} (ID "
                + (f"0x{ident['device_id']:03X}" if ident.get("device_id") is not None else "?")
                + f"), {cpu['name']} {cpu['rev']}, CPUID {cpu['value']}"
                + (f", MVFR0 0x{ident['mvfr0']:08X}" if ident.get("mvfr0") is not None else "")
            )
        for n in notes:
            ui.say(n)
        board = select_board(args, ident, core)
        if board and isinstance(backend, SimBackend) and not backend.board:
            backend.board = board  # a G474 ELF given by --elf: the emulator stands for that board
            ident = backend.identify()
        family = None if (args.family or "").lower() == "none" else args.family
        if family is None and (args.family or "").lower() != "none":
            family = family_from(ident.get("device_id"), ident.get("device_name"))
        if board:
            family = "G4"
        if family and family not in FAMILIES:
            raise CalibError(f"Nieznana rodzina {family} (znane: {', '.join(FAMILIES)}).")
        fam = FAMILIES.get(family or "")
        if board:
            ui.say(
                f"Płytka {G4_BOARD_NAME}: program z fazami "
                + ", ".join(G4_PHASES[i] for i in range(len(G4_PHASES)) if mask is None or mask >> i & 1)
                + " (zegar i FLASH_ACR ustawia sam; --generic: zwykły program calib_m4)."
            )
            if args.no_ws or args.no_cache:
                ui.say("UWAGA: --no-ws / --no-cache nie dotyczą programu płytki (warunki ustalają fazy).")
        elif fam:
            act = (
                "bez zmian (--no-ws)"
                if args.no_ws
                else (
                    ("HSIDIV /4, potem " if fam.get("clk") else "") + "LATENCY = 0"
                    if fam["fix"]
                    else "tylko odczyt (0 WS wymaga innej konfiguracji zasilania)"
                )
            )
            ui.say(f"Rodzina {family}: FLASH_ACR 0x{fam['acr']:08X}, po resecie {fam['clock']}; wait-state'y: {act}")
        elif not args.simulate:
            notes.append("Rodzina nierozpoznana: program nie zmieni wait-state'ów i nie odczyta FLASH_ACR.")
            ui.say(notes[-1])
        if mask is not None and not board:
            raise CalibError(f"--phases dotyczy tylko programu płytki {G4_BOARD_NAME} (--board {G4_BOARD_ID}).")
        flags = (MB_F_ONEPASS if args.one_pass else 0) | (MB_F_NOCACHE if args.no_cache and not board else 0)
        mbox = g4_mailbox_words(mask, flags & MB_F_ONEPASS) if board else mailbox_words(family, flags, args.no_ws)
        if args.elf:
            elf = args.elf.resolve()
        elif board:
            elf = ensure_board_elf(board, args.toolchain, ui, args.rebuild)
        else:
            elf = ensure_elf(core, args.toolchain, ui, args.rebuild)
        if args.elf and not elf.exists():
            raise CalibError(f"Nie ma pliku {elf}.")
        if isinstance(backend, SimBackend):
            backend.core = core
        else:
            backend.pre_reset = pre_reset_writes(family)
        raw = backend.run_firmware(elf, mbox, args.timeout, args.no_flash)
        if args.dry_run:
            ui.say("")
            ui.say("--dry-run: polecenia, które zostałyby wykonane:")
            for cmd in backend.commands:
                ui.say("  " + shlex.join(cmd))
            ui.say(f"Skrzynka (0x{MBOX_ADDR:08X}): " + " ".join(f"{w:08X}" for w in mbox))
            ui.say(f"Program: {elf}")
            return 0
    finally:
        backend.close()
    if raw.get("kern_names") is not None and "predictions" not in raw:
        raw["predictions"] = g4_predictions(elf, ui)
    model = fresh_model(core, args.set, ui) if args.emu else expected
    report = analyze(
        raw,
        ident,
        family,
        core,
        elf,
        model,
        sensitivity,
        backend.name,
        notes,
        ("run.py " + " ".join(args.set)).strip() if args.emu else "expected.json",
    )
    if raw.get("uart_text"):
        report["g474"]["uart_check"] = uart_self_check(raw["uart_text"])
    return finish(report, args, ui)


def select_board(args: argparse.Namespace, ident: dict, core: str) -> str | None:
    """Board program to run: --board, a G474 ELF given by --elf, or automatically on STM32G474 (DEV_ID 0x469)."""
    if args.generic:
        return None
    if args.board:
        return args.board
    if args.elf and args.elf.exists():
        try:
            return G4_BOARD_ID if is_g474_elf(elf_info(args.elf)) else None
        except CalibError:
            return None
    if not args.elf and core == "m4" and ident.get("device_id") is not None and ident["device_id"] & 0xFFF == G4_DEV_ID:
        return G4_BOARD_ID
    return None


def uart_self_check(text: str) -> dict:
    """--simulate: the UART text of the emulator run goes through the log parser like a real terminal log."""
    try:
        got = parse_uart_log(text)
    except CalibError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "regions": len(got["regions"]), "errors": got["errors"], "chars": len(text)}


def reanalyze(args: argparse.Namespace, ui: Console, expected: dict, sensitivity: dict) -> int:
    """--reanalyze REPORT.json: decode and compare the raw block of a saved report again."""
    try:
        old = load_json(args.reanalyze)
    except (OSError, ValueError) as exc:
        raise CalibError(
            f"Nie można odczytać raportu {args.reanalyze}: {exc}. --reanalyze przyjmuje plik JSON z pomiarem "
            "zapisany przez board.py (calib_*.json)."
        ) from exc
    rawd = old.get("raw") if isinstance(old, dict) else None
    if not isinstance(rawd, dict) or "block" not in rawd:
        raise CalibError(
            f"{args.reanalyze}: brak surowego bloku pomiaru (klucz „raw”). --reanalyze przyjmuje plik JSON "
            "z pomiarem zapisany przez board.py (calib_*.json, nie .md); wskaż taki raport albo zmierz płytkę ponownie."
        )
    keys = ("block", "names", "kern_names", "irq_names", "xnames", "func")
    try:  # a report edited by hand or cut short: a Polish message instead of KeyError / ValueError
        raw = {k: bytes.fromhex(rawd[k]) for k in keys if k in rawd}
        backend = old["host"]["backend"]
        cpuid = int(old["cpuid"]["value"], 16)
        mvfr0 = int(old["mvfr0"], 16) if old.get("mvfr0") else None
        dev = old["device"]
        dev_id = int(dev["id"], 16) if dev.get("id") else None
        fw_elf = old["firmware"].get("elf")
    except (KeyError, TypeError, ValueError, AttributeError) as exc:
        raise CalibError(
            f"{args.reanalyze}: raport jest niepełny albo uszkodzony ({type(exc).__name__}: {exc}). Wskaż raport "
            "calib_*.json zapisany przez board.py albo zmierz płytkę ponownie."
        ) from exc
    raw["emulator"] = backend.startswith(SimBackend.name)
    result = decode_raw(raw)
    core = result["core"]
    model = fresh_model(core, args.set, ui) if args.emu else expected
    ident = {
        "cpuid": cpuid,
        "mvfr0": mvfr0,
        "info": dict(old.get("probe") or {}, **({"Device name": dev["name"]} if dev.get("name") else {})),
        "device_id": dev_id,
        "device_name": dev.get("name"),
    }
    elf = args.elf or (Path(fw_elf) if fw_elf else None)
    if result["version"] == G4_VERSION:
        raw["predictions"] = g4_predictions(elf, ui) if elf and Path(elf).exists() else None
        pred = (old.get("g474") or {}).get("predictions") or {}
        saved, sfunc = pred.get("block"), pred.get("func")
        if raw["predictions"] is None and saved:
            res = decode_raw(dict(raw, block=bytes.fromhex(saved), func=bytes.fromhex(sfunc) if sfunc else None))
            raw["predictions"] = {
                "source": "zapisane w raporcie",
                "runs": None,
                "result": res,
                "block_hex": saved,
                "func_hex": sfunc,
            }
    report = analyze(
        raw,
        ident,
        dev.get("family"),
        core,
        elf,
        model,
        sensitivity,
        backend + " (ponowna analiza)",
        [],
        "run.py " + " ".join(args.set) if args.emu else "expected.json",
    )
    return finish(report, args, ui)


def from_uart(args: argparse.Namespace, ui: Console, expected: dict, sensitivity: dict) -> int:
    """--uart-log FILE / --uart PORT: results of the NUCLEO-G474RE program from its UART dump (no SWD needed)."""
    if args.uart_log:
        try:
            text = args.uart_log.read_text(encoding="latin-1")
        except OSError as exc:
            raise CalibError(f"Nie można odczytać {args.uart_log}: {exc}") from exc
        source = f"log UART ({args.uart_log.name})"
    else:
        text = read_uart(args.uart, max(args.timeout, 90), ui)
        args.out.mkdir(parents=True, exist_ok=True)
        log = args.out / f"uart_{datetime.datetime.now().strftime('%Y%m%d-%H%M%S')}.log"
        log.write_text(text, encoding="latin-1")
        ui.say(f"Log zapisany: {log}")
        source = f"UART {args.uart}"
    got = parse_uart_log(text)
    ui.say(
        f"Zrzut z logu: {len(got['regions'])} obszary pamięci (zrzut {got['used']} z {got['dumps']}"
        + (f", {got['repaired']} linii z innego zrzutu" if got["repaired"] else "")
        + (f", {len(got['errors'])} uszkodzonych linii pominięto" if got["errors"] else "")
        + ")."
    )
    raw = raw_from_regions(got["regions"])
    raw["uart_log"] = {k: got[k] for k in ("dumps", "used", "repaired")} | {"errors": got["errors"][:20]}
    result = decode_raw(raw)
    h = result["header"]
    notes = []
    elf = args.elf
    if elf is None and result["version"] == G4_VERSION:
        fw = load_fw_build()
        cand = fw.board_elf_path(G4_BOARD_ID, "clang" if "clang" in args.toolchain else "gcc")
        elf = cand if cand.exists() else None
    if result["version"] == G4_VERSION:
        raw["predictions"] = g4_predictions(elf, ui)
        dev_id = result["ext"]["idcode"] & 0xFFF
    else:
        dev_id = None
        notes.append("Blok wersji 1 w logu UART: program ogólny nie wypisuje wyników na UART (nietypowe).")
    ident = {
        "cpuid": h["cpuid"],
        "mvfr0": None,
        "info": {"Device name": f"STM32G474 ({G4_BOARD_NAME})" if dev_id == G4_DEV_ID else "?"},
        "device_id": dev_id,
        "device_name": f"STM32G474 ({G4_BOARD_NAME})" if dev_id == G4_DEV_ID else None,
    }
    model = fresh_model(result["core"], args.set, ui) if args.emu else expected
    src = ("run.py " + " ".join(args.set)).strip() if args.emu else "expected.json"
    report = analyze(raw, ident, "G4", result["core"], elf, model, sensitivity, source, notes, src)
    return finish(report, args, ui)


def from_files(args: argparse.Namespace, ui: Console, expected: dict, sensitivity: dict) -> int:
    """A block saved by hand (GDB dump, STM32CubeProgrammer / CubeIDE memory export): --block [--names | --elf]."""
    raw = {"block": args.block.read_bytes(), "names": args.names.read_bytes() if args.names else b""}
    h = dict(
        zip(
            BLOCK_FIELDS,
            struct.unpack_from(f"<{len(BLOCK_FIELDS)}I", raw["block"].ljust(HEADER_SIZE, b"\0")),
            strict=True,
        )
    )
    decode_block(raw["block"], None)  # checks magic and version
    if not raw["names"] and args.elf:
        raw["names"] = elf_read(elf_info(args.elf), h["names_addr"], h["names_size"]) or b""
    if h["version"] == G4_VERSION and len(raw["block"]) >= HEADER_SIZE + 4 * G4_EXT_WORDS:
        ext = dict(zip(G4_EXT_FIELDS, struct.unpack_from(f"<{G4_EXT_WORDS}I", raw["block"], HEADER_SIZE), strict=True))
        info = elf_info(args.elf) if args.elf else None
        for key in ("kern_names", "irq_names", "xnames"):
            raw[key] = (elf_read(info, ext[key + "_addr"], ext[key + "_size"]) if info else None) or b""
        raw["predictions"] = g4_predictions(args.elf, ui) if args.elf else None
    if not raw["names"]:
        ui.say("Brak nazw przypadków (--names albo --elf): przypadki będą ponumerowane, bez porównania z modelem.")
    core = decode_block(raw["block"], raw["names"])["core"]
    model = fresh_model(core, args.set, ui) if args.emu else expected
    ident = {"cpuid": h["cpuid"], "mvfr0": None, "info": {}, "device_id": None, "device_name": None}
    family = None if (args.family or "").lower() in ("", "none") else args.family
    source = ("run.py " + " ".join(args.set)).strip() if args.emu else "expected.json"
    report = analyze(raw, ident, family, core, args.elf, model, sensitivity, "plik bloku", [], source)
    return finish(report, args, ui)


def finish(report: dict, args: argparse.Namespace, ui: Console) -> int:
    print_summary(report, ui)
    js, md = write_report(report, args.out)
    ui.say("")
    ui.say(f"Raport: {js}")
    ui.say(f"        {md}")
    ui.say("Odeślij oba pliki.")
    return 2 if report["run"]["state"] != STATES[3] else 0


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    ui = Console(args.verbose)
    try:
        return run(args, ui)
    except CalibError as exc:
        ui.say("BŁĄD: " + str(exc))
        return 2
    except KeyboardInterrupt:
        ui.say("Przerwano.")
        return 130


if __name__ == "__main__":
    sys.exit(main())
