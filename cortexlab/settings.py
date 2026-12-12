"""Persistent user settings (custom toolchain paths, default toolchain).

Every change goes through ``edit()``: load, change and save happen under one lock, and the file is replaced
atomically, so concurrent requests neither lose each other's changes nor read a half-written file.
"""

from __future__ import annotations

import contextlib
import json
import os
import threading
import time
from collections.abc import Iterator

from .paths import CONFIG_FILE

_DEFAULTS = {"custom_toolchains": [], "default_toolchain": None}
_lock = threading.RLock()


def _defaults() -> dict:
    return dict(_DEFAULTS, custom_toolchains=[])


def _read() -> tuple[dict, str | None]:
    """``(settings, problem)``: problem is ``"damaged"`` (not valid settings JSON), the read error, or ``None``.

    A missing file is not a problem.
    """
    try:
        text = CONFIG_FILE.read_text(encoding="utf-8")
    except FileNotFoundError:
        return _defaults(), None
    except OSError as exc:
        return _defaults(), str(exc)
    try:
        data = json.loads(text)
    except ValueError:
        return _defaults(), "damaged"
    if not isinstance(data, dict) or not isinstance(data.get("custom_toolchains", []), list):
        return _defaults(), "damaged"
    data.setdefault("custom_toolchains", [])
    data.setdefault("default_toolchain", None)
    return data, None


def load() -> dict:
    """Return the stored settings, or defaults when the file is missing, damaged or unreadable."""
    with _lock:
        return _read()[0]


def _backup_bad_file() -> None:
    """Keep an unreadable settings file as ``cortexlab_config.json.bad-<time>`` instead of overwriting it."""
    backup = CONFIG_FILE.with_name(f"{CONFIG_FILE.name}.bad-{time.strftime('%Y%m%d-%H%M%S')}")
    try:
        os.replace(CONFIG_FILE, backup)
        print(f"Plik konfiguracji był uszkodzony; zachowano go jako {backup}")
    except OSError as exc:
        print("Nie udało się zachować uszkodzonej konfiguracji:", exc)


def save(cfg: dict) -> OSError | None:
    """Write settings next to the application. A read-only install only logs a warning (the error is returned)."""
    with _lock:
        if CONFIG_FILE.exists() and _read()[1] == "damaged":
            _backup_bad_file()
        tmp = CONFIG_FILE.with_name(f".{CONFIG_FILE.name}.{os.getpid()}.{threading.get_ident()}.tmp")
        try:
            with open(tmp, "w", encoding="utf-8") as f:
                f.write(json.dumps(cfg, indent=2, ensure_ascii=False))
                f.flush()
                os.fsync(f.fileno())
            for attempt in range(5):
                try:
                    os.replace(tmp, CONFIG_FILE)
                    break
                except PermissionError:  # Windows: another program (antivirus, a second CortexLab) has it open
                    if attempt == 4:
                        raise
                    time.sleep(0.05)
        except OSError as exc:
            print("Nie udało się zapisać konfiguracji:", exc)
            with contextlib.suppress(OSError):
                tmp.unlink()
            return exc
        return None


@contextlib.contextmanager
def edit() -> Iterator[dict]:
    """``with settings.edit() as cfg: cfg[...] = ...`` saves the change; an exception in the block saves nothing.

    A settings file that exists but cannot be read (permissions, locked by another program) is never replaced
    with defaults: ``RuntimeError``. A change that cannot be saved is a ``RuntimeError`` too (the UI shows it).
    """
    with _lock:
        cfg, problem = _read()
        if problem and problem != "damaged":
            raise RuntimeError(f"Nie mogę odczytać konfiguracji {CONFIG_FILE}: {problem}")
        yield cfg
        failed = save(cfg)
        if failed is not None:
            raise RuntimeError(
                f"Nie mogę zapisać ustawień w {CONFIG_FILE} ({failed.strerror or failed}). Zmiana nie została "
                "zachowana. Przenieś folder CortexLab tam, gdzie masz prawo zapisu (np. do Dokumentów)."
            )
