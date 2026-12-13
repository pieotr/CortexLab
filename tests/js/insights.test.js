'use strict';
// Analysis engine (ui/js/app/insights.js): bottlenecks, instruction mix, hot functions, soft-float, loops,
// branch-target alignment (static attribution must equal the what-if experiment), clock/flash sweep, pairwise
// comparisons of builds, ranking and findings (order, thresholds, wording, escaping); also the command palette search
// (ui/js/app/shell.js) and one version number in every file.
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { CL, load } = require('./helpers.js');

load([
  'app/util.js',
  'app/shell.js',
  'app/cparse.js',
  'app/harness.js',
  'app/runner.js',
  'app/pipeline.js',
  'app/elfan.js',
  'app/insights.js',
  'app/examples.js',
  'demo_data.js',
]);
const R = CL.Runner,
  I = CL.Insights;

/** A build as CL.ViewsHelpers.M() describes it, from a demo ELF. */
function mk(ex, key, coreId, extra) {
  const core = JSON.parse(JSON.stringify(CL.Timing.CORES[coreId || 'm4']));
  const bytes = zlib.gunzipSync(Buffer.from(CL.DEMO.examples[ex].builds[key], 'base64'));
  const a = R.analyze(bytes, core);
  a.bytes = bytes;
  const bench = a.run.benches[0];
  return Object.assign(
    {
      key,
      b: a,
      bench,
      core,
      mhz: core.clockMHz,
      cyc: bench.cycles,
      flash: a.size ? a.size.flash : null,
      label: ex + ' ' + key,
      v: { id: key[0] },
      c: { opt: 'O2', lto: false, fpu: 'hard', flags: '', core: core.id },
      tPass: 0,
      tTot: 0,
    },
    extra || {},
  );
}

test('bottlenecks: execution plus stalls add up to the cycles of the benchmark', () => {
  const m = mk('dot', 'A|O0');
  const bn = I.bottlenecks(m.bench);
  const st = bn.list.reduce((a, r) => a + r.cyc, 0);
  assert.equal(bn.exec + st, m.bench.cycles);
  assert.equal(st, bn.stall);
  assert.ok(bn.list.length > 0, 'O0 code waits for loads');
  for (let i = 1; i < bn.list.length; i++) assert.ok(bn.list[i - 1].cyc >= bn.list[i].cyc, 'sorted by cycles');
  // docs/user-guide.md (Analiza → Gdzie idą cykle): „przy każdej przyczynie porada”
  for (const r of bn.list) assert.ok(r.label && r.color && r.advice, r.key);
});

test('bottlenecks: every stall reason the Cortex-M55 model reports in the examples has advice', () => {
  // user guide: „przestoje potoku według przyczyny, przy każdej przyczynie porada”; Helium (vpipe, vec, vpr) też
  const none = [];
  for (const [ex, e] of Object.entries(CL.DEMO.examples))
    for (const key of Object.keys(e.builds)) {
      if (!/m55/.test(key)) continue;
      const m = mk(ex, key, 'm55');
      for (const r of I.bottlenecks(m.bench, m.core).list) if (!r.advice) none.push(`${ex} ${key}: ${r.key}`);
    }
  assert.deepEqual(none, []);
});

test('mix: groups cover every instruction class, cycles equal the execution cycles of the classes', () => {
  const m = mk('fir', 'A|O2');
  const mx = I.mix(m.bench);
  const sum = Object.values(m.bench.classes).reduce((a, v) => a + v, 0);
  assert.equal(
    mx.reduce((a, r) => a + r.cyc, 0),
    sum,
  );
  assert.ok(!mx.some((r) => r.id === 'other'), 'FIR uses only known classes');
  assert.ok(mx.find((r) => r.id === 'fpm').cyc > 0, 'VLDR counted as FPU memory');
  assert.ok(Math.abs(mx.reduce((a, r) => a + r.pct, 0) - 100) < 1e-6);
});

test('hot functions and soft-float: the soft-float build spends about half of its time in __aeabi_f*', () => {
  const m = mk('dot', 'A|O2_soft');
  const h = I.hot(m, 5);
  assert.ok(h.list.length <= 5);
  assert.ok(Math.abs(h.byCat.reduce((a, c) => a + c.cyc, 0) - m.bench.cycles) <= 1);
  const sf = I.softFloat(m);
  assert.ok(sf, 'soft-float detected');
  assert.ok(sf.pct > 30 && sf.pct < 70, `share ${sf.pct}`);
  assert.equal(sf.double, false, 'float only');
  assert.ok(sf.fns.every((f) => I.SOFTFP.test(f.name)));
  assert.equal(I.softFloat(mk('dot', 'A|O2')), null, 'FPU build: no soft-float');
});

