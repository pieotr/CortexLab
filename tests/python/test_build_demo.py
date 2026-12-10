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


if __name__ == "__main__":
    unittest.main()
