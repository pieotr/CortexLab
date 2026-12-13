/* CortexLab — porównanie dwóch ELF-ów: co się zmieniło między buildami (np. -O2 i -O2 -funroll-loops, -O2 i -O3,
   GCC i clang, z LTO i bez, inny rdzeń). compare() działa bez DOM (testy w Node); widok to tryb porównania
   w zakładce ELF, a skrót „różnice” w tabeli buildów zakładki Porównanie otwiera go dla pary buildów. */
(function (CL) {
  'use strict';
  const ELF = CL.ELF,
    EA = CL.ElfAn;

  // ================================================================ formatowanie (bez CL.U: działa też w Node)
  const MINUS = '−';
  function esc(s) {
    return String(s == null ? '' : s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  }
  function fmt(n, d) {
    if (n == null || Number.isNaN(n)) return '–';
    d = d == null ? 0 : d;
    return Number(n).toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  const fmtB = (n) => (n == null ? '–' : Math.abs(n) >= 10240 ? fmt(n / 1024, 1) + ' KiB' : fmt(n) + ' B');
  /** Marks on a statically estimated function: what its estimate could not count exactly. */
  const estMarks = (f) => {
    const L = f.loops || [];
    const m = [];
    if (f.recursive)
      m.push(['rekurencja', 'Wywołanie rekurencyjne liczone raz (śledzone do końca tylko przy znanych argumentach).']);
    if (L.some((x) => x.trips && x.trips.kind === 'unknown' && !x.trips.capped))
      m.push([
        'zależne od danych',
        'Pętla, której liczba iteracji zależy od danych, liczona raz: rzeczywisty koszt może być wyższy.',
      ]);
    if (L.some((x) => x.trips && x.trips.capped))
      m.push([
        'górna granica',
        'Trzecia zagnieżdżona pętla zależna od rozmiaru liczona raz: N³ przebiegów byłoby tylko górną granicą.',
      ]);
    return m.map(([t, tip]) => ` · <span class="muted" data-tip="${esc(tip)}">${t}</span>`).join('');
  };
  /** Cycles: whole numbers when measured, one decimal for small estimates. */
  const fmtC = (x) => {
    if (x == null) return '–';
    if (Math.abs(x) >= 10) return fmt(Math.round(x));
    const r = Math.round(x * 10) / 10;
    return fmt(r, Number.isInteger(r) ? 0 : 1);
  };
  /** Signed size change: +96 B, −2,1 KiB. */
  const dB = (d) => (d > 0 ? '+' : d < 0 ? MINUS : '±') + fmtB(Math.abs(d));
  /** Relative change a → b as a signed percentage: −75%, +12%. */
  function dP(a, b) {
    if (!a) return b ? 'nowe' : '0%';
    const p = (100 * (b - a)) / a;
    const ap = Math.abs(p);
    const s = ap >= 9.95 ? fmt(ap) : fmt(ap, 1);
    if (s === '0' || s === '0,0') return '0%';
    return (p > 0 ? '+' : MINUS) + s + '%';
  }
  /** Polish plural: 1 iteracja, 2 iteracje, 5 iteracji. */
  function pl(n, one, few, many) {
    n = Math.abs(Math.round(n));
    if (n === 1) return one;
    const t = n % 10,
      h = n % 100;
    return t >= 2 && t <= 4 && !(h >= 12 && h <= 14) ? few : many;
  }
  const code = (s) => `<code>${esc(s)}</code>`;
  /** „cykli” after a number: 1 cykl, 2 cykle, 5 cykli, 2,5 cykla. */
  const cyk = (x) => {
    const r = Math.abs(x) >= 10 ? Math.round(x) : Math.round(x * 10) / 10;
    return Number.isInteger(r) ? pl(r, 'cykl', 'cykle', 'cykli') : 'cykla';
  };
  const arrow = (a, b, f) => `${(f || fmt)(a)} → ${(f || fmt)(b)}`;

  // ================================================================ klasy instrukcji
  const LD = new Set(['load', 'loadm', 'loadd', 'fpload', 'fploadd', 'fploadm', 'vld']);
  const ST = new Set(['store', 'storem', 'stored', 'fpstore', 'fpstored', 'fpstorem', 'vst']);
  const MULTI = new Set(['loadm', 'storem', 'fploadm', 'fpstorem']);
  const JUMP = { b: 1, cb: 1, bx: 1, ret: 1, ldrpc: 1, tb: 1 };
  const CALL = { bl: 1, blxr: 1 };
  const FP = new Set([
    'fpadd',
    'fpmul',
    'fparith',
    'fpmov',
    'fpcvt',
    'fpcmp',
    'fpmac',
    'fpdiv',
    'fpflag',
    'fpxfer',
    'fpxfer2',
  ]);
  // Armv7E-M DSP extension (SIMD on halfwords and bytes, saturating arithmetic, 16-bit MACs, SSAT16/USAT16).
  // Plain SSAT/USAT are base Armv7-M (also on M3): useful work in a loop, but not DSP.
  const SAT_RE = /^[su]sat$/;
  const DSP_RE =
    /^(?:[su]|q|sh|uh|uq)(?:add|sub|asx|sax)(?:8|16)$|^q(?:d)?(?:add|sub)$|^sml[as]l?dx?$|^smu[as]dx?$|^smla[bt][bt]$|^smlal[bt][bt]$|^smlaw[bt]$|^smul[bt][bt]$|^smulw[bt]$|^smml[as]r?$|^smmulr?$|^[su]sat16$|^[su]xta?b16$|^sel$|^usada?8$|^pkh(?:bt|tb)$/;

  /** Rows of the instruction mix, in display order. */
  const MIX = [
    { id: 'ins', label: 'wszystkie instrukcje' },
    { id: 'ld', label: 'odczyty z pamięci' },
    { id: 'st', label: 'zapisy do pamięci' },
    { id: 'sp', label: 'w tym stos (zmienne lokalne, rozlewanie rejestrów)' },
    { id: 'lit', label: 'stałe z pamięci (literal pool)' },
    { id: 'br', label: 'skoki i powroty' },
    { id: 'call', label: 'wywołania funkcji' },
    { id: 'mul', label: 'mnożenia (MUL, MLA, UMULL…)' },
    { id: 'div', label: 'dzielenia (SDIV, UDIV)' },
    { id: 'fp', label: 'FPU (float/double)' },
    { id: 'dsp', label: 'DSP i SIMD (SMLAD, QADD, SSAT16…)' },
    { id: 'mve', label: 'Helium (instrukcje wektorowe)' },
  ];
  const mix0 = () => Object.fromEntries(MIX.map((m) => [m.id, 0]));
  const stem = (ins) => ins.mn.replace(/\..*$/, '');

  /** Stack access: ldr/str relative to sp (or r7 in -O0 code with a frame pointer); push/pop are not counted. */
  function isStack(ins, fp7) {
    const c = ins.cls;
    if (!(LD.has(c) || ST.has(c)) || MULTI.has(c) || !ins.ar || !ins.ar.length) return false;
    return ins.ar[0] === 13 || (fp7 && ins.ar[0] === 7);
  }
  function tally(m, ins, fp7, w) {
    m.ins += w;
    const c = ins.cls;
    if (LD.has(c)) m.ld += w;
    else if (ST.has(c)) m.st += w;
    if (isStack(ins, fp7)) m.sp += w;
    if (ins.lit >= 0) m.lit += w;
    if (JUMP[ins.br]) m.br += w;
    else if (CALL[ins.br]) m.call += w;
    if (ins.vec) {
      m.mve += w;
      return;
    }
    if (DSP_RE.test(stem(ins))) m.dsp += w;
    else if (c === 'mul' || c === 'mac') m.mul += w;
    else if (c === 'div') m.div += w;
    else if (FP.has(c)) m.fp += w;
  }
  /** Useful work of an instruction for comparing loop bodies: data loads and stores (by words moved), arithmetic
   *  on data, calls. Loop control, stack traffic (-O0 locals, spills) and constant loads are not work. */
  function work(ins, fp7) {
    const c = ins.cls;
    if (CALL[ins.br]) return 1; // a call (e.g. __aeabi_fmul) stands for the operation it replaces
    if (JUMP[ins.br]) return 0;
    if (LD.has(c) || ST.has(c)) {
      if (ins.lit >= 0 || (ins.ar && ins.ar.length && (ins.ar[0] === 13 || (fp7 && ins.ar[0] === 7)))) return 0;
      return Math.max(1, ins.n || 0);
    }
    if (ins.vec) return 1;
    if (c === 'mul' || c === 'mac' || c === 'div' || FP.has(c) || DSP_RE.test(stem(ins)) || SAT_RE.test(stem(ins)))
      return 1;
    return 0;
  }
  /** Fallback work for loops without data instructions (s += i): everything but loop control. */
  function work2(ins) {
    if (JUMP[ins.br] || ins.cls === 'cmp' || ins.cls === 'it' || ins.cls === 'nop') return 0;
    return 1;
  }
  /** Vector lanes from the element size in MVE mnemonics (vldrw.u32 → 4, vldrh.s16 → 8, vldrb → 16). */
  function lanesOf(list) {
    let bits = 0;
    for (const ins of list) {
      if (!ins.vec) continue;
      const m = ins.mn.match(/\.[suif]?(8|16|32|64)\b/) || ins.mn.match(/^v(?:ld|st)r([bhwd])/);
      if (!m) continue;
      const b = { b: 8, h: 16, w: 32, d: 64 }[m[1]] || +m[1];
      if (b && (!bits || b > bits)) bits = b;
    }
    return bits ? 128 / bits : 0;
  }

  // ================================================================ biblioteki wywoływane z Twojego kodu
  const LIBM =
    'a?(sin|cos|tan)h?|atan2|exp(2|m1)?|log(2|10|1p)?|pow|sqrt|cbrt|hypot|fmod|floor|ceil|l?l?round|trunc|fabs|fmin|fmax|fma';
  // helper names as in the ELF analysis (run-time ABI helpers and their libgcc/compiler-rt names)
  const FAMILIES = [
    {
      // before the float/double families: these are calls also with an FPU (VCVT converts only 32-bit integers)
      id: 'softcvt',
      re: EA.SOFT.CVT64,
      label: 'konwersja long long ↔ float/double, funkcja także z FPU',
    },
    { id: 'softd', re: EA.SOFT.D, label: 'programowa arytmetyka double' },
    { id: 'softf', re: EA.SOFT.F, label: 'programowy float, bez FPU' },
    { id: 'div', re: EA.SOFT.DIV, label: 'programowe dzielenie' },
    {
      id: 'mem',
      re: /^(memcpy|memset|memmove|__aeabi_mem(cpy|set|move|clr)\d*)$/,
      label: 'kopiowanie albo zerowanie pamięci',
    },
    { id: 'libm', re: new RegExp(`^(${LIBM})f?$`), label: 'funkcje matematyczne' },
  ];
  const familyOf = (name) => FAMILIES.find((f) => f.re.test(name)) || null;
  const userish = (f) => f && (f.cat === 'user' || f.cat === 'unk');

  // ================================================================ dane jednego pliku
  /**
   * side: { name, A: analysis from ElfAn.analyze, run?: emulator run (stats, benches, funcs), size?, src?: sources,
   *         stamp?: comparison run, variant?, cfg?: configuration label, harness?, coreId?: core of a build }
   */
  function prep(side, ignore) {
    const A = side.A,
      elf = A.elf;
    const stats = A.dynamic && side.run && side.run.stats ? side.run.stats : null;
    const P = {
      side,
      name: side.name,
      A,
      elf,
      run: side.run || null,
      stats,
      dyn: !!stats,
      size: side.size || ELF.sizeStats(elf),
      core: EA.detectCore(elf),
      byName: new Map(),
      fd: new Map(),
    };
    const keyCache = new Map();
    P.lineKey = (addr) => {
      let k = keyCache.get(addr);
      if (k === undefined) {
        const lf = ELF.lineFor(elf, addr);
        const file = lf && lf.line ? EA.baseFile(lf.file) : '';
        // lines of a file whose source differs between A and B do not identify the same code
        k = file && !(ignore && (ignore.all || ignore.files.has(file))) ? file + ':' + lf.line : '';
        keyCache.set(addr, k);
      }
      return k;
    };
    // category of one instruction: by the source file of its C line (LTO moves user code into harness functions),
    // without line info by its function
    const fileCat = new Map();
    P.insCat = (ins, f) => {
      if (f.manual) return f.cat;
      const lf = ELF.lineFor(elf, ins.addr);
      if (!lf || !lf.line) return f.cat;
      let c = fileCat.get(lf.file);
      if (c === undefined) {
        const r = EA.classifyPath(lf.file);
        fileCat.set(lf.file, (c = r ? r.cat : 'user'));
      }
      return c;
    };
    for (const f of A.fns) if (!P.byName.has(f.name)) P.byName.set(f.name, f);
    for (const f of A.fns) for (const al of f.aliases) if (!P.byName.has(al)) P.byName.set(al, f);
    const st = (addr) => (stats ? stats.get(addr) : null);
    P.st = st;
    const calls = new Map();
    if (P.run && P.run.funcs) for (const x of P.run.funcs) calls.set(x.addr, x.calls);
    P.mix = { user: mix0(), all: mix0() };
    P.mixDyn = { user: mix0(), all: mix0() };
    P.why = { user: {}, all: {} };
    P.userBytes = 0;
    for (const f of A.fns) {
      const d = { mix: mix0(), mixDyn: mix0(), why: {}, sp: 0, spDyn: 0, insDyn: 0, lines: null };
      const sc = { user: { mix: mix0(), mixDyn: mix0(), why: {} } };
      const loopAtEntry = f.loops.some((L) => L.addr === f.addr);
      const e0 = st(f.addr);
      // executions: bl calls counted by the emulator, else entries into the first instruction
      d.execs = stats ? calls.get(f.addr) || (loopAtEntry ? null : e0 ? e0.n : 0) : null;
      for (const ins of f.list) {
        const u = userish({ cat: P.insCat(ins, f) });
        tally(d.mix, ins, f.fp7, 1);
        if (u) {
          tally(sc.user.mix, ins, f.fp7, 1);
          P.userBytes += ins.size;
        }
        const s = st(ins.addr);
        if (!s || !s.n) continue;
        tally(d.mixDyn, ins, f.fp7, s.n);
        if (u) tally(sc.user.mixDyn, ins, f.fp7, s.n);
        for (const k in s.why) {
          d.why[k] = (d.why[k] || 0) + s.why[k];
          if (u) sc.user.why[k] = (sc.user.why[k] || 0) + s.why[k];
        }
        if (s.br) {
          d.why.branch = (d.why.branch || 0) + s.br;
          if (u) sc.user.why.branch = (sc.user.why.branch || 0) + s.br;
        }
      }
      d.sp = d.mix.sp;
      d.spDyn = d.mixDyn.sp;
      d.insDyn = d.mixDyn.ins;
      P.fd.set(f, d);
      const add = (scope, x) => {
        for (const k in x.mix) P.mix[scope][k] += x.mix[k];
        for (const k in x.mixDyn) P.mixDyn[scope][k] += x.mixDyn[k];
        for (const k in x.why) P.why[scope][k] = (P.why[scope][k] || 0) + x.why[k];
      };
      add('all', d);
      add('user', sc.user);
    }
    // a loop entered at two places is found twice with the same body: keep the copy that counted more iterations
    const seen = new Map();
    for (const L of A.loops) {
      if (L.ins.length < 2) continue;
      const k = L.fn.addr + ':' + L.ins.length + ':' + L.ins[0].addr + ':' + L.ins[L.ins.length - 1].addr;
      const o = seen.get(k);
      if (!o || (L.iters || 0) > (o.iters || 0)) seen.set(k, L);
    }
    P.loops = [...seen.values()].map((L) => loopInfo(P, L));
    P.hasLines = A.fns.some((f) => f.cat !== 'lib' && f.dbg);
    P.opts = buildOpts(elf);
    P.benches = benchesOf(P.run);
    P.cyc = (f) => f.est; // replaced in compare() when both sides are measured
    return P;
  }

  /** Lines of a function's code: key (file:line) → instruction count; index over the whole ELF built lazily. */
  function fnLines(P, f) {
    const d = P.fd.get(f);
    if (d.lines) return d.lines;
    const m = new Map();
    for (const ins of f.list) {
      const k = P.lineKey(ins.addr);
      if (k) m.set(k, (m.get(k) || 0) + 1);
    }
    return (d.lines = m);
  }
  function lineIndex(P) {
    if (P._lix) return P._lix;
    const ix = new Map();
    for (const f of P.A.fns)
      for (const [k, n] of fnLines(P, f)) {
        let m = ix.get(k);
        if (!m) ix.set(k, (m = new Map()));
        m.set(f, (m.get(f) || 0) + n);
      }
    return (P._lix = ix);
  }

  function loopInfo(P, L) {
    const f = L.fn;
    const lines = new Set();
    let W = 0,
      W2 = 0,
      vec = 0,
      br = 0,
      brDyn = 0,
      sp = 0,
      spDyn = 0,
      bytes = 0,
      ld = 0,
      st = 0,
      user = 0,
      callEst = 0;
    for (const ins of L.ins) {
      const k = P.lineKey(ins.addr);
      if (k) lines.add(k);
      W += work(ins, f.fp7);
      W2 += work2(ins);
      if (ins.vec) vec++;
      bytes += ins.size;
      if (LD.has(ins.cls)) ld++;
      else if (ST.has(ins.cls)) st++;
      const s = P.st(ins.addr);
      if (JUMP[ins.br]) {
        br++;
        if (s) brDyn += s.n;
      }
      if (isStack(ins, f.fp7)) {
        sp++;
        if (s) spDyn += s.n;
      }
      if (userish({ cat: P.insCat(ins, f) })) user++;
      // static estimate of one iteration includes one call of each callee with the functions it calls
      if (ins.br === 'bl' && ins.target >= 0) {
        const t = P.A.byAddr.get(ins.target);
        if (t && t !== f) callEst += t.estIncl != null ? t.estIncl : t.est;
      }
    }
    return {
      L,
      fn: f,
      addr: L.addr,
      where: L.line ? EA.baseFile(L.line.file) + ':' + L.line.line : '',
      lines,
      W,
      W2,
      vec,
      lanes: vec ? lanesOf(L.ins) : 0,
      br,
      brDyn,
      sp,
      spDyn,
      ld,
      st,
      bytes,
      nIns: L.ins.length,
      depth: L.depth,
      inner: L.inner,
      iters: P.dyn ? L.iters : 0,
      cyc: P.dyn ? L.incl : 0,
      perIter: L.perIter ? L.perIter + callEst : 0,
      user: user * 2 >= L.ins.length,
      why: P.dyn ? L.why || {} : L.reasons || {},
      whyS: L.reasons || {}, // model of 4 iterations: when only one file has a profile, both sides use it
      calls: L.ins.filter((i) => CALL[i.br]).length,
    };
  }

  /** Compiler options recorded by GCC in DW_AT_producer of the user's compile units (clang records none). */
  function buildOpts(elf) {
    const units = (elf.units || []).filter((u) => u.producer);
    const own = units.filter((u) => !EA.classifyPath(u.name));
    const use = own.length ? own : units;
    const opts = new Set();
    let comp = '';
    for (const u of use) {
      const pi = EA.producerInfo(u);
      if (pi && !comp) comp = pi.comp;
      for (const t of u.producer.split(/\s+/))
        if (
          /^-/.test(t) &&
          !/^-(I|D|U|i(quote|system|prefix|withprefix\w*)|imacros|include|o$|M[DFTPG]?$|f(debug|file|macro)-prefix-map|g\w*$|std=)/.test(
            t,
          )
        )
          opts.add(t);
    }
    return { comp, set: opts, recorded: opts.size > 0 };
  }

  /** Benchmarks of a run by name; repeated runs of one benchmark: the fastest (warm) one, like the comparison tab. */
  function benchesOf(run) {
    const m = new Map();
    if (!run || !run.benches) return m;
    for (const b of run.benches) {
      const o = m.get(b.name);
      if (!o || b.cycles < o.cycles) m.set(b.name, b);
    }
    return m;
  }

  // ================================================================ dopasowanie funkcji
  const CLONE = [
    [/\.constprop/, 'kopia wyspecjalizowana dla stałych argumentów'],
    [/\.isra/, 'kopia z uproszczonymi argumentami (IPA-SRA)'],
    [/\.part/, 'część funkcji wydzielona przy częściowym wstawianiu (partial inlining)'],
    [/\.cold/, 'rzadko wykonywana część funkcji, przeniesiona osobno'],
    [/\.lto_priv/, 'kopia lokalna utworzona przez LTO'],
    [/\.(specialized|llvm)/, 'kopia wyspecjalizowana przez clanga'],
  ];
  const cloneWhy = (n) => (CLONE.find((c) => c[0].test(n)) || [0, 'kopia funkcji'])[1];

  function matchFns(pa, pb) {
    const pair = new Map();
    const usedB = new Set();
    const take = (fa, fb) => {
      pair.set(fa, fb);
      usedB.add(fb);
    };
    for (const fa of pa.A.fns) {
      let fb = pb.byName.get(fa.name);
      if (!fb || usedB.has(fb)) fb = fa.aliases.map((n) => pb.byName.get(n)).find((x) => x && !usedB.has(x));
      if (fb && !usedB.has(fb)) take(fa, fb);
    }
    // same name without the compiler's clone suffix: foo ↔ foo.constprop.0, foo.lto_priv.0
    const rest = new Map();
    for (const fb of pb.A.fns)
      if (!usedB.has(fb)) {
        if (!rest.has(fb.base)) rest.set(fb.base, []);
        rest.get(fb.base).push(fb);
      }
    for (const fa of pa.A.fns) {
      if (pair.has(fa)) continue;
      const c = (rest.get(fa.base) || []).filter((x) => !usedB.has(x));
      if (!c.length) continue;
      c.sort((x, y) => Math.abs(x.size - fa.size) - Math.abs(y.size - fa.size));
      take(fa, c[0]);
    }
    const rows = [];
    const row = (fa, fb) => {
      const da = fa ? pa.fd.get(fa) : null,
        db = fb ? pb.fd.get(fb) : null;
      const f = fb || fa;
      return {
        name: fa && fb && fa.name !== fb.name ? `${fa.name} → ${fb.name}` : f.name,
        a: fa,
        b: fb,
        cat: f.cat,
        st: !fa ? 'added' : !fb ? 'removed' : 'changed',
        how: '',
        into: [],
        sizeA: fa ? fa.size : 0,
        sizeB: fb ? fb.size : 0,
        insA: fa ? fa.nIns : 0,
        insB: fb ? fb.nIns : 0,
        cycA: fa ? pa.cyc(fa) : 0,
        cycB: fb ? pb.cyc(fb) : 0,
        exA: da ? da.execs : null,
        exB: db ? db.execs : null,
        spA: da ? (pa.dyn ? da.spDyn : da.sp) : 0,
        spB: db ? (pb.dyn ? db.spDyn : db.sp) : 0,
        loopsA: fa ? fa.loops.length : 0,
        loopsB: fb ? fb.loops.length : 0,
      };
    };
    for (const [fa, fb] of pair) {
      const r = row(fa, fb);
      if (fa.name !== fb.name && fa.base === fb.base && fa.name !== fb.base) r.how = 'renamed';
      else if (fa.name !== fb.name) r.how = fb.name !== fb.base ? 'clone' : 'renamed';
      const same = fa.size === fb.size && fa.nIns === fb.nIns && Math.abs(r.cycA - r.cycB) <= 0.01 * (r.cycA || 1);
      if (same) r.st = 'same';
      rows.push(r);
    }
    // removed: inlined into other functions (its source lines now live there) or dropped
    const callersA = new Map();
    for (const f of pa.A.fns)
      for (const c of f.calls) {
        if (!callersA.has(c.target)) callersA.set(c.target, new Set());
        callersA.get(c.target).add(f);
      }
    for (const fa of pa.A.fns) {
      if (pair.has(fa)) continue;
      const r = row(fa, null);
      const into = inlineTargets(pa, pb, fa, callersA.get(fa.addr), pair);
      r.how = into.length ? 'inline' : 'gone';
      r.into = into;
      r.callers = [...(callersA.get(fa.addr) || [])].map((f) => f.name);
      rows.push(r);
    }
    for (const fb of pb.A.fns) {
      if (usedB.has(fb)) continue;
      const r = row(null, fb);
      if (fb.name !== fb.base && (pa.byName.has(fb.base) || pb.byName.has(fb.base))) {
        r.how = 'clone';
        r.of = fb.base;
      } else if (!userish(fb)) r.how = 'lib';
      else r.how = 'new';
      rows.push(r);
    }
    return { rows, pair };
  }

  /** Functions of B that took over the code of fa: with line info, the ones holding its source lines; without it,
   *  callers of fa in A that exist in B and no longer call it. */
  function inlineTargets(pa, pb, fa, callers, pair) {
    const own = fnLines(pa, fa);
    if (own.size && pb.hasLines) {
      const ixA = lineIndex(pa),
        ixB = lineIndex(pb);
      const score = new Map();
      for (const [k] of own) {
        // lines shared with other functions in A (macros, inline helpers from headers) say nothing
        if ((ixA.get(k) || new Map()).size > 1) continue;
        for (const [fb, n] of ixB.get(k) || []) score.set(fb, (score.get(fb) || 0) + n);
      }
      // the user's own functions first, then main, then unit tests of the harness
      const rank = (f) => (userish(f) ? 0 : /^cl_test_/.test(f.name) ? 2 : 1);
      return [...score.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || b[1] - a[1]).map(([f]) => f.name);
    }
    const out = [];
    for (const c of callers || []) {
      const cb = pair.get(c);
      if (!cb) continue;
      if (!cb.calls.some((x) => x.name === fa.name || ELF.baseName(x.name) === fa.base)) out.push(cb.name);
    }
    return out;
  }

  // ================================================================ dopasowanie pętli
  function jaccard(a, b) {
    if (!a.size || !b.size) return 0;
    let n = 0;
    for (const x of a) if (b.has(x)) n++;
    return n / (a.size + b.size - n);
  }

  /** Groups of loops that are the same source loop: by shared C lines (across functions, so a loop of an inlined
   *  function is found in its caller), without line info by position inside the same function. */
  function matchLoops(pa, pb, pair) {
    const sameFn = (x, y) => pair.get(x.fn) === y.fn;
    const score = (x, y) => {
      const j = jaccard(x.lines, y.lines);
      if (j < 0.5) return 0;
      return j + (sameFn(x, y) ? 0.3 : 0) + (x.inner === y.inner ? 0.2 : 0) + (x.depth === y.depth ? 0.05 : 0);
    };
    const best = new Map(); // y → x
    const byLine = new Map();
    for (const x of pa.loops)
      for (const k of x.lines) {
        if (!byLine.has(k)) byLine.set(k, new Set());
        byLine.get(k).add(x);
      }
    for (const y of pb.loops) {
      const cand = new Set();
      for (const k of y.lines) for (const x of byLine.get(k) || []) cand.add(x);
      let bx = null,
        bs = 0;
      for (const x of cand) {
        const s = score(x, y);
        if (s > bs || (s === bs && bx && Math.abs(x.addr - y.addr) < Math.abs(bx.addr - y.addr))) {
          bs = s;
          bx = x;
        }
      }
      if (bx) best.set(y, bx);
    }
    // without line info: loops of a function pair in address order, inner loops with inner loops
    for (const [fa, fb] of pair) {
      const xs = pa.loops.filter((x) => x.fn === fa && !x.lines.size);
      const ys = pb.loops.filter((y) => y.fn === fb && !y.lines.size && !best.has(y));
      if (!xs.length || !ys.length) continue;
      for (const inner of [true, false]) {
        const a = xs.filter((x) => x.inner === inner),
          b = ys.filter((y) => y.inner === inner);
        b.forEach((y, i) => {
          if (a.length) best.set(y, a[Math.min(i, a.length - 1)]);
        });
      }
    }
    // groups (union-find): each B loop with its best A loop
    const gOf = new Map();
    const join = (x, y) => {
      const g1 = gOf.get(x),
        g2 = gOf.get(y);
      if (g1 && g2 && g1 !== g2) {
        for (const p of g2.as) {
          g1.as.add(p);
          gOf.set(p, g1);
        }
        for (const q of g2.bs) {
          g1.bs.add(q);
          gOf.set(q, g1);
        }
        return;
      }
      const g = g1 || g2 || { as: new Set(), bs: new Set() };
      g.as.add(x);
      g.bs.add(y);
      gOf.set(x, g);
      gOf.set(y, g);
    };
    for (const [y, x] of best) join(x, y);
    // an A loop nobody picked: its best B loop (a loop that is no longer unrolled has one copy in B for two in A)
    for (const x of pa.loops) {
      if (gOf.has(x) || !x.lines.size) continue;
      let by = null,
        bs = 0;
      for (const y of pb.loops) {
        const s = score(x, y);
        if (s > bs) {
          bs = s;
          by = y;
        }
      }
      if (by) join(x, by);
    }
    // leftovers whose lines are a part of a loop in the same function: versions of one loop (unswitching splits
    // a loop with an if into one loop per branch) and remainder loops
    const cont = (p, q) => {
      if (!p.lines.size || !q.lines.size) return 0;
      let n = 0;
      for (const k of p.lines) if (q.lines.has(k)) n++;
      return n / Math.min(p.lines.size, q.lines.size);
    };
    const near = (z, list, ok) =>
      list.filter((w) => ok(w) && w.inner === z.inner && cont(z, w) >= 0.8).sort((p, q) => cont(z, q) - cont(z, p))[0];
    for (const y of pb.loops) {
      if (gOf.has(y)) continue;
      const x = near(y, pa.loops, (x) => sameFn(x, y));
      if (x) join(x, y);
    }
    for (const x of pa.loops) {
      if (gOf.has(x)) continue;
      const y = near(x, pb.loops, (y) => sameFn(x, y));
      if (y) join(x, y);
    }
    // groups at the same C line in the same functions are one source loop (an outer loop unrolled ×2 has two copies
    // of its inner loop): merge them
    const groups = [];
    const byKey = new Map();
    for (const g of new Set(gOf.values())) {
      const xs = [...g.as],
        ys = [...g.bs];
      const w = xs.map((x) => x.where).filter(Boolean)[0];
      const key = w
        ? [xs.map((x) => x.fn.name).sort()[0], w, xs[0].inner, ys.map((y) => y.fn.name).sort()[0]].join('|')
        : null;
      const prev = key && byKey.get(key);
      if (prev) {
        xs.forEach((x) => prev.as.add(x));
        ys.forEach((y) => prev.bs.add(y));
      } else {
        if (key) byKey.set(key, g);
        groups.push(g);
      }
    }
    const out = groups.map((g) => loopGroup(pa, pb, [...g.as], [...g.bs]));
    for (const x of pa.loops) if (!gOf.has(x)) out.push(loopGroup(pa, pb, [x], []));
    for (const y of pb.loops) if (!gOf.has(y)) out.push(loopGroup(pa, pb, [], [y]));
    return out;
  }

  /** Several loops with different C lines: versions of one source loop (one per branch of an if). */
  function versions(xs) {
    for (let i = 0; i < xs.length; i++)
      for (let j = i + 1; j < xs.length; j++)
        if (xs[i].lines.size && xs[j].lines.size && jaccard(xs[i].lines, xs[j].lines) < 0.8) return true;
    return false;
  }

  /** One source loop in A and B: unrolling, vectorisation, versions, iterations, cost per original iteration. */
  function loopGroup(pa, pb, as, bs) {
    const main = (P, xs) =>
      xs.slice().sort((p, q) => (P.dyn ? q.cyc - p.cyc : 0) || q.W - p.W || q.nIns - p.nIns)[0] || null;
    const xa = main(pa, as),
      yb = main(pb, bs);
    const g = { as, bs, a: xa, b: yb, kind: !xa ? 'new' : !yb ? 'gone' : 'same', factor: 1 };
    const sum = (xs, k) => xs.reduce((s, x) => s + x[k], 0);
    g.itersA = sum(as, 'iters');
    g.itersB = sum(bs, 'iters');
    g.cycA = sum(as, 'cyc');
    g.cycB = sum(bs, 'cyc');
    g.brA = sum(as, 'brDyn');
    g.brB = sum(bs, 'brDyn');
    g.spA = sum(as, 'spDyn');
    g.spB = sum(bs, 'spDyn');
    if (!xa || !yb) return g;
    const dyn = pa.dyn && pb.dyn && g.itersA > 0 && g.itersB > 0;
    let wa = xa.W,
      wb = yb.W;
    if (!wa || !wb) {
      wa = xa.W2;
      wb = yb.W2;
    }
    const ks = wa && wb ? wb / wa : 1;
    // iterations: of all copies (an unrolled outer loop duplicates the inner one) or of the main loops (a remainder
    // loop that ran a few times); the ratio closer to the ratio of the loop bodies wins
    const kdSum = dyn ? g.itersA / g.itersB : 0;
    const kdMain = dyn && xa.iters && yb.iters ? xa.iters / yb.iters : 0;
    const lg = (v) => Math.abs(Math.log(v / ks));
    const kd = !dyn ? 0 : !kdMain ? kdSum : lg(kdMain) < lg(kdSum) ? kdMain : kdSum;
    g.ks = ks;
    g.kd = kd;
    const near = (k) => (Math.abs(k - Math.round(k)) <= 0.12 * Math.round(k) ? Math.round(k) : k);
    // iteration counts are the better measure when both runs did the same work in the same function; a loop moved
    // into another function by inlining counts different calls in A and B, so then only the loop bodies tell
    const useD = dyn && xa.fn.base === yb.fn.base;
    const ifs = (x) => x.L.ifs || 0;
    if (yb.vec && !xa.vec) {
      g.kind = 'vec';
      g.factor = useD && kd >= 1.5 ? near(kd) : yb.lanes || 0;
    } else if (xa.vec && !yb.vec) {
      g.kind = 'unvec';
      g.factor = useD && kd <= 0.67 ? near(1 / kd) : xa.lanes || 0;
    } else if (
      versions(bs) &&
      bs.length > as.length &&
      (useD ? Math.abs(kdSum - 1) < 0.15 : !dyn && ifs(xa) > 0 && bs.every((y) => ifs(y) < ifs(xa)))
    ) {
      g.kind = 'split';
      g.factor = bs.length;
    } else if (
      versions(as) &&
      as.length > bs.length &&
      (useD ? Math.abs(kdSum - 1) < 0.15 : !dyn && ifs(yb) > 0 && as.every((x) => ifs(x) < ifs(yb)))
    ) {
      g.kind = 'merge';
      g.factor = as.length;
    } else if (useD) {
      if (kd >= 1.5 && ks >= 1.25) {
        g.kind = 'unroll';
        g.factor = near(kd);
      } else if (kd <= 0.67 && ks <= 0.8) {
        g.kind = 'roll';
        g.factor = near(1 / kd);
      } else if (kdSum > 1.11 || kdSum < 0.9) g.kind = 'iters';
    } else if (ks >= 1.7) {
      g.kind = 'unroll';
      g.factor = Math.round(ks);
    } else if (ks <= 1 / 1.7) {
      g.kind = 'roll';
      g.factor = Math.round(1 / ks);
    }
    // cycles per iteration of the original (less unrolled) loop
    const fa = g.kind === 'roll' || g.kind === 'unvec' ? g.factor || 1 : 1;
    const fb = g.kind === 'unroll' || g.kind === 'vec' ? g.factor || 1 : 1;
    g.fa = fa;
    g.fb = fb;
    g.cpiA = (dyn ? g.cycA / g.itersA : xa.perIter) / fa;
    g.cpiB = (dyn ? g.cycB / g.itersB : yb.perIter) / fb;
    g.dynIt = dyn;
    return g;
  }

  // ================================================================ wywołania bibliotek z Twojego kodu
  function libCalls(P) {
    const m = new Map();
    for (const f of P.A.fns) {
      if (!userish(f)) continue;
      for (const c of f.calls) {
        const t = P.A.byAddr.get(c.target);
        if (t && (userish(t) || t.cat === 'harness')) continue;
        const name = t ? t.name : c.name || '0x' + (c.target >>> 0).toString(16);
        let r = m.get(name);
        if (!r)
          m.set(
            name,
            (r = { name, cat: t ? t.cat : 'unk', sites: 0, dyn: 0, callers: new Map(), size: t ? t.size : 0 }),
          );
        r.sites++;
        const s = P.st(c.addr);
        const n = s ? s.n : 0;
        r.dyn += n;
        r.callers.set(f.name, (r.callers.get(f.name) || 0) + (P.dyn ? n : 1));
      }
    }
    return m;
  }

  // ================================================================ porównanie
  /**
   * Compares two analysed ELF files. a, b: see prep(). Returns
   * { a, b, dyn, notes, fns, loops, calls, mix, stalls, size, cats, bench, findings }.
   */
  function compare(a, b, opts) {
    opts = opts || {};
    const srcDiff = sourcesDiffer(a, b);
    const pa = prep(a, srcDiff),
      pb = prep(b, srcDiff);
    // measured cycles only when both runs were measured; otherwise the static estimate of both
    const dyn = pa.dyn && pb.dyn;
    if (dyn) pa.cyc = pb.cyc = (f) => f.dyn;
    const { rows, pair } = matchFns(pa, pb);
    const loops = matchLoops(pa, pb, pair);
    const R = { a: pa, b: pb, dyn, fns: rows, loops, pair, srcDiff };
    // dynamic data of both sides from one benchmark measurement (else the whole run)
    R.window = dyn && a.win && b.win && a.win.name === b.win.name ? a.win : null;
    R.calls = mergeCalls(libCalls(pa), libCalls(pb));
    R.mix = { user: [], all: [] };
    for (const scope of ['user', 'all'])
      R.mix[scope] = MIX.map((m) => ({
        id: m.id,
        label: m.label,
        a: pa.mix[scope][m.id],
        b: pb.mix[scope][m.id],
        da: dyn ? pa.mixDyn[scope][m.id] : null,
        db: dyn ? pb.mixDyn[scope][m.id] : null,
      }));
    R.stalls = dyn ? stallRows(pa, pb) : null;
    R.size = sizeRows(pa, pb);
    R.cats = EA.CATS.map((c) => ({
      id: c.id,
      label: c.label,
      color: c.color,
      sizeA: pa.A.cats[c.id].size,
      sizeB: pb.A.cats[c.id].size,
      nA: pa.A.cats[c.id].n,
      nB: pb.A.cats[c.id].n,
      cycA: dyn ? pa.A.cats[c.id].dyn : null,
      cycB: dyn ? pb.A.cats[c.id].dyn : null,
    })).filter((c) => c.nA || c.nB);
    R.bench = benchRows(pa, pb, opts.bench);
    R.notes = notes(pa, pb, R, opts);
    R.findings = findings(R, opts);
    R.flags = flagDiff(pa, pb);
    return R;
  }

  /** Files whose source text differs between A and B (variants of the code), or all files when unknown. */
  function sourcesDiffer(a, b) {
    const out = { all: false, files: new Set() };
    const sa = a.src,
      sb = b.src;
    if (sa && sb && sa.size && sb.size) {
      let common = 0;
      for (const [k, t] of sa)
        if (sb.has(k)) {
          common++;
          if (sb.get(k) !== t) out.files.add(EA.baseFile(k));
        }
      if (common) return out;
    }
    out.all = !!(a.variant && b.variant && a.variant !== b.variant);
    return out;
  }

  function mergeCalls(ma, mb) {
    const names = new Set([...ma.keys(), ...mb.keys()]);
    return [...names]
      .map((n) => {
        const x = ma.get(n),
          y = mb.get(n);
        return {
          name: n,
          cat: (y || x).cat,
          fam: familyOf(n),
          sitesA: x ? x.sites : 0,
          sitesB: y ? y.sites : 0,
          dynA: x ? x.dyn : 0,
          dynB: y ? y.dyn : 0,
          callersA: x ? x.callers : new Map(),
          callersB: y ? y.callers : new Map(),
        };
      })
      .sort(
        (p, q) => Math.abs(q.sitesB - q.sitesA) - Math.abs(p.sitesB - p.sitesA) || q.dynB + q.dynA - p.dynB - p.dynA,
      );
  }

  function stallRows(pa, pb) {
    const scope = 'all';
    const ka = pa.why[scope],
      kb = pb.why[scope];
    const keys = [...new Set([...Object.keys(ka), ...Object.keys(kb)])];
    const tot = (P) => P.A.totDyn;
    const stA = Object.values(ka).reduce((s, v) => s + v, 0),
      stB = Object.values(kb).reduce((s, v) => s + v, 0);
    return {
      totA: tot(pa),
      totB: tot(pb),
      execA: tot(pa) - stA,
      execB: tot(pb) - stB,
      rows: keys.map((k) => ({ id: k, a: ka[k] || 0, b: kb[k] || 0 })).sort((p, q) => q.a + q.b - p.a - p.b),
    };
  }

  function sizeRows(pa, pb) {
    const sa = pa.size,
      sb = pb.size;
    const secs = new Map();
    for (const [k, S] of [
      ['a', sa],
      ['b', sb],
    ])
      for (const s of S.sections) {
        const r = secs.get(s.name) || { name: s.name, cat: s.cat, a: 0, b: 0 };
        r[k] += s.size;
        secs.set(s.name, r);
      }
    return {
      flashA: sa.flash,
      flashB: sb.flash,
      ramA: sa.ram,
      ramB: sb.ram,
      cat: ['text', 'rodata', 'data', 'bss'].map((k) => ({ id: k, a: sa.cat[k], b: sb.cat[k] })),
      sections: [...secs.values()].sort((p, q) => Math.abs(q.b - q.a) - Math.abs(p.b - p.a) || q.b - p.b),
    };
  }

  function benchRows(pa, pb, pick) {
    const rows = [];
    for (const [name, x] of pa.benches) {
      const y = pb.benches.get(name);
      if (y)
        rows.push({
          name,
          a: x.cycles,
          b: y.cycles,
          insA: x.ins,
          insB: y.ins,
          stA: (x.stall || 0) + (x.branch || 0),
          stB: (y.stall || 0) + (y.branch || 0),
        });
    }
    const main = rows.find((r) => r.name === pick) || rows[0] || null;
    return {
      rows,
      main,
      onlyA: [...pa.benches.keys()].filter((n) => !pb.benches.has(n)),
      onlyB: [...pb.benches.keys()].filter((n) => !pa.benches.has(n)),
    };
  }

  function flagDiff(pa, pb) {
    const A = pa.opts.set,
      B = pb.opts.set;
    return {
      recorded: pa.opts.recorded && pb.opts.recorded,
      added: [...B].filter((t) => !A.has(t)),
      removed: [...A].filter((t) => !B.has(t)),
      compA: pa.opts.comp,
      compB: pb.opts.comp,
    };
  }

  // ================================================================ czy porównanie jest miarodajne
  /** What the measured numbers cover: one benchmark measurement, or the whole run when the files share none. */
  function measuredWhere(R) {
    const w = R.window;
    if (w)
      return ` w pomiarze benchmarku „${esc(w.name)}”: ${w.scope === 'call' ? 'samo wywołanie funkcji z funkcjami, które wywołuje' : 'całe okno pomiaru'}; funkcje, pętle, przestoje i kategorie liczą tylko ten pomiar, bez startu programu, przygotowania danych i testów`;
    return ' dla całego przebiegu programu (start, przygotowanie danych, benchmarki i testy), bo pliki nie mają wspólnego benchmarku';
  }
  function notes(pa, pb, R, opts) {
    const out = [];
    const ca = pa.core,
      cb = pb.core;
    // a build of the comparison names its core's model; a loaded file the CPU recorded in .ARM.attributes
    const nm = (P) => (P.side.coreId || !P.core.name ? P.A.core.name : P.core.name);
    const nameA = nm(pa),
      nameB = nm(pb);
    if (nameA !== nameB || pa.A.core.id !== pb.A.core.id) {
      const isaA = /v6/.test(ca.arch || pa.A.core.arch || ''),
        isaB = /v6/.test(cb.arch || pb.A.core.arch || '');
      out.push({
        lvl: 'bad',
        id: 'core',
        html: `<b>Różne rdzenie: ${esc(nameA)} i ${esc(nameB)}.</b> Cykle zależą od potoku rdzenia${isaA !== isaB ? ', a zestaw instrukcji jest inny (Armv6-M to prawie sam Thumb-1: bez sprzętowego dzielenia, IT i MLA, a z instrukcji 32-bitowych ma tylko BL, MRS, MSR i bariery)' : ''}: różnice w kodzie i w cyklach wynikają w dużej części z rdzenia, nie z opcji kompilacji. Rozmiary porównuj spokojnie, cykle z zastrzeżeniem.`,
      });
    }
    if (pa.dyn !== pb.dyn)
      out.push({
        lvl: 'warn',
        id: 'mixed',
        html: `<b>Tylko ${pa.dyn ? 'A' : 'B'} ma profil z emulatora.</b> Zmierzonych cykli nie porównuję ze szacunkiem: wszystkie cykle w porównaniu to szacunek statyczny obu plików.${(pa.dyn ? pb : pa).side.harness ? ` Kliknij „profiluj ${pa.dyn ? 'B' : 'A'}”, żeby porównać pomiary.` : ''}`,
      });
    else if (!R.dyn)
      out.push({
        lvl: 'info',
        id: 'static',
        html: `<b>Cykle to szacunek statyczny</b>, bez uruchamiania: jedno wywołanie każdej funkcji; liczba iteracji pętli z kodu, a gdy zależy od rozmiaru danych (argument, wartość z pamięci) – dla rozmiaru ${pa.A.iters}; pętla zależna od danych liczona raz (zaniżenie, gdy w rzeczywistości kręci się wiele razy), a trzecia zagnieżdżona pętla zależna od rozmiaru też raz (pełne N³ byłoby tylko górną granicą); wywołanie rekurencyjne liczone raz, chyba że argumenty są znane – wtedy rekurencja jest śledzona do końca. Pokazuje kierunek zmian, nie czas programu. Liczby iteracji i wykonań są znane tylko z przebiegu w emulatorze.`,
      });
    else {
      const sameRun = pa.side.stamp && pa.side.stamp === pb.side.stamp;
      out.push(
        sameRun
          ? {
              lvl: 'good',
              id: 'measured',
              html: `<b>Cykle zmierzone w emulatorze${measuredWhere(R)}.</b> Oba buildy pochodzą z tego samego porównania: te same testy i benchmarki, te same dane wejściowe.${pa.side.variant && pb.side.variant && pa.side.variant !== pb.side.variant ? ` Warianty kodu są różne (${esc(pa.side.variant)} i ${esc(pb.side.variant)}): różnice wynikają z kodu i z opcji.` : ''}`,
            }
          : {
              lvl: 'warn',
              id: 'inputs',
              html: `<b>Cykle zmierzone w emulatorze${measuredWhere(R)}, ale nie wiem, czy oba programy dostały te same dane wejściowe</b> (pliki z różnych przebiegów). Porównuj cykle tylko wtedy, gdy program i jego dane są te same.`,
            },
      );
      const bad = R.loops.filter((g) => g.kind === 'iters' && userish(g.a.fn));
      if (bad.length) {
        const g = bad.sort((p, q) => q.cycA + q.cycB - p.cycA - p.cycB)[0];
        out.push({
          lvl: 'warn',
          id: 'iters',
          html: `<b>Pętla w ${code(g.a.fn.name)} wykonała się inną liczbę razy (${arrow(g.itersA, g.itersB)}), choć nie jest rozwinięta.</b> Przebiegi miały inne dane wejściowe, inny warunek pętli albo inny kod: porównanie cykli całego programu jest wtedy niemiarodajne.`,
        });
      }
      if (R.bench.onlyA.length || R.bench.onlyB.length)
        out.push({
          lvl: 'warn',
          id: 'bench',
          html: `Benchmarki różnią się: ${[...R.bench.onlyA.map((n) => `${code(n)} tylko w A`), ...R.bench.onlyB.map((n) => `${code(n)} tylko w B`)].join(', ')}.`,
        });
    }
    const sd = R.srcDiff;
    if (sd.all || sd.files.size)
      out.push({
        lvl: 'info',
        id: 'src',
        html: `<b>Kod źródłowy A i B jest różny</b>${sd.files.size ? ` (${[...sd.files].map(code).join(', ')})` : ''}: różnice wynikają z kodu i z opcji. W ${sd.files.size ? 'tych plikach' : 'zmienionym kodzie'} pętle dopasowuję po kolejności w funkcji, a funkcje po nazwach, nie po liniach C.`,
      });
    if (!pa.hasLines || !pb.hasLines)
      out.push({
        lvl: 'warn',
        id: 'lines',
        html: `<b>${!pa.hasLines && !pb.hasLines ? 'Oba pliki nie mają' : (pa.hasLines ? 'B' : 'A') + ' nie ma'} informacji o liniach C</b> (${[pa, pb].some((p) => !p.hasLines && p.elf && p.elf.debugCompressed) ? `sekcje debug skompresowane formatem, którego nie umiem rozpakować: rozpakuj je <code>objcopy --decompress-debug-sections</code>` : 'build bez <code>-g</code>'}): pętle dopasowuję po kolejności w funkcji, a wstawienie funkcji rozpoznaję po zniknięciu wywołań. Widok obok siebie pokaże tylko asembler.`,
      });
    const fa = pa.opts.comp,
      fb = pb.opts.comp;
    // the compiler family: "GNU C17 14.3.1" is GCC; clang may carry a vendor ("Ubuntu clang version 18.1.3")
    const family = (c) => (/\bclang version\b/.test(c) ? 'clang' : c.split(' ')[0]);
    if (fa && fb && family(fa) !== family(fb))
      out.push({
        lvl: 'info',
        id: 'comp',
        html: `Różne kompilatory: ${esc(fa)} i ${esc(fb)}. Inne są też biblioteki (newlib, libgcc, compiler-rt), więc porównuj przede wszystkim Twój kod.`,
      });
    const abiA = pa.elf.attrs && pa.elf.attrs.vfpArgs === 1,
      abiB = pb.elf.attrs && pb.elf.attrs.vfpArgs === 1;
    if (abiA !== abiB)
      out.push({
        lvl: 'info',
        id: 'abi',
        html: `Inne ABI liczb zmiennoprzecinkowych: ${abiA ? 'hard-float' : 'soft/softfp'} w A, ${abiB ? 'hard-float' : 'soft/softfp'} w B.`,
      });
    return out;
  }

  // ================================================================ podsumowanie
  const BASE = {
    unroll: 60,
    vec: 62,
    split: 58,
    merge: 50,
    roll: 55,
    unvec: 55,
    inline: 45,
    full: 45,
    gone: 30,
    libcall: 44,
    calls: 40,
    iters: 35,
    mix: 32,
    periter: 25,
    stack: 22,
    removed: 12,
    clone: 14,
    newfn: 10,
    cycles: 8,
    size: 6,
    newloop: 20,
  };
  const TAG = {
    split: 'pętla',
    merge: 'pętla',
    unroll: 'pętla',
    vec: 'pętla',
    roll: 'pętla',
    unvec: 'pętla',
    full: 'pętla',
    gone: 'pętla',
    iters: 'pętla',
    periter: 'pętla',
    newloop: 'pętla',
    libcall: 'pętla',
    inline: 'funkcja',
    removed: 'funkcja',
    clone: 'funkcja',
    newfn: 'funkcja',
    calls: 'wywołania',
    stack: 'stos',
    mix: 'instrukcje',
    cycles: 'cykle',
    size: 'rozmiar',
  };

  function findings(R, opts) {
    const pa = R.a,
      pb = R.b,
      dyn = R.dyn;
    const out = [];
    const total = dyn ? Math.max(pa.A.totDyn, pb.A.totDyn, 1) : 0;
    const userEst = (P) => P.A.fns.filter(userish).reduce((s, f) => s + f.est, 0) || 1;
    const estTot = Math.max(userEst(pa), userEst(pb));
    const share = (d) => (dyn ? Math.abs(d) / total : Math.abs(d) / estTot);
    const push = (kind, html, o) =>
      out.push(
        Object.assign(
          { kind, tag: TAG[kind], html, score: BASE[kind] + 60 * Math.min(1, (o && o.share) || 0) },
          o || {},
        ),
      );
    const at = (x) => `${code(x.fn.name)}${x.where ? ` (${esc(x.where)})` : ''}`;
    const fnSize = (x, y) => {
      if (x.fn.base !== y.fn.base) return '';
      const d = y.fn.size - x.fn.size;
      return d ? `funkcja ${dB(d)}` : '';
    };
    const loopCyc = (g) =>
      g.dynIt
        ? `cykle pętli ${dP(g.cycA, g.cycB)}`
        : g.cpiA && g.cpiB
          ? `szacunek ${fmtC(g.cpiA)} → ${fmtC(g.cpiB)} ${cyk(g.cpiB)} na iterację ${g.fa > 1 || g.fb > 1 ? 'pierwotnej pętli ' : ''}(${dP(g.cpiA, g.cpiB)})`
          : '';
    const coveredFns = new Set();

    // ---- pętle
    for (const g of R.loops) {
      const x = g.a,
        y = g.b;
      const mine = (z) => z && (z.user || userish(z.fn));
      if (!mine(x) && !mine(y)) continue;
      const sh = dyn ? share(g.cycB - g.cycA) : 0;
      if (g.kind === 'unroll' || g.kind === 'vec' || g.kind === 'roll' || g.kind === 'unvec') {
        const k = g.factor;
        const kTxt = k ? (Number.isInteger(k) ? '×' + k : '×' + fmt(k, 1)) : '';
        const parts = [];
        // a loop moved by inlining: A counts the calls from everywhere, B only this copy
        if (g.dynIt && x.fn.base !== y.fn.base)
          parts.push(`iteracje ${fmt(g.itersA)} (wszystkie wywołania ${code(x.fn.name)}) → ${fmt(g.itersB)}`);
        else if (g.dynIt) parts.push(`${arrow(g.itersA, g.itersB)} iteracji`);
        else parts.push(`${arrow(x.nIns, y.nIns)} instrukcji w ciele pętli`);
        if (g.dynIt && g.brA) parts.push(`skoki ${dP(g.brA, g.brB)}`);
        const sz = fnSize(x, y);
        if (sz) parts.push(sz);
        const c = loopCyc(g);
        if (c) parts.push(c);
        const moved = x.fn.base !== y.fn.base ? `, teraz w ${code(y.fn.name)}` : '';
        // other B loops of the group: copies of the main one (an unrolled outer loop, inlined copies) or remainder
        // loops for the last few elements
        const others = g.bs.filter((z) => z !== y);
        const copies = others.filter((z) => Math.abs(z.W - y.W) <= 0.1 * Math.max(1, y.W));
        const rest = others.length - copies.length;
        const ex = [];
        if (copies.length)
          ex.push(
            `w B ${copies.length + 1} ${pl(copies.length + 1, 'kopia', 'kopie', 'kopii')} tej pętli${copies.some((z) => z.fn !== y.fn) ? ' w różnych funkcjach' : ''}`,
          );
        if (rest)
          ex.push(`${rest} ${pl(rest, 'pętla resztowa', 'pętle resztowe', 'pętli resztowych')} dla końcówki danych`);
        const extra = ex.length ? '; ' + ex.join(', ') : '';
        // with different source code the loop may have been rewritten by hand, not unrolled by the compiler
        const file = x.where.split(':')[0];
        const edited = R.srcDiff.all || R.srcDiff.files.has(file);
        const head = {
          unroll: edited
            ? `Pętla w ${at(x)} robi w B więcej pracy na iterację (zmieniony kod albo rozwinięcie)`
            : `Pętla w ${at(x)} rozwinięta ${kTxt}`,
          vec: `Pętla w ${at(x)} zwektoryzowana (Helium${y.lanes ? `, ${y.lanes} ${pl(y.lanes, 'element', 'elementy', 'elementów')} naraz` : ''})`,
          roll: edited
            ? `Pętla w ${at(x)} robi w B mniej pracy na iterację (zmieniony kod albo brak rozwinięcia)`
            : `Pętla w ${at(x)} nie jest już rozwinięta (w A była rozwinięta ${kTxt})`,
          unvec: `Pętla w ${at(x)} nie jest już wektorowa (w A: Helium)`,
        }[g.kind];
        push(g.kind, `${head}${moved}: ${parts.join(', ')}${extra}.`, {
          fn: y.fn.name,
          fnA: x.fn.name,
          share: sh,
          group: g,
        });
        coveredFns.add(y.fn.name);
        continue;
      }
      if (g.kind === 'split' || g.kind === 'merge') {
        const n = g.factor;
        const runs = (xs) => xs.filter((z) => z.iters > 0).length;
        const parts = [];
        if (g.dynIt)
          parts.push(
            g.kind === 'split'
              ? `${fmt(g.itersA)} iteracji → ${g.bs.map((z) => fmt(z.iters)).join(' + ')}${runs(g.bs) < g.bs.length ? ` (wykonane ${runs(g.bs)} z ${g.bs.length})` : ''}`
              : `${g.as.map((z) => fmt(z.iters)).join(' + ')} → ${fmt(g.itersB)} iteracji`,
          );
        const sz = fnSize(x, y);
        if (sz) parts.push(sz);
        const c = loopCyc(g);
        if (c) parts.push(c);
        push(
          g.kind,
          g.kind === 'split'
            ? `Pętla w ${at(x)} rozdzielona na ${n} ${pl(n, 'wersję', 'wersje', 'wersji')} bez warunku w środku, po jednej dla każdej gałęzi <code>if</code> (loop unswitching): ${parts.join(', ')}.`
            : `${n} ${pl(n, 'wersja', 'wersje', 'wersji')} pętli w ${at(x)} połączone w jedną z warunkiem w środku: ${parts.join(', ')}.`,
          { fn: y.fn.name, fnA: x.fn.name, share: sh, group: g },
        );
        coveredFns.add(y.fn.name);
        continue;
      }
      if (g.kind === 'iters') {
        push(
          'iters',
          `Pętla w ${at(x)} wykonała się ${arrow(g.itersA, g.itersB)} razy, a nie jest rozwinięta: inne dane wejściowe, inny warunek pętli albo zmiana kodu${dyn ? ` (cykle pętli ${dP(g.cycA, g.cycB)})` : ''}.`,
          { fn: y.fn.name, fnA: x.fn.name, share: sh, group: g },
        );
        coveredFns.add(y.fn.name);
        continue;
      }
      if (g.kind === 'gone') {
        const fb = R.pair.get(x.fn);
        const newMem =
          fb &&
          fb.calls.some((c) => /^(memset|memcpy|memmove|__aeabi_mem\w+)$/.test(c.name)) &&
          !x.fn.calls.some((c) => /^(memset|memcpy|memmove|__aeabi_mem\w+)$/.test(c.name));
        const lines = fb ? fnLines(pb, fb) : null;
        const stillThere = lines && [...x.lines].some((k) => lines.has(k));
        const html = newMem
          ? `Pętla w ${at(x)} zastąpiona wywołaniem ${code(fb.calls.find((c) => /^(memset|memcpy|memmove|__aeabi_mem\w+)$/.test(c.name)).name)}: kompilator rozpoznał kopiowanie albo zerowanie pamięci.`
          : stillThere
            ? `Pętla w ${at(x)} zniknęła: kompilator rozwinął ją całkowicie (kod z tych linii jest w B bez skoku wstecz).`
            : fb
              ? `Pętli w ${at(x)} nie ma w B: kompilator ją usunął albo policzył wynik w czasie kompilacji.`
              : '';
        if (html) {
          push(newMem ? 'libcall' : stillThere ? 'full' : 'gone', html, {
            fn: fb.name,
            fnA: x.fn.name,
            share: dyn ? share(g.cycA) : 0,
            group: g,
          });
          coveredFns.add(fb.name);
        }
        continue;
      }
      if (g.kind === 'new') {
        // a loop of a function inlined into its caller is matched above; here: loops that had no loop in A
        const fa = [...R.pair].find(([, fb]) => fb === y.fn);
        if (!fa || !y.user) continue;
        const lines = fnLines(pa, fa[0]);
        const had = [...y.lines].some((k) => lines.has(k));
        push(
          'newloop',
          `Nowa pętla w ${at(y)}${had ? ': w A ten kod był rozwinięty całkowicie albo bez pętli' : ''}${dyn && g.itersB ? ` (${fmt(g.itersB)} iteracji)` : ''}.`,
          { fn: y.fn.name, share: dyn ? share(g.cycB) : 0, group: g },
        );
        continue;
      }
      // the same loop: cost per iteration
      if (!g.cpiA || !g.cpiB) continue;
      const rel = Math.abs(g.cpiB - g.cpiA) / g.cpiA;
      if (rel < 0.1 || (dyn && share(g.cycB - g.cycA) < 0.005)) continue;
      const parts = [`${fmtC(g.cpiA)} → ${fmtC(g.cpiB)} ${cyk(g.cpiB)} na iterację (${dP(g.cpiA, g.cpiB)})`];
      if (x.sp !== y.sp) parts.push(`dostępy do stosu na iterację ${arrow(x.sp, y.sp)}`);
      if (x.calls !== y.calls) parts.push(`wywołania w pętli ${arrow(x.calls, y.calls)}`);
      const wr = g.dynIt ? whyDelta(x.why, y.why, x.iters, y.iters) : whyDelta(x.whyS, y.whyS, 4, 4);
      if (wr) parts.push(wr);
      push(
        'periter',
        `Pętla w ${at(x)}${x.fn.base !== y.fn.base ? `, teraz w ${code(y.fn.name)}` : ''}: ${parts.join(', ')}${g.dynIt ? '' : ' (szacunek modelu)'}.`,
        {
          fn: y.fn.name,
          fnA: x.fn.name,
          share: dyn ? share(g.cycB - g.cycA) : Math.min(0.3, rel / 4),
          group: g,
        },
      );
      coveredFns.add(y.fn.name);
    }

    // ---- funkcje wstawione, usunięte, nowe
    for (const r of R.fns) {
      const f = r.b || r.a;
      if (!userish(f)) continue;
      if (r.st === 'removed' && r.how === 'inline') {
        const into =
          r.into.slice(0, 3).map(code).join(', ') +
          (r.into.length > 3 ? ` i ${r.into.length - 3} ${pl(r.into.length - 3, 'innej', 'innych', 'innych')}` : '');
        push(
          'inline',
          `Funkcja ${code(r.a.name)} wstawiona w ${into} (zniknęła jako osobna funkcja, ${dB(-r.sizeA)})${dyn && r.exA ? `: ${fmt(r.exA)} ${pl(r.exA, 'wywołanie', 'wywołania', 'wywołań')} mniej` : ''}.`,
          { fn: r.into[0], fnA: r.a.name, share: dyn ? share(r.cycA) * 0.5 : 0.05 },
        );
      } else if (r.st === 'removed')
        push(
          'removed',
          `Funkcja ${code(r.a.name)} usunięta (${dB(-r.sizeA)}): ${r.callers && r.callers.length ? 'jej wywołania zniknęły (wynik policzony w czasie kompilacji albo kod scalony)' : 'nikt jej nie wywołuje albo linker ją odrzucił'}.`,
          {
            fnA: r.a.name,
          },
        );
      else if (r.st === 'added' && r.how === 'clone')
        push('clone', `Nowa funkcja ${code(r.b.name)} (${fmtB(r.sizeB)}): ${cloneWhy(r.b.name)} ${code(r.of)}.`, {
          fn: r.b.name,
        });
      else if (r.st === 'added' && r.how === 'new')
        push('newfn', `Nowa funkcja ${code(r.b.name)} (${fmtB(r.sizeB)}).`, { fn: r.b.name });
      else if (r.how === 'clone' || r.how === 'renamed') {
        if (r.a.name !== r.b.name)
          push('clone', `${code(r.a.name)} jest teraz ${code(r.b.name)}: ${cloneWhy(r.b.name)}.`, {
            fn: r.b.name,
            fnA: r.a.name,
          });
      }
      // stack traffic: spills, -O0 locals
      if (r.a && r.b) {
        const a = r.spA,
          b = r.spB;
        if (Math.abs(b - a) >= (dyn ? 16 : 2) && Math.abs(b - a) >= 0.3 * Math.max(a, b)) {
          const more = b > a;
          push(
            'stack',
            `${more ? 'Więcej' : 'Mniej'} dostępów do stosu w ${code(r.b.name)}: ${arrow(a, b)} ${dyn ? 'wykonanych odczytów i zapisów' : 'instrukcji'} (${more ? 'kompilatorowi zabrakło rejestrów albo zmienne trafiły do pamięci' : 'zmienne trzymane w rejestrach'}).`,
            { fn: r.b.name, fnA: r.a.name, share: dyn ? share((b - a) * 2) : 0.05 },
          );
        }
        // cycles of a function not explained by its loops
        if (dyn && !coveredFns.has(r.b.name) && r.cycA + r.cycB > 0) {
          const sh = share(r.cycB - r.cycA);
          if (sh >= 0.02 && Math.abs(r.cycB - r.cycA) >= 0.1 * Math.max(r.cycA, r.cycB))
            push(
              'cycles',
              `${code(r.b.name)}: ${arrow(r.cycA, r.cycB)} cykli (${dP(r.cycA, r.cycB)})${r.exA != null && r.exB != null && r.exA !== r.exB ? `, wykonań ${arrow(r.exA, r.exB)}` : ''}.`,
              {
                fn: r.b.name,
                fnA: r.a.name,
                share: sh,
              },
            );
        }
      }
    }

    // ---- wywołania bibliotek z Twojego kodu
    const famGroups = new Map();
    for (const c of R.calls) {
      if (!!c.sitesA === !!c.sitesB) continue;
      const fam = c.fam ? c.fam.id : 'other';
      const k = fam + (c.sitesB ? '+' : '-');
      if (!famGroups.has(k)) famGroups.set(k, []);
      famGroups.get(k).push(c);
    }
    for (const [k, cs] of famGroups) {
      const add = k.endsWith('+');
      const fam = cs[0].fam;
      if (!add && fam && fam.id === 'mem' && out.some((f) => f.kind === 'libcall')) continue;
      const callers = [...new Set(cs.flatMap((c) => [...(add ? c.callersB : c.callersA).keys()]))];
      const dynN = cs.reduce((s, c) => s + (add ? c.dynB : c.dynA), 0);
      const names =
        cs
          .slice(0, 4)
          .map((c) => code(c.name))
          .join(', ') + (cs.length > 4 ? ` i ${cs.length - 4} innych` : '');
      push(
        'calls',
        `${add ? 'Nowe wywołania' : 'Zniknęły wywołania'} ${names} z ${callers.slice(0, 3).map(code).join(', ')}${fam ? ` (${fam.label})` : ''}${dyn && dynN ? `: ${add ? `0 → ${fmt(dynN)}` : `${fmt(dynN)} → 0`} wywołań ${R.window ? 'w pomiarze' : 'w przebiegu'}` : ''}.`,
        {
          fn: add ? callers[0] : null,
          fnA: add ? null : callers[0],
          share: dyn ? Math.min(1, (dynN * 20) / total) : fam && /soft|div/.test(fam.id) ? 0.2 : 0.05,
        },
      );
    }

    // ---- mieszanka instrukcji w Twoim kodzie: nowe rodzaje instrukcji
    const mx = R.mix.user;
    const mrow = (id) => mx.find((m) => m.id === id);
    const kinds = [
      [
        'fp',
        'Instrukcje FPU',
        'float liczony na sprzętowym FPU, nie funkcjami programowymi',
        pb.elf.attrs && pb.elf.attrs.fp > 0
          ? 'te obliczenia zniknęły: kompilator policzył je w czasie kompilacji albo przeniósł do innej funkcji'
          : 'build bez FPU: float liczony funkcjami programowymi',
      ],
      [
        'dsp',
        'Instrukcje DSP/SIMD',
        'kompilator użył instrukcji DSP (np. SMLAD, QADD, SSAT16)',
        'brak instrukcji DSP w B',
      ],
      ['mve', 'Instrukcje Helium (wektorowe)', 'kod zwektoryzowany', 'kod bez wektoryzacji'],
      [
        'div',
        'Sprzętowe dzielenie',
        'SDIV/UDIV zamiast funkcji __aeabi_idiv',
        'dzielenie programowe albo zastąpione mnożeniem',
      ],
    ];
    for (const [id, label, plus, minus] of kinds) {
      const m = mrow(id);
      if (!m || !!m.a === !!m.b) continue;
      push('mix', `${label} w Twoim kodzie: ${arrow(m.a, m.b)} (${m.b ? plus : minus}).`, { share: 0.1 });
    }

    // ---- rozmiar: Twój kod po liniach C (z kopiami wstawionymi do innych funkcji), reszta po kategoriach funkcji
    if (pa.hasLines && pb.hasLines && pa.userBytes !== pb.userBytes) {
      const d = pb.userBytes - pa.userBytes;
      push(
        'size',
        `Kod z Twoich plików: ${arrow(pa.userBytes, pb.userBytes, fmtB)} (${dB(d)}, ${dP(pa.userBytes, pb.userBytes)}; instrukcje z Twoich linii C, także wstawione do innych funkcji).`,
        { share: Math.abs(d) / Math.max(pa.A.text, pb.A.text, 1) + 0.15 },
      );
    }
    for (const c of R.cats) {
      const d = c.sizeB - c.sizeA;
      if (!d) continue;
      const user = c.id === 'user';
      if (user && pa.hasLines && pb.hasLines) continue;
      if (!user && (Math.abs(d) < 256 || Math.abs(d) < 0.02 * Math.max(pa.A.text, pb.A.text))) continue;
      // the harness (tests and measurement) is built with the same options, but it is not the user's code
      const h = c.id === 'harness';
      push(
        'size',
        `${esc(c.label)}${h ? ' (testy i pomiar, kompilowane z tymi samymi opcjami)' : ''}: ${arrow(c.sizeA, c.sizeB, fmtB)} (${dB(d)}, ${dP(c.sizeA, c.sizeB)}).`,
        { share: (h ? 0.3 : 1) * (Math.abs(d) / Math.max(pa.A.text, pb.A.text, 1)) },
      );
    }
    out.sort((p, q) => q.score - p.score);
    return out;
  }

  /** The stall reason that changed most, per iteration: „przestoje dane z pamięci 2 → 0 na iterację”. */
  function whyDelta(wa, wb, na, nb) {
    const keys = new Set([...Object.keys(wa || {}), ...Object.keys(wb || {})]);
    let best = null;
    for (const k of keys) {
      const a = (wa[k] || 0) / (na || 1),
        b = (wb[k] || 0) / (nb || 1);
      if (Math.abs(b - a) >= 0.5 && (!best || Math.abs(b - a) > Math.abs(best.b - best.a))) best = { k, a, b };
    }
    if (!best) return '';
    const PL = (CL.Pipeline && CL.Pipeline.REASON_PL) || {};
    return `przestoje „${esc(PL[best.k] || best.k)}” na iterację: ${fmtC(best.a)} → ${fmtC(best.b)} ${cyk(best.b)}`;
  }

  // ================================================================ widok: tryb porównania w zakładce ELF
  // A: niebieski (--s1), B: pomarańczowy (--s2), tak samo w nagłówku, tabelach i widoku obok siebie.
  const U = CL.U,
    S = CL.S,
    App = CL.App;
  const REASON_PL = () => (CL.Pipeline && CL.Pipeline.REASON_PL) || {};
  const REASON_COL = () => (CL.Pipeline && CL.Pipeline.REASON_COL) || {};
  if (S && !S.elfDiff)
    S.elfDiff = {
      on: false,
      a: null,
      b: null,
      fn: '',
      mode: 'mix',
      scope: 'user',
      libs: false,
      same: false,
      all: false,
    };
  const AB = (s) => `<span class="edab ${s}" aria-hidden="true">${s.toUpperCase()}</span>`;
  const TAGCOL = {
    pętla: 'var(--rose)',
    funkcja: 'var(--s1)',
    wywołania: 'var(--s7)',
    stos: 'var(--warn)',
    instrukcje: 'var(--s3)',
    cykle: 'var(--s2)',
    rozmiar: 'var(--s4)',
  };
  const TOP = 8;

  function active() {
    const d = S && S.elfDiff;
    return !!(d && d.on && d.a && d.b && d.a !== d.b && S.elfs.includes(d.a) && S.elfs.includes(d.b));
  }

  /** Panel with the two files to compare (shown in the ELF tab when at least two files are loaded). */
  function bar(E, ei) {
    const d = S.elfDiff;
    const on = active();
    const a = on ? d.a : E.includes(d.a) ? d.a : E[ei];
    const b = on ? d.b : E.includes(d.b) && d.b !== a ? d.b : E.find((e) => e !== a);
    const opts = (sel) =>
      E.map((e, i) => `<option value="${i}"${e === sel ? ' selected' : ''}>${esc(e.name)}</option>`).join('');
    return `<div class="panel edbar"><div class="row wrap"><h2>Porównaj dwa pliki</h2>
      <label class="fld"><span>${AB('a')}przed</span><select id="edA">${opts(a)}</select></label><span class="edarrow" aria-hidden="true">→</span>
      <label class="fld"><span>${AB('b')}po</span><select id="edB">${opts(b)}</select></label>
      ${on ? '<button class="btn" id="edSwap" title="Zamień A i B miejscami">⇄ zamień</button><button class="btn" id="edOff">Analiza jednego pliku</button>' : '<button class="btn pri" id="edGo">Co się zmieniło?</button>'}</div>
      ${on ? '' : '<p class="sub">Na przykład build bez <code>-funroll-loops</code> jako A i z nim jako B, -O2 i -O3, GCC i clang, z LTO i bez. Podsumuję, co się stało z pętlami, funkcjami, wywołaniami bibliotek, rozmiarem i cyklami.</p>'}</div>`;
  }

  function bind(el, E) {
    const d = S.elfDiff;
    const selA = U.$('#edA', el),
      selB = U.$('#edB', el);
    if (!selA) return;
    const pick = () => {
      d.a = E[+selA.value];
      d.b = E[+selB.value];
    };
    selA.onchange = selB.onchange = () => {
      pick();
      if (!d.on) return;
      d.fn = '';
      App.render();
    };
    const go = U.$('#edGo', el);
    if (go)
      go.onclick = () => {
        pick();
        if (d.a === d.b) return U.toast('Wybierz dwa różne pliki', 'err');
        d.on = true;
        d.fn = '';
        App.render();
      };
    const sw = U.$('#edSwap', el);
    if (sw)
      sw.onclick = () => {
        [d.a, d.b] = [d.b, d.a];
        d.fn = '';
        App.render();
      };
    const off = U.$('#edOff', el);
    if (off)
      off.onclick = () => {
        d.on = false;
        App.render();
      };
  }

  /** From the comparison tab: the base build as A, the chosen build as B. */
  function openElfDiff(ka, kb) {
    const EV = CL.ElfView;
    // podgląd otwarty sam w zakładce ELF (elfview.js) nie zostaje jako trzeci plik obok porównywanej pary
    S.elfs = S.elfs.filter((e) => !e.auto || e.fromKey === ka || e.fromKey === kb);
    const ia = EV.entryFor(ka),
      ib = EV.entryFor(kb);
    for (const i of [ia, ib]) if (i >= 0) S.elfs[i].auto = false;
    if (ia < 0 || ib < 0) return U.toast('Ten build nie ma pliku ELF', 'err');
    Object.assign(S.elfDiff, { on: true, a: S.elfs[ia], b: S.elfs[ib], fn: '' });
    S.ea = ib;
    S.eaFn = null;
    App.setTab('elf');
    // setTab scrolls to the top: show the comparison right away (below the sticky header)
    const bar = U.$('.edbar');
    if (bar) window.scrollTo(0, bar.getBoundingClientRect().top + window.scrollY - 64);
  }

  // ---------------------------------------------------------------- dane
  /** The measurement of benchmark `name` in the run of e (with per-instruction costs), or null. */
  function benchOf(e, name) {
    const bs = (name && e.run && e.run.benches) || [];
    return bs.find((b) => b.name === name && b.stats) || null;
  }
  /** Analysis of e with the costs of one benchmark measurement (the measured call or window) instead of the whole
   *  run: functions, loops, stalls and categories then count only what the benchmark measured. */
  function windowAnalysis(e, b) {
    const base = CL.ElfView.analysisOf(e);
    if (e._W && e._W.base === base && e._W.b === b) {
      if (e._W.err) throw e._W.err;
      return e._W.A;
    }
    // the same analysis already running in the background (pending) is finished, not started again
    const j = CL.ElfView.bgJob ? CL.ElfView.bgJob(e, 'W', [base, b], null, Infinity) : null;
    if (j) return keepWindow(e, base, b, j);
    const A = EA.analyze(e.elf, windowOpts(base, b));
    e._W = { base, b, A };
    return A;
  }
  const windowOpts = (base, b) => ({ core: base.core, iters: base.iters, stats: b.stats, overrides: base.overrides });
  function keepWindow(e, base, b, j) {
    e._W = { base, b, A: j.A, err: j.err };
    if (j.err) throw j.err;
    return j.A;
  }
  /** Starts or continues the analyses the comparison needs (both files, and the benchmark window of each when both
   *  measured it) for up to left() ms now; true while one of them still runs in the background. A failed analysis
   *  counts as done: render() shows its error. */
  function pending(left) {
    const d = S.elfDiff,
      EV = CL.ElfView;
    const bases = [];
    for (const e of [d.a, d.b])
      try {
        const A = EV.analysisSoon(e, left());
        if (!A) return true;
        bases.push(A);
      } catch (err) {
        return false;
      }
    const bench = benchName(d.a);
    const wa = benchOf(d.a, bench),
      wb = benchOf(d.b, bench);
    if (!wa || !wb) return false;
    let busy = false;
    [
      [d.a, wa, bases[0]],
      [d.b, wb, bases[1]],
    ].forEach(([e, b, base]) => {
      if (e._W && e._W.base === base && e._W.b === b) return;
      const j = EV.bgJob(e, 'W', [base, b], windowOpts(base, b), left());
      if (!j) busy = true;
      else
        try {
          keepWindow(e, base, b, j);
        } catch (err) {
          /* shown by render() */
        }
    });
    return busy;
  }
  function sideOf(e, win) {
    const b = win ? benchOf(e, win) : null;
    return {
      name: e.name,
      A: b ? windowAnalysis(e, b) : CL.ElfView.analysisOf(e),
      // in the window the emulator counted no calls per function: executions come from the first instruction
      run: b ? Object.assign({}, e.run, { stats: b.stats, funcs: null }) : e.run || null,
      win: b ? { name: b.name, scope: b.scope } : null,
      size: e.size,
      src: e.src || null,
      stamp: e.stamp,
      variant: e.variant,
      cfg: e.cfg,
      harness: e.harness,
      coreId: e.coreId || '',
    };
  }
  function benchName(e) {
    const b = e.run && e.run.benches && e.run.benches[S.benchIdx || 0];
    return b ? b.name : null;
  }
  let cache = null;
  function result(ea, eb) {
    const EV = CL.ElfView;
    const Aa = EV.analysisOf(ea),
      Ab = EV.analysisOf(eb);
    const bench = benchName(ea);
    // both files measured the same benchmark: compare that measurement, not the whole run (start, data, tests)
    const wa = benchOf(ea, bench),
      wb = benchOf(eb, bench);
    const win = wa && wb ? bench : null;
    if (cache && cache.Aa === Aa && cache.Ab === Ab && cache.bench === bench && cache.wa === wa && cache.wb === wb)
      return cache.R;
    const R = compare(sideOf(ea, win), sideOf(eb, win), { bench });
    cache = { Aa, Ab, bench, wa, wb, R };
    return R;
  }

  // ---------------------------------------------------------------- pomocnicze do tabel
  /** Class of a change: lower is better for cycles, size, stalls. */
  const better = (a, b) => (a == null || b == null || a === b ? '' : b < a ? 'good' : 'badt');
  const num = (v, f) => (v == null ? '<span class="muted">–</span>' : (f || fmt)(v));
  const cell = (v, f) => `<td class="n">${num(v, f)}</td>`;
  const dcell = (a, b, kind) => {
    if (a == null || b == null) return '<td class="n"></td>';
    if (a === b) return '<td class="n muted">0</td>';
    const t = kind === 'B' ? dB(b - a) : kind === 'n' ? (b > a ? '+' : MINUS) + fmt(Math.abs(b - a)) : dP(a, b);
    return `<td class="n ${better(a, b)}">${t}</td>`;
  };
  const both = (a, b, f) => `${num(a, f)} → ${num(b, f)}`;
  const catTag = (id) => {
    const c = EA.CAT[id] || EA.CAT.unk;
    return `<span class="ctag" style="--cc:${c.color}">${esc(c.label)}</span>`;
  };
  const kindTag = (txt, col) => `<span class="tag" style="--tc:${col}">${esc(txt)}</span>`;

  // ---------------------------------------------------------------- całość
  function render(host) {
    const d = S.elfDiff;
    const ea = d.a,
      eb = d.b;
    let R;
    try {
      R = result(ea, eb);
    } catch (err) {
      host.innerHTML = `<div class="callout bad">Porównanie nie powiodło się: ${esc(err.message)}</div>`;
      return;
    }
    host.innerHTML = `<div class="panel edhead" id="edHead"></div>
      <div class="panel" id="edFind"></div>
      <div class="grid2"><div class="panel" id="edSize"></div><div class="panel" id="edCats"></div></div>
      <div class="panel" id="edFns"></div>
      <div class="panel" id="edLoops"></div>
      <div class="grid2"><div class="panel" id="edMix"></div><div class="panel" id="edStall"></div></div>
      <div class="panel" id="edCalls"></div>
      <div class="panel" id="edFn"></div>`;
    const ctx = { host, R, ea, eb };
    ctx.show = (fnA, fnB) => {
      const r = rowFor(R, fnA, fnB);
      if (!r) return;
      d.fn = r.name;
      drawFn(ctx);
      U.$('#edFn', host).scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    drawHead(ctx);
    drawFind(ctx);
    drawSize(ctx);
    drawCats(ctx);
    drawFns(ctx);
    drawLoops(ctx);
    drawMix(ctx);
    drawStall(ctx);
    drawCalls(ctx);
    drawFn(ctx);
  }

  function rowFor(R, fnA, fnB) {
    const F = R.fns;
    return (
      (fnA && fnB && F.find((r) => r.a && r.b && r.a.name === fnA && r.b.name === fnB)) ||
      (fnA && F.find((r) => r.a && r.a.name === fnA && r.st === 'removed')) ||
      (fnB && F.find((r) => r.b && r.b.name === fnB)) ||
      (fnA && F.find((r) => r.a && r.a.name === fnA)) ||
      null
    );
  }
  const showBtns = (ctx, box) =>
    U.$$('[data-eda],[data-edb]', box).forEach(
      (b) => (b.onclick = () => ctx.show(b.dataset.eda || '', b.dataset.edb || '')),
    );
  const rowAttrs = (r) =>
    `data-row="1" data-eda="${esc(r.a ? r.a.name : '')}" data-edb="${esc(r.b ? r.b.name : '')}" title="Kliknij: kod obok siebie"`;

  // ---------------------------------------------------------------- nagłówek: kto z kim, czy miarodajne, KPI
  function who(P, e, s, dyn) {
    const d = P.core;
    const bits = [
      // a build of the comparison runs on its core's model; a loaded file names its CPU and the stand-in model
      e.coreId || S.elfOpt.core || d.exact || !d.name ? P.A.core.name : `${d.name} (model ${P.A.core.short})`,
      P.opts.comp,
      e.cfg && !e.name.includes(e.cfg) ? e.cfg : '',
      P.dyn && dyn
        ? P.side.win
          ? `cykle z pomiaru „${P.side.win.name}”`
          : 'cykle z emulatora: cały przebieg'
        : P.dyn
          ? 'cykle: szacunek statyczny (profil z emulatora pominięty, bo drugi plik go nie ma)'
          : 'cykle: szacunek statyczny',
    ].filter(Boolean);
    return `<div>${AB(s)}<b>${esc(e.name)}</b> <span class="muted">${bits.map(esc).join(' · ')}</span>${e.harness && !e.run ? ` <button class="lnk" data-edprof="${s}" title="Uruchom program w emulatorze, żeby zmierzyć cykle i iteracje">profiluj ${s.toUpperCase()}</button>` : ''}</div>`;
  }
  function drawHead(ctx) {
    const { R, ea, eb } = ctx;
    const box = U.$('#edHead', ctx.host);
    const f = R.flags;
    let flags = '';
    if (f.recorded && (f.added.length || f.removed.length))
      flags = `Opcje kompilatora zapisane w ELF (DW_AT_producer): ${f.added.length ? `w B doszły ${f.added.map(code).join(' ')}` : ''}${f.added.length && f.removed.length ? '; ' : ''}${f.removed.length ? `w B nie ma ${f.removed.map(code).join(' ')}` : ''}.`;
    else if (f.recorded) flags = 'Opcje kompilatora zapisane w ELF są takie same.';
    else if (ea.cfg && eb.cfg)
      flags = `Konfiguracje: ${code(ea.cfg)} → ${code(eb.cfg)} (clang nie zapisuje opcji w ELF).`;
    const cls = { bad: 'bad', warn: 'warn', good: 'good', info: '' };
    box.innerHTML = `<div class="row between"><h2>Co się zmieniło: A → B</h2></div>
      <div class="edwho">${who(R.a, ea, 'a', R.dyn)}${who(R.b, eb, 'b', R.dyn)}</div>
      ${flags ? `<p class="sub">${flags}</p>` : ''}
      ${R.notes.map((n) => `<div class="callout ${cls[n.lvl]}">${n.html}</div>`).join('')}
      <div class="kpis">${kpis(R)}</div>`;
    U.$$('[data-edprof]', box).forEach(
      (b) =>
        (b.onclick = () => {
          const e = b.dataset.edprof === 'a' ? ea : eb;
          try {
            const run = CL.Machine.run(e.elf, { core: App.coreFor(CL.ElfView.entryCore(e)), maxIns: 40e6 });
            if (!run.ok) U.toast('Program nie zakończył się poprawnie: ' + (run.halted.msg || run.halted.kind), 'err');
            e.run = run;
          } catch (err) {
            U.toast(err.message, 'err');
          }
          App.render();
        }),
    );
  }
  function kpi(label, a, b, unit, f, note) {
    const d = a != null && b != null && a !== b ? dP(a, b) : a === b ? 'bez zmian' : '–';
    return `<div class="kpi"><span>${label}</span><b class="${better(a, b)}">${d}</b><small>${both(a, b, f)}${unit ? ' ' + unit : ''}${note ? ` · ${note}` : ''}</small></div>`;
  }
  function kpis(R) {
    const pa = R.a,
      pb = R.b;
    const out = [];
    const bm = R.bench.main;
    if (R.dyn && bm) out.push(kpi(`Cykle benchmarku „${esc(bm.name)}”`, bm.a, bm.b, 'cykli', fmt, 'zmierzone'));
    else if (R.dyn) out.push(kpi('Cykle całego przebiegu', pa.A.totDyn, pb.A.totDyn, '', fmt, 'zmierzone'));
    else {
      const est = (P) => Math.round(P.A.fns.filter(userish).reduce((s, f) => s + f.est, 0));
      out.push(kpi('Cykle Twojego kodu', est(pa), est(pb), '', fmt, 'szacunek statyczny: 1 wywołanie każdej funkcji'));
    }
    out.push(kpi('Flash', pa.size.flash, pb.size.flash, '', fmtB, `RAM ${both(pa.size.ram, pb.size.ram, fmtB)}`));
    out.push(kpi('Kod z Twoich plików', pa.userBytes, pb.userBytes, '', fmtB));
    if (R.dyn && bm) out.push(kpi('Wykonane instrukcje', bm.insA, bm.insB, '', fmt, 'w benchmarku'));
    else if (R.dyn) out.push(kpi('Wykonane instrukcje', pa.mixDyn.all.ins, pb.mixDyn.all.ins, '', fmt));
    else out.push(kpi('Instrukcje Twojego kodu', pa.mix.user.ins, pb.mix.user.ins, '', fmt, 'w pliku'));
    if (R.dyn && bm)
      out.push(
        kpi('Przestoje potoku', bm.stA, bm.stB, 'cykli', fmt, `${U.pct(bm.stA, bm.a)} → ${U.pct(bm.stB, bm.b)} czasu`),
      );
    return out.join('');
  }

  // ---------------------------------------------------------------- najważniejsze zmiany
  function drawFind(ctx) {
    const { R } = ctx;
    const d = S.elfDiff;
    const box = U.$('#edFind', ctx.host);
    const all = R.findings;
    const shown = d.all ? all : all.slice(0, TOP);
    box.innerHTML = `<h2>Najważniejsze zmiany</h2><p class="sub">Od największego wpływu na cykle i rozmiar. ${R.dyn ? `Iteracje, wywołania i cykle zmierzone w emulatorze ${R.window ? `w pomiarze „${esc(R.window.name)}”` : 'w całym przebiegu'}.` : 'Cykle to szacunek statyczny (bez uruchamiania); liczby iteracji i wywołań są znane tylko z przebiegu w emulatorze.'}</p>
      ${
        all.length
          ? `<ol class="edfind">${shown
              .map(
                (f) =>
                  `<li>${kindTag(f.tag, TAGCOL[f.tag] || 'var(--line2)')}<span class="edtx">${f.html}</span>${f.fn || f.fnA ? `<button class="lnk" data-eda="${esc(f.fnA || '')}" data-edb="${esc(f.fn || '')}">kod obok siebie</button>` : '<span></span>'}</li>`,
              )
              .join(
                '',
              )}</ol>${all.length > TOP ? `<div class="more"><button class="lnk" id="edAll">${d.all ? `Zwiń do ${TOP}` : `Pokaż wszystkie (${all.length})`}</button></div>` : ''}`
          : '<p class="muted">Nie widzę istotnych zmian w Twoim kodzie: funkcje i pętle wyglądają tak samo. Szczegóły są w tabelach poniżej.</p>'
      }`;
    showBtns(ctx, box);
    const more = U.$('#edAll', box);
    if (more)
      more.onclick = () => {
        d.all = !d.all;
        drawFind(ctx);
      };
  }

  // ---------------------------------------------------------------- rozmiar
  function drawSize(ctx) {
    const { R } = ctx;
    const z = R.size;
    const NAMES = {
      text: '.text (kod)',
      rodata: '.rodata (stałe)',
      data: '.data (zmienne z wartością)',
      bss: '.bss (zera)',
    };
    const secs = z.sections.filter((s) => s.a !== s.b).slice(0, 12);
    U.$('#edSize', ctx.host).innerHTML =
      `<h2>Rozmiar</h2><p class="sub">Bajty w pliku A i B. Flash = kod + stałe + kopia .data.</p>
      <div class="scroll"><table class="tbl"><thead><tr><th></th><th class="n">A</th><th class="n">B</th><th class="n">zmiana</th></tr></thead><tbody>
      <tr><td><b>flash</b></td>${cell(z.flashA)}${cell(z.flashB)}${dcell(z.flashA, z.flashB, 'B')}</tr>
      <tr><td><b>RAM</b></td>${cell(z.ramA)}${cell(z.ramB)}${dcell(z.ramA, z.ramB, 'B')}</tr>
      ${z.cat.map((c) => `<tr><td>${esc(NAMES[c.id])}</td>${cell(c.a)}${cell(c.b)}${dcell(c.a, c.b, 'B')}</tr>`).join('')}
      ${secs.length ? `<tr><td colspan="4" class="muted">sekcje, które się zmieniły</td></tr>${secs.map((s) => `<tr><td><code>${esc(s.name)}</code></td>${cell(s.a)}${cell(s.b)}${dcell(s.a, s.b, 'B')}</tr>`).join('')}` : ''}
      </tbody></table></div>`;
  }
  function drawCats(ctx) {
    const { R } = ctx;
    U.$('#edCats', ctx.host).innerHTML =
      `<h2>Kategorie kodu</h2><p class="sub">Bajty funkcji i ich liczba według kategorii z zakładki ELF${R.dyn ? `, cykle z emulatora (${R.window ? `pomiar „${esc(R.window.name)}”` : 'cały przebieg'})` : ''}. Funkcja wstawiona w harness (LTO) liczy się do harnessu.</p>
      <div class="scroll"><table class="tbl"><thead><tr><th>kategoria</th><th class="n">bajty A → B</th><th class="n">zmiana</th><th class="n">funkcje</th>${R.dyn ? '<th class="n">cykle A → B</th><th class="n">zmiana</th>' : ''}</tr></thead><tbody>
      ${R.cats.map((c) => `<tr><td>${catTag(c.id)}</td><td class="n">${both(c.sizeA, c.sizeB)}</td>${dcell(c.sizeA, c.sizeB, 'B')}<td class="n">${both(c.nA, c.nB)}</td>${R.dyn ? `<td class="n">${both(c.cycA, c.cycB, U.fmtCyc)}</td>${dcell(c.cycA, c.cycB)}` : ''}</tr>`).join('')}
      </tbody></table></div>`;
  }

  // ---------------------------------------------------------------- funkcje
  function fnStatus(r) {
    if (r.st === 'same') return kindTag('bez zmian', 'var(--line2)');
    if (r.st === 'removed' && r.how === 'inline')
      return `${kindTag('wstawiona', 'var(--s1)')} <small class="muted">w ${r.into.slice(0, 2).map(esc).join(', ')}${r.into.length > 2 ? '…' : ''}</small>`;
    if (r.st === 'removed') return kindTag('usunięta', 'var(--bad)');
    if (r.st === 'added')
      return r.how === 'clone'
        ? `${kindTag('kopia', 'var(--s7)')} <small class="muted">${esc(r.of)}</small>`
        : kindTag(r.how === 'lib' ? 'nowa (biblioteka)' : 'nowa', 'var(--good)');
    if (r.how === 'clone' || r.how === 'renamed') return kindTag('nowa nazwa', 'var(--s7)');
    return kindTag('zmieniona', 'var(--warn)');
  }
  function fnRows(R) {
    const d = S.elfDiff;
    const tot = R.dyn ? Math.max(R.a.A.totDyn, R.b.A.totDyn, 1) : 0;
    const text = Math.max(R.a.A.text, R.b.A.text, 1);
    const userEst = Math.max(1, ...R.fns.map((r) => Math.max(r.cycA, r.cycB)));
    const w = (r) => Math.abs(r.cycB - r.cycA) / (tot || userEst) + Math.abs(r.sizeB - r.sizeA) / text;
    return R.fns
      .filter((r) => (d.libs || userish(r.b || r.a)) && (d.same || r.st !== 'same'))
      .sort((p, q) => w(q) - w(p) || p.name.localeCompare(q.name));
  }
  function drawFns(ctx) {
    const { R } = ctx;
    const d = S.elfDiff;
    const box = U.$('#edFns', ctx.host);
    const rows = fnRows(R);
    const nSame = R.fns.filter((r) => r.st === 'same' && (d.libs || userish(r.b || r.a))).length;
    const dyn = R.dyn;
    box.innerHTML = `<div class="row between"><h2>Funkcje</h2><div class="row">
      <label class="ck"><input type="checkbox" id="edLibs"${d.libs ? ' checked' : ''}> także biblioteki, HAL i harness</label>
      <label class="ck"><input type="checkbox" id="edSame"${d.same ? ' checked' : ''}> także bez zmian (${nSame})</label></div></div>
      <p class="sub">Funkcje dopasowane po nazwie (także <code>foo</code> ↔ <code>foo.constprop.0</code>). ${dyn ? `Cykle własne funkcji ${R.window ? `w pomiarze „${esc(R.window.name)}”; wykonania to wejścia do funkcji` : 'w całym przebiegu; wykonania to liczba wywołań'}.` : 'Cykle: szacunek statyczny jednego wywołania (cykle własne, bez wołanych funkcji).'} Kliknij wiersz, żeby zobaczyć kod obok siebie.</p>
      ${
        rows.length
          ? `<div class="scroll tall"><table class="tbl"><thead><tr><th>funkcja</th><th>zmiana</th><th>kategoria</th><th class="n">bajty A → B</th><th class="n">zmiana</th><th class="n">instr. A → B</th><th class="n">cykle A → B</th><th class="n">zmiana</th>${dyn ? '<th class="n">wykonania A → B</th>' : ''}</tr></thead><tbody>${rows
              .slice(0, 400)
              .map(
                (r) =>
                  `<tr ${rowAttrs(r)}><td><code>${esc(r.name)}</code></td><td>${fnStatus(r)}</td><td>${catTag(r.cat)}</td><td class="n">${both(r.a ? r.sizeA : null, r.b ? r.sizeB : null)}</td>${dcell(r.sizeA, r.sizeB, 'B')}<td class="n">${both(r.a ? r.insA : null, r.b ? r.insB : null)}</td><td class="n">${both(r.a ? r.cycA : null, r.b ? r.cycB : null, fmtC)}</td>${dcell(r.a ? r.cycA : null, r.b ? r.cycB : null)}${dyn ? `<td class="n">${both(r.a ? r.exA : null, r.b ? r.exB : null)}</td>` : ''}</tr>`,
              )
              .join('')}</tbody></table></div>`
          : '<p class="muted">Żadna funkcja Twojego kodu się nie zmieniła.</p>'
      }`;
    U.$('#edLibs', box).onchange = (ev) => {
      d.libs = ev.target.checked;
      drawFns(ctx);
      drawLoops(ctx);
    };
    U.$('#edSame', box).onchange = (ev) => {
      d.same = ev.target.checked;
      drawFns(ctx);
    };
    showBtns(ctx, box);
  }

  // ---------------------------------------------------------------- pętle
  const LOOPKIND = {
    unroll: (g) => [`rozwinięta ×${fmtK(g.factor)}`, 'var(--rose)'],
    roll: (g) => [`zwinięta (było ×${fmtK(g.factor)})`, 'var(--s7)'],
    vec: (g) => [`zwektoryzowana${g.factor ? ' ×' + fmtK(g.factor) : ''}`, 'var(--s3)'],
    unvec: () => ['bez wektoryzacji', 'var(--s7)'],
    split: (g) => [`rozdzielona na ${g.factor}`, 'var(--rose)'],
    merge: (g) => [`${g.factor} wersje połączone`, 'var(--s7)'],
    iters: () => ['inna liczba iteracji', 'var(--warn)'],
    gone: () => ['zniknęła', 'var(--bad)'],
    new: () => ['nowa', 'var(--good)'],
    same: (g) =>
      g.cpiA && g.cpiB && Math.abs(g.cpiB - g.cpiA) >= 0.1 * g.cpiA
        ? ['zmieniona', 'var(--warn)']
        : ['bez zmian', 'var(--line2)'],
  };
  function fmtK(k) {
    return Number.isInteger(k) ? String(k) : fmt(k, 1);
  }
  function loopWhere(g) {
    const x = g.a,
      y = g.b;
    const fa = x ? x.fn.name : '',
      fb = y ? y.fn.name : '';
    const name = fa && fb && fa !== fb ? `${fa} → ${fb}` : fa || fb;
    const w = (x && x.where) || (y && y.where) || '0x' + ((x || y).addr >>> 0).toString(16);
    return `<code>${esc(name)}</code> <small class="muted">${esc(w)}</small>`;
  }
  function drawLoops(ctx) {
    const { R } = ctx;
    const d = S.elfDiff;
    const box = U.$('#edLoops', ctx.host);
    const mine = (z) => z && (z.user || userish(z.fn));
    const dyn = R.dyn;
    const est = (z) => (z ? z.L.est : 0);
    const rows = R.loops
      .filter((g) => d.libs || mine(g.a) || mine(g.b))
      .sort((p, q) =>
        dyn ? Math.max(q.cycA, q.cycB) - Math.max(p.cycA, p.cycB) : est(q.a) + est(q.b) - est(p.a) - est(p.b),
      );
    const reason = (z) => {
      const w = Object.entries((z && z.why) || {}).sort((p, q) => q[1] - p[1])[0];
      return w
        ? `<span class="tag" style="--tc:${REASON_COL()[w[0]] || 'var(--s7)'}">${esc(REASON_PL()[w[0]] || w[0])}</span>`
        : '';
    };
    box.innerHTML = `<h2>Pętle</h2><p class="sub">Ta sama pętla w A i B to pętla z tych samych linii C (także po wstawieniu funkcji w inną). Cykle na iterację liczę na iterację pętli pierwotnej: po rozwinięciu ×4 jedna iteracja B to cztery iteracje A. ${dyn ? `Iteracje i cykle pętli (z wywołanymi funkcjami) zmierzone ${R.window ? `w pomiarze „${esc(R.window.name)}”` : 'w całym przebiegu'}.` : 'Cykle na iterację z modelu potoku (4 iteracje, z jednym wywołaniem każdej wołanej funkcji i tym, co ona woła: szacunek statyczny).'}</p>
      ${
        rows.length
          ? `<div class="scroll tall"><table class="tbl"><thead><tr><th>pętla</th><th>zmiana</th><th class="n">instr. w ciele</th><th class="n">cykle/iter.</th><th class="n">zmiana</th>${dyn ? '<th class="n">iteracje</th><th class="n">cykle pętli</th><th class="n">zmiana</th>' : ''}<th class="n">zagn.</th><th>główny przestój B</th></tr></thead><tbody>${rows
              .slice(0, 200)
              .map((g) => {
                const [t, c] = (LOOPKIND[g.kind] || LOOPKIND.same)(g);
                const fa = g.a ? g.a.fn.name : '',
                  fb = g.b ? g.b.fn.name : '';
                const inl = g.a && g.b ? g.as.length + g.bs.length > 2 : false;
                return `<tr data-row="1" data-eda="${esc(fa)}" data-edb="${esc(fb)}" title="Kliknij: kod obok siebie"><td>${loopWhere(g)}${inl ? ` <small class="muted">(${g.as.length} → ${g.bs.length} ${pl(g.bs.length, 'kopia', 'kopie', 'kopii')})</small>` : ''}</td><td>${kindTag(t, c)}</td><td class="n">${both(g.a ? g.a.nIns : null, g.b ? g.b.nIns : null)}</td><td class="n">${both(g.a ? g.cpiA || null : null, g.b ? g.cpiB || null : null, fmtC)}</td>${dcell(g.a ? g.cpiA || null : null, g.b ? g.cpiB || null : null)}${dyn ? `<td class="n">${both(g.a ? g.itersA : null, g.b ? g.itersB : null)}</td><td class="n">${both(g.a ? g.cycA : null, g.b ? g.cycB : null, U.fmtCyc)}</td>${dcell(g.a ? g.cycA : null, g.b ? g.cycB : null)}` : ''}<td class="n">${both(g.a ? g.a.depth : null, g.b ? g.b.depth : null)}</td><td>${reason(g.b)}</td></tr>`;
              })
              .join('')}</tbody></table></div>`
          : '<p class="muted">Nie znalazłem pętli w Twoim kodzie.</p>'
      }`;
    showBtns(ctx, box);
  }

  // ---------------------------------------------------------------- mieszanka instrukcji i przestoje
  function drawMix(ctx) {
    const { R } = ctx;
    const d = S.elfDiff;
    const box = U.$('#edMix', ctx.host);
    const rows = R.mix[d.scope] || R.mix.user;
    const dyn = R.dyn;
    box.innerHTML = `<div class="row between"><h2>Rodzaje instrukcji</h2><div class="seg" role="group" aria-label="Zakres">${[
      ['user', 'Twój kod'],
      ['all', 'cały program'],
    ]
      .map(
        ([k, l]) =>
          `<button class="${d.scope === k ? 'on' : ''}" data-edscope="${k}" aria-pressed="${d.scope === k}">${l}</button>`,
      )
      .join('')}</div></div>
      <p class="sub">Instrukcje w pliku${dyn ? (ctx.R.window ? ` i wykonane w pomiarze „${esc(ctx.R.window.name)}”` : ' i wykonane w przebiegu') : ''}. Twój kod to instrukcje z Twoich linii C, także wstawione do innych funkcji.</p>
      <div class="scroll"><table class="tbl"><thead><tr><th>rodzaj</th><th class="n">w kodzie A → B</th><th class="n">zmiana</th>${dyn ? '<th class="n">wykonane A → B</th><th class="n">zmiana</th>' : ''}</tr></thead><tbody>
      ${rows
        .filter((m) => m.a || m.b || m.da || m.db)
        .map(
          (m) =>
            `<tr><td>${m.id === 'ins' ? `<b>${esc(m.label)}</b>` : esc(m.label)}</td><td class="n">${both(m.a, m.b)}</td>${dcell(m.a, m.b, 'n')}${dyn ? `<td class="n">${both(m.da, m.db)}</td>${dcell(m.da, m.db)}` : ''}</tr>`,
        )
        .join('')}</tbody></table></div>`;
    U.$$('[data-edscope]', box).forEach(
      (b) =>
        (b.onclick = () => {
          d.scope = b.dataset.edscope;
          drawMix(ctx);
        }),
    );
  }
  function drawStall(ctx) {
    const { R } = ctx;
    const box = U.$('#edStall', ctx.host);
    const st = R.stalls;
    if (!st) {
      box.innerHTML = `<h2>Przestoje potoku</h2><p class="muted">Przestoje według przyczyn znam tylko z przebiegu w emulatorze${R.a.side.harness || R.b.side.harness ? ' (przycisk „profiluj” wyżej)' : ''}. W tabeli pętli jest główna przyczyna z modelu dla 4 iteracji.</p>`;
      return;
    }
    const col = REASON_COL(),
      nm = REASON_PL();
    box.innerHTML = `<h2>Przestoje potoku</h2><p class="sub">Cykle ${R.window ? `pomiaru benchmarku „${esc(R.window.name)}”` : 'całego przebiegu'}: wykonanie i przestoje według przyczyny (model czasowy rdzenia).</p>
      <div class="scroll"><table class="tbl"><thead><tr><th>przyczyna</th><th class="n">A → B</th><th class="n">zmiana</th></tr></thead><tbody>
      <tr><td><b>wszystkie cykle</b></td><td class="n">${both(st.totA, st.totB)}</td>${dcell(st.totA, st.totB)}</tr>
      <tr><td><i class="sw" style="background:var(--line2)"></i>wykonanie</td><td class="n">${both(st.execA, st.execB)}</td>${dcell(st.execA, st.execB)}</tr>
      ${st.rows.map((r) => `<tr><td><i class="sw" style="background:${col[r.id] || 'var(--s7)'}"></i>${esc(nm[r.id] || r.id)}</td><td class="n">${both(r.a, r.b)}</td>${dcell(r.a, r.b)}</tr>`).join('')}
      </tbody></table></div>`;
  }

  // ---------------------------------------------------------------- wywołania bibliotek
  function drawCalls(ctx) {
    const { R } = ctx;
    const box = U.$('#edCalls', ctx.host);
    const rows = R.calls.filter((c) => c.sitesA !== c.sitesB || c.dynA !== c.dynB || S.elfDiff.same).slice(0, 60);
    const dyn = R.dyn;
    const callers = (c) =>
      [...new Set([...c.callersB.keys(), ...c.callersA.keys()])]
        .slice(0, 4)
        .map((n) => `<button class="lnk" data-edb="${esc(n)}" data-eda="${esc(n)}">${esc(n)}</button>`)
        .join(', ');
    box.innerHTML = `<h2>Wywołania bibliotek z Twojego kodu</h2><p class="sub">Funkcje bibliotek, HAL i runtime kompilatora (np. <code>__aeabi_dmul</code>, <code>memcpy</code>) wołane z Twoich funkcji: liczba miejsc wywołania w kodzie${dyn ? (R.window ? ` i wywołań w pomiarze „${esc(R.window.name)}”` : ' i wywołań w przebiegu') : ''}.</p>
      ${
        rows.length
          ? `<div class="scroll"><table class="tbl"><thead><tr><th>funkcja</th><th>rodzaj</th><th class="n">miejsca A → B</th>${dyn ? '<th class="n">wywołania A → B</th><th class="n">zmiana</th>' : ''}<th>skąd</th></tr></thead><tbody>${rows
              .map(
                (c) =>
                  `<tr><td><code>${esc(c.name)}</code></td><td>${c.fam ? esc(c.fam.label) : catTag(c.cat)}</td><td class="n">${both(c.sitesA, c.sitesB)}</td>${dyn ? `<td class="n">${both(c.dynA, c.dynB)}</td>${dcell(c.dynA, c.dynB)}` : ''}<td>${callers(c)}</td></tr>`,
              )
              .join('')}</tbody></table></div>`
          : '<p class="muted">Wywołania bibliotek z Twojego kodu się nie zmieniły.</p>'
      }`;
    showBtns(ctx, box);
  }

  // ---------------------------------------------------------------- funkcja obok siebie
  /** Instructions of a function with their C lines; for a function inlined in B, the instructions of B that came
   *  from its lines. */
  function items(P, f, keep) {
    const out = [];
    const loopAt = new Set(f.loops.map((L) => L.addr));
    f.list.forEach((ins, i) => {
      const lf = ELF.lineFor(P.elf, ins.addr);
      const key = lf && lf.line ? EA.baseFile(lf.file) + ':' + lf.line : '';
      if (keep && !keep.has(key)) return;
      const st = P.st(ins.addr);
      out.push({
        ins,
        f,
        key,
        path: lf ? lf.file : '',
        line: lf ? lf.line : 0,
        st,
        cyc: P.dyn ? (st ? st.cyc : 0) : f.w[i],
        loop: loopAt.has(ins.addr),
      });
    });
    return out;
  }
  function sides(R, r) {
    const pa = R.a,
      pb = R.b;
    const A = r.a ? items(pa, r.a) : [];
    let B = [],
      note = '';
    if (r.b) B = items(pb, r.b);
    else if (r.st === 'removed' && r.how === 'inline') {
      const keys = new Set(A.map((x) => x.key).filter(Boolean));
      for (const n of r.into) {
        const fb = pb.byName.get(n);
        if (fb) B = B.concat(items(pb, fb, keys));
      }
      note = `W B nie ma osobnej funkcji <code>${esc(r.a.name)}</code>: po prawej instrukcje z jej linii C wstawione w ${r.into
        .slice(0, 3)
        .map(code)
        .join(', ')}.`;
    }
    return { A, B, note };
  }
  function drawFn(ctx) {
    const { R } = ctx;
    const d = S.elfDiff;
    const box = U.$('#edFn', ctx.host);
    const list = R.fns
      .filter((r) => userish(r.b || r.a) || r.st !== 'same')
      .sort((p, q) => (p.st === 'same') - (q.st === 'same') || p.name.localeCompare(q.name));
    let r = R.fns.find((x) => x.name === d.fn);
    if (!r) {
      const f0 = R.findings.find((f) => f.fn || f.fnA);
      r = (f0 && rowFor(R, f0.fnA, f0.fn)) || fnRows(R)[0] || list[0] || null;
    }
    if (!r) {
      box.innerHTML = '<h2>Funkcja obok siebie</h2><p class="muted">Brak funkcji do porównania.</p>';
      return;
    }
    d.fn = r.name;
    const mode = d.mode;
    const { A, B, note } = sides(R, r);
    const fmeta = (P, f, s) =>
      f
        ? `<span>${AB(s)}<code>${esc(f.name)}</code> ${fmtB(f.size)} · ${f.nIns} instr. · ${P === R.a ? fmtC(r.cycA) : fmtC(r.cycB)} ${R.dyn ? 'cykli' : 'cykli (szacunek)'}${R.dyn && (P === R.a ? r.exA : r.exB) != null ? ` · ${fmt(P === R.a ? r.exA : r.exB)} wykonań` : ''}${R.dyn ? '' : estMarks(f)}</span>`
        : `<span>${AB(s)}<span class="muted">brak tej funkcji</span></span>`;
    const opts = list
      .slice(0, 1500)
      .map(
        (x) =>
          `<option value="${esc(x.name)}"${x === r ? ' selected' : ''}>${esc(x.name)}${x.st === 'same' ? '' : ' · ' + { changed: 'zmieniona', removed: x.how === 'inline' ? 'wstawiona' : 'usunięta', added: 'nowa' }[x.st]}</option>`,
      )
      .join('');
    box.innerHTML = `<div class="row between"><h2>Funkcja obok siebie</h2><div class="row fnpick">
        <label class="fld">Funkcja <select id="edFnSel">${list.includes(r) ? '' : `<option selected>${esc(r.name)}</option>`}${opts}</select></label>
        <div class="seg" role="group" aria-label="Widok">${[
          ['c', 'C'],
          ['mix', 'C + asm'],
          ['asm', 'asm'],
        ]
          .map(
            ([k, l]) =>
              `<button class="${mode === k ? 'on' : ''}" data-edmode="${k}" aria-pressed="${mode === k}">${l}</button>`,
          )
          .join('')}</div></div></div>
      <div class="fnmeta">${fmeta(R.a, r.a, 'a')}${fmeta(R.b, r.b, 'b')}</div>
      ${note ? `<div class="callout">${note}</div>` : ''}
      ${(R.srcDiff.all || R.srcDiff.files.size) && mode !== 'asm' ? '<div class="callout warn">Kod źródłowy A i B jest różny: wiersze są wyrównane po numerach linii, a kod C pochodzi z B. Porównaj też widok asm.</div>' : ''}
      <div class="scroll tall" id="edBody">${mode === 'asm' || (!A.some((x) => x.key) && !B.some((x) => x.key)) ? asmCols(R, A, B) : lineRows(ctx, A, B, mode === 'mix')}</div>`;
    U.$('#edFnSel', box).onchange = (ev) => {
      d.fn = ev.target.value;
      drawFn(ctx);
    };
    U.$$('[data-edmode]', box).forEach(
      (b) =>
        (b.onclick = () => {
          d.mode = b.dataset.edmode;
          drawFn(ctx);
        }),
    );
    U.$$('.edrow[data-toggle]', box).forEach(
      (rw) =>
        (rw.onclick = () => {
          const nx = rw.nextElementSibling;
          if (nx && nx.classList.contains('edasm')) nx.hidden = !nx.hidden;
        }),
    );
    // sources of builds made on this computer: the helper reads them from disk
    const miss = [...A, ...B].find((x) => x.path && !srcFor(ctx, x.path));
    if (miss && mode !== 'asm') CL.ElfView.fetchSrc(miss.path, () => drawFn(ctx));
  }
  function srcFor(ctx, path) {
    const EV = CL.ElfView;
    return EV.srcText(ctx.eb, path) || EV.srcText(ctx.ea, path);
  }
  function asmList(R, P, list) {
    if (!list.length) return '<div class="muted edempty">—</div>';
    return list
      .map((x) => {
        const t = CL.Thumb.insText(x.ins);
        const call = (x.ins.br === 'bl' || x.ins.br === 'b') && x.ins.target >= 0 && P.A.byAddr.get(x.ins.target);
        const n = x.st ? x.st.n : 0;
        return `<div class="edi${x.loop ? ' loop' : ''}${P.dyn && !n ? ' cold' : ''}"><span class="ha">${(x.ins.addr >>> 0).toString(16)}</span><span class="hi" title="${esc(t)}">${esc(t)}${call && call !== x.f ? ` <span class="muted">→ ${esc(call.name)}</span>` : ''}</span><span class="hn">${P.dyn && n ? fmt(n) + '×' : ''}</span><span class="hc">${x.cyc ? fmtC(x.cyc) : ''}</span></div>`;
      })
      .join('');
  }
  function asmCols(R, A, B) {
    const tot = (L) => L.reduce((s, x) => s + x.cyc, 0);
    return `<div class="edcols"><div><h3>${AB('a')}${A.length} instr. · ${fmtC(tot(A))} ${R.dyn ? 'cykli' : 'cykli (szacunek)'}</h3><div class="heat">${asmList(R, R.a, A)}</div></div>
      <div><h3>${AB('b')}${B.length} instr. · ${fmtC(tot(B))} ${R.dyn ? 'cykli' : 'cykli (szacunek)'}</h3><div class="heat">${asmList(R, R.b, B)}</div></div></div>`;
  }
  function lineRows(ctx, A, B, withAsm) {
    const R = ctx.R;
    const rows = new Map();
    const add = (x, s) => {
      let r = rows.get(x.key);
      if (!r) rows.set(x.key, (r = { key: x.key, file: x.key.split(':')[0], line: x.line, path: '', A: [], B: [] }));
      if (!r.path || s === 'B') r.path = x.path || r.path;
      r[s].push(x);
    };
    A.forEach((x) => add(x, 'A'));
    B.forEach((x) => add(x, 'B'));
    const perFile = new Map();
    for (const r of rows.values())
      if (r.file) perFile.set(r.file, (perFile.get(r.file) || 0) + r.A.length + r.B.length);
    const main = [...perFile.entries()].sort((p, q) => q[1] - p[1])[0];
    const mainFile = main ? main[0] : '';
    const list = [...rows.values()].sort(
      (p, q) =>
        !p.key - !q.key ||
        (p.file !== mainFile) - (q.file !== mainFile) ||
        p.file.localeCompare(q.file) ||
        p.line - q.line,
    );
    const sum = (L) => L.reduce((s, x) => s + x.cyc, 0);
    const side = (L, P) =>
      L.length
        ? `${L.length} · ${fmtC(sum(L))}${P.dyn && L.some((x) => x.st && x.st.n) ? ` <small>${fmt(Math.max(...L.map((x) => (x.st ? x.st.n : 0))))}×</small>` : ''}`
        : '';
    let html = `<div class="edsbs"><div class="edrow head"><span class="sn">linia</span><span class="st">kod C</span><span class="sa">${AB('a')}instr. · ${R.dyn ? 'cykle' : 'szac.'}</span><span class="sa">${AB('b')}instr. · ${R.dyn ? 'cykle' : 'szac.'}</span></div>`;
    let sep = false;
    for (const r of list) {
      if (!sep && (r.file !== mainFile || !r.key)) {
        sep = true;
        html += `<div class="edrow sep"><span class="sn"></span><span class="st">Kod z innych plików (wstawiony inline) albo bez numeru linii</span></div>`;
      }
      const t = r.path && r.line ? (srcFor(ctx, r.path) || '').split('\n')[r.line - 1] || '' : '';
      const cls = !r.A.length ? ' onlyb' : !r.B.length ? ' onlya' : r.A.length !== r.B.length ? ' chg' : '';
      const loop = r.A.some((x) => x.loop) || r.B.some((x) => x.loop);
      const label = r.key ? (r.file === mainFile ? String(r.line) : r.key) : '?';
      html += `<div class="edrow${cls}${loop ? ' loop' : ''}" data-toggle="1" title="Kliknij, żeby ${withAsm ? 'zwinąć' : 'rozwinąć'} asembler"><span class="sn">${esc(label)}</span><span class="st">${t ? CL.highlightC(t) : ''}</span><span class="sa">${side(r.A, R.a)}</span><span class="sa">${side(r.B, R.b)}</span></div><div class="edasm"${withAsm ? '' : ' hidden'}><div class="heat">${asmList(R, R.a, r.A)}</div><div class="heat">${asmList(R, R.b, r.B)}</div></div>`;
    }
    return html + '</div>';
  }

  if (App) App.openElfDiff = openElfDiff;

  CL.ElfDiff = Object.assign(CL.ElfDiff || {}, {
    compare,
    result,
    active,
    pending,
    bar,
    bind,
    render,
    MIX,
    tally,
    work,
    isStack,
    familyOf,
    fmt: { fmt, fmtB, fmtC, dB, dP, pl },
  });
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