test('soft-float name patterns: AEABI and libgcc helpers, not ordinary functions', () => {
  for (const n of [
    '__aeabi_fmul',
    '__aeabi_dadd',
    '__aeabi_i2f',
    '__aeabi_cfcmple',
    '__mulsf3',
    '__adddf3',
    '__fixsfsi',
    '__floatsidf',
    '__extendsfdf2',
    '__eqsf2',
  ])
    assert.ok(I.SOFTFP.test(n), n);
  for (const n of ['__aeabi_memcpy', '__aeabi_uidiv', 'memcpy', 'arm_fir_f32', 'main', '__aeabi_ldivmod'])
    assert.ok(!I.SOFTFP.test(n), n);
  assert.ok(I.isDouble('__aeabi_dmul') && I.isDouble('__muldf3') && !I.isDouble('__aeabi_fmul'));
});

test('loops: iterations and cycles per iteration of the dot product loop', () => {
  const m = mk('dot', 'A|O2');
  const lp = I.loops(m);
  assert.ok(lp.length >= 1);
  const main = lp[0];
  assert.equal(main.fn, 'dot_f32');
  // N = 256 elementów; kompilator rozwinął pętlę: tyle iteracji, ile wynosi N przez liczbę VMUL w ciele pętli
  const mem = CL.Machine.buildMemory(m.b.elf).mem;
  CL.Machine.loadSegments(m.b.elf, mem, true);
  const body = CL.Thumb.disasm(mem, main.head, main.end + 2, null, CL.Thumb.isaOf(m.core));
  const muls = body.filter((i) => /^vmul\.f32/.test(CL.Thumb.insText(i))).length;
  assert.ok(muls >= 1);
  assert.equal(main.iters * muls, CL.Examples.byId('dot').bench.N, `${main.iters} iterations × ${muls} VMUL`);
  assert.ok(main.pct > 80, 'the loop is most of the time');
  assert.ok(main.perIter > 10 && main.perIter < 40, `cycles/iteration ${main.perIter}`);
  assert.ok(
    lp.every((l) => l.iters > 0 || l.cyc > 0),
    'loops not executed in the measurement are dropped',
  );
});

test('alignment: the static attribution equals the gain of the alignP = 0 experiment', () => {
  for (const [ex, key, core] of [
    ['dot', 'A|O2_soft', 'm4'],
    ['fir', 'A|O2_lto', 'm4'],
    ['dot', 'A|m3_O2', 'm3'],
  ]) {
    const m = mk(ex, key, core);
    const mis = I.misaligned(m);
    assert.ok(mis.length > 0, `${ex} ${key}: misaligned targets`);
    for (const x of mis) {
      assert.equal(x.addr & 3, 2, 'at 4n+2');
      assert.ok(I.MIS_KIND[x.kind], x.kind);
    }
    const cost = mis.reduce((a, x) => a + x.cost, 0);
    const ac = I.alignCost(m);
    assert.equal(ac.gain, cost, `${ex} ${key}: experiment ${ac.gain} vs static ${cost}`);
    assert.equal(ac.base - ac.aligned, ac.gain);
  }
  assert.ok(
    I.misaligned(mk('fir', 'A|O2_lto')).some((x) => x.kind === 'loop'),
    'FIR -O2 -flto (GCC) has a loop head at 4n+2',
  );
  const m0 = mk('dot', 'A|m0_O2', 'm0');
  assert.deepEqual(I.misaligned(m0), [], 'M0: no alignment penalty in the model');
  assert.equal(I.alignCost(m0), null);
});

