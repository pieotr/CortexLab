/* CortexLab — sugestie optymalizacji (reguły offline). Każda reguła: wykrycie wzorca w źródle
 * (+ opcjonalnie dane z profilu) i transformacja tekstu, która staje się nowym wariantem. */
(function (CL) {
  'use strict';
  const C = CL.C,
    U = CL.U;

  function applyEdits(src, edits) {
    edits.sort((a, b) => b.s - a.s);
    let out = src;
    for (const e of edits) out = out.slice(0, e.s) + e.t + out.slice(e.e);
    return out;
  }
  function lineIndent(src, off) {
    const ls = src.lastIndexOf('\n', off - 1) + 1;
    return (src.slice(ls).match(/^[ \t]*/) || [''])[0];
  }
  function reindent(text, ind) {
    const lines = text.replace(/^\n+|\s+$/g, '').split('\n');
    const min = Math.min(...lines.filter((l) => l.trim()).map((l) => (l.match(/^[ \t]*/) || [''])[0].length));
    return lines.map((l) => (l.trim() ? ind + l.slice(Number.isFinite(min) ? min : 0) : '')).join('\n');
  }
  function bodyRange(scan, body) {
    const T = scan.T;
    if (body.type === 'block') return [T[body.si].e, T[body.ei].s];
    return [T[body.si].s, T[body.ei].e];
  }
  function substVar(src, scan, s, e, v, c, rename) {
    // replace loop var tokens with (v + c) and rename accumulators
    const edits = [];
    for (let i = 0; i < scan.T.length; i++) {
      const t = scan.T[i];
      if (t.s < s || t.e > e || t.t !== 'id') continue;
      // a member with the name of the variable (p[i].i, q->acc) is not the variable
      const p = scan.T[i - 1];
      if (p && (p.v === '.' || p.v === '->')) continue;
      if (t.v === v && c) {
        const n = scan.T[i + 1];
        const bare = p && p.v === '[' && n && n.v === ']';
        edits.push({ s: t.s, e: t.e, t: bare ? `${v} + ${c}` : `(${v} + ${c})` });
      } else if (rename && rename[t.v]) edits.push({ s: t.s, e: t.e, t: rename[t.v] });
    }
    return applyEdits(
      src,
      edits.map((x) => ({ s: x.s, e: x.e, t: x.t })),
    ).slice(s, e + edits.reduce((a, x) => a + x.t.length - (x.e - x.s), 0));
  }
  /** Declared type of a local variable, parameter or global (null when unknown, a pointer or volatile: a volatile
   *  variable must keep its accesses). */
  function declType(scan, src, fn, name, globals) {
    const T = scan.T;
    for (const p of fn.params) if (p.name === name) return p.ptr ? null : p.base;
    for (let k = fn.open; k <= fn.close; k++) {
      if (T[k].t === 'id' && T[k].v === name && T[k + 1] && ['=', ';', ','].includes(T[k + 1].v)) {
        let j = k - 1;
        const ty = [];
        while (j > fn.open && T[j].t === 'id' && (C.TYPES.has(T[j].v) || C.QUAL.has(T[j].v) || /_t$/.test(T[j].v))) {
          if (T[j].v === 'volatile') return null;
          if (!C.QUAL.has(T[j].v)) ty.unshift(T[j].v);
          j--;
        }
        if (!ty.length) {
          // "float a = 0, acc = 0;" — walk back to statement start
          let q = k;
          while (q > fn.open && T[q].v !== ';' && T[q].v !== '{' && T[q].v !== '}') q--;
          q++;
          while (T[q] && C.QUAL.has(T[q].v)) {
            if (T[q].v === 'volatile') return null;
            q++;
          }
          if (T[q] && (C.TYPES.has(T[q].v) || /_t$/.test(T[q].v)))
            return T[q].v + (T[q + 1] && C.TYPES.has(T[q + 1].v) ? ' ' + T[q + 1].v : '');
          return null;
        }
        return ty.join(' ');
      }
    }
    // a global of the file (int total; … total += x[i])
    const g = globals && (scan.globals || []).find((x) => x.name === name);
    const head = g ? g.text.split('=')[0] : '';
    if (g && g.base && !g.isArray && !g.isVolatile && !/\*/.test(head)) return g.base;
    return null;
  }
  const DOUBLE_FN = /^(sqrt|fabs|sin|cos|tan|exp|log|log10|pow|atan|atan2|floor|ceil|fmod|round)$/;
  const zeroFor = (t) => (/float|float32_t/.test(t || '') ? '0.0f' : /double|float64_t/.test(t || '') ? '0.0' : '0');
  const isFloatT = (t) => /\b(float|float32_t)\b/.test(t || '');

  /** Core the advice is written for: ctx.core is a timing model or its id; without one, Cortex-M4F (the default). */
  function coreOf(c) {
    if (c && typeof c === 'object') return c;
    const CORES = (CL.Timing && CL.Timing.CORES) || {};
    return CORES[c] || CORES.m4;
  }
  const cname = (k) => 'Cortex-' + (k.short || k.id || 'M4F');
  /** Can two pointer parameters point at the same object under C's strict aliasing (GCC and clang from -O2)?
   *  Different element types cannot, except char types and signed/unsigned variants of one type. */
  function mayAlias(a, b) {
    const k = (p) => {
      const t = C.elemType(p.base || '');
      if (!t || /^[iu]8$/.test(t) || /\bvoid\b|\bchar\b/.test(p.base || '')) return '*';
      return t.replace(/^[iu]/, 'i');
    };
    const x = k(a),
      y = k(b);
    return x === '*' || y === '*' || x === y;
  }

  /**
   * Source with "restrict" added to the pointer parameters of fn that do not have it, edited in place in the
   * parameter list: comments, #if lines and the other parameters stay as written. Each declaration of a parameter
   * gets it (with #if inside the list a parameter can be declared once per branch). "float *x" →
   * "float *restrict x", "float x[]" → "float x[restrict]". C++ has no "restrict": there it is "__restrict".
   * null when no declaration could be changed.
   */
  function addRestrict(src, T, fn, cpp) {
    const want = new Set(fn.params.filter((p) => p.ptr === 1 && p.name && !p.restrict).map((p) => p.name));
    if (!want.size) return null;
    const kw = cpp ? '__restrict' : 'restrict';
    const pc = T.findIndex((t) => t.e === fn.sigEnd && t.v === ')');
    if (pc < 0) return null;
    let po = pc;
    for (let d = 0; po >= 0; po--) {
      if (T[po].t !== 'op') continue;
      if (T[po].v === ')') d++;
      else if (T[po].v === '(' && --d === 0) break;
    }
    if (po < 0) return null;
    const ins = []; // [offset, text]
    const QUALS = new Set(['const', 'volatile']);
    for (let k = po + 1, d = 0; k < pc; k++) {
      const t = T[k];
      if (t.t === 'op' && (t.v === '(' || t.v === '[')) d++;
      else if (t.t === 'op' && (t.v === ')' || t.v === ']')) d--;
      if (d !== 0 || t.t !== 'id' || !want.has(t.v)) continue;
      const nx = T[k + 1];
      if (!nx || nx.t !== 'op' || ![',', ')', '['].includes(nx.v)) continue;
      let j = k - 1;
      while (j > po && T[j].t === 'id' && QUALS.has(T[j].v)) j--;
      if (T[j].t === 'op' && T[j].v === '*') ins.push([t.s, kw + ' ']);
      else if (nx.v === '[') {
        const after = T[k + 2];
        ins.push([nx.e, after && after.v === ']' ? kw : kw + ' ']);
      }
    }
    if (!ins.length) return null;
    let out = src;
    for (const [at, text] of ins.sort((a, b) => b[0] - a[0])) out = out.slice(0, at) + text + out.slice(at);
    return out;
  }

  function analyzeFile(file, ctx) {
    const src = file.code,
      scan = C.scanTop(src),
      T = scan.T,
      out = [];
    const core = ctx.core || coreOf(),
      cn = cname(core);
    const v6m = core.arch === 'v6m';
    const cpp = /\.(cc|cpp|cxx|hpp|hh)$/i.test(file.name);
    const cyc = (n) => U.plw(n, 'cykl', 'cykle', 'cykli');
    /** Constant trip count of a canonical loop (numbers or simple #define), else 0. */
    const tripOf = (canon) => {
      const num = (x) => {
        x = (x || '').trim();
        const m = new RegExp('^\\s*#\\s*define\\s+' + x.replace(/\W/g, '') + '\\s+\\(?(\\d+)\\)?\\s*$', 'm').exec(src);
        return /^\d+$/.test(x) ? +x : /^[A-Za-z_]\w*$/.test(x) && m ? +m[1] : NaN;
      };
      const n = num(canon.limit) - num(canon.start) + (canon.op === '<=' ? 1 : 0);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    // a function or macro of the user named like a <math.h> function (round, log…) is not the double one: its
    // name with "f" would call another function
    let own = null;
    const ownFn = (name) => {
      own =
        own ||
        new Set([
          ...ctx.files
            .flatMap((f) => (/\.(c|cc|cpp|cxx|h|hh|hpp)$/i.test(f.name) ? C.scanTop(f.code).funcs : []))
            .map((f) => f.name),
          ...(String(ctx.allCode || '').match(/^[ \t]*#[ \t]*define[ \t]+[A-Za-z_]\w*/gm) || []).map((m) =>
            m.split(/\s+/).pop(),
          ),
        ]);
      return own.has(name);
    };
    // a variable declared volatile anywhere in the code: "volatile int x", "volatile int a, x;" (not the next
    // parameter after a volatile one: f(volatile uint32_t *reg, int n))
    const isVolatile = (x) =>
      new RegExp('\\bvolatile\\b[^;{}(),]*\\b' + x + '\\b').test(ctx.allCode || src) ||
      new RegExp('\\bvolatile\\b[^;{}()]*\\b' + x + '\\b[^;{}()]*;').test(ctx.allCode || src);
    for (const fn of scan.funcs) {
      const root = C.parseFunc(scan, fn);
      const fnText = src.slice(fn.bodyS, fn.bodyE);
      const usesDouble = /\b(double|float64_t)\b/.test(fn.sigText + fnText) && !ctx.preferDouble;
      const floatNames = new Set(fn.params.filter((p) => isFloatT(p.base)).map((p) => p.name));
      for (let k = fn.open; k <= fn.close; k++)
        if (T[k].t === 'id' && isFloatT(T[k].v) && T[k + 1] && T[k + 1].t === 'id') floatNames.add(T[k + 1].v);
      const usesFloat = floatNames.size > 0 || /\bfloat\b/.test(fn.sigText);
      // ---- loops
      C.walk(root, (node) => {
        if (node.type !== 'for' || !node.body) return;
        const canon = C.canonicalFor(T, src, node);
        const bs = node.body.si,
          be = node.body.ei;
        const hasJump =
          C.has(T, bs, be, 'break') ||
          C.has(T, bs, be, 'continue') ||
          C.has(T, bs, be, 'return') ||
          C.has(T, bs, be, 'goto');
        const innerLoop = C.has(T, bs, be, 'for') || C.has(T, bs, be, 'while');
        // a static local in the body is one object for all iterations: copies of the body would get one each
        const hasStatic = C.has(T, bs, be, 'static');
        const asg = C.assigned(T, bs, be);
        // the rewrites test the limit once per 2 or 4 iterations: it must not change in the body and must not be a
        // call (sizeof is a constant)
        // also memory the limit reads (*pn, p->n, n[0]) must not be written in the body, a volatile limit must be
        // read as often as before, and a function called in the body may change a global limit
        const lim = canon ? canon.limit.replace(/\bsizeof\s*\((?:[^()]|\([^()]*\))*\)/g, '1').trim() : '';
        const limIds = lim.replace(/(\.|->)\s*[A-Za-z_]\w*/g, '').match(/[A-Za-z_]\w*/g) || [];
        const limDeref = /\[|->|(^|[^\w\s)\]]\s*)\*/.test(lim);
        const scalarLocal = (x) =>
          fn.params.some((p) => p.name === x && !p.ptr) || (!!declType(scan, src, fn, x, false) && !isPtrLocal(x));
        const isPtrLocal = (x) => new RegExp('\\*\\s*' + x + '\\s*[=;,)]').test(fnText);
        const constName = (x) =>
          new RegExp('^[ \\t]*#[ \\t]*define[ \\t]+' + x + '[ \\t]+\\(?[-+\\w. ]*\\)?[ \\t]*$', 'm').test(
            ctx.allCode || src,
          ) || new RegExp('\\benum\\b[^;{]*\\{[^}]*\\b' + x + '\\b').test(ctx.allCode || src);
        const limitOk =
          canon &&
          !/[A-Za-z_]\w*\s*\(/.test(canon.limit.replace(/\bsizeof\s*\(/g, '(')) &&
          limIds.every((x) => !asg.has(x)) &&
          !limIds.some(isVolatile) &&
          !(limDeref && [...asg].some((x) => x.endsWith('[]') || !scalarLocal(x))) &&
          !(C.hasCall(T, bs, be) && limIds.some((x) => !scalarLocal(x) && !constName(x)));
        // a loop variable declared before the loop keeps its type and its final value (it may be used after the loop)
        const initV = canon ? (canon.decl ? `${canon.decl} ` : '') + `${canon.v} = ${canon.start};` : '';
        const line = T[node.si].line;
        const forS = T[node.si].s,
          forE = T[node.ei].e;
        const ind = lineIndent(src, forS),
          in1 = ind + '    ',
          in2 = in1 + '    ';
        const stmts = node.body.type === 'block' ? node.body.items : [node.body];
        // --- (1) accumulation chain
        if (canon && limitOk && !hasJump && !innerLoop && !hasStatic && !asg.has(canon.v)) {
          const accs = [];
          for (const st of stmts) {
            if (st.type !== 'expr') continue;
            const t0 = T[st.si],
              t1 = T[st.si + 1];
            if (t0.t === 'id' && t1 && (t1.v === '+=' || t1.v === '-=') && t0.v !== canon.v) accs.push(t0.v);
          }
          const uniq = [...new Set(accs)];
          // a function called in the body may read the accumulator: a global, or a local whose address is taken;
          // with partial sums it would see another value
          const bodyCall = C.hasCall(T, bs, be);
          const local = (a) => fn.params.some((p) => p.name === a) || !!declType(scan, src, fn, a, false);
          const seen = (a) => new RegExp('&\\s*' + a + '\\b').test(fnText) || (bodyCall && !local(a));
          const okAcc = uniq.filter((a) => {
            if (seen(a)) return false;
            let uses = 0,
              asTarget = 0;
            for (let k = bs; k <= be; k++)
              if (T[k].t === 'id' && T[k].v === a) {
                uses++;
                if (T[k + 1] && (T[k + 1].v === '+=' || T[k + 1].v === '-=')) asTarget++;
              }
            return uses === asTarget;
          });
          // an accumulator of unknown type stays as it is (the copies of the body still add to it in order)
          const typed = okAcc.map((a) => [a, declType(scan, src, fn, a, true)]).filter((x) => x[1]);
          okAcc.length = 0;
          okAcc.push(...typed.map((x) => x[0]));
          const types = typed.map((x) => x[1]);
          const trip = tripOf(canon);
          // floating accumulators: float, or double on a core that computes double in hardware
          const dblAcc = types.some((t) => /\b(double|float64_t)\b/.test(t || ''));
          const fpAcc = dblAcc || types.some(isFloatT);
          // a double literal or a double math function in the body promotes the sum to double
          const bodyDbl =
            !ctx.preferDouble &&
            T.slice(bs, be + 1).some(
              (t, j) =>
                (t.t === 'num' && /[.eE]/.test(t.v) && !/^0x/i.test(t.v) && !/[fFlL]$/.test(t.v)) ||
                (t.t === 'id' && DOUBLE_FN.test(t.v) && T[bs + j + 1] && T[bs + j + 1].v === '('),
            );
          const hwFp = dblAcc || bodyDbl ? core.hasDP : core.hasFPU;
          // a 16-bit MAC: SMLAD exists only with the DSP extension (M4, M7, M33, M55)
          const isQ15Mac =
            core.hasDSP &&
            okAcc.length === 1 &&
            stmts.length === 1 &&
            /^(int32_t|q31_t|int|long|uint32_t)$/.test(types[0] || '') &&
            q15Pattern(T, stmts[0], canon.v, fn);
          if (isQ15Mac) {
            const { a, b, acc } = isQ15Mac;
            const repl = `{   /* CortexLab: SMLAD — 2 mnożenia 16×16 + akumulacja w 1 instrukcji */\n${in1}${initV}\n${in1}for (; ${canon.v} + 1 ${canon.op} ${canon.limit}; ${canon.v} += 2) {\n${in2}${acc} = (${types[0]})__SMLAD((uint32_t)cl_read_q15x2(&${a}[${canon.v}]), (uint32_t)cl_read_q15x2(&${b}[${canon.v}]), (uint32_t)${acc});\n${in1}}\n${in1}for (; ${canon.v} ${canon.op} ${canon.limit}; ${canon.v}++) {\n${reindent(src.slice(...bodyRange(scan, node.body)), in2)}\n${in1}}\n${ind}}`;
            out.push({
              rule: 'smlad',
              impact: core.mve ? 'średni' : 'duży',
              fn: fn.name,
              line,
              file: file.name,
              title: `SIMD: SMLAD zamiast pojedynczych MAC w ${fn.name}()`,
              why:
                `Pętla mnoży liczby 16-bitowe (q15) i sumuje do 32 bitów. Instrukcja <code>SMLAD</code> z rozszerzenia DSP (${cn} je ma) robi <b>dwa mnożenia 16×16 i dwa dodawania w jednej instrukcji</b>, a jeden <code>LDR</code> wczytuje od razu dwie próbki. GCC i clang biorą tu zwykle <code>SMLABB</code>: jedno mnożenie na instrukcję. Wynik jest identyczny, z dokładnością do przepełnienia 32-bitowego.` +
                (core.mve
                  ? ` <br><b>Uwaga:</b> na ${cn} clang z <code>-O2</code> sam wektoryzuje taką pętlę instrukcjami Helium (<code>VMLAVA</code>, 8 mnożeń naraz) i wtedy wersja z SMLAD jest kilka razy wolniejsza. GCC z <code>-O2</code> tej pętli nie wektoryzuje. Porównaj oba warianty swoim kompilatorem.`
                  : ''),
              code: applyEdits(src, [{ s: forS, e: forE, t: repl }]),
            });
          } else if (okAcc.length && okAcc.length < 4 && (!fpAcc || hwFp) && !(trip && trip <= 8) && !v6m) {
            // 4 or more accumulators are already independent chains; software floating point has no latency to hide
            // (each += is a library call); a short constant loop is unrolled by the compiler itself; Cortex-M0/M0+
            // has 8 low registers: extra accumulators go to the stack (measured: slower)
            const K = 4;
            const rename = [];
            const decls = [];
            for (let c = 1; c < K; c++) {
              const m = {};
              okAcc.forEach((a, i) => {
                let nm = a + c;
                while (new RegExp('\\b' + nm + '\\b').test(src)) nm += '_';
                m[a] = nm;
              });
              rename.push(m);
            }
            okAcc.forEach((a, i) =>
              decls.push(`${types[i]} ${rename.map((m) => m[a] + ' = ' + zeroFor(types[i])).join(', ')};`),
            );
            const [bS, bE] = bodyRange(scan, node.body);
            const copies = [];
            const hasDecl = stmts.some((x) => x.type === 'decl'); // lokalne deklaracje: każda kopia we własnym bloku
            for (let c = 0; c < K; c++) {
              const body = substVar(src, scan, bS, bE, canon.v, c, c ? rename[c - 1] : null);
              copies.push(hasDecl ? `${in2}{\n${reindent(body, in2 + '    ')}\n${in2}}` : reindent(body, in2));
            }
            const combine = okAcc.map((a) => `${in1}${a} += ${rename.map((m) => m[a]).join(' + ')};`).join('\n');
            const repl = `{   /* CortexLab: unroll ×${K} + ${K} niezależne akumulatory */\n${in1}${initV}\n${in1}${decls.join('\n' + in1)}\n${in1}for (; ${canon.v} + ${K - 1} ${canon.op} ${canon.limit}; ${canon.v} += ${K}) {\n${copies.join('\n')}\n${in1}}\n${combine}\n${in1}for (; ${canon.v} ${canon.op} ${canon.limit}; ${canon.v}++) {\n${reindent(src.slice(bS, bE), in2)}\n${in1}}\n${ind}}`;
            // the chain instruction: acc += a * b becomes a fused multiply-add (GCC and clang contract it by default)
            const mac = stmts.some((st) => C.has(T, st.si, st.ei, '*'));
            const sfx = dblAcc ? '.F64' : '';
            const op = (mac ? 'VFMA' : 'VADD') + sfx;
            const lat = dblAcc ? (mac ? core.dpMacLat : core.dpAddLat) : mac ? core.fpMacLat : core.fpAddLat;
            const occ = (dblAcc ? (mac ? core.dpMacOcc : core.dpAddOcc) : mac ? core.fpMacOcc : 1) || 1;
            // liczby całkowite (model czasu): M3 MLA 2 cykle także bez zależności, M55 wynik MLA po 2 cyklach
            const intChain =
              mac && core.mlaCycles > 1
                ? `Dla liczb całkowitych <code>ADD</code> daje wynik w następnym cyklu, a <code>MLA</code> zajmuje na ${cn} ${core.mlaCycles} cykle także bez zależności, więc łańcuch nie czeka dłużej niż trwa sama instrukcja: zysk to głównie ${K}× rzadszy licznik i skok`
                : mac && core.id === 'm55' && core.mulLat > 1
                  ? `Na ${cn} <code>MLA</code> daje wynik po ${core.mulLat} cyklach, więc w jednym łańcuchu każda iteracja na niego czeka; ${K} niezależne akumulatory to usuwają, a pętla ${K}× rzadziej płaci za licznik i skok`
                  : `Dla liczb całkowitych <code>ADD</code> i <code>MLA</code> dają wynik w następnym cyklu, więc sam łańcuch nie czeka: zysk to głównie ${K}× rzadszy licznik i skok`;
            const chain = !fpAcc
              ? `${intChain}${core.dual ? ` oraz równoległe wykonanie niezależnych dodawań (${cn} wykonuje dwie instrukcje naraz)` : ''}.`
              : occ > 1
                ? `Na ${cn} <code>${op}</code> daje wynik po ${lat} ${lat === 1 ? 'cyklu' : 'cyklach'} i zajmuje FPU na ${occ} ${cyc(occ)}, więc kolejne ${op} i tak czekają: akumulatory skrócą tu głównie narzut pętli (licznik, porównanie, skok) i pozwolą grupować odczyty.`
                : `Na ${cn} <code>${op}</code> daje wynik po ${lat} ${lat === 1 ? 'cyklu' : 'cyklach'}, ale FPU przyjmuje nową instrukcję co cykl, więc ${K} niezależne łańcuchy liczą się równolegle. Do tego pętla ${K}× rzadziej płaci za licznik i skok.`;
            out.push({
              rule: 'acc',
              impact: fpAcc && okAcc.length === 1 && !trip ? 'duży' : 'średni',
              fn: fn.name,
              line,
              file: file.name,
              title: `Rozbij łańcuch akumulacji „${okAcc.join(', ')}” na ${K} niezależne akumulatory`,
              why:
                `Każde <code>${okAcc[0]} += …</code> musi czekać na wynik poprzedniego. ${chain}` +
                (trip
                  ? ` Pętla ma stałą liczbę iteracji (${trip}): clang zwykle rozwija ją sam w całości i wtedy ta zmiana niewiele da albo spowolni kod. GCC z <code>-O2</code> tego nie robi.`
                  : '') +
                (fpAcc
                  ? ` <br><b>Uwaga:</b> to zmienia kolejność dodawania liczb zmiennoprzecinkowych, więc wynik może się różnić na ostatnich bitach. Sprawdzisz to w zakładce Testy (ULP). Bez <code>-ffast-math</code> kompilator nie zrobi tego sam.`
                  : ''),
              code: applyEdits(src, [{ s: forS, e: forE, t: repl }]),
            });
          } else if (
            !okAcc.length &&
            stmts.length <= 6 &&
            !C.hasCall(T, bs, be) &&
            !(trip && trip <= 8) &&
            !(!core.hasFPU && [...C.idents(T, bs, be)].some((x) => floatNames.has(x)))
          ) {
            // --- (2) plain unroll (not a short constant loop: the compiler unrolls it itself; not software float:
            //     the library calls dwarf the loop overhead)
            const K = 4;
            const [bS, bE] = bodyRange(scan, node.body);
            const hasDecl = stmts.some((x) => x.type === 'decl');
            const copies = [];
            for (let c = 0; c < K; c++) {
              const body = substVar(src, scan, bS, bE, canon.v, c, null);
              copies.push(hasDecl ? `${in2}{\n${reindent(body, in2 + '    ')}\n${in2}}` : reindent(body, in2));
            }
            const repl = `{   /* CortexLab: unroll ×${K} */\n${in1}${initV}\n${in1}for (; ${canon.v} + ${K - 1} ${canon.op} ${canon.limit}; ${canon.v} += ${K}) {\n${copies.join('\n')}\n${in1}}\n${in1}for (; ${canon.v} ${canon.op} ${canon.limit}; ${canon.v}++) {\n${reindent(src.slice(bS, bE), in2)}\n${in1}}\n${ind}}`;
            out.push({
              rule: 'unroll',
              impact: v6m ? 'mały' : 'średni',
              fn: fn.name,
              line,
              file: file.name,
              title: `Rozwiń pętlę ×${K} w ${fn.name}()`,
              why: `Każda iteracja płaci narzut: inkrementację licznika, porównanie i skok wstecz (${
                v6m
                  ? `na ${cn} wykonany skok kosztuje ${1 + core.branchP} cykle`
                  : core.mve
                    ? `${cn} może zamiast skoku użyć pętli sprzętowej LE, wtedy zostaje licznik i obsługa adresów`
                    : core.dual
                      ? `${cn} przewiduje skoki, więc sam skok jest tani, ale licznik i porównanie zajmują miejsca w parach instrukcji`
                      : '1+P, czyli 2–4 cykle, bo potok trzeba ponownie napełnić'
              }). Ręczne rozwinięcie ×${K} dzieli ten narzut przez ${K} kosztem większego kodu. Daje też kompilatorowi więcej niezależnych instrukcji do przestawienia pod potok. GCC bez <code>-funroll-loops</code> zwykle nie rozwija pętli o nieznanej liczbie iteracji. Clang często robi to sam, więc porównaj oba warianty.`,
              code: applyEdits(src, [{ s: forS, e: forE, t: repl }]),
            });
          }
        }
        // --- (4) division by loop-invariant
        for (let k = bs; k < be; k++) {
          if (T[k].v !== '/' || T[k].t !== 'op') continue;
          const d = T[k + 1];
          if (!d || d.t !== 'id' || (T[k + 2] && ['[', '(', '.', '->'].includes(T[k + 2].v))) continue;
          if (asg.has(d.v) || (canon && d.v === canon.v)) continue;
          const isF = floatNames.has(d.v) || (T[k - 1] && floatNames.has(T[k - 1].v));
          if (!isF) continue;
          let inv = 'inv_' + d.v;
          while (new RegExp('\\b' + inv + '\\b').test(src)) inv += '_';
          // a double divisor keeps the division in double: 1.0 / d, not a float
          const dbl = /\b(double|float64_t)\b/.test(declType(scan, src, fn, d.v, true) || '');
          // the loop is the body of if/else/while/for/do or follows a label: the declaration needs its own block
          const pv = T[node.si - 1];
          const wrap = !!pv && (pv.v === ')' || pv.v === ':' || pv.v === 'else' || pv.v === 'do');
          const edits = [
            {
              s: forS,
              e: forS,
              t: `${wrap ? '{ ' : ''}const ${dbl ? 'double' : 'float'} ${inv} = ${dbl ? '1.0' : '1.0f'} / ${d.v};   /* CortexLab: jedno dzielenie przed pętlą */\n${ind}`,
            },
          ];
          if (wrap) edits.push({ s: forE, e: forE, t: ' }' });
          for (let q = bs; q < be; q++)
            if (
              T[q].v === '/' &&
              T[q].t === 'op' &&
              T[q + 1] &&
              T[q + 1].v === d.v &&
              !(T[q + 2] && ['[', '(', '.', '->'].includes(T[q + 2].v))
            )
              edits.push({ s: T[q].s, e: T[q + 1].e, t: '* ' + inv });
          out.push({
            rule: 'recip',
            impact: 'duży',
            fn: fn.name,
            line: T[k].line,
            file: file.name,
            title: `Dzielenie przez „${d.v}” w pętli → mnożenie przez odwrotność`,
            why: `${
              dbl
                ? `Dzielenie double (${core.hasDP ? `<code>VDIV.F64</code> na ${cn}` : 'funkcja <code>__aeabi_ddiv</code>'}) jest wielokrotnie wolniejsze od mnożenia.`
                : core.hasFPU
                  ? `<code>VDIV.F32</code> na ${cn} zajmuje FPU na <b>${core.fpDivOcc} cykli</b>, a <code>VMUL</code> 1 cykl.`
                  : `${cn} nie ma FPU: dzielenie float to funkcja <code>__aeabi_fdiv</code>, wyraźnie wolniejsza od mnożenia (<code>__aeabi_fmul</code>).`
            } „${U.esc(d.v)}” nie zmienia się w pętli, więc wystarczy jedno dzielenie przed nią. Kompilator może to zrobić sam dopiero przy <code>-freciprocal-math</code> (część <code>-ffast-math</code>/<code>-Ofast</code>), bo y·(1/x) nie zawsze daje bit w bit ten sam wynik co y/x.`,
            code: applyEdits(src, edits),
          });
          break;
        }
        // --- (8) unswitch
        if (stmts.length === 1 && stmts[0].type === 'if' && stmts[0].else) {
          const st = stmts[0];
          const cond = C.idents(T, st.cond[0], st.cond[1]);
          // the condition must not change inside the loop: no variable of it assigned, no call in it; a global can
          // change in a function the loop calls, memory read through a pointer can change by a store in the loop
          const local = (x) => fn.params.some((p) => p.name === x && !p.ptr) || !!declType(scan, src, fn, x);
          const deref = ['[', '->', '*'].some((op) => C.has(T, st.cond[0], st.cond[1], op));
          // names in the condition, without members (p->mode, s.flag)
          const names = [];
          for (let k = st.cond[0]; k <= st.cond[1]; k++)
            if (T[k].t === 'id' && cond.has(T[k].v) && !(T[k - 1] && ['.', '->'].includes(T[k - 1].v)))
              names.push(T[k].v);
          // a volatile variable (a flag set by an interrupt, a register) can change between iterations; so can
          // memory read through a global pointer or a macro (GPIOA->IDR)
          const vol = isVolatile;
          const own = (x) => fn.params.some((p) => p.name === x) || !!declType(scan, src, fn, x);
          // a name from outside the function: a global of the code, an enum constant or a macro of a constant is
          // fixed; a macro that reads memory (#define REG (*(volatile uint32_t *)…)) or a name from a header the
          // code does not show (GPIOA) is not
          const all = ctx.allCode || src;
          const outside = (x) => {
            if (own(x)) return false;
            const def = new RegExp('^[ \\t]*#[ \\t]*define[ \\t]+' + x + '\\b(.*)$', 'm').exec(all);
            if (def) return /volatile|->|\*|\[|\b[A-Za-z_]\w*\s*\(/.test(def[1]);
            if ((scan.globals || []).some((g) => g.name === x)) return false;
            if (new RegExp('\\benum\\b[^;{]*\\{[^}]*\\b' + x + '\\b').test(all)) return false;
            return !new RegExp(
              '\\b(?:int|unsigned|signed|char|short|long|float|double|bool|_Bool|[A-Za-z_]\\w*_t)\\b[^;(){}=]*\\b' +
                x +
                '\\s*[=;,[]',
            ).test(all);
          };
          const variant =
            [...cond].some((x) => asg.has(x) || (canon && x === canon.v)) ||
            C.hasCall(T, st.cond[0], st.cond[1]) ||
            (C.hasCall(T, bs, be) && [...cond].some((x) => !local(x))) ||
            names.some(vol) ||
            names.some(outside) ||
            (deref && (names.some((x) => !own(x)) || [...asg].some((x) => x.endsWith('[]') || !local(x))));
          if (!variant && cond.size) {
            const head = src.slice(T[node.si].s, T[node.body.si].s).trim();
            const thenTxt = src.slice(T[st.then.si].s, T[st.then.ei].e),
              elseTxt = src.slice(T[st.else.si].s, T[st.else.ei].e);
            const cTxt = src.slice(T[st.cond[0]].s, T[st.cond[1]].e);
            const repl = `if (${cTxt}) {   /* CortexLab: warunek wyciągnięty przed pętlę */\n${in1}${head} ${reindent(thenTxt, in1).trim()}\n${ind}} else {\n${in1}${head} ${reindent(elseTxt, in1).trim()}\n${ind}}`;
            out.push({
              rule: 'unswitch',
              impact: 'średni',
              fn: fn.name,
              line,
              file: file.name,
              title: `Wyciągnij stały warunek „${cTxt}” przed pętlę`,
              why: `Warunek nie zmienia się w pętli, a i tak jest sprawdzany i skacze się na nim w każdej iteracji. Po wyciągnięciu powstają dwie czyste pętle bez rozgałęzień, które łatwiej rozwinąć i przestawić. Kompilator potrafi to zrobić sam w prostych pętlach (GCC 14 nawet z <code>-O2</code>), w większych zwykle nie, więc porównaj warianty.${core.dual ? ` ${cn} dobrze przewiduje taki skok, więc zysk będzie mniejszy niż na prostszych rdzeniach.` : ''}`,
              code: applyEdits(src, [{ s: forS, e: forE, t: repl }]),
            });
          }
        }
      });
      // ---- (3) double promotion
      if (usesFloat && !usesDouble) {
        const edits = [],
          lits = [],
          dfns = [];
        let firstLine = 0;
        // a constant outside the float range would become inf or 0 (1e39f, 1e-50f)
        const inFloat = (v) => {
          const x = parseFloat(v);
          return (
            !Number.isFinite(x) || x === 0 || (Number.isFinite(Math.fround(x)) && Math.abs(x) >= 1.1754943508222875e-38)
          );
        };
        for (let k = fn.open; k <= fn.close; k++) {
          const t = T[k];
          if (t.t === 'num' && /[.eE]/.test(t.v) && !/^0x/i.test(t.v) && !/[fFlL]$/.test(t.v) && inFloat(t.v)) {
            edits.push({ s: t.e, e: t.e, t: 'f' });
            if (!lits.includes(t.v)) lits.push(t.v);
            firstLine = firstLine || t.line;
          }
          const pv = T[k - 1];
          if (
            t.t === 'id' &&
            DOUBLE_FN.test(t.v) &&
            T[k + 1] &&
            T[k + 1].v === '(' &&
            !(pv && ['.', '->', '::'].includes(pv.v)) &&
            !ownFn(t.v)
          ) {
            edits.push({ s: t.e, e: t.e, t: 'f' });
            if (!dfns.includes(t.v)) dfns.push(t.v);
            firstLine = firstLine || t.line;
          }
        }
        // name what this function really contains, at most three of each
        const few = (a, f) =>
          a
            .slice(0, 3)
            .map((v) => `<code>${f(v)}</code>`)
            .join(', ') + (a.length > 3 ? ' i inne' : '');
        const what = [
          lits.length
            ? `${lits.length > 1 ? 'Literały' : 'Literał'} ${few(lits, (v) => v)} bez sufiksu <code>f</code> ${lits.length > 1 ? 'mają' : 'ma'} typ <b>double</b>`
            : '',
          dfns.length
            ? `${lits.length ? 'tak samo wynik' : 'Wynik'} ${few(dfns, (v) => v + '()')}${lits.length ? '' : ' ma typ <b>double</b>'}`
            : '',
        ]
          .filter(Boolean)
          .join(', ');
        const fix = few(lits, (v) => v + 'f') + (lits.length && dfns.length ? ', ' : '') + few(dfns, (v) => v + 'f()');
        if (edits.length)
          out.push({
            rule: 'double',
            impact: 'duży',
            fn: fn.name,
            line: firstLine,
            file: file.name,
            title: `Stałe i funkcje double w ${fn.name}() (${
              core.hasFPU && !core.hasDP ? `FPU ${cn} liczy tylko float` : 'double jest wolniejsze niż float'
            })`,
            why: `${what}. Według reguł C wyrażenie z takim składnikiem liczy się w double, a kompilator wraca do float tylko tam, gdzie wynik na pewno byłby ten sam (albo przy <code>-ffast-math</code>). ${
              !core.hasFPU
                ? `${cn} nie ma FPU, więc float też liczy się programowo, ale funkcje double (<code>__aeabi_dmul</code>, <code>__aeabi_dadd</code> i inne) są wolniejsze i większe.`
                : core.hasDP
                  ? `${cn} liczy double sprzętowo, ale wolniej: <code>VMUL.F64</code> zajmuje FPU na ${core.dpMulOcc} ${cyc(core.dpMulOcc)}, <code>VADD.F64</code> na ${core.dpAddOcc}, a float po 1. Dochodzą konwersje float↔double.`
                  : `FPU ${cn} nie ma instrukcji double, więc kompilator wywołuje funkcje programowe <code>__aeabi_dmul</code>, <code>__aeabi_dadd</code> i inne (dziesiątki cykli każda).`
            } Poprawka: ${fix}. Wynik może się wtedy różnić na ostatnich bitach, bo pośrednie wyniki nie są już liczone w double. Takie miejsca wskaże flaga <code>-Wdouble-promotion</code>.`,
            code: applyEdits(src, edits),
          });
      }
      // ---- (6) restrict
      const ptrs = fn.params.filter((p) => p.ptr === 1 && p.name);
      if (ptrs.length >= 2 && ptrs.some((p) => !p.restrict)) {
        const asgAll = C.assigned(T, fn.open, fn.close);
        const written = ptrs.filter(
          (p) =>
            asgAll.has(p.name + '[]') ||
            new RegExp('\\*\\s*' + p.name + '\\s*(\\+\\+)?\\s*=[^=]').test(fnText) ||
            new RegExp('\\*\\s*' + p.name + '\\+\\+\\s*=').test(fnText),
        );
        const hasLoop = /\b(for|while)\b/.test(fnText);
        // with strict aliasing (GCC and clang from -O2) pointers to different types already do not alias
        const clash = written.some((w) => ptrs.some((p) => p !== w && !(p.restrict && w.restrict) && mayAlias(w, p)));
        // Cortex-M0/M0+ has too few registers to keep reordered loads: measured gain is nil there
        const fixed = written.length && hasLoop && clash && !v6m && !fn.knr ? addRestrict(src, T, fn, cpp) : null;
        if (fixed) {
          out.push({
            rule: 'restrict',
            impact: core.dual || core.mve ? 'średni' : 'mały',
            fn: fn.name,
            line: fn.line,
            file: file.name,
            title: `Dodaj „restrict” do wskaźników ${fn.name}()`,
            why: `Funkcja zapisuje przez <code>${U.esc(written.map((p) => p.name).join(', '))}</code>, a kompilator musi zakładać, że ten zapis może nadpisać dane wskazywane przez inne wskaźniki (aliasing). Wtedy po każdym zapisie odczytuje je od nowa i nie może przesunąć odczytów przed zapis. <code>restrict</code> to obietnica, że bufory się nie nakładają. Efekt zależy od kompilatora i rdzenia: często żaden, czasem kilkadziesiąt procent, zdarza się też wolniejszy kod, więc porównaj warianty. Uwaga: jeśli bufory jednak się nakładają (np. przetwarzanie w miejscu, y == x), wynik będzie błędny.${
              usesFloat || ptrs.some((p) => /\b(float|double|float32_t|float64_t)\b/.test(p.base || ''))
                ? ' Wynik float może się też różnić na ostatnich bitach: z <code>restrict</code> kompilator częściej wektoryzuje pętlę, a wtedy bywa, że liczy mnożenie i dodawanie osobno (GCC dla Cortex-M55: <code>VMUL</code> + <code>VADD</code> zamiast <code>VFMA</code>).'
                : ''
            }`,
            code: fixed,
          });
        }
      }
    }
    // ---- (5) globals that "never change" (LTO)
    for (const g of scan.globals) {
      if (g.isStatic || g.isConst || g.isVolatile || g.isExtern || g.isArray) continue;
      const re = new RegExp('\\b' + g.name + '\\b');
      const writtenSomewhere = ctx.files.some((f) => {
        const s2 = C.scanTop(f.code);
        const TT = s2.T.filter((t) => !(f.name === file.name && t.s >= g.s && t.e <= g.e));
        return [...C.assigned(TT, 0, TT.length - 1)].includes(g.name);
      });
      const read = ctx.files.some((f) => re.test(f.code.replace(g.text, '')));
      const ext = new RegExp('SIM_EXTERNAL_WRITE\\s*\\(\\s*"' + g.name + '"').test(ctx.tests || '');
      if (read && !writtenSomewhere) {
        // a pointer: the pointer itself is volatile (int *volatile p), not the data it points to
        const star = new RegExp('\\*\\s*(?=' + g.name + '\\b)').exec(g.text);
        const at = star ? g.s + star.index + star[0].length : g.s;
        // a declaration "extern int x;" in another file (a header) would then conflict: volatile goes there too
        const extRe = new RegExp('\\bextern\\s+(?!")[^;{}]*\\b' + g.name + '\\b');
        const exts = ctx.files.filter((f) => extRe.test(f.name === file.name ? src.replace(g.text, '') : f.code));
        out.push({
          rule: 'volatile',
          impact: ext ? 'błąd' : 'ostrzeżenie',
          fn: null,
          line: g.line,
          file: file.name,
          title: `„${g.name}” nikt w kodzie nie zapisuje: z -flto może zniknąć`,
          why:
            `Zmienna globalna jest tylko czytana. Jeśli modyfikuje ją coś spoza widocznego kodu C (ISR, DMA, debugger, bootloader, moduł skompilowany bez LTO), to przy <code>-flto</code> kompilator widzi cały program i uzna ją za stałą. Usunie gałęzie, które od niej zależą, a często i samą zmienną. Typowy objaw: cała gałąź kodu znika z binarki. Rozwiązanie: <code>volatile</code>, wtedy każdy odczyt naprawdę sięga do pamięci. To poprawka poprawności, nie przyspieszenie: kod z <code>volatile</code> bywa wolniejszy. Samo <code>__attribute__((used))</code> zachowuje symbol, ale nie gwarantuje, że odczyty nie zostaną zastąpione stałą.` +
            (ext
              ? '<br><b>Testy używają SIM_EXTERNAL_WRITE dla tej zmiennej, więc w buildach -flto test padnie.</b>'
              : '') +
            (exts.length
              ? `<br>Deklarację <code>extern</code> w ${U.esc(exts.map((f) => f.name).join(', '))} zmień tak samo (<code>volatile</code>), inaczej kompilator zgłosi sprzeczne deklaracje. Tę zmianę zrób w edytorze.`
              : ''),
          code: exts.length ? null : src.slice(0, at) + 'volatile ' + src.slice(at),
        });
      }
    }
    return out;
  }

  function q15Pattern(T, st, v, fn) {
    // acc += (cast)a[i] * b[i];
    const tk = T.slice(st.si, st.ei + 1).map((t) => t.v);
    const s = tk.join(' ');
    const m = s.match(/^(\w+) \+= (?:\( (\w+) \) )?(\w+) \[ (\w+) \] \* (?:\( (\w+) \) )?(\w+) \[ (\w+) \] ;$/);
    if (!m || m[4] !== v || m[7] !== v) return null;
    // SMLAD multiplies signed halves: a cast to an unsigned, narrower or floating type gives other products
    const SIGNED = /^(int|signed|short|long|int16_t|int32_t|int64_t|q15_t|q31_t|q63_t)$/;
    if ((m[2] && !SIGNED.test(m[2])) || (m[5] && !SIGNED.test(m[5]))) return null;
    const pa = fn.params.find((p) => p.name === m[3]),
      pb = fn.params.find((p) => p.name === m[6]);
    if (!pa || !pb || C.elemType(pa.base) !== 'i16' || C.elemType(pb.base) !== 'i16') return null;
    return { acc: m[1], a: m[3], b: m[6] };
  }

  // programowa arytmetyka zmiennoprzecinkowa (libgcc / compiler-rt) i funkcje double z libm
  const SOFT_FN =
    /^__aeabi_(([fd](add|sub|rsub|mul|div|neg|cmp\w*|2\w+))|c[fd]r?cmp\w*|[iul]2[fd]|u[il]2[fd])$|^__(add|sub|mul|div|neg)[sd]f3$|^__(eq|ne|lt|le|gt|ge|unord|cmp)[sd]f2$|^__(fix|fixuns)[sd]f\w+$|^__float\w*[sd]f$|^__extendsfdf2$|^__truncdfsf2$|^__ieee754_\w+$/;
  const LIBM_D =
    /^(sqrt|sin|cos|tan|exp|log|log10|pow|atan|atan2|floor|ceil|fmod|round|asin|acos|sinh|cosh|tanh|hypot)$/;
  // int64 <-> float/double: a call also with an FPU, VCVT converts only 32-bit integers (Armv7-M ARM DDI 0403E
  // A7.7.225, Armv8-M ARM DDI 0553); the same names as SOFT.CVT64 in elfan.js
  const CVT64_FN = /^__aeabi_(u?l2[fd]|[fd]2u?lz)$|^__float(un)?di[sd]f$|^__fix(uns)?[sd]fdi$/;

  /** Profile-driven hints (from the emulator run of the selected build). They describe the selected benchmark (its
   *  measurement window); the whole run also counts start-up, data copies, tests and output, so it is used only when
   *  the program has no benchmark, and the text says so. */
  function profileHints(prof, core) {
    const out = [];
    if (!prof || !prof.run) return out;
    const run = prof.run,
      benches = run.benches || [];
    const b = benches[prof.bench | 0] || benches[0] || null;
    const funcs = b ? b.profile || [] : run.funcs || [];
    const tot = (b ? b.cycles : run.cycles) || 1;
    const reasons = b ? b.reasons || {} : (run.summary && run.summary.reasons) || {};
    // scope idzie tylko do tytułu, który widok escapuje sam (views2.js); where idzie do HTML treści
    const scope = b ? `benchmarku „${b.name}”` : 'całego przebiegu programu (brak benchmarku)';
    const where = `Build ${U.esc(prof.label || '')}, ${b ? 'benchmark „' + U.esc(b.name) + '”' : 'cały przebieg programu: start, testy i wyjście też się liczą'}.`;
    const k = core,
      cn = cname(k);
    // with an FPU, libm internals of float (and with double on the FPU, of double) are FPU code, not emulation
    const isSoft = (n) =>
      k.hasFPU && CVT64_FN.test(n)
        ? false
        : /^__ieee754_/.test(n)
          ? !k.hasFPU || (!k.hasDP && !/f$/.test(n))
          : SOFT_FN.test(n) || (k.hasFPU && !k.hasDP && LIBM_D.test(n));
    const soft = funcs.filter((f) => isSoft(f.name));
    const softCyc = soft.reduce((a, f) => a + f.self, 0);
    const cvt = k.hasFPU ? funcs.filter((f) => CVT64_FN.test(f.name)) : [];
    const cvtCyc = cvt.reduce((a, f) => a + f.self, 0);
    if (cvtCyc > 0.05 * tot)
      out.push({
        rule: 'prof-cvt64',
        impact: cvtCyc > 0.15 * tot ? 'duży' : 'średni',
        title: `${U.fmt((100 * cvtCyc) / tot, 0)}% cykli ${scope} w konwersjach long long ↔ float/double`,
        line: 0,
        why: `${where} Czas zajmują <code>${U.esc(
          cvt
            .map((f) => f.name)
            .slice(0, 4)
            .join(', '),
        )}</code>. FPU ${cname(k)} zamienia na float i double tylko liczby 32-bitowe (<code>VCVT</code>), więc konwersja z <code>int64_t</code>/<code>uint64_t</code> albo do nich to wywołanie funkcji. Jeśli zakres wartości na to pozwala, konwertuj liczbę 32-bitową.`,
        code: null,
      });
    if (softCyc > 0.05 * tot) {
      const names = soft.map((f) => f.name);
      const dbl = names.some((n) =>
        /d(add|sub|mul|div|cmp|2|neg)|2d$|df[23]$|ieee754|^(sqrt|sin|cos|tan|exp|log|pow|atan)/.test(n),
      );
      const cause = !k.hasFPU
        ? `${cn} nie ma FPU, więc każde działanie na float i double to wywołanie takiej funkcji. Pomaga arytmetyka stałoprzecinkowa (q15/q31, funkcje CMSIS-DSP <code>arm_*_q15</code>)${dbl ? ', a przynajmniej float zamiast double (funkcje double są wolniejsze)' : ''}.`
        : k.hasDP
          ? `${cn} liczy float i double sprzętowo, więc to raczej build z <code>-mfloat-abi=soft</code> albo bez flag FPU: sprawdź <code>-mfpu</code> i <code>-mfloat-abi=hard</code>.`
          : `FPU ${cn} liczy tylko float: double idzie przez te funkcje (albo build ma <code>-mfloat-abi=soft</code>). Szukaj stałych bez <code>f</code>, <code>sqrt</code>/<code>sin</code> zamiast <code>sqrtf</code>/<code>sinf</code> i zmiennych <code>double</code>.`;
      out.push({
        rule: 'prof-soft',
        impact: 'duży',
        title: `${U.fmt((100 * softCyc) / tot, 0)}% cykli ${scope} w programowych funkcjach float/double`,
        line: 0,
        why: `${where} Czas zajmują <code>${U.esc(names.slice(0, 4).join(', '))}</code>. ${cause}`,
        code: null,
      });
    }
    const rs = Object.entries(reasons).sort((x, y) => y[1] - x[1]);
    const v7pipe = !k.dual && k.arch !== 'v6m' && !k.m55;
    const plc = (n) => U.plw(n, 'cykl', 'cykle', 'cykli');
    // double on the FPU of this core takes the FPU for several cycles (Cortex-M55: VFMA.F64 23)
    const dpBusy = k.hasDP && Math.max(k.dpAddOcc || 1, k.dpMulOcc || 1, k.dpMacOcc || 1) > 1;
    // which long FPU instructions really ran (cycles by instruction class); without the classes: all candidates
    const cls = (b ? b.classes : run.summary && run.summary.classes) || null;
    const fpDiv = !cls || cls.fpdiv > 0,
      fpMac = k.fpMacOcc > 1 && (!cls || cls.fpmac > 0);
    const busyBy = [
      fpMac ? `VFMA/VMLA (${k.fpMacOcc} ${plc(k.fpMacOcc)})` : '',
      fpDiv ? `VDIV/VSQRT (${k.fpDivOcc} ${plc(k.fpDivOcc)})` : '',
      dpBusy
        ? `działania na double, jeśli kod ich używa (VADD.F64 ${k.dpAddOcc} ${plc(k.dpAddOcc)}, VMUL.F64 ${k.dpMulOcc}, VFMA.F64 ${k.dpMacOcc})`
        : '',
    ].filter(Boolean);
    const busyFix = [
      fpDiv ? 'Zastąp dzielenie mnożeniem przez odwrotność.' : '',
      dpBusy ? 'Double tam, gdzie wystarczy, zamień na float.' : '',
      // measured in the model (dot product, M4F): 4 accumulators 1502 → 1438 cycles, 1 accumulator 2054 → 2310
      fpMac
        ? 'Przy kilku niezależnych akumulatorach pomaga <code>-ffp-contract=off</code> (VMUL + VADD zamiast VFMA, każda zajmuje FPU 1 cykl; wynik może różnić się na ostatnich bitach). Przy jednym akumulatorze ta opcja spowalnia.'
        : '',
    ].filter(Boolean);
    const tips = {
      fpu: 'Wyniki FPU są używane natychmiast. Rozbij akumulację na kilka niezależnych zmiennych albo przeplataj niezależne obliczenia.',
      'fpu-busy': busyBy.length
        ? `FPU ${cn} jest zajęte przez długie instrukcje: ${busyBy.join(', ')}. ${busyFix.join(' ')}`.trim()
        : `FPU ${cn} jest zajęte przez poprzednią instrukcję FPU (np. przesłanie VMOV między rejestrami rdzenia i FPU).`,
      branch: `Dużo cykli traci się na skokach (${k.arch === 'v6m' ? `${1 + k.branchP} cykle` : v7pipe ? '1+P, czyli 2–4 cykle' : 'kilka cykli'} za każdy wykonany skok). Rozwiń pętlę albo wyciągnij warunki przed pętlę.`,
      mispredict:
        'Skoki są źle przewidywane: warunki zależne od danych. Pomaga kod bez skoków (wyrażenia warunkowe kompilowane do IT/VSEL, min/max) albo wyciągnięcie warunku przed pętlę.',
      load: `Instrukcje czekają na dane z pamięci. Ładuj wcześniej i grupuj odczyty${v7pipe ? ': kolejne LDR nakładają się w potoku (N+1 cykli zamiast 2N)' : ''}.`,
      agu: 'Adres jest liczony instrukcją tuż przed odczytem (+1 cykl). Pomaga postinkrementacja wskaźnika (*p++) albo przestawienie instrukcji.',
    };
    for (const [key, v] of rs.slice(0, 2)) {
      const share = v / tot;
      if (share < 0.12 || !tips[key] || (/^fpu/.test(key) && !k.hasFPU)) continue;
      out.push({
        rule: 'prof-' + key,
        impact: share > 0.25 ? 'duży' : 'średni',
        line: 0,
        title: `${U.fmt(100 * share, 0)}% cykli ${scope} to przestoje: ${CL.Pipeline.REASON_PL[key] || key}`,
        why: `${where} ${tips[key]}`,
        code: null,
      });
    }
    return out;
  }

  /** ctx: { tests, prof: { run, label, bench (index of the selected benchmark) } | null, core: model or id } */
  function analyze(variant, ctx) {
    const files = variant.files;
    const core = coreOf(ctx.core || (ctx.prof && ctx.prof.core));
    const all = [];
    for (const f of files)
      if (/\.(c|cc|cpp)$/.test(f.name)) {
        try {
          for (const s of analyzeFile(f, {
            files,
            tests: ctx.tests,
            core,
            allCode: files.map((x) => x.code).join('\n'),
          }))
            all.push(s);
        } catch (e) {
          all.push({
            rule: 'error',
            impact: 'info',
            line: 0,
            file: f.name,
            title: 'Nie udało się przeanalizować ' + f.name,
            why: U.esc(e.message),
            code: null,
          });
        }
      }
    for (const h of profileHints(ctx.prof, core)) all.push(h);
    const rank = { błąd: 0, duży: 1, ostrzeżenie: 2, średni: 3, mały: 4, info: 5 };
    all.sort((a, b) => rank[a.impact] - rank[b.impact] || a.line - b.line);
    all.forEach((s, i) => {
      s.id = 'sg' + i;
    });
    return all;
  }

  CL.Suggest = { analyze, applyEdits };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
