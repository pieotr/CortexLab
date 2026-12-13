'use strict';
// Wnioski, sugestie i optymalizator muszą wynikać z danych pomiaru (runda weryfikacji 5): porada o zajętym FPU bez
// dzielenia w pomiarze, najmniejszy build przy remisie flasha i build, który liczy źle, podsumowanie optymalizatora,
// odmiana liczebników w zakładce Przerwania i w katalogu CMSIS-DSP.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, load } = require('./helpers.js');

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
    get length() {
      return m.size;
    },
  };
}
const def = (name, v) => Object.defineProperty(globalThis, name, { configurable: true, get: () => v });
function fakeEl() {
  const kids = new Map();
  return {
    kids,
    innerHTML: '',
    textContent: '',
    style: {},
    dataset: {},
    value: '',
    children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    querySelector(sel) {
      if (!kids.has(sel)) kids.set(sel, fakeEl());
      return kids.get(sel);
    },
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    getAttribute: () => null,
    closest: () => null,
    scrollIntoView() {},
    append() {},
    appendChild() {},
    remove() {},
    focus() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
    clientWidth: 0,
    clientHeight: 0,
  };
}
def('localStorage', memStorage());
def('sessionStorage', memStorage());
def('BroadcastChannel', undefined);
def(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  },
);
def('requestAnimationFrame', () => 0);
def('document', {
  querySelectorAll: () => [],
  querySelector: () => null,
  getElementById: () => null,
  createElement: () => fakeEl(),
  addEventListener() {},
  body: fakeEl(),
});
def('location', { protocol: 'file:', hash: '' });
def('history', { replaceState() {} });

load([
  'app/util.js',
  'app/shell.js',
  'app/cparse.js',
  'app/harness.js',
  'app/examples.js',
  'app/runner.js',
  'app/charts.js',
  'app/pipeline.js',
  'app/elfan.js',
  'app/insights.js',
  'app/main.js',
  'demo_data.js',
]);
const { U, S, App: A, Runner: R } = CL;
U.toast = () => {};
A.render = () => {};
CL.Views = CL.Views || {};
load([
  'app/views.js',
  'app/views2.js',
  'app/views3.js',
  'app/views4.js',
  'app/outputs.js',
  'app/suggest.js',
  'app/optimizer.js',
]);
CL.Views.kod = () => {};
A.setTab = () => {};
R.helper.online = false;
const I = CL.Insights,
  V = CL.Views,
  VH = CL.ViewsHelpers,
  T = CL.Timing.CORES;

const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const draw = (tab) => {
  const el = fakeEl();
  V[tab](el);
  return el.innerHTML;
};
async function run(id) {
  A.loadExample(id);
  await A.runAll({ demo: true });
  assert.ok(S.results, `wyniki ${id}`);
}

// Odmiana po liczebniku według reguły języka polskiego, niezależnie od U.plw: 1 → pierwsza forma, 2–4 (bez 12–14)
// → druga, pozostałe → trzecia.
const plForm = (n, one, few, many) =>
  n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? few : many;
const geo = (xs) => Math.exp(xs.reduce((a, x) => a + Math.log(x), 0) / xs.length);

