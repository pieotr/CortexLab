"""Optional, user-triggered download of the GNU Arm toolchain.

Nothing is downloaded automatically: the UI button ("Pobierz GCC") or ``--get-gcc`` start it.
The primary source is the xPack build of arm-none-eabi-gcc (GitHub releases, verified with the
SHA-256 sums below); the official Arm archives are the fallback.
"""

from __future__ import annotations

import hashlib
import platform
import re
import shutil
import sys
import tarfile
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

from . import __version__, settings
from .jobs import Job
from .paths import EXE, IS_WIN, TOOLCHAIN_DIR
from .procs import run
from .toolchains import detect

XPACK_URL = (
    "https://github.com/xpack-dev-tools/arm-none-eabi-gcc-xpack/releases/download/"
    "v{ver}/xpack-arm-none-eabi-gcc-{ver}-{plat}"
)
XPACK_SHA256 = {
    "15.2.1-1.1": {
        "win32-x64.zip": "bae6a3d1667697ce750c3b13d6d26d80973ecedc2cc87bf04869e83447fd93ea",
        "linux-x64.tar.gz": "da6a49ad4003944b823c6c93702a8787c922ab34bd7e918ec0eaf6933a9b1ff6",
        "linux-arm64.tar.gz": "67980c7990eba7bb7ffdf39699102effd70889f5ac427be19a8c8a6c5fab2972",
        "darwin-x64.tar.gz": "5be906a5194c3173e145a58048e5607ffff947773237802b93e55e23c415f1b6",
        "darwin-arm64.tar.gz": "574082d35e49a2bcbdc355836b2a3ae5e5bb3b9456c9f5e37177db2ab4aad870",
    },
    "14.2.1-1.1": {
        "win32-x64.zip": "0b2d496b383ba578182eb57b3f7d35ff510e36eda56257883b902fa07c3bba55",
        "linux-x64.tar.gz": "ed8c7d207a85d00da22b90cf80ab3b0b2c7600509afadf6b7149644e9d4790a6",
        "linux-arm64.tar.gz": "a1ac95c8d9347020d61e387e644a2c1806556b77162958a494d2f5f3d5fe7053",
        "darwin-x64.tar.gz": "b5bf8d5af099fd464d1543e5b8901308fb64116fa7a244426cacf4ff1b882fc7",
        "darwin-arm64.tar.gz": "f52ea3760c53b25d726a7345be60a210736293db85f92daa39d1d22d34e2c995",
    },
}
#: Official Arm archives. Arm publishes the SHA-256 of each next to it (``<archive>.sha256asc``): it is checked
#: when it can be read (see ``_published_sha256``).
ARM_DOWNLOADS = [
    (
        "14.2.rel1",
        "https://developer.arm.com/-/media/Files/downloads/gnu/14.2.rel1/binrel/"
        "arm-gnu-toolchain-14.2.rel1-{host}-arm-none-eabi.{ext}",
    ),
    (
        "13.3.rel1",
        "https://developer.arm.com/-/media/Files/downloads/gnu/13.3.rel1/binrel/"
        "arm-gnu-toolchain-13.3.rel1-{host}-arm-none-eabi.{ext}",
    ),
]

#: The download job currently shown in the UI (one at a time).
CURRENT: dict[str, str | None] = {"job": None}


def xpack_platform() -> str | None:
    """xPack archive suffix for this host, or ``None`` when xPack has no build for it."""
    machine = platform.machine().lower()
    arm = machine in ("arm64", "aarch64")
    if IS_WIN:
        return "win32-x64.zip" if ("64" in machine or machine in ("amd64", "x86_64")) else None
    if sys.platform == "darwin":
        return "darwin-arm64.tar.gz" if arm else "darwin-x64.tar.gz"
    if sys.platform.startswith("linux"):
        return "linux-arm64.tar.gz" if arm else "linux-x64.tar.gz"
    return None


