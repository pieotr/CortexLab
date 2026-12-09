/* CortexLab — orkiestracja: helper (kompilacja), dane demo, uruchamianie emulatora i metryki */
(function (CL) {
  'use strict';
  const U = CL.U;
  const R = {};
  R.helper = { online: false, status: null, base: '' };

  R.probe = async () => {
    if (location.protocol === 'file:') {
      R.helper.online = false;
      return R.helper;
    }
    try {
      const r = await fetch(R.helper.base + '/api/status', { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      R.helper.online = !!j.ok;
      R.helper.status = j;
    } catch (e) {
      R.helper.online = false;
      R.helper.status = null;
    }
    return R.helper;
  };
  R.api = async (path, body) => {
    const r = await fetch(
      R.helper.base + path,
      body
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CortexLab': '1' },
            body: JSON.stringify(body),
          }
        : {},
    );
    const j = await r.json().catch(() => ({ error: 'Niepoprawna odpowiedź helpera' }));
    if (!r.ok || j.error) throw new Error(j.error || 'HTTP ' + r.status);
    return j;
  };
  R.waitJob = async (id, onProgress) => {
    for (;;) {
      const j = await R.api('/api/jobs/' + id);
      if (onProgress) onProgress(j);
      if (j.state !== 'running') {
        if (j.state === 'error') throw new Error(j.error || 'Błąd zadania');
        return j;
      }
      await U.sleep(350);
    }
  };
  /** Toolchain used by builds: the chosen one, else the saved default, else the first complete GCC (as the helper). */
  R.pickToolchain = (tcs, id, def) => {
    const ok = tcs.filter((t) => !t.problem);
    return (
      tcs.find((t) => t.id === id) ||
      tcs.find((t) => t.id === def) ||
      ok.find((t) => t.kind === 'gcc') ||
      ok[0] ||
      tcs[0] ||
      null
    );
  };
  R.fetchBytes = async (url) => {
    const r = await fetch(R.helper.base + url);
    if (!r.ok) throw new Error('Nie mogę pobrać ' + url);
    return new Uint8Array(await r.arrayBuffer());
  };
  R.gunzip = async (bytes) => {
    if (typeof DecompressionStream === 'undefined') throw new Error('Przeglądarka nie obsługuje DecompressionStream');
    const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(ds).arrayBuffer());
  };

  /** Kompilacja przez helper. variants: [{id,name,files}] configs: [...] -> [{variant,config,ok,log,cmds,bytes}] */
  R.buildFragment = async (variants, configs, toolchain, onProgress) => {
    const job = await R.api('/api/build/fragment', {
      variants,
      configs: configs.map((c) => ({
        id: c.id,
        label: c.label,
        opt: c.opt,
        lto: c.lto,
        fpu: c.fpu,
        flags: c.flags,
        core: c.core,
      })),
      toolchain,
    });
    const done = await R.waitJob(job.id, onProgress);
    const res = done.result;
    for (const b of res.builds) if (b.ok) b.bytes = await R.fetchBytes(b.elf);
    return { builds: res.builds, toolchain: res.toolchain };
  };

  /** Dane demo dla przykładu (tylko gdy kod nie był zmieniany). */
  R.demoBuilds = async (exId, hash, configs) => {
    const d = CL.DEMO && CL.DEMO.examples && CL.DEMO.examples[exId];
    if (!d || d.hash !== hash) return null;
    const out = [];
    for (const [k, b64] of Object.entries(d.builds)) {
      const [variant, config] = k.split('|');
      if (configs && !configs.some((c) => c.id === config)) continue;
      out.push({ variant, config, ok: true, log: '', cmds: [], bytes: await R.gunzip(U.b64ToBytes(b64)) });
    }
    return {
      builds: out,
      toolchain: { banner: CL.DEMO.toolchain + ' — dane demo', kind: 'clang', source: 'wbudowane demo' },
    };
  };

  /** Uruchom ELF i policz metryki. */
  R.analyze = (bytes, core, opts) => {
    const elf = CL.ELF.parseELF(bytes);
    const size = CL.ELF.sizeStats(elf);
    let run = null,
      error = null;
    try {
      run = CL.Machine.run(elf, Object.assign({ core, maxIns: (opts && opts.maxIns) || 40e6 }, opts || {}));
    } catch (e) {
      error = String(e.message || e);
    }
    if (run && !run.ok) error = run.halted.msg || 'Zatrzymano: ' + run.halted.kind;
    if (run) R.groupBenches(run);
    return { elf, size, run, error };
  };
  /** Powtórzenia tego samego benchmarku: pierwszy przebieg = zimny potok/cache, kolejne = rozgrzane.
   *  run.benches dostaje po jednym wpisie na benchmark (wartości z przebiegu reprezentatywnego). */
  R.groupBenches = (run) => {
    if (run._grouped) return run;
    const raw = run.benches,
      groups = new Map();
    for (const b of raw) {
      if (!groups.has(b.id)) groups.set(b.id, []);
      groups.get(b.id).push(b);
    }
    run.benchRuns = raw;
    run.benches = [...groups.values()].map((list) => {
      const cold = list[0],
        warm = list.slice(1);
      const rep = warm.length ? warm.reduce((a, b) => (b.cycles < a.cycles ? b : a)) : cold;
      const out = Object.assign({}, rep);
      out.reps = list.length;
      out.cold = cold.cycles;
      out.warm = warm.length ? rep.cycles : null;
      out.warmAvg = warm.length ? warm.reduce((x, y) => x + y.cycles, 0) / warm.length : null;
      out.pipe = CL.Timing.pipeModes(rep, warm.length ? rep.cycles : null);
      out.pipe.cold = cold.cycles;
      out.pipe.coldNonPipe = Math.round(cold.nonPipe);
      if (!out.trace) {
        const t = list.find((x) => x.trace);
        if (t) out.trace = t.trace;
      }
      return out;
    });
    run._grouped = true;
    return run;
  };

  /** Ślad potoku dla wybranego benchmarku (ponowne uruchomienie z zapisem). */
  R.trace = (elf, core, benchId, limit) =>
    R.groupBenches(CL.Machine.run(elf, { core, traceBench: benchId, traceLimit: limit || 3000, maxIns: 40e6 }));

  // ---- porównanie wyjść (ULP dla float)
  /** Odstęp między sąsiednimi liczbami float32 przy wartości |x|. */
  function ulpAt(x) {
    x = Math.abs(Math.fround(x));
    if (!Number.isFinite(x)) return NaN;
    if (x < 1.1754943508222875e-38) return 1.401298464324817e-45; // subnormale: stały krok 2^-149
    let e = Math.floor(Math.log2(x));
    if (2 ** e > x) e--;
    return 2 ** (e - 23);
  }
  R.ulpAt = ulpAt;
  function ulp32(a, b) {
    if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) && Number.isNaN(b) ? 0 : Infinity;
    const ia = CL.Thumb.f32bits(a) | 0,
      ib = CL.Thumb.f32bits(b) | 0;
    const oa = ia < 0 ? -2147483648 - ia : ia,
      ob = ib < 0 ? -2147483648 - ib : ib;
    return Math.abs(oa - ob);
  }
  /** Odstęp między sąsiednimi liczbami float64 przy wartości |x|. */
  function ulpAt64(x) {
    x = Math.abs(x);
    if (!Number.isFinite(x)) return NaN;
    if (x < 2.2250738585072014e-308) return 5e-324;
    let e = Math.floor(Math.log2(x));
    if (2 ** e > x) e--;
    return 2 ** (e - 52);
  }
  R.ulpAt64 = ulpAt64;
  const isFloatT = (t) => t === 'f32' || t === 'f64';
  /** Różnica dwóch wyjść (wartości po kolei). Typ float: ULP względem typu bieżącego wyjścia. */
  function cmpValues(o, r) {
    let maxAbs = 0,
      maxUlp = 0,
      diff = 0,
      maxRel = 0,
      refMax = 0,
      first = -1,
      nanMis = 0;
    const f32 = o.type === 'f32',
      f64 = o.type === 'f64';
    const n = Math.min(o.values.length, r.values.length);
    for (let i = 0; i < n; i++) {
      const a = o.values[i],
        b = r.values[i];
      if (Math.abs(b) > refMax) refMax = Math.abs(b);
      if (a === b || (Number.isNaN(a) && Number.isNaN(b))) continue;
      diff++;
      if (first < 0) first = i;
      if (Number.isNaN(a) !== Number.isNaN(b)) nanMis++;
      const ad = Math.abs(a - b);
      if (ad > maxAbs || Number.isNaN(ad)) maxAbs = Number.isNaN(ad) ? Infinity : ad;
      if (Math.abs(b) > 1e-30) maxRel = Math.max(maxRel, ad / Math.abs(b));
      if (f32) maxUlp = Math.max(maxUlp, ulp32(a, b));
      else if (f64) maxUlp = Math.max(maxUlp, ad / ulpAt64(Math.max(Math.abs(a), Math.abs(b))) || 0);
    }
    const unit = f32 ? ulpAt(refMax) : f64 ? ulpAt64(refMax) : 0;
    return {
      type: o.type,
      refType: r.type,
      n,
      diff,
      first,
      nanMis,
      maxAbs,
      maxRel,
      maxUlp,
      // |Δ| w krokach float przy największej wartości wyjścia: nie rośnie sztucznie przy wynikach bliskich zera
      scaleUlp: unit && refMax > 0 && Number.isFinite(maxAbs) ? maxAbs / unit : maxUlp,
      refMax,
      lenMismatch: o.values.length !== r.values.length,
      exact: diff === 0 && o.values.length === r.values.length,
    };
  }
  R.compareOutputs = (ref, cur) =>
    cur.map((o) => {
      const r = ref.find((x) => x.name === o.name);
      return r ? Object.assign({ name: o.name }, cmpValues(o, r)) : { name: o.name, missing: true };
    });

  // ---- spójność wyjść między buildami i wariantami (bez pisania testów)
  /** Ile ULP skali wyjścia uznajemy za zwykłe zaokrąglenia (FMA, kolejność dodawania, soft vs FPU). */
  R.OUT_TOL = 16;
  /** Klasy od najlepszej do najgorszej. level: 0 = zgodne, 1 = do sprawdzenia, 2 = błąd. */
  R.OUT_CLASS = {
    same: { level: 0, sym: '=', label: 'identyczne bit w bit' },
    round: { level: 0, sym: '≈', label: 'float: różnica w granicach zaokrągleń' },
    skip: { level: 0, sym: '·', label: 'nie do porównania (inny typ albo brak odpowiednika)' },
    float: { level: 1, sym: '≉', label: 'float: różnica większa niż zaokrąglenia' },
    text: { level: 2, sym: '≠', label: 'inny tekst' },
    int: { level: 2, sym: '≠', label: 'liczby całkowite różnią się' },
    shape: { level: 2, sym: '✗', label: 'brak wyjścia albo inna liczba elementów' },
  };
  const RANK = ['same', 'round', 'skip', 'float', 'text', 'shape', 'int'];
  R.worstClass = (list) => list.reduce((w, c) => (RANK.indexOf(c) > RANK.indexOf(w) ? c : w), 'same');

  const argOf = (name) => String(name).split('→').pop().trim();
  /** Pary wyjść: po nazwie, potem po nazwie parametru (część po „→”, gdy warianty mają inne nazwy funkcji),
   *  na końcu po kolejności. how: name | arg | pos | extra (brak w referencji) | missing (brak w buildzie). */
  R.pairOutputs = (ref, cur) => {
    const used = new Set(),
      pairs = [];
    const take = (o, how, pred) => {
      const j = ref.findIndex((r, k) => !used.has(k) && pred(r, k));
      if (j < 0) return false;
      used.add(j);
      pairs.push({ o, r: ref[j], ri: j, how });
      return true;
    };
    const left = cur.filter((o) => !take(o, 'name', (r) => r.name === o.name));
    const uniq = (list, a) => list.filter((x) => argOf(x.name) === a).length === 1;
    const left2 = left.filter(
      (o) =>
        !take(o, 'arg', (r) => argOf(r.name) === argOf(o.name) && uniq(ref, argOf(o.name)) && uniq(cur, argOf(o.name))),
    );
    for (const o of left2) {
      const i = cur.indexOf(o);
      if (!take(o, 'pos', (r, k) => k === i && r.type === o.type))
        pairs.push({ o, r: null, ri: Infinity, how: 'extra' });
    }
    ref.forEach((r, k) => {
      if (!used.has(k)) pairs.push({ o: null, r, ri: k, how: 'missing' });
    });
    return pairs.sort((a, b) => a.ri - b.ri);
  };

  /** Klasa jednej pary wyjść. Całkowite muszą być identyczne; float może się różnić o zaokrąglenia. */
  R.classifyPair = (p, tol) => {
    tol = tol == null ? R.OUT_TOL : tol;
    if (!p.o) return { cls: 'shape', why: 'tego wyjścia nie ma w buildzie' };
    if (!p.r) return { cls: 'skip', why: 'brak odpowiednika w referencji' };
    const fo = isFloatT(p.o.type),
      fr = isFloatT(p.r.type);
    if (fo !== fr)
      return {
        cls: 'skip',
        why: `inny typ (${p.r.type} w referencji, ${p.o.type} tutaj), wartości nie są porównywane`,
      };
    const s = cmpValues(p.o, p.r);
    let cls;
    if (s.lenMismatch) cls = 'shape';
    else if (s.exact) cls = 'same';
    else if (!fo) cls = 'int';
    else cls = !s.nanMis && s.scaleUlp <= tol ? 'round' : 'float';
    return Object.assign({ cls }, s);
  };

  const NUM_RE = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|[-+]?(?:nan|inf(?:inity)?)\b/gi;
  function splitNums(s) {
    const parts = [],
      nums = [];
    let last = 0;
    s.replace(NUM_RE, (m, off) => {
      parts.push(s.slice(last, off));
      nums.push(m);
      last = off + m.length;
      return m;
    });
    parts.push(s.slice(last));
    return { parts, nums };
  }
  /** Krok zapisu liczby: 1.2340 → 1e-4, 1.5e-3 → 1e-4. */
  function quantum(t) {
    const m = /^[-+]?\d*(?:\.(\d*))?(?:[eE]([-+]?\d+))?$/.exec(t);
    return m ? 10 ** ((+m[2] || 0) - (m[1] || '').length) : 0;
  }
  /** Porównanie plików tekstowych (printf, fprintf): liczby całkowite muszą się zgadzać, a liczby z kropką
   *  mogą różnić się o ostatnią wypisaną cyfrę albo o tol ULP float32. */
  R.compareText = (ref, cur, tol) => {
    tol = tol == null ? R.OUT_TOL : tol;
    if (ref === cur) return { cls: 'same' };
    const A = ref.split('\n'),
      B = cur.split('\n');
    let line = 0;
    while (line < A.length && line < B.length && A[line] === B[line]) line++;
    const out = { line: line + 1, refLine: A[line] ?? '', curLine: B[line] ?? '' };
    const a = splitNums(ref),
      b = splitNums(cur);
    if (a.nums.length !== b.nums.length || a.parts.some((p, i) => p !== b.parts[i]))
      return Object.assign({ cls: 'text' }, out);
    let ints = 0,
      floats = 0,
      maxRel = 0;
    for (let i = 0; i < a.nums.length; i++) {
      const x = a.nums[i],
        y = b.nums[i];
      if (x === y) continue;
      const fl = /[.eEnN]/.test(x + y);
      if (!fl) {
        ints++;
        continue;
      }
      floats++;
      const vx = +x,
        vy = +y,
        d = Math.abs(vx - vy);
      const allowed = 1.01 * Math.max(quantum(x), quantum(y)) + tol * ulpAt(Math.max(Math.abs(vx), Math.abs(vy)));
      if (!(d <= allowed)) maxRel = Math.max(maxRel, Number.isFinite(d) ? d / Math.max(Math.abs(vx), 1e-30) : Infinity);
    }
    const cls = ints ? 'int' : maxRel ? 'float' : 'round';
    return Object.assign({ cls, ints, floats, maxRel }, out);
  };

  /** Spójność wyjść wszystkich buildów.
   *  builds: [{key, variant, outputs, files}] (tylko udane), refKey: build referencyjny.
   *  Zwraca wiersze (wyjścia referencji + dodatkowe), komórki dla każdego buildu, podsumowanie wariantów. */
  R.outputConsistency = (builds, refKey, tol) => {
    const byKey = new Map(builds.map((b) => [b.key, b]));
    const ref = byKey.get(refKey) || builds[0];
    if (!ref) return null;
    const rows = [];
    const rowOf = (kind, name, type) => {
      let i = rows.findIndex((r) => r.kind === kind && r.name === name);
      if (i < 0) i = rows.push({ kind, name, type }) - 1;
      return i;
    };
    (ref.outputs || []).forEach((o) => rowOf('out', o.name, o.type));
    (ref.files || []).forEach((f) => rowOf('file', f.name, 'text'));
    const cmpBuild = (b, r) => {
      const cells = [];
      for (const p of R.pairOutputs(r.outputs || [], b.outputs || [])) {
        const c = R.classifyPair(p, tol);
        const nm = p.r ? p.r.name : p.o.name;
        cells.push(Object.assign(c, { how: p.how, name: p.o ? p.o.name : nm, refName: p.r && p.r.name, kind: 'out' }));
      }
      const rf = r.files || [],
        bf = b.files || [];
      for (const f of rf) {
        const g = bf.find((x) => x.name === f.name);
        cells.push(
          g
            ? Object.assign(R.compareText(f.text, g.text, tol), { name: f.name, refName: f.name, kind: 'file' })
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
      cells.set(b.key, { row, cls: cs.length ? R.worstClass(cs.map((c) => c.cls)) : 'same', none: !cs.length });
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
          return { key: b.key, cls: cs.length ? R.worstClass(cs.map((c) => c.cls)) : 'same' };
        });
      variants.push({
        id: vid,
        ref: vref.key,
        n: own.length,
        inner: inner.length ? R.worstClass(inner.map((x) => x.cls)) : 'same',
        innerBad: inner.filter((x) => R.OUT_CLASS[x.cls].level > 0).map((x) => x.key),
        vsRef: cells.get(vref.key).cls,
      });
    }
    const count = {};
    for (const [, c] of cells) count[c.cls] = (count[c.cls] || 0) + 1;
    const maxUlp = Math.max(
      0,
      ...[...cells.values()].flatMap((c) =>
        [...c.row.values()].filter((x) => x.cls === 'round').map((x) => x.scaleUlp || 0),
      ),
    );
    return { ref: ref.key, rows, cells, variants, count, maxUlp, empty: !rows.length };
  };

  CL.Runner = R;
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
