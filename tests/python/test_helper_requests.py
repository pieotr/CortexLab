"""Request bodies with missing fields or fields of the wrong type (a hand-edited project file, an old UI) get a Polish
message that says what to fix, never a Python error such as ``'variants'`` or ``unhashable type: 'list'``; settings
keep only values that make sense; the download endpoint uses only the built-in, checked sources."""

import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from cortexlab import build, jobs, projects, provision, server, settings, validate

GCC = {"id": "gcc:1", "kind": "gcc", "banner": "gcc", "source": "x", "path": "arm-none-eabi-gcc"}
PYTHON_ERRORS = ("indices must be", "unhashable", "object has no attribute", "must be str", "not 'int'", "KeyError")


class FragmentRequests(unittest.TestCase):
    def run_fragment(self, req: dict) -> str:
        """The error message of a fragment build that must not start (no build may run)."""
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        with (
            mock.patch.object(build, "get_toolchain", return_value=GCC),
            mock.patch.object(build, "build_bench", side_effect=AssertionError("build started")),
            mock.patch.object(build, "WORK_DIR", Path(tmp.name)),
            self.assertRaises(validate.RequestError) as ctx,
        ):
            build.fragment_build(jobs.Job("fragment"), req)
        text = str(ctx.exception)
        for python in PYTHON_ERRORS:
            self.assertNotIn(python, text)
        return text

    def test_missing_or_wrong_lists(self):
        self.assertIn("„variants” musi być listą wariantów", self.run_fragment({}))
        self.assertIn("(jest: tekst)", self.run_fragment({"variants": "x", "configs": [{"id": "a"}]}))
        self.assertIn("„configs” musi być listą konfiguracji", self.run_fragment({"variants": [], "configs": {}}))

    def test_wrong_fields_of_a_variant(self):
        cfgs = [{"id": "c"}]
        text = self.run_fragment({"variants": [{"id": ["x"], "files": {}}], "configs": cfgs})
        self.assertIn("Identyfikator wariantu musi być niepustym tekstem (jest: lista)", text)
        self.assertIn("popraw ten plik", text)
        text = self.run_fragment({"variants": [{"id": "a", "files": {"m.c": 5}}], "configs": cfgs})
        self.assertIn("Plik „m.c” wariantu „a” nie zawiera tekstu (jest: liczba)", text)
        text = self.run_fragment({"variants": [{"id": "a", "files": ["m.c"]}], "configs": cfgs})
        self.assertIn("Pliki wariantu „a” muszą być obiektem", text)
        text = self.run_fragment({"variants": [{"id": "a", "files": {}, "only": "c"}], "configs": cfgs})
        self.assertIn("„only” wariantu „a” musi być listą", text)

    def test_wrong_fields_of_a_configuration(self):
        variants = [{"id": "a", "files": {}}]
        self.assertIn("(jest: liczba)", self.run_fragment({"variants": variants, "configs": [{"id": "c", "flags": 5}]}))
        self.assertIn("(jest: brak)", self.run_fragment({"variants": variants, "configs": [{"opt": "O2"}]}))
        self.assertIn("Pliki wspólne", self.run_fragment({"variants": variants, "configs": [], "shared": "x"}))

    def test_two_variants_or_configurations_with_one_id(self):
        # same folder and ELF name: one build would overwrite the other (and two compilers would write one object)
        text = self.run_fragment({"variants": [{"id": "a", "files": {}}, {"id": "a", "files": {}}], "configs": []})
        self.assertIn("Dwa warianty mają ten sam identyfikator „a”", text)
        text = self.run_fragment({"variants": [{"id": 1, "files": {}}, {"id": "1", "files": {}}], "configs": []})
        self.assertIn("identyfikator „1”", text)
        text = self.run_fragment({"variants": [], "configs": [{"id": "O2"}, {"id": "O2"}]})
        self.assertIn("Dwie konfiguracje mają ten sam identyfikator „O2”", text)

    def test_numeric_ids_still_build(self):
        seen = []
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)

        def fake(tc, cfg, sources, out_dir, include_dirs=()):
            seen.append((cfg["id"], out_dir.name))
            return {"ok": False, "log": ""}

        req = {"variants": [{"id": 7, "files": {"m.c": "int main(void){return 0;}"}}], "configs": [{"id": 3}]}
        with (
            mock.patch.object(build, "get_toolchain", return_value=GCC),
            mock.patch.object(build, "build_bench", side_effect=fake),
            mock.patch.object(build, "WORK_DIR", Path(tmp.name)),
        ):
            res = build.fragment_build(jobs.Job("fragment"), req)
        self.assertEqual(seen, [(3, "3")])
        self.assertEqual((res["builds"][0]["variant"], res["builds"][0]["config"]), (7, 3))


