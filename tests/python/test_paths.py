"""The default work folder is private to the user (the system temporary folder is shared on Linux)."""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from cortexlab import paths


@unittest.skipIf(sys.platform == "win32", "Windows has a per-user temporary folder")
class PrivateWorkDir(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)
        self.mine = self.base / f"cortexlab-{os.getuid()}"

    def test_created_for_this_user_only(self):
        path, warning = paths.private_work_dir(self.base)
        self.assertEqual(path, self.mine)
        self.assertIsNone(warning)
        self.assertEqual(path.stat().st_mode & 0o777, 0o700)

    def test_open_permissions_are_tightened(self):
        self.mine.mkdir(mode=0o755)
        self.mine.chmod(0o755)
        path, warning = paths.private_work_dir(self.base)
        self.assertEqual((path, warning), (self.mine, None))
        self.assertEqual(path.stat().st_mode & 0o777, 0o700)

    def test_folder_of_another_user_is_not_used(self):
        self.mine.mkdir()
        with mock.patch.object(paths.os, "getuid", return_value=os.getuid() + 1):
            planted = self.base / f"cortexlab-{os.getuid() + 1}"
            planted.mkdir()  # created by "someone else": its owner is not the (pretended) current user
            path, warning = paths.private_work_dir(self.base)
        self.assertNotEqual(path, planted)
        self.assertTrue(path.is_dir())
        self.assertIn("innego użytkownika", warning)

    def test_link_is_not_followed(self):
        target = self.base / "elsewhere"
        target.mkdir()
        self.mine.symlink_to(target)
        path, warning = paths.private_work_dir(self.base)
        self.assertNotEqual(path, self.mine)
        self.assertIsNotNone(warning)


if __name__ == "__main__":
    unittest.main()
