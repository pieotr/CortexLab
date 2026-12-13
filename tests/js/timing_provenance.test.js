'use strict';
// Źródła liczb modelu czasowego a pomiary z płytki (tests/calib/measurements, NUCLEO-G474RE, Cortex-M4F r0p1).
// Wartością oczekiwaną jest zawsze pomiar z płytki (pole board raportu board.py), nie wynik modelu:
//  - expected.json (z nim porównuje run.py --expect) zgadza się z płytką w każdym przypadku i przebiegu,
//  - parametry M4 oznaczone w PROVENANCE jako „pomiary” wynikają z tych przypadków,
//  - liczby zgodności w dokumentacji i w panelu „Pewność modelu” to liczby z raportów pomiaru.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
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
]);

const ROOT = path.join(__dirname, '..', '..');
const MEAS = path.join(ROOT, 'tests', 'calib', 'measurements');
const EXPECTED = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'calib', 'expected.json'), 'utf8'));
const REPORTS = fs
  .readdirSync(MEAS)
  .filter((f) => f.endsWith('.json'))
  .map((f) => ({ name: f, d: JSON.parse(fs.readFileSync(path.join(MEAS, f), 'utf8')) }));
const report = (suffix) => REPORTS.find((r) => r.name.endsWith(suffix)).d;
const phase = (d, id) => d.g474.phases.find((p) => p.id === id);
/** Pomiar z płytki (cykle na kopię) przypadku fazy A, przebieg zwykły. */
const boardA = (d, name) => phase(d, 'A').rows.find((r) => r.case === name).board;
/** Zgodne / porównane w fazie, jak liczy board.py (summarize): wiersze z wartością modelu, diff = 0. */
function matchCount(d, id) {
  const rows = phase(d, id).rows.filter((r) => r.diff != null);
  return [rows.filter((r) => r.diff === 0).length, rows.length];
}

test('expected.json equals the board in every case of every pass (NUCLEO-G474RE reports)', () => {
  assert.ok(REPORTS.length >= 4, 'raporty pomiaru w tests/calib/measurements');
  for (const { name, d } of REPORTS) {
    assert.equal(d.cpuid.part, '0xC24', `${name}: Cortex-M4`);
    const passes = new Set();
    for (const r of d.results) {
      passes.add(r.model_key);
      assert.ok(r.stable, `${name} ${r.pass_name} ${r.case}: pomiar niestabilny`);
      const exp = (EXPECTED[r.model_key] || {})[r.case];
      assert.equal(exp, r.board, `${name} ${r.pass_name} ${r.case}: expected.json ${exp}, płytka ${r.board}`);
    }
    // przebieg zwykły i dwa przebiegi z ACTLR (DISOOFP, DISFOLD), po 91 przypadków
    assert.deepEqual([...passes].sort(), ['m4', 'm4:fpOoo=0', 'm4:itFold=0']);
    assert.equal(d.results.length, 3 * 91, name);
  }
});

test('M4 branch parameters marked as measured follow from the board (popPcP, alignP)', () => {
  const C = CL.Timing.CORES;
  for (const tc of ['_noc_gcc.json', '_noc_clang.json']) {
    const d = report(tc);
    // BL + PUSH {r4,lr} + POP {r4,pc}: (1 + blP) + (1 + 2) + (1 + 2 + P) = 11 na płytce, więc P = 3 (jak LDR PC)
    assert.equal(boardA(d, 'bl_pushpop'), 1 + C.m4.blP + 3 + 3 + C.m4.popPcP, tc);
    // skok do 32-bitowej instrukcji pod 4n+2 trwa o alignP dłużej niż pod 4n (płytka: 5 i 4, pętle 4 i 3)
    assert.equal(boardA(d, 'b_unal32') - boardA(d, 'b_al32'), C.m4.alignP, tc);
    assert.equal(boardA(d, 'loop_unal32') - boardA(d, 'loop_al32'), C.m4.alignP, tc);
  }
  for (const k of ['popPcP', 'alignP', 'brPMax', 'branchP', 'cbP'])
    assert.equal(CL.Timing.provenance('m4', k).key, 'meas', k);
  // M3: ta sama wartość, ale bez pomiaru na M3 (założenie przez analogię do LDR PC; wielkość kary za 4n+2 z modelu)
  assert.equal(CL.Timing.provenance('m3', 'popPcP').key, 'model');
  assert.equal(CL.Timing.provenance('m3', 'alignP').key, 'model');
  // M33: wartości M4 bez pomiaru na M33
  assert.equal(CL.Timing.provenance('m33', 'popPcP').key, 'model');
});

test('every PROVENANCE key is a parameter of its core', () => {
  for (const id of CL.Timing.CORE_ORDER) {
    const c = CL.Timing.CORES[id];
    for (const k of Object.keys(CL.Timing.PROVENANCE[id] || {})) assert.ok(k in c, `${id}.${k}`);
  }
});

