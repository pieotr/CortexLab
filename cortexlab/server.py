"""HTTP server: static UI files and the JSON API used by the browser.

The server listens on 127.0.0.1 only. Requests must carry a local ``Host`` header (protection
against DNS rebinding) and every POST must come from the CortexLab page itself: the
``X-CortexLab: 1`` header plus a same-origin ``Origin`` (protection against CSRF from other
web pages).
"""

from __future__ import annotations

import http.server
import json
import math
import os
import socketserver
import stat
import string
import sys
import traceback
import urllib.parse
from pathlib import Path

from . import __version__, accuracy, cmsis, projects, provision, settings, validate
from .build import fragment_build
from .cores import CORES
from .jobs import JOBS, error_text, start
from .paths import IS_WIN, RUNTIME_DIR, UI_DIR, WORK_DIR
from .selftest import run_selftest
from .toolchains import check_custom_path, detect, same_custom_path

MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".h": "text/plain; charset=utf-8",
    ".c": "text/plain; charset=utf-8",
    ".ld": "text/plain; charset=utf-8",
    ".elf": "application/octet-stream",
}
LOCAL_HOSTS = ("127.0.0.1", "localhost", "::1")
MAX_READ_BYTES = 2_000_000
MAX_LISTED = 500
#: Largest accepted request body (sources of every variant of a comparison fit many times over).
MAX_BODY_BYTES = 64 << 20


def _inside(base: Path, path: Path) -> bool:
    return path == base or base in path.parents


def _served(base: Path, rel: str) -> Path | None:
    """File ``rel`` under ``base`` (links resolved), or ``None`` for a path outside it, a folder or a bad name."""
    try:
        file = (base / rel).resolve()
        return file if _inside(base, file) and file.is_file() else None
    except (OSError, ValueError):  # e.g. a NUL byte in the name
        return None


