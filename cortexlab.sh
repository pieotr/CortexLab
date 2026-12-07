#!/bin/sh
# CortexLab - start on Linux/macOS (requires Python 3.10+)
cd "$(dirname "$0")" || exit 1
if command -v python3 >/dev/null 2>&1; then exec python3 -m cortexlab "$@"; fi
exec python -m cortexlab "$@"
