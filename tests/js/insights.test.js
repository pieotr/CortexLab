'use strict';
// CortexLab 3.0 analysis engine (ui/js/app/insights.js): bottlenecks, instruction mix, hot functions, soft-float,
// loops, branch-target alignment (static attribution must equal the what-if experiment), clock/flash sweep, pairwise
// comparisons of builds, and the command palette search (ui/js/app/shell.js).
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
  for (const r of bn.list) assert.ok(r.label && r.color, r.key);
  assert.ok(
    bn.list.some((r) => r.advice),
    'each common reason has advice',
  );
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
  assert.ok(main.iters >= 60 && main.iters <= 64, `iterations ${main.iters}`);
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
  const steps = [];
  const pts = await I.sweep(m, (i, n) => steps.push([i, n]));
  assert.equal(pts.length, 8);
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
  assert.equal(m.core.clockMHz, 168, 'the build model is not modified');
});

test('pairs: variant B of the dot product is faster than A in every configuration', () => {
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
  assert.equal(f.hi, Math.round(f.rate * f.n42));
  assert.ok(f.rate > 0 && f.rate <= 0.5);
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
