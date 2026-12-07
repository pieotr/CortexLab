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
    for (const t of scan.T) {
      if (t.s < s || t.e > e || t.t !== 'id') continue;
      if (t.v === v && c) {
        const i = scan.T.indexOf(t),
          p = scan.T[i - 1],
          n = scan.T[i + 1];
        const bare = p && p.v === '[' && n && n.v === ']';
        edits.push({ s: t.s, e: t.e, t: bare ? `${v} + ${c}` : `(${v} + ${c})` });
      } else if (rename && rename[t.v]) edits.push({ s: t.s, e: t.e, t: rename[t.v] });
    }
    return applyEdits(
      src,
      edits.map((x) => ({ s: x.s, e: x.e, t: x.t })),
    ).slice(s, e + edits.reduce((a, x) => a + x.t.length - (x.e - x.s), 0));
  }
  function declType(scan, src, fn, name) {
    const T = scan.T;
    for (const p of fn.params) if (p.name === name) return p.ptr ? null : p.base;
    for (let k = fn.open; k <= fn.close; k++) {
      if (T[k].t === 'id' && T[k].v === name && T[k + 1] && ['=', ';', ','].includes(T[k + 1].v)) {
        let j = k - 1;
        const ty = [];
        while (j > fn.open && T[j].t === 'id' && (C.TYPES.has(T[j].v) || C.QUAL.has(T[j].v) || /_t$/.test(T[j].v))) {
          if (!C.QUAL.has(T[j].v)) ty.unshift(T[j].v);
          j--;
        }
        if (!ty.length) {
          // "float a = 0, acc = 0;" — walk back to statement start
          let q = k;
          while (q > fn.open && T[q].v !== ';' && T[q].v !== '{' && T[q].v !== '}') q--;
          q++;
          while (T[q] && C.QUAL.has(T[q].v)) q++;
          if (T[q] && (C.TYPES.has(T[q].v) || /_t$/.test(T[q].v)))
            return T[q].v + (T[q + 1] && C.TYPES.has(T[q + 1].v) ? ' ' + T[q + 1].v : '');
          return null;
        }
        return ty.join(' ');
      }
    }
    return null;
  }
  const zeroFor = (t) => (/float|float32_t/.test(t || '') ? '0.0f' : /double|float64_t/.test(t || '') ? '0.0' : '0');
  const isFloatT = (t) => /\b(float|float32_t)\b/.test(t || '');

  function analyzeFile(file, ctx) {
    const src = file.code,
      scan = C.scanTop(src),
      T = scan.T,
      out = [];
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
        const asg = C.assigned(T, bs, be);
        const line = T[node.si].line;
        const forS = T[node.si].s,
          forE = T[node.ei].e;
        const ind = lineIndent(src, forS),
          in1 = ind + '    ',
          in2 = in1 + '    ';
        const stmts = node.body.type === 'block' ? node.body.items : [node.body];
        // --- (1) accumulation chain
        if (canon && !hasJump && !innerLoop && !asg.has(canon.v)) {
          const accs = [];
          for (const st of stmts) {
            if (st.type !== 'expr') continue;
            const t0 = T[st.si],
              t1 = T[st.si + 1];
            if (t0.t === 'id' && t1 && (t1.v === '+=' || t1.v === '-=') && t0.v !== canon.v) accs.push(t0.v);
          }
          const uniq = [...new Set(accs)];
          const okAcc = uniq.filter((a) => {
            let uses = 0,
              asTarget = 0;
            for (let k = bs; k <= be; k++)
              if (T[k].t === 'id' && T[k].v === a) {
                uses++;
                if (T[k + 1] && (T[k + 1].v === '+=' || T[k + 1].v === '-=')) asTarget++;
              }
            return uses === asTarget;
          });
          const types = okAcc.map((a) => declType(scan, src, fn, a));
          const isQ15Mac =
            okAcc.length === 1 &&
            stmts.length === 1 &&
            /^(int32_t|q31_t|int|long|uint32_t)$/.test(types[0] || '') &&
            q15Pattern(T, stmts[0], canon.v, fn);
          if (isQ15Mac) {
            const { a, b, acc } = isQ15Mac;
            const repl = `{   /* CortexLab: SMLAD — 2 mnożenia 16×16 + akumulacja w 1 instrukcji */\n${in1}${canon.decl || 'int'} ${canon.v} = ${canon.start};\n${in1}for (; ${canon.v} + 1 ${canon.op} ${canon.limit}; ${canon.v} += 2) {\n${in2}${acc} = (${types[0]})__SMLAD((uint32_t)cl_read_q15x2(&${a}[${canon.v}]), (uint32_t)cl_read_q15x2(&${b}[${canon.v}]), (uint32_t)${acc});\n${in1}}\n${in1}for (; ${canon.v} ${canon.op} ${canon.limit}; ${canon.v}++) {\n${reindent(src.slice(...bodyRange(scan, node.body)), in2)}\n${in1}}\n${ind}}`;
            out.push({
              rule: 'smlad',
              impact: 'duży',
              fn: fn.name,
              line,
              file: file.name,
              title: `SIMD: SMLAD zamiast pojedynczych MAC w ${fn.name}()`,
              why: `Pętla mnoży liczby 16-bitowe (q15) i sumuje do 32 bitów. Instrukcja <code>SMLAD</code> z rozszerzenia DSP Cortex-M4 robi <b>dwa mnożenia 16×16 i dwa dodawania w jednym cyklu</b>, a jeden <code>LDR</code> wczytuje od razu dwie próbki. GCC sam tego zwykle nie zrobi. Wynik jest identyczny, z dokładnością do przepełnienia 32-bitowego.`,
              code: applyEdits(src, [{ s: forS, e: forE, t: repl }]),
            });
          } else if (okAcc.length) {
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
              decls.push(`${types[i] || 'float'} ${rename.map((m) => m[a] + ' = ' + zeroFor(types[i])).join(', ')};`),
            );
            const [bS, bE] = bodyRange(scan, node.body);
            const copies = [];
            const hasDecl = stmts.some((x) => x.type === 'decl'); // lokalne deklaracje: każda kopia we własnym bloku
            for (let c = 0; c < K; c++) {
              const body = substVar(src, scan, bS, bE, canon.v, c, c ? rename[c - 1] : null);
              copies.push(hasDecl ? `${in2}{\n${reindent(body, in2 + '    ')}\n${in2}}` : reindent(body, in2));
            }
            const combine = okAcc.map((a) => `${in1}${a} += ${rename.map((m) => m[a]).join(' + ')};`).join('\n');
            const repl = `{   /* CortexLab: unroll ×${K} + ${K} niezależne akumulatory */\n${in1}${canon.decl || 'int'} ${canon.v} = ${canon.start};\n${in1}${decls.join('\n' + in1)}\n${in1}for (; ${canon.v} + ${K - 1} ${canon.op} ${canon.limit}; ${canon.v} += ${K}) {\n${copies.join('\n')}\n${in1}}\n${combine}\n${in1}for (; ${canon.v} ${canon.op} ${canon.limit}; ${canon.v}++) {\n${reindent(src.slice(bS, bE), in2)}\n${in1}}\n${ind}}`;
            const fl = types.some(isFloatT);
            out.push({
              rule: 'acc',
              impact: 'duży',
              fn: fn.name,
              line,
              file: file.name,
              title: `Rozbij łańcuch akumulacji „${okAcc.join(', ')}” na ${K} niezależne akumulatory`,
              why:
                `Każde <code>${okAcc[0]} += …</code> musi czekać na wynik poprzedniego dodawania. Na M4 <code>VADD</code>/<code>VMUL</code> kosztują 1 cykl, ale wynik użyty od razu w następnej instrukcji dokłada 1 cykl przestoju, a <code>VFMA</code> zajmuje FPU na 3 cykle (tu akumulatory nie pomogą, pomaga VMUL + VADD). Przy ${K} niezależnych akumulatorach kompilator może przeplatać operacje, a pętla ${K}× rzadziej płaci za skok (1+P cykli).` +
                (fl
                  ? ` <br><b>Uwaga:</b> dla float zmienia to kolejność dodawania, więc wynik może się różnić na ostatnich bitach. Sprawdzisz to w zakładce Testy (ULP). Bez <code>-ffast-math</code> GCC nie zrobi tego sam.`
                  : ''),
              code: applyEdits(src, [{ s: forS, e: forE, t: repl }]),
            });
          } else if (stmts.length <= 6 && !C.hasCall(T, bs, be)) {
            // --- (2) plain unroll
            const K = 4;
            const [bS, bE] = bodyRange(scan, node.body);
            const hasDecl = stmts.some((x) => x.type === 'decl');
            const copies = [];
            for (let c = 0; c < K; c++) {
              const body = substVar(src, scan, bS, bE, canon.v, c, null);
              copies.push(hasDecl ? `${in2}{\n${reindent(body, in2 + '    ')}\n${in2}}` : reindent(body, in2));
            }
            const repl = `{   /* CortexLab: unroll ×${K} */\n${in1}${canon.decl || 'int'} ${canon.v} = ${canon.start};\n${in1}for (; ${canon.v} + ${K - 1} ${canon.op} ${canon.limit}; ${canon.v} += ${K}) {\n${copies.join('\n')}\n${in1}}\n${in1}for (; ${canon.v} ${canon.op} ${canon.limit}; ${canon.v}++) {\n${reindent(src.slice(bS, bE), in2)}\n${in1}}\n${ind}}`;
            out.push({
              rule: 'unroll',
              impact: 'średni',
              fn: fn.name,
              line,
              file: file.name,
              title: `Rozwiń pętlę ×${K} w ${fn.name}()`,
              why: `Każda iteracja płaci narzut: inkrementację licznika, porównanie i skok wstecz (na M3/M4: 1+P, czyli 2–4 cykle, bo potok trzeba ponownie napełnić). Ręczne rozwinięcie ×${K} dzieli ten narzut przez ${K}. Daje też kompilatorowi (zwłaszcza z <code>-O2</code>/<code>-Ofast</code>) więcej niezależnych instrukcji do przestawienia pod potok. GCC bez <code>-funroll-loops</code> zwykle nie rozwija pętli o nieznanej liczbie iteracji.`,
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
          const inv = 'inv_' + d.v;
          const edits = [
            {
              s: forS,
              e: forS,
              t: `const float ${inv} = 1.0f / ${d.v};   /* CortexLab: jedno dzielenie przed pętlą */\n${ind}`,
            },
          ];
          for (let q = bs; q < be; q++)
            if (T[q].v === '/' && T[q + 1] && T[q + 1].v === d.v)
              edits.push({ s: T[q].s, e: T[q + 1].e, t: '* ' + inv });
          out.push({
            rule: 'recip',
            impact: 'duży',
            fn: fn.name,
            line: T[k].line,
            file: file.name,
            title: `Dzielenie przez „${d.v}” w pętli → mnożenie przez odwrotność`,
            why: `<code>VDIV.F32</code> na M4 zajmuje FPU na <b>14 cykli</b>, a <code>VMUL</code> 1 cykl. „${U.esc(d.v)}” nie zmienia się w pętli, więc wystarczy jedno dzielenie przed nią. Kompilator może to zrobić sam dopiero przy <code>-freciprocal-math</code> (część <code>-ffast-math</code>/<code>-Ofast</code>), bo y·(1/x) nie zawsze daje bit w bit ten sam wynik co y/x.`,
            code: applyEdits(src, edits),
          });
          break;
        }
        // --- (8) unswitch
        if (stmts.length === 1 && stmts[0].type === 'if' && stmts[0].else) {
          const st = stmts[0];
          const cond = C.idents(T, st.cond[0], st.cond[1]);
          const variant =
            [...cond].some((x) => asg.has(x) || (canon && x === canon.v)) || C.hasCall(T, st.cond[0], st.cond[1]);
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
              why: `Warunek nie zmienia się w pętli, a i tak jest sprawdzany i skacze się na nim w każdej iteracji. Po wyciągnięciu powstają dwie czyste pętle bez rozgałęzień, które łatwiej rozwinąć i przestawić. GCC robi to sam (<code>-funswitch-loops</code>) dopiero od <code>-O3</code>.`,
              code: applyEdits(src, [{ s: forS, e: forE, t: repl }]),
            });
          }
        }
      });
      // ---- (3) double promotion
      if (usesFloat && !usesDouble) {
        const edits = [];
        let firstLine = 0;
        for (let k = fn.open; k <= fn.close; k++) {
          const t = T[k];
          if (t.t === 'num' && /[.eE]/.test(t.v) && !/^0x/i.test(t.v) && !/[fF]$/.test(t.v)) {
            edits.push({ s: t.e, e: t.e, t: 'f' });
            firstLine = firstLine || t.line;
          }
          if (
            t.t === 'id' &&
            /^(sqrt|fabs|sin|cos|tan|exp|log|log10|pow|atan|atan2|floor|ceil|fmod|round)$/.test(t.v) &&
            T[k + 1] &&
            T[k + 1].v === '('
          ) {
            edits.push({ s: t.e, e: t.e, t: 'f' });
            firstLine = firstLine || t.line;
          }
        }
        if (edits.length)
          out.push({
            rule: 'double',
            impact: 'duży',
            fn: fn.name,
            line: firstLine,
            file: file.name,
            title: `Stałe i funkcje double w ${fn.name}() (FPU M4 liczy tylko float)`,
            why: `Literał <code>0.5</code> bez sufiksu <code>f</code> ma typ <b>double</b>, tak samo wynik <code>sqrt()</code>. Wtedy całe wyrażenie liczy się na double. FPv4-SP w Cortex-M4 nie ma instrukcji double, więc kompilator wywołuje funkcje programowe <code>__aeabi_dmul</code>, <code>__aeabi_dadd</code> i inne (dziesiątki cykli każda). Poprawka: <code>0.5f</code>, <code>sqrtf()</code>. Pomaga też flaga <code>-Wdouble-promotion</code>.`,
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
        if (written.length && hasLoop) {
          const sig = src.slice(fn.s, fn.sigEnd);
          const open = sig.indexOf('(', sig.indexOf(fn.name));
          const newParams = fn.params
            .map((p) =>
              p.ptr === 1 && !p.restrict
                ? p.text.replace(/\*(?!.*\*)/, '*restrict ').replace(/\*restrict\s+/, '*restrict ')
                : p.text,
            )
            .join(', ');
          const newSig = sig.slice(0, open + 1) + newParams + ')';
          out.push({
            rule: 'restrict',
            impact: 'średni',
            fn: fn.name,
            line: fn.line,
            file: file.name,
            title: `Dodaj „restrict” do wskaźników ${fn.name}()`,
            why: `Funkcja zapisuje przez <code>${U.esc(written.map((p) => p.name).join(', '))}</code>, a kompilator musi zakładać, że ten zapis może nadpisać dane wskazywane przez inne wskaźniki (aliasing). Wtedy po każdym zapisie odczytuje je od nowa i nie może przesunąć loadów przed store, czyli „rozpychać” ich w potoku. <code>restrict</code> to obietnica, że bufory się nie nakładają. Uwaga: jeśli jednak się nakładają (np. przetwarzanie w miejscu, y == x), wynik będzie błędny.`,
            code: src.slice(0, fn.s) + newSig + src.slice(fn.sigEnd),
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
        out.push({
          rule: 'volatile',
          impact: ext ? 'błąd' : 'ostrzeżenie',
          fn: null,
          line: g.line,
          file: file.name,
          title: `„${g.name}” nikt w kodzie nie zapisuje: z -flto może zniknąć`,
          why:
            `Zmienna globalna jest tylko czytana. Jeśli modyfikuje ją coś spoza widocznego kodu C (ISR, DMA, debugger, bootloader, moduł skompilowany bez LTO), to przy <code>-flto</code> kompilator widzi cały program i uzna ją za stałą. Usunie gałęzie, które od niej zależą, a często i samą zmienną. Typowy objaw: cała gałąź kodu znika z binarki. Rozwiązanie: <code>volatile</code>, wtedy każdy odczyt naprawdę sięga do pamięci. Samo <code>__attribute__((used))</code> zachowuje symbol, ale nie gwarantuje, że odczyty nie zostaną zastąpione stałą.` +
            (ext
              ? '<br><b>Testy używają SIM_EXTERNAL_WRITE dla tej zmiennej, więc w buildach -flto test padnie.</b>'
              : ''),
          code: src.slice(0, g.s) + 'volatile ' + src.slice(g.s),
        });
      }
    }
    return out;
  }

  function q15Pattern(T, st, v, fn) {
    // acc += (cast)a[i] * b[i];
    const tk = T.slice(st.si, st.ei + 1).map((t) => t.v);
    const s = tk.join(' ');
    const m = s.match(/^(\w+) \+= (?:\( \w+ \) )?(\w+) \[ (\w+) \] \* (?:\( \w+ \) )?(\w+) \[ (\w+) \] ;$/);
    if (!m || m[3] !== v || m[5] !== v) return null;
    const pa = fn.params.find((p) => p.name === m[2]),
      pb = fn.params.find((p) => p.name === m[4]);
    if (!pa || !pb || C.elemType(pa.base) !== 'i16' || C.elemType(pb.base) !== 'i16') return null;
    return { acc: m[1], a: m[2], b: m[4] };
  }

  /** Profile-driven hints (from emulator run of the selected build) */
  function profileHints(prof, variantName) {
    const out = [];
    if (!prof || !prof.run) return out;
    const run = prof.run,
      tot = run.cycles || 1;
    const soft = run.funcs.filter((f) =>
      /^__aeabi_[fd](add|sub|mul|div|cmp|2|rsub)|^__aeabi_[iu]2[fd]|^__aeabi_[fd]2|^__(add|sub|mul|div)[sd]f3|^__ieee754|^sqrt$/.test(
        f.name,
      ),
    );
    const softCyc = soft.reduce((a, f) => a + f.self, 0);
    if (softCyc > 0.05 * tot)
      out.push({
        rule: 'prof-soft',
        impact: 'duży',
        title: `${U.fmt((100 * softCyc) / tot, 0)}% czasu w programowych funkcjach float/double`,
        line: 0,
        why: `Profil buildu ${U.esc(prof.label)} pokazuje czas w <code>${U.esc(
          soft
            .slice(0, 4)
            .map((f) => f.name)
            .join(', '),
        )}</code>. To arytmetyka liczona programowo: albo double (FPU M4 obsługuje tylko float), albo build z <code>-mfloat-abi=soft</code>. Szukaj stałych bez <code>f</code>, <code>sqrt</code>/<code>sin</code> zamiast <code>sqrtf</code>/<code>sinf</code> i zmiennych <code>double</code>.`,
        code: null,
      });
    const b = run.benches[0];
    if (b && b.cycles) {
      const rs = Object.entries(b.reasons).sort((x, y) => y[1] - x[1]);
      for (const [k, v] of rs.slice(0, 2)) {
        const share = v / b.cycles;
        if (share < 0.12) continue;
        const tips = {
          fpu: 'Wyniki FPU są używane natychmiast. Rozbij akumulację na kilka niezależnych zmiennych albo przeplataj niezależne obliczenia.',
          'fpu-busy':
            'FPU jest zajęte przez VFMA/VMLA (na M4 3 cykle) albo VDIV/VSQRT (na M4 14). Zastąp dzielenie mnożeniem przez odwrotność. Przy łańcuchu VFMA rozważ VMUL+VADD z kilkoma akumulatorami.',
          branch:
            'Dużo cykli traci się na skokach (1+P za każdy wykonany skok). Rozwiń pętlę albo wyciągnij warunki przed pętlę.',
          load: 'Instrukcje czekają na dane z pamięci. Ładuj wcześniej i grupuj loady razem: kolejne LDR nakładają się w potoku (N+1 cykli zamiast 2N).',
          agu: 'Adres jest liczony instrukcją tuż przed loadem (+1 cykl). Pomaga postinkrementacja wskaźnika (*p++) albo przestawienie instrukcji.',
        };
        if (tips[k])
          out.push({
            rule: 'prof-' + k,
            impact: share > 0.25 ? 'duży' : 'średni',
            line: 0,
            title: `${U.fmt(100 * share, 0)}% cykli benchmarku to przestoje: ${CL.Pipeline.REASON_PL[k] || k}`,
            why: `W buildzie ${U.esc(prof.label)}. ${tips[k]}`,
            code: null,
          });
      }
    }
    return out;
  }

  function analyze(variant, ctx) {
    const files = variant.files;
    const all = [];
    for (const f of files)
      if (/\.(c|cc|cpp)$/.test(f.name)) {
        try {
          for (const s of analyzeFile(f, { files, tests: ctx.tests, allCode: files.map((x) => x.code).join('\n') }))
            all.push(s);
        } catch (e) {
          all.push({
            rule: 'error',
            impact: 'info',
            title: 'Nie udało się przeanalizować ' + f.name,
            why: U.esc(e.message),
            code: null,
          });
        }
      }
    for (const h of profileHints(ctx.prof, variant.name)) all.push(h);
    const rank = { błąd: 0, duży: 1, ostrzeżenie: 2, średni: 3, mały: 4, info: 5 };
    all.sort((a, b) => rank[a.impact] - rank[b.impact] || a.line - b.line);
    all.forEach((s, i) => {
      s.id = 'sg' + i;
    });
    return all;
  }

  CL.Suggest = { analyze, applyEdits };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
