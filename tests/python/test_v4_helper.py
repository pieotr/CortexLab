"""4.0 review of the helper: unsafe compiler flags, cancelling, accuracy statistics, file reads and messages."""

import errno
import http.client
import json
import math
import os
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from cortexlab import accuracy, build, flags, jobs, paths, procs, server, toolchains

GCC = {"kind": "gcc"}
CLANG = {"kind": "clang"}


def _alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    try:  # a zombie (not yet reaped) counts as gone
        with open(f"/proc/{pid}/stat", encoding="ascii") as f:
            return f.read().split(") ")[1][0] != "Z"
    except OSError:
        return True


class UnsafeFlags(unittest.TestCase):
    """A configuration comes in exported project files: its flags must not run programs or write files elsewhere."""

    BAD = (
        "-wrapper /bin/sh,-c,touch\\ /tmp/x",
        "-fplugin=/tmp/x.so",
        "-fplugin-arg-x-y=1",
        "-fpass-plugin=/tmp/x.so",
        "-Xclang -load -Xclang /tmp/x.so",
        "-Xclang -plugin -Xclang x",
        "-specs=/tmp/evil.specs",
        "--specs evil.specs",
        "-B/tmp/bin",
        "-B /tmp/bin",
        "@/tmp/args.txt",
        "-o /home/u/.bashrc",
        "-save-temps",
        "-save-temps=cwd",
        "-MF /tmp/deps",
        "-fdump-tree-all=/tmp/dump",
        "-fprofile-generate=/tmp/p",
        "-fuse-ld=/tmp/ld",
        "--ld-path=/tmp/ld",
        "--config=/tmp/x.cfg",
        "-Wl,--plugin=/tmp/x.so",
        "-Wl,-Map=/home/u/.profile",
        "-Wl,--gc-sections,-o,/tmp/x",
        "-Wl,--error-handling-script=/tmp/x.sh",
        "-Wl,@/tmp/args",
        "-Xlinker -Map -Xlinker /tmp/m",
        "-Xlinker --plugin -Xlinker /tmp/x.so",
        "-Wa,-adhln=/tmp/listing",
        "-Wp,-MD,/tmp/deps",
        "-mllvm -info-output-file=/tmp/x",
    )
    GOOD = (
        "-funroll-loops -fno-tree-vectorize -DX=1 -DNAME=a -UY -Iinc -isystem sys -include cfg.h -ffast-math "
        "-mno-unaligned-access -mslow-flash-data -std=gnu11 -Wall -Wextra -Wno-unused --param max-unroll-times=4 "
        "-fdump-tree-optimized -fopt-info-vec-missed -fuse-linker-plugin -fno-use-linker-plugin -fuse-ld=lld "
        "-mllvm -unroll-count=8 -Wl,--gc-sections,--print-memory-usage -Xlinker --no-relax -g3 "
        "--specs=nano.specs -fstack-usage -flto-partition=one -ffp-contract=fast"
    )

    def test_flags_that_run_programs_or_write_files_are_refused(self):
        for line in self.BAD:
            with self.subTest(line=line), self.assertRaisesRegex(RuntimeError, "niedozwolona w CortexLab"):
                flags.opt_flags({"opt": "O2", "flags": line}, GCC)

    def test_the_message_names_the_flag(self):
        with self.assertRaisesRegex(RuntimeError, "Flaga „-wrapper /bin/sh,-c,x”"):
            flags.opt_flags({"opt": "O2", "flags": "-funroll-loops -wrapper /bin/sh,-c,x"}, GCC)

    def test_usual_flags_still_work(self):
        out = flags.opt_flags({"opt": "O2", "flags": self.GOOD}, GCC)
        self.assertEqual(out[1:], procs.split_cmd(self.GOOD))

    def test_unknown_optimisation_level_is_refused(self):
        for level in ("fplugin=/tmp/x.so", "wrapper", "O4", "", None, "O2 -fplugin=x"):
            with self.subTest(level=level), self.assertRaisesRegex(RuntimeError, "Nieznany poziom optymalizacji"):
                flags.opt_flags({"opt": level}, GCC)
        for level in ("O0", "O1", "O2", "O3", "Os", "Oz", "Og", "Ofast"):
            self.assertTrue(flags.opt_flags({"opt": level}, CLANG))

    def test_project_command_lines_lose_unsafe_flags(self):
        args = ["-DX", "-fplugin=x.so", "-B", "/tmp/b", "@f.rsp", "-Iinc", "--specs=nano.specs", "-specs=my.specs"]
        self.assertEqual(flags.filter_project_flags(args), ["-DX", "-Iinc", "--specs=nano.specs"])

    def test_project_link_flags_keep_the_safe_parts(self):
        args = ["-Wl,--gc-sections,-Map=fw.map,--cref", "-Wl,-Map,fw.map,--gc-sections", "-Wl,-Map=x.map", "-T", "a.ld"]
        self.assertEqual(flags.drop_unsafe_flags(args), ["-Wl,--gc-sections,--cref", "-Wl,--gc-sections", "-T", "a.ld"])


