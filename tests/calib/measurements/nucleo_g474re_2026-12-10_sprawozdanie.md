# Sprawozdanie: testy na płytce NUCLEO-G474RE, 10 grudnia 2026

Opis tego, co program testowy CortexLab zmierzył na prawdziwej płytce, i porównanie z modelem CortexLab. Bez
odwołań do dokumentacji Arm. Szczegółowe tabele z modelem i surowe dane pierwszej serii (do 19:50) są w
[nucleo_g474re_2026-12-10.md](nucleo_g474re_2026-12-10.md) i [nucleo_g474re_2026-12-10.json](nucleo_g474re_2026-12-10.json),
surowe dane ostatniego przebiegu drugiej serii (22:01) w
[nucleo_g474re_2026-12-10_wieczor.json](nucleo_g474re_2026-12-10_wieczor.json).

## W skrócie

- Program testowy wgrany i uruchomiony 19 razy: 10 razy między 18:24 a 19:50 i 9 razy wieczorem, między 20:35
  a 22:01. Wgrywanie i odczyt wyników przez ST-LINK działały za każdym razem. Log z portu szeregowego (sprawdzony
  raz, o 18:26) zawierał te same liczby.
- 91 krótkich fragmentów kodu. Każdy dał ten sam wynik:
  - w każdym z 5 powtórzeń;
  - w każdym przebiegu;
  - przy 16 MHz i przy 170 MHz z akceleratorem ART;
  - z kodem we flashu i z kodem w CCM SRAM.
- Wszystkie 91 wyników zgadza się z CortexLab co do cykla. Na początku dnia zgadzało się 74 z 81, po poprawkach
  modelu wszystkie.
- Wieczorem doszło 307 fragmentów dodatkowych, 162 pomiary przerwań (rano 31) i test wyników 2622 instrukcji:
  - 261 fragmentów dodatkowych zgadza się z CortexLab co do cykla (16 MHz). Pozostałe to głównie przejścia między
    różnymi pamięciami układu i 32-bitowe odczyty i zapisy pod adresem 4n+2. CortexLab ich nie liczy;
  - 158 pomiarów przerwań zgadza się co do cykla, 4 różnią się o 1 cykl;
  - test wyników instrukcji: 2252 z 2622 są takie same jak w emulatorze, bit po bicie (rejestry, flagi, FPSCR).
    Pozostałe 370 różni się tylko tym, czego emulator z założenia nie liczy: flagami wyjątków FPU w FPSCR
    (np. „wynik niedokładny”), trybami zaokrąglania innymi niż do najbliższej oraz trybami FZ i DN. Innych różnic
    nie ma.
- **VFMA:**
  - 3 cykle na instrukcję, także gdy kilka VFMA ma niezależne akumulatory;
  - 2 cykle zwykłych instrukcji całkowitych mieszczą się „w cieniu” VFMA za darmo;
  - zgodne z CortexLab od pierwszego przebiegu.
- **Przerwania:**
  - wejście 12 cykli, powrót 10, tail-chaining 6;
  - z rejestrami FPU: wejście 29, powrót 27, a leniwy zapis rejestrów FPU kosztuje 19 cykli;
  - rdzeń wykonuje jeszcze 4 bajty kodu po CPSIE i, zanim wejdzie w przerwanie;
  - przerwanie o wyższym priorytecie zgłoszone w czasie wejścia w inne przejmuje to wejście. Jego procedura startuje
    najwcześniej 8 cykli po zgłoszeniu;
  - przerwanie zgłoszone 1–3 cykle przed powrotem z procedury nie przerywa jej. Wchodzi przez tail-chaining zaraz
    po powrocie.
- 14 wywołań funkcji (kerneli) policzyło to samo co emulator CortexLab (zgodne sumy kontrolne). Czasy funkcji w C
  różnią się od modelu o 1–2 cykle, `biquad_f32_c` o 13. `matmul_f32_c` różnił się rano o 131 cykli, po
  wieczornej poprawce modelu o 1. Funkcje CMSIS-DSP są na płytce o 1,4–5,2 % wolniejsze, niż liczy model.
  Wieczorne pomiary pokazały, skąd to się bierze (32-bitowe odczyty i zapisy pod adresem 4n+2), ale CortexLab
  tego nie liczy.
- Kod z flasha bez ART i kod z SRAM1 działa wolniej. CortexLab tego nie liczy, wyniki są tylko zapisane.

## Płytka i program

| | |
|---|---|
| Płytka | NUCLEO-G474RE, ST-LINK V3 (firmware V3J17M10), zasilanie 3,28 V |
| Mikrokontroler | STM32G474RE, rewizja X (DEV_ID 0x469, odczytane z płytki) |
| Rdzeń | Cortex-M4 r0p1 z FPU pojedynczej precyzji (CPUID 0x410FC241) |
| Program | `tests/calib/board/build/gcc/calib_nucleo_g474re.elf`, GCC 14.3.1, SHA-256 `cc3af9c4…` |
| Źródła programu | `tests/calib/board/g474.c` (fazy, przerwania, kernele), `tests/calib/calib.c` (91 fragmentów) |
| Uruchomienie | `python3 tests/calib/board.py`: kompilacja, wgranie, uruchomienie, odczyt wyników z RAM przez SWD |

**Jak mierzono czas:**
- Licznik cykli rdzenia (DWT_CYCCNT).
- Każdy fragment wykonuje się dwa razy, z różną liczbą kopii kodu. Różnica obu czasów to czas 16 kopii, więc
  narzut odczytu licznika się znosi.
- Wynik w tabelach to cykle na jedną kopię.
- Każdy pomiar powtórzony 5 razy, przerwania na ten czas wyłączone (poza fazą G).

**Sprawdzone po teście w rejestrach:**
- Zegar 170 MHz: PLL, tryb boost, 4 wait-state'y flasha.
- Port szeregowy: 115 199 b/s przy zadanych 115 200.

**Fazy programu:**

