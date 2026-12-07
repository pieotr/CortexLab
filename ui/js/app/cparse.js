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

  function elemType(base) {
    const b = base.replace(/\b(signed)\b/g, '').trim();
    if (/^(float|float32_t)$/.test(b)) return 'f32';
    if (/^(double|float64_t|long double)$/.test(b)) return 'f64';
    if (/^(int16_t|q15_t|short|short int)$/.test(b)) return 'i16';
    if (/^(uint16_t|unsigned short)$/.test(b)) return 'u16';
    if (/^(int8_t|q7_t|char)$/.test(b)) return 'i8';
    if (/^(uint8_t|unsigned char)$/.test(b)) return 'u8';
    if (/^(uint32_t|unsigned|unsigned int|unsigned long|size_t|uintptr_t)$/.test(b)) return 'u32';
    if (/^(int32_t|q31_t|int|long|long int|intptr_t|ptrdiff_t)$/.test(b)) return 'i32';
    return null;
  }

  // ---- top level: functions and globals
  function scanTop(src) {
    const T = lex(src);
    const funcs = [],
      globals = [],
      typedefs = [];
    let i = 0,
      stmtStart = 0;
    while (i < T.length) {
      const t = T[i];
      if (t.t === 'pp') {
        i++;
        stmtStart = i;
        continue;
      }
      if (t.t === 'op' && t.v === '{') {
        // struct/enum/function body at depth 0
        // function definition?  ... id ( ... ) {
        const k = i - 1;
        if (k >= 0 && T[k].v === ')') {
          let d = 0,
            p = k;
          for (; p >= stmtStart; p--) {
            if (T[p].v === ')') d++;
            else if (T[p].v === '(') {
              d--;
              if (d === 0) break;
            }
          }
          const nameTok = T[p - 1];
          if (nameTok && nameTok.t === 'id' && !KW.has(nameTok.v)) {
            const close = matchClose(T, i);
            const retToks = T.slice(stmtStart, p - 1).filter((x) => x.t !== 'pp');
            const ret = retToks
              .map((x) => x.v)
              .join(' ')
              .replace(/\s*\*\s*/g, '*');
            const ptxt = src.slice(T[p].e, T[k].s);
            const params = splitTop(ptxt).map(parseParam).filter(Boolean);
            funcs.push({
              name: nameTok.v,
              ret: ret.replace(/\b(static|inline|__inline|CL_NOINLINE|CL_KEEP|extern)\b/g, '').trim() || 'int',
              isStatic: /\bstatic\b/.test(ret),
              params,
              s: retToks.length ? retToks[0].s : nameTok.s,
              sigEnd: T[k].e,
              bodyS: T[i].s,
              bodyE: T[close].e,
              open: i,
              close,
              line: nameTok.line,
              sigText: src.slice(retToks.length ? retToks[0].s : nameTok.s, T[k].e),
            });
            i = close + 1;
            stmtStart = i;
            continue;
          }
        }
        i = matchClose(T, i) + 1;
        continue;
      }
      if (t.t === 'op' && t.v === ';') {
        const toks = T.slice(stmtStart, i);
        if (toks.length && toks[0].v === 'typedef') typedefs.push(toks[toks.length - 1].v);
        else if (toks.length) parseGlobal(src, toks, globals);
        i++;
        stmtStart = i;
        continue;
      }
      i++;
    }
    return { T, funcs, globals, typedefs };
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
  function parseGlobal(src, toks, out) {
    // skip prototypes: id ( ... ) without '='
    const eq = toks.findIndex((t) => t.v === '=');
    const head = eq >= 0 ? toks.slice(0, eq) : toks;
    if (head.some((t) => t.v === '(')) return;
    if (
      head.some((t) => t.v === 'struct' || t.v === 'enum' || t.v === 'union') &&
      !head.some((t) => t.t === 'id' && !KW.has(t.v) && !TYPES.has(t.v))
    )
      return;
    const ids = head.filter((t) => t.t === 'id' && !KW.has(t.v) && !TYPES.has(t.v) && !QUAL.has(t.v));
    if (!ids.length) return;
    const nameT = ids[ids.length - 1];
    const txt = src.slice(toks[0].s, toks[toks.length - 1].e);
    const quals = head.map((t) => t.v);
    out.push({
      name: nameT.v,
      text: txt,
      s: toks[0].s,
      e: toks[toks.length - 1].e + 1,
      line: toks[0].line,
      isStatic: quals.includes('static'),
      isConst: quals.includes('const') && !head.some((t) => t.v === '*'),
      isVolatile: quals.includes('volatile'),
      isExtern: quals.includes('extern'),
      isArray: head.some((t) => t.v === '['),
      base: head
        .filter((t) => (t.t === 'id' && TYPES.has(t.v)) || t.v === 'unsigned')
        .map((t) => t.v)
        .join(' '),
      hasInit: eq >= 0,
    });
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
    TYPES,
    KW,
    QUAL,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