class StopRunningPrograms(unittest.TestCase):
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
        self.assertFalse(_alive(child))

    def test_stopped_before_the_start_runs_nothing(self):
        code, out, _ = procs.run([sys.executable, "-c", "print(1)"], stop=lambda: True)
        self.assertEqual(code, procs.STOPPED)
        self.assertNotIn("1\n", out)

    def test_output_is_kept_while_polling(self):
        prog = "import sys, time\nfor i in range(3):\n    print(i, flush=True); time.sleep(0.3)\nprint('x' * 200000)"
        code, out, _ = procs.run([sys.executable, "-c", prog], stop=lambda: False)
        self.assertEqual(code, 0)
        self.assertTrue(out.startswith("0\n1\n2\n"))
        self.assertEqual(out.count("x"), 200000)


class AccuracyRobustness(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.object(paths, "WORK_DIR", Path(self.tmp.name))
        patcher.start()
        self.addCleanup(patcher.stop)

    @staticmethod
    def part(lo: int, errs: list[float]) -> dict:
        n = len(errs)
        mean = sum(errs) / n
        row = [n, 0, mean, sum((e - mean) ** 2 for e in errs), min(errs), lo + errs.index(min(errs))]
        row += [max(errs), lo + errs.index(max(errs)), sum(map(abs, errs)), sum(e * e for e in errs), float(n)]
        return {"from": lo, "to": lo + n, "impls": [{"el": [row], "hist": []}]}

    def test_merge_does_not_depend_on_the_order_chunks_finish(self):
        """Equal extremes in several chunks: the first iteration is reported, whichever chunk ended first."""
        errs = [(i % 5) - 2 for i in range(300)]
        parts = [self.part(lo, errs[lo : lo + 100]) for lo in (0, 100, 200)]
        for order in (parts, parts[::-1], [parts[1], parts[2], parts[0]]):
            s = accuracy._merge_parts(order, 1, 1)[0][0]
            self.assertEqual((s["imax"], s["imin"]), (4, 0))

    def test_values_outside_double_never_reach_the_browser_as_nan(self):
        """Huge errors (garbage output): sums overflow; the answer stays valid JSON and is not "bez błędu"."""
        big = accuracy._acc([2, 0, 1e300, 1e400, -1e300, 0, 1e300, 1, 2e300, None, 1.0])
        s = accuracy.finish(accuracy.merge(None, big))
        json.dumps(s, allow_nan=False)
        self.assertFalse(s["exact"])
        self.assertIsNone(s["rms"])
        self.assertIsNone(s["std"])
        self.assertIsNone(s["snr"])
        self.assertEqual(s["maxabs"], 1e300)

    def test_tiny_errors_are_not_exact(self):
        """se2 below the double range reads as 0, but the errors are not zero."""
        s = accuracy.finish(accuracy._acc([1, 0, 1e-200, 0.0, 1e-200, 0, 1e-200, 0, 1e-200, 1e-400, 1.0]))
        self.assertFalse(s["exact"])

    def test_snr_of_extreme_ratios(self):
        s = accuracy.finish(accuracy._acc([1, 0, 1e-160, 0.0, 1e-160, 0, 1e-160, 0, 1e-160, 1e-320, 1e300]))
        self.assertTrue(math.isfinite(s["snr"]))

    def test_histogram_range_stays_finite(self):
        stats = [accuracy._acc([2, 0, 0.0, 0.0, -1.7e308, 0, 1.7e308, 1, 1.0, 1.0, 1.0])]
        lo, hi = accuracy._span(stats, {"lsb": None})
        self.assertTrue(math.isfinite(lo) and math.isfinite(hi) and hi > lo)
        same = [accuracy._acc([2, 0, 1.0, 0.0, 1.0, 0, 1.0, 1, 2.0, 2.0, 1.0])]
        for lsb in (0, -1, "x", None, 2**-15):
            lo, hi = accuracy._span(same, {"lsb": lsb})
            self.assertTrue(hi > lo, lsb)

    def test_description_names_data_files_relative_to_the_session_folder(self):
        """A C program on Windows opens paths in the ANSI code page: %TEMP% of "Paweł" would not open."""
        folder = Path(self.tmp.name) / "Paweł łódź"
        folder.mkdir()
        impls = [{"file": "f1_0.bin", "group": 0, "row": 4, "fmt": [6, 30]}]
        desc = accuracy._desc(folder, 1, 0, 10, ["in_0.bin"], impls, [])
        text = desc.read_text(encoding="utf-8")
        self.assertNotIn(str(folder), text)
        self.assertEqual(text.splitlines()[2], "in_0.bin")
        self.assertEqual(text.splitlines()[4], "f1_0.bin")

    def test_a_new_file_written_twice_at_once_keeps_both_chunks(self):
        """Two chunks of a new file arriving together: the second must not truncate the first."""
        with mock.patch.object(Path, "exists", return_value=False):
            accuracy.put_blob("abcdef01", "in_0.bin", 4, b"BBBB")
            accuracy.put_blob("abcdef01", "in_0.bin", 0, b"AAAA")
        self.assertEqual((accuracy.session_dir("abcdef01") / "in_0.bin").read_bytes(), b"AAAABBBB")

    @unittest.skipIf(sys.platform == "win32", "uses a shell script")
    def test_cancel_stops_a_running_reference_chunk(self):
        folder = Path(self.tmp.name)
        exe = folder / "wzorzec"
        exe.write_text("#!/bin/sh\nsleep 30\n")
        exe.chmod(0o755)
        job = jobs.Job("acc")
        threading.Timer(0.4, lambda: setattr(job, "cancel", True)).start()
        t0 = time.time()
        impls = [{"file": "f1_0.bin", "group": 0, "row": 4, "fmt": [6, 30]}]
        with self.assertRaisesRegex(RuntimeError, "Przerwano"):
            accuracy._chunk(exe, folder, 1, 0, 10, ["in_0.bin"], impls, [], job)
        self.assertLess(time.time() - t0, 5)


class FragmentBuilds(unittest.TestCase):
    def run_fragment(self, req: dict, job=None, build_bench=None):
        job = job or jobs.Job("fragment")
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        fake = build_bench or (lambda tc, cfg, sources, out_dir, include_dirs=(): {"ok": False, "log": ""})
        with (
            mock.patch.object(build, "get_toolchain", return_value={"kind": "gcc", "banner": "gcc", "source": "x"}),
            mock.patch.object(build, "build_bench", side_effect=fake),
            mock.patch.object(build, "WORK_DIR", Path(tmp.name)),
        ):
            return build.fragment_build(job, req)

    def test_variant_ids_that_meet_in_one_folder_are_an_error(self):
        req = {"variants": [{"id": "a b", "files": {}}, {"id": "a_b", "files": {}}], "configs": [{"id": "c"}]}
        with self.assertRaisesRegex(RuntimeError, "Identyfikatory wariantów"):
            self.run_fragment(req)
        req = {"variants": [{"id": "A", "files": {}}], "configs": [{"id": "O2/x"}, {"id": "O2:x"}]}
        with self.assertRaisesRegex(RuntimeError, "Identyfikatory konfiguracji"):
            self.run_fragment(req)

    def test_cancel_skips_builds_that_have_not_started(self):
        job = jobs.Job("fragment")
        started = []

        def slow(tc, cfg, sources, out_dir, include_dirs=()):
            started.append(cfg["id"])
            job.cancel = True
            return {"ok": False, "log": ""}

        configs = [{"id": f"c{i}"} for i in range(40)]
        with self.assertRaisesRegex(RuntimeError, "Przerwano"):
            self.run_fragment({"variants": [{"id": "A", "files": {}}], "configs": configs}, job, slow)
        self.assertLess(len(started), 40)


class ServerRobustness(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = server.bind(18865)
        cls.port = cls.srv.server_address[1]
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def post(self, path: str, body: bytes) -> tuple[int, dict]:
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        headers = {"X-CortexLab": "1", "Content-Type": "application/json"}
        conn.request("POST", path, body=body, headers=headers)
        resp = conn.getresponse()
        data = resp.read()
        conn.close()
        return resp.status, json.loads(data)

    def get(self, path: str) -> int:
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        conn.request("GET", path)
        status = conn.getresponse().status
        conn.close()
        return status

    @unittest.skipUnless(hasattr(os, "mkfifo"), "needs a FIFO")
    def test_reading_a_fifo_or_device_does_not_hang(self):
        with tempfile.TemporaryDirectory() as tmp:
            fifo = Path(tmp) / "pipe.c"
            os.mkfifo(fifo)
            for path in (str(fifo), "/dev/zero"):
                status, j = self.post("/api/fs/read", json.dumps({"path": path}).encode())
                self.assertEqual(status, 400)
                self.assertIn("nie jest zwykłym plikiem", j["error"])

    def test_read_keeps_text_like_before(self):
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp) / "a.c"
            f.write_bytes(b"int a;\r\nint b;\rint c;\n\xff")
            self.assertEqual(server.read_file({"path": str(f)})["text"], "int a;\nint b;\nint c;\n�")
            f.write_bytes(b"x" * (server.MAX_READ_BYTES + 1))
            with self.assertRaisesRegex(RuntimeError, "za duży"):
                server.read_file({"path": str(f)})

    def test_probe_of_a_missing_source_is_not_an_error(self):
        """The ELF view tries source paths from DWARF: a missing file answers text None, not a failed request."""
        with tempfile.TemporaryDirectory() as tmp:
            missing = str(Path(tmp) / "nie_ma.c")
            self.assertEqual(server.read_file({"path": missing, "probe": True})["text"], None)
            self.assertIsNone(server.read_file({"path": tmp, "probe": True})["text"])  # a folder
            with self.assertRaisesRegex(RuntimeError, "Nie ma pliku"):
                server.read_file({"path": missing})
            status, j = self.post("/api/fs/read", json.dumps({"path": missing, "probe": True}).encode())
            self.assertEqual(status, 200)
            self.assertIsNone(j["text"])

    def test_listing_a_missing_folder_says_so_in_polish(self):
        status, j = self.post("/api/fs/list", json.dumps({"path": "/nie/ma/takiego/folderu"}).encode())
        self.assertEqual(status, 400)
        self.assertIn("nie istnieje", j["error"])

    @unittest.skipIf(sys.platform == "win32" or os.geteuid() == 0, "permissions")
    def test_unreadable_entries_do_not_break_the_listing(self):
        with tempfile.TemporaryDirectory() as tmp:
            locked = Path(tmp) / "locked"
            (locked / "sub").mkdir(parents=True)
            locked.chmod(0o600)  # readable, but entries cannot be examined
            try:
                res = server.list_dir({"path": str(locked)})
                self.assertEqual(res["files"] + res["dirs"], ["sub"])
                locked.chmod(0o000)
                with self.assertRaisesRegex(RuntimeError, "Brak uprawnień"):
                    server.list_dir({"path": str(locked)})
            finally:
                locked.chmod(0o700)

    def test_bad_names_in_static_paths_are_404(self):
        for path in ("/runtime/%00", "/%00.html", "/runtime/..%2f..%2fetc%2fpasswd", "/js/%2e%2e/%2e%2e/README.md"):
            self.assertEqual(self.get(path), 404, path)

    def test_bad_json_and_offset_are_explained(self):
        status, j = self.post("/api/fs/list", b"{nie json")
        self.assertEqual(status, 400)
        self.assertIn("poprawnym JSON", j["error"])
        status, j = self.post("/api/acc/blob?sid=abcdef12&name=in_0.bin&offset=dwa", b"abcd")
        self.assertEqual(status, 400)
        self.assertIn("offset", j["error"])

    def test_nan_in_an_answer_becomes_null(self):
        self.assertEqual(
            server.json_safe({"a": [math.nan, 1.5, -math.inf], "b": (math.inf,)}), {"a": [None, 1.5, None], "b": [None]}
        )


class Messages(unittest.TestCase):
    def test_file_system_errors_say_what_to_do(self):
        full = OSError(errno.ENOSPC, "No space left on device", "/tmp/x.o")
        self.assertIn("Brak miejsca na dysku", jobs.error_text(full))
        self.assertIn("CORTEXLAB_WORK", jobs.error_text(full))
        self.assertIn("Brak uprawnień", jobs.error_text(PermissionError(errno.EACCES, "Permission denied", "/x")))
        self.assertIn("tylko do odczytu", jobs.error_text(OSError(errno.EROFS, "Read-only file system", "/x")))
        self.assertEqual(jobs.error_text(RuntimeError("tekst")), "tekst")

    def test_a_failed_job_reports_the_polish_message(self):
        def fail(job):
            raise OSError(errno.ENOSPC, "No space left on device", "/tmp/x")

        job = jobs.start("test", fail)
        deadline = time.time() + 5
        while job.state == "running" and time.time() < deadline:
            time.sleep(0.01)
        self.assertEqual(job.state, "error")
        self.assertIn("Brak miejsca na dysku", job.error)


class FileNames(unittest.TestCase):
    def test_windows_device_names_become_files(self):
        self.assertEqual(procs.sanitize_name("nul.c"), "_nul.c")
        self.assertEqual(procs.sanitize_name("CON.h"), "_CON.h")
        self.assertEqual(procs.sanitize_name("com1"), "_com1")
        self.assertEqual(procs.sanitize_name("console.c"), "console.c")
        self.assertEqual(procs.sanitize_name("x.c."), "x.c_")


class CommandLines(unittest.TestCase):
    def test_windows_commands_use_cmd_quoting(self):
        cmd = [r"C:\Program Files\ST\bin\arm-none-eabi-gcc.exe", "-DX=a b", "-c", r"C:\Users\Paweł\kod.c"]
        with mock.patch.object(procs, "IS_WIN", True):
            line = procs.quote_cmd(cmd)
        self.assertEqual(line, r'"C:\Program Files\ST\bin\arm-none-eabi-gcc.exe" "-DX=a b" -c C:\Users\Paweł\kod.c')
        self.assertEqual(procs.split_cmd(line, windows=True), cmd)
        with mock.patch.object(procs, "IS_WIN", False):
            self.assertEqual(procs.quote_cmd(["gcc", "a b"]), "gcc 'a b'")


class Toolchains(unittest.TestCase):
    @unittest.skipIf(sys.platform == "win32", "POSIX install folders")
    def test_cubeclt_on_macos_is_searched(self):
        with mock.patch.object(toolchains, "IS_WIN", False):
            roots = toolchains._search_roots()
        self.assertIn(("/opt/ST", "STM32CubeCLT*/GNU-tools-for-STM32/bin/arm-none-eabi-gcc", "STM32CubeCLT"), roots)


class LongRunsAndSettings(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.object(paths, "WORK_DIR", Path(self.tmp.name))
        patcher.start()
        self.addCleanup(patcher.stop)
        saved = dict(jobs.JOBS)
        jobs.JOBS.clear()
        self.addCleanup(lambda: (jobs.JOBS.clear(), jobs.JOBS.update(saved)))

    def test_prune_keeps_the_session_folder_of_a_running_accuracy_job(self):
        """The reference may run for hours without writing to the session folder."""
        folder = Path(self.tmp.name) / "jobs" / "acc_abcdef12"
        folder.mkdir(parents=True)
        (folder / "in_0.bin").write_bytes(b"x")
        old = time.time() - 2 * jobs._KEEP_SECONDS
        for p in (folder / "in_0.bin", folder):
            os.utime(p, (old, old))
        job = jobs.Job("acc")
        job.folder = folder.name
        jobs.JOBS[job.id] = job
        jobs.prune()
        self.assertTrue(folder.exists())
        job.state = "done"
        job.t1 = time.time()
        jobs.prune()
        self.assertFalse(folder.exists())

    def test_progress_from_many_threads_is_not_lost(self):
        job = jobs.Job("x")
        threads = [threading.Thread(target=lambda: [job.advance() for _ in range(2000)]) for _ in range(8)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(job.done, 16000)

    def test_settings_that_cannot_be_saved_are_reported(self):
        from cortexlab import settings

        target = Path(self.tmp.name) / "no_such_folder" / "cortexlab_config.json"
        with (
            mock.patch.object(settings, "CONFIG_FILE", target),
            self.assertRaisesRegex(RuntimeError, "Nie mogę zapisać"),
            settings.edit() as cfg,
        ):
            cfg["default_toolchain"] = "gcc:x"

    def test_port_outside_the_range_is_explained(self):
        for port in (0, 70000, 65530):
            with self.assertRaisesRegex(OSError, "Niepoprawny port"):
                server.bind(port)


class StartAndProjects(unittest.TestCase):
    def test_old_python_gets_a_polish_message(self):
        import subprocess

        prog = "import sys, runpy; sys.version_info = (3, 9, 18); runpy.run_module('cortexlab', run_name='__main__')"
        root = Path(__file__).resolve().parents[2]
        res = subprocess.run([sys.executable, "-c", prog], cwd=root, capture_output=True, text=True, timeout=60)
        self.assertEqual(res.returncode, 1)
        self.assertIn("wymaga Pythona 3.10", res.stderr)

    def test_work_folder_that_cannot_be_made(self):
        from cortexlab import cli

        with (
            mock.patch.object(cli, "WORK_DIR", Path("/proc/nie/wolno")),
            mock.patch("builtins.print") as out,
        ):
            self.assertEqual(cli.main(["--no-browser"]), 1)
        self.assertIn("CORTEXLAB_WORK", out.call_args[0][0])

    def test_damaged_compile_commands_is_explained(self):
        from cortexlab import projects

        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "CMakeLists.txt").write_text("")
            (Path(tmp) / "build").mkdir()
            for text in ("{nie json", '{"a": 1}', "[1, 2]", ""):
                (Path(tmp) / "build" / "compile_commands.json").write_text(text)
                with self.subTest(text=text), self.assertRaisesRegex(RuntimeError, "uszkodzony albo niepełny"):
                    projects.scan_project(tmp)


class ArmChecksum(unittest.TestCase):
    """The official Arm archive (fallback when xPack fails) is checked against the published SHA-256."""

    def setUp(self):
        from cortexlab import provision, settings

        self.provision = provision
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name) / "toolchains"
        for patcher in (
            mock.patch.object(provision, "TOOLCHAIN_DIR", self.dir),
            mock.patch.object(settings, "CONFIG_FILE", Path(self.tmp.name) / "cfg.json"),
            mock.patch.object(provision, "_candidates", return_value=[("arm-14.2.rel1", "https://x/a.tar.xz", None)]),
            mock.patch.object(provision, "_fetch", return_value="ab" * 32),
            mock.patch.object(provision, "safe_extract", side_effect=RuntimeError("rozpakowano")),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def download(self, published):
        job = jobs.Job("download")
        with (
            mock.patch.object(self.provision, "_published_sha256", return_value=published),
            self.assertRaises(RuntimeError) as err,
        ):
            self.provision.download_toolchain(job, {})
        return str(err.exception), job.log

    def test_wrong_published_hash_stops_the_install(self):
        msg, _ = self.download("cd" * 32)
        self.assertIn("niezgodna suma SHA-256", msg)
        self.assertNotIn("rozpakowano", msg)

    def test_matching_hash_goes_on(self):
        msg, log = self.download("ab" * 32)
        self.assertIn("rozpakowano", msg)
        self.assertIn("Suma SHA-256 zgodna.", log)

    def test_missing_hash_is_logged(self):
        msg, log = self.download(None)
        self.assertIn("rozpakowano", msg)
        self.assertTrue(any("sha256asc" in line for line in log))

    def test_published_file_format(self):
        body = ("ab" * 32 + "  arm-gnu-toolchain-14.2.rel1-x86_64-arm-none-eabi.tar.xz\n").encode()
        resp = mock.MagicMock()
        resp.__enter__.return_value.read.return_value = body
        with mock.patch("urllib.request.urlopen", return_value=resp):
            self.assertEqual(self.provision._published_sha256("https://x/a.tar.xz"), "ab" * 32)
        with mock.patch("urllib.request.urlopen", side_effect=OSError("offline")):
            self.assertIsNone(self.provision._published_sha256("https://x/a.tar.xz"))


@unittest.skipUnless(accuracy.host_cc(), "no C compiler for this computer")
class ClangRuntimeSqrt(unittest.TestCase):
    """sqrt(double) of the clang runtime (runtime/clang/cl_libc_min.c), compiled for this computer."""

    def test_doubles_outside_the_float_range(self):
        import subprocess

        src = (paths.CLANG_RUNTIME_DIR / "cl_libc_min.c").read_text(encoding="utf-8")
        part = src[src.index("float sqrtf(float x)") : src.index("float fabsf(")]
        values = [5e-324, 1e-320, 1e-50, 1.1e-38, 1.2e-38, 0.5, 2.0, 3.0e38, 3.4e38, 3.5e38, 1e39, 1e300, 1.7e308]
        prog = (
            "#include <stdint.h>\n#include <stdio.h>\n#include <math.h>\n"
            "#define sqrtf cl_sqrtf\n#define sqrt cl_sqrt\n" + part + "#undef sqrt\n"
            "int main(void) { static const double v[] = {" + ", ".join(map(repr, values)) + ", INFINITY, 0.0, -0.0};\n"
            '  for (unsigned i = 0; i < sizeof v / sizeof v[0]; i++) printf("%a %a\\n", cl_sqrt(v[i]), sqrt(v[i]));\n'
            '  printf("%d %d\\n", isnan(cl_sqrt(-1.0)), isnan(cl_sqrt(NAN)));\n  return 0; }\n'
        )
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "t.c").write_text(prog, encoding="utf-8")
            exe = Path(tmp) / "t"
            res = subprocess.run(
                [accuracy.host_cc(), "-O1", "t.c", "-o", exe.name, "-lm"], cwd=tmp, capture_output=True
            )
            self.assertEqual(res.returncode, 0, res.stderr)
            out = subprocess.run([str(exe)], capture_output=True, text=True, check=True).stdout.split("\n")
        for x, line in zip([*values, math.inf, 0.0, -0.0], out, strict=False):
            got, want = (float.fromhex(t) for t in line.split())
            with self.subTest(x=x):
                self.assertTrue(got == want or abs(got - want) <= 2e-16 * want, f"{got} != {want}")
        self.assertEqual(out[len(values) + 3], "1 1")


class ResponseFiles(unittest.TestCase):
    """CMake + Ninja on Windows keeps include folders in includes_C.rsp: they must survive the @file filter."""

    def project(self, tmp: Path, rsp: str | None) -> dict:
        from cortexlab import projects

        build_dir = tmp / "build"
        (build_dir / "CMakeFiles" / "app.dir").mkdir(parents=True)
        (tmp / "CMakeLists.txt").write_text("")
        (tmp / "main.c").write_text("int main(void) { return 0; }\n")
        if rsp is not None:
            (build_dir / "CMakeFiles" / "app.dir" / "includes_C.rsp").write_text(rsp)
        cmd = (
            "arm-none-eabi-gcc -DUSE_HAL @CMakeFiles/app.dir/includes_C.rsp -mcpu=cortex-m4 -O2 "
            f"-o CMakeFiles/app.dir/main.c.obj -c {tmp / 'main.c'}"
        )
        entries = [{"directory": str(build_dir), "command": cmd, "file": str(tmp / "main.c")}]
        (build_dir / "compile_commands.json").write_text(json.dumps(entries))
        return projects.scan_project(str(tmp))

    def test_includes_from_the_response_file_are_kept(self):
        with tempfile.TemporaryDirectory() as t:
            info = self.project(Path(t), '-IC:/proj/Core/Inc "-IC:/Program Files/x" -fplugin=evil.so')
            args = flags.filter_project_flags(info["sources"][0]["args"])
        self.assertEqual(args, ["-DUSE_HAL", "-IC:/proj/Core/Inc", "-IC:/Program Files/x"])

    def test_missing_response_file_is_a_warning(self):
        with tempfile.TemporaryDirectory() as t:
            info = self.project(Path(t), None)
            args = flags.filter_project_flags(info["sources"][0]["args"])
        self.assertEqual(args, ["-DUSE_HAL"])
        self.assertTrue(any("includes_C.rsp" in w and "cmake --build" in w for w in info["warnings"]), info)


class DemoBuild(unittest.TestCase):
    """Two regenerations of ui/js/demo_data.js give the same bytes."""

    @classmethod
    def setUpClass(cls):
        import importlib.util

        spec = importlib.util.spec_from_file_location(
            "build_demo", Path(__file__).resolve().parents[2] / "tools" / "build_demo.py"
        )
        cls.mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.mod)

    def test_gzip_has_no_time_stamp(self):
        import base64

        packed = base64.b64decode(self.mod.pack(b"\x7fELF" * 100))
        self.assertEqual(packed[4:8], b"\0\0\0\0")
        self.assertEqual(self.mod.pack(b"abc"), self.mod.pack(b"abc"))

    def test_job_folder_is_named_after_the_example(self):
        self.assertEqual(self.mod.demo_job("fir q15").id, "demo_fir_q15")
        self.assertEqual(self.mod.demo_job("fir q15").id, self.mod.demo_job("fir q15").id)