| Faza | Zegar i flash | Gdzie jest kod | Co |
|---|---|---|---|
| A | 16 MHz, 0 WS, cache ART włączony | flash | 91 fragmentów, 3 razy: zwykle, z ACTLR.DISOOFP, z ACTLR.DISFOLD |
| B | 16 MHz, 0 WS, ART wyłączony | flash | 91 fragmentów |
| G | 16 MHz, 0 WS | flash | pomiary przerwań: 31 rano, 162 wieczorem |
| H16 | 16 MHz, 0 WS | flash | kernele z sumami kontrolnymi: 12 rano, 14 wieczorem |
| X16 | 16 MHz, 0 WS | flash | fragmenty dodatkowe (wieczorem, 307 na końcu) |
| C | 170 MHz, 4 WS, ART (prefetch, I-cache, D-cache) | flash | 91 fragmentów |
| D | 170 MHz, 4 WS, ART wyłączony | flash | 91 fragmentów |
| E | 170 MHz | CCM SRAM (0x1000_0000) | 91 fragmentów |
| F | 170 MHz | SRAM1 (0x2000_C000) | 91 fragmentów |
| H170 | 170 MHz, 4 WS, ART | flash | te same kernele |
| XC | 170 MHz, 4 WS, ART | flash | fragmenty dodatkowe |
| XD | 170 MHz, 4 WS, ART wyłączony | flash | fragmenty dodatkowe |
| G170 | 170 MHz, 4 WS, ART | flash | pomiary przerwań jak w fazie G |
| I | 170 MHz | SRAM1 | test wyników 2622 instrukcji, porównanie z emulatorem bit po bicie |

Fazy X16, XC, XD, G170 i I doszły wieczorem.

ACTLR.DISOOFP to bit rdzenia, który zabrania wykonywać instrukcje całkowite, gdy FPU jeszcze liczy.
ACTLR.DISFOLD wyłącza „zwijanie” instrukcji IT. Zmieniają czasy tylko tam, gdzie mają działać.

## Przebieg dnia

**18:24 — pierwszy przebieg** (program przygotowany przed podłączeniem płytki, 81 fragmentów):
- Wgranie, start, zmiana zegara na 170 MHz i odczyt wyników zadziałały od razu. O 18:26 te same wyniki
  odczytane z logu portu szeregowego (bez ST-LINK) były identyczne.
- 74 z 81 fragmentów dało tyle cykli, ile liczył CortexLab. Inaczej wyszło 7:
  - UDIV o 2 cykle dłużej;
  - LDR i zaraz STR, VMOV między rdzeniem a FPU oraz VCVT + VMOV o 1–2 cykle krócej.
- Przerwania dały bezsensowne, ujemne czasy powrotu. Rdzeń wykonał instrukcję stojącą po CPSIE i, zanim wszedł
  w przerwanie, więc znacznik czasu w programie głównym powstał później, niż zakładał program.
- Kernel `dot_q15_c` wyszedł na płytce o 254 cykle (12 %) szybszy niż w modelu.

**18:28–19:32 — siedem kolejnych przebiegów:**
- Do programu doszło 10 nowych fragmentów i 14 nowych pomiarów przerwań. Przerwania liczone są teraz z ISB po
  CPSIE i z zapisem adresu powrotu w procedurze, co pokazuje, ile kodu rdzeń wykonał przed wejściem.
- W przebiegach próbnych dodatkowo 39 fragmentów: dzielenie, skoki, kawałki pętli z CMSIS-DSP.
- Po każdym przebiegu model CortexLab był poprawiany i porównywany z płytką.

**19:37 i 19:50 — program końcowy** (91 fragmentów, 31 pomiarów przerwań):
- Oba przebiegi dały identyczne liczby we wszystkich fazach.
- Program z 19:50 został na płytce do wieczora.

**20:35–22:01 — druga seria, 9 przebiegów.** Cel: sprawdzić na płytce wszystko, co CortexLab zakładał bez pomiaru,
i rozłożyć na części niezgodności z pierwszej serii. Program dostał fragmenty dodatkowe, nowe pomiary przerwań,
FIR z 8 i 24 współczynnikami, fazy przy 170 MHz (XC, XD, G170) i test wyników instrukcji (faza I). Po każdym
przebiegu CortexLab był poprawiany albo dochodziły fragmenty, które dzieliły niezgodność na mniejsze kawałki.

| Godzina | Fragmenty dodatkowe | Zgodne (16 MHz) | Przerwania zgodne | Co doszło |
|---|---|---|---|---|
| 20:35 | 174 | 160 | 77 ze 160 | odczyty i zapisy (LDRD/STRD, LDM/STM, niewyrównane), stałe we flashu, dane w CCM, LDREX/STREX, TBB/TBH, CBZ, bariery, WFE, DSP, odmiany VFMA, FPU na liczbach szczególnych; przerwania w środku instrukcji, późne zgłoszenie |
| 21:08 | 212 | 196 | 144 ze 162 | odczyt z flasha albo CCM i zaraz dostęp do SRAM1, CBZ po LDR, zapis do NVIC, kawałki pętli kerneli |
| 21:15 | – | – | 144 ze 162 | zmiany pamięci w obie strony (flash, CCM, SRAM1, SRAM2, PPB), pętle kerneli z płytki; fazy X i I bez porównania z emulatorem |
| 21:19 | 265 | 223 | 144 ze 162 | to samo co o 21:15, z porównaniem, i skok do odczytu pod 4n+2 albo 4n |
| 21:28 | 274 | 239 | 158 ze 162 | odcinki pętli biquada i FIR |
| 21:43 | 285 | 250 | 158 ze 162 | VSTR tuż przed skokiem (koniec pętli biquada) |
| 21:48 | 289 | 251 | 158 ze 162 | jeden obieg pętli zewnętrznej `arm_fir_f32` |
| 21:50 | 307 | 261 | 158 ze 162 | krótkie ciągi 32-bitowych instrukcji pod 4n i pod 4n+2 |
| 22:01 | 307 | 261 | 158 ze 162 | suma kontrolna FIR z 8 i 24 współczynnikami (wcześniej program jej nie liczył) |

Test wyników instrukcji (faza I) dał w każdym przebiegu, w którym go porównano, 2252 testy zgodne w całości i 370
różniące się tylko polami, których emulator z założenia nie liczy (flagi wyjątków FPSCR, tryby zaokrąglania, FZ,
DN).

