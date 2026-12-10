"""tests/calib/board.py: calibration on an STM32 board (no hardware needed: sample outputs and a fake programmer)."""

import contextlib
import importlib.util
import io
import json
import os
import re
import shutil
import struct
import sys
import tempfile
import unittest
from pathlib import Path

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

    def test_h5_lowers_clock_then_latency(self):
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
