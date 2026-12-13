import contextlib
import io
import re
import socket
import sys
import tarfile
import tempfile
import threading
import types
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from cortexlab import provision, settings, toolchains
from cortexlab.jobs import Job


def tar_gz(members: list[tuple[tarfile.TarInfo, bytes | None]]) -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        for info, data in members:
            if data is not None:
                info.size = len(data)
            tf.addfile(info, io.BytesIO(data) if data is not None else None)
    return buf.getvalue()


def member(name: str, kind: bytes = tarfile.REGTYPE, linkname: str = "", mode: int = 0o644) -> tarfile.TarInfo:
    info = tarfile.TarInfo(name)
    info.type, info.linkname, info.mode = kind, linkname, mode
    return info


class OneShotServer:
    """Serves ``body`` once per connection; ``length`` is the announced Content-Length (None: no header)."""

    def __init__(self, body: bytes, length: int | None):
        self.sock = socket.socket()
        self.sock.bind(("127.0.0.1", 0))
        self.sock.listen(5)
        self.url = f"http://127.0.0.1:{self.sock.getsockname()[1]}/arm-gnu-toolchain.tar.gz"
        head = b"HTTP/1.1 200 OK\r\nConnection: close\r\n"
        if length is not None:
            head += b"Content-Length: %d\r\n" % length
        self.response = head + b"\r\n" + body
        threading.Thread(target=self.serve, daemon=True).start()

    def serve(self):
        while True:
            try:
                conn, _ = self.sock.accept()
            except OSError:
                return
            with conn:
                conn.recv(65536)
                conn.sendall(self.response)

    def close(self):
        self.sock.close()


class _TarWithoutFilters:
    """A tar file that extracts like Python before 3.10.12 / 3.11.4: no extraction filters at all."""

    def __init__(self, *args, **kwargs):
        self.tf = tarfile.open(*args, **kwargs)  # noqa: SIM115 (closed in __exit__)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.tf.close()

    def getmembers(self):
        return self.tf.getmembers()

    def extractall(self, path, members=None):
        trusted = {"filter": "fully_trusted"} if hasattr(tarfile, "fully_trusted_filter") else {}
        self.tf.extractall(path, members=members, **trusted)