class Standalone(unittest.TestCase):
    """The one-file version carries the emulation worker: its text and every emulator script it imports."""

    def test_worker_and_its_imports_are_in_the_page(self):
        import importlib.util
        import re

        spec = importlib.util.spec_from_file_location(
            "build_standalone", Path(__file__).resolve().parents[2] / "tools" / "build_standalone.py"
        )
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        with tempfile.TemporaryDirectory() as tmp:
            html = mod.build(Path(tmp) / "cortexlab.html").read_text(encoding="utf-8")
        m = re.search(
            r'<script type="text/plain" id="cl-trace-worker" data-imports="([^"]+)">(.*?)</script>', html, re.S
        )
        self.assertIsNotNone(m)
        imports = m.group(1).split(",")
        self.assertIn("emu/machine.js", imports)
        self.assertNotIn("importScripts(", m.group(2))
        self.assertIn("runMsg", m.group(2))
        for name in imports:
            self.assertEqual(html.count(f'<script data-cl-src="{name}">'), 1, name)
        self.assertNotIn('src="js/', html)
        self.assertEqual(html.count("</body>"), 1)


def _arm_clang() -> str | None:
    import shutil
    import subprocess

    clang = shutil.which("clang")
    if not clang or not shutil.which("llvm-objdump"):
        return None
    res = subprocess.run(
        [clang, "--target=arm-none-eabi", "-mcpu=cortex-m4", "-x", "c", "-c", "-", "-o", os.devnull],
        input=b"int x;",
        capture_output=True,
    )
    return clang if res.returncode == 0 else None


