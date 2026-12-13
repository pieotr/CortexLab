'use strict';
// Per-output tolerance (exact / abs / rel / ULP), expected values and the C reference function (CL.Outputs, Wyjścia).
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, load } = require('./helpers.js');

load(['emu/thumb.js', 'app/util.js', 'app/cparse.js', 'app/harness.js', 'app/runner.js', 'app/outputs.js']);
const O = CL.Outputs,
  H = CL.Harness;

const f32 = (name, values) => ({ name, type: 'f32', values: values.map(Math.fround) });
const i32 = (name, values) => ({ name, type: 'i32', values });
const build = (key, outputs) => ({ key, variant: key.split('|')[0], outputs, files: [] });
const ulpUp = (x, n) => {
  const b = new Float32Array([x]);
  new Int32Array(b.buffer)[0] += n;
  return b[0];
};

test('error is reported in the measure of the threshold, worst element first', () => {
  const ref = f32('y', [1000, 2, 0.001]);
  const cur = f32('y', [1000, 2, 0.0011]);
  // ULP: the element near zero is far in ULP even if tiny in absolute terms
  const u = O.compareVals(cur, ref, { kind: 'ulp', value: 2 });
  assert.equal(u.worst, 2);
  // IEEE 754 binary32: kolejne liczby tego samego znaku różnią się o 1 we wzorcu bitów, więc odległość w ULP to
  // różnica wzorców: 0x3a902de0 (0.0011f) − 0x3a83126f (0.001f) = 858993 (policzone struct.pack w Pythonie)
  assert.equal(u.err, 858993);
  assert.equal(u.pass, false);
  // relative to the largest reference value: 1e-4 / 1000 = 1e-7, within 1e-5
  const r = O.compareVals(cur, ref, { kind: 'rel', value: 1e-5 });
  assert.equal(r.pass, true);
  assert.ok(r.err < 2e-7 && r.err > 5e-8, String(r.err));
  assert.equal(r.worst, 2);
  // względna przy referencji z samymi zerami: |Δ| ≤ v × 0, więc każda różnica jest poza tolerancją
  const z = O.compareVals(f32('y', [0, 1e-30]), f32('y', [0, 0]), { kind: 'rel', value: 1e-5 });
  assert.equal(z.pass, false);
  assert.equal(z.err, Infinity);
  assert.equal(O.compareVals(f32('y', [0, 0]), f32('y', [0, 0]), { kind: 'rel', value: 1e-5 }).pass, true);
  // absolute
  const a = O.compareVals(cur, ref, { kind: 'abs', value: 1e-5 });
  assert.equal(a.pass, false);
  assert.ok(Math.abs(a.err - 1e-4) < 1e-6);
  // exact
  const e = O.compareVals(cur, ref, { kind: 'exact' });
  assert.equal(e.pass, false);
  assert.equal(O.classify({ o: cur, r: ref }, { kind: 'exact' }).cls, 'float');
  assert.equal(O.classify({ o: cur, r: ref }, { kind: 'rel', value: 1e-5 }).cls, 'round');
  assert.equal(O.classify({ o: ref, r: ref }, { kind: 'rel', value: 1e-5 }).cls, 'same');
  // integers out of tolerance are errors (level 2), floats a warning (level 1)
  assert.equal(O.classify({ o: i32('n', [1, 3]), r: i32('n', [1, 2]) }, { kind: 'exact' }).cls, 'int');
  assert.equal(O.classify({ o: i32('n', [1, 3]), r: i32('n', [1, 2]) }, { kind: 'abs', value: 1 }).cls, 'round');
  assert.equal(O.classify({ o: i32('n', [1]), r: i32('n', [1, 2]) }, { kind: 'abs', value: 1 }).cls, 'shape');
});

test('an error above the threshold is out of tolerance; criteria and numbers are written as the UI shows them', () => {
  // 0 i 1e-30 (liczba normalna float32) leżą o setki milionów kroków float od siebie
  const ref = f32('y', [0, 1e-30]);
  const cur = f32('y', [1e-30, 0]);
  const c = O.classify({ o: cur, r: ref }, { kind: 'ulp', value: 2 });
  assert.equal(c.cls, 'float');
  assert.equal(c.err, CL.Thumb.f32bits(Math.fround(1e-30)), 'ULP od zera = bity liczby dodatniej');
  // kryteria jak w docs/user-guide.md („Kryteria”) i liczby z przecinkiem dziesiętnym
  assert.equal(O.tolText(c.tol), '≤ 2 ULP');
  assert.equal(O.tolText({ kind: 'exact' }), 'dokładnie');
  assert.equal(O.tolText({ kind: 'abs', value: 0.001 }), '|Δ| ≤ 0,001');
  assert.equal(O.tolText({ kind: 'rel', value: 1e-5 }), '|Δ| ≤ 1e-5 × max|ref|');
  assert.equal(O.num(1e-5), '1e-5');
  assert.equal(O.num(0.25), '0,25');
  assert.equal(O.num(3.2e-6), '3.2e-6');
  assert.equal(O.num(16), '16');
});

