# Współpraca

Dziękujemy za zainteresowanie projektem. Zgłoszenia błędów, poprawki modeli i nowe lekcje są mile widziane.

## Zgłaszanie błędów

Opisz w zgłoszeniu:

- wersję CortexLab, system, przeglądarkę i kompilator (z zakładki Ustawienia),
- kod (najlepiej minimalny), rdzeń i konfigurację,
- czego oczekiwałeś i co się stało.

**Rozbieżność czasu z płytką**: dołącz kod, rdzeń, układ, taktowanie, wait-state'y i model pamięci, liczbę cykli
zmierzoną `DWT->CYCCNT` i wynik z CortexLab. Takie zgłoszenia pozwalają poprawiać modele.

## Zmiany w kodzie

1. Utwórz gałąź od `main`.
2. Wprowadź zmiany z testami.
3. Uruchom lokalnie:
   ```sh
   npm run lint && ruff check . && ruff format --check cortexlab tools tests
   python -m unittest discover -s tests/python -t .
   npm test
   python tests/firmware/run.py
   ```
4. Po zmianie asemblera w lekcjach uruchom `node tools/build_lessons.js`, po zmianie kodu przykładów
   `npm run build:demo` i dołącz wygenerowane pliki.
5. Otwórz pull request z opisem zmiany i jej uzasadnieniem.

Szczegóły środowiska: [docs/development.md](docs/development.md).

## Zasady dla treści

- **Każda liczba ma źródło.** Czas instrukcji, opóźnienie, rozmiar czy zachowanie kompilatora musi pochodzić
  z dokumentacji (Arm, kompilator, producent układu), z kodu źródłowego, z powtarzalnego pomiaru albo być wyraźnie
  oznaczone jako założenie modelu. Dodaj wpis do [docs/SOURCES.md](docs/SOURCES.md), a dla parametrów rdzeni
  do `PROVENANCE` w `ui/js/emu/timing.js`.
- Zmiana modelu czasowego wymaga testu w `tests/js/timing.test.js` z podanym źródłem.
- Teksty interfejsu po polsku, rzeczowo, bez anegdot i odniesień do osób.

## Licencja

Wnosząc zmiany, zgadzasz się na ich udostępnienie na licencji Apache 2.0 (patrz [LICENSE](LICENSE)).
