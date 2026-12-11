'use strict';
// Porównanie wyjść na krawędziach (CL.Outputs): -0 i +0 to nie „identyczne bit w bit”, przepełnienie do +Inf jest
// nieskończenie daleko od FLT_MAX, oczekiwana wartość w zakresie typu wyjścia (-1 dla u32), bufor enumów wysłany
// jako bajty porównywany z oczekiwaną wartością po elementach (GCC: enum 1 bajt, clang: 4 bajty).
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, load } = require('./helpers.js');

load(['emu/thumb.js', 'app/util.js', 'app/cparse.js', 'app/harness.js', 'app/runner.js', 'app/outputs.js']);
const O = CL.Outputs;

const out = (name, type, values) => ({ name, type, values });
const FLT_MAX = 3.4028234663852886e38;

test('signed zero: -0 vs +0 is not bit-identical, but within any tolerance', () => {
  const ref = out('y', 'f32', [0, 1]);
  const cur = out('y', 'f32', [-0, 1]);
  const exact = O.classify({ o: cur, r: ref }, { kind: 'exact' });
  assert.notEqual(exact.cls, 'same', '-0 i +0 mają różne bity');
  assert.equal(exact.diff, 1);
  assert.equal(O.classify({ o: cur, r: ref }, { kind: 'rel', value: 1e-5 }).cls, 'round');
  assert.equal(O.classify({ o: cur, r: ref }, { kind: 'ulp', value: 0 }).cls, 'round');
  assert.equal(O.classify({ o: ref, r: ref }, { kind: 'exact' }).cls, 'same');
  // liczby całkowite: -0 z pola „oczekiwana” to po prostu 0
  assert.equal(O.classify({ o: out('n', 'i32', [0]), r: out('n', 'i32', [-0]) }, { kind: 'exact' }).cls, 'same');
});

test('overflow: +Inf vs FLT_MAX is an infinite ULP distance, not 1 ULP', () => {
  assert.equal(O.ulpDist(Infinity, FLT_MAX, 'f32'), Infinity);
  assert.equal(O.ulpDist(-Infinity, -FLT_MAX, 'f32'), Infinity);
  assert.equal(O.ulpDist(Infinity, Infinity, 'f32'), 0);
  assert.equal(O.ulpDist(Infinity, 1e308, 'f64'), Infinity);
  const c = O.classify({ o: out('y', 'f32', [Infinity]), r: out('y', 'f32', [FLT_MAX]) }, { kind: 'ulp', value: 16 });
  assert.equal(c.cls, 'float', 'przepełnienie nie mieści się w tolerancji ULP');
  // zwykłe sąsiednie liczby nadal 1 ULP
  assert.equal(O.ulpDist(1, 1 + 2 ** -23, 'f32'), 1);
});

test('expected values are wrapped to the output type like a C assignment', () => {
  assert.equal(O.toType(-1, 'u32'), 0xffffffff);
  assert.equal(O.toType(-1, 'u16'), 0xffff);
  assert.equal(O.toType(300, 'u8'), 44);
  assert.equal(O.toType(200, 'i8'), -56);
  assert.equal(O.toType(0x80000000, 'i32'), -2147483648);
  assert.equal(O.toType(1.5, 'i32'), 1.5, 'ułamek zostaje (i nie przejdzie dokładnego porównania)');
  assert.equal(O.toType(0.25, 'f32'), 0.25);
  const specs = new Map([['f → y', { tol: { kind: 'exact' }, type: 'u32', expect: [-1], label: 'y', func: 'f' }]]);
  const builds = [{ key: 'A|O2', variant: 'A', outputs: [out('f → y', 'u32', [0xffffffff, 0xffffffff])] }];
  const ch = O.extraChecks(builds, specs);
  assert.equal(ch.cells.get('A|O2').get(0).cls, 'same', 'oczekiwane -1 dla u32 to 0xFFFFFFFF');
});

test('enum buffer sent as bytes: compared per element (1 or 4 bytes), unknown size skipped with a note', () => {
  const MID = 1;
  const spec = (n) =>
    new Map([['f → m', { tol: { kind: 'exact' }, type: 'u8', bytes: true, expect: [MID], enumElems: n, func: 'f' }]]);
  const le32 = (vals) => vals.flatMap((v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]);
  // clang: enum 4-bajtowy, 3 elementy = 12 bajtów
  const clang = [{ key: 'A|O2', variant: 'A', outputs: [out('f → m', 'u8', le32([MID, MID, MID]))] }];
  assert.equal(O.extraChecks(clang, spec(3)).cells.get('A|O2').get(0).cls, 'same', 'expect = "MID" przechodzi');
  const bad = [{ key: 'A|O2', variant: 'A', outputs: [out('f → m', 'u8', le32([MID, 2, MID]))] }];
  assert.equal(O.extraChecks(bad, spec(3)).cells.get('A|O2').get(0).cls, 'int', 'inna wartość elementu to błąd');
  // GCC (-fshort-enums): 1 bajt na element
  const gcc = [{ key: 'A|O2', variant: 'A', outputs: [out('f → m', 'u8', [MID, MID, MID])] }];
  assert.equal(O.extraChecks(gcc, spec(3)).cells.get('A|O2').get(0).cls, 'same');
  // ujemna stała enuma: -1 w 4 bajtach
  const neg = new Map([['f → m', Object.assign({}, spec(2).get('f → m'), { expect: [-1] })]]);
  const negB = [{ key: 'A|O2', variant: 'A', outputs: [out('f → m', 'u8', le32([-1, -1]))] }];
  assert.equal(O.extraChecks(negB, neg).cells.get('A|O2').get(0).cls, 'same');
  // liczba bajtów nie pasuje (5 bajtów na 2 elementy) albo nieznana liczba elementów: pominięte z opisem
  const odd = [{ key: 'A|O2', variant: 'A', outputs: [out('f → m', 'u8', [1, 0, 0, 0, 1])] }];
  const x = O.extraChecks(odd, spec(2)).cells.get('A|O2').get(0);
  assert.equal(x.cls, 'skip');
  assert.match(x.why, /enuma/);
  assert.equal(O.extraChecks(clang, spec(-1)).cells.get('A|O2').get(0).cls, 'skip');
  // struktura (bez enumElems): bajty jak dotąd
  const rec = new Map([['f → s', { tol: { kind: 'exact' }, type: 'u8', bytes: true, expect: [7], func: 'f' }]]);
  const recB = [{ key: 'A|O2', variant: 'A', outputs: [out('f → s', 'u8', [7, 7])] }];
  assert.equal(O.extraChecks(recB, rec).cells.get('A|O2').get(0).cls, 'same');
});
