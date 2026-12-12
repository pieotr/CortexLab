"""Command line: start the local server (default) or download GCC (``--get-gcc``)."""

from __future__ import annotations

import argparse
import signal
import threading
import time
import webbrowser

from . import __version__, paths, procs, provision
from .jobs import POOL, Job, prune, start
from .paths import WORK_DIR
from .server import bind
from .toolchains import detect


def _parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(
        prog="python -m cortexlab", description="CortexLab: symulator Cortex-M, porównanie kompilacji i model potoku"
    )
    ap.add_argument("--port", type=int, default=8765, help="pierwszy port do wypróbowania (domyślnie 8765)")
    ap.add_argument("--no-browser", action="store_true", help="nie otwieraj przeglądarki")
    ap.add_argument(
        "--get-gcc",
        action="store_true",
        help="pobierz GCC (xPack, z weryfikacją SHA-256) do folderu toolchains/ i zakończ",
    )
    ap.add_argument("--version", action="version", version=f"CortexLab {__version__}")
    return ap


def _download_gcc() -> int:
    print("Pobieram GCC (xPack, ok. 150–300 MB) do folderu toolchains/ …")
    job: Job = start("download", provision.download_toolchain, {})
    provision.CURRENT["job"] = job.id
    last = -1
    while job.state == "running":
        pct = int(100 * job.done / job.total) if job.total > 1 else 0
        if pct != last and pct % 5 == 0:
            print(f"  {pct:3d}%  ({job.done >> 20} MB)", flush=True)
            last = pct
        time.sleep(0.5)
    if job.state == "done":
        print("GCC gotowy: " + str((job.result or {}).get("version", "")))
        return 0
    print("Pobieranie GCC nie powiodło się: " + str(job.error))
    return 1


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    try:
        WORK_DIR.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        print(
            f"Nie mogę utworzyć folderu roboczego {WORK_DIR} ({exc.strerror or exc}). Wskaż inny folder zmienną "
            "CORTEXLAB_WORK, np. CORTEXLAB_WORK=~/cortexlab-work python3 -m cortexlab."
        )
        return 1
    if paths.WORK_DIR_WARNING:
        print(paths.WORK_DIR_WARNING)
    prune()  # job folders left by earlier runs
    if args.get_gcc:
        try:
            return _download_gcc()
        except KeyboardInterrupt:
            print("\nPrzerwano.")
            return procs.STOPPED
    try:
        srv = bind(args.port)
    except OSError as exc:
        print(exc)
        return 1
    url = f"http://127.0.0.1:{srv.server_address[1]}/"
    print(f"CortexLab {__version__} działa: {url}")
    toolchains = detect(force=True)
    for tc in toolchains:
        print(f"  toolchain: {tc['banner']}  [{tc['source']}]")
    if not any(tc["kind"] == "gcc" for tc in toolchains):
        print("  Nie znaleziono arm-none-eabi-gcc. W aplikacji: Ustawienia → „Wskaż GCC” albo „Pobierz GCC”.")
        print("  (Z wiersza poleceń: python -m cortexlab --get-gcc)")
    if not args.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    if threading.current_thread() is threading.main_thread() and hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _terminate)  # kill/systemctl stop: the same clean exit as Ctrl+C
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nKoniec.")
    finally:
        srv.server_close()
        _stop_builds()
    return 0


def _terminate(_signum, _frame) -> None:
    raise KeyboardInterrupt


def _stop_builds() -> None:
    """Drop queued compiler calls and kill the running ones, so exiting does not wait for the builds."""
    POOL.shutdown(wait=False, cancel_futures=True)
    procs.stop_all()
