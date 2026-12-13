import os
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from cortexlab import procs


class SplitCmd(unittest.TestCase):
    def test_posix(self):
        self.assertEqual(procs.split_cmd('gcc -DX="a b" -Iinc'), ["gcc", "-DX=a b", "-Iinc"])

    def test_windows_paths_keep_backslashes(self):
        line = r'C:\ST\bin\arm-none-eabi-gcc.exe -I"C:\proj\Core\Inc" -c main.c'
        self.assertEqual(
            procs.split_cmd(line), [r"C:\ST\bin\arm-none-eabi-gcc.exe", r"-IC:\proj\Core\Inc", "-c", "main.c"]
        )

    def test_windows_backslashes_before_a_quote(self):
        # Microsoft C runtime: 2n backslashes + quote -> n backslashes and the quote ends the quoted part,
        # 2n+1 backslashes + quote -> n backslashes and a literal quote
        win = lambda line: procs.split_cmd(line, windows=True)  # noqa: E731
        self.assertEqual(win(r'-I"C:\Program Files\x\\" -c'), [r"-IC:\Program Files\x" + "\\", "-c"])
        self.assertEqual(win(r"-DS=\"txt\""), ['-DS="txt"'])
        self.assertEqual(win(r"a\\\"b"), ['a\\"b'])
        self.assertEqual(win(r"C:\a\\b c"), [r"C:\a\\b", "c"])  # backslashes not before a quote stay as they are
        self.assertEqual(win('gcc "" x'), ["gcc", "", "x"])

    def test_strict_reports_an_unclosed_quote(self):
        for windows in (False, True):
            with self.assertRaises(ValueError):
                procs.split_cmd('-DX="a', windows=windows, strict=True)
            self.assertTrue(procs.split_cmd('-DX="a', windows=windows))


class QuoteCmd(unittest.TestCase):
    def test_windows_commands_use_cmd_quoting(self):
        cmd = [r"C:\Program Files\ST\bin\arm-none-eabi-gcc.exe", "-DX=a b", "-c", r"C:\Users\Paweł\kod.c"]
        with mock.patch.object(procs, "IS_WIN", True):
            line = procs.quote_cmd(cmd)
        self.assertEqual(line, r'"C:\Program Files\ST\bin\arm-none-eabi-gcc.exe" "-DX=a b" -c C:\Users\Paweł\kod.c')
        self.assertEqual(procs.split_cmd(line, windows=True), cmd)
        with mock.patch.object(procs, "IS_WIN", False):
            self.assertEqual(procs.quote_cmd(["gcc", "a b"]), "gcc 'a b'")


class SanitizeName(unittest.TestCase):
    def test_safe_characters(self):
        self.assertEqual(procs.sanitize_name("a b/c:d.c"), "a_b_c_d.c")

    def test_dot_names_do_not_escape_the_directory(self):
        self.assertEqual(procs.sanitize_name(".."), "__")
        self.assertEqual(procs.sanitize_name("."), "_")
        self.assertEqual(procs.sanitize_name("../x.c"), ".._x.c")

    def test_long_names_stay_unique(self):
        a, b = "x" * 70 + "1", "x" * 70 + "2"
        self.assertNotEqual(procs.sanitize_name(a), procs.sanitize_name(b))
        self.assertLessEqual(len(procs.sanitize_name(a)), 60)

    def test_long_names_keep_their_extension(self):
        for ext in (".c", ".h", ".cpp"):
            name = "filtr_fir_q15_dolnoprzepustowy_zoptymalizowany_dla_cortex_m4" + ext
            safe = procs.sanitize_name(name)
            self.assertTrue(safe.endswith(ext), safe)
            self.assertLessEqual(len(safe), 60)
        self.assertEqual(procs.sanitize_name("a" * 100 + ".c", limit=120), "a" * 100 + ".c")

    def test_windows_device_names_become_files(self):
        # reserved names in every folder (Microsoft, "Naming Files, Paths, and Namespaces"); a trailing dot is dropped
        self.assertEqual(procs.sanitize_name("nul.c"), "_nul.c")
        self.assertEqual(procs.sanitize_name("CON.h"), "_CON.h")
        self.assertEqual(procs.sanitize_name("com1"), "_com1")
        self.assertEqual(procs.sanitize_name("console.c"), "console.c")
        self.assertEqual(procs.sanitize_name("x.c."), "x.c_")

    def test_names_that_meet_in_one_file_are_an_error(self):
        self.assertEqual(procs.sanitize_names(["a b.c", "x.h"]), {"a b.c": "a_b.c", "x.h": "x.h"})
        with self.assertRaisesRegex(RuntimeError, "tego samego pliku"):
            procs.sanitize_names(["a b.c", "a_b.c"])


