"""Filesystem locations used by the helper."""

from __future__ import annotations

import os
import stat
import tempfile
from pathlib import Path

#: Repository root (the directory that contains ``ui/``, ``runtime/`` and ``third_party/``).
APP_DIR = Path(__file__).resolve().parent.parent
UI_DIR = APP_DIR / "ui"
RUNTIME_DIR = APP_DIR / "runtime"
CLANG_RUNTIME_DIR = RUNTIME_DIR / "clang"
TOOLCHAIN_DIR = APP_DIR / "toolchains"
CMSIS_DSP_DIR = APP_DIR / "third_party" / "CMSIS-DSP"
CMSIS_CORE_INC = APP_DIR / "third_party" / "CMSIS" / "Core" / "Include"
CONFIG_FILE = APP_DIR / "cortexlab_config.json"

IS_WIN = os.name == "nt"
EXE = ".exe" if IS_WIN else ""

#: Set when the default work folder could not be used (printed at startup).
WORK_DIR_WARNING: str | None = None


def private_work_dir(base: Path) -> tuple[Path, str | None]:
    """``base/cortexlab-<uid>`` owned by this user with mode 0700, and a warning when another folder had to be used.

    The system temporary folder is shared by all users on Linux: a folder created there by someone else would
    either refuse our files or hand us object files (cached CMSIS-DSP and clang runtime) that we would link.
    """
    uid = os.getuid()
    path = base / f"cortexlab-{uid}"
    try:
        path.mkdir(mode=0o700, exist_ok=True)
        st = path.lstat()
        if stat.S_ISDIR(st.st_mode) and st.st_uid == uid:
            if st.st_mode & 0o077:
                path.chmod(0o700)
            return path, None
    except OSError:
        pass
    fresh = Path(tempfile.mkdtemp(prefix=f"cortexlab-{uid}-", dir=base))
    return fresh, f"Folder {path} należy do innego użytkownika albo jest niedostępny; pliki robocze trafią do {fresh}."


def _work_dir() -> Path:
    global WORK_DIR_WARNING
    override = os.environ.get("CORTEXLAB_WORK")
    if override:
        return Path(override)
    base = Path(tempfile.gettempdir())
    if IS_WIN:  # %TEMP% belongs to the user
        return base / "cortexlab"
    path, WORK_DIR_WARNING = private_work_dir(base)
    return path


#: Build outputs and caches: ``<temp>/cortexlab-<uid>`` (``<temp>/cortexlab`` on Windows, where the temporary folder
#: is per user). Override with the ``CORTEXLAB_WORK`` environment variable.
WORK_DIR = _work_dir()
