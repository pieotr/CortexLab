"""Persistent user settings (custom toolchain paths, default toolchain)."""

from __future__ import annotations

import json

from .paths import CONFIG_FILE

_DEFAULTS = {"custom_toolchains": [], "default_toolchain": None}


def load() -> dict:
    """Return the stored settings, or defaults when the file is missing or unreadable."""
    try:
        data = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return dict(_DEFAULTS, custom_toolchains=[])
    data.setdefault("custom_toolchains", [])
    data.setdefault("default_toolchain", None)
    return data


def save(cfg: dict) -> None:
    """Write settings next to the application. A read-only install only logs a warning."""
    try:
        CONFIG_FILE.write_text(json.dumps(cfg, indent=2, ensure_ascii=False), encoding="utf-8")
    except OSError as exc:
        print("Nie udało się zapisać konfiguracji:", exc)