test('clock and flash sweep: STM32G4 wait states, ART helps, RAM is the floor', async () => {
  assert.deepEqual([16, 34, 35, 68, 69, 102, 136, 137, 170].map(I.g4ws), [0, 0, 1, 1, 2, 2, 3, 4, 4]);
  const m = mk('fir', 'A|O2');
  const core0 = JSON.stringify(m.core);
  const steps = [];
  const pts = await I.sweep(m, (i, n) => steps.push([i, n]));
  // user guide: 16, 34, 68, 102, 136 i 170 MHz z ART, przy 170 MHz także bez ART i z kodem w pamięci bez opóźnień
  assert.deepEqual(
    pts.map((p) => [p.f, p.art, p.model]),
    [
      [16, true, 'flash'],
      [34, true, 'flash'],
      [68, true, 'flash'],
      [102, true, 'flash'],
      [136, true, 'flash'],
      [170, true, 'flash'],
      [170, false, 'flash'],
      [170, true, 'ideal'],
    ],
  );
  assert.equal(steps.length, 8);
  assert.ok(
    pts.every((p) => !p.error && p.cyc > 0),
    JSON.stringify(pts.filter((p) => p.error)),
  );
  const at = (f, art, model) => pts.find((p) => p.f === f && p.art === art && p.model === model);
  const z = at(16, true, 'flash'),
    hi = at(170, true, 'flash'),
    noArt = at(170, false, 'flash'),
    ram = at(170, true, 'ideal');
  assert.equal(z.ws, 0);
  assert.equal(hi.ws, 4);
  assert.ok(hi.cyc >= z.cyc, 'more wait states never fewer cycles');
  assert.ok(noArt.cyc > hi.cyc, 'without ART the flash costs more');
  assert.ok(ram.cyc <= hi.cyc, 'code in RAM: no fetch stalls');
  assert.ok(hi.us < z.us, '170 MHz still faster in time than 16 MHz');
  assert.equal(JSON.stringify(m.core), core0, 'the build model is not modified');
});

test('pairs: variant B of the dot product against A per configuration; a difference under 0.5 % is not a win', () => {
  const cfg = (opt, lto) => ({ opt, lto, fpu: 'hard', flags: '', core: 'm4' });
  const list = [
    mk('dot', 'A|O2', 'm4', { c: cfg('O2', false) }),
    mk('dot', 'B|O2', 'm4', { c: cfg('O2', false) }),
    mk('dot', 'A|O2_lto', 'm4', { c: cfg('O2', true) }),
    mk('dot', 'B|O2_lto', 'm4', { c: cfg('O2', true) }),
    mk('dot', 'A|Os', 'm4', { c: cfg('Os', false) }),
  ];
  const pr = I.pairs(list);
  assert.equal(pr.variants.length, 1);
  const v = pr.variants[0];
  assert.equal(v.a, 'A');
  assert.equal(v.b, 'B');
  assert.equal(v.ratios.length, 2);
  // krotności z cykli par (ten sam rdzeń i zegar): czas A / czas B
  const cy = (k) => list.find((m) => m.key === k).cyc;
  assert.deepEqual(v.ratios.slice().sort(), [cy('A|O2') / cy('B|O2'), cy('A|O2_lto') / cy('B|O2_lto')].sort());
  // -O2: B (4 akumulatory) wyraźnie szybszy; -O2 -flto: różnica 0,2 %, to nie jest para na korzyść B
  assert.ok(cy('A|O2') / cy('B|O2') > 1.1, `-O2: ${cy('A|O2') / cy('B|O2')}`);
  assert.ok(Math.abs(cy('A|O2_lto') / cy('B|O2_lto') - 1) < 0.005, `-flto: ${cy('A|O2_lto') / cy('B|O2_lto')}`);
  assert.equal(v.wins, 1);
  assert.ok(Math.abs(v.geo - Math.sqrt(v.ratios[0] * v.ratios[1])) < 1e-12, 'geometric mean');
  assert.ok(v.geo > 1, `B faster: ${v.geo}`);
  assert.ok(pr.lto && pr.lto.n === 2);
  assert.ok(pr.os && pr.os.n === 1 && pr.os.geo > 1, '-O2 faster than -Os');
  const rk = I.ranking(list);
  assert.equal(rk.fastest.cyc, Math.min(...list.map((m) => m.cyc)));
  assert.ok(rk.pareto.includes(rk.fastest) && rk.pareto.includes(rk.smallest));
});

test('model confidence: M4 measured on the board, the other cores from documentation', () => {
  const c4 = I.confidence('m4');
  assert.equal(c4.cls, 'good');
  assert.ok(c4.prov.meas >= 20, `measured parameters: ${c4.prov.meas}`);
  for (const id of ['m0', 'm0p', 'm3', 'm7', 'm33', 'm55']) assert.equal(I.confidence(id).cls, 'warn', id);
});

test('command palette search: diacritics, prefixes and ranking', () => {
  const list = [
    { t: 'Przegląd', d: 'pulpit', kind: 'zakładka' },
    { t: 'Przerwania', d: 'NVIC', kind: 'zakładka' },
    { t: 'arm_fir_f32', d: 'FIR f32', kind: 'CMSIS' },
    { t: 'SMLAD', d: 'dual 16-bit MAC', kind: 'instrukcja' },
  ];
  assert.equal(CL.Shell.search(list, 'przeglad')[0].t, 'Przegląd');
  assert.equal(CL.Shell.search(list, 'smlad')[0].t, 'SMLAD');
  assert.equal(CL.Shell.search(list, 'fir')[0].t, 'arm_fir_f32');
  assert.equal(CL.Shell.search(list, 'xyzzy').length, 0);
  assert.equal(CL.Shell.search(list, '', 2).length, 2);
});