class ClangMemBuiltins(unittest.TestCase):
    """clang builds without a C library: -ffreestanding (loops stay loops), but memcpy(&v, p, 4) stays one LDR.

    Before: -ffreestanding means -fno-builtin, so read_q15x2 of CMSIS-DSP called the byte-copying runtime memcpy
    (cm_q15 CMSIS on M4F -O2: 32685 cycles, plain C 2723). Hosted mode instead turned the delay-line shift of the
    qfloat example into a memmove call (7667 -> 44254 cycles).
    """

    SRC = (
        "#include <stdint.h>\n#include <string.h>\n"
        "int32_t rd(const int16_t *p) { int32_t v; memcpy(&v, p, 4); return v; }\n"
        "void wr(int16_t *p, int32_t v) { memcpy(p, &v, 4); }\n"
        "void clr(int32_t *p) { memset(p, 0, 12); }\n"
        "void shift(float *d, float x) { for (int k = 7; k > 0; k--) d[k] = d[k - 1]; d[0] = x; }\n"
    )

    def test_flags(self):
        from cortexlab import cmsis

        tc = {"kind": "clang", "path": "/opt/llvm/bin/clang", "version": "21.1.0"}
        cfg = {"core": "m4", "opt": "O2"}
        for f in (cmsis.lib_flags(tc, cfg), build._common_flags(tc, cfg)):
            self.assertIn("-ffreestanding", f)
            self.assertIn(str(paths.CLANG_RUNTIME_DIR / "include"), f)
        self.assertNotIn("-ffreestanding", cmsis.lib_flags({"kind": "gcc", "path": "gcc"}, cfg))

    def test_cmsis_cache_follows_the_clang_headers(self):
        from cortexlab import cmsis

        saved = list(cmsis._sources_hash)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                inc = Path(tmp) / "include"
                inc.mkdir()
                hashes = []
                for text in ("#define memcpy(d, s, n) memcpy(d, s, n)\n", "#define memcpy __builtin_memcpy\n"):
                    (inc / "string.h").write_text(text, encoding="utf-8")
                    cmsis._sources_hash.clear()
                    with mock.patch.object(cmsis, "CLANG_RUNTIME_DIR", Path(tmp)):
                        hashes.append(cmsis.sources_hash())
                self.assertNotEqual(hashes[0], hashes[1])
        finally:
            cmsis._sources_hash[:] = saved

    def test_no_library_calls_in_the_code(self):
        import subprocess

        from cortexlab import cmsis

        clang = _arm_clang()
        if not clang:
            self.skipTest("brak clang z celem ARM albo llvm-objdump")
        tc = {"kind": "clang", "path": clang, "version": ""}
        for core in ("m4", "m7", "m0"):
            for flags_of in (cmsis.lib_flags, build._common_flags):
                with self.subTest(core=core, flags=flags_of.__name__), tempfile.TemporaryDirectory() as tmp:
                    src, obj = Path(tmp) / "t.c", Path(tmp) / "t.o"
                    src.write_text(self.SRC, encoding="utf-8")
                    cmd = [clang, *flags_of(tc, {"core": core, "opt": "O2"}), "-c", str(src), "-o", str(obj)]
                    res = subprocess.run(cmd, capture_output=True, text=True)
                    self.assertEqual(res.returncode, 0, res.stderr)
                    dis = subprocess.run(["llvm-objdump", "-dr", str(obj)], capture_output=True, text=True).stdout
                    self.assertNotRegex(dis, r"R_ARM_\w+\s+(__aeabi_)?mem(cpy|set|move|clr)")


class CalibReanalyze(unittest.TestCase):
    """tests/calib/board.py --reanalyze of a JSON without the raw block: a Polish message, not KeyError 'raw'."""

    def test_report_without_raw_block(self):
        import contextlib
        import importlib.util
        import io

        root = Path(__file__).resolve().parents[2]
        spec = importlib.util.spec_from_file_location("calib_board_v4", root / "tests" / "calib" / "board.py")
        board = importlib.util.module_from_spec(spec)
        sys.modules["calib_board_v4"] = board
        try:
            spec.loader.exec_module(board)
            with tempfile.TemporaryDirectory() as tmp:
                for doc in ({"summary": {"differ": 0}}, {"raw": {"names": ""}}, []):
                    report = Path(tmp) / "calib_x.json"
                    report.write_text(json.dumps(doc), encoding="utf-8")
                    out = io.StringIO()
                    with contextlib.redirect_stdout(out):
                        rc = board.main(["--reanalyze", str(report), "--out", tmp])
                    self.assertEqual(rc, 2)
                    self.assertIn("brak surowego bloku pomiaru", out.getvalue())
        finally:
            sys.modules.pop("calib_board_v4", None)


if __name__ == "__main__":
    unittest.main()
