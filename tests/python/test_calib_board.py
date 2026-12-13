"""tests/calib/board.py: calibration on an STM32 board (no hardware needed: sample outputs and a fake programmer)."""

import contextlib
import importlib.util
import io
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import zlib
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("calib_board", ROOT / "tests" / "calib" / "board.py")
board = importlib.util.module_from_spec(_spec)
sys.modules["calib_board"] = board
_spec.loader.exec_module(board)

EXPECTED = json.loads((ROOT / "tests" / "calib" / "expected.json").read_text(encoding="utf-8"))
SENSITIVITY = json.loads((ROOT / "tests" / "calib" / "sensitivity.json").read_text(encoding="utf-8"))

# STM32_Programmer_CLI output as in UM2237 ("Example of connect + read 32-bit memory")
CONNECT = """\
      -------------------------------------------------------------------
                        STM32CubeProgrammer v2.20.0
      -------------------------------------------------------------------

ST-LINK SN  : 066DFF555654725187171035
ST-LINK FW  : V2J45M31
Board       : NUCLEO-F446RE
Voltage     : 3.25V
SWD freq    : 4000 KHz
Connect mode: Hot Plug
Reset mode  : Software reset
Device ID   : 0x421
Revision ID : Rev A
Device name : STM32F446xx
Flash size  : 512 KBytes
Device type : MCU
Device CPU  : Cortex-M4
BL Version  : 0x90

"""
READ = """\
Reading 32-bit memory content
  Size          : 24 Bytes
  Address:      : 0x20000040

0x20000040 : 42434C43 00000001 000000B0 00000003
0x20000050 : 00000000 00000205
"""
NO_PROBE = """\
      -------------------------------------------------------------------
                        STM32CubeProgrammer v2.20.0
      -------------------------------------------------------------------

Error: No debug probe detected.
"""
NO_TARGET = CONNECT.split("Device ID")[0].replace("Hot Plug", "Normal") + "Error: No STM32 target found!\n"


def header(**kw) -> list[int]:
    h = dict.fromkeys(board.BLOCK_FIELDS, 0)
    h.update(magic=board.CB_MAGIC, version=1, header_size=board.HEADER_SIZE, copies=16)
    core = kw.pop("core", "m4").encode().ljust(8, b"\0")
    h["core0"], h["core1"] = struct.unpack("<II", core)
    h.update(kw)
    return [h[f] for f in board.BLOCK_FIELDS]


def make_block(core: str, passes: list[tuple[int, dict]], reps: int = 3, state: int = 3, **kw) -> tuple[bytes, bytes]:
    """Result block and name blob as the firmware writes them; passes: [(ACTLR bits, {case: cycles per copy})]."""
    names = list(passes[0][1])
    vals = []
    for _req, cases in passes:
        for r in range(reps):
            vals += [cases[n] * 16 + (1 if r == 1 and n in kw.get("jitter", ()) else 0) for n in names]
    hdr = header(
        core=core,
        state=state,
        ncases=len(names),
        nreps=reps,
        npasses=len(passes),
        names_addr=0x08006000,
        names_size=sum(len(n) + 1 for n in names),
        cpuid=kw.get("cpuid", 0x410FC241),
        acr_addr=kw.get("acr_addr", 0),
        acr_reset=kw.get("acr_reset", 0),
        acr_run=kw.get("acr_run", 0),
        mbox_status=kw.get("mbox_status", 1),
        **{f"pass_req{i}": p[0] for i, p in enumerate(passes)},
        **{f"pass_actlr{i}": p[0] for i, p in enumerate(passes)},
    )
    blob = b"".join(n.encode() + b"\0" for n in names)
    return board.words_to_bytes(hdr + vals), blob


def m4_passes(change: dict | None = None) -> list[tuple[int, dict]]:
    normal = dict(EXPECTED["m4"], **(change or {}))
    return [
        (0, normal),
        (board.ACTLR_DISOOFP, dict(EXPECTED["m4:fpOoo=0"])),
        (board.ACTLR_DISFOLD, dict(EXPECTED["m4:itFold=0"])),
    ]


def tiny_elf(path: Path) -> None:
    """A minimal ARM ELF: .text, .symtab (calib_board_done, cb_fault, calib_result), .comment."""
    shstr = b"\0.text\0.symtab\0.strtab\0.comment\0.shstrtab\0"
    strtab = b"\0calib_board_done\0cb_fault\0calib_result\0"
    syms = [
        (0, 0, 0, 0, 0),
        (1, 0x08000101, 8, 0x12, 1),
        (18, 0x08000111, 32, 0x12, 1),
        (27, board.BLOCK_ADDR, 100, 0x11, 0),
    ]
    symtab = b"".join(struct.pack("<IIIBBH", n, v, s, i, 0, x) for n, v, s, i, x in syms)
    comment = b"GCC: (GNU Tools for STM32 13.3.rel1) 13.3.1\0"
    text = b"\0" * 0x40
    blobs = [text, symtab, strtab, comment, shstr]
    off, offs = 52, []
    for b in blobs:
        offs.append(off)
        off += len(b)
    shoff = (off + 3) & ~3
    sh = [(0,) * 10]
    sh.append((1, 1, 6, 0x08000100, offs[0], len(text), 0, 0, 4, 0))
    sh.append((7, 2, 0, 0, offs[1], len(symtab), 3, 1, 4, 16))
    sh.append((15, 3, 0, 0, offs[2], len(strtab), 0, 0, 1, 0))
    sh.append((23, 1, 0x30, 0, offs[3], len(comment), 0, 0, 1, 1))
    sh.append((32, 3, 0, 0, offs[4], len(shstr), 0, 0, 1, 0))
    ident = b"\x7fELF\x01\x01\x01" + b"\0" * 9
    ehdr = ident + struct.pack("<HHIIIIIHHHHHH", 2, 40, 1, 0x08000101, 0, shoff, 0x05000400, 52, 0, 0, 40, len(sh), 5)
    data = ehdr + b"".join(blobs)
    data += b"\0" * (shoff - len(data)) + b"".join(struct.pack("<10I", *s) for s in sh)
    path.write_bytes(data)


class CliOutput(unittest.TestCase):
    def test_connect_info(self):
        info = board.parse_connect_info(CONNECT + READ)
        self.assertEqual(info["Device ID"], "0x421")
        self.assertEqual(info["Device name"], "STM32F446xx")
        self.assertEqual(info["Connect mode"], "Hot Plug")
        self.assertEqual(info["Board"], "NUCLEO-F446RE")
        self.assertNotIn("Address", info)

    def test_words_and_ansi(self):
        mem = board.parse_words("\x1b[39;49m" + READ.replace("0x20000050", "\x1b[0m0x20000050"))
        self.assertEqual(board.words_from(mem, 0x20000040, 6), [board.CB_MAGIC, 1, 176, 3, 0, 0x205])
        with self.assertRaises(board.CalibError):
            board.words_from(mem, 0x20000040, 7)

    def test_error_messages(self):
        self.assertIn("Nie znaleziono sondy", board.cli_error_message(NO_PROBE))
        self.assertIn("nie widzi układu", board.cli_error_message(NO_TARGET))
        self.assertIn("Error: Unknown", board.cli_error_message(CONNECT + "Error: Unknown failure\n"))
        self.assertIsNone(board.cli_error_message(CONNECT + READ))


class Identification(unittest.TestCase):
    def test_cpuid_to_firmware(self):
        self.assertEqual(board.select_core(0x410FC241, 0x10110021), ("m4", []))
        self.assertEqual(board.select_core(0x410CC601, None)[0], "m0p")
        self.assertEqual(board.select_core(0x412FC231, None)[0], "m3")
        self.assertEqual(board.select_core(0x411FC272, 0x10110021)[0], "m7")
        self.assertEqual(board.select_core(0x410FD214, 0x10110021)[0], "m33")
        core, notes = board.select_core(0x410FC241, 0)
        self.assertEqual(core, "m4nofp")
        self.assertIn("bez FPU", notes[0])

    def test_unsupported_cores(self):
        with self.assertRaisesRegex(board.CalibError, "Cortex-M23.*nie jest obsługiwany"):
            board.select_core(0x410CD200, None)
        with self.assertRaisesRegex(board.CalibError, "bez FPU"):
            board.select_core(0x411FC272, 0)
        with self.assertRaisesRegex(board.CalibError, "nie pochodzi od Arm"):
            board.select_core(0, None)

    def test_family(self):
        self.assertEqual(board.family_from(0x421, "STM32F446xx"), "F4")
        self.assertEqual(board.family_from(None, "STM32H503"), "H5")
        self.assertEqual(board.family_from(None, "STM32WBA52xx"), "WBA")
        self.assertEqual(board.family_from(None, "STM32WB55xx"), "WB")
        self.assertEqual(board.family_from(None, "STM32WLE5xx"), "WL")
        self.assertEqual(board.family_from(0x474, None), "H5")
        self.assertEqual(board.family_from(0x6474, "?"), "H5")
        self.assertEqual(board.family_from(0x450, "STM32MP15"), "H7")
        self.assertIsNone(board.family_from(0x999, None))

    def test_latency(self):
        self.assertEqual(board.latency_of("H5", 0x13), 3)
        self.assertEqual(board.latency_of("H7", 0x37), 7)
        self.assertEqual(board.latency_of("G4", 0x40601), 1)
        self.assertEqual(board.latency_of("L0", 0x1), 1)
        self.assertIsNone(board.latency_of(None, 0))


