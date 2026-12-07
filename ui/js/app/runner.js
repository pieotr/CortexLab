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
  R.compareOutputs = (ref, cur) => {
    const res = [];
    for (const o of cur) {
      const r = ref.find((x) => x.name === o.name);
      if (!r) {
        res.push({ name: o.name, missing: true });
        continue;
      }
      let maxAbs = 0,
        maxUlp = 0,
        diff = 0,
        maxRel = 0,
        refMax = 0;
      const n = Math.min(o.values.length, r.values.length);
      for (let i = 0; i < n; i++) {
        const a = o.values[i],
          b = r.values[i];
        if (Math.abs(b) > refMax) refMax = Math.abs(b);
        if (a !== b) diff++;
        const ad = Math.abs(a - b);
        if (ad > maxAbs) maxAbs = ad;
        if (Math.abs(b) > 1e-30) maxRel = Math.max(maxRel, ad / Math.abs(b));
        if (o.type === 'f32') maxUlp = Math.max(maxUlp, ulp32(a, b));
      }
      res.push({
        name: o.name,
        type: o.type,
        n,
        diff,
        maxAbs,
        maxRel,
        maxUlp,
        // |Δ| w krokach float32 przy największej wartości wyjścia: nie rośnie sztucznie przy wynikach bliskich zera
        scaleUlp: o.type === 'f32' && refMax > 0 && Number.isFinite(maxAbs) ? maxAbs / ulpAt(refMax) : maxUlp,
        refMax,
        lenMismatch: o.values.length !== r.values.length,
        exact: diff === 0 && o.values.length === r.values.length,
      });
    }
    return res;
  };

  CL.Runner = R;
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
