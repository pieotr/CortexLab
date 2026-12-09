"""Cortex-M cores known to the helper and their compiler options.

The timing models for the same cores live in ``ui/js/emu/timing.js``.
"""

from __future__ import annotations

CORES: dict[str, dict] = {
    "m0": {"cpu": "cortex-m0", "fpu": None, "name": "Cortex-M0", "arch": "armv6-m"},
    "m0p": {"cpu": "cortex-m0plus", "fpu": None, "name": "Cortex-M0+", "arch": "armv6-m"},
    "m3": {"cpu": "cortex-m3", "fpu": None, "name": "Cortex-M3", "arch": "armv7-m"},
    "m4": {"cpu": "cortex-m4", "fpu": "fpv4-sp-d16", "name": "Cortex-M4F", "arch": "armv7e-m"},
    "m33": {"cpu": "cortex-m33", "fpu": "fpv5-sp-d16", "name": "Cortex-M33", "arch": "armv8-m.main"},
    "m7": {"cpu": "cortex-m7", "fpu": "fpv5-d16", "name": "Cortex-M7", "arch": "armv7e-m"},
    # FPU + Helium (MVE) come from -mcpu: GCC gets -mfpu=auto, clang no -mfpu at all (see flags.cpu_flags)
    "m55": {"cpu": "cortex-m55", "fpu": "auto", "name": "Cortex-M55", "arch": "armv8.1-m.main"},
}

#: ``-mcpu`` value found in a project -> closest timing model.
CPU_TO_CORE: dict[str, str] = {
    "cortex-m0": "m0",
    "cortex-m0.small-multiply": "m0",
    "cortex-m1": "m0",
    "cortex-m0plus": "m0p",
    "cortex-m0plus.small-multiply": "m0p",
    "cortex-m23": "m0p",
    "cortex-m3": "m3",
    "cortex-m4": "m4",
    "cortex-m7": "m7",
    "cortex-m33": "m33",
    "cortex-m33+nodsp": "m33",
    "cortex-m35p": "m33",
    "cortex-m55": "m55",
    "cortex-m85": "m7",
}
