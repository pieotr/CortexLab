import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from cortexlab import build, flags, projects, server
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

    @unittest.skipIf(sys.platform == "win32", "symbolic links need extra rights on Windows")
    def test_dangling_compile_commands_link(self):
        # CMake presets often link compile_commands.json from the build folder; after "rm -rf build" it dangles
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "CMakeLists.txt").write_text("project(x)\n")
            os.symlink(root / "build" / "compile_commands.json", root / "compile_commands.json")
            self.assertEqual(projects.find_compile_commands(root), [])
            self.assertFalse(server.list_dir({"path": tmp})["is_project"])
            with self.assertRaisesRegex(RuntimeError, "Nie rozpoznałem projektu"):
                projects.scan_project(tmp)

    def test_compiler_launcher_is_skipped(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "src").mkdir()
            (root / "src" / "main.c").write_text("int main(void){return 0;}\n")
            build = root / "build"
            build.mkdir()
            gcc = "/opt/arm/bin/arm-none-eabi-gcc"
            entry = {
                "directory": str(build),
                "command": f"/usr/bin/ccache {gcc} -DX=1 -mcpu=cortex-m4 -O0 -o main.o -c {root}/src/main.c",
                "file": str(root / "src" / "main.c"),
            }
            (build / "compile_commands.json").write_text(json.dumps([entry]))
            info = projects.scan_project(tmp)
            self.assertEqual(info["compiler"], gcc)
            self.assertEqual(info["sources"][0]["args"], ["-DX=1", "-mcpu=cortex-m4", "-O0", "-o", "main.o", "-c"])
            self.assertEqual(info["sources"][0]["rel"], "src/main.c")
        self.assertEqual(projects.strip_launcher(["sccache", "distcc", "gcc", "-c"]), ["gcc", "-c"])
        self.assertEqual(projects.strip_launcher([r"C:\tools\ccache.exe", "gcc.exe"]), ["gcc.exe"])

    def test_cubeide_rules_with_windows_drive_letters(self):
        # the rule's colon is followed by a space; the one in C:/ is not, and must not be taken for it
        with tempfile.TemporaryDirectory() as tmp:
            build = Path(tmp) / "Debug"
            (build / "Drivers" / "HAL").mkdir(parents=True)
            src = "C:/Users/jan/STM32Cube/Repository/STM32Cube_FW_G4_V1.6.0/Drivers/STM32G4xx_HAL_Driver/Src"
            (build / "Drivers" / "HAL" / "subdir.mk").write_text(
                f"C_SRCS += \\\n{src}/stm32g4xx_hal.c\n\n"
                f"Drivers/HAL/%.o Drivers/HAL/%.su Drivers/HAL/%.cyclo: {src}/%.c Drivers/HAL/subdir.mk\n"
                '\tarm-none-eabi-gcc "$<" -mcpu=cortex-m4 -c -O0 -MMD -MP -MF"$(@:%.o=%.d)" -MT"$@" -o "$@"\n'
            )
            sources = projects._cubeide_sources(build)
            self.assertEqual(len(sources), 1)
            self.assertTrue(sources[0]["file"].endswith("stm32g4xx_hal.c"))
            self.assertEqual(sources[0]["args"], ["-mcpu=cortex-m4", "-O0"])

    def test_cubeide_relative_names(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve() / "proj"  # scan_project resolves the root as well
            build = root / "Debug"
            (build / "Core" / "Src").mkdir(parents=True)
            outside = Path(tmp).resolve() / "lib" / "Src"
            lines = []
            for d, f in (("../Core/Src", "../Core/Src/main.c"), (str(outside), f"{outside}/dsp.c")):
                lines.append(f"C_SRCS += {f}\n")
                lines.append(f"Core/Src/%.o Core/Src/%.su: {d}/%.c Core/Src/subdir.mk\n")
                lines.append('\tarm-none-eabi-gcc "$<" -c -o "$@"\n')
            (build / "Core" / "Src" / "subdir.mk").write_text("".join(lines))
            rel = sorted(s["rel"] for s in projects._cubeide_sources(build, root))
            self.assertEqual(rel, sorted(["Core/Src/main.c", str((outside / "dsp.c").resolve())]))

    def test_damaged_compile_commands_is_explained(self):
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "CMakeLists.txt").write_text("")
            (Path(tmp) / "build").mkdir()
            for text in ("{nie json", '{"a": 1}', "[1, 2]", ""):
                (Path(tmp) / "build" / "compile_commands.json").write_text(text)
                with self.subTest(text=text), self.assertRaisesRegex(RuntimeError, "uszkodzony albo niepełny"):
                    projects.scan_project(tmp)


class MakeParser(unittest.TestCase):
    def test_assignment_kinds_and_expansion(self):
        v = projects.make_vars("A = x\nB := $(A) y\nB += z\nC ?= 1\nC ?= 2\nD = \\\n  long \\\n  line\n")
        self.assertEqual(projects.make_expand("$(B)", v), "x y z")
        self.assertEqual(v["C"], "1")
        self.assertEqual(v["D"].split(), ["long", "line"])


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
            job.cancel = False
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