**Co pokazała druga seria i co z tym zrobiono:**
- **Poprawione w CortexLab** (płytka dała jednoznaczną regułę):
  - `LDR r0, [r3], #4` kilka razy po sobie: 1 cykl na instrukcję, nowa baza od razu jest adresem następnego
    odczytu;
  - niewyrównany zapis STR/STRH kosztuje tyle co odczyt: STR.W pod adres 4n+1 i ADDS 5 cykli, dwa takie zapisy 6;
  - wykonany CBZ/CBNZ 3 cykle, wykonany skok warunkowy 2;
  - STR i zaraz DSB 3 cykle, STR i DMB 2; WFE, które nie usypia (zdarzenie już czeka), 2 cykle;
  - VMRS czeka na wynik wcześniejszej arytmetyki FPU: VADD + VMRS 3 cykle, VDIV + VMRS 16;
  - po zapisie do rejestru NVIC instrukcja, która zapisuje rejestr rdzenia, czeka cykl (STR + ADDS 3, STR + NOP 2);
  - skok, który czekał za VSTMIA albo VLDMIA, nie płaci kary za cel pod 4n+2. To wyjaśniło `matmul_f32_c`:
    model różnił się o 131 cykli, teraz o 1;
  - przerwania: wejście zaczyna się w chwili zgłoszenia, także w środku instrukcji (UDIV/SDIV jest porzucane,
    LDM/STM wykonuje się po powrocie od nowa); PendSV ustawiony przez zapis do ICSR wchodzi po następnej instrukcji;
    procedura SysTick startuje LOAD + 16 cykli po zapisie włączającym licznik; późne zgłoszenie i zgłoszenie przed
    powrotem jak w punkcie „W skrócie”.
- **Zmierzone, zgodne z CortexLab bez zmian:** LDRD/STRD, LDM/STM i PUSH/POP z wieloma rejestrami, TBB/TBH,
  LDREX/STREX, instrukcje DSP i nasycające, CLZ, REV, BFI, UBFX, VFMS, VFNMA, VFNMS, VNMLA, VNMLS, VNEG, VABS,
  VLDM/VSTM z 8 i 16 rejestrami, VMSR, VDIV, VSQRT, VMUL, VADD i VFMA na liczbach subnormalnych, zerze, NaN
  i nieskończoności (czas nie zależy od danych), wnętrze pętli `arm_fir_f32` (83 instrukcje), CRC32.
- **Zmierzone, CortexLab tego nie liczy** (opis w `docs/timing-model.md`, „Niepewności”):
  - 32-bitowe odczyty i zapisy pod adresem 4n+2 (instrukcja zaczyna się w połowie słowa). Cykle na kopię, krótkie
    ciągi z dwoma NOP-ami:

    | Ciąg | pod 4n | pod 4n+2 | CortexLab |
    |---|---|---|---|
    | 4 × ADD.W; 4 × VFMA | 6; 12 | 6; 12 | 6; 12 |
    | 4 × LDR.W; 4 × VLDR; VSTR i VLDR na przemian | 6 | 7 | 7 |
    | 4 × STR.W; 4 × VSTR | 6 | 7 | 6 |
    | (LDR.W, STR.W) × 4 | 10 | 13 | 10 |
    | (STR.W, LDR.W) × 4 | 10 | 12 | 11 |

    Z tego bierze się nadwyżka funkcji CMSIS-DSP. Pętla `arm_biquad_cascade_df1_f32` leży pod 4n+2 i traci 2 cykle
    na obieg: 64 obiegi × 2 + 5 = 133. W `arm_fir_f32` nadwyżka jest taka sama przy 8, 16 i 24 współczynnikach,
    więc nie leży w pętli wewnętrznej, tylko w zewnętrznej (kopiowanie stanu parami LDR.W/STR.W pod 4n+2): jeden
    jej obieg odtworzony jako fragment trwa 15–17 cykli dłużej niż w modelu. Po przesunięciu kodu o kilka bajtów
    (poprawka o 22:01) nadwyżka FIR zmieniła się z 245 na 248 cykli. Jednej reguły, która opisuje wszystkie ciągi,
    pomiary nie dały, więc CortexLab jej nie dostał;
  - przejścia między pamięciami układu: odczyt z flasha i zaraz odczyt albo zapis w SRAM1 +2 cykle na parę, CCM
    i SRAM1 +3, SRAM2 i SRAM1 +2, zapis do NVIC i zaraz dostęp do SRAM1 +2. W tej samej pamięci i z NOP-em między
    dostępami różnic nie ma;
  - przy 170 MHz z ART długie ciągi, które nie mieszczą się w pamięci podręcznej ART, są ograniczone szybkością
    flasha: 8 bajtów kodu na 5 cykli;
  - cztery pomiary przerwań różnią się o 1 cykl w jedną albo drugą stronę i zależą od ułożenia kodu (`exit`,
    `win_udiv_entry`, `st_udiv_0`, `st_vdiv_13`).
- **Hipoteza odrzucona:** nadwyżka biquada nie bierze się z VSTR tuż przed skokiem na końcu pętli. Fragmenty z VSTR
  przed skokiem do celu pod 4n i pod 4n+2 zgadzają się z CortexLab.

**Powtarzalność:**
- 81 fragmentów z pierwszego przebiegu dało w ostatnim dokładnie te same liczby, mimo wielokrotnego przeprogramowania.
- W fazach A–F żaden pomiar nie różnił się między powtórzeniami.
- Rozrzut był tylko:
  - w jednym pomiarze przerwań (`exit`: 13, raz 14);
  - w pięciu kernelach przy 170 MHz (najwyżej 2 cykle).

## Pojedyncze instrukcje (16 MHz)