class Mailbox(unittest.TestCase):
    def check(self, w):
        self.assertEqual(len(w), 16)
        self.assertEqual((sum(w[:15]) + w[15]) & 0xFFFFFFFF, 0xFFFFFFFF)

    def test_h5_sets_latency_and_clock(self):
        w = board.mailbox_words("H5")
        self.check(w)
        self.assertEqual(w[0], board.MB_MAGIC)
        self.assertEqual(w[3], board.MB_F_ACR | board.MB_F_CLK)
        self.assertEqual((w[4], w[5], w[6]), (0x40022000, 0xF, 0))
        self.assertEqual(w[7:12], [0x44020C00, 0x18, 0x10, 0x20, 0x20])

    def test_report_only_and_unknown(self):
        w = board.mailbox_words("WBA", board.MB_F_ONEPASS)
        self.check(w)
        self.assertEqual((w[3], w[4]), (board.MB_F_ONEPASS, 0x40022000))
        w = board.mailbox_words("H5", no_ws=True)
        self.check(w)
        self.assertEqual((w[3], w[4], w[7]), (0, 0x40022000, 0x44020C00))
        w = board.mailbox_words(None)
        self.check(w)
        self.assertEqual(w[2:15], [0] * 13)

    def test_empty_bit_cleared_before_reset(self):
        self.assertEqual(board.pre_reset_writes("G0"), [(0x40022000, 0x600)])
        self.assertEqual(board.pre_reset_writes("WL"), [(0x58004000, 0x600)])
        self.assertEqual(board.pre_reset_writes("F4"), [])
        self.assertEqual(board.pre_reset_writes(None), [])

    def test_constants_match_firmware(self):
        src = (ROOT / "tests" / "calib" / "board" / "board.c").read_text(encoding="utf-8")
        defs = {m[0]: int(m[1], 0) for m in re.findall(r"#define (\w+) (0x[0-9A-Fa-f]+|\d+)u\b", src)}
        defs |= {m[0]: 1 << int(m[1]) for m in re.findall(r"#define (\w+) \(1u << (\d+)\)", src)}
        for name in ("CB_MAGIC", "MB_MAGIC", "CB_VERSION", "MB_VERSION", "MB_F_ACR", "MB_F_CLK", "MB_F_ONEPASS"):
            self.assertEqual(defs[name], getattr(board, name), name)
        self.assertEqual(defs["ACTLR_DISOOFP"], board.ACTLR_DISOOFP)
        self.assertEqual(defs["ACTLR_DISFOLD"], board.ACTLR_DISFOLD)
        body = src.split("typedef struct {")[2].split("} cb_header_t;")[0]
        fields = []
        for decl in re.findall(r"(uint32_t|char) ([^;]+);", body):
            for name in decl[1].split(","):
                m = re.match(r"\s*(\w+)(?:\[(\w+)\])?", name)
                n = {"CB_MAXPASS": 4}.get(m[2], m[2])
                count = int(n) // (4 if decl[0] == "char" else 1) if n else 1
                fields += [m[1]] if count == 1 else [f"{m[1]}{i}" for i in range(count)]
        self.assertEqual(len(fields), len(board.BLOCK_FIELDS))
        for a, b in zip(fields, board.BLOCK_FIELDS, strict=True):
            self.assertTrue(b == a or (a.startswith("fault") and b.startswith("fault_")), (a, b))


class Block(unittest.TestCase):
    def test_decode(self):
        data, blob = make_block("m4", m4_passes(), jitter=("ldr_x4",))
        res = board.decode_block(data, blob)
        self.assertTrue(res["complete"])
        self.assertEqual(res["core"], "m4")
        self.assertEqual(len(res["passes"]), 3)
        self.assertEqual(res["passes"][1]["req"], board.ACTLR_DISOOFP)
        self.assertEqual(res["passes"][0]["cases"]["vfma_2alu"], [48, 48, 48])
        self.assertEqual(res["passes"][1]["cases"]["vfma_2alu"], [80, 80, 80])
        self.assertEqual(res["passes"][0]["cases"]["ldr_x4"], [64, 65, 64])

    def test_truncated_and_foreign(self):
        data, blob = make_block("m4", m4_passes())
        res = board.decode_block(data[:-40], blob)
        self.assertFalse(res["complete"])
        self.assertEqual(board.decode_block(data, b"")["names"][0], "case0")
        with self.assertRaisesRegex(board.CalibError, "Brak bloku wyników"):
            board.decode_block(b"\xff" * 400, blob)
        with self.assertRaisesRegex(board.CalibError, "Za mało"):
            board.decode_block(data[:100], blob)

    def test_compare_suggest(self):
        change = {c: v for c, v in SENSITIVITY["m4"]["fpStCycles=2"].items()}
        data, blob = make_block("m4", m4_passes(change), jitter=("ldr_x4",))
        res = board.decode_block(data, blob)
        rows = board.compare(res, EXPECTED)
        normal = {r["case"]: r for r in rows if r["pass"] == 0}
        self.assertEqual({c for c, r in normal.items() if r["diff"]}, set(change))
        self.assertFalse(normal["ldr_x4"]["stable"])
        self.assertEqual(normal["ldr_x4"]["board_max"], 65 / 16)
        self.assertEqual({r["model_key"] for r in rows if r["pass"] == 1}, {"m4:fpOoo=0"})
        self.assertFalse([r for r in rows if r["pass"] > 0 and r["diff"]])
        sugg = board.suggest(rows, SENSITIVITY, "m4")
        self.assertEqual((sugg[0]["param"], sugg[0]["from"], sugg[0]["to"]), ("fpStCycles", 1, 2))
        self.assertEqual(sugg[0]["fixes"], sorted(change))
        self.assertEqual(sugg[0]["breaks"], [])
        self.assertIn("--set fpStCycles=2", sugg[0]["command"])
        self.assertEqual(
            board.suggest(
                board.compare(board.decode_block(*make_block("m4", m4_passes())), EXPECTED), SENSITIVITY, "m4"
            ),
            [],
        )

    def test_model_keys(self):
        self.assertEqual(board.model_key("m4nofp", 0, EXPECTED), ("m4", ""))
        self.assertEqual(board.model_key("m33", board.ACTLR_DISOOFP, EXPECTED)[0], "m33:fpOoo=0")
        key, note = board.model_key("m7", board.ACTLR_DISFOLD, EXPECTED)
        self.assertEqual(key, "m7")
        self.assertIn("brak wariantu m7:itFold=0", note)

    def test_fault(self):
        with tempfile.TemporaryDirectory() as tmp:
            elf = Path(tmp) / "t.elf"
            tiny_elf(elf)
            info = board.elf_info(elf)
            self.assertEqual(info["symbols"]["calib_result"][0], board.BLOCK_ADDR)
            self.assertIn("GCC", info["comment"])
            self.assertEqual(board.symbol_at(info["symbols"], 0x08000120), "cb_fault")
            self.assertIsNone(board.symbol_at(info["symbols"], 0x08000200))
            h = dict(
                zip(board.BLOCK_FIELDS, header(fault_ipsr=3, fault_cfsr=1 << 19, fault_pc=0x08000104), strict=True)
            )
            text = board.describe_fault(h, info["symbols"])
            self.assertIn("HardFault", text)
            self.assertIn("NOCP", text)
            self.assertIn("calib_board_done", text)
            (Path(tmp) / "x.elf").write_bytes(b"MZ")
            with self.assertRaises(board.CalibError):
                board.elf_info(Path(tmp) / "x.elf")


