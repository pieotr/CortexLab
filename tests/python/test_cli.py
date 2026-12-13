"""Starting the helper: Python version and work folder problems end with a Polish message, not a traceback."""

import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

from cortexlab import cli

ROOT = Path(__file__).resolve().parents[2]


class Start(unittest.TestCase):
    def test_old_python_gets_a_polish_message(self):
        prog = "import sys, runpy; sys.version_info = (3, 9, 18); runpy.run_module('cortexlab', run_name='__main__')"
        res = subprocess.run([sys.executable, "-c", prog], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(res.returncode, 1)
        self.assertIn("wymaga Pythona 3.10", res.stderr)

    def test_work_folder_that_cannot_be_made(self):
        with (
            mock.patch.object(cli, "WORK_DIR", Path("/proc/nie/wolno")),
            mock.patch("builtins.print") as out,
        ):
            self.assertEqual(cli.main(["--no-browser"]), 1)
        self.assertIn("CORTEXLAB_WORK", out.call_args[0][0])


if __name__ == "__main__":
    unittest.main()