Te same liczby dały fazy B, C i E: przy 16 MHz bez ART, przy 170 MHz z ART i z kodem w CCM. Pełna lista
91 fragmentów jest w [załączniku](#załącznik-wszystkie-91-fragmentów).

| Co | Cykle |
|---|---|
| ADDS; dwie niezależne ADDS | 1; 2 (rdzeń nie wykonuje dwóch instrukcji naraz) |
| ADD.W (32-bitowa) | 1 |
| 4 × LDR po sobie | 4 |
| LDR i ADDS, która używa wyniku | 3 |
| ADDS liczy adres i zaraz LDR z tego adresu | 4 |
| LDR, a potem LDR z adresu odczytanego przez pierwszy | 3 |
| 2 × STR | 2 |
| LDR i STR; STR i LDR | 2; 2 |
| 2 × LDRH z zapisem bazy | 2 |
| niewyrównany LDR.W i ADDS | 5 |
| MULS, MLA, UMULL, SMLAL, SMLAD | 1 |
| skok B | 2 |
| NOP + B + ADD.W, gdy ADD.W (cel skoku) leży pod adresem 4n; pod 4n+2 | 4; 5 |
| BL + BX LR; BLX + BX LR; BL + PUSH {r4, lr} + POP {r4, pc} | 4; 5; 11 |
| pętla SUBS + BNE, na obrót | 3 |
| CMP + IT + ADDEQ | 2 (IT nic nie kosztuje; z DISFOLD 3) |
| ISB; CPSID i | 3; 1 |
| 4 niezależne VADD; VADD albo VMUL zależna od poprzedniej | 4; 2 |
| VDIV; VSQRT | 14; 14 |
| 4 × VLDR; 4 × VSTR; VLDR.64 | 4; 4; 3 |
| VLDM 4 rejestry; VPUSH + VPOP 4 rejestry | 5; 10 |
| VMOV r0, s8 + ADDS z r0; VMOV s0, r1 + VADD z s0 | 2; 2 |
| VMOV r0, r1, d4 + ADDS | 3 |
| VCMP + VMRS; to samo + ADCS z flag | 2; 3 |
| VCVT + VMOV wyniku; 4 × VCVT | 3; 4 |

**Dzielenie zależy od liczb**: 4 cykle plus 1 na każde rozpoczęte 4 bity wyniku.

| Działanie | Wynik | Cykle |
|---|---|---|
| 7 / 1000 | 0 | 3 |
| 1000 / 0 | 0 | 2 |
| 1000 / 999 | 1 | 5 |
| 1000 / 7, 0x100 / 0x10, −1000 / 7 (SDIV) | 142, 16, −142 | 6 |
| 0xFFFF / 0xFF | 257 | 7 |
| 0xFFFFFF / 0xFF | 65 793 | 9 |
| 0xFFFFFFFF / 3 | 1 431 655 765 | 12 |

## VFMA

Cykle na jedną kopię. Kolumna „16 MHz” to też wynik przy 170 MHz z ART i z kodem w CCM.

| Co | Kod jednej kopii | 16 MHz | DISOOFP | 170 MHz bez ART | SRAM1 |
|---|---|---|---|---|---|
| VFMA, łańcuch przez akumulator | `vfma.f32 s0, s8, s9` | 3 | 3 | 3 | 3 |
| 4 VFMA, każda z innym akumulatorem | `vfma s0…s3, s8, s9` | 12 | 12 | 12 | 12 |
| 8 VFMA, każda z innym akumulatorem | `vfma s0…s7, s8, s9` | 24 | 24 | 24 | 24 |
| 2 VFMA, wynik pierwszej mnoży w drugiej | `vfma s1, s0, s9; vfma s0, s1, s9` | 8 | 8 | 8 | 8 |
| VMLA, łańcuch; 4 × VMLA | `vmla.f32 s0, s8, s9` | 3; 12 | 3; 12 | 3; 12 | 3; 12 |
| VMUL + VADD zamiast VFMA | `vmul s4, s8, s9; vadd s0, s0, s4` | 3 | 3 | 6 | 4 |
| to samo, dwa akumulatory | 2 × VMUL, 2 × VADD | 4 | 4 | 12 | 8 |
| VFMA + 1 ADDS | | 3 | 4 | 4,5 | 3 |
| VFMA + 2 ADDS | | 3 | 5 | 6 | 4 |
| VFMA + 3 ADDS | | 4 | 6 | 7,5 | 5 |
| VFMA + 4 ADDS | | 5 | 7 | 9 | 6 |
| VFMA + LDR + ADDS | | 4 | 6 | 6 | 4 |
| VFMA + MULS + ADDS | | 3 | 5 | 6 | 4 |
| VFMA + VLDR | `vfma …; vldr s10, [r2]` | 5 | 5 | 6 | 5 |
| VFMA + VSTR innego rejestru | `vfma …; vstr s10, [r2, #32]` | 4 | 4 | 6 | 4 |
| VFMA + niezależna VADD | `vfma …; vadd.f32 s1, s8, s9` | 4 | 4 | 6 | 4 |
| VFMA + VSTR wyniku | `vfma s0, …; vstr s0, [r2, #32]` | 5 | 5 | 6 | 5 |
| VFMA + ADDS + VSTR wyniku | | 5 | 5 | 7,5 | 5,5 |
| VFMA + 2 ADDS + VSTR wyniku | | 5 | 6 | 9 | 6 |
| dla porównania: VDIV + 8 ADDS | | 14 | 22 | 15 | 14 |

Fragmenty pętli z przebiegów próbnych (16 MHz):

| Co | Cykle |
|---|---|
| 2 × VLDR + 8 × VFMA (środek pętli `arm_fir_f32`) | 27 |
| VLDR i VFMA, która używa wczytanej wartości | 5 |
| 2 × VLDR i VFMA, która używa drugiej | 6 |
| VFMA + 2 × VLDR | 6 |
| VFMA + VLDR + VFMA z wczytaną wartością | 8 |
| VFMA, VSTR, VLDR, VFMA, VMUL (kawałek filtru biquad) | 12 |

**Wnioski z VFMA:**
- Jedna VFMA zajmuje FPU na 3 cykle. Kolejne VFMA nie nakładają się, nawet gdy liczą do różnych akumulatorów:
  8 niezależnych VFMA trwa 24 cykle.
- Wynik VFMA użyty jako akumulator następnej VFMA nie wydłuża czasu (3). Użyty jako mnożna wydłuża do 4 cykli
  na VFMA.
- VMLA trwa tyle samo co VFMA.
- Mnożenie z akumulacją rozpisane na VMUL + VADD z dwoma akumulatorami jest szybsze: 2 cykle na element zamiast 3.
- W czasie VFMA rdzeń wykonuje do 2 cykli zwykłych instrukcji (ADDS, LDR, MULS) za darmo. Trzecia i kolejna
  instrukcja kosztują po cyklu. Bit DISOOFP wyłącza to zjawisko: każda instrukcja czeka na koniec VFMA.
- VDIV zakrywa w ten sam sposób 8 instrukcji ADDS (14 cykli; z DISOOFP 22).
- Każda instrukcja FPU stojąca po VFMA (VLDR, VSTR, VADD) czeka, aż VFMA się skończy. Zapis wyniku VFMA przez VSTR
  to razem 5 cykli.
- Same VFMA nie zwalniają przy 170 MHz bez ART ani z kodem w SRAM1, bo FPU jest wolniejsze od pobierania kodu.
  Wolniejsze robią się dopiero mieszanki z instrukcjami całkowitymi.
- **Zgodność z CortexLab:**
  - wszystkie fragmenty z VFMA zgadzały się z modelem już w pierwszym przebiegu, model VFMA nie był zmieniany;
  - 6 kerneli z VFMA lub VMLA (`fir_f32_c`, `biquad_f32_c`, `matmul_f32_c`, `cmsis_fir_f32`, `cmsis_cfft_f32_64`,
    `cmsis_biquad_df1_f32`) dało na płytce te same sumy kontrolne co emulator.

## Przerwania (16 MHz)

| Zdarzenie | Cykle |
|---|---|
| Wejście: od początku CPSIE i (albo MSR PRIMASK) do pierwszej instrukcji procedury | 12 |
| Wywłaszczenie przez przerwanie o wyższym priorytecie | 12 |
| Powrót przez BX LR: od startu BX LR do pierwszej instrukcji programu głównego | 10 |
| Powrót przez POP {r4, pc} (od odczytów POP) | 10 |
| Tail-chaining: od startu BX LR do pierwszej instrukcji drugiej procedury | 6 |
| Wejście, gdy FPU było używane, z włączonym leniwym zapisem (tylko rezerwacja miejsca) | 12 |
| Leniwy zapis rejestrów FPU przy pierwszej instrukcji FPU w procedurze | +19 |
| Wejście z pełnym zapisem rejestrów FPU (leniwy zapis wyłączony) | 29 |
| Powrót z zapisanymi rejestrami FPU | 27 |
| Powrót, gdy rejestry FPU nie zostały zapisane | 10 |
| SysTick: czas od włączenia licznika do procedury minus okres licznika | 15 |

Co jeszcze pokazała płytka:
- **Kod wykonany przed wejściem w przerwanie.** Rdzeń wykonuje jeszcze instrukcje z następnych 4 bajtów po CPSIE i:
  - dwie 16-bitowe ADDS albo jedną 32-bitową LDR.W albo ISB;
  - to samo po MSR PRIMASK;
  - wyjątek: gdy zaraz po CPSIE i stoi CPSID i, przerwanie wchodzi przed CPSID.
- Wyrównanie adresu powrotu nie zmienia czasu powrotu z przerwania.
- Zwykły powrót z funkcji przez POP {r4, pc} do 32-bitowej instrukcji pod adresem 4n+2 trwa cykl dłużej niż
  do instrukcji pod 4n.
- Odczyt licznika DWT_CYCCNT czeka na wcześniejszy zapis i zajmuje cykl dłużej niż zwykły odczyt.
- **Rano dwie liczby różniły się od CortexLab o 1 cykl:** narzut pomiaru `cpsie_base` (9 cykli, przy innym ułożeniu
  kodu 8) i SysTick (15 zamiast 14). Po wieczornych poprawkach modelu (start SysTick, moment przyjęcia przerwania)
  obie się zgadzają. Wieczorem różnią się o 1 cykl cztery inne pomiary (patrz „Przebieg dnia”).

## Zegar 170 MHz i rodzaje pamięci

**170 MHz z ART i kod w CCM SRAM:**
- Wszystkie 91 fragmentów co do cykla tyle samo co przy 16 MHz bez wait-state'ów.
- Akcelerator ART całkowicie ukrywa 4 wait-state'y flasha w tych krótkich pętlach.

**170 MHz bez ART:**
- 70 z 91 fragmentów wolniejszych.
- Najbardziej skoki: BL + BX LR 4 → 14, NOP + B + ADD.W z celem pod 4n+2 5 → 17,75, pętla SUBS + BNE
  3 → 9,8.
- Instrukcje długie (VFMA, VDIV, dzielenie) prawie się nie zmieniają.

**Kod w SRAM1** (pobierany przez magistralę systemową):
- 60 z 91 fragmentów wolniejszych, najwyżej około 2 razy: BL + BX LR 4 → 8, 4 × VADD 4 → 8.
- Bez zmian zostały m.in. ADDS, MULS, dzielenie, VFMA, VDIV i VSQRT.

## Kernele

Wyniki ostatniego przebiegu (22:01). FIR z 8 i 24 współczynnikami doszedł wieczorem.

| Kernel | 16 MHz | 170 MHz | Czas przy 170 MHz | Suma kontrolna | CortexLab (16 MHz) |
|---|---|---|---|---|---|
| `dot_q15_c` | 1832 | 1832 | 10,8 µs | zgodna | 1831 |
| `fir_f32_c` | 19 889 | 19 889 | 117,0 µs | zgodna | 19 887 |
| `biquad_f32_c` | 4969 | 4969 | 29,2 µs | zgodna | 4956 |
| `matmul_f32_c` | 18 711 | 18 711 | 110,1 µs | zgodna | 18 710 |
| `crc32_bitwise` | 15 907 | 15 907 | 93,6 µs | zgodna | 15 905 |
| `fib_rec` | 25 910 | 25 910 | 152,4 µs | zgodna | 25 908 |
| `copy_xor` | 4112 | 4112 | 24,2 µs | zgodna | 4111 |
| `insertion_sort` | 11 774 | 11 774 | 69,3 µs | zgodna | 11 773 |
| `cmsis_dot_prod_q15` | 820 | 820 | 4,8 µs | zgodna | 818 |
| `cmsis_fir_f32` (16 współczynników) | 8305 | 8444 | 49,7 µs | zgodna | 8057 |
| `cmsis_fir_f32_t8` (8 współczynników) | 4791 | 4907 | 28,9 µs | zgodna | 4543 |
| `cmsis_fir_f32_t24` (24 współczynniki) | 11 819 | 11 935 | 70,2 µs | zgodna | 11 571 |
| `cmsis_cfft_f32_64` | 4122 | 4841 | 28,5 µs | zgodna | 4065 |
| `cmsis_biquad_df1_f32` | 4850 | 4850 | 28,5 µs | zgodna | 4717 |

**Czasy na płytce:**
- Przy 170 MHz 10 z 14 kerneli potrzebuje dokładnie tyle samo cykli co przy 16 MHz.
- `cmsis_cfft_f32_64` potrzebuje przy 170 MHz o 17 % cykli więcej, FIR o 116–139 cykli więcej (1,0–2,4 %).
  Tu ART nie ukrywa wait-state'ów w całości.
- Przy 170 MHz siedem kerneli wahało się między powtórzeniami o 1–3 cykle, a FIR z 8 i 24 współczynnikami
  o 23 cykle.
- Cykle zależą też od położenia kodu w pamięci. W 19 przebiegach z różnym ułożeniem programu `cmsis_fir_f32`
  trwał od 8302 do 8306 cykli, a `cmsis_cfft_f32_64` od 4122 do 4129. W ramach jednego przebiegu wszystkie
  powtórzenia przy 16 MHz dawały tę samą liczbę.

**Porównanie z CortexLab (16 MHz):**
- Funkcje w C różnią się od modelu o 1–2 cykle, `biquad_f32_c` o 13.
- `matmul_f32_c`: rano model był o 131 cykli za wolny. Po wieczornej poprawce (skok po VSTMIA bez kary
  za cel pod 4n+2) różnica to 1 cykl.
- Funkcje CMSIS-DSP są na płytce wolniejsze niż w modelu: FIR o 248 cykli przy 8, 16 i 24 współczynnikach (5,2 %,
  3,0 % i 2,1 %), biquad o 133 (2,7 %), FFT o 57 (1,4 %). Przyczyna: 32-bitowe odczyty i zapisy pod adresem 4n+2
  (patrz „Przebieg dnia”).

## Czego płytka nie rozstrzygnęła

Stan po ostatnim przebiegu (22:01). Większość pozycji, które rano nie miały pomiaru, zmierzono wieczorem (patrz
„Przebieg dnia”): LDRD/STRD, LDM/STM, TBB/TBH, niewyrównane zapisy, LDREX/STREX, bariery, MRS/MSR, instrukcje DSP,
odmiany VFMA, VNEG/VABS, VLDM/VSTM z 8 i 16 rejestrami, zapis FPSCR, FPU na liczbach szczególnych, późne
zgłoszenie, zgłoszenie w trakcie powrotu, przerwanie w środku LDM, UDIV i VDIV, dane w CCM i stałe we flashu.

**Zmierzone, ale CortexLab tego nie liczy** (opis w `docs/timing-model.md`, „Niepewności”):
- 32-bitowe odczyty i zapisy pod adresem 4n+2, a przez to nadwyżka funkcji CMSIS-DSP (57–248 cykli przy 16 MHz).
  Pomiary nie dały jednej reguły, która opisuje wszystkie ciągi.
- Przejścia między pamięciami układu (flash, CCM, SRAM1, SRAM2, rejestry NVIC).
- Flash bez ART, kod w SRAM1, długie ciągi kodu i kernele przy 170 MHz.
- `biquad_f32_c` (13 cykli) i `arm_cfft_f32` (57 cykli) nie były rozkładane na części.
- Cztery pomiary przerwań różnią się od modelu o 1 cykl, zależnie od ułożenia kodu.

**Zmierzone, emulator z założenia tego nie odtwarza:** flagi wyjątków FPU w FPSCR, tryby zaokrąglania inne niż do
najbliższej, tryby FZ i DN (370 testów wyników instrukcji). Wyniki płytki są zapisane w raporcie.

**Nadal bez pomiaru:**
- Wybudzenie z WFI i WFE ze stanu uśpienia (mierzone było tylko WFE, które nie usypia, bo zdarzenie już czekało).
- Kernele skompilowane clangiem: program płytki buduje się clangiem, ale uruchamiano tylko wersję z GCC.

**Inne rdzenie:**
- M0, M0+, M3, M7, M33 i M55 nie mają żadnego pomiaru, a Helium (M55) nie da się sprawdzić na tej płytce.
- M33 używa w CortexLab czasów zmierzonych na M4, bez sprawdzenia.

## Stan płytki po teście

- Na płytce został program kalibracyjny z 22:01. Używa tylko:
  - diody LD2 (PA5);
  - przycisku B1 (PC13);
  - portu szeregowego przez ST-LINK (PA2, PA3).
- Pozostałe piny są w stanie po resecie: wejście analogowe, wysoka impedancja.
- Wcześniejszy program do sterowania silnikiem został nadpisany i trzeba go wgrać ponownie ze swojego projektu.

## Załącznik: wszystkie 91 fragmentów

Cykle na jedną kopię kodu.
- „16 MHz”: fazy A, B, C i E (wszystkie dały te same liczby).
- „170 MHz bez ART”: faza D.
- „SRAM1”: faza F.
- Ostatnia kolumna: wynik z ACTLR.DISOOFP albo DISFOLD, gdy różni się od zwykłego.

Wszystkie liczby w kolumnie „16 MHz” są równe modelowi CortexLab.

| przypadek | kod jednej kopii | 16 MHz | 170 MHz bez ART | SRAM1 | DISOOFP / DISFOLD |
|---|---|---|---|---|---|
| `alu` | `adds r0, #1` | 1 | 1,5 | 1 | = |
| `alu_pair` | `adds r0, #1; adds r1, #1` | 2 | 3 | 2 | = |
| `ldr_x4` | `ldr r0, [r2]; ldr r1, [r2, #4]; ldr r3, [r2, #8]; ldr r0, [r2, #12]` | 4 | 6 | 6 | = |
| `ldr_use` | `ldr r0, [r2]; adds r1, r0, #1` | 3 | 3 | 4 | = |
| `agu` | `adds r3, r2, #0; ldr r0, [r3]` | 4 | 4 | 4 | = |
| `str_x2` | `str r0, [r2, #16]; str r1, [r2, #20]` | 2 | 3 | 3,75 | = |
| `muls` | `muls r0, r1, r0` | 1 | 1,5 | 1 | = |
| `b_fwd` | `b 1f; 1:` | 2 | 5 | 4 | = |
| `bl_bxlr` | `bl calib_leaf` | 4 | 14 | 8 | = |
| `blx_bxlr` | `blx r3` (przed: `movs r3, #252; ldr r3, [r2, r3]`) | 5 | 16,5625 | 8 | = |
| `bl_pushpop` | `bl calib_leaf_pp` | 11 | 21 | 15 | = |
| `loop_subs_bne` | `.p2align 2; 1:; subs r0, #1; bne 1b` | 3 | 9,8125 | 4 | = |
| `ldr_ldr_dep` | `ldr r3, [r2, #120]; ldr r0, [r3]` | 3 | 3 | 4 | = |
| `ldr_alu_ldr` | `ldr r0, [r2]; adds r1, #1; ldr r3, [r2, #4]` | 4 | 4,5 | 5 | = |
| `b_unal16` | `.p2align 2; b.n 1f; 1:; adds r0, #1` | 3 | 9 | 6 | = |
| `dual_add_dep` | `adds r0, #1; adds r0, #1` | 2 | 3 | 2 | = |
| `dual_add_ldr` | `adds r0, #1; ldr r1, [r2]` | 3 | 3 | 4 | = |
| `dual_ldr_add` | `ldr r1, [r2]; adds r0, #1` | 3 | 3 | 4 | = |
| `dual_ldr_ldr` | `ldr r0, [r2]; ldr r1, [r2, #4]` | 2 | 3 | 3 | = |
| `dual_add_str` | `adds r0, #1; str r1, [r2, #16]` | 2 | 3 | 2 | = |
| `dual_mov_b` | `movs r0, #1; b 1f; 1:` | 3 | 8,5 | 4 | = |
| `str_ldr` | `str r1, [r2, #24]; ldr r0, [r2]` | 2 | 3 | 3 | = |
| `ldr_str_alu` | `ldr r0, [r2]; str r0, [r2, #24]; adds r1, #1` | 3 | 4,5 | 4 | = |
| `add32` | `add.w r0, r0, #1` | 1 | 3 | 2 | = |
| `b_al32` | `.p2align 2; nop; b.n 1f; 1:; add.w r0, r0, #1` | 4 | 16 | 6 | = |
| `b_unal32` | `.p2align 2; b.n 1f; 1:; add.w r0, r0, #1` | 5 | 17,75 | 8 | = |
| `mla` | `mla r0, r1, r3, r0` | 1 | 3 | 2 | = |
| `umull` | `umull r0, r1, r3, r12` | 1 | 3 | 2 | = |
| `udiv_small` | `udiv r0, r1, r3` (przed: `movw r1, #1000; movs r3, #7`) | 6 | 6 | 6 | = |
| `udiv_big` | `udiv r0, r1, r3` (przed: `mvn r1, #0; movs r3, #3`) | 12 | 12 | 12 | = |
| `lsl_use` | `lsls r0, r1, #2; adds r3, r0, r1` | 2 | 3 | 2 | = |
| `ldr_unal` | `ldr.w r0, [r2, #1]; adds r1, #1` | 5 | 5,25 | 8 | = |
| `ldr_str` | `ldr r0, [r2]; str r0, [r2, #24]` | 2 | 3 | 3 | = |
| `it_fold` | `cmp r0, #0; it eq; addeq r1, #1` | 2 | 4,5 | 3 | DISFOLD 3 |
| `loop_al32` | `.p2align 2; 1:; subs.w r0, r0, #1; bne 1b` | 3 | 11 | 6,0625 | = |
| `loop_unal32` | `.p2align 2; nop; 1:; subs.w r0, r0, #1; bne 1b` | 4 | 11 | 6,125 | = |
| `dual_add_w` | `adds r0, #1; add.w r1, r1, #1` | 2 | 4,5 | 3 | = |
| `udiv_b4` | `udiv r0, r1, r3` (przed: `movw r1, #0x100; movs r3, #0x10`) | 6 | 6 | 6 | = |
| `udiv_lt` | `udiv r0, r1, r3` (przed: `movs r1, #7; movw r3, #1000`) | 3 | 3 | 3 | = |
| `udiv_zero` | `udiv r0, r1, r3` (przed: `movw r1, #1000; movs r3, #0`) | 2 | 3 | 2 | = |
| `sdiv_neg` | `sdiv r0, r1, r3` (przed: `movw r1, #1000; negs r1, r1; movs r3, #7`) | 6 | 6 | 6 | = |
| `ldrh_wb2` | `ldrh r0, [r3, #2]!; ldrh r1, [r12, #2]!` (przed: `mov r3, r2; mov r12, r2`) | 2 | 6,125 | 4 | = |
| `smlad` | `smlad r0, r1, r3, r0` | 1 | 3 | 2 | = |
| `smlal` | `smlal r0, r1, r3, r12` | 1 | 3 | 2 | = |
| `vfma_acc` | `vfma.f32 s0, s8, s9` | 3 | 3 | 3 | = |
| `vfma_x4` | `vfma.f32 s0, s8, s9; vfma.f32 s1, s8, s9; vfma.f32 s2, s8, s9; vfma.f32 s3, s8, s9` | 12 | 12 | 12 | = |
| `vfma_x8` | `vfma.f32 s0, s8, s9; vfma.f32 s1, s8, s9; vfma.f32 s2, s8, s9; vfma.f32 s3, s8, s9; vfma.f32 s4, s8, s9; vfma.f32 s5, s8, s9; vfma.f32 s6, s8, s9; vfma.f32 s7, s8, s9` | 24 | 24 | 24 | = |
| `vfma_mul` | `vfma.f32 s1, s0, s9; vfma.f32 s0, s1, s9` | 8 | 8 | 8 | = |
| `vmla_acc` | `vmla.f32 s0, s8, s9` | 3 | 3 | 3 | = |
| `vmla_x4` | `vmla.f32 s0, s8, s9; vmla.f32 s1, s8, s9; vmla.f32 s2, s8, s9; vmla.f32 s3, s8, s9` | 12 | 12 | 12 | = |
| `vmul_vadd` | `vmul.f32 s4, s8, s9; vadd.f32 s0, s0, s4` | 3 | 6 | 4 | = |
| `vmul_vadd_x2` | `vmul.f32 s4, s8, s9; vmul.f32 s5, s8, s9; vadd.f32 s0, s0, s4; vadd.f32 s1, s1, s5` | 4 | 12 | 8 | = |
| `vfma_2alu` | `vfma.f32 s0, s8, s9; adds r0, #1; adds r1, #1` | 3 | 6 | 4 | DISOOFP 5 |
| `vfma_ldr_alu` | `vfma.f32 s0, s8, s9; ldr r0, [r2]; adds r1, #1` | 4 | 6 | 4 | DISOOFP 6 |
| `vfma_mul_alu` | `vfma.f32 s0, s8, s9; muls r0, r1, r0; adds r1, #1` | 3 | 6 | 4 | DISOOFP 5 |
| `vfma_vldr` | `vfma.f32 s0, s8, s9; vldr s10, [r2]` | 5 | 6 | 5 | = |
| `vfma_vstr` | `vfma.f32 s0, s8, s9; vstr s10, [r2, #32]` | 4 | 6 | 4 | = |
| `vfma_vadd` | `vfma.f32 s0, s8, s9; vadd.f32 s1, s8, s9` | 4 | 6 | 4 | = |
| `vdiv_8alu` | `vdiv.f32 s0, s8, s9; adds r0, #1; adds r1, #1; adds r0, #1; adds r1, #1; adds r0, #1; adds r1, #1; adds r0, #1; adds r1, #1` | 14 | 15 | 14 | DISOOFP 22 |
| `vdiv_vadd` | `vdiv.f32 s0, s8, s9; vadd.f32 s1, s8, s9` | 15 | 15 | 15 | = |
| `vsqrt` | `vsqrt.f32 s0, s8` | 14 | 14 | 14 | = |
| `vadd_x4` | `vadd.f32 s0, s8, s9; vadd.f32 s1, s8, s9; vadd.f32 s2, s8, s9; vadd.f32 s3, s8, s9` | 4 | 12 | 8 | = |
| `vadd_dep` | `vadd.f32 s0, s0, s9` | 2 | 3 | 2 | = |
| `vmul_dep` | `vmul.f32 s0, s0, s8` | 2 | 3 | 2 | = |
| `vadd_vstr` | `vadd.f32 s0, s8, s9; vstr s0, [r2, #32]` | 3 | 6 | 4 | = |
| `vldr_vadd` | `vldr s0, [r2]; vadd.f32 s1, s0, s0` | 3 | 6 | 4 | = |
| `vmov_rs_use` | `vmov r0, s8; adds r1, r0, #1` | 2 | 4,5 | 3 | = |
| `vmov_sr_use` | `vmov s0, r1; vadd.f32 s1, s0, s0` | 2 | 6 | 4 | = |
| `vmov_rs_x2` | `vmov r0, s8; vmov r1, s9` | 2 | 6 | 4 | = |
| `vcmp_vmrs` | `vcmp.f32 s8, s9; vmrs APSR_nzcv, fpscr` | 2 | 6 | 4 | = |
| `vcvt_use` | `vcvt.s32.f32 s0, s8; vmov r0, s0` | 3 | 6 | 4 | = |
| `vcvt_x4` | `vcvt.f32.s32 s0, s4; vcvt.f32.s32 s1, s5; vcvt.f32.s32 s2, s6; vcvt.f32.s32 s3, s7` | 4 | 12 | 8 | = |
| `vldr_x4` | `vldr s0, [r2]; vldr s1, [r2, #4]; vldr s2, [r2, #8]; vldr s3, [r2, #12]` | 4 | 12 | 8 | = |
| `vstr_x4` | `vstr s0, [r2, #32]; vstr s1, [r2, #36]; vstr s2, [r2, #40]; vstr s3, [r2, #44]` | 4 | 12 | 8 | = |
| `ldr_vldr` | `ldr r0, [r2]; vldr s1, [r2, #4]` | 2 | 4,5 | 3,5 | = |
| `vldm4` | `vldmia r2, {s0-s3}` | 5 | 5 | 6 | = |
| `vpush_vpop4` | `vpush {s0-s3}; vpop {s0-s3}` | 10 | 10 | 12 | = |
| `vldr64` | `vldr d4, [r2]` | 3 | 3 | 4 | = |
| `vfma_1alu` | `vfma.f32 s0, s8, s9; adds r0, #1` | 3 | 4,5 | 3 | DISOOFP 4 |
| `vfma_3alu` | `vfma.f32 s0, s8, s9; adds r0, #1; adds r1, #1; adds r0, #1` | 4 | 7,5 | 5 | DISOOFP 6 |
| `vfma_4alu` | `vfma.f32 s0, s8, s9; adds r0, #1; adds r1, #1; adds r0, #1; adds r1, #1` | 5 | 9 | 6 | DISOOFP 7 |
| `vfma_vstr_dep` | `vfma.f32 s0, s8, s9; vstr s0, [r2, #32]` | 5 | 6 | 5 | = |
| `vfma_alu_vstr` | `vfma.f32 s0, s8, s9; adds r0, #1; vstr s0, [r2, #32]` | 5 | 7,5 | 5,5 | = |
| `vfma_2alu_vstr` | `vfma.f32 s0, s8, s9; adds r0, #1; adds r1, #1; vstr s0, [r2, #32]` | 5 | 9 | 6 | DISOOFP 6 |
| `vadd_alu_vstr` | `vadd.f32 s0, s8, s9; adds r0, #1; vstr s0, [r2, #32]` | 3 | 7,5 | 5 | = |
| `vadd_2alu_vstr` | `vadd.f32 s0, s8, s9; adds r0, #1; adds r1, #1; vstr s0, [r2, #32]` | 4 | 9 | 6 | = |
| `vcmp_vmrs_use` | `vcmp.f32 s8, s9; vmrs APSR_nzcv, fpscr; adcs r0, r1` | 3 | 7,5 | 5 | = |
| `vcmp_alu_vmrs` | `vcmp.f32 s8, s9; adds r0, #1; vmrs APSR_nzcv, fpscr` | 3 | 7,5 | 5 | = |
| `vmov_rrd` | `vmov r0, r1, d4; adds r3, r1, #1` | 3 | 4,5 | 3 | = |
| `vmov32_rd` | `.inst.w 0xee340b10; adds r1, r0, #1` | 2 | 4,5 | 3 | = |
| `vstr_vldr` | `vstr s0, [r2, #32]; vldr s1, [r2]` | 2 | 6 | 4 | = |