class Report(unittest.TestCase):
    def analyze(self, **kw):
        data, blob = make_block("m4", m4_passes(kw.pop("change", None)), **kw)
        ident = {"cpuid": 0x410FC241, "mvfr0": 0x10110021, "info": board.parse_connect_info(CONNECT)}
        ident |= {"device_id": 0x421, "device_name": "STM32F446xx"}
        raw = {"block": data, "names": blob}
        return board.analyze(raw, ident, "F4", "m4", None, EXPECTED, SENSITIVITY, "test", [], "expected.json")

    def test_report_files(self):
        rep = self.analyze(change={"b_unal16": 4}, acr_addr=0x40023C00, acr_reset=0x703, acr_run=0x700)
        self.assertEqual(rep["summary"]["differ"], 1)
        self.assertEqual(rep["flash"]["latency_reset"], 3)
        self.assertEqual(rep["flash"]["latency_run"], 0)
        self.assertEqual(rep["device"]["family"], "F4")
        self.assertEqual(rep["probe"]["Board"], "NUCLEO-F446RE")
        self.assertTrue(any(e["case"] == "it_fold" and e["board_pass"] == 3 for e in rep["actlr_effects"]))
        with tempfile.TemporaryDirectory() as tmp:
            js, md = board.write_report(rep, Path(tmp))
            self.assertRegex(js.name, r"^calib_STM32F446xx_\d{8}-\d{6}\.json$")
            text = md.read_text(encoding="utf-8")
            self.assertIn("# Kalibracja CortexLab na płytce — STM32F446xx", text)
            self.assertIn("| zwykły | `b_unal16` | 3 | 4 | 4 | +1 |", text)
            again = json.loads(js.read_text(encoding="utf-8"))
            self.assertEqual(bytes.fromhex(again["raw"]["block"])[:4], struct.pack("<I", board.CB_MAGIC))
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                rc = board.main(["--reanalyze", str(js), "--out", tmp])
            self.assertEqual(rc, 0)
            self.assertIn("różne 1", out.getvalue())

    def test_wait_states_and_errors(self):
        rep = self.analyze(acr_addr=0x40023C00, acr_reset=0x5, acr_run=0x5, mbox_status=4)
        self.assertTrue(any("5 wait-state" in w for w in rep["warnings"]))
        self.assertTrue(any("FLASH_ACR po zapisie" in w for w in rep["warnings"]))
        rep = self.analyze(state=4)
        self.assertEqual(rep["run"]["state"], "błąd")

    def test_block_files(self):
        data, blob = make_block("m4", m4_passes({"b_unal16": 4}))
        with tempfile.TemporaryDirectory() as tmp:
            block, names = Path(tmp) / "block.bin", Path(tmp) / "names.bin"
            block.write_bytes(data)
            names.write_bytes(blob)
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                rc = board.main(["--block", str(block), "--names", str(names), "--family", "F4", "--out", tmp])
            self.assertEqual(rc, 0)
            self.assertIn("różne 1", out.getvalue())
            elf = Path(tmp) / "t.elf"
            tiny_elf(elf)
            info = board.elf_info(elf)
            self.assertEqual(board.elf_read(info, 0x08000110, 8), b"\0" * 8)
            self.assertIsNone(board.elf_read(info, 0x08000140, 8))

    def test_poll_timeout(self):
        hdr = board.words_to_bytes(header(state=2, progress=0x103))
        with self.assertRaisesRegex(board.CalibError, r"nie zgłosił zakończenia.*przebieg 1, powtórzenie 3"):
            board.poll_until_done(lambda: hdr, None, 0, board.Console(), interval=0)
        with self.assertRaisesRegex(board.CalibError, "nie wystartował"):
            board.poll_until_done(lambda: b"\0" * 176, None, 0, board.Console(), interval=0)


class Reanalyze(unittest.TestCase):
    """--reanalyze of a file that is not a complete report of board.py: a Polish message, exit code 2, no traceback."""

    def reanalyze(self, path: Path, out: str) -> tuple[int, str]:
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = board.main(["--reanalyze", str(path), "--out", out])
        return rc, buf.getvalue()

    def test_report_without_raw_block(self):
        """E.g. the summaries in tests/calib/measurements: they keep the analysed results, not the raw block."""
        with tempfile.TemporaryDirectory() as tmp:
            for doc in ({"summary": {"differ": 0}}, {"raw": {"names": ""}}, []):
                report = Path(tmp) / "calib_x.json"
                report.write_text(json.dumps(doc), encoding="utf-8")
                rc, out = self.reanalyze(report, tmp)
                with self.subTest(doc=doc):
                    self.assertEqual(rc, 2)
                    self.assertIn("brak surowego bloku pomiaru", out)

    def test_missing_damaged_or_cut_report(self):
        with tempfile.TemporaryDirectory() as tmp:
            for name, text in (("nie_ma.json", None), ("calib_zly.json", "{nie json")):
                path = Path(tmp) / name
                if text is not None:
                    path.write_text(text, encoding="utf-8")
                rc, out = self.reanalyze(path, tmp)
                with self.subTest(name=name):
                    self.assertEqual(rc, 2)
                    self.assertIn("Nie można odczytać raportu", out)
            data, blob = make_block("m4", m4_passes())
            ident = {"cpuid": 0x410FC241, "mvfr0": 0x10110021, "info": board.parse_connect_info(CONNECT)}
            ident |= {"device_id": 0x421, "device_name": "STM32F446xx"}
            rep = board.analyze(
                {"block": data, "names": blob}, ident, "F4", "m4", None, EXPECTED, SENSITIVITY, "test", [], "x"
            )
            js, _ = board.write_report(rep, Path(tmp) / "first")
            good = json.loads(js.read_text(encoding="utf-8"))
            cut = {
                "block that is not hex": lambda d: d["raw"].update(block="zz"),
                "no host": lambda d: d.pop("host"),
                "no cpuid": lambda d: d.pop("cpuid"),
                "no device": lambda d: d.pop("device"),
            }
            for what, change in cut.items():
                doc = json.loads(json.dumps(good))
                change(doc)
                path = Path(tmp) / "calib_cut.json"
                path.write_text(json.dumps(doc), encoding="utf-8")
                rc, out = self.reanalyze(path, tmp)
                with self.subTest(what=what):
                    self.assertEqual(rc, 2)
                    self.assertIn("raport jest niepełny albo uszkodzony", out)
                    self.assertNotIn("Traceback", out)
            rc, out = self.reanalyze(js, tmp)  # the complete report still works
            self.assertEqual(rc, 0, out)


class Firmware(unittest.TestCase):
    """The board firmware itself (needs arm-none-eabi-gcc; skipped without it)."""

    def test_vectors_and_symbols(self):
        fw = board.load_fw_build()
        comp = fw.find_compiler("gcc")
        if not comp:
            self.skipTest("brak arm-none-eabi-gcc")
        with tempfile.TemporaryDirectory() as tmp:
            for core in ("m0", "m4"):
                res = fw.build_one(core, comp, Path(tmp))
                self.assertTrue(res["ok"], res["log"])
                info = board.elf_info(Path(res["elf"]))
                sym = info["symbols"]
                self.assertEqual(sym["calib_mbox"][0], board.MBOX_ADDR)
                self.assertEqual(sym["calib_result"][0], board.BLOCK_ADDR)
                self.assertIn("calib_board_done", sym)
                vec = board.elf_read(info, 0x08000000, 16 * 4)
                sp, reset, nmi, hardfault = struct.unpack_from("<4I", vec)
                self.assertEqual(sp, 0x20000000 + fw.CORES[core]["ram"] * 1024)
                self.assertEqual(reset, sym["Reset_Handler"][0] | 1)
                self.assertTrue(nmi & 1 and hardfault & 1)
                self.assertLessEqual(res["sizes"]["flash"], fw.CORES[core]["flash"] * 1024)
                names_addr, names_size = sym["calib_name_blob"][:2]
                names = board.elf_read(info, names_addr, names_size).split(b"\0")
                self.assertEqual(names[0], b"alu")
                self.assertIn(b"ldr_ldr_dep", names)


