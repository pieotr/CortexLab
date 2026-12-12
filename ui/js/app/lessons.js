/* CortexLab — lekcje: część wspólna (potok, pamięć, skoki, tryby potoku, opcje kompilatora, przerwania, Q15, pomiar)
 * i część dla konkretnych rdzeni (M0/M0+, M3, M4, M7, M33). Każdy widżet: asembler z kosztem każdej linii,
 * odpowiednik linii w C i idiomatyczna wersja w C. Fragmenty asemblera są asemblowane przy budowaniu
 * (tools/build_lessons.js → lessons_data.js) dla rdzenia lekcji. */
(function (CL) {
  'use strict';
  const U = CL.U;

  // v: { id, label, asm, c: [C dla każdej linii asm], csrc: wersja w C, loop, per }
  const COMMON = [
    {
      id: 'potok',
      title: 'Potok: jak procesor nakłada instrukcje',
      html: `<p>Każda instrukcja przechodzi przez etapy: <b>F</b> (pobranie z pamięci), <b>D</b> (dekodowanie, odczyt rejestrów) i <b>E</b> (wykonanie: ALU, mnożarka, dostęp do pamięci). W potoku, gdy jedna instrukcja jest w E, następna jest już w D, a kolejna w F. W idealnym przypadku każdy cykl kończy jedną instrukcję.</p>
  <table class="tbl"><thead><tr><th>rdzeń</th><th>etapy</th><th>wydawanie</th><th>koszt wykonanego skoku</th></tr></thead><tbody>
  <tr><td>Cortex-M0</td><td class="n">3</td><td>1 instrukcja / cykl</td><td>3 cykle</td></tr>
  <tr><td>Cortex-M0+</td><td class="n">2</td><td>1 / cykl</td><td>2 cykle</td></tr>
  <tr><td>Cortex-M3, M4</td><td class="n">3 (+ prefetch)</td><td>1 / cykl</td><td>1 + P (P = 1…3): B, BL, BX LR 2 cykle; BX Rm, MOV PC 3; LDR PC, POP {pc} P = 3</td></tr>
  <tr><td>Cortex-M33</td><td class="n">3</td><td>1 / cykl w modelu (rdzeń ma ograniczony dual-issue, ARM nie publikuje reguł)</td><td>ARM nie publikuje; model przyjmuje jak M4</td></tr>
  <tr><td>Cortex-M7</td><td class="n">6</td><td>do 2 / cykl (dual-issue)</td><td>trafiona predykcja: 1 cykl, skok może iść w parze z inną instrukcją; chybiona: kilka cykli więcej (ARM nie publikuje dokładnej wartości, model dolicza 7)</td></tr>
  <tr><td>Cortex-M55</td><td class="n">4 (FPU i Helium: 5)</td><td>do 2 / cykl tylko dla par instrukcji 16-bitowych; Helium: wektor 128-bit w 2 taktach</td><td>B: 2 cykle, przewidziany skok wstecz i LE od drugiej iteracji: bez kary (Arm Cortex-M55 Software Optimization Guide)</td></tr></tbody></table>
  <p>Potok psują trzy rzeczy. <b>Zależności</b>: instrukcja potrzebuje wyniku, którego jeszcze nie ma. <b>Instrukcje wielocyklowe</b>: LDR, dzielenie, VDIV, PUSH z wieloma rejestrami. <b>Skoki</b>: po wykonanym skoku pobrane instrukcje idą do kosza i potok napełnia się od nowa.</p>`,
      widget: {
        variants: [
          {
            id: 'p_alu',
            label: '4× ADD niezależne',
            asm: 'adds r0, r0, #1\nadds r1, r1, #1\nadds r2, r2, #1\nadds r3, r3, #1',
            c: ['a++;', 'b++;', 'c++;', 'd++;'],
            csrc: 'a++; b++; c++; d++;   /* cztery niezależne zmienne */',
          },
          {
            id: 'p_dep',
            label: '4× ADD zależne',
            asm: 'adds r0, r0, #1\nadds r0, r0, r0\nadds r0, r0, #3\nadds r0, r0, r0',
            c: ['a = a + 1;', 'a = a + a;', 'a = a + 3;', 'a = a + a;'],
            csrc: 'a = ((a + 1) * 2 + 3) * 2;   /* każdy krok czeka na poprzedni */',
          },
          {
            id: 'p_agu',
            label: 'ADD → adres odczytu',
            asm: 'adds r4, r4, #4\nldr r0, [r4]\nadds r4, r4, #4\nldr r1, [r4]',
            c: ['p++;', 'x0 = *p;   /* adres z poprzedniej instrukcji */', 'p++;', 'x1 = *p;'],
            csrc: 'x0 = *++p; x1 = *++p;',
          },
          {
            id: 'p_loop',
            label: 'pętla: SUBS + BNE',
            asm: 'l: adds r0, r0, #1\nsubs r2, r2, #1\nbne l',
            loop: true,
            c: ['x++;', 'n--;   /* ustawia flagę Z */', 'if (n != 0) goto l;'],
            csrc: 'do { x++; } while (--n);',
          },
        ],
      },
      after: `<p><b>Dlaczego zależne ADD nie są wolniejsze na M0–M4 i M33?</b> Każda instrukcja ALU (ADD, SUB, AND, MOV…) trwa 1 cykl, a jej wynik jest przekazywany prosto na wejście ALU w następnym cyklu (forwarding, bypass). Kolejna instrukcja nie czeka na zapis do rejestru, więc łańcuch zależnych ADD idzie z prędkością 1 instrukcja na cykl, tak samo jak niezależne. Potwierdza to tabela czasów w dokumentacji technicznej Cortex-M4 (ADD: 1 cykl) i model potoku M4 w GCC („ALU and multiply is one cycle”).</p>
  <p><b>Kiedy zależność kosztuje?</b> Na M3/M4 wtedy, gdy wynik ALU jest użyty jako <b>adres</b> odczytu lub zapisu w następnej instrukcji: do generatora adresu nie ma ścieżki forwardingu, więc dochodzi 1 cykl (wariant „ADD → adres odczytu”). Podobnie odczyt, którego adres pochodzi z poprzedniego odczytu, traci nakładanie (+1), a wynik VADD/VMUL użyty od razu kosztuje +1. Wynik LDR, MUL albo UDIV użyty w następnej instrukcji ALU nic nie dokłada, bo te instrukcje i tak zajmują etap E do końca. Na M7 i M55 kosztuje każda taka zależność (wynik LDR i MUL jest gotowy po 2 cyklach), a różnicę widać już na ADD: niezależne idą parami (2 na cykl, na M55 tylko 16-bitowe, jak tu), zależne nie.</p>
  <p>W pętli z trzech instrukcji wykonany skok kosztuje na M3/M4 1+P cykli (P to ponowne napełnienie potoku, 1–3 zależnie od wyrównania celu i tego, czy adres jest znany wcześnie), czyli połowę czasu iteracji (2 z 4 cykli), a na M0 3 z 5. Dlatego rozwijanie pętli tyle daje. Zmień rdzeń w nagłówku lekcji i porównaj.</p>`,
    },
    {
      id: 'load',
      title: 'Odczyt z pamięci: LDR i pipelining',
      html: `<p>Na M3/M4/M33 pojedynczy <code>LDR</code> zajmuje etap E przez 2 cykle: faza adresu i faza danych. Jeśli zaraz po nim idzie kolejny LDR, którego adres <b>nie zależy</b> od wyniku poprzedniego, fazy się nakładają i N odczytów kosztuje N+1 cykli. Na M0/M0+ każdy LDR to 2 cykle. Na M7 odczyt zajmuje jedno miejsce wydania, a wynik jest gotowy po 2 cyklach. Dwa odczyty według niezależnych pomiarów nie idą w parze (TRM M7 pisze, że mogą; model idzie za pomiarem).</p>
  <p>Dwie pułapki. Na M3/M4 adres liczony instrukcją ALU tuż przed odczytem kosztuje +1 cykl (AGU). Odczyt, którego adres zależy od poprzedniego odczytu (przechodzenie po liście), nie korzysta z nakładania na żadnym rdzeniu.</p>`,
      widget: {
        variants: [
          {
            id: 'l_group',
            label: '4 odczyty razem, potem liczenie',
            asm: 'ldr r0, [r4]\nldr r1, [r4, #4]\nldr r2, [r4, #8]\nldr r3, [r4, #12]\nadds r0, r0, r1\nadds r2, r2, r3',
            c: ['x0 = p[0];', 'x1 = p[1];', 'x2 = p[2];', 'x3 = p[3];', 's0 = x0 + x1;', 's1 = x2 + x3;'],
            csrc: 'int32_t x0 = p[0], x1 = p[1], x2 = p[2], x3 = p[3];   /* najpierw wszystkie odczyty */\ns0 = x0 + x1; s1 = x2 + x3;',
          },
          {
            id: 'l_mixed',
            label: 'odczyt, użycie, odczyt, użycie',
            asm: 'ldr r0, [r4]\nadds r5, r5, r0\nldr r1, [r4, #4]\nadds r5, r5, r1\nldr r2, [r4, #8]\nadds r5, r5, r2\nldr r3, [r4, #12]\nadds r5, r5, r3',
            c: ['x = p[0];', 's += x;', 'x = p[1];', 's += x;', 'x = p[2];', 's += x;', 'x = p[3];', 's += x;'],
            csrc: 's += p[0]; s += p[1]; s += p[2]; s += p[3];',
          },
          {
            id: 'l_agu',
            label: 'adres z poprzedniej instrukcji',
            asm: 'adds r4, r4, #4\nldr r0, [r4]\nadds r4, r4, #4\nldr r1, [r4]',
            c: ['p++;', 'x0 = *p;', 'p++;', 'x1 = *p;'],
            csrc: 'x0 = *++p; x1 = *++p;   /* lepiej: x0 = p[1]; x1 = p[2]; p += 2; */',
          },
        ],
      },
      after: `<p>Wniosek dla C: wczytaj kilka wartości naraz, a dopiero potem licz. Tak zbudowane są pętle w CMSIS-DSP (<code>x0 = *px++; x1 = *px++; …</code>). Kompilator z -O2 sam układa odczyty w grupy, o ile wolno mu je przestawić (patrz reguła <code>restrict</code> w Sugestiach).</p>`,
    },
    {
      id: 'skoki',
      title: 'Skoki i rozwijanie pętli',
      html: `<p>Pętla z jednym MAC na iterację to: 2 odczyty, mnożenie z akumulacją, inkrementacje, licznik i skok wstecz. Po rozwinięciu ×4 narzut licznika i skoku rozkłada się na 4 elementy, a kompilator ma więcej niezależnych instrukcji do przeplecenia.</p>`,
      widget: {
        variants: [
          {
            id: 's_x1',
            label: '1 element / iterację',
            loop: true,
            per: 1,
            asm: 'l: ldr r3, [r0], #4\nldr r5, [r1], #4\nmla r6, r3, r5, r6\nsubs r2, r2, #1\nbne l',
            c: ['x = *a++;', 'y = *b++;', 'acc += x * y;', 'n--;', 'if (n) goto l;'],
            csrc: 'for (int i = 0; i < n; i++) acc += a[i] * b[i];',
          },
          {
            id: 's_x4',
            label: '4 elementy / iterację',
            loop: true,
            per: 4,
            asm: 'l: ldmia r0!, {r3, r4, r5, r7}\nldmia r1!, {r8, r9, r10, r11}\nmla r6, r3, r8, r6\nmla r12, r4, r9, r12\nmla r6, r5, r10, r6\nmla r12, r7, r11, r12\nsubs r2, r2, #1\nbne l',
            c: [
              'x0..x3 = a[0..3]; a += 4;',
              'y0..y3 = b[0..3]; b += 4;',
              'acc0 += x0 * y0;',
              'acc1 += x1 * y1;',
              'acc0 += x2 * y2;',
              'acc1 += x3 * y3;',
              'n4--;',
              'if (n4) goto l;',
            ],
            csrc: 'for (int i = 0; i < n; i += 4) {\n    acc0 += a[i] * b[i];     acc1 += a[i+1] * b[i+1];\n    acc0 += a[i+2] * b[i+2]; acc1 += a[i+3] * b[i+3];\n}',
          },
        ],
      },
      after: `<p>GCC przy <code>-O2</code>/<code>-O3</code> <b>nie rozwija</b> pętli o nieznanej liczbie iteracji, chyba że dodasz <code>-funroll-loops</code>. Clang dla rdzeni Cortex-M rozwija takie pętle już przy -O2 (zwykle ×4; sprawdzone dla clang 18 i 23). Na M7 predyktor skoków zwykle ukrywa koszt skoku w pętli, więc zysk z rozwinięcia bierze się głównie z niezależnych akumulatorów i parowania instrukcji.</p>`,
    },
    {
      id: 'tryby',
      title: 'Bez potoku, zimny, rozgrzany, ideał',
      html: `<p>W zakładce Porównanie każdy build ma cztery liczby. Razem pokazują, ile daje potok i ile jeszcze można odzyskać.</p>
  <table class="tbl"><tbody>
  <tr><td><b>bez potoku</b></td><td>Każda instrukcja przechodzi wszystkie etapy, zanim ruszy następna. Tak działałby procesor bez nakładania instrukcji. Punkt odniesienia dla zysku z potoku.</td></tr>
  <tr><td><b>potok zimny</b></td><td>Pierwsze wykonanie funkcji: pusty potok, zimny predyktor skoków (M7), puste ART/cache. Tyle trwa funkcja wołana rzadko, np. w przerwaniu raz na jakiś czas.</td></tr>
  <tr><td><b>potok rozgrzany</b></td><td>Kolejne wykonania: predyktor zna skoki, ART/cache trzyma kod i dane. Ustaw „Powtórzenia” ≥ 2 (Kod → Co mierzymy → Zaawansowane). Tyle trwa funkcja w pętli przetwarzania sygnału.</td></tr>
  <tr><td><b>ideał</b></td><td>Każda instrukcja w swoim minimalnym czasie, zero przestojów i kar za skoki (na M7: pełne parowanie). Ideał podzielony przez zmierzony czas to <b>wykorzystanie potoku</b>, a różnica między nimi to zapas do odzyskania przeplotem, akumulatorami i rozwinięciem.</td></tr></tbody></table>`,
      widget: {
        variants: [
          {
            id: 't_chain',
            label: 'łańcuch zależności (słabe wykorzystanie)',
            loop: true,
            per: 1,
            asm: 'l: ldr r3, [r0], #4\nmul r3, r3, r3\nadds r6, r6, r3\nsubs r2, r2, #1\nbne l',
            c: ['x = *p++;', 'x = x * x;', 'acc += x;', 'n--;', 'if (n) goto l;'],
            csrc: 'for (int i = 0; i < n; i++) acc += p[i] * p[i];',
          },
          {
            id: 't_inter',
            label: 'przeplot dwóch elementów',
            loop: true,
            per: 2,
            asm: 'l: ldr r3, [r0], #4\nldr r4, [r0], #4\nmul r3, r3, r3\nmul r4, r4, r4\nadds r6, r6, r3\nadds r7, r7, r4\nsubs r2, r2, #1\nbne l',
            c: [
              'x0 = *p++;',
              'x1 = *p++;',
              'x0 = x0 * x0;',
              'x1 = x1 * x1;',
              'acc0 += x0;',
              'acc1 += x1;',
              'n2--;',
              'if (n2) goto l;',
            ],
            csrc: 'for (int i = 0; i < n; i += 2) {\n    int32_t x0 = p[i], x1 = p[i + 1];\n    acc0 += x0 * x0; acc1 += x1 * x1;\n}',
          },
        ],
      },
    },
    {
      id: 'opcje',
      title: 'Co robią -O0…-Ofast i -flto',
      html: `<table class="tbl"><thead><tr><th>opcja</th><th>najważniejsze dla Cortex-M</th></tr></thead><tbody>
  <tr><td><code>-O0</code></td><td>Każda zmienna żyje na stosie, każde wyrażenie to odczyt, obliczenie, zapis. Wygodne w debugowaniu, zwykle kilka razy wolniejsze od -O2.</td></tr>
  <tr><td><code>-O1</code></td><td>Zmienne w rejestrach, proste optymalizacje, inline funkcji wołanych raz.</td></tr>
  <tr><td><code>-O2</code></td><td>Szeregowanie instrukcji pod potok danego rdzenia (modele cortex-m4.md, cortex-m7.md w GCC), inline małych funkcji, propagacja stałych. GCC nie rozwija pętli o nieznanej długości, clang rozwija je już tutaj (zwykle ×4).</td></tr>
  <tr><td><code>-O3</code></td><td>Agresywniejszy inline, <code>-funswitch-loops</code>, klony funkcji dla stałych argumentów, <code>-fpeel-loops</code>. Kod rośnie. Wektoryzacja nie pomaga na M0–M7, bo nie mają NEON ani Helium. Na M55 GCC 14 wektoryzuje pętle instrukcjami Helium dopiero przy -O3, clang już przy -O2.</td></tr>
  <tr><td><code>-Os</code></td><td>Jak -O2, ale bez zmian, które powiększają kod.</td></tr>
  <tr><td><code>-Ofast</code></td><td>-O3 + <code>-ffast-math</code>: wolno zmieniać kolejność działań float, zamieniać <code>x/c</code> na <code>x·(1/c)</code>, pomijać NaN/inf i errno. GCC włącza też <code>-fallow-store-data-races</code>. Clang od wersji 19 uznaje <code>-Ofast</code> za przestarzałe i zaleca <code>-O3 -ffast-math</code> (tak CortexLab przekazuje tę opcję do clanga). Wynik może się różnić na ostatnich bitach (pokazują to zakładki Wyjścia i Testy).</td></tr>
  <tr><td><code>-ffp-contract</code></td><td>Łączenie <code>a*b+c</code> w jedną instrukcję VFMA. GCC robi to domyślnie (<code>=fast</code>) w trybie GNU C i w C++; przy <code>-std=c11</code>/<code>c17</code> domyślnie nie. Clang domyślnie łączy tylko w obrębie jednego wyrażenia (<code>=on</code>), a dla M4 i M33 i tak zostawia VMUL+VADD, bo uznaje je za szybsze.</td></tr>
  <tr><td><code>-flto</code></td><td>Optymalizacja całego programu przy linkowaniu: inline między plikami, specjalizacja funkcji (<code>.constprop</code>), usuwanie nieużywanego kodu i <b>zmiennych, których nikt w kodzie nie zapisuje</b>. Kod zależny od ISR/DMA/debuggera musi używać <code>volatile</code>.</td></tr>
  <tr><td><code>-funroll-loops</code></td><td>Rozwijanie pętli. W GCC dopiero z <code>-fvariable-expansion-in-unroller</code> powstaje kilka akumulatorów, a dla float tylko wtedy, gdy wolno zmieniać kolejność działań (<code>-ffast-math</code> / <code>-fassociative-math</code>).</td></tr>
  <tr><td><code>-mcpu=…</code></td><td>Wybiera zestaw instrukcji i model potoku. Ten sam kod z <code>-mcpu=cortex-m7</code> jest inaczej szeregowany niż dla M4.</td></tr></tbody></table>
  <p>Przykłady: <button class="lnk" data-ex="lto">Pułapka -flto</button>, <button class="lnk" data-ex="clone">LTO: stały argument przez granicę plików</button>.</p>`,
    },
    {
      id: 'przerwania',
      title: 'Przerwania: koszt wejścia, wyjścia i tail-chaining',
      html: `<p>Gdy przychodzi przerwanie, rdzeń sprzętowo odkłada na stos 8 rejestrów (R0–R3, R12, LR, PC, xPSR), pobiera adres procedury z tablicy wektorów i ładuje do LR wartość EXC_RETURN. Dzięki temu procedura obsługi to zwykła funkcja w C.</p>
  <table class="tbl"><thead><tr><th>rdzeń</th><th class="n">wejście</th><th class="n">wyjście</th><th class="n">tail-chain</th></tr></thead><tbody>
  <tr><td>M0</td><td class="n">16</td><td class="n">≈16*</td><td class="n">≈6*</td></tr><tr><td>M0+</td><td class="n">15</td><td class="n">≈15*</td><td class="n">≈6*</td></tr><tr><td>M3</td><td class="n">12</td><td class="n">12</td><td class="n">6</td></tr><tr><td>M4</td><td class="n">12 (kontekst FPU bez leniwego odkładania: 29)</td><td class="n">10 (z zapisanymi rejestrami FPU: 27)</td><td class="n">6</td></tr><tr><td>M33</td><td class="n">12</td><td class="n">≈12*</td><td class="n">≈6*</td></tr><tr><td>M7</td><td class="n">12 (najgorzej 14)</td><td class="n">≈12*</td><td class="n">≈6*</td></tr><tr><td>M55</td><td class="n">≈12*</td><td class="n">≈12*</td><td class="n">≈6*</td></tr></tbody></table>
  <p class="note">Wejście: dane ARM dla pamięci bez wait-state'ów (blog ARM o opóźnieniu przerwań, dokument „Cortex-M for Beginners”). Wyjście i tail-chaining na M3/M4: dokumentacja techniczna (TRM) M3 i M4, rozdz. 3.9.2. Pomiar na płytce NUCLEO-G474RE (M4) daje te same 12, 10 i 6 cykli, licząc od początku <code>CPSIE i</code> albo <code>BX LR</code>; leniwe odłożenie FPU przy pierwszej instrukcji FPU procedury trwa tam 19 cykli. Wartości z gwiazdką to założenia (ARM nie podaje ich dla tych rdzeni). Koszty używane przez model zmienisz w Ustawieniach.</p>
  <p><b>Tail-chaining</b>: gdy po jednym przerwaniu czeka kolejne, rdzeń nie zdejmuje i nie odkłada ramki, tylko przechodzi do następnej procedury w ok. 6 cyklach. <b>Wywłaszczanie</b>: przerwanie o wyższym priorytecie (mniejsza liczba) przerywa trwającą procedurę. <b>Leniwe odkładanie FPU</b> (M4F, M7, M33, M55): jeśli przerwany kod używał FPU, ramka jest większa (S0–S15, FPSCR), ale rejestry są zapisywane dopiero, gdy procedura sama użyje FPU. ISR bez float nie płaci za FPU.</p>
  <p>Obciążenie CPU = (czas ISR + wejście + wyjście) × częstotliwość / zegar. Przy 200 kHz na M4 168 MHz między przerwaniami mija 840 cykli, z czego samo wejście i wyjście zajmuje ok. 22 (według TRM M4: 12 na wejście i 10 na powrót), czyli ok. 2,6 % czasu procesora jeszcze przed pierwszą instrukcją procedury.</p>
  <p><button class="btn pri" data-ex="irq">Otwórz przykład z przerwaniami</button></p>`,
    },
    {
      id: 'q15',
      title: 'Liczby stałoprzecinkowe Q15 i Q31',
      html: `<p>Q15 to liczba z przedziału [−1, 1) zapisana jako <code>int16_t</code>: wartość = surowa / 32768. Q31 analogicznie w <code>int32_t</code>. Na rdzeniach bez FPU (M0, M0+, M3) to podstawowy sposób liczenia DSP. Na M4/M7 z DSP działa na dwóch próbkach naraz.</p>
  <ul><li>Mnożenie Q15 × Q15 daje Q30 w 32 bitach, więc wynik przesuwa się o 15: <code>(a * b) >> 15</code>.</li>
  <li>Suma wielu iloczynów rośnie, dlatego akumulator jest 32- albo 64-bitowy.</li>
  <li>Zamiast przepełnienia stosuje się nasycenie: <code>SSAT</code> albo <code>QADD16</code>.</li></ul>`,
      widget: {
        variants: [
          {
            id: 'q_mul',
            label: 'mnożenie Q15 z nasyceniem',
            asm: 'ldrsh r3, [r0]\nldrsh r4, [r1]\nmuls r3, r4, r3\nasrs r3, r3, #15\nssat r3, #16, r3\nstrh r3, [r2]',
            c: [
              'int32_t a = x[0];',
              'int32_t b = y[0];',
              'int32_t p = a * b;   /* Q30 */',
              'p >>= 15;   /* Q15 */',
              'p = sat16(p);',
              'out[0] = (int16_t)p;',
            ],
            csrc: 'out[0] = __SSAT(((int32_t)x[0] * y[0]) >> 15, 16);',
          },
        ],
      },
    },
    {
      id: 'pomiar',
      title: 'Jak mierzyć na płytce i testować na PC',
      html: `<p><b>DWT->CYCCNT</b> to 32-bitowy licznik cykli rdzenia (M3, M4, M7, M33, M55; w M33 i M55 DWT jest opcjonalny, ale układy STM32 go mają). Harness CortexLab bez <code>CL_SIM</code> używa właśnie jego, więc ten sam benchmark wgrasz na płytkę. M0/M0+ nie mają CYCCNT: tam mierzy się SysTickiem (licznik w dół, 24 bity) albo timerem.</p>
<pre class="asm">DCB-&gt;DEMCR |= DCB_DEMCR_TRCENA_Msk;   /* włącz DWT (CMSIS 6; starsze CMSIS: CoreDebug-&gt;DEMCR) */
DWT-&gt;CYCCNT = 0;
DWT-&gt;CTRL  |= DWT_CTRL_CYCCNTENA_Msk;

uint32_t t0 = DWT-&gt;CYCCNT;
dot_f32(a, b, 256);
uint32_t cykle = DWT-&gt;CYCCNT - t0;</pre>
<p>Na niektórych układach z M7 (np. STM32F7) DWT jest zablokowany i trzeba go najpierw odblokować zapisem <code>DWT-&gt;LAR = 0xC5ACCE55</code>.</p>
<p>Alternatywa: <b>pin debugowy</b> ustawiany przed funkcją i zerowany po niej, mierzony analizatorem stanów logicznych. Widać wtedy jitter od przerwań.</p>
<p><b>Różnice płytka kontra model.</b> Kod we flashu przy wysokim taktowaniu ma wait-state'y (np. 5 przy 168 MHz na F4). ART zwykle je ukrywa w pętlach, ale nie przy pierwszym przejściu i dalekich skokach (Ustawienia → pamięć). Do tego przerwania i DMA na magistrali. Dlatego mierz kilka razy i bierz minimum.</p>
<p><b>Testy na PC</b>: CMSIS-DSP kompiluje się też na komputer (np. GCC na x86). Bez rozszerzenia DSP biblioteka wybiera ścieżki w zwykłym C, więc algorytm sprawdzisz bez płytki. Dane referencyjne generuj np. w Octave lub Pythonie i zapisuj do CSV. W CortexLab wklejasz je jako dane wejściowe (Co mierzymy → „własne dane (CSV)”), a testy z <code>EXPECT_ARRAY_NEAR</code> sprawdzają wynik w każdej konfiguracji kompilatora.</p>`,
    },
  ];

  const CORE_LESSONS = {
    m0: [
      {
        id: 'm0_thumb1',
        title: 'Thumb-1: krótkie instrukcje, mało możliwości',
        html: `<p>M0 i M0+ (ARMv6-M) wykonują prawie wyłącznie 16-bitowe instrukcje Thumb. Większość działa tylko na rejestrach r0–r7, stałe w instrukcji mają do 8 bitów, nie ma bloku <code>IT</code>, <code>MOVW/MOVT</code>, pola bitowego ani przesunięcia doklejonego do drugiego argumentu. Większa stała to odczyt z puli literałów albo kilka instrukcji.</p>`,
        widget: {
          variants: [
            {
              id: 'm0_lit',
              label: 'stała 32-bit z puli literałów',
              asm: 'ldr r0, =0x12345678\nadds r1, r1, r0',
              c: ['k = 0x12345678;   /* LDR z pamięci obok kodu */', 's += k;'],
              csrc: 's += 0x12345678u;',
            },
            {
              id: 'm0_sel',
              label: 'max bez IT: skok',
              asm: 'cmp r0, r1\nbge 1f\nmovs r0, r1\n1: adds r2, r2, r0',
              c: ['porównaj a, b', 'if (a >= b) goto 1;', 'a = b;', 's += a;'],
              csrc: 'if (a < b) a = b;   /* na M0 zawsze skok, na M3+ blok IT */\ns += a;',
            },
          ],
        },
        after: `<p>Dlatego ten sam kod C na M0 ma więcej instrukcji niż na M4 i liczba cykli nie przekłada się prosto między rdzeniami. Zaznacz kilka rdzeni w zakładce Kod i porównaj liczbę instrukcji w tabeli „Wszystkie buildy” w zakładce Porównanie.</p>`,
      },
      {
        id: 'm0_div',
        title: 'Brak dzielenia i FPU: ukryte wywołania funkcji',
        html: `<p>M0/M0+ nie mają instrukcji dzielenia ani jednostki zmiennoprzecinkowej. <code>a / b</code> na int to wywołanie <code>__aeabi_idiv</code> (kilkadziesiąt cykli), każde działanie na float to <code>__aeabi_fadd</code>, <code>__aeabi_fmul</code>… z libgcc (kilkadziesiąt do ponad stu cykli), double jeszcze więcej. Widać je w profilu zakładki Potok.</p>
  <ul><li>Na M3 i nowszych dzielenie przez stałą kompilator zamienia na mnożenie (UMULL/SMULL) i przesunięcie. M0/M0+ nie ma mnożenia 32×32→64, więc nawet <code>x / 10</code> zwykle kończy się wywołaniem <code>__aeabi_uidiv</code>. Przy znanym zakresie danych można to zrobić ręcznie, np. dla <code>x &lt; 65536</code>: <code>x / 10 == (x * 52429u) &gt;&gt; 19</code>.</li><li>Dzielenie przez potęgę dwójki zapisz jako przesunięcie (dla liczb bez znaku albo świadomie zaokrąglając).</li><li>Zamiast float: Q15/Q31 z lekcji wspólnej, a z CMSIS-DSP funkcje <code>_q15</code>/<code>_q31</code>.</li></ul>
  <p><button class="btn" data-ex="double">Otwórz przykład: soft-float i double</button> (zaznacz rdzeń M0 w zakładce Kod)</p>`,
      },
      {
        id: 'm0_plus',
        title: 'M0+: 2 etapy potoku, tańsze skoki, port I/O',
        html: `<p>M0+ ma potok dwuetapowy (zamiast trzech w M0), więc wykonany skok kosztuje 2 cykle zamiast 3. Opcjonalny jednocyklowy port I/O (IOPORT) pozwala ustawić pin w 1 cyklu, np. w STM32G0 i STM32L0 GPIO są podłączone właśnie do niego. Opóźnienie przerwania: 15 cykli (M0: 16).</p>`,
        widget: {
          variants: [
            {
              id: 'm0p_loop',
              label: 'pętla z licznikiem',
              loop: true,
              per: 1,
              asm: 'l: ldr r3, [r0]\nadds r0, r0, #4\nadds r4, r4, r3\nsubs r2, r2, #1\nbne l',
              c: ['x = *p;', 'p++;', 's += x;', 'n--;', 'if (n) goto l;'],
              csrc: 'for (int i = 0; i < n; i++) s += p[i];',
            },
          ],
        },
        after: `<p>Przełącz rdzeń lekcji między M0 a M0+ i porównaj koszt skoku na diagramie.</p>`,
      },
      {
        id: 'm0_align',
        title: 'Niewyrównany dostęp kończy się HardFaultem',
        html: `<p>ARMv6-M wymaga, żeby słowo 32-bitowe leżało pod adresem podzielnym przez 4, a 16-bitowe przez 2. Inaczej rdzeń zgłasza HardFault. Typowa pułapka: rzutowanie wskaźnika na bufor bajtów (<code>*(uint32_t *)&buf[1]</code>) albo adres pola struktury <code>__attribute__((packed))</code> przekazany dalej jako zwykły wskaźnik. Na M3/M4/M7 pojedynczy LDR/STR (słowo, połowa słowa) bez wyrównania działa, tylko wolniej; LDRD, LDM i STM nadal wymagają wyrównania. Emulator CortexLab dla M0/M0+ też zatrzyma program z komunikatem.</p>
<pre class="asm">uint32_t v;
memcpy(&v, &buf[1], 4);   /* bezpiecznie na każdym rdzeniu: na M3+ jeden LDR, na M0 clang składa słowo z 4 × LDRB, GCC woła memcpy */</pre>`,
      },
    ],
    m3: [
      {
        id: 'm3_mul',
        title: 'Mnożenie na M3: MLA 2 cykle, długie mnożenie 3–7',
        html: `<p>M3 ma jednocyklowe <code>MUL</code>, ale <code>MLA</code> trwa 2 cykle, a mnożenia 64-bitowe (<code>UMULL</code>, <code>SMLAL</code>) 3–7 cykli: mnożarka kończy wcześniej, gdy argumenty są małe (wczesne zakończenie). Na M4 wszystkie są jednocyklowe, dlatego arytmetyka Q31 jest na M3 wyraźnie droższa.</p>`,
        widget: {
          variants: [
            {
              id: 'm3_mla',
              label: 'MLA (akumulacja 32-bit)',
              loop: true,
              per: 1,
              asm: 'l: ldr r3, [r0], #4\nldr r5, [r1], #4\nmla r6, r3, r5, r6\nsubs r2, r2, #1\nbne l',
              c: ['x = *a++;', 'y = *b++;', 'acc += x * y;', 'n--;', 'if (n) goto l;'],
              csrc: 'int32_t acc = 0;\nfor (int i = 0; i < n; i++) acc += a[i] * b[i];',
            },
            {
              id: 'm3_smlal',
              label: 'SMLAL (akumulacja 64-bit, Q31)',
              loop: true,
              per: 1,
              asm: 'l: ldr r3, [r0], #4\nldr r5, [r1], #4\nsmlal r6, r7, r3, r5\nsubs r2, r2, #1\nbne l',
              c: ['x = *a++;', 'y = *b++;', 'acc64 += (int64_t)x * y;', 'n--;', 'if (n) goto l;'],
              csrc: 'int64_t acc = 0;\nfor (int i = 0; i < n; i++) acc += (int64_t)a[i] * b[i];',
            },
          ],
        },
        after: `<p>Arm podaje zakresy UMULL/SMULL 3–5 cykli i UMLAL/SMLAL 4–7 (SMLAL o cykl dłużej niż UMLAL) oraz próg wczesnego zakończenia: wartość bezwzględna argumentów poniżej 64K (TRM M3 r2p0, tab. 18-1). Model CortexLab liczy „krótki” wariant, gdy oba argumenty mieszczą się w zakresie −65535…65535, i „długi” w przeciwnym razie. Fragment w lekcji nie zna wartości argumentów, więc model liczy wariant długi: SMLAL 7 cykli.</p>`,
      },
      {
        id: 'm3_nodsp',
        title: 'Bez DSP i FPU: q15 bez SIMD',
        html: `<p>M3 nie ma rozszerzenia DSP, więc nie ma <code>SMLAD</code> ani <code>QADD16</code>: każda próbka q15 to osobny odczyt i <code>MLA</code>. Nie ma też FPU, więc float to wywołania libgcc jak na M0, ale szybsze dzięki instrukcjom Thumb-2 (np. UMULL, CLZ). Kompilator nie definiuje dla M3 <code>__ARM_FEATURE_DSP</code>, więc CMSIS-DSP wybiera ścieżki bez SIMD (zwykłe C).</p>
  <p><button class="btn" data-ex="q15">Otwórz: q15 C kontra SMLAD</button> i zaznacz rdzenie M3 i M4.</p>`,
      },
      {
        id: 'm3_div',
        title: 'Sprzętowe dzielenie 2–12 cykli i blok IT',
        html: `<p>Od M3 jest <code>SDIV/UDIV</code> (czas zależy od wielkości liczb) i blok <code>IT</code>, który wykonuje do 4 instrukcji warunkowo bez skoku. Krótkie <code>if</code> i operator <code>?:</code> kompilują się do IT zamiast skoków.</p>`,
        widget: {
          variants: [
            {
              id: 'm3_it',
              label: 'max przez IT (bez skoku)',
              asm: 'cmp r0, r1\nit lt\nmovlt r0, r1\nadds r2, r2, r0',
              c: ['porównaj a, b', 'następna wykona się, gdy a < b', 'a = b;', 's += a;'],
              csrc: 'a = (a < b) ? b : a;\ns += a;',
            },
            {
              id: 'm3_udiv',
              label: 'dzielenie sprzętowe',
              asm: 'udiv r0, r1, r2\nadds r3, r3, r0',
              c: ['q = x / y;', 's += q;'],
              csrc: 's += x / y;',
            },
          ],
        },
      },
    ],
    m4: [
      {
        id: 'm4_fpu',
        title: 'FPU (FPv4-SP): latencja i łańcuch akumulacji',
        html: `<p>W FPv4-SP <code>VADD</code> i <code>VMUL</code> wykonują się w 1 cyklu, ale <b>wynik użyty od razu przez następną instrukcję dokłada 1 cykl</b> (dokumentacja techniczna M4, model potoku w GCC). <code>VFMA</code>/<code>VMLA</code> zajmują FPU na 3 cykle i kolejna operacja FPU musi na nie poczekać, więc ciąg VFMA kosztuje 3 cykle na element niezależnie od liczby akumulatorów. Cztery VFMA w wariancie niżej trwają 10 cykli, bo na ostatnią nic już nie czeka; w pętli każda kolejna VFMA dokłada 3.</p>
  <p>Typowy przypadek: <code>acc += a1*b; acc += a2*b; acc += a3*b;</code> to trzy akumulacje, z których każda czeka na poprzednią. Przy VMUL + VADD pomagają niezależne akumulatory: przestoje znikają i zostają 2 cykle na element. Dlatego clang dla M4 generuje VMUL + VADD, a GCC (domyślnie <code>-ffp-contract=fast</code>) łączy <code>a*b+c</code> w VFMA.</p>`,
        widget: {
          variants: [
            {
              id: 'f_chain',
              label: 'VMUL+VADD, 1 akumulator',
              asm: 'vmul.f32 s4, s4, s5\nvadd.f32 s0, s0, s4\nvmul.f32 s6, s6, s7\nvadd.f32 s0, s0, s6\nvmul.f32 s8, s8, s9\nvadd.f32 s0, s0, s8\nvmul.f32 s10, s10, s11\nvadd.f32 s0, s0, s10',
              c: [
                't = a0 * b0;',
                'acc += t;',
                't = a1 * b1;',
                'acc += t;',
                't = a2 * b2;',
                'acc += t;',
                't = a3 * b3;',
                'acc += t;',
              ],
              csrc: 'acc += a0*b0; acc += a1*b1; acc += a2*b2; acc += a3*b3;',
            },
            {
              id: 'f_two',
              label: 'VMUL+VADD, 2 akumulatory',
              asm: 'vmul.f32 s4, s4, s5\nvmul.f32 s6, s6, s7\nvadd.f32 s0, s0, s4\nvadd.f32 s1, s1, s6\nvmul.f32 s8, s8, s9\nvmul.f32 s10, s10, s11\nvadd.f32 s0, s0, s8\nvadd.f32 s1, s1, s10',
              c: [
                't0 = a0 * b0;',
                't1 = a1 * b1;',
                'acc0 += t0;',
                'acc1 += t1;',
                't0 = a2 * b2;',
                't1 = a3 * b3;',
                'acc0 += t0;',
                'acc1 += t1;',
              ],
              csrc: 'acc0 += a0*b0; acc1 += a1*b1;\nacc0 += a2*b2; acc1 += a3*b3;\nacc = acc0 + acc1;',
            },
            {
              id: 'f_fma',
              label: 'VFMA, 1 akumulator',
              asm: 'vfma.f32 s0, s4, s5\nvfma.f32 s0, s6, s7\nvfma.f32 s0, s8, s9\nvfma.f32 s0, s10, s11',
              c: [
                'acc = fmaf(a0, b0, acc);',
                'acc = fmaf(a1, b1, acc);',
                'acc = fmaf(a2, b2, acc);',
                'acc = fmaf(a3, b3, acc);',
              ],
              csrc: '/* GCC: domyślnie (-ffp-contract=fast); jawnie: fmaf() */\nacc += a0*b0; acc += a1*b1; acc += a2*b2; acc += a3*b3;',
            },
          ],
        },
        after: `<p>Przykład w praktyce: <button class="lnk" data-ex="dot">Iloczyn skalarny</button>.</p>`,
      },
      {
        id: 'm4_div',
        title: 'VDIV/VSQRT: 14 cykli i wykonanie poza kolejnością',
        html: `<p><code>VDIV.F32</code> i <code>VSQRT.F32</code> zajmują FPU na 14 cykli. Instrukcje <b>całkowite</b> mogą się w tym czasie wykonywać, ale następna instrukcja FPU czeka. Dlatego dzielenie przez stałą w pętli zamienia się na mnożenie przez odwrotność policzoną raz przed pętlą.</p>`,
        widget: {
          variants: [
            {
              id: 'd_int',
              label: 'VDIV + instrukcje całkowite',
              asm: 'vdiv.f32 s0, s1, s2\nadds r0, #1\nadds r1, #1\nadds r2, #1\nadds r3, #1',
              c: ['q = x / y;', 'i++;', 'j++;', 'k++;', 'm++;'],
              csrc: 'q = x / y; i++; j++; k++; m++;   /* liczniki „za darmo” w cieniu VDIV */',
            },
            {
              id: 'd_dep',
              label: 'VDIV → zależny VADD',
              asm: 'vdiv.f32 s0, s1, s2\nvadd.f32 s3, s0, s0',
              c: ['q = x / y;', 'r = q + q;'],
              csrc: 'r = 2.0f * (x / y);',
            },
            {
              id: 'd_mul',
              label: 'VMUL przez odwrotność',
              asm: 'vmul.f32 s0, s1, s2\nvadd.f32 s3, s0, s0',
              c: ['q = x * inv_y;   /* inv_y = 1/y przed pętlą */', 'r = q + q;'],
              csrc: 'const float inv = 1.0f / y;   /* raz */\nr = 2.0f * (x * inv);',
            },
          ],
        },
      },
      {
        id: 'm4_soft',
        title: 'FPU kontra CPU: soft-float i pułapka double',
        html: `<p>FPU w Cortex-M4 (FPv4-SP) obsługuje <b>tylko float</b>. Każda operacja na <code>double</code> to wywołanie funkcji z libgcc (<code>__aeabi_dadd</code>, <code>__aeabi_dmul</code>…), czyli kilkadziesiąt do kilkuset cykli. To samo dzieje się z float przy <code>-mfloat-abi=soft</code>.</p>
  <table class="tbl"><thead><tr><th>operacja</th><th class="n">FPU (M4)</th><th>programowo (libgcc)</th></tr></thead><tbody>
  <tr><td>float a+b</td><td class="n">1 (+1 przy natychmiastowym użyciu)</td><td>wywołanie funkcji, dziesiątki cykli</td></tr><tr><td>float a·b</td><td class="n">1 (+1)</td><td>wywołanie funkcji, dziesiątki cykli</td></tr><tr><td>float a/b</td><td class="n">14</td><td>wyraźnie drożej niż mnożenie</td></tr><tr><td>double a·b</td><td class="n">— (brak w FPU)</td><td>drożej niż float</td></tr></tbody></table>
  <p class="note">ARM nie publikuje czasów funkcji libgcc, a zależą one od wersji biblioteki i od danych. Dokładne liczby dla Twojego buildu pokazuje profil w zakładce Potok (funkcje <code>__aeabi_*</code>) po kompilacji GCC. Uwaga: wyniki demo są skompilowane clangiem z uproszczoną biblioteką soft-float CortexLab, więc ich koszty soft-float nie odpowiadają libgcc.</p>
  <p>Najczęstsza pułapka: <code>x * 0.5</code> zamiast <code>x * 0.5f</code> oraz <code>sqrt()</code> zamiast <code>sqrtf()</code>. Pilnuje tego flaga <code>-Wdouble-promotion</code>. Na M7 z FPU podwójnej precyzji double jest sprzętowe, ale wolniejsze od float.</p>
  <p><button class="btn" data-ex="double">Otwórz przykład</button></p>`,
      },
      {
        id: 'm4_simd',
        title: 'SIMD/DSP: SMLAD, dwa MAC w jednej instrukcji',
        html: `<p>Rozszerzenie DSP traktuje 32-bitowy rejestr jak dwie liczby 16-bitowe. <code>SMLAD Rd, Rn, Rm, Ra</code> liczy <code>Ra + Rn.lo·Rm.lo + Rn.hi·Rm.hi</code> w <b>1 cyklu</b>. Jeden <code>LDR</code> wczytuje dwie próbki q15, więc na parę próbek przypadają 2 odczyty i 1 SMLAD zamiast 4 odczytów (LDRSH) i 2 MLA.</p>`,
        widget: {
          variants: [
            {
              id: 'q_c',
              label: 'LDRSH + MLA (2 próbki)',
              loop: true,
              per: 2,
              asm: 'l: ldrsh r3, [r0], #2\nldrsh r4, [r1], #2\nmla r5, r3, r4, r5\nldrsh r3, [r0], #2\nldrsh r4, [r1], #2\nmla r5, r3, r4, r5\nsubs r2, #1\nbne l',
              c: [
                'x = *a++;',
                'y = *b++;',
                'acc += x * y;',
                'x = *a++;',
                'y = *b++;',
                'acc += x * y;',
                'n2--;',
                'if (n2) goto l;',
              ],
              csrc: 'for (int i = 0; i < n; i++) acc += a[i] * b[i];   /* int16_t */',
            },
            {
              id: 'q_simd',
              label: 'LDR + SMLAD (2 próbki)',
              loop: true,
              per: 2,
              asm: 'l: ldr r3, [r0], #4\nldr r4, [r1], #4\nsmlad r5, r3, r4, r5\nsubs r2, #1\nbne l',
              c: [
                'x01 = *(int32_t *)a; a += 2;',
                'y01 = *(int32_t *)b; b += 2;',
                'acc += x0*y0 + x1*y1;',
                'n2--;',
                'if (n2) goto l;',
              ],
              csrc: 'for (int i = 0; i < n; i += 2)\n    acc = __SMLAD(cl_read_q15x2(&a[i]), cl_read_q15x2(&b[i]), acc);',
            },
          ],
        },
        after: `<p>Na tej technice opierają się funkcje q15 w CMSIS-DSP. Przykład: <button class="lnk" data-ex="q15">q15: C kontra SMLAD</button>.</p>`,
      },
      {
        id: 'm4_board',
        title: 'Co pokazała płytka NUCLEO-G474RE',
        html: `<p>Model Cortex-M4 w CortexLab sprawdzono na prawdziwym układzie: STM32G474RE z rdzeniem Cortex-M4F r0p1 (CPUID 0x410FC241, ta sama rewizja, którą opisuje TRM Arm 100166). Czas mierzył licznik cykli rdzenia DWT_CYCCNT. Każdy fragment kodu wykonano po rozgrzewce 5 razy (dłuższe ciągi 3 razy), przy 16 MHz bez wait-states i przy 170 MHz z akceleratorem ART, z kodem we flashu, w CCM SRAM i w SRAM1. Krótkie fragmenty dawały za każdym razem ten sam wynik; przy 170 MHz część funkcji różniła się między powtórzeniami o kilka cykli i liczy się najkrótszy pomiar.</p>
  <ul><li><b>91 z 91</b> krótkich fragmentów (pojedyncze instrukcje i ich pary) zgadza się z modelem co do cykla.</li><li><b>294 z 349</b> dłuższych ciągów i <b>171 ze 178</b> pomiarów przerwań zgadza się co do cykla. Różnice w ciągach to głównie 32-bitowe instrukcje pod adresem 4n+2, odczyty z CCM SRAM i zapisy do peryferiów rdzenia (niżej), w przerwaniach 1–3 cykle (głównie zależne od ułożenia kodu).</li><li>Wszystkie <b>2622</b> testy instrukcji dały bit w bit te same wyniki co emulator, razem z flagami wyjątków FPU, trybami zaokrąglania oraz trybami FZ i DN.</li><li>Funkcje w C z gcc: na płytce o 1–11 cykli dłużej niż w modelu (11 w <code>biquad_f32_c</code>, w pozostałych 1–2). Ten sam program zbudowany clangiem dał sumy kontrolne zgodne z emulatorem, ale część kerneli FPU była na płytce o 2,7–7,4 % wolniejsza niż model (niżej).</li><li>Przerwanie w trakcie <code>LDM</code> nie zaczyna go od nowa: rdzeń dokańcza odczyty po powrocie. Sen <code>WFI</code>/<code>WFE</code> nie wydłuża wejścia w przerwanie (12 cykli jak bez snu).</li></ul>
  <h3>Gdzie płytka różni się od dokumentacji</h3>
  <table class="tbl"><thead><tr><th>co</th><th class="n">TRM</th><th class="n">płytka</th><th>model CortexLab</th></tr></thead><tbody>
  <tr><td><code>VMOV Rt, Sn</code> i <code>VMOV Sn, Rt</code></td><td class="n">2</td><td class="n">1</td><td>1 (jak płytka)</td></tr>
  <tr><td><code>VSTR</code></td><td class="n">2</td><td class="n">1</td><td>1 (jak płytka)</td></tr>
  <tr><td><code>POP {…, pc}</code> do 32-bitowej instrukcji pod 4n+2</td><td class="n">P = 1…3</td><td class="n">P = 4</td><td>4 (jak płytka)</td></tr>
  <tr><td><code>CBZ</code>/<code>CBNZ</code> wykonany</td><td class="n">1 albo 1+P</td><td class="n">3</td><td>3 (mieści się w TRM)</td></tr>
  <tr><td><code>LDR R0,[R1,R2]; STR R0,[R3,#20]</code> (przykład z TRM 3.3.3)</td><td class="n">„zwykle 3”</td><td class="n">2</td><td>2 (jak płytka)</td></tr>
  </tbody></table>
  <p>Pomiar nie jest tu podejrzany: ta sama rewizja rdzenia, wynik powtarzalny w każdym przebiegu i przy obu zegarach. Tabele TRM są uproszczone. Podają koszt instrukcji w typowym otoczeniu, a nie każdą kombinację z sąsiednimi instrukcjami i wyrównaniem kodu. Dlatego model CortexLab tam, gdzie płytka i TRM się różnią, idzie za płytką, a w Ustawieniach każdy parametr ma opisane źródło: pomiar, TRM albo inny dokument Arm.</p>
  <h3>Wyrównanie kodu ma znaczenie</h3>
  <p>Skok do 32-bitowej instrukcji leżącej pod adresem 4n+2 (w połowie słowa) trwa o cykl dłużej, bo potok musi pobrać drugie słowo. W gorącej pętli to cykl na każdy obieg. GCC przy <code>-O2</code> zostawia część pętli pod 4n+2, a <code>-falign-loops=4</code> je wyrównuje (przy <code>-Os</code> GCC tę opcję pomija); clang wyrównuje pętle sam. Zakładka <button class="lnk" data-go="analiza">Analiza</button> pokazuje te miejsca w Twoim buildzie i sprawdza zysk eksperymentem.</p>
  <h3>Czego model nie liczy</h3>
  <ul><li><b>32-bitowe odczyty, zapisy i VMUL pod 4n+2</b> (LDR.W, STR.W, VLDR, VSTR) w ciągach: na płytce wolniejsze niż pod 4n (ADD.W i VFMA nie). Kara zależy od dokładnego czasu pobierania kodu i nie daje się opisać prostą regułą: w kernelach wynosiła od 0 do ok. 0,26 cyklu na taką instrukcję. Stąd funkcje CMSIS-DSP z gcc są na płytce wolniejsze niż model: <code>arm_biquad_cascade_df1_f32</code> o 2,7 %, <code>arm_cfft_f32</code> o 1,3 %, <code>arm_fir_f32</code> o te same 213 cykli przy 8, 16 i 24 współczynnikach (4,4 %, 2,6 % i 1,8 %), a część kerneli FPU z clangiem (który częściej kładzie te instrukcje pod 4n+2) o 2,7–7,4 %. Analiza podaje górną granicę dla Twojego buildu i pętle, które warto przesunąć o 2 bajty.</li><li><b>Część przejść między pamięciami</b>: preset pamięci „STM32G4” w Ustawieniach liczy cykl za zmianę pamięci tuż po sobie (flash, SRAM1, SRAM2), ale nie dodatkowy cykl CCM SRAM i zapisów do peryferiów rdzenia (+1–2 w części przypadków). Domyślny model pamięci „idealna” liczy każdą pamięć jak SRAM bez oczekiwania.</li><li><b>Flash przy 170 MHz</b> (4 WS z ART): z presetem STM32G4 zmiennoprzecinkowe funkcje CMSIS-DSP są na płytce o 1,8–4,1 % wolniejsze niż model, kernele w C o 1–13 cykli. Bez ART zgodność 84 z 91 krótkich przypadków. Przerwania przy 170 MHz zgadzają się gorzej (133 ze 178): I-cache ART wymienia linie inaczej niż model.</li></ul>
  <p class="note">Pełne sprawozdanie z pomiarów: <code>tests/calib/measurements/</code> w repozytorium, opis modelu: <code>docs/timing-model.md</code>.</p>`,
      },
    ],
    m7: [
      {
        id: 'm7_dual',
        title: 'Dual-issue: dwie instrukcje w jednym cyklu',
        html: `<p>Cortex-M7 ma 6 etapów i może wydać dwie instrukcje w jednym cyklu, jeśli są od siebie <b>niezależne</b> i trafiają do różnych jednostek. Według niezależnych pomiarów nie idą w parze: dwa odczyty z pamięci, dwa mnożenia, dwie operacje FPU, dwie instrukcje z przesuniętym argumentem oraz instrukcja zależna od wyniku poprzedniej. Model przyjmuje to samo dla zapisów. TRM M7 wymienia pary odczyt + odczyt i odczyt + zapis wśród możliwych, ale pomiar tego nie potwierdza, więc model idzie za pomiarem. Dobrze sparowany kod ma CPI poniżej 1.</p>`,
        widget: {
          variants: [
            {
              id: 'm7_pair',
              label: 'niezależne: ALU + load',
              asm: 'ldr r0, [r4]\nadds r1, r1, #1\nldr r2, [r4, #4]\nadds r3, r3, #1\nldr r5, [r4, #8]\nadds r6, r6, #1',
              c: ['x0 = p[0];', 'i++;   /* w parze z odczytem */', 'x1 = p[1];', 'j++;', 'x2 = p[2];', 'k++;'],
              csrc: 'x0 = p[0]; i++; x1 = p[1]; j++; x2 = p[2]; k++;',
            },
            {
              id: 'm7_nopair',
              label: 'zależne: łańcuch ALU',
              asm: 'adds r1, r1, #1\nadds r1, r1, r1\nadds r1, r1, #3\nadds r1, r1, r1\nadds r1, r1, #5\nadds r1, r1, r1',
              c: ['a = a + 1;', 'a = a + a;', 'a = a + 3;', 'a = a + a;', 'a = a + 5;', 'a = a + a;'],
              csrc: 'a = (((a + 1) * 2 + 3) * 2 + 5) * 2;',
            },
            {
              id: 'm7_ld2',
              label: 'dwa odczyty (nie sparują się)',
              asm: 'ldr r0, [r4]\nldr r1, [r4, #4]\nldr r2, [r4, #8]\nldr r3, [r4, #12]',
              c: ['x0 = p[0];', 'x1 = p[1];', 'x2 = p[2];', 'x3 = p[3];'],
              csrc: 'x0 = p[0]; x1 = p[1]; x2 = p[2]; x3 = p[3];   /* lepiej LDRD albo LDM */',
            },
          ],
        },
        after: `<p>Wniosek: na M7 opłaca się przeplatać odczyty z obliczeniami i mieć kilka niezależnych akumulatorów. GCC z <code>-mcpu=cortex-m7</code> szereguje instrukcje według własnego modelu potoku M7 (cortex-m7.md).</p>`,
      },
      {
        id: 'm7_bp',
        title: 'Predykcja skoków i ukryty koszt pętli',
        html: `<p>M7 ma predyktor skoków: zapamiętuje, czy skok warunkowy zwykle jest wykonywany, i gdzie skacze (BTAC). Poprawnie przewidziany skok zajmuje 1 cykl i może iść w parze z inną instrukcją (według ARM). Chybiony wymaga opróżnienia 6-etapowego potoku i kosztuje kilka cykli; ARM nie publikuje dokładnej liczby, model dolicza 7 (zmienisz w Ustawieniach). Pierwsza iteracja jest „zimna”, dlatego w zakładce Porównanie widać różnicę między potokiem zimnym a rozgrzanym.</p>
  <p>Skoki zależne od danych (np. <code>if (x[i] > próg)</code> na losowym sygnale) są trudne do przewidzenia. Zamień je na obliczenie bez skoku: <code>VSEL</code>, <code>VMAXNM</code>, blok IT albo arytmetykę na maskach.</p>`,
        widget: {
          variants: [
            {
              id: 'm7_loop',
              label: 'pętla (skok przewidziany)',
              loop: true,
              per: 1,
              asm: 'l: ldr r3, [r0], #4\nadds r4, r4, r3\nsubs r2, r2, #1\nbne l',
              c: ['x = *p++;', 's += x;', 'n--;', 'if (n) goto l;   /* predyktor: prawie zawsze tak */'],
              csrc: 'for (int i = 0; i < n; i++) s += p[i];',
            },
          ],
        },
      },
      {
        id: 'm7_mem',
        title: 'Cache, TCM i skąd biorą się „losowe” czasy',
        html: `<p>M7 w STM32F7/H7 ma cache instrukcji i danych (rozmiar zależy od układu, od 4 KB + 4 KB w STM32F74x/F75x do 32 KB + 32 KB w STM32H72x/H73x; sprawdź w karcie katalogowej) oraz pamięci TCM (ITCM/DTCM) bez oczekiwania. Kod i dane we flashu albo w zewnętrznym SDRAM przechodzą przez cache: pierwsze przejście płaci za chybienia, kolejne są szybkie. Stąd duże różnice między pierwszym a kolejnym wywołaniem funkcji.</p>
  <ul><li>Krytyczne pętle i bufory DSP umieść w ITCM/DTCM (<code>__attribute__((section(".dtcm")))</code> plus wpis w linker scripcie).</li><li>Bufory DMA w pamięci z cache wymagają <code>SCB_CleanDCache_by_Addr</code> / <code>SCB_InvalidateDCache_by_Addr</code> albo regionu MPU bez cache.</li><li>W Ustawieniach wybierz model pamięci „cache” i porównaj potok zimny z rozgrzanym.</li></ul>`,
      },
      {
        id: 'm7_dp',
        title: 'FPU podwójnej precyzji (FPv5-D16)',
        html: `<p>M7 w STM32H7 i F76x/F77x ma FPU obsługujące także <code>double</code>. Operacje double są sprzętowe, ale dłuższe. Niezależne pomiary na STM32H730 dają latencje ok. 4 cykli dla dodawania, 7 dla mnożenia i 32 dla dzielenia, wobec 3, 3 i 18 dla float. W układach z FPU tylko pojedynczej precyzji (np. F74x/F75x) double znów idzie przez libgcc.</p>`,
        widget: {
          variants: [
            {
              id: 'm7_f32',
              label: 'float: VMUL + VADD',
              asm: 'vmul.f32 s0, s1, s2\nvadd.f32 s3, s0, s4\nvmul.f32 s5, s3, s6',
              c: ['t = a * b;', 'u = t + c;', 'r = u * d;'],
              csrc: 'float r = (a * b + c) * d;',
            },
            {
              id: 'm7_f64',
              label: 'double: VMUL.F64 + VADD.F64',
              asm: 'vmul.f64 d0, d1, d2\nvadd.f64 d3, d0, d4\nvmul.f64 d5, d3, d6',
              c: ['t = a * b;', 'u = t + c;', 'r = u * d;'],
              csrc: 'double r = (a * b + c) * d;',
            },
          ],
        },
      },
    ],
    m33: [
      {
        id: 'm33_fpv5',
        title: 'FPv5: VSEL, VMAXNM, VRINT zamiast skoków i funkcji',
        html: `<p>M33 (ARMv8-M Mainline) ma FPU FPv5 z instrukcjami, których brakuje w M4: <code>VSEL</code> (wybór bez skoku), <code>VMAXNM/VMINNM</code> (fmaxf/fminf w jednej instrukcji), <code>VRINT*</code> (floorf, ceilf, roundf, truncf sprzętowo) i <code>VCVTA/N/P/M</code> (konwersja do int z wybranym zaokrągleniem). Na M4 te funkcje to skoki albo wywołania biblioteki.</p>`,
        widget: {
          variants: [
            {
              id: 'm33_br',
              label: 'max przez porównanie i skok',
              asm: 'vcmp.f32 s0, s1\nvmrs APSR_nzcv, fpscr\nbge 1f\nvmov.f32 s0, s1\n1: vadd.f32 s2, s2, s0',
              c: ['porównaj a, b', 'flagi FPU → APSR', 'if (a >= b) goto 1;', 'a = b;', 's += a;'],
              csrc: 'if (!(a >= b)) a = b;\ns += a;',
            },
            {
              id: 'm33_max',
              label: 'VMAXNM',
              asm: 'vmaxnm.f32 s0, s0, s1\nvadd.f32 s2, s2, s0',
              c: ['a = fmaxf(a, b);', 's += a;'],
              csrc: 's += fmaxf(a, b);',
            },
          ],
        },
      },
      {
        id: 'm33_tz',
        title: 'TrustZone-M: koszt przejścia między światami',
        html: `<p>M33 z rozszerzeniem TrustZone (opcjonalnym, decyduje producent układu) może dzielić pamięć i peryferia na część bezpieczną (Secure) i niezabezpieczoną (Non-secure). Kod Non-secure wywołuje funkcje Secure przez bramę <code>SG</code> w regionie NSC, a powrót idzie przez <code>BXNS</code>. Funkcje wejściowe oznacza się atrybutem <code>cmse_nonsecure_entry</code> (kompilacja z <code>-mcmse</code>); kompilator tworzy dla nich bramę i przy wyjściu czyści rejestry, żeby nie wyciekły dane.</p>
  <ul><li>Każde przejście to dodatkowe instrukcje (brama SG, powrót BXNS) i czyszczenie rejestrów przez kompilator, także rejestrów FPU, jeśli były używane. Dokładny koszt zależy od kodu i konfiguracji.</li><li>Przerwanie z drugiego świata odkłada dodatkowe rejestry (rozszerzona ramka), więc wejście trwa dłużej.</li><li>Wniosek: nie wołaj funkcji Secure w gęstej pętli, przekazuj całe bloki danych.</li></ul>`,
      },
      {
        id: 'm33_dsp',
        title: 'DSP w M33 jest opcjonalne',
        html: `<p>W M4 rozszerzenie DSP (SMLAD, QADD16…) jest zawsze, a opcjonalne jest tylko FPU (M4F). W M33 <b>opcjonalne są oba</b>: producent decyduje. STM32L5/U5/H5 mają oba. Kompilator wie o tym z <code>-mcpu=cortex-m33</code> (z DSP) albo <code>-mcpu=cortex-m33+nodsp</code>. ARM nie publikuje tabeli czasów instrukcji dla M33. Model CortexLab przyjmuje wartości z M4 (też 3-etapowy potok, jednocyklowy MAC), więc lekcje M4 o SIMD i FPU dotyczą M33 w przybliżeniu. M33 umie też w ograniczonym zakresie wydać dwie instrukcje w jednym cyklu (ARM, „Cortex-M for Beginners”); reguł ARM nie publikuje, więc model tego nie liczy.</p>`,
      },
    ],
    m55: [
      {
        id: 'm55_helium',
        title: 'Helium (MVE): wektor 128 bitów w dwóch taktach',
        html: `<p>Cortex-M55 (np. STM32N6) ma rozszerzenie wektorowe <b>Helium</b>: 8 rejestrów Q po 128 bitów, czyli 4 floaty, 8 wartości q15 albo 16 bajtów naraz. Rdzeń liczy wektor w dwóch <b>taktach</b> (ang. tick) po 64 bity, czyli po dwa z czterech 32-bitowych „beatów” architektury, więc pojedyncza instrukcja wektorowa trwa ok. 2 cykle. Kolejna instrukcja z innej jednostki (odczyt/zapis, liczby całkowite, mnożenie/FPU) może zacząć się, zanim poprzednia skończy drugi takt. Dzięki temu odczyt i mnożenie z akumulacją nakładają się w pętli.</p>
  <p>Kompilator generuje Helium sam przy <code>-mcpu=cortex-m55</code> (autowektoryzacja: clang już przy <code>-O2</code>, GCC 14 przy <code>-O3</code>), a ręcznie można użyć funkcji z <code>arm_mve.h</code> (<code>vldrwq_s32</code>, <code>vmladavaq_s32</code>…). CMSIS-DSP ma gotowe wersje Helium większości funkcji (włączane same, gdy kompilator zgłasza <code>__ARM_FEATURE_MVE</code>: makra <code>ARM_MATH_MVEI</code>/<code>ARM_MATH_MVEF</code>).</p>`,
        widget: {
          variants: [
            {
              id: 'm55_dot_s',
              label: 'iloczyn skalarny: skalarnie',
              loop: true,
              per: 1,
              asm: 'l: ldr r3, [r0], #4\nldr r5, [r1], #4\nmla r4, r3, r5, r4\nsubs r2, r2, #1\nbne l',
              c: ['x = *a++;', 'y = *b++;', 's += x * y;', 'n--;', 'if (n) goto l;'],
              csrc: 'for (int i = 0; i < n; i++) s += a[i] * b[i];',
            },
            {
              id: 'm55_dot_v',
              label: 'iloczyn skalarny: Helium',
              loop: true,
              per: 4,
              asm: 'l: vldrw.u32 q0, [r0], #16\nvldrw.u32 q1, [r1], #16\nvmladava.s32 r4, q0, q1\nletp lr, l',
              c: [
                'x = vldrwq_s32(a); a += 4;',
                'y = vldrwq_s32(b); b += 4;',
                's = vmladavaq_s32(s, x, y);',
                'n -= 4; if (n > 0) goto l;   /* LETP: ostatnia iteracja z maską */',
              ],
              csrc: 'for (int i = 0; i < n; i += 4) {\n  mve_pred16_t p = vctp32q(n - i);\n  s = vmladavaq_p_s32(s, vldrwq_z_s32(a + i, p), vldrwq_z_s32(b + i, p), p);\n}',
            },
          ],
        },
        after: `<p>Wynik jest liczony dla 4 elementów na iterację. Ostatnia, niepełna iteracja nie potrzebuje osobnej pętli „ogona”: <code>DLSTP</code>/<code>LETP</code> same maskują nadmiarowe elementy.</p>`,
      },
      {
        id: 'm55_lob',
        title: 'Pętle bez narzutu: DLS/WLS/LE i LETP',
        html: `<p>Armv8.1-M dodaje instrukcje pętli sprzętowej (Low Overhead Branch). <code>DLS lr, rN</code> (albo <code>WLS</code>, które od razu pomija pustą pętlę) ustawia licznik, a <code>LE lr, etykieta</code> na końcu zmniejsza go i skacze. Rdzeń zapamiętuje początek i koniec pętli, więc od drugiej iteracji skok wstecz nic nie kosztuje: nie trzeba <code>SUBS</code> + <code>BNE</code>. Wersja <code>DLSTP</code>/<code>LETP</code> dodatkowo maskuje ostatnią iterację wektorową.</p>
  <p>GCC i clang same zamieniają zwykłe pętle <code>for</code> na DLS/LE przy <code>-O2</code> dla <code>-mcpu=cortex-m55</code>. Pierwsze przejście kosztuje kilka cykli (rdzeń dopiero uczy się adresów pętli). Pamięć adresów pętli jest po resecie wyłączona: włącza ją bit <code>LOB</code> w <code>SCB-&gt;CCR</code> i instrukcja ISB (TRM Cortex-M55, rozdz. 3.6). Bez tego pętla działa, ale każde LE kosztuje jak skok. Model zakłada, że LOB jest włączony.</p>`,
        widget: {
          variants: [
            {
              id: 'm55_loop_bne',
              label: 'SUBS + BNE',
              loop: true,
              per: 1,
              asm: 'l: adds r0, r0, r1\nsubs r2, #1\nbne l',
              c: ['s += x;', 'n--;', 'if (n) goto l;'],
              csrc: 'for (int i = 0; i < n; i++) s += x;',
            },
            {
              id: 'm55_loop_le',
              label: 'LE (pętla sprzętowa)',
              loop: true,
              per: 1,
              asm: 'l: adds r0, r0, r1\nle lr, l',
              c: ['s += x;', 'if (--lr) goto l;   /* bez kosztu od 2. iteracji */'],
              csrc: 'for (int i = 0; i < n; i++) s += x;   /* kompilator: dls lr, n … le lr */',
            },
          ],
        },
      },
      {
        id: 'm55_pair',
        title: 'Pary instrukcji 16-bitowych',
        html: `<p>M55 może wydać dwie instrukcje w jednym cyklu, ale tylko gdy obie są <b>16-bitowe</b>, niezależne od siebie i razem czytają najwyżej 3 rejestry (Software Optimization Guide). Instrukcje 32-bitowe (<code>add.w</code>, odczyty z dużym przesunięciem, operacje z przesuniętym argumentem) zawsze idą pojedynczo. Dlatego <code>-Os</code>, który woli krótkie kodowania, bywa na M55 szybszy, niż można by się spodziewać.</p>`,
        widget: {
          variants: [
            {
              id: 'm55_p16',
              label: '16-bit niezależne',
              asm: 'adds r0, #1\nadds r1, #1\nadds r2, #1\nadds r3, #1',
              c: ['a++;', 'b++;   /* w parze z a++ */', 'c++;', 'd++;'],
              csrc: 'a++; b++; c++; d++;',
            },
            {
              id: 'm55_p32',
              label: '32-bit (add.w)',
              asm: 'add.w r0, r0, #1\nadd.w r1, r1, #1\nadd.w r2, r2, #1\nadd.w r3, r3, #1',
              c: ['a++;', 'b++;', 'c++;', 'd++;'],
              csrc: 'a++; b++; c++; d++;   /* kodowanie 32-bitowe: bez par */',
            },
            {
              id: 'm55_pdep',
              label: '16-bit zależne',
              asm: 'adds r0, #1\nadds r0, #1\nadds r0, #1\nadds r0, #1',
              c: ['a++;', 'a++;', 'a++;', 'a++;'],
              csrc: 'a += 4;   /* zapisane jako cztery kroki */',
            },
          ],
        },
      },
    ],
  };
  const CORE_TAB = [
    ['wspolne', 'Wspólne'],
    ['m0', 'M0 / M0+'],
    ['m3', 'M3'],
    ['m4', 'M4'],
    ['m7', 'M7'],
    ['m33', 'M33'],
    ['m55', 'M55'],
  ];
  const LESSON_CORE = { wspolne: null, m0: 'm0', m3: 'm3', m4: 'm4', m7: 'm7', m33: 'm33', m55: 'm55' };
  const ALL = [...COMMON.map((l) => Object.assign(l, { sec: 'wspolne' }))];
  for (const [k, list] of Object.entries(CORE_LESSONS)) for (const l of list) ALL.push(Object.assign(l, { sec: k }));

  // Kod maszynowy fragmentu dla rdzenia. Lekcje wspólne mają osobne kodowanie ARMv6-M; fragment bez niego
  // używa instrukcji Thumb-2, których M0/M0+ nie ma (wtedy null).
  function binFor(id, core, sec) {
    if (core && core.arch === 'v6m' && sec === 'wspolne') return (CL.LESSON_BIN_V6M || {})[id] || null;
    return CL.LESSON_BIN && CL.LESSON_BIN[id];
  }
  function asmLines(v) {
    return v.asm.split('\n').filter((s) => s.trim()).length;
  }
  function decode(hex) {
    const bytes = new Uint8Array(hex.match(/../g).map((h) => parseInt(h, 16)));
    const mem = new CL.Thumb.Memory();
    mem.add(0x08000000, 0x1000, 'flash', true);
    mem.load(0x08000000, bytes);
    return CL.Thumb.disasm(mem, 0x08000000, 0x08000000 + bytes.length, null);
  }
  function simulate(v, core, sec) {
    const hex = binFor(v.id, core, sec);
    if (!hex) return null;
    const list = decode(hex).slice(0, asmLines(v)); // bez puli literałów za kodem
    if (v.loop) {
      const r = CL.Timing.staticLoop(list, core, 4);
      return {
        cycles: r.perIter,
        per: v.per || 1,
        trace: r.trace,
        loop: true,
        reasons: r.reasons,
        list,
        nonPipe: r.nonPipe,
        ideal: r.ideal,
      };
    }
    const t = new CL.Timing.Timer(core);
    t.startTrace(200);
    const fake = { inIT: false, taken: false, ea: 0x20000000, divA: 100, divB: 7 };
    for (const ins of list) {
      fake.inIT = ins.itc !== undefined && ins.itc >= 0;
      t.account(ins, true, fake);
    }
    return {
      cycles: t.now(),
      trace: t.stopTrace(),
      reasons: t.reasonTotals,
      n: list.length,
      list,
      nonPipe: t.nonPipe,
      ideal: t.ideal,
    };
  }

  // „Dlaczego tyle cykli?”: rozbicie wyniku na wykonanie, przestoje według przyczyny, skoki i parowanie
  const WHY = {
    load: 'czekanie na dane z pamięci',
    agu: 'adres liczony instrukcją tuż przed odczytem/zapisem (brak forwardingu do generatora adresu)',
    mul: 'czekanie na wynik mnożenia',
    div: 'czekanie na wynik dzielenia',
    alu: 'czekanie na wynik ALU',
    fpu: 'czekanie na wynik FPU (latencja)',
    'fpu-busy': 'FPU zajęte poprzednią instrukcją wielocyklową',
    flags: 'czekanie na flagi',
    fetch: 'pobieranie instrukcji',
    pair: 'brak pary',
  };
  function pl(n, one, few, many) {
    const d = n % 10,
      t = n % 100;
    return n === 1 ? one : d >= 2 && d <= 4 && !(t >= 12 && t <= 14) ? few : many;
  }
  function explain(r, core) {
    const tr = r.trace || [];
    if (!tr.length) return '';
    let ex = 0,
      st = 0,
      bp = 0,
      pairs = 0;
    const why = {};
    for (const x of tr) {
      ex += x.ex;
      st += x.st;
      bp += x.bp;
      if (x.pair) pairs++;
      if (x.st) why[x.why || 'alu'] = (why[x.why || 'alu'] || 0) + x.st;
    }
    const n = tr.length,
      parts = [];
    parts.push(
      `${n} ${pl(n, 'instrukcja', 'instrukcje', 'instrukcji')}, samo wykonanie ${ex} ${pl(ex, 'cykl', 'cykle', 'cykli')}${ex === n ? ' (po 1 cyklu)' : ''}`,
    );
    if (st)
      parts.push(
        'przestoje: ' +
          Object.entries(why)
            .map(([k, v]) => `${v} (${WHY[k] || k})`)
            .join(', '),
      );
    if (bp) parts.push(`${bp} ${pl(bp, 'cykl', 'cykle', 'cykli')} na ponowne napełnienie potoku po skoku`);
    let tail = '';
    if (core.dual || core.m55) {
      if (pairs)
        parts.push(
          `${pairs} ${pl(pairs, 'instrukcja poszła', 'instrukcje poszły', 'instrukcji poszło')} w parze z poprzednią (dual-issue)`,
        );
      const single = n - 2 * pairs;
      if (single > 0 && !st)
        tail = ` Bez pary ${single === 1 ? 'została 1 instrukcja' : 'zostały ' + single + ' ' + pl(single, 'instrukcja', 'instrukcje', 'instrukcji')}: każda taka instrukcja zależy od wyniku poprzedniej albo potrzebuje tej samej jednostki co sąsiednia (np. dwa odczyty z pamięci)${core.m55 ? ', a na M55 także każda instrukcja 32-bitowa i 16-bitowa spoza listy parowania SOG' : ''}.`;
    } else {
      tail =
        core.id === 'm33'
          ? ' Model M33 wydaje najwyżej jedną instrukcję na cykl: M33 umie w ograniczonym zakresie parować instrukcje 16-bitowe, ale Arm nie publikuje reguł, więc model tego nie liczy.'
          : ' Rdzeń wydaje najwyżej jedną instrukcję na cykl.';
      if (!st && !bp)
        tail =
          ' Brak przestojów: każda instrukcja dostała argumenty na czas, bo wynik ALU jest przekazywany prosto do następnej instrukcji (forwarding). Dlatego zależne i niezależne instrukcje ALU kosztują tu tyle samo.' +
          tail;
    }
    return `<div class="callout why"><b>Dlaczego tyle?</b> ${parts.join('; ')}.${tail}</div>`;
  }

  // tabela: instrukcja | koszt (pasek) | odpowiednik w C
  function lineTable(v, r) {
    const lines = v.asm.split('\n');
    const tr = r.trace || [];
    const t0 = tr.length ? Math.min(...tr.map((x) => x.s - x.st)) : 0;
    const tEnd = tr.length ? Math.max(...tr.map((x) => x.s + Math.max(1, x.ex) + x.bp)) : 1;
    const span = Math.max(1, tEnd - t0);
    const rows = tr
      .slice(0, lines.length + 2)
      .map((x, i) => {
        const src = (v.c || [])[i] || '';
        const L = (100 * (x.s - x.st - t0)) / span,
          Wst = (100 * x.st) / span,
          We = (100 * Math.max(0.6, x.ex)) / span,
          Wb = (100 * x.bp) / span;
        const asmTxt = CL.Thumb.insText(x.ins);
        return `<tr><td class="lasm"><code>${U.esc(asmTxt)}</code>${x.pair ? ' <b class="pair" title="w parze (dual-issue)">∥</b>' : ''}</td>
      <td class="lbar"><div class="lb"><i class="st" style="left:${L.toFixed(1)}%;width:${Wst.toFixed(1)}%" title="przestój ${x.st}"></i><i class="ex${x.ins.cls && x.ins.cls.startsWith('fp') ? ' fp' : ''}" style="left:${(L + Wst).toFixed(1)}%;width:${We.toFixed(1)}%"></i>${x.bp ? `<i class="bp" style="left:${(L + Wst + We).toFixed(1)}%;width:${Wb.toFixed(1)}%"></i>` : ''}</div>
        <small>${x.ex}${x.st ? ' +' + x.st + ' przestój' : ''}${x.bp ? ' +' + x.bp + ' skok' : ''}</small></td>
      <td class="lc${CL.S.lessonC === false ? ' hide' : ''}"><code>${U.esc(src)}</code></td></tr>`;
      })
      .join('');
    return `<table class="tbl ltab"><thead><tr><th>instrukcja</th><th>cykle (pozycja w czasie)</th><th class="lc${CL.S.lessonC === false ? ' hide' : ''}">w C</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function view(el) {
    const S = CL.S;
    S.lsec = S.lsec || 'wspolne';
    const list = ALL.filter((l) => l.sec === S.lsec);
    const cur = list.find((x) => x.id === S.lesson) || list[0];
    const coreId = LESSON_CORE[S.lsec]
      ? S.lsec === 'm0' && S.lcore === 'm0p'
        ? 'm0p'
        : LESSON_CORE[S.lsec]
      : S.lcore && CL.Timing.CORES[S.lcore]
        ? S.lcore
        : S.coreId;
    const core = CL.App.coreFor(coreId);
    const coreSel = S.lsec === 'wspolne' ? CL.Timing.CORE_ORDER : S.lsec === 'm0' ? ['m0', 'm0p'] : null;
    el.innerHTML = `<section class="band"><div class="lsecs" role="tablist">${CORE_TAB.map(([k, l]) => `<button class="chip${k === S.lsec ? ' on' : ''}" data-sec="${k}">${U.esc(l)}</button>`).join('')}</div>
    <div class="learn">
    <nav class="lnav" aria-label="Lekcje">${list.map((x, i) => `<button class="${x.id === cur.id ? 'on' : ''}" data-l="${x.id}"><span>${i + 1}</span>${U.esc(x.title)}</button>`).join('')}</nav>
    <article class="lesson"><div class="row between"><h1>${U.esc(cur.title)}</h1>
      ${coreSel && cur.widget ? `<label class="fld">Model rdzenia <select id="lCore">${coreSel.map((id) => `<option value="${id}"${id === coreId ? ' selected' : ''}>${U.esc(CL.Timing.CORES[id].name)}</option>`).join('')}</select></label>` : cur.widget ? `<span class="tag core">${U.esc(core.name)}</span>` : ''}</div>
      ${cur.html}
      ${
        cur.widget
          ? `<div class="panel lw"><div class="row wrap between"><div class="row wrap">${cur.widget.variants.map((v, i) => `<button class="chip${i === (S.lv || 0) ? ' on' : ''}" data-lv="${i}">${U.esc(v.label)}</button>`).join('')}</div>
        <label class="ck"><input type="checkbox" id="lShowC"${S.lessonC === false ? '' : ' checked'}> pokaż odpowiednik w C</label></div>
        <div id="lres"></div><div id="ltab" class="scroll"></div><div id="lcsrc"></div>
        <details class="mt"><summary>Diagram potoku</summary><div class="scroll" id="ldia"></div>${CL.Pipeline.reasonLegend()}</details></div>`
          : ''
      }
      ${cur.after || ''}${cur.example ? `<p><button class="btn pri" data-ex="${cur.example}">Otwórz przykład i porównaj</button></p>` : ''}
    </article></div></section>`;
    U.$$('[data-sec]', el).forEach(
      (b) =>
        (b.onclick = () => {
          S.lsec = b.dataset.sec;
          S.lesson = null;
          S.lv = 0;
          view(el);
        }),
    );
    U.$$('[data-l]', el).forEach(
      (b) =>
        (b.onclick = () => {
          S.lesson = b.dataset.l;
          S.lv = 0;
          view(el);
          window.scrollTo(0, 0);
        }),
    );
    U.$$('[data-ex]', el).forEach(
      (b) =>
        (b.onclick = async () => {
          const ex = CL.Examples.byId(b.dataset.ex);
          if (!(await CL.Projects.replaceCode(ex.title, () => CL.App.loadExample(b.dataset.ex, true)))) return;
          if (LESSON_CORE[S.lsec] && !S.cores.includes(LESSON_CORE[S.lsec])) {
            S.cores.push(LESSON_CORE[S.lsec]);
          }
          CL.App.persist();
          CL.App.setTab('kod');
          if (CL.DEMO && CL.DEMO.examples[b.dataset.ex]) CL.App.runAll({ demo: !CL.Runner.helper.online });
        }),
    );
    const lc = U.$('#lCore', el);
    if (lc)
      lc.onchange = (e) => {
        S.lcore = e.target.value;
        view(el);
      };
    if (!cur.widget) return;
    U.$('#lShowC', el).onchange = (e) => {
      S.lessonC = e.target.checked;
      view(el);
    };
    U.$$('[data-lv]', el).forEach(
      (b) =>
        (b.onclick = () => {
          S.lv = +b.dataset.lv;
          view(el);
        }),
    );
    const vs = cur.widget.variants.map((v) => ({ v, r: simulate(v, core, cur.sec) }));
    const sel = vs[S.lv || 0] || vs[0];
    const noV6 = core.arch === 'v6m' && cur.sec === 'wspolne' ? vs.filter((x) => !x.r).map((x) => x.v.label) : [];
    if (!sel.r) {
      U.$('#lres', el).innerHTML = noV6.includes(sel.v.label)
        ? `<p class="callout">Ten wariant używa instrukcji Thumb-2 (np. MLA, LDR z postinkrementacją, SSAT, LDM z rejestrami r8–r11), których ${U.esc(core.name)} nie ma. Kompilator dla tego rdzenia wygeneruje dłuższą sekwencję. Wybierz inny rdzeń albo inny wariant.</p>`
        : '<p class="muted">Brak zasemblowanych danych lekcji (lessons_data.js).</p>';
      return;
    }
    const per = (r) => (r.loop ? r.cycles / (r.per || 1) : r.cycles);
    // „najszybciej” porównuje tylko warianty tego samego rodzaju (pętle per element, fragmenty liniowe w całości)
    const group = (x) => vs.filter((y) => y.r && !!y.r.loop === !!x.r.loop);
    const best = (x) => Math.min(...group(x).map((y) => per(y.r)));
    const fastest = (x) => {
      const g = group(x);
      if (g.length < 2 || per(x.r) !== best(x)) return '';
      return g.filter((y) => per(y.r) === best(x)).length > 1 ? ' · najszybciej (remis)' : ' · najszybciej';
    };
    const v6note = noV6.length
      ? `<p class="note">Na ${U.esc(core.short)} niedostępne (instrukcje Thumb-2): ${noV6.map(U.esc).join(', ')}.</p>`
      : '';
    U.$('#lres', el).innerHTML =
      v6note +
      `<div class="lcmp">${vs
        .filter((x) => x.r)
        .map(
          (x) =>
            `<div class="lc${x === sel ? ' on' : ''}"><span>${U.esc(x.v.label)}</span><b>${U.fmt(x.r.cycles)}</b><small>${U.plw(x.r.cycles, 'cykl', 'cykle', 'cykli')}${x.r.loop ? ' / iterację' + (x.v.per > 1 ? ' = ' + U.fmt(x.r.cycles / x.v.per, 2) + ' / element' : '') : ''}${fastest(x)}<br>bez potoku ${U.fmt(Math.round(x.r.nonPipe))} · ideał ${U.fmt(x.r.ideal, 1)}</small></div>`,
        )
        .join('')}</div>${explain(sel.r, core)}`;
    U.$('#ltab', el).innerHTML = lineTable(sel.v, sel.r);
    U.$('#lcsrc', el).innerHTML = sel.v.csrc
      ? `<h3 class="mt">To samo w C</h3><pre class="asm csrc">${U.esc(sel.v.csrc)}</pre>`
      : '';
    CL.Pipeline.diagram(U.$('#ldia', el), sel.r.trace, { rows: 40 });
  }

  CL.Lessons = { list: ALL, view, simulate, CORE_LESSONS, COMMON };
  if (CL.Views) CL.Views.nauka = view;
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