def arm_host() -> tuple[str, str]:
    """Host name and archive extension used by the official Arm toolchain downloads."""
    machine = platform.machine().lower()
    if IS_WIN:
        return ("mingw-w64-x86_64" if "64" in machine or machine in ("amd64", "x86_64") else "mingw-w64-i686"), "zip"
    if sys.platform == "darwin":
        return ("darwin-arm64" if machine in ("arm64", "aarch64") else "darwin-x86_64"), "tar.xz"
    return ("aarch64" if machine in ("arm64", "aarch64") else "x86_64"), "tar.xz"


def safe_extract(archive: Path, target: Path) -> None:
    """Extract a zip/tar archive, refusing members that would land outside ``target``."""
    target.mkdir(parents=True, exist_ok=True)
    root = target.resolve()

    def check(name: str) -> None:
        dest = (target / name).resolve()
        if dest != root and root not in dest.parents:
            raise RuntimeError("Niebezpieczna ścieżka w archiwum: " + name)

    if archive.name.endswith(".zip"):
        with zipfile.ZipFile(archive) as zf:
            for member in zf.infolist():
                check(member.filename)
            zf.extractall(target)
        return
    with tarfile.open(archive, "r:*") as tf:
        if hasattr(tarfile, "data_filter"):  # Python 3.12+ (and security backports)
            tf.extractall(target, filter="data")
            return

        def checked():
            # Checked one by one just before extraction: resolve() then follows the links already on disk, so a
            # chain of links cannot lead a later member outside the folder.
            for member in tf.getmembers():
                if not (member.isfile() or member.isdir() or member.issym() or member.islnk()):
                    raise RuntimeError("Niedozwolony typ pliku w archiwum: " + member.name)
                check(member.name)
                if member.issym():  # relative to the link's own folder
                    check(str(Path(member.name).parent / member.linkname))
                elif member.islnk():  # hard links name a member, relative to the archive root
                    check(member.linkname)
                yield member

        tf.extractall(target, members=checked())


def _fetch(job: Job, url: str, dest: Path) -> str:
    """Download ``url`` to ``dest`` with progress and cancellation; return its SHA-256."""
    digest = hashlib.sha256()
    job.done = 0
    request = urllib.request.Request(url, headers={"User-Agent": "CortexLab/" + __version__})
    with urllib.request.urlopen(request, timeout=60) as response, open(dest, "wb") as out:
        expected = int(response.headers.get("Content-Length") or 0)
        job.total = expected or 1
        while chunk := response.read(1 << 20):
            if job.cancel:
                raise RuntimeError("przerwane przez użytkownika")
            out.write(chunk)
            digest.update(chunk)
            job.done += len(chunk)
    # http.client ends a body cut short by the server with an empty read, not an exception
    if expected and job.done != expected:
        raise RuntimeError(f"połączenie przerwane: pobrano {job.done} z {expected} bajtów")
    return digest.hexdigest()


def _published_sha256(url: str) -> str | None:
    """SHA-256 that Arm publishes next to an archive (``<url>.sha256asc``: ``<hash>  <name>``), or ``None``."""
    request = urllib.request.Request(url + ".sha256asc", headers={"User-Agent": "CortexLab/" + __version__})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            text = response.read(4096).decode("ascii", errors="replace")
    except (OSError, ValueError):
        return None
    found = re.search(r"\b[0-9a-fA-F]{64}\b", text)
    return found.group(0).lower() if found else None


def _candidates(req: dict) -> list[tuple[str, str, str | None]]:
    if req.get("url"):
        return [("custom", req["url"], None)]
    found = []
    plat = xpack_platform()
    if plat:
        found += [
            ("xpack-" + ver, XPACK_URL.format(ver=ver, plat=plat), sums[plat])
            for ver, sums in XPACK_SHA256.items()
            if plat in sums
        ]
    host, ext = arm_host()
    found += [("arm-" + ver, template.format(host=host, ext=ext), None) for ver, template in ARM_DOWNLOADS]
    return found


