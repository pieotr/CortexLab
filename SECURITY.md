# Bezpieczeństwo

## Model zagrożeń

Helper CortexLab to lokalny serwer, który kompiluje kod i czyta wskazane przez użytkownika foldery. Zabezpieczenia:

- **Tylko lokalnie**: serwer nasłuchuje wyłącznie na `127.0.0.1`.
- **DNS rebinding**: każde zapytanie musi mieć nagłówek `Host` wskazujący na `127.0.0.1`, `localhost` albo `::1`.
- **CSRF**: zapytania POST (kompilacja, odczyt plików, pobieranie GCC) są przyjmowane tylko z nagłówkiem
  `X-CortexLab: 1` i, jeśli przeglądarka wysyła `Origin`, tylko z tego samego hosta i portu. Strony internetowe
  otwarte w tej samej przeglądarce nie mogą wysłać takiego zapytania bez zgody serwera (żądanie preflight CORS
  nie jest obsługiwane).
- **Pliki statyczne** są serwowane wyłącznie z `ui/` i `runtime/` (ścieżki są rozwiązywane i sprawdzane).
- **Pobieranie GCC** następuje tylko na żądanie użytkownika i tylko z wbudowanych adresów (xPack, Arm): zapytanie
  z przeglądarki nie może podać innego. Archiwa xPack są sprawdzane sumą SHA-256 przed rozpakowaniem, archiwa Arm
  sumą publikowaną przez Arm, a rozpakowanie odrzuca ścieżki wychodzące poza `toolchains/`.
- **Flagi kompilatora** z konfiguracji (także z zaimportowanego pliku projektu) i z poleceń kompilacji importowanego
  projektu są sprawdzane: nie przejdzie flaga, która uruchamia program albo wtyczkę (`-wrapper`, `-B`/`--prefix`,
  `-fplugin`, `-Xclang -load`, `-Wl,--error-handling-script`…), czyta dalsze flagi z pliku (`@plik`) albo zapisuje
  plik poza folderem kompilacji (`-o`/`--output`, `-save-temps`, `-Wl,-Map`, `-Wl,--dependency-file`, `-aux-info`…).
  Sprawdzane są też aliasy z dwoma myślnikami, skróty opcji (GCC, GNU ld, GNU as) i opcje przekazywane dalej
  (`-Wl,`, `-Wa,`, `-Wp,`, `-Xlinker`, `-Xclang`, `-mllvm`). Taka flaga w konfiguracji daje błąd z jej nazwą,
  a z poleceń projektu jest pomijana.
- Interfejs nie ładuje niczego z sieci.

Helper wykonuje kompilator na kodzie, który wpisuje użytkownik, i może czytać pliki, do których użytkownik ma dostęp.
Kod źródłowy może dołączyć (`#include`) każdy taki plik, a komunikaty kompilatora pokazują jego fragmenty, ale tylko
w tym oknie. Wzorzec trybu Dokładność jest kompilowany i uruchamiany na tym komputerze, dlatego przed pierwszym
uruchomieniem wzorca z zaimportowanego projektu CortexLab pyta o zgodę. Jedno wywołanie kompilatora może trwać
najwyżej 600 s.
Nie uruchamiaj go na współdzielonym komputerze z przekierowaniem portu na zewnątrz.

## Zgłaszanie podatności

Podatności zgłaszaj prywatnie przez zakładkę **Security → Report a vulnerability** w repozytorium na GitHub
(GitHub Security Advisories), a nie w publicznych zgłoszeniach.
