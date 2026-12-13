"""tools/ci_failures.py: failures of a CI log as GitHub Actions annotations.

Expected format from the GitHub Actions workflow commands reference ("Setting an error message":
``::error title={title}::{message}``, newlines in a message as ``%0A``, ``%`` as ``%25``) and the log formats of
``node --test`` (TAP: ``not ok N - name``, ``# TODO`` directive, YAML block ending in ``...``) and ``unittest``.
"""

import unittest

from tools import ci_failures

TAP = """TAP version 13
# Subtest: decoder: operands and names as in the ARM ARM
ok 1 - decoder: operands and names as in the ARM ARM
  ---
  duration_ms: 3.1
  ...
# Subtest: M4: 32-bit LDR.W + STR.W pairs at 4n+2
not ok 2 - M4: 32-bit LDR.W + STR.W pairs at 4n+2 # TODO timing.js: model gives 10, board 13
  ---
  duration_ms: 20.2
  ...
# Subtest: emulator: every demo build ends
not ok 3 - emulator: every demo build ends
  ---
  duration_ms: 812.5
  location: '/w/tests/js/emulator.test.js:40:1'
  failureType: 'testCodeFailure'
  error: |-
    Expected values to be strictly equal:

    3 !== 0
  code: 'ERR_ASSERTION'
  ...
not ok 4 - /w/tests/js/emulator.test.js
  ---
  failureType: 'subtestsFailed'
  ...
1..4
# fail 1
# todo 1
"""

UNITTEST = """test_ok (tests.python.test_cli.Cli.test_ok) ... ok
test_exit (tests.python.test_helper_runtime.RuntimeInEmulator.test_exit) ... FAIL

======================================================================
FAIL: test_exit (tests.python.test_helper_runtime.RuntimeInEmulator.test_exit) (run='3/m0')
----------------------------------------------------------------------
Traceback (most recent call last):
  File "/w/tests/python/test_helper_runtime.py", line 190, in test_exit
    self.assertEqual(run["files"], [["stdout", "main b a d"]])
AssertionError: Lists differ: [['stdout', 'main b a']] != [['stdout', 'main b a d']]

----------------------------------------------------------------------
Ran 2 tests in 1.0s

FAILED (failures=1)
"""

FIRMWARE = """t_int/m0_O0                OK   cykle      1234
t_dsp/m4_O2                BŁĄD cykle      5678  q_flag: 0 != 1
błędów: 1 / 226
"""


class Failures(unittest.TestCase):
    def test_tap_lists_failed_tests_without_todo_and_parents(self):
        found = ci_failures.failures(TAP)
        self.assertEqual([t for t, _ in found], ["emulator: every demo build ends"])
        self.assertIn("3 !== 0", found[0][1])
        self.assertIn("emulator.test.js:40:1", found[0][1])

    def test_unittest_section_with_the_end_of_the_traceback(self):
        found = ci_failures.failures(UNITTEST)
        self.assertEqual(len(found), 1)
        title, details = found[0]
        self.assertEqual(
            title, "FAIL: test_exit (tests.python.test_helper_runtime.RuntimeInEmulator.test_exit) (run='3/m0')"
        )
        self.assertTrue(
            details.endswith("AssertionError: Lists differ: [['stdout', 'main b a']] != [['stdout', 'main b a d']]")
        )

    def test_firmware_error_line(self):
        found = ci_failures.failures(FIRMWARE)
        self.assertEqual(len(found), 1)
        self.assertTrue(found[0][0].startswith("t_dsp/m4_O2"))


class Annotations(unittest.TestCase):
    def test_workflow_command_escaping(self):
        (row,) = ci_failures.annotations(UNITTEST)
        self.assertTrue(row.startswith("::error title=FAIL%3A test_exit "))
        message = row.split("::", 2)[2]
        self.assertNotIn("\n", message)
        self.assertIn("%0A", message)

    def test_percent_is_escaped(self):
        (row,) = ci_failures.annotations("not ok 1 - 100% done\n  ---\n  error: 5%\n  ...\n")
        self.assertEqual(row, "::error title=100%25 done::error: 5%25")

    def test_a_log_without_known_failures_gives_its_tail(self):
        log = "\n".join(f"line {i}" for i in range(100))
        (row,) = ci_failures.annotations(log, "lessons")
        self.assertTrue(row.startswith("::error title=lessons::line 60%0A"))
        self.assertTrue(row.endswith("line 99"))

    def test_at_most_ten_annotations(self):
        log = "".join(f"not ok {i} - t{i}\n  ---\n  error: e{i}\n  ...\n" for i in range(25))
        rows = ci_failures.annotations(log)
        self.assertEqual(len(rows), ci_failures.MAX_ANNOTATIONS)
        self.assertTrue(rows[-1].startswith("::error title=16 more::t9%0At10"))


if __name__ == "__main__":
    unittest.main()