def _make_executable(root: Path, gcc: Path) -> None:
    folders = {gcc.parent} | {p.parent for p in root.glob("**/libexec/gcc/arm-none-eabi/*/*")}
    for folder in folders:
        for path in folder.iterdir():
            if path.is_file():
                path.chmod(path.stat().st_mode | 0o111)


def _install(partial: Path, target: Path) -> None:
    """Put the checked ``partial`` folder in place of ``target`` (an older copy is removed only afterwards)."""
    old = target.with_name(target.name + ".old")
    shutil.rmtree(old, ignore_errors=True)
    if target.exists():
        target.rename(old)
    try:
        partial.rename(target)
    except OSError:
        if old.exists() and not target.exists():
            old.rename(target)
        raise
    shutil.rmtree(old, ignore_errors=True)


def download_toolchain(job: Job, req: dict) -> dict:
    """Download, verify, extract and register ``arm-none-eabi-gcc`` under ``toolchains/``.

    The archive is unpacked into ``<name>.partial`` and renamed only after the compiler runs, so a failed or
    interrupted download never leaves a half-unpacked toolchain that detection would list.
    """
    TOOLCHAIN_DIR.mkdir(parents=True, exist_ok=True)
    errors = []
    for name, url, sha in _candidates(req):
        job.add_log(f"Pobieram {url}")
        archive = TOOLCHAIN_DIR / Path(urllib.parse.urlparse(url).path).name
        target = TOOLCHAIN_DIR / name
        partial = target.with_name(name + ".partial")
        try:
            got = _fetch(job, url, archive)
            if not sha and name.startswith("arm-"):
                sha = _published_sha256(url)
                if not sha:
                    job.add_log(f"Arm nie podał sumy SHA-256 ({url}.sha256asc): archiwum bez sprawdzenia sumy.")
            if sha:
                if got != sha:
                    raise RuntimeError(f"niezgodna suma SHA-256 ({got[:12]}… zamiast {sha[:12]}…)")
                job.add_log("Suma SHA-256 zgodna.")
            job.add_log("Rozpakowuję…")
            shutil.rmtree(partial, ignore_errors=True)
            safe_extract(archive, partial)
            archive.unlink(missing_ok=True)
            gcc = next(partial.glob("**/bin/arm-none-eabi-gcc" + EXE), None)
            if not gcc:
                raise RuntimeError("w archiwum nie ma arm-none-eabi-gcc")
            if not IS_WIN:
                _make_executable(partial, gcc)
            code, out, _ = run([str(gcc), "--version"], timeout=20)
            if code != 0:
                raise RuntimeError("pobrany kompilator nie uruchamia się na tym systemie")
            banner = out.splitlines()[0].strip() if out else str(gcc)
            _install(partial, target)
            gcc = target / gcc.relative_to(partial)
            new = next((t for t in detect(force=True) if Path(t["path"]).resolve() == gcc.resolve()), None)
            try:  # the compiler is installed either way
                with settings.edit() as cfg:
                    if new and (req.get("make_default", True) or not cfg.get("default_toolchain")):
                        cfg["default_toolchain"] = new["id"]
            except RuntimeError as exc:
                job.add_log(f"Nie ustawiono go jako domyślnego: {exc}")
            job.add_log("Gotowe: " + banner)
            return {"ok": True, "path": str(gcc), "version": banner, "id": new["id"] if new else None}
        except Exception as exc:  # try the next source, report all failures at the end
            archive.unlink(missing_ok=True)
            shutil.rmtree(partial, ignore_errors=True)
            errors.append(f"{name}: {exc}")
            job.add_log(f"Nie udało się ({exc}).")
            if job.cancel:
                break
    raise RuntimeError(
        "Pobieranie nie powiodło się: "
        + " | ".join(errors)
        + ". Możesz pobrać GCC ręcznie (xPack lub Arm GNU Toolchain) i wskazać folder bin w Ustawieniach."
    )
