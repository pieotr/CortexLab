"""Entry point for ``python -m cortexlab``."""

import sys

if sys.version_info < (3, 10):  # noqa: UP036 (before importing modules that need 3.10)
    sys.exit(
        f"CortexLab wymaga Pythona 3.10 lub nowszego, a uruchomiono {sys.version.split()[0]}. "
        "Zainstaluj nowszy Python z https://www.python.org/ i uruchom CortexLab jeszcze raz."
    )

from .cli import main

raise SystemExit(main())
