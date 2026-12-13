"""Jobs: old ones and their folders are removed (running ones never are), progress, error messages."""

import errno
import os
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from cortexlab import jobs, paths, selftest


class Prune(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name) / "jobs"
        patcher = mock.patch.object(paths, "WORK_DIR", Path(self.tmp.name))
        patcher.start()
        self.addCleanup(patcher.stop)
        saved = dict(jobs.JOBS)
        jobs.JOBS.clear()
        self.addCleanup(lambda: (jobs.JOBS.clear(), jobs.JOBS.update(saved)))

    def job(self, state: str, age: float) -> jobs.Job:
        job = jobs.Job("fragment")
        job.state = state
        job.t0 = time.time() - age - 1
        job.t1 = None if state == "running" else time.time() - age
        jobs.JOBS[job.id] = job
        (self.root / job.id / "A").mkdir(parents=True)
        (self.root / job.id / "A" / "bench.elf").write_bytes(b"\x7fELF")
        return job

    def foreign(self, name: str, age: float) -> Path:
        folder = self.root / name
        (folder / "A").mkdir(parents=True)
        (folder / "A" / "bench.elf").write_bytes(b"\x7fELF")
        when = time.time() - age
        for p in (folder / "A" / "bench.elf", folder / "A", folder):
            os.utime(p, (when, when))
        return folder

    def test_old_and_surplus_jobs_go(self):
        running = self.job("running", 3 * 3600)
        old = self.job("done", 2 * 3600)
        recent = [self.job("done", 60 + i) for i in range(jobs._KEEP_NEWEST + 3)]
        left_by_earlier_run = self.foreign("aaaaaaaaaaaa", 2 * 3600)
        other_copy_running = self.foreign("bbbbbbbbbbbb", 10)

        removed = jobs.prune()

        self.assertIn(running.id, jobs.JOBS)
        self.assertTrue((self.root / running.id).exists())
        self.assertNotIn(old.id, jobs.JOBS)
        self.assertFalse((self.root / old.id).exists())
        kept = [j for j in recent if j.id in jobs.JOBS]
        self.assertEqual(kept, recent[: jobs._KEEP_NEWEST], "the newest ones stay")
        for j in recent[jobs._KEEP_NEWEST :]:
            self.assertFalse((self.root / j.id).exists())
        self.assertFalse(left_by_earlier_run.exists())
        self.assertTrue(other_copy_running.exists())
        self.assertIn(old.id, removed)

    def test_missing_work_folder(self):
        self.assertEqual(jobs.prune(), [])

    def test_prune_keeps_the_session_folder_of_a_running_accuracy_job(self):
        """The reference may run for hours without writing to the session folder."""
        folder = self.root / "acc_abcdef12"
        folder.mkdir(parents=True)
        (folder / "in_0.bin").write_bytes(b"x")
        old = time.time() - 2 * jobs._KEEP_SECONDS
        for p in (folder / "in_0.bin", folder):
            os.utime(p, (old, old))
        job = jobs.Job("acc")
        job.folder = folder.name
        jobs.JOBS[job.id] = job
        jobs.prune()
        self.assertTrue(folder.exists())
        job.state = "done"
        job.t1 = time.time()
        jobs.prune()
        self.assertFalse(folder.exists())


class Progress(unittest.TestCase):
    def test_progress_from_many_threads_is_not_lost(self):
        job = jobs.Job("x")
        threads = [threading.Thread(target=lambda: [job.advance() for _ in range(2000)]) for _ in range(8)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(job.done, 16000)


class Messages(unittest.TestCase):
    def test_file_system_errors_say_what_to_do(self):
        full = OSError(errno.ENOSPC, "No space left on device", "/tmp/x.o")
        self.assertIn("Brak miejsca na dysku", jobs.error_text(full))
        self.assertIn("CORTEXLAB_WORK", jobs.error_text(full))
        self.assertIn("Brak uprawnień", jobs.error_text(PermissionError(errno.EACCES, "Permission denied", "/x")))
        self.assertIn("tylko do odczytu", jobs.error_text(OSError(errno.EROFS, "Read-only file system", "/x")))
        self.assertEqual(jobs.error_text(RuntimeError("tekst")), "tekst")

    def test_a_failed_job_reports_the_polish_message(self):
        def fail(job):
            raise OSError(errno.ENOSPC, "No space left on device", "/tmp/x")

        job = jobs.start("test", fail)
        self.addCleanup(jobs.JOBS.pop, job.id, None)
        deadline = time.time() + 5
        while job.state == "running" and time.time() < deadline:
            time.sleep(0.01)
        self.assertEqual(job.state, "error")
        self.assertIn("Brak miejsca na dysku", job.error)


class SelftestFolder(unittest.TestCase):
    def test_each_run_has_its_own_folder(self):
        roots = []

        def fake_build(tc, cfg, sources, out_dir):
            roots.append(Path(sources[0]["path"]).parent)
            return {"ok": False, "stage": "compile"}

        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(selftest, "WORK_DIR", Path(tmp)):
            with (
                mock.patch.object(selftest, "get_toolchain", return_value={"id": "gcc:1"}),
                mock.patch.object(selftest, "build_bench", side_effect=fake_build),
            ):
                for _ in range(2):
                    selftest.run_selftest(jobs.Job("selftest"), {})
            self.assertEqual(len(set(roots)), 2)
            self.assertTrue(all(r.exists() for r in roots), "a second run must not delete the first one's files")


if __name__ == "__main__":
    unittest.main()
