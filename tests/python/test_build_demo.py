"""tools/build_demo.py: demo data without local paths, the same bytes on every regeneration."""

import base64
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("build_demo", ROOT / "tools" / "build_demo.py")
build_demo = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(build_demo)


class Anonymize(unittest.TestCase):
    def test_paths_become_relative_with_the_same_length(self):
        root = str(build_demo.ROOT).encode()
        home = str(Path.home()).encode()
        blob = b"\0".join(
            [b"", root, root + b"/third_party/CMSIS/x.c", home + b"/st/clang/include", b"/tmp/cortexlab/a.c", b""]
        )
        out = build_demo.anonymize(blob)
        self.assertEqual(len(out), len(blob))
        self.assertNotIn(home, out)
        self.assertNotIn(root, out)
        self.assertIn(b"/third_party/CMSIS/x.c\0", out)
        self.assertIn(b"/tmp/cortexlab/a.c\0", out)
        for s in out.split(b"\0")[1:-1]:
            if not s.startswith(b"/tmp"):
                self.assertTrue(s.startswith(b"."), s)

    def test_neutral_prefix(self):
        for n in range(1, 40):
            p = build_demo.neutral_prefix(n)
            self.assertEqual(len(p), n)
            self.assertTrue(set(p) <= set(b"./"))


class Reproducible(unittest.TestCase):
    """Two regenerations of ui/js/demo_data.js give the same bytes."""

    def test_gzip_has_no_time_stamp(self):
        packed = base64.b64decode(build_demo.pack(b"\x7fELF" * 100))
        self.assertEqual(packed[:2], b"\x1f\x8b")  # gzip member (RFC 1952, 2.3.1)
        self.assertEqual(packed[4:8], b"\0\0\0\0")  # MTIME = 0: no time stamp
        self.assertEqual(build_demo.pack(b"abc"), build_demo.pack(b"abc"))

    def test_job_folder_is_named_after_the_example(self):
        self.assertEqual(build_demo.demo_job("fir q15").id, "demo_fir_q15")
        self.assertEqual(build_demo.demo_job("fir q15").id, build_demo.demo_job("fir q15").id)


if __name__ == "__main__":
    unittest.main()