test('version: the same number in package.json, pyproject.toml, cortexlab/__init__.py and the UI', () => {
  const fs = require('fs');
  const path = require('path');
  const root = path.join(__dirname, '..', '..');
  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  const v = JSON.parse(read('package.json')).version;
  assert.match(v, /^\d+\.\d+\.\d+$/);
  assert.equal(read('pyproject.toml').match(/^version = "([^"]+)"/m)[1], v);
  assert.equal(read('cortexlab/__init__.py').match(/__version__ = "([^"]+)"/)[1], v);
  assert.equal(CL.VERSION, v);
  assert.ok(read('ui/index.html').includes(`<span class="ver-txt">${v}</span>`));
  assert.ok(read('CHANGELOG.md').includes(`## [${v}]`), 'CHANGELOG has an entry for the version');
});

test('outside the model: 32-bit memory and FPU instructions at 4n+2, per function and per loop', () => {
  const m = mk('cm_biquad', 'A|O2');
  const f = I.fetch42(m);
  assert.ok(f && f.n42 > 0, 'the biquad loop has VLDR/VSTR/VMUL at 4n+2');
  // user guide: górna granica „do 0,3 cyklu na wykonanie”
  assert.equal(f.rate, 0.3);
  assert.equal(f.hi, Math.round(0.3 * f.n42));
  assert.equal(
    f.fns.reduce((a, x) => a + x.n42, 0),
    f.n42,
    'functions add up to the total',
  );
  for (let i = 1; i < f.fns.length; i++) assert.ok(f.fns[i - 1].n42 >= f.fns[i].n42, 'sorted');
  // per loop: executions at 4n+2 and at 4n of the same instruction classes, never more than the whole measurement
  const lp = I.loops(m);
  assert.ok(lp.length > 0);
  assert.ok(lp.reduce((a, l) => a + l.n42, 0) <= f.n42);
  assert.ok(lp.some((l) => l.n42 + l.n40 > 0));
  // a count from the statistics directly (the same entry point the board firmware check uses)
  const c = I.count42(m.b.elf, m.bench.stats, CL.Thumb.isaOf(m.core));
  assert.equal(c.n42, f.n42);
  assert.equal(c.n40, f.n40);
  assert.equal(I.fetch42(mk('dot', 'A|m7_O2', 'm7')), null, 'only cores with the M4 pipeline');
  assert.equal(I.fetch42(mk('dot', 'A|m0_O2', 'm0')), null);
});

test('findings: cached per selected build (S.sel), recomputed when the selection changes', () => {
  const saved = { S: CL.S, VH: CL.ViewsHelpers, App: CL.App, Outputs: CL.Outputs };
  try {
    const ms = [mk('dot', 'A|O2_soft'), mk('dot', 'A|O2')];
    ms[0].c = { opt: 'O2', lto: false, fpu: 'soft', flags: '', core: 'm4' };
    const builds = new Map(ms.map((m) => [m.key, m.b]));
    CL.S = { results: { stamp: 1, order: ms.map((m) => m.key), builds }, benchIdx: 0, sel: 'A|O2_soft' };
    CL.ViewsHelpers = { keysOk: () => ms.map((m) => m.key), M: (k) => ms.find((m) => m.key === k) };
    CL.App = { irqOverload: () => null };
    CL.Outputs = null;
    const a = I.findings();
    assert.ok(
      a.some((f) => f.id === 'softfp'),
      'soft-float build selected: soft-float finding',
    );
    assert.ok(
      a.some((f) => f.id === 'best' && f.level === -1),
      'best build',
    );
    CL.S.sel = 'A|O2';
    const b = I.findings();
    assert.ok(!b.some((f) => f.id === 'softfp'), 'FPU build selected: no soft-float finding');
    assert.equal(I.warnCount(), b.filter((f) => f.level >= 1).length);
  } finally {
    Object.assign(CL, saved);
  }
});

