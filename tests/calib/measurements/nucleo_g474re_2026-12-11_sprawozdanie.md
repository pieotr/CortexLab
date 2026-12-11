# Sprawozdanie: testy na płytce NUCLEO-G474RE, noc 10/11 grudnia 2026

Ciąg dalszy [sprawozdania z 10 grudnia](nucleo_g474re_2026-12-10_sprawozdanie.md). Opis tego, co program testowy
CortexLab zmierzył w nocy na tej samej płytce, i porównanie z modelem CortexLab. Surowe dane ostatniego przebiegu
z programem zbudowanym przez GCC są w [nucleo_g474re_2026-12-11_noc_gcc.json](nucleo_g474re_2026-12-11_noc_gcc.json),
a z programem zbudowanym przez clang w [nucleo_g474re_2026-12-11_noc_clang.json](nucleo_g474re_2026-12-11_noc_clang.json).

## W skrócie

- Program testowy wgrany i uruchomiony 12 razy między 23:31 a 00:14: 9 razy zbudowany GCC, 3 razy clangiem.
  Jeden przebieg (23:51) się nie udał: wyniki urosły ponad 32 KB, a STM32_Programmer_CLI czyta naraz najwyżej
  32 KB. Skrypt czyta je teraz w częściach.
- Cztery przykłady z dokumentacji Arm (TRM Cortex-M4, rozdział 3.3.3) zmierzone dokładnie w tej postaci, w jakiej są
  w dokumentacji. Trzy dały tyle, ile pisze dokumentacja. Jeden (`LDR R0,[R1,R2]; STR R0,[R3,#20]`) trwa 2 cykle,
  a dokumentacja pisze „zwykle trzy”. CortexLab liczy 2, tak jak płytka.
- Program zbudowany clangiem: fragmenty w asemblerze dają to samo co z GCC. Funkcje w C i CMSIS-DSP liczą to samo co
  emulator (zgodne sumy kontrolne), ale część z nich jest na płytce o 2,7–7,4 % wolniejsza, niż liczy CortexLab.
  Przyczyna: clang częściej kładzie 32-bitowe instrukcje pod adres 4n+2. CortexLab tego jeszcze nie liczy.
- Prawdziwy sen (WFI i WFE, które naprawdę usypiają rdzeń) i wybudzenie przez SysTick: procedura przerwania
  startuje dokładnie tak samo jak bez snu, 12 cykli po przeładowaniu licznika. Wybudzenie nic nie kosztuje,
  przy 16 i przy 170 MHz. CortexLab liczy tak samo.
- 32-bitowe odczyty, zapisy i instrukcje FPU pod adresem 4n+2: zmierzone ciągi o długości 3, 4, 5, 6 i 8. Kara
  rośnie z długością ciągu. Znalazła się też nowa rzecz: NOP zaraz po odczycie z SRAM1 nie kosztuje cyklu. Żadna
  prosta reguła nie pasuje do wszystkich pomiarów, więc CortexLab dalej tego nie liczy. Wyniki są opisane
  w `docs/timing-model.md`, „Niepewności”.
- LDM (odczyt wielu rejestrów jedną instrukcją) przerwany w połowie: rdzeń po powrocie go dokańcza i nie powtarza
  tego, co już zrobił. CortexLab zakładał wykonanie od nowa i liczył do 8 cykli za dużo. To jedyna zmiana modelu
  w tej rundzie (z testem). Reszta albo zgadzała się z modelem, albo wymaga modelu pobierania instrukcji, nad
  którym trwa osobna praca.

## Przebieg nocy

| Godzina | Kompilator | Fragmenty dodatkowe | Zgodne (16 MHz) | Przerwania zgodne | Co doszło |
|---|---|---|---|---|---|
| 23:31 | GCC | 316 | 270 | 158 ze 162 | przykłady z TRM M4 3.3.3 |
| 23:32 | clang | 316 | 270 | 156 ze 162 | ten sam program zbudowany clangiem |
| 23:41 | GCC | 330 | 282 | 158 ze 162 | pętle wewnętrzne funkcji skompilowanych clangiem, pary VMUL/VADD |
| 23:47 | GCC | 333 | 283 | 162 ze 167 | sen (pierwsza wersja), te same pętle ze skokiem wstecz (`lp_*`) |
| 23:51 | GCC | – | – | – | nieudany odczyt: wyniki urosły ponad 32 KB |
| 23:52 | GCC | 347 | 290 | 165 ze 169 | sen (7 pomiarów), pojedyncze odczyty z NOP-ami (`al_*`) |
| 23:55 | GCC | 352 | 287 | 165 ze 169 | ciągi 3 i 8 odczytów, zapisów, ADD.W, VMUL |
| 23:57 | GCC | 349 | 285 | 165 ze 169 | ciągi 5 i 6, VMUL 6 i 8 |
| 23:58 | clang | 349 | 285 | 165 ze 169 | ten sam program zbudowany clangiem |
| 00:07 | GCC | 349 | 284 | 165 ze 178 | czas całego ciągu LDM przerwanego przez SysTick; po poprawce modelu 171 ze 178 |
| 00:13 | clang | 349 | 296 | 172 ze 178 | program końcowy zbudowany clangiem |
| 00:14 | GCC | 349 | 294 | 171 ze 178 | program końcowy, został na płytce |