test('FPU busy without VDIV/VSQRT in the measurement: no advice about division (M4F VFMA occupies the FPU 3 cycles)', () => {
  // TRM Cortex-M4 r0p1, tab. 7-1: VFMA/VMLA 3 cykle, VDIV/VSQRT 14 cykli
  const mac = { classes: { alu: 201, branch: 66, fpload: 578, fpmac: 256 } };
  const t = I.adviceFor('fpu-busy', T.m4, mac);
  assert.doesNotMatch(t, /VDIV|VSQRT zajmują|odwrotno/, 'w pomiarze nie ma dzielenia');
  assert.match(t, /VFMA\/VMLA \(M4F: każda zajmuje FPU przez 3 cykle\)/);
  assert.match(t, /-ffp-contract=off/);
  // z dzieleniem w pomiarze: porada o odwrotności zostaje
  const div = I.adviceFor('fpu-busy', T.m4, { classes: { fpdiv: 14, fpmac: 3 } });
  assert.match(div, /VDIV i VSQRT zajmują FPU przez 14 cykli/);
  assert.match(div, /odwrotność/);
  // M7: VFMA.F32 nie zajmuje FPU dłużej niż cykl, więc bez dzielenia przyczyną nie jest ani VFMA, ani dzielenie
  const m7 = I.adviceFor('fpu-busy', T.m7, { classes: { fpmac: 100, fpadd: 50 } });
  assert.doesNotMatch(m7, /odwrotno|VFMA\/VMLA \(/);
  // bottlenecks przekazuje pomiar do porady
  const bn = I.bottlenecks({ cycles: 1000, ins: 600, reasons: { 'fpu-busy': 300 }, classes: mac.classes }, T.m4);
  assert.doesNotMatch(bn.list[0].advice, /odwrotno/);
});

test('Sugestie: the FPU-busy hint names only the long instructions that ran in the benchmark', () => {
  const variant = { id: 'A', files: [{ name: 'kod.c', code: 'int f(int a) { return a; }\n' }] };
  const prof = (classes) => ({
    label: 'A · M4F -O2',
    bench: 0,
    run: { cycles: 5000, benches: [{ id: 0, name: 'iir', cycles: 1000, reasons: { 'fpu-busy': 250 }, classes }] },
  });
  const hint = (classes) =>
    CL.Suggest.analyze(variant, { tests: '', prof: prof(classes), core: 'm4' }).find((s) => s.rule === 'prof-fpu-busy');
  const mac = hint({ fpmac: 400, fpload: 300 });
  assert.ok(mac, 'podpowiedź o zajętym FPU (25% cykli benchmarku)');
  assert.doesNotMatch(mac.why, /VDIV|dzielenie/);
  assert.match(mac.why, /VFMA\/VMLA \(3 cykle\)/);
  assert.match(mac.why, /-ffp-contract=off/);
  const div = hint({ fpdiv: 140, fpmac: 30 });
  assert.match(div.why, /VDIV\/VSQRT \(14 cykli\)/);
  assert.match(div.why, /Zastąp dzielenie mnożeniem przez odwrotność/);
});

test('ranking: with equal flash the smallest build is the faster one (the slower one is off the Pareto front)', () => {
  const b = (key, cyc, mhz, flash, core) => ({ key, label: key, cyc, mhz, flash, core: { id: core } });
  // przykład „clone”: A · M4F -O3 -flto i A · M7 -O3 -flto mają po 4176 B; 8968 / 168 = 53,4 µs, 7965 / 480 = 16,6 µs
  const m4 = b('A|O3_lto', 8968, 168, 4176, 'm4'),
    m7 = b('A|m7_O3_lto', 7965, 480, 4176, 'm7'),
    m0 = b('A|m0_O2', 178728, 48, 7804, 'm0');
  for (const list of [
    [m4, m7, m0],
    [m7, m4, m0],
  ]) {
    const rk = I.ranking(list);
    assert.equal(rk.smallest, m7);
    assert.ok(rk.pareto.includes(rk.smallest));
    assert.ok(!rk.pareto.includes(m4), 'ten sam flash i dłuższy czas');
  }
});

test('Przegląd, example "Pułapka -flto": builds whose tests fail are left out of variant and option pairs', async () => {
  await run('lto');
  const ms = VH.keysOk().map(VH.M);
  const bad = new Set(ms.filter((m) => m.tTot && m.tPass < m.tTot).map((m) => m.key));
  assert.ok(bad.size >= 2 && bad.size < ms.length, 'część buildów nie przechodzi testów');
  const fs = I.findings();
  // warianty: pary A/B z tą samą konfiguracją, bez buildów z nieudanymi testami (liczone tu od nowa)
  const t = (m) => m.cyc / m.mhz;
  const ok = ms.filter((m) => !bad.has(m.key));
  const sig = (m) => [m.c.core, m.c.opt, !!m.c.lto, m.c.fpu, m.c.flags || ''].join('|');
  const r = [];
  for (const a of ok.filter((m) => m.v.id === 'A')) {
    const bm = ok.find((m) => m.v.id === 'B' && sig(m) === sig(a));
    if (bm) r.push(t(a) / t(bm));
  }
  const g = geo(r);
  const v = fs.find((f) => f.id === 'var-B');
  assert.ok(v, 'wniosek o wariancie B');
  const want = g >= 1 ? g : 1 / g;
  assert.match(v.title, new RegExp(`Wariant B ${g >= 1 ? 'szybszy' : 'wolniejszy'} od A: średnio ${U.fmt(want, 2)}×`));
  assert.match(v.text, new RegExp(`z ${r.length} par\\b`));
  assert.match(
    v.text,
    new RegExp(`Bez ${bad.size} ${plForm(bad.size, 'buildu', 'buildów', 'buildów')}, w których testy nie przechodzą`),
  );
  // -flto: tylko pary, w których oba buildy liczą dobrze
  const lr = [];
  for (const m of ok.filter((x) => x.c.lto)) {
    const o = ok.find(
      (x) => x.v.id === m.v.id && !x.c.lto && x.c.opt === m.c.opt && x.c.core === m.c.core && x.c.fpu === m.c.fpu,
    );
    if (o) lr.push(t(o) / t(m));
  }
  const cfg = fs.find((f) => f.id === 'cfg');
  if (lr.length && Math.abs(geo(lr) - 1) >= 0.01)
    assert.match(cfg.text, new RegExp(`-flto</code> ${geo(lr) > 1 ? 'przyspiesza' : 'spowalnia'}`));
  else assert.ok(!cfg || !/-flto/.test(cfg.text), 'bez par -flto z poprawnymi buildami nie ma wniosku o -flto');
  // najmniejszy build liczy źle: wniosek to mówi
  const rk = I.ranking();
  if (bad.has(rk.smallest.key)) {
    const best = fs.find((f) => f.id === 'best');
    assert.match(best.text, /w najmniejszym buildzie testy nie przechodzą/);
    const size = fs.find((f) => f.id === 'size');
    if (size) assert.match(size.text, /w tym buildzie testy nie przechodzą/);
  }
});

test('Przerwania: "narzut N cykli" agrees with the number', async () => {
  await run('irq');
  const k = VH.keysOk().find((x) => S.results.builds.get(x).run.irq);
  assert.ok(k, 'build z przerwaniami');
  S.irqSel = k;
  const html = draw('przerwania');
  const m = strip(html).match(/narzut (\d+) (cykl|cykle|cykli) w oknie/);
  assert.ok(m, 'kafelek obciążenia');
  assert.equal(m[2], plForm(+m[1], 'cykl', 'cykle', 'cykli'));
  assert.match(html, /obciążenie ciałem ISR/);
});

test('Optymalizator: summary counts with plurals, flash limit, slower than -O2 not green, tiny errors not shown as 0', () => {
  const O = CL.Optimizer;
  // pusty pomiar to nie najszybszy kandydat
  const run0 = { tests: [], outputs: [], benches: [{ cycles: 0 }] };
  assert.equal(O.verify(null, { run: run0 }, 1e-4).ok, false);
  assert.equal(O.verify(null, { run: Object.assign({}, run0, { benches: [{ cycles: 10 }] }) }, 1e-4).ok, true);
  // NaN tam, gdzie referencja ma liczbę: odrzucony z czytelnym powodem (nie „różni się o ∞%”)
  const out = (values) => ({ tests: [], benches: [{ cycles: 10 }], outputs: [{ name: 'f → y', type: 'f32', values }] });
  const nan = O.verify({ run: out([1, 2]) }, { run: out([NaN, 2]) }, 1e-4);
  assert.equal(nan.ok, false);
  assert.match(nan.why, /NaN albo nieskończoność/);
  // 1e-5 względem największej wartości 2: 5e-6 ≤ 1e-4
  assert.equal(O.verify({ run: out([1, 2]) }, { run: out([1.00001, 2]) }, 1e-4).ok, true);
  const v = { id: 'R', name: 'A (referencja)', desc: 'oryginał', files: [] };
  const c = (k, core) => ({ core, fk: k, label: k, opt: 'O2', lto: false, fpu: 'hard', flags: '' });
  const e = (k, cyc, flash, maxRel, ok = true) => ({
    v,
    c: c(k, 'm4'),
    run: { benches: [{ cycles: cyc }] },
    size: { flash },
    ver: ok ? { ok: true, maxRel } : { ok: false, why: 'testy: t1' },
  });
  const ref = e('O2', 1000, 4000, 0),
    small = e('Os', 1250, 3000, 3e-8),
    big = e('O3', 800, 9000, 0),
    bad = e('Ofast', 700, 4000, 0, false);
  const cand = [ref, small, big, bad];
  const rk = O.rank(cand, { m4: ref }, { goal: 'size', maxFlash: 8 });
  S.opt = { level: 'quick', goal: 'size', tol: 1e-4, maxFlash: 8, cmsis: true, variant: 0, log: [] };
  S.opt.res = {
    cand,
    ranking: rk.ranking,
    pareto: rk.pareto,
    refs: { m4: ref },
    builds: 4,
    toolchain: { banner: 'gcc' },
    cores: ['m4'],
  };
  let pts = null;
  const sc = CL.Charts.scatter;
  CL.Charts.scatter = (el, p) => (pts = p);
  try {
    const html = draw('optymalizator');
    const txt = strip(html);
    // 4 buildy: 2 poprawne w rankingu (O2 i Os mieszczą się w 8 KB), 1 poprawny ponad limit (O3, 9000 B), 1 odrzucony
    assert.match(txt, /4 buildy: 2 poprawne, 1 poprawny ponad limit flash, 1 odrzucony\./);
    // cel „najmniejszy flash”: Os jest pierwszy i wolniejszy od -O2 (1000 / 1250 = 0,80×)
    assert.match(html, /<td class="n badt">0,80×<\/td>/);
    assert.doesNotMatch(html, /class="n good">0,80×/);
    assert.match(txt, /3,0e-8/);
    assert.ok(pts && pts.length === 3, 'punkty poprawnych kandydatów');
    assert.ok(pts.every((p) => new RegExp(`${U.fmt(p.y)} (cykl|cykle|cykli),`).test(p.tip)));
    for (const p of pts) assert.match(p.tip, new RegExp(`${U.fmt(p.y)} ${plForm(p.y, 'cykl', 'cykle', 'cykli')},`));
    // opis flag zgodny z zakresem: GCC-owe flagi tylko w zakresie głębokim
    assert.match(txt, /w głębokim jeszcze GCC: -fvariable-expansion-in-unroller/);
  } finally {
    CL.Charts.scatter = sc;
    S.opt = null;
  }
});

test('Optymalizator: the flag sets of each level match the description', () => {
  const keys = (kind, lvl) =>
    CL.Optimizer.flagSets(kind, lvl).map((f) => f.flags + (f.lto ? ' lto' : '') + ' ' + f.opt);
  const quick = keys('gcc', 'quick').join(';'),
    full = keys('gcc', 'full').join(';'),
    deep = keys('gcc', 'deep').join(';');
  assert.doesNotMatch(quick, /unroll|contract|variable-expansion|ipa-pta|sched/);
  assert.match(quick, /O3/);
  assert.match(quick, /Os/);
  assert.match(quick, /Ofast/);
  assert.match(quick, /lto/);
  assert.match(full, /-funroll-loops/);
  assert.match(full, /-ffp-contract=fast/);
  assert.doesNotMatch(full, /variable-expansion|ipa-pta|sched-pressure/);
  for (const f of ['-fvariable-expansion-in-unroller', '-fipa-pta', '-fsched-pressure']) assert.ok(deep.includes(f), f);
  assert.match(keys('clang', 'deep').join(';'), /-unroll-count=8/);
});

test('CMSIS-DSP catalog: the number of functions found agrees with the noun', () => {
  const cat = CL.CMSIS_CATALOG;
  const save = { q: S.cmQ, g: S.cmG, t: S.cmT };
  CL.CMSIS_CATALOG = {
    groups: { a: 'grupa' },
    funcs: [
      { n: 'arm_one_f32', b: 'jedyna', s: 'void arm_one_f32(void)', g: 'a', t: 'f32', p: [] },
      { n: 'arm_two_q15', b: 'druga', s: 'void arm_two_q15(void)', g: 'a', t: 'q15', p: [] },
      { n: 'arm_three_q15', b: 'trzecia', s: 'void arm_three_q15(void)', g: 'a', t: 'q15', p: [] },
    ],
  };
  try {
    for (const [q, n] of [
      ['one', 1],
      ['q15', 2],
      ['arm', 3],
    ]) {
      S.cmQ = q;
      S.cmG = '';
      S.cmT = '';
      const el = fakeEl();
      V.cmsis(el);
      const list = el.kids.get('#cmL').innerHTML;
      assert.match(list, new RegExp(`>${n} ${plForm(n, 'funkcja', 'funkcje', 'funkcji')}<`), q);
    }
  } finally {
    CL.CMSIS_CATALOG = cat;
    Object.assign(S, { cmQ: save.q, cmG: save.g, cmT: save.t });
  }
});
