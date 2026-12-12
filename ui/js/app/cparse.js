/* CortexLab — lekki, tolerancyjny parser C: leksyka, sygnatury funkcji, globalne,
 * drzewo instrukcji z zakresami w źródle (do sugestii i przepisywania kodu). */
(function (CL) {
  'use strict';

  const KW = new Set(
    'auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while _Bool bool'.split(
      ' ',
    ),
  );
  const TYPES = new Set(
    'void char short int long float double signed unsigned _Bool bool int8_t uint8_t int16_t uint16_t int32_t uint32_t int64_t uint64_t size_t ptrdiff_t q7_t q15_t q31_t q63_t float32_t float64_t intptr_t uintptr_t'.split(
      ' ',
    ),
  );
  const QUAL = new Set([
    'const',
    'volatile',
    'static',
    'extern',
    'inline',
    'register',
    'restrict',
    '__restrict',
    '__inline',
    '__STATIC_INLINE',
    'CL_NOINLINE',
    'CL_KEEP',
  ]);
  const OPS = [
    '>>=',
    '<<=',
    '...',
    '->',
    '++',
    '--',
    '<<',
    '>>',
    '<=',
    '>=',
    '==',
    '!=',
    '&&',
    '||',
    '+=',
    '-=',
    '*=',
    '/=',
    '%=',
    '&=',
    '^=',
    '|=',
  ];

  function lex(src) {
    const T = [];
    let i = 0,
      line = 1;
    const n = src.length;
    while (i < n) {
      const c = src[i];
      if (c === '\n') {
        line++;
        i++;
        continue;
      }
      if (c === ' ' || c === '\t' || c === '\r') {
        i++;
        continue;
      }
      if (c === '/' && src[i + 1] === '/') {
        while (i < n && src[i] !== '\n') i++;
        continue;
      }
      if (c === '/' && src[i + 1] === '*') {
        i += 2;
        while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
          if (src[i] === '\n') line++;
          i++;
        }
        i += 2;
        continue;
      }
      if (c === '#') {
        // preprocessor line (with continuations)
        const s = i,
          l0 = line;
        while (i < n && src[i] !== '\n') {
          if (src[i] === '\\' && src[i + 1] === '\n') {
            i += 2;
            line++;
            continue;
          }
          i++;
        }
        T.push({ t: 'pp', v: src.slice(s, i), s, e: i, line: l0 });
        continue;
      }
      if (c === '"' || c === "'") {
        const s = i;
        i++;
        while (i < n && src[i] !== c) {
          if (src[i] === '\\') i++;
          i++;
        }
        i++;
        T.push({ t: c === '"' ? 'str' : 'chr', v: src.slice(s, i), s, e: i, line });
        continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        const s = i;
        while (i < n && /[A-Za-z0-9_]/.test(src[i])) i++;
        T.push({ t: 'id', v: src.slice(s, i), s, e: i, line });
        continue;
      }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1]))) {
        const s = i;
        if (c === '0' && /[xX]/.test(src[i + 1])) {
          i += 2;
          while (i < n && /[0-9a-fA-F]/.test(src[i])) i++;
        } else {
          while (i < n && /[0-9.]/.test(src[i])) i++;
          if (/[eE]/.test(src[i])) {
            i++;
            if (/[+-]/.test(src[i])) i++;
            while (i < n && /[0-9]/.test(src[i])) i++;
          }
        }
        while (i < n && /[uUlLfF]/.test(src[i])) i++;
        T.push({ t: 'num', v: src.slice(s, i), s, e: i, line });
        continue;
      }
      let op = c;
      for (const o of OPS)
        if (src.startsWith(o, i)) {
          op = o;
          break;
        }
      T.push({ t: 'op', v: op, s: i, e: i + op.length, line });
      i += op.length;
    }
    return T;
  }

  function lineOf(src, off) {
    let l = 1;
    for (let i = 0; i < off && i < src.length; i++) if (src[i] === '\n') l++;
    return l;
  }
  function matchClose(T, i) {
    const o = T[i].v,
      c = o === '(' ? ')' : o === '[' ? ']' : '}';
    let d = 0;
    for (let k = i; k < T.length; k++) {
      if (T[k].t !== 'op') continue;
      if (T[k].v === o) d++;
      else if (T[k].v === c) {
        d--;
        if (d === 0) return k;
      }
    }
    return T.length - 1;
  }

  function parseParam(txt) {
    txt = txt.trim();
    if (!txt || txt === 'void') return null;
    const isConst = /\bconst\b/.test(txt.split('*')[0]) || /^const\b/.test(txt);
    const arr = /\[[^\]]*\]\s*$/.test(txt);
    const ptr = (txt.match(/\*/g) || []).length + (arr ? 1 : 0);
    const clean = txt.replace(/\[[^\]]*\]/g, ' ').replace(/\*/g, ' * ');
    const toks = clean.split(/\s+/).filter(Boolean);
    let name = toks[toks.length - 1];
    if (!/^[A-Za-z_]\w*$/.test(name) || TYPES.has(name) || name === '*') name = '';
    const base = toks.filter((t) => t !== name && t !== '*' && !QUAL.has(t)).join(' ');
    return { text: txt, name, base, ptr, isConst, restrict: /\brestrict\b|__restrict/.test(txt) };
  }

  // typy liczbowe znane bez definicji w kodzie (stdint, CMSIS, stddef, stdbool); rozmiary jak w arm-none-eabi
  const NAMED_TYPES = {
    float32_t: 'f32',
    float64_t: 'f64',
    int8_t: 'i8',
    q7_t: 'i8',
    uint8_t: 'u8',
    int16_t: 'i16',
    q15_t: 'i16',
    uint16_t: 'u16',
    int32_t: 'i32',
    q31_t: 'i32',
    uint32_t: 'u32',
    int64_t: 'i64',
    q63_t: 'i64',
    uint64_t: 'u64',
    int_least8_t: 'i8',
    uint_least8_t: 'u8',
    int_least16_t: 'i16',
    uint_least16_t: 'u16',
    int_least32_t: 'i32',
    uint_least32_t: 'u32',
    int_fast32_t: 'i32',
    uint_fast32_t: 'u32',
    int_least64_t: 'i64',
    uint_least64_t: 'u64',
    int_fast64_t: 'i64',
    uint_fast64_t: 'u64',
    size_t: 'u32',
    ssize_t: 'i32',
    ptrdiff_t: 'i32',
    intptr_t: 'i32',
    uintptr_t: 'u32',
    bool: 'u8',
    _Bool: 'u8',
  };
  const ARITH_KW = new Set(['signed', 'unsigned', 'char', 'short', 'int', 'long', 'float', 'double']);
  /** Numeric category (f32, i16, u64…) of a type spelling such as "unsigned long" or "q15_t"; null if unknown. */
  function elemType(base) {
    const toks = String(base)
      .replace(/\b(const|volatile|restrict|__restrict__|__restrict|register|static|extern|inline)\b/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!toks.length) return null;
    if (toks.length === 1 && Object.prototype.hasOwnProperty.call(NAMED_TYPES, toks[0])) return NAMED_TYPES[toks[0]];
    if (!toks.every((t) => ARITH_KW.has(t))) return null;
    const n = (w) => toks.filter((t) => t === w).length;
    if (n('double')) return 'f64'; // także long double (8 bajtów na ARM)
    if (n('float')) return 'f32';
    const uns = n('unsigned') > 0;
    if (n('char')) return uns ? 'u8' : n('signed') ? 'i8' : 'u8'; // char na ARM jest bez znaku
    if (n('short')) return uns ? 'u16' : 'i16';
    if (n('long') >= 2) return uns ? 'u64' : 'i64';
    return uns ? 'u32' : 'i32';
  }

  /** Source text without comments (string and character literals are kept). */
  function stripComments(s) {
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '"' || c === "'") {
        const st = i;
        for (i++; i < s.length && s[i] !== c && s[i] !== '\n'; i++) if (s[i] === '\\') i++;
        out += s.slice(st, i + 1);
      } else if (c === '/' && s[i + 1] === '/') {
        while (i < s.length && s[i] !== '\n') i++;
        if (i < s.length) out += '\n';
      } else if (c === '/' && s[i + 1] === '*') {
        const end = s.indexOf('*/', i + 2);
        const body = end < 0 ? s.slice(i) : s.slice(i, end + 2);
        out += body.includes('\n') ? '\n'.repeat(body.split('\n').length - 1) : ' ';
        i = end < 0 ? s.length : end + 1;
      } else out += c;
    }
    return out;
  }

  /** Preprocessor directive: {dir, name?, path?, sys?, body?, expr?}. */
  function ppInfo(text) {
    const t = stripComments(text).replace(/\\\r?\n/g, ' ');
    const m = t.match(/^\s*#\s*([A-Za-z_]\w*)?\s*([\s\S]*)$/);
    if (!m) return { dir: '' };
    const dir = m[1] || '',
      rest = m[2].trim();
    if (dir === 'include' || dir === 'include_next') {
      const p = rest.match(/^([<"])([^>"]*)[>"]/);
      return { dir: 'include', sys: !!p && p[1] === '<', path: p ? p[2].trim() : null };
    }
    if (dir === 'define') {
      const d = rest.match(/^([A-Za-z_]\w*)(\([^)]*\))?\s*([\s\S]*)$/);
      return d ? { dir, name: d[1], params: d[2] || null, body: d[3].trim() } : { dir };
    }
    if (dir === 'undef' || dir === 'ifdef' || dir === 'ifndef') return { dir, name: (rest.match(/^\w+/) || [''])[0] };
    return { dir, expr: rest };
  }

  // ---- declarations: specifier + declarators (typedef, struct/enum, variables, parameters)
  const STORAGE = new Set([
    'typedef',
    'static',
    'extern',
    'inline',
    '__inline',
    '__inline__',
    'register',
    'auto',
    '_Thread_local',
    '__thread',
    '__extension__',
    '_Noreturn',
    'noreturn',
    '__forceinline',
    'CL_KEEP',
    'CL_NOINLINE',
    '__STATIC_INLINE',
    '__STATIC_FORCEINLINE',
  ]);
  const TQUAL = new Set([
    'const',
    'volatile',
    'restrict',
    '__restrict',
    '__restrict__',
    '__RESTRICT',
    '_Atomic',
    '__IO',
    '__I',
    '__O',
    '__IM',
    '__OM',
    '__IOM',
    '__packed',
    '__PACKED',
  ]);
  const BUILTIN = new Set([
    'void',
    'char',
    'short',
    'int',
    'long',
    'float',
    'double',
    'signed',
    'unsigned',
    '_Bool',
    'bool',
    '_Complex',
    '__int128',
  ]);
  const attrLike = (T, k) =>
    T[k] &&
    T[k].t === 'id' &&
    /^(__\w+|_Alignas|alignas|CL_[A-Z_]+)$/.test(T[k].v) &&
    !STORAGE.has(T[k].v) &&
    !TQUAL.has(T[k].v) &&
    T[k + 1] &&
    T[k + 1].v === '(';

  /** One declarator in tokens [a, b): name, pointer depth, array dimensions, function/function-pointer. */
  function parseDeclarator(T, a, b, src) {
    const d = { name: '', ptr: 0, dims: [], fn: false, fnptr: false, arrptr: false, a, s: T[a] ? T[a].s : 0, e: 0 };
    let k = a,
      eq = -1;
    for (let j = a, depth = 0; j < b; j++) {
      const v = T[j].t === 'op' ? T[j].v : '';
      if (v === '(' || v === '[' || v === '{') depth++;
      else if (v === ')' || v === ']' || v === '}') depth--;
      else if (v === '=' && depth === 0) {
        eq = j;
        break;
      }
    }
    const end = eq >= 0 ? eq : b;
    d.init = eq >= 0;
    d.end = end; // token index after the declarator (before "=")
    d.e = end > a ? T[end - 1].e : d.s;
    while (k < end) {
      const t = T[k];
      if (t.v === '*') {
        d.ptr++;
        k++;
      } else if (TQUAL.has(t.v) || STORAGE.has(t.v)) {
        if (t.v === 'const' && d.ptr) d.cptr = true; // float *const p
        k++;
      } else if (attrLike(T, k)) k = matchClose(T, k + 1) + 1;
      else if (t.v === '(') {
        // (*name)(...) albo (*name)[...]
        const c = matchClose(T, k);
        const inner = parseDeclarator(T, k + 1, c, src);
        d.name = inner.name;
        d.dims = inner.dims;
        const after = T[c + 1];
        if (inner.ptr > 0 && after && after.v === '(') {
          d.fnptr = true;
          d.ptr = inner.ptr;
        } else if (inner.ptr > 0 && after && after.v === '[') {
          d.arrptr = true;
          d.ptr = inner.ptr - 1 + d.ptr;
          for (let j = c + 1; j < end && T[j].v === '['; ) {
            const cc = matchClose(T, j);
            d.dims.push(src.slice(T[j].e, T[cc].s).trim());
            j = cc + 1;
          }
          d.dims.unshift(''); // wskaźnik na tablicę = tablica tablic bez pierwszego wymiaru
        } else {
          d.ptr += inner.ptr;
          d.fn = inner.fn;
        }
        return d;
      } else if (t.t === 'id') {
        d.name = t.v;
        k++;
        break;
      } else break;
    }
    while (k < end) {
      const t = T[k];
      if (t.v === '[') {
        const c = matchClose(T, k);
        d.dims.push(src.slice(T[k].e, T[c].s).trim());
        k = c + 1;
      } else if (attrLike(T, k)) {
        k = matchClose(T, k + 1) + 1; // int a __attribute__((unused)): atrybut, nie lista parametrów
      } else if (t.v === '(') {
        if (d.dims.length) break;
        d.fn = true;
        k = matchClose(T, k) + 1;
      } else {
        if (t.v === ':') d.bits = true; // pole bitowe
        k++;
      }
    }
    return d;
  }

  /**
   * Declaration in tokens [a, b) (without the final ";"): storage class, type specifier and declarators.
   * Returns {typedef, storage, quals, kw, tag, body: [open, close] | null, builtin, tname, specEnd, decls}.
   */
  function parseDecl(T, a, b, src) {
    const r = { storage: [], quals: [], kw: null, tag: null, body: null, builtin: [], tname: null, specEnd: a };
    let k = a,
      seen = false;
    while (k < b) {
      const t = T[k];
      if (t.t === 'pp') k++;
      else if (t.t === 'str' && r.storage[r.storage.length - 1] === 'extern')
        k++; // extern "C"
      else if (t.v === '[' && T[k + 1] && T[k + 1].v === '[')
        k = matchClose(T, k) + 1; // [[gnu::…]]
      else if (STORAGE.has(t.v)) {
        r.storage.push(t.v);
        k++;
      } else if (TQUAL.has(t.v)) {
        r.quals.push(t.v);
        k++;
      } else if (attrLike(T, k) || (!seen && t.t === 'id' && !BUILTIN.has(t.v) && T[k + 1] && T[k + 1].v === '('))
        k = matchClose(T, k + 1) + 1; // __attribute__((…)), ALIGN(4)…
      else if (!seen && (t.v === 'struct' || t.v === 'union' || t.v === 'enum')) {
        r.kw = t.v;
        r.kwAt = k;
        seen = true;
        k++;
        while (attrLike(T, k)) k = matchClose(T, k + 1) + 1;
        if (T[k] && T[k].t === 'id') r.tag = T[k++].v;
        while (attrLike(T, k)) k = matchClose(T, k + 1) + 1;
        if (T[k] && T[k].v === '{' && k < b) {
          const c = matchClose(T, k);
          r.body = [k, c];
          k = c + 1;
          while (attrLike(T, k)) k = matchClose(T, k + 1) + 1;
        }
        r.specLast = k - 1;
      } else if (t.t === 'id' && BUILTIN.has(t.v) && (!seen || r.builtin.length)) {
        r.builtin.push(t.v);
        seen = true;
        k++;
      } else if (t.t === 'id' && !seen) {
        r.tname = t.v;
        seen = true;
        k++;
      } else break;
    }
    r.typedef = r.storage.includes('typedef');
    r.specEnd = k;
    r.decls = [];
    let s = k;
    for (let j = k, depth = 0; j <= b; j++) {
      const v = j < b && T[j].t === 'op' ? T[j].v : '';
      if (v === '(' || v === '[' || v === '{') depth++;
      else if (v === ')' || v === ']' || v === '}') depth--;
      if (j === b || (v === ',' && depth === 0)) {
        if (j > s) r.decls.push(parseDeclarator(T, s, j, src));
        s = j + 1;
      }
    }
    return r;
  }

  /** Type of a parameter or return type written as text ("const struct pt *p", "float*"): parseDecl result. */
  function typeOf(text) {
    const src = stripComments(String(text));
    const T = lex(src);
    const r = parseDecl(T, 0, T.length, src);
    r.T = T;
    r.src = src;
    r.decl = r.decls[0] || { name: '', ptr: 0, dims: [], fn: false, fnptr: false };
    return r;
  }

  /** Identifiers used in tokens [a, b): plain names and struct/union/enum tags as "tag:name". */
  function refsIn(T, a, b, out) {
    out = out || new Set();
    for (let k = a; k < b; k++) {
      const t = T[k];
      if (t.t !== 'id' || KW.has(t.v)) {
        if (
          t.t === 'id' &&
          (t.v === 'struct' || t.v === 'union' || t.v === 'enum') &&
          T[k + 1] &&
          T[k + 1].t === 'id'
        ) {
          out.add('tag:' + T[k + 1].v);
          k++;
        }
        continue;
      }
      out.add(t.v);
    }
    return out;
  }

  // ---- top level: functions and globals
  // słowa w typie wyniku, które nie są typem: klasa pamięci, inline, atrybuty (bez nich zostaje sam typ)
  const RET_DROP = new Set([...STORAGE].concat(['__inline__', 'CL_NOINLINE', 'CL_KEEP']));
  /** Return type tokens [a, b) without storage words, attributes ([[…]], __attribute__((…))) and extern "C". */
  function retOf(T, a, b) {
    const out = [];
    for (let k = a; k < b; k++) {
      const t = T[k];
      if (t.t === 'pp' || t.t === 'str') continue;
      if (t.v === '[' && T[k + 1] && T[k + 1].v === '[') k = matchClose(T, k);
      else if (attrLike(T, k) || ((t.v === 'alignas' || t.v === '_Alignas') && T[k + 1] && T[k + 1].v === '('))
        k = matchClose(T, k + 1);
      else if (t.t === 'id' && RET_DROP.has(t.v) && t.v !== 'typedef') continue;
      else out.push(t.v);
    }
    return out;
  }
  const joinToks = (v) =>
    v
      .join(' ')
      .replace(/\s*\*\s*/g, '*')
      .trim();
  /**
   * Parameters of a function from the text between its parentheses. Preprocessor lines inside the list
   * (#ifdef WITH_GAIN … #endif) are left out of the parameters; each parameter keeps the directives just
   * before it in `pp`, so that a caller who knows the macros can tell which parameters are compiled.
   */
  function parseParams(ptxt) {
    if (!/^[ \t]*#/m.test(ptxt)) return splitTop(ptxt).map(parseParam).filter(Boolean);
    let clean = '';
    const marks = [];
    const lines = ptxt.replace(/\\\r?\n/g, ' ').split('\n');
    lines.forEach((l, li) => {
      if (/^[ \t]*#/.test(l)) marks.push({ at: clean.length, text: l.trim() });
      else clean += l + (li < lines.length - 1 ? '\n' : '');
    });
    const out = [];
    let at = 0,
      prev = -1; // początek tekstu poprzedniego parametru
    for (const piece of splitTop(clean)) {
      // dyrektywa należy do parametru, przed którego tekstem stoi (ta za tekstem, przed przecinkiem: do następnego)
      const s = at + piece.length - piece.trimStart().length;
      at += piece.length + 1; // przecinek
      const p = parseParam(piece);
      if (!p) continue;
      const pp = marks.filter((m) => m.at > prev && m.at <= s).map((m) => m.text);
      prev = s;
      if (pp.length) p.pp = pp;
      out.push(p);
    }
    return out;
  }
  // typy, które w wywołaniu bez prototypu (definicja K&R) przechodzą jako int albo double
  const KNR_PROMOTE = { f32: 'double', i8: 'int', u8: 'int', i16: 'int', u16: 'int' };
  /**
   * Old-style (K&R) definition starting at token a, whose first parameter declaration ends at `;` (token b):
   * "int sum(a, n) const int *a; int n; { … }". Returns {name, nameAt, ret, params, sigEnd (offset after the
   * last declaration), open (token of "{")} or null. Parameters get the types a call without a prototype
   * passes (float → double, char/short → int), so the prototype made from them matches the definition.
   */
  function knrDef(T, a, b, src) {
    let n = -1;
    for (let k = a, d = 0; k < b; k++) {
      const v = T[k].t === 'op' ? T[k].v : '';
      if (d === 0 && T[k].t === 'id' && !KW.has(T[k].v) && T[k + 1] && T[k + 1].v === '(') {
        n = k;
        break;
      }
      if (v === '(' || v === '[') d++;
      else if (v === ')' || v === ']') d--;
    }
    if (n < 0) return null;
    const c = matchClose(T, n + 1);
    if (c + 1 >= b || T[c + 1].t !== 'id') return null;
    const ids = [];
    for (let k = n + 2; k < c; k++) {
      const want = (k - n - 2) % 2 === 0;
      if (want ? T[k].t !== 'id' || KW.has(T[k].v) || TYPES.has(T[k].v) : T[k].v !== ',') return null;
      if (want) ids.push(T[k].v);
    }
    if (!ids.length) return null;
    // deklaracje parametrów aż do "{"
    const decls = [[c + 1, b]];
    let j = b;
    while (T[j + 1] && T[j + 1].v !== '{') {
      let e = j + 1;
      while (e < T.length && T[e].v !== ';' && T[e].v !== '{' && T[e].v !== '}' && T[e].t !== 'pp') e++;
      if (!T[e] || T[e].v !== ';' || decls.length > ids.length + 2) return null;
      decls.push([j + 1, e]);
      j = e;
    }
    if (!T[j + 1]) return null;
    const types = new Map();
    for (const [da, db] of decls) {
      const r = parseDecl(T, da, db, src);
      const spec = r.specEnd > da ? src.slice(T[da].s, T[r.specEnd - 1].e) : 'int';
      for (const dd of r.decls) if (dd.name) types.set(dd.name, spec + ' ' + src.slice(dd.s, dd.e));
    }
    const params = ids.map((id) => {
      const p = parseParam(types.get(id) || 'int ' + id);
      const pr = !p.ptr && KNR_PROMOTE[elemType(p.base)];
      return pr ? parseParam(pr + ' ' + id) : p;
    });
    return { name: T[n].v, nameAt: n, ret: joinToks(retOf(T, a, n)), params, sigEnd: T[j].e, open: j + 1 };
  }
  /**
   * Tokens without the code of #if branches that cannot be read together. A group #if … #else … #endif whose branch
   * has unbalanced braces or parentheses (a function header with "{" in each branch, a dead "#if 0" fragment) keeps
   * only one branch: the one that certainly compiles (#if 1, #ifdef of a macro defined above), else the one that
   * likely compiles (#ifndef X / #else after #ifdef X of a macro this file does not define, as the harness assumes),
   * else the first one that may compile. Without this every function after such a group would be read as part of the
   * body. Balanced groups stay whole (the harness decides which branch counts, with the macros of all files).
   * Directives stay.
   */
  function ppFilter(T) {
    if (!T.some((t) => t.t === 'pp' && /^#\s*if/.test(t.v))) return T;
    const defs = new Set(),
      stack = [],
      groups = [];
    // 3: kompiluje się na pewno, 2: raczej tak, 1: nie wiadomo, 0.5: raczej nie, 0: na pewno nie
    const isDef = (n) => (defs.has(n) ? 3 : /^__/.test(n) ? 1 : 0.5);
    const not = (v) => (v === 1 ? 1 : v === 3 ? 0 : v === 0.5 ? 2 : 3);
    const cond = (p) => {
      if (p.dir === 'ifdef' || p.dir === 'elifdef') return isDef(p.name);
      if (p.dir === 'ifndef' || p.dir === 'elifndef') return not(isDef(p.name));
      const e = String(p.expr || '')
        .replace(/\s+/g, '')
        .replace(/^\((.*)\)$/, '$1');
      if (/^0+[uUlL]*$/.test(e)) return 0;
      if (/^[1-9]\d*[uUlL]*$/.test(e)) return 3;
      const m = e.match(/^(!?)defined\(?([A-Za-z_]\w*)\)?$/);
      if (m) return m[1] ? not(isDef(m[2])) : isDef(m[2]);
      return 1;
    };
    const elseOf = (br) => (br.every((b) => b.v === 0) ? 3 : br.every((b) => b.v <= 0.5) ? 2 : 1);
    T.forEach((t, i) => {
      if (t.t !== 'pp') return;
      const p = ppInfo(t.v);
      const top = stack[stack.length - 1];
      if (p.dir === 'define' && p.name) defs.add(p.name);
      else if (p.dir === 'undef') defs.delete(p.name);
      else if (p.dir === 'if' || p.dir === 'ifdef' || p.dir === 'ifndef') stack.push({ br: [{ at: i, v: cond(p) }] });
      else if (top && /^(elif|elifdef|elifndef|else)$/.test(p.dir))
        top.br.push({ at: i, v: p.dir === 'else' ? elseOf(top.br) : cond(p) });
      else if (top && p.dir === 'endif') {
        top.end = i;
        groups.push(stack.pop());
      }
    });
    const drop = new Uint8Array(T.length);
    // grupy wewnętrzne kończą się wcześniej, więc są już rozstrzygnięte, gdy liczymy nawiasy zewnętrznej
    for (const g of groups) {
      const range = (k) => [g.br[k].at + 1, k + 1 < g.br.length ? g.br[k + 1].at : g.end];
      const unbalanced = g.br.some((b, k) => {
        const [a, e] = range(k);
        let br = 0,
          pa = 0;
        for (let j = a; j < e; j++) {
          if (drop[j] || T[j].t !== 'op') continue;
          const v = T[j].v;
          if (v === '{') br++;
          else if (v === '}') br--;
          else if (v === '(') pa++;
          else if (v === ')') pa--;
        }
        return br !== 0 || pa !== 0;
      });
      if (!unbalanced) continue;
      let keep = -1;
      g.br.forEach((b, k) => {
        if (b.v > 0 && (keep < 0 || b.v > g.br[keep].v)) keep = k;
      });
      g.br.forEach((b, k) => {
        if (k === keep) return;
        const [a, e] = range(k);
        for (let j = a; j < e; j++) if (T[j].t !== 'pp') drop[j] = 1;
      });
    }
    return drop.some((x) => x) ? T.filter((t, i) => !drop[i]) : T;
  }

  function scanTop(src) {
    const T = ppFilter(lex(src));
    const funcs = [],
      globals = [],
      typedefs = [],
      items = []; // elementy najwyższego poziomu po kolei: pp, func, decl (zakresy tokenów [a, b))
    let i = 0,
      stmtStart = 0,
      pd = 0, // głębokość nawiasów () w bieżącej deklaracji
      externC = 0; // otwarte bloki extern "C" { … } (przezroczyste: ich zawartość jest najwyższym poziomem)
    const addFunc = (f) => {
      items.push({ kind: 'func', a: stmtStart, b: f.close + 1, fi: funcs.length });
      funcs.push(f);
      i = f.close + 1;
      stmtStart = i;
      pd = 0;
    };
    while (i < T.length) {
      const t = T[i];
      if (t.t === 'pp') {
        if (pd > 0) {
          i++; // #ifdef w liście parametrów: część deklaracji
          continue;
        }
        items.push({ kind: 'pp', a: i, b: i + 1, s: t.s, e: t.e, text: t.v, line: t.line });
        i++;
        stmtStart = i;
        continue;
      }
      if (t.t === 'op' && (t.v === '(' || t.v === ')')) {
        pd = Math.max(0, pd + (t.v === '(' ? 1 : -1));
        i++;
        continue;
      }
      if (t.t === 'op' && t.v === '}' && externC > 0 && pd === 0) {
        externC--; // koniec extern "C" { … }
        i++;
        stmtStart = i;
        continue;
      }
      if (t.t === 'op' && t.v === '{') {
        if (pd > 0) {
          i = matchClose(T, i) + 1;
          continue;
        }
        // extern "C" { … }: zawartość jak bez bloku (nagłówki z #ifdef __cplusplus)
        if (i >= 2 && T[i - 1].t === 'str' && T[i - 2].v === 'extern' && stmtStart === i - 2) {
          externC++;
          i++;
          stmtStart = i;
          continue;
        }
        // struct/enum/function body at depth 0
        // function definition?  ... id ( ... ) {
        const k = i - 1;
        if (k >= stmtStart && T[k].v === ')') {
          let d = 0,
            p = k;
          for (; p >= stmtStart; p--) {
            if (T[p].v === ')') d++;
            else if (T[p].v === '(') {
              d--;
              if (d === 0) break;
            }
          }
          let nameAt = p - 1,
            po = p, // nawiasy parametrów
            pc = k,
            retToks = null;
          // funkcja zwracająca wskaźnik na funkcję: int (*getop(int k))(int, int) { … }
          if (T[nameAt] && T[nameAt].v === ')' && p - 1 > stmtStart) {
            let q = p - 1;
            for (let dd = 0; q >= stmtStart; q--) {
              if (T[q].v === ')') dd++;
              else if (T[q].v === '(') {
                dd--;
                if (dd === 0) break;
              }
            }
            let nm = -1;
            for (let j = q + 1, dd = 0; j < p - 1; j++) {
              if (dd === 0 && T[j].t === 'id' && T[j + 1] && T[j + 1].v === '(') {
                nm = j;
                break;
              }
              if (T[j].v === '(' || T[j].v === '[') dd++;
              else if (T[j].v === ')' || T[j].v === ']') dd--;
            }
            if (q >= stmtStart && nm > 0) {
              nameAt = nm;
              po = nm + 1;
              pc = matchClose(T, po);
              retToks = retOf(T, stmtStart, q).concat(
                ['('],
                T.slice(q + 1, nm).map((x) => x.v),
                T.slice(pc + 1, p - 1).map((x) => x.v),
                [')'],
                T.slice(p, k + 1).map((x) => x.v),
              );
            }
          }
          const nameTok = T[nameAt];
          if (nameTok && nameTok.t === 'id' && !KW.has(nameTok.v)) {
            const close = matchClose(T, i);
            const raw = T.slice(stmtStart, nameAt).filter((x) => x.t !== 'pp');
            const ptxt = stripComments(src.slice(T[po].e, T[pc].s));
            const start = raw.length ? raw[0].s : nameTok.s;
            addFunc({
              name: nameTok.v,
              ret: joinToks(retToks || retOf(T, stmtStart, nameAt)) || 'int',
              isStatic: raw.some((x) => x.v === 'static'),
              params: parseParams(ptxt),
              s: start,
              sigEnd: T[pc].e,
              bodyS: T[i].s,
              bodyE: T[close].e,
              open: i,
              close,
              line: nameTok.line,
              sigText: src.slice(start, T[k].e),
              externC: externC > 0 || raw.some((x, j) => x.v === 'extern' && raw[j + 1] && raw[j + 1].t === 'str'),
            });
            continue;
          }
        }
        // blok, który nie należy do deklaracji (struct/union/enum, inicjalizator): definicja, której parser nie
        // rozpoznał; to, co za nim, jest już następną deklaracją
        const close = matchClose(T, i);
        let partOfDecl = false;
        for (let j = stmtStart, d = 0; j < i; j++) {
          const v = T[j].v;
          if (v === '(' || v === '[') d++;
          else if (v === ')' || v === ']') d--;
          else if (d === 0 && (v === '=' || v === 'struct' || v === 'union' || v === 'enum' || v === 'class'))
            partOfDecl = true;
        }
        i = close + 1;
        if (!partOfDecl) {
          if (T[i] && T[i].v === ';') i++;
          stmtStart = i;
        }
        continue;
      }
      if (t.t === 'op' && t.v === ';' && pd === 0) {
        const kr = knrDef(T, stmtStart, i, src);
        if (kr) {
          const close = matchClose(T, kr.open);
          const nameTok = T[kr.nameAt];
          const start = T[stmtStart].s;
          addFunc({
            name: kr.name,
            ret: kr.ret || 'int',
            isStatic: T.slice(stmtStart, kr.nameAt).some((x) => x.v === 'static'),
            params: kr.params,
            s: start,
            sigEnd: kr.sigEnd,
            bodyS: T[kr.open].s,
            bodyE: T[close].e,
            open: kr.open,
            close,
            line: nameTok.line,
            sigText: `${kr.ret || 'int'} ${kr.name}(${kr.params.map((p) => p.text).join(', ') || 'void'})`,
            knr: true,
            externC: externC > 0,
          });
          continue;
        }
      }
      if (t.t === 'op' && t.v === ';') {
        const toks = T.slice(stmtStart, i);
        if (toks.length) items.push({ kind: 'decl', a: stmtStart, b: i, s: toks[0].s, e: t.e, externC: externC > 0 });
        if (toks.length && toks[0].v === 'typedef') typedefs.push(toks[toks.length - 1].v);
        else if (toks.length) parseGlobal(src, toks, globals);
        i++;
        stmtStart = i;
        pd = 0;
        continue;
      }
      i++;
    }
    return { T, funcs, globals, typedefs, items, src };
  }
  function splitTop(s) {
    const out = [];
    let d = 0,
      cur = '';
    for (const ch of s) {
      if ('([{'.includes(ch)) d++;
      if (')]}'.includes(ch)) d--;
      if (ch === ',' && d === 0) {
        out.push(cur);
        cur = '';
      } else cur += ch;
    }
    if (cur.trim()) out.push(cur);
    return out;
  }
  /** Global variables of a declaration (tokens without the final ";"): one entry per declarator (int a, *p = &a;),
   *  also pointers to functions (void (*cb)(void);). Prototypes and type-only declarations give none. Entries of one
   *  declaration share text, s and e (the whole declaration). */
  function parseGlobal(src, toks, out) {
    if (toks.some((t) => t.t === 'pp')) toks = toks.filter((t) => t.t !== 'pp');
    if (!toks.length) return;
    const d = parseDecl(toks, 0, toks.length, src);
    if (d.typedef || !d.decls.length) return; // typedef, sama definicja struct/union/enum
    const txt = src.slice(toks[0].s, toks[toks.length - 1].e);
    const spec = toks.slice(0, d.specEnd).map((t) => t.v);
    for (const dc of d.decls) {
      if (!dc.name || (dc.fn && !dc.fnptr)) continue; // prototyp: int f(int);
      const dt = toks.slice(dc.a, dc.end).map((t) => t.v);
      out.push({
        name: dc.name,
        text: txt,
        s: toks[0].s,
        e: toks[toks.length - 1].e + 1,
        line: toks[0].line,
        isStatic: spec.includes('static'),
        isConst: (spec.includes('const') && !dc.ptr) || !!dc.cptr,
        isVolatile: spec.includes('volatile') || dt.includes('volatile'),
        isExtern: spec.includes('extern'),
        isArray: dc.dims.length > 0,
        isFnPtr: !!dc.fnptr,
        base: d.kw ? '' : spec.filter((v) => TYPES.has(v) || v === 'unsigned').join(' '),
        hasInit: !!dc.init,
      });
    }
  }

  // ---- statement parser over a token range (function body)
  function Parser(T, src) {
    this.T = T;
    this.src = src;
  }
  Parser.prototype.stmt = function (i) {
    const T = this.T,
      t = T[i];
    if (!t) return null;
    if (t.v === '{') {
      const c = matchClose(T, i);
      const items = [];
      let k = i + 1;
      while (k < c) {
        const s = this.stmt(k);
        if (!s) break;
        items.push(s);
        k = s.ei + 1;
      }
      return { type: 'block', si: i, ei: c, items };
    }
    if (t.v === 'for') {
      const o = i + 1,
        c = matchClose(T, o);
      const semis = [];
      let d = 0;
      for (let k = o + 1; k < c; k++) {
        if ('([{'.includes(T[k].v)) d++;
        else if (')]}'.includes(T[k].v)) d--;
        else if (T[k].v === ';' && d === 0) semis.push(k);
      }
      const body = this.stmt(c + 1);
      return {
        type: 'for',
        si: i,
        ei: body ? body.ei : c,
        init: [o + 1, semis[0] - 1],
        cond: [semis[0] + 1, semis[1] - 1],
        step: [semis[1] + 1, c - 1],
        body,
      };
    }
    if (t.v === 'while') {
      const o = i + 1,
        c = matchClose(T, o);
      const body = this.stmt(c + 1);
      return { type: 'while', si: i, ei: body ? body.ei : c, cond: [o + 1, c - 1], body };
    }
    if (t.v === 'do') {
      const body = this.stmt(i + 1);
      const w = body.ei + 1;
      const o = w + 1,
        c = matchClose(T, o);
      return { type: 'do', si: i, ei: c + 1, cond: [o + 1, c - 1], body };
    }
    if (t.v === 'if') {
      const o = i + 1,
        c = matchClose(T, o);
      const th = this.stmt(c + 1);
      let el = null,
        ei = th ? th.ei : c;
      if (T[ei + 1] && T[ei + 1].v === 'else') {
        el = this.stmt(ei + 2);
        ei = el ? el.ei : ei + 1;
      }
      return { type: 'if', si: i, ei, cond: [o + 1, c - 1], then: th, else: el };
    }
    if (t.v === 'switch') {
      const o = i + 1,
        c = matchClose(T, o);
      const body = this.stmt(c + 1);
      return { type: 'switch', si: i, ei: body.ei, cond: [o + 1, c - 1], body };
    }
    if (t.t === 'pp') return { type: 'pp', si: i, ei: i };
    // expression / declaration / return / break...
    let k = i,
      d = 0;
    for (; k < T.length; k++) {
      const v = T[k].v;
      if ('([{'.includes(v) && T[k].t === 'op') d++;
      else if (')]}'.includes(v) && T[k].t === 'op') d--;
      else if (v === ';' && d === 0) break;
      if (d < 0) {
        k--;
        break;
      }
    }
    const kind =
      t.v === 'return'
        ? 'return'
        : t.v === 'break'
          ? 'break'
          : t.v === 'continue'
            ? 'continue'
            : t.v === 'goto'
              ? 'goto'
              : isDecl(T, i)
                ? 'decl'
                : 'expr';
    return { type: kind, si: i, ei: k };
  };
  function isDecl(T, i) {
    let k = i;
    while (T[k] && QUAL.has(T[k].v)) k++;
    const t = T[k];
    if (!t || t.t !== 'id') return false;
    if (TYPES.has(t.v) || t.v === 'struct' || t.v === 'unsigned' || t.v === 'signed') return true;
    // typedef name followed by identifier or *
    const n = T[k + 1];
    return (
      !!n &&
      (n.t === 'id' ||
        (n.v === '*' && T[k + 2] && T[k + 2].t === 'id' && T[k + 3] && ['=', ';', ',', '['].includes(T[k + 3].v)))
    );
  }

  function parseFunc(scan, f) {
    const P = new Parser(scan.T, null);
    return P.stmt(f.open);
  }
  function walk(node, fn, parent) {
    if (!node) return;
    fn(node, parent);
    for (const k of ['items']) if (node[k]) node[k].forEach((c) => walk(c, fn, node));
    for (const k of ['body', 'then', 'else']) if (node[k]) walk(node[k], fn, node);
  }

  // token helpers
  function toks(T, r) {
    return r && r[0] <= r[1] ? T.slice(r[0], r[1] + 1) : [];
  }
  function text(src, T, si, ei) {
    return src.slice(T[si].s, T[ei].e);
  }
  function assigned(T, si, ei) {
    // identifiers modified in token range
    const out = new Set();
    for (let k = si; k <= ei; k++) {
      const t = T[k];
      if (t.t !== 'op') continue;
      if (['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='].includes(t.v)) {
        const p = T[k - 1];
        if (p && p.t === 'id') {
          out.add(p.v);
        } else if (p && p.v === ']') {
          let d = 0,
            q = k - 1;
          for (; q > si; q--) {
            if (T[q].v === ']') d++;
            else if (T[q].v === '[') {
              d--;
              if (d === 0) break;
            }
          }
          if (T[q - 1] && T[q - 1].t === 'id') out.add(T[q - 1].v + '[]');
        }
      }
      if (t.v === '++' || t.v === '--') {
        if (T[k - 1] && T[k - 1].t === 'id') out.add(T[k - 1].v);
        if (T[k + 1] && T[k + 1].t === 'id') out.add(T[k + 1].v);
      }
    }
    return out;
  }
  function idents(T, si, ei) {
    const s = new Set();
    for (let k = si; k <= ei; k++) if (T[k].t === 'id' && !KW.has(T[k].v)) s.add(T[k].v);
    return s;
  }
  function has(T, si, ei, v) {
    for (let k = si; k <= ei; k++) if (T[k].v === v) return true;
    return false;
  }
  function hasCall(T, si, ei) {
    for (let k = si; k < ei; k++) if (T[k].t === 'id' && !KW.has(T[k].v) && T[k + 1].v === '(') return true;
    return false;
  }

  // canonical for: for (int i = A; i < N; i++)
  function canonicalFor(T, src, f) {
    const it = toks(T, f.init),
      ct = toks(T, f.cond),
      st = toks(T, f.step);
    if (!it.length || !ct.length || !st.length) return null;
    let decl = '',
      k = 0;
    while (k < it.length && (TYPES.has(it[k].v) || QUAL.has(it[k].v) || it[k].v === 'unsigned')) {
      decl += it[k].v + ' ';
      k++;
    }
    const v = it[k];
    if (!v || v.t !== 'id' || !it[k + 1] || it[k + 1].v !== '=') return null;
    const start = src.slice(it[k + 2].s, it[it.length - 1].e);
    if (ct[0].v !== v.v || !['<', '<='].includes(ct[1] && ct[1].v)) return null;
    const limit = src.slice(ct[2].s, ct[ct.length - 1].e);
    const stS = st.map((x) => x.v).join('');
    if (![v.v + '++', '++' + v.v, v.v + '+=1', v.v + '=' + v.v + '+1'].includes(stS)) return null;
    return { v: v.v, decl: decl.trim(), start, limit, op: ct[1].v };
  }

  CL.C = {
    lex,
    scanTop,
    parseFunc,
    walk,
    parseParam,
    elemType,
    splitTop,
    matchClose,
    lineOf,
    toks,
    text,
    assigned,
    idents,
    has,
    hasCall,
    canonicalFor,
    stripComments,
    ppInfo,
    parseDecl,
    parseDeclarator,
    typeOf,
    refsIn,
    TYPES,
    KW,
    QUAL,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
