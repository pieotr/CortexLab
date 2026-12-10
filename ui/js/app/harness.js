/* CortexLab — generator harnessu: z sygnatury funkcji robi main() z danymi, pomiarem i wyjściami */
(function (CL) {
  'use strict';
  const C = CL.C;
  const OUTT = { f32: 0, i32: 1, i16: 2, u32: 3, f64: 4, i8: 5, u16: 6, u8: 7 };
  const CTYPE = {
    f32: 'float',
    f64: 'double',
    i32: 'int32_t',
    u32: 'uint32_t',
    i16: 'int16_t',
    u16: 'uint16_t',
    i8: 'int8_t',
    u8: 'uint8_t',
    i64: 'int64_t',
    u64: 'uint64_t',
  };
  // rodzaje danych wejściowych bufora liczb (pierwsze pięć to podstawowe, reszta zostaje dla zgodności)
  const FILLS = [
    ['noise', 'losowe (jednostajnie)'],
    ['sine', 'sinus (2 tony)'],
    ['ramp', 'rampa (od min do max)'],
    ['const', 'stała'],
    ['csv', 'własne dane (CSV)'],
    ['zeros', 'zera'],
    ['ones', 'jedynki (= max)'],
    ['impulse', 'impuls'],
  ];
  // dane dla struktur i typów spoza kodu: bajty
  const BYTE_FILLS = [
    ['zeros', 'zera'],
    ['noise', 'losowe bajty'],
    ['const', 'każdy bajt = stała'],
    ['csv', 'własne bajty (CSV)'],
  ];
  // rodzaje, których dane podaje użytkownik: takie same w każdym zestawie danych
  const FIXED_FILLS = new Set(['const', 'csv', 'zeros']);
  // zakres typu (64-bit: tyle, ile JS liczy dokładnie)
  const TYPE_RANGE = {
    i8: [-128, 127],
    u8: [0, 255],
    i16: [-32768, 32767],
    u16: [0, 65535],
    i32: [-2147483648, 2147483647],
    u32: [0, 4294967295],
    i64: [-9007199254740991, 9007199254740991],
    u64: [0, 9007199254740991],
    f32: [-3.4028234663852886e38, 3.4028234663852886e38],
    f64: [-Number.MAX_VALUE, Number.MAX_VALUE],
  };
  // domyślny zakres danych: połowa zakresu typu dla liczb całkowitych (sumy iloczynów bez przepełnienia), ±1 dla float
  const DEF_RANGE = {
    f32: [-1, 1],
    f64: [-1, 1],
    i8: [-63, 63],
    u8: [0, 126],
    i16: [-16383, 16383],
    u16: [0, 32766],
    i32: [-100000, 100000],
    u32: [0, 100000],
    i64: [-100000, 100000],
    u64: [0, 100000],
  };
  const isFloat = (t) => t === 'f32' || t === 'f64';
  const isNum = (x) => x !== '' && x != null && !(typeof x === 'string' && !x.trim()) && Number.isFinite(Number(x));
  const isBoolT = (a) => /^(bool|_Bool)$/.test(String(a._ctype || '').trim());
  /** Representable range of the argument's element type ([0, 1] for bool). */
  function typeRange(a) {
    return isBoolT(a) ? [0, 1] : TYPE_RANGE[a.type] || [0, 255];
  }
  /** Default data range of an argument (what "losowe" uses without min/max). */
  function defRange(a) {
    return isBoolT(a) ? [0, 1] : DEF_RANGE[a.type] || [0, 255];
  }
  /** Data range [min, max] of an argument (user values where they are numbers). */
  function rangeOf(a) {
    const d = defRange(a);
    return [isNum(a.min) ? Number(a.min) : d[0], isNum(a.max) ? Number(a.max) : d[1]];
  }
  function parseCsv(csv) {
    return String(csv || '')
      .split(/[\s,;]+/)
      .filter(Boolean);
  }

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s ^= s << 13;
      s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5;
      s >>>= 0;
      return s / 4294967296;
    };
  }
  /** Value stored in an element of `type`: float rounding, integers rounded and clamped to the type. */
  function fit(v, type) {
    if (!Number.isFinite(v)) v = 0;
    if (type === 'f32') return Math.fround(Math.max(-3.4028234663852886e38, Math.min(3.4028234663852886e38, v)));
    if (type === 'f64') return v;
    const r = TYPE_RANGE[type] || TYPE_RANGE.u8;
    return Math.max(r[0], Math.min(r[1], Math.round(v)));
  }
  /**
   * Deterministic data. Generated kinds (sine, noise, ramp, ones, impulse) span `range` ([min, max]; default:
   * DEF_RANGE of the type), const/csv/zeros are taken as they are. Every seed gives other data (also the sine:
   * its phases and frequencies come from the seed, so two buffers never get the same samples).
   */
  function genData(fill, len, type, seed, value, csv, range) {
    const r = rng(seed),
      out = new Array(len);
    const [lo, hi] = range || DEF_RANGE[type] || [-1, 1];
    const map = (v) => lo + ((v + 1) / 2) * (hi - lo); // v z [-1, 1] → [lo, hi]
    let ph1 = 0,
      ph2 = 0,
      f1 = 5,
      f2 = 23;
    if (fill === 'sine') {
      ph1 = r() * 2 * Math.PI;
      ph2 = r() * 2 * Math.PI;
      f1 = 3 + Math.floor(r() * 5);
      f2 = 17 + Math.floor(r() * 13);
    }
    const vals = fill === 'csv' ? parseCsv(csv).map(Number) : null;
    for (let i = 0; i < len; i++) {
      let v;
      switch (fill) {
        case 'sine': {
          const t = (2 * Math.PI * i) / Math.max(len, 1);
          v = map(0.6 * Math.sin(f1 * t + ph1) + 0.3 * Math.sin(f2 * t + ph2));
          break;
        }
        case 'noise':
          v = map(r() * 2 - 1);
          break;
        case 'ramp':
          v = len > 1 ? lo + ((hi - lo) * i) / (len - 1) : lo;
          break;
        case 'ones':
          v = map(1);
          break;
        case 'impulse':
          v = map(i === 0 ? 1 : 0);
          break;
        case 'const':
          v = Number(value) || 0;
          break;
        case 'csv':
          v = vals.length ? vals[i % vals.length] : 0;
          break;
        default:
          v = 0;
      }
      out[i] = fit(v, type);
    }
    return out;
  }
  /** Extreme values: min, max and 0 (the middle when 0 is out of range), shifted by `off` between buffers. */
  function edgeData(len, type, range, off) {
    const [lo, hi] = range;
    const z = lo <= 0 && hi >= 0 ? 0 : lo + (hi - lo) / 2;
    const pat = [lo, hi, z];
    const out = new Array(len);
    for (let i = 0; i < len; i++) out[i] = fit(pat[(i + (off || 0)) % 3], type);
    return out;
  }
  /** Enum constants: in order in the first data set, picked at random in the others. */
  function enumData(names, len, seed, s) {
    const r = rng(seed),
      out = new Array(len);
    for (let i = 0; i < len; i++) out[i] = names[s ? Math.floor(r() * names.length) : i % names.length];
    return out;
  }
  /** Initializer rows: `per` literals per line. */
  function rows(data, type, per, ind) {
    const out = [];
    for (let i = 0; i < data.length; i += per)
      out.push(
        (ind || '  ') +
          data
            .slice(i, i + per)
            .map((v) => lit(v, type))
            .join(', '),
      );
    return out.join(',\n');
  }
  function lit(v, type) {
    if (typeof v === 'string') return v; // stała enuma
    if (type === 'f32') {
      if (!Number.isFinite(v)) return '0.0f';
      let s = Math.fround(v).toPrecision(9);
      s = String(Number(s));
      if (!/[.eE]/.test(s)) s += '.0';
      return s + 'f';
    }
    if (type === 'f64') {
      if (!Number.isFinite(v)) return '0.0';
      let s = String(v);
      if (!/[.eE]/.test(s)) s += '.0';
      return s;
    }
    if (type === 'i64') return Math.trunc(v) + 'LL';
    if (type === 'u64') return Math.max(0, Math.trunc(v)) + 'ULL';
    if (type === 'u32') return (v >>> 0) + 'u';
    if ((v | 0) === -2147483648) return '(-2147483647 - 1)';
    return String(v | 0);
  }

  // parametry rozmiaru: n, len, blockSize, n_len, x_len, numSamples… → N
  const SIZE_NAMES = new RegExp(
    '^(n|len|length|size|count|cnt|num|block|blocksize|block_size|samples|nsamples|liczba|dlugosc|rozmiar' +
      '|(n|x|in|input|src|data|sig|signal|buf|block|sample|samples|frame)_?(len|length|size|count|cnt|num|n)' +
      '|(len|num|n)_?(x|in|src|data|samples|elems|elements|points|items))$',
    'i',
  );
  // liczba współczynników filtru: taps, numTaps, order, c_len, h_len, coef_len, numCoeffs… → 32
  const TAP_NAMES = new RegExp(
    '^(taps|numtaps|ntaps|order|m|k' +
      '|(c|h|w|k|coef|coefs|coeff|coeffs|filt|filter|kernel|tap|wsp)_?(len|length|size|count|cnt|num|n)' +
      '|(num|n)_?(coef|coefs|coeff|coeffs|taps))$',
    'i',
  );
  // ------------------------------------------------------------------ typy z kodu wariantu
  const SRC_RE = /\.(c|cpp|cc)$/i;
  const CPP_RE = /\.(cpp|cc)$/i;
  const HDR_RE = /\.(h|hh|hpp|inc)$/i;
  const base = (p) => String(p).replace(/\\/g, '/').split('/').pop();
  // typy liczbowe, których rozmiar różni się między GCC i clang: wartość tak (konwersja), bufor nie
  const VALUE_ONLY = {
    int_fast8_t: 'i32',
    int_fast16_t: 'i32',
    uint_fast8_t: 'u32',
    uint_fast16_t: 'u32',
    wchar_t: 'u32',
  };

  const scanMemo = new Map();
  function memo(map, key, fn) {
    if (map.has(key)) return map.get(key);
    const v = fn();
    if (map.size > 64) map.delete(map.keys().next().value);
    map.set(key, v);
    return v;
  }
  function scanOf(code) {
    return memo(scanMemo, code, () => {
      try {
        return C.scanTop(code);
      } catch (e) {
        return { T: [], funcs: [], globals: [], typedefs: [], items: [], src: code };
      }
    });
  }
  const refsMemo = new Map();
  /** Identifiers used by a piece of C text (tags as "tag:name"). */
  function refsOf(text) {
    return memo(refsMemo, text, () => {
      const T = C.lex(C.stripComments(text)).filter((t) => t.t !== 'pp');
      return C.refsIn(T, 0, T.length);
    });
  }
  const norm = (t) => C.stripComments(t).replace(/\s+/g, ' ').trim();

  /** Enumerators of an enum body (tokens open..close) with values where they can be computed. */
  function enumConsts(T, open, close, src, known) {
    const out = [];
    let prev = -1,
      s = open + 1;
    for (let k = open + 1, d = 0; k <= close; k++) {
      const v = T[k].t === 'op' ? T[k].v : '';
      if (v === '(' || v === '[' || v === '{') d++;
      else if ((v === ')' || v === ']' || v === '}') && k < close) d--;
      if (k === close || (v === ',' && d === 0)) {
        if (k > s && T[s].t === 'id') {
          let val = prev + 1;
          const eq = T.slice(s, k).findIndex((t) => t.v === '=');
          if (eq >= 0) val = evalConst(src.slice(T[s + eq].e, T[k - 1].e), known);
          out.push({ name: T[s].v, value: val });
          known[T[s].v] = val;
          prev = Number.isFinite(val) ? val : NaN;
        }
        s = k + 1;
      }
    }
    return out;
  }
  /** Value of a constant expression with numbers, known macros and enumerators (NaN when unknown). */
  function evalConst(expr, known, depth) {
    if ((depth || 0) > 8) return NaN;
    const text = C.stripComments(String(expr))
      .replace(/\b0[xX][0-9a-fA-F]+[uUlL]*\b/g, (m) => String(parseInt(m, 16)))
      .replace(/\b(\d+)[uUlL]+\b/g, '$1')
      .replace(/\b[A-Za-z_]\w*\b/g, (m) => {
        const v = known[m];
        if (typeof v === 'number') return Number.isFinite(v) ? '(' + v + ')' : '?';
        if (typeof v === 'string') {
          const r = evalConst(v, known, (depth || 0) + 1);
          return Number.isFinite(r) ? '(' + r + ')' : '?';
        }
        return '?';
      });
    return arith(text);
  }

  /**
   * Members of a struct/union body (tokens open..close): [{spec, decls: [{name, ptr, bits, dims}]} | {anon, spec}].
   * null when the body has preprocessor lines (members would depend on #if).
   */
  function bodyFields(T, open, close, src) {
    const out = [];
    let s = open + 1;
    for (let k = open + 1, d = 0; k < close; k++) {
      if (T[k].t === 'pp') return null;
      const v = T[k].t === 'op' ? T[k].v : '';
      if (v === '(' || v === '[' || v === '{') d++;
      else if (v === ')' || v === ']' || v === '}') d--;
      else if (v === ';' && d === 0) {
        if (k > s) {
          const m = C.parseDecl(T, s, k, src);
          const spec = {
            kw: m.kw,
            tag: m.tag,
            builtin: m.builtin,
            tname: m.tname,
            hasBody: !!m.body,
            fields: m.body && m.kw !== 'enum' ? bodyFields(T, m.body[0], m.body[1], src) : null,
          };
          const decls = m.decls.filter((dd) => dd.name);
          out.push(
            decls.length
              ? {
                  spec,
                  decls: decls.map((dd) => ({
                    name: dd.name,
                    ptr: dd.ptr > 0 || dd.fnptr,
                    bits: !!dd.bits,
                    dims: dd.dims.length,
                  })),
                }
              : { anon: true, spec },
          );
        }
        s = k + 1;
      }
    }
    return out;
  }

  /** Top-level declarations of one file, ready for cl_user.h (header extraction), and its type facts. */
  const modelMemo = new Map();
  function model(code) {
    return memo(modelMemo, code, () => buildModel(code));
  }
  function buildModel(code) {
    const sc = scanOf(code),
      T = sc.T;
    const items = [],
      types = []; // {kind:'typedef'|'tag', …} do środowiska typów
    const macros = {},
      consts = {};
    let dirty = false; // definicje z łączeniem zewnętrznym (nagłówek nie nadaje się do wielokrotnego #include)
    const known = {};
    for (const it of sc.items) {
      if (it.kind === 'pp') {
        const p = C.ppInfo(it.text);
        const text = C.stripComments(it.text).trim();
        if (p.dir === 'include') items.push({ k: 'inc', text, path: p.path, sys: p.sys });
        else if (p.dir === 'define' && p.name) {
          const params = p.params
            ? p.params
                .slice(1, -1)
                .split(',')
                .map((x) => x.trim())
            : null;
          const refs = new Set([...refsOf(p.body)].filter((r) => !params || !params.includes(r)));
          items.push({ k: 'def', text, name: p.name, names: ['m:' + p.name], refs });
          macros[p.name] = { params, body: p.body };
          if (!params) known[p.name] = p.body;
        } else if (p.dir === 'undef') items.push({ k: 'undef', text, name: p.name, names: ['m:' + p.name] });
        else if (p.dir === 'if' || p.dir === 'ifdef' || p.dir === 'ifndef')
          items.push({ k: 'if', text, refs: p.name ? new Set([p.name]) : refsOf(p.expr || '') });
        else if (/^elif/.test(p.dir))
          items.push({ k: 'elif', text, refs: p.name ? new Set([p.name]) : refsOf(p.expr || '') });
        else if (p.dir === 'else') items.push({ k: 'else', text });
        else if (p.dir === 'endif') items.push({ k: 'endif', text });
        else if (p.dir === 'pragma' && /^pack\b/.test(p.expr || '')) items.push({ k: 'pragma', text });
        continue; // #error, #warning, #line i inne pragmy nie trafiają do nagłówka
      }
      if (it.kind === 'func') {
        const fn = sc.funcs[it.fi];
        const full = code.slice(fn.s, fn.bodyE);
        const inl = /\b(inline|__inline|__inline__|__STATIC_INLINE|__STATIC_FORCEINLINE)\b/.test(fn.sigText);
        if (fn.isStatic) {
          items.push({ k: 'static', text: full, names: [fn.name], refs: refsOf(fn.sigText) });
          continue;
        }
        if (!inl) dirty = true;
        const proto = protoText(fn.sigText);
        items.push({ k: 'proto', text: proto, hText: inl ? full : proto, name: fn.name, fn, refs: refsOf(proto) });
        continue;
      }
      const d = C.parseDecl(T, it.a, it.b, code);
      const text = code.slice(it.s, it.e);
      const st = d.storage;
      const isStatic = st.includes('static'),
        isExtern = st.includes('extern');
      // enumeratory, tagi i typedefy zdefiniowane w tej deklaracji
      const names = [];
      let econsts = null;
      if (d.body && d.kw === 'enum') {
        econsts = enumConsts(T, d.body[0], d.body[1], code, known);
        for (const c of econsts) {
          names.push(c.name);
          consts[c.name] = c.value;
        }
      }
      const fields = d.body && d.kw !== 'enum' ? bodyFields(T, d.body[0], d.body[1], code) : null;
      if (d.body && d.tag) {
        names.push('tag:' + d.tag);
        types.push({ kind: 'tag', tag: d.tag, kw: d.kw, complete: true, consts: econsts, fields });
      } else if (d.tag && !d.body) types.push({ kind: 'tag', tag: d.tag, kw: d.kw, complete: false });
      const spec = {
        kw: d.kw,
        tag: d.tag,
        builtin: d.builtin,
        tname: d.tname,
        hasBody: !!d.body,
        consts: econsts,
        fields,
      };
      if (d.typedef) {
        for (const dd of d.decls) if (dd.name) names.push(dd.name);
        for (const dd of d.decls)
          if (dd.name) types.push({ kind: 'typedef', name: dd.name, spec, decl: dd, ii: items.length });
        items.push({ k: 'type', text, names, refs: refsOf(text) });
        continue;
      }
      const decls = d.decls.filter((dd) => dd.name);
      if (!decls.length) {
        // struct X {…};  enum {A, B};  struct X;  (bez zmiennych)
        if (d.body || d.kw) items.push({ k: 'type', text, names, refs: refsOf(text) });
        continue;
      }
      const funcDecl = decls.every((dd) => dd.fn && !dd.fnptr);
      if (funcDecl || isExtern || isStatic) {
        // prototyp, deklaracja extern albo dana static: tylko w nagłówku dołączanym w całości
        let ht = text;
        if (d.body && d.tag) {
          const tt = typeText(T, d, code);
          items.push({ k: 'type', text: tt, names, refs: refsOf(tt) });
          ht = code.slice(it.s, T[d.kwAt].s) + d.kw + ' ' + d.tag + code.slice(T[d.specLast].e, it.e);
        }
        items.push({ k: 'hdr', text: ht, names: decls.map((dd) => dd.name), refs: refsOf(ht) });
        continue;
      }
      // zmienna globalna: w nagłówku tylko deklaracja extern (bez inicjalizatora)
      dirty = true;
      let specText;
      if (d.body && d.tag) {
        const tt = typeText(T, d, code);
        items.push({ k: 'type', text: tt, names, refs: refsOf(tt) });
        specText = d.kw + ' ' + d.tag;
      } else if (d.body) specText = code.slice(T[d.kwAt].s, T[d.specLast].e);
      else specText = d.kw ? d.kw + (d.tag ? ' ' + d.tag : '') : d.builtin.join(' ') || d.tname || 'int';
      const quals = [...new Set(d.quals.filter((q) => q === 'const' || q === 'volatile'))];
      const dtext = decls.map((dd) => declText(T, dd, code)).join(', ');
      const ext = `extern ${quals.length ? quals.join(' ') + ' ' : ''}${specText} ${dtext};`;
      items.push({
        k: 'var',
        text: ext,
        names: decls.map((dd) => dd.name).concat(d.body && !d.tag ? names : []),
        refs: refsOf(ext),
      });
    }
    return { items, types, macros, consts, dirty, funcs: sc.funcs };
  }
  /** "struct X { … } attrs;" taken out of a declaration that also defines variables. */
  function typeText(T, d, code) {
    return code.slice(T[d.kwAt].s, T[d.specLast].e) + ';';
  }
  /** Declarator without initializer and without the first array dimension ("buf[N][4]" -> "buf[][4]"). */
  function declText(T, dd, code) {
    const end = dd.end;
    let lb = -1;
    if (!dd.arrptr)
      for (let k = dd.a; k < end; k++)
        if (T[k].v === '[' && T[k].t === 'op') {
          lb = k;
          break;
        }
    if (lb < 0) return code.slice(T[dd.a].s, T[end - 1].e);
    const rb = C.matchClose(T, lb);
    return (code.slice(T[dd.a].s, T[lb].e) + code.slice(T[rb].s, T[end - 1].e)).replace(/\s+/g, ' ');
  }
  /** Prototype of a function definition (signature without inline / CL_NOINLINE / CL_KEEP). */
  function protoText(sig) {
    const t = C.stripComments(sig).replace(/\b(inline|__inline__|__inline|CL_NOINLINE|CL_KEEP)\b/g, '');
    if (/^\s*#/m.test(t))
      return (
        t
          .split('\n')
          .map((l) => l.replace(/\s+$/, ''))
          .filter((l) => l.trim())
          .join('\n') + ';'
      );
    return t.replace(/\s+/g, ' ').trim() + ';';
  }

  /** Type environment of a variant: typedefs, struct/union/enum tags, enumerators, macros, functions. */
  const envMemo = new Map();
  function typeEnv(files) {
    const key = (files || []).map((f) => f.name + '\u0000' + f.code).join('\u0001');
    return memo(envMemo, key, () => {
      const env = {
        typedefs: new Map(),
        amb: new Set(),
        tags: new Map(),
        consts: {},
        macros: new Map(),
        macroFiles: new Map(), // w ilu plikach jest #define (strażniki nagłówków w activeItems)
        funcs: new Map(),
        funcAct: new Map(),
        known: {},
      };
      const models = (files || []).map((f) => model(f.code));
      for (const m of models)
        for (const [n, v] of Object.entries(m.macros)) {
          if (!env.macros.has(n)) env.macros.set(n, v);
          env.macroFiles.set(n, (env.macroFiles.get(n) || 0) + 1);
        }
      for (const [n, v] of env.macros) if (!v.params) env.known[n] = v.body;
      (files || []).forEach((f, fi) => {
        const m = models[fi];
        const act = activeItems(m.items, env);
        const sig = (t) => JSON.stringify([t.spec, t.decl.ptr, t.decl.dims]);
        for (const t of m.types) {
          if (t.kind === 'typedef') {
            if (act[t.ii] === false) continue; // gałąź #if, która się nie kompiluje
            const cur = Object.assign({}, t, { act: act[t.ii] });
            const prev = env.typedefs.get(t.name);
            if (!prev) env.typedefs.set(t.name, cur);
            else if (sig(prev) !== sig(cur)) {
              env.amb.add(t.name); // np. float/double zależnie od makra kompilatora: rozmiar zna tylko kompilator
              if (prev.act !== true && cur.act === true) env.typedefs.set(t.name, cur);
            }
          } else {
            const prev = env.tags.get(t.tag);
            if (!prev || (!prev.complete && t.complete)) env.tags.set(t.tag, t);
          }
        }
        for (const [n, v] of Object.entries(m.consts)) if (!(n in env.consts)) env.consts[n] = v;
        if (SRC_RE.test(f.name))
          m.items.forEach((it, i) => {
            if (it.k !== 'proto' || it.name === 'main' || act[i] === false) return;
            // dwie definicje w #if/#else: liczy się ta, która się kompiluje
            if (!env.funcs.has(it.name) || (env.funcAct.get(it.name) !== true && act[i] === true)) {
              env.funcs.set(it.name, it.fn);
              env.funcAct.set(it.name, act[i]);
            }
          });
      });
      Object.assign(env.known, env.consts);
      return env;
    });
  }
  const EMPTY_ENV = typeEnv([]);
  const envOf = (ctx) => (!ctx ? EMPTY_ENV : Array.isArray(ctx) ? typeEnv(ctx) : ctx);
  /** Numeric values of macros and enumerators (for buffer lengths such as "BLOCK" or "n * CH"). */
  function constsOf(env) {
    const out = {};
    for (const k of Object.keys(env.known)) {
      const v = evalConst(k, env.known);
      if (Number.isFinite(v)) out[k] = v;
    }
    return out;
  }

  /** Base type of a specifier: {cat: num|enum|rec|ext|void|incomplete, type, ctype, ptr, dims, fnptr, consts}. */
  function baseOf(spec, env, depth) {
    if (depth > 8) return { cat: 'ext', ctype: spec.tname || 'int', ptr: 0, dims: [] };
    if (spec.kw === 'enum') {
      const t = spec.tag && env.tags.get(spec.tag);
      return {
        cat: 'enum',
        type: 'i32',
        ctype: spec.tag ? 'enum ' + spec.tag : null,
        consts: spec.consts || (t && t.consts) || [],
        ptr: 0,
        dims: [],
      };
    }
    if (spec.kw) {
      const t = spec.tag && env.tags.get(spec.tag);
      return {
        cat: spec.hasBody || (t && t.complete) ? 'rec' : 'incomplete',
        uni: spec.kw === 'union',
        ctype: spec.kw + ' ' + (spec.tag || ''),
        fields: spec.fields || (t && t.fields) || null,
        ptr: 0,
        dims: [],
      };
    }
    if (spec.builtin.length) {
      const b = spec.builtin.join(' ');
      if (b === 'void') return { cat: 'void', ctype: 'void', ptr: 0, dims: [] };
      const et = C.elemType(b);
      return et ? { cat: 'num', type: et, ctype: b, ptr: 0, dims: [] } : { cat: 'ext', ctype: b, ptr: 0, dims: [] };
    }
    const n = spec.tname;
    if (!n) return { cat: 'num', type: 'i32', ctype: 'int', ptr: 0, dims: [] };
    const et = C.elemType(n);
    if (et) return { cat: 'num', type: et, ctype: n, ptr: 0, dims: [] };
    if (VALUE_ONLY[n]) return { cat: 'num', type: VALUE_ONLY[n], ctype: n, ptr: 0, dims: [], valueOnly: true };
    const td = env.typedefs.get(n);
    const mac = !td && env.macros.get(n);
    if (td || (mac && !mac.params && mac.body)) {
      let r, dptr, ddims, dfn;
      if (td) {
        r = baseOf(td.spec, env, depth + 1);
        dptr = td.decl.ptr;
        ddims = td.decl.dims;
        dfn = td.decl.fnptr || td.decl.fn;
      } else {
        const tp = C.typeOf(mac.body);
        r = baseOf(specOf(tp), env, depth + 1);
        dptr = tp.decl.ptr;
        ddims = tp.decl.dims;
        dfn = tp.decl.fnptr;
      }
      const plain = !dptr && !ddims.length && !dfn && !r.ptr && !r.dims.length && !r.fnptr;
      return Object.assign({}, r, {
        amb: r.amb || env.amb.has(n),
        ctype: plain ? n : r.ctype,
        ptr: r.ptr + dptr,
        dims: ddims.concat(r.dims),
        fnptr: !!(r.fnptr || dfn),
      });
    }
    return { cat: 'ext', ctype: n, ptr: 0, dims: [] };
  }
  function specOf(tp) {
    return {
      kw: tp.kw,
      tag: tp.tag,
      builtin: tp.builtin,
      tname: tp.tname,
      hasBody: !!tp.body,
      consts: tp.body && tp.kw === 'enum' ? enumConsts(tp.T, tp.body[0], tp.body[1], tp.src, {}) : null,
      fields: tp.body && tp.kw !== 'enum' ? bodyFields(tp.T, tp.body[0], tp.body[1], tp.src) : null,
    };
  }
  /**
   * Member paths whose bytes are compared ("x", "in.a", bit-fields as "flags:"); padding and pointers stay
   * out. null when the layout is not known (raw bytes are compared then).
   */
  function maskPaths(fields, env, prefix, depth) {
    if (!fields || depth > 3) return null;
    const out = [];
    for (const f of fields) {
      const b = baseOf(f.spec, env, 0);
      if (f.anon) {
        const p = b.cat === 'rec' && !b.ptr && maskPaths(b.fields, env, prefix, depth + 1);
        if (!p) return null;
        out.push(...p);
        continue;
      }
      for (const d of f.decls) {
        if (d.ptr || b.ptr || b.fnptr) continue; // adres zależy od buildu
        const path = prefix + d.name;
        if (d.bits) out.push(path + ':');
        else {
          const sub = !d.dims && !b.dims.length && b.cat === 'rec' && maskPaths(b.fields, env, path + '.', depth + 1);
          if (sub) out.push(...sub);
          else out.push(path);
        }
      }
    }
    return out;
  }
  // pola liczników, indeksów i rozmiarów w strukturze: 0 (pusty bufor, początek), losowa wartość wskazałaby poza tablicę
  const IDX_FIELD =
    /^(i|j|k|n|m|idx|index|pos|position|head|tail|count|cnt|len|length|size|num|wr|rd|top|used|fill|level|offset|ofs|shift|state)$|(idx|index|count|cnt|len|length|size|pos|head|tail|num|offset|shift)$/i;
  /**
   * Members that get typed values (data "pola struktury"): [{path, type, ctype, dims, consts, zero}]. Pointers,
   * bit-fields, unions and arrays of structures stay zero. null when the layout is not known.
   */
  function fieldPlan(fields, env, prefix, depth) {
    if (!fields || depth > 3) return null;
    const out = [];
    for (const f of fields) {
      const b = baseOf(f.spec, env, 0);
      if (f.anon) {
        if (b.cat === 'rec' && !b.ptr && !b.uni) {
          const p = fieldPlan(b.fields, env, prefix, depth + 1);
          if (p) out.push(...p);
        }
        continue;
      }
      for (const d of f.decls) {
        if (d.ptr || d.bits || b.ptr || b.fnptr) continue;
        const path = prefix + d.name;
        const dims = (d.dims || 0) + b.dims.length;
        if (b.cat === 'num' && !(b.valueOnly && dims)) {
          const bool = /^(bool|_Bool)$/.test(String(b.ctype || '').trim());
          out.push({
            path,
            type: b.type,
            ctype: b.ctype,
            dims,
            bool,
            zero:
              !isFloat(b.type) &&
              !bool &&
              (IDX_FIELD.test(d.name) || SIZE_NAMES.test(d.name) || TAP_NAMES.test(d.name)),
          });
        } else if (b.cat === 'enum')
          out.push({ path, type: 'i32', ctype: b.ctype, dims, consts: (b.consts || []).map((c) => c.name) });
        else if (b.cat === 'rec' && !dims && !b.uni) {
          const p = fieldPlan(b.fields, env, path + '.', depth + 1);
          if (p) out.push(...p);
        }
      }
    }
    return out;
  }
  /** Full type of a parameter / return type text after typedef and macro expansion. */
  function resolveType(text, env, isParam) {
    const tp = C.typeOf(text);
    const b = baseOf(specOf(tp), env, 0);
    let ptr = b.ptr + tp.decl.ptr,
      dims = tp.decl.dims.concat(b.dims);
    const fnptr = !!(b.fnptr || tp.decl.fnptr || (isParam && tp.decl.fn));
    if (isParam && dims.length) {
      ptr += 1; // tablica jako parametr = wskaźnik na pierwszy element
      dims = dims.slice(1);
    }
    return Object.assign({}, b, { ptr, dims, fnptr, name: tp.decl.name, isConst: tp.quals.includes('const') });
  }

  // bufor wynikowy po nazwie: słowa out, dst, y, res, result, wynik… (pOut, y_out, dstBuf; nie: array, key, delay)
  const OUT_WORDS = new Set([
    'out',
    'output',
    'outs',
    'dst',
    'dest',
    'y',
    'res',
    'result',
    'results',
    'wy',
    'wyj',
    'wynik',
    'wyniki',
  ]);
  function OUT_NAME(name) {
    const words = String(name)
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .toLowerCase()
      .split(/[_\d]+/)
      .filter(Boolean);
    return words.some((w) => OUT_WORDS.has(w));
  }
  const SINGLE_NAMES =
    /^(s|p|st|self|obj|this|h|hnd|ps|pS)$|state|ctx|context|cfg|conf|config|inst|handle|param|settings|opts|options/i;
  const ARRAY_NAMES =
    /^(in|out|src|dst|input|output|p?Src|p?Dst|data|items?)$|.s$|arr(ay)?$|list$|buf(fer)?$|tab(le)?$/i;
  /** Argument spec for one parameter (fields with "_" are derived from the code, not chosen by the user). */
  function argFor(p, env) {
    const r = resolveType(p.text, env, true);
    const name = p.name || r.name || '';
    const isConst = p.isConst || r.isConst;
    const out = !isConst && OUT_NAME(name);
    // typ do pokazania w „Co mierzymy” (deklaracja bez nazwy parametru, np. int (*)(int))
    const shown = (name ? p.text.replace(new RegExp(`\\b${name}\\b`), '') : p.text).replace(/\s+/g, ' ').trim();
    const fail = (why) =>
      r.ptr > 0
        ? {
            name,
            kind: 'buf',
            type: 'u8',
            supported: false,
            len: 'N',
            fill: 'zeros',
            dir: 'in',
            value: 0,
            csv: '',
            _why: why,
            _ctype: shown,
          }
        : { name, kind: 'val', type: 'i32', supported: false, value: 0, _why: why, _ctype: shown };
    if (r.fnptr) return fail('wskaźnik na funkcję');
    if (r.ptr >= 2) return fail('wskaźnik na wskaźnik');
    if (r.cat === 'incomplete')
      return fail(`${r.ctype.trim()} nie ma definicji w kodzie (typ niekompletny, np. uchwyt)`);
    if (r.ptr === 1) {
      const a = {
        name,
        kind: 'buf',
        type: 'u8',
        supported: true,
        len: 'N',
        fill: 'zeros',
        dir: isConst ? 'in' : out ? 'out' : 'inout',
        value: 0,
        csv: '',
      };
      if (isConst) a._const = true;
      if (r.dims.length) {
        if (r.cat !== 'num' || r.valueOnly) return fail('tablica wielowymiarowa elementów, które nie są liczbami');
        const n = r.dims.map((d) => evalConst(d, env.known));
        if (!n.every((x) => Number.isFinite(x) && x > 0))
          return fail('tablica wielowymiarowa o wymiarze, którego nie da się policzyć');
        a._inner = n.map((x) => `[${x}]`).join('');
        a._innerN = n.reduce((x, y) => x * y, 1);
      }
      if (r.cat === 'num' && !r.valueOnly) {
        a.type = r.type;
        a.fill = out ? 'zeros' : r.type === 'f32' || r.type === 'f64' ? 'sine' : 'noise';
        a._ctype = r.ctype;
        if (r.amb) a._bytes = true; // typ z kilkoma definicjami (#if): rozmiar elementu zna tylko kompilator
      } else if (r.cat === 'void') {
        a.fill = out ? 'zeros' : 'noise';
        a._ctype = 'uint8_t';
      } else if (r.cat === 'enum') {
        a._ctype = r.ctype || 'int';
        a._bytes = true; // rozmiar enuma zależy od kompilatora (GCC: -fshort-enums w arm-none-eabi)
        if (r.consts && r.consts.length) {
          a._consts = r.consts.map((c) => c.name);
          if (!out) a.fill = 'enum'; // dane: stałe enuma (a nie dowolne liczby)
        }
      } else {
        a._ctype = r.ctype;
        a._rec = true; // struktura albo typ spoza kodu: bajty, sizeof(typ) × długość
        const mask = r.cat === 'rec' && maskPaths(r.fields, env, '', 0);
        if (mask) a._mask = mask;
        const plan = r.cat === 'rec' && !r.uni && fieldPlan(r.fields, env, '', 0);
        if (plan && plan.length) {
          a._fields = plan;
          if (!out && plan.some((e) => !e.zero)) a.fill = 'fields'; // pola: wartości w typowych zakresach
        }
      }
      return a;
    }
    if (r.cat === 'num') return { name, kind: 'val', type: r.type, supported: true, value: 1, _ctype: r.ctype };
    if (r.cat === 'enum') {
      const first = (r.consts || [])[0];
      const a = { name, kind: 'val', type: 'i32', supported: true, value: first ? first.name : 0, _enum: true };
      if (r.ctype) a._ctype = r.ctype;
      if (r.consts && r.consts.length) a._consts = r.consts.map((c) => c.name);
      return a;
    }
    if (r.cat === 'void') return fail('void');
    const o = { name, kind: 'obj', type: 'u8', supported: true, fill: 'zeros', value: 0, csv: '', _ctype: r.ctype };
    const plan = r.cat === 'rec' && !r.uni && fieldPlan(r.fields, env, '', 0);
    if (plan && plan.length) {
      o._fields = plan;
      if (plan.some((e) => !e.zero)) o.fill = 'fields';
    }
    return o;
  }

  function guessSpec(func, ctx) {
    const env = envOf(ctx);
    const args = func.params.filter((p) => p.text.trim() !== '...').map((p) => argFor(p, env));
    for (const a of args) {
      if (a.kind !== 'val' || !a.supported || a._enum) continue;
      if (SIZE_NAMES.test(a.name)) a.value = 'N';
      else if (TAP_NAMES.test(a.name)) a.value = 32;
    }
    // nazwy z rozmiarem: bufory długości "N", chyba że są parametry taps → wejście n + taps - 1
    const tapArg = args.find((a) => a.kind === 'val' && !a._enum && TAP_NAMES.test(a.name));
    const nArg = args.find((a) => a.kind === 'val' && a.value === 'N');
    // bufor liczb obok struktury: rozmiar dotyczy liczb, a struktura to stan/konfiguracja (chyba że nazwa mówi inaczej)
    const numBuf = args.some((a) => a.kind === 'buf' && a.supported && !a._rec);
    for (const a of args)
      if (a.kind === 'buf') {
        if (a._rec) {
          // struktura: zwykle jeden obiekt (stan, konfiguracja); tablica tylko obok parametru rozmiaru
          if (!nArg || SINGLE_NAMES.test(a.name) || (numBuf && !ARRAY_NAMES.test(a.name))) a.len = '1';
        } else if (tapArg && nArg && a.dir === 'in' && /^(x|in|src|input|pSrc)/i.test(a.name))
          a.len = nArg.name + ' + ' + tapArg.name + ' - 1';
        else if (tapArg && /^(h|c|coef|coeffs|pCoeffs|wsp)/i.test(a.name)) {
          a.len = tapArg.name;
          a.fill = 'noise';
        }
      }
    const retC = func.ret.replace(/\b(const|static|inline)\b/g, '').trim();
    const r = resolveType(func.ret, env, false);
    let ret = null,
      kind = 'void';
    if (r.fnptr) kind = 'fnptr';
    else if (r.ptr > 0) kind = 'ptr';
    else if (r.cat === 'num') {
      ret = r.type;
      kind = 'num';
    } else if (r.cat === 'enum') {
      ret = 'i32';
      kind = 'num';
    } else if (r.cat !== 'void') kind = 'rec';
    const spec = { func: func.name, args, ret, retC, _retKind: kind };
    if (func.sigText) spec._proto = protoText(func.sigText);
    if (kind === 'rec') {
      spec._retCt = r.ctype.trim();
      const mask = r.cat === 'rec' && maskPaths(r.fields, env, '', 0);
      if (mask) spec._retMask = mask;
    }
    return spec;
  }

  /**
   * Call spec matched to the current code: parameter types come from the signature (with typedefs,
   * enums and structs of the variant), user choices (length, data, direction, value) stay.
   */
  function syncCall(call, ctx) {
    if (!call || !call.func) return call;
    const env = envOf(ctx);
    const fn = env.funcs.get(call.func);
    if (!fn) return call;
    const g = guessSpec(fn, env);
    const oldArgs = call.args || [];
    const newNames = new Set(g.args.map((a) => a.name));
    const args = g.args.map((ga, i) => {
      let old = oldArgs.find((o) => o.name && o.name === ga.name);
      if (!old && oldArgs.length === g.args.length && oldArgs[i] && !newNames.has(oldArgs[i].name)) old = oldArgs[i];
      if (!old || old.kind !== ga.kind) return ga;
      const a = {};
      for (const [k, v] of Object.entries(old)) if (k.charAt(0) !== '_') a[k] = v;
      a.name = ga.name;
      if (a.kind !== 'val' || !(a.supported && ga.supported && isFloat(a.type) === isFloat(ga.type))) a.type = ga.type;
      a.supported = ga.supported;
      for (const [k, v] of Object.entries(ga)) if (k.charAt(0) === '_') a[k] = v;
      return a;
    });
    const out = {};
    for (const [k, v] of Object.entries(call)) if (k.charAt(0) !== '_') out[k] = v;
    out.args = args;
    if (out.ret !== g.ret) out.ret = g.ret;
    if ('retC' in out ? g.retC !== out.retC : g._retKind !== 'void') out.retC = g.retC;
    out._retKind = g._retKind;
    if (g._proto) out._proto = g._proto;
    if (g._retCt) out._retCt = g._retCt;
    if (g._retMask) out._retMask = g._retMask;
    return out;
  }
  /**
   * Bench spec for one variant: format 2, calls synced with its code, constants for length expressions.
   * Calls of functions the code does not define get _missing (no call instead of a link error); a reference
   * function must be defined in the code or in testy.c (_refOk). visible: text of cl_user.h (names main() sees).
   */
  function resolveSpec(spec, files, testsCode, visible) {
    const env = typeEnv(files);
    const sp = migrateSpec(spec);
    const defined = new Set();
    for (const f of files || []) for (const fn of scanOf(f.code).funcs) if (!fn.isStatic) defined.add(fn.name);
    let testFns = null;
    const calls = sp.calls.map((c) => {
      const s0 = syncCall(c, env);
      const s = s0 === c ? JSON.parse(JSON.stringify(c)) : s0;
      if (files && files.length && !defined.has(s.func)) s._missing = true;
      const r = String(s.ref || '').trim();
      if (r) {
        if (testFns === null)
          testFns = new Set(
            scanOf(String(testsCode || ''))
              .funcs.filter((f) => !f.isStatic)
              .map((f) => f.name),
          );
        s._refOk = isCIdent(r) && (defined.has(r) || testFns.has(r));
      }
      return s;
    });
    return Object.assign(sp, { calls, _consts: constsOf(env), _visible: visible || '' });
  }

  const fmtR = (x) => (Math.abs(x) >= 1e6 ? x.toExponential(2) : String(x));
  /** Functions to measure, from the code as it is now (no compiling): not static, not main. [{name, file, fn}] */
  function funcList(files) {
    const out = [],
      seen = new Set();
    for (const f of files || []) {
      const sc = scanOf(String(f.code || ''));
      for (const fn of (sc && sc.funcs) || [])
        if (!fn.isStatic && fn.name !== 'main' && !seen.has(fn.name)) {
          seen.add(fn.name);
          out.push({ name: fn.name, file: f.name, fn });
        }
    }
    return out;
  }
  /** Names of scalar parameters that buffer lengths depend on (their value cannot change between data sets). */
  function lenRefs(call) {
    const r = new Set();
    for (const a of call.args || [])
      if (a.kind === 'buf') for (const m of String(a.len || '').match(/[A-Za-z_]\w*/g) || []) r.add(m);
    return r;
  }
  /** A scalar that sets a buffer length (or equals N) keeps one value in every data set. */
  const fixedScalar = (a, refs) => refs.has(a.name) || String(a.value).trim() === 'N';

  /**
   * Problems of the measurement setup, found before compiling: [{ci, ai (-1 = wynik, null = całe wywołanie),
   * field, level: 'err' | 'warn', msg, hint, fix: {key, value, label}}]. 'err' = the generator would have to guess
   * (or the code would not compile), so the UI asks for a fix first; 'warn' = it works, but probably not as meant.
   * fields: func, ref, value, min, max, len, fill, const, csv, tol, expect, f:<member>, N, sets.
   */
  function checkSpec(spec0, files, testsCode) {
    const out = [];
    const add = (ci, ai, field, level, msg, hint, fix) =>
      out.push({ ci, ai, field, level, msg, hint: hint || '', fix: fix || null });
    let visible = '';
    try {
      visible = buildHeader(files || []).text;
    } catch (e) {
      visible = '';
    }
    const sp = resolveSpec(spec0, files, testsCode, visible);
    const env = typeEnv(files);
    const consts = sp._consts || {};
    const N = sp.N;
    if (!sp.calls.length)
      add(null, null, 'func', 'warn', 'Nie wybrano funkcji do pomiaru.', 'Wybierz funkcję z listy.');
    let ram = 0;
    sp.calls.forEach((call, ci) => {
      if (call._missing) {
        add(
          ci,
          null,
          'func',
          'err',
          `Funkcji „${call.func}” nie ma w kodzie (albo jest static).`,
          'Wybierz funkcję z listy albo usuń to wywołanie.',
        );
        return;
      }
      const fn = env.funcs.get(call.func);
      const g = fn ? guessSpec(fn, env) : null;
      const seed = sp.seed;
      const sc0 = {};
      call.args.forEach((a, ai) => {
        if (a.kind === 'val') sc0[a.name] = scalarVal(a, 0, N, consts, seed + ai * 7919 + ci * 104729, visible).n;
      });
      call.args.forEach((a, ai) => {
        const nm = a.name || `parametr ${ai + 1}`;
        if (!a.supported) {
          add(
            ci,
            ai,
            'type',
            'warn',
            `„${nm}”: generator nie umie przygotować tego argumentu${a._why ? ` (${a._why})` : ''}, więc funkcja nie zostanie wywołana.`,
            'Napisz main ręcznie: Zaawansowane → własny harness.',
          );
          return;
        }
        if (a.kind === 'val') {
          const v = scalarVal(a, 0, N, consts, seed, visible);
          const [tlo, thi] = typeRange(a);
          if (v.bad === 'value')
            add(
              ci,
              ai,
              'value',
              'err',
              `„${a.value}” nie jest liczbą ani stałą widoczną w kodzie.`,
              a._consts && a._consts.length
                ? 'Wybierz stałą z listy.'
                : 'Wpisz liczbę, N albo nazwę stałej (#define, enum).',
            );
          else if (v.bad === 'range')
            add(
              ci,
              ai,
              'value',
              'err',
              `${a.value} nie mieści się w typie ${a._ctype || CTYPE[a.type]} (${fmtR(tlo)}…${fmtR(thi)}).`,
              'Wpisz mniejszą wartość.',
            );
          else if (!isFloat(a.type) && isNum(String(a.value).trim()) && Number(a.value) !== Math.round(Number(a.value)))
            add(
              ci,
              ai,
              'value',
              'warn',
              `${a.value} zostanie zaokrąglone do ${Math.round(Number(a.value))} (typ całkowity).`,
            );
          if (a.vary && !a._consts) {
            if (fixedScalar(a, lenRefs(call)))
              add(
                ci,
                ai,
                'vary',
                'warn',
                `„${nm}” wyznacza rozmiar danych (długość bufora), więc ma tę samą wartość w każdym zestawie.`,
                'Zmieniaj w zestawach inny parametr albo wyłącz tę opcję.',
                { key: 'vary', value: false, label: 'wyłącz' },
              );
            else checkRange(a, ci, ai, add);
          }
          return;
        }
        if (a.kind === 'obj' || a._rec) {
          checkStruct(a, ci, ai, add, consts, visible);
          if (a.kind === 'obj') return;
        }
        // bufor: długość
        const len = evalLen(a.len, sc0, N, consts);
        if (Number.isNaN(len))
          add(
            ci,
            ai,
            'len',
            'err',
            `Długości „${a.len}” nie da się policzyć.`,
            'Wpisz liczbę, N, nazwę parametru (np. n) albo wyrażenie (n + taps - 1).',
            g && { key: 'len', value: (g.args[ai] || {}).len || 'N', label: `ustaw ${(g.args[ai] || {}).len || 'N'}` },
          );
        else if (len < 1)
          add(ci, ai, 'len', 'err', `Bufor „${nm}” ma długość ${len}.`, 'Długość musi być co najmniej 1.');
        else if (len > MAX_LEN)
          add(
            ci,
            ai,
            'len',
            'err',
            `Bufor „${nm}” ma ${len} elementów, za dużo dla pamięci mikrokontrolera.`,
            'Zmniejsz N albo długość.',
          );
        else {
          const ga = g && g.args[ai];
          // wymagana długość tylko wtedy, gdy generator wyprowadził ją z parametrów (np. n + taps - 1); samo „N” to zgadywanie
          const derived =
            ga &&
            ga.name === a.name &&
            call.args.some((b) => b.kind === 'val' && b.name && new RegExp(`\\b${b.name}\\b`).test(ga.len));
          const need = derived ? evalLen(ga.len, sc0, N, consts) : NaN;
          if (need > len)
            add(
              ci,
              ai,
              'len',
              'warn',
              `Bufor „${nm}” ma ${len} elementów, a funkcja dostaje rozmiar, przy którym użyje ok. ${need} (${ga.len}). Grozi odczyt lub zapis poza buforem.`,
              'Zwiększ długość albo zmniejsz rozmiar.',
              { key: 'len', value: ga.len, label: `ustaw ${ga.len}` },
            );
          if (!a._rec) ram += len * (a._innerN || 1) * (ESIZE[a.type] || 4);
        }
        if (a._rec || a.dir === 'out') {
          if (a._rec) return;
        } else checkData(a, ci, ai, add, Number.isFinite(len) ? len * (a._innerN || 1) : NaN);
        if (watched(a) || a.tol) checkTol(a.tol, a.type, ci, ai, add);
        if (a.expect && String(a.expect).trim())
          checkExpect(a.expect, a.type, Number.isFinite(len) ? len * (a._innerN || 1) : NaN, consts, ci, ai, add);
      });
      if (retWatched(call) && call._retKind !== 'rec') {
        if (call.retTol) checkTol(call.retTol, call.ret, ci, -1, add);
        if (call.retExpect && String(call.retExpect).trim())
          checkExpect(call.retExpect, call.ret, 1, consts, ci, -1, add);
      }
      const r = String(call.ref || '').trim();
      if (r) {
        if (!isCIdent(r))
          add(ci, null, 'ref', 'err', `„${r}” nie jest nazwą funkcji.`, 'Wpisz samą nazwę, np. moja_ref.');
        else if (r === call.func)
          add(ci, null, 'ref', 'err', 'Funkcja referencyjna musi być inną funkcją niż mierzona.');
        else if (!call._refOk)
          add(
            ci,
            null,
            'ref',
            'err',
            `Funkcji „${r}” nie ma w kodzie ani w testy.c.`,
            `Dopisz w testy.c funkcję ${r} z tą samą sygnaturą co ${call.func}.`,
          );
      }
      const ok = call.args.every((a) => a.supported);
      if (ok && !observed(call).length)
        add(
          ci,
          null,
          'watch',
          'warn',
          'Nic nie jest obserwowane: wyniki buildów nie będą porównywane.',
          'Zaznacz „obserwuj” przy wyniku albo buforze wyjściowym.',
        );
    });
    if (ram > RAM_DATA)
      add(
        null,
        null,
        'N',
        'err',
        `Bufory zajmują ${Math.round(ram / 1024)} KiB, a na dane jest ${RAM_DATA / 1024} KiB RAM.`,
        'Zmniejsz N albo długości buforów.',
      );
    return out;
  }
  /**
   * Errors that stop compiling, over all variants: what the generator would otherwise have to guess. A function
   * missing in some variants only (that variant measures nothing) is not one of them.
   */
  function blockers(spec, variants, testsCode) {
    const seen = new Map();
    const vs = variants || [];
    vs.forEach((v) => {
      for (const x of checkSpec(spec, v.files, testsCode)) {
        if (x.level !== 'err') continue;
        const k = [x.ci, x.ai, x.field, x.msg].join('|');
        if (!seen.has(k)) seen.set(k, Object.assign({ n: 0, variants: [] }, x));
        const y = seen.get(k);
        y.n++;
        y.variants.push(v.id);
      }
    });
    return [...seen.values()].filter((x) => x.field !== 'func' || x.n === vs.length);
  }
  function checkRange(a, ci, ai, add) {
    const [tlo, thi] = typeRange(a);
    const fl = isFloat(a.type);
    for (const k of ['min', 'max']) {
      const v = a[k];
      if (v == null || String(v).trim() === '') continue;
      if (!isNum(v))
        add(ci, ai, k, 'err', `„${v}” nie jest liczbą.`, 'Wpisz liczbę albo zostaw puste (zakres domyślny).');
      else if (!fl && (Number(v) < tlo || Number(v) > thi))
        add(
          ci,
          ai,
          k,
          'err',
          `${v} nie mieści się w typie ${a._ctype || CTYPE[a.type]} (${fmtR(tlo)}…${fmtR(thi)}).`,
          `Wpisz wartość od ${fmtR(tlo)} do ${fmtR(thi)}.`,
        );
    }
    const [lo, hi] = rangeOf(a);
    if (isNum(a.min) || isNum(a.max))
      if (lo > hi)
        add(ci, ai, 'max', 'err', `Minimum (${lo}) jest większe niż maksimum (${hi}).`, 'Zamień wartości miejscami.', {
          key: 'swap',
          label: 'zamień',
        });
  }
  function checkData(a, ci, ai, add, len) {
    const [tlo, thi] = typeRange(a);
    const fl = isFloat(a.type);
    const ct = a._ctype || CTYPE[a.type];
    if (a.fill === 'enum') return;
    if (a.fill === 'const') {
      if (!isNum(a.value)) add(ci, ai, 'const', 'err', `„${a.value}” nie jest liczbą.`, 'Wpisz liczbę.');
      else if (!fl && (Number(a.value) < tlo || Number(a.value) > thi))
        add(
          ci,
          ai,
          'const',
          'err',
          `${a.value} nie mieści się w typie ${ct} (${fmtR(tlo)}…${fmtR(thi)}).`,
          `Wpisz wartość od ${fmtR(tlo)} do ${fmtR(thi)}.`,
        );
      return;
    }
    if (a.fill === 'csv') {
      const toks = parseCsv(a.csv);
      const bad = toks.find((t) => !isNum(t));
      if (!toks.length)
        add(
          ci,
          ai,
          'csv',
          'err',
          'Brak danych CSV.',
          'Wklej liczby oddzielone przecinkami, średnikami albo nowymi liniami.',
        );
      else if (bad)
        add(
          ci,
          ai,
          'csv',
          'err',
          `„${bad.slice(0, 20)}” nie jest liczbą (CSV: same liczby, kropka dziesiętna).`,
          'Usuń nagłówki i tekst; oddziel liczby przecinkami lub średnikami.',
        );
      else {
        const over = !fl && toks.find((t) => Number(t) < tlo || Number(t) > thi);
        if (over)
          add(
            ci,
            ai,
            'csv',
            'err',
            `${over} nie mieści się w typie ${ct} (${fmtR(tlo)}…${fmtR(thi)}).`,
            'Popraw dane albo zmień typ bufora w kodzie.',
          );
        else if (Number.isFinite(len) && toks.length !== len)
          add(
            ci,
            ai,
            'csv',
            'warn',
            toks.length < len
              ? `${toks.length} wartości CSV na ${len} elementów: dane będą powtarzane.`
              : `${toks.length} wartości CSV na ${len} elementów: nadmiar zostanie pominięty.`,
            'Dopasuj długość bufora do danych.',
            { key: 'len', value: String(toks.length), label: `ustaw długość ${toks.length}` },
          );
      }
      return;
    }
    if (a.fill === 'zeros') return;
    checkRange(a, ci, ai, add);
  }
  function checkStruct(a, ci, ai, add, consts, visible) {
    if (a.fill === 'fields') {
      for (const e of a._fields || []) {
        const v = (a.fieldVals || {})[e.path];
        const fv = fieldValue(e, v, consts, visible);
        if (fv && fv.bad === 'value')
          add(
            ci,
            ai,
            'f:' + e.path,
            'err',
            `Pole ${e.path}: „${v}” nie jest liczbą ani stałą z kodu.`,
            e.consts && e.consts.length
              ? `Wpisz jedną ze stałych: ${e.consts.slice(0, 4).join(', ')}${e.consts.length > 4 ? '…' : ''}`
              : 'Wpisz liczbę albo zostaw puste (losowo).',
          );
        else if (fv && fv.bad === 'range')
          add(
            ci,
            ai,
            'f:' + e.path,
            'err',
            `Pole ${e.path}: ${v} nie mieści się w typie ${e.ctype || CTYPE[e.type]}.`,
            'Wpisz mniejszą liczbę całkowitą.',
          );
      }
      return;
    }
    if (
      a.fill === 'const' &&
      !(isNum(a.value) && Number(a.value) >= 0 && Number(a.value) <= 255 && Number.isInteger(Number(a.value)))
    )
      add(ci, ai, 'const', 'err', `Bajt musi mieć wartość 0…255, a jest „${a.value}”.`, 'Wpisz liczbę od 0 do 255.');
    if (a.fill === 'csv') {
      const toks = parseCsv(a.csv);
      const bad = toks.find((t) => !isNum(t) || Number(t) < 0 || Number(t) > 255);
      if (!toks.length) add(ci, ai, 'csv', 'err', 'Brak bajtów CSV.', 'Wpisz bajty 0…255 oddzielone przecinkami.');
      else if (bad != null)
        add(
          ci,
          ai,
          'csv',
          'err',
          `„${bad.slice(0, 20)}” nie jest bajtem 0…255.`,
          'Wpisz bajty 0…255 oddzielone przecinkami.',
        );
    }
  }
  function checkTol(t, type, ci, ai, add) {
    if (!t) return;
    if (!TOL_KINDS.some(([k]) => k === t.kind))
      add(ci, ai, 'tol', 'err', 'Nieznany rodzaj tolerancji.', 'Wybierz z listy.');
    else if (t.kind === 'ulp' && !isFloat(type))
      add(ci, ai, 'tol', 'err', 'ULP dotyczy tylko liczb float.', 'Wybierz „dokładnie” albo „bezwzględna”.');
    else if (t.kind !== 'exact' && !(isNum(t.value) && Number(t.value) >= 0))
      add(
        ci,
        ai,
        'tol',
        'err',
        `Próg „${t.value}” nie jest liczbą ≥ 0.`,
        'Wpisz np. 1e-5 (względna) albo 0.001 (bezwzględna).',
      );
  }
  function checkExpect(text, type, len, consts, ci, ai, add) {
    const e = parseExpect(text, type, consts);
    if (e.bad) add(ci, ai, 'expect', 'err', e.bad + '.', 'Wpisz liczby oddzielone przecinkami albo nazwę stałej.');
    else if (Number.isFinite(len) && e.vals.length !== 1 && e.vals.length !== len)
      add(
        ci,
        ai,
        'expect',
        'err',
        len === 1
          ? `Wynik to jedna liczba, a wpisano ${e.vals.length}.`
          : `${e.vals.length} oczekiwanych wartości na ${len} elementów.`,
        len === 1 ? 'Wpisz jedną wartość.' : `Wpisz jedną wartość (dla każdego elementu) albo ${len}.`,
      );
  }

  /** Value of a preprocessor-style expression (integers, ! ~ * / % + - << >> < <= > >= == != & ^ | && || ?:). */
  function cexpr(text) {
    const tok = text.match(/\d+|<<|>>|<=|>=|==|!=|&&|\|\||[-+*/%()!~<>&^|?:]/g) || [];
    if (tok.join('') !== text.replace(/\s+/g, '')) return NaN;
    let i = 0;
    const BIN = {
      '*': [10, (a, b) => a * b],
      '/': [10, (a, b) => (b ? Math.trunc(a / b) : NaN)],
      '%': [10, (a, b) => (b ? a % b : NaN)],
      '+': [9, (a, b) => a + b],
      '-': [9, (a, b) => a - b],
      '<<': [8, (a, b) => a << b],
      '>>': [8, (a, b) => a >> b],
      '<': [7, (a, b) => +(a < b)],
      '<=': [7, (a, b) => +(a <= b)],
      '>': [7, (a, b) => +(a > b)],
      '>=': [7, (a, b) => +(a >= b)],
      '==': [6, (a, b) => +(a === b)],
      '!=': [6, (a, b) => +(a !== b)],
      '&': [5, (a, b) => a & b],
      '^': [4, (a, b) => a ^ b],
      '|': [3, (a, b) => a | b],
      '&&': [2, (a, b) => +(!!a && !!b)],
      '||': [1, (a, b) => +(!!a || !!b)],
    };
    const unary = () => {
      const t = tok[i++];
      if (t === '(') {
        const v = expr(0);
        if (tok[i++] !== ')') throw new Error('expr');
        return v;
      }
      if (t === '!') return +!unary();
      if (t === '~') return ~unary();
      if (t === '-') return -unary();
      if (t === '+') return unary();
      if (t !== undefined && /^\d/.test(t)) return Number(t);
      throw new Error('expr');
    };
    const expr = (min) => {
      let v = unary();
      for (;;) {
        const t = tok[i];
        if (t === '?' && min === 0) {
          i++;
          const a = expr(0);
          if (tok[i++] !== ':') throw new Error('expr');
          const b = expr(0);
          v = v ? a : b;
          continue;
        }
        const op = BIN[t];
        if (!op || op[0] <= min) return v;
        i++;
        v = op[1](v, expr(op[0]));
      }
    };
    try {
      const v = expr(0);
      return i === tok.length ? v : NaN;
    } catch (e) {
      return NaN;
    }
  }
  /**
   * Which items of a file are compiled: true / false / null (unknown: depends on compiler macros such as
   * __ARM_FEATURE_DSP). Macros of other files count as defined, macros of this file from their #define on
   * (include guard: #ifndef X_H comes before #define X_H); other names are 0, as in the preprocessor.
   */
  function activeItems(items, env) {
    const PRE = (n) => /^__/.test(n) || n === 'CL_NO_INTRINSICS' || /^ARM_MATH_/.test(n);
    const own = new Map();
    items.forEach((it, i) => {
      if (it.k === 'def' && !own.has(it.name)) own.set(it.name, i);
    });
    let at = 0;
    const has = (n) => (own.has(n) && own.get(n) >= at ? (env.macroFiles.get(n) || 0) > 1 : env.macros.has(n));
    const isDef = (n) => (n === 'CL_SIM' ? true : has(n) ? true : PRE(n) ? null : false);
    const cond = (it) => {
      const p = C.ppInfo(it.text);
      if (p.dir === 'ifdef' || p.dir === 'elifdef') return isDef(p.name);
      if (p.dir === 'ifndef' || p.dir === 'elifndef') {
        const d = isDef(p.name);
        return d === null ? null : !d;
      }
      let unknown = false;
      const t = String(p.expr || '')
        .replace(/\bdefined\s*\(\s*([A-Za-z_]\w*)\s*\)|\bdefined\s+([A-Za-z_]\w*)/g, (m, a, b) => {
          const d = isDef(a || b);
          if (d === null) unknown = true;
          return d ? '1' : '0';
        })
        .replace(/\b0[xX][0-9a-fA-F]+[uUlL]*\b/g, (m) => String(parseInt(m, 16)))
        .replace(/\b(\d+)[uUlL]+\b/g, '$1')
        .replace(/\b[A-Za-z_]\w*\b/g, (m) => {
          if (m === 'CL_SIM') return '1';
          if (has(m)) {
            const v = evalConst(m, env.known);
            if (Number.isFinite(v)) return '(' + v + ')';
            unknown = true;
            return '0';
          }
          if (PRE(m)) unknown = true;
          return '0';
        });
      if (unknown) return null;
      const v = cexpr(t);
      return Number.isNaN(v) ? null : v !== 0;
    };
    const out = [],
      stack = []; // grupa #if: outer = stan otoczenia, taken = czy któraś gałąź już weszła (null = nie wiadomo)
    const here = () => (stack.length ? stack[stack.length - 1].cur : true);
    const branch = (outer, taken, c) => {
      if (outer === false || taken === true) return false;
      if (taken === null || outer === null) return c === false ? false : null;
      return c;
    };
    items.forEach((it, i) => {
      at = i;
      if (it.k === 'if') {
        const outer = here(),
          c = outer === false ? false : cond(it);
        stack.push({ outer, taken: c, cur: branch(outer, false, c) });
      } else if ((it.k === 'elif' || it.k === 'else') && stack.length) {
        const g = stack[stack.length - 1];
        const c = g.outer === false ? false : it.k === 'else' ? true : cond(it);
        g.cur = branch(g.outer, g.taken, c);
        g.taken = g.taken === true || c === true ? true : g.taken === false && c === false ? false : null;
      } else if (it.k === 'endif') stack.pop();
      out[i] = here();
    });
    return out;
  }

  /** Value of an arithmetic expression with + - * / % and parentheses (no eval); NaN when invalid. */
  function arith(text) {
    const tok = text.match(/\d+(?:\.\d+)?|[-+*/%()]/g) || [];
    if (tok.join('') !== text.replace(/\s+/g, '')) return NaN;
    let i = 0;
    const fail = () => {
      throw new Error('expr');
    };
    const primary = () => {
      const t = tok[i++];
      if (t === '(') {
        const v = sum();
        if (tok[i++] !== ')') fail();
        return v;
      }
      if (t === '-') return -primary();
      if (t === '+') return primary();
      return t !== undefined && /^\d/.test(t) ? Number(t) : fail();
    };
    const product = () => {
      let v = primary();
      while (tok[i] === '*' || tok[i] === '/' || tok[i] === '%') {
        const op = tok[i++];
        const r = primary();
        v = op === '*' ? v * r : op === '/' ? v / r : v % r;
      }
      return v;
    };
    const sum = () => {
      let v = product();
      while (tok[i] === '+' || tok[i] === '-') {
        const op = tok[i++];
        const r = product();
        v = op === '+' ? v + r : v - r;
      }
      return v;
    };
    try {
      const v = sum();
      return i === tok.length ? v : NaN;
    } catch (e) {
      return NaN;
    }
  }

  /** Buffer length from an expression such as "n + taps - 1" (N = benchmark size, consts = macros/enums). */
  function evalLen(expr, scalars, N, consts) {
    const text = String(expr)
      .trim()
      .replace(/\b[A-Za-z_]\w*\b/g, (m) =>
        m === 'N'
          ? String(N)
          : m in scalars && Number.isFinite(scalars[m])
            ? String(scalars[m])
            : consts && m in consts
              ? '(' + consts[m] + ')'
              : '?',
      );
    const v = arith(text);
    return Number.isFinite(v) ? Math.max(0, Math.floor(v)) : NaN;
  }

  // nagłówki biblioteki standardowej C (i ACLE): nie wciągają CMSIS
  const STD_HEADERS = new Set(
    (
      'assert.h complex.h ctype.h errno.h fenv.h float.h inttypes.h iso646.h limits.h locale.h math.h setjmp.h ' +
      'signal.h stdalign.h stdarg.h stdatomic.h stdbool.h stddef.h stdint.h stdio.h stdlib.h stdnoreturn.h string.h ' +
      'strings.h tgmath.h time.h uchar.h wchar.h wctype.h alloca.h malloc.h arm_acle.h arm_mve.h arm_fp16.h sys/types.h'
    ).split(' '),
  );
  const CMSIS_INC = /#\s*include\s*[<"](arm_math|cmsis_|core_cm|stm32)/;
  const OWN_HEADERS = new Set(['cl_harness.h', 'cl_user.h']);
  const LIB_HDR = /^(arm_|cmsis_|core_cm|stm32)/i; // CMSIS i HAL: zawsze ze ścieżek -I
  const plainInc = (it) => OWN_HEADERS.has(base(it.path)) || (it.sys && STD_HEADERS.has(it.path));

  /** #if/#elif/#else/#endif structure of a file's items: nodes are item indices or {br:[{h, body}], end}. */
  function condTree(items) {
    const root = [],
      groups = [];
    let cur = root;
    items.forEach((it, i) => {
      if (it.k === 'if') {
        const g = { br: [{ h: i, body: [] }], end: -1 };
        cur.push(g);
        groups.push(g);
        cur = g.br[0].body;
      } else if (it.k === 'elif' || it.k === 'else') {
        const g = groups[groups.length - 1];
        if (!g) return;
        const b = { h: i, body: [] };
        g.br.push(b);
        cur = b.body;
      } else if (it.k === 'endif') {
        const g = groups.pop();
        if (!g) return;
        g.end = i;
        const p = groups[groups.length - 1];
        cur = p ? p.br[p.br.length - 1].body : root;
      } else cur.push(i);
    });
    return root;
  }

  /**
   * Items of a source file needed in cl_user.h: prototypes and extern declarations, the types and macros
   * they use (transitively, with the #if conditions around them) and macros set before an #include.
   */
  function selectNeeded(items, env) {
    const heads = [],
      stack = [];
    let lastInc = -1;
    items.forEach((it, i) => {
      if (it.k === 'if') stack.push([i]);
      else if ((it.k === 'elif' || it.k === 'else') && stack.length) stack[stack.length - 1].push(i);
      else if (it.k === 'endif') stack.pop();
      heads[i] = [].concat(...stack);
      if (it.k === 'inc') lastInc = i;
    });
    const sel = new Set();
    items.forEach((it, i) => {
      if ((it.k === 'proto' && it.name !== 'main') || it.k === 'var') sel.add(i);
      else if ((it.k === 'def' || it.k === 'undef') && i < lastInc) sel.add(i); // konfiguracja nagłówka (#define przed #include)
    });
    const need = new Set();
    for (let changed = true; changed; ) {
      changed = false;
      for (const i of sel) {
        for (const r of items[i].refs || []) need.add(r);
        for (const h of heads[i]) for (const r of items[h].refs || []) need.add(r);
      }
      for (const n of [...need]) {
        const mac = env.macros.get(n);
        if (mac) for (const r of refsOf(mac.body)) need.add(r);
      }
      items.forEach((it, i) => {
        if (sel.has(i) || !(it.k === 'type' || it.k === 'def' || it.k === 'undef')) return;
        if ((it.names || []).some((n) => need.has(n.replace(/^m:/, '')))) {
          sel.add(i);
          changed = true;
        }
      });
    }
    return sel;
  }

  /**
   * cl_user.h for a variant: what the files with the measured code see, without their code.
   * Every #include of the .c files (order kept, no duplicates), the typedefs/struct/enum/#define
   * that prototypes and globals depend on (with their #if blocks), prototypes of non-static functions
   * and extern declarations of globals (no bodies, no initializers). A variant header that defines
   * functions or variables is not included directly (that would define them again): its declarations
   * are copied instead. Returns {text, unknown (includes a header that may pull CMSIS), inc}.
   */
  function buildHeader(files) {
    const lines = [
      '/* CortexLab: wygenerowane prototypy z kodu wariantu */',
      '#pragma once',
      '#include <stdint.h>',
      '#include <stddef.h>',
    ];
    const srcs = files.filter((f) => SRC_RE.test(f.name));
    const allCode = srcs.map((f) => f.code).join('\n');
    const used = new Set(allCode.match(/\b(q7_t|q15_t|q31_t|q63_t|float32_t|float64_t)\b/g) || []);
    const defined = new Set(
      (allCode.match(/typedef[^;]*\b(q7_t|q15_t|q31_t|q63_t|float32_t|float64_t)\s*;/g) || []).map(
        (s) => s.match(/(\w+)\s*;$/)[1],
      ),
    );
    const td = {
      q7_t: 'int8_t',
      q15_t: 'int16_t',
      q31_t: 'int32_t',
      q63_t: 'int64_t',
      float32_t: 'float',
      float64_t: 'double',
    };
    if ([...used].some((u) => !defined.has(u))) {
      lines.push('#if !defined(ARM_MATH_H) && !defined(_ARM_MATH_H) && !defined(CL_HAVE_CMSIS_TYPES)');
      for (const u of used) if (!defined.has(u)) lines.push(`typedef ${td[u]} ${u};`);
      lines.push('#endif');
    }
    const env = typeEnv(files);
    const hdrs = new Map();
    for (const f of files) if (HDR_RE.test(f.name) && !hdrs.has(base(f.name))) hdrs.set(base(f.name), f);
    const variantHdr = (it) => (it.path && !(it.sys && STD_HEADERS.has(it.path)) ? hdrs.get(base(it.path)) : null);
    const st = {
      inc: new Map(['<stdint.h>', '<stddef.h>', '"cl_harness.h"', '"cl_user.h"'].map((k) => [k, new Set([''])])),
      keys: new Set(),
      names: new Map(),
      inlined: new Set(),
      unknown: false,
      top: new Set(), // nagłówki wariantu dołączone (albo rozwinięte) bezwarunkowo
    };
    const safeMemo = new Map();
    /** Header without definitions of functions/variables (also in the headers it includes). */
    function safe(h, seen) {
      if (safeMemo.has(h.name)) return safeMemo.get(h.name);
      seen = seen || new Set();
      if (seen.has(h.name)) return true;
      seen.add(h.name);
      const m = model(h.code);
      const ok = !m.dirty && m.items.every((it) => it.k !== 'inc' || !variantHdr(it) || safe(variantHdr(it), seen));
      safeMemo.set(h.name, ok);
      return ok;
    }
    /** Header (with the variant headers it includes) that may include something beyond the C library. */
    function foreign(h, seen) {
      seen = seen || new Set();
      if (seen.has(h.name)) return false;
      seen.add(h.name);
      return model(h.code).items.some((it) => {
        if (it.k !== 'inc') return false;
        const hh = variantHdr(it);
        return hh ? foreign(hh, seen) : !plainInc(it);
      });
    }
    // typy, które da nagłówek wariantu: kopia z pliku .c zostałaby zdefiniowana drugi raz
    const provider = new Map();
    const collect = (h, seen) => {
      if (seen.has(h.name)) return;
      seen.add(h.name);
      for (const it of model(h.code).items) {
        if (it.k === 'type') for (const n of it.names) if (!provider.has(n)) provider.set(n, base(h.name));
        if (it.k === 'inc' && variantHdr(it)) collect(variantHdr(it), seen);
      }
    };
    for (const f of srcs)
      for (const it of model(f.code).items)
        if (it.k === 'inc' && variantHdr(it) && safe(variantHdr(it))) collect(variantHdr(it), new Set());

    function emitInclude(it, ctx, out) {
      if (!it.path) {
        out.push(it.text); // #include MAKRO
        st.unknown = true;
        return;
      }
      const path = it.path.replace(/^\.\//, '');
      const key = it.sys ? `<${path}>` : `"${path}"`;
      const seen = st.inc.get(key) || new Set();
      if (seen.has('') || seen.has(ctx)) return;
      if (/\.(c|cc|cpp)$/i.test(path)) {
        out.push(`/* CortexLab: pominięto #include ${key} — plik źródłowy jest kompilowany osobno */`);
        return;
      }
      seen.add(ctx);
      st.inc.set(key, seen);
      const h = variantHdr(it);
      if (h && !safe(h)) {
        if (st.inlined.has(h.name)) return;
        st.inlined.add(h.name);
        if (!ctx) st.top.add(base(h.name));
        if (foreign(h)) st.unknown = true;
        const body = emitFile(model(h.code), 'h', ctx, h.name);
        out.push(
          `/* ${path}: same deklaracje (ma definicje funkcji/zmiennych, które zostają w swoim pliku) */`,
          ...body,
        );
        out.push(`/* koniec ${path} */`);
        return;
      }
      if (!h && !it.sys && !plainInc(it) && !LIB_HDR.test(base(path)))
        // nagłówek spoza wariantu (np. obok pliku .c w projekcie): kod znajduje go we własnym katalogu,
        // a cl_user.h leży gdzie indziej; bez niego zostaje to, co było (same prototypy), zamiast błędu
        out.push(`#if __has_include(${key})`, it.text, '#endif');
      else out.push(it.text);
      if (h) {
        if (!ctx) st.top.add(base(h.name));
        if (foreign(h)) st.unknown = true;
      } else if (!plainInc(it)) st.unknown = true;
    }

    /** Header text of one file: mode 'c' = source (only what is needed), 'h' = header (all declarations). */
    function emitFile(m, mode, ctx0, fname) {
      const items = m.items;
      const sel = mode === 'c' ? selectNeeded(items, env) : null;
      const emitItem = (i, ctx, out) => {
        const it = items[i];
        if (it.k === 'inc') return emitInclude(it, ctx, out);
        if (it.k === 'pragma') return void out.push(it.text);
        if (it.k === 'proto' && it.name === 'main') return;
        let text;
        if (mode === 'c') {
          if (!sel.has(i) || it.k === 'static' || it.k === 'hdr') return;
          text = it.text;
          const hn = it.k === 'type' && (it.names || []).map((n) => provider.get(n)).find(Boolean);
          if (hn) return emitInclude({ path: hn, sys: false, text: `#include "${hn}"` }, ctx, out);
        } else text = it.k === 'proto' ? it.hText : it.text;
        const nt = norm(text);
        const key = ctx + '\n' + nt;
        if (st.keys.has(key)) return;
        if (!ctx && (it.k === 'type' || it.k === 'def')) {
          const clash = (it.names || []).find((n) => st.names.has(n) && st.names.get(n) !== nt);
          if (clash) {
            out.push(
              `/* CortexLab: pominięto ${it.k === 'def' ? '#define' : 'definicję'} ${clash.replace(/^(m|tag):/, '')} z ${fname} (wyżej jest inna) */`,
            );
            return;
          }
          for (const n of it.names || []) st.names.set(n, nt);
        }
        if (it.k === 'undef' && !ctx) st.names.delete('m:' + it.name);
        st.keys.add(key);
        out.push(text);
      };
      const render = (nodes, ctx) => {
        const out = [];
        for (const nd of nodes) {
          if (typeof nd === 'number') {
            emitItem(nd, ctx, out);
            continue;
          }
          let heads = ctx,
            any = false;
          const parts = nd.br.map((b) => {
            heads += '\n#' + norm(items[b.h].text);
            const body = render(b.body, heads);
            if (body.some((l) => !/^\/\*/.test(l))) any = true;
            return body;
          });
          if (!any) continue; // blok #if bez niczego potrzebnego
          nd.br.forEach((b, i) => out.push(items[b.h].text, ...parts[i]));
          out.push(nd.end >= 0 ? items[nd.end].text : '#endif');
        }
        return out;
      };
      return render(condTree(items), ctx0);
    }

    for (const f of srcs) {
      const m = model(f.code);
      let out;
      if (CPP_RE.test(f.name)) {
        // C++: tylko prototypy i extern (nagłówki C++ nie skompilują się w C)
        out = m.items
          .filter((it) => (it.k === 'proto' && it.name !== 'main') || it.k === 'var')
          .map((it) => it.text)
          .filter((t) => !st.keys.has('\n' + norm(t)) && st.keys.add('\n' + norm(t)));
      } else out = emitFile(m, 'c', '', f.name);
      if (out.length) lines.push(`/* z pliku ${f.name} */`, ...out);
    }
    return { text: lines.join('\n') + '\n', unknown: st.unknown, inc: st.top };
  }
  /** Builds cl_user.h text for given variant sources (array of {name, code}). */
  function userHeader(files) {
    return buildHeader(files).text;
  }
  /** Source file needs CL_NO_INTRINSICS: it includes CMSIS directly or through a variant header. */
  function includesCmsis(code, files, seen) {
    if (CMSIS_INC.test(code)) return true;
    seen = seen || new Set();
    for (const it of model(code).items) {
      if (it.k !== 'inc' || !it.path) continue;
      const h = files.find((f) => HDR_RE.test(f.name) && base(f.name) === base(it.path));
      if (h && !seen.has(h.name)) {
        seen.add(h.name);
        if (includesCmsis(h.code, files, seen)) return true;
      }
    }
    return false;
  }

  function testNames(code) {
    const s = String(code)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    const out = [];
    const re = /\bTEST\s*\(\s*([A-Za-z_]\w*)\s*\)/g;
    let m;
    while ((m = re.exec(s))) out.push(m[1]);
    return out;
  }

  // numery IRQ jak w STM32F4 (dla czytelnych nazw); pozostałe procedury dostają kolejne wolne numery od 82
  const STM32_IRQ = {
    WWDG: 0,
    PVD: 1,
    TAMP_STAMP: 2,
    RTC_WKUP: 3,
    FLASH: 4,
    RCC: 5,
    EXTI0: 6,
    EXTI1: 7,
    EXTI2: 8,
    EXTI3: 9,
    EXTI4: 10,
    DMA1_Stream0: 11,
    DMA1_Stream1: 12,
    DMA1_Stream2: 13,
    DMA1_Stream3: 14,
    DMA1_Stream4: 15,
    DMA1_Stream5: 16,
    DMA1_Stream6: 17,
    ADC: 18,
    CAN1_TX: 19,
    CAN1_RX0: 20,
    CAN1_RX1: 21,
    CAN1_SCE: 22,
    EXTI9_5: 23,
    TIM1_BRK_TIM9: 24,
    TIM1_UP_TIM10: 25,
    TIM1_TRG_COM_TIM11: 26,
    TIM1_CC: 27,
    TIM2: 28,
    TIM3: 29,
    TIM4: 30,
    I2C1_EV: 31,
    I2C1_ER: 32,
    I2C2_EV: 33,
    I2C2_ER: 34,
    SPI1: 35,
    SPI2: 36,
    USART1: 37,
    USART2: 38,
    USART3: 39,
    EXTI15_10: 40,
    RTC_Alarm: 41,
    TIM8_BRK_TIM12: 43,
    TIM8_UP_TIM13: 44,
    TIM8_TRG_COM_TIM14: 45,
    TIM8_CC: 46,
    DMA1_Stream7: 47,
    TIM5: 50,
    SPI3: 51,
    UART4: 52,
    UART5: 53,
    TIM6_DAC: 54,
    TIM7: 55,
    DMA2_Stream0: 56,
    DMA2_Stream1: 57,
    DMA2_Stream2: 58,
    DMA2_Stream3: 59,
    DMA2_Stream4: 60,
    DMA2_Stream5: 68,
    DMA2_Stream6: 69,
    DMA2_Stream7: 70,
    USART6: 71,
    FPU: 81,
  };
  const SYS_HANDLERS = new Set([
    'NMI_Handler',
    'HardFault_Handler',
    'MemManage_Handler',
    'BusFault_Handler',
    'UsageFault_Handler',
    'SVC_Handler',
    'DebugMon_Handler',
    'PendSV_Handler',
    'SysTick_Handler',
  ]);
  function irqTable(handlers) {
    const used = new Set(),
      out = [];
    let next = 82;
    for (const h of handlers) {
      if (SYS_HANDLERS.has(h)) continue;
      const base = h.replace(/_IRQHandler$/, '');
      let n = STM32_IRQ[base];
      if (n === undefined || used.has(n)) {
        while (used.has(next) || Object.values(STM32_IRQ).includes(next)) next++;
        n = next++;
      }
      used.add(n);
      out.push({ name: h, irq: n });
    }
    return out;
  }
  function findHandlers(files) {
    const names = [];
    for (const f of files) {
      if (!/\.(c|cpp|cc)$/.test(f.name)) continue;
      const src = String(f.code)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      const re = /\bvoid\s+([A-Za-z_]\w*_(?:IRQHandler|Handler))\s*\(\s*(?:void)?\s*\)\s*\{/g;
      let m;
      while ((m = re.exec(src))) if (!names.includes(m[1])) names.push(m[1]);
    }
    return names;
  }

  // typy, które w C są dokładnie typem z CTYPE (CMSIS: typedef na typ z stdint)
  const SAME_AS_CTYPE = new Set(
    Object.values(CTYPE).concat(['q7_t', 'q15_t', 'q31_t', 'q63_t', 'float32_t', 'float64_t']),
  );
  /** C type of the harness variable: the parameter's own type (int, char, sample_t, struct pt…) when it matters. */
  function declType(a) {
    const c = a._ctype && a._ctype.trim();
    return c && !SAME_AS_CTYPE.has(c) ? c : CTYPE[a.type] || 'uint8_t';
  }
  /** Bytes for structures and types from outside the code (pattern repeated by cl_fill). */
  function bytePattern(a, seed) {
    if (a.fill === 'csv') {
      const v = String(a.csv || '')
        .split(/[\s,;]+/)
        .filter(Boolean)
        .map((x) => Number(x) & 255)
        .slice(0, 4096);
      return v.length ? v : [0];
    }
    if (a.fill === 'const') return [Number(a.value) & 255];
    return genData(a.fill, 256, 'u8', seed, a.value, a.csv, [0, 255]);
  }
  const CL_FILL = [
    '/* wypełnia strukturę bajtami z generatora (wzór powtarzany do końca obiektu) */',
    'static void cl_fill(void *dst, size_t n, const uint8_t *pat, size_t m)',
    '{',
    '  uint8_t *d = (uint8_t *)dst;',
    '  for (size_t i = 0, j = 0; i < n; i++) {',
    '    d[i] = pat[j];',
    '    if (++j == m) j = 0;',
    '  }',
    '}',
  ];

  const CL_RND = [
    '/* liczby pseudolosowe do pól struktur (LCG, 24 bity) */',
    'static uint32_t cl_rnd(uint32_t *s)',
    '{',
    '  *s = *s * 1664525u + 1013904223u;',
    '  return *s >> 8;',
    '}',
  ];
  /**
   * Value of a structure member chosen by the user ("" = random): {c} or {bad} (not a number nor a constant
   * main() sees).
   */
  function fieldValue(e, v, consts, visible) {
    const t = String(v == null ? '' : v).trim();
    if (!t) return null;
    if (e.consts && e.consts.includes(t)) return { c: t };
    if (isNum(t)) {
      const n = Number(t);
      const r = e.bool ? [0, 1] : TYPE_RANGE[e.type];
      if (!isFloat(e.type) && r && (n < r[0] || n > r[1] || n !== Math.round(n)))
        return { c: lit(fit(n, e.type), e.type), bad: 'range' };
      return { c: lit(fit(n, e.type), e.type) };
    }
    if (isCIdent(t) && ((consts && t in consts) || (visible && new RegExp(`\\b${t}\\b`).test(visible))))
      return { c: t };
    return { bad: 'value' };
  }
  /**
   * Statements that give structure members typed values: floats in [-1, 1], integers 0…15, bool 0/1, enums one of
   * their constants, counters and indices 0, members typed by the user fixed. tgt: `v[cl_i]` (array) or `v`.
   */
  function fieldFill(a, v, isArr, seedC, consts, visible, ind) {
    const L = [`${ind}{ uint32_t cl_r = ${seedC};`, `${ind}  __builtin_memset(&${v}, 0, sizeof ${v});`];
    const vals = a.fieldVals || {};
    const body = [];
    const tgt = isArr ? `${v}[cl_i]` : v;
    let ek = 0;
    for (const e of a._fields || []) {
      const fv = fieldValue(e, vals[e.path], consts, visible);
      let x;
      if (fv && !fv.bad) x = fv.c;
      else if (e.consts) {
        if (!e.consts.length) continue;
        const id = `cl_e${ek++}`;
        L.push(`${ind}  static const int ${id}[${e.consts.length}] = { ${e.consts.join(', ')} };`);
        x = `${id}[cl_rnd(&cl_r) % ${e.consts.length}u]`;
      } else if (e.zero) continue;
      else if (isFloat(e.type)) {
        const ft = e.type === 'f32' ? 'float' : 'double';
        x = `(${ft})(-1.0 + 2.0 * (${ft})cl_rnd(&cl_r) / 16777216.0)`;
      } else x = `(${CTYPE[e.type] || 'int32_t'})(cl_rnd(&cl_r) % ${e.bool ? 2 : 16}u)`;
      const lv = `${tgt}.${e.path}`;
      if (e.dims) {
        const el = lv + '[0]'.repeat(e.dims);
        body.push(
          `for (size_t cl_k = 0; cl_k < sizeof ${lv} / sizeof ${el}; cl_k++) ((__typeof__(${el}) *)${lv})[cl_k] = ${x};`,
        );
      } else body.push(`${lv} = ${x};`);
    }
    if (isArr)
      L.push(
        `${ind}  for (size_t cl_i = 0; cl_i < sizeof ${v} / sizeof ${v}[0]; cl_i++) {`,
        ...body.map((l) => `${ind}    ${l}`),
        `${ind}  }`,
      );
    else L.push(...body.map((l) => `${ind}  ${l}`));
    L.push(`${ind}  (void)cl_r; }`);
    return L;
  }

  const CL_MASK = [
    '/* zeruje bajty wypełnienia (padding) struktur: porównujemy tylko bajty pól (bez wskaźników) */',
    'static void cl_mask(void *p, size_t n, const void *mask, size_t m)',
    '{',
    '  uint8_t *d = (uint8_t *)p;',
    '  const uint8_t *k = (const uint8_t *)mask;',
    '  for (size_t i = 0, j = 0; i < n; i++) {',
    '    d[i] &= k[j];',
    '    if (++j == m) j = 0;',
    '  }',
    '}',
  ];
  /** Code that clears padding bytes of `target` (an object or array of type ct) before a bytewise output. */
  function maskCode(target, addr, ct, paths, ind) {
    return [
      `${ind}{ static ${ct} cl_m;   /* maska: bajty pól = 0xff */`,
      ...paths.map((p) =>
        p.endsWith(':')
          ? `${ind}  cl_m.${p.slice(0, -1)} = ~cl_m.${p.slice(0, -1)};`
          : `${ind}  __builtin_memset(&cl_m.${p}, 0xff, sizeof cl_m.${p});`,
      ),
      `${ind}  cl_mask(${addr}, sizeof ${target}, &cl_m, sizeof cl_m); }`,
    ];
  }

  // ------------------------------------------------------------------ specyfikacja pomiaru (format 2)
  const SPEC_V = 2;
  const DEF_SETS = 3;
  const MAX_SETS = 8;
  const MAX_LEN = 1 << 20;
  // pamięć w buildach benchmarkowych (runtime/cl_link.ld): 2 MiB flash, 512 KiB RAM (z tego 32 KiB stos i sterta)
  const FLASH_DATA = 1536 * 1024;
  const RAM_DATA = 448 * 1024;
  const ESIZE = { f32: 4, f64: 8, i32: 4, u32: 4, i16: 2, u16: 2, i8: 1, u8: 1, i64: 8, u64: 8 };
  const OLD_TOL = 16; // dawna globalna tolerancja: ULP skali wyjścia
  const TOL_KINDS = [
    ['exact', 'dokładnie'],
    ['abs', 'bezwzględna'],
    ['rel', 'względna'],
    ['ulp', 'ULP'],
  ];
  const isCIdent = (v) => typeof v === 'string' && /^[A-Za-z_]\w*$/.test(v.trim());
  const clampInt = (v, lo, hi, d) => {
    const n = Math.round(Number(v));
    return v !== '' && v != null && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
  };

  /**
   * Spec in the current format (v: 2). Old saved specs (no v) keep what they measured: one data set, arguments
   * known to the compiler unless "opaque" was on. New specs: three data sets, arguments hidden from the compiler.
   * outTol: the old global float tolerance (ULP of the output scale) becomes a relative tolerance of float outputs.
   */
  function migrateSpec(spec, outTol) {
    const s = spec && typeof spec === 'object' ? JSON.parse(JSON.stringify(spec)) : {};
    const old = s.v !== SPEC_V;
    s.v = SPEC_V;
    s.N = clampInt(s.N, 1, 65536, 256);
    s.seed = clampInt(s.seed, 1, 2147483647, 1);
    s.reps = clampInt(s.reps, 1, 20, 1);
    s.sets = clampInt(s.sets, 1, MAX_SETS, old ? 1 : DEF_SETS);
    s.opaque = old ? !!s.opaque : s.opaque !== false;
    if (s.measure !== 'all') delete s.measure;
    s.calls = (Array.isArray(s.calls) ? s.calls : []).filter((c) => c && typeof c === 'object' && c.func);
    for (const c of s.calls) if (!Array.isArray(c.args)) c.args = [];
    if (old && outTol > 0 && outTol !== OLD_TOL) {
      const rel = () => ({ kind: 'rel', value: Number((outTol * 2 ** -23).toPrecision(3)) });
      for (const c of s.calls) {
        if (isFloat(c.ret) && !c.retTol) c.retTol = rel();
        for (const a of c.args) if (a.kind === 'buf' && isFloat(a.type) && !a.tol) a.tol = rel();
      }
    }
    return s;
  }
  /** New spec for a function (format 2, defaults). */
  function newSpec(func, ctx) {
    return {
      v: SPEC_V,
      N: 256,
      seed: 1,
      reps: 1,
      sets: DEF_SETS,
      opaque: true,
      calls: func ? [guessSpec(func, ctx)] : [],
    };
  }

  /** Buffer whose contents are compared between builds (default: every non-const buffer except "wejście"). */
  function watched(a) {
    if (!a || a.kind !== 'buf' || !a.supported || a._const) return false;
    return a.watch != null ? !!a.watch : a.dir !== 'in';
  }
  const retKind = (call) => call._retKind || (call.ret ? 'num' : 'void');
  /** The return value is compared (numbers and structures; addresses are not). */
  function retWatched(call) {
    const k = retKind(call);
    return ((k === 'num' && !!call.ret) || k === 'rec') && call.watchRet !== false;
  }
  const bytesOf = (a) => !!(a._rec || a._bytes || OUTT[a.type] == null);
  /** Default tolerance: integers and bytes exactly, float relative to the largest value of the output. */
  function defTol(type, bytes) {
    if (bytes || !isFloat(type)) return { kind: 'exact' };
    return { kind: 'rel', value: type === 'f64' ? 1e-12 : 1e-5 };
  }
  /** Tolerance of an output: the user's choice when it is valid, else the default of the type. */
  function tolOf(t, type, bytes) {
    if (!bytes && t && TOL_KINDS.some(([k]) => k === t.kind)) {
      if (t.kind === 'exact') return { kind: 'exact' };
      if (isNum(t.value) && Number(t.value) >= 0 && (t.kind !== 'ulp' || isFloat(type)))
        return { kind: t.kind, value: Number(t.value) };
    }
    return defTol(type, bytes);
  }
  /** Name of an output in CL_OUTPUT: "f → y", "f → y [zestaw 2]", "f → y [ref C]", "f → y [zestaw 2, ref C]". */
  function outName(base, s, ref) {
    const tags = [];
    if (s > 0) tags.push('zestaw ' + (s + 1));
    if (ref) tags.push('ref C');
    return tags.length ? `${base} [${tags.join(', ')}]` : base;
  }
  /** Parts of an output name: {base, set (from 0), ref}. */
  function parseOutName(name) {
    const m = /^(.*) \[(zestaw (\d+))?(?:, )?(ref C)?\]$/.exec(String(name));
    if (!m || (!m[2] && !m[4])) return { base: String(name), set: 0, ref: false };
    return { base: m[1], set: m[3] ? m[3] - 1 : 0, ref: !!m[4] };
  }
  /** Outputs of a call compared between builds, in the order the harness sends them. */
  function observed(call) {
    const out = [];
    if (!call || !call.func) return out;
    if (retWatched(call)) {
      const rec = retKind(call) === 'rec';
      const bytes = rec || OUTT[call.ret] == null;
      const type = bytes ? 'u8' : call.ret;
      out.push({
        key: 'ret',
        arg: -1,
        label: 'wynik',
        name: `${call.func} → wynik`,
        type,
        bytes,
        ctype: rec ? call._retCt || call.retC : call.retC || CTYPE[call.ret],
        tol: tolOf(call.retTol, type, bytes),
        expect: call.retExpect || '',
      });
    }
    (call.args || []).forEach((a, i) => {
      if (!watched(a)) return;
      const bytes = bytesOf(a),
        type = bytes ? 'u8' : a.type;
      out.push({
        key: 'a' + i,
        arg: i,
        label: a.name,
        name: `${call.func} → ${a.name}`,
        type,
        bytes,
        ctype: declType(a),
        tol: tolOf(a.tol, type, bytes),
        expect: a.expect || '',
      });
    });
    return out;
  }
  /** Expected values typed by the user ("1.5", "1, 2, 3", enum constants): numbers, or {bad} with the reason. */
  function parseExpect(text, type, consts) {
    const toks = parseCsv(text);
    const vals = [];
    for (const t of toks) {
      const v = isNum(t) ? Number(t) : consts && isCIdent(t) && Number.isFinite(consts[t]) ? consts[t] : NaN;
      if (Number.isNaN(v)) return { bad: `„${t}” nie jest liczbą${consts ? ' ani stałą z kodu' : ''}` };
      vals.push(isFloat(type) ? (type === 'f32' ? Math.fround(v) : v) : v);
    }
    return { vals };
  }
  /** What the comparison of results needs to know about generated outputs: base name → {tol, type, bytes, expect}. */
  function outputSpecs(spec, consts) {
    const m = new Map();
    for (const call of (spec && spec.calls) || [])
      for (const o of observed(call)) {
        const e = o.expect ? parseExpect(o.expect, o.type, consts || {}) : null;
        m.set(o.name, {
          tol: o.tol,
          type: o.type,
          bytes: o.bytes,
          label: o.label,
          func: call.func,
          expect: e && e.vals && e.vals.length ? e.vals : null,
          ref: call.ref && isCIdent(call.ref) ? call.ref.trim() : null,
        });
      }
    return m;
  }

  /**
   * Value of a scalar argument in data set s: {c: C expression, n: number (NaN when only the compiler knows it),
   * bad: the value cannot be used}. Enum: a constant, or "*" = the next constant in every data set. With a range
   * (vary): the value in set 1, then random, min, max, random…
   */
  function scalarVal(a, s, N, consts, seed, visible) {
    let v = a.value;
    const ks = a._consts || [];
    if (ks.length && String(v).trim() === '*') v = ks[s % ks.length];
    else if (a.vary && s > 0 && a.kind === 'val') {
      const [lo, hi] = rangeOf(a);
      const x = s === 2 ? lo : s === 3 ? hi : lo + rng(seed + s * 65537)() * (hi - lo);
      const n = fit(x, a.type);
      return { c: lit(n, a.type), n };
    }
    const t = String(v == null ? '' : v).trim();
    if (ks.includes(t)) return { c: t, n: t in consts ? consts[t] : NaN };
    const n = t === 'N' ? N : isCIdent(t) ? (t in consts ? consts[t] : NaN) : isNum(t) ? Number(t) : NaN;
    if (Number.isFinite(n)) {
      const [lo, hi] = typeRange(a);
      if (!isFloat(a.type) && (n < lo || n > hi))
        return { c: lit(fit(n, a.type), a.type), n: fit(n, a.type), bad: 'range' };
      const f = fit(n, a.type);
      return { c: lit(f, a.type), n: f };
    }
    // nazwa, której wartości nie znamy (np. makro z nagłówka): tylko gdy cl_user.h ją pokazuje
    if (isCIdent(t) && visible && new RegExp(`\\b${t}\\b`).test(visible)) return { c: t, n: NaN };
    return { c: lit(0, a.type), n: NaN, bad: 'value' };
  }
  /** Data of a numeric input buffer in data set s: 1. as chosen, 2. random in the range, 3. extremes, then random. */
  function bufData(a, s, cnt, seed, ai) {
    const range = rangeOf(a);
    if (a.fill === 'enum')
      return a._consts && a._consts.length
        ? enumData(a._consts, cnt, seed + s * 65537, s)
        : genData('zeros', cnt, a.type, seed);
    if (s === 0 || FIXED_FILLS.has(a.fill)) return genData(a.fill, cnt, a.type, seed, a.value, a.csv, range);
    if (s === 2) return edgeData(cnt, a.type, range, ai);
    return genData('noise', cnt, a.type, seed + s * 65537, 0, '', range);
  }
  const LOAD_SRC = (dst, src) =>
    `  { const void *volatile cl_src = ${src}; __builtin_memcpy(${dst}, (const void *)cl_src, sizeof ${dst}); }`;

  /** Generates cl_main.c from a bench spec ({calls:[guessSpec + user choices], N, seed, reps, sets, opaque}). */
  function mainC(spec0, tests, handlers) {
    const spec = migrateSpec(spec0);
    const N = spec.N,
      seed = spec.seed,
      reps = spec.reps,
      all = spec.measure === 'all';
    const consts = spec._consts || {};
    const visible = spec._visible || '';
    const L = [
      '/* CortexLab: wygenerowany harness (dane wejściowe, pomiar, wyjścia, testy) */',
      '#include "cl_harness.h"',
      '#include "cl_user.h"',
      '',
    ];
    const head = L.length;
    let needFill = false,
      needMask = false,
      needRnd = false;
    const body = [];
    const problems = [];
    // spec.opaque: argumenty przez zmienne volatile, jak wywołanie z innego modułu (LTO nie zna stałych ani adresów)
    const opaque = !!spec.opaque;
    let ramUsed = 0;
    spec.calls.forEach((call, ci) => {
      if (call._missing) {
        problems.push(`Funkcji „${call.func}” nie ma w kodzie: wybierz inną funkcję w „Co mierzymy”.`);
        body.push(`  /* ${call.func}: nie ma tej funkcji w kodzie — bez wywołania */`);
        return;
      }
      const bad = call.args.filter((a) => !a.supported);
      if (bad.length) {
        // typ, którego nie da się wypełnić danymi: bez wywołania (zamiast błędu kompilacji), testy działają dalej
        for (const a of bad)
          problems.push(
            `${call.func}: parametr „${a.name}”${a._why ? ` (${a._why})` : ''} ma typ, którego generator nie obsługuje — napisz main ręcznie (zakładka harness).`,
          );
        body.push(
          `  /* ${call.func}: bez pomiaru — generator nie umie przygotować argumentu ${bad.map((a) => a.name).join(', ')} */`,
        );
        return;
      }
      const P = `cl_${ci}`;
      let ref = null;
      if (call.ref && String(call.ref).trim()) {
        if (isCIdent(call.ref) && call._proto && call._refOk !== false && call.ref.trim() !== call.func)
          ref = call.ref.trim();
        else
          problems.push(
            `${call.func}: funkcji referencyjnej „${call.ref}” nie ma w kodzie ani w testy.c — porównanie z nią pominięte.`,
          );
      }
      const dseedOf = (ai) => seed + ai * 7919 + ci * 104729;
      // wartości skalarów w zestawie 1 (do długości buforów)
      const sc0 = {};
      call.args.forEach((a, ai) => {
        if (a.kind === 'val') sc0[a.name] = scalarVal(a, 0, N, consts, dseedOf(ai), visible).n;
      });
      const refs = lenRefs(call);
      const lens = call.args.map((a) => {
        if (a.kind !== 'buf') return 0;
        const len = evalLen(a.len, sc0, N, consts);
        if (!(len >= 1)) {
          problems.push(
            Number.isNaN(len)
              ? `${call.func}: długości bufora „${a.name}” (${a.len}) nie da się policzyć — użyto 1`
              : `${call.func}: bufor „${a.name}” ma długość ${len} — użyto 1`,
          );
          return 1;
        }
        return Math.min(len, MAX_LEN);
      });
      // pamięć: dane wejściowe każdego zestawu są we flash, bufory robocze w RAM
      let S = spec.sets;
      let perSet = 0;
      call.args.forEach((a, ai) => {
        if (a.kind !== 'buf' || a._rec) return;
        const bytes = lens[ai] * (a._innerN || 1) * (ESIZE[a.type] || 4);
        ramUsed += bytes;
        if (a.dir !== 'out') perSet += bytes;
      });
      if (S > 1 && perSet * S > FLASH_DATA) {
        const s2 = Math.max(1, Math.floor(FLASH_DATA / Math.max(1, perSet)));
        problems.push(`${call.func}: dane ${S} zestawów nie zmieszczą się we flash — użyto ${s2}.`);
        S = s2;
      }
      const loop = S > 1 || reps > 1 || !!ref;
      const sx = loop ? 'cl_s' : '0';
      const load = [], // ciało cl_X_load(s): dane wejściowe zestawu s
        init = [], // raz, przed pomiarem
        pre = [], // przed każdym mierzonym wywołaniem (odczyty volatile)
        argE = [],
        plainE = [], // argumenty bez volatile (funkcja referencyjna)
        outs = []; // obserwowane bufory
      call.args.forEach((a, ai) => {
        const v = `${P}_${a.name || 'p' + ai}`;
        const dseed = dseedOf(ai);
        if (a.kind === 'buf') {
          const n = lens[ai],
            ct = declType(a),
            inner = a._inner || '',
            cnt = n * (a._innerN || 1);
          if (a._rec) {
            // struktura / typ spoza kodu: pola z wartościami, zera albo bajty z generatora wpisane w czasie działania
            L.push(`CL_KEEP ${ct} ${v}[${n}];`);
            let fill = null;
            if (a.dir !== 'out' && a.fill === 'fields' && a._fields) {
              needRnd = true;
              (loop ? load : init).push(
                ...fieldFill(
                  a,
                  v,
                  true,
                  `${dseed >>> 0}u${loop ? ' + 2654435761u * (uint32_t)s' : ''}`,
                  consts,
                  visible,
                  '  ',
                ),
              );
            } else {
              if (a.dir !== 'out' && a.fill && a.fill !== 'zeros' && a.fill !== 'fields') {
                const pat = bytePattern(a, dseed);
                L.push(`static const uint8_t ${v}_pat[${pat.length}] = {\n${rows(pat, 'u8', 16)}\n};`);
                fill = `cl_fill(${v}, sizeof ${v}, ${v}_pat, ${pat.length});`;
                needFill = true;
              }
              if (loop) load.push('  ' + (fill || `__builtin_memset(${v}, 0, sizeof ${v});`));
              else if (fill) init.push('  ' + fill);
            }
          } else if (a.dir === 'out') {
            L.push(`CL_KEEP ${ct} ${v}[${n}]${inner};`);
            if (loop) load.push(`  __builtin_memset(${v}, 0, sizeof ${v});`);
          } else {
            const fixed = !loop || FIXED_FILLS.has(a.fill);
            const data = [];
            for (let s = 0; s < (fixed ? 1 : S); s++) data.push(bufData(a, s, cnt, dseed, ai));
            if (!loop) L.push(`CL_KEEP ${ct} ${v}[${n}]${inner} = {\n${rows(data[0], a.type, 8)}\n};`);
            else if (data.length === 1) {
              // te same dane w każdym zestawie i powtórzeniu: kopia wzorcowa przywracana przed wywołaniem
              L.push(
                `static const ${ct} ${v}_init[${n}]${inner} = {\n${rows(data[0], a.type, 8)}\n};`,
                `CL_KEEP ${ct} ${v}[${n}]${inner};`,
              );
              load.push(LOAD_SRC(v, `${v}_init`));
            } else {
              L.push(
                `static const ${ct} ${v}_init[${data.length}][${n}]${inner} = {\n${data
                  .map((d, s) => `  { /* zestaw ${s + 1} */\n${rows(d, a.type, 8, '    ')}\n  }`)
                  .join(',\n')}\n};`,
                `CL_KEEP ${ct} ${v}[${n}]${inner};`,
              );
              load.push(LOAD_SRC(v, `${v}_init[s]`));
            }
          }
          if (opaque) {
            L.push(inner ? `${ct} (*volatile ${v}_vp)${inner} = ${v};` : `${ct} *volatile ${v}_vp = ${v};`);
            pre.push(inner ? `${ct} (*${v}_p)${inner} = ${v}_vp;` : `${ct} *${v}_p = ${v}_vp;`);
            argE.push(`${v}_p`);
          } else argE.push(v);
          plainE.push(v);
          if (watched(a)) {
            const bytes = bytesOf(a);
            outs.push({
              base: `${call.func} → ${a.name}`,
              ptr: v,
              cnt: bytes ? `sizeof ${v}` : cnt,
              t: bytes ? 7 : OUTT[a.type],
              mask: a._rec && a._mask ? maskCode(v, v, ct, a._mask, '    ') : null,
            });
            if (a._rec && a._mask) needMask = true;
          }
        } else if (a.kind === 'obj') {
          // struktura (albo typ spoza kodu) przez wartość: zera albo bajty z generatora; ta sama w każdym zestawie
          const ct = declType(a);
          L.push(`CL_KEEP ${ct} ${v};`);
          if (a.fill === 'fields') {
            if (a._fields) {
              needRnd = true;
              (loop ? load : init).push(
                ...fieldFill(
                  a,
                  v,
                  false,
                  `${dseed >>> 0}u${loop ? ' + 2654435761u * (uint32_t)s' : ''}`,
                  consts,
                  visible,
                  '  ',
                ),
              );
            }
          } else if (a.fill && a.fill !== 'zeros') {
            const pat = bytePattern(a, dseed);
            L.push(`static const uint8_t ${v}_pat[${pat.length}] = {\n${rows(pat, 'u8', 16)}\n};`);
            init.push(`  cl_fill(&${v}, sizeof ${v}, ${v}_pat, ${pat.length});`);
            needFill = true;
          }
          if (opaque) {
            // kopia bajt po bajcie spod adresu, którego kompilator nie zna
            L.push(`const volatile uint8_t *volatile ${v}_vp = (const volatile uint8_t *)&${v};`);
            pre.push(
              `${ct} ${v}_o;`,
              `for (size_t cl_i = 0; cl_i < sizeof ${v}_o; cl_i++) ((uint8_t *)&${v}_o)[cl_i] = ${v}_vp[cl_i];`,
            );
            argE.push(`${v}_o`);
          } else argE.push(v);
          plainE.push(v);
        } else {
          // stała enuma parametru jest w cl_user.h (typ z sygnatury); inne nazwy (np. makro z .c) jako liczba
          const vals = [];
          // parametr, od którego zależy długość bufora, ma tę samą wartość w każdym zestawie (bufory są stałe)
          const av = a.vary && fixedScalar(a, refs) ? Object.assign({}, a, { vary: false }) : a;
          for (let s = 0; s < (loop ? S : 1); s++) vals.push(scalarVal(av, s, N, consts, dseed, visible));
          if (vals.some((x) => x.bad === 'value'))
            problems.push(
              `${call.func}: wartość „${a.value}” parametru „${a.name}” nie jest liczbą ani stałą z kodu — użyto 0`,
            );
          if (vals.some((x) => x.bad === 'range'))
            problems.push(
              `${call.func}: wartość „${a.value}” nie mieści się w typie parametru „${a.name}” — przycięto`,
            );
          const varies = vals.some((x) => x.c !== vals[0].c);
          const ct = CTYPE[a.type] || 'int32_t';
          const at = a._enum && a._ctype ? a._ctype : ct;
          if (opaque) {
            if (varies) {
              L.push(`volatile ${ct} ${v}_v[${vals.length}] = { ${vals.map((x) => x.c).join(', ')} };`);
              pre.push(`${ct} ${v} = ${v}_v[${sx}];`);
              plainE.push(`${v}_v[${sx}]`);
            } else {
              L.push(`volatile ${ct} ${v}_v = ${vals[0].c};`);
              pre.push(`${ct} ${v} = ${v}_v;`);
              plainE.push(`${v}_v`);
            }
            argE.push(v);
          } else if (varies) {
            L.push(`static const ${at} ${v}_vals[${vals.length}] = { ${vals.map((x) => x.c).join(', ')} };`);
            argE.push(`${v}_vals[${sx}]`);
            plainE.push(`${v}_vals[${sx}]`);
          } else {
            argE.push(vals[0].c);
            plainE.push(vals[0].c);
          }
        }
      });
      const callStr = `${call.func}(${argE.join(', ')})`;
      const refStr = ref ? `${ref}(${plainE.join(', ')})` : '';
      const nm = JSON.stringify(call.func);
      const kind = retKind(call);
      const wRet = retWatched(call);
      if (ref) {
        // prototyp funkcji referencyjnej: sygnatura mierzonej funkcji z inną nazwą
        L.push(`/* ${call.func}: funkcja referencyjna (ta sama sygnatura) */`, refProto(call._proto, call.func, ref));
      }
      // nazwy wyjść każdego zestawu (zestaw 1: „f → y”, jak bez zestawów)
      let on = 0;
      const nameOf = (base, isRef) => {
        if (S === 1) return JSON.stringify(outName(base, 0, isRef));
        const id = `${P}_${isRef ? 'rn' : 'on'}${on++}`;
        L.push(
          `static const char *const ${id}[${S}] = { ${Array.from({ length: S }, (_, s) => JSON.stringify(outName(base, s, isRef))).join(', ')} };`,
        );
        return `${id}[cl_s]`;
      };
      const retBase = `${call.func} → wynik`;
      const rt = call.ret,
        rct = CTYPE[rt] || 'int32_t',
        recT = call._retCt || call.retC;
      // wyjścia po wywołaniu: wynik, potem bufory (ta sama kolejność co w observed())
      const emitOuts = (ind, isRef, retVar) => {
        const o = [];
        if (wRet && retVar) {
          const n = nameOf(retBase, isRef);
          if (kind === 'num')
            o.push(
              OUTT[rt] != null
                ? `${ind}{ ${rct} cl_out = ${retVar}; CL_OUTPUT(${n}, &cl_out, 1, ${OUTT[rt]}); }`
                : `${ind}{ ${rct} cl_out = ${retVar}; CL_OUTPUT(${n}, &cl_out, sizeof cl_out, 7); }`,
            );
          else {
            if (call._retMask) {
              o.push(...maskCode(retVar, `(void *)&${retVar}`, recT, call._retMask, ind));
              needMask = true;
            }
            o.push(`${ind}CL_OUTPUT(${n}, &${retVar}, sizeof ${retVar}, 7);  /* porównanie bajt po bajcie */`);
          }
        }
        for (const x of outs) {
          if (x.mask) o.push(...x.mask.map((l) => l.replace(/^ {4}/, ind)));
          o.push(`${ind}CL_OUTPUT(${nameOf(x.base, isRef)}, ${x.ptr}, ${x.cnt}, ${x.t});`);
        }
        return o;
      };
      if (!loop) {
        // jeden zestaw, jeden pomiar: jak wywołanie w zwykłym programie
        body.push(...init, ...pre.map((l) => '  ' + l));
        if (kind === 'num' && rt) {
          body.push(
            `  { volatile ${rct} cl_ret = 0;   /* volatile: wynik musi powstać przed CL_BENCH_END */`,
            `    CL_BENCH_BEGIN(${ci}, ${nm});`,
            `    cl_ret = ${callStr};`,
            `    CL_BENCH_END(${ci});`,
          );
          if (wRet)
            body.push(
              OUTT[rt] != null
                ? `    ${rct} cl_out = cl_ret; CL_OUTPUT(${nameOf(retBase)}, &cl_out, 1, ${OUTT[rt]}); }`
                : `    ${rct} cl_out = cl_ret; CL_OUTPUT(${nameOf(retBase)}, &cl_out, sizeof cl_out, 7); }`,
            );
          else body.push('    (void)cl_ret; }');
        } else if (kind === 'rec' || kind === 'ptr') {
          body.push(
            kind === 'rec'
              ? `  { static volatile ${recT} cl_ret;   /* volatile: wynik musi powstać przed CL_BENCH_END */`
              : `  { const volatile void *volatile cl_ret = 0;   /* wskaźnik: adres zależy od buildu, więc nie jest porównywany */`,
            `    CL_BENCH_BEGIN(${ci}, ${nm});`,
            `    cl_ret = ${callStr};`,
            `    CL_BENCH_END(${ci});`,
          );
          if (kind === 'rec' && wRet) {
            if (call._retMask) {
              body.push(...maskCode('cl_ret', '(void *)&cl_ret', recT, call._retMask, '    '));
              needMask = true;
            }
            body.push(
              `    CL_OUTPUT(${nameOf(retBase)}, &cl_ret, sizeof cl_ret, 7); }  /* porównanie bajt po bajcie */`,
            );
          } else body.push('    (void)cl_ret; }');
        } else
          body.push(
            `  CL_BENCH_BEGIN(${ci}, ${nm});`,
            `  ${kind === 'fnptr' ? '(void)' : ''}${callStr};`,
            `  CL_BENCH_END(${ci});`,
          );
        for (const x of outs) {
          if (x.mask) body.push(...x.mask.map((l) => l.replace(/^ {4}/, '  ')));
          body.push(`  CL_OUTPUT(${nameOf(x.base)}, ${x.ptr}, ${x.cnt}, ${x.t});`);
        }
      } else {
        // zestawy danych (i powtórzenia): dane przywracane przed każdym wywołaniem przez cl_X_load
        L.push(
          `/* ${call.func}: dane wejściowe zestawu s (bufory wyjściowe zerowane) */`,
          `static __attribute__((noinline)) void ${P}_load(int s)`,
          '{',
          '  (void)s;',
          ...load,
          '}',
        );
        const what =
          S > 1
            ? `${S} ${S < 5 ? 'zestawy' : 'zestawów'} danych (1: ${all ? 'jak w ustawieniach' : 'mierzony'}; 2: losowy z zakresu${S > 2 ? '; 3: wartości skrajne' : ''}${S > 3 ? '; dalej losowe' : ''})`
            : 'jeden zestaw danych';
        body.push(...init, `  /* ${call.func}: ${what}${all && S > 1 ? '; mierzony każdy zestaw' : ''} */`);
        body.push(`  for (int cl_s = 0; cl_s < ${S}; cl_s++) {`);
        if (kind === 'num' && rt)
          body.push(`    volatile ${rct} cl_ret = 0;   /* volatile: wynik musi powstać przed CL_BENCH_END */`);
        else if (kind === 'rec') body.push(`    static volatile ${recT} cl_ret;`);
        else if (kind === 'ptr')
          body.push('    const volatile void *volatile cl_ret = 0;   /* adres nie jest porównywany */');
        const repN = all || S === 1 ? `${reps}` : `(cl_s == 0 ? ${reps} : 1)`;
        const inR = reps > 1 ? '      ' : '    ';
        if (reps > 1)
          body.push(
            `    for (int cl_rep = 0; cl_rep < ${repN}; cl_rep++) {  /* 1. przebieg: zimny potok/cache; kolejne: rozgrzane */`,
          );
        body.push(`${inR}${P}_load(cl_s);`, ...pre.map((l) => inR + l));
        body.push(
          all || S === 1
            ? `${inR}CL_BENCH_BEGIN(${ci}, ${nm});`
            : `${inR}if (cl_s == 0) CL_BENCH_BEGIN(${ci}, ${nm});  /* mierzony zestaw 1 */`,
        );
        if (kind === 'num' || kind === 'rec' || kind === 'ptr') body.push(`${inR}cl_ret = ${callStr};`);
        else body.push(`${inR}${kind === 'fnptr' ? '(void)' : ''}${callStr};`);
        // END też warunkowo: na płytce (DWT) END bez BEGIN nadpisałby czas zestawu 1
        body.push(all || S === 1 ? `${inR}CL_BENCH_END(${ci});` : `${inR}if (cl_s == 0) CL_BENCH_END(${ci});`);
        if (reps > 1) body.push('    }');
        if (kind === 'ptr') body.push('    (void)cl_ret;');
        body.push(...emitOuts('    ', false, 'cl_ret'));
        if (ref) {
          body.push(`    ${P}_load(cl_s);   /* funkcja referencyjna na tych samych danych */`);
          if (kind === 'num' && rt) body.push(`    { ${rct} cl_r = ${refStr};`);
          else if (kind === 'rec') body.push(`    { static ${recT} cl_r; cl_r = ${refStr};`);
          else body.push(`    { ${kind === 'void' ? '' : '(void)'}${refStr};`);
          body.push(...emitOuts('      ', true, kind === 'num' || kind === 'rec' ? 'cl_r' : null), '    }');
        }
        body.push('  }');
      }
    });
    if (ramUsed > RAM_DATA)
      problems.push(`Bufory zajmują ${Math.round(ramUsed / 1024)} KiB RAM, a jest ${RAM_DATA / 1024} KiB: zmniejsz N.`);
    if (needMask) L.splice(head, 0, ...CL_MASK, '');
    if (needFill) L.splice(head, 0, ...CL_FILL, '');
    if (needRnd) L.splice(head, 0, ...CL_RND, '');
    L.push('');
    const irqs = irqTable(handlers || []);
    if (irqs.length) {
      const maxN = Math.max(...irqs.map((x) => x.irq));
      L.push('/* tablica przerwań zewnętrznych (za 16 wyjątkami systemowymi z cl_startup.c) */');
      for (const x of irqs) L.push(`void ${x.name}(void);`);
      L.push(
        `__attribute__((section(".isr_vector.irq"), used)) void (* const cl_irq_table[${maxN + 1}])(void) = {`,
        irqs.map((x) => `  [${x.irq}] = ${x.name}`).join(',\n'),
        '};',
        '',
      );
    }
    for (const t of tests) L.push(`void cl_test_${t}(void);`);
    L.push(
      tests.length
        ? `static const cl_test_t cl_tests[] = {\n${tests.map((t) => `  { ${JSON.stringify(t)}, cl_test_${t} }`).join(',\n')}\n};`
        : '',
    );
    L.push('', 'int main(void)', '{');
    L.push(...body);
    if (tests.length) L.push(`  cl_run_tests(cl_tests, ${tests.length});`);
    L.push('  return 0;', '}');
    return { code: L.join('\n') + '\n', problems };
  }
  /** Prototype of the reference function: the measured function's prototype under another name. */
  function refProto(proto, func, ref) {
    return String(proto).replace(new RegExp(`\\b${func}(?=\\s*\\()`), ref);
  }

  function prefixed(name, code, cmsis) {
    return `${cmsis ? '#define CL_NO_INTRINSICS 1\n' : ''}#include "cl_harness.h"\n#line 1 "${name}"\n${code}`;
  }

  /** Files for one variant to send to helper */
  function variantFiles(variant, spec, testsCode, manualMain) {
    const files = {};
    for (const f of variant.files)
      files[f.name] = SRC_RE.test(f.name) ? prefixed(f.name, f.code, includesCmsis(f.code, variant.files)) : f.code;
    const hdr = buildHeader(variant.files);
    files['cl_user.h'] = hdr.text;
    // cl_user.h dołącza nagłówki kodu; jeśli któryś może wciągnąć CMSIS, harness nie definiuje własnych intrinsics
    const pre = hdr.unknown ? '#define CL_NO_INTRINSICS 1\n' : '';
    const tests = testNames(testsCode);
    // #include nagłówka wariantu, który jest już w cl_user.h, zostaje w testach jako komentarz (bez podwójnych definicji)
    const tcode = hdr.inc.size
      ? String(testsCode).replace(/^([ \t]*#[ \t]*include[ \t]*["<]([^">]+)[">][^\n]*)$/gm, (line, l, p) =>
          hdr.inc.has(base(p)) ? `/* ${l.trim().replace(/\*\//g, '* /')} — już w cl_user.h */` : line,
        )
      : testsCode;
    files['testy.c'] =
      `${pre}#include "cl_harness.h"\n#include <math.h>\n#include <string.h>\n#include "cl_user.h"\n#line 1 "testy.c"\n${tcode}\n`;
    const handlers = findHandlers(variant.files);
    const gm = mainC(resolveSpec(spec, variant.files, testsCode, hdr.text), tests, handlers);
    const main = manualMain || gm.code;
    files['cl_main.c'] = pre && !/\bCL_NO_INTRINSICS\b/.test(main) ? pre + main : main;
    return { files, problems: gm.problems, tests, handlers, irqs: irqTable(handlers) };
  }

  CL.Harness = {
    SPEC_V,
    DEF_SETS,
    MAX_SETS,
    TOL_KINDS,
    FIXED_FILLS,
    migrateSpec,
    newSpec,
    checkSpec,
    fieldValue,
    funcList,
    lenRefs,
    fixedScalar,
    blockers,
    refProto,
    watched,
    retWatched,
    observed,
    outputSpecs,
    parseExpect,
    outName,
    parseOutName,
    tolOf,
    defTol,
    rangeOf,
    defRange,
    typeRange,
    scalarVal,
    constsOf,
    guessSpec,
    syncCall,
    resolveSpec,
    mainC,
    userHeader,
    buildHeader,
    variantFiles,
    testNames,
    genData,
    FILLS,
    BYTE_FILLS,
    CTYPE,
    declType,
    evalLen,
    findHandlers,
    irqTable,
    typeEnv,
    STM32_IRQ,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