def without_data_filter():
    """``tarfile`` as it was before extraction filters, so ``safe_extract`` has to check every member itself."""
    fake = types.SimpleNamespace(open=_TarWithoutFilters)
    return mock.patch.object(provision, "tarfile", fake)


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

    def test_fallback_checks_hard_links_from_the_archive_root(self):
        # hard-link names are relative to the archive root: "../victim.txt" leaves the folder although
        # "pkg/bin/../victim.txt" (relative to the link's own folder) would not
        with tempfile.TemporaryDirectory() as tmp:
            victim = Path(tmp) / "victim.txt"
            victim.write_text("ORIGINAL")
            archive = Path(tmp) / "evil.tar.gz"
            archive.write_bytes(
                tar_gz(
                    [
                        (member("pkg/bin/x", tarfile.LNKTYPE, "../victim.txt"), None),
                        (member("pkg/bin/x"), b"OVERWRITTEN"),
                    ]
                )
            )
            with without_data_filter(), self.assertRaisesRegex(RuntimeError, "Niebezpieczna ścieżka"):
                provision.safe_extract(archive, Path(tmp) / "out")
            self.assertEqual(victim.read_text(), "ORIGINAL")

    def test_fallback_refuses_device_files_and_chained_links(self):
        with tempfile.TemporaryDirectory() as tmp:
            cases = {
                "dev": [(member("pkg/dev", tarfile.CHRTYPE), None)],
                # each link alone stays inside; together "a" points one level above the folder
                "chain": [
                    (member("pkg/a", tarfile.SYMTYPE, "b/.."), None),
                    (member("pkg/b", tarfile.SYMTYPE, ".."), None),
                    (member("pkg/a/escape.txt"), b"x"),
                ],
            }
            for name, members in cases.items():
                archive = Path(tmp) / f"{name}.tar.gz"
                archive.write_bytes(tar_gz(members))
                with without_data_filter(), self.assertRaises(RuntimeError, msg=name):
                    provision.safe_extract(archive, Path(tmp) / name / "out")
                self.assertFalse((Path(tmp) / name / "escape.txt").exists())

    def test_link_that_points_outside_is_refused(self):
        """A link to a path outside the folder (absolute or with ..) is refused even when nothing is written through
        it: with it, a later look-up of bin/arm-none-eabi-gcc could run any program on the disk. Python 3.12's "data"
        filter refuses it as well (tarfile.OutsideDestinationError)."""
        with tempfile.TemporaryDirectory() as tmp:
            for name, target in (("relative", "../../../outside"), ("absolute", "/usr/bin/env")):
                archive = Path(tmp) / f"{name}.tar.gz"
                archive.write_bytes(tar_gz([(member("pkg/bin/arm-none-eabi-gcc", tarfile.SYMTYPE, target), None)]))
                for fallback in (True, False):
                    out = Path(tmp) / name / str(fallback) / "out"
                    with (
                        self.subTest(link=name, fallback=fallback),
                        without_data_filter() if fallback else contextlib.nullcontext(),
                        self.assertRaises((RuntimeError, tarfile.TarError)),
                    ):
                        provision.safe_extract(archive, out)

    def test_fallback_extracts_a_normal_archive_with_links(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / "ok.tar.gz"
            archive.write_bytes(
                tar_gz(
                    [
                        (member("pkg/bin/arm-none-eabi-gcc", mode=0o755), b"#!/bin/sh\n"),
                        (member("pkg/arm-none-eabi/bin/gcc", tarfile.LNKTYPE, "pkg/bin/arm-none-eabi-gcc"), None),
                        (member("pkg/lib/link", tarfile.SYMTYPE, "../bin/arm-none-eabi-gcc"), None),
                    ]
                )
            )
            out = Path(tmp) / "out"
            with without_data_filter():
                provision.safe_extract(archive, out)
            self.assertEqual((out / "pkg/arm-none-eabi/bin/gcc").read_bytes(), b"#!/bin/sh\n")
            if sys.platform != "win32":
                self.assertEqual((out / "pkg/lib/link").read_bytes(), b"#!/bin/sh\n")


class Download(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name) / "toolchains"
        for patcher in (
            mock.patch.object(provision, "TOOLCHAIN_DIR", self.dir),
            mock.patch.object(toolchains, "TOOLCHAIN_DIR", self.dir),
            mock.patch.object(settings, "CONFIG_FILE", Path(self.tmp.name) / "cfg.json"),
            mock.patch.object(provision, "detect", return_value=[]),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        gcc = b"#!/bin/sh\necho 'arm-none-eabi-gcc (fake) 14.2.1'\n"
        self.archive = tar_gz(
            [
                (member("arm-gnu-toolchain/bin/arm-none-eabi-gcc", mode=0o755), gcc),
                (member("arm-gnu-toolchain/libexec/gcc/arm-none-eabi/14.2.1/cc1", mode=0o755), bytes(1 << 20)),
            ]
        )

    def serve(self, body: bytes, length: int | None) -> str:
        server = OneShotServer(body, length)
        self.addCleanup(server.close)
        return server.url

    def left(self) -> list[str]:
        return sorted(p.name for p in self.dir.iterdir()) if self.dir.exists() else []

    def test_body_shorter_than_content_length_is_an_error(self):
        url = self.serve(self.archive[: len(self.archive) // 2], len(self.archive))
        with self.assertRaisesRegex(RuntimeError, "połączenie przerwane"):
            provision._fetch(Job("download"), url, Path(self.tmp.name) / "dl.bin")

    def test_failed_extraction_leaves_no_folder(self):
        url = self.serve(self.archive[: len(self.archive) // 2], None)  # cut short, no length to compare with
        with self.assertRaisesRegex(RuntimeError, "Pobieranie nie powiodło się"):
            provision.download_toolchain(Job("download"), {"url": url})
        self.assertEqual(self.left(), [])

    @unittest.skipIf(sys.platform == "win32", "the fake compiler is a shell script")
    def test_new_copy_replaces_the_old_one_only_when_it_works(self):
        old = self.dir / "custom" / "old.txt"
        old.parent.mkdir(parents=True)
        old.write_text("old")
        url = self.serve(self.archive, len(self.archive))
        result = provision.download_toolchain(Job("download"), {"url": url})
        self.assertTrue(result["ok"])
        self.assertEqual(Path(result["path"]), self.dir / "custom/arm-gnu-toolchain/bin/arm-none-eabi-gcc")
        self.assertEqual(self.left(), ["custom"])
        self.assertFalse(old.exists())

    @unittest.skipIf(sys.platform == "win32", "the fake compiler is a shell script")
    def test_unfinished_folders_are_not_detected(self):
        for folder in ("ok", "x.partial", "y.old"):
            gcc = self.dir / folder / "bin" / "arm-none-eabi-gcc"
            gcc.parent.mkdir(parents=True)
            gcc.write_text("#!/bin/sh\n")
        found = [Path(p) for p, _ in toolchains._candidate_gcc_paths() if Path(p).is_relative_to(self.dir)]
        self.assertEqual([p.relative_to(self.dir).parts[0] for p in found], ["ok"])


class ArmChecksum(unittest.TestCase):
    """The official Arm archive (fallback when xPack fails) is checked against the published SHA-256."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name) / "toolchains"
        for patcher in (
            mock.patch.object(provision, "TOOLCHAIN_DIR", self.dir),
            mock.patch.object(settings, "CONFIG_FILE", Path(self.tmp.name) / "cfg.json"),
            mock.patch.object(provision, "_candidates", return_value=[("arm-14.2.rel1", "https://x/a.tar.xz", None)]),
            mock.patch.object(provision, "_fetch", return_value="ab" * 32),
            mock.patch.object(provision, "safe_extract", side_effect=RuntimeError("rozpakowano")),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def download(self, published):
        job = Job("download")
        with (
            mock.patch.object(provision, "_published_sha256", return_value=published),
            self.assertRaises(RuntimeError) as err,
        ):
            provision.download_toolchain(job, {})
        return str(err.exception), job.log

    def test_wrong_published_hash_stops_the_install(self):
        msg, _ = self.download("cd" * 32)
        self.assertIn("niezgodna suma SHA-256", msg)
        self.assertNotIn("rozpakowano", msg)

    def test_matching_hash_goes_on(self):
        msg, log = self.download("ab" * 32)
        self.assertIn("rozpakowano", msg)
        self.assertIn("Suma SHA-256 zgodna.", log)

    def test_missing_hash_is_logged(self):
        msg, log = self.download(None)
        self.assertIn("rozpakowano", msg)
        self.assertTrue(any("sha256asc" in line for line in log))

    def test_published_file_format(self):
        body = ("ab" * 32 + "  arm-gnu-toolchain-14.2.rel1-x86_64-arm-none-eabi.tar.xz\n").encode()
        resp = mock.MagicMock()
        resp.__enter__.return_value.read.return_value = body
        with mock.patch("urllib.request.urlopen", return_value=resp):
            self.assertEqual(provision._published_sha256("https://x/a.tar.xz"), "ab" * 32)
        with mock.patch("urllib.request.urlopen", side_effect=OSError("offline")):
            self.assertIsNone(provision._published_sha256("https://x/a.tar.xz"))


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

    def test_every_xpack_download_carries_its_hash(self):
        """xPack archives are checked against the built-in table: no candidate may go without a hash."""
        for plat in sorted({plat for sums in provision.XPACK_SHA256.values() for plat in sums}):
            with mock.patch.object(provision, "xpack_platform", return_value=plat):
                xpack = [c for c in provision._candidates({}) if c[0].startswith("xpack-")]
            with self.subTest(plat=plat):
                self.assertTrue(xpack)
                for name, url, sha in xpack:
                    self.assertIn(plat, url)
                    self.assertEqual(sha, provision.XPACK_SHA256[name[len("xpack-") :]][plat])
                    self.assertRegex(sha, r"^[0-9a-f]{64}$")

    def test_no_download_without_request(self):
        self.assertIsNone(provision.CURRENT["job"])


if __name__ == "__main__":
    unittest.main()
