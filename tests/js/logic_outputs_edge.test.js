'use strict';
// Porównanie wyjść (CL.Outputs) przy obciętych wyjściach: emulator zapisuje pierwsze 100 000 wartości jednego
// CL_OUTPUT, a prawdziwą długość podaje w `total`. Według docs/user-guide.md („Zakładka Wyjścia”) inna liczba
// elementów to klasa ✗ (shape), także gdy zapisane początki są równe.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, load } = require('./helpers.js');

load(['emu/thumb.js', 'app/util.js', 'app/cparse.js', 'app/harness.js', 'app/runner.js', 'app/outputs.js']);
const O = CL.Outputs;

const LIMIT = 100000;
const head = Array.from({ length: LIMIT }, (_, i) => i % 7);

test('truncated outputs of different real length are "inna liczba elementów", not "="', () => {
  const ref = { name: 'y', type: 'i32', values: head, total: 200000 };
  const cur = { name: 'y', type: 'i32', values: head.slice(), total: 150000 };
  const c = O.classify({ o: cur, r: ref }, { kind: 'exact' });
  assert.equal(c.cls, 'shape');
  assert.equal(c.lenMismatch, true);
  assert.match(c.why, /150\s000 elementów w tym buildzie, 200\s000 w referencji/);
});

test('a truncated output against one of exactly 100 000 values is a different length', () => {
  const ref = { name: 'y', type: 'f32', values: head };
  const cur = { name: 'y', type: 'f32', values: head.slice(), total: LIMIT + 1 };
  assert.equal(O.classify({ o: cur, r: ref }, { kind: 'rel', value: 1e-5 }).cls, 'shape');
  assert.equal(O.classify({ o: ref, r: cur }, { kind: 'rel', value: 1e-5 }).cls, 'shape');
});

test('truncated outputs of the same real length compare their recorded values', () => {
  const ref = { name: 'y', type: 'i32', values: head, total: 250000 };
  assert.equal(O.classify({ o: { ...ref, values: head.slice() }, r: ref }, { kind: 'exact' }).cls, 'same');
  const other = head.slice();
  other[5] += 1;
  assert.equal(O.classify({ o: { ...ref, values: other }, r: ref }, { kind: 'exact' }).cls, 'int');
});