# ---- NUCLEO-G474RE program (block version 2) -----------------------------------------------------------------------
G4_IRQ = dict(
    cpsie_base=4,
    ret_base=5,
    entry=16,
    exit=17,
    tail=11,
    tail_exit=17,
    preempt=16,
    preempt_exit=17,
    fp_entry_lazy=16,
    fp_exit_lazy=17,
    fp_lazy_save=20,
    fp_use_nolazy=3,
    fp_exit_saved=34,
    fp_entry_full=33,
    fp_exit_full=34,
    fp_entry_aspen0=33,
    systick=214,
    cpsie_ret_noisb=6,
    cpsie_ret_isb=6,
    cpsie_noisb_base=4,
    entry_noisb=15,
    cpsie_ret_16=6,
    entry_16=15,
    cpsie_ret_cpsid=2,
    msr_ret=8,
    entry_msr=15,
    pop_base=10,
    exit_pop=16,
    exit_al=13,
    exit_pop_al=16,
    pop_base_al=9,
)
G4_IRQ.update(
    dict.fromkeys(("win_udiv_ret", "win_ldm_ret", "win_vdiv_ret", "pendsv_ret"), 2),
    win_udiv_entry=15,
    win_ldm_entry=15,
    win_vdiv_entry=15,
    svc_entry=13,
    svc_exit=15,
    pendsv_entry=14,
    entry_sp4=17,
    exit_sp4=17,
    wfi_pend=3,
    wfi_systick=214,
    **{f"st_{k}_{i}": 12 for k, n in (("udiv", 12), ("ldm", 9), ("vdiv", 14)) for i in range(n)},
    **{f"la_{i:02d}": (i + 13) | (i + 40) << 16 for i in range(1, 41)},
    a_body=12,
    systick_body=14,
    wfi_sl_cyc=215,
    wfi_sl_val=13,
    wfi_dbg_val=13,
    busy_val=13,
    wfe_sl_val=13,
    busy_cyc=215,
    wfi_dbg_cyc=215,
)
G4_NAMES_ADDR, G4_KERN_ADDR, G4_IRQ_ADDR, G4_XNAMES_ADDR = 0x08006000, 0x08010000, 0x08010100, 0x08010800
G4_XCASES = {"ldrd": 3, "ldr_unal": 2, "vdiv_sub": 14, "wfe_sev": 4}  # phases X16, XC, XD: cycles per copy
G4_FUNC = [0x00000000, 0x60000000, 0x7FFFFFFF, 0x90000000]  # phase I: result words


def make_block_v2(calib=None, irq=None, kern=None, state=3, skip=(), reps=5, xcases=None, func=None, **ext_kw) -> dict:
    """Block version 2 as g474.c writes it: {"block": bytes, "names", "kern_names", "irq_names", "xnames", "func",
    "regions"}. calib: {phase: {case: cycles per copy}} (default expected.json m4), irq: {item: raw cycles}, kern:
    {(phase, kernel): (cycles, checksum)}, xcases: {phase: {case: cycles per copy}} (default G4_XCASES), func: words
    of phase I (default G4_FUNC), skip: phases with status 2 (mask)."""
    names = list(EXPECTED["m4"])
    nc = len(names)
    keys = ["m4", "m4:fpOoo=0", "m4:itFold=0"]
    off = 44 + 32 + len(board.G4_PHASES) * 16
    descs, data = [], []
    fwords = list(G4_FUNC if func is None else func)
    for pid in board.G4_PHASES:
        kind = {"G": 2, "G170": 2, "H16": 3, "H170": 3, "X16": 4, "XC": 4, "XD": 4, "I": 5}.get(pid, 1)
        fast = pid in ("C", "D", "E", "F", "H170", "XC", "XD", "G170", "I")
        npasses = 3 if pid == "A" else 1
        preps = 1 if kind == 5 else reps
        nirq = len(board.G4_IRQ_ITEMS)
        nx = len(G4_XCASES)
        nk = len(board.G4_KERNELS)
        nitems = {1: nc, 2: nirq, 3: nk, 4: nx, 5: len(fwords)}[kind]
        nwords = {1: npasses * reps * nc, 2: reps * nirq, 3: nk * (reps + 1), 4: reps * nx, 5: 0}[kind]
        vals = []
        if kind == 1:
            for ps in range(npasses):
                cv = dict(EXPECTED[keys[ps]], **((calib or {}).get(pid, {}) if ps == 0 else {}))
                for _ in range(reps):
                    vals += [int(cv[n] * 16) for n in names]
        elif kind == 2:
            items = dict(G4_IRQ, **(irq or {}))
            for _ in range(reps):
                vals += [items[n] for n, _ in board.G4_IRQ_ITEMS]
        elif kind == 4:
            cv = dict(G4_XCASES, **(xcases or {}).get(pid, {}))
            for _ in range(reps):
                vals += [int(cv[n] * 16) for n in G4_XCASES]
        elif kind == 5:
            pass
        else:
            for k, n in enumerate(board.G4_KERNELS):
                cyc, ck = (kern or {}).get((pid, n), (1000 + 10 * k, 0xC0DE0000 + k))
                vals += [cyc] * reps + [ck]
        status = 2 if pid in skip else 1
        pid_word = struct.unpack("<I", pid.encode().ljust(4, b"\0"))[0]
        acr = (0x40704 if fast else 0x40600) if pid not in ("B", "D", "XD") else (0x40004 if fast else 0x40000)
        code = {"E": 0x10000001, "F": 0x2000C001, "I": board.G4_FUNC_OUT}.get(pid, 0x0800CE99)
        hclk = 170_000_000 if fast else 16_000_000
        dwords = len(fwords) if kind == 5 else nwords
        descs += [pid_word, kind, status, hclk, acr, code, npasses, preps, nitems, off, dwords, 100000, 0, 0, 0, 199]
        data += vals if status == 1 else [0] * nwords
        off += nwords
    blob = b"".join(n.encode() + b"\0" for n in names)
    kblob = b"".join(n.encode() + b"\0" for n in board.G4_KERNELS)
    iblob = b"".join(n.encode() + b"\0" for n, _ in board.G4_IRQ_ITEMS)
    xblob = b"".join(n.encode() + b"\0" for n in G4_XCASES)
    ext = dict.fromkeys(board.G4_EXT_FIELDS, 0)
    ext.update(
        board=board.G4_BOARD,
        ext_size=128,
        nphases=len(board.G4_PHASES),
        phase_size=64,
        block_words=off,
        idcode=0x20010469,
        flash_optr=0xFFEFF8AA,
        phase_mask=(1 << len(board.G4_PHASES)) - 1,
        clk_status=1,
        uart_brr=35556,
        uart_kclk=16_000_000,
        fpccr_reset=0xC0000000,
        kern_names_addr=G4_KERN_ADDR,
        kern_names_size=len(kblob),
        irq_names_addr=G4_IRQ_ADDR,
        irq_names_size=len(iblob),
        nkern=len(board.G4_KERNELS),
        nirq=len(board.G4_IRQ_ITEMS),
        systick_load=199,
        uart_status=1,
        xnames_addr=G4_XNAMES_ADDR,
        xnames_size=len(xblob),
    )
    ext.update(ext_kw)
    hdr = header(
        version=2,
        state=state,
        ncases=nc,
        nreps=reps,
        npasses=3,
        names_addr=G4_NAMES_ADDR,
        names_size=len(blob),
        cpuid=0x410FC241,
        acr_addr=0x40022000,
        acr_reset=0x40601,
        acr_run=0x40600,
        mbox_status=1,
        pass_req1=board.ACTLR_DISOOFP,
        pass_req2=board.ACTLR_DISFOLD,
        pass_actlr1=board.ACTLR_DISOOFP,
        pass_actlr2=board.ACTLR_DISFOLD,
    )
    block = board.words_to_bytes(hdr + [ext[f] for f in board.G4_EXT_FIELDS] + descs + data)
    pad = lambda b: b + b"\0" * (-len(b) % 4)  # noqa: E731
    regions = {
        board.BLOCK_ADDR: block,
        G4_NAMES_ADDR: pad(blob),
        G4_KERN_ADDR: pad(kblob),
        G4_IRQ_ADDR: pad(iblob),
        G4_XNAMES_ADDR: pad(xblob),
    }
    fbytes = board.words_to_bytes(fwords) if "I" not in skip else None
    return {
        "block": block,
        "names": blob,
        "kern_names": kblob,
        "irq_names": iblob,
        "xnames": xblob,
        "func": fbytes,
        "regions": regions,
    }


def uart_dump(regions: dict) -> list[str]:
    """Lines of the machine-readable dump (g474.c g4_dump), written here independently of board.py."""
    out = [f"CLCB2 BEGIN 1 {len(regions)}"]
    for base, data in regions.items():
        words = list(struct.unpack(f"<{len(data) // 4}I", data))
        out.append(f"CLCB2 R {base:08X} {len(words):08X}")
        for i in range(0, len(words), 8):
            addr, w = base + 4 * i, words[i : i + 8]
            crc = zlib.crc32(struct.pack(f"<{len(w)}I", *w), zlib.crc32(struct.pack("<I", addr)))
            out.append("CLCB2 D " + " ".join(f"{x:08X}" for x in [addr, *w, crc]))
        out.append(f"CLCB2 E {base:08X} {zlib.crc32(data):08X}")
    out.append("CLCB2 END")
    return out


