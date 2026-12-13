/* CortexLab — dokładność: rozrzut błędów implementacji f1 (kod z wariantu, emulator ARM) względem wzorca f0
   (funkcja w C liczona na komputerze w cl_real: binary128, jeśli kompilator go ma).

   Przebieg: plan() opisuje argumenty mierzonej funkcji (co jest losowane, co stałe, co jest wyjściem i w jakim
   formacie Q), mainC() generuje harness ARM, który woła f1 w pętli (dane każdej iteracji wpisuje emulator),
   hostC() generuje program wzorca na komputer, a iterReals() daje dane iteracji i deterministycznie z ziarna
   i numeru iteracji, więc wątek roboczy, przeglądarka i komputer liczą na tych samych liczbach.

   Ten plik działa też w wątku roboczym (acc_worker.js): bez DOM, a CL.Harness jest potrzebny tylko do planu. */
(function (CL) {
  'use strict';

  const ESZ = { f32: 4, f64: 8, i8: 1, u8: 1, i16: 2, u16: 2, i32: 4, u32: 4, i64: 8, u64: 8 };
  const BITS = { i8: 8, u8: 8, i16: 16, u16: 16, i32: 32, u32: 32, i64: 64, u64: 64 };
  const SIGNED = new Set(['i8', 'i16', 'i32', 'i64']);
  /** Kody typów elementu w programie wzorca (cl_acc_host.h). */
  const TCODE = { f32: 0, f64: 1, i8: 2, u8: 3, i16: 4, u16: 5, i32: 6, u32: 7, i64: 8, u64: 9 };
  const CT = {
    f32: 'float',
    f64: 'double',
    i8: 'int8_t',
    u8: 'uint8_t',
    i16: 'int16_t',
    u16: 'uint16_t',
    i32: 'int32_t',
    u32: 'uint32_t',
    i64: 'int64_t',
    u64: 'uint64_t',
  };
  const isF = (t) => t === 'f32' || t === 'f64';
  const isNum = (t) => Object.prototype.hasOwnProperty.call(ESZ, t);
  const DEF_ITERS = 100000;
  const MAX_ITERS = 10000000;
  /** Największy plik danych jednej implementacji (wyniki f1) i wejść wzorca: komputer trzyma je na dysku. */
  const MAX_FILE = 2 ** 31 - 1;
  const RET = '@ret';

  /** Ustawienia trybu dokładności zapisywane w projekcie (S.acc). */
  function newSettings() {
    return {
      iters: DEF_ITERS,
      refIn: 'quant', // wzorzec dostaje te same liczby co f1 (tylko błąd obliczeń); 'exact': wartości przed kwantyzacją
      call: 0,
      args: {}, // nazwa → { mode: 'rand' | 'fixed', lo, hi, q }
      outs: {}, // nazwa (RET = wynik) → { q }
      impls: null, // klucze 'wariant|konfiguracja'; null = pierwsza konfiguracja każdego wariantu
      units: 'lsb',
      ref: { func: '', code: '' },
    };
  }
  function migrate(acc) {
    const d = newSettings();
    const a = Object.assign(d, acc && typeof acc === 'object' ? acc : {});
    const r = a.ref && typeof a.ref === 'object' ? a.ref : {};
    // zapis z pliku projektu: tylko tekst (edytor wzorca i parser zakładają łańcuchy)
    a.ref = Object.assign({}, r, {
      func: typeof r.func === 'string' ? r.func : '',
      code: typeof r.code === 'string' ? r.code : '',
    });
    a.args = a.args && typeof a.args === 'object' && !Array.isArray(a.args) ? a.args : {};
    a.outs = a.outs && typeof a.outs === 'object' && !Array.isArray(a.outs) ? a.outs : {};
    a.iters = clampIters(a.iters);
    if (a.refIn !== 'exact') a.refIn = 'quant';
    if (a.units !== 'val') a.units = 'lsb';
    a.call = Math.max(0, a.call | 0);
    if (a.impls !== null && !Array.isArray(a.impls)) a.impls = null;
    if (a.impls) a.impls = a.impls.filter((k) => typeof k === 'string');
    return a;
  }
  function clampIters(v) {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(1, Math.min(MAX_ITERS, n)) : DEF_ITERS;
  }

  // ------------------------------------------------------------------ formaty liczb
  /** Zakres surowych wartości typu całkowitego. */
  function rawRange(t) {
    const b = BITS[t];
    // 64 bity: największa liczba double poniżej 2^63 (2^64), bo 2^63 − 1 jako double to już 2^63; odstęp liczb
    // double w [2^62, 2^63) to 2^10, a w [2^63, 2^64) 2^11
    const top =
      b === 64 ? (SIGNED.has(t) ? 2 ** 63 - 1024 : 2 ** 64 - 2048) : SIGNED.has(t) ? 2 ** (b - 1) - 1 : 2 ** b - 1;
    return SIGNED.has(t) ? [-(2 ** (b - 1)), top] : [0, top];
  }
  /** Domyślny format Q z typu w kodzie: q7_t, q15_t, q31_t, q63_t (CMSIS) → liczba bitów ułamka, float → null. */
  function qFromCtype(ctype, type) {
    if (isF(type)) return null;
    const m = /\bq(7|15|31|63)_t\b/.exec(String(ctype || ''));
    return m ? +m[1] : 0;
  }
  /** Nazwa formatu do pokazania: float, Q15, Q0 (liczba całkowita), Q3.12. */
  function fmtName(type, q) {
    if (isF(type)) return type === 'f32' ? 'float' : 'double';
    if (!q) return 'liczba całkowita';
    const b = BITS[type] - (SIGNED.has(type) ? 1 : 0);
    return q === b ? `Q${q}` : `Q${b - q}.${q}`;
  }
  /** Wartość najmłodszego bitu formatu (1 LSB) albo null dla float. */
  const lsb = (type, q) => (isF(type) ? null : 2 ** -(q || 0));
  /** Domyślny zakres rzeczywisty danych: cały zakres formatu Q, zakres z „Co mierzymy” dla float i liczb całkowitych. */
  function defRange(a, q, H) {
    if (!isF(a.type) && q > 0) {
      const [lo, hi] = rawRange(a.type);
      return [lo * 2 ** -q, hi * 2 ** -q];
    }
    return H && H.rangeOf ? H.rangeOf(a) : isF(a.type) ? [-1, 1] : rawRange(a.type);
  }

  // ------------------------------------------------------------------ plan
  /**
   * Plan argumentów wywołania nr acc.call z rozwiązanej specyfikacji jednego wariantu (H.resolveSpec / rs z
   * variantFiles): {ok, problems: [{level, msg}], func, args: [...], ret, outs, nin, nout, sig}.
   * args[i]: {ai, name, kind: 'buf'|'val', type, ctype, dir, n (elementy), role: 'rand'|'fixed'|'len'|'out',
   *   q, lo, hi, fixed (surowe wartości stałych danych), f0: 'real'|'int'|'out', in0 (pozycja w wejściach wzorca)}.
   * outs[i]: {key, label, n, type, q, off} — wyjścia w kolejności: wynik, potem bufory wyjściowe.
   */
  function plan(rs, acc, H) {
    H = H || CL.Harness;
    acc = migrate(acc);
    const problems = [];
    const err = (msg) => problems.push({ level: 'err', msg });
    const warn = (msg) => problems.push({ level: 'warn', msg });
    const call = rs && rs.calls && rs.calls[acc.call];
    const P = { ok: false, problems, func: '', args: [], ret: null, outs: [], nin: 0, nout: 0, sig: '' };
    if (!call) {
      err('Wybierz w zakładce Kod („Co mierzymy”) funkcję do sprawdzenia.');
      return P;
    }
    P.func = call.func;
    if (call._missing) {
      err(`Funkcji „${call.func}” nie ma w kodzie wariantu.`);
      return P;
    }
    const N = rs.N,
      seed = rs.seed,
      consts = rs._consts || {},
      visible = rs._visible || '';
    const ci = acc.call;
    const dseedOf = (ai) => seed + ai * 7919 + ci * 104729; // jak w mainC: te same stałe dane co w zestawie 1
    const sc0 = {};
    call.args.forEach((a, ai) => {
      if (a.kind === 'val') sc0[a.name] = H.scalarVal(a, 0, N, consts, dseedOf(ai), visible).n;
    });
    const refs = H.lenRefs(call);
    let in0 = 0;
    call.args.forEach((a, ai) => {
      const name = a.name || 'arg' + ai;
      const set = acc.args[name] || {};
      const x = { ai, name, kind: a.kind, type: a.type, ctype: a._ctype || CT[a.type] || '', dir: a.dir || 'val' };
      const bad = (why) => {
        err(
          `Parametr „${name}” (${x.ctype || a.kind}) ${why}. Tryb dokładności obsługuje bufory i parametry liczbowe: ` +
            'opakuj funkcję tak, żeby przyjmowała tablice liczb (np. struktura instancji CMSIS wewnątrz opakowania).',
        );
        x.role = 'bad';
      };
      if (!a.supported) bad('ma typ, którego generator nie obsługuje');
      else if (a.kind === 'obj' || a._rec) bad('jest strukturą');
      else if (a._enum) bad('jest typu enum');
      else if (a._bytes || !isNum(a.type)) bad('nie jest tablicą liczb');
      if (x.role === 'bad') {
        P.args.push(x);
        return;
      }
      if (a.kind === 'buf') {
        const len = H.evalLen(a.len, sc0, N, consts);
        if (!(len >= 1)) {
          err(`Długości bufora „${name}” (${a.len}) nie da się policzyć: wpisz liczbę w „Co mierzymy”.`);
          x.role = 'bad';
          P.args.push(x);
          return;
        }
        x.n = Math.min(len, H.MAX_LEN || 1 << 20) * (a._innerN || 1);
        x.inner = a._inner || '';
        x.decl = H.declType ? H.declType(a) : x.ctype;
        x.len = Math.min(len, H.MAX_LEN || 1 << 20);
        x.q = isF(a.type) ? null : set.q != null && Number.isFinite(+set.q) ? clampQ(+set.q, a.type) : null;
        if (x.dir === 'out') {
          x.role = 'out';
          x.f0 = 'out';
        } else {
          x.role = set.mode === 'fixed' ? 'fixed' : 'rand';
          x.f0 = x.dir === 'inout' ? 'inout' : 'real';
        }
      } else {
        x.n = 1;
        const isLen = H.fixedScalar(a, refs);
        x.q = isF(a.type) ? null : set.q != null && Number.isFinite(+set.q) ? clampQ(+set.q, a.type) : null;
        const q0 = x.q == null ? qFromCtype(x.ctype, a.type) : x.q;
        if (isLen) x.role = 'len';
        else if (set.mode === 'rand' || set.mode === 'fixed') x.role = set.mode;
        else x.role = isF(a.type) || q0 > 0 ? 'rand' : 'fixed';
        x.f0 = x.role === 'rand' || isF(a.type) || q0 > 0 ? 'real' : 'int';
      }
      if (x.q == null && !isF(a.type)) x.q = qFromCtype(x.ctype, a.type);
      if (x.role === 'rand') {
        const d = defRange(a, x.q, H);
        x.lo = Number.isFinite(+set.lo) && set.lo !== '' && set.lo != null ? +set.lo : d[0];
        x.hi = Number.isFinite(+set.hi) && set.hi !== '' && set.hi != null ? +set.hi : d[1];
        if (!(x.lo <= x.hi)) err(`Zakres parametru „${name}”: „od” jest większe niż „do”.`);
      }
      if (x.role === 'fixed' || x.role === 'len') {
        if (a.kind === 'buf') x.fixed = H.bufData(a, 0, x.n, dseedOf(ai), ai).map(Number);
        else {
          const v = H.scalarVal(a, 0, N, consts, dseedOf(ai), visible);
          if (!Number.isFinite(v.n))
            err(`Wartości parametru „${name}” (${a.value}) nie da się policzyć: wpisz liczbę.`);
          x.fixed = [Number.isFinite(v.n) ? v.n : 0];
        }
      }
      if (x.role !== 'out') {
        x.in0 = in0;
        in0 += x.n;
      }
      P.args.push(x);
    });
    P.nin = in0;
    const retNum = call.ret && isNum(call.ret) && (call._retKind || 'num') === 'num';
    let off = 0;
    if (retNum) {
      const set = acc.outs[RET] || {};
      const q = isF(call.ret) ? null : set.q != null ? clampQ(+set.q, call.ret) : qFromCtype(call.retC, call.ret);
      P.ret = { type: call.ret, ctype: call.retC || CT[call.ret], q };
      P.outs.push({ key: RET, label: 'wynik', n: 1, type: call.ret, q, off: 0 });
      off = 1;
    }
    for (const x of P.args) {
      if (x.role !== 'out' && x.f0 !== 'inout') continue;
      const set = acc.outs[x.name] || {};
      let q = x.q;
      if (x.f0 === 'out' && !isF(x.type) && set.q == null) {
        // wyjście bez typu q*_t: format jak wejście tego samego typu (filtr Q15 → Q15)
        const twin = P.args.find((y) => y.role !== 'out' && y.type === x.type && y.q > 0);
        q = qFromCtype(x.ctype, x.type) || (twin ? twin.q : 0);
      }
      if (set.q != null && !isF(x.type)) q = clampQ(+set.q, x.type);
      x.oq = q;
      P.outs.push({ key: x.name, label: x.name, n: x.n, type: x.type, q, off, ai: x.ai });
      x.out0 = off;
      off += x.n;
    }
    P.nout = off;
    if (!P.nout) err(`Funkcja „${call.func}” nic nie zwraca i nie ma bufora wyjściowego: nie ma czego porównać.`);
    if (P.ret && !isF(P.ret.type) && !P.ret.q && P.args.some((y) => y.role === 'rand' && (y.q > 0 || isF(y.type))))
      warn(
        'Wynik jest liczbą całkowitą (Q0), a dane wejściowe są ułamkowe: ustaw format wyniku (np. Q30 dla sumy iloczynów Q15).',
      );
    P.sig = sigKey(P);
    P.ok = !problems.some((p) => p.level === 'err');
    return P;
  }
  /** Bity ułamka w zakresie typu: typ ze znakiem najwyżej Q15 (Q31…), bo bit znaku nie jest częścią ułamka; tak samo
   *  ogranicza wybór formatu zakładka (ustawienie z pliku projektu nie może dać formatu, którego lista nie pokaże). */
  function clampQ(q, type) {
    const b = (BITS[type] || 32) - (SIGNED.has(type) ? 1 : 0);
    return Math.max(0, Math.min(b, Math.round(q) || 0));
  }
  /** Układ wejść i wyjść wzorca: musi być ten sam w każdym wariancie (wzorzec jest jeden). */
  function sigKey(P) {
    return JSON.stringify([
      P.args.map((x) => [x.name, x.role === 'out' ? 'out' : x.f0, x.n, x.f0 === 'int' ? x.type : '']),
      !!P.ret,
    ]);
  }

  // ------------------------------------------------------------------ harness ARM
  /** Harness dokładności (cl_main.c) z rozwiązanej specyfikacji wariantu: {code, problems, layout}. */
  function mainC(rs, acc, H) {
    H = H || CL.Harness;
    const P = plan(rs, acc, H);
    const L = [
      '/* CortexLab: harness dokładności (wygenerowany). Mierzona funkcja jest wołana w pętli: dane każdej iteracji',
      ' * wpisuje emulator (CL_ACC_NEXT), a wyniki czyta po CL_ACC_DONE. Czas nie jest tu mierzony. */',
      '#include "cl_harness.h"',
      '#include "cl_user.h"',
      '',
    ];
    if (!P.ok) {
      L.push('int main(void)', '{', '  return 0;', '}');
      return { code: L.join('\n') + '\n', problems: P.problems.map((p) => p.msg), layout: null, plan: P };
    }
    const argE = [],
      pre = [];
    const syms = [];
    let inRow = 0,
      outRow = 0;
    const ret = P.ret;
    if (ret) {
      L.push(`CL_KEEP volatile ${CT[ret.type]} cl_acc_ret;`);
      syms.push({ sym: 'cl_acc_ret', bytes: ESZ[ret.type], in: -1, out: 0, zero: true });
      outRow = ESZ[ret.type];
    }
    for (const x of P.args) {
      const v = `cl_acc_${x.ai}`;
      const bytes = x.n * ESZ[x.type];
      if (x.kind === 'buf') {
        L.push(`CL_KEEP ${x.decl} ${v}[${x.len}]${x.inner};   /* ${x.name}: ${roleText(x)} */`);
        argE.push(v);
      } else {
        L.push(`CL_KEEP volatile ${CT[x.type]} ${v};   /* ${x.name}: ${roleText(x)} */`);
        pre.push(`    ${CT[x.type]} cl_v${x.ai} = ${v};`);
        argE.push(`cl_v${x.ai}`);
      }
      const s = { sym: v, bytes, in: -1, out: -1, zero: x.role === 'out' };
      if (x.role !== 'out') {
        s.in = inRow;
        inRow += bytes;
      }
      if (x.role === 'out' || x.f0 === 'inout') {
        s.out = outRow;
        outRow += bytes;
      }
      syms.push(s);
    }
    const callStr = `${P.func}(${argE.join(', ')})`;
    L.push(
      '',
      'int main(void)',
      '{',
      '  while (CL_ACC_NEXT()) {',
      ...pre,
      ret ? `    cl_acc_ret = ${callStr};` : `    ${callStr};`,
      '    CL_ACC_DONE();',
      '  }',
      '  return 0;',
      '}',
    );
    return {
      code: L.join('\n') + '\n',
      problems: [],
      layout: { syms, inRow, outRow },
      plan: P,
    };
  }
  function roleText(x) {
    if (x.role === 'out') return 'wyjście';
    const f = fmtName(x.type, x.q);
    if (x.role === 'rand') return `losowe ${fmtR(x.lo)}…${fmtR(x.hi)}, ${f}`;
    if (x.role === 'len') return 'długość (stała)';
    return `stałe (jak w zestawie 1), ${f}`;
  }
  const fmtR = (v) =>
    Math.abs(v) >= 1e5 || (v && Math.abs(v) < 1e-3) ? v.toExponential(3) : String(+v.toPrecision(6));

  // ------------------------------------------------------------------ wzorzec (komputer)
  /** Typ parametru wzorca f0. */
  function f0Type(x) {
    if (x.role === 'out' || x.f0 === 'inout') return 'cl_real *';
    if (x.kind === 'buf') return 'const cl_real *';
    return x.f0 === 'int' ? CT[x.type] : 'cl_real';
  }
  /** Prototyp wzorca z planu: cl_real f0(const cl_real *x, cl_real *y, int32_t n). */
  function f0Proto(P, name) {
    const ps = P.args.map((x) => {
      const t = f0Type(x);
      return t.endsWith('*') ? `${t}${x.name}` : `${t} ${x.name}`;
    });
    return `${P.ret ? 'cl_real' : 'void'} ${name}(${ps.length ? ps.join(', ') : 'void'})`;
  }
  const refName = (func) => `${func}_wzorzec`;
  /** Słowo „element” po liczbie (jak U.plw; ten plik działa też w wątku bez util.js): 1, 2–4 (bez 12–14), reszta. */
  const elements = (n) =>
    n === 1 ? 'element' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'elementy' : 'elementów';
  /** Szablon pliku wzorca dla planu (gdy użytkownik nie ma jeszcze swojego). */
  function template(P) {
    const name = refName(P.func);
    const ins = P.args.filter((x) => x.role === 'rand' || x.role === 'fixed');
    const lines = [
      `/* Wzorzec dla ${P.func}: liczy to samo na komputerze, w typie`,
      ' * cl_real (binary128, 113 bitów mantysy, gdy kompilator go ma).',
      ' * Dane są już wartościami rzeczywistymi: element Q15 = liczba / 2^15.',
      ' * Funkcje z cl_ref.h: cl_sin, cl_cos, cl_atan2, cl_sqrt, cl_exp,',
      ' * cl_log, cl_pow, cl_fabs, cl_round… i stałe CL_PI, CL_E, CL_SQRT2.',
      ' * Stałą ułamkową zapisz jako CL_R(0.1), żeby nie straciła bitów. */',
      '#include "cl_ref.h"',
      '',
    ];
    if (ins.length) {
      lines.push(
        '/* Wejścia:',
        ...ins.map((x) => ` *   ${x.name}${x.kind === 'buf' ? `[${x.n}]` : ''}: ${roleText(x)}`),
        ' */',
      );
    }
    lines.push(f0Proto(P, name), '{');
    const outs = P.args.filter((x) => x.role === 'out' || x.f0 === 'inout');
    for (const x of outs)
      lines.push(
        x.f0 === 'inout'
          ? `    /* ${x.name}: na wejściu dane, na wyjściu wynik */`
          : `    /* ${x.name}: wynik, ${x.n} ${elements(x.n)} */`,
        `    for (int i = 0; i < ${x.n}; i++)`,
        `        ${x.name}[i] = ${x.f0 === 'inout' ? `${x.name}[i]` : '0'};   /* wpisz tu dokładny algorytm */`,
      );
    if (P.ret) {
      const buf = ins.find((x) => x.kind === 'buf');
      if (buf) {
        lines.push(
          '    cl_real acc = 0;',
          `    for (int i = 0; i < ${buf.n}; i++)`,
          `        acc += ${buf.name}[i];   /* wpisz tu dokładny algorytm */`,
          '    return acc;',
        );
      } else lines.push('    return 0;   /* wpisz tu dokładny wynik */');
    }
    lines.push('}', '');
    return { name, code: lines.join('\n') };
  }
  /** Funkcje w kodzie wzorca (nie static): [{name}], do wyboru nazwy f0. */
  function refFuncs(code) {
    const out = [];
    const src = String(code || '')
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/\/\/[^\n]*/g, ' ')
      .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
      .replace(/^[ \t]*#.*$/gm, ' ');
    const re = /(^|[;}\s])((?:const\s+)?[A-Za-z_][\w\s*]*?)\b([A-Za-z_]\w*)\s*\(([^;{}()]*)\)\s*\{/g;
    let m;
    while ((m = re.exec(src))) {
      const n = m[3];
      // cała deklaracja (od poprzedniego ; albo }): „static” przed typem wyniku wyklucza funkcję
      const at = m.index + m[1].length;
      const head = src.slice(Math.max(src.lastIndexOf(';', at), src.lastIndexOf('}', at)) + 1, at) + m[2];
      if (!['if', 'for', 'while', 'switch', 'return', 'sizeof'].includes(n) && !/\bstatic\b/.test(head)) out.push(n);
    }
    return [...new Set(out)];
  }
  /** Program wzorca (cl_acc_host.c): wywołanie f0 dla jednej iteracji, reszta w runtime/cl_acc_host.h. */
  function hostC(P, func) {
    const L = [
      '/* CortexLab: program wzorca (komputer), wygenerowany. Wzorzec jest w wzorzec.c. */',
      '#include "cl_ref.h"',
      '#include <stdint.h>',
      '',
      `${f0Proto(P, func)};`,
      '',
      `#define CL_NIN ${Math.max(1, P.nin)}`,
      `#define CL_NOUT ${P.nout}`,
      '',
      'static void cl_call(const double *in, cl_real *out)',
      '{',
    ];
    const argE = [];
    for (const x of P.args) {
      const a = `cl_a${x.ai}`;
      if (x.role === 'out') argE.push(`out + ${x.out0}`);
      else if (x.f0 === 'inout') {
        L.push(`  for (int i = 0; i < ${x.n}; i++) out[${x.out0} + i] = (cl_real)in[${x.in0} + i];`);
        argE.push(`out + ${x.out0}`);
      } else if (x.kind === 'buf') {
        L.push(
          `  static cl_real ${a}[${x.n}];`,
          `  for (int i = 0; i < ${x.n}; i++) ${a}[i] = (cl_real)in[${x.in0} + i];`,
        );
        argE.push(a);
      } else if (x.f0 === 'int') argE.push(`(${CT[x.type]})in[${x.in0}]`);
      else argE.push(`(cl_real)in[${x.in0}]`);
    }
    const c = `${func}(${argE.join(', ')})`;
    L.push(P.ret ? `  out[0] = (cl_real)${c};` : `  ${c};`, '}', '', '#include "cl_acc_host.h"', '');
    return L.join('\n');
  }

  // ------------------------------------------------------------------ dane iteracji
  /** Generator liczb iteracji i: sfc32 z ziarnem z (seed, i), więc każdą iterację da się odtworzyć osobno. */
  function iterRng(seed, i) {
    const mix = (x) => {
      x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
      x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
      return (x ^ (x >>> 16)) >>> 0;
    };
    let a = mix((seed >>> 0) ^ 0x9e3779b9),
      b = mix((i >>> 0) ^ 0x85ebca6b),
      c = mix(a ^ b ^ 0xc2b2ae35),
      d = 1;
    const next = () => {
      const t = (((a + b) | 0) + d) | 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (c << 21) | (c >>> 11);
      c = (c + t) | 0;
      return t >>> 0;
    };
    for (let k = 0; k < 12; k++) next();
    // liczba z [0, 1) z 53 bitami
    return () => ((next() >>> 5) * 67108864 + (next() >>> 6)) / 9007199254740992;
  }
  /** Wartość x zapisana w typie f1: float zaokrąglony, liczba Q zaokrąglona do najbliższej i przycięta do typu. */
  function quant(x, type, q) {
    if (type === 'f32') return Math.fround(x);
    if (type === 'f64') return x;
    const [lo, hi] = rawRange(type);
    const r = Math.round(x * 2 ** (q || 0));
    return r < lo ? lo : r > hi ? hi : r;
  }
  /** Wartość rzeczywista surowej liczby formatu (dla float: ta sama liczba). */
  const realOf = (raw, type, q) => (isF(type) ? raw : raw * 2 ** -(q || 0));

  /**
   * Wejścia jednej iteracji: x (wartości rzeczywiste przed kwantyzacją, w kolejności wejść planu wzorca).
   * Planem bazowym jest plan pierwszego wariantu: z niego są stałe dane (wartości rzeczywiste), które każda
   * implementacja zapisuje w swoim formacie.
   */
  function iterReals(base, seed, i, out) {
    const r = iterRng(seed, i);
    const x = out || new Float64Array(Math.max(1, base.nin));
    for (const a of base.args) {
      if (a.role === 'out' || a.role === 'bad') continue;
      if (a.role === 'rand') {
        const w = a.hi - a.lo;
        for (let k = 0; k < a.n; k++) x[a.in0 + k] = a.lo + r() * w;
      } else for (let k = 0; k < a.n; k++) x[a.in0 + k] = realOf(a.fixed[k % a.fixed.length], a.type, a.q);
    }
    return x;
  }
  /** Wejścia wzorca z wartości iteracji: te same liczby co w implementacji (quant) albo wartości dokładne. */
  function refInputs(base, impl, x, refIn, out) {
    const y = out || new Float64Array(Math.max(1, base.nin));
    for (let k = 0; k < impl.args.length; k++) {
      const a = impl.args[k];
      if (a.role === 'out' || a.role === 'bad') continue;
      const b = base.args[k];
      for (let j = 0; j < a.n; j++) {
        const v = x[b.in0 + j];
        if (a.f0 === 'int') y[b.in0 + j] = quant(v, a.type, 0);
        else y[b.in0 + j] = refIn === 'exact' && a.role === 'rand' ? v : realOf(quant(v, a.type, a.q), a.type, a.q);
      }
    }
    return y;
  }
  /** Wejścia wzorca dla iteracji [t.from, t.from + t.count): t.base.nin liczb double na iterację (plik in_<g>.bin).
   *  t: {base, impl (plan implementacji z tej grupy), refIn, seed, from, count}. */
  function refBlock(t) {
    const nin = Math.max(1, t.base.nin);
    const out = new Float64Array(t.count * nin);
    const x = new Float64Array(nin),
      y = new Float64Array(nin);
    for (let i = 0; i < t.count; i++) {
      iterReals(t.base, t.seed, t.from + i, x);
      refInputs(t.base, t.impl, x, t.refIn, y);
      out.set(y, i * nin);
    }
    return out;
  }
  /** Surowe bajty wejść implementacji (układ layout.syms) z wartości iteracji. */
  function rawInputs(base, impl, layout, x, dv, off) {
    let si = impl.ret ? 1 : 0;
    for (let k = 0; k < impl.args.length; k++) {
      const a = impl.args[k],
        s = layout.syms[si++];
      if (a.role === 'out') continue;
      const b = base.args[k],
        sz = ESZ[a.type];
      let o = off + s.in;
      for (let j = 0; j < a.n; j++, o += sz) {
        const v = quant(x[b.in0 + j], a.type, a.f0 === 'int' ? 0 : a.q);
        switch (a.type) {
          case 'f32':
            dv.setFloat32(o, v, true);
            break;
          case 'f64':
            dv.setFloat64(o, v, true);
            break;
          case 'i8':
            dv.setInt8(o, v);
            break;
          case 'u8':
            dv.setUint8(o, v);
            break;
          case 'i16':
            dv.setInt16(o, v, true);
            break;
          case 'u16':
            dv.setUint16(o, v, true);
            break;
          case 'i32':
            dv.setInt32(o, v, true);
            break;
          case 'u32':
            dv.setUint32(o, v, true);
            break;
          case 'i64':
            dv.setBigInt64(o, BigInt(v), true);
            break;
          case 'u64':
            dv.setBigUint64(o, BigInt(v), true);
            break;
        }
      }
    }
  }
  /** Klucz grupy wejść wzorca: implementacje z tym samym kluczem dzielą wyniki wzorca. */
  function groupKey(impl, refIn) {
    return JSON.stringify(
      impl.args.map((a) =>
        a.role === 'out' || a.role === 'bad'
          ? 0
          : a.f0 === 'int'
            ? ['i', a.type]
            : refIn === 'exact' && a.role === 'rand'
              ? 'x'
              : [a.type, a.q],
      ),
    );
  }
  /** Opis wyjść implementacji dla programu wzorca: dla każdego elementu (kod typu, bity ułamka). */
  function outFormats(impl) {
    const f = [];
    for (const o of impl.outs) for (let k = 0; k < o.n; k++) f.push(TCODE[o.type], o.q || 0);
    return f;
  }

  // ------------------------------------------------------------------ f1 w emulatorze
  /** Adresy buforów harnessu dokładności w ELF-ie: layout.syms z polem addr. */
  function bindSyms(elf, layout) {
    return layout.syms.map((s) => {
      const e = elf.symbols.find((q) => q.name === s.sym && q.type === 1) || elf.symbols.find((q) => q.name === s.sym);
      if (!e) throw new Error(`W programie nie ma bufora ${s.sym} (harness dokładności nie został zbudowany?).`);
      return Object.assign({ addr: e.addr >>> 0 }, s);
    });
  }
  /**
   * Iteracje [t.from, t.from + t.count) implementacji w emulatorze (bez modelu czasu): dane z ziarna, wyniki surowe.
   * t: {base, impl, layout, seed, from, count, core}; syms z bindSyms. → {out: Uint8Array(count × outRow), ins, error}
   */
  function runTask(elf, syms, t) {
    const L = t.layout;
    const out = new Uint8Array(t.count * L.outRow);
    const row = new Uint8Array(Math.max(1, L.inRow)),
      dv = new DataView(row.buffer);
    const x = new Float64Array(Math.max(1, t.base.nin));
    let k = 0;
    const res = CL.Machine.loop(elf, {
      core: t.core,
      perIter: t.perIter || 50e6,
      next(mem) {
        if (k >= t.count) return false;
        iterReals(t.base, t.seed, t.from + k, x);
        rawInputs(t.base, t.impl, L, x, dv, 0);
        for (const s of syms) {
          const r = mem.find(s.addr);
          if (!r || s.addr + s.bytes > r.end) throw new Error(`Bufor ${s.sym} poza pamięcią programu.`);
          if (s.in >= 0) r.u8.set(row.subarray(s.in, s.in + s.bytes), s.addr - r.base);
          else if (s.zero) r.u8.fill(0, s.addr - r.base, s.addr - r.base + s.bytes);
        }
        return true;
      },
      done(mem) {
        const o = k * L.outRow;
        for (const s of syms) {
          if (s.out < 0) continue;
          const r = mem.find(s.addr);
          out.set(r.u8.subarray(s.addr - r.base, s.addr - r.base + s.bytes), o + s.out);
        }
        k++;
      },
    });
    let error = null;
    if (!res.ok) error = res.halted.msg || `Program zatrzymał się (${res.halted.kind}).`;
    else if (k !== t.count) error = `Program skończył pętlę po ${k} z ${t.count} iteracji.`;
    return { out, ins: res.ins, iters: k, error };
  }

  // ------------------------------------------------------------------ wyniki
  /** Wartość błędu w wybranych jednostkach: LSB formatu wyjścia (gdy jest stałoprzecinkowe) albo wartość. */
  function inUnits(v, o, units) {
    const l = units === 'lsb' ? lsb(o.type, o.q) : null;
    return l ? v / l : v;
  }

  CL.Acc = {
    DEF_ITERS,
    MAX_ITERS,
    MAX_FILE,
    RET,
    ESZ,
    TCODE,
    BITS,
    isF,
    newSettings,
    migrate,
    clampIters,
    rawRange,
    qFromCtype,
    fmtName,
    lsb,
    plan,
    mainC,
    f0Proto,
    refName,
    template,
    refFuncs,
    hostC,
    iterRng,
    quant,
    realOf,
    iterReals,
    refInputs,
    refBlock,
    rawInputs,
    groupKey,
    outFormats,
    inUnits,
    sigKey,
    bindSyms,
    runTask,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
