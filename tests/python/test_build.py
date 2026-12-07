import tempfile
import unittest
from pathlib import Path

from cortexlab import build, toolchains
from cortexlab.paths import APP_DIR

FIRMWARE = APP_DIR / "tests" / "firmware" / "src"
AVAILABLE = toolchains.detect(force=True)


@unittest.skipUnless(AVAILABLE, "no ARM toolchain installed")
class Build(unittest.TestCase):
    def build(self, source, cfg):
        tc = next((t for t in AVAILABLE if t["kind"] == "gcc"), AVAILABLE[0])
        with tempfile.TemporaryDirectory() as tmp:
            res = build.build_bench(tc, cfg, [{"path": str(FIRMWARE / source)}], Path(tmp))
            self.assertTrue(res["ok"], res.get("log"))
            self.assertTrue(Path(res["elf"]).read_bytes().startswith(b"\x7fELF"))
            return res

    def test_plain(self):
        self.build("t_unit.c", {"id": "a", "core": "m4", "opt": "O2", "fpu": "hard"})

    def test_lto_on_m0(self):
        self.build("t_int.c", {"id": "b", "core": "m0", "opt": "O3", "lto": True})

    def test_cmsis_dependencies_are_linked(self):
        res = self.build("t_cmsis.c", {"id": "c", "core": "m7", "opt": "O2", "fpu": "hard"})
        self.assertIn("[CMSIS-DSP] dołączono", res["log"])


if __name__ == "__main__":
    unittest.main()
