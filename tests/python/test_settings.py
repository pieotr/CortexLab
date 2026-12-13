"""Settings file: concurrent changes, atomic writes and damaged files."""

import json
import os
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from cortexlab import settings


class SettingsFile(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.file = Path(self.tmp.name) / "cortexlab_config.json"
        patcher = mock.patch.object(settings, "CONFIG_FILE", self.file)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(self.tmp.cleanup)

    def test_concurrent_changes_are_all_kept(self):
        settings.save({"custom_toolchains": ["/opt/keep/me"], "default_toolchain": None})
        n = 150

        def add(i):
            with settings.edit() as cfg:
                cfg["custom_toolchains"].append(f"/opt/tc{i}")

        def set_default(i):
            with settings.edit() as cfg:
                cfg["default_toolchain"] = f"gcc:{i}"

        def reader(seen):
            for _ in range(n):
                seen.append(len(settings.load()["custom_toolchains"]))

        seen: list[int] = []
        threads = [
            threading.Thread(target=lambda: [add(i) for i in range(n)]),
            threading.Thread(target=lambda: [set_default(i) for i in range(n)]),
            threading.Thread(target=reader, args=(seen,)),
        ]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        final = settings.load()
        self.assertEqual(len(final["custom_toolchains"]), n + 1)
        self.assertIn("/opt/keep/me", final["custom_toolchains"])
        self.assertEqual(final["default_toolchain"], f"gcc:{n - 1}")
        self.assertNotIn(0, seen, "a reader saw a half-written file")
        self.assertEqual([p.name for p in self.file.parent.iterdir()], [self.file.name], "temporary files left")

    def test_exception_in_edit_saves_nothing(self):
        settings.save({"custom_toolchains": ["/a"], "default_toolchain": None})
        with self.assertRaises(RuntimeError), settings.edit() as cfg:
            cfg["custom_toolchains"].append("/b")
            raise RuntimeError("stop")
        self.assertEqual(settings.load()["custom_toolchains"], ["/a"])

    def test_damaged_file_is_kept_as_a_backup(self):
        self.file.write_text('{"custom_toolchains": ["/opt/x"', encoding="utf-8")
        self.assertEqual(settings.load(), {"custom_toolchains": [], "default_toolchain": None})
        self.assertTrue(self.file.exists(), "reading must not touch the damaged file")
        with mock.patch("builtins.print"), settings.edit() as cfg:
            cfg["default_toolchain"] = "gcc:1"
        backups = list(self.file.parent.glob("cortexlab_config.json.bad-*"))
        self.assertEqual(len(backups), 1)
        self.assertEqual(backups[0].read_text(encoding="utf-8"), '{"custom_toolchains": ["/opt/x"')
        self.assertEqual(json.loads(self.file.read_text(encoding="utf-8"))["default_toolchain"], "gcc:1")

    @unittest.skipIf(sys.platform == "win32" or os.geteuid() == 0, "needs POSIX permissions (and not root)")
    def test_unreadable_file_is_not_replaced(self):
        settings.save({"custom_toolchains": ["/opt/x"], "default_toolchain": None})
        self.file.chmod(0)
        self.addCleanup(self.file.chmod, 0o644)
        with self.assertRaisesRegex(RuntimeError, "Nie mogę odczytać"), settings.edit() as cfg:
            cfg["default_toolchain"] = "gcc:1"
        self.file.chmod(0o644)
        self.assertEqual(settings.load()["custom_toolchains"], ["/opt/x"])

    def test_wrong_shape_counts_as_damaged(self):
        self.file.write_text("[1, 2]", encoding="utf-8")
        self.assertEqual(settings.load()["custom_toolchains"], [])

    def test_settings_that_cannot_be_saved_are_reported(self):
        target = Path(self.tmp.name) / "no_such_folder" / "cortexlab_config.json"
        with (
            mock.patch.object(settings, "CONFIG_FILE", target),
            mock.patch("builtins.print"),
            self.assertRaisesRegex(RuntimeError, "Nie mogę zapisać"),
            settings.edit() as cfg,
        ):
            cfg["default_toolchain"] = "gcc:x"


if __name__ == "__main__":
    unittest.main()