test('agreement figures in docs/timing-model.md are the counts of the saved board reports', () => {
  const gcc = report('_noc_gcc.json'),
    clang = report('_noc_clang.json');
  const md = fs.readFileSync(path.join(ROOT, 'docs', 'timing-model.md'), 'utf8');
  // | C | 170 MHz, 4 WS, ART | 91/91 | 91/91 |  oraz  | D | … | 21/91 | 84/91 (84) |
  const rows = [...md.matchAll(/^\| (C|D|E|F|X16|XC|XD|G170) \| [^|]+ \| [^|]+ \| (\d+)\/(\d+)(?: \((\d+)\))? \|$/gm)];
  assert.equal(rows.length, 8, 'tabela „Zgodność z płytką”');
  for (const [, id, m, n, mClang] of rows) {
    assert.deepEqual(matchCount(gcc, id), [+m, +n], `${id} (gcc)`);
    if (mClang) assert.equal(matchCount(clang, id)[0], +mClang, `${id} (clang)`);
  }
});

test('the case table in docs/calibration.md equals expected.json (every case, every core)', () => {
  const md = fs.readFileSync(path.join(ROOT, 'docs', 'calibration.md'), 'utf8');
  const cores = ['m0', 'm0p', 'm3', 'm4', 'm33', 'm7'];
  // | `alu` | f | ADDS | 1 | 1 | 1 | 1 | 1 | 1 | kontrola pomiaru: 1 cykl |
  const rows = [...md.matchAll(/^\| `(\w+)` \| \w \| [^|]+ \|((?: [^|]+ \|){6}) [^\n]*$/gm)];
  const seen = new Set();
  for (const [, name, cells] of rows) {
    seen.add(name);
    cells
      .split('|')
      .slice(0, 6)
      .map((s) => s.trim())
      .forEach((v, i) => {
        const exp = (EXPECTED[cores[i]] || {})[name];
        if (v === '–') assert.equal(exp, undefined, `${name} ${cores[i]}: „–” w tabeli`);
        else assert.equal(Number(v.replace(',', '.')), exp, `${name} ${cores[i]}: tabela ${v}, expected.json ${exp}`);
      });
  }
  assert.deepEqual(
    Object.keys(EXPECTED.m4).filter((k) => !seen.has(k)),
    [],
    'każdy przypadek ma wiersz w tabeli',
  );
});

test('the M4 confidence panel quotes the board reports (Analiza → Pewność modelu)', () => {
  const gcc = report('_noc_gcc.json');
  const t = CL.Insights.confidence('m4').text;
  const [a, an] = matchCount(gcc, 'A');
  const [x, xn] = matchCount(gcc, 'X16');
  const [g, gn] = matchCount(gcc, 'G');
  const fi = phase(gcc, 'I').summary;
  assert.ok(t.includes(`${a} z ${an} przypadków`), t);
  assert.ok(t.includes(`${x} z ${xn} sekwencji`), t);
  assert.ok(t.includes(`${g} ze ${gn} pomiarów przerwań`), t);
  assert.ok(t.includes(`${fi.match} z ${fi.compared} testów`), t);
  // kernele w C z gcc: płytka − model przy 16 MHz i przy 170 MHz (z ART)
  const cRange = (id) => {
    const ds = phase(gcc, id)
      .rows.filter((r) => !r.kernel.startsWith('cmsis_'))
      .map((r) => r.diff);
    return `${Math.min(...ds)}–${Math.max(...ds)}`;
  };
  assert.ok(t.includes(`co do ${cRange('H16')} cykli (170 MHz: ${cRange('H170')})`), t);
  // zmiennoprzecinkowe funkcje CMSIS-DSP: (płytka − model) / płytka, zaokrąglone do 0,1 %
  const pct = (id) => {
    const ps = phase(gcc, id)
      .rows.filter((r) => /^cmsis_.*f32/.test(r.kernel))
      .map((r) => (100 * r.diff) / r.board);
    return `${U(Math.min(...ps))}–${U(Math.max(...ps))} %`;
  };
  const U = (v) => CL.U.fmt(Math.round(v * 10) / 10, 1);
  assert.ok(t.includes(`o ${pct('H16')} przy 16 MHz i ${pct('H170')} przy 170 MHz`), t);
});

test('every core except M4 is described as not checked on a board', () => {
  for (const id of CL.Timing.CORE_ORDER) {
    const c = CL.Insights.confidence(id);
    if (id === 'm4') {
      assert.equal(c.cls, 'good');
      continue;
    }
    assert.notEqual(c.cls, 'good', id);
    assert.match(c.text, /Nie sprawdzono/, id);
  }
});
