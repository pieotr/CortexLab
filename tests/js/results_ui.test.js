'use strict';
// Zakładki wyników (Przegląd, Porównanie, Analiza, Wyjścia, ELF) i podsumowanie przebiegu na danych demo: wybór
// benchmarku po zmianie projektu, buildy bez pomiaru, pamięć wniosków (tolerancje, zegar), przeliczenie modelu,
// przeciążenie przerwaniami (powiadomienie, opis przyczyny) i błędy w emulatorze, pary -flto na jednym rdzeniu,
// ranking czasu przy różnych rdzeniach, przestoje jak w Analizie, porady zależne od rdzenia, remisy, pusty pomiar,
// zakładka Wyjścia (werdykt, kryteria, escapowanie nazw i tekstu z programu), odmiana liczebników i wyścigi
// przebiegów z otwieraniem innego przykładu.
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
/** Element strony wystarczający do narysowania widoku do innerHTML (bez przeglądarki). */
function fakeEl() {
  return {
    innerHTML: '',
    textContent: '',
    style: {},
    dataset: {},
    value: '',
    children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    querySelector: () => fakeEl(),
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    getAttribute: () => null,
    closest: () => fakeEl(),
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
  querySelector: () => fakeEl(),
  getElementById: () => fakeEl(),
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
const toasts = [];
U.toast = (msg, kind) => toasts.push({ msg, kind });
/** Forma „cykl” po liczebniku według gramatyki polskiej (niezależnie od U.plw): 1 cykl, 2–4 cykle (bez 12–14),
 *  pozostałe cykli. */
const cykle = (n) =>
  n === 1 ? 'cykl' : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? 'cykle' : 'cykli';
A.render = () => {};
CL.Views = CL.Views || {};
load([
  'app/views.js',
  'app/views2.js',
  'app/views3.js',
  'app/views4.js',
  'app/outputs.js',
  'app/elfdiff.js',
  'app/elfview.js',
]);
CL.Views.kod = () => {}; // edytor potrzebuje przeglądarki; runAll rysuje bieżącą zakładkę
A.setTab = () => {};
R.helper.online = false;
const I = CL.Insights,
  V = CL.Views,
  VH = CL.ViewsHelpers,
  EX = CL.Examples;

const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const h1 = (html) => strip((html.match(/<h1>(.*?)<\/h1>/s) || [])[1] || '').trim();
const draw = (tab) => {
  const el = fakeEl();
  V[tab](el);
  return el.innerHTML;
};
async function run(id, prep) {
  A.loadExample(id);
  if (prep) prep();
  toasts.length = 0;
  await A.runAll({ demo: true });
  assert.ok(S.results, `wyniki ${id}`);
}

test('Polish plurals: 1 build, 2–4 buildy (bez 12–14), 5 buildów', () => {
  const b = (n) => U.pl(n, 'build', 'buildy', 'buildów');
  assert.equal(b(1), '1 build');
  for (const n of [2, 3, 4, 22, 23, 104]) assert.equal(b(n), `${U.fmt(n)} buildy`, String(n));
  for (const n of [0, 5, 11, 12, 13, 14, 20, 25, 112, 113]) assert.equal(b(n), `${U.fmt(n)} buildów`, String(n));
  assert.equal(U.plw(842, 'cykl', 'cykle', 'cykli'), 'cykle');
  assert.equal(U.plw(1, 'cykl', 'cykle', 'cykli'), 'cykl');
  assert.equal(U.plw(-1, 'cykl', 'cykle', 'cykli'), 'cykl');
  // po „z N” zawsze dopełniacz: „z 1 buildu”, „z 2 buildów”, „z 22 buildów”
  assert.equal(U.ofBuilds(1, 1), '1 z 1 buildu');
  assert.equal(U.ofBuilds(2, 22), '2 z 22 buildów');
  assert.equal(U.ofBuilds(1, 3), '1 z 3 buildów');
  assert.equal(U.inAllBuilds(1), 'w jedynym buildzie');
  assert.equal(U.inAllBuilds(5), 'we wszystkich 5 buildach');
});

test('U.esc: the five HTML special characters become entities (a literal "&amp;" stays visible as text)', () => {
  // HTML Living Standard: & < > " ' wystarczą w tekście i w atrybutach w cudzysłowie albo apostrofach
  assert.equal(
    U.esc(`<a href="x" title='y'>&amp;</a>`),
    '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;amp;&lt;/a&gt;',
  );
  assert.equal(U.esc(null), '');
  assert.equal(U.esc(0), '0');
});

test('benchIdx: a new project starts at the first benchmark, a stale index is clamped after the run', async () => {
  S.benchIdx = 3;
  A.loadExample('dot');
  assert.equal(S.benchIdx, 0, 'loadExample');
  S.benchIdx = 2;
  assert.ok(A.applyState(A.snapshot()));
  assert.equal(S.benchIdx, 0, 'applyState');
  // wybór sprzed przebiegu wskazuje benchmark, którego nowe buildy nie mają (np. usunięty z ręcznego harnessu)
  await run('dot');
  S.benchIdx = 1;
  toasts.length = 0;
  await A.runAll({ demo: true });
  assert.equal(S.benchIdx, 0);
  assert.equal(VH.keysOk().length, S.results.order.length, 'wszystkie buildy mają pomiar');
  assert.match(toasts[0].msg, /^Gotowe: 22 buildy$/);
  assert.doesNotMatch(h1(draw('przeglad')), /Żaden build/);
  assert.doesNotMatch(h1(draw('porownanie')), /nie powiodły/);
});

test('benchIdx: the benchmark chosen before the run is found again by name', async () => {
  await run('dot');
  const name = S.results.builds.get(S.results.order[0]).run.benches[0].name;
  // poprzednie wyniki miały dwa benchmarki, wybrany był ten o nazwie z nowych buildów (teraz pod indeksem 0)
  for (const k of S.results.order) {
    const r = S.results.builds.get(k).run;
    if (r) r.benches = [Object.assign({}, r.benches[0], { name: 'init' }), r.benches[0]];
  }
  S.benchIdx = 1;
  await A.runAll({ demo: true });
  assert.equal(S.benchIdx, 0);
  assert.equal(I.benchNames()[S.benchIdx], name);
});

test('builds that ran without a benchmark window get their own message, and the picker stays', async () => {
  await run('dot', () => S.configs.forEach((c) => (c.on = ['O0', 'O2'].includes(c.id))));
  for (const k of S.results.order) S.results.builds.get(k).run.benches = [];
  S.results.stamp++;
  const por = draw('porownanie');
  assert.equal(h1(por), 'Buildy działają, ale nie ma pomiaru benchmarku');
  assert.doesNotMatch(por, /nie powiodły|Błędy kompilatora/);
  assert.match(por, /CL_BENCH_BEGIN/);
  assert.equal(h1(draw('przeglad')), 'Buildy działają, ale nie ma pomiaru benchmarku');
  assert.ok(I.findings().some((f) => f.id === 'nobench' && f.level === 1));
  assert.ok(!I.findings().some((f) => f.id === 'fail'));
  A.runToast();
  assert.match(toasts[toasts.length - 1].msg, /Bez pomiaru benchmarku: 4/);
  // dwa benchmarki, wybrany indeks spoza zakresu: lista wyboru jest, choć żaden build nie ma pomiaru
  await run('dot', () => S.configs.forEach((c) => (c.on = ['O0', 'O2'].includes(c.id))));
  for (const k of S.results.order) {
    const r = S.results.builds.get(k).run;
    r.benches = [r.benches[0], Object.assign({}, r.benches[0], { name: 'drugi' })];
  }
  S.benchIdx = 5;
  S.results.stamp++;
  assert.equal(VH.keysOk().length, 0);
  assert.match(draw('porownanie'), /id="benchSel"/);
  assert.match(draw('przeglad'), /id="v4Bench"/);
  S.benchIdx = 0;
});

test('findings follow tolerance edits, the reference build and the clock (no stale cache)', async () => {
  await run('dot');
  const ids = () => I.findings().map((f) => f.id);
  assert.ok(!ids().includes('outputs'));
  // tolerancja „dokładnie” w zakładce Wyjścia (bez kompilacji): część buildów liczy float inaczej
  for (const call of S.bench.calls) {
    call.retTol = { kind: 'exact' };
    for (const a of call.args) if (a.tol) a.tol = { kind: 'exact' };
  }
  assert.ok(ids().includes('outputs'), 'wniosek o wyjściach po zmianie tolerancji');
  assert.ok(I.warnCount() >= 1, 'znaczek Przeglądu');
  // zegar w Ustawieniach i „Przelicz”: tekst najszybszego buildu podaje nowy zegar
  const stamp = S.results.stamp;
  S.coreModels.m4.clockMHz = 84;
  await A.reanalyze();
  assert.ok(S.results.stamp > stamp, 'reanalyze zmienia stamp');
  const best = I.findings().find((f) => f.id === 'best');
  assert.match(best.text, /przy 84 MHz/);
  S.coreModels.m4.clockMHz = A.freshModel('m4').clockMHz;
});

test('ELF tab: a build opened before „Przelicz” gets the new emulator run', async () => {
  await run('dot');
  const k = 'A|O2';
  A.openElf(k);
  const e = S.elfs[S.ea];
  const before = e.run.benches[0].cycles;
  assert.equal(before, VH.M(k).cyc);
  // flash z 5 cyklami oczekiwania i bez akceleratora ART: każdy odczyt instrukcji z flash trwa dłużej
  S.coreModels.m4.mem = Object.assign({}, S.coreModels.m4.mem, { model: 'flash', ws: 5, art: false });
  await A.reanalyze();
  A.openElf(k);
  assert.equal(S.elfs[S.ea], e, 'ten sam wpis, bez duplikatu');
  assert.equal(e.run.benches[0].cycles, VH.M(k).cyc, 'cykle z nowego przebiegu');
  assert.ok(e.run.benches[0].cycles > before, `${e.run.benches[0].cycles} > ${before}: wolniejsza pamięć`);
  S.coreModels.m4 = A.freshModel('m4');
});

test('interrupt overload is a warning (toast and finding), not a failed build; a real failure next to it is an error', async () => {
  await run('irq');
  const r = S.results;
  assert.equal(r.order.length, 12);
  // opis przykładu: „Na M0 (48 MHz, float liczony programowo) procedura z wariantu A nie mieści się w 5 µs”;
  // 5 µs przy 48 MHz = 240 cykli
  const over = r.order.filter((k) => A.irqOverload(r.builds.get(k)));
  assert.deepEqual(over.sort(), ['A|m0_O2', 'A|m0_O3_lto']);
  for (const k of r.order) if (!over.includes(k)) assert.ok(!r.builds.get(k).error, `${k}: ${r.builds.get(k).error}`);
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].kind, 'warn', 'przeciążenie to wynik, nie błąd buildu (toast „err”)');
  assert.match(toasts[0].msg, /^Gotowe: 12 buildów\. Przeciążenie przerwaniami w 2 buildach A · M0 /);
  for (const k of over) {
    const b = r.builds.get(k);
    const ov = A.irqOverload(b);
    assert.equal(ov.handler, 'TIM2_IRQHandler');
    assert.equal(ov.period, 240, 'okres źródła w cyklach rdzenia M0');
    assert.ok(ov.dur > ov.period, `procedura ${ov.dur} cykli dłuższa niż okres`);
    const d = Math.round(ov.dur);
    assert.equal(
      A.irqOverloadText(b),
      `TIM2_IRQHandler trwa ${U.fmt(d)} ${cykle(d)}, a przerwanie przychodzi co 240 cykli (5,00 µs)`,
    );
    assert.match(A.buildLabel(k), /^A · M0 /);
  }
  // build bez przeciążenia: brak opisu
  assert.equal(A.irqOverload(r.builds.get('B|m0_O2')), null);
  assert.equal(A.irqOverloadText(r.builds.get('B|m0_O2')), '');
  // jeden build udaje błąd kompilacji: powiadomienie o błędzie, przeciążenie nadal wymienione
  const saved = r.builds.get('B|O2');
  r.builds.set('B|O2', { key: 'B|O2', variant: 'B', config: 'O2', ok: false, error: 'Błąd kompilacji' });
  try {
    toasts.length = 0;
    A.runToast();
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].kind, 'err');
    assert.match(toasts[0].msg, /^Gotowe: 11 z 12 buildów\. 1 z błędem .* Przeciążenie przerwaniami w 2 buildach/);
  } finally {
    r.builds.set('B|O2', saved);
  }
  toasts.length = 0;
  A.runToast();
  assert.equal(toasts[0].kind, 'warn');
  // jeden przeciążony build: „w buildzie A · M0 …” (liczba pojedyncza), nie „w 1 buildach”
  const savedLto = r.builds.get('A|m0_O3_lto');
  r.builds.set('A|m0_O3_lto', r.builds.get('B|m0_O3_lto'));
  try {
    toasts.length = 0;
    A.runToast();
    assert.match(toasts[0].msg, /Przeciążenie przerwaniami w buildzie A · M0 [^,]*— program główny/);
  } finally {
    r.builds.set('A|m0_O3_lto', savedLto);
  }
  // wnioski w Przeglądzie
  const f = I.findings();
  assert.ok(!f.some((x) => x.id === 'fail'), 'przeciążenie to nie błąd buildu');
  const irq = f.find((x) => x.id === 'irq');
  assert.ok(irq && irq.level === 1, 'wniosek o przeciążeniu');
  assert.match(irq.text, /TIM2_IRQHandler trwa/);
  assert.equal(I.failed().length, 0);
});