def struct_fields(src: str, name: str, sizes: dict | None = None) -> list[str]:
    """Field names of a C struct of uint32_t fields (arrays expanded: actlr[3] -> actlr0..2)."""
    body = src.split(f"}} {name};")[0].rsplit("typedef struct {", 1)[1]
    body = re.sub(r"/\*.*?\*/", "", body, flags=re.S)
    fields = []
    for decl in re.findall(r"uint32_t ([^;]+);", body):
        for part in decl.split(","):
            m = re.match(r"\s*(\w+)(?:\[(\w+)\])?", part)
            n = int((sizes or {}).get(m[2], m[2])) if m[2] else 1
            fields += [m[1]] if n == 1 else [f"{m[1]}{i}" for i in range(n)]
    return fields


class G474(unittest.TestCase):
    """NUCLEO-G474RE program: block version 2, UART dump, analysis of the phases (no hardware, no compiler)."""

    def test_constants_match_firmware(self):
        src = (ROOT / "tests" / "calib" / "board" / "g474.c").read_text(encoding="utf-8")
        defs = {m[0]: int(m[1], 0) for m in re.findall(r"#define (\w+) (0x[0-9A-Fa-f]+|\d+)u\b", src)}
        defs |= {m[0]: 1 << int(m[1]) for m in re.findall(r"#define (\w+) \(1u << (\d+)\)", src)}
        for name in (
            "G4_VERSION",
            "G4_BOARD",
            "G4_DEV_ID",
            "G4_EXT_WORDS",
            "G4_PH_WORDS",
            "MB_F_PHASES",
            "MB_F_NOUART",
        ):
            self.assertEqual(defs[name], getattr(board, name), name)
        self.assertEqual(defs["G4_NPHASES"], len(board.G4_PHASES))
        self.assertEqual(defs["G4_NIRQ"], len(board.G4_IRQ_ITEMS))
        self.assertEqual(struct_fields(src, "g4_ext_t", {}), board.G4_EXT_FIELDS)
        self.assertEqual(struct_fields(src, "g4_phase_t"), board.G4_PHASE_FIELDS)
        enum = re.search(r"enum \{ (PH_A[^}]*) \}", src)[1]
        self.assertEqual([x.strip()[3:] for x in enum.split(",")], list(board.G4_PHASES))
        plan = src.split("g4_plan[G4_NPHASES] = {")[1].split("};")[0]
        self.assertEqual(re.findall(r'\{"(\w+)"', plan), list(board.G4_PHASES))
        names = re.search(r"g4_irq_names\[\] =\s*((?:\"[^\"]*\"\s*)+);", src)[1]
        names = "".join(re.findall(r'"([^"]*)"', names)).split("\\0")[:-1]
        self.assertEqual(names, [n for n, _ in board.G4_IRQ_ITEMS])
        base = []  # plain values and one range designator [a ... G4_NIRQ - 1] = v (GNU C)
        for x in re.search(r"g4_irq_base\[G4_NIRQ\] = \{([^}]*)\}", src)[1].split(","):
            m = re.fullmatch(r"\s*\[(\d+) \.\.\. G4_NIRQ - 1\] = (\w+)\s*", x)
            if m:
                self.assertEqual(int(m[1]), len(base))
                base += [int(m[2], 0)] * (defs["G4_NIRQ"] - len(base))
            elif x.strip():
                base.append(int(x, 0))
        want = [0xFF if b is None else 0xFE if b == "LOAD" else names.index(b) for _, b in board.G4_IRQ_ITEMS]
        self.assertEqual(base, want)
        self.assertEqual(re.search(r"#define G4_ST_LOAD (\d+)u", src)[1], "199")
        ksrc = (ROOT / "tests" / "calib" / "board" / "g474_kernels.c").read_text(encoding="utf-8")
        kn = re.search(r"g4_kern_names\[\] =\s*((?:\"[^\"]*\"\s*)+);", ksrc)[1]
        self.assertEqual("".join(re.findall(r'"([^"]*)"', kn)).split("\\0")[:-1], board.G4_KERNELS)
        hdr = (ROOT / "tests" / "calib" / "board" / "g474.h").read_text(encoding="utf-8")
        self.assertEqual(int(re.search(r"#define G4_NKERN (\d+)u", hdr)[1]), len(board.G4_KERNELS))
        self.assertEqual(board.FAMILY_CODES["G4"], 9)  # board_emu.js G4.FAMILY_G4

    def test_decode_v2(self):
        b = make_block_v2(skip=("D",))
        res = board.decode_block(b["block"], b["names"], b["kern_names"], b["irq_names"])
        self.assertEqual(res["version"], 2)
        self.assertTrue(res["complete"])
        self.assertEqual([p["id"] for p in res["phases"]], list(board.G4_PHASES))
        a = res["phases"][0]
        self.assertEqual(len(a["passes"]), 3)
        self.assertEqual(a["passes"][0]["cases"]["alu"], [16] * 5)
        self.assertEqual(len(res["passes"]), 3)  # phase A in the shape of version 1
        self.assertEqual(res["passes"][1]["req"], board.ACTLR_DISOOFP)
        g = next(p for p in res["phases"] if p["id"] == "G")
        self.assertEqual(g["items"]["systick"], [214] * 5)
        h = next(p for p in res["phases"] if p["id"] == "H170")
        self.assertEqual(h["kernels"]["fib_rec"]["checksum"], 0xC0DE0005)
        d = next(p for p in res["phases"] if p["id"] == "D")
        self.assertFalse(d["complete"])
        self.assertEqual(next(p for p in res["phases"] if p["id"] == "G170")["items"]["la_02"], [15 | 42 << 16] * 5)
        fi = next(p for p in res["phases"] if p["id"] == "I")
        self.assertFalse(fi["complete"])  # words of phase I not given
        res = board.decode_raw(b)
        x = next(p for p in res["phases"] if p["id"] == "X16")
        self.assertEqual((x["kind"], x["passes"][0]["cases"]["vdiv_sub"]), ("calibx", [14 * 16] * 5))
        fi = next(p for p in res["phases"] if p["id"] == "I")
        self.assertEqual((fi["kind"], fi["addr"], fi["words"]), ("func", board.G4_FUNC_OUT, G4_FUNC))
        self.assertEqual(board.g4_func_desc(b["block"]), (board.G4_FUNC_OUT, len(G4_FUNC)))
        # names from the defaults when the blobs are missing; a short read is incomplete
        res = board.decode_block(b["block"], b["names"])
        self.assertEqual(res["kern_names"], board.G4_KERNELS)
        self.assertFalse(board.decode_block(b["block"][:-400], b["names"])["complete"])
        with self.assertRaises(board.CalibError):
            board.decode_block(b["block"][:300], None)
        bad = bytearray(b["block"])
        bad[176:180] = b"XXXX"
        with self.assertRaisesRegex(board.CalibError, "nieznanego programu"):
            board.decode_block(bytes(bad), None)

    def test_uart_log(self):
        b = make_block_v2()
        lines = uart_dump(b["regions"])
        text = "== CortexLab ==\r\nFaza A: OK\r\n" + "\r\n".join(lines) + "\r\n"
        got = board.parse_uart_log(text)
        self.assertEqual(got["regions"], b["regions"])
        self.assertEqual((got["dumps"], got["used"], got["repaired"], got["errors"]), (1, 1, 0, []))
        raw = board.raw_from_regions(got["regions"])
        self.assertEqual(raw["names"], b["names"])
        self.assertEqual(raw["kern_names"], b["kern_names"])
        self.assertEqual(raw["irq_names"], b["irq_names"])
        self.assertEqual(raw["xnames"], b["xnames"])
        self.assertNotIn("func", raw)  # phase I is not in the UART dump (SWD only)
        regions = {**b["regions"], board.G4_FUNC_OUT: b["func"]}
        self.assertEqual(board.raw_from_regions(regions)["func"], b["func"])
        # one damaged character: CRC error; a second dump (B1) repairs the line
        k = next(i for i, ln in enumerate(lines) if ln.startswith("CLCB2 D 20000100"))
        broken = list(lines)
        broken[k] = broken[k][:20] + ("0" if broken[k][20] != "0" else "1") + broken[k][21:]
        with self.assertRaisesRegex(board.CalibError, "zła suma CRC"):
            board.parse_uart_log("\n".join(broken))
        got = board.parse_uart_log("\n".join(lines + broken))  # newest dump damaged, older one fine
        self.assertEqual(got["regions"], b["regions"])
        self.assertEqual((got["used"], got["repaired"]), (2, 1))
        self.assertIn("zła suma CRC", got["errors"][0])
        # a missing line and a truncated log (no END): the complete older dump is used
        missing = lines[:k] + lines[k + 1 :]
        got = board.parse_uart_log("\n".join(lines + missing[:40]))
        self.assertEqual((got["used"], got["regions"]), (1, b["regions"]))
        with self.assertRaisesRegex(board.CalibError, "niepełny albo uszkodzony"):
            board.parse_uart_log("\n".join(missing))
        # lines from a different measurement do not pass the CRC of the whole region
        other = uart_dump(make_block_v2(irq={"entry": 17})["regions"])
        k2 = next(i for i, ln in enumerate(other) if ln.startswith("CLCB2 E 20000040"))
        mixed = other[:k2] + [lines[next(i for i, ln in enumerate(lines) if ln.startswith("CLCB2 E 20000040"))]]
        with self.assertRaises(board.CalibError):
            board.parse_uart_log("\n".join(mixed + other[k2 + 1 :]))
        with self.assertRaisesRegex(board.CalibError, "nie ma zrzutu"):
            board.parse_uart_log("tylko tekst\n")

    def test_mailbox_and_phases(self):
        w = board.g4_mailbox_words(board.parse_phases("a, C,h170"), board.MB_F_ONEPASS)
        self.assertEqual(w[:5], [board.MB_MAGIC, 1, 9, board.MB_F_ONEPASS | board.MB_F_PHASES, 0x40022000])
        self.assertEqual(w[12], 1 | 1 << 5 | 1 << 9)
        self.assertEqual(w[15], ~sum(w[:15]) & 0xFFFFFFFF)
        self.assertEqual(board.g4_mailbox_words()[3], 0)
        with self.assertRaisesRegex(board.CalibError, "Nieznana faza"):
            board.parse_phases("A,X")
        ns = lambda **kw: board.parse_args([x for k, v in kw.items() for x in (f"--{k}", v)])  # noqa: E731
        ident = {"device_id": 0x469}
        self.assertEqual(board.select_board(ns(), ident, "m4"), board.G4_BOARD_ID)
        self.assertIsNone(board.select_board(board.parse_args(["--generic"]), ident, "m4"))
        self.assertIsNone(board.select_board(ns(), {"device_id": 0x413}, "m4"))
        self.assertEqual(board.select_board(ns(board="nucleo-g474re"), {"device_id": None}, "m4"), "nucleo-g474re")

    def test_analyze_phases(self):
        b = make_block_v2(
            calib={"B": {"ldr_x4": 5}, "C": {"alu": 2}, "F": {"ldr_x4": 6}},
            irq={"fp_entry_aspen0": 16, "systick": 212},
            kern={("H16", "fib_rec"): (25000, 0xC0DE0005), ("H170", "dot_q15_c"): (900, 0xBAD)},
            xcases={"X16": {"ldr_unal": 3}, "XD": {"ldrd": 5}},
        )
        emu = make_block_v2(
            kern={("H16", "fib_rec"): (25001, 0xC0DE0005)},
            irq={"la_03": 16 | 44 << 16},
            func=[0, 0x40000000, 0x7FFFFFFF, 0x90000010],  # adds: C differs; vadd: IXC differs
        )
        pred = board.decode_raw(emu)
        raw = {k: b[k] for k in ("block", "names", "kern_names", "irq_names", "xnames", "func")}
        raw["predictions"] = {"source": "test", "runs": [], "result": pred, "block_hex": ""}
        ident = {"cpuid": 0x410FC241, "mvfr0": None, "info": {}, "device_id": 0x469, "device_name": "STM32G474"}
        rep = board.analyze(raw, ident, "G4", "m4", None, EXPECTED, SENSITIVITY, "test", [], "expected.json")
        g = {p["id"]: p for p in rep["g474"]["phases"]}
        self.assertEqual(rep["summary"]["match"], rep["summary"]["compared"])  # phase A = model
        self.assertEqual(g["A"]["passes"][1]["model_key"], "m4:fpOoo=0")
        self.assertEqual(g["B"]["summary"]["differ"], 1)
        row = next(r for r in g["B"]["rows"] if r["case"] == "ldr_x4")
        self.assertEqual(
            (row["model"], row["board"], row["diff"]), (EXPECTED["m4"]["ldr_x4"], 5, 5 - EXPECTED["m4"]["ldr_x4"])
        )
        self.assertEqual(g["C"]["summary"]["differ"], 1)  # vs the emulator run of phase C
        self.assertEqual(g["F"]["summary"]["differ"], 1)  # vs phase A on the board
        irq = {r["item"]: r for r in g["G"]["rows"]}
        self.assertEqual((irq["entry"]["board_net"], irq["entry"]["diff"]), (12, 0))
        self.assertEqual((irq["fp_entry_aspen0"]["board_net"], irq["fp_entry_aspen0"]["diff"]), (12, -17))
        self.assertEqual((irq["systick"]["board_net"], irq["systick"]["diff"]), (12, -2))
        self.assertEqual(irq["fp_lazy_save"]["board_net"], 17)
        self.assertEqual((irq["la_03.st"]["board_raw"], irq["la_03.a"]["board_raw"]), (16, 43))
        self.assertEqual((irq["la_03.st"]["diff"], irq["la_03.a"]["diff"]), (0, -1))
        self.assertEqual({r["item"] for r in g["G170"]["rows"] if r["diff"]}, {"fp_entry_aspen0", "systick", "la_03.a"})
        x = {r["case"]: r for r in g["X16"]["rows"]}
        self.assertEqual((x["ldr_unal"]["diff"], x["ldrd"]["diff"], x["ldrd"]["vs_a"]), (1, 0, None))
        xd = {r["case"]: r for r in g["XD"]["rows"]}
        self.assertEqual((xd["ldrd"]["diff"], xd["ldrd"]["vs_a"]), (2, 2))  # vs the emulator and vs X16
        # phase I without matching metadata: word by word; with them: per test, every difference counts
        self.assertEqual(g["I"]["summary"]["differ"], 2)
        self.assertIn("słowo po słowie", g["I"]["note"])
        meta = {
            "version": 2,
            "words": 4,
            "tests": [
                {"form": "adds", "cat": "int", "asm": "adds r0, r1, r2", "in": {"r1": "0x1"}, "out": ["r0", "apsr"]},
                {"form": "vadd", "cat": "fp", "asm": "vadd.f32 s0, s1, s2", "in": {}, "out": ["s0", "fpscr"]},
            ],
        }
        with tempfile.TemporaryDirectory() as tmp:
            mp = Path(tmp) / "g474_func.json"
            mp.write_text(json.dumps(meta), encoding="utf-8")
            with mock.patch.object(board, "FUNC_META", mp):
                rep = board.analyze(raw, ident, "G4", "m4", None, EXPECTED, SENSITIVITY, "test", [], "expected.json")
        gi = next(p for p in rep["g474"]["phases"] if p["id"] == "I")
        self.assertEqual((gi["summary"]["compared"], gi["summary"]["differ"]), (2, 2))
        self.assertNotIn("known_counts", gi["func"])
        self.assertEqual((gi["rows"][0]["form"], gi["rows"][0]["bits"]), ("adds", ["C"]))
        self.assertEqual((gi["rows"][1]["form"], gi["rows"][1]["bits"]), ("vadd", ["IXC"]))
        self.assertTrue(any("test funkcjonalny" in w and "adds (1)" in w for w in rep["warnings"]))
        md = board.markdown(rep)
        self.assertIn("| 0 | `adds r0, r1, r2` | r1=0x1 | apsr | 0x60000000 | 0x40000000 | C |", md)
        self.assertIn("| 1 | `vadd.f32 s0, s1, s2` |  | fpscr | 0x90000000 | 0x90000010 | IXC |", md)
        rep = board.analyze(raw, ident, "G4", "m4", None, EXPECTED, SENSITIVITY, "test", [], "expected.json")
        k16 = {r["kernel"]: r for r in g["H16"]["rows"]}
        self.assertEqual((k16["fib_rec"]["diff"], k16["fib_rec"]["checksum_ok"]), (-1, True))
        k170 = {r["kernel"]: r for r in g["H170"]["rows"]}
        self.assertFalse(k170["dot_q15_c"]["checksum_ok"])
        self.assertFalse(k170["dot_q15_c"]["same_as_other"])
        self.assertTrue(any("suma kontrolna" in w and "dot_q15_c" in w for w in rep["warnings"]))
        md = board.markdown(rep)
        self.assertIn("## NUCLEO-G474RE: fazy pomiaru", md)
        self.assertIn("| `fp_entry_aspen0` |", md)
        self.assertIn("**NIE**", md)
        # without predictions: A, B, E against expected.json, the rest only recorded
        raw.pop("predictions")
        rep = board.analyze(raw, ident, "G4", "m4", None, EXPECTED, SENSITIVITY, "test", [], "expected.json")
        g = {p["id"]: p for p in rep["g474"]["phases"]}
        self.assertEqual(g["C"]["summary"]["compared"], 0)
        self.assertIn("brak przewidywań", g["G"]["note"])
        self.assertTrue(any("Brak przewidywań emulatora" in w for w in rep["warnings"]))
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            board.print_summary(rep, board.Console())
        self.assertIn("faza H170", out.getvalue())

    def test_program_identity(self):
        b = make_block_v2(hash_addr=0x08000000, hash_size=8, flash_hash=board.fnv1a_words(b"\1\0\0\0\2\0\0\0"))
        raw = {k: b[k] for k in ("block", "names", "kern_names", "irq_names")}
        res = board.decode_block(raw["block"], raw["names"])
        elfd = {"symbols": {}, "sections": [(0x08000000, b"\1\0\0\0\2\0\0\0")]}
        g4, w = board.analyze_g474(res, None, EXPECTED, "m4", elfd)
        self.assertTrue(g4["same_program"])
        elfd["sections"] = [(0x08000000, b"\1\0\0\0\3\0\0\0")]
        g4, w = board.analyze_g474(res, None, EXPECTED, "m4", elfd)
        self.assertFalse(g4["same_program"])
        self.assertTrue(any("nie jest tym plikiem ELF" in x for x in w))
        # clock not reached: fast phases reported as skipped
        b = make_block_v2(clk_status=5)
        res = board.decode_block(b["block"], b["names"])
        g4, w = board.analyze_g474(res, None, EXPECTED, "m4", None)
        self.assertTrue(any("PLL nie zsynchronizował" in x for x in w))

    @unittest.skipIf(os.name == "nt", "termios")
    def test_uart_port(self):
        """--uart on a pseudo-terminal: raw 115200 8N1, waits for a complete dump."""
        import pty

        master, slave = pty.openpty()
        name = os.ttyname(slave)
        text = "\r\n".join(["start", *uart_dump(make_block_v2()["regions"])]) + "\r\n"

        def feed():
            time.sleep(0.3)
            for i in range(0, len(text), 512):
                os.write(master, text[i : i + 512].encode())

        t = threading.Thread(target=feed)
        t.start()
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                got = board.read_uart(name, 10, board.Console())
        finally:
            t.join()
            os.close(master)
            os.close(slave)
        self.assertIn("CLCB2 END", got)
        self.assertEqual(len(board.parse_uart_log(got)["regions"]), 5)