Liczby zgodnych zmieniają się też dlatego, że tej samej nocy osobno poprawiany był model pamięci i flasha.

Po drodze, żeby zmieścić nowe fragmenty w RAM, usunięto te, które zgadzały się z modelem i niczego więcej nie
rozstrzygały (10 par VMUL/VADD i 10 z 14 pojedynczych odczytów z NOP-ami). Ich wyniki są w raportach z tej nocy.
Stos programu zmniejszono z 4 KB do 2 KB (emulator pokazuje, że program używa najwyżej 792 B).

## Przykłady z dokumentacji Arm

Dokumentacja Cortex-M4 (TRM, 3.3.3) podaje cztery krótkie przykłady z czasem w cyklach. Wcześniejsze zestawienie
nazwało jeden z nich sprzecznym z płytką, ale fragment na płytce nie był dokładnie tym przykładem. W nocy każdy
przykład zmierzono w tej samej postaci (te same instrukcje, te same zależności między rejestrami, tylko inne numery
rejestrów), na dwa sposoby: sam przykład z instrukcją na końcu, po której nic się nie nakłada (STR albo MOV), i
przykład powtarzany kopia za kopią.

| Przykład (TRM) | Dokumentacja | Płytka | CortexLab |
|---|---|---|---|
| `LDR R0,[R1]; LDR R1,[R2]` (dwa odczyty) | 3 | 3 (z MOV na końcu 4) | 3 |
| `LDR R0,[R1,R2]; STR R1,[R3,R2]` (odczyt i zapis z adresem z rejestru) | 3 | 3 | 3 |
| `LDR R0,[R1,R5]; LDR R1,[R2]; LDR R2,[R3,#4]` (trzy odczyty) | 4 | 4 (z MOV na końcu 5) | 4 |
| `LDR R0,[R1,R2]; STR R0,[R3,#20]` (odczyt i zapis jego wyniku) | „zwykle 3” | 2 (z MOV na końcu 3) | 2 |

Trzy przykłady zgadzają się z dokumentacją. W ostatnim płytka jest o cykl szybsza, niż pisze dokumentacja; ten sam
przykład z tym samym czasem jest w dokumentacji Cortex-M3. CortexLab liczy 2 cykle od 10 grudnia (wtedy zmierzono ten
sam efekt w innym układzie instrukcji). Opis w `docs/SOURCES.md`, „Sprzeczności z TRM M4”.

## Program zbudowany clangiem

Ten sam program testowy zbudowany clangiem (starm-clang z STM32CubeCLT 1.21) zamiast GCC. Fragmenty w asemblerze są
te same, więc dały te same liczby. Wszystkie 14 funkcji policzyło to samo co emulator CortexLab (sumy kontrolne
zgodne; clang liczy działania na liczbach zmiennoprzecinkowych w innej kolejności niż GCC, więc same sumy są inne
niż z GCC).

| Funkcja | GCC: płytka − model | clang: płytka − model |
|---|---|---|
| `dot_q15_c`, `crc32_bitwise`, `fib_rec`, `copy_xor`, `insertion_sort`, `cmsis_dot_prod_q15` | 0…+2 | 0…+4 |
| `fir_f32_c` | +2 | +641 (2,9 %) |
| `biquad_f32_c` | +11 | +260 (5,3 %) |
| `matmul_f32_c` | +1 | +508 (2,7 %) |
| `cmsis_fir_f32` (8, 16, 24 współczynniki) | +213 w każdym | +357, +564, +774 (6,4–7,4 %) |
| `cmsis_cfft_f32_64` | +55 | +275 (6,8 %) |
| `cmsis_biquad_df1_f32` | +131 | +18 |

Liczby z ostatnich przebiegów (00:13 i 00:14), 16 MHz, z modelem po zmianach tej nocy.

