/* CortexLab — optymalizator: przeszukiwanie flag kompilatora, transformacji źródła (reguły sugestii
 * i ich kombinacje) oraz zamian na funkcje CMSIS-DSP. Każdy kandydat jest kompilowany, symulowany
 * i weryfikowany (wyjścia względem referencji, testy jednostkowe). Wynik: ranking i front Pareto. */
(function (CL) {
  'use strict';
  const U = CL.U,
    R = CL.Runner,
    H = CL.Harness,
    EX = CL.Examples;
  const O = {};

  // ---- katalog flag --------------------------------------------------------------
  O.flagSets = (kind, level) => {
    const base = [
      { k: 'O2', opt: 'O2', lto: false, flags: '', d: 'punkt odniesienia' },
      { k: 'O3', opt: 'O3', lto: false, flags: '', d: 'agresywny inline, unswitching' },
      { k: 'Os', opt: 'Os', lto: false, flags: '', d: 'rozmiar' },
      { k: 'O2+LTO', opt: 'O2', lto: true, flags: '', d: 'optymalizacja całego programu' },
      { k: 'O3+LTO', opt: 'O3', lto: true, flags: '', d: '' },
      {
        k: 'Ofast',
        opt: 'Ofast',
        lto: false,
        flags: '',
        d: '-ffast-math: reasocjacja float, bez NaN i inf (wyniki mogą się różnić bardziej niż o kilka ULP)',
        fast: true,
      },
      { k: 'Ofast+LTO', opt: 'Ofast', lto: true, flags: '', d: '', fast: true },
      { k: 'O3 unroll', opt: 'O3', lto: false, flags: '-funroll-loops', d: 'rozwijanie pętli' },
      { k: 'O3 unroll+LTO', opt: 'O3', lto: true, flags: '-funroll-loops', d: '' },
      {
        k: 'O2 FMA',
        opt: 'O2',
        lto: false,
        flags: '-ffp-contract=fast -fno-math-errno',
        d: 'scalanie a*b+c w VFMA także między instrukcjami (GCC robi to domyślnie, clang nie), sqrtf bez errno',
        fast: true,
      },
      {
        k: 'O3 FMA unroll+LTO',
        opt: 'O3',
        lto: true,
        flags: '-ffp-contract=fast -fno-math-errno -funroll-loops',
        d: '',
        fast: true,
      },
      { k: 'Os+LTO', opt: 'Os', lto: true, flags: '', d: '' },
    ];
    if (kind === 'gcc')
      base.push(
        {
          k: 'O3 unroll+varexp',
          opt: 'O3',
          lto: false,
          flags: '-funroll-loops -fvariable-expansion-in-unroller',
          d: 'GCC: rozwinięcie z kilkoma akumulatorami',
          fast: false,
        },
        {
          k: 'Ofast unroll+varexp+LTO',
          opt: 'Ofast',
          lto: true,
          flags: '-funroll-loops -fvariable-expansion-in-unroller',
          d: 'GCC',
          fast: true,
        },
        {
          k: 'O2 ipa-pta',
          opt: 'O2',
          lto: true,
          flags: '-fipa-pta',
          d: 'GCC: analiza aliasów międzyproceduralna (z LTO)',
        },
        {
          k: 'O3 sched-pressure',
          opt: 'O3',
          lto: false,
          flags: '-fsched-pressure -fschedule-insns',
          d: 'GCC: szeregowanie przed alokacją rejestrów',
        },
      );
    else
      base.push({
        k: 'O3 unroll x8',
        opt: 'O3',
        lto: false,
        flags: '-funroll-loops -mllvm -unroll-count=8',
        d: 'clang: wymuszone rozwinięcie ×8',
      });
    const n = level === 'quick' ? 6 : level === 'full' ? 12 : base.length;
    return base.slice(0, n);
  };

  // ---- zamiany na CMSIS-DSP (proste, kanoniczne pętle) ----------------------------
  const ID = '[A-Za-z_]\\w*';
  O.cmsisCandidates = (variant) => {
    const res = [];
    for (const file of variant.files) {
      if (!/\.(c|cc|cpp)$/.test(file.name)) continue;
      const src = file.code;
      const fre = new RegExp(
        `(^|\\n)([ \\t]*(?:static\\s+)?(?:inline\\s+)?(float|void|float32_t)\\s+(${ID})\\s*\\(([^)]*)\\)\\s*\\{)([\\s\\S]*?)\\n\\}`,
        'g',
      );
      let m;
      while ((m = fre.exec(src))) {
        const head = m[2],
          ret = m[3],
          fname = m[4],
          body = m[6];
        const loop = body.match(
          new RegExp(
            `for\\s*\\(\\s*(?:int|uint32_t|size_t|unsigned|int32_t)?\\s*(${ID})\\s*=\\s*0\\s*;\\s*\\1\\s*<\\s*(${ID})\\s*;\\s*(?:\\1\\+\\+|\\+\\+\\1|\\1\\s*\\+=\\s*1)\\s*\\)\\s*\\{?\\s*([^;{}]*);\\s*\\}?`,
          ),
        );
        if (!loop) continue;
        const iv = loop[1],
          n = loop[2],
          st = loop[3].replace(/\s+/g, ' ').trim();
        const ix = `\\[\\s*${iv}\\s*\\]`;
        let repl = null,
          fn = '',
          why = '';
        let q;
        if (ret !== 'void' && (q = st.match(new RegExp(`^(${ID})\\s*\\+=\\s*(${ID})${ix}\\s*\\*\\s*(${ID})${ix}$`)))) {
          fn = 'arm_dot_prod_f32';
          why = 'iloczyn skalarny';
          repl = `{\n    float32_t cl_r;\n    arm_dot_prod_f32(${q[2]}, ${q[3]}, (uint32_t)(${n}), &cl_r);\n    return cl_r;\n}`;
        } else if (
          ret === 'void' &&
          (q = st.match(new RegExp(`^(${ID})${ix}\\s*=\\s*(${ID})${ix}\\s*([*+-])\\s*(${ID})${ix}$`)))
        ) {
          fn = { '*': 'arm_mult_f32', '+': 'arm_add_f32', '-': 'arm_sub_f32' }[q[3]];
          why = 'operacja na wektorach';
          repl = `{\n    ${fn}(${q[2]}, ${q[4]}, ${q[1]}, (uint32_t)(${n}));\n}`;
        } else if (
          ret === 'void' &&
          (q = st.match(new RegExp(`^(${ID})${ix}\\s*=\\s*(${ID})${ix}\\s*\\*\\s*(${ID}|[0-9.]+f?)$`)))
        ) {
          fn = 'arm_scale_f32';
          why = 'skalowanie wektora';
          repl = `{\n    arm_scale_f32(${q[2]}, ${q[3]}, ${q[1]}, (uint32_t)(${n}));\n}`;
        } else if (
          ret === 'void' &&
          (q = st.match(new RegExp(`^(${ID})${ix}\\s*=\\s*(sinf|cosf)\\s*\\(\\s*(${ID})${ix}\\s*\\)$`)))
        ) {
          fn = q[2] === 'sinf' ? 'arm_sin_f32' : 'arm_cos_f32';
          why = 'przybliżenie z tablicy, maks. błąd ok. 2·10⁻⁵';
          repl = `{\n    for (uint32_t cl_i = 0; cl_i < (uint32_t)(${n}); cl_i++) ${q[1]}[cl_i] = ${fn}(${q[3]}[cl_i]);\n}`;
        } else if (
          ret !== 'void' &&
          (q = st.match(new RegExp(`^(${ID})\\s*\\+=\\s*(${ID})${ix}\\s*\\*\\s*\\2${ix}$`)))
        ) {
          fn = 'arm_power_f32';
          why = 'suma kwadratów';
          repl = `{\n    float32_t cl_r;\n    arm_power_f32(${q[2]}, (uint32_t)(${n}), &cl_r);\n    return cl_r;\n}`;
        } else if (ret !== 'void' && (q = st.match(new RegExp(`^(${ID})\\s*\\+=\\s*(${ID})${ix}$`)))) {
          fn = 'arm_accumulate_f32';
          why = 'suma elementów';
          repl = `{\n    float32_t cl_r;\n    arm_accumulate_f32(${q[2]}, (uint32_t)(${n}), &cl_r);\n    return cl_r;\n}`;
        }
        if (!repl) continue;
        // the call replaces the whole body: besides the loop it may only hold the zeroed accumulator and its return
        // (float s = 0; … return s;), anything else (another start value, scaling of the result) would be lost
        const rest = body
          .replace(loop[0], '')
          .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
          .trim();
        const acc = ret !== 'void' ? q[1] : '';
        const accOk = new RegExp(
          `^(?:float32_t|float)\\s+${acc}\\s*=\\s*(?:0+\\.?0*|\\.0+)f?\\s*;\\s*return\\s+${acc}\\s*;$`,
        );
        if (acc ? !accOk.test(rest) : rest !== '') continue;
        const start = m.index + m[1].length,
          end = m.index + m[0].length;
        let code = src.slice(0, start) + head.replace(/\{$/, '').trimEnd() + '\n' + repl + src.slice(end);
        if (!/#\s*include\s*["<]arm_math\.h[">]/.test(code)) code = '#include "arm_math.h"\n' + code;
        res.push({ file: file.name, fn: fname, cmsis: fn, why, code });
      }
    }
    return res;
  };

  // ---- weryfikacja ---------------------------------------------------------------
  function verify(ref, b, tol) {
    if (!b.run || b.error) return { ok: false, why: b.error || 'brak wyniku' };
    // 0 cycles in the measurement window: the compiler removed the measured code, the candidate is not "the fastest"
    const bc = b.run.benches && b.run.benches[0];
    if (bc && !(bc.cycles > 0))
      return { ok: false, why: 'pusty pomiar: 0 cykli w oknie benchmarku (kompilator usunął mierzony kod)' };
    const tf = b.run.tests.filter((t) => !t.pass);
    if (tf.length) return { ok: false, why: 'testy: ' + tf.map((t) => t.name).join(', ') };
    if (!ref) return { ok: true, maxRel: 0 };
    // an output of the reference the candidate does not give is a different program, not a faster one
    const gone = ref.run.outputs.find((o) => !b.run.outputs.some((x) => x.name === o.name));
    if (gone) return { ok: false, why: 'brak wyjścia ' + gone.name };
    const cmp = R.compareOutputs(ref.run.outputs, b.run.outputs);
    let worst = 0,
      worstAbs = 0;
    for (const c of cmp) {
      if (c.missing) return { ok: false, why: 'wyjście spoza referencji ' + c.name };
      if (c.lenMismatch) return { ok: false, why: 'inna liczba elementów wyjścia ' + c.name };
      // integers change only when the program does something else: no tolerance, except with -ffast-math flags
      // (float computed in another order can round to another integer)
      if (c.diff && /^[iu]\d+$/.test(c.type || '') && !(b.c && b.c.fast))
        return { ok: false, why: `wyjście całkowite ${c.name} różni się od referencji`, maxRel: c.maxRel };
      // scale: the largest finite value of the reference (an inf in it would make every difference look like 0)
      const rv = (ref.run.outputs.find((o) => o.name === c.name) || {}).values || [];
      let fin = 0;
      for (const v of rv) if (Number.isFinite(v) && Math.abs(v) > fin) fin = Math.abs(v);
      const scale = Math.max(1e-6, fin);
      worst = Math.max(worst, (c.maxAbs || 0) / scale);
      worstAbs = Math.max(worstAbs, c.maxAbs || 0);
    }
    return worst <= tol
      ? { ok: true, maxRel: worst, maxAbs: worstAbs }
      : {
          ok: false,
          // NaN or an infinity on one side only gives an infinite difference ("∞%" says nothing)
          why: Number.isFinite(worst)
            ? `wynik różni się o ${U.fmt(worst * 100, 4)}% (limit ${U.fmt(tol * 100, 4)}%)`
            : 'wynik ma NaN albo nieskończoność tam, gdzie referencja ma inną wartość',
          maxRel: worst,
        };
  }

  O.verify = verify;

  /**
   * Ranking and Pareto front of verified candidates. Each core is measured against its own -O2 reference: cycles
   * (and flash) of different cores are not comparable, so the score is the ratio to the reference of the core and
   * the Pareto front is built per core. Sets on every candidate: cyc, flash, speedup, pareto.
   */
  O.rank = (cand, refs, opts) => {
    const benchCyc = (e) => (e.run && e.run.benches[0] ? e.run.benches[0].cycles : Infinity);
    for (const e of cand) {
      e.cyc = benchCyc(e);
      e.flash = e.size ? e.size.flash : null;
      const r = refs[e.c.core];
      e.speedup = r && e.cyc ? benchCyc(r) / e.cyc : null;
      e.pareto = false;
    }
    const ok = cand.filter((e) => e.ver && e.ver.ok && e.cyc < Infinity);
    const fits = ok.filter((e) => !opts.maxFlash || (e.flash || 0) <= opts.maxFlash * 1024);
    const rel = (e, k) => {
      const r = refs[e.c.core];
      const base = r && (k === 'cyc' ? benchCyc(r) : r.size && r.size.flash);
      const v = k === 'cyc' ? e.cyc : e.flash;
      return v == null ? Infinity : base ? v / base : v;
    };
    const score = (e) =>
      opts.goal === 'size'
        ? rel(e, 'flash')
        : opts.goal === 'balance'
          ? Math.log(rel(e, 'cyc')) + 0.5 * Math.log(rel(e, 'flash'))
          : rel(e, 'cyc');
    fits.sort((a, b) => score(a) - score(b) || a.cyc - b.cyc);
    const pareto = [];
    for (const core of [...new Set(ok.map((e) => e.c.core))]) {
      let bestF = Infinity;
      ok.filter((e) => e.c.core === core)
        .sort((a, b) => a.cyc - b.cyc || (a.flash ?? Infinity) - (b.flash ?? Infinity))
        .forEach((e) => {
          if (e.flash != null && e.flash < bestF) {
            pareto.push(e);
            bestF = e.flash;
          }
        });
    }
    pareto.forEach((e) => {
      e.pareto = true;
    });
    return { ok, ranking: fits, pareto };
  };

  // ---- przebieg ---------------------------------------------------------------------
  O.run = async (opts, onStage) => {
    const S = CL.S;
    if (!R.helper.online)
      throw new Error('Optymalizator kompiluje kod, więc potrzebuje helpera (python -m cortexlab) i kompilatora.');
    const st = R.helper.status || {};
    const tc =
      (st.toolchains || []).find((t) => t.id === S.toolchain) ||
      (st.toolchains || []).find((t) => t.id === st.default_toolchain) ||
      (st.toolchains || []).find((t) => t.kind === 'gcc') ||
      (st.toolchains || [])[0];
    const kind = tc ? tc.kind : 'gcc';
    const cores = opts.cores && opts.cores.length ? opts.cores : [S.coreId];
    const base = S.variants[opts.variant || 0];
    // FPU w rdzeniu: hard; bez FPU konfiguracja i tak liczy float programowo (EX.mkCfg pomija tryb FPU w id)
    const fpuMode = () => 'hard';
    const flagSets = O.flagSets(kind, opts.level);
    const budget = { quick: 30, full: 90, deep: 220 }[opts.level] || 60;
    const cand = [];
    let builds = 0;
    const log = (m) => {
      onStage && onStage({ log: m, builds, budget });
    };
    const mkCfg = (fs, core) =>
      Object.assign(EX.mkCfg(fs.opt, fs.lto, fpuMode(core), fs.flags, core), { fk: fs.k, fast: !!fs.fast });
    async function build(variants, cfgs, stage) {
      const left = budget - builds;
      if (left <= 0) return [];
      const pairs = [];
      for (const v of variants) for (const c of cfgs) pairs.push([v, c]);
      const use = pairs.slice(0, left);
      const vs = [...new Set(use.map((p) => p[0]))],
        cs = [...new Map(use.map((p) => [p[1].id, p[1]])).values()];
      // each variant only with its own configurations of the cut list: the build is variants × configurations,
      // which without "only" would build more than the budget allows
      const req = vs.map((v) => {
        const vf = H.variantFiles(v, S.bench, S.tests, null);
        return { id: v.id, name: v.name, files: vf.files, only: use.filter((p) => p[0] === v).map((p) => p[1].id) };
      });
      log(`${stage}: ${U.pl(use.length, 'build', 'buildy', 'buildów')}…`);
      const res = await R.buildFragment(
        req,
        cs,
        S.toolchain,
        (j) => onStage && onStage({ progress: j, builds: builds + j.done, budget }),
      );
      builds += res.builds.length;
      const out = [];
      for (const b of res.builds) {
        const v = vs.find((x) => x.id === b.variant),
          c = cs.find((x) => x.id === b.config);
        const e = { v, c, stage, ok: b.ok, log: b.log };
        if (b.ok && b.bytes) Object.assign(e, CL.App.analyzeOne(b.bytes, c));
        out.push(e);
        await U.sleep(0);
      }
      return out;
    }
    const benchCyc = (e) => (e.run && e.run.benches[0] ? e.run.benches[0].cycles : Infinity);
    const refs = {};
    // 1. referencja: wariant bazowy -O2 dla każdego rdzenia
    const v0 = {
      id: 'R',
      name: base.name + ' (referencja)',
      files: JSON.parse(JSON.stringify(base.files)),
      desc: 'oryginał',
    };
    for (const e of await build(
      [v0],
      cores.map((c) => mkCfg(flagSets[0], c)),
      'Referencja -O2',
    )) {
      if (!e.run || e.error) throw new Error('Kod bazowy nie działa w -O2: ' + (e.error || e.log || '').slice(0, 300));
      refs[e.c.core] = e;
      e.ver = verify(null, e, opts.tol);
      cand.push(e);
    }
    // 2. flagi
    const fl = await build(
      [v0],
      cores.flatMap((c) => flagSets.slice(1).map((fs) => mkCfg(fs, c))),
      'Flagi kompilatora',
    );
    fl.forEach((e) => {
      e.ver = verify(refs[e.c.core], e, opts.tol);
      cand.push(e);
    });
    const topFlags = (core) =>
      cand
        .filter((e) => e.c.core === core && e.ver && e.ver.ok && e.v === v0)
        .sort((a, b) => benchCyc(a) - benchCyc(b))
        .slice(0, 2)
        .map((e) => e.c);
    // 3. transformacje źródła (każda osobno)
    const sug = CL.Suggest.analyze(base, { tests: S.tests, prof: null }).filter((s) => s.code && s.rule !== 'volatile');
    const tvars = sug.slice(0, opts.level === 'quick' ? 3 : 8).map((s, i) => ({
      id: 'T' + (i + 1),
      name: s.title.slice(0, 60),
      desc: s.title,
      rule: s.rule,
      files: base.files.map((f) => (f.name === s.file ? { name: f.name, code: s.code } : Object.assign({}, f))),
    }));
    // 4. CMSIS-DSP
    const cms = st.cmsis && st.cmsis.available && opts.cmsis !== false ? O.cmsisCandidates(base) : [];
    cms.forEach((c, i) =>
      tvars.push({
        id: 'C' + (i + 1),
        name: 'CMSIS: ' + c.cmsis,
        desc: `${c.fn}() → ${c.cmsis} (${c.why})`,
        rule: 'cmsis',
        files: base.files.map((f) => (f.name === c.file ? { name: f.name, code: c.code } : Object.assign({}, f))),
      }),
    );
    if (tvars.length) {
      for (const core of cores) {
        const tf = topFlags(core);
        if (!tf.length) continue;
        const out = await build(tvars, tf, 'Transformacje źródła (' + CL.Timing.CORES[core].short + ')');
        out.forEach((e) => {
          e.ver = verify(refs[e.c.core], e, opts.tol);
          cand.push(e);
        });
      }
    }
    // 5. kombinacje: najlepszy wariant + kolejna reguła (zachłannie, 2 kroki)
    if (opts.level !== 'quick') {
      for (const core of cores) {
        let cur = cand
          .filter((e) => e.c.core === core && e.ver && e.ver.ok && e.v !== v0 && e.v.id[0] === 'T')
          .sort((a, b) => benchCyc(a) - benchCyc(b))[0];
        for (let step = 0; step < 2 && cur && builds < budget; step++) {
          const s2 = CL.Suggest.analyze(cur.v, { tests: S.tests, prof: null }).filter(
            (s) => s.code && s.rule !== 'volatile' && s.rule !== cur.v.rule,
          );
          if (!s2.length) break;
          const vs = s2.slice(0, 3).map((s, i) => ({
            id: cur.v.id + '+' + (i + 1),
            name: (cur.v.name + ' + ' + s.title).slice(0, 80),
            desc: cur.v.desc + ' + ' + s.title,
            rule: s.rule,
            files: cur.v.files.map((f) => (f.name === s.file ? { name: f.name, code: s.code } : Object.assign({}, f))),
          }));
          const out = await build(vs, [cur.c], 'Kombinacje (' + CL.Timing.CORES[core].short + ')');
          out.forEach((e) => {
            e.ver = verify(refs[e.c.core], e, opts.tol);
            cand.push(e);
          });
          const nb = out.filter((e) => e.ver && e.ver.ok).sort((a, b) => benchCyc(a) - benchCyc(b))[0];
          if (!nb || benchCyc(nb) >= benchCyc(cur)) break;
          cur = nb;
        }
      }
    }
    // ranking
    const { ok, ranking: fits, pareto } = O.rank(cand, refs, opts);
    log(
      `Gotowe: ${U.pl(builds, 'build', 'buildy', 'buildów')}, ${U.pl(ok.length, 'poprawny kandydat', 'poprawnych kandydatów', 'poprawnych kandydatów')}.`,
    );
    return { cand, ranking: fits, pareto, refs, builds, budget, toolchain: tc, cores };
  };

  CL.Optimizer = O;
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