test('findings: direction of a slower variant, plural of cores, the fastest build that computes wrong', () => {
  const saved = { S: CL.S, VH: CL.ViewsHelpers, App: CL.App, Outputs: CL.Outputs };
  const strip = (h) => h.replace(/<[^>]+>/g, '');
  try {
    // wariant B = kod A z -O0 (ok. 4× wolniejszy), ta sama konfiguracja: zakres w kierunku tytułu, nie 0,2×–0,3×
    const a = mk('dot', 'A|O2');
    const b = mk('dot', 'A|O0', 'm4', { key: 'B|O2', v: { id: 'B' }, label: 'B slow' });
    const m7 = mk('dot', 'A|m7_O2', 'm7', { c: { opt: 'O2', lto: false, fpu: 'hard', flags: '', core: 'm7' } });
    const m0 = mk('dot', 'A|m0_O2', 'm0', { c: { opt: 'O2', lto: false, fpu: 'soft', flags: '', core: 'm0' } });
    const ms = [a, b, m7, m0];
    m7.tPass = 1;
    m7.tTot = 2; // najszybszy (M7) liczy źle
    CL.S = {
      results: { stamp: 7, order: ms.map((m) => m.key), builds: new Map(ms.map((m) => [m.key, m.b])) },
      benchIdx: 0,
    };
    CL.ViewsHelpers = { keysOk: () => ms.map((m) => m.key), M: (k) => ms.find((m) => m.key === k) };
    CL.App = { irqOverload: () => null };
    CL.Outputs = null;
    const f = I.findings();
    const v = f.find((x) => x.id === 'var-B');
    assert.match(v.title, /^Wariant B wolniejszy od A: średnio (\d+),(\d+)×/);
    const g = Number(v.title.match(/średnio ([\d,]+)×/)[1].replace(',', '.'));
    assert.ok(g > 2, 'B około 4× wolniejszy');
    assert.match(strip(v.text), /0 z 1 pary na korzyść B\. Czas B \/ czas A w parach od ([\d,]+)× do \1×/);
    assert.ok(!/0,\d+×/.test(v.text), 'bez krotności < 1 przy wolniejszym wariancie');
    const conf = f.find((x) => x.id === 'conf');
    assert.equal(conf.title, 'Modele M7, M0 nie były sprawdzane na płytce');
    const best = f.find((x) => x.id === 'best');
    assert.equal(best.key, m7.key);
    assert.match(strip(best.text), /Uwaga: w najszybszym buildzie testy nie przechodzą \(1 z 2\)/);
    const t = f.find((x) => x.id === 'tests');
    assert.match(strip(t.text), /przechodzi 1 z 2 testów/);
    // jeden rdzeń spoza M4: liczba pojedyncza; wyjścia inne niż w referencji też unieważniają czas najszybszego
    ms.splice(3, 1);
    m7.tPass = 2;
    CL.S.results = Object.assign({}, CL.S.results, { stamp: 8, order: ms.map((m) => m.key) });
    CL.Outputs = {
      OC: { same: { level: 0 }, int: { level: 2 } },
      summary: () => ({
        ref: a.key,
        cells: new Map([
          [a.key, { cls: 'same' }],
          [m7.key, { cls: 'int' }],
          [b.key, { cls: 'same' }],
        ]),
      }),
      headline: () => ({ level: 2, text: '1 z 3 buildów daje inne wyniki' }),
      okKeys: () => ms.map((m) => m.key),
    };
    const f2 = I.findings();
    assert.equal(f2.find((x) => x.id === 'conf').title, 'Model M7 nie był sprawdzany na płytce');
    assert.match(
      strip(f2.find((x) => x.id === 'best').text),
      /w najszybszym buildzie wyjścia różnią się od referencji/,
    );
  } finally {
    Object.assign(CL, saved);
  }
});

test('findings: a range of cycles takes the plural of its last number (100…122 cykle, 100…125 cykli)', () => {
  const saved = { S: CL.S, VH: CL.ViewsHelpers, App: CL.App, Outputs: CL.Outputs };
  try {
    const m = mk('dot', 'A|O2');
    CL.S = { results: { stamp: 9, order: [m.key], builds: new Map([[m.key, m.b]]) }, benchIdx: 0 };
    CL.ViewsHelpers = { keysOk: () => [m.key], M: () => m };
    CL.App = { irqOverload: () => null };
    CL.Outputs = null;
    const title = (max) => {
      m.bench = Object.assign({}, m.bench, { kind: 'samples', min: 100, max, avg: 110, runs: [] });
      CL.S.results.stamp++;
      m.cyc = max; // klucz pamięci wniosków
      CL.S.results.builds.get(m.key).run.benches[0].cycles = max;
      return I.findings().find((f) => f.id === 'var').title;
    };
    assert.equal(title(122), 'Czas zależy od danych: 100…122 cykle');
    assert.equal(title(125), 'Czas zależy od danych: 100…125 cykli');
    assert.equal(title(112), 'Czas zależy od danych: 100…112 cykli');
  } finally {
    Object.assign(CL, saved);
  }
});

