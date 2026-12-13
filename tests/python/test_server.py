import http.client
import json
import math
import os
import socket
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from cortexlab import server, settings


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = server.bind(18765)
        cls.port = cls.srv.server_address[1]
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def request(self, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)
        conn.request(method, path, body=json.dumps(body) if body is not None else None, headers=headers or {})
        resp = conn.getresponse()
        data = resp.read()
        conn.close()
        return resp.status, data

    def test_status(self):
        status, data = self.request("GET", "/api/status")
        self.assertEqual(status, 200)
        self.assertIn("toolchains", json.loads(data))

    def test_static_ui(self):
        self.assertEqual(self.request("GET", "/")[0], 200)

    def test_path_traversal(self):
        self.assertEqual(self.request("GET", "/../cortexlab/server.py")[0], 404)
        self.assertEqual(self.request("GET", "/%2e%2e/cortexlab/server.py")[0], 404)
        self.assertEqual(self.request("GET", "/runtime/../cortexlab/server.py")[0], 404)

    def test_foreign_host_is_rejected(self):
        self.assertEqual(self.request("GET", "/", headers={"Host": "evil.example"})[0], 403)

    def test_post_needs_cortexlab_header(self):
        self.assertEqual(self.request("POST", "/api/fs/list", {})[0], 403)

    def test_post_from_other_origin_is_rejected(self):
        headers = {"X-CortexLab": "1", "Origin": "http://evil.example"}
        self.assertEqual(self.request("POST", "/api/fs/list", {}, headers)[0], 403)

    def test_post_with_foreign_host_is_rejected(self):
        """DNS rebinding: the Host check applies to POST as well, not only to GET."""
        headers = {"X-CortexLab": "1", "Host": "evil.example"}
        self.assertEqual(self.request("POST", "/api/fs/list", {}, headers)[0], 403)
        self.assertEqual(self.request("GET", "/api/status", headers={"Host": "evil.example"})[0], 403)

    def test_post_from_another_local_page_is_rejected(self):
        """Other port (another local web server), an opaque origin ("null") or another host on our port: refused."""
        other = self.port + 1 if self.port < 65535 else self.port - 1
        origins = (f"http://127.0.0.1:{other}", f"http://localhost:{other}", "null", "file://")
        for origin in (*origins, f"http://evil.example:{self.port}"):
            headers = {"X-CortexLab": "1", "Origin": origin}
            with self.subTest(origin=origin):
                self.assertEqual(self.request("POST", "/api/fs/list", {}, headers)[0], 403)

    def test_post_from_ui(self):
        headers = {"X-CortexLab": "1", "Origin": f"http://127.0.0.1:{self.port}"}
        status, data = self.request("POST", "/api/fs/list", {}, headers)
        self.assertEqual(status, 200)
        self.assertIn("dirs", json.loads(data))

    def raw(self, head: bytes, body: bytes = b"") -> str:
        """Status line of a hand-written request (the response must come at once, not after a timeout)."""
        with socket.create_connection(("127.0.0.1", self.port), timeout=5) as sock:
            sock.sendall(head + b"\r\n" + body)
            return sock.recv(4096).split(b"\r\n")[0].decode()

    def post_head(self, extra: bytes) -> bytes:
        return b"POST /api/fs/list HTTP/1.1\r\nHost: 127.0.0.1\r\nX-CortexLab: 1\r\n" + extra

    def test_acc_blob_is_guarded(self):
        """Raw accuracy data: the same header check as JSON calls; a bad file name writes nothing."""
        url = b"POST /api/acc/blob?sid=abcdef12&name=%s&offset=0 HTTP/1.1\r\nHost: 127.0.0.1\r\n"
        self.assertIn(" 403 ", self.raw(url % b"in_0.bin" + b"Content-Length: 4\r\n", b"abcd"))
        bad = url % b"..%2fx.bin" + b"X-CortexLab: 1\r\nContent-Length: 4\r\n"
        self.assertIn(" 400 ", self.raw(bad, b"abcd"))

    def test_bad_content_length(self):
        self.assertIn(" 400 ", self.raw(self.post_head(b"Content-Length: -1\r\n"), b"{}"))
        self.assertIn(" 400 ", self.raw(self.post_head(b"Content-Length: dwa\r\n"), b"{}"))
        self.assertIn(" 413 ", self.raw(self.post_head(b"Content-Length: 999999999999\r\n"), b"{}"))

    def test_origin_with_invalid_port_is_rejected(self):
        head = self.post_head(b"Origin: http://localhost:99999\r\nContent-Length: 2\r\n")
        self.assertIn(" 403 ", self.raw(head, b"{}"))

    def test_body_must_be_an_object(self):
        status, data = self.request("POST", "/api/fs/list", [], {"X-CortexLab": "1"})
        self.assertEqual(status, 400)
        self.assertIn("obiektem JSON", json.loads(data)["error"])

    def post(self, path: str, body: bytes) -> tuple[int, dict]:
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        conn.request("POST", path, body=body, headers={"X-CortexLab": "1", "Content-Type": "application/json"})
        resp = conn.getresponse()
        data = resp.read()
        conn.close()
        return resp.status, json.loads(data)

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
            self.assertEqual(server.read_file({"path": str(f)})["text"], "int a;\nint b;\nint c;\n\ufffd")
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
            self.assertEqual(self.request("GET", path)[0], 404, path)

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

    def test_nan_in_a_route_answer_reaches_the_browser_as_null(self):
        """JSON.parse in the browser rejects NaN: the server's own answer must be strict JSON."""

        def strict(text):
            return json.loads(text, parse_constant=lambda c: self.fail(f"{c} w odpowiedzi"))

        route = {"/api/test/nan": lambda body: {"rms": math.nan, "snr": [math.inf, 1.5]}}
        with mock.patch.dict(server.POST_ROUTES, route):
            status, data = self.request("POST", "/api/test/nan", {}, {"X-CortexLab": "1"})
        self.assertEqual(status, 200)
        self.assertEqual(strict(data), {"rms": None, "snr": [None, 1.5]})

    def test_port_outside_the_range_is_explained(self):
        for port in (0, 70000, 65530):
            with self.assertRaisesRegex(OSError, "Niepoprawny port"):
                server.bind(port)


