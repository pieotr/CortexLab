/* CortexLab — silnik wniosków (3.0): z wyników wszystkich buildów liczy to, co pokazują zakładki Przegląd i Analiza.
   Każda analiza korzysta tylko z danych, które emulator już policzył (liczniki benchmarku, profil, statystyki
   instrukcji pod adresem), a eksperymenty „co jeśli” przeliczają ten sam ELF ze zmienionym modelem rdzenia. */
(function (CL) {
  'use strict';
  const U = CL.U;
  const S = () => CL.S;
  const H = () => CL.ViewsHelpers;

  // ------------------------------------------------------------------ słowniki
  /** Przestoje: etykieta i co z nimi zrobić. Klucze jak TM.REASON (timing.js) i REASON_PL (pipeline.js). */
  const ADVICE = {
    load: 'Następna instrukcja używa wyniku LDR od razu. Wstaw między nie niezależną pracę: rozwiń pętlę, ładuj dane iterację wcześniej albo użyj kilku akumulatorów.',
    agu: 'LDR/STR czeka na rejestr adresu policzony instrukcję wcześniej. Użyj adresowania z inkrementacją (<code>[r0], #4</code>) albo licz adres wcześniej.',
    fpu: 'Wynik VMLA/VFMA/VADD potrzebny od razu w następnej instrukcji. Rozbij sumę na kilka niezależnych akumulatorów (np. 4) i zsumuj je po pętli.',
    'fpu-busy':
      'FPU zajęte długą operacją (VDIV albo VSQRT). Dzielenie przez tę samą wartość zastąp mnożeniem przez odwrotność policzoną raz.',
    mul: 'Wynik mnożenia (MUL/MLA/SMLAL) potrzebny od razu. Przeplataj niezależne mnożenia.',
    div: 'UDIV/SDIV trwa zależnie od danych 2–12 cykli na M3/M4 (na M7 do 19). Dziel przez stałą (kompilator zamieni to na mnożenie) albo mnóż przez odwrotność.',
    branch:
      'Każdy wzięty skok opróżnia potok. Rozwiń krótkie pętle (<code>#pragma GCC unroll 4</code>), zamień proste warunki na arytmetykę albo instrukcje warunkowe (IT).',
    fetch:
      'Kod czeka na pobranie instrukcji z pamięci (wait-states flash albo chybienie cache). Przenieś gorącą pętlę do szybszej pamięci (RAM, TCM) albo włącz cache instrukcji.',
    dfetch: 'Stałe <code>const</code> czytane z flash z wait-states. Skopiuj gorące tablice do RAM.',
    alu: 'Zależność od wyniku ALU (przesunięcie, flagi) w następnej instrukcji.',
    flags: 'Instrukcja czeka na flagi ustawione tuż przed nią.',
    mispredict: 'Błędna predykcja skoku (M7/M55). Uprość warunki w pętli albo zamień je na arytmetykę.',
    irq: 'Wejście i wyjście z przerwania. Rzadziej przerywaj albo skróć procedury obsługi.',
    pair: 'Instrukcje nie tworzą par (dual-issue na M7). Przeplataj ALU z odczytami pamięci.',
    // Cortex-M55 (Helium): takty dwóch instrukcji nakładają się tylko w różnych potokach (SOG 4.1)
    vpipe:
      'Instrukcja Helium czeka na swój potok: poprzednia instrukcja wektorowa zajmuje ten sam (np. dwa VLDR albo dwa VMLA z rzędu). Przeplataj odczyty (VLDR) z obliczeniami (VMUL, VADD), żeby ich takty się nakładały.',
    vec: 'Instrukcja czeka na wynik poprzedniej instrukcji wektorowej albo FPU (rejestr Q, S lub D). Wstaw między nie niezależną pracę: kilka akumulatorów albo rozwinięcie pętli.',
    vpr: 'Instrukcja z predykacją (blok VPT/VPST) czeka na predykat VPR policzony tuż przed nią (VCMP, VCTP). Policz porównanie wcześniej albo wstaw między nie niezależną instrukcję.',
  };
  /** Model pamięci STM32G4 (preset z Ustawień: flash 64-bit z ART i jednostką pobierania). */
  function g4Mem(core) {
    const g4 = (CL.Timing && CL.Timing.MEM_G4) || {};
    const mm = (core && core.mem) || {};
    return mm.model === 'flash' && !!g4.fetchQ && mm.fetchQ === g4.fetchQ && mm.fline === g4.fline;
  }
  /** Eksperyment „Co jeśli: zegar i flash” liczy wait-states i ART jak w STM32G4: ma sens dla M4 i M33 (ten sam
   *  potok, rodziny z flashem tego typu) albo gdy w Ustawieniach wybrano model pamięci G4. */
  function sweepFor(m) {
    const c = (m && m.core) || {};
    return c.id === 'm4' || c.id === 'm33' || g4Mem(c);
  }
  /** Porada dla przestoju z liczbami i odnośnikami właściwymi dla rdzenia buildu (bez rdzenia: ogólna). b: pomiar
   *  (benchmark z cyklami według klas instrukcji), gdy porada ma zależeć od tego, co naprawdę się wykonało. */
  function adviceFor(k, core, b) {
    const c = core || {};
    const cyk = (n) => U.pl(n, 'cykl', 'cykle', 'cykli');
    const cl = b && b.classes;
    // FPU zajmują nie tylko VDIV i VSQRT: na M4F i M33 każda VFMA/VMLA (3 cykle), na M7 i M55 działania na double.
    // Bez dzielenia i pierwiastka w pomiarze porada o odwrotności nie ma zastosowania.
    if (k === 'fpu-busy' && cl && !(cl.fpdiv > 0)) {
      if (c.fpMacOcc > 1 && cl.fpmac > 0)
        return `FPU zajęte przez VFMA/VMLA (${U.esc(c.short || c.id)}: każda zajmuje FPU przez ${cyk(c.fpMacOcc)}), więc następna instrukcja FPU, także VLDR, czeka. Dzielenia ani pierwiastka w pomiarze nie ma. Przy kilku niezależnych akumulatorach pomaga <code>-ffp-contract=off</code>: kompilator liczy wtedy VMUL i VADD, które zajmują FPU po 1 cyklu (wynik może różnić się na ostatnich bitach). Przy jednym akumulatorze ta opcja spowalnia, bo każde VADD czeka na poprzednią sumę.`;
      if (c.hasDP && Math.max(c.dpAddOcc || 1, c.dpMulOcc || 1, c.dpMacOcc || 1) > 1)
        return `FPU zajęte poprzednią instrukcją FPU. Dzielenia ani pierwiastka w pomiarze nie ma. Na ${U.esc(c.short || c.id)} działania na double zajmują FPU dłużej niż na float (VADD.F64 ${cyk(c.dpAddOcc || 1)}, VMUL.F64 ${cyk(c.dpMulOcc || 1)}, VFMA.F64 ${cyk(c.dpMacOcc || 1)}): jeśli kod liczy na double, a wystarczy float, licz na float.`;
      return 'FPU zajęte poprzednią instrukcją FPU (np. przesłaniem VMOV między rejestrami rdzenia i FPU). Dzielenia ani pierwiastka w pomiarze nie ma.';
    }
    if (k === 'fpu-busy' && c.fpDivOcc > 0) {
      const d = c.fpDivOcc,
        q = c.fpSqrtOcc > 0 ? c.fpSqrtOcc : d;
      const what =
        d === q
          ? `VDIV i VSQRT zajmują FPU przez ${cyk(d)}`
          : `VDIV zajmuje FPU przez ${cyk(d)}, VSQRT przez ${cyk(q)}`;
      return `FPU zajęte długą operacją (${U.esc(c.short || c.id)}: ${what}${c.hasDP ? ', double dłużej' : ''}). Dzielenie przez tę samą wartość zastąp mnożeniem przez odwrotność policzoną raz.`;
    }
    // M0…M33 (bez ldLat): LDR nie wstrzymuje następnej instrukcji, przestój „odczyt” to tylko odczyt z PPB
    if (k === 'load' && c.id && !(c.ldLat > 0))
      return 'Odczyt rejestru rdzenia z przestrzeni PPB (DWT, SysTick, NVIC, SCB) trwa dłużej i wstrzymuje następną instrukcję. Wynieś takie odczyty i zapisy poza gorącą pętlę.';
    // M4F, M33: VFMA/VMLA zajmują FPU 3 cykle także bez zależności, więc kilka akumulatorów nie skraca ich łańcucha
    if (k === 'fpu' && (c.id === 'm4' || c.id === 'm33'))
      return 'Wynik VFMA/VMLA/VADD potrzebny od razu w następnej instrukcji. Łańcucha VFMA/VMLA to nie przyspieszy: na M4F i M33 zajmują FPU 3 cykle także bez zależności. Kilka akumulatorów pomaga przy VADD i VMUL.';
    if (k === 'fetch' && c.id) {
      const mm = c.mem || {};
      if (mm.model === 'flash') {
        const opts = [];
        if (!mm.art) opts.push('włącz akcelerator ART (cache flash)');
        opts.push(
          'przenieś gorącą pętlę do RAM' +
            (c.id === 'm4' || g4Mem(c) ? ' (na STM32G4: CCM SRAM, sekcja <code>.ccmram</code>)' : ''),
        );
        if (sweepFor({ core: c }))
          opts.push('sprawdź, ile kosztuje wyższe taktowanie (zakładka Analiza, panel „Co jeśli”)');
        const s = opts.length > 1 ? opts.slice(0, -1).join(', ') + ' albo ' + opts[opts.length - 1] : opts[0];
        return `Kod czeka na pamięć flash (wait-states). ${s.charAt(0).toUpperCase() + s.slice(1)}.`;
      }
      if (mm.model === 'cache')
        return 'Chybienia cache instrukcji: gorący kod jest pobierany z wolniejszej pamięci. Przenieś gorącą pętlę do ITCM albo zmniejsz kod w pętli (mniej rozwijania, mniej wstawionych funkcji).';
    }
    if (k === 'irq' && c.irqEntry > 0 && c.irqExit > 0)
      return `Wejście i wyjście z przerwania (${U.esc(c.short || c.id)}: ${c.irqEntry} i ${cyk(c.irqExit)}${c.hasFPU ? ', z kontekstem FPU więcej' : ''}). Rzadziej przerywaj albo skróć procedury obsługi.`;
    return ADVICE[k] || '';
  }
  const REASON_LABEL = (k) => (CL.Pipeline && CL.Pipeline.REASON_PL[k]) || k;
  const REASON_COLOR = (k) => (CL.Pipeline && CL.Pipeline.REASON_COL[k]) || 'var(--s8)';

  /** Grupy klas instrukcji (klasy jak w timing.js); kolor serii stały dla grupy. */
  const MIX = [
    ['alu', 'ALU', 'var(--s1)', ['alu', 'nop', 'it', 'lshift', 'clrm']],
    ['mul', 'mnożenie / dzielenie', 'var(--s3)', ['mul', 'mac', 'div']],
    ['ld', 'odczyt pamięci', 'var(--s7)', ['load', 'loadm', 'loadd', 'tb']],
    ['st', 'zapis pamięci', 'var(--s4)', ['store', 'storem', 'stored']],
    ['br', 'skoki i wywołania', 'var(--s8)', ['branch', 'call']],
    [
      'fp',
      'FPU: obliczenia',
      'var(--s2)',
      ['fpadd', 'fpmul', 'fparith', 'fpmac', 'fpdiv', 'fpcvt', 'fpcmp', 'fpmov', 'fpflag', 'vfp'],
    ],
    [
      'fpm',
      'FPU: pamięć i przesłania',
      'var(--s5)',
      ['fpload', 'fpstore', 'fploadd', 'fpstored', 'fploadm', 'fpstorem', 'fpxfer', 'fpxfer2'],
    ],
    ['mve', 'Helium (MVE)', 'var(--s6)', ['vld', 'vst', 'vmul', 'vred', 'vcmp', 'vmovr', 'vsys']],
  ];
  const MIX_OF = new Map();
  for (const [id, , , list] of MIX) for (const c of list) MIX_OF.set(c, id);

  /** Funkcje programowej arytmetyki zmiennoprzecinkowej (libgcc / compiler-rt, AEABI). */
  const SOFTFP =
    /^__aeabi_(?:[df](?:add|sub|rsub|mul|div|neg|cmp\w*|2\w+)|[uil]+2[df]|c[df]cmp\w*)$|^__(?:add|sub|mul|div|neg)[sd]f3$|^__(?:fix|fixuns)[sd]f[sd]i$|^__(?:float|floatun)[sd]i[sd]f$|^__(?:extendsfdf2|truncdfsf2)$|^__(?:eq|ne|lt|le|gt|ge|un|cmp)[sd]f2$/;
  const isDouble = (n) =>
    /^__aeabi_(?:d|[uil]+2d|cd)|^__\w*df[23]?$|^__(?:fix|fixuns)df|^__(?:float|floatun)[sd]idf$|^__extendsfdf2|^__truncdfsf2/.test(
      n,
    );

  /** Pewność modelu dla rdzenia: co sprawdzono na płytce, a co pochodzi z dokumentacji. */
  const CONFIDENCE = {
    m4: {
      level: 'pomiary',
      cls: 'good',
      text: 'Parametry sprawdzone na NUCLEO-G474RE (Cortex-M4F r0p1): 91 z 91 przypadków pojedynczych instrukcji, 294 z 349 sekwencji, 171 ze 178 pomiarów przerwań, 2622 z 2622 testów wyników instrukcji. Kernele w C z gcc co do 1–11 cykli (170 MHz: 1–13); zmiennoprzecinkowe funkcje CMSIS-DSP model zaniża o 1,3–4,4 % przy 16 MHz i 1,8–4,1 % przy 170 MHz (preset pamięci STM32G4), kernele FPU z clangiem o 2,7–7,4 % (32-bitowe instrukcje pod 4n+2).',
    },
    m33: {
      level: 'jak M4',
      cls: 'warn',
      text: 'Arm nie publikuje czasów instrukcji Cortex-M33, więc model używa parametrów M4 (także tych zmierzonych na płytce). Nie sprawdzono go na płytce z M33.',
    },
    m7: {
      level: 'dokumentacja',
      cls: 'warn',
      text: 'Reguły dual-issue i latencje z niezależnych pomiarów na STM32H730, uzupełnione modelem potoku GCC (cortex-m7.md). Nie sprawdzono ich na płytce CortexLab; cache i TCM to model uproszczony.',
    },
    m55: {
      level: 'dokumentacja',
      cls: 'warn',
      text: 'Czasy instrukcji (także Helium, MVE) z Arm Cortex-M55 Software Optimization Guide; koszty przerwań i instrukcji systemowych, których SOG nie podaje, to założenia modelu. Nie sprawdzono ich na płytce.',
    },
    m3: { level: 'dokumentacja', cls: 'warn', text: 'Parametry z TRM Cortex-M3. Nie sprawdzono ich na płytce.' },
    m0: { level: 'dokumentacja', cls: 'warn', text: 'Parametry z TRM Cortex-M0. Nie sprawdzono ich na płytce.' },
    m0p: { level: 'dokumentacja', cls: 'warn', text: 'Parametry z TRM Cortex-M0+. Nie sprawdzono ich na płytce.' },
  };
  /** Liczba parametrów modelu wg źródła (Ustawienia pokazują źródło każdego z nich). */
  function provenanceCount(coreId) {
    const P = (CL.Timing.PROVENANCE || {})[coreId] || {};
    const out = { meas: 0, trm: 0, arm: 0, gcc: 0, other: 0 };
    for (const v of Object.values(P)) out[v in out ? v : 'other']++;
    return out;
  }
  /** Opis źródeł parametrów (kolejność i kolory paska w Analizie). „Pomiary” na M4 to NUCLEO-G474RE; na M33 tylko koszt
   *  skoku z pętli opóźniającej modm mierzonej na M33 (timing.js, PROVENANCE), na innych rdzeniach niezależne pomiary
   *  z publikacji. */
  function provenanceLegend(coreId) {
    const meas =
      coreId === 'm4'
        ? 'zmierzone na NUCLEO-G474RE'
        : coreId === 'm33'
          ? 'zmierzone na M33 (pętla opóźniająca modm)'
          : 'niezależne pomiary (publikacje)';
    return [
      ['meas', meas, 'var(--good)'],
      ['trm', 'TRM rdzenia', 'var(--s1)'],
      ['arm', 'inne dokumenty Arm', 'var(--s7)'],
      ['gcc', 'model potoku w GCC', 'var(--s4)'],
      ['other', 'założenie albo typowa wartość', 'var(--faint)'],
    ];
  }
  function confidence(coreId) {
    return Object.assign(
      { id: coreId, prov: provenanceCount(coreId), legend: provenanceLegend(coreId) },
      CONFIDENCE[coreId] || CONFIDENCE.m3,
    );
  }

  // ------------------------------------------------------------------ dane
  const time = (m) => (m.cyc != null && m.mhz ? m.cyc / m.mhz : null); // µs
  /** Krotność do pokazania: 1,37 / 13,8 / 1382 (bez setnych przy dużych liczbach). */
  const fmtX = (r) => U.fmt(r, r >= 100 ? 0 : r >= 10 ? 1 : 2);
  /** Udane buildy z wynikiem benchmarku: lista M(key). */
  function builds() {
    const h = H();
    return h ? h.keysOk().map(h.M) : [];
  }
  /** Buildy z błędem kompilacji albo emulacji. Przeciążenie przerwaniami to wynik eksperymentu, nie błąd buildu. */
  /** Build zatrzymany przez przerwanie bez procedury obsługi (źródło z zakładki Przerwania bez funkcji w kodzie). */
  const noHandler = (b) => !!b && b.ok !== false && /bez procedury obsługi/.test(String(b.error || ''));
  function failed() {
    const r = S().results;
    if (!r) return [];
    const ov = CL.App && CL.App.irqOverload;
    return r.order.map((k) => r.builds.get(k)).filter((b) => b && (b.error || !b.run) && !(ov && ov(b)));
  }
  /** Nazwy benchmarków do wyboru: z udanego buildu, który ma ich najwięcej (lista nie zależy od S.benchIdx). */
  function benchNames() {
    const r = S().results;
    if (!r) return [];
    let best = [];
    for (const k of r.order) {
      const b = r.builds.get(k);
      const bs = b && !b.error && b.run && b.run.benches;
      if (bs && bs.length > best.length) best = bs;
    }
    return best.map((x) => x.name);
  }
  /**
   * Buildy wykonane bez błędu, ale bez wyniku benchmarku: ran = wszystkie wykonane, noWin = bez okna pomiaru
   * (brak CL_BENCH_BEGIN/END albo wybranego benchmarku), empty = okno z 0 cykli (kompilator usunął mierzony kod).
   */
  function unmeasured() {
    const r = S().results,
      h = H();
    const out = { ran: [], noWin: [], empty: [] };
    if (!r || !h) return out;
    for (const k of r.order) {
      const m = h.M(k);
      if (!m || !m.ok) continue;
      out.ran.push(k);
      if (m.cyc == null) out.noWin.push(k);
      else if (!(m.cyc > 0)) out.empty.push(k);
    }
    return out;
  }
  /**
   * Dlaczego żaden build nie ma wyniku benchmarku (pusty Przegląd i Porównanie): {kind, title, panel}. kind: nowin
   * (wykonane bez okna pomiaru), empty (okno z 0 cykli), over (przeciążenie przerwaniami), compile, emu (błąd
   * w emulatorze), mixed; panel = nagłówek listy błędów.
   */
  function whyEmpty() {
    const r = S().results;
    if (!r) return null;
    const um = unmeasured();
    if (um.noWin.length) return { kind: 'nowin', title: 'Buildy działają, ale nie ma pomiaru benchmarku' };
    if (um.empty.length) return { kind: 'empty', title: 'Pusty pomiar: 0 cykli w oknie benchmarku' };
    const ovf = CL.App && CL.App.irqOverload;
    const over = ovf ? r.order.filter((k) => ovf(r.builds.get(k))) : [];
    const fail = failed();
    if (!fail.length)
      return over.length
        ? { kind: 'over', title: 'Przeciążenie przerwaniami we wszystkich buildach' }
        : { kind: 'mixed', title: 'Żaden build nie dał wyniku' };
    const nc = fail.filter((b) => !b.ok).length;
    const panel = nc === fail.length ? 'Błędy kompilatora' : !nc ? 'Błędy w emulatorze' : 'Błędy kompilacji i emulacji';
    if (over.length) return { kind: 'mixed', title: 'Żaden build nie dał wyniku', panel };
    if (nc === fail.length) return { kind: 'compile', title: 'Żaden build się nie skompilował', panel };
    if (!nc && fail.every(noHandler))
      return { kind: 'emu', title: 'Przerwanie bez procedury obsługi: popraw źródła przerwań', panel };
    if (!nc) return { kind: 'emu', title: 'Wszystkie buildy przerwały pracę w emulatorze', panel };
    return { kind: 'mixed', title: 'Żaden build nie dał wyniku', panel };
  }
  /** Ranking: najszybszy (czas, bo buildy mogą mieć różne rdzenie i zegary; przy równym czasie mniejszy flash),
   *  najmniejszy, front Pareto (czas, flash). Pomiary z 0 cykli nie biorą udziału. */
  function ranking(list) {
    list = (list || builds()).filter((m) => time(m) > 0);
    if (!list.length) return null;
    const fl = (m) => (m.flash != null ? m.flash : Infinity);
    const byT = list.slice().sort((a, b) => time(a) - time(b) || fl(a) - fl(b));
    const sized = list.filter((m) => m.flash != null);
    // przy równym flashu najmniejszy jest szybszy z nich (wolniejszy leży poza frontem Pareto)
    const bySz = sized.slice().sort((a, b) => a.flash - b.flash || time(a) - time(b));
    const pareto = list.filter(
      (m) =>
        !list.some(
          (o) =>
            o !== m &&
            o.flash != null &&
            m.flash != null &&
            time(o) <= time(m) &&
            o.flash <= m.flash &&
            (time(o) < time(m) || o.flash < m.flash),
        ),
    );
    const cores = new Set(list.map((m) => m.core.id));
    return {
      fastest: byT[0],
      slowest: byT[byT.length - 1],
      smallest: bySz[0] || null,
      largest: bySz[bySz.length - 1] || null,
      pareto,
      byTime: byT,
      mixedCores: cores.size > 1,
      time,
    };
  }

  /** Gdzie idą cykle benchmarku: wykonanie (bez przestojów) i przestoje wg przyczyny (z poradą dla rdzenia core). */
  function bottlenecks(b, core) {
    if (!b) return null;
    const rs = Object.entries(b.reasons || {})
      .filter(([, v]) => v > 0)
      .sort((x, y) => y[1] - x[1]);
    const st = rs.reduce((a, [, v]) => a + v, 0);
    const exec = Math.max(0, b.cycles - st);
    const tot = b.cycles || 1;
    return {
      total: b.cycles,
      exec,
      stall: st,
      list: rs.map(([k, v]) => ({
        key: k,
        label: REASON_LABEL(k),
        color: REASON_COLOR(k),
        cyc: v,
        pct: (100 * v) / tot,
        advice: adviceFor(k, core, b),
      })),
      ipc: b.ins / tot,
    };
  }
  /** Mieszanka instrukcji: cykle wg grup klas. */
  function mix(b) {
    if (!b || !b.classes) return [];
    const acc = new Map();
    let tot = 0;
    for (const [c, v] of Object.entries(b.classes)) {
      const g = MIX_OF.get(c) || 'other';
      acc.set(g, (acc.get(g) || 0) + v);
      tot += v;
    }
    const rows = MIX.filter(([id]) => acc.get(id)).map(([id, label, color]) => ({
      id,
      label,
      color,
      cyc: acc.get(id),
      pct: (100 * acc.get(id)) / (tot || 1),
    }));
    if (acc.get('other'))
      rows.push({
        id: 'other',
        label: 'inne (systemowe, bariery)',
        color: 'var(--faint)',
        cyc: acc.get('other'),
        pct: (100 * acc.get('other')) / (tot || 1),
      });
    return rows.sort((a, b) => b.cyc - a.cyc);
  }
  /** Kategorie funkcji (jak zakładka ELF) z pamięcią przy obiekcie ELF. */
  function cats(elf) {
    if (!elf) return new Map();
    if (elf._pcat) return elf._pcat;
    const m = new Map();
    try {
      for (const f of CL.ElfAn.classify(elf)) m.set(f.name, f.cat);
    } catch (e) {
      /* bez kategorii */
    }
    Object.defineProperty(elf, '_pcat', { value: m, enumerable: false });
    return m;
  }
  /** Etykieta i kolor kategorii funkcji jak w zakładce ELF (CL.ElfAn.CATS). */
  const catInfo = (id) =>
    (CL.ElfAn && CL.ElfAn.CAT && CL.ElfAn.CAT[id]) || {
      id,
      label: id === 'unk' ? 'Nieznane' : id,
      color: 'var(--faint)',
    };
  /** Najdroższe funkcje (cykle własne) z kategorią i udziałem; oraz czas wg kategorii. */
  function hot(m, n) {
    const b = m.bench;
    if (!b || !b.profile) return { list: [], byCat: [] };
    const tot = b.cycles || 1;
    const cm = cats(m.b.elf);
    const list = b.profile
      .filter((p) => p.self > 0)
      .sort((x, y) => y.self - x.self)
      .map((p) => {
        const sf = SOFTFP.test(p.name);
        const cat = sf ? 'lib' : cm.get(p.name) || (/^__/.test(p.name) ? 'lib' : 'unk');
        const ci = catInfo(cat);
        return {
          name: p.name,
          cyc: p.self,
          pct: (100 * p.self) / tot,
          cat,
          catLabel: ci.label,
          color: ci.color,
          softfp: sf,
        };
      });
    const byCatM = new Map();
    for (const f of list) byCatM.set(f.cat, (byCatM.get(f.cat) || 0) + f.cyc);
    const byCat = [...byCatM]
      .map(([cat, cyc]) => ({ cat, label: catInfo(cat).label, color: catInfo(cat).color, cyc, pct: (100 * cyc) / tot }))
      .sort((a, b) => b.cyc - a.cyc);
    return { list: n ? list.slice(0, n) : list, byCat, all: list };
  }
  /** Programowa arytmetyka float/double w pomiarze. */
  function softFloat(m) {
    const h = hot(m);
    const fns = h.all.filter((f) => f.softfp);
    if (!fns.length) return null;
    const cyc = fns.reduce((a, f) => a + f.cyc, 0);
    const dbl = fns.filter((f) => isDouble(f.name));
    return {
      fns,
      cyc,
      pct: (100 * cyc) / (m.bench.cycles || 1),
      double: dbl.length > 0,
      doubleOnly: dbl.length === fns.length,
      hasFPU: !!m.core.hasFPU,
    };
  }
  /** Zmienność czasu wykonania: zimny vs rozgrzany potok, rozrzut próbek. */
  function variability(b) {
    if (!b || !b.kind || b.kind === 'single') return { kind: 'single' };
    const spread = b.min ? (100 * (b.max - b.min)) / b.min : 0;
    return {
      kind: b.kind,
      reps: b.reps,
      min: b.min,
      max: b.max,
      avg: b.avg,
      cold: b.cold,
      warm: b.warm,
      coldPct: b.warm ? (100 * (b.cold - b.warm)) / b.warm : 0,
      spread,
      runs: b.runs || [],
    };
  }

  // ------------------------------------------------------------------ pętle i wyrównanie
  function codeMem(elf) {
    if (elf._pmem) return elf._pmem;
    const mem = CL.Machine.buildMemory(elf).mem;
    CL.Machine.loadSegments(elf, mem, true);
    Object.defineProperty(elf, '_pmem', { value: mem, enumerable: false });
    return mem;
  }
  /** Funkcje kodu (STT_FUNC z rozmiarem) posortowane po adresie, z pamięcią przy obiekcie ELF. */
  function funcs(elf) {
    if (elf._pfns) return elf._pfns;
    const list = (elf.symbols || []).filter((s) => s.type === 2 && s.size > 0).sort((a, b) => a.addr - b.addr);
    Object.defineProperty(elf, '_pfns', { value: list, enumerable: false });
    return list;
  }
  function fnAt(elf, a) {
    const list = funcs(elf);
    let lo = 0,
      hi = list.length - 1,
      r = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].addr <= a) {
        r = list[mid];
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return r && a < r.addr + r.size ? r : null;
  }
  /** Deasemblacja całej funkcji (bez pul literałów), z pamięcią przy wpisie benchmarku. */
  function fnCode(m, fn, memo) {
    if (memo.has(fn)) return memo.get(fn);
    let list = [];
    try {
      const mem = codeMem(m.b.elf),
        isa = CL.Thumb.isaOf(m.core);
      for (const [s, e] of CL.ELF.codeRanges(m.b.elf, fn.addr, fn.addr + fn.size))
        list = list.concat(CL.Thumb.disasm(mem, s, e, null, isa));
    } catch (e) {
      list = [];
    }
    memo.set(fn, list);
    return list;
  }
  const CALL_BR = { bl: 1, blxr: 1 };
  /**
   * Pętle w najdroższych funkcjach (skoki wstecz w obrębie funkcji): początek i koniec, liczba instrukcji, liczba
   * iteracji (wykonania skoku wstecz), cykle ciała i cykle na iterację ze statystyk pomiaru, oraz koszt
   * niewyrównanego początku (przestój „skok” przy 32-bitowej instrukcji pod adresem 4n+2).
   */
  function loops(m, maxFns) {
    const b = m.bench,
      elf = m.b.elf;
    if (!b || !elf || !b.profile) return [];
    if (!b._loops) {
      const out = [];
      const st = b.stats || new Map();
      const memo = new Map();
      const fns = b.profile
        .filter((p) => p.self > 0 && !SOFTFP.test(p.name))
        .sort((x, y) => y.self - x.self)
        .slice(0, maxFns || 8);
      for (const p of fns) {
        const fn = funcs(elf).find((s) => s.name === p.name);
        if (!fn) continue;
        const list = fnCode(m, fn, memo);
        const at = new Map(list.map((i) => [i.addr, i]));
        const seen = new Set();
        for (const ins of list) {
          const t = ins.target;
          if (!(t >= fn.addr && t <= ins.addr) || seen.has(t) || !at.has(t)) continue;
          seen.add(t);
          const head = at.get(t);
          const bs = st.get(ins.addr) || { n: 0 };
          let body = 0,
            nIns = 0,
            n42 = 0,
            n40 = 0;
          for (const i of list) {
            if (i.addr < t || i.addr > ins.addr) continue;
            nIns++;
            const si = st.get(i.addr) || { cyc: 0, n: 0 };
            body += si.cyc || 0;
            if (si.n && is42(i)) {
              if (i.addr & 2) n42 += si.n;
              else n40 += si.n;
            }
          }
          const hs = st.get(t) || {};
          out.push({
            fn: p.name,
            head: t,
            end: ins.addr,
            headText: CL.Thumb.insText(head),
            nIns,
            iters: bs.n || 0,
            cyc: body,
            perIter: bs.n ? body / bs.n : 0,
            pct: (100 * body) / (b.cycles || 1),
            n42,
            n40,
            misaligned: head.size === 4 && (t & 2) !== 0,
            cost: head.size === 4 && t & 2 ? (hs.why && hs.why.branch) || 0 : 0,
          });
        }
      }
      // pętle niewykonane w tym pomiarze (np. kopie z innych wywołań po LTO) nic nie mówią o jego czasie
      out.splice(0, out.length, ...out.filter((l) => l.iters > 0 || l.cyc > 0));
      out.sort((a, b) => b.cyc - a.cyc);
      Object.defineProperty(b, '_loops', { value: out, enumerable: false, configurable: true });
    }
    return b._loops;
  }
  /**
   * Cele skoków, które kosztują przez wyrównanie: 32-bitowe instrukcje pod adresem 4n+2, do których skok trwa
   * dłużej (TRM M4 tab. 3-1: P „ranges from 1 to 3 depending on the alignment and width of the target instruction”,
   * TRM M3 r2p0 tab. 18-1: „Pipeline reload is longer when branching to unaligned 32-bit instructions”; na NUCLEO-G474RE
   * zmierzone +1 cykl także dla POP {pc}). Koszt to przestój „skok” policzony przy tej instrukcji; jego suma równa się
   * zyskowi z eksperymentu alignCost (ten sam program z alignP = 0). Rodzaj: początek pętli, wejście do funkcji,
   * powrót z wywołania albo inny cel skoku.
   */
  function misaligned(m) {
    const b = m.bench,
      elf = m.b.elf;
    if (!b || !b.stats || !elf || !(m.core.alignP > 0)) return [];
    if (b._mis) return b._mis;
    const out = [];
    const memo = new Map();
    for (const [a, s] of b.stats) {
      const c = (s.why && s.why.branch) || 0;
      if (!c || !(a & 2)) continue;
      const fn = fnAt(elf, a);
      const list = fn ? fnCode(m, fn, memo) : [];
      const idx = list.findIndex((i) => i.addr === a);
      const ins = list[idx];
      if (!ins || ins.size !== 4) continue;
      const prev = idx > 0 ? list[idx - 1] : null;
      let kind = 'jump';
      if (fn.addr === a) kind = 'entry';
      else if (list.some((i) => i.target === a && i.addr >= a)) kind = 'loop';
      else if (prev && CALL_BR[prev.br]) kind = 'return';
      out.push({ addr: a, fn: fn.name, text: CL.Thumb.insText(ins), n: s.n, cost: c, kind });
    }
    out.sort((x, y) => y.cost - x.cost);
    Object.defineProperty(b, '_mis', { value: out, enumerable: false, configurable: true });
    return out;
  }
  // 32-bitowe instrukcje pamięci i FPU pod adresem 4n+2 (pomiary NUCLEO-G474RE, docs/timing-model.md „Niepewności”):
  // ciągi LDR.W/STR.W/VLDR/VSTR/VMUL pod 4n+2 trwają na płytce dłużej niż pod 4n, ADD.W i VFMA nie. Model tego nie
  // liczy, a prosta reguła długości ciągu nie pasuje do kerneli (kara zależy od dokładnego czasu pobierania kodu).
  // W kernelach programu płytki (gcc i clang, faza H16) nadwyżka płytki na jedno wykonanie takiej instrukcji pod 4n+2:
  // arm_fir_f32 0,21 i 0,12, arm_biquad_cascade_df1_f32 0,17, biquad_f32_c (clang) 0,09, matmul_f32_c 0 (gcc)
  // i 0,26 (clang), copy_xor, insertion_sort, crc32 ok. 0; cfft 0,38 (z odczytami współczynników z flasha). Analiza
  // podaje więc zakres od 0 do 0,3 cyklu na wykonanie, a nie wynik.
  const F42 = new Set(['load', 'store', 'fpload', 'fpstore', 'fpmul', 'fpadd']);
  const F42_RATE = 0.3;
  const is42 = (ins) => ins.size === 4 && F42.has(ins.cls);
  /**
   * Wykonania 32-bitowych odczytów, zapisów i VMUL/VADD pod 4n+2 i pod 4n w pomiarze (stats: adres → {n}), z podziałem
   * na funkcje. Działa dla dowolnego ELF-a (także programu płytki w teście).
   */
  function count42(elf, stats, isa) {
    const memo = new Map(),
      byFn = new Map(),
      mem = codeMem(elf);
    const out = { n42: 0, n40: 0, fns: [] };
    for (const [a, s] of stats) {
      if (!s.n) continue;
      const fn = fnAt(elf, a);
      if (!fn) continue;
      let at = memo.get(fn);
      if (!at) {
        let list = [];
        try {
          for (const [x, y] of CL.ELF.codeRanges(elf, fn.addr, fn.addr + fn.size))
            list = list.concat(CL.Thumb.disasm(mem, x, y, null, isa));
        } catch (e) {
          list = [];
        }
        at = new Map(list.map((i) => [i.addr, i]));
        memo.set(fn, at);
      }
      const ins = at.get(a);
      if (!ins || !is42(ins)) continue;
      const e = byFn.get(fn) || { fn: fn.name, n42: 0, n40: 0 };
      if (a & 2) e.n42 += s.n;
      else e.n40 += s.n;
      byFn.set(fn, e);
    }
    for (const e of byFn.values()) {
      out.n42 += e.n42;
      out.n40 += e.n40;
      if (e.n42) out.fns.push(e);
    }
    out.fns.sort((x, y) => y.n42 - x.n42);
    return out;
  }
  /**
   * Czego model nie liczy: 32-bitowe instrukcje pamięci i FPU pod 4n+2 (zob. wyżej). Zwraca liczby wykonań, funkcje
   * i górną granicę niedoszacowania (hi cykli, hiPct % pomiaru). Tylko rdzenie z potokiem M4 (M4, M33), dla innych null.
   */
  function fetch42(m) {
    const b = m.bench,
      elf = m.b.elf;
    if (!b || !b.stats || !elf || !['m4', 'm33'].includes(m.core.id)) return null;
    if (b._f42) return b._f42;
    const out = count42(elf, b.stats, CL.Thumb.isaOf(m.core));
    // kod z flasha bez ART: pobieranie i tak czeka na flash, a płytka (faza XD) nie pokazuje tam kary 4n+2
    const mm = m.core.mem || {};
    out.noArt = mm.model === 'flash' && !mm.art && mm.ws > 0;
    out.rate = out.noArt ? 0 : F42_RATE;
    out.hi = Math.round(out.rate * out.n42);
    out.hiPct = (100 * out.hi) / (b.cycles || 1);
    Object.defineProperty(b, '_f42', { value: out, enumerable: false, configurable: true });
    return out;
  }
  const MIS_KIND = {
    loop: ['początek pętli', 'GCC: -falign-loops=4 (z -Os działa tylko -falign-labels=4)'],
    entry: ['wejście do funkcji', 'GCC: -falign-functions=4 (z -Os działa tylko __attribute__((aligned(4))))'],
    return: ['powrót z wywołania', 'instrukcja po BL: zmień kolejność kodu albo wstaw funkcję (inline)'],
    jump: ['cel skoku', 'GCC: -falign-jumps=4 / -falign-labels=4'],
  };

  // ------------------------------------------------------------------ eksperymenty „co jeśli”
  /** Ten sam ELF przeliczony z kopią modelu rdzenia po zmianie patch(core). Zwraca benchmark o tym samym id. */
  function rerun(m, patch) {
    const core = JSON.parse(JSON.stringify(m.core));
    patch(core);
    const io = CL.App && CL.App.irqOpts ? CL.App.irqOpts() : null;
    if (io)
      io.sources.forEach((x) => {
        if (x.hz) x.period = Math.max(1, Math.round((core.clockMHz * 1e6) / x.hz));
      });
    const r = CL.Runner.analyze(m.b.bytes, core, io ? { irq: io } : null);
    if (!r.run) throw new Error(r.error || 'emulacja nie powiodła się');
    const bench = r.run.benches.find((x) => x.id === m.bench.id) || r.run.benches[(S() || {}).benchIdx || 0];
    return { bench, core };
  }
  /** Wait-states flash STM32G4 (RM0440 tab. 9, zakres 1, tryb boost) dla zegara w MHz. */
  function g4ws(mhz) {
    return mhz <= 34 ? 0 : mhz <= 68 ? 1 : mhz <= 102 ? 2 : mhz <= 136 ? 3 : 4;
  }
  const SWEEP_G4 = [16, 34, 68, 102, 136, 170];
  /**
   * Zegar i pamięć: ten sam program przy kilku częstotliwościach z wait-states flash jak w STM32G4 (ART włączony,
   * potem wyłączony), oraz z kodem w pamięci bez opóźnień (RAM/CCM). Asynchroniczne: oddaje sterowanie między
   * przebiegami, onStep(i, n) raportuje postęp.
   */
  async function sweep(m, onStep) {
    const pts = [];
    const plan = [];
    for (const f of SWEEP_G4) plan.push({ f, ws: g4ws(f), art: true, model: 'flash' });
    plan.push({ f: 170, ws: 4, art: false, model: 'flash' });
    plan.push({ f: 170, ws: 0, art: true, model: 'ideal' });
    let i = 0;
    for (const p of plan) {
      if (onStep) onStep(i++, plan.length);
      await U.sleep(0);
      try {
        const { bench } = rerun(m, (c) => {
          c.clockMHz = p.f;
          // pamięć STM32G4 (timing.js MEM_G4: odczyt flash 64 bity, ART, jednostka pobierania, matryca magistral)
          const g4 = (CL.Timing && CL.Timing.MEM_G4) || {};
          c.mem = Object.assign({}, c.mem, p.model === 'flash' ? g4 : {}, { model: p.model, ws: p.ws, art: p.art });
        });
        pts.push(
          Object.assign({}, p, { cyc: bench.cycles, us: bench.cycles / p.f, fetch: (bench.reasons || {}).fetch || 0 }),
        );
      } catch (e) {
        pts.push(Object.assign({}, p, { error: String(e.message || e) }));
      }
    }
    return pts;
  }
  /** Ile kosztuje wyrównanie: ten sam program z alignP = 0 (wszystkie cele skoków jak pod adresem 4n). */
  function alignCost(m) {
    if (!(m.core.alignP > 0)) return null;
    const { bench } = rerun(m, (c) => {
      c.alignP = 0;
    });
    return { base: m.bench.cycles, aligned: bench.cycles, gain: m.bench.cycles - bench.cycles };
  }

  const geo = (xs) => Math.exp(xs.reduce((a, x) => a + Math.log(x), 0) / xs.length);
  const cfgSig = (c, skip) =>
    ['core', 'opt', 'lto', 'fpu', 'flags']
      .filter((k) => k !== skip)
      .map((k) => (k === 'flags' ? c.flags || '' : k === 'lto' ? !!c.lto : c[k] || ''))
      .join('|');
  /**
   * Porównania par buildów różniących się jednym elementem: wariantem kodu (ta sama konfiguracja), -flto, soft-float
   * albo poziomem optymalizacji. Zwraca {variants: [{a, b, ratios, geo, min, max, wins}], lto, soft, os} — ratio > 1
   * znaczy, że drugi element pary jest szybszy.
   */
  function pairs(list) {
    list = (list || builds()).filter((m) => time(m) > 0); // pusty pomiar (0 cykli) dałby ×∞
    const out = { variants: [], lto: null, soft: null, os: null };
    const vids = [...new Set(list.map((m) => m.v.id))];
    const byCfg = (vid) => new Map(list.filter((m) => m.v.id === vid).map((m) => [cfgSig(m.c), m]));
    if (vids.length > 1) {
      const base = vids[0],
        bm = byCfg(base);
      for (const vid of vids.slice(1)) {
        const r = [];
        for (const [sg, m] of byCfg(vid)) if (bm.has(sg)) r.push(time(bm.get(sg)) / time(m));
        if (r.length)
          out.variants.push({
            a: base,
            b: vid,
            ratios: r,
            geo: geo(r),
            min: Math.min(...r),
            max: Math.max(...r),
            wins: r.filter((x) => x > 1.005).length,
          });
      }
    }
    const pairOn = (pred, partner, skip) => {
      const r = [];
      for (const m of list.filter(pred)) {
        const o = list.find(
          (x) => x !== m && x.v.id === m.v.id && partner(x, m) && cfgSig(x.c, skip) === cfgSig(m.c, skip),
        );
        if (o) r.push(time(o) / time(m));
      }
      return r.length ? { n: r.length, geo: geo(r), min: Math.min(...r), max: Math.max(...r) } : null;
    };
    out.lto = pairOn(
      (m) => m.c.lto,
      (x) => !x.c.lto,
      'lto',
    );
    out.soft = pairOn(
      (m) => m.c.fpu !== 'soft' && m.core.hasFPU,
      (x) => x.c.fpu === 'soft',
      'fpu',
    );
    out.os = pairOn(
      (m) => m.c.opt === 'O2',
      (x) => x.c.opt === 'Os',
      'opt',
    );
    return out;
  }

  // ------------------------------------------------------------------ wnioski
  let cache = { sig: null, val: null };
  // podsumowanie wyjść (CL.Outputs.summary) zmienia obiekt po zmianie tolerancji, oczekiwanych wartości albo
  // referencji: numer kolejnego obiektu wchodzi do klucza wniosków
  let sumObj = null,
    sumGen = 0;
  /** Klucz pamięci wniosków: przebieg, wybór, cykle, wyjścia (tolerancje, referencja) i modele użytych rdzeni. */
  function sig() {
    const r = S().results;
    if (!r) return '';
    let os = null;
    try {
      os = CL.Outputs && CL.Outputs.summary ? CL.Outputs.summary() : null;
    } catch (e) {
      os = null;
    }
    if (os !== sumObj) {
      sumObj = os;
      sumGen++;
    }
    const h = H();
    const cores = new Map();
    for (const k of r.order) {
      const m = h && h.M(k);
      if (m && m.core && !cores.has(m.core.id)) cores.set(m.core.id, JSON.stringify(m.core));
    }
    return [
      r.stamp,
      S().benchIdx,
      S().sel,
      S().ref,
      sumGen,
      nSugg(),
      r.order.map((k) => {
        const b = r.builds.get(k);
        const x = b && b.run && b.run.benches[S().benchIdx];
        return x ? x.cycles : 'x';
      }),
      [...cores.values()].join(','),
    ].join('|');
  }
  const pl = U.pl;
  // konwersje long long ↔ float/double: FPU (FPv4/FPv5) ich nie ma, zawsze liczy je biblioteka
  const CONV64 = /^__aeabi_(?:u?l2[df]|[df]2u?lz)$|^__float(?:un)?di[sd]f$|^__fix(?:uns)?[sd]fdi$/;
  /** Co zrobić z programową arytmetyką float/double w buildzie m (sf = softFloat(m)). */
  function softAdvice(m, sf) {
    const c = m.c || {},
      core = m.core || {};
    if (!sf.hasFPU) return 'Rdzeń nie ma FPU: rozważ arytmetykę stałoprzecinkową (q15/q31, CMSIS-DSP).';
    if (c.fpu === 'soft')
      return `To konfiguracja soft-float (<code>-mfloat-abi=soft</code>): całą arytmetykę zmiennoprzecinkową liczy biblioteka, choć rdzeń ma FPU${core.hasDP ? ' (także dla double)' : ''}. Porównaj z tą samą konfiguracją z FPU.`;
    if (sf.fns.every((f) => CONV64.test(f.name)))
      return 'To konwersje między liczbami 64-bitowymi (<code>long long</code>, <code>int64_t</code>) a float/double: FPU ich nie wykonuje, zawsze liczy je biblioteka. Unikaj takich konwersji w gorącej pętli.';
    if (sf.double && !core.hasDP)
      return 'FPU tego rdzenia liczy tylko float: stałe bez sufiksu <code>f</code> (0.5 zamiast 0.5f), funkcje <code>sqrt</code>/<code>sin</code> zamiast <code>sqrtf</code>/<code>sinf</code> i zmienne double przenoszą obliczenia do biblioteki. W GCC pomaga też <code>-fsingle-precision-constant</code> (clang tej opcji nie zna).';
    return 'Rdzeń ma FPU, a build woła programowe funkcje zmiennoprzecinkowe: sprawdź opcje <code>-mfloat-abi</code> i <code>-mfpu</code>.';
  }
  function nSugg() {
    const sg = S().suggestions;
    return sg && sg.list ? sg.list.length : Array.isArray(sg) ? sg.length : 0;
  }

  /**
   * Lista wniosków dla wszystkich buildów, od najważniejszych. Każdy: {level: 2 błąd | 1 ostrzeżenie | 0 informacja |
   * -1 dobra wiadomość, title, text (HTML), tab (zakładka ze szczegółami), key (build), id}.
   */
  function findings() {
    const sg = sig();
    if (cache.sig === sg && cache.val) return cache.val;
    const out = [];
    const r = S().results;
    if (!r) return out;
    const list = builds();
    const h = H();
    const lab = (k) => {
      const m = h && h.M(k);
      return m ? m.label : k;
    };
    const fail = failed();
    if (fail.length) {
      const nc = fail.filter((b) => !b.ok).length,
        ne = fail.length - nc;
      // pierwszy komunikat kompilatora wprost we wniosku (pełne logi: panel błędów w zakładce Kod)
      const fc = fail.find((b) => !b.ok);
      const line = fc && h && h.errExcerpt ? h.errExcerpt(fc, 1) : '';
      const nh = fail.filter(noHandler);
      if (!nc && nh.length === ne)
        // konfiguracja przerwań, nie błąd programu: źródło wskazuje procedurę, której nie ma w kodzie
        out.push({
          id: 'fail',
          level: 2,
          title: `Przerwanie bez procedury obsługi (${pl(ne, 'build', 'buildy', 'buildów')})`,
          text: `Źródło przerwań z zakładki Przerwania wskazuje procedurę, której nie ma w kodzie, więc przerwanie trafiło do Default_Handler i program się zatrzymał (np. ${U.esc(lab(nh[0].key))}: ${U.esc(nh[0].error)}). Dodaj tę procedurę w kodzie albo wybierz w zakładce Przerwania procedurę, która jest w kodzie.`,
          tab: 'przerwania',
        });
      else
        out.push({
          id: 'fail',
          level: 2,
          title: !ne
            ? pl(nc, 'build się nie skompilował', 'buildy się nie skompilowały', 'buildów się nie skompilowało')
            : !nc
              ? pl(
                  ne,
                  'build przerwał pracę w emulatorze',
                  'buildy przerwały pracę w emulatorze',
                  'buildów przerwało pracę w emulatorze',
                )
              : pl(fail.length, 'build się nie udał', 'buildy się nie udały', 'buildów się nie udało'),
          text: !ne
            ? `Błąd kompilacji albo linkowania${line ? ` (${U.esc(lab(fc.key))}): <code>${U.esc(line)}</code>` : ''}. Wszystkie komunikaty są w zakładce Kod, na górze prawej kolumny.`
            : !nc && fail.every((b) => b.unreadable)
              ? `Kod się skompilował, ale pliku ELF nie da się odczytać (np. ${U.esc(lab(fail[0].key))}: ${U.esc(fail[0].error)}). Skompiluj jeszcze raz.`
              : !nc
                ? `Kod się skompilował, ale program zakończył się błędem w emulatorze${fail[0].error ? ` (np. ${U.esc(lab(fail[0].key))}: ${U.esc(fail[0].error)})` : ''}. Szczegóły w zakładce Porównanie.`
                : `Błąd kompilacji: ${nc}, błąd w emulatorze: ${ne}. Szczegóły i logi w zakładce Porównanie.`,
          tab: !ne ? 'kod' : 'porownanie',
        });
    }
    // przerwania: przeciążenie to wynik eksperymentu (ostrzeżenie), a takie buildy nie mają pomiaru benchmarku
    const ovf = CL.App && CL.App.irqOverload;
    const ov = ovf ? r.order.filter((k) => ovf(r.builds.get(k))) : [];
    if (ov.length)
      out.push({
        id: 'irq',
        level: 1,
        title: 'Przerwania przeciążają procesor',
        text: `${ov.length > 1 ? `${pl(ov.length, 'build', 'buildy', 'buildów')}, np. ` : ''}${U.esc(lab(ov[0]))}: ${U.esc(CL.App.irqOverloadText ? CL.App.irqOverloadText(r.builds.get(ov[0])) : '')}. Program główny nie dostaje czasu procesora, więc ${ov.length > 1 ? 'te buildy nie mają' : 'ten build nie ma'} pomiaru benchmarku.`,
        tab: 'przerwania',
        key: ov[0],
      });
    // wykonane bez błędu, ale bez pomiaru: brak okna benchmarku albo okno z 0 cykli
    const um = unmeasured();
    if (um.noWin.length) {
      const all = um.noWin.length === um.ran.length;
      const names = benchNames();
      const nm = names[S().benchIdx];
      out.push({
        id: 'nobench',
        level: 1,
        title: all
          ? 'Buildy działają, ale nie ma pomiaru benchmarku'
          : `Brak pomiaru benchmarku w ${pl(um.noWin.length, 'buildzie', 'buildach', 'buildach')}`,
        text: `${all ? '' : `${um.noWin.slice(0, 3).map(lab).map(U.esc).join(', ')}${um.noWin.length > 3 ? ' i inne' : ''}. `}Program skompilował się i wykonał bez błędu, ale nie przeszedł przez okno pomiaru${names.length > 1 && nm ? ` benchmarku „${U.esc(nm)}” (wybierz inny na liście „Benchmark”)` : ''}: w ręcznym harnessie brakuje pary <code>CL_BENCH_BEGIN</code>/<code>CL_BENCH_END</code> albo program kończy pracę przed nią. Wyjścia i testy tych buildów są w zakładkach Wyjścia i Testy.`,
        tab: 'wyjscia',
      });
    }
    if (um.empty.length)
      out.push({
        id: 'empty',
        level: 1,
        title: `Pusty pomiar: 0 cykli w ${pl(um.empty.length, 'buildzie', 'buildach', 'buildach')}`,
        text: `${um.empty.slice(0, 3).map(lab).map(U.esc).join(', ')}${um.empty.length > 3 ? ' i inne' : ''}: w oknie benchmarku nie wykonała się żadna instrukcja, więc ${um.empty.length > 1 ? 'te buildy nie biorą' : 'ten build nie bierze'} udziału w rankingu ani w porównaniach. Zwykle kompilator wyliczył wynik albo usunął wywołanie (np. <code>-flto</code> ze stałymi argumentami, wynik, którego nic nie czyta). Zaznacz „Ukryj wartości argumentów przed kompilatorem” (Kod → Co mierzymy → Zaawansowane) albo obserwuj wynik funkcji.`,
        tab: 'porownanie',
        key: um.empty[0],
      });
    if (!list.length) {
      cache = { sig: sg, val: out };
      return out;
    }
    // testy
    const tBad = list.filter((m) => m.tTot && m.tPass < m.tTot);
    if (tBad.length)
      out.push({
        id: 'tests',
        level: 2,
        title: `Testy nie przechodzą w ${pl(tBad.length, 'buildzie', 'buildach', 'buildach')}`,
        text: `Np. ${U.esc(tBad[0].label)}: przechodzi ${tBad[0].tPass} z ${tBad[0].tTot} ${U.plw(tBad[0].tTot, 'testu', 'testów', 'testów')}. Wynik szybszego buildu nic nie znaczy, jeśli liczy źle.`,
        tab: 'testy',
        key: tBad[0].key,
      });
    // buildy, które liczą źle (testy albo wyjścia inne niż w referencji): ich czas nic nie znaczy
    const wrong = new Map(tBad.map((m) => [m.key, `testy nie przechodzą (${m.tPass} z ${m.tTot})`]));
    // wyjścia
    try {
      const c = CL.Outputs.summary();
      if (c) {
        for (const [k, x] of c.cells)
          if (k !== c.ref && CL.Outputs.OC[x.cls].level === 2 && !wrong.has(k))
            wrong.set(k, 'wyjścia różnią się od referencji');
        const ho = CL.Outputs.headline(c, CL.Outputs.okKeys ? CL.Outputs.okKeys().length : list.length);
        if (ho.level)
          out.push({
            id: 'outputs',
            level: ho.level,
            title: ho.title || 'Wyjścia buildów się różnią',
            text: U.esc(ho.text),
            tab: 'wyjscia',
          });
      }
    } catch (e) {
      /* bez porównania wyjść */
    }
    // ranking
    const rk = ranking(list);
    if (list.length > 1) {
      const f = rk.fastest,
        s = rk.slowest;
      const x = time(s) / time(f);
      // odniesienie: build bazowy (jak w Porównaniu); najwolniejszy (-O0, M0, soft-float) dawałby setki razy
      const b = list.find((m) => m.key === S().base) || list[0];
      const xb = time(b) / time(f);
      const at = `${pl(f.cyc, 'cykl', 'cykle', 'cykli')} = ${U.fmtUs(f.cyc, f.mhz)} przy ${f.mhz} MHz`;
      const sm =
        (rk.smallest && rk.smallest !== f
          ? ` Najmniejszy: ${U.esc(rk.smallest.label)}, ${U.fmtB(rk.smallest.flash)} flash.`
          : '') +
        (wrong.has(f.key) ? ` Uwaga: w najszybszym buildzie ${wrong.get(f.key)}, więc jego czas nic nie znaczy.` : '') +
        (rk.smallest && rk.smallest !== f && wrong.has(rk.smallest.key)
          ? ` Uwaga: w najmniejszym buildzie ${wrong.get(rk.smallest.key)}, więc jego rozmiar nic nie znaczy.`
          : '');
      // różnica do 5 % to remis: nie ma „najszybszego” (przy równym czasie ranking bierze mniejszy flash)
      out.push(
        x > 1.05
          ? {
              id: 'best',
              level: -1,
              title: `Najszybszy: ${f.label}`,
              text:
                f.key === b.key
                  ? `${at}; to build bazowy. Najwolniejszy (${U.esc(s.label)}) potrzebuje ${fmtX(x)}× więcej czasu.${sm}`
                  : `${at}, ${xb > 1.005 ? `${fmtX(xb)}× szybciej niż bazowy ${U.esc(b.label)}` : `tyle samo co bazowy ${U.esc(b.label)}`}. Najwolniejszy: ${U.esc(s.label)}, ${fmtX(x)}× dłużej.${sm}`,
              tab: 'porownanie',
              key: f.key,
            }
          : {
              id: 'best',
              level: -1,
              title: 'Wszystkie buildy mają prawie ten sam czas',
              text: `Najszybszy ${U.esc(f.label)}: ${at}; najwolniejszy (${U.esc(s.label)}) ${x > 1.0005 ? `dłużej tylko o ${U.fmt(100 * (x - 1), 1)} %` : 'tyle samo'}.${sm}`,
              tab: 'porownanie',
              key: f.key,
            },
      );
    }
    // warianty i konfiguracje
    if (list.length > 1) {
      // build, w którym testy nie przechodzą, liczy coś innego (np. -flto usunął kod), więc jego czas nie mówi nic
      // o wariancie ani o opcji; gdy testy nie przechodzą nigdzie albo zostaje jeden build, pary biorą wszystkie
      const okT = list.filter((m) => !tBad.includes(m));
      const pList = tBad.length && okT.length > 1 ? okT : list;
      const skipped = list.length - pList.length;
      const skipTxt = skipped
        ? ` Bez ${pl(skipped, 'buildu', 'buildów', 'buildów')}, w ${skipped > 1 ? 'których' : 'którym'} testy nie przechodzą.`
        : '';
      const pr = pairs(pList);
      for (const v of pr.variants) {
        const faster = v.geo >= 1;
        const g = faster ? v.geo : 1 / v.geo;
        if (Math.abs(v.geo - 1) < 0.01) continue;
        // zakres w tym samym kierunku co tytuł: dla wolniejszego wariantu czas B / czas A (1,2×–33×), nie 0,03×–0,8×
        const [slow, fast] = faster ? [v.a, v.b] : [v.b, v.a];
        const [lo, hi] = faster ? [v.min, v.max] : [1 / v.max, 1 / v.min];
        out.push({
          id: 'var-' + v.b,
          level: -1,
          title: `Wariant ${v.b} ${faster ? 'szybszy' : 'wolniejszy'} od ${v.a}: średnio ${fmtX(g)}×`,
          text: `Ta sama konfiguracja, inny kod: ${v.wins} z ${v.ratios.length} ${U.plw(v.ratios.length, 'pary', 'par', 'par')} na korzyść ${v.b}. Czas ${slow} / czas ${fast} w parach od ${fmtX(lo)}× do ${fmtX(hi)}×, średnia geometryczna ${fmtX(g)}×.${skipTxt}`,
          tab: 'porownanie',
        });
      }
      const cf = [];
      if (pr.lto && Math.abs(pr.lto.geo - 1) >= 0.01)
        cf.push(
          `<code>-flto</code> ${pr.lto.geo > 1 ? 'przyspiesza' : 'spowalnia'} średnio ${fmtX(pr.lto.geo > 1 ? pr.lto.geo : 1 / pr.lto.geo)}× (${pl(pr.lto.n, 'para', 'pary', 'par')})`,
        );
      if (pr.os && Math.abs(pr.os.geo - 1) >= 0.01)
        cf.push(
          `<code>-O2</code> zamiast <code>-Os</code>: ${pr.os.geo > 1 ? fmtX(pr.os.geo) + '× szybciej' : fmtX(1 / pr.os.geo) + '× wolniej'}`,
        );
      if (pr.soft) {
        const g = pr.soft.geo;
        cf.push(
          Math.abs(g - 1) < 0.01
            ? `FPU zamiast soft-float: bez różnicy (${pl(pr.soft.n, 'para', 'pary', 'par')}; mierzony kod nie liczy na liczbach zmiennoprzecinkowych)`
            : `FPU zamiast soft-float: ${g > 1 ? fmtX(g) + '× szybciej' : fmtX(1 / g) + '× wolniej'}`,
        );
      }
      if (cf.length)
        out.push({
          id: 'cfg',
          level: 0,
          title: 'Co dają opcje kompilatora',
          text: cf.join('; ') + '. Pary buildów różniące się tylko tą opcją.' + skipTxt,
          tab: 'porownanie',
        });
      // mniejszy o co najmniej 1 % flash: mniejsze różnice to szum (harness i biblioteki są wspólne)
      const gain =
        rk.smallest && rk.smallest !== rk.fastest ? (rk.fastest.flash - rk.smallest.flash) / rk.fastest.flash : 0;
      if (gain >= 0.01) {
        const dx = time(rk.smallest) / time(rk.fastest);
        const a = U.fmtB(rk.smallest.flash),
          b = U.fmtB(rk.fastest.flash);
        const [sa, sb] = a === b ? [U.fmt(rk.smallest.flash) + ' B', U.fmt(rk.fastest.flash) + ' B'] : [a, b];
        out.push({
          id: 'size',
          level: 0,
          title:
            dx > 1.005
              ? `Najmniejszy build jest ${fmtX(dx)}× wolniejszy od najszybszego`
              : 'Najmniejszy build jest prawie tak szybki jak najszybszy',
          text: `${U.esc(rk.smallest.label)}: ${sa} flash zamiast ${sb} (−${U.fmt(100 * gain, gain < 0.1 ? 1 : 0)} %).${wrong.has(rk.smallest.key) ? ` Uwaga: w tym buildzie ${wrong.get(rk.smallest.key)}, więc jego rozmiar nic nie znaczy (kod, który liczy źle, bywa mniejszy, bo kompilator usunął jego część).` : ''} Kompromis wskazują buildy z frontu Pareto w rankingu.`,
          tab: 'porownanie',
        });
      }
    }
    // analiza wybranego (albo najszybszego) buildu
    const sel = list.find((m) => m.key === S().sel) || rk.fastest;
    const sf = softFloat(sel);
    if (sf && sf.pct >= 3)
      out.push({
        id: 'softfp',
        level: sf.pct >= 15 ? 1 : 0,
        title: `${U.fmt(sf.pct, 0)} % czasu w programowej arytmetyce ${sf.doubleOnly ? 'double' : 'zmiennoprzecinkowej'}`,
        text: `${U.esc(sel.label)}: ${sf.fns
          .slice(0, 4)
          .map((f) => `<code>${U.esc(f.name)}</code>`)
          .join(', ')}. ${softAdvice(sel, sf)}`,
        tab: 'analiza',
        key: sel.key,
      });
    const bn = bottlenecks(sel.bench, sel.core);
    if (bn && bn.list.length) {
      const top = bn.list[0];
      if (top.pct >= 12)
        out.push({
          id: 'stall',
          level: top.pct >= 25 ? 1 : 0,
          title: `${U.fmt(top.pct, 0)} % cykli to przestoje: ${top.label}`,
          text: `${U.esc(sel.label)}. ${top.advice}`,
          tab: 'analiza',
          key: sel.key,
        });
    }
    const mis = misaligned(sel);
    if (mis.length) {
      const cost = mis.reduce((a, l) => a + l.cost, 0);
      const pct = (100 * cost) / (sel.bench.cycles || 1);
      const nl = mis.filter((x) => x.kind === 'loop').length;
      if (pct >= 0.5)
        out.push({
          id: 'align',
          level: pct >= 3 ? 1 : 0,
          title: `${U.fmt(pct, 1)} % cykli kosztują skoki do niewyrównanych instrukcji`,
          text: `${U.esc(sel.label)}: ${pl(mis.length, 'cel skoku', 'cele skoków', 'celów skoków')} to 32-bitowa instrukcja pod adresem 4n+2${nl ? ` (w tym ${pl(nl, 'początek pętli', 'początki pętli', 'początków pętli')})` : ''}; każdy skok tam trwa o cykl dłużej (zmierzone na M4), razem ${pl(cost, 'cykl', 'cykle', 'cykli')}. ${nl ? (/^O[sz]$/.test((sel.c && sel.c.opt) || '') ? 'GCC z -Os pomija <code>-falign-loops</code>, działa <code>-falign-labels=4</code>.' : 'GCC: <code>-falign-loops=4</code>.') : ''}`,
          tab: 'analiza',
          key: sel.key,
        });
    }
    const f4 = fetch42(sel);
    if (f4 && f4.hiPct >= 1)
      out.push({
        id: 'f42',
        level: 0,
        title: `Model może zaniżać czas o 0–${U.fmt(f4.hiPct, 1)} %`,
        text: `${U.esc(sel.label)}: ${pl(f4.n42, 'wykonanie', 'wykonania', 'wykonań')} 32-bitowych odczytów, zapisów i VMUL/VADD pod adresem 4n+2${f4.fns.length ? ` (najwięcej w <code>${U.esc(f4.fns[0].fn)}</code>)` : ''}. Na NUCLEO-G474RE takie instrukcje trwały zwykle do 0,3 cyklu dłużej niż pod 4n; model tego nie liczy. Analiza pokazuje pętle, które warto przesunąć o 2 bajty.`,
        tab: 'analiza',
        key: sel.key,
      });
    const vr = variability(sel.bench);
    if (vr.kind === 'samples' && vr.spread >= 10)
      out.push({
        id: 'var',
        level: 0,
        // przy zakresie liczebnik odmienia się jak ostatnia liczba: 100…122 cykle, 100…125 cykli
        title: `Czas zależy od danych: ${U.fmt(vr.min)}…${U.fmt(vr.max)} ${U.plw(vr.max, 'cykl', 'cykle', 'cykli')}`,
        text: `${U.esc(sel.label)}: rozrzut ${U.fmt(vr.spread, 0)} % między zestawami danych. Do budżetu czasu bierz maksimum, nie medianę.`,
        tab: 'analiza',
        key: sel.key,
      });
    if (vr.kind === 'repeat' && vr.coldPct >= 15)
      out.push({
        id: 'cold',
        level: 0,
        title: `Pierwsze wywołanie o ${U.fmt(vr.coldPct, 0)} % wolniejsze`,
        text: `${U.esc(sel.label)}: zimny potok i cache (${U.fmt(vr.cold)} zamiast ${U.fmt(vr.warm)} cykli). Liczy się, gdy funkcja jest wołana rzadko, np. z przerwania.`,
        tab: 'analiza',
        key: sel.key,
      });
    // pewność modelu
    const coresUsed = [...new Set(list.map((m) => m.core.id))];
    const unv = coresUsed.filter((c) => c !== 'm4');
    if (unv.length) {
      const nm = (ids) => ids.map((c) => (CL.Timing.CORES[c] || { short: c }).short).join(', ');
      // źródło liczb wg CONFIDENCE (M33 przejmuje pomiary z M4, pozostałe z dokumentacji)
      const like4 = unv.filter((c) => (CONFIDENCE[c] || {}).level === 'jak M4');
      const docs = unv.filter((c) => !like4.includes(c));
      const parts = [];
      if (like4.length)
        parts.push(`${nm(like4)}: parametry zmierzone na M4, bo Arm nie publikuje czasów instrukcji tego rdzenia`);
      if (docs.length)
        parts.push(
          `${nm(docs)}: parametry z dokumentacji Arm${docs.includes('m7') ? ' (M7: z niezależnych pomiarów na STM32H730)' : ''}`,
        );
      out.push({
        id: 'conf',
        level: 0,
        title:
          unv.length > 1
            ? `Modele ${nm(unv)} nie były sprawdzane na płytce`
            : `Model ${nm(unv)} nie był sprawdzany na płytce`,
        text: `${parts.join('; ')}. Model M4 sprawdzono na NUCLEO-G474RE (zakładka Analiza, panel „Pewność modelu”).`,
        tab: 'analiza',
      });
    }
    // sugestie z kodu
    const nS = nSugg();
    if (nS)
      out.push({
        id: 'sugg',
        level: 0,
        title: `${pl(nS, 'sugestia', 'sugestie', 'sugestii')} zmian w kodzie`,
        text: 'Analiza źródła i deasemblacji podpowiada konkretne zmiany z szacowanym zyskiem.',
        tab: 'sugestie',
      });
    const RANK = { 2: 0, 1: 1, '-1': 2, 0: 3 }; // błędy, ostrzeżenia, wyniki, wskazówki
    out.sort((a, b) => RANK[a.level] - RANK[b.level]);
    cache = { sig: sg, val: out };
    return out;
  }
  /** Liczba błędów i ostrzeżeń (znaczek przy Przeglądzie). */
  function warnCount() {
    try {
      return findings().filter((f) => f.level >= 1).length;
    } catch (e) {
      return 0;
    }
  }

  CL.Insights = {
    fmtX,
    builds,
    failed,
    benchNames,
    unmeasured,
    whyEmpty,
    ranking,
    pairs,
    bottlenecks,
    adviceFor,
    sweepFor,
    mix,
    hot,
    softFloat,
    variability,
    loops,
    misaligned,
    fetch42,
    count42,
    MIS_KIND,
    fnAt,
    rerun,
    sweep,
    alignCost,
    g4ws,
    findings,
    warnCount,
    confidence,
    provenanceCount,
    time,
    MIX,
    ADVICE,
    SOFTFP,
    isDouble,
    catInfo,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