class Run(unittest.TestCase):
    def test_missing_program(self):
        code, out, _ = procs.run(["definitely-not-a-real-program-xyz"])
        self.assertEqual(code, 127)
        self.assertIn("Nie znaleziono", out)

    def test_missing_working_folder_is_not_reported_as_a_missing_program(self):
        code, out, _ = procs.run([sys.executable, "--version"], cwd="/definitely/not/a/folder")
        self.assertEqual(code, 127)
        self.assertIn("Folder roboczy", out)
        self.assertNotIn("Nie znaleziono programu", out)

    @unittest.skipIf(sys.platform == "win32", "execute permission is a POSIX notion")
    def test_files_that_cannot_run_do_not_raise(self):
        with tempfile.TemporaryDirectory() as tmp:
            plain = Path(tmp) / "no-exec-bit"
            plain.write_text("#!/bin/sh\necho hi\n")
            plain.chmod(0o644)
            code, out, _ = procs.run([str(plain)])
            self.assertEqual(code, 126)
            self.assertIn("brak prawa do wykonania", out)
            garbage = Path(tmp) / "not-a-program"
            garbage.write_bytes(b"\x00\x01 no magic number any loader knows")
            garbage.chmod(0o755)
            code, out, _ = procs.run([str(garbage)])
            self.assertEqual(code, 126)
            self.assertIn("nie jest program dla tego systemu", out)

    def test_timeout(self):
        t0 = time.time()
        code, out, secs = procs.run([sys.executable, "-c", "import time; time.sleep(30)"], timeout=0.5)
        self.assertEqual(code, 124)
        self.assertIn("Przekroczono czas", out)
        self.assertEqual(secs, 0.5)
        self.assertLess(time.time() - t0, 10)

    @unittest.skipIf(sys.platform == "win32", "uses a shell script")
    def test_timeout_kills_the_children_too(self):
        # like the gcc driver waiting for cc1/lto1: killing only the driver would leave the child running
        with tempfile.TemporaryDirectory() as tmp:
            pid_file = Path(tmp) / "child.pid"
            script = Path(tmp) / "driver.sh"
            script.write_text(f'#!/bin/sh\nsleep 30 &\necho $! > "{pid_file}"\nwait\n')
            script.chmod(0o755)
            code, _, _ = procs.run([str(script)], timeout=1)
            self.assertEqual(code, 124)
            child = int(pid_file.read_text())
        deadline = time.time() + 5
        while time.time() < deadline and _alive(child):
            time.sleep(0.05)
        self.assertFalse(_alive(child), "the child of the timed-out process is still running")

    def test_windows_kills_the_process_tree(self):
        proc = mock.Mock(pid=4321)
        with mock.patch.object(procs, "IS_WIN", True), mock.patch.object(procs.subprocess, "run") as run:
            procs._kill_tree(proc)
        self.assertEqual(run.call_args[0][0], ["taskkill", "/T", "/F", "/PID", "4321"])
        proc.kill.assert_called_once()


