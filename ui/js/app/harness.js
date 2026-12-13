/* CortexLab — generator harnessu: z sygnatury funkcji robi main() z danymi, pomiarem i wyjściami */
(function (CL) {
  'use strict';
  const C = CL.C;
  const OUTT = { f32: 0, i32: 1, i16: 2, u32: 3, f64: 4, i8: 5, u16: 6, u8: 7 };
  // gdzie w aplikacji pisze się harness ręcznie (komunikaty o argumentach, których generator nie przygotuje)
  const MAN_HINT = 'przycisk „harness” nad edytorem, potem „edytuję harness ręcznie”';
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
          // max, potem zera (dolna granica, gdy 0 jest poza zakresem); nie środek zakresu (u8: 63)
          v = i === 0 ? hi : lo <= 0 && hi >= 0 ? 0 : lo;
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
  /** Enum, którego stała nie mieści się w 32 bitach (GCC i clang dają mu 8 bajtów): wartości jako int64_t. */
  const wideEnum = (consts) =>
    (consts || []).some((c) => Number.isFinite(c.value) && (c.value < -(2 ** 31) || c.value > 2 ** 32 - 1));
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
    return cEval(C.stripComments(String(expr)), (m) =>
      Object.prototype.hasOwnProperty.call(known, m) ? known[m] : undefined,
    );
  }

  // ------------------------------------------------------------------ wyrażenia stałe jak w C
  const INT_MAX = 2n ** 31n - 1n,
    UINT_MAX = 2n ** 32n - 1n,
    LL_MAX = 2n ** 63n - 1n;
  // pp-number jak w preprocesorze (1e-5f, 0x1Fu, 1'000), literał znakowy, nazwa, operator
  const EXPR_TOK =
    /\s+|(?:u8|[uUL])?'(?:\\.|[^'\\\n])+'|(?:\d|\.\d)(?:[eEpP][+-]|[\w'.])*|[A-Za-z_]\w*|<<|>>|<=|>=|==|!=|&&|\|\||[-+*/%()!~<>&^|?:]/y;
  const ESC = { n: 10, t: 9, r: 13, a: 7, b: 8, f: 12, v: 11, e: 27, '\\': 92, "'": 39, '"': 34, '?': 63 };
  /** Value of the body of a character literal ('a', '\n', '\x41', '\101'); null for multi-character ones. */
  function charValue(b) {
    if (b.length === 1) return b.charCodeAt(0);
    let m = /^\\([0-7]{1,3})$/.exec(b);
    if (m) return parseInt(m[1], 8) & 255;
    m = /^\\x([0-9a-fA-F]+)$/.exec(b);
    if (m) return parseInt(m[1], 16) & 255;
    m = /^\\(.)$/.exec(b);
    return m && ESC[m[1]] != null ? ESC[m[1]] : null;
  }
  /**
   * A C literal: integer {v: BigInt, u: unsigned, w: 32 | 64 bits} with the type C gives it (int, unsigned,
   * long long; long is 32-bit on ARM), or float {f}. null when it is not a valid literal (08, 1.2.3).
   */
  function cLiteral(tok) {
    let m = /^(?:u8|[uUL])?'((?:\\.|[^'\\])+)'$/.exec(tok);
    if (m) {
      const ch = charValue(m[1]);
      return ch == null ? null : { v: BigInt(ch), u: false, w: 32 };
    }
    const t = tok.replace(/'/g, '');
    m = /^(0[xX][0-9a-fA-F]+|0[bB][01]+|0[0-7]*|[1-9]\d*)([uUlLzZ]*)$/.exec(t);
    if (m) {
      const s = m[1],
        suf = m[2].toLowerCase();
      if (!/^(u?(l|ll|z)?|(l|ll|z)u)$/.test(suf)) return null;
      const v = /^0[0-7]+$/.test(s) ? BigInt('0o' + s.slice(1)) : BigInt(s);
      const dec = /^[1-9]/.test(s);
      let w = suf.includes('ll') ? 64 : 32,
        u = suf.includes('u');
      if (u) {
        if (v > UINT_MAX) w = 64;
      } else if (v > (w === 64 ? LL_MAX : INT_MAX)) {
        // dziesiętna: int → long long; szesnastkowa i ósemkowa najpierw unsigned
        if (!dec && w === 32 && v <= UINT_MAX) u = true;
        else {
          w = 64;
          u = v > LL_MAX;
        }
      }
      return { v, u, w };
    }
    m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?([fFlL]|[fF](?:16|32|64|128)|bf16|BF16)?$/.exec(t);
    if (m && (m[1].includes('.') || m[2])) return { f: Number(m[1] + (m[2] || '')) };
    return null;
  }
  const CAST_BITS = { i8: 8, u8: 8, i16: 16, u16: 16, i32: 32, u32: 32, i64: 64, u64: 64 };
  /**
   * Value of a C constant expression as the compiler computes it: integers keep their C type (division and %
   * truncate, shifts and bitwise operators, unsigned wraps around), a float operand makes the operation float,
   * literals in any base ('a', 010, 0x10, 0b10, 1e3f), casts to arithmetic types ((int)x, (uint8_t)x).
   * name(id) → number, expression text (a macro body) or undefined. pp: #if arithmetic (integers are 64-bit).
   * Returns the value object {v, u, w} | {f}; throws when the text is not a constant expression it can compute.
   */
  function cValue(text, name, pp, depth) {
    if (depth > 8) throw new Error('expr');
    const src = String(text);
    const tok = [];
    for (let at = 0; at < src.length; ) {
      EXPR_TOK.lastIndex = at;
      const m = EXPR_TOK.exec(src);
      if (!m) throw new Error('expr');
      if (!/^\s/.test(m[0])) tok.push(m[0]);
      at = EXPR_TOK.lastIndex;
    }
    const fail = () => {
      throw new Error('expr');
    };
    const W = pp ? 64 : 32;
    const isInt = (x) => x.f === undefined;
    const mk = (v, u, w) => {
      const ww = Math.max(w, W);
      return { v: u ? BigInt.asUintN(ww, v) : BigInt.asIntN(ww, v), u: !!u, w: ww };
    };
    const bool = (c) => mk(c ? 1n : 0n, false, 32);
    const truth = (x) => (isInt(x) ? x.v !== 0n : x.f !== 0);
    const toNum = (x) => (isInt(x) ? Number(x.v) : x.f);
    const fromNum = (n) => {
      if (!Number.isFinite(n)) fail();
      if (!Number.isInteger(n) || Math.abs(n) >= 2 ** 63) return { f: n };
      const v = BigInt(n);
      return v > INT_MAX ? mk(v, v <= UINT_MAX, v <= UINT_MAX ? 32 : 64) : mk(v, false, v < -INT_MAX - 1n ? 64 : 32);
    };
    let i = 0;
    const operand = () => {
      const t = tok[i++];
      if (t === undefined) fail();
      if (t === '(') {
        // rzutowanie na typ arytmetyczny: (int), (unsigned long), (uint8_t), (float)
        let j = i;
        while (j < tok.length && /^[A-Za-z_]\w*$/.test(tok[j])) j++;
        const et = j > i && tok[j] === ')' ? C.elemType(tok.slice(i, j).join(' ')) : null;
        if (et) {
          i = j + 1;
          const x = unary();
          if (et === 'f32' || et === 'f64') return { f: et === 'f32' ? Math.fround(toNum(x)) : toNum(x) };
          const bits = CAST_BITS[et],
            uns = et.charAt(0) === 'u';
          let v = isInt(x) ? x.v : Number.isFinite(x.f) ? BigInt(Math.trunc(x.f)) : fail();
          v = uns ? BigInt.asUintN(bits, v) : BigInt.asIntN(bits, v);
          return bits < 32 ? mk(v, false, 32) : mk(v, uns, bits);
        }
        const v = expr(0);
        if (tok[i++] !== ')') fail();
        return v;
      }
      if (/^[\d.']/.test(t)) {
        const x = cLiteral(t);
        if (!x) fail();
        return isInt(x) ? mk(x.v, x.u, x.w) : x;
      }
      if (/^[A-Za-z_]/.test(t)) {
        const r = name ? name(t) : undefined;
        if (typeof r === 'number') return fromNum(r);
        if (typeof r === 'string') return cValue(r, name, pp, (depth || 0) + 1);
        if (t === 'true' || t === 'false') return bool(t === 'true');
        return fail();
      }
      return fail();
    };
    const unary = () => {
      const t = tok[i];
      if (t === '-' || t === '+' || t === '!' || t === '~') {
        i++;
        const x = unary();
        if (t === '!') return bool(!truth(x));
        if (t === '+') return x;
        if (!isInt(x)) return t === '-' ? { f: -x.f } : fail();
        return mk(t === '-' ? -x.v : ~x.v, x.u, x.w);
      }
      return operand();
    };
    const BIN = {
      '*': 10,
      '/': 10,
      '%': 10,
      '+': 9,
      '-': 9,
      '<<': 8,
      '>>': 8,
      '<': 7,
      '<=': 7,
      '>': 7,
      '>=': 7,
      '==': 6,
      '!=': 6,
      '&': 5,
      '^': 4,
      '|': 3,
      '&&': 2,
      '||': 1,
    };
    const CMP = {
      '<': (a, b) => a < b,
      '<=': (a, b) => a <= b,
      '>': (a, b) => a > b,
      '>=': (a, b) => a >= b,
      '==': (a, b) => a === b,
      '!=': (a, b) => a !== b,
    };
    const apply = (op, a, b) => {
      if (op === '&&') return bool(truth(a) && truth(b));
      if (op === '||') return bool(truth(a) || truth(b));
      if (!isInt(a) || !isInt(b)) {
        const x = toNum(a),
          y = toNum(b);
        if (CMP[op]) return bool(CMP[op](x, y));
        if (op === '/' && y === 0) fail();
        const r = op === '*' ? x * y : op === '/' ? x / y : op === '+' ? x + y : op === '-' ? x - y : fail();
        return { f: r };
      }
      if (op === '<<' || op === '>>') {
        if (b.v < 0n || b.v >= BigInt(a.w)) fail(); // przesunięcie o ujemną liczbę albo szerokość typu: UB
        return mk(op === '<<' ? a.v << b.v : a.v >> b.v, a.u, a.w);
      }
      // zwykłe konwersje arytmetyczne: szerszy typ; bez znaku, jeśli typ bez znaku jest co najmniej tak szeroki
      const w = Math.max(a.w, b.w),
        u = (a.w === w && a.u) || (b.w === w && b.u);
      const x = u ? BigInt.asUintN(w, a.v) : a.v,
        y = u ? BigInt.asUintN(w, b.v) : b.v;
      if (CMP[op]) return bool(CMP[op](x, y));
      if ((op === '/' || op === '%') && y === 0n) fail();
      const r =
        op === '*'
          ? x * y
          : op === '/'
            ? x / y
            : op === '%'
              ? x % y
              : op === '+'
                ? x + y
                : op === '-'
                  ? x - y
                  : op === '&'
                    ? x & y
                    : op === '^'
                      ? x ^ y
                      : x | y;
      return mk(r, u, w);
    };
    const expr = (min) => {
      let v = unary();
      for (;;) {
        const t = tok[i];
        if (t === '?' && min === 0) {
          i++;
          const a = expr(0);
          if (tok[i++] !== ':') fail();
          const b = expr(0);
          v = truth(v) ? a : b;
          continue;
        }
        const p = BIN[t];
        if (!p || p <= min) return v;
        i++;
        v = apply(t, v, expr(p));
      }
    };
    const v = expr(0);
    if (i !== tok.length) fail();
    return v;
  }
  /** cValue as a Number (NaN when it cannot be computed). */
  function cEval(text, name, pp) {
    try {
      const x = cValue(text, name, pp, 0);
      const n = x.f === undefined ? Number(x.v) : x.f;
      return Number.isFinite(n) ? n : NaN;
    } catch (e) {
      return NaN;
    }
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
            cq: m.quals.includes('const'), // pole const: przypisanie się nie skompiluje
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
                    flex: !dd.ptr && !dd.fnptr && dd.dims[0] === '', // float data[]; (elastyczna tablica)
                    cptr: !!dd.cptr, // float *const p;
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
        // #ifdef w liście parametrów: makra warunku też muszą trafić do cl_user.h
        const refs = /^\s*#/m.test(proto)
          ? new Set([
              ...refsOf(proto),
              ...(proto.match(/^\s*#.*$/gm) || []).flatMap((l) => [...refsOf(l.replace(/^\s*#\s*\w+/, ''))]),
            ])
          : refsOf(proto);
        items.push({ k: 'proto', text: proto, hText: inl ? full : proto, name: fn.name, fn, refs });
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
        cq: d.quals.includes('const'),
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
    const t = C.stripComments(sig)
      .replace(/\b(inline|__inline__|__inline|CL_NOINLINE|CL_KEEP)\b/g, '')
      .replace(/\bextern\s*"C(\+\+)?"\s*/g, ''); // cl_user.h jest w C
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
      // chr: sam „char” (bez signed/unsigned), czyli typ napisów w C
      return et
        ? { cat: 'num', type: et, ctype: b, ptr: 0, dims: [], chr: b === 'char' }
        : { cat: 'ext', ctype: b, ptr: 0, dims: [] };
    }
    const n = spec.tname;
    if (!n) return { cat: 'num', type: 'i32', ctype: 'int', ptr: 0, dims: [] };
    // własny typedef w kodzie (np. typedef int q31_t;) ma pierwszeństwo przed znanymi nazwami z stdint/CMSIS
    const td = env.typedefs.get(n);
    const et = !td && C.elemType(n);
    if (et) return { cat: 'num', type: et, ctype: n, ptr: 0, dims: [] };
    if (!td && VALUE_ONLY[n]) return { cat: 'num', type: VALUE_ONLY[n], ctype: n, ptr: 0, dims: [], valueOnly: true };
    const mac = !td && env.macros.get(n);
    if (td || (mac && !mac.params && mac.body)) {
      let r, dptr, ddims, dfn, cq;
      if (td) {
        r = baseOf(td.spec, env, depth + 1);
        dptr = td.decl.ptr;
        ddims = td.decl.dims;
        dfn = td.decl.fnptr || td.decl.fn;
        cq = td.spec.cq;
      } else {
        const tp = C.typeOf(mac.body);
        r = baseOf(specOf(tp), env, depth + 1);
        dptr = tp.decl.ptr;
        ddims = tp.decl.dims;
        dfn = tp.decl.fnptr;
        cq = tp.quals.includes('const');
      }
      const plain = !dptr && !ddims.length && !dfn && !r.ptr && !r.dims.length && !r.fnptr;
      return Object.assign({}, r, {
        amb: r.amb || env.amb.has(n),
        ctype: plain ? n : r.ctype,
        own: plain ? !!td : r.own, // nazwa typu z kodu użytkownika (harness deklaruje zmienne właśnie nim)
        cq: !!(r.cq || (plain && cq)),
        // typedef const float *cfp: wskaźnik na dane const (parametr cfp x to wejście)
        pcq: dptr === 1 && !r.ptr && !ddims.length && !r.dims.length && !dfn ? !!(cq || r.cq) : !!(!dptr && r.pcq),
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
      cq: tp.quals.includes('const'),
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
        if (d.ptr || b.ptr || b.fnptr || d.flex) continue; // adres zależy od buildu; data[] jest poza sizeof
        const path = prefix + d.name;
        if (d.bits && (f.spec.cq || b.cq)) return null; // pole bitowe const: maski nie da się zapisać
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
  /**
   * Members of a structure with an enum member (also nested, in an array of structures or a bit-field of enum type),
   * in order, for an output that does not depend on the layout: [{k: 'raw'|'enum'|'bits'|'rec', path, dims, w,
   * items}]. The size of an enum, so also the offsets of the members after it, is chosen by the compiler (GCC
   * arm-none-eabi: -fshort-enums, clang: int). Pointers and flexible array members stay out, as in maskPaths.
   * null without an enum member (the bytes with padding masked are compared then) or when the layout is not known.
   */
  function packPlan(fields, env) {
    const p = packItems(fields, env, 0);
    return p && p.enums ? p.items : null;
  }
  function packItems(fields, env, depth) {
    if (!fields || depth > 3) return null;
    const items = [];
    let enums = false;
    for (const f of fields) {
      const b = baseOf(f.spec, env, 0);
      if (f.anon) {
        // anonimowa unia: bez nazwy nie ma czego skopiować; anonimowa struktura: jej pola jak pola tej
        if (b.cat !== 'rec' || b.ptr || b.uni) return null;
        const p = packItems(b.fields, env, depth + 1);
        if (!p) return null;
        items.push(...p.items);
        enums = enums || p.enums;
        continue;
      }
      for (const d of f.decls) {
        if (d.ptr || b.ptr || b.fnptr || d.flex) continue; // adres zależy od buildu; data[] jest poza sizeof
        const dims = (d.dims || 0) + b.dims.length;
        if (d.bits) {
          // wartość pola bitowego: 4 bajty (8 dla typu 64-bitowego); pole typu enum też zmienia układ
          items.push({ k: 'bits', path: d.name, w: b.cat === 'num' && ESIZE[b.type] === 8 ? 8 : 4 });
          if (b.cat === 'enum') enums = true;
        } else if (b.cat === 'enum') {
          items.push({ k: 'enum', path: d.name, dims });
          enums = true;
        } else if (b.cat === 'rec' && !b.uni) {
          const p = packItems(b.fields, env, depth + 1);
          if (!p) return null;
          items.push({ k: 'rec', path: d.name, dims, items: p.items });
          enums = enums || p.enums;
        } else items.push({ k: 'raw', path: d.name }); // liczby, tablice liczb, unie, typy spoza kodu: bajty
      }
    }
    return { items, enums };
  }
  // pola liczników, indeksów i rozmiarów w strukturze: 0 (pusty bufor, początek), losowa wartość wskazałaby poza tablicę
  const IDX_FIELD =
    /^(i|j|k|n|m|idx|index|pos|position|head|tail|count|cnt|len|length|size|num|wr|rd|top|used|fill|level|offset|ofs|shift|state)$|(idx|index|count|cnt|len|length|size|pos|head|tail|num|offset|shift)$/i;
  /**
   * Members that get typed values (data "pola struktury"): [{path, type, ctype, dims, consts, zero, cq}]. Pointers,
   * bit-fields, unions, arrays of structures and flexible array members stay zero; cq: a const member (filled
   * through memcpy, an assignment would not compile). null when the layout is not known.
   */
  function fieldPlan(fields, env, prefix, depth, cq0) {
    if (!fields || depth > 3) return null;
    const out = [];
    for (const f of fields) {
      const b = baseOf(f.spec, env, 0);
      const cq = !!(cq0 || f.spec.cq || b.cq);
      if (f.anon) {
        if (b.cat === 'rec' && !b.ptr && !b.uni) {
          const p = fieldPlan(b.fields, env, prefix, depth + 1, cq);
          if (p) out.push(...p);
        }
        continue;
      }
      for (const d of f.decls) {
        if (d.ptr || d.bits || d.flex || b.ptr || b.fnptr) continue;
        const path = prefix + d.name;
        const dims = (d.dims || 0) + b.dims.length;
        if (b.cat === 'num' && !(b.valueOnly && dims)) {
          const bool = /^(bool|_Bool)$/.test(String(b.ctype || '').trim());
          const e = {
            path,
            type: b.type,
            ctype: b.ctype,
            dims,
            bool,
            zero:
              !isFloat(b.type) &&
              !bool &&
              (IDX_FIELD.test(d.name) || SIZE_NAMES.test(d.name) || TAP_NAMES.test(d.name)),
          };
          if (cq) e.cq = true;
          out.push(e);
        } else if (b.cat === 'enum') {
          const e = { path, type: 'i32', ctype: b.ctype, dims, consts: (b.consts || []).map((c) => c.name) };
          if (cq) e.cq = true;
          out.push(e);
        } else if (b.cat === 'rec' && !dims && !b.uni) {
          const p = fieldPlan(b.fields, env, path + '.', depth + 1, cq);
          if (p) out.push(...p);
        }
      }
    }
    return out;
  }
  /** The structure has a const member (also in a nested structure): assigning the whole object does not compile. */
  function hasConstField(fields, env, depth) {
    if (!fields || depth > 3) return false;
    return fields.some((f) => {
      const b = baseOf(f.spec, env, 0);
      const inner = () => b.cat === 'rec' && !b.ptr && hasConstField(b.fields, env, depth + 1);
      if (f.anon) return inner();
      return f.decls.some((d) => d.cptr || (!d.ptr && !b.ptr && (f.spec.cq || b.cq || inner())));
    });
  }
  /** Full type of a parameter / return type text after typedef and macro expansion. */
  function resolveType(text, env, isParam) {
    const tp = C.typeOf(text);
    const b = baseOf(specOf(tp), env, 0);
    let ptr = b.ptr + tp.decl.ptr,
      dims = tp.decl.dims.concat(b.dims);
    const fnptr = !!(b.fnptr || tp.decl.fnptr || (isParam && tp.decl.fn));
    // tablica jako parametr = wskaźnik na pierwszy element; wskaźnik na typ tablicowy (const pair_t *p, typedef
    // int pair_t[2]) już jest wskaźnikiem na tablicę
    let outer = '';
    if (isParam && dims.length && (tp.decl.dims.length || !tp.decl.ptr)) {
      ptr += 1;
      outer = dims[0]; // float x[N], y[static 4], vec4 v: tyle elementów funkcja może czytać
      dims = dims.slice(1);
    }
    const isConst = tp.quals.includes('const') || (!!b.pcq && !tp.decl.ptr && !tp.decl.dims.length);
    return Object.assign({}, b, { ptr, dims, fnptr, name: tp.decl.name, isConst, outer });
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
  const WEAK_SINGLE = /^(s|p|h|ps|pS)$/;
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
        if (!n.every((x) => Number.isInteger(x) && x > 0)) {
          // tablica o zmiennej długości (int m[n][n], float a[rows][cols]): wymiar z innych parametrów; guessSpec
          // sprawdza, czy to parametry liczbowe, a resolveSpec liczy wymiar z ich wartości w zestawie 1
          const dims = r.dims.map((d) =>
            String(d)
              .replace(/\b(static|const|volatile|restrict)\b/g, '')
              .trim(),
          );
          if (!dims.every((d) => /^[A-Za-z_]\w*$/.test(d)))
            return fail('tablica wielowymiarowa o wymiarze, którego nie da się policzyć');
          a._vla = dims;
          a._inner = dims.map((d) => `[${d}]`).join(''); // do pokazania typu (int (*)[n]); resolveSpec wpisze liczby
        } else {
          a._inner = n.map((x) => `[${x}]`).join('');
          a._innerN = n.reduce((x, y) => x * y, 1);
        }
      }
      if (r.cat === 'num' && !r.valueOnly) {
        a.type = r.type;
        a.fill = out ? 'zeros' : r.type === 'f32' || r.type === 'f64' ? 'sine' : 'noise';
        a._ctype = r.ctype;
        // const char *s, char *buf: napis, więc ostatni element danych to '\0' (funkcja czyta do terminatora; bez
        // niego czytała poza buforem i wynik zależał od tego, co leży za nim w pamięci danego buildu)
        if (r.chr && !r.dims.length && !out) a._str = true;
        if (r.own) a._own = true; // własny typedef (np. q31_t jako int): bufor tego typu, nie int32_t
        if (r.amb) a._bytes = true; // typ z kilkoma definicjami (#if): rozmiar elementu zna tylko kompilator
      } else if (r.cat === 'void') {
        a.fill = out ? 'zeros' : 'noise';
        a._ctype = 'uint8_t';
      } else if (r.cat === 'enum') {
        a._ctype = r.ctype || 'int';
        a._bytes = true; // rozmiar enuma zależy od kompilatora (GCC: -fshort-enums w arm-none-eabi)
        a._enum = true; // wyjście: elementy typu, który wybrał kompilator (CL_ENUM_T w cl_main.c), nie bajty
        if (r.consts && r.consts.length) {
          a._consts = r.consts.map((c) => c.name);
          if (!out) a.fill = 'enum'; // dane: stałe enuma (a nie dowolne liczby)
        }
      } else {
        a._ctype = r.ctype;
        a._rec = true; // struktura albo typ spoza kodu: bajty, sizeof(typ) × długość
        const mask = r.cat === 'rec' && maskPaths(r.fields, env, '', 0);
        if (mask) a._mask = mask;
        // pole enum: wyjście pole po polu (układ struktury zależy od kompilatora), nie bajty struktury
        const pack = r.cat === 'rec' && !r.uni && packPlan(r.fields, env);
        if (pack) a._pack = pack;
        const plan = r.cat === 'rec' && !r.uni && fieldPlan(r.fields, env, '', 0);
        if (plan && plan.length) {
          a._fields = plan;
          if (!out && plan.some((e) => !e.zero)) a.fill = 'fields'; // pola: wartości w typowych zakresach
        }
      }
      // parametr zapisany jako tablica ze stałym wymiarem (float v[16], a[SIZE], y[static 4]): bufor tej długości, bo
      // funkcja może czytać tyle elementów także przy mniejszym N (odczyt poza buforem dawał różne wyniki buildów)
      const ot = String(r.outer || '')
        .replace(/\b(static|const|volatile|restrict|__restrict|__restrict__)\b/g, '')
        .trim();
      if (ot) {
        const n = evalConst(ot, env.known);
        if (Number.isInteger(n) && n > 0 && n <= MAX_LEN)
          a._declLen = /^[A-Za-z_]\w*$/.test(ot) && ot !== 'N' ? ot : String(n);
        else if (/^[A-Za-z_]\w*$/.test(ot)) a._vlaLen = ot; // float x[n]: długość z parametru (guessSpec sprawdza)
      }
      return a;
    }
    if (r.cat === 'num') return { name, kind: 'val', type: r.type, supported: true, value: 1, _ctype: r.ctype };
    if (r.cat === 'enum') {
      // enum zdefiniowany w liście parametrów (int f(enum { A, B } e)): jego nazwy zna tylko ta funkcja, main() nie
      if (/\benum\b[^{};]*\{/.test(p.text)) {
        const v = ((r.consts || [])[0] || {}).value;
        return { name, kind: 'val', type: 'i32', supported: true, value: Number.isFinite(v) ? v : 0, _ctype: 'int' };
      }
      const first = (r.consts || [])[0];
      const a = {
        name,
        kind: 'val',
        type: wideEnum(r.consts) ? 'i64' : 'i32', // int32_t obcinał stałą 2^32 do 0
        supported: true,
        value: first ? first.name : 0,
        _enum: true,
      };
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

  // słowa w typie wyniku, które nie są typem (makra atrybutów rozwijają się do nich)
  const NOT_TYPE = new Set(
    'static extern inline __inline __inline__ __forceinline _Noreturn noreturn register __STATIC_INLINE __STATIC_FORCEINLINE CL_NOINLINE CL_KEEP'.split(
      ' ',
    ),
  );
  const TYPE_KW = new Set(
    'void char short int long float double signed unsigned _Bool bool _Complex __int128 struct union enum'.split(' '),
  );
  /** A macro that expands to attributes, storage words or nothing: #define RAMFUNC __attribute__((…)), #define API. */
  function attrMacro(name, env, depth) {
    const m = env.macros.get(name);
    if (!m || m.params || depth > 4) return false;
    const T = C.lex(C.stripComments(m.body || ''));
    for (let k = 0; k < T.length; k++) {
      const t = T[k];
      if (t.v === '[' && T[k + 1] && T[k + 1].v === '[') k = C.matchClose(T, k);
      else if (t.t === 'id' && T[k + 1] && T[k + 1].v === '(' && /^(__\w+|_Alignas|alignas)$/.test(t.v))
        k = C.matchClose(T, k + 1);
      else if (!(t.t === 'id' && (NOT_TYPE.has(t.v) || attrMacro(t.v, env, depth + 1)))) return false;
    }
    return true;
  }
  /**
   * Return type of a definition without what is not a type: macros of attributes (RAMFUNC, API, FAST_CODE) and,
   * when a name the code does not define stands right before a type (MY_SECTION float), that name.
   */
  function retTypeText(ret, env) {
    const T = C.lex(C.stripComments(String(ret || '')));
    const typeName = (v) =>
      TYPE_KW.has(v) || env.typedefs.has(v) || !!C.elemType(v) || !!VALUE_ONLY[v] || env.macros.has(v);
    const out = [];
    T.forEach((t, k) => {
      if (t.t === 'id' && !TYPE_KW.has(t.v) && attrMacro(t.v, env, 0)) return;
      const nx = T[k + 1];
      if (
        t.t === 'id' &&
        !typeName(t.v) &&
        !C.QUAL.has(t.v) &&
        nx &&
        nx.t === 'id' &&
        !C.QUAL.has(nx.v) &&
        !NOT_TYPE.has(nx.v) &&
        nx.v !== 'volatile'
      )
        return; // nieznane makro z nagłówka spoza kodu przed typem
      out.push(t.v);
    });
    return (
      out
        .join(' ')
        .replace(/\s*\*\s*/g, '*')
        .trim() || 'int'
    );
  }
  /** Parameters that are compiled: #if/#ifdef inside the parameter list evaluated with the variant's macros. */
  function activeParams(params, env) {
    if (!params.some((p) => p.pp)) return params;
    const items = [],
      at = [];
    for (const p of params) {
      for (const d of p.pp || []) {
        const dir = C.ppInfo(d).dir;
        const k = /^(if|ifdef|ifndef)$/.test(dir)
          ? 'if'
          : /^elif/.test(dir)
            ? 'elif'
            : dir === 'else'
              ? 'else'
              : dir === 'endif'
                ? 'endif'
                : null;
        if (k) items.push({ k, text: d });
      }
      at.push(items.length);
      items.push({ k: 'p' });
    }
    const act = activeItems(items, env);
    return params.filter((p, i) => act[at[i]] !== false);
  }

  function guessSpec(func, ctx) {
    const env = envOf(ctx);
    const args = activeParams(func.params, env)
      .filter((p) => p.text.trim() !== '...')
      .map((p) => argFor(p, env));
    // wymiar tablicy o zmiennej długości musi być parametrem liczby całkowitej tej funkcji (int f(int n, int m[n][n]))
    const intVal = (d) =>
      args.some((b) => b.kind === 'val' && b.supported && b.name === d && !b._enum && !/^f/.test(b.type));
    args.forEach((a, i) => {
      if (a._vlaLen && intVal(a._vlaLen)) a._declLen = a._vlaLen;
      delete a._vlaLen;
      if (!a._vla) return;
      if (!a._vla.every(intVal)) {
        const why = 'tablica wielowymiarowa o wymiarze, którego nie da się policzyć';
        args[i] = { name: a.name, kind: 'buf', type: 'u8', supported: false, len: 'N', fill: 'zeros', dir: 'in' };
        Object.assign(args[i], { value: 0, csv: '', _why: why, _ctype: a._ctype });
      }
    });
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
      if (a.kind === 'buf' && a._declLen) a.len = a._declLen;
      else if (a.kind === 'buf') {
        if (a._rec) {
          // struktura: zwykle jeden obiekt (stan, konfiguracja); tablica tylko obok parametru rozmiaru
          // jednoliterowe s, p, h obok samego rozmiaru (shapes(shape_t *s, int n)) to raczej tablica n struktur: bufor
          // jednej struktury dałby zapis poza nim, a większy bufor niczego nie psuje
          const single = SINGLE_NAMES.test(a.name) && (numBuf || !WEAK_SINGLE.test(a.name));
          if (!nArg || single || (numBuf && !ARRAY_NAMES.test(a.name))) a.len = '1';
        } else if (tapArg && nArg && a.dir === 'in' && /^(x|in|src|input|pSrc)/i.test(a.name))
          a.len = nArg.name + ' + ' + tapArg.name + ' - 1';
        else if (tapArg && /^(h|c|coef|coeffs|pCoeffs|wsp)/i.test(a.name)) {
          a.len = tapArg.name;
          a.fill = 'noise';
        }
      }
    const retT = retTypeText(func.ret, env);
    const retC = retT.replace(/\b(const|static|inline)\b/g, '').trim();
    const r = resolveType(retT, env, false);
    let ret = null,
      kind = 'void';
    if (r.fnptr) kind = 'fnptr';
    else if (r.ptr > 0) kind = 'ptr';
    else if (r.cat === 'num') {
      ret = r.type;
      kind = 'num';
    } else if (r.cat === 'enum') {
      ret = wideEnum(r.consts) ? 'i64' : 'i32';
      kind = 'num';
    } else if (r.cat !== 'void') kind = 'rec';
    const spec = { func: func.name, args, ret, retC, _retKind: kind };
    // enum z 8 bajtami: wynik jako jedna liczba i64 (CL_T_I64), nie 8 bajtów
    if (r.cat === 'enum' && ret === 'i64') spec._retWide = true;
    if (func.sigText) spec._proto = protoText(func.sigText);
    if (kind === 'rec') {
      spec._retCt = r.ctype.trim();
      const mask = r.cat === 'rec' && maskPaths(r.fields, env, '', 0);
      if (mask) spec._retMask = mask;
      const pack = r.cat === 'rec' && !r.uni && packPlan(r.fields, env);
      if (pack) spec._retPack = pack;
      // struktura z polem const: wynik kopiowany przez memcpy (przypisanie by się nie skompilowało)
      if (r.cat === 'rec' && hasConstField(r.fields, env, 0)) spec._retConst = true;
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
    // ustawienia parametrów, których ta sygnatura nie ma (inny wariant, chwilowa zmiana): odłożone, nie skasowane
    const stash = Object.assign({}, call.stash);
    const used = new Set();
    const args = g.args.map((ga, i) => {
      let old = oldArgs.find((o) => o.name && o.name === ga.name);
      if (!old && oldArgs.length === g.args.length && oldArgs[i] && !newNames.has(oldArgs[i].name)) old = oldArgs[i];
      if (!old && stash[ga.name] && stash[ga.name].kind === ga.kind) old = stash[ga.name];
      if (old) used.add(old);
      delete stash[ga.name];
      if (!old || old.kind !== ga.kind) return ga;
      const a = {};
      for (const [k, v] of Object.entries(old)) if (k.charAt(0) !== '_') a[k] = v;
      a.name = ga.name;
      // typ zawsze z kodu (nie ma wyboru typu w panelu); wartości spoza nowego typu pokazuje checkSpec
      a.type = ga.type;
      a.supported = ga.supported;
      // bufor const nie może być wyjściem (np. dopisane const w kodzie): wejście z danymi, inaczej funkcja dostaje
      // zera, a bufor znika z panelu (wejścia pomijają wyjścia, wyjścia pomijają const)
      if (a.kind === 'buf' && ga._const && a.dir !== 'in') {
        a.dir = 'in';
        if (a.fill === 'zeros') a.fill = ga.fill;
        delete a.watch;
      }
      for (const [k, v] of Object.entries(ga)) if (k.charAt(0) === '_') a[k] = v;
      return a;
    });
    for (const o of oldArgs)
      if (!used.has(o) && o.name && !newNames.has(o.name)) {
        const keep = {};
        for (const [k, v] of Object.entries(o)) if (k.charAt(0) !== '_' || k === '_const') keep[k] = v;
        stash[o.name] = keep;
      }
    const out = {};
    for (const [k, v] of Object.entries(call)) if (k.charAt(0) !== '_' && k !== 'stash') out[k] = v;
    const sk = Object.keys(stash).slice(-16);
    if (sk.length) out.stash = Object.fromEntries(sk.map((k) => [k, stash[k]]));
    out.args = args;
    if (out.ret !== g.ret) out.ret = g.ret;
    if ('retC' in out ? g.retC !== out.retC : g._retKind !== 'void') out.retC = g.retC;
    out._retKind = g._retKind;
    if (g._proto) out._proto = g._proto;
    if (g._retCt) out._retCt = g._retCt;
    if (g._retMask) out._retMask = g._retMask;
    if (g._retPack) out._retPack = g._retPack;
    if (g._retConst) out._retConst = g._retConst;
    if (g._retWide) out._retWide = true;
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
    const defined = new Set(funcList(files).map((f) => f.name));
    let testFns = null;
    const calls = sp.calls.map((c) => {
      const s0 = syncCall(c, env);
      const s = s0 === c ? JSON.parse(JSON.stringify(c)) : s0;
      if (files && files.length && !defined.has(s.func)) s._missing = true;
      vlaDims(s, sp.N, constsOf(env));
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
  /** Value v outside the data range of argument a: for 64-bit types the limit is what JS numbers hold exactly (the
   *  data are generated as numbers), not the range of the C type, and the message says so. */
  const outOfType = (v, a, tlo, thi) =>
    BIG_RANGE[a.type]
      ? `${v} jest poza zakresem danych, które generator zapisuje dokładnie dla ${a._ctype || CTYPE[a.type]} (${fmtR(tlo)}…${fmtR(thi)}, czyli ±(2^53 − 1)).`
      : `${v} nie mieści się w typie ${a._ctype || CTYPE[a.type]} (${fmtR(tlo)}…${fmtR(thi)}).`;
  /** Names of the files the harness generates for every build (a user file with such a name would be replaced). */
  const RESERVED_RE = /^(testy\.c|cl_main\.c|cl_user\.h|cl_harness\.[ch]|cl_startup\.c|cl_link\.ld)$/i;
  /** Functions to measure, from the code as it is now (no compiling): not static, not main. [{name, file, fn}] */
  /** "static" behind a macro (#define INLINE static inline): main() cannot call such a function either. */
  function staticByMacro(fn, env) {
    const head = String(fn.sigText || '');
    const words = head.slice(0, Math.max(0, head.search(new RegExp(`\\b${fn.name}\\s*\\(`)))).match(/[A-Za-z_]\w*/g);
    const isStat = (w, depth) => {
      if (w === '__STATIC_INLINE' || w === '__STATIC_FORCEINLINE') return true; // CMSIS
      const m = env.macros.get(w);
      if (!m || m.params || depth > 4) return false;
      const ws = String(m.body || '').match(/[A-Za-z_]\w*/g) || [];
      return ws.includes('static') || ws.some((x) => x !== w && isStat(x, depth + 1));
    };
    return (words || []).some((w) => isStat(w, 0));
  }
  /** A function of a C++ file that C code can call once it gets extern "C" (no template, method, reference or
   *  default argument). */
  function cCallable(fn) {
    // constexpr i consteval to funkcje inline (C++ [dcl.constexpr]): bez wywołania w C++ nie ma ich w programie,
    // a prototyp z „constexpr” nie kompiluje się w cl_main.c
    if (/\btemplate\b|::|\boperator\b|\bconstexpr\b|\bconsteval\b/.test(fn.sigText || '')) return false;
    return !(fn.params || []).some((p) => /&|=/.test(String(p.text || '').replace(/\[[^\]]*\]/g, '')));
  }
  function funcList(files) {
    const out = [],
      seen = new Set();
    const env = typeEnv(files || []);
    const srcs = (files || []).filter((f) => SRC_RE.test(f.name));
    // nagłówek kompiluje się tylko jako część pliku .c: funkcja z nagłówka dołączonego dokładnie raz
    const incOnce = (h) =>
      srcs.filter((s) =>
        new RegExp(`#\\s*include\\s*["<](?:[^">]*/)?${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[">]`).test(s.code),
      ).length === 1;
    for (const f of files || []) {
      const src = SRC_RE.test(f.name);
      if (!src && !(HDR_RE.test(f.name) && incOnce(base(f.name)))) continue;
      const sc = scanOf(String(f.code || ''));
      const cpp = CPP_RE.test(f.name);
      const count = new Map();
      if (cpp) for (const fn of sc.funcs) count.set(fn.name, (count.get(fn.name) || 0) + 1);
      for (const fn of (sc && sc.funcs) || [])
        if (!fn.isStatic && !staticByMacro(fn, env) && fn.name !== 'main' && !seen.has(fn.name)) {
          // tylko w gałęzi #if, która się nie kompiluje (#if 0, brak makra): nie ma czego mierzyć
          if (src && !env.funcs.has(fn.name)) continue;
          // C++: main() w C nie zawoła przeciążenia, szablonu, metody ani funkcji z referencją lub argumentem domyślnym
          if (cpp && !fn.externC && (count.get(fn.name) > 1 || !cCallable(fn))) continue;
          seen.add(fn.name);
          out.push({ name: fn.name, file: f.name, fn });
        }
    }
    return out;
  }
  /** Calls of `from` in C code renamed to `to`: an identifier followed by "(", outside comments, strings and
   *  preprocessor lines. Returns {code, n} (n: calls changed). */
  function renameCalls(code, from, to) {
    const src = String(code || '');
    const T = C.lex(src);
    let out = '',
      last = 0,
      n = 0;
    T.forEach((t, i) => {
      if (t.t !== 'id' || t.v !== from || !T[i + 1] || T[i + 1].v !== '(') return;
      out += src.slice(last, t.s) + to;
      last = t.e;
      n++;
    });
    return { code: out + src.slice(last), n };
  }
  // signature of a call as the settings see it: buffers by element type, scalars by integer/float (the user may pick
  // another integer type for a scalar), and the return type
  const sigOf = (c) =>
    [
      c.ret,
      ...(c.args || []).map((a) => (a.kind === 'buf' ? 'b:' + a.type : 'v:' + (isFloat(a.type) ? 'f' : 'i'))),
    ].join(',');
  /**
   * The measured function renamed in the code. Its name is defined in no variant any more, and `to` takes its place:
   * the function chosen in the list, or (to = null) the only other function with the same signature in every variant,
   * not the reference function. Returns {from, to, call, tests, n}: the call with the new name and its settings kept,
   * testy.c with its n calls renamed. null when this is not a plain rename: the old name still exists, the signature
   * differs, several functions fit, or testy.c already uses the new name for something else.
   */
  function renameCall(spec, variants, tests, to) {
    const call = spec && spec.calls && spec.calls[0];
    if (!call || !call.func || call.func === to || !(variants || []).length) return null;
    const from = call.func;
    const lists = variants.map((v) => funcList(v.files));
    if (lists.some((l) => l.some((f) => f.name === from))) return null;
    const fits = (name) => {
      const i = lists.findIndex((l) => l.some((f) => f.name === name));
      if (i < 0 || name === call.ref) return false;
      return sigOf(guessSpec(lists[i].find((f) => f.name === name).fn, variants[i].files)) === sigOf(call);
    };
    if (to == null) {
      const cand = lists[0]
        .map((f) => f.name)
        .filter((nm) => lists.every((l) => l.some((f) => f.name === nm)) && fits(nm));
      if (cand.length !== 1) return null;
      to = cand[0];
    } else if (!fits(to)) return null;
    let t = String(tests || ''),
      n = 0;
    if (t.trim()) {
      const T = C.lex(t);
      if (T.some((k, i) => k.t === 'id' && k.v === to && !(T[i + 1] && T[i + 1].v === '('))) return null;
      if (!scanOf(t).funcs.some((f) => f.name === from)) ({ code: t, n } = renameIdent(t, from, to));
    }
    const out = JSON.parse(JSON.stringify(call));
    out.func = to;
    return { from, to, call: out, tests: t, n };
  }

  // ------------------------------------------------------------------ zmiany nazw funkcji między wariantami
  const sp1 = (s) =>
    String(s || '')
      .replace(/\s+/g, ' ')
      .trim();
  const fnSigText = (fn) =>
    `${sp1(fn.ret)}(${(fn.params || []).map((p) => sp1(p.base) + '*'.repeat(p.ptr || 0)).join(',')})`;
  /**
   * Functions the code defines (not main): name → {sig, file, pos, vis}. vis: other files see it (testy.c, the
   * harness): not static, or in a header. sig: return and parameter types, without names and qualifiers.
   */
  function fnIndex(files) {
    const m = new Map();
    for (const f of files || []) {
      const hdr = HDR_RE.test(f.name);
      if (!hdr && !SRC_RE.test(f.name)) continue;
      for (const fn of scanOf(String(f.code || '')).funcs)
        if (fn.name !== 'main' && !m.has(fn.name))
          m.set(fn.name, { sig: fnSigText(fn), file: f.name, pos: fn.s, vis: hdr || !fn.isStatic });
    }
    return m;
  }
  const LOST_MS = 120000;
  /**
   * Follows the functions of one variant from one look at its code to the next, to tell a renamed function from a
   * new one. prev: the last result (null: first look). Entries: orig (the name before the renames not yet taken over
   * by the rest of the project), cur (the name now; null while the function is missing), last (the name it had
   * before it went missing), sig, file, pos, lost (when it went missing).
   * A rename: the old name disappears and a new name with the same signature appears in the same file, at the same
   * time (several: paired in file order) or within two minutes (a name deleted and typed anew). The same name back
   * (cut and paste, undo) is the same function.
   */
  function trackFuncs(prev, files, now) {
    now = now == null ? Date.now() : now;
    const idx = fnIndex(files);
    if (!prev || !prev.ids)
      return {
        ids: [...idx].map(([n, x]) => ({ orig: n, cur: n, last: n, sig: x.sig, file: x.file, pos: x.pos, lost: 0 })),
      };
    const fileNames = new Set((files || []).map((f) => f.name));
    const ids = prev.ids
      .filter((x) => x.cur || (fileNames.has(x.file) && now - x.lost < LOST_MS))
      .map((x) => Object.assign({}, x));
    const seen = new Set();
    let gone = [];
    for (const x of ids) {
      if (!x.cur) continue;
      const y = idx.get(x.cur);
      if (y && !seen.has(x.cur)) {
        seen.add(x.cur);
        Object.assign(x, { sig: y.sig, file: y.file, pos: y.pos, last: x.cur });
      } else gone.push(x);
    }
    let added = [...idx].filter(([n]) => !seen.has(n)).map(([n, y]) => Object.assign({ name: n }, y));
    const take = (x, a) => {
      Object.assign(x, { cur: a.name, last: a.name, sig: a.sig, file: a.file, pos: a.pos, lost: 0 });
      added = added.filter((b) => b !== a);
      gone = gone.filter((g) => g !== x);
    };
    // the same name back
    for (const a of added.slice()) {
      const x = ids.find((i) => !i.cur && i.last === a.name);
      if (x) take(x, a);
    }
    // renamed in one edit: paired by file and signature, in file order
    const key = (x) => x.file + '\0' + x.sig;
    for (const k of new Set(gone.map(key))) {
      const g = gone.filter((x) => key(x) === k).sort((p, q) => p.pos - q.pos);
      const a = added.filter((x) => key(x) === k).sort((p, q) => p.pos - q.pos);
      if (g.length && g.length === a.length) g.forEach((x, i) => take(x, a[i]));
    }
    for (const x of gone) Object.assign(x, { cur: null, lost: now });
    // a name typed anew after it was deleted: one missing function and one new one with its signature, same file
    for (const a of added.slice()) {
      const l = ids.filter((x) => !x.cur && key(x) === key(a));
      if (l.length === 1 && added.filter((b) => key(b) === key(a)).length === 1) take(l[0], a);
    }
    for (const a of added)
      ids.push({ orig: a.name, cur: a.name, last: a.name, sig: a.sig, file: a.file, pos: a.pos, lost: 0 });
    return { ids };
  }
  /**
   * Renames over the variants, from their trackers (trackFuncs). done: [{from, to}]: the old name is defined in no
   * variant any more and each variant that renamed it uses the same new name. partial: [{from, to, done: [ids],
   * left: [ids that still define the old name], clash: [ids of left that already define the new name]}].
   * split: [{from, to: {id: name}}]: the variants gave it different names.
   */
  function renameState(variants, trackers) {
    const vs = variants || [];
    const idx = vs.map((v) => fnIndex(v.files));
    const by = new Map();
    vs.forEach((v, i) => {
      const t = trackers && trackers[i];
      for (const x of (t && t.ids) || [])
        if (x.cur && x.cur !== x.orig) {
          if (!by.has(x.orig)) by.set(x.orig, new Map());
          by.get(x.orig).set(v.id, x.cur);
        }
    });
    const out = { done: [], partial: [], split: [] };
    for (const [from, m] of by) {
      const tos = [...new Set(m.values())];
      const left = vs.filter((v, i) => idx[i].has(from)).map((v) => v.id);
      if (tos.length > 1) out.split.push({ from, to: Object.fromEntries(m) });
      else if (!left.length) out.done.push({ from, to: tos[0] });
      else
        out.partial.push({
          from,
          to: tos[0],
          done: [...m.keys()],
          left,
          clash: left.filter((id) => idx[vs.findIndex((v) => v.id === id)].has(tos[0])),
        });
    }
    return out;
  }
  /** A rename taken over by the whole project: its old name stops being the reference in every tracker. */
  function acceptRename(trackers, from) {
    for (const t of trackers || []) for (const x of (t && t.ids) || []) if (x.orig === from) x.orig = x.cur || x.last;
  }
  // a word before a name that makes it a declaration of a variable (not a use of the function)
  const NOT_DECL = new Set(['return', 'case', 'goto', 'sizeof', 'else', 'do', 'defined']);
  const declBefore = (T, i) => {
    const p = T[i - 1];
    if (!p) return false;
    if (p.t === 'id') return !NOT_DECL.has(p.v);
    return p.v === '*' && T[i - 2] && T[i - 2].t === 'id' && !NOT_DECL.has(T[i - 2].v);
  };
  /**
   * The function `from` renamed to `to` in C code: every use of the name (definition, prototypes, calls, pointers to
   * it, #define lines), not struct members or comments and strings. Where the code also declares a variable named
   * `from`, only calls are renamed. clash: the code already uses `to` for something that is not a function call.
   * Returns {code, n, clash}.
   */
  function renameIdent(code, from, to) {
    const src = String(code || '');
    const T = C.lex(src);
    const member = (i) => T[i - 1] && T[i - 1].t === 'op' && (T[i - 1].v === '.' || T[i - 1].v === '->');
    const call = (i) => T[i + 1] && T[i + 1].v === '(';
    let shadow = false,
      clash = false;
    T.forEach((t, i) => {
      if (t.t !== 'id' || member(i)) return;
      if (t.v === from && !call(i) && declBefore(T, i)) shadow = true;
      if (t.v === to && !call(i)) clash = true;
    });
    const re = new RegExp(`\\b${from}\\b`, 'g');
    let out = '',
      last = 0,
      n = 0;
    T.forEach((t, i) => {
      let v = null;
      if (t.t === 'pp' && /^#\s*define\b/.test(t.v) && re.test(t.v)) {
        re.lastIndex = 0;
        v = t.v.replace(re, () => (n++, to));
      } else if (t.t === 'id' && t.v === from && !member(i) && (call(i) || !shadow)) {
        v = to;
        n++;
      }
      re.lastIndex = 0;
      if (v == null) return;
      out += src.slice(last, t.s) + v;
      last = t.e;
    });
    return { code: out + src.slice(last), n, clash };
  }
  const C_WORDS = new Set(
    'if for while switch return sizeof do else case goto break continue default typedef defined _Alignof _Generic __attribute__ __asm__ asm __builtin_expect TEST void char short int long float double signed unsigned _Bool bool const volatile static extern inline register restrict struct union enum auto'.split(
      ' ',
    ),
  );
  /**
   * Names in C code that may be functions of other files: called, or used bare (a pointer to a function) where the
   * code declares no variable with that name; not members, keywords or what the code defines itself.
   */
  function usedNames(code) {
    const src = String(code || '');
    const T = C.lex(src);
    const own = new Set(scanOf(src).funcs.map((f) => f.name));
    for (const t of T) {
      const m = t.t === 'pp' && t.v.match(/^#\s*define\s+([A-Za-z_]\w*)/);
      if (m) own.add(m[1]);
    }
    // nazwa wywoływana albo użyta bez wywołania (wskaźnik na funkcję), jeśli kod nie deklaruje takiej zmiennej
    const called = new Set(),
      bare = new Set(),
      decl = new Set();
    T.forEach((t, i) => {
      if (t.t !== 'id' || C_WORDS.has(t.v) || own.has(t.v)) return;
      const p = T[i - 1];
      if (p && p.t === 'op' && (p.v === '.' || p.v === '->')) return;
      if (T[i + 1] && T[i + 1].v === '(') called.add(t.v);
      else if (declBefore(T, i)) decl.add(t.v);
      else bare.add(t.v);
    });
    for (const x of bare) if (!decl.has(x)) called.add(x);
    return called;
  }
  /**
   * The same function under another name in the other variants: `name` is defined in some variants only, and one
   * name with the same signature is defined in each of the others and in none of these. → {to, left: [ids with
   * `name`], done: [ids with the other name]} or null.
   */
  function counterpart(variants, name, idx) {
    const vs = variants || [];
    idx = idx || vs.map((v) => fnIndex(v.files));
    const P = vs.filter((v, i) => idx[i].has(name));
    const Q = vs.filter((v, i) => !idx[i].has(name));
    if (!P.length || !Q.length) return null;
    const sig = idx[vs.indexOf(P[0])].get(name).sig;
    if (P.some((v) => idx[vs.indexOf(v)].get(name).sig !== sig)) return null;
    const qi = vs.indexOf(Q[0]);
    const cand = [...idx[qi]]
      .filter(([n, x]) => n !== name && x.sig === sig && x.vis)
      .map(([n]) => n)
      .filter(
        (n) =>
          Q.every((v) => (idx[vs.indexOf(v)].get(n) || {}).sig === sig) && P.every((v) => !idx[vs.indexOf(v)].has(n)),
      );
    return cand.length === 1 ? { to: cand[0], left: P.map((v) => v.id), done: Q.map((v) => v.id) } : null;
  }
  const idList = (ids) => (ids.length > 1 ? 'wariantach ' : 'wariancie ') + ids.join(', ');
  // funkcje biblioteki C (math.h z wersjami f i l, string.h, stdlib.h, stdio.h, ctype.h…), które testy.c może wołać
  // bez definicji w wariantach
  const MATH_FN =
    'sin cos tan asin acos atan atan2 sinh cosh tanh asinh acosh atanh exp exp2 expm1 log log10 log2 log1p logb ilogb pow sqrt cbrt hypot fabs floor ceil round lround llround trunc rint lrint llrint nearbyint fmod remainder remquo fmin fmax fdim fma ldexp frexp modf scalbn scalbln copysign nan nextafter nexttoward erf erfc tgamma lgamma';
  const LIBC = new Set([
    ...MATH_FN.split(' ').flatMap((n) => [n, n + 'f', n + 'l']),
    ...'isnan isinf isfinite isnormal signbit fpclassify isgreater isless memcpy memmove memset memcmp memchr strlen strnlen strcpy strncpy strcat strncat strcmp strncmp strchr strrchr strstr strtok strspn strcspn strpbrk strerror strdup abs labs llabs div ldiv lldiv malloc calloc realloc free aligned_alloc atoi atol atoll atof strtol strtoul strtoll strtoull strtod strtof strtold qsort bsearch rand srand exit abort atexit getenv printf sprintf snprintf vsnprintf vsprintf puts putchar fprintf fputs isdigit isalpha isalnum isspace isupper islower isxdigit isprint ispunct iscntrl isgraph toupper tolower assert offsetof va_start va_end va_arg va_copy setjmp longjmp static_assert _Static_assert sizeof alignof'.split(
      ' ',
    ),
  ]);
  /** Name testy.c can use without a definition in the variants: C library, cl_harness.h, CMSIS, compiler builtins. */
  const libName = (x) => LIBC.has(x) || /^(cl_|CL_|SIM_|TEST|EXPECT_|ASSERT|arm_|__|_[A-Z])/.test(x);
  /** Number of arguments at each call of `name` in code (not obj.name(…) or p->name(…)). */
  function callArgs(code, name) {
    const T = C.lex(String(code || ''));
    const out = [];
    T.forEach((t, i) => {
      if (t.t !== 'id' || t.v !== name || !T[i + 1] || T[i + 1].v !== '(') return;
      const p = T[i - 1];
      if (p && p.t === 'op' && (p.v === '.' || p.v === '->')) return;
      const close = C.matchClose(T, i + 1);
      let n = close > i + 2 ? 1 : 0;
      for (let k = i + 2, d = 0; k < close; k++) {
        const v = T[k].t === 'op' ? T[k].v : '';
        if (v === '(' || v === '[' || v === '{') d++;
        else if (v === ')' || v === ']' || v === '}') d--;
        else if (v === ',' && d === 0) n++;
      }
      // prototyp „f(void)”
      if (n === 1 && close === i + 3 && T[i + 2].v === 'void') n = 0;
      out.push(n);
    });
    return out;
  }
  /**
   * Problems between files that stop builds from compiling, found before compiling: testy.c, the hand-written
   * harness or the measurement uses a function that some variants do not define (usually one renamed in some
   * variants only), a variant still uses an old name. opts: {manualMain, renamed: Map old → new name (renames of
   * this session), partial: renameState().partial}.
   * Returns [{ci: 0, ai: null, field: 'func', level: 'err' | 'warn', msg, hint, variants: [ids that will not
   * compile], all: every variant, xfix: {key: 'rename' (from → to in variants vids, then everywhere) | 'tests'
   * (from → to in testy.c) | 'func' (measure `to`), from, to, vids, label}}].
   */
  function crossCheck(spec, variants, testsCode, opts) {
    opts = opts || {};
    const vs = variants || [];
    const out = [];
    if (!vs.length) return out;
    const idx = vs.map((v) => fnIndex(v.files));
    const renamed = opts.renamed || new Map();
    const partial = opts.partial || [];
    const ids = (pred) => vs.filter((v, i) => pred(v, i)).map((v) => v.id);
    const mentions = new Map();
    const mentionsOf = (i) => {
      if (!mentions.has(i)) {
        const s = new Set();
        for (const f of vs[i].files || []) for (const t of C.lex(String(f.code || ''))) if (t.t === 'id') s.add(t.v);
        mentions.set(i, s);
      }
      return mentions.get(i);
    };
    const tests = String(testsCode || '');
    const measured = new Set(((spec && spec.calls) || []).map((c) => c.func));
    const testsUse = usedNames(tests);
    // ta sama funkcja pod dwiema nazwami (a w części wariantów, b w pozostałych): poprawka zmienia a → b w wariantach
    // z a. Kierunek: zmiana nazwy widziana w tej sesji; bez niej nazwa mierzona, potem ta z testy.c.
    const fixFor = (x) => {
      let a, b, left;
      const p = partial.find((r) => r.from === x || r.to === x);
      if (p) [a, b, left] = [p.from, p.to, p.left];
      else {
        const c = counterpart(vs, x, idx);
        if (!c) return null;
        const y = c.to;
        const keepX = measured.has(x) || (!measured.has(y) && testsUse.has(x) && !testsUse.has(y));
        [a, b, left] = keepX ? [y, x, c.done] : [x, y, c.left];
      }
      const other = x === a ? b : a;
      const clash = left.filter((id) => idx[vs.findIndex((v) => v.id === id)].has(b));
      if (clash.length) return { other, hint: `W ${idList(clash)} jest już funkcja ${b}.` };
      return {
        other,
        xfix: { key: 'rename', from: a, to: b, vids: left, label: `Zmień ${a} → ${b} w ${idList(left)}` },
      };
    };
    // kod wariantów bez komentarzy: nazwa, która w nim jest (makro, zmienna, typ), nie jest brakującą funkcją
    let plain = null;
    const nParams = (y) => {
      const at = idx[0].get(y);
      const f = at && (vs[0].files || []).find((g) => g.name === at.file);
      const fn = f && scanOf(String(f.code || '')).funcs.find((g) => g.name === y);
      return fn ? fn.params.length : -1;
    };
    /** testy.c calls x, which no variant, file of the build or library defines: the link fails. With the measured
     *  function unused by testy.c and taking as many arguments, x is its old name (fix: x → it in testy.c). */
    const staleCall = (x) => {
      const ac = callArgs(tests, x);
      if (!ac.length || libName(x)) return null;
      if (!plain) plain = vs.map((v) => (v.files || []).map((f) => C.stripComments(String(f.code || ''))).join('\n'));
      const re = new RegExp('\\b' + x + '\\b');
      if (plain.some((s) => re.test(s))) return null;
      const cand = [...measured].filter(
        (y) =>
          y !== x &&
          isCIdent(y) &&
          idx.every((m) => (m.get(y) || {}).vis) &&
          !testsUse.has(y) &&
          ac.every((n) => n === nParams(y)),
      );
      const y = cand.length === 1 ? cand[0] : null;
      const r = y ? renameIdent(tests, x, y) : null;
      const many = vs.length > 1;
      return {
        ci: 0,
        ai: null,
        field: 'func',
        level: y ? 'err' : 'warn',
        msg: y
          ? `testy.c woła ${x}, a takiej funkcji nie ma w ${many ? 'żadnym wariancie' : 'kodzie'}. Mierzona funkcja ${y} przyjmuje tyle samo argumentów, a testy.c jej nie używa: to pewnie dawna nazwa ${y}. ${many ? 'Żaden wariant się nie skompiluje' : 'Build się nie skompiluje'}.`
          : `testy.c woła ${x}, a takiej funkcji nie ma w ${many ? 'żadnym wariancie' : 'kodzie'}, w cl_harness.h ani wśród znanych funkcji biblioteki C: linker zgłosi brak ${x}.`,
        hint:
          r && r.clash
            ? `W testy.c nazwa ${y} jest też użyta inaczej (zmienna?): zmień ją najpierw.`
            : y
              ? ''
              : `Dopisz ${x} albo popraw nazwę w testy.c.`,
        variants: vs.map((v) => v.id),
        all: true,
        xfix: y && !(r && r.clash) ? { key: 'tests', from: x, to: y, label: `Zmień ${x} na ${y} w testy.c` } : null,
      };
    };
    const users = [['testy.c', tests]];
    if (opts.manualMain) users.push(['harness', String(opts.manualMain)]);
    for (const [who, code] of users) {
      if (!code.trim()) continue;
      for (const x of usedNames(code)) {
        const has = vs.map((v, i) => !!(idx[i].get(x) || {}).vis);
        if (has.every(Boolean)) continue;
        if (!has.some(Boolean)) {
          const y = renamed.get(x);
          if (!y || !idx.every((m) => m.has(y))) {
            // zmiana nazwy sprzed wczytania projektu (tej sesja nie widziała): testy.c woła funkcję, której nie ma nigdzie
            const s = who === 'testy.c' ? staleCall(x) : null;
            if (s) out.push(s);
            continue;
          }
          const r = who === 'testy.c' ? renameIdent(code, x, y) : null;
          out.push({
            ci: 0,
            ai: null,
            field: 'func',
            level: 'err',
            msg: `${who} używa ${x}, a ta funkcja nazywa się teraz ${y}: żaden wariant się nie skompiluje.`,
            hint: r && r.clash ? `W testy.c nazwa ${y} jest też użyta inaczej (zmienna?): zmień ją najpierw.` : '',
            variants: vs.map((v) => v.id),
            all: true,
            xfix:
              who === 'testy.c' && !(r && r.clash)
                ? { key: 'tests', from: x, to: y, label: `Zmień ${x} na ${y} w testy.c` }
                : null,
          });
          continue;
        }
        // brak w części wariantów: tam build się nie uda, chyba że wariant bierze tę nazwę skądinąd (biblioteka)
        const bad = ids((v, i) => !has[i] && !mentionsOf(i).has(x));
        if (!bad.length) continue;
        const f = fixFor(x);
        out.push({
          ci: 0,
          ai: null,
          field: 'func',
          level: 'err',
          msg: `${who} używa ${x}, a w ${idList(bad)} tej funkcji nie ma${f ? ` (jest ${f.other})` : ''}: ${bad.length > 1 ? 'te warianty się nie skompilują' : 'ten wariant się nie skompiluje'}.`,
          hint: f ? f.hint || '' : `Dopisz ${x} w ${idList(bad)} albo usuń to użycie z ${who}.`,
          variants: bad,
          all: bad.length === vs.length,
          xfix: f ? f.xfix || null : null,
        });
      }
    }
    // mierzona funkcja (i referencyjna) w części wariantów: tam nic nie zostanie zmierzone albo porównane
    for (const call of (spec && spec.calls) || []) {
      for (const [x, what] of [
        [call.func, 'measure'],
        [String(call.ref || '').trim(), 'ref'],
      ]) {
        if (!x || !isCIdent(x)) continue;
        if (what === 'ref' && scanOf(tests).funcs.some((f) => f.name === x)) continue;
        const miss = ids((v, i) => !(idx[i].get(x) || {}).vis);
        if (!miss.length) continue;
        if (miss.length === vs.length) {
          const y = renamed.get(x);
          if (what === 'measure' && y && idx.every((m) => (m.get(y) || {}).vis))
            out.push({
              ci: 0,
              ai: null,
              field: 'func',
              level: 'err',
              msg: `Funkcja ${x} nazywa się teraz ${y}.`,
              hint: '',
              variants: [],
              all: false,
              xfix: { key: 'func', from: x, to: y, label: `Mierz ${y} (ustawienia zostaną)` },
            });
          continue;
        }
        const f = fixFor(x);
        out.push({
          ci: 0,
          ai: null,
          field: 'func',
          level: 'warn',
          msg:
            what === 'measure'
              ? `W ${idList(miss)} nie ma funkcji ${x}${f ? ` (jest ${f.other})` : ''}: tam nic nie zostanie zmierzone.`
              : `W ${idList(miss)} nie ma funkcji referencyjnej ${x}${f ? ` (jest ${f.other})` : ''}.`,
          hint: f ? f.hint || '' : '',
          variants: [],
          all: false,
          xfix: f ? f.xfix || null : null,
        });
      }
    }
    // stara nazwa w kodzie wariantu, który funkcję przemianował (wywołanie w innym pliku, wskaźnik)
    for (const [x, y] of renamed) {
      vs.forEach((v, i) => {
        if (idx[i].has(x) || !idx[i].has(y)) return;
        const fl = (v.files || []).filter((f) => usedNames(f.code).has(x));
        if (!fl.length) return;
        out.push({
          ci: 0,
          ai: null,
          field: 'func',
          level: 'err',
          msg: `W wariancie ${v.id} (${fl.map((f) => f.name).join(', ')}) jest jeszcze stara nazwa ${x}, a funkcja nazywa się teraz ${y}: ten wariant się nie skompiluje.`,
          hint: '',
          variants: [v.id],
          all: false,
          xfix: { key: 'rename', from: x, to: y, vids: [v.id], label: `Zmień ${x} → ${y} w wariancie ${v.id}` },
        });
      });
    }
    // ta sama nazwa zdefiniowana w dwóch plikach .c jednego wariantu (np. import „tylko do wariantu B” obok starego
    // pliku): linker zgłosi „multiple definition”
    vs.forEach((v) => {
      const where = new Map();
      for (const f of (v.files || []).filter((x) => SRC_RE.test(x.name))) {
        const sc = scanOf(String(f.code || ''));
        // tylko funkcje: lista zmiennych globalnych parsera obejmuje też pola struktur i stałe enum
        const names = new Set(
          sc.funcs.filter((fn) => !fn.isStatic && !/\binline\b/.test(fn.sigText)).map((fn) => fn.name),
        );
        for (const n of names) where.set(n, (where.get(n) || []).concat(f.name));
      }
      for (const [n, fl] of where)
        if (fl.length > 1)
          out.push({
            ci: 0,
            ai: null,
            field: 'func',
            level: 'err',
            msg: `W wariancie ${v.id} funkcja ${n} jest zdefiniowana w ${fl.length} plikach (${fl.join(', ')}): linker zgłosi „multiple definition”, ten wariant się nie skompiluje.`,
            hint: 'Usuń jedną definicję (albo cały stary plik ×) lub dopisz static.',
            variants: [v.id],
            all: vs.length === 1,
            xfix: null,
          });
    });
    // to samo z kilku stron (testy.c i mierzona funkcja) z tą samą poprawką: jeden komunikat z przyciskiem
    const seenFix = new Set();
    return out.filter((x) => {
      if (!x.xfix) return true;
      const k = JSON.stringify(x.xfix);
      if (seenFix.has(k)) return false;
      seenFix.add(k);
      return true;
    });
  }
  /** Some file declares `name` with a plain prototype (not inline), which makes an inline definition external. */
  function plainDecl(files, name) {
    for (const f of files || []) {
      const T = C.lex(String(f.code || ''));
      for (let i = 0; i < T.length; i++) {
        if (T[i].t !== 'id' || T[i].v !== name || !T[i + 1] || T[i + 1].v !== '(') continue;
        const close = C.matchClose(T, i + 1);
        if (close < 0 || !T[close + 1] || T[close + 1].v !== ';') continue;
        let j = i - 1;
        while (j >= 0 && T[j].t !== 'pp' && T[j].v !== ';' && T[j].v !== '}' && T[j].v !== '{') j--;
        if (!T.slice(j + 1, i).some((t) => /^(inline|__inline__|__inline)$/.test(t.v))) return true;
      }
    }
    return false;
  }
  /** Names of scalar parameters that buffer lengths depend on (their value cannot change between data sets). */
  function lenRefs(call) {
    const r = new Set();
    for (const a of call.args || [])
      if (a.kind === 'buf') {
        for (const m of String(a.len || '').match(/[A-Za-z_]\w*/g) || []) r.add(m);
        for (const d of a._vla || []) r.add(d); // wymiar tablicy o zmiennej długości: ta sama wartość w zestawach
      }
    return r;
  }
  /**
   * Inner dimensions of variable length arrays (int m[n][n]) from the values of their parameters in data set 1
   * (those keep one value in every set): _inner "[4]" and _innerN like a constant array. Not computable (n = 0,
   * a value the generator does not know): _vlaBad, which checkSpec reports.
   */
  function vlaDims(call, N, consts) {
    const sc0 = {};
    for (const a of call.args || []) if (a.kind === 'val') sc0[a.name] = scalarVal(a, 0, N, consts, 0, '').n;
    for (const a of call.args || []) {
      if (!a._vla || a.kind !== 'buf') continue;
      const n = a._vla.map((d) => evalLen(d, sc0, N, consts));
      delete a._vlaBad;
      if (n.every((x) => Number.isInteger(x) && x >= 1 && x <= MAX_LEN)) {
        a._inner = n.map((x) => `[${x}]`).join('');
        a._innerN = n.reduce((x, y) => x * y, 1);
      } else {
        a._inner = n.map(() => '[1]').join('');
        a._innerN = 1;
        a._vlaBad = true;
      }
    }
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
      // C99: „inline” bez static i bez zwykłej deklaracji to nie jest definicja zewnętrzna, więc linker jej nie znajdzie
      if (fn && /\b(inline|__inline__|__inline)\b/.test(fn.sigText) && !fn.isStatic && !/\bextern\b/.test(fn.sigText))
        if (!plainDecl(files, call.func))
          add(
            ci,
            null,
            'func',
            'err',
            `${call.func} jest „inline” bez static: w C to tylko definicja do wstawiania, linker nie znajdzie funkcji.`,
            `Usuń inline albo dopisz w tym pliku prototyp bez inline: ${String(fn.sigText)
              .replace(/\b(inline|__inline__|__inline)\b\s*/g, '')
              .trim()};`,
          );
      // f(int n, ...): harness przekazuje tylko nazwane parametry, więc va_arg czyta to, co akurat leży w rejestrach
      // i na stosie (wynik zależy od buildu)
      if (fn && fn.params.some((p) => p.text.trim() === '...'))
        add(
          ci,
          null,
          'func',
          'warn',
          `${call.func} ma zmienną liczbę argumentów („...”), a harness przekazuje tylko parametry nazwane. Jeśli funkcja czyta dalsze argumenty (va_arg), wynik zależy od buildu.`,
          `Napisz main ręcznie z pełnym wywołaniem (${MAN_HINT}) albo zmierz funkcję pomocniczą bez „...”.`,
        );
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
            `Napisz main ręcznie: ${MAN_HINT}.`,
          );
          return;
        }
        if (a._vlaBad)
          add(
            ci,
            ai,
            'len',
            'err',
            `„${nm}”: wymiar tablicy (${a._vla.join(' × ')}) musi mieć wartość od 1 do ${fmtR(MAX_LEN)}, a ma inną albo nieznaną.`,
            `Ustaw ${a._vla.length > 1 ? 'parametry' : 'parametr'} ${a._vla.join(', ')} na liczbę dodatnią.`,
          );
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
              `${a.value} nie mieści się w typie ${a._ctype || CTYPE[a.type]} (${BIG_RANGE[a.type] ? `${BIG_RANGE[a.type][0]}…${BIG_RANGE[a.type][1]}` : `${fmtR(tlo)}…${fmtR(thi)}`}).`,
              v.below ? 'Wpisz większą wartość.' : 'Wpisz mniejszą wartość.',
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
        else if (fn) {
          // cl_main.c deklaruje funkcję referencyjną z sygnaturą mierzonej; inna definicja kompiluje się bez błędu
          // (osobne pliki), a w emulatorze kończy się odczytem spoza pamięci albo złym porównaniem
          const tenv = typeEnv([...(files || []), { name: 'testy.c', code: String(testsCode || '') }]);
          const rf = tenv.funcs.get(r);
          if (rf && sigOf(guessSpec(rf, tenv)) !== sigOf(guessSpec(fn, tenv)))
            add(
              ci,
              null,
              'ref',
              'err',
              `Funkcja referencyjna ${r} ma inne parametry albo wynik niż ${call.func}: ${String(rf.sigText).replace(/\s+/g, ' ')} zamiast ${String(fn.sigText).replace(/\s+/g, ' ')}.`,
              'Popraw jej sygnaturę (te same typy co mierzona funkcja) albo wybierz inną funkcję referencyjną.',
            );
        }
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
        add(ci, ai, k, 'err', outOfType(v, a, tlo, thi), `Wpisz wartość od ${fmtR(tlo)} do ${fmtR(thi)}.`);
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
    if (a.fill === 'enum') return;
    if (a.fill === 'const') {
      if (!isNum(a.value)) add(ci, ai, 'const', 'err', `„${a.value}” nie jest liczbą.`, 'Wpisz liczbę.');
      else if (!fl && (Number(a.value) < tlo || Number(a.value) > thi))
        add(ci, ai, 'const', 'err', outOfType(a.value, a, tlo, thi), `Wpisz wartość od ${fmtR(tlo)} do ${fmtR(thi)}.`);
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
          add(ci, ai, 'csv', 'err', outOfType(over, a, tlo, thi), 'Popraw dane albo zmień typ bufora w kodzie.');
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
    try {
      const x = cValue(text, null, true, 0);
      return x.f === undefined ? Number(x.v) : NaN; // #if liczy tylko na liczbach całkowitych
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

  /** Buffer length from an expression such as "n + taps - 1" (N = benchmark size, consts = macros/enums). */
  function evalLen(expr, scalars, N, consts) {
    const own = (o, m) => !!o && Object.prototype.hasOwnProperty.call(o, m);
    // jak w C: n - n/2 przy n = 5 to 3 (dzielenie całkowite), nie 2.5
    const v = cEval(String(expr).trim(), (m) =>
      m === 'N'
        ? N
        : own(scalars, m) && Number.isFinite(scalars[m])
          ? scalars[m]
          : own(consts, m)
            ? consts[m]
            : undefined,
    );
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
    /**
     * Header without definitions of functions/variables (also in the headers it includes) and without typedefs of
     * <stdint.h> names (own uint32_t: cl_user.h has <stdint.h>, so it copies the rest of such a header instead).
     */
    function safe(h, seen) {
      if (safeMemo.has(h.name)) return safeMemo.get(h.name);
      seen = seen || new Set();
      if (seen.has(h.name)) return true;
      seen.add(h.name);
      const m = model(h.code);
      const ok =
        !m.dirty &&
        !scanOf(h.code).typedefs.some((n) => STD_TYPE_RE.test(n)) &&
        m.items.every((it) => it.k !== 'inc' || !variantHdr(it) || safe(variantHdr(it), seen));
      safeMemo.set(h.name, ok);
      return ok;
    }
    /** Header (or a variant header it includes) with definitions of functions or variables. */
    function hasDefs(h, seen) {
      seen = seen || new Set();
      if (seen.has(h.name)) return false;
      seen.add(h.name);
      const m = model(h.code);
      return m.dirty || m.items.some((it) => it.k === 'inc' && variantHdr(it) && hasDefs(variantHdr(it), seen));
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
          hasDefs(h)
            ? `/* ${path}: same deklaracje (ma definicje funkcji/zmiennych, które zostają w swoim pliku) */`
            : `/* ${path}: bez własnych typedef nazw z <stdint.h> (cl_user.h ma <stdint.h>) */`,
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
        if (it.k === 'type' && it.names && it.names.length && it.names.every((n) => STD_TYPE_RE.test(n))) {
          // własny typedef uint32_t itp.: cl_user.h ma już <stdint.h> (typ tego samego rozmiaru, inna nazwa C)
          out.push(`/* CortexLab: pominięto typedef ${it.names.join(', ')} z ${fname} — jest w <stdint.h> */`);
          return;
        }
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
        // C++: tylko prototypy i extern (nagłówki C++ nie skompilują się w C); bez przeciążeń, szablonów,
        // metod, referencji i argumentów domyślnych, których C nie zapisze (i tak nie mają powiązania "C")
        const many = new Set(),
          seen = new Set();
        for (const fn of scanOf(f.code).funcs) (seen.has(fn.name) ? many : seen).add(fn.name);
        const cOk = (it) =>
          !many.has(it.name) && !/\btemplate\b|::|\boperator\b|\bconstexpr\b|\bconsteval\b|&|=/.test(it.text);
        const decl = m.items.filter((it) => (it.k === 'proto' && it.name !== 'main' && cOk(it)) || it.k === 'var');
        // typy z nagłówka wariantu w tych prototypach (real_t, mode_t): nagłówek, jeśli nie ma w nim nic z C++
        const refs = new Set(decl.flatMap((it) => [...(it.refs || [])]));
        out = [];
        for (const it of m.items) {
          const h = it.k === 'inc' ? variantHdr(it) : null;
          if (h && cHeader(h, hdrs) && [...hdrTypes(h, hdrs)].some((n) => refs.has(n))) emitInclude(it, '', out);
        }
        out.push(
          ...decl.map((it) => it.text).filter((t) => !st.keys.has('\n' + norm(t)) && st.keys.add('\n' + norm(t))),
        );
      } else out = emitFile(m, 'c', '', f.name);
      if (out.length) lines.push(`/* z pliku ${f.name} */`, ...out);
    }
    // nagłówki biblioteki C, które mają też nazwę z kodu (globalne y1, własne index): na początku, z tą nazwą zmienioną
    const text = lines.join('\n') + '\n';
    const names = codeNames(text, hdrs);
    const reach = libcReach(text, hdrs);
    const libc = LIBC_ORDER.filter((h) => reach.has(h) && libcClash(h, names).length);
    // deklaracje z kodu pod nazwą z biblioteki C (y1, index), którą harness zmienia przy jej nagłówku (tu albo w
    // testy.c, a GCC zna ją jako wbudowaną i bez nagłówka): bez ostrzeżeń GCC o innym typie, tylko w tym pliku
    const renamed = libcRenamed(LIBC_ORDER, names);
    if (renamed.length) lines.push(...builtinWarn('on'));
    if (libc.length || renamed.length)
      lines.splice(
        4,
        0,
        ...libc.flatMap((h) => libcInclude(h, names)),
        ...(renamed.length ? builtinWarn('off', renamed) : []),
      );
    return { text: lines.join('\n') + '\n', unknown: st.unknown, inc: st.top, names };
  }
  /** Builds cl_user.h text for given variant sources (array of {name, code}). */
  function userHeader(files) {
    return buildHeader(files).text;
  }

  /** Variant headers by name, as #include "…" finds them (the name without directories). */
  function hdrMap(files) {
    const hdrs = new Map();
    for (const f of files || []) if (HDR_RE.test(f.name) && !hdrs.has(base(f.name))) hdrs.set(base(f.name), f);
    return hdrs;
  }
  /** Variant header an #include item names (null for the C library and headers from outside the variant). */
  const incHdr = (it, hdrs) =>
    it.k === 'inc' && it.path && !(it.sys && STD_HEADERS.has(it.path)) ? hdrs.get(base(it.path)) || null : null;
  /** Calls fn(header) for every variant header the code includes, also through other headers (each one once). */
  function eachHdr(code, hdrs, fn, seen) {
    seen = seen || new Set();
    for (const it of model(code).items) {
      const h = incHdr(it, hdrs);
      if (!h || seen.has(h.name)) continue;
      seen.add(h.name);
      fn(h);
      eachHdr(h.code, hdrs, fn, seen);
    }
    return seen;
  }
  /** Ordinary identifiers the code declares at file scope (functions, variables, types, enumerators; no macros). */
  function codeNames(code, hdrs) {
    const out = new Set();
    const add = (c) => {
      for (const it of model(c).items) {
        if (it.k === 'def' || it.k === 'undef') continue;
        if (it.name) out.add(it.name);
        for (const n of it.names || []) if (!/^(m|tag):/.test(n)) out.add(n);
      }
    };
    add(code);
    eachHdr(code, hdrs, (h) => add(h.code));
    return out;
  }
  /** Names of types, tags, enumerators and macros a variant header gives (with the headers it includes). */
  function hdrTypes(h, hdrs) {
    const out = new Set();
    const add = (c) => {
      for (const it of model(c).items)
        if (it.k === 'type' || it.k === 'def') for (const n of it.names || []) out.add(n.replace(/^(m|tag):/, ''));
    };
    add(h.code);
    eachHdr(h.code, hdrs, (x) => add(x.code));
    return out;
  }
  /** Code without the parts for C++ only (#ifdef __cplusplus … #else/#endif; #ifndef __cplusplus keeps its part). */
  function noCxx(code) {
    const out = [],
      st = []; // otwarte #if: 1 = gałąź tylko dla C++, 0 = tylko dla C, null = inny warunek
    for (const line of C.stripComments(String(code)).split('\n')) {
      const m = /^\s*#\s*(if|ifdef|ifndef|elif|else|endif)\b(.*)$/.exec(line);
      if (!m) {
        if (!st.includes(1)) out.push(line);
        continue;
      }
      const cx = /__cplusplus/.test(m[2]);
      if (m[1] === 'endif') st.pop();
      else if (m[1] === 'else' || m[1] === 'elif') {
        if (st.length && st[st.length - 1] != null) st[st.length - 1] = 1 - st[st.length - 1];
      } else st.push(!cx ? null : m[1] === 'ifndef' || /!\s*(defined\s*\(?\s*)?__cplusplus/.test(m[2]) ? 0 : 1);
    }
    return out.join('\n');
  }
  // słowa, których nie ma w C: nagłówka z nimi (poza #ifdef __cplusplus) nie dołącza cl_user.h
  const CXX_WORDS = new Set(
    (
      'class template typename namespace using operator virtual nullptr constexpr decltype static_cast const_cast ' +
      'reinterpret_cast dynamic_cast public private protected friend mutable explicit noexcept'
    ).split(' '),
  );
  /** Variant header (with the variant headers it includes) that C can include: no C++ outside #ifdef __cplusplus. */
  function cHeader(h, hdrs, seen) {
    seen = seen || new Set();
    if (seen.has(h.name)) return true;
    seen.add(h.name);
    const code = noCxx(h.code);
    const sc = scanOf(code);
    const T = sc.T;
    if (T.some((t) => (t.t === 'id' && CXX_WORDS.has(t.v)) || t.v === '::')) return false;
    // bool bez <stdbool.h> (C17), nagłówki C++ (<cstdint>, <vector>)
    if (T.some((t) => t.v === 'bool') && !/stdbool\.h|\b(typedef\b[^;]*|define\s+)bool\b/.test(code)) return false;
    // argumenty domyślne i referencje w deklaracjach: int f(int a = 0), void g(int &x)
    for (const it of sc.items) {
      if (it.kind !== 'decl') continue;
      for (let k = it.a, d = 0; k < it.b; k++) {
        const v = T[k].v;
        if (d === 0 && (v === '=' || v === '{')) break;
        if (d > 0 && (v === '=' || v === '&' || v === '&&')) return false;
        if (v === '(' || v === '[') d++;
        else if (v === ')' || v === ']') d--;
      }
    }
    // przeciążenia: ta sama nazwa w dwóch różnych deklaracjach
    const seenDecl = new Map();
    for (const it of model(code).items)
      if (it.k === 'hdr')
        for (const n of it.names || []) {
          if (seenDecl.has(n) && seenDecl.get(n) !== norm(it.text)) return false;
          seenDecl.set(n, norm(it.text));
        }
    return model(code).items.every((it) => {
      if (it.k !== 'inc' || !it.path) return true;
      if (it.sys && !/\.h$/i.test(it.path)) return false;
      const x = incHdr(it, hdrs);
      return !x || cHeader(x, hdrs, seen);
    });
  }

  // nazwy z nagłówków biblioteki C (newlib z GCC 14, z -D_GNU_SOURCE; minimalne nagłówki clang z runtime/clang to
  // podzbiór): funkcje, zmienne i typy | same makra; bez nazw z podkreśleniem i bez nazw z <stdint.h>/<stddef.h>.
  // Kod z taką nazwą (globalne y1, własne index, log2, round) nie skompiluje się razem z tym nagłówkiem
  const LIBC_NAMES = {
    'math.h':
      'acos acosf acosh acoshf acoshl acosl asin asinf asinh asinhf asinhl asinl atan atan2 atan2f atan2l atanf ' +
      'atanh atanhf atanhl atanl cbrt cbrtf cbrtl ceil ceilf ceill copysign copysignf copysignl cos cosf cosh ' +
      'coshf coshl cosl double_t drem dremf erf erfc erfcf erfcl erff erfl exp exp10 exp10f exp2 exp2f exp2l ' +
      'expf expl expm1 expm1f expm1l fabs fabsf fabsl fdim fdimf fdiml finite finitef finitel float_t floor ' +
      'floorf floorl fma fmaf fmal fmax fmaxf fmaxl fmin fminf fminl fmod fmodf fmodl frexp frexpf frexpl gamma ' +
      'gamma_r gammaf gammaf_r hypot hypotf hypotl ilogb ilogbf ilogbl infinity infinityf isinf isinff isnan ' +
      'isnanf j0 j0f j1 j1f jn jnf ldexp ldexpf ldexpl lgamma lgamma_r lgammaf lgammaf_r lgammal llrint llrintf ' +
      'llrintl llround llroundf llroundl log log10 log10f log10l log1p log1pf log1pl log2 log2f log2l logb ' +
      'logbf logbl logf logl lrint lrintf lrintl lround lroundf lroundl modf modff modfl nan nanf nanl ' +
      'nearbyint nearbyintf nearbyintl nextafter nextafterf nextafterl nexttoward nexttowardf nexttowardl pow ' +
      'pow10 pow10f powf powl remainder remainderf remainderl remquo remquof remquol rint rintf rintl round ' +
      'roundf roundl scalbln scalblnf scalblnl scalbn scalbnf scalbnl sin sincos sincosf sinf sinh sinhf sinhl ' +
      'sinl sqrt sqrtf sqrtl tan tanf tanh tanhf tanhl tanl tgamma tgammaf tgammal trunc truncf truncl y0 y0f ' +
      'y1 y1f yn ynf | FP_ILOGB0 FP_ILOGBNAN FP_INFINITE FP_NAN FP_NORMAL FP_SUBNORMAL FP_ZERO HUGE_VAL ' +
      'HUGE_VALF HUGE_VALL INFINITY MATH_ERREXCEPT MATH_ERRNO MAXFLOAT M_1_PI M_2_PI M_2_SQRTPI M_3PI_4 M_E ' +
      'M_INVLN2 M_IVLN10 M_LN10 M_LN2 M_LN2HI M_LN2LO M_LOG10E M_LOG2E M_LOG2_E M_PI M_PI_2 M_PI_4 M_PI_F ' +
      'M_SQRT1_2 M_SQRT2 M_SQRT3 M_SQRTPI M_TWOPI NAN fpclassify isfinite isgreater isgreaterequal isless ' +
      'islessequal islessgreater isnormal isunordered math_errhandling signbit signgam',
    'string.h':
      'basename bcmp bcopy bzero explicit_bzero ffs ffsl ffsll fls flsl flsll index memccpy memchr memcmp ' +
      'memcpy memmem memmove mempcpy memrchr memset rawmemchr rindex stpcpy stpncpy strcasecmp strcasecmp_l ' +
      'strcasestr strcat strchr strchrnul strcmp strcoll strcoll_l strcpy strcspn strdup strerror strerror_l ' +
      'strerror_r strlcat strlcpy strlen strlwr strncasecmp strncasecmp_l strncat strncmp strncpy strndup ' +
      'strnlen strnstr strpbrk strrchr strsep strsignal strspn strstr strtok strtok_r strupr strverscmp strxfrm ' +
      'strxfrm_l timingsafe_bcmp timingsafe_memcmp | strcmpi strdupa stricmp strncmpi strndupa strnicmp',
    'strings.h':
      'bcmp bcopy bzero explicit_bzero ffs ffsl ffsll fls flsl flsll index rindex strcasecmp strcasecmp_l ' +
      'strncasecmp strncasecmp_l',
    'stdlib.h':
      'a64l abort abs aligned_alloc arc4random arc4random_buf arc4random_uniform at_quick_exit atexit atof ' +
      'atoff atoi atol atoll bsearch calloc cfree div div_t drand48 erand48 exit free getenv getsubopt ' +
      'initstate itoa jrand48 l64a labs lcong48 ldiv ldiv_t llabs lldiv lldiv_t lrand48 malloc mblen mbstowcs ' +
      'mbtowc mkdtemp mkostemp mkostemps mkstemp mkstemps mktemp mrand48 nrand48 on_exit posix_memalign putenv ' +
      'qsort qsort_r quick_exit rand rand_r random realloc reallocarray reallocf realpath rpmatch secure_getenv ' +
      'seed48 setenv setkey setstate srand srand48 srandom strtod strtod_l strtof strtof_l strtol strtol_l ' +
      'strtold strtold_l strtoll strtoll_l strtoul strtoul_l strtoull strtoull_l suboptarg system unsetenv utoa ' +
      'wcstombs wctomb | EXIT_FAILURE EXIT_SUCCESS MB_CUR_MAX RAND_MAX alloca strtodf',
    'stdio.h':
      'FILE asiprintf asniprintf asnprintf asprintf clearerr clearerr_unlocked cookie_io_functions_t ctermid ' +
      'cuserid diprintf dprintf fclose fcloseall fdopen feof feof_unlocked ferror ferror_unlocked fflush ' +
      'fflush_unlocked fgetc fgetc_unlocked fgetpos fgets fgets_unlocked fileno fileno_unlocked fiprintf ' +
      'fiscanf flockfile fmemopen fopen fopencookie fpos_t fprintf fpurge fputc fputc_unlocked fputs ' +
      'fputs_unlocked fread fread_unlocked freopen fscanf fseek fseeko fsetpos ftell ftello ftrylockfile ' +
      'funlockfile funopen fwrite fwrite_unlocked getc getc_unlocked getchar getchar_unlocked gets getw iprintf ' +
      'iscanf off_t open_memstream pclose perror popen printf putc putc_unlocked putchar putchar_unlocked puts ' +
      'putw remove rename renameat rewind scanf setbuf setbuffer setlinebuf setvbuf siprintf siscanf sniprintf ' +
      'snprintf sprintf sscanf ssize_t tempnam tmpfile tmpnam ungetc vasiprintf vasniprintf vasnprintf ' +
      'vasprintf vdiprintf vdprintf vfiprintf vfiscanf vfprintf vfscanf viprintf viscanf vprintf vscanf ' +
      'vsiprintf vsiscanf vsniprintf vsnprintf vsprintf vsscanf | BUFSIZ EOF FILENAME_MAX FOPEN_MAX L_ctermid ' +
      'L_cuserid L_tmpnam P_tmpdir SEEK_CUR SEEK_END SEEK_SET TMP_MAX fast_putc fropen fwopen stderr stdin ' +
      'stdout',
    'ctype.h':
      'isalnum isalnum_l isalpha isalpha_l isascii isascii_l isblank isblank_l iscntrl iscntrl_l isdigit ' +
      'isdigit_l isgraph isgraph_l islower islower_l isprint isprint_l ispunct ispunct_l isspace isspace_l ' +
      'isupper isupper_l isxdigit isxdigit_l toascii toascii_l tolower tolower_l toupper toupper_l',
  };
  const LIBC_ORDER = Object.keys(LIBC_NAMES);
  const libcMemo = new Map();
  /** Names a C library header gives: {decl: functions, variables, types; mac: macros only}; null for other headers. */
  function libcNames(h) {
    if (!Object.prototype.hasOwnProperty.call(LIBC_NAMES, h)) return null;
    return memo(libcMemo, h, () => {
      const [d, m] = LIBC_NAMES[h].split('|').map((s) => s.trim().split(/\s+/).filter(Boolean));
      return { decl: new Set(d), mac: new Set(m || []) };
    });
  }
  /** Names of the code (Set) that the C library header h also has, sorted. */
  function libcClash(h, names) {
    const L = libcNames(h);
    return L && names ? [...names].filter((n) => L.decl.has(n) || L.mac.has(n)).sort() : [];
  }
  /**
   * #include <h> in a file that also sees the code's names: a function, variable or type of the header with a name
   * of the code gets another name in the header (#define y1 cl_libc_y1 … #undef y1), a macro of the header with
   * such a name is removed after it. Include guards keep it so for later #include <h> lines (the tests' own).
   */
  function libcInclude(h, names) {
    const clash = libcClash(h, names);
    if (!clash.length) return [`#include <${h}>`];
    const L = libcNames(h);
    return [
      `/* CortexLab: <${h}> bez nazw, które ma też kod (${clash.join(', ')}) */`,
      ...clash.filter((n) => L.decl.has(n)).map((n) => `#define ${n} cl_libc_${n}`),
      `#include <${h}>`,
      ...clash.map((n) => `#undef ${n}`),
    ];
  }
  /** Function or variable names of the code that libcInclude renames in some of the headers hs (sorted). */
  const libcRenamed = (hs, names) =>
    [...new Set(hs.flatMap((h) => libcClash(h, names).filter((n) => libcNames(h).decl.has(n))))].sort();
  /**
   * GCC and clang know the C library functions as built-ins (also without the header) and warn at a declaration of
   * such a name with another type (GCC -Wbuiltin-declaration-mismatch, clang -Wincompatible-library-redeclaration):
   * the code's y1 is not Bessel's. 'off' with push, 'on' with pop, 'rest' to the end of the file.
   */
  function builtinWarn(mode, renamed) {
    const C1 = '#if defined(__clang__)',
      G = '#elif defined(__GNUC__)';
    if (mode === 'on') return [C1, '#pragma clang diagnostic pop', G, '#pragma GCC diagnostic pop', '#endif'];
    const push = (w) => (mode === 'off' ? [`#pragma ${w} diagnostic push`] : []);
    return [
      `/* CortexLab: ${renamed.join(', ')} z kodu to nie funkcje biblioteki C (kompilator zna je jako wbudowane): bez ostrzeżeń o innym typie */`,
      C1,
      ...push('clang'),
      '#pragma clang diagnostic ignored "-Wincompatible-library-redeclaration"',
      G,
      ...push('GCC'),
      '#pragma GCC diagnostic ignored "-Wbuiltin-declaration-mismatch"',
      '#endif',
    ];
  }
  /**
   * C library headers of LIBC_NAMES that the #include lines of the code may bring in, also through the variant's
   * headers. CMSIS (arm_math.h) and headers from outside the variant: <math.h> and <string.h>.
   */
  function libcReach(code, hdrs) {
    const out = new Set();
    const scan = (c) => {
      for (const it of model(c).items) {
        if (it.k !== 'inc' || (it.path && OWN_HEADERS.has(base(it.path)))) continue;
        if (it.sys && libcNames(it.path)) out.add(it.path);
        else if (!(it.path && ((it.sys && STD_HEADERS.has(it.path)) || incHdr(it, hdrs)))) {
          out.add('math.h');
          out.add('string.h');
        }
      }
    };
    scan(code);
    eachHdr(code, hdrs, (h) => scan(h.code));
    return out;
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
    while ((m = re.exec(s))) if (!out.includes(m[1])) out.push(m[1]);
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
  /**
   * C type of the harness variable: the parameter's own type (int, char, sample_t, struct pt…) when it matters;
   * also q31_t and the like when the code defines them itself (typedef int q31_t: int32_t is long on ARM).
   */
  function declType(a) {
    const c = a._ctype && a._ctype.trim();
    return c && (!SAME_AS_CTYPE.has(c) || a._own) ? c : CTYPE[a.type] || 'uint8_t';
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
  const CL_ENUM = [
    '/* typ elementu enuma w CL_OUTPUT: rozmiar wybiera kompilator (GCC arm-none-eabi: -fshort-enums, clang: int;',
    '   8 bajtów, gdy stała nie mieści się w 32 bitach) */',
    '#define CL_ENUM_T(T) (sizeof(T) == 1 ? ((T)-1 < 0 ? CL_T_I8 : CL_T_U8) : \\',
    '  sizeof(T) == 2 ? ((T)-1 < 0 ? CL_T_I16 : CL_T_U16) : \\',
    '  sizeof(T) == 8 ? ((T)-1 < 0 ? CL_T_I64 : CL_T_U64) : ((T)-1 < 0 ? CL_T_I32 : CL_T_U32))',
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
    if (isCIdent(t) && ((consts && t in consts) || isVisible(t, visible))) return { c: t };
    return { bad: 'value' };
  }
  const visMemo = new Map();
  /**
   * A name main() can use as a value: an object-like macro or an enumerator defined in cl_user.h. Not any word of
   * its text: a structure member or a parameter name there is not a value (it would be "undeclared").
   */
  function isVisible(name, visible) {
    if (!visible) return false;
    const names = memo(visMemo, visible, () => {
      const m = model(visible);
      const s = new Set(Object.keys(m.consts));
      for (const [n, v] of Object.entries(m.macros)) if (!v.params) s.add(n);
      return s;
    });
    return names.has(name);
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
          e.cq
            ? `for (size_t cl_k = 0; cl_k < sizeof ${lv} / sizeof ${el}; cl_k++) { __typeof__(${el}) cl_x = ${x}; __builtin_memcpy((char *)(void *)${lv} + cl_k * sizeof cl_x, &cl_x, sizeof cl_x); }`
            : `for (size_t cl_k = 0; cl_k < sizeof ${lv} / sizeof ${el}; cl_k++) ((__typeof__(${el}) *)${lv})[cl_k] = ${x};`,
        );
      } else if (e.cq)
        // pole const: przypisanie się nie skompiluje, kopia bajtów tak (obiekt nie jest const)
        body.push(`{ __typeof__(${lv}) cl_x = ${x}; __builtin_memcpy((void *)&${lv}, &cl_x, sizeof cl_x); }`);
      else body.push(`${lv} = ${x};`);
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
      ...paths.map(
        (p) =>
          p.endsWith(':')
            ? `${ind}  cl_m.${p.slice(0, -1)} = ~cl_m.${p.slice(0, -1)};`
            : `${ind}  __builtin_memset((void *)&cl_m.${p}, 0xff, sizeof cl_m.${p});`, // (void *): także pole const
      ),
      `${ind}  cl_mask(${addr}, sizeof ${target}, &cl_m, sizeof cl_m); }`,
    ];
  }
  const CL_PACK = [
    '/* struktura z enumem: pola po kolei, bez wypełnienia; enum i pole bitowe jako liczba na 4 bajtach (8, gdy enum',
    '   albo typ pola ma 8), little-endian; rozmiar enuma, więc i układ struktury, wybiera kompilator (GCC',
    '   arm-none-eabi: -fshort-enums, clang: int), a te bajty są w każdym buildzie takie same */',
    'static __attribute__((unused)) size_t cl_put(uint8_t *d, size_t n, const void *p, size_t k)',
    '{',
    '  __builtin_memcpy(d + n, p, k);',
    '  return n + k;',
    '}',
    'static __attribute__((unused)) size_t cl_put_e(uint8_t *d, size_t n, int64_t x, size_t k)',
    '{',
    '  const uint32_t w[2] = { (uint32_t)x, (uint32_t)((uint64_t)x >> 32) };',
    '  for (size_t i = 0; i < k; i++) d[n + i] = (uint8_t)(w[i >> 2] >> (8 * (i & 3)));',
    '  return n + k;',
    '}',
  ];
  /** Bytes packCode writes for one element B of a structure (a constant expression of C). */
  function packSize(items, B) {
    const parts = items.map((it) => {
      const X = `${B}.${it.path}`,
        EL = X + '[0]'.repeat(it.dims || 0);
      if (it.k === 'raw') return `sizeof ${X}`;
      if (it.k === 'bits') return String(it.w);
      const one = it.k === 'enum' ? `(sizeof ${EL} == 8 ? 8 : 4)` : `(${packSize(it.items, EL)})`;
      return it.dims ? `sizeof ${X} / sizeof ${EL} * ${one}` : one;
    });
    return parts.join(' + ') || '0';
  }
  /** Statements that append the members of element B (packPlan) to cl_pk at cl_n. */
  function packCode(items, B, ind, depth) {
    const L = [];
    for (const it of items) {
      const X = `${B}.${it.path}`,
        EL = X + '[0]'.repeat(it.dims || 0),
        k = `cl_k${depth}`;
      // tablica: elementy po kolei; wielowymiarowa przez wskaźnik na element (z kwalifikatorami pola)
      const each = it.dims ? `for (size_t ${k} = 0; ${k} < sizeof ${X} / sizeof ${EL}; ${k}++) ` : '';
      const at = !it.dims ? X : it.dims === 1 ? `${X}[${k}]` : `((__typeof__(&${EL}))${X})[${k}]`;
      if (it.k === 'raw') L.push(`${ind}cl_n = cl_put(cl_pk, cl_n, (const void *)&${X}, sizeof ${X});`);
      else if (it.k === 'bits') L.push(`${ind}cl_n = cl_put_e(cl_pk, cl_n, (int64_t)${X}, ${it.w});`);
      else if (it.k === 'enum')
        L.push(`${ind}${each}cl_n = cl_put_e(cl_pk, cl_n, (int64_t)${at}, sizeof ${EL} == 8 ? 8 : 4);`);
      else if (it.dims) L.push(`${ind}${each}{`, ...packCode(it.items, at, ind + '  ', depth + 1), `${ind}}`);
      else L.push(...packCode(it.items, X, ind, depth));
    }
    return L;
  }
  /**
   * Code that fills the bytes buffer buf with the members of `target` (n elements when isArr, else one object) for a
   * bytewise output; buf is declared at file scope with the size packSize gives.
   */
  function packFill(items, target, isArr, buf, ind) {
    const B = isArr ? `${target}[cl_i]` : target;
    const body = packCode(items, B, ind + (isArr ? '    ' : '  '), 0);
    return [
      `${ind}{ uint8_t *cl_pk = ${buf};   /* pola struktury po kolei (układ zależy od kompilatora) */`,
      `${ind}  size_t cl_n = 0;`,
      ...(isArr
        ? [
            `${ind}  for (size_t cl_i = 0; cl_i < sizeof ${target} / sizeof ${target}[0]; cl_i++) {`,
            ...body,
            `${ind}  }`,
          ]
        : body),
      `${ind}  (void)cl_n; }`,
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
      // enum z 8 bajtami: harness wysyła jedną liczbę i64 (CL_T_I64), a nie bajty
      const bytes = rec || (OUTT[call.ret] == null && !call._retWide);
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
    const big = bigVal(t, a.type);
    if (big) return big;
    const n = t === 'N' ? N : isCIdent(t) ? (t in consts ? consts[t] : NaN) : isNum(t) ? Number(t) : NaN;
    if (Number.isFinite(n)) {
      const [lo, hi] = typeRange(a);
      if (!isFloat(a.type) && (n < lo || n > hi))
        return { c: lit(fit(n, a.type), a.type), n: fit(n, a.type), bad: 'range', below: n < lo };
      const f = fit(n, a.type);
      return { c: lit(f, a.type), n: f };
    }
    // nazwa, której wartości nie znamy (np. makro z nagłówka): tylko makro albo stała enuma z cl_user.h
    if (isCIdent(t) && isVisible(t, visible)) return { c: t, n: NaN };
    return { c: lit(0, a.type), n: NaN, bad: 'value' };
  }
  // pełny zakres typów 64-bitowych (BigInt): wartość parametru wpisana przez użytkownika trafia do C bez zaokrąglenia
  const BIG_RANGE = { i64: [-(2n ** 63n), 2n ** 63n - 1n], u64: [0n, 2n ** 64n - 1n] };
  /**
   * Integer literal for an int64_t / uint64_t parameter beyond 2^53 (JS numbers are exact only up to there):
   * {c: exact C literal, n} or {…, bad: 'range'} outside the type; null for anything else.
   */
  function bigVal(t, type) {
    const R = BIG_RANGE[type];
    const m = R && /^([+-]?)(0x[0-9a-f]+|\d+)$/i.exec(t);
    if (!m) return null;
    let b = BigInt(m[2]);
    if (m[1] === '-') b = -b;
    if (b >= -(2n ** 53n) + 1n && b <= 2n ** 53n - 1n) return null; // dokładne jako liczba JS: zwykła ścieżka
    const sfx = type === 'i64' ? 'LL' : 'ULL';
    const c = (x) => (x === R[0] && type === 'i64' ? `(-${-x - 1n}LL - 1)` : `${x}${sfx}`);
    if (b < R[0] || b > R[1]) {
      const f = b < R[0] ? R[0] : R[1];
      return { c: c(f), n: Number(f), bad: 'range', below: b < R[0] };
    }
    return { c: c(b), n: Number(b) };
  }
  /** Data of a numeric input buffer in data set s: 1. as chosen, 2. random in the range, 3. extremes, then random. */
  function bufData(a, s, cnt, seed, ai) {
    const d = bufData0(a, s, cnt, seed, ai);
    if (!a._str || !d.length) return d;
    // napis: dane losowe, sinus albo rampa bez własnego zakresu to znaki drukowalne ' '…'~' (bajt 0 w środku skracał
    // napis), dane podane przez użytkownika zostają; ostatni element to '\0' w każdym zestawie danych
    const gen = !FIXED_FILLS.has(a.fill) && !isNum(a.min) && !isNum(a.max);
    const z = Array.from(d, (x) => (gen ? 32 + ((((x | 0) % 95) + 95) % 95) : x));
    z[z.length - 1] = 0;
    return z;
  }
  function bufData0(a, s, cnt, seed, ai) {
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
      needRnd = false,
      needEnum = false,
      needPack = false;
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
            `${call.func}: parametr „${a.name}”${a._why ? ` (${a._why})` : ''} ma typ, którego generator nie obsługuje — napisz main ręcznie (${MAN_HINT}).`,
          );
        body.push(
          `  /* ${call.func}: bez pomiaru — generator nie umie przygotować argumentu ${bad.map((a) => a.name).join(', ')} */`,
        );
        return;
      }
      const P = `cl_${ci}`,
        LOADF = `cl_load_${ci}`; // nie cl_0_load: parametr może się nazywać load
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
        // nazwy bez kolizji: cl_<ci>_<parametr> i pomocnicze cl_<ci><rodzaj>_<parametr> (cl_0p_x, cl_0v_n), bo
        // parametr x_p albo n_v nie może wtedy trafić na pomocniczą zmienną parametru x albo n; bez nazwy: numer
        const v = `${P}_${a.name || ai}`;
        const V = (suf) => `${P}${suf}_${a.name || ai}`;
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
                L.push(`static const uint8_t ${V('pat')}[${pat.length}] = {\n${rows(pat, 'u8', 16)}\n};`);
                fill = `cl_fill(${v}, sizeof ${v}, ${V('pat')}, ${pat.length});`;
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
                `static const ${ct} ${V('init')}[${n}]${inner} = {\n${rows(data[0], a.type, 8)}\n};`,
                `CL_KEEP ${ct} ${v}[${n}]${inner};`,
              );
              load.push(LOAD_SRC(v, V('init')));
            } else {
              L.push(
                `static const ${ct} ${V('init')}[${data.length}][${n}]${inner} = {\n${data
                  .map((d, s) => `  { /* zestaw ${s + 1} */\n${rows(d, a.type, 8, '    ')}\n  }`)
                  .join(',\n')}\n};`,
                `CL_KEEP ${ct} ${v}[${n}]${inner};`,
              );
              load.push(LOAD_SRC(v, `${V('init')}[s]`));
            }
          }
          if (opaque) {
            L.push(inner ? `${ct} (*volatile ${V('vp')})${inner} = ${v};` : `${ct} *volatile ${V('vp')} = ${v};`);
            pre.push(inner ? `${ct} (*${V('p')})${inner} = ${V('vp')};` : `${ct} *${V('p')} = ${V('vp')};`);
            argE.push(V('p'));
          } else argE.push(v);
          plainE.push(v);
          if (watched(a)) {
            // enumy: cnt elementów typu z CL_ENUM_T (GCC 1, 2 albo 4 bajty, clang 4), więc buildy mają te same liczby
            const en = !!a._enum && !a._rec && !inner;
            const bytes = bytesOf(a) && !en;
            if (en) needEnum = true;
            // struktura z enumem: bajty pól po kolei z bufora (te same w każdym buildzie), nie bajty struktury
            const pk = a._rec && a._pack ? V('pk') : null;
            if (pk) {
              L.push(`static uint8_t ${pk}[${n} * (${packSize(a._pack, `${v}[0]`)})];`);
              needPack = true;
            }
            outs.push({
              base: `${call.func} → ${a.name}`,
              ptr: pk || v,
              cnt: pk ? `sizeof ${pk}` : bytes ? `sizeof ${v}` : cnt,
              t: en ? `CL_ENUM_T(${ct})` : bytes ? 7 : OUTT[a.type],
              mask: pk
                ? packFill(a._pack, v, true, pk, '    ')
                : a._rec && a._mask
                  ? maskCode(v, v, ct, a._mask, '    ')
                  : null,
            });
            if (a._rec && a._mask && !pk) needMask = true;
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
            L.push(`static const uint8_t ${V('pat')}[${pat.length}] = {\n${rows(pat, 'u8', 16)}\n};`);
            init.push(`  cl_fill(&${v}, sizeof ${v}, ${V('pat')}, ${pat.length});`);
            needFill = true;
          }
          if (opaque) {
            // kopia bajt po bajcie spod adresu, którego kompilator nie zna
            L.push(`const volatile uint8_t *volatile ${V('vp')} = (const volatile uint8_t *)&${v};`);
            pre.push(
              // = { 0 }: typ z polem const nie może zostać bez inicjalizacji (clang -Wdefault-const-init)
              `${ct} ${V('o')} = { 0 };`,
              `for (size_t cl_i = 0; cl_i < sizeof ${V('o')}; cl_i++) ((uint8_t *)&${V('o')})[cl_i] = ${V('vp')}[cl_i];`,
            );
            argE.push(V('o'));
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
              L.push(`volatile ${ct} ${V('v')}[${vals.length}] = { ${vals.map((x) => x.c).join(', ')} };`);
              pre.push(`${ct} ${v} = ${V('v')}[${sx}];`);
              plainE.push(`${V('v')}[${sx}]`);
            } else {
              L.push(`volatile ${ct} ${V('v')} = ${vals[0].c};`);
              pre.push(`${ct} ${v} = ${V('v')};`);
              plainE.push(V('v'));
            }
            argE.push(v);
          } else if (varies) {
            L.push(`static const ${at} ${V('vals')}[${vals.length}] = { ${vals.map((x) => x.c).join(', ')} };`);
            argE.push(`${V('vals')}[${sx}]`);
            plainE.push(`${V('vals')}[${sx}]`);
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
        const id = `cl_${isRef ? 'rn' : 'on'}_${ci}_${on++}`;
        L.push(
          `static const char *const ${id}[${S}] = { ${Array.from({ length: S }, (_, s) => JSON.stringify(outName(base, s, isRef))).join(', ')} };`,
        );
        return `${id}[cl_s]`;
      };
      const retBase = `${call.func} → wynik`;
      const rt = call.ret,
        rot = OUTT[rt] != null ? OUTT[rt] : call._retWide ? 8 : null, // typ CL_OUTPUT wyniku (null: bajty)
        rct = CTYPE[rt] || 'int32_t',
        recT = call._retCt || call.retC;
      // struktura z polem const nie da się przypisać: kopia bajtów zmiennej zainicjowanej wynikiem
      const recSet = (dst, e) =>
        kind === 'rec' && call._retConst
          ? `{ ${recT} cl_t = ${e}; __builtin_memcpy((void *)&${dst}, &cl_t, sizeof cl_t); }`
          : `${dst} = ${e};`;
      // wynik: struktura z enumem, bufor na jej pola po kolei (jeden na wynik i wynik funkcji referencyjnej)
      let retPk = null;
      const retPack = () => {
        if (!retPk) {
          retPk = `${P}pr`;
          L.push(`static uint8_t ${retPk}[${packSize(call._retPack, `(*(${recT} *)0)`)}];`);
          needPack = true;
        }
        return retPk;
      };
      // wyjścia po wywołaniu: wynik, potem bufory (ta sama kolejność co w observed())
      const emitOuts = (ind, isRef, retVar) => {
        const o = [];
        if (wRet && retVar) {
          const n = nameOf(retBase, isRef);
          if (kind === 'num')
            o.push(
              rot != null
                ? `${ind}{ ${rct} cl_out = ${retVar}; CL_OUTPUT(${n}, &cl_out, 1, ${rot}); }`
                : `${ind}{ ${rct} cl_out = ${retVar}; CL_OUTPUT(${n}, &cl_out, sizeof cl_out, 7); }`,
            );
          else if (call._retPack) {
            const pk = retPack();
            o.push(
              ...packFill(call._retPack, retVar, false, pk, ind),
              `${ind}CL_OUTPUT(${n}, ${pk}, sizeof ${pk}, 7);  /* pola po kolei, bajt po bajcie */`,
            );
          } else {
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
              rot != null
                ? `    ${rct} cl_out = cl_ret; CL_OUTPUT(${nameOf(retBase)}, &cl_out, 1, ${rot}); }`
                : `    ${rct} cl_out = cl_ret; CL_OUTPUT(${nameOf(retBase)}, &cl_out, sizeof cl_out, 7); }`,
            );
          else body.push('    (void)cl_ret; }');
        } else if (kind === 'rec' || kind === 'ptr') {
          body.push(
            kind === 'rec'
              ? `  { static volatile ${recT} cl_ret;   /* volatile: wynik musi powstać przed CL_BENCH_END */`
              : `  { const volatile void *volatile cl_ret = 0;   /* wskaźnik: adres zależy od buildu, więc nie jest porównywany */`,
            `    CL_BENCH_BEGIN(${ci}, ${nm});`,
            `    ${recSet('cl_ret', callStr)}`,
            `    CL_BENCH_END(${ci});`,
          );
          if (kind === 'rec' && wRet && call._retPack) {
            const pk = retPack();
            body.push(
              ...packFill(call._retPack, 'cl_ret', false, pk, '    '),
              `    CL_OUTPUT(${nameOf(retBase)}, ${pk}, sizeof ${pk}, 7); }  /* pola po kolei, bajt po bajcie */`,
            );
          } else if (kind === 'rec' && wRet) {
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
        // zestawy danych (i powtórzenia): dane przywracane przed każdym wywołaniem przez cl_load_X
        L.push(
          `/* ${call.func}: dane wejściowe zestawu s (bufory wyjściowe zerowane) */`,
          `static __attribute__((noinline)) void ${LOADF}(int s)`,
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
        body.push(`${inR}${LOADF}(cl_s);`, ...pre.map((l) => inR + l));
        body.push(
          all || S === 1
            ? `${inR}CL_BENCH_BEGIN(${ci}, ${nm});`
            : `${inR}if (cl_s == 0) CL_BENCH_BEGIN(${ci}, ${nm});  /* mierzony zestaw 1 */`,
        );
        if (kind === 'num' || kind === 'rec' || kind === 'ptr') body.push(`${inR}${recSet('cl_ret', callStr)}`);
        else body.push(`${inR}${kind === 'fnptr' ? '(void)' : ''}${callStr};`);
        // END też warunkowo: na płytce (DWT) END bez BEGIN nadpisałby czas zestawu 1
        body.push(all || S === 1 ? `${inR}CL_BENCH_END(${ci});` : `${inR}if (cl_s == 0) CL_BENCH_END(${ci});`);
        if (reps > 1) body.push('    }');
        if (kind === 'ptr') body.push('    (void)cl_ret;');
        body.push(...emitOuts('    ', false, 'cl_ret'));
        if (ref) {
          body.push(`    ${LOADF}(cl_s);   /* funkcja referencyjna na tych samych danych */`);
          if (kind === 'num' && rt) body.push(`    { ${rct} cl_r = ${refStr};`);
          else if (kind === 'rec') body.push(`    { static ${recT} cl_r; ${recSet('cl_r', refStr)}`);
          else body.push(`    { ${kind === 'void' ? '' : '(void)'}${refStr};`);
          body.push(...emitOuts('      ', true, kind === 'num' || kind === 'rec' ? 'cl_r' : null), '    }');
        }
        body.push('  }');
      }
    });
    if (ramUsed > RAM_DATA)
      problems.push(`Bufory zajmują ${Math.round(ramUsed / 1024)} KiB RAM, a jest ${RAM_DATA / 1024} KiB: zmniejsz N.`);
    if (needMask) L.splice(head, 0, ...CL_MASK, '');
    if (needPack) L.splice(head, 0, ...CL_PACK, '');
    if (needFill) L.splice(head, 0, ...CL_FILL, '');
    if (needRnd) L.splice(head, 0, ...CL_RND, '');
    if (needEnum) L.splice(head, 0, ...CL_ENUM, '');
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
    // tabela testów jest w testy.c (generowana z testów przy każdym buildzie): ręczny harness zrobiony z tego
    // pliku też widzi testy dopisane później, a test wyłączony przez #if nie psuje linkowania
    L.push(
      '/* testy z testy.c (tabela jest tam; test wyłączony przez #if ma pusty wpis i jest pomijany) */',
      'extern const cl_test_t cl_test_list[];',
      'extern const int cl_test_count;',
    );
    L.push('', 'int main(void)', '{');
    L.push(...body);
    L.push('  cl_run_tests(cl_test_list, cl_test_count);');
    L.push('  return 0;', '}');
    return { code: L.join('\n') + '\n', problems };
  }
  /**
   * Test table of testy.c (before the user's tests): every TEST(x) declared weak, so a test the preprocessor
   * leaves out (#if 0, #ifdef) gets a null entry, which cl_run_tests skips, instead of a link error.
   */
  function testTable(tests) {
    const L = ['/* CortexLab: tabela testów (cl_main.c: cl_run_tests(cl_test_list, cl_test_count)) */'];
    for (const t of tests) L.push(`void cl_test_${t}(void) __attribute__((weak));`);
    L.push(
      tests.length
        ? `const cl_test_t cl_test_list[] = {\n${tests.map((t) => `  { ${JSON.stringify(t)}, cl_test_${t} }`).join(',\n')}\n};`
        : 'const cl_test_t cl_test_list[1] = { { 0, 0 } };',
      `const int cl_test_count = ${tests.length};`,
    );
    return L.join('\n') + '\n';
  }
  /** Prototype of the reference function: the measured function's prototype under another name. */
  function refProto(proto, func, ref) {
    return String(proto).replace(new RegExp(`\\b${func}(?=\\s*\\()`), ref);
  }

  // typedef nazwy z <stdint.h>/<stddef.h> w kodzie (własne uint32_t): <stdint.h> z cl_harness.h dałby konflikt typów
  const STD_TYPE_RE = /^(u?int(8|16|32|64|ptr|max)_t|u?int_(least|fast)(8|16|32|64)_t|size_t|ptrdiff_t|wchar_t)$/;
  // nazwy z cl_harness.h, których używa kod użytkownika (makra CL_IRQ_PEND, CL_LOG…, intrinsics DSP bez CMSIS)
  const HARNESS_USE_RE = /\b(?:CL_[A-Z][A-Z0-9_]*|SIM_EXTERNAL_WRITE|__SMLAD|__SMUAD|__QADD16|__SSAT|cl_read_q15x2)\b/;
  /**
   * A source file and the variant headers it includes: {own: names of <stdint.h>/<stddef.h> they typedef (own
   * uint32_t), uses: they use something from cl_harness.h}.
   */
  function stdUse(code, hdrs) {
    const own = new Set();
    let uses = false;
    const add = (c) => {
      for (const n of scanOf(c).typedefs) if (STD_TYPE_RE.test(n)) own.add(n);
      uses = uses || HARNESS_USE_RE.test(C.stripComments(c));
    };
    add(code);
    eachHdr(code, hdrs, (h) => add(h.code));
    return { own, uses };
  }
  function prefixed(name, code, cmsis, std) {
    const sc = scanOf(code);
    // własny main() w kodzie: pod inną nazwą (main programu jest w cl_main.c), zamiast „multiple definition”
    const mainDef = sc.funcs.some((f) => f.name === 'main') ? '#define main cl_user_main\n' : '';
    const own = std ? [...std.own].sort() : [];
    // plik z własnymi typami <stdint.h> (także z nagłówka) nie dostaje cl_harness.h (cl_user.h ma typy z <stdint.h>);
    // gdy go używa, w <stdint.h> z cl_harness.h te typy mają inną nazwę (typedef w nagłówku pod #ifndef UINT32_MAX
    // zostałby wtedy pominięty, więc tylko w tym przypadku)
    if (own.length && !std.uses) return `${mainDef}#line 1 "${name}"\n${code}`;
    const inc = own.length
      ? `${own.map((n) => `#define ${n} cl_std_${n}\n`).join('')}#include "cl_harness.h"\n${own.map((n) => `#undef ${n}\n`).join('')}`
      : '#include "cl_harness.h"\n';
    return `${cmsis ? '#define CL_NO_INTRINSICS 1\n' : ''}${inc}${mainDef}#line 1 "${name}"\n${code}`;
  }
  /** The declaration (scanTop item) declares a function named name (not static, not inside an initializer). */
  function declares(T, it, name) {
    for (let k = it.a, d = 0; k < it.b; k++) {
      const v = T[k].v;
      if (d === 0 && (v === '=' || v === 'static' || v === '{')) return false;
      if (d === 0 && T[k].t === 'id' && v === name && T[k + 1] && T[k + 1].v === '(') return true;
      if (v === '(' || v === '[') d++;
      else if (v === ')' || v === ']') d--;
    }
    return false;
  }
  /** word (extern "C", CL_EXTERN_C) put before the declarations at the positions at; it replaces a leading extern. */
  function linkWord(code, at, word) {
    let out = code;
    for (const p of [...at].sort((x, y) => y - x)) {
      // extern "C" extern int f(); nie kompiluje się w g++ („invalid use of 'extern' in linkage specification”)
      const ext = /^extern\s(?!\s*")/.test(out.slice(p, p + 64));
      out = out.slice(0, p) + (ext ? word : word + ' ') + out.slice(ext ? p + 6 : p);
    }
    return out;
  }
  /**
   * C++ file: functions C code calls (measured, reference, used in tests) get extern "C", also on earlier
   * declarations in the file; cl_main.c and testy.c are C and look for the unmangled name. Not for overloads,
   * templates, members, static functions or ones already extern "C". linked (Set): gets the names changed.
   */
  function cppLinkage(code, names, linked) {
    const sc = scanOf(code);
    const T = sc.T;
    const count = new Map();
    for (const f of sc.funcs) count.set(f.name, (count.get(f.name) || 0) + 1);
    const at = new Set();
    for (const f of sc.funcs) {
      if (!names.has(f.name) || f.isStatic || f.externC || f.name === 'main' || count.get(f.name) > 1) continue;
      if (/\btemplate\b|::|\boperator\b/.test(f.sigText || '')) continue;
      at.add(f.s);
      if (linked) linked.add(f.name);
      // deklaracja przed definicją: powiązanie musi być to samo (późniejsze deklaracje dziedziczą pierwsze)
      for (const it of sc.items)
        if (it.kind === 'decl' && it.s < f.s && T[it.a].v !== 'typedef' && declares(T, it, f.name)) at.add(it.s);
    }
    return linkWord(code, at, 'extern "C"');
  }
  const LINK_C = [
    '/* CortexLab: funkcje wołane z C mają tu powiązanie "C", jak ich definicje w plikach C++ (bez zmian w C) */',
    '#ifndef CL_EXTERN_C',
    '#ifdef __cplusplus',
    '#define CL_EXTERN_C extern "C"',
    '#else',
    '#define CL_EXTERN_C extern',
    '#endif',
    '#endif',
  ];
  /**
   * Variant header that a C++ file includes, with declarations of functions that got extern "C" in a C++ file
   * (linked) outside extern "C" { … }: the first declaration decides the linkage, so a C++ one here and the
   * extern "C" definition do not compile ("conflicting declaration … with 'C' linkage"), and other C++ files would
   * call the mangled name. Such declarations get CL_EXTERN_C; line numbers stay. null: nothing to change.
   */
  function linkHeader(code, name, linked) {
    const sc = scanOf(code);
    const T = sc.T;
    const decls = sc.items.filter(
      (it) =>
        it.kind === 'decl' &&
        !it.externC &&
        T[it.a].v !== 'typedef' &&
        !(T[it.a].v === 'extern' && T[it.a + 1] && T[it.a + 1].t === 'str'),
    );
    const at = new Set();
    for (const n of linked) {
      const mine = decls.filter((it) => declares(T, it, n));
      // przeciążenia (różne deklaracje) zostają w C++, jak w cppLinkage
      if (new Set(mine.map((it) => norm(code.slice(it.s, it.e)))).size === 1) for (const it of mine) at.add(it.s);
    }
    if (!at.size) return null;
    return `${LINK_C.join('\n')}\n#line 1 "${name}"\n${linkWord(code, at, 'CL_EXTERN_C')}`;
  }
  // nazwy z <math.h> i <string.h>: testy.c dołącza te nagłówki tylko dla testów, które ich używają (dołączane
  // zawsze psuły kod z globalnymi y1, index albo własnym log2); j0/j1/y0/y1/index nie włączają nagłówka
  const MATH_NAME_RE =
    /^(?:(?:a?(?:sin|cos|tan)h?|atan2|exp2?|expm1|log(?:10|2|1p|b)?|pow|sqrt|cbrt|hypot|fabs|floor|ceil|l?l?round|trunc|fmod|fmin|fmax|fdim|fma|copysign|ldexp|frexp|modf|remainder|remquo|l?l?rint|nearbyint|erfc?|[lt]gamma|nan|scalbl?n|ilogb|nextafter|nexttoward)[fl]?|is(?:nan|inf|finite|normal|greater|greaterequal|less|lessequal|lessgreater|unordered)|signbit|fpclassify|NAN|INFINITY|HUGE_VAL[FL]?|M_\w+|FP_\w+|float_t|double_t)$/;
  const STRING_NAME_RE =
    /^(?:mem(?:cpy|move|set|cmp|chr)|str(?:n?cpy|n?cat|n?cmp|r?chr|str|n?len|c?spn|pbrk|tok|coll|error|n?dup))$/;
  /**
   * #include lines of testy.c before cl_user.h: <math.h>/<string.h> for names the tests use that cl_user.h does not
   * declare. names (Set): names of the code that testy.c sees (cl_user.h, the tests, headers they include); a C
   * library header with one of them comes with that name changed (libcInclude), also one the tests include
   * themselves (it is then here first, and their #include adds nothing). self (Set): names the tests declare
   * themselves (also in headers they include); a renamed one of them: GCC without -Wbuiltin-declaration-mismatch
   * for the rest of testy.c (cl_user.h turns it off for its own declarations).
   */
  function testIncludes(testsCode, hdrText, names, hdrs, self) {
    const words = new Set(C.stripComments(String(testsCode || '')).match(/[A-Za-z_]\w*/g) || []);
    const own = new Set(String(hdrText).match(/[A-Za-z_]\w*/g) || []);
    const uses = (re) => [...words].some((w) => re.test(w) && !own.has(w));
    const inc = [];
    if (uses(MATH_NAME_RE)) inc.push('math.h');
    if (uses(STRING_NAME_RE)) inc.push('string.h');
    if (names && names.size) {
      const reach = libcReach(String(testsCode || ''), hdrs || new Map());
      for (const h of LIBC_ORDER) if (reach.has(h) && !inc.includes(h) && libcClash(h, names).length) inc.push(h);
    }
    const mine = self ? libcRenamed(inc, names).filter((n) => self.has(n)) : [];
    return (
      inc.map((h) => libcInclude(h, names).join('\n') + '\n').join('') +
      (mine.length ? builtinWarn('rest', mine).join('\n') + '\n' : '')
    );
  }

  /** Files for one variant to send to helper */
  /** Files of one variant's build. opts.main(rs, handlers) → {code, problems}: another cl_main.c (e.g. the accuracy
   *  harness of CL.Acc) generated from the same resolved spec, instead of mainC / the manual harness. */
  function variantFiles(variant, spec, testsCode, manualMain, opts) {
    const files = {};
    // plik o nazwie pliku generowanego (stary projekt; import i edytor już na to nie pozwalają): budowany jako
    // user_…, z poprawionymi #include (#line zostawia nazwę z projektu w komunikatach kompilatora)
    const shown = new Map();
    let srcFiles = variant.files || [];
    const ren = srcFiles.filter((f) => RESERVED_RE.test(f.name)).map((f) => f.name);
    if (ren.length) {
      const to = new Map();
      for (const n of ren) {
        let m = 'user_' + n;
        while (srcFiles.some((x) => x.name === m) || [...to.values()].includes(m)) m = 'user_' + m;
        to.set(n, m);
        shown.set(m, n);
      }
      const fixInc = (code) =>
        String(code).replace(/(#\s*include\s*")((?:[^"]*\/)?)([^"/]+)"/g, (m, a, dir, n) =>
          to.has(n) ? `${a}${dir}${to.get(n)}"` : m,
        );
      srcFiles = srcFiles.map((f) => ({ name: to.get(f.name) || f.name, code: fixInc(f.code) }));
      testsCode = fixInc(testsCode || '');
    }
    const rs = resolveSpec(spec, srcFiles, testsCode, '');
    // funkcje wołane z C (pomiar, referencja, testy): w pliku C++ dostają extern "C"
    const cNames = new Set(rs.calls.flatMap((c) => [c.func, String(c.ref || '').trim()]).filter(Boolean));
    const tWords = new Set(C.stripComments(String(testsCode || '')).match(/[A-Za-z_]\w*/g) || []);
    const hdrs = hdrMap(srcFiles);
    const linked = new Set();
    for (const f of srcFiles) {
      if (!SRC_RE.test(f.name)) {
        files[f.name] = f.code;
        continue;
      }
      let code = f.code;
      if (CPP_RE.test(f.name)) {
        const names = new Set(
          scanOf(code)
            .funcs.map((fn) => fn.name)
            .filter((n) => cNames.has(n) || tWords.has(n)),
        );
        if (names.size) code = cppLinkage(code, names, linked);
      }
      const name = shown.get(f.name) || f.name;
      files[f.name] = prefixed(name, code, includesCmsis(f.code, srcFiles), stdUse(f.code, hdrs));
    }
    // nagłówki, które czytają pliki C++: deklaracje funkcji z extern "C" też z powiązaniem "C"
    if (linked.size) {
      const cxxHdrs = new Set();
      for (const f of srcFiles) if (CPP_RE.test(f.name)) eachHdr(f.code, hdrs, (h) => cxxHdrs.add(h.name));
      for (const f of srcFiles)
        if (cxxHdrs.has(f.name)) files[f.name] = linkHeader(f.code, shown.get(f.name) || f.name, linked) || f.code;
    }
    const hdr = buildHeader(srcFiles);
    files['cl_user.h'] = hdr.text;
    rs._visible = hdr.text;
    // cl_user.h dołącza nagłówki kodu; jeśli któryś może wciągnąć CMSIS, harness nie definiuje własnych intrinsics
    const pre = hdr.unknown ? '#define CL_NO_INTRINSICS 1\n' : '';
    const tests = testNames(testsCode);
    // #include nagłówka wariantu, który jest już w cl_user.h, zostaje w testach jako komentarz (bez podwójnych definicji)
    const tcode = hdr.inc.size
      ? String(testsCode).replace(/^([ \t]*#[ \t]*include[ \t]*["<]([^">]+)[">][^\n]*)$/gm, (line, l, p) =>
          hdr.inc.has(base(p)) ? `/* ${l.trim().replace(/\*\//g, '* /')} — już w cl_user.h */` : line,
        )
      : testsCode;
    // tabela testów przed testami (słabe deklaracje): cl_main.c, także ręczny, woła cl_run_tests(cl_test_list, …)
    // nazwy kodu, które widzi testy.c: z cl_user.h, z testów i z nagłówków wariantu, które dołączają testy
    const tNames = new Set([...hdr.names, ...codeNames(String(testsCode || ''), hdrs)]);
    const tSelf = codeNames(String(tcode || ''), hdrs);
    // własne typedef uint32_t itp. w testach albo w nagłówku, który dołączają (a cl_user.h nie): <stdint.h> z
    // cl_harness.h i cl_user.h widzą te typy pod inną nazwą, jak pliki kodu w prefixed()
    const tStd = [...stdUse(String(tcode || ''), hdrs).own].sort();
    const stdOn = tStd.length
      ? `/* CortexLab: ${tStd.join(', ')} z testów — w <stdint.h> pod inną nazwą */\n${tStd.map((n) => `#define ${n} cl_std_${n}\n`).join('')}`
      : '';
    const stdOff = tStd.map((n) => `#undef ${n}\n`).join('');
    files['testy.c'] =
      `${pre}${stdOn}#include "cl_harness.h"\n${testIncludes(testsCode, hdr.text, tNames, hdrs, tSelf)}#include "cl_user.h"\n${stdOff}${testTable(tests)}#line 1 "testy.c"\n${tcode}\n`;
    const handlers = findHandlers(srcFiles);
    // struktura wyniku z polem const (syncCall nie przenosi _retConst): wynik kopiowany przez memcpy
    const env = typeEnv(srcFiles);
    for (const c of rs.calls)
      if (
        c._retKind === 'rec' &&
        !c._retConst &&
        env.funcs.has(c.func) &&
        guessSpec(env.funcs.get(c.func), env)._retConst
      )
        c._retConst = true;
    const gm = opts && opts.main ? opts.main(rs, handlers) : mainC(rs, tests, handlers);
    const main = (!(opts && opts.main) && manualMain) || gm.code;
    files['cl_main.c'] = pre && !/\bCL_NO_INTRINSICS\b/.test(main) ? pre + main : main;
    const problems = gm.problems.slice();
    if (ren.length)
      problems.push(
        `Nazwy plików zajęte przez pliki generowane: ${ren.map((n) => `${n} → ${[...shown].find(([, o]) => o === n)[0]}`).join(', ')} (zmień nazwy w projekcie).`,
      );
    return { files, problems, tests, handlers, irqs: irqTable(handlers), gen: gm };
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
    renameCalls,
    renameCall,
    RESERVED_RE,
    fnIndex,
    trackFuncs,
    renameState,
    acceptRename,
    renameIdent,
    usedNames,
    counterpart,
    crossCheck,
    sigOf,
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
    bufData,
    MAX_LEN,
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
