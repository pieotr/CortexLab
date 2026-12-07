import io
import re
import tarfile
import tempfile
import unittest
import zipfile
from pathlib import Path

from cortexlab import provision


class SafeExtract(unittest.TestCase):
    def test_zip_traversal_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / "evil.zip"
            with zipfile.ZipFile(archive, "w") as zf:
                zf.writestr("../escape.txt", "x")
            with self.assertRaises(RuntimeError):
                provision.safe_extract(archive, Path(tmp) / "out")
            self.assertFalse((Path(tmp) / "escape.txt").exists())

    def test_tar_traversal_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / "evil.tar.gz"
            with tarfile.open(archive, "w:gz") as tf:
                info = tarfile.TarInfo("../escape.txt")
                info.size = 1
                tf.addfile(info, io.BytesIO(b"x"))
            with self.assertRaises((RuntimeError, tarfile.TarError)):
                provision.safe_extract(archive, Path(tmp) / "out")
            self.assertFalse((Path(tmp) / "escape.txt").exists())

    def test_normal_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / "ok.zip"
            with zipfile.ZipFile(archive, "w") as zf:
                zf.writestr("pkg/bin/arm-none-eabi-gcc", "#!/bin/sh\n")
            provision.safe_extract(archive, Path(tmp) / "out")
            self.assertTrue((Path(tmp) / "out/pkg/bin/arm-none-eabi-gcc").exists())


class Catalogue(unittest.TestCase):
    def test_hashes_are_sha256(self):
        for sums in provision.XPACK_SHA256.values():
            for value in sums.values():
                self.assertRegex(value, r"^[0-9a-f]{64}$")

    def test_platform_names_match_hash_table(self):
        plat = provision.xpack_platform()
        if plat:
            self.assertTrue(any(plat in sums for sums in provision.XPACK_SHA256.values()))
        host, ext = provision.arm_host()
        self.assertIn(ext, ("zip", "tar.xz"))
        self.assertTrue(re.match(r"^[\w-]+$", host))

    def test_no_download_without_request(self):
        self.assertIsNone(provision.CURRENT["job"])


if __name__ == "__main__":
    unittest.main()