// ---------------------------------------------------------------- wnioski: kolejność, progi, kierunek, escapowanie
// Oczekiwania z docs/user-guide.md (Przegląd → Wnioski: „od najważniejszych: nieudane buildy, niezaliczone testy…;
// potem najszybszy build, porównania wariantów kodu…, wpływ opcji… i kompromis rozmiar–czas”; Ranking: front Pareto
// to buildy, od których żaden inny nie jest jednocześnie szybszy i mniejszy; przy różnych rdzeniach liczy się czas)
// i z ręcznie dobranych czasów (krotności policzone w komentarzach).
let fStamp = 1000;
/** Wnioski dla buildów ms (obiekty jak z mk) i buildów nieudanych bad ({key, ok, error}). */
function findingsOf(ms, bad = []) {
  const saved = { S: CL.S, VH: CL.ViewsHelpers, App: CL.App, Outputs: CL.Outputs };
  try {
    const order = [...bad.map((b) => b.key), ...ms.map((m) => m.key)];
    const builds = new Map([...bad.map((b) => [b.key, b]), ...ms.map((m) => [m.key, m.b])]);
    CL.S = { results: { stamp: ++fStamp, order, builds }, benchIdx: 0 };
    CL.ViewsHelpers = { keysOk: () => ms.map((m) => m.key), M: (k) => ms.find((m) => m.key === k) };
    CL.App = { irqOverload: () => null };
    CL.Outputs = null;
    return I.findings();
  } finally {
    Object.assign(CL, saved);
  }
}
const plain = (h) =>
  h
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const cfgOf = (opt, lto, fpu = 'hard') => ({ opt, lto, fpu, flags: '', core: 'm4' });

test('findings: failed builds come first with the Polish plural, then the fastest build, then compiler options', () => {
  const bad = (n) => Array.from({ length: n }, (_, i) => ({ key: 'X|c' + i, ok: false, error: 'kompilacja' }));
  const a = mk('dot', 'A|O2', 'm4', { c: cfgOf('O2', false) });
  const s = mk('dot', 'A|Os', 'm4', { c: cfgOf('Os', false) });
  const title = (n) => findingsOf([a, s], bad(n)).find((f) => f.id === 'fail').title;
  assert.equal(title(1), '1 build się nie skompilował');
  assert.equal(title(2), '2 buildy się nie skompilowały');
  assert.equal(title(5), '5 buildów się nie skompilowało');
  assert.equal(title(22), '22 buildy się nie skompilowały');
  const ids = findingsOf([a, s], bad(2)).map((f) => f.id);
  assert.ok(ids.indexOf('fail') < ids.indexOf('best') && ids.indexOf('best') < ids.indexOf('cfg'), ids.join(' '));
  // niezaliczone testy (błąd) przed najszybszym buildem (dobra wiadomość)
  const t = mk('dot', 'A|O2', 'm4', { key: 'B|O2', v: { id: 'B' }, tPass: 1, tTot: 3 });
  const ids2 = findingsOf([a, t]).map((f) => f.id);
  assert.ok(ids2.indexOf('tests') < ids2.indexOf('best'), ids2.join(' '));
});

test('findings: the fastest build is named only when the times clearly differ; labels in the text are escaped', () => {
  const a = mk('dot', 'A|O2', 'm4', { label: 'A <i>x</i>' });
  // 1 % różnicy: remis
  const near = mk('dot', 'A|O2', 'm4', { key: 'A|O2b', label: 'A2', cyc: Math.round(a.cyc * 1.01) });
  assert.equal(findingsOf([a, near]).find((f) => f.id === 'best').title, 'Wszystkie buildy mają prawie ten sam czas');
  // 1,3× dłużej: najszybszy ma nazwę; tytuł jest tekstem (escapuje go widok), treść to HTML
  const slow = mk('dot', 'A|O2', 'm4', {
    key: 'A|O2c',
    label: 'B <b>&</b>',
    cyc: Math.round(a.cyc * 1.3),
    tPass: 1,
    tTot: 2,
  });
  const f = findingsOf([a, slow]);
  const best = f.find((x) => x.id === 'best');
  assert.equal(best.title, 'Najszybszy: A <i>x</i>');
  assert.match(best.text, /B &lt;b&gt;&amp;&lt;\/b&gt;/);
  assert.match(plain(best.text), /1,30× więcej czasu/);
  assert.doesNotMatch(best.text, /<b>&<\/b>|<i>x<\/i>/);
  const tests = f.find((x) => x.id === 'tests');
  assert.match(tests.text, /^Np\. B &lt;b&gt;&amp;&lt;\/b&gt;: przechodzi 1 z 2 testów/);
  // build odniesienia (bez wybranego bazowego: pierwszy na liście) nie jest najszybszy: zdanie porównuje z nim
  // i podaje najwolniejszy; obie nazwy jako tekst
  const other = findingsOf([slow, a]).find((x) => x.id === 'best');
  assert.match(plain(other.text), /1,30× szybciej niż bazowy B <b>&<\/b>\. Najwolniejszy: B <b>&<\/b>, 1,30× dłużej\./);
  assert.doesNotMatch(other.text, /<b>&<\/b>/);
});