class CustomToolchains(unittest.TestCase):
    """``/api/toolchains/add`` checks the path before saving it; ``/api/toolchains/remove`` forgets one."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.file = Path(self.tmp.name) / "cortexlab_config.json"
        patcher = mock.patch.object(settings, "CONFIG_FILE", self.file)
        patcher.start()
        self.addCleanup(patcher.stop)
        detect = mock.patch.object(server, "detect", return_value=[])
        detect.start()
        self.addCleanup(detect.stop)

    def test_path_that_does_not_work_is_not_saved(self):
        with self.assertRaisesRegex(RuntimeError, "nie ma pliku"):
            server.add_toolchain({"path": str(Path(self.tmp.name) / "brak")})
        self.assertFalse(self.file.exists())

    def test_remove(self):
        broken = str(Path(self.tmp.name) / "stary" / "bin")
        settings.save({"custom_toolchains": [broken, "/opt/inny"], "default_toolchain": "gcc:x"})
        result = server.remove_toolchain({"path": broken})
        self.assertEqual(result["removed"], [broken])
        self.assertEqual(settings.load()["custom_toolchains"], ["/opt/inny"])
        self.assertEqual(settings.load()["default_toolchain"], "gcc:x", "the default was not this toolchain")
        with self.assertRaisesRegex(RuntimeError, "nie ma na liście"):
            server.remove_toolchain({"path": broken})

    def test_removing_the_default_clears_it(self):
        gcc = str(Path(self.tmp.name) / "bin" / "arm-none-eabi-gcc")
        settings.save({"custom_toolchains": [gcc], "default_toolchain": "gcc:abc"})
        listed = [{"id": "gcc:abc", "kind": "gcc", "path": gcc, "source": "własna ścieżka"}]
        with mock.patch.object(server, "detect", side_effect=[listed, []]):
            server.remove_toolchain({"path": gcc})
        self.assertIsNone(settings.load()["default_toolchain"])

    def test_status_lists_saved_paths(self):
        settings.save({"custom_toolchains": ["/opt/x"], "default_toolchain": None})
        self.assertEqual(server.status()["custom_toolchains"], ["/opt/x"])


class Drives(unittest.TestCase):
    def test_all_letters_are_listed(self):
        self.assertEqual(server.windows_drives(lambda p: p in ("A:/", "C:/", "Z:/")), ["A:/", "C:/", "Z:/"])


if __name__ == "__main__":
    unittest.main()