def json_safe(obj):
    """``obj`` with NaN and infinities replaced by ``None``: JSON has no such numbers and the browser would
    reject the whole answer."""
    if isinstance(obj, float):
        return obj if math.isfinite(obj) else None
    if isinstance(obj, dict):
        return {k: json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [json_safe(v) for v in obj]
    return obj


def status(refresh: bool = False) -> dict:
    toolchains = detect(force=refresh)
    prov = JOBS.get(provision.CURRENT["job"] or "")
    cfg = settings.load()
    return {
        "ok": True,
        "version": __version__,
        "toolchains": toolchains,
        "default_toolchain": cfg.get("default_toolchain"),
        "custom_toolchains": cfg["custom_toolchains"],
        "platform": sys.platform,
        "host": provision.arm_host()[0],
        "cores": CORES,
        "workdir": str(WORK_DIR),
        "gcc": any(t["kind"] == "gcc" for t in toolchains),
        "xpack": provision.xpack_platform(),
        "provision": prov.to_json() if prov else None,
        "cmsis": cmsis.status(),
        "host_cc": accuracy.host_cc(),
        "cpus": os.cpu_count() or 1,
    }


def windows_drives(exists=os.path.isdir) -> list[str]:
    """Drive letters A: to Z: that exist (network and removable drives often have letters past J:)."""
    found = []
    for letter in string.ascii_uppercase:
        try:
            if exists(f"{letter}:/"):
                found.append(f"{letter}:/")
        except OSError:
            continue
    return found


def _is_dir(entry: Path) -> bool:
    try:
        return entry.is_dir()
    except OSError:  # e.g. no permission to look at the entry
        return False


def list_dir(body: dict) -> dict:
    """Folder browser for the project/toolchain pickers (hidden entries are skipped)."""
    raw = body.get("path")
    if raw is not None and not isinstance(raw, str):
        raise validate.RequestError("Ścieżka folderu musi być tekstem.")
    if IS_WIN and not raw:
        return {"path": "", "dirs": windows_drives(), "files": []}
    path = Path(validate.path(body, "folder") if raw else Path.home()).expanduser().resolve()
    if not path.is_dir():
        raise RuntimeError(f"Folder {path} nie istnieje albo nie jest folderem. Wybierz inny.")
    try:
        names = sorted(path.iterdir(), key=lambda e: e.name.lower())
    except PermissionError as exc:
        raise RuntimeError(f"Brak uprawnień do odczytu folderu {path}. Wybierz inny folder.") from exc
    dirs, files = [], []
    for entry in names:
        if not entry.name.startswith("."):
            (dirs if _is_dir(entry) else files).append(entry.name)
    try:
        is_project = (path / "CMakeLists.txt").exists() and bool(projects.find_compile_commands(path))
    except OSError:
        is_project = False
    return {
        "path": str(path),
        "parent": str(path.parent),
        "dirs": dirs[:MAX_LISTED],
        "files": files[:MAX_LISTED],
        "is_project": is_project,
    }


def read_file(body: dict) -> dict:
    """Text of a source file for the UI (regular files only: a FIFO or /dev/zero would block or never end).

    ``probe``: the UI only tries a path from the debug info of an ELF (the file may be gone or on another computer);
    a missing or non-regular file then gives ``{"text": None}`` instead of an error, so no failed request is logged.
    """
    path = Path(validate.path(body, "ścieżkę pliku")).expanduser().resolve()
    probe = bool(body.get("probe"))
    try:
        st = path.stat()
    except (FileNotFoundError, NotADirectoryError, PermissionError) as exc:
        if probe:
            return {"path": str(path), "text": None}
        raise RuntimeError(f"Nie ma pliku {path}.") from exc
    if not stat.S_ISREG(st.st_mode):
        if probe:
            return {"path": str(path), "text": None}
        raise RuntimeError(f"{path} nie jest zwykłym plikiem.")
    if st.st_size > MAX_READ_BYTES:
        raise RuntimeError(f"Plik {path} jest za duży (ponad {MAX_READ_BYTES // 1_000_000} MB).")
    with open(path, "rb") as f:
        data = f.read(MAX_READ_BYTES + 1)
    if len(data) > MAX_READ_BYTES:  # grew after stat()
        raise RuntimeError(f"Plik {path} jest za duży (ponad {MAX_READ_BYTES // 1_000_000} MB).")
    text = data.decode("utf-8", errors="replace").replace("\r\n", "\n").replace("\r", "\n")  # as read_text()
    return {"path": str(path), "text": text}


def add_toolchain(body: dict) -> dict:
    """Save a custom GCC path; it is checked first, so a path that does not work is never stored."""
    path = check_custom_path(str(body.get("path") or "").strip().strip('"'))
    with settings.edit() as cfg:
        if not any(same_custom_path(entry, path) for entry in cfg["custom_toolchains"]):
            cfg["custom_toolchains"].append(path)
    return {"toolchains": detect(force=True)}


def remove_toolchain(body: dict) -> dict:
    """Forget a custom GCC path: ``{"path"}`` as stored, as typed or as the ``path`` of a detected toolchain.

    Also works for a stored path that no longer runs (it is not in the toolchain list, but in ``/api/status`` →
    ``custom_toolchains``). A default toolchain that disappears with it stops being the default.
    """
    path = str(body.get("path") or "").strip().strip('"')
    if not path:
        raise RuntimeError("Podaj ścieżkę kompilatora do usunięcia.")
    before = {t["id"] for t in detect()}
    with settings.edit() as cfg:
        removed = [e for e in cfg["custom_toolchains"] if same_custom_path(e, path)]
        if not removed:
            raise RuntimeError(f"Ścieżki {path} nie ma na liście własnych kompilatorów.")
        cfg["custom_toolchains"] = [e for e in cfg["custom_toolchains"] if e not in removed]
    toolchains = detect(force=True)
    if settings.load().get("default_toolchain") in before - {t["id"] for t in toolchains}:
        with settings.edit() as cfg:
            cfg["default_toolchain"] = None
    return {"removed": removed, "toolchains": toolchains}


def set_default_toolchain(body: dict) -> dict:
    """Remember the toolchain chosen in the UI (``id`` of a detected toolchain; empty or ``null`` forgets it)."""
    tc_id = body.get("id") or None
    if tc_id is not None and (not isinstance(tc_id, str) or not any(t["id"] == tc_id for t in detect())):
        raise validate.RequestError(
            f"Nie ma kompilatora o identyfikatorze {tc_id!r}. Odśwież listę kompilatorów w Ustawieniach i wybierz "
            "jeden z niej."
        )
    with settings.edit() as cfg:
        cfg["default_toolchain"] = tc_id
    return {"ok": True}


def start_download(body: dict) -> dict:
    """Start the GCC download (one at a time). Only the built-in, checked sources are used: the UI cannot name
    another address, so a script in the page could not make the helper fetch and run a program of its choice."""
    current = JOBS.get(provision.CURRENT["job"] or "")
    if current and current.state == "running":
        return current.to_json()
    job = start("download", provision.download_toolchain, {"make_default": body.get("make_default", True) is not False})
    provision.CURRENT["job"] = job.id
    return job.to_json()


POST_ROUTES = {
    "/api/build/fragment": lambda body: start("fragment", fragment_build, body).to_json(),
    "/api/project/scan": lambda body: projects.scan_project(body.get("path")),
    "/api/project/build": lambda body: start("project", projects.project_build, body).to_json(),
    "/api/project/bench": lambda body: start("project-bench", projects.project_bench, body).to_json(),
    "/api/toolchains/download": start_download,
    "/api/toolchains/selftest": lambda body: start("selftest", run_selftest, body).to_json(),
    "/api/toolchains/add": add_toolchain,
    "/api/toolchains/remove": remove_toolchain,
    "/api/toolchains/default": set_default_toolchain,
    "/api/fs/list": list_dir,
    "/api/fs/read": read_file,
    "/api/acc/check": lambda body: start("acc-check", accuracy.check, body).to_json(),
    "/api/acc/run": lambda body: start("acc", accuracy.run_job, body).to_json(),
    "/api/acc/drop": accuracy.drop,
}


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = "CortexLab/" + __version__
    #: Seconds a connection may stay silent (a client that never sends its body must not hold a thread forever).
    timeout = 300

    def log_message(self, fmt, *args):
        if os.environ.get("CORTEXLAB_VERBOSE"):
            super().log_message(fmt, *args)

    # ---- responses
    def _send(self, code: int, body: bytes, ctype: str = "application/json") -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, obj, code: int = 200) -> None:
        try:
            text = json.dumps(obj, ensure_ascii=False, allow_nan=False)
        except ValueError:  # NaN or infinity somewhere
            text = json.dumps(json_safe(obj), ensure_ascii=False, allow_nan=False)
        self._send(code, text.encode("utf-8"))

    def _text(self, code: int, text: str) -> None:
        self._send(code, text.encode(), "text/plain; charset=utf-8")

    def _file(self, path: Path, default_type: str = "application/octet-stream") -> None:
        self._send(200, path.read_bytes(), MIME.get(path.suffix, default_type))

    # ---- request checks
    def _host_ok(self) -> bool:
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0].strip("[]")
        return host in LOCAL_HOSTS

    def _origin_ok(self) -> bool:
        if self.headers.get("X-CortexLab") != "1":
            return False
        origin = self.headers.get("Origin")
        if not origin:
            return True
        try:
            parsed = urllib.parse.urlparse(origin)
            # the page itself is http://; "null" (a file:// page, a sandboxed frame) has no host and is refused
            local = parsed.scheme == "http" and parsed.hostname in LOCAL_HOSTS
            return local and parsed.port == self.server.server_address[1]
        except ValueError:  # e.g. a port outside 0-65535
            return False

    def _body_length(self) -> int | None:
        """``Content-Length`` of a POST, or ``None`` after an error response (the body is not read)."""
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = -1
        if length < 0:
            self.close_connection = True
            self._json({"error": "niepoprawny nagłówek Content-Length"}, 400)
            return None
        if length > MAX_BODY_BYTES:
            self.close_connection = True
            self._json({"error": f"żądanie za duże (limit {MAX_BODY_BYTES >> 20} MB)"}, 413)
            return None
        return length

    def _body(self, length: int) -> dict:
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8")) if length else {}
        except ValueError as exc:  # also UnicodeDecodeError
            raise RuntimeError(f"treść żądania nie jest poprawnym JSON-em ({exc})") from exc
        if not isinstance(body, dict):
            raise RuntimeError("treść żądania musi być obiektem JSON")
        return body

    # ---- GET: status, jobs, files, static UI
    def do_GET(self):
        if not self._host_ok():
            return self._text(403, "forbidden")
        url = urllib.parse.urlparse(self.path)
        path = url.path
        try:
            if path == "/api/status":
                return self._json(status(refresh=bool(urllib.parse.parse_qs(url.query).get("refresh"))))
            if path.startswith("/api/jobs/"):
                job = JOBS.get(path.rsplit("/", 1)[-1])
                return self._json(job.to_json()) if job else self._json({"error": "brak zadania"}, 404)
            if path.startswith("/api/files/"):
                parts = path.split("/", 4)
                job = JOBS.get(parts[3]) if len(parts) == 5 else None
                file = job.files.get(urllib.parse.unquote(parts[4])) if job else None
                return self._file(Path(file)) if file else self._text(404, "not found")
            if path.startswith("/runtime/"):
                file = _served(RUNTIME_DIR, urllib.parse.unquote(path[len("/runtime/") :]))
                return self._file(file, "text/plain; charset=utf-8") if file else self._text(404, "not found")
            rel = "index.html" if path in ("/", "") else urllib.parse.unquote(path.lstrip("/"))
            file = _served(UI_DIR, rel)
            return self._file(file) if file else self._text(404, "not found")
        except Exception as exc:  # report, keep serving
            return self._json({"error": error_text(exc)}, 500)

    # ---- POST: API calls from the UI
    def do_POST(self):
        if not self._host_ok() or not self._origin_ok():
            self.close_connection = True  # the body is not read
            return self._text(403, "forbidden")
        length = self._body_length()
        if length is None:
            return None
        url = urllib.parse.urlparse(self.path)
        path = url.path
        try:
            if path == "/api/acc/blob":  # dane trybu dokładności: surowe bajty, nie JSON
                q = urllib.parse.parse_qs(url.query)
                data = self.rfile.read(length) if length else b""
                try:
                    offset = int((q.get("offset") or ["0"])[0])
                except ValueError as exc:
                    raise RuntimeError("niepoprawny parametr offset") from exc
                sid = (q.get("sid") or [""])[0]
                return self._json(accuracy.put_blob(sid, (q.get("name") or [""])[0], offset, data))
            body = self._body(length)
            route = POST_ROUTES.get(path)
            if route:
                return self._json(route(body))
            if path.startswith("/api/jobs/") and path.endswith("/cancel"):
                job = JOBS.get(path.split("/")[-2])
                if job:
                    job.cancel = True
                return self._json({"ok": bool(job)})
            return self._json({"error": "nieznany endpoint"}, 404)
        except Exception as exc:  # errors go back to the UI as JSON
            return self._json({"error": error_text(exc), "trace": traceback.format_exc()[-1500:]}, 400)


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    # Windows: SO_REUSEADDR pozwala zająć port używany przez inny proces (druga kopia CortexLab
    # dostawałaby część żądań), więc tam bind() ma się nie udać i bind() szuka następnego portu.
    allow_reuse_address = not IS_WIN


def bind(port: int, attempts: int = 20) -> Server:
    """Bind to the first free port in ``port … port + attempts - 1`` on 127.0.0.1."""
    if not 1 <= port <= 65535 - attempts + 1:
        raise OSError(f"Niepoprawny port {port}: podaj liczbę od 1 do {65535 - attempts + 1} (np. --port 8765).")
    for candidate in range(port, port + attempts):
        try:
            return Server(("127.0.0.1", candidate), Handler)
        except OSError:
            continue
    raise OSError(
        f"Nie mogę otworzyć żadnego portu {port}–{port + attempts - 1}: są zajęte albo zablokowane. Zamknij inne "
        "kopie CortexLab albo podaj inny port, np. python -m cortexlab --port 9100."
    )
