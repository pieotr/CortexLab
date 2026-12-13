/* CortexLab — zakładka Wyjścia: zgodność wyników wszystkich buildów i wariantów (bez pisania testów),
   tolerancja osobno dla każdego wyjścia, sprawdzenie oczekiwanych wartości i funkcji referencyjnej w C,
   podgląd wartości, plików i tekstu wypisanego przez program. */
(function (CL) {
  'use strict';
  const R = CL.Runner,
    H = CL.Harness;

  // ================================================================== porównanie (bez DOM, testowane w tests/js)
  /** Klasy od najlepszej do najgorszej. level: 0 = zgodne, 1 = do sprawdzenia, 2 = błąd. */
  const OC = {
    same: { level: 0, sym: '=', label: 'identyczne bit w bit' },
    round: { level: 0, sym: '≈', label: 'różnica w tolerancji' },
    skip: { level: 0, sym: '·', label: 'nie do porównania (inny typ albo brak odpowiednika)' },
    float: { level: 1, sym: '≉', label: 'float poza tolerancją' },
    text: { level: 2, sym: '≠', label: 'inny tekst' },
    int: { level: 2, sym: '≠', label: 'wartości różnią się' },
    shape: { level: 2, sym: '✗', label: 'brak wyjścia albo inna liczba elementów' },
  };
  const RANK = ['same', 'round', 'skip', 'float', 'text', 'shape', 'int'];
  const worst = (list) => list.reduce((w, c) => (RANK.indexOf(c) > RANK.indexOf(w) ? c : w), 'same');
  const isF = (t) => t === 'f32' || t === 'f64';
  /** Liczba do opisu tolerancji i błędu: 1e-5, 3.2e-6, 0,25, 16. */
  function num(x) {
    if (x == null || Number.isNaN(x)) return '–';
    if (!Number.isFinite(x)) return '∞';
    if (x === 0) return '0';
    const a = Math.abs(x);
    if (a < 1e-3 || a >= 1e6) return Number(x.toPrecision(3)).toExponential();
    return String(Number(x.toPrecision(4))).replace('.', ',');
  }
  /** Kryterium słowami: „dokładnie”, „|Δ| ≤ 0,001”, „|Δ| ≤ 1e-5 × max|ref|”, „≤ 16 ULP”. */
  function tolText(t) {
    if (!t || t.kind === 'exact') return 'dokładnie';
    if (t.kind === 'abs') return `|Δ| ≤ ${num(t.value)}`;
    if (t.kind === 'rel') return `|Δ| ≤ ${num(t.value)} × max|ref|`;
    return `≤ ${num(t.value)} ULP`;
  }
  /** Miara błędu, w której podany jest próg (nagłówek kolumny). */
  const MEASURE = { exact: '|Δ|', abs: '|Δ|', rel: '|Δ| / max|ref|', ulp: 'ULP' };
  const TOL_HELP = {
    exact: 'każdy element musi być identyczny (liczby całkowite, bajty struktur)',
    abs: 'różnica każdego elementu nie większa niż podana liczba',
    rel: 'największa różnica podzielona przez największą wartość bezwzględną wyjścia w referencji (0,00001 = 0,001%)',
    ulp: 'odległość w krokach float między liczbami, osobno dla każdego elementu (przy wartościach bliskich zera rośnie)',
  };

  const dv64 = new DataView(new ArrayBuffer(8));
  /** Bity liczby: f32 jako liczba 32-bitowa bez znaku, f64 jako BigInt ze znakiem (JS zachowuje bity NaN). */
  function fbits(x, type) {
    if (type === 'f32') return CL.Thumb.f32bits(x) >>> 0;
    dv64.setFloat64(0, x, true);
    return dv64.getBigInt64(0, true);
  }
  /** NaN z bitami, gdy wyjście ma różne NaN: „NaN 0xffc00000” (np. soft-float i FPU dają NaN z innym znakiem). */
  const nanText = (x, type) =>
    'NaN 0x' + (type === 'f32' ? fbits(x, type) : BigInt.asUintN(64, fbits(x, type))).toString(16);
  /** Te same bity: dla float -0 i +0 to różne wartości, NaN o innych bitach też (oba NaN mieszczą się w każdej
   *  tolerancji poza „dokładnie”), dla liczb całkowitych zwykła równość. */
  const sameVal = (a, b, type) =>
    isF(type)
      ? Number.isNaN(a) && Number.isNaN(b)
        ? fbits(a, type) === fbits(b, type) // Object.is(NaN, NaN) jest prawdą dla dowolnych bitów
        : Object.is(a, b)
      : a === b || (Number.isNaN(a) && Number.isNaN(b));

  /** Odległość w ULP: liczba kroków float32 albo float64 między bitami (także przez granicę potęgi dwójki i przez
   *  zero). Nieskończoność wobec liczby skończonej (przepełnienie, np. +Inf zamiast FLT_MAX) jest nieskończenie
   *  daleko. */
  function ulpDist(a, b, type) {
    if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) && Number.isNaN(b) ? 0 : Infinity;
    if (a === b) return 0;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return Infinity;
    if (type === 'f32') {
      const ia = fbits(a, type) | 0,
        ib = fbits(b, type) | 0;
      const oa = ia < 0 ? -2147483648 - ia : ia,
        ob = ib < 0 ? -2147483648 - ib : ib;
      return Math.abs(oa - ob);
    }
    if (type === 'f64') {
      const ord = (x) => {
        const v = fbits(x, type);
        return v < 0n ? -9223372036854775808n - v : v;
      };
      const d = ord(a) - ord(b);
      return Number(d < 0n ? -d : d);
    }
    return Math.abs(a - b);
  }

  /**
   * Porównanie wartości wyjścia z referencją w mierze tolerancji: err = błąd najgorszego elementu (worst) w tej
   * samej mierze co próg, pass = wszystkie elementy w tolerancji.
   */
  function compareVals(o, r, tol) {
    tol = tol || { kind: 'exact' };
    const n = Math.min(o.values.length, r.values.length);
    let diff = 0,
      first = -1,
      nanMis = 0,
      refMax = 0,
      maxAbs = 0,
      wAbs = -1,
      maxU = 0,
      wU = -1;
    for (let i = 0; i < n; i++) {
      const a = o.values[i],
        b = r.values[i];
      if (Number.isFinite(b) && Math.abs(b) > refMax) refMax = Math.abs(b);
      if (sameVal(a, b, o.type)) continue; // -0 i +0 to nie „identyczne bit w bit”
      diff++;
      if (first < 0) first = i;
      if (Number.isNaN(a) !== Number.isNaN(b)) nanMis++;
      // dwa NaN o innych bitach: różnica 0 (każda tolerancja poza „dokładnie” je przepuszcza)
      let ad = Number.isNaN(a) && Number.isNaN(b) ? 0 : Math.abs(a - b);
      if (Number.isNaN(ad)) ad = Infinity;
      if (wAbs < 0 || ad > maxAbs) {
        maxAbs = ad;
        wAbs = i;
      }
      if (tol.kind === 'ulp') {
        const u = ulpDist(a, b, o.type);
        if (wU < 0 || u > maxU) {
          maxU = u;
          wU = i;
        }
      }
    }
    let err = maxAbs,
      w = wAbs;
    if (tol.kind === 'rel') err = refMax > 0 ? maxAbs / refMax : maxAbs ? Infinity : 0;
    else if (tol.kind === 'ulp') {
      err = maxU;
      w = wU;
    }
    // obcięte wyjście (emulator zapisuje pierwsze 100 000 wartości) ma prawdziwą długość w total: 150 000 wartości
    // wobec 200 000 to inna liczba elementów, choć zapisane początki są równe
    const lenOf = (x) => (x.total > x.values.length ? x.total : x.values.length);
    const lenMismatch = lenOf(o) !== lenOf(r);
    const exact = diff === 0 && !lenMismatch;
    const pass = !lenMismatch && (exact || (tol.kind !== 'exact' && !nanMis && err <= tol.value));
    return {
      type: o.type,
      refType: r.type,
      n,
      diff,
      first,
      nanMis,
      refMax,
      maxAbs,
      err,
      worst: w,
      worstRef: w >= 0 ? r.values[w] : null,
      worstCur: w >= 0 ? o.values[w] : null,
      tol,
      lenMismatch,
      exact,
      pass,
    };
  }

  /** Klasa jednej pary wyjść (p = {o: wyjście buildu, r: referencja}) przy tolerancji tol. */
  function classify(p, tol) {
    if (!p.o) return { cls: 'shape', why: 'tego wyjścia nie ma w buildzie', tol };
    if (!p.r) return { cls: 'skip', why: 'brak odpowiednika w referencji', tol };
    const fo = isF(p.o.type),
      fr = isF(p.r.type);
    if (fo !== fr)
      return {
        cls: 'skip',
        why: `inny typ (${p.r.type} w referencji, ${p.o.type} tutaj), wartości nie są porównywane`,
        tol,
      };
    const s = compareVals(p.o, p.r, tol);
    const cls = s.lenMismatch ? 'shape' : s.exact ? 'same' : s.pass ? 'round' : fo ? 'float' : 'int';
    const res = Object.assign({ cls }, s);
    if (s.lenMismatch) {
      const no = p.o.total > p.o.values.length ? p.o.total : p.o.values.length,
        nr = p.r.total > p.r.values.length ? p.r.total : p.r.values.length;
      res.why = `${CL.U.pl(no, 'element', 'elementy', 'elementów')} w tym buildzie, ${CL.U.fmt(nr)} w referencji`;
    }
    // różne bity przy różnicy 0: bez wyjaśnienia „|Δ| = 0” przy „float poza tolerancją” wygląda na błąd aplikacji
    else if (fo && !s.exact && s.maxAbs === 0 && !s.nanMis)
      res.why = 'te same wartości, inne bity (-0 i +0 albo NaN z innym znakiem lub ładunkiem)';
    return res;
  }

  /** Tolerancja wyjścia po nazwie: wygenerowane wyjścia z „Co mierzymy”, pozostałe domyślna dla typu. */
  function tolFor(specs, name, type) {
    const s = specs && specs.get(H.parseOutName(name).base);
    return s ? s.tol : H.defTol(type);
  }

  /**
   * Spójność wyjść wszystkich buildów względem buildu referencyjnego (refKey), z tolerancją każdego wyjścia.
   * builds: [{key, variant, outputs, files}] (tylko udane); specs: H.outputSpecs (Map nazwa → {tol, expect…}).
   * Zwraca wiersze (wyjścia referencji + dodatkowe), komórki każdego buildu, podsumowanie wariantów oraz
   * sprawdzenia w obrębie buildu (oczekiwane wartości, funkcja referencyjna w C).
   */
  function consistency(builds, refKey, specs) {
    const byKey = new Map(builds.map((b) => [b.key, b]));
    const ref = byKey.get(refKey) || builds[0];
    if (!ref) return null;
    const rows = [];
    const rowOf = (kind, name, type) => {
      let i = rows.findIndex((r) => r.kind === kind && r.name === name);
      if (i < 0) {
        const p = H.parseOutName(name);
        const sp = kind === 'out' && specs ? specs.get(p.base) : null;
        i =
          rows.push({
            kind,
            name,
            type,
            base: p.base,
            set: p.set,
            refc: p.ref,
            gen: !!sp,
            label: sp ? sp.label : null,
            tol: kind === 'out' ? tolFor(specs, name, type) : null,
          }) - 1;
      }
      return i;
    };
    (ref.outputs || []).forEach((o) => rowOf('out', o.name, o.type));
    (ref.files || []).forEach((f) => rowOf('file', f.name, 'text'));
    const cmpBuild = (b, r) => {
      const cells = [];
      for (const p of R.pairOutputs(r.outputs || [], b.outputs || [])) {
        const nm = p.r ? p.r.name : p.o.name;
        const c = classify(p, tolFor(specs, nm, (p.r || p.o).type));
        cells.push(Object.assign(c, { how: p.how, name: p.o ? p.o.name : nm, refName: p.r && p.r.name, kind: 'out' }));
      }
      const rf = r.files || [],
        bf = b.files || [];
      for (const f of rf) {
        const g = bf.find((x) => x.name === f.name);
        cells.push(
          g
            ? Object.assign(R.compareText(f.text, g.text, R.OUT_TOL), { name: f.name, refName: f.name, kind: 'file' })
            : { cls: 'shape', why: 'program nie utworzył tego pliku', name: f.name, refName: f.name, kind: 'file' },
        );
      }
      for (const g of bf)
        if (!rf.some((x) => x.name === g.name))
          cells.push({ cls: 'skip', why: 'pliku nie ma w referencji', name: g.name, kind: 'file' });
      return cells;
    };
    const cells = new Map();
    for (const b of builds) {
      const list = b.key === ref.key ? null : cmpBuild(b, ref);
      const row = new Map();
      if (list)
        for (const c of list) {
          const i = rowOf(c.kind, c.refName || c.name, c.type || c.refType || 'text');
          row.set(i, c);
        }
      else rows.forEach((r, i) => row.set(i, { cls: 'same', ref: true, kind: r.kind, name: r.name }));
      const cs = [...row.values()];
      cells.set(b.key, { row, cls: cs.length ? worst(cs.map((c) => c.cls)) : 'same', none: !cs.length });
    }
    // warianty: konfiguracje między sobą (względem buildu wariantu z konfiguracją referencji) i względem referencji
    const refCfg = ref.key.split('|')[1];
    const variants = [];
    for (const vid of [...new Set(builds.map((b) => b.variant))]) {
      const own = builds.filter((b) => b.variant === vid);
      const vref = own.find((b) => b.key.split('|')[1] === refCfg) || own[0];
      const inner = own
        .filter((b) => b !== vref)
        .map((b) => {
          const cs = cmpBuild(b, vref);
          return { key: b.key, cls: cs.length ? worst(cs.map((c) => c.cls)) : 'same' };
        });
      variants.push({
        id: vid,
        ref: vref.key,
        n: own.length,
        inner: inner.length ? worst(inner.map((x) => x.cls)) : 'same',
        innerBad: inner.filter((x) => OC[x.cls].level > 0).map((x) => x.key),
        vsRef: cells.get(vref.key).cls,
      });
    }
    const count = {};
    for (const [, c] of cells) count[c.cls] = (count[c.cls] || 0) + 1;
    return { ref: ref.key, rows, cells, variants, count, empty: !rows.length, checks: extraChecks(builds, specs) };
  }

  /** Oczekiwana wartość w zakresie typu wyjścia, jak przypisanie w C: -1 dla u32 to 0xFFFFFFFF, 300 dla u8 to 44. */
  function toType(v, type) {
    if (!Number.isInteger(v)) return v;
    switch (type) {
      case 'u8':
        return v & 0xff;
      case 'i8':
        return (v << 24) >> 24;
      case 'u16':
        return v & 0xffff;
      case 'i16':
        return (v << 16) >> 16;
      case 'u32':
        return v >>> 0;
      case 'i32':
        return v | 0;
      case 'u64': // enum z 8 bajtami; liczby JS dokładne do 2^53
        return v < 0 ? v + 18446744073709551616 : v;
      default: // -0 z „-0” w polu liczby całkowitej (i64) to 0, w polu float zostaje -0
        return v === 0 && !isF(type) ? 0 : v;
    }
  }
  /**
   * Bufor n enumów wysłany jako bajty (wyniki sprzed CL_ENUM_T; teraz harness wysyła elementy typu, który wybrał
   * kompilator, i te zostają bez zmian): elementy po 1, 2 albo 4 bajty (GCC arm-none-eabi: -fshort-enums, clang: int),
   * złożone little-endian w liczby ze znakiem. null, gdy liczba bajtów nie pasuje do n elementów.
   */
  function widenEnum(o, n) {
    if (o.type !== 'u8' || !(n >= 1) || o.values.length === n) return o;
    const w = o.values.length / n;
    if (![1, 2, 4].includes(w)) return null;
    const vals = [];
    for (let i = 0; i < n; i++) {
      let x = 0;
      for (let j = w - 1; j >= 0; j--) x = x * 256 + (o.values[i * w + j] & 0xff);
      vals.push(toType(x, w === 1 ? 'i8' : w === 2 ? 'i16' : 'i32'));
    }
    return Object.assign({}, o, { type: w === 1 ? 'i8' : w === 2 ? 'i16' : 'i32', values: vals });
  }

  /**
   * Sprawdzenia w obrębie jednego buildu: oczekiwane wartości (zestaw 1) i zgodność z funkcją referencyjną w C
   * (te same dane, każdy zestaw). rows: [{kind: 'expect'|'refc', base, set, label}], cells: key → Map(wiersz → wynik).
   */
  function extraChecks(builds, specs) {
    const rows = [];
    const rowOf = (kind, base, set) => {
      let i = rows.findIndex((r) => r.kind === kind && r.base === base && r.set === set);
      if (i < 0) {
        const sp = specs && specs.get(base);
        i =
          rows.push({
            kind,
            base,
            set,
            label: sp ? sp.label : base,
            func: sp ? sp.func : '',
            ref: sp && sp.ref,
            order: kind === 'expect' ? -1 : set,
          }) - 1;
      }
      return i;
    };
    const cells = new Map();
    for (const b of builds) {
      const row = new Map();
      const outs = b.outputs || [];
      for (const [base, s] of specs || []) {
        if (!s.expect) continue;
        const i = rowOf('expect', base, 0);
        let o = outs.find((x) => x.name === base);
        if (!o) {
          row.set(i, { cls: 'shape', why: 'build nie wysłał tego wyjścia' });
          continue;
        }
        // bufor enumów z harnessu sprzed CL_ENUM_T przychodzi jako bajty (rozmiar enuma zna tylko kompilator),
        // oczekiwane wartości są na element; teraz przychodzą elementy (u8 z GCC, i16/u32/i32…), wtedy bez zmian
        if (s.enumElems && o.type === 'u8') {
          o = s.enumElems > 0 ? widenEnum(o, s.enumElems) : null;
          if (!o) {
            row.set(i, {
              cls: 'skip',
              why: 'nie da się ustalić rozmiaru elementu enuma (zależy od kompilatora), więc oczekiwana wartość nie jest sprawdzana',
            });
            continue;
          }
        }
        const exp = s.expect.map((v) => toType(v, o.type));
        const vals = exp.length === 1 && o.values.length > 1 ? new Array(o.values.length).fill(exp[0]) : exp;
        row.set(i, classify({ o, r: { name: base, type: o.type, values: vals } }, s.tol));
      }
      for (const o of outs) {
        const p = H.parseOutName(o.name);
        if (!p.ref) continue;
        const i = rowOf('refc', p.base, p.set);
        const mine = outs.find((x) => x.name === H.outName(p.base, p.set, false));
        row.set(
          i,
          mine
            ? classify({ o: mine, r: o }, tolFor(specs, o.name, o.type))
            : { cls: 'shape', why: 'brak wyjścia mierzonej funkcji' },
        );
      }
      cells.set(b.key, row);
    }
    return { rows, cells };
  }

  CL.Outputs = Object.assign(CL.Outputs || {}, {
    OC,
    RANK,
    worst,
    num,
    tolText,
    MEASURE,
    TOL_HELP,
    ulpDist,
    compareVals,
    classify,
    consistency,
    extraChecks,
    toType,
    widenEnum,
  });
  if (!CL.Views || !CL.ViewsHelpers) return; // testy: tylko porównanie

  // ================================================================== widok
  const U = CL.U,
    S = CL.S,
    Ch = CL.Charts,
    A = CL.App,
    V = CL.Views;
  const { M, esc } = CL.ViewsHelpers;
  const SER = Ch.SERIES;

  let cache = { sig: null, val: null };
  function okKeys() {
    return S.results ? S.results.order.filter((k) => M(k) && M(k).ok) : [];
  }
  /** Tolerancje i oczekiwane wartości wyjść z bieżącej konfiguracji „Co mierzymy”. */
  function specs() {
    let consts = {};
    const v = S.variants[0];
    try {
      if (v) consts = H.constsOf(H.typeEnv(v.files));
    } catch (e) {
      /* bez stałych */
    }
    const sp = H.outputSpecs(S.bench, consts);
    if ([...sp.values()].some((s) => s.bytes && s.expect)) enumSizes(sp, v);
    return sp;
  }
  /** Bufory enumów z oczekiwaną wartością: liczba elementów w zestawie 1 (enumElems), żeby bajty złożyć w elementy. */
  function enumSizes(sp, v) {
    try {
      const rs = H.resolveSpec(S.bench, v ? v.files : [], S.tests, '');
      const consts = rs._consts || {};
      for (const call of rs.calls || [])
        for (const o of H.observed(call)) {
          const s = sp.get(o.name),
            a = o.arg >= 0 ? call.args[o.arg] : null;
          if (!s || !s.bytes || !s.expect || !a || a.kind !== 'buf' || a._rec) continue;
          if (!((a._consts && a._consts.length) || /^enum\b/.test(String(a._ctype || '').trim()))) continue;
          const sc0 = {};
          for (const x of call.args) if (x.kind === 'val') sc0[x.name] = H.scalarVal(x, 0, rs.N, consts, 0, '').n;
          const n = H.evalLen(a.len, sc0, rs.N, consts) * (a._innerN || 1);
          s.enumElems = n >= 1 ? n : -1; // -1: enum o nieznanej liczbie elementów (sprawdzenie pominięte)
        }
    } catch (e) {
      /* bez rozmiarów: bajty porównywane jak dotąd */
    }
  }
  /** Spójność wyjść bieżących wyników względem S.ref (null bez wyników). */
  function summary() {
    if (!S.results) return null;
    const keys = okKeys();
    if (!keys.length) return null;
    const sp = specs();
    const sig = S.results.stamp + '|' + S.ref + '|' + keys.length + '|' + JSON.stringify([...sp]);
    if (cache.sig === sig) return cache.val;
    const builds = keys.map((k) => {
      const m = M(k);
      return { key: k, variant: m.v.id, outputs: m.run.outputs || [], files: m.run.files || [] };
    });
    const val = consistency(builds, keys.includes(S.ref) ? S.ref : keys[0], sp);
    cache = { sig, val };
    return val;
  }
  const level = (cls) => OC[cls].level;
  const badKeys = (c, lv) => [...c.cells].filter(([, x]) => level(x.cls) >= lv).map(([k]) => k);

  /** Oczekiwane wartości i funkcja referencyjna: najgorszy wynik. */
  function extraBad(c) {
    let lv = 0,
      what = null;
    for (const [, row] of c.checks.cells)
      for (const [i, x] of row) {
        const l = level(x.cls);
        if (l > lv) {
          lv = l;
          what = c.checks.rows[i];
        }
      }
    if (!lv) return { level: 0 };
    return {
      level: lv,
      title:
        what.kind === 'expect' ? 'Wynik różni się od oczekiwanej wartości' : 'Wynik różni się od funkcji referencyjnej',
      text:
        what.kind === 'expect'
          ? `${what.func} → ${what.label}: wynik różni się od oczekiwanej wartości`
          : `${what.func} → ${what.label}: wynik różni się od funkcji referencyjnej ${what.ref || ''}`.trim(),
      note: what.kind === 'expect' ? 'inny niż oczekiwany' : 'inny niż funkcja referencyjna',
    };
  }
  /** Jedno zdanie o zgodności (nagłówek, KPI, Kod). */
  function headline(c, n) {
    if (!c) return { text: 'Brak udanych buildów', level: 2 };
    if (c.empty)
      return {
        text: 'Program nie zwraca żadnych wyjść do porównania',
        title: 'Brak wyjść do porównania',
        level: 1,
        short: 'brak',
        note: 'nic nie jest obserwowane',
      };
    const err = badKeys(c, 2),
      warn = badKeys(c, 1).filter((k) => !err.includes(k));
    const xb = extraBad(c);
    if (err.length)
      return {
        // „1 z 4 buildów daje”, „2 z 4 buildów dają”, „5 z 9 buildów daje”
        text: `${U.ofBuilds(err.length, n)} ${U.plw(err.length, 'daje', 'dają', 'daje')} inne wyniki niż referencja ${M(c.ref).label}`,
        level: 2,
        short: `${err.length}/${n}`,
        note: 'buildów z innym wynikiem',
      };
    if (xb.level === 2) return { text: xb.text, title: xb.title, level: 2, short: 'błąd', note: xb.note };
    if (warn.length)
      return {
        text: `${U.ofBuilds(warn.length, n)}: float różni się bardziej, niż pozwala tolerancja`,
        level: 1,
        short: `${warn.length}/${n}`,
        note: 'float poza tolerancją',
      };
    if (xb.level === 1) return { text: xb.text, title: xb.title, level: 1, short: 'sprawdź', note: xb.note };
    // jeden build: nie ma drugiego, z którym można porównać wyjścia
    if (n <= 1)
      return {
        text: 'Jeden build: wyjść nie ma z czym porównać (dodaj konfigurację albo wariant)',
        level: 0,
        short: '1 build',
        note: 'nie ma z czym porównać',
      };
    // klasy wszystkich komórek, nie tylko najgorsza w buildzie: build z różnicą w tolerancji i wyjściem bez pary
    // (najgorsza klasa „nie do porównania”) nie jest „identyczny bit w bit”
    const kinds = new Set();
    for (const [k, x] of c.cells) if (k !== c.ref) for (const y of x.row.values()) kinds.add(y.cls);
    const part = kinds.has('skip') ? '; części wyjść nie da się porównać (inny typ albo brak w referencji)' : '';
    if (!kinds.has('round'))
      return {
        text: `Wyjścia identyczne ${U.inAllBuilds(n)}, bit w bit${part}`,
        level: 0,
        short: 'identyczne',
        note: part ? 'bit w bit, część bez pary' : 'bit w bit',
      };
    return {
      text: `Wyjścia zgodne ${U.inAllBuilds(n)}: różnice float mieszczą się w tolerancji${part}`,
      level: 0,
      short: 'zgodne',
      note: part ? 'w tolerancji, część bez pary' : 'w tolerancji',
    };
  }

  /** KPI do Porównania i Testów. */
  function kpiHtml() {
    const c = summary();
    if (!c) return '';
    const h = headline(c, okKeys().length);
    return `<div class="kpi${h.level === 2 ? ' bad' : ''}"><span>Wyjścia między buildami</span><b>${esc(h.short || '–')}</b><small>${esc([h.note, h.level ? '' : 'bez pisania testów'].filter(Boolean).join(', '))} · <button class="lnk" data-go="wyjscia">szczegóły</button></small></div>`;
  }
  /** Ostrzeżenie nad wynikami, gdy wyniki się rozjeżdżają (Porównanie, Kod). */
  function alertHtml() {
    const c = summary();
    if (!c || c.empty) return '';
    const h = headline(c, okKeys().length);
    if (!h.level) return '';
    return `<div class="callout ${h.level === 2 ? 'bad' : 'warn'}" role="${h.level === 2 ? 'alert' : 'status'}"><b>${esc(h.text)}.</b> ${h.level === 2 ? 'Czas takiego buildu nic nie znaczy, dopóki wynik jest inny.' : 'Sprawdź, czy to zamierzone (np. przybliżenie zamiast dokładnej funkcji), albo zmień tolerancję wyjścia.'} <button class="lnk" data-go="wyjscia">Szczegóły w zakładce Wyjścia →</button></div>`;
  }

  /** Nazwa wiersza: „y · zestaw 2 · ref C” dla wygenerowanych wyjść, inaczej nazwa z programu. */
  function rowLabel(r) {
    if (r.kind === 'file') return r.name === 'stdout' || r.name === 'stderr' ? r.name + ' (printf)' : '📄 ' + r.name;
    if (!r.gen) return r.name;
    return r.base + (r.set ? ` · zestaw ${r.set + 1}` : '') + (r.refc ? ' · ref C' : '');
  }
  /** Błąd najgorszego elementu w mierze kryterium: „element 12: |Δ| / max|ref| = 3.2e-6 (próg 1e-5)”. */
  function errText(x) {
    if (!x || x.err == null || x.exact) return '';
    const t = x.tol || { kind: 'exact' };
    const el = x.n > 1 && x.worst >= 0 ? `element ${x.worst}: ` : '';
    return `${el}${MEASURE[t.kind]} = ${num(x.err)}${t.kind === 'exact' ? '' : ` (próg ${num(t.value)})`}`;
  }
  function cellTip(x, r) {
    if (!x) return 'tego wyjścia nie ma w buildzie';
    if (x.ref) return 'referencja';
    let t = OC[x.cls].label;
    if (x.why) t += ': ' + x.why;
    if (x.kind === 'out' && r && r.tol) t += `<br>kryterium: ${tolText(r.tol)}`;
    if (x.kind === 'out' && x.diff)
      t += `<br>${U.fmt(x.diff)} z ${U.fmt(x.n)} elementów różnych${x.err != null ? '<br>najgorszy ' + errText(x) : ''}`;
    if (x.kind === 'file' && x.cls !== 'same') t += `<br>pierwsza różnica w linii ${x.line}`;
    if (x.how === 'arg') t += '<br>dopasowane po nazwie parametru';
    if (x.how === 'pos') t += '<br>dopasowane po kolejności';
    return t;
  }
  /** Symbol komórki: =, ≈ (w tolerancji), ≉, ≠, ✗, ref. */
  const sym = (x) => (x.ref ? 'ref' : OC[x.cls].sym);
  function cellCls(x) {
    const lv = x.ref ? 0 : level(x.cls);
    return x.ref ? 'na refc' : lv === 2 ? 'fail' : lv === 1 ? 'warn' : x.cls === 'skip' ? 'na' : 'pass';
  }

  // ------------------------------------------------------------------ widok
  V.wyjscia = (el) => {
    if (!S.results)
      return (el.innerHTML = CL.ViewsHelpers.emptyState(
        'Zgodność wyjść wszystkich buildów',
        'Tu pojawi się porównanie wyjść każdego buildu z buildem bazowym. Działa automatycznie, bez pisania testów.',
      ));
    const keys = okKeys();
    const c = summary();
    if (!c) {
      el.innerHTML = `<section class="band"><h1>Żaden build nie dał wyników</h1><p class="lede">Wszystkie buildy skończyły się błędem kompilacji albo wykonania. Szczegóły w zakładce <button class="lnk" data-go="porownanie">Porównanie</button>.</p></section>`;
      return;
    }
    const h = headline(c, keys.length);
    const refM = M(c.ref);
    const groups = S.results.variants
      .map((v, i) => ({ v, i, ks: keys.filter((k) => k.startsWith(v.id + '|')) }))
      .filter((g) => g.ks.length);
    el.innerHTML = `<section class="band">${CL.ViewsHelpers.staleNote()}
    <div class="head2"><div><h1>${esc(h.text)}</h1><p class="lede">Każdy build i każdy wariant powinien liczyć to samo. CortexLab porównuje wyjścia z buildem referencyjnym zawsze, także bez testów: liczby całkowite domyślnie <b>dokładnie</b>, a float z <b>tolerancją ustawioną osobno dla każdego wyjścia</b> (domyślnie względna 1e-5: VFMA zamiast VMUL + VADD, inna kolejność dodawania czy soft-float mieszczą się w niej). Wyjścia to wynik i obserwowane bufory mierzonej funkcji w każdym zestawie danych, <code>CL_OUTPUT</code> z własnego harnessu oraz tekst z <code>printf</code> i pliki z <code>fopen</code>.</p></div>
      <div class="row"><label class="fld" data-tip="Build, z którym porównujemy wszystkie pozostałe. Domyślnie pierwszy wariant bez optymalizacji (-O0).">Referencja <select id="oRef">${keys.map((k) => `<option value="${esc(k)}"${k === c.ref ? ' selected' : ''}>${esc(M(k).label)}</option>`).join('')}</select></label></div></div>
    ${c.empty ? emptyHelp() : ''}
    ${!c.empty && h.level ? causesHtml(c) : ''}
    ${!c.empty ? variantsPanel(c, groups) : ''}
    ${!c.empty ? matrixPanel(c, groups) : ''}
    ${c.checks.rows.length ? checksPanel(c, groups) : ''}
    <div class="panel" id="oprev">${previewHtml(c)}</div>
    ${sourcesPanel(refM)}
  </section>`;
    U.$('#oRef', el).onchange = (e) => {
      S.ref = e.target.value;
      A.render();
    };
    U.$$('[data-ocell]', el).forEach(
      (td) =>
        (td.onclick = () => {
          S.outSel = { key: td.dataset.ocell, row: +td.dataset.row };
          A.render();
        }),
    );
    bindPreview(el, c);
  };

  function emptyHelp() {
    return `<div class="callout warn"><b>Żaden build nie wysłał wyjść.</b> Tak jest, gdy mierzona funkcja nic nie zwraca i żaden bufor nie jest obserwowany, albo gdy własny harness nie woła <code>CL_OUTPUT</code>. Co zrobić:
    <ol><li>W zakładce <button class="lnk" data-go="kod">Kod</button>, w panelu „Co mierzymy”, zaznacz <b>obserwuj</b> przy buforze z wynikiem.</li>
    <li>W ręcznym harnessie dodaj np. <code>CL_OUTPUT_F32("wynik", y, n);</code> po <code>CL_BENCH_END</code>.</li>
    <li>Albo wypisz wyniki: <code>printf("%d\\n", x);</code> lub zapisz plik przez <code>fopen("wyniki.csv", "w")</code>. Tekst i pliki też są porównywane.</li></ol></div>`;
  }

  function causesHtml(c) {
    const kinds = new Set();
    for (const [, x] of c.cells) for (const y of x.row.values()) kinds.add(y.cls);
    const items = [];
    if (kinds.has('int') || kinds.has('text'))
      items.push(
        '<b>Liczby całkowite różnią się</b> tylko wtedy, gdy kod zależy od czegoś, czego standard C nie ustala: przepełnienie <code>int</code> ze znakiem (zestaw „wartości skrajne” łatwo je wywołuje), przesunięcie o ≥ 32 bity albo o liczbę ujemną, odczyt poza tablicą, niezainicjalizowana zmienna, aliasing przez wskaźniki różnych typów. Druga częsta przyczyna to zmienna zmieniana „z zewnątrz” (przerwanie, DMA) bez <code>volatile</code>: przy -O2 i <code>-flto</code> kompilator uznaje ją za stałą (przykład „Pułapka -flto”).',
      );
    if (kinds.has('shape'))
      items.push(
        '<b>Brak wyjścia albo inna długość</b>: warianty mają różne parametry (inna długość bufora wyjściowego) albo program zakończył się wcześniej.',
      );
    if (kinds.has('float'))
      items.push(
        '<b>Float różni się bardziej, niż pozwala tolerancja</b>: inny algorytm (np. <code>arm_sin_f32</code> z tablicy zamiast <code>sinf</code>, q15 zamiast float), <code>-Ofast</code>/<code>-ffast-math</code> (odwrotność zamiast dzielenia, zerowanie liczb subnormalnych) albo float zamiast double. Jeśli to zamierzone, zwiększ tolerancję tego wyjścia (podgląd niżej albo „Co mierzymy”).',
      );
    const lv = Math.max(...[...kinds].map(level));
    return `<div class="callout ${lv === 2 ? 'bad' : 'warn'}"><b>Skąd mogą się brać różnice</b><ol>${items.map((x) => `<li>${x}</li>`).join('')}</ol></div>`;
  }

  function variantsPanel(c, groups) {
    const ref = M(c.ref);
    return `<div class="panel"><h2>Warianty</h2><p class="sub">Najpierw konfiguracje jednego wariantu między sobą (ten sam kod, inne flagi i rdzenie), potem wariant względem referencji (inny kod, ten sam wynik?).</p>
    <div class="scroll"><table class="tbl"><thead><tr><th>wariant</th><th class="n">buildów</th><th>konfiguracje między sobą</th><th>względem ${esc(ref.label)}</th></tr></thead><tbody>${c.variants
      .map((v) => {
        const g = groups.find((x) => x.v.id === v.id);
        return `<tr><td><i class="sw" style="background:${SER[(g ? g.i : 0) % 8]}"></i>${esc(v.id)} · ${esc(g ? g.v.name : '')}</td><td class="n">${v.n}</td><td>${statusHtml(v.inner)}${v.innerBad.length ? ` <span class="muted">(${v.innerBad.map((k) => esc(M(k).c.label)).join(', ')} vs ${esc(M(v.ref).c.label)})</span>` : ''}</td><td>${v.ref === c.ref ? '<span class="muted">referencja</span>' : statusHtml(v.vsRef)}</td></tr>`;
      })
      .join('')}</tbody></table></div></div>`;
  }
  function statusHtml(cls) {
    const lv = level(cls);
    return `<span class="ost l${lv}"><b aria-hidden="true">${OC[cls].sym}</b> ${esc(OC[cls].label)}</span>`;
  }

  function matrixPanel(c, groups) {
    const sel = S.outSel || {};
    const cell = (k, i) => {
      const x = c.cells.get(k).row.get(i);
      if (!x) return '<td class="c na" data-tip="brak tego wyjścia">·</td>';
      return `<td class="c ${cellCls(x)}${sel.key === k && sel.row === i ? ' on' : ''}" data-ocell="${esc(k)}" data-row="${i}" data-tip="${esc(cellTip(x, c.rows[i]))}">${sym(x)}</td>`;
    };
    return `<div class="panel"><h2>Każde wyjście w każdym buildzie</h2><p class="sub">= identyczne bity · ≈ różnica w tolerancji wyjścia · ≉ float poza tolerancją · ≠ inne wartości lub tekst · ✗ brak wyjścia. Pod nazwą wyjścia jest jego kryterium. Kliknij komórkę, żeby zobaczyć wartości.</p>
    <div class="scroll"><table class="tmx"><thead><tr><th rowspan="2">wyjście</th>${groups.map((g) => `<th colspan="${g.ks.length}" class="vg" style="--c:${SER[g.i % 8]}">${esc(g.v.id)} · ${esc(g.v.name)}</th>`).join('')}</tr>
    <tr>${groups.map((g) => g.ks.map((k) => `<th class="cfg"><span>${esc(M(k).c.label)}</span></th>`).join('')).join('')}</tr></thead>
    <tbody>${c.rows.map((r, i) => `<tr><th class="tn">${esc(rowLabel(r))}${r.kind === 'out' ? `<small class="crit">${esc(r.type)} · ${esc(tolText(r.tol))}</small>` : ''}</th>${groups.map((g) => g.ks.map((k) => cell(k, i)).join('')).join('')}</tr>`).join('')}
    <tr class="outs"><th class="tn">cały build</th>${groups
      .map((g) =>
        g.ks
          .map((k) => {
            const x = c.cells.get(k);
            const lv = k === c.ref ? 0 : level(x.cls);
            return `<td class="c ${k === c.ref ? 'na refc' : lv === 2 ? 'fail' : lv === 1 ? 'warn' : 'pass'}" data-tip="${esc(k === c.ref ? 'referencja' : OC[x.cls].label)}">${k === c.ref ? 'ref' : OC[x.cls].sym}</td>`;
          })
          .join(''),
      )
      .join('')}</tr></tbody></table></div></div>`;
  }

  /** Etykieta sprawdzenia w obrębie buildu. */
  function checkLabel(r) {
    return r.kind === 'expect'
      ? `${r.label} = oczekiwana wartość`
      : `${r.label}${r.set ? ` · zestaw ${r.set + 1}` : ''} = ${r.ref || 'funkcja referencyjna'}`;
  }
  function checkCell(c, k, i) {
    const x = (c.checks.cells.get(k) || new Map()).get(i);
    if (!x) return '<td class="c na">·</td>';
    const tip = `${OC[x.cls].label}${x.why ? ': ' + x.why : ''}${x.tol ? '<br>kryterium: ' + tolText(x.tol) : ''}${x.diff ? '<br>najgorszy ' + errText(x) : ''}`;
    return `<td class="c ${cellCls(x)}" data-tip="${esc(tip)}">${sym(x)}</td>`;
  }
  /** Oczekiwane wartości i funkcja referencyjna w C: wynik w każdym buildzie. */
  function checksPanel(c, groups) {
    const rows = c.checks.rows.map((r, i) => ({ r, i })).sort((a, b) => a.r.order - b.r.order);
    return `<div class="panel"><h2>Oczekiwane wartości i funkcja referencyjna</h2><p class="sub">Sprawdzane w każdym buildzie osobno: wynik zestawu 1 z wartością wpisaną w „Co mierzymy” i wyniki każdego zestawu z funkcją referencyjną w C, liczoną na tych samych danych.</p>
    <div class="scroll"><table class="tmx"><thead><tr><th rowspan="2">sprawdzenie</th>${groups.map((g) => `<th colspan="${g.ks.length}" class="vg" style="--c:${SER[g.i % 8]}">${esc(g.v.id)} · ${esc(g.v.name)}</th>`).join('')}</tr>
    <tr>${groups.map((g) => g.ks.map((k) => `<th class="cfg"><span>${esc(M(k).c.label)}</span></th>`).join('')).join('')}</tr></thead>
    <tbody>${rows.map(({ r, i }) => `<tr><th class="tn">${esc(checkLabel(r))}</th>${groups.map((g) => g.ks.map((k) => checkCell(c, k, i)).join('')).join('')}</tr>`).join('')}</tbody></table></div></div>`;
  }

  // ------------------------------------------------------------------ podgląd wartości
  function pickSel(c) {
    const keys = okKeys();
    let sel = S.outSel;
    if (!sel || !keys.includes(sel.key) || !c.rows[sel.row]) {
      // domyślnie: najpoważniejsza różnica (najpierw całkowite), potem zaokrąglenia, na końcu identyczne
      let found = null;
      for (const cls of ['int', 'shape', 'text', 'float', 'round', 'same'])
        for (const [k, x] of c.cells)
          if (!found && k !== c.ref)
            for (const [i, y] of x.row) if (!found && y.cls === cls) found = { key: k, row: i };
      sel = found || { key: keys.find((k) => k !== c.ref) || c.ref, row: 0 };
      S.outSel = sel;
    }
    return sel;
  }
  function findOut(m, r, refName) {
    if (!m) return null;
    if (r.kind === 'file') return (m.run.files || []).find((f) => f.name === r.name) || null;
    const outs = m.run.outputs || [];
    return outs.find((o) => o.name === r.name) || outs.find((o) => o.name === refName) || null;
  }
  /** Parametr albo wynik w „Co mierzymy”, do którego należy wygenerowane wyjście (zmiana tolerancji). */
  function specTarget(base) {
    for (const call of (S.bench && S.bench.calls) || [])
      for (const o of H.observed(call))
        if (o.name === base)
          return {
            o,
            set: (t) => {
              if (o.arg < 0) call.retTol = t;
              else call.args[o.arg].tol = t;
            },
          };
    return null;
  }
  function tolEditor(r) {
    if (r.kind !== 'out' || !r.gen) return '';
    const tg = specTarget(r.base);
    if (!tg || tg.o.bytes)
      return r.tol
        ? `<p class="muted">Kryterium: ${esc(tolText(r.tol))} (bajty struktury porównujemy dokładnie).</p>`
        : '';
    const t = r.tol;
    const kinds = H.TOL_KINDS.filter(([k]) => k !== 'ulp' || isF(tg.o.type));
    return `<div class="row tolrow"><span class="muted">Kryterium dla <b>${esc(r.base)}</b> (każdy zestaw danych):</span>
      <select id="oTolK" aria-label="Rodzaj tolerancji" data-tip="${esc(TOL_HELP[t.kind])}">${kinds.map(([k, l]) => `<option value="${k}"${k === t.kind ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
      ${t.kind !== 'exact' ? `<input id="oTolV" class="sm" value="${esc(String(t.value))}" aria-label="Próg">` : ''}
      <span class="muted">to samo ustawienie co w „Co mierzymy”; zmiana nie wymaga kompilacji</span></div>`;
  }
  function previewHtml(c) {
    if (c.empty) return '<h2>Podgląd wyjść</h2><p class="muted">Brak wyjść do pokazania.</p>' + logsHtml(M(S.sel));
    const sel = pickSel(c);
    const r = c.rows[sel.row];
    const m = M(sel.key),
      ref = M(c.ref);
    const x = c.cells.get(sel.key).row.get(sel.row);
    const cur = x && x.name ? findOut(m, Object.assign({}, r, { name: x.name }), r.name) : findOut(m, r);
    const base = findOut(ref, r);
    const head = `<div class="head2"><h2>Podgląd: ${esc(rowLabel(r))}</h2><div class="row">
      <label class="fld">Wyjście <select id="oRow">${c.rows.map((q, i) => `<option value="${i}"${i === sel.row ? ' selected' : ''}>${esc(rowLabel(q))}</option>`).join('')}</select></label>
      <label class="fld">Build <select id="oKey">${okKeys()
        .map(
          (k) =>
            `<option value="${esc(k)}"${k === sel.key ? ' selected' : ''}>${esc(M(k).label)}${k === c.ref ? ' (referencja)' : ''}</option>`,
        )
        .join('')}</select></label>
      ${cur || base ? '<button class="btn" id="oCsv">Pobierz CSV</button>' : ''}</div></div>`;
    let body;
    if (r.kind === 'file') body = fileHtml(base, cur, m, ref, sel.key === c.ref);
    else if (!cur && !base) body = '<p class="muted">Ten build nie wysłał tego wyjścia.</p>';
    else body = valuesHtml(base, cur, m, ref, sel.key === c.ref, r);
    // plik i tekst printf nie mają values: notka o obcięciu dotyczy tylko wyjść z wartościami
    const cut = r.kind === 'file' ? null : [cur, base].find((o) => o && o.values && o.total > o.values.length);
    if (cut)
      body =
        `<p class="note">Wyjście ma ${U.fmt(cut.total)} wartości; emulator zapisuje, pokazuje i porównuje pierwsze ${U.fmt(cut.values.length)}.</p>` +
        body;
    return (
      head +
      tolEditor(r) +
      (x && !x.ref
        ? `<p>${statusHtml(x.cls)}${x.why ? ` <span class="muted">${esc(x.why)}</span>` : ''}${x.diff && x.err != null ? ` <span class="muted">· najgorszy ${esc(errText(x))}</span>` : ''}</p>`
        : '') +
      body +
      logsHtml(m)
    );
  }
  function valuesHtml(base, cur, m, ref, isRef, r) {
    const a = base ? base.values : [],
      b = cur ? cur.values : [];
    const n = Math.max(a.length, b.length);
    const type = (cur || base).type;
    const fl = /^f/.test(type);
    const tol = (r && r.tol) || { kind: 'exact' };
    // NaN o różnych bitach (inny werdykt niż „identyczne”) pokazane z bitami
    const show = (v) => (v == null ? '—' : fl ? (Number.isNaN(v) ? nanText(v, type) : fmtNum(v)) : U.fmt(v));
    const refMax = maxAbsOf(a);
    // błąd elementu w tej samej mierze co próg kryterium
    const errOf = (i) => {
      if (a[i] === b[i] || (Number.isNaN(a[i]) && Number.isNaN(b[i]))) return 0;
      const d = Math.abs(a[i] - b[i]);
      if (Number.isNaN(d)) return Infinity; // NaN wobec liczby: jak w compareVals
      if (tol.kind === 'rel') return refMax > 0 ? d / refMax : Infinity;
      if (tol.kind === 'ulp') return ulpDist(b[i], a[i], type);
      return d;
    };
    const over = (i, e) => (tol.kind === 'exact' ? !sameVal(a[i], b[i], type) : !(e <= tol.value));
    if (n === 1) {
      const d = b[0] - a[0];
      return `<div class="kpis sm"><div class="kpi"><span>Referencja · ${esc(ref.label)}</span><b>${esc(show(a[0]))}</b></div>${isRef ? '' : `<div class="kpi"><span>${esc(m.label)}</span><b>${esc(show(b[0]))}</b></div><div class="kpi"><span>Różnica</span><b>${d === 0 ? '0' : Number.isFinite(d) ? esc(fl ? d.toExponential(3) : U.fmt(d)) : '—'}</b><small>${esc(MEASURE[tol.kind])} = ${esc(num(errOf(0)))} · kryterium ${esc(tolText(tol))}</small></div>`}</div><p class="note">Wynik skalarny to jeden element${tol.kind === 'rel' ? '; błąd względny = |Δ| / |referencja|' : ''}.</p>`;
    }
    const vi = CL.ViewsHelpers.vIndex ? CL.ViewsHelpers.vIndex(m.v.id) : 0;
    const diffIdx = [];
    for (let i = 0; i < n && diffIdx.length < 2000; i++) if (!sameVal(a[i], b[i], type)) diffIdx.push(i);
    const lim = 200;
    const rows = [];
    // różne elementy od największego błędu (w mierze kryterium): od razu widać, co decyduje o werdykcie
    const showIdx = isRef
      ? [...Array(Math.min(n, lim)).keys()]
      : diffIdx.length
        ? diffIdx
            .map((i) => [i, errOf(i)])
            .sort((p, q) => q[1] - p[1] || p[0] - q[0])
            .slice(0, lim)
            .map((p) => p[0])
        : [...Array(Math.min(n, lim)).keys()];
    for (const i of showIdx) {
      const d = b[i] - a[i];
      const e = errOf(i);
      rows.push(
        `<tr${!isRef && !sameVal(a[i], b[i], type) ? ` class="diffrow${over(i, e) ? ' over' : ''}"` : ''}><td class="n">${i}</td><td class="n">${esc(show(a[i]))}</td>${isRef ? '' : `<td class="n">${esc(show(b[i]))}</td><td class="n">${a[i] === b[i] || !Number.isFinite(d) ? (a[i] === b[i] ? '0' : '—') : esc(fl ? d.toExponential(2) : U.fmt(d))}</td><td class="n">${esc(num(e))}</td>`}</tr>`,
      );
    }
    return `<div class="grid2"><div><h3>Wartości</h3><div class="fig sm" id="oChart"></div>${
      isRef
        ? ''
        : Ch.legend([
            { color: 'var(--faint)', label: 'referencja · ' + ref.label },
            { color: SER[vi % 8], label: m.label },
          ])
    }</div>
      ${isRef ? '' : `<div><h3>Różnica: build − referencja</h3><div class="fig sm" id="oDelta"></div></div>`}</div>
      <h3 class="mt">${isRef ? `Pierwsze ${Math.min(n, lim)} z ${U.fmt(n)} elementów` : diffIdx.length ? `${diffIdx.length >= 2000 ? 'Ponad 2000' : U.fmt(diffIdx.length)} z ${U.fmt(n)} elementów różnych, od największego błędu${diffIdx.length > lim ? ` (pokazuję ${lim})` : ''}` : `Wszystkie elementy identyczne (${U.pl(n, 'element', 'elementy', 'elementów')}${n > lim ? `, pokazuję pierwsze ${lim}` : ''})`}</h3>
      <div class="scroll tall"><table class="tbl"><thead><tr><th class="n" data-tip="Numer elementu wyjścia: 0 = pierwszy element bufora, wynik skalarny ma tylko element 0. To nie jest numer pomiaru ani zestawu danych.">element</th><th class="n">referencja</th>${isRef ? '' : `<th class="n">ten build</th><th class="n">Δ</th><th class="n" data-tip="${esc('Błąd elementu w tej samej mierze co próg kryterium: ' + TOL_HELP[tol.kind])}">błąd: ${esc(MEASURE[tol.kind])}</th>`}</tr></thead><tbody>${rows.join('')}</tbody></table></div>
      ${!isRef ? `<p class="note">Kryterium tego wyjścia: <b>${esc(tolText(tol))}</b>. Kolumna „błąd” liczy dokładnie tę miarę dla każdego elementu, więc pierwszy wiersz decyduje o werdykcie (wiersze ponad progiem są wyróżnione).${tol.kind === 'rel' ? ' Względna tolerancja odnosi się do największej wartości wyjścia, więc elementy bliskie zera nie dają sztucznie wielkich błędów.' : ''}</p>` : ''}`;
  }
  /** Największa skończona wartość bezwzględna (pętla: Math.max(...tablica) przy 2 × 100 000 elementów przepełnia stos). */
  function maxAbsOf(vals) {
    let mx = 0;
    for (const v of vals) if (Number.isFinite(v) && Math.abs(v) > mx) mx = Math.abs(v);
    return mx;
  }
  function fmtNum(v) {
    if (!Number.isFinite(v)) return String(v);
    if (v === 0) return Object.is(v, -0) ? '-0' : '0';
    const a = Math.abs(v);
    return a >= 1e6 || a < 1e-4 ? v.toExponential(6) : String(+v.toPrecision(9));
  }
  function fileHtml(base, cur, m, ref, isRef) {
    if (!cur && !base) return '<p class="muted">Ten build nie utworzył tego pliku.</p>';
    // pusty plik: zwykle program go nie zamknął (newlib trzyma dane w buforze do fclose albo fflush)
    const meta = (f) =>
      f
        ? f.size
          ? `${U.fmtB(f.size)}${f.truncated ? ', obcięty do 1 MiB' : ''}`
          : `pusty${f.name === 'stdout' || f.name === 'stderr' ? '' : ' (jeśli program coś zapisał, zamknij plik przez fclose: bez tego dane zostają w buforze)'}`
        : 'brak';
    if (isRef || !base || !cur || base.text === cur.text)
      return `<p class="muted">${esc((cur || base).name)}: ${meta(cur || base)}${!isRef && base && cur ? ', identyczny z referencją' : ''}</p><pre class="log ofile">${esc((cur || base).text.slice(0, 200000))}</pre>`;
    return `<p class="muted">Referencja ${meta(base)} · ten build ${meta(cur)}. Poniżej różnice (− referencja, + ten build).</p><div class="diff ofile">${U.diffHtml(base.text.slice(0, 200000), cur.text.slice(0, 200000), 2)}</div>`;
  }
  function logsHtml(m) {
    if (!m || !m.run || !m.run.logs || !m.run.logs.length) return '';
    return `<h3 class="mt">CL_LOG w ${esc(m.label)}</h3><pre class="log">${esc(m.run.logs.slice(0, 200).join('\n'))}</pre>`;
  }
  function bindPreview(el, c) {
    const r = U.$('#oRow', el),
      k = U.$('#oKey', el);
    if (r)
      r.onchange = () => {
        S.outSel = { key: S.outSel.key, row: +r.value };
        A.render();
      };
    if (k)
      k.onchange = () => {
        S.outSel = { key: k.value, row: S.outSel.row };
        A.render();
      };
    if (c.empty) return;
    const sel = S.outSel,
      row = c.rows[sel.row],
      m = M(sel.key),
      ref = M(c.ref);
    const tk = U.$('#oTolK', el),
      tv = U.$('#oTolV', el);
    const tg = row && row.kind === 'out' && specTarget(row.base);
    if (tk && tg) {
      const setTol = () => {
        const kind = tk.value;
        let value = tv && kind === row.tol.kind ? Number(String(tv.value).replace(',', '.')) : NaN;
        if (kind !== 'exact' && !(value >= 0))
          // domyślne wartości jak w konfiguratorze (views.js DEF_TOLV): double 1e-12, liczby całkowite ±1
          value =
            kind === row.tol.kind
              ? row.tol.value
              : kind === 'ulp'
                ? 16
                : kind === 'abs'
                  ? /^f/.test(row.type || '')
                    ? 1e-6
                    : 1
                  : row.type === 'f64'
                    ? 1e-12
                    : 1e-5;
        tg.set(kind === 'exact' ? { kind } : { kind, value });
        CL.ViewsHelpers.save();
        A.render();
      };
      tk.onchange = setTol;
      if (tv) tv.onchange = setTol;
    }
    const x = c.cells.get(sel.key).row.get(sel.row);
    const cur = x && x.name ? findOut(m, Object.assign({}, row, { name: x.name }), row.name) : findOut(m, row);
    const base = findOut(ref, row);
    const csv = U.$('#oCsv', el);
    if (csv)
      csv.onclick = () => {
        if (row.kind === 'file') {
          const f = cur || base;
          U.download(f.name.replace(/[^\w.-]+/g, '_'), f.text);
          return;
        }
        const a = base ? base.values : [],
          b = cur ? cur.values : [];
        const lines = ['element;referencja;build;roznica'];
        for (let i = 0; i < Math.max(a.length, b.length); i++)
          lines.push([i, a[i] ?? '', b[i] ?? '', a[i] != null && b[i] != null ? b[i] - a[i] : ''].join(';'));
        U.download((row.name + '_' + sel.key).replace(/[^\w.-]+/g, '_') + '.csv', lines.join('\n') + '\n', 'text/csv');
      };
    if (row.kind !== 'out' || !(cur || base)) return;
    const a = base ? base.values : [],
      b = cur ? cur.values : [];
    if (Math.max(a.length, b.length) < 2) return;
    const isRef = sel.key === c.ref;
    const vi = CL.ViewsHelpers.vIndex ? CL.ViewsHelpers.vIndex(m.v.id) : 0;
    const fmtTip = (v) => (/^f/.test((cur || base).type) ? fmtNum(v) : U.fmt(v));
    const series = isRef
      ? [{ label: 'referencja', color: SER[vi % 8], values: a }]
      : [
          { label: 'referencja', color: 'var(--faint)', values: a, dash: true },
          { label: m.label, color: SER[vi % 8], values: b },
        ];
    Ch.line(U.$('#oChart', el), series, {
      yLabel: 'wartość',
      xLabel: 'element wyjścia',
      tipFmt: fmtTip,
      fmt: axisFmt(a.concat(b)),
    });
    if (!isRef) {
      const d = b.map((v, i) => v - a[i]);
      Ch.line(U.$('#oDelta', el), [{ label: 'Δ', color: SER[vi % 8], values: d }], {
        yLabel: 'Δ',
        xLabel: 'element wyjścia',
        zero: true,
        tipFmt: (v) => (/^f/.test((cur || base).type) ? v.toExponential(3) : U.fmt(v)),
        fmt: axisFmt(d),
      });
    }
  }
  function axisFmt(vals) {
    const mx = maxAbsOf(vals);
    return (v) => (mx && (mx < 1e-3 || mx >= 1e6) ? v.toExponential(1) : U.fmt(v, mx < 10 ? 3 : mx < 1000 ? 1 : 0));
  }

  // ------------------------------------------------------------------ skąd są wyjścia
  function sourcesPanel(refM) {
    let lines = [];
    try {
      const v = S.variants.find((x) => x.id === refM.v.id) || S.variants[0];
      const main = S.manualMain || H.variantFiles(v, S.bench, S.tests, null).files['cl_main.c'];
      lines = main.split('\n').filter((l) => /CL_OUTPUT|printf|fopen|fwrite|fputs/.test(l));
    } catch (e) {
      /* bez listy */
    }
    return `<div class="panel"><h2>Skąd biorą się wyjścia</h2><p class="sub">Każdy build to prawdziwy kod ARM z kompilatora, wykonany instrukcja po instrukcji w emulatorze Cortex-M w przeglądarce. Nic nie jest kompilowane na PC. Program główny (harness <code>cl_main.c</code>, generowany z panelu „Co mierzymy” albo pisany ręcznie) wysyła wyniki do emulatora tymi liniami:</p>
    ${lines.length ? `<pre class="log">${esc(lines.map((l) => l.trim()).join('\n'))}</pre>` : '<p class="muted">Harness nie ma linii z <code>CL_OUTPUT</code>, <code>printf</code> ani <code>fopen</code>.</p>'}
    <p class="note">W ręcznym harnessie możesz dodać własne: <code>CL_OUTPUT_F32/I32/Q15/F64("nazwa", wsk, n)</code>, <code>printf</code> (stdout) i <code>fopen("plik.csv", "w")</code> + <code>fprintf</code>. GCC z newlib-nano: przy <code>%f</code> CortexLab sam dodaje <code>-u _printf_float</code>. Ostatnia linia bez <code>\\n</code> pojawi się dopiero po <code>fflush(stdout)</code>, a plik z <code>fopen</code> dopiero po <code>fclose</code> (bez niego zostaje pusty). Buildy demo (clang bez newlib) nie mają <code>printf</code>.</p></div>`;
  }

  Object.assign(CL.Outputs, {
    summary,
    headline,
    kpiHtml,
    alertHtml,
    rowLabel,
    errText,
    cellTip,
    sym,
    cellCls,
    checkLabel,
    checkCell,
    specs,
    okKeys,
    maxAbsOf,
  });
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