Skąd różnice? Clang na Cortex-M4 nie łączy mnożenia z dodawaniem (VMUL i VADD zamiast VFMA) i częściej kładzie
32-bitowe instrukcje FPU pod adres 4n+2, czyli w połowie słowa. Pętle wewnętrzne trzech funkcji w C przepisano jako
fragmenty testowe, z tymi samymi instrukcjami i tym samym wyrównaniem:
- `matmul_f32_c`: płytka o 1 cykl dłużej na obieg niż model, 432 obiegi;
- `biquad_f32_c`: o 4 cykle dłużej na obieg, 64 obiegi, czyli 256 z 260 cykli różnicy;
- `fir_f32_c`: pętla wewnętrzna (wszystko pod 4n) zgadza się z modelem; różnica jest w pętli zewnętrznej.

Te same pętle z prawdziwym skokiem wstecz dały to samo. Pary VMUL i VADD z odczytem, zapisem albo zwykłą instrukcją
pomiędzy (10 fragmentów) zgadzają się z modelem, więc model jednostki FPU jest dobry. Brakuje tylko kary za
32-bitowe instrukcje pod 4n+2 (niżej). W `cmsis_biquad_df1_f32` clang ułożył pętlę pod 4n i różnicy prawie nie ma.

## Sen i wybudzenie

Do tej pory mierzono tylko WFE, które nie usypia (zdarzenie już czekało). W nocy program usypiał rdzeń naprawdę: WFI
albo WFE, budzone przez SysTick (licznik w rdzeniu, bez innych peryferiów i pinów). Czas mierzony na dwa sposoby:
licznikiem cykli CYCCNT i stanem samego SysTick (VAL), na wypadek gdyby CYCCNT stał w czasie snu. Debugger
(ST-LINK) był podłączony, więc program sam ustawiał bit DBG_SLEEP: 0 (zegar rdzenia we śnie staje) albo 1 (biegnie
dla debuggera).

| Pomiar | 16 MHz | 170 MHz | CortexLab |
|---|---|---|---|
| WFI, DBG_SLEEP = 0: od przeładowania SysTick do procedury | 12 | 12 | 12 |
| WFI, DBG_SLEEP = 1 | 12 | 12 | 12 |
| WFE, DBG_SLEEP = 0 | 12 | 12 | 12 |
| bez snu (pętla czekająca) | 12 | 12 | 12 |
| WFI, CYCCNT od startu SysTick do procedury | 215 | 215–217 | 215 |

Wniosek: wybudzenie ze snu nie kosztuje ani cyklu ponad zwykłe wejście w przerwanie, a CYCCNT liczy także we śnie.
CortexLab liczy tak samo; doszedł test, który to sprawdza.

## 32-bitowe instrukcje pod adresem 4n+2

Instrukcja 32-bitowa pod adresem 4n+2 zaczyna się w połowie słowa pamięci. Program mierzył ciągi takich instrukcji
o różnej długości, pod 4n i pod 4n+2 (cykle na jedną kopię ciągu z NOP-em przed albo za nim).

| Ciąg | Długość | Płytka pod 4n | Płytka pod 4n+2 | CortexLab |
|---|---|---|---|---|
| ADD.W | 4, 8 | 6, 10 | 6, 10 | 6, 10 |
| LDR.W (odczyt) | 3, 4, 5, 6, 8 | 5, 6, –, –, 10 | 5, 7, 8, 10, 13 | 6, 7, 8, 9, 11 |
| STR.W (zapis) | 3, 4, 5, 6, 8 | 5, 6, –, –, 10 | 5, 7, 8, 9, 12 | 5, 6, 7, 8, 10 |
| VMUL | 4, 6, 8 | 6, –, 10 | 7, 9, 12 | 6, 8, 10 |

Co z tego wynika:
- NOP zaraz po odczycie z SRAM1 nie kosztuje cyklu. CortexLab liczy za niego 1, stąd −1 przy odczytach pod 4n.
  Po odczycie z flasha albo z CCM SRAM NOP kosztuje cykl, więc reguła nie jest prosta.
- Pod 4n+2 dochodzi kara, która rośnie z długością ciągu: do 3 instrukcji nic, potem przy odczytach cykl na każde
  2 następne, a przy zapisach i VMUL cykl na każde 3. ADD.W pod 4n+2 kary nie ma.
- Wygląda to na ograniczenie pobierania kodu: instrukcja pod 4n+2 potrzebuje dwóch słów kodu. Dlaczego ADD.W tego
  nie ma, pomiary nie mówią.

