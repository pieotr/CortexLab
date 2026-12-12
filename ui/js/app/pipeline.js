/* CortexLab — widok potoku: diagram F/D/E (jak analizator stanów logicznych), analiza śladu (pętle, wywołania,
   najdroższe miejsca, zwijanie powtarzających się iteracji) i deasemblacja z mapą cykli */
(function (CL) {
  'use strict';
  const U = CL.U,
    T = CL.Thumb,
    ELF = CL.ELF;
  /** Grupy przyczyn przestojów na wykresach słupkowych: rodzeństwo (np. skok i błędna predykcja) to jeden odcinek,
   *  w tabelach przyczyny zostają osobno. Kolejność odcinków jest stała, a kolory dobrane walidatorem palety
   *  (OKLab, widzenie normalne i protan/deutan) tak, żeby często sąsiadujące grupy dało się odróżnić w obu motywach.
   *  „Wykonanie bez przestojów” rysujemy zawsze kolorem var(--line2) (EXEC_COL). */
  const STALL_GROUPS = [
    { id: 'load', label: 'dane z pamięci', color: 'var(--s1)', keys: ['load'] },
    { id: 'alu', label: 'zależność od ALU', color: 'var(--s3)', keys: ['alu', 'agu', 'flags', 'vpr'] },
    { id: 'muldiv', label: 'mnożenie i dzielenie', color: 'var(--s8)', keys: ['mul', 'div'] },
    { id: 'fpu', label: 'FPU i Helium', color: 'var(--s4)', keys: ['fpu', 'fpu-busy', 'vec', 'vpipe'] },
    { id: 'branch', label: 'skoki', color: 'var(--s7)', keys: ['branch', 'mispredict'] },
    { id: 'fetch', label: 'pobieranie z flash i cache', color: 'var(--s6)', keys: ['fetch', 'dfetch'] },
    { id: 'pair', label: 'brak pary (dual-issue)', color: 'var(--s5)', keys: ['pair'] },
    { id: 'irq', label: 'przerwania', color: 'var(--s2)', keys: ['irq'] },
  ];
  const EXEC_COL = 'var(--line2)';
  const GROUP_OF = {};
  const REASON_COL = {};
  for (const g of STALL_GROUPS)
    for (const k of g.keys) {
      GROUP_OF[k] = g;
      REASON_COL[k] = g.color;
    }
  /** Przestoje pomiaru w grupach (stała kolejność, tylko niezerowe): [{id, label, color, cyc, parts:[[klucz, cykle]]}].
   *  Nieznana przyczyna trafia do ostatniej grupy „inne”. */
  function stallGroups(reasons) {
    const acc = new Map();
    for (const [k, v] of Object.entries(reasons || {})) {
      if (!(v > 0)) continue;
      const g = GROUP_OF[k] || { id: 'other', label: 'inne', color: 'var(--muted)' };
      const a = acc.get(g.id) || { id: g.id, label: g.label, color: g.color, cyc: 0, parts: [] };
      a.cyc += v;
      a.parts.push([k, v]);
      acc.set(g.id, a);
    }
    return STALL_GROUPS.map((g) => acc.get(g.id))
      .concat(acc.get('other') || [])
      .filter(Boolean);
  }
  const REASON_PL = {
    load: 'dane z pamięci',
    agu: 'adres z poprzedniej instr.',
    fpu: 'latencja FPU',
    'fpu-busy': 'FPU zajęte',
    mul: 'mnożenie',
    div: 'dzielenie',
    flags: 'flagi',
    branch: 'skok: opróżnienie potoku',
    fetch: 'pobieranie (flash/cache)',
    dfetch: 'dane (flash/cache)',
    alu: 'wynik ALU',
    mispredict: 'błędna predykcja skoku',
    irq: 'przerwanie (wejście/wyjście)',
    pair: 'brak pary (dual-issue)',
    vpipe: 'potok Helium zajęty',
    vec: 'wynik wektora lub FPU',
    vpr: 'predykat VPR',
  };
  // flagi wierszy śladu (jak CL.Machine.TF)
  const F_PAIR = 1,
    F_H = 2,
    F_EXC = 4,
    F_IRQ = 8;
  /** Pętle z co najmniej FOLD_MIN iteracjami są zwijane; widać pierwsze KEEP_FIRST i ostatnie KEEP_LAST iteracji. */
  const FOLD_MIN = 5,
    KEEP_FIRST = 2,
    KEEP_LAST = 1;

  function insLabel(ins) {
    return T.insText(ins);
  }
  const baseFile = (p) =>
    String(p || '')
      .split(/[\\/]/)
      .pop();

  // =================================================================== ślad w tablicach
  /** Ślad w postaci CL.Machine.TraceBuf. Ślad-tablica obiektów (lekcje, zakładka ELF) jest przepisywany;
   *  koszt wiersza bez pola c = przestój + wykonanie + skok (przybliżenie). */
  function asBuf(trace) {
    if (!trace) return null;
    if (!Array.isArray(trace)) return trace;
    if (trace._buf) return trace._buf;
    const B = new CL.Machine.TraceBuf(Math.max(1, trace.length));
    for (const e of trace) {
      B.add(e, e.d || 0, false);
      const i = B.n - 1;
      if (e.h) B.fl[i] |= F_H;
      B.c[i] = e.c != null ? e.c : e.exc ? e.ex : e.st + Math.max(e.ex, 0) + e.bp;
    }
    B.complete = true;
    Object.defineProperty(trace, '_buf', { value: B, enumerable: false });
    return B;
  }
  const isMain = (B, i) => !(B.fl[i] & (F_EXC | F_IRQ));

  /**
   * Pętle w śladzie. Skok wstecz (cel ≤ adres, nie BL) wykonany do następnego wiersza tego samego poziomu wywołań
   * kończy iterację. Pętla trwa, dopóki wykonanie na jej poziomie zostaje w zakresie adresów [cel, skok]; wyjście
   * z zakresu (także po niewykonanym skoku) kończy ostatnią iterację. Zwraca przebiegi pętli z co najmniej
   * 2 iteracjami: [{src, dst, depth, start, ends: [ostatni wiersz każdej iteracji], complete}] posortowane po start.
   */
  function loopRuns(B) {
    const n = B.n,
      a = B.a,
      d = B.d,
      fl = B.fl;
    const open = []; // otwarte przebiegi (wewnętrzne na końcu)
    const runs = [];
    let prev = -1;
    const close = (R, last) => {
      if (last > R.ends[R.ends.length - 1]) R.ends.push(last);
      R.complete = true;
      runs.push(R);
    };
    const findStart = (j, dst, src, depth) => {
      let start = j;
      for (let k = j; k >= 0; k--) {
        if (fl[k] & (F_EXC | F_IRQ)) continue;
        if (d[k] > depth) continue;
        if (d[k] < depth || a[k] < dst || a[k] > src) break;
        start = k;
      }
      return start;
    };
    for (let i = 0; i < n; i++) {
      if (fl[i] & (F_EXC | F_IRQ)) continue;
      const ai = a[i],
        di = d[i];
      // wyjście z otwartych pętli
      for (let k = open.length - 1; k >= 0; k--) {
        const R = open[k];
        if (di > R.depth) continue;
        if (di < R.depth || ai < R.dst || ai > R.src) {
          close(R, prev);
          open.splice(k, 1);
        }
      }
      if (prev >= 0 && d[prev] === di) {
        const pa = a[prev],
          ins = B.ins.get(pa);
        if (ins && ins.target >= 0 && ins.target <= pa && ins.br !== 'bl' && ai === ins.target) {
          let R = null;
          for (let k = open.length - 1; k >= 0; k--)
            if (open[k].src === pa && open[k].depth === di) {
              R = open[k];
              break;
            }
          if (!R) {
            R = { src: pa, dst: ins.target, depth: di, start: findStart(prev, ins.target, pa, di), ends: [] };
            open.push(R);
          }
          R.ends.push(prev);
        }
      }
      prev = i;
    }
    for (const R of open) {
      R.complete = false;
      runs.push(R);
    }
    return runs.filter((R) => R.ends.length >= 2).sort((x, y) => x.start - y.start || y.ends.length - x.ends.length);
  }
  const iterLo = (R, k) => (k === 0 ? R.start : R.ends[k - 1] + 1);
  /** Przestoje według przyczyny w wierszach [lo, hi]. */
  function whyOf(B, lo, hi) {
    const why = {};
    for (let i = lo; i <= hi; i++) {
      const st = B.st[i] + B.bp[i];
      if (st > 0) {
        const k = B.bp[i] > 0 && !B.st[i] ? 'branch' : B.whyNames[B.why[i]] || 'alu';
        why[k] = (why[k] || 0) + st;
      }
    }
    return Object.entries(why).sort((x, y) => y[1] - x[1]);
  }

  /**
   * Analiza śladu: sumy prefiksowe (cykle, instrukcje, przestoje), pętle, wywołania, zwinięcia i najdroższe miejsce.
   * Zwinięcie pętli obejmuje środkowe iteracje pętli z co najmniej FOLD_MIN iteracjami:
   * {lo, hi, run, k0, k1 (numery iteracji od 0), n, insMin, insMax, cycMin, cycMax, cycSum, insSum, stall, why}.
   * opt.foldCall(adres wejścia) → true: wywołanie tej funkcji też jest zwijane ({lo, hi, call, …}).
   */
  function analyze(trace, opt) {
    opt = opt || {};
    const B = asBuf(trace);
    const n = B ? B.n : 0;
    const out = { B, n, runs: [], folds: [], calls: [], callInfo: [], hot: null };
    if (!n) return out;
    const cyc = new Float64Array(n + 1),
      ins = new Int32Array(n + 1),
      stl = new Float64Array(n + 1);
    const perAddr = new Map();
    const d = B.d;
    const open = []; // otwarte wywołania
    let prevMain = -1;
    for (let i = 0; i < n; i++) {
      const main = isMain(B, i);
      cyc[i + 1] = cyc[i] + B.c[i];
      ins[i + 1] = ins[i] + (B.fl[i] & F_EXC ? 0 : 1);
      const st = B.st[i] + B.bp[i];
      stl[i + 1] = stl[i] + st;
      if (!main) continue;
      if (st > 0) {
        const a = B.a[i];
        const x = perAddr.get(a);
        if (x) {
          x.sum += st;
          x.k++;
          if (st > x.max) {
            x.max = st;
            x.i = i;
          }
        } else perAddr.set(a, { sum: st, max: st, i, k: 1 });
      }
      // wywołanie: BL/BLX, po którym program jest poziom głębiej; koniec = ostatni wiersz przed powrotem
      while (open.length && d[i] <= open[open.length - 1].depth) open.pop().end = prevMain;
      if (prevMain >= 0 && d[i] > d[prevMain]) {
        const w = B.ins.get(B.a[prevMain]);
        if (w && (w.br === 'bl' || w.br === 'blxr')) {
          const c = { i: prevMain, j: i, depth: d[prevMain], addr: B.a[i], end: -1 };
          out.calls.push(prevMain);
          out.callInfo.push(c);
          open.push(c);
        }
      }
      prevMain = i;
    }
    for (const c of open) c.end = n - 1;
    out.cyc = cyc;
    out.ins = ins;
    out.stl = stl;
    let best = null;
    for (const [a, x] of perAddr) if (!best || x.sum > best.sum) best = Object.assign({ a }, x);
    out.hot = best;
    // zwinięte wywołania (np. funkcje biblioteczne: programowy float, memset)
    if (opt.foldCall) {
      const memo = new Map();
      for (const c of out.callInfo) {
        let ok = memo.get(c.addr);
        if (ok === undefined) memo.set(c.addr, (ok = !!opt.foldCall(c.addr)));
        if (!ok || c.end < c.j + 2) continue;
        out.folds.push({
          lo: c.j,
          hi: c.end,
          call: c,
          n: 1,
          insSum: ins[c.end + 1] - ins[c.j],
          cycSum: cyc[c.end + 1] - cyc[c.j],
          stall: stl[c.end + 1] - stl[c.j],
          why: whyOf(B, c.j, c.end),
        });
      }
    }
    out.runs = loopRuns(B);
    for (const R of out.runs) {
      const K = R.ends.length;
      if (K < FOLD_MIN) continue;
      const k0 = KEEP_FIRST,
        k1 = K - KEEP_LAST - 1;
      const f = { lo: iterLo(R, k0), hi: R.ends[k1], run: R, k0, k1, n: k1 - k0 + 1 };
      let insMin = Infinity,
        insMax = 0,
        cMin = Infinity,
        cMax = 0;
      for (let k = k0; k <= k1; k++) {
        const lo = iterLo(R, k),
          hi = R.ends[k] + 1;
        const ni = ins[hi] - ins[lo],
          cc = cyc[hi] - cyc[lo];
        if (ni < insMin) insMin = ni;
        if (ni > insMax) insMax = ni;
        if (cc < cMin) cMin = cc;
        if (cc > cMax) cMax = cc;
      }
      Object.assign(f, {
        insMin,
        insMax,
        cycMin: cMin,
        cycMax: cMax,
        cycSum: cyc[f.hi + 1] - cyc[f.lo],
        insSum: ins[f.hi + 1] - ins[f.lo],
        stall: stl[f.hi + 1] - stl[f.lo],
        // przyczyny z pierwszej zwiniętej iteracji (iteracje są zwykle takie same)
        why: whyOf(B, f.lo, R.ends[k0]),
      });
      out.folds.push(f);
    }
    out.folds.sort((x, y) => x.lo - y.lo || y.hi - x.hi);
    out.folds.forEach((f, i) => (f.id = i));
    return out;
  }

  /**
   * Wiersze do wyświetlenia: kind 0 = wiersz śladu (val = indeks), 1 = zwinięty fragment (val = id zwinięcia),
   * 2 = nagłówek rozwiniętego fragmentu (val = id). expanded: Set id zwinięć rozwiniętych przez użytkownika.
   * Bez zwijania: kind = null, pozycja = indeks śladu.
   */
  function layout(an, fold, expanded) {
    const n = an.n;
    if (!fold || !an.folds.length) return { n, kind: null, val: null, key: null, at: (p) => p, folds: an.folds };
    const cap = n + an.folds.length * 2;
    const kind = new Uint8Array(cap),
      val = new Int32Array(cap),
      key = new Int32Array(cap); // indeks śladu, od którego zaczyna się pozycja
    let m = 0,
      p = 0;
    const F = an.folds;
    for (let i = 0; i < n; ) {
      while (p < F.length && F[p].lo < i) p++;
      if (p < F.length && F[p].lo === i) {
        const f = F[p];
        if (expanded && expanded.has(f.id)) {
          kind[m] = 2;
          val[m] = f.id;
          key[m++] = i;
          p++;
          continue;
        }
        kind[m] = 1;
        val[m] = f.id;
        key[m++] = i;
        i = f.hi + 1;
        continue;
      }
      kind[m] = 0;
      val[m] = i;
      key[m++] = i;
      i++;
    }
    const K = key.subarray(0, m);
    return { n: m, kind: kind.subarray(0, m), val: val.subarray(0, m), key: K, folds: F, at: (q) => K[q] };
  }
  /** Pozycja wiersza śladu i na liście wyświetlanej; hidden = id zwinięcia, które go ukrywa (albo -1). */
  function posOf(L, i) {
    if (!L.kind) return { pos: i, hidden: -1 };
    let lo = 0,
      hi = L.n - 1,
      best = 0;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (L.key[m] <= i) {
        best = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    if (L.kind[best] === 1) {
      const f = L.folds[L.val[best]];
      if (i >= f.lo && i <= f.hi) return { pos: best, hidden: f.id };
    }
    return { pos: best, hidden: -1 };
  }
  /** Zwinięcia, które ukrywają wiersz i. */
  function foldsHiding(an, i) {
    return an.folds.filter((f) => i >= f.lo && i <= f.hi).map((f) => f.id);
  }

  /** Pierwszy wiersz śladu z adresem addr od indeksu from (-1: brak). */
  function firstAt(B, addr, from) {
    addr >>>= 0;
    for (let i = from || 0; i < B.n; i++) if (B.a[i] === addr && !(B.fl[i] & F_EXC)) return i;
    return -1;
  }

  /** Koszt instrukcji w części śladu [lo, hi): stats (Map adres → {n, cyc, stall, br, why, pair}, jak run.stats)
   *  i sumy tot {cycles, ins, stall, branch, irq, reasons, harness}. */
  function traceStats(trace, lo, hi) {
    const B = asBuf(trace);
    const st = new Map();
    const tot = { cycles: 0, ins: 0, stall: 0, branch: 0, irq: 0, reasons: {}, harness: 0 };
    if (!B) return { stats: st, tot };
    lo = lo || 0;
    hi = hi == null ? B.n : Math.min(hi, B.n);
    for (let i = lo; i < hi; i++) {
      const f = B.fl[i],
        c = B.c[i];
      tot.cycles += c;
      if (f & F_EXC) {
        tot.irq += c;
        tot.reasons.irq = (tot.reasons.irq || 0) + c;
        continue;
      }
      tot.ins++;
      if (f & F_H) tot.harness++;
      const a = B.a[i];
      let s = st.get(a);
      if (!s) st.set(a, (s = { n: 0, cyc: 0, stall: 0, br: 0, why: {}, pair: 0 }));
      s.n++;
      s.cyc += c;
      const sv = B.st[i],
        bv = B.bp[i];
      if (sv > 0) {
        const w = B.whyNames[B.why[i]] || 'alu';
        s.stall += sv;
        s.why[w] = (s.why[w] || 0) + sv;
        tot.stall += sv;
        tot.reasons[w] = (tot.reasons[w] || 0) + sv;
      }
      if (bv > 0) {
        s.br += bv;
        tot.branch += bv;
        tot.reasons.branch = (tot.reasons.branch || 0) + bv;
      }
      if (f & F_PAIR) s.pair++;
    }
    return { stats: st, tot };
  }

  /** Najbliższy indeks z posortowanej listy za (dir = +1) albo przed (dir = -1) wierszem i, pomijając ukryte. */
  function nextOf(list, i, dir, L) {
    if (dir > 0) {
      for (const x of list) if (x > i && (!L || posOf(L, x).hidden < 0)) return x;
    } else
      for (let k = list.length - 1; k >= 0; k--)
        if (list[k] < i && (!L || posOf(L, list[k]).hidden < 0)) return list[k];
    return -1;
  }

  // =================================================================== diagram
  function lineText(text, line) {
    if (text == null) return null;
    return (text.split('\n')[line - 1] || '').trim();
  }
  const CELL_MAX = 22,
    CELL_MIN = 5,
    CELL_TEXT = 10;
  /** Szerokość jednego cyklu na osi: stała (o.cell) albo dopasowana do miejsca (o.fitW) między CELL_MIN a CELL_MAX. */
  function cellWidth(o, ncol, plw) {
    if (o.cell) return o.cell;
    if (!o.fitW) return CELL_MAX;
    return Math.max(CELL_MIN, Math.min(CELL_MAX, Math.floor((o.fitW - plw) / Math.max(1, ncol))));
  }
  /**
   * Diagram potoku. trace: tablica wpisów albo TraceBuf. o: {start (pozycja na liście wyświetlanej), rows, elf,
   * layout (z layout()), cCol (kolumna z kodem C), src(ścieżka) → tekst pliku albo null, fnAt(adres) → nazwa funkcji,
   * inSet(adres) → czy instrukcja należy do analizowanego kodu, hl (indeks wiersza do zaznaczenia), cell (stała
   * szerokość cyklu w px), fitW (szerokość miejsca w px: komórka cyklu dobierana tak, żeby oś czasu strony zmieściła
   * się obok kolumn z adresem i kodem, od CELL_MIN do CELL_MAX px), labelW (szerokość kolumn opisu przy cCol)}.
   */
  function diagram(host, trace, o) {
    o = o || {};
    const B = asBuf(trace);
    if (!B || !B.n) {
      host.innerHTML = '<div class="empty">Brak śladu. Wybierz build z wynikiem i benchmark.</div>';
      return;
    }
    const L = o.layout || { n: B.n, kind: null, at: (p) => p };
    const per = o.rows || 40,
      total = L.n;
    const p0 = Math.max(0, Math.min(o.start || 0, total - 1));
    const p1 = Math.min(total, p0 + per);
    const plw = o.cCol ? o.labelW || 660 : 330;
    const elf = o.elf;
    const t0 = B.t0 || 0;
    const lineCache = new Map();
    const lineAt = (a) => {
      if (!elf) return null;
      let v = lineCache.get(a);
      if (v === undefined) {
        v = ELF.lineFor(elf, a);
        if (v && (!v.line || /^<|^\?$/.test(baseFile(v.file)))) v = null; // linia 0: kod bez linii (kompilator)
        lineCache.set(a, v);
      }
      return v;
    };
    // odcinki: wiersze między zwinięciami mają własną oś czasu
    const segs = [];
    let cur = null;
    for (let p = p0; p < p1; p++) {
      const k = L.kind ? L.kind[p] : 0;
      if (k !== 0) {
        segs.push({ fold: p });
        cur = null;
        continue;
      }
      const i = L.kind ? L.val[p] : p;
      if (!cur) segs.push((cur = { rows: [], c0: Infinity, c1: -Infinity }));
      cur.rows.push(i);
      const s = B.s[i];
      cur.c0 = Math.min(cur.c0, s - B.st[i] - 2);
      cur.c1 = Math.max(cur.c1, s + Math.max(1, B.ex[i]) + B.bp[i]);
    }
    for (const g of segs) if (g.rows) g.c0 = Math.max(0, Math.floor(g.c0));
    const ncol = Math.max(8, ...segs.filter((g) => g.rows).map((g) => Math.ceil(g.c1 - g.c0)));
    const cw = cellWidth(o, ncol, plw);
    const gridW = ncol * cw;
    // podziałka co 1, 2, 5, 10… cykli, tak żeby liczby się nie nakładały
    const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((x) => x * cw >= 36) || 2000;
    const ruler = (c0) => {
      let r = '';
      for (let c = c0; c < c0 + ncol; c++)
        if ((c - c0) % step === 0) r += `<span style="left:${(c - c0) * cw}px">${Math.round(c - t0)}</span>`;
      return `<div class="pr ruler"><div class="pl">${o.cCol ? '<span class="pa">adres</span><span class="pi">instrukcja</span><span class="pcode">kod C</span>' : 'cykl →'}</div><div class="pg" style="width:${gridW}px">${r}</div></div>`;
    };
    let lastKey = null,
      html = '';
    for (const g of segs) {
      if (g.fold !== undefined) {
        html += foldRow(L, g.fold, o);
        lastKey = null;
        continue;
      }
      html += ruler(g.c0);
      const c0 = g.c0;
      for (const i of g.rows) {
        const r = B.get(i);
        let cells = '';
        const cell = (c, cls, txt, tip, len) => {
          cells += `<span class="pc ${cls}" style="left:${(c - c0) * cw}px;width:${(len || 1) * cw - 2}px"${tip ? ` data-tip="${U.esc(tip)}"` : ''}>${txt || ''}</span>`;
        };
        if (r.exc) {
          cell(
            r.s,
            'exc',
            r.exc === 'entry' ? 'WEJŚCIE' : r.exc === 'exit' ? 'WYJŚCIE' : r.exc === 'tail' ? 'TAIL' : 'FPU',
            `<b>${U.esc(r.ins.mn)}</b><br>${r.ex} cykli`,
            r.ex,
          );
          html += `<div class="pr exc" data-i="${i}"><div class="pl"><span class="pa">IRQ</span><span class="pi">${U.esc(r.ins.mn)}</span>${o.cCol ? '<span class="pcode"></span>' : ''}</div><div class="pg" style="width:${gridW}px">${cells}</div></div>`;
          lastKey = null;
          continue;
        }
        const F = r.s - r.st - 2,
          D = r.s - r.st - 1;
        if (F >= c0) cell(F, 'f', 'F');
        if (D >= c0) cell(D, 'd', 'D');
        const stTxt = U.fmt(r.st, r.st % 1 ? 1 : 0);
        if (r.st > 0)
          cell(
            r.s - r.st,
            'stall',
            '',
            `<b>Przestój ${stTxt} cyk.</b><br>${U.esc(REASON_PL[r.why] || r.why || '')}`,
            r.st,
          );
        if (r.ex > 0)
          cell(
            r.s,
            'e' + (r.ins.cls.startsWith('fp') ? ' fp' : ''),
            r.ex > 1 ? 'E×' + r.ex : 'E',
            `<b>${U.esc(insLabel(r.ins))}</b><br>start: cykl ${U.fmt(r.s - t0, r.s % 1 ? 1 : 0)}, wykonanie ${r.ex} cyk.${r.st ? '<br>przestój ' + stTxt + ': ' + U.esc(REASON_PL[r.why] || r.why) : ''}${r.h ? '<br><i>ramka harnessu (poza mierzonym wywołaniem)</i>' : ''}`,
            r.ex,
          );
        else cell(r.s, 'e0', '·', 'Instrukcja złożona (0 cykli), np. IT po 16-bitowej');
        if (r.bp > 0)
          cell(
            r.s + Math.max(1, r.ex),
            'flush',
            '',
            `<b>Skok wykonany</b><br>${r.bp} ${r.bp === 1 ? 'cykl' : r.bp < 5 ? 'cykle' : 'cykli'} na ponowne napełnienie potoku`,
            r.bp,
          );
        const lf = lineAt(r.a);
        // kod bez informacji o liniach (np. biblioteka bez -g): w kolumnie C nazwa funkcji przy jej zmianie
        const noLine = !lf && o.cCol && o.fnAt ? o.fnAt(r.a) : '';
        const key = lf ? lf.file + ':' + lf.line : noLine ? 'fn:' + noLine : '';
        const newLine = !!key && key !== lastKey;
        if (key) lastKey = key;
        const where = lf ? baseFile(lf.file) + ':' + lf.line : '';
        let tail = '';
        if (o.cCol) {
          let code = '';
          if (newLine && !lf)
            code = `<span class="pcl">${U.esc(noLine)}</span> <span class="muted">bez informacji o liniach C</span>`;
          else if (newLine) {
            const txt = o.src ? lineText(o.src(lf.file), lf.line) : null;
            const fnName = o.fnAt ? o.fnAt(r.a) : '';
            code = `<span class="pcl">${U.esc(where)}</span> ${
              txt
                ? CL.highlightC
                  ? CL.highlightC(txt)
                  : U.esc(txt)
                : `<span class="muted">${U.esc(fnName || '')}</span>`
            }`;
          }
          tail = `<span class="pcode">${code}</span>`;
        } else if (newLine) tail = `<span class="psrc">${U.esc(where)}</span>`;
        const cls =
          (r.st ? ' has-stall' : '') +
          (newLine ? ' nl' : '') +
          (r.h ? ' harn' : '') +
          (r.irq ? ' irqc' : '') +
          (o.inSet && !o.inSet(r.a) ? ' oth' : '') +
          (o.hl === i ? ' hl' : '');
        const stallStyle = r.st > 0 ? ` style="--rc:${REASON_COL[r.why] || 'var(--s7)'}"` : '';
        const dep = Math.min(r.d || 0, 5);
        const tipL = `${where}${o.fnAt ? ' · ' + (o.fnAt(r.a) || '?') : ''}${r.h ? ' · ramka harnessu' : ''}`;
        html += `<div class="pr${cls}" data-i="${i}"${stallStyle}><div class="pl" title="${U.esc(tipL)}"><span class="pa">${r.h ? '<b class="hmark" title="ramka harnessu: przygotowanie argumentów, BL, zapis wyniku">h</b>' : ''}${(r.a >>> 0).toString(16)}</span><span class="pi"${dep ? ` style="padding-left:${dep * 7}px"` : ''}>${r.pair ? '<b class="pair" title="wydana w parze z poprzednią (dual-issue)">∥</b> ' : ''}${U.esc(insLabel(r.ins))}</span>${tail}</div><div class="pg" style="width:${gridW}px">${cells}</div></div>`;
      }
    }
    // wąska komórka: bez liter F/D/E (kolor i podpowiedź zostają)
    host.innerHTML = `<div class="pipe${o.cCol ? ' withc' : ''}${cw < CELL_TEXT ? ' pnarrow' : ''}" style="--cw:${cw}px;--plw:${plw}px">${html}</div>`;
  }
  /** Wiersz zwiniętego (albo rozwiniętego) fragmentu: pętli albo wywołania. */
  function foldRow(L, p, o) {
    const f = L.folds[L.val[p]];
    const ex = L.kind[p] === 2;
    const why = f.why.length
      ? ` · przestoje ${U.fmt((100 * f.stall) / Math.max(1, f.cycSum), 0)}% (${f.why
          .slice(0, 2)
          .map(([k]) => U.esc(REASON_PL[k] || k))
          .join(', ')})`
      : '';
    let txt;
    if (f.call) {
      const nm = (o.fnAt && o.fnAt(f.call.addr)) || '0x' + (f.call.addr >>> 0).toString(16);
      txt = ex
        ? `▾ wywołanie ${U.esc(nm)} rozwinięte`
        : `→ ${U.esc(nm)}: ${U.fmt(f.insSum)} instr., ${U.fmt(f.cycSum, f.cycSum % 1 ? 1 : 0)} cykli${why}`;
    } else {
      const R = f.run;
      const lf = o.elf ? ELF.lineFor(o.elf, R.src) : null;
      const where = lf && lf.line ? `${baseFile(lf.file)}:${lf.line}` : '0x' + (R.src >>> 0).toString(16);
      const fn = o.fnAt ? o.fnAt(R.src) : '';
      const ins = f.insMin === f.insMax ? U.fmt(f.insMin) : U.fmt(f.insMin) + '–' + U.fmt(f.insMax);
      const c1 = (v) => U.fmt(v, v % 1 ? 1 : 0);
      const cyc =
        f.cycMin === f.cycMax
          ? `${c1(f.cycMin)} cykli/iterację`
          : `cykli/iterację: min ${c1(f.cycMin)} · śr. ${U.fmt(f.cycSum / f.n, 1)} · maks. ${c1(f.cycMax)}`;
      const head = `pętla ${U.esc(where)}${fn ? ' (' + U.esc(fn) + ')' : ''}: iteracje ${f.k0 + 1}–${f.k1 + 1} z ${R.ends.length}${R.complete ? '' : '+'}`;
      txt = ex ? `▾ ${head} rozwinięte` : `↻ ${head} zwinięte — ${U.fmt(f.n)} × ${ins} instr., ${cyc}${why}`;
    }
    return `<div class="pr fold${f.call ? ' call' : ''}${ex ? ' open' : ''}" data-fold="${f.id}" data-i="${f.lo}"><div class="pfold"><span>${txt}</span> <button class="lnk" data-fold-t="${f.id}">${ex ? 'zwiń' : 'rozwiń'}</button></div></div>`;
  }

  function reasonLegend() {
    const items = [
      ['e', 'E — wykonanie'],
      ['fp', 'E — FPU'],
      ['f', 'F — pobranie'],
      ['d', 'D — dekodowanie'],
      ['flush', 'opróżnienie po skoku'],
    ];
    return (
      '<div class="legend">' +
      items.map(([c, l]) => `<span><i class="lg ${c}"></i>${l}</span>`).join('') +
      STALL_GROUPS.filter((g) => ['load', 'alu', 'muldiv', 'fpu'].includes(g.id))
        .map((g) => `<span><i class="lg stall" style="--rc:${g.color}"></i>przestój: ${g.label}</span>`)
        .join('') +
      '</div>'
    );
  }

  /** Per-source-line cycles from per-PC stats. */
  function lineCycles(elf, stats) {
    const out = {};
    if (!elf || !stats) return out;
    for (const [a, s] of stats) {
      const lf = ELF.lineFor(elf, a);
      if (!lf) continue;
      const f = lf.file.split(/[\\/]/).pop();
      const m = out[f] || (out[f] = {});
      const e = m[lf.line] || (m[lf.line] = { cyc: 0, stall: 0, n: 0, why: {} });
      e.cyc += s.cyc;
      e.stall += s.stall + s.br;
      e.n += s.n;
      for (const k in s.why) e.why[k] = (e.why[k] || 0) + s.why[k];
      if (s.br) e.why.branch = (e.why.branch || 0) + s.br;
    }
    return out;
  }

  /** Disassembly of a function with per-instruction cost heat. sources: {filename: code}.
   *  o: {mem, isa, src(ścieżka) → tekst (zamiast sources), only(adres) → pokaż tylko te instrukcje, sel (adres
   *  zaznaczonego wiersza), dbl (podpowiedź o dwukliku)} */
  function heat(host, elf, stats, fn, sources, o) {
    o = o || {};
    if (!fn) {
      host.innerHTML = '<div class="empty">Wybierz funkcję.</div>';
      return;
    }
    stats = stats || new Map();
    const mem = o.mem;
    const ranges = fn.ranges || ELF.codeRanges(elf, fn.addr, fn.addr + fn.size);
    let list = [];
    for (const [s, e] of ranges) list = list.concat(T.disasm(mem, s, e, null, o.isa));
    const only = o.only || null;
    const shown = only ? list.filter((ins) => only(ins.addr)) : list;
    const tot = shown.reduce((a, ins) => a + ((stats.get(ins.addr) || {}).cyc || 0), 0) || 1;
    const maxc = Math.max(1, ...shown.map((ins) => (stats.get(ins.addr) || {}).cyc || 0));
    let last = null,
      html = '',
      gap = false;
    const loops = new Set();
    const lo = fn.addr,
      hi = fn.addr + fn.size;
    list.forEach((ins) => {
      if (ins.target >= 0 && ins.target <= ins.addr && ins.target >= lo && ins.target < hi) loops.add(ins.target);
    });
    for (const ins of list) {
      if (only && !only(ins.addr)) {
        gap = true;
        continue;
      }
      if (gap && html) html += '<div class="hgap">⋯ instrukcje innego kodu</div>';
      gap = false;
      const lf = ELF.lineFor(elf, ins.addr);
      const key = lf && lf.line ? lf.file + ':' + lf.line : null;
      if (key && key !== last) {
        const fname = baseFile(lf.file);
        const code = o.src ? o.src(lf.file) : sources && sources[fname];
        const txt = code ? (code.split('\n')[lf.line - 1] || '').trim() : '';
        html += `<div class="hsrc"><span>${U.esc(fname)}:${lf.line}</span> ${txt ? CL.highlightC(txt) : ''}</div>`;
        last = key;
      }
      const s = stats.get(ins.addr) || { n: 0, cyc: 0, stall: 0, br: 0, why: {} };
      const pct = (100 * s.cyc) / tot,
        w = (100 * s.cyc) / maxc;
      const whys = Object.entries(s.why).sort((a, b) => b[1] - a[1]);
      const tip =
        `<b>${U.esc(T.insText(ins))}</b><br>wykonań: ${U.fmt(s.n)}, cykli: ${U.fmt(s.cyc)} (${U.fmt(pct, 1)}%)` +
        (s.stall
          ? `<br>przestoje: ${U.fmt(s.stall)} — ${whys.map(([k, v]) => U.esc(REASON_PL[k] || k) + ' ' + U.fmt(v)).join(', ')}`
          : '') +
        (s.br ? `<br>skoki (opróżnienie): ${U.fmt(s.br)}` : '') +
        (o.dbl ? '<br><i>dwuklik: pierwsze wykonanie w diagramie</i>' : '');
      html += `<div class="hrow${s.n ? '' : ' cold'}${loops.has(ins.addr) ? ' loop' : ''}${o.sel === ins.addr ? ' sel' : ''}" data-a="${ins.addr >>> 0}" data-tip="${U.esc(tip)}"><span class="ha">${(ins.addr >>> 0).toString(16)}</span><span class="hi">${U.esc(T.insText(ins))}</span><span class="hn">${s.n ? U.fmt(s.n) + '×' : ''}</span><span class="hb"><i style="width:${w.toFixed(1)}%"></i>${s.stall ? `<i class="hs" style="width:${((100 * (s.stall + s.br)) / maxc).toFixed(1)}%;background:${REASON_COL[whys[0] ? whys[0][0] : 'branch'] || 'var(--s8)'}"></i>` : s.br ? `<i class="hs" style="width:${((100 * s.br) / maxc).toFixed(1)}%;background:${REASON_COL.branch}"></i>` : ''}</span><span class="hc">${s.cyc ? U.fmt(s.cyc) : ''}</span></div>`;
    }
    host.innerHTML = `<div class="heat">${html || '<div class="empty">Brak instrukcji do pokazania.</div>'}</div>`;
  }

  CL.Pipeline = {
    diagram,
    heat,
    lineCycles,
    reasonLegend,
    REASON_COL,
    REASON_PL,
    STALL_GROUPS,
    EXEC_COL,
    stallGroups,
    asBuf,
    loopRuns,
    analyze,
    layout,
    posOf,
    foldsHiding,
    firstAt,
    traceStats,
    nextOf,
    FOLD_MIN,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
