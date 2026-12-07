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
- **Pobieranie GCC** następuje tylko na żądanie użytkownika. Archiwa xPack są sprawdzane sumą SHA-256 przed
  rozpakowaniem, a rozpakowanie odrzuca ścieżki wychodzące poza `toolchains/`.
- Interfejs nie ładuje niczego z sieci.

Helper wykonuje kompilator na kodzie, który wpisuje użytkownik, i może czytać pliki, do których użytkownik ma dostęp.
Nie uruchamiaj go na współdzielonym komputerze z przekierowaniem portu na zewnątrz.

## Zgłaszanie podatności

Podatności zgłaszaj prywatnie przez zakładkę **Security → Report a vulnerability** w repozytorium na GitHub
(GitHub Security Advisories), a nie w publicznych zgłoszeniach.
