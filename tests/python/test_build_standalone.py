"""tools/build_standalone.py: the one-file version carries the emulation worker and every script it imports."""

import importlib.util
import re
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class Standalone(unittest.TestCase):
    def test_worker_and_its_imports_are_in_the_page(self):
        spec = importlib.util.spec_from_file_location("build_standalone", ROOT / "tools" / "build_standalone.py")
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


if __name__ == "__main__":
    unittest.main()
