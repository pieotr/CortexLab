'use strict';
// Dokładność (CL.Acc): zakres liczb 64-bitowych zapisanych jako double i formaty Q, które da się ustawić.
// Oczekiwane wartości z IEEE 754 (binary64: 53 bity mantysy) i z listy formatów w zakładce (typ ze znakiem: Q0…Q15).
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js', 'app/examples.js', 'app/accuracy.js']);
const H = CL.Harness,
  A = CL.Acc,
  EX = CL.Examples;

function plan(acc) {
  const ex = EX.byId('q15');
  const vf = H.variantFiles(ex.variants[0], H.migrateSpec(ex.bench), ex.tests, null, {
    main: (rs) => A.mainC(rs, acc, H),
  });
  return vf.gen.plan;
}

test('rawRange: the largest int64 and uint64 values that a double holds exactly', () => {
  // binary64 ma 53 bity mantysy: w [2^62, 2^63) odstęp liczb to 2^(62−52) = 1024, w [2^63, 2^64) 2048
  const [lo, hi] = A.rawRange('i64');
  assert.equal(lo, -(2 ** 63));
  assert.equal(hi, 9223372036854774784); // 2^63 − 1024
  assert.ok(BigInt(hi) <= 2n ** 63n - 1n, 'fits int64_t');
  assert.equal(hi + 1024, 2 ** 63, 'the next double is 2^63, outside int64_t');
  assert.equal(A.rawRange('u64')[1], 18446744073709549568); // 2^64 − 2048
  // nasycenie: liczba poza zakresem daje największą wartość typu, a nie mniejszą
  assert.equal(A.quant(2 ** 70, 'i64', 0), 9223372036854774784);
  assert.equal(A.quant(0.99999999999999999, 'i64', 63), 9223372036854774784);
  assert.equal(A.quant(-2, 'i64', 63), -(2 ** 63));
});

test('Q formats: a signed type has at most bits − 1 fraction bits, as in the format list of the tab', () => {
  // ustawienia z pliku projektu: Q16 dla int16_t i Q32 dla int32_t nie istnieją na liście (Q0…Q15, Q0…Q31)
  const acc = A.newSettings();
  acc.args.a = { q: 16 };
  acc.args.b = { q: 99 };
  acc.outs[A.RET] = { q: 32 };
  const P = plan(acc);
  assert.ok(P.ok, JSON.stringify(P.problems));
  assert.equal(P.args[0].q, 15);
  assert.equal(P.args[1].q, 15);
  assert.equal(P.outs[0].q, 31);
  assert.equal(A.fmtName('i16', P.args[0].q), 'Q15');
  assert.equal(A.fmtName('i32', P.outs[0].q), 'Q31');
  // formaty z listy zostają bez zmian
  const acc2 = A.newSettings();
  acc2.args.a = { q: 12 };
  acc2.outs[A.RET] = { q: 0 };
  const P2 = plan(acc2);
  assert.equal(P2.args[0].q, 12);
  assert.equal(A.fmtName('i16', 12), 'Q3.12');
  assert.equal(P2.outs[0].q, 0);
});

test('template: the comment of an output buffer gives its length in correct Polish', () => {
  // odmiana po liczebniku: 1 element, 2–4 i 22–24 elementy, 5–21 (w tym 12–14) i 25… elementów
  const want = { 1: 'element', 2: 'elementy', 4: 'elementy', 5: 'elementów', 12: 'elementów', 22: 'elementy' };
  want[256] = 'elementów';
  const ex = EX.byId('qfloat');
  for (const [n, word] of Object.entries(want)) {
    const spec = H.migrateSpec(Object.assign({}, ex.bench, { N: +n }));
    const vf = H.variantFiles(ex.variants[0], spec, ex.tests, null, { main: (rs) => A.mainC(rs, A.newSettings(), H) });
    const P = vf.gen.plan;
    assert.ok(P.ok, JSON.stringify(P.problems));
    assert.match(A.template(P).code, new RegExp(`/\\* y: wynik, ${n} ${word} \\*/`), `N = ${n}`);
  }
});