class G474Firmware(unittest.TestCase):
    """The NUCLEO-G474RE program built and run in the emulator (needs arm-none-eabi-gcc and node or deno)."""

    @classmethod
    def setUpClass(cls):
        cls.fw = board.load_fw_build()
        cls.comp = cls.fw.find_compiler("gcc")
        if not cls.comp:
            raise unittest.SkipTest("brak arm-none-eabi-gcc")
        cls.tmp = Path(tempfile.mkdtemp())
        cls.addClassCleanup(shutil.rmtree, cls.tmp, ignore_errors=True)  # also when the build below fails
        res = cls.fw.build_board(board.G4_BOARD_ID, cls.comp, cls.tmp)
        if not res["ok"]:
            raise AssertionError(res["log"])
        cls.res = res
        cls.elf = Path(res["elf"])

    def main(self, *args) -> tuple[int, str, dict | None]:
        out_dir = self.tmp / "out"
        before = set(out_dir.glob("*.json")) if out_dir.exists() else set()
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            rc = board.main([*args, "--out", str(out_dir)])
        new = sorted(set(out_dir.glob("*.json")) - before) if out_dir.exists() else []
        rep = json.loads(new[-1].read_text(encoding="utf-8")) if new else None
        return rc, out.getvalue(), rep

    def test_image(self):
        info = board.elf_info(self.elf)
        sym = info["symbols"]
        self.assertTrue(board.is_g474_elf(info))
        self.assertEqual(sym["calib_mbox"][0], board.MBOX_ADDR)
        self.assertEqual(sym["calib_result"][0], board.BLOCK_ADDR)
        vec = struct.unpack_from("<118I", board.elf_read(info, 0x08000000, 118 * 4))
        self.assertEqual(vec[0], 0x2000C000)  # _estack: SRAM1 below the code copy (link_g474.ld)
        self.assertEqual(vec[1], sym["Reset_Handler"][0] | 1)
        self.assertEqual(vec[15], sym["g4_systick"][0] | 1)
        self.assertEqual(vec[16 + 54], sym["g4_irq_a"][0] | 1)  # TIM6_DACUNDER, RM0440 table 100
        self.assertEqual(vec[16 + 55], sym["g4_irq_b"][0] | 1)
        self.assertTrue(all(v & 1 for v in vec[2:]))
        # copies of the cases in CCM and SRAM: run addresses, functions demoted for the emulator profile
        self.assertTrue(0x10000000 <= sym["calib_run_ccm"][0] < 0x10008000)
        self.assertTrue(0x2000C000 <= sym["calib_run_sram"][0] < 0x20014000)
        self.assertEqual(sym["calib_run_ccm"][2], 0)  # STT_NOTYPE
        use = self.res["usage"]
        for name, (_start, size) in self.fw.BOARDS[board.G4_BOARD_ID]["regions"].items():
            self.assertLessEqual(use[name], size, name)
        self.assertEqual(Path(self.res["files"]["bin"]).stat().st_size, use["flash"])
        # the block of version 2 fits in the result area (header, extension, descriptors, data)
        self.assertGreater(sym["calib_result"][1], 4 * (44 + 32 + 9 * 16 + 3 * 5 * len(EXPECTED["m4"])))
        self.assertLess(board.BLOCK_ADDR + sym["calib_result"][1], 0x2000C000 - 0x1000)

    def test_clang(self):
        comp = self.fw.find_compiler("clang")
        if not comp:
            self.skipTest("brak clang + ld.lld")
        with tempfile.TemporaryDirectory() as tmp:
            res = self.fw.build_board(board.G4_BOARD_ID, comp, Path(tmp))
            self.assertTrue(res["ok"], res["log"])
            self.assertNotIn("warning", res["log"].lower())
            self.assertTrue(board.is_g474_elf(board.elf_info(Path(res["elf"]))))

    def test_simulate_and_uart_log(self):
        if not board.node_cmd():
            self.skipTest("brak node i deno")
        rc, out, rep = self.main("--simulate", "--elf", str(self.elf))
        self.assertEqual(rc, 0, out)
        g4 = rep["g474"]
        self.assertEqual(rep["device"]["id"], "0x469")
        self.assertTrue(g4["same_program"])
        self.assertTrue(g4["uart_check"]["ok"], g4["uart_check"])
        # G4_RUNS in board_emu.js: ideal model, 2 x ACTLR, flash ws=4 with and without ART, code in SRAM1 (phase F)
        self.assertEqual(len(g4["predictions"]["runs"]), 6)
        for ph in g4["phases"]:
            self.assertEqual(ph["status"], "OK", ph["id"])
            self.assertEqual(ph["summary"]["differ"], 0, ph["id"])
            self.assertGreater(ph["summary"]["compared"], 0, ph["id"])
        self.assertEqual(rep["summary"]["match"], len(EXPECTED["m4"]))
        # the UART text of the emulator run through the log path; predictions from a fresh emulator run
        d = board.run_board_emu(
            board.node_cmd(), self.elf, "m4", board.g4_mailbox_words(board.parse_phases("A,G")), board.Console()
        )
        self.assertEqual([r["phases"] for r in d["runs"]], [["A", "G"], ["A"], ["A"]])
        log = self.tmp / "uart.log"
        log.write_text("smieci\r\n" + d["uart"], encoding="latin-1")
        rc, out, rep = self.main("--uart-log", str(log), "--elf", str(self.elf))
        self.assertEqual(rc, 0, out)
        g = {p["id"]: p for p in rep["g474"]["phases"]}
        self.assertEqual(g["G"]["summary"]["differ"], 0)
        self.assertEqual(g["C"]["status"], board.G4_STATUS[2])
        self.assertTrue((self.elf.parent / (self.elf.stem + ".emu.json")).exists())  # predictions saved

    def test_other_chip_runs_generic(self):
        """DEV_ID other than 0x469: the same ELF runs the generic measurement (block version 1)."""
        node = board.node_cmd()
        if not node:
            self.skipTest("brak node i deno")
        p = subprocess.run(
            [*node, str(board.HERE / "board_emu.js"), str(self.elf), "--devid=0x413"], capture_output=True, text=True
        )
        self.assertEqual(p.returncode, 0, p.stderr)
        d = json.loads(p.stdout)
        res = board.decode_block(board.words_to_bytes(d["block"]), board.words_to_bytes(d["names"]))
        self.assertEqual((res["version"], res["header"]["state"], res["core"]), (1, 3, "m4"))
        self.assertTrue(res["complete"])
        rows = board.compare(res, EXPECTED)
        self.assertFalse([r for r in rows if r["diff"]])