class ResponseFiles(unittest.TestCase):
    """CMake + Ninja on Windows keeps include folders in includes_C.rsp: they must survive the @file filter."""

    def project(self, tmp: Path, rsp: str | None) -> dict:
        build_dir = tmp / "build"
        (build_dir / "CMakeFiles" / "app.dir").mkdir(parents=True)
        (tmp / "CMakeLists.txt").write_text("")
        (tmp / "main.c").write_text("int main(void) { return 0; }\n")
        if rsp is not None:
            (build_dir / "CMakeFiles" / "app.dir" / "includes_C.rsp").write_text(rsp)
        cmd = (
            "arm-none-eabi-gcc -DUSE_HAL @CMakeFiles/app.dir/includes_C.rsp -mcpu=cortex-m4 -O2 "
            f"-o CMakeFiles/app.dir/main.c.obj -c {tmp / 'main.c'}"
        )
        entries = [{"directory": str(build_dir), "command": cmd, "file": str(tmp / "main.c")}]
        (build_dir / "compile_commands.json").write_text(json.dumps(entries))
        return projects.scan_project(str(tmp))

    def test_includes_from_the_response_file_are_kept(self):
        with tempfile.TemporaryDirectory() as t:
            info = self.project(Path(t), '-IC:/proj/Core/Inc "-IC:/Program Files/x" -fplugin=evil.so')
            args = flags.filter_project_flags(info["sources"][0]["args"])
        self.assertEqual(args, ["-DUSE_HAL", "-IC:/proj/Core/Inc", "-IC:/Program Files/x"])

    def test_missing_response_file_is_a_warning(self):
        with tempfile.TemporaryDirectory() as t:
            info = self.project(Path(t), None)
            args = flags.filter_project_flags(info["sources"][0]["args"])
        self.assertEqual(args, ["-DUSE_HAL"])
        self.assertTrue(any("includes_C.rsp" in w and "cmake --build" in w for w in info["warnings"]), info)


GCC = {"kind": "gcc", "path": "/opt/arm/bin/arm-none-eabi-gcc"}
M4_O2 = {"core": "m4", "opt": "O2"}


class UnsafeProjectFlags(unittest.TestCase):
    """Flags read from an opened project (compile_commands.json, makefiles, build.ninja) reach the compiler and the
    linker only without the ones that run programs or write files elsewhere (flags.py, the same list as for extra
    flags of a configuration)."""

    UNSAFE = ("-fplugin=/tmp/x.so", "-B/tmp/evil", "-Wl,--plugin=/tmp/x.so", "-Wl,-Map=/tmp/x.map", "@/tmp/args")

    def assert_clean(self, cmd: list[str]):
        for bad in self.UNSAFE:
            self.assertNotIn(bad, cmd)
        self.assertFalse([a for a in cmd if "plugin" in a or a.startswith(("-B", "@"))], cmd)

    def link(self, link: dict) -> list[str]:
        info = {"link": link, "ldscript": None, "build_dir": "/tmp", "sources": [{"file": "/tmp/main.c"}]}
        with mock.patch.object(projects, "run", return_value=(0, "", 0.0)) as run:
            projects._link_project(info, M4_O2, GCC, False, ["/tmp/main.o"], Path("/tmp/out"))
        return run.call_args[0][0]

    def test_sources_of_a_project_bench(self):
        flags_ = build._project_source_flags(GCC, M4_O2, ["-DX", *self.UNSAFE, "-Iinc"])
        self.assert_clean(flags_)
        self.assertIn("-DX", flags_)
        self.assertIn("-Iinc", flags_)

    def test_sources_of_a_project_build(self):
        flags_ = projects.project_flags_for_config(["-mcpu=cortex-m4", "-DX", *self.UNSAFE], M4_O2, GCC, False)
        self.assert_clean(flags_)
        self.assertIn("-DX", flags_)

    def test_link_flags(self):
        cmd = self.link(
            {"flags": ["-mthumb", *self.UNSAFE], "link_flags": ["-Wl,--gc-sections"], "link_path": [], "libs": []}
        )
        self.assert_clean(cmd[: cmd.index("-o")])
        self.assertIn("-Wl,--gc-sections", cmd)

    def test_link_libraries_and_paths_from_build_ninja(self):
        """LINK_LIBRARIES and LINK_PATH of build.ninja go to the linker too (projects.py reads them unfiltered)."""
        cmd = self.link(
            {"flags": [], "link_flags": [], "link_path": ["-L/opt/lib", "-B/tmp/evil"], "libs": ["-lm", *self.UNSAFE]}
        )
        self.assert_clean([a for a in cmd if not a.startswith(f"-Wl,-Map={Path('/tmp/out')}")])
        self.assertIn("-lm", cmd)
        self.assertIn("-L/opt/lib", cmd)


if __name__ == "__main__":
    unittest.main()