class ProjectRequests(unittest.TestCase):
    def test_scan_needs_a_folder(self):
        for body in ({}, {"path": ""}, {"path": "  "}, {"path": 5}):
            with self.subTest(body=body), self.assertRaisesRegex(validate.RequestError, "^Podaj folder projektu"):
                server.POST_ROUTES["/api/project/scan"](body)

    def test_build_and_bench_check_the_request_first(self):
        job = jobs.Job("project")
        with mock.patch.object(projects, "scan_project", side_effect=AssertionError("scanned")):
            with self.assertRaisesRegex(validate.RequestError, "„configs” musi być listą"):
                projects.project_build(job, {"path": "/x"})
            with self.assertRaisesRegex(validate.RequestError, "Dwie konfiguracje"):
                projects.project_build(job, {"path": "/x", "configs": [{"id": "a"}, {"id": "a"}]})
            with self.assertRaisesRegex(validate.RequestError, "„sources” musi być listą"):
                projects.project_bench(job, {"path": "/x", "configs": [], "sources": "main.c"})
            with self.assertRaisesRegex(validate.RequestError, "Pliki wspólne"):
                projects.project_bench(job, {"path": "/x", "configs": [], "shared": ["a"]})
        with self.assertRaisesRegex(validate.RequestError, "^Podaj folder projektu"):
            projects.project_build(job, {"configs": []})


class FileRequests(unittest.TestCase):
    def test_read_needs_a_path(self):
        # before: an empty path meant the working folder of the helper ("… nie jest zwykłym plikiem")
        for body in ({}, {"path": ""}, {"path": None}):
            with self.subTest(body=body), self.assertRaisesRegex(RuntimeError, "^Podaj ścieżkę pliku"):
                server.read_file(body)

    def test_list_path_must_be_text(self):
        # before: {"path": 7} listed the folder "7" under the working folder of the helper
        with self.assertRaisesRegex(RuntimeError, "Ścieżka folderu musi być tekstem"):
            server.list_dir({"path": 7})
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(server.list_dir({"path": tmp})["path"], str(Path(tmp).resolve()))


class Settings(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.file = Path(tmp.name) / "cortexlab_config.json"
        for patcher in (
            mock.patch.object(settings, "CONFIG_FILE", self.file),
            mock.patch.object(server, "detect", return_value=[GCC]),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def stored(self):
        return json.loads(self.file.read_text(encoding="utf-8")).get("default_toolchain")

    def test_default_must_be_a_detected_toolchain(self):
        # before: any JSON value (an object, a number, a made-up id) was written to cortexlab_config.json
        for value in ({"a": 1}, 5, "gcc:nope", ["gcc:1"]):
            with self.subTest(value=value), self.assertRaisesRegex(RuntimeError, "Odśwież listę kompilatorów"):
                server.set_default_toolchain({"id": value})
        self.assertFalse(self.file.exists())
        server.set_default_toolchain({"id": "gcc:1"})
        self.assertEqual(self.stored(), "gcc:1")
        server.set_default_toolchain({"id": ""})
        self.assertIsNone(self.stored())


class Origins(unittest.TestCase):
    """POST only from the CortexLab page itself: http://127.0.0.1|localhost|[::1]:<port of this server>."""

    @classmethod
    def setUpClass(cls):
        cls.srv = server.bind(18865)
        cls.port = cls.srv.server_address[1]
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def status(self, host: str | None, origin: str | None) -> int:
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        conn.putrequest("POST", "/api/fs/list", skip_host=True)
        for key, value in (("Host", host), ("Origin", origin), ("X-CortexLab", "1"), ("Content-Length", "2")):
            if value is not None:
                conn.putheader(key, value)
        conn.endheaders(b"{}")
        resp = conn.getresponse()
        resp.read()
        conn.close()
        return resp.status

    def test_page_of_this_server(self):
        here = f"127.0.0.1:{self.port}"
        for origin in (f"http://{here}", f"http://localhost:{self.port}", None):
            with self.subTest(origin=origin):
                self.assertEqual(self.status(here, origin), 200)

    def test_other_pages_and_hosts(self):
        here = f"127.0.0.1:{self.port}"
        refused = [
            (here, "null"),  # file:// page or sandboxed frame
            (here, f"https://127.0.0.1:{self.port}"),  # before: accepted (scheme not checked)
            (here, "http://127.0.0.1:1"),
            (here, f"http://evil.example:{self.port}"),
            (f"localhost.evil.example:{self.port}", None),  # DNS rebinding
            (f"127.0.0.1.nip.io:{self.port}", None),
            (None, None),  # no Host header
        ]
        for host, origin in refused:
            with self.subTest(host=host, origin=origin):
                self.assertEqual(self.status(host, origin), 403)


class Download(unittest.TestCase):
    def test_the_ui_cannot_name_another_address(self):
        # before: {"url": …} downloaded any archive without a checksum and ran its arm-none-eabi-gcc --version
        started = []
        with (
            mock.patch.object(server, "start", side_effect=lambda kind, fn, req: started.append(req) or jobs.Job(kind)),
            mock.patch.dict(provision.CURRENT, {"job": None}),
        ):
            server.start_download({"url": "http://example.invalid/evil.tar.gz"})
            server.start_download({"make_default": False})
        self.assertEqual(started, [{"make_default": True}, {"make_default": False}])


if __name__ == "__main__":
    unittest.main()