test('findings: compiler options and the size trade-off name the direction of the measured times', () => {
  // czasy ustawione ręcznie: -O2 1000 cykli, pozostałe jako krotność
  const o2 = mk('dot', 'A|O2', 'm4', { c: cfgOf('O2', false), cyc: 1000, flash: 1000 });
  const with_ = (lto, os, osFlash) => [
    o2,
    mk('dot', 'A|O2', 'm4', { key: 'A|lto', c: cfgOf('O2', true), cyc: 1000 * lto, flash: 1000 }),
    mk('dot', 'A|O2', 'm4', { key: 'A|Os', c: cfgOf('Os', false), cyc: 1000 * os, flash: osFlash }),
  ];
  // -flto: 0,8 czasu = 1,25× szybciej; -Os: 1,5× dłużej, o 30 % mniejszy
  let f = findingsOf(with_(0.8, 1.5, 700));
  let cfg = plain(f.find((x) => x.id === 'cfg').text);
  assert.match(cfg, /-flto przyspiesza średnio 1,25× \(1 para\)/);
  assert.match(cfg, /-O2 zamiast -Os: 1,50× szybciej/);
  const size = f.find((x) => x.id === 'size');
  // najszybszy jest build z -flto (800 cykli): -Os trwa 1500 / 800 = 1,875 ≈ 1,88× dłużej
  assert.equal(size.title, 'Najmniejszy build jest 1,88× wolniejszy od najszybszego');
  assert.match(plain(size.text), /700 B flash zamiast 1000 B \(−30 %\)/);
  // odwrotnie: -flto 1,25× dłużej, -Os dwa razy szybszy; flash mniejszy o 0,5 % to szum, bez wniosku o rozmiarze
  f = findingsOf(with_(1.25, 0.5, 995));
  cfg = plain(f.find((x) => x.id === 'cfg').text);
  assert.match(cfg, /-flto spowalnia średnio 1,25×/);
  assert.match(cfg, /-O2 zamiast -Os: 2,00× wolniej/);
  assert.ok(!f.some((x) => x.id === 'size'));
  // FPU kontra soft-float: krotność z cykli obu buildów
  const hard = mk('dot', 'A|O2', 'm4', { c: cfgOf('O2', false) });
  const soft = mk('dot', 'A|O2_soft', 'm4', { c: cfgOf('O2', false, 'soft') });
  const r = soft.cyc / hard.cyc;
  assert.ok(r > 1.5, `soft-float ${r}× dłużej`);
  cfg = plain(findingsOf([hard, soft]).find((x) => x.id === 'cfg').text);
  assert.match(cfg, new RegExp(`FPU zamiast soft-float: ${I.fmtX(r).replace(/[.]/g, '\\.')}× szybciej`));
});

test('findings: soft-float advice depends on the core, a dominant stall is named with its share', () => {
  const sfFind = (m) => findingsOf([m]).find((x) => x.id === 'softfp');
  const m0 = mk('dot', 'A|m0_O2', 'm0', { c: { opt: 'O2', lto: false, fpu: 'soft', flags: '', core: 'm0' } });
  const f0 = sfFind(m0);
  assert.equal(f0.level, 1, 'most of the time in library float: a warning');
  assert.match(plain(f0.text), /Rdzeń nie ma FPU: rozważ arytmetykę stałoprzecinkową/);
  // konfiguracja soft-float na rdzeniu z FPU: results_ui.test.js („soft-float finding…”)
  // przestój: 40 % cykli → wniosek z nazwą przyczyny; 5 % → brak wniosku
  const st = (share) => {
    const m = mk('dot', 'A|O2');
    m.bench = Object.assign({}, m.bench, { reasons: { load: Math.round(share * m.bench.cycles) } });
    return findingsOf([m]).find((x) => x.id === 'stall');
  };
  const s40 = st(0.4);
  assert.equal(s40.title, '40 % cykli to przestoje: dane z pamięci');
  assert.equal(s40.level, 1);
  assert.equal(st(0.05), undefined);
});

