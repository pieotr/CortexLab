"""Checks of request bodies sent by the UI.

Requests carry what the user typed and what a project file brought in (an exported project can be edited by hand
before it is imported), so a field of the wrong type must give a message that says what is wrong and what to do,
not a Python error such as ``'variants'`` or ``unhashable type: 'list'``.
"""

from __future__ import annotations

#: Added to messages about fields that come from project files.
FIX_FILE = "Jeśli projekt pochodzi z pliku, popraw ten plik i zaimportuj go jeszcze raz."
#: Longest identifier of a variant or configuration (they become folder and file names).
MAX_ID = 200


class RequestError(RuntimeError):
    """A request field is missing or has the wrong type (the message is shown in the UI)."""


def _fail(text: str, from_file: bool = True) -> RequestError:
    return RequestError(f"{text} {FIX_FILE}" if from_file else text)


def path(body: dict, what: str, key: str = "path") -> str:
    """Non-empty path typed or chosen in the UI (``~`` is expanded by the caller)."""
    value = body.get(key)
    if not isinstance(value, str) or not value.strip():
        raise _fail(f"Podaj {what}.", from_file=False)
    if "\0" in value:
        raise _fail(f"Ścieżka {value!r} zawiera znak NUL. Podaj {what} bez niego.", from_file=False)
    return value.strip()


def ident(value, what: str) -> str:
    """Identifier of a variant or configuration: text or a whole number, as text."""
    if isinstance(value, bool) or not isinstance(value, (str, int)) or str(value) == "":
        raise _fail(f"Identyfikator {what} musi być niepustym tekstem (jest: {_shown(value)}).")
    text = str(value)
    if len(text) > MAX_ID:
        raise _fail(f"Identyfikator {what} „{text[:40]}…” jest za długi (ponad {MAX_ID} znaków).")
    return text


def items(body: dict, key: str, what: str) -> list[dict]:
    """``body[key]``: a list of objects."""
    value = body.get(key)
    if not isinstance(value, list) or not all(isinstance(x, dict) for x in value):
        raise _fail(f"Pole „{key}” musi być listą {what} (jest: {_shown(value)}).")
    return value


def files(value, what: str) -> dict[str, str]:
    """``{file name: text}``; ``None`` is an empty set of files."""
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise _fail(f"Pliki {what} muszą być obiektem „nazwa pliku: tekst” (jest: {_shown(value)}).")
    for name, text in value.items():
        if not name.strip():
            raise _fail(f"Plik {what} ma pustą nazwę.")
        if not isinstance(text, str):
            raise _fail(f"Plik „{name}” {what} nie zawiera tekstu (jest: {_shown(text)}).")
    return value


def optional_text(cfg: dict, key: str, what: str) -> str:
    """A text field that may be missing or ``null`` (then ``""``)."""
    value = cfg.get(key)
    if value is None:
        return ""
    if not isinstance(value, str):
        raise _fail(f"Pole „{key}” {what} musi być tekstem (jest: {_shown(value)}).")
    return value


def _shown(value) -> str:
    kinds = {bool: "wartość logiczna", int: "liczba", float: "liczba", list: "lista", dict: "obiekt", str: "tekst"}
    if value is None:
        return "brak"
    return kinds.get(type(value), type(value).__name__)
