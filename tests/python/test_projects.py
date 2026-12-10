import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from cortexlab import projects
from cortexlab.paths import APP_DIR

EXAMPLES = APP_DIR / "examples"


class Scanners(unittest.TestCase):
    def test_cubeide_managed_build(self):
        info = projects.scan_project(str(EXAMPLES / "projekt_cubeide"))
        self.assertTrue(info["kind"].startswith("STM32CubeIDE"))
        self.assertEqual(info["core"], "m4")
        self.assertEqual(info["mcu"]["fpu"], "fpv4-sp-d16")
        self.assertTrue(info["ldscript"].endswith("STM32F407VGTX_FLASH.ld"))
        self.assertTrue(all(Path(s["file"]).exists() for s in info["sources"]))

    def test_cubemx_makefile(self):
        info = projects.scan_project(str(EXAMPLES / "projekt_cubemx_makefile"))
        self.assertEqual(info["kind"], "Makefile (STM32CubeMX)")
        self.assertEqual(info["core"], "m4")
        self.assertTrue(info["link"]["objects"])

    def test_cmake_compile_commands_and_ninja(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "src").mkdir()
            (root / "src" / "main.c").write_text("int main(void){return 0;}\n")
            build = root / "build"
            build.mkdir()
            obj = "CMakeFiles/fw.dir/src/main.c.obj"
            cmd = f"arm-none-eabi-gcc -mcpu=cortex-m7 -mfpu=fpv5-d16 -mfloat-abi=hard -O2 -o {obj} -c {root}/src/main.c"
            (build / "compile_commands.json").write_text(
                json.dumps(
                    [
                        {
                            "directory": str(build),
                            "command": cmd,
                            "file": str(root / "src" / "main.c"),
                            "output": "CMakeFiles/fw.dir/src/main.c.obj",
                        }
                    ]
                )
            )
            (build / "build.ninja").write_text(
                "build fw.elf: C_EXECUTABLE_LINKER__fw_Debug CMakeFiles/fw.dir/src/main.c.obj\n"
                "  FLAGS = -mcpu=cortex-m7 -O2\n  LINK_FLAGS = -T../app.ld -Wl,--gc-sections\n  LINK_LIBRARIES = -lm\n"
            )
            info = projects.scan_project(str(root))
            self.assertEqual(info["core"], "m7")
            self.assertEqual(info["kind"], "CMake (build.ninja)")
            self.assertEqual(info["link"]["libs"], ["-lm"])
            self.assertEqual(Path(info["ldscript"]).name, "app.ld")

    def test_unknown_folder(self):
        with tempfile.TemporaryDirectory() as tmp, self.assertRaises(RuntimeError):
            projects.scan_project(tmp)


class MakeParser(unittest.TestCase):
    def test_assignment_kinds_and_expansion(self):
        v = projects.make_vars("A = x\nB := $(A) y\nB += z\nC ?= 1\nC ?= 2\nD = \\\n  long \\\n  line\n")
        self.assertEqual(projects.make_expand("$(B)", v), "x y z")
        self.assertEqual(v["C"], "1")
        self.assertEqual(v["D"].split(), ["long", "line"])


if __name__ == "__main__":
    unittest.main()


class ProjectBench(unittest.TestCase):
    def test_generated_files_find_headers_next_to_the_chosen_sources(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for d in ("Core/Src", "Drivers/dsp"):
                (root / d).mkdir(parents=True)
            a = root / "Core/Src/main.c"
            b = root / "Drivers/dsp/filtr.c"
            c = root / "Drivers/dsp/okno.c"
            for f in (a, b, c):
                f.write_text("int f(void){return 0;}\n")
            info = {
                "sources": [
                    {"file": str(a), "rel": "Core/Src/main.c", "dir": str(root), "args": ["-DSTM32F4", "-ICore/Inc"]},
                    {"file": str(b), "rel": "Drivers/dsp/filtr.c", "dir": str(root), "args": ["-DSTM32F4"]},
                    {"file": str(c), "rel": "Drivers/dsp/okno.c", "dir": str(root), "args": ["-DSTM32F4"]},
                ]
            }
            seen = []

            def fake_build(tc, cfg, sources, out_dir, stub_src=None):
                seen.append(sources)
                return {"ok": False, "stage": "compile", "log": ""}

            job = mock.Mock()
            job.id = "t" + Path(tmp).name
            job.done = 0
            with (
                mock.patch.object(projects, "scan_project", return_value=info),
                mock.patch.object(projects, "get_toolchain", return_value={"kind": "gcc"}),
                mock.patch.object(projects, "build_bench", side_effect=fake_build),
                mock.patch.object(projects, "WORK_DIR", root / "work"),
            ):
                projects.project_bench(
                    job,
                    {
                        "path": tmp,
                        "sources": ["Drivers/dsp/filtr.c", "Drivers/dsp/okno.c"],
                        "shared": {"cl_main.c": "int main(void){return 0;}", "cl_user.h": '#include "filtr.h"\n'},
                        "configs": [{"id": "m4_O2"}],
                    },
                )
            srcs = seen[0]
            gen = next(s for s in srcs if s["path"].endswith("cl_main.c"))
            flags = gen["flags"]
            self.assertEqual(flags[:1], ["-DSTM32F4"])
            self.assertIn(str(root / "Drivers/dsp"), [flags[i + 1] for i, x in enumerate(flags) if x == "-iquote"])
            self.assertEqual(flags.count("-iquote"), 1, "one -iquote per folder")
            own = next(s for s in srcs if s["path"] == str(b))
            self.assertNotIn("-iquote", own["flags"], "the project sources keep their own flags")