test('ranking: time across clocks, Pareto front without dominated builds, empty measurements left out', () => {
  const b = (key, cyc, flash, mhz = 100, core = 'm4') => ({ key, cyc, flash, mhz, core: { id: core } });
  const a = b('a', 100, 1000), // 1 µs
    s = b('s', 200, 500), // 2 µs, najmniejszy
    c = b('c', 300, 600), // wolniejszy i większy od s
    e = b('e', 200, 700), // tyle samo czasu co s, większy
    z = b('z', 0, 10); // pusty pomiar
  const rk = I.ranking([a, s, c, e, z]);
  assert.equal(rk.fastest, a);
  assert.equal(rk.smallest, s);
  assert.deepEqual(rk.pareto.map((m) => m.key).sort(), ['a', 's']);
  assert.ok(!rk.byTime.includes(z), '0 cycles: not in the ranking');
  // równy czas: najszybszy ma mniejszy flash
  assert.equal(I.ranking([a, b('a2', 100, 900)]).fastest.key, 'a2');
  // różne zegary: 300 cykli przy 600 MHz (0,5 µs) jest szybsze niż 100 cykli przy 100 MHz (1 µs)
  const fast = b('m7', 300, 2000, 600, 'm7');
  const rk2 = I.ranking([a, fast]);
  assert.equal(rk2.fastest, fast);
  assert.equal(rk2.mixedCores, true);
});

// Przegląd przy przerwaniu bez procedury obsługi; porady zgodne z modelem czasu
test('builds stopped in Default_Handler: the headline names the interrupt configuration, not an emulator failure', () => {
  const saved = { S: CL.S, VH: CL.ViewsHelpers, App: CL.App };
  const msg =
    'Przerwanie bez procedury obsługi (Default_Handler): SysTick_Handler. Dodaj tę procedurę w kodzie albo usuń źródło w zakładce Przerwania.';
  const b = (key, error) => ({ key, variant: key[0], config: key.slice(2), ok: true, error, run: null });
  try {
    const set = (builds) => {
      CL.S = {
        results: {
          stamp: Math.random(),
          order: builds.map((x) => x.key),
          builds: new Map(builds.map((x) => [x.key, x])),
        },
        benchIdx: 0,
      };
      CL.ViewsHelpers = { keysOk: () => [], M: (k) => ({ key: k, label: k, ok: false }) };
      CL.App = {};
    };
    set([b('A|m4', msg), b('B|m4', msg)]);
    assert.match(I.whyEmpty().title, /^Przerwanie bez procedury obsługi/);
    const f = I.findings().find((x) => x.id === 'fail');
    assert.equal(f.title, 'Przerwanie bez procedury obsługi (2 buildy)');
    assert.equal(f.tab, 'przerwania');
    assert.match(f.text, /SysTick_Handler/);
    // inny błąd w emulatorze: dawny opis
    set([b('A|m4', msg), b('B|m4', 'HardFault (kod 1)')]);
    assert.equal(I.whyEmpty().title, 'Wszystkie buildy przerwały pracę w emulatorze');
    assert.match(I.findings().find((x) => x.id === 'fail').title, /przerwały pracę w emulatorze/);
  } finally {
    Object.assign(CL, { S: saved.S, ViewsHelpers: saved.VH, App: saved.App });
  }
});

test('advice follows the timing model: load stalls on M4 are PPB reads, VFMA chains on M4F, newlib names', () => {
  const C = CL.Timing.CORES;
  assert.match(I.adviceFor('load', C.m4), /PPB/);
  assert.doesNotMatch(I.adviceFor('load', C.m7), /PPB/, 'M7 ma opóźnienie wyniku LDR');
  assert.match(I.adviceFor('fpu', C.m4), /nie przyspieszy/);
  assert.doesNotMatch(I.adviceFor('fpu', C.m7), /nie przyspieszy/);
  for (const n of ['_mprec_log10', '_init_signal', '__sigtramp', 'sysconf', '__register_exitproc'])
    assert.equal((CL.ElfAn.classifyName([n]) || {}).sub, 'libc', n);
  assert.equal(CL.ElfAn.classifyName(['sysconfig']), null);
});