test('runtime faults (HardFault in user code) are emulator errors, not compiler errors', async () => {
  // każdy build kończy się HardFault w kodzie użytkownika (kompilacja się udała)
  await run('dot', () => S.configs.forEach((c) => (c.on = ['O0', 'O2'].includes(c.id))));
  for (const k of S.results.order) S.results.builds.get(k).error = 'HardFault (kod 3)';
  S.results.stamp++;
  toasts.length = 0;
  A.runToast();
  assert.match(toasts[0].msg, /przerwał pracę w emulatorze \(HardFault/);
  assert.doesNotMatch(toasts[0].msg, /kompilator/i);
  const por = draw('porownanie');
  assert.match(por, /<h3>Błędy w emulatorze<\/h3>/);
  assert.doesNotMatch(por, /Błędy kompilatora/);
  assert.equal(h1(por), 'Wszystkie buildy przerwały pracę w emulatorze');
  const fail = I.findings().find((x) => x.id === 'fail');
  assert.match(fail.title, /przerwały pracę w emulatorze/);
});

test('Porównanie: -flto pairs on one core only, ranking by time with mixed cores (as in Przegląd)', async () => {
  // dot na M4 i M7: para -O3 -flto na M7 nie może trafić na -O3 bez LTO na M4
  A.loadExample('dot');
  S.cores = ['m4', 'm7'];
  S.configs = EX.presetConfigs('standard', S.cores);
  await A.runAll({ demo: true });
  const ms = I.builds();
  const same = [];
  for (const m of ms.filter((x) => x.c.lto)) {
    const nl = ms.find(
      (x) =>
        !x.c.lto &&
        x.v.id === m.v.id &&
        x.core.id === m.core.id &&
        x.c.opt === m.c.opt &&
        x.c.fpu === m.c.fpu &&
        (x.c.flags || '') === (m.c.flags || ''),
    );
    if (nl) same.push(nl.cyc / m.cyc);
  }
  const geo = Math.exp(same.reduce((a, x) => a + Math.log(x), 0) / same.length);
  const por = draw('porownanie');
  const kpi = por.match(
    /-flto względem bez LTO<\/span><b>(.*?)<\/b><small><span class="kw">(.*?)<\/span>, średnio \(geom\.\) z (\d+) par/,
  );
  assert.ok(kpi, 'kafelek -flto z kierunkiem i liczbą par');
  assert.equal(kpi[1], U.fmt(geo >= 1 ? geo : 1 / geo, 2) + '×');
  assert.equal(kpi[2], geo >= 1 ? 'szybciej' : 'wolniej');
  assert.equal(+kpi[3], same.length);
  // ranking czasu: najszybszy w Porównaniu ten sam co w Przeglądzie
  await run('cm_dot');
  const fastest = I.ranking().fastest;
  assert.equal(fastest.core.id, 'm7');
  const p = draw('porownanie');
  assert.ok(h1(p).includes(fastest.c.label), h1(p));
  assert.ok(h1(draw('przeglad')).startsWith(fastest.label));
  const base = VH.M(S.base);
  assert.ok(h1(p).includes(U.fmt(I.time(base) / I.time(fastest), 2) + '× szybciej'), 'iloraz czasu, nie cykli');
  assert.match(p, /<h2>Czas benchmarku<\/h2>/);
});

test('overload text: "cykl" agrees with the number (1 cykl, 2 cykle, 5 cykli, 22 cykle), the period also in µs', () => {
  const mk = (dur, period, busy) => ({
    run: {
      irq: {
        overload: true,
        clockMHz: 170,
        list: [
          { name: 'H', busy: busy || 1, durAvg: dur },
          { name: 'SysTick_Handler', busy: 0.01, durAvg: 30 },
        ],
      },
    },
    irqOpts: { sources: [{ handler: 'H', period }] },
  });
  assert.match(A.irqOverloadText(mk(2, 1)), /^H trwa 2 cykle, a przerwanie przychodzi co 1 cykl \(/);
  assert.match(A.irqOverloadText(mk(5.4, 22)), /^H trwa 5 cykli, a przerwanie przychodzi co 22 cykle \(/);
  // średni czas procedury zaokrąglony: 1,6 → 2 cykle; 112 cykli przy 170 MHz = 0,66 µs
  assert.match(A.irqOverloadText(mk(1.6, 3)), /^H trwa 2 cykle, a przerwanie przychodzi co 3 cykle \(/);
  assert.equal(A.irqOverloadText(mk(12, 112)), 'H trwa 12 cykli, a przerwanie przychodzi co 112 cykli (0,66 µs)');
  // opis dotyczy procedury, która najbardziej obciąża procesor, a nie pierwszej na liście
  const two = mk(12, 112, 0.9);
  two.run.irq.list.reverse();
  assert.equal(A.irqOverload(two).handler, 'H');
});

test('stalls: Porównanie and Analiza count the same cycles (interrupts are one of the reasons)', async () => {
  await run('irq');
  const ks = VH.keysOk();
  assert.equal(ks.length, 10, 'buildy bez przeciążenia');
  const por = draw('porownanie');
  let withIrq = 0;
  for (const k of ks) {
    const m = VH.M(k);
    const bn = I.bottlenecks(m.bench, m.core);
    if (m.bench.reasons.irq) withIrq++;
    assert.equal(m.stall, bn.stall, k);
    assert.equal(bn.exec + bn.list.reduce((a, r) => a + r.cyc, 0), Math.max(m.cyc, bn.stall), k);
    // kolumna „przestoje” w tabeli Porównania = KPI „Przestoje” w Analizie
    const row = por.match(new RegExp(`data-row="${k.replace('|', '\\|')}">(.*?)</tr>`, 's'));
    assert.ok(row && row[1].includes(`>${U.pct(bn.stall, m.cyc)}<`), k);
  }
  assert.ok(withIrq > 0, 'przerwania są jedną z przyczyn');
});

test('advice fits the core: soft-float configuration, FPU busy cycles, clock/flash sweep, model confidence', async () => {
  const T = CL.Timing.CORES;
  assert.equal(I.sweepFor({ core: T.m4 }), true);
  assert.equal(I.sweepFor({ core: T.m33 }), true);
  for (const id of ['m0', 'm0p', 'm3', 'm7', 'm55']) assert.equal(I.sweepFor({ core: T[id] }), false, id);
  assert.match(I.adviceFor('fpu-busy', T.m4), /M4F: VDIV i VSQRT zajmują FPU przez 14 cykli/);
  assert.match(I.adviceFor('fpu-busy', T.m7), /VDIV zajmuje FPU przez 16 cykli, VSQRT przez 14 cykli/);
  assert.doesNotMatch(I.adviceFor('fetch', T.m7), /CCM|Co jeśli/);
  const g4 = Object.assign({}, T.m4, { mem: Object.assign({}, CL.Timing.MEM_G4) });
  assert.match(I.adviceFor('fetch', g4), /CCM SRAM.*Co jeśli/);
  // Analiza M0: bez eksperymentu STM32G4
  await run('cm_dot');
  S.sel = 'A|m0_O2';
  assert.doesNotMatch(draw('analiza'), /v4SweepRun/);
  S.sel = 'A|O2';
  assert.match(draw('analiza'), /v4SweepRun/);
  // M33 przejmuje pomiary z M4, nie „z dokumentacji Arm”
  await run('dot', () => {
    S.cores = ['m4', 'm33'];
    S.configs = [EX.mkCfg('O2', false, 'hard', '', 'm4'), EX.mkCfg('O2', false, 'hard', '', 'm33')];
  });
  const conf = I.findings().find((f) => f.id === 'conf');
  assert.match(conf.text, /M33: parametry zmierzone na M4/);
  assert.doesNotMatch(conf.text, /M33[^;]*dokumentacji Arm/);
});

test('soft-float finding: a soft-float configuration on a double-precision FPU is not „FPU liczy tylko float”', async () => {
  const zlib = require('zlib');
  const elf = (ex, k) => new Uint8Array(zlib.gunzipSync(Buffer.from(CL.DEMO.examples[ex].builds[k], 'base64')));
  A.loadExample('double');
  const cfgs = [EX.mkCfg('O2', false, 'soft', '', 'm7'), EX.mkCfg('O2', false, 'hard', '', 'm7')];
  const vs = [{ id: 'A', name: 'A', files: [] }];
  await A.analyzeBuilds(
    {
      builds: [
        { variant: 'A', config: cfgs[0].id, ok: true, bytes: elf('double', 'A|O2_soft') },
        { variant: 'A', config: cfgs[1].id, ok: true, bytes: elf('double', 'A|m7_O2') },
      ],
      toolchain: {},
    },
    vs,
    cfgs,
    'x',
    false,
  );
  S.sel = 'A|' + cfgs[0].id;
  const sf = I.findings().find((f) => f.id === 'softfp');
  assert.ok(sf, 'wniosek o soft-float');
  assert.match(sf.text, /To konfiguracja soft-float/);
  assert.doesNotMatch(sf.text, /liczy tylko float/);
});

test('ties and no-effect pairs are not reported as wins; tiny size gains are not findings', async () => {
  await run('q15', () => S.configs.forEach((c) => (c.on = c.id === 'O2' || c.id === 'O2_soft')));
  const cfg = I.findings().find((f) => f.id === 'cfg');
  assert.match(cfg.text, /FPU zamiast soft-float: bez różnicy/);
  assert.doesNotMatch(cfg.text, /×1,0 szybciej/);
  assert.ok(!I.findings().some((f) => f.id === 'size'), 'flash mniejszy o mniej niż 1 %: bez wniosku');
  // tylko A: O2 i O2 soft-float mają te same cykle
  S.results.order = S.results.order.filter((k) => k.startsWith('A|'));
  S.results.stamp++;
  const h = h1(draw('przeglad'));
  assert.match(h, /^Bez wyraźnego zwycięzcy/);
  assert.doesNotMatch(h, /1,0× szybciej/);
  assert.equal(I.findings().find((f) => f.id === 'best').title, 'Wszystkie buildy mają prawie ten sam czas');
  // remis: wygrywa mniejszy flash
  const rk = I.ranking();
  assert.ok(rk.fastest.flash <= rk.slowest.flash);
  // jeden build: wyjść nie ma z czym porównać
  S.results.order = S.results.order.slice(0, 1);
  S.ref = S.results.order[0];
  S.results.stamp++;
  const one = CL.Outputs.headline(CL.Outputs.summary(), 1);
  assert.doesNotMatch(one.text, /Wszystkie 1/);
  assert.match(one.text, /^Jeden build/);
  assert.match(CL.Outputs.headline(CL.Outputs.summary(), 5).text, /we wszystkich 5 buildach/);
});

test('a measurement window with 0 cycles is an empty measurement: warned, outside rankings and ratios', async () => {
  await run('dot', () => S.configs.forEach((c) => (c.on = ['O0', 'O2', 'O3_lto'].includes(c.id))));
  const b = S.results.builds.get('A|O3_lto').run.benches[0];
  Object.assign(b, { cycles: 0, ins: 0, stall: 0, branch: 0, reasons: {}, classes: {} });
  S.results.stamp++;
  S.sel = 'A|O3_lto';
  assert.ok(!VH.keysOk().includes('A|O3_lto'));
  const e = I.findings().find((f) => f.id === 'empty');
  assert.ok(e && e.level === 1);
  for (const tab of ['przeglad', 'porownanie', 'analiza']) {
    const html = draw(tab);
    assert.doesNotMatch(html, /∞|NaN|Infinity/, tab);
  }
  assert.match(draw('porownanie'), /pusty pomiar: 0 cykli/);
  for (const f of I.findings()) assert.doesNotMatch(f.text + f.title, /∞|NaN|Infinity/, f.id);
});

test('run summary and run hint use Polish plurals', async () => {
  await run('dot');
  const save = S.results.order;
  for (const [n, want] of [
    [1, 'Gotowe: 1 build'],
    [3, 'Gotowe: 3 buildy'],
    [12, 'Gotowe: 12 buildów'],
  ]) {
    S.results.order = save.slice(0, n);
    toasts.length = 0;
    A.runToast();
    assert.equal(toasts[0].msg, want);
  }
  S.results.order = save;
  // pasek uruchomienia: „1 wariant × 1 konfiguracja = 1 build”
  const bar = { querySelector: (s) => (s === '.prog' ? prog : null) };
  const prog = { innerHTML: '' };
  const doc = globalThis.document;
  def('document', Object.assign({}, doc, { querySelectorAll: (s) => (s === '.runbar' ? [bar] : []) }));
  try {
    S.variants = S.variants.slice(0, 1);
    S.configs.forEach((c, i) => (c.on = i === 0));
    A.renderRunbar();
    assert.match(strip(prog.innerHTML), /1 wariant × 1 konfiguracja = 1 build/);
    S.configs.forEach((c, i) => (c.on = i < 5));
    A.renderRunbar();
    assert.match(strip(prog.innerHTML), /1 wariant × 5 konfiguracji = 5 buildów/);
  } finally {
    def('document', doc);
  }
});

test('enum output buffer: the expected value is checked per element, not per byte', () => {
  const code =
    'typedef enum { LOW, MID, HIGH } level_t;\nvoid classify(const float *x, level_t *out, int n)\n{\n  for (int i = 0; i < n; i++) out[i] = x[i] > 0.5f ? HIGH : x[i] > 0 ? MID : LOW;\n}\n';
  S.variants = [{ id: 'A', name: 'A', files: [{ name: 'kod.c', code }] }];
  const fn = CL.C.scanTop(code).funcs.find((f) => f.name === 'classify');
  S.bench = CL.Harness.newSpec(fn, S.variants[0].files);
  S.bench.N = 4;
  S.bench.calls[0].args.find((a) => a.name === 'out').expect = 'MID';
  const sp = CL.Outputs.specs().get('classify → out');
  assert.equal(sp.bytes, true);
  assert.equal(sp.enumElems, 4, 'liczba elementów z długości bufora (N)');
  // clang: 4 bajty na element
  const bytes = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  const ch = CL.Outputs.extraChecks(
    [{ key: 'A|O2', variant: 'A', outputs: [{ name: 'classify → out', type: 'u8', values: bytes }] }],
    CL.Outputs.specs(),
  );
  assert.equal(ch.cells.get('A|O2').get(0).cls, 'same');
});

test('an example opened during a run gets its own run right after the discarded one', async () => {
  A.loadExample('dot');
  S.results = null;
  const real = R.demoBuilds;
  let release;
  R.demoBuilds = async (...a) => {
    const res = await real(...a);
    if (!release) await new Promise((r) => (release = r)); // only the first run waits
    return res;
  };
  try {
    const p = A.runAll({ demo: true });
    while (!release) await U.sleep(1);
    A.loadExample('fir'); // openExample: load, then ask for a run (ignored before: a run was in progress)
    await A.runAll({ demo: true });
    release();
    await p;
    for (let i = 0; i < 400 && !(S.results && !S.running); i++) await U.sleep(5);
  } finally {
    R.demoBuilds = real;
  }
  assert.equal(S.running, false);
  assert.ok(S.results, 'the queued run of „fir” produced results');
  assert.equal(S.results.exId, 'fir');
  // the same code asked again during a run is not queued (a second click does nothing, as before)
  const p2 = A.runAll({ demo: true });
  await A.runAll({ demo: true });
  await p2;
  await U.sleep(20);
  assert.equal(S.running, false);
});

test('a run started for one example does not put its results into code loaded meanwhile', async () => {
  A.loadExample('dot');
  S.results = null;
  toasts.length = 0;
  const real = R.demoBuilds;
  let release;
  R.demoBuilds = async (...a) => {
    const res = await real(...a);
    await new Promise((r) => (release = r));
    return res;
  };
  try {
    const p = A.runAll({ demo: true });
    while (!release) await U.sleep(1);
    A.loadExample('fir'); // the user opens another example while the builds are compiling
    release();
    await p;
  } finally {
    R.demoBuilds = real;
  }
  assert.equal(S.running, false);
  assert.equal(S.results, null, 'results of „dot” are not shown as results of „fir”');
  assert.match(toasts.at(-1).msg, /odrzucone/);
  // edits during a run: the results describe the code that was compiled, not the edited one
  A.loadExample('dot');
  const code0 = S.variants[0].files[0].code;
  let edit;
  R.demoBuilds = async (...a) => {
    const res = await real(...a);
    await new Promise((r) => (edit = r));
    return res;
  };
  try {
    const p = A.runAll({ demo: true });
    while (!edit) await U.sleep(1);
    S.variants[0].files[0].code += '\n// edycja w trakcie\n';
    edit();
    await p;
  } finally {
    R.demoBuilds = real;
  }
  assert.ok(S.results);
  assert.equal(S.results.variants[0].files[0].code, code0);
});

test('re-emulation interrupted by another example does not crash or write into the new results', async () => {
  await run('dot');
  const old = S.results;
  const stamp = old.stamp;
  const p = A.reanalyze();
  // the user opens another example while the builds are re-emulated (replaceCode clears the results)
  S.results = null;
  A.loadExample('fir');
  assert.equal(await p, false);
  assert.equal(S.results, null);
  assert.equal(old.stamp, stamp, 'the abandoned results were not touched');
  // an uninterrupted re-emulation still works and moves the stamp
  await run('dot');
  const s0 = S.results.stamp;
  assert.equal(await A.reanalyze(), true);
  assert.ok(S.results.stamp > s0);
});

/** dot z dwiema konfiguracjami, jak z własnym harnessem: CL_OUTPUT z nazwą pełną znaków HTML (inna wartość w drugim
 *  buildzie) i plik z fopen z tagiem w treści (kształt jak w machine.js: name, size, truncated, text). */
const EVIL = '<img src=x onerror=alert(1)>';
async function programOutputs() {
  await run('dot', () => S.configs.forEach((c) => (c.on = ['O0', 'O2'].includes(c.id))));
  const [k0, k1] = S.results.order.filter((k) => k.startsWith('A|'));
  S.ref = k0;
  for (const k of S.results.order) {
    const r = S.results.builds.get(k).run;
    // total: wyjście dłuższe niż to, co emulator zapisał (docs/user-guide.md, „Długie wyjścia”)
    r.outputs = r.outputs.concat([{ name: EVIL, type: 'i32', values: [1, k === k1 ? 3 : 2], total: 5 }]);
    r.files = (r.files || []).concat([{ name: 'a<b>.csv', size: 19, truncated: false, text: '<script>x</script>\n' }]);
  }
  S.results.stamp++;
  S.outSel = null;
  return { k0, k1 };
}

test('Wyjścia: verdict in the heading, criterion under each output, names from the program are escaped', async () => {
  const { k0, k1 } = await programOutputs();
  const html = draw('wyjscia');
  const n = VH.keysOk().length;
  // jeden build z inną liczbą całkowitą: błąd, odmiana „1 z N buildów daje”
  assert.equal(h1(html), `1 z ${n} buildów daje inne wyniki niż referencja ${VH.M(k0).label}`);
  assert.doesNotMatch(html, /<img|<script|<b>\.csv/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  // kryterium pod nazwą wyjścia (docs/user-guide.md: liczby całkowite dokładnie, float względna 1e-5)
  assert.match(html, /<small class="crit">i32 · dokładnie<\/small>/);
  assert.match(html, /<small class="crit">f32 · \|Δ\| ≤ 1e-5 × max\|ref\|<\/small>/);
  // podgląd domyślnie pokazuje najpoważniejszą różnicę: wyjście z inną liczbą całkowitą, 1 z 2 elementów
  assert.match(html, /Podgląd: &lt;img/);
  assert.match(html, /1 z 2 elementów różnych/);
  assert.match(html, /Wyjście ma 5 wartości; emulator zapisuje, pokazuje i porównuje pierwsze 2\./);
  // podpowiedź komórki: cała treść escapowana w atrybucie (podpowiedź dopuszcza tylko <br> z listy znaczników)
  const cell = new RegExp(`data-ocell="${k1.replace('|', '\\|')}" data-row="\\d+" data-tip="([^"]*)">≠`);
  const tip = (html.match(cell) || [])[1];
  assert.ok(tip, 'komórka ≠ z podpowiedzią');
  assert.match(tip, /^wartości różnią się&lt;br&gt;kryterium: dokładnie&lt;br&gt;1 z 2 elementów różnych/);
  // docs/user-guide.md: status wyjść widać też w Porównaniu (kafelek „Wyjścia między buildami” i ostrzeżenie)
  const por = draw('porownanie');
  assert.match(por, /<div class="kpi bad"><span>Wyjścia między buildami<\/span><b>1\/\d+<\/b>/);
  assert.match(por, /<div class="callout bad" role="alert"><b>1 z \d+ buildów daje inne wyniki niż referencja /);
});

test('Wyjścia: preview of a file from fopen (or printf text) shows its text, escaped', async () => {
  const { k1 } = await programOutputs();
  const fileRow = CL.Outputs.summary().rows.findIndex((r) => r.kind === 'file' && r.name === 'a<b>.csv');
  assert.ok(fileRow >= 0);
  S.outSel = { key: k1, row: fileRow };
  try {
    const fh = draw('wyjscia');
    assert.doesNotMatch(fh, /<script|<b>\.csv/);
    assert.match(fh, /&lt;script&gt;x&lt;\/script&gt;/);
    assert.match(fh, /identyczny z referencją/);
  } finally {
    S.outSel = null;
  }
});

test('a variant name and a configuration label with HTML are shown as text in every results tab', async () => {
  // nazwa wariantu i etykieta konfiguracji (np. własne flagi -DX=<y>) pochodzą od użytkownika
  // kolorowanie składni C (editor.js, potrzebuje przeglądarki) zastąpione samym escapowaniem
  if (!CL.highlightC) CL.highlightC = U.esc;
  await run('dot', () => S.configs.forEach((c) => (c.on = ['O0', 'O2'].includes(c.id))));
  S.variants[0].name = EVIL;
  S.results.variants[0].name = EVIL;
  S.results.configs.find((c) => c.id === 'O2').label = '-O2 ' + EVIL;
  S.results.stamp++;
  // zakładka ELF ma osobne testy (elfview_ui.test.js); jej widok potrzebuje prawdziwego DOM
  for (const tab of ['przeglad', 'porownanie', 'analiza', 'wyjscia', 'testy', 'przerwania']) {
    const html = draw(tab);
    assert.doesNotMatch(html, /<img/, tab);
  }
  assert.match(draw('porownanie'), /&lt;img src=x onerror=alert\(1\)&gt;/);
});
