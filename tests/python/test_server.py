import http.client
import json
import socket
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