Próba dodania do CortexLab reguły „NOP po odczycie za darmo” poprawiła 13 fragmentów i zepsuła 13 innych, więc ją
wycofano. Do kary pod 4n+2 potrzebny jest model pobierania instrukcji. Nad modelem pobierania (flash, ART) trwa
osobna praca, więc reguły tu nie dodano.

## LDM przerwany przez SysTick

LDM z 8 rejestrami trwa 9 cykli. Gdy w jego trakcie przychodzi przerwanie, rdzeń może po powrocie wykonać go od nowa
albo dokończyć. CortexLab zakładał, że od nowa. Program wykonywał ciąg 40 takich LDM, a SysTick ustawiał tak, żeby
przerwanie przyszło po kolei w każdym cyklu LDM (przesunięcie s = 0…8, LOAD = 199 + s; przy s = 8 przerwanie
przychodzi między dwoma LDM). Mierzony był czas całego ciągu razem z obsługą przerwania (16 MHz).

| s | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|---|
| płytka | 401 | 401 | 401 | 401 | 401 | 398 | 399 | 401 | 401 |
| CortexLab przed poprawką (od nowa) | 402 | 403 | 404 | 405 | 406 | 407 | 408 | 409 | 401 |
| CortexLab po poprawce (dokończenie) | 401 | 401 | 401 | 401 | 401 | 401 | 401 | 401 | 401 |

Wniosek: rdzeń dokańcza przerwany LDM i nie powtarza cykli wykonanych przed przerwaniem. CortexLab liczy teraz tak
samo. W dwóch miejscach (s = 5 i 6) płytka jest jeszcze o 2–3 cykle szybsza; skąd to się bierze, pomiar nie mówi.
Czas od zgłoszenia do procedury był we wszystkich miejscach taki sam jak w modelu.

## Wyniki ostatniego przebiegu

Program zbudowany GCC, 00:14 (w nawiasie: program zbudowany clangiem, 00:13). Liczby to zgodne z CortexLab co do
cykla.

| Faza | Co mierzy | Zgodne |
|---|---|---|
| A, B | 91 fragmentów, 16 MHz | 91 z 91 (91) |
| C, E | te same przy 170 MHz z ART i z kodem w CCM SRAM | 91 z 91 (91) |
| D | 170 MHz bez ART | 84 z 91 (84) |
| G | przerwania, sen, LDM, 16 MHz | 171 ze 178 (172) |
| X16 | fragmenty dodatkowe, 16 MHz | 294 z 349 (296) |
| XC, XD | te same przy 170 MHz z ART i bez | 293 i 240 z 349 (297 i 257) |
| G170 | przerwania przy 170 MHz | 133 ze 178 (132) |
| I | wyniki 2622 instrukcji | 2622 z 2622 (2622) |

Faza I liczy tu jako zgodne także testy, w których różnią się tylko pola, których emulator z założenia nie liczy
(flagi wyjątków FPU, tryby zaokrąglania, FZ, DN). Funkcje (H16, H170): wszystkie 14 sum kontrolnych zgodnych
z emulatorem przy obu kompilatorach; czasy opisuje rozdział o clangu. Siedem różnic w fazie G: pięć o 1 cykl,
zależnych od ułożenia kodu (tak samo jak 10 grudnia), i dwa miejsca w ciągu LDM opisane wyżej. Różnice przy
170 MHz dotyczą flasha i magistral układu (osobna praca nad modelem pamięci).

## Czego płytka nie rozstrzygnęła

- Kara za 32-bitowe instrukcje pod 4n+2 i NOP po odczycie: są pomiary, ale nie ma reguły, która pasuje do
  wszystkich. Przez to funkcje CMSIS-DSP i funkcje w C skompilowane clangiem są na płytce wolniejsze, niż liczy
  CortexLab (do 5 %).
- Pętla zewnętrzna `fir_f32_c` z clangiem nie była rozkładana na części.
- Przejścia między pamięciami układu i flash przy 170 MHz: zmierzone, opis w `docs/timing-model.md`.
- Inne rdzenie (M0, M0+, M3, M7, M33, M55) nadal bez pomiaru.

## Stan płytki po teście

- Na płytce został program kalibracyjny zbudowany GCC z ostatniego przebiegu (00:14). Używa tylko:
  - diody LD2 (PA5);
  - przycisku B1 (PC13);
  - portu szeregowego przez ST-LINK (PA2, PA3).
- Pozostałe piny są w stanie po resecie.
- Program do sterowania silnikiem trzeba wgrać ponownie ze swojego projektu.
