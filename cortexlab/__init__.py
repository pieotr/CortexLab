"""CortexLab: local helper for the Cortex-M optimisation lab.

The helper is a small HTTP server built only on the Python standard library. It finds or
installs an ``arm-none-eabi`` toolchain, compiles the configuration matrix requested by the
browser UI and serves the resulting ELF files. Emulation and the timing model run in the
browser (``ui/js/emu``).

Run it with ``python -m cortexlab``.
"""

__version__ = "2.1.0"
