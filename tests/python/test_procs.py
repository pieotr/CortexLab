import unittest
from unittest import mock

from cortexlab import procs


class SplitCmd(unittest.TestCase):
    def test_posix(self):
        self.assertEqual(procs.split_cmd('gcc -DX="a b" -Iinc'), ["gcc", "-DX=a b", "-Iinc"])

    def test_windows_paths_keep_backslashes(self):
        line = r'C:\ST\bin\arm-none-eabi-gcc.exe -I"C:\proj\Core\Inc" -c main.c'
        self.assertEqual(
            procs.split_cmd(line), [r"C:\ST\bin\arm-none-eabi-gcc.exe", r"-IC:\proj\Core\Inc", "-c", "main.c"]
        )


class SanitizeName(unittest.TestCase):
    def test_safe_characters(self):
        self.assertEqual(procs.sanitize_name("a b/c:d.c"), "a_b_c_d.c")

    def test_dot_names_do_not_escape_the_directory(self):
        self.assertEqual(procs.sanitize_name(".."), "__")
        self.assertEqual(procs.sanitize_name("."), "_")
        self.assertEqual(procs.sanitize_name("../x.c"), ".._x.c")

    def test_long_names_stay_unique(self):
        a, b = "x" * 70 + "1", "x" * 70 + "2"
        self.assertNotEqual(procs.sanitize_name(a), procs.sanitize_name(b))
        self.assertLessEqual(len(procs.sanitize_name(a)), 60)


class Run(unittest.TestCase):
    def test_missing_program(self):
        code, out, _ = procs.run(["definitely-not-a-real-program-xyz"])
        self.assertEqual(code, 127)
        self.assertIn("Nie znaleziono", out)

    def test_timeout(self):
        with mock.patch("subprocess.run", side_effect=procs.subprocess.TimeoutExpired("x", 1)):
            code, _, _ = procs.run(["x"], timeout=1)
        self.assertEqual(code, 124)


if __name__ == "__main__":
    unittest.main()
