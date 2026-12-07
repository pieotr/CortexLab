"""Filesystem locations used by the helper."""

from __future__ import annotations

import os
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

#: Build outputs and caches. Override with the ``CORTEXLAB_WORK`` environment variable.
WORK_DIR = Path(os.environ.get("CORTEXLAB_WORK", Path(tempfile.gettempdir()) / "cortexlab"))

IS_WIN = os.name == "nt"
EXE = ".exe" if IS_WIN else ""