FAKE_CLI = """\
import json, os, sys
state = json.load(open(os.environ["FAKE_CLI_STATE"]))
with open(state["log"], "a") as f:
    f.write(json.dumps(sys.argv[1:]) + "\\n")
args = sys.argv[1:]
if args == ["--version"]:
    print("STM32CubeProgrammer version: 2.20.0")
    sys.exit(0)
print(state["connect"])
if state.get("fail"):
    sys.exit(1)
if "-r32" in args:
    i = args.index("-r32")
    addr, size = int(args[i + 1], 16), int(args[i + 2])
    if size > 32768:
        print("Error: Read 32-bit max size allowed is 32Kbytes")
        sys.exit(1)
    mem = state["mem"]
    print("Reading 32-bit memory content")
    for a in range(addr, addr + size, 16):
        words = [mem.get(str(x), 0) for x in range(a, min(a + 16, addr + size), 4)]
        print("0x%08X : " % a + " ".join("%08X" % w for w in words))
if "-w" in args:
    print("File download complete")
"""


@unittest.skipIf(os.name == "nt", "fałszywy STM32_Programmer_CLI to skrypt z #!")
class FakeProgrammer(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.cli = self.tmp / "STM32_Programmer_CLI"
        self.cli.write_text(f"#!{sys.executable}\n" + FAKE_CLI)
        self.cli.chmod(0o755)
        self.elf = self.tmp / "calib_m4.elf"
        tiny_elf(self.elf)
        self.log = self.tmp / "log.jsonl"
        os.environ["FAKE_CLI_STATE"] = str(self.tmp / "state.json")

    def tearDown(self):
        os.environ.pop("FAKE_CLI_STATE", None)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def board(self, mem: dict, *args, connect=CONNECT, fail=False):
        state = {"log": str(self.log), "connect": connect, "fail": fail, "mem": {str(a): w for a, w in mem.items()}}
        (self.tmp / "state.json").write_text(json.dumps(state))
        self.log.unlink(missing_ok=True)
        out = io.StringIO()
        argv = ["--cli", str(self.cli), "--out", str(self.tmp / "out"), "--timeout", "5", *args]
        with contextlib.redirect_stdout(out):
            rc = board.main(argv)
        calls = [json.loads(x) for x in self.log.read_text().splitlines()] if self.log.exists() else []
        return rc, out.getvalue(), calls

    def memory(self, change=None) -> dict:
        data, blob = make_block("m4", m4_passes(change), acr_addr=0x40023C00)
        mem = {0xE000ED00: 0x410FC241, 0xE000EF40: 0x10110021}
        mem |= {board.BLOCK_ADDR + 4 * i: w for i, w in enumerate(struct.unpack(f"<{len(data) // 4}I", data))}
        blob += b"\0" * (-len(blob) % 4)
        mem |= {0x08006000 + 4 * i: w for i, w in enumerate(struct.unpack(f"<{len(blob) // 4}I", blob))}
        return mem

    def test_full_run(self):
        rc, out, calls = self.board(self.memory({"dual_add_ldr": 2}), "--elf", str(self.elf))
        self.assertEqual(rc, 0, out)
        self.assertIn("Rodzina F4", out)
        self.assertEqual(calls[0][:3], ["-c", "port=SWD", "mode=HOTPLUG"])
        self.assertIn("0xE000EF40", calls[1])
        flash = next(c for c in calls if "-w" in c)
        self.assertEqual(flash[flash.index("-w") + 1], str(self.elf))
        self.assertEqual(flash[-1], "-rst")
        i = flash.index("-w32")
        self.assertEqual(flash[i + 1], "0x20000000")
        mbox = [int(x, 16) for x in flash[i + 2 : i + 18]]
        self.assertEqual(mbox, board.mailbox_words("F4"))
        self.assertEqual(flash.count("-w32"), 1)
        self.assertTrue(all("mode=HOTPLUG" in c for c in calls[calls.index(flash) + 1 :]))
        reports = sorted((self.tmp / "out").glob("calib_STM32F446xx_*.json"))
        self.assertEqual(len(reports), 1)
        rep = json.loads(reports[0].read_text(encoding="utf-8"))
        self.assertEqual(rep["summary"]["differ"], 1)
        self.assertEqual(rep["differences"][0]["case"], "dual_add_ldr")
        self.assertEqual(rep["firmware"]["compiler"], "GCC: (GNU Tools for STM32 13.3.rel1) 13.3.1")
        self.assertIn("dual_add_ldr", out)

    def test_read_in_parts(self):
        # STM32_Programmer_CLI -r32 reads at most 32 KB: the NUCLEO-G474RE result block is larger (2026-12-10)
        state = {"log": str(self.log), "connect": CONNECT, "mem": {"536870912": 7, str(0x20000000 + 4 * 9000): 9}}
        (self.tmp / "state.json").write_text(json.dumps(state))
        cli = board.CliBackend(str(self.cli), board.Console())
        words, _ = cli.read(0x20000000, 9001)
        self.assertEqual((len(words), words[0], words[9000], words[8192]), (9001, 7, 9, 0))
        calls = [json.loads(x) for x in self.log.read_text().splitlines()]
        self.assertEqual([c[c.index("-r32") + 2] for c in calls], ["32768", "3236"])

    def test_no_flash_reads_only(self):
        rc, out, calls = self.board(self.memory(), "--elf", str(self.elf), "--no-flash")
        self.assertEqual(rc, 0, out)
        self.assertFalse([c for c in calls if "-w" in c or "-w32" in c])

    def test_messages(self):
        rc, out, _ = self.board({}, "--elf", str(self.elf), connect=NO_PROBE, fail=True)
        self.assertEqual(rc, 2)
        self.assertIn("BŁĄD: Nie znaleziono sondy ST-LINK", out)
        rc, out, calls = self.board({}, "--elf", str(self.elf), connect=NO_TARGET, fail=True)
        self.assertEqual(rc, 2)
        self.assertIn("nie widzi układu", out)
        self.assertEqual([c[2] for c in calls], ["mode=HOTPLUG", "mode=UR"])
        rc, out, _ = self.board({0xE000ED00: 0x410FD230}, "--elf", str(self.elf))
        self.assertEqual(rc, 2)
        self.assertIn("Cortex-M85", out)
        self.assertIn("nie jest obsługiwany", out)
        mem = self.memory()
        mem[board.BLOCK_ADDR + 12] = 2
        rc, out, _ = self.board(mem, "--elf", str(self.elf), "--timeout", "0")
        self.assertEqual(rc, 2)
        self.assertIn("nie zgłosił zakończenia", out)

    def test_dry_run_and_gdb_script(self):
        rc, out, calls = self.board({}, "--dry-run", "--core", "m33", "--family", "H5", "--elf", str(self.elf))
        self.assertEqual(rc, 0, out)
        self.assertEqual(calls, [])
        self.assertIn("-w32 0x20000000 0x424D4C43", out)
        gdb = board.GdbBackend("arm-none-eabi-gdb", board.Console(), remote="localhost:3333")
        gdb.dry = True
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                gdb.run_firmware(self.elf, board.mailbox_words("G4"), 10, False)
        finally:
            gdb.close()
        argv = gdb.commands[0]
        self.assertIn("target extended-remote localhost:3333", argv)
        self.assertIn("hbreak calib_board_done", argv)
        self.assertIn("monitor reset halt", argv)
        self.assertTrue(any(a.startswith("dump binary memory") and "&calib_result" in a for a in argv))
        self.assertEqual(
            board.GdbBackend.parse_x("0xe000ed00:\t0x410fc241\n0x40015800 <x>:\t0x20006460\n"),
            {0xE000ED00: 0x410FC241, 0x40015800: 0x20006460},
        )


if __name__ == "__main__":
    unittest.main()