class Stop(unittest.TestCase):
    """Cancel from the UI: ``stop`` is polled while the program runs."""

    @unittest.skipIf(sys.platform == "win32", "uses a shell script")
    def test_stop_kills_the_program_and_its_children(self):
        with tempfile.TemporaryDirectory() as tmp:
            pid_file = Path(tmp) / "child.pid"
            script = Path(tmp) / "slow.sh"
            script.write_text(f'#!/bin/sh\nsleep 30 &\necho $! > "{pid_file}"\nwait\n')
            script.chmod(0o755)
            flag = threading.Event()
            threading.Timer(0.5, flag.set).start()
            t0 = time.time()
            code, out, _ = procs.run([str(script)], timeout=60, stop=flag.is_set)
            self.assertEqual(code, procs.STOPPED)
            self.assertIn("Przerwano", out)
            self.assertLess(time.time() - t0, 5)
            child = int(pid_file.read_text())
        deadline = time.time() + 5
        while time.time() < deadline and _alive(child):
            time.sleep(0.05)
        self.assertFalse(_alive(child), "the child of the stopped program is still running")

    def test_stopped_before_the_start_runs_nothing(self):
        with tempfile.TemporaryDirectory() as tmp:
            mark = Path(tmp) / "ran"
            prog = f"open({str(mark)!r}, 'w').close()"
            code, out, secs = procs.run([sys.executable, "-c", prog], stop=lambda: True)
            self.assertEqual((code, secs), (procs.STOPPED, 0.0))
            self.assertIn("nie uruchomiono", out)
            self.assertFalse(mark.exists())

    def test_output_is_kept_while_polling(self):
        prog = "import sys, time\nfor i in range(3):\n    print(i, flush=True); time.sleep(0.3)\nprint('x' * 200000)"
        code, out, _ = procs.run([sys.executable, "-c", prog], stop=lambda: False)
        self.assertEqual(code, 0)
        self.assertEqual(out, "0\n1\n2\n" + "x" * 200000 + "\n")


class StopAll(unittest.TestCase):
    """Ctrl+C: compilers run in their own session, so the helper kills them itself and starts no new ones."""

    def tearDown(self):
        procs._STOPPING.clear()

    @unittest.skipIf(sys.platform == "win32", "uses a shell script")
    def test_kills_running_trees_and_refuses_new_ones(self):
        with tempfile.TemporaryDirectory() as tmp:
            pid_file = Path(tmp) / "child.pid"
            script = Path(tmp) / "driver.sh"
            script.write_text(f'#!/bin/sh\nsleep 30 &\necho $! > "{pid_file}"\nwait\n')
            script.chmod(0o755)
            got = []
            worker = threading.Thread(target=lambda: got.append(procs.run([str(script)], timeout=60)))
            t0 = time.time()
            worker.start()
            while not pid_file.exists() and time.time() - t0 < 10:
                time.sleep(0.02)
            time.sleep(0.1)
            procs.stop_all()
            worker.join(10)
            self.assertFalse(worker.is_alive())
            self.assertEqual(got[0][0], procs.STOPPED)
            self.assertLess(time.time() - t0, 10)
            child = int(pid_file.read_text())
        deadline = time.time() + 5
        while time.time() < deadline and _alive(child):
            time.sleep(0.05)
        self.assertFalse(_alive(child), "the compiler's child is still running")
        self.assertEqual(procs._LIVE, set())
        code, out, secs = procs.run([sys.executable, "-c", "print(1)"])
        self.assertEqual((code, secs), (procs.STOPPED, 0.0))
        self.assertIn("nie uruchomiono", out)

    def test_cli_stops_builds_on_ctrl_c_and_sigterm(self):
        from cortexlab import cli

        for exc in (KeyboardInterrupt, cli._terminate):
            srv = mock.Mock(server_address=("127.0.0.1", 1))
            if exc is KeyboardInterrupt:
                srv.serve_forever.side_effect = KeyboardInterrupt
            else:
                srv.serve_forever.side_effect = lambda f=exc: f(15, None)
            with (
                mock.patch.object(cli, "bind", return_value=srv),
                mock.patch.object(cli, "detect", return_value=[{"kind": "gcc", "banner": "gcc", "source": "x"}]),
                mock.patch.object(cli, "prune"),
                mock.patch.object(cli, "signal") as sig,
                mock.patch.object(cli, "POOL") as pool,
                mock.patch.object(cli.procs, "stop_all") as stop,
                mock.patch("builtins.print"),
            ):
                self.assertEqual(cli.main(["--no-browser", "--port", "1"]), 0)
            stop.assert_called_once()
            pool.shutdown.assert_called_once_with(wait=False, cancel_futures=True)
            srv.server_close.assert_called_once()
            sig.signal.assert_called_once()


def _alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    stat = Path(f"/proc/{pid}/stat")
    try:
        return stat.read_text().split(")")[-1].split()[0] != "Z"  # a zombie is not running any more
    except OSError:
        return True


if __name__ == "__main__":
    unittest.main()