test('consistency uses the tolerance of each generated output, other outputs get the type default', () => {
  const spec = {
    v: 2,
    calls: [
      {
        func: 'f',
        args: [
          { name: 'x', kind: 'buf', supported: true, type: 'f32', dir: 'in', len: '4' },
          {
            name: 'y',
            kind: 'buf',
            supported: true,
            type: 'f32',
            dir: 'out',
            len: '4',
            tol: { kind: 'abs', value: 0.5 },
          },
          { name: 'z', kind: 'buf', supported: true, type: 'f32', dir: 'out', len: '4' },
        ],
      },
    ],
  };
  const sp = H.outputSpecs(spec, {});
  assert.deepEqual(sp.get('f → y').tol, { kind: 'abs', value: 0.5 });
  const refOuts = [f32('f → y', [1, 2]), f32('f → y [zestaw 2]', [1, 2]), f32('f → z', [1, 2]), f32('own', [1, 2])];
  const c = O.consistency(
    [
      build('A|O0', refOuts),
      build('A|O2', [
        f32('f → y', [1.4, 2]),
        f32('f → y [zestaw 2]', [1, 2.6]),
        f32('f → z', [1.4, 2]),
        f32('own', [1, 2]),
      ]),
    ],
    'A|O0',
    sp,
  );
  const row = (n) => c.rows.findIndex((r) => r.name === n);
  const cell = (n) => c.cells.get('A|O2').row.get(row(n));
  assert.equal(cell('f → y').cls, 'round', 'abs 0.5 allows 0.4');
  assert.equal(cell('f → y [zestaw 2]').cls, 'float', 'set 2 uses the same tolerance, 0.6 > 0.5');
  assert.equal(cell('f → z').cls, 'float', 'default f32 tolerance is relative 1e-5');
  assert.equal(cell('own').cls, 'same');
  const r2 = c.rows[row('f → y [zestaw 2]')];
  assert.equal(r2.set, 1);
  assert.equal(r2.base, 'f → y');
  assert.equal(r2.gen, true);
  assert.equal(c.rows[row('own')].gen, false);
  assert.deepEqual(c.rows[row('own')].tol, H.defTol('f32'));
});

test('float reordering stays within the default tolerance, a sine approximation does not', () => {
  const xs = [...Array(64).keys()].map((i) => Math.sin(i / 7));
  const ref = f32('f → y', xs);
  const reord = f32(
    'f → y',
    xs.map((x) => ulpUp(Math.fround(x), 3)),
  );
  const approx = f32(
    'f → y',
    xs.map((x) => x + 2e-5),
  );
  const t = H.defTol('f32');
  assert.equal(O.classify({ o: reord, r: ref }, t).cls, 'round');
  assert.equal(O.classify({ o: approx, r: ref }, t).cls, 'float');
  // domyślne tolerancje z docs/user-guide.md: liczby całkowite i bajty struktur dokładnie, float 1e-5, double 1e-12
  assert.deepEqual(t, { kind: 'rel', value: 1e-5 });
  assert.deepEqual(H.defTol('f64'), { kind: 'rel', value: 1e-12 });
  assert.deepEqual(H.defTol('i32'), { kind: 'exact' });
  assert.deepEqual(H.defTol('u8', true), { kind: 'exact' });
});

test('expected values and the C reference function are checked inside each build', () => {
  const spec = {
    v: 2,
    calls: [
      {
        func: 'sum',
        ref: 'sum_ref',
        ret: 'i32',
        retC: 'int',
        retExpect: '10',
        args: [{ name: 'x', kind: 'buf', supported: true, type: 'i32', dir: 'in', len: '4' }],
      },
    ],
  };
  const sp = H.outputSpecs(spec, {});
  const good = [i32('sum → wynik', [10]), i32('sum → wynik [ref C]', [10]), i32('sum → wynik [zestaw 2]', [7])];
  good.push(i32('sum → wynik [zestaw 2, ref C]', [7]));
  const bad = [i32('sum → wynik', [11]), i32('sum → wynik [ref C]', [10]), i32('sum → wynik [zestaw 2]', [7])];
  bad.push(i32('sum → wynik [zestaw 2, ref C]', [8]));
  const name = [...sp.keys()][0];
  assert.equal(name, 'sum → wynik');
  const c = O.consistency([build('A|O0', good), build('A|O2', bad)], 'A|O0', sp);
  const ex = c.checks;
  const idx = (kind, set) => ex.rows.findIndex((r) => r.kind === kind && r.set === set);
  assert.ok(idx('expect', 0) >= 0);
  assert.equal(ex.cells.get('A|O0').get(idx('expect', 0)).cls, 'same');
  assert.equal(ex.cells.get('A|O2').get(idx('expect', 0)).cls, 'int');
  assert.equal(ex.cells.get('A|O0').get(idx('refc', 0)).cls, 'same');
  assert.equal(ex.cells.get('A|O2').get(idx('refc', 0)).cls, 'int');
  assert.equal(ex.cells.get('A|O2').get(idx('refc', 1)).cls, 'int');
  assert.equal(ex.cells.get('A|O0').get(idx('refc', 1)).cls, 'same');
  // wyniki funkcji referencyjnej są też zwykłymi wierszami macierzy (porównywane między buildami jak inne wyjścia)
  assert.ok(c.rows.some((r) => r.refc));
});
