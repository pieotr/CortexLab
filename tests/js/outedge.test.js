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

test('signed zero: -0 vs +0 is not bit-identical (fails "exact"), but within every other tolerance', () => {
  const ref = out('y', 'f32', [0, 1]);
  const cur = out('y', 'f32', [-0, 1]);
  const exact = O.classify({ o: cur, r: ref }, { kind: 'exact' });
  assert.equal(exact.cls, 'float', '-0 i +0 mają różne bity, a kryterium „dokładnie” wymaga tych samych');
  assert.equal(exact.diff, 1);
  assert.equal(exact.why, 'te same wartości, inne bity (-0 i +0 albo NaN z innym znakiem lub ładunkiem)');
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
  // C11 6.3.1.3: do typu bez znaku modulo 2^N; do typu ze znakiem GCC i clang też biorą wartość modulo 2^N
  assert.equal(O.toType(300, 'u8'), 44);
  assert.equal(O.toType(-1, 'u8'), 255);
  assert.equal(O.toType(-56, 'u8'), 200);
  assert.equal(O.toType(200, 'i8'), -56);
  assert.equal(O.toType(40000, 'i16'), -25536);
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

// ---------------------------------------------------------------- NaN o innych bitach, ULP f64, -0 w float
/** float32 o podanych bitach (NaN z ładunkiem, liczby subnormalne). */
const f32b = (bits) => CL.Thumb.bitsf32(bits);
/** float64 o podanych bitach (słowo wyższe, niższe). */
const f64b = (hi, lo) => {
  const d = new DataView(new ArrayBuffer(8));
  d.setUint32(0, lo, true);
  d.setUint32(4, hi, true);
  return d.getFloat64(0, true);
};

test('NaN with other bits (soft-float vs FPU) is not "bit for bit", but passes every tolerance except exact', () => {
  const a = out('y', 'f32', [f32b(0x7fc00000), 1]);
  const b = out('y', 'f32', [f32b(0xffc00000), 1]);
  const rel = O.classify({ o: b, r: a }, { kind: 'rel', value: 1e-5 });
  assert.equal(rel.cls, 'round', 'oba NaN: w tolerancji, ale nie identyczne bity');
  assert.equal(rel.diff, 1);
  assert.equal(rel.err, 0);
  assert.equal(O.classify({ o: b, r: a }, { kind: 'ulp', value: 0 }).cls, 'round');
  assert.equal(O.classify({ o: b, r: a }, { kind: 'abs', value: 0 }).cls, 'round');
  const ex = O.classify({ o: b, r: a }, { kind: 'exact' });
  assert.equal(ex.cls, 'float', 'dokładnie = te same bity');
  assert.match(ex.why, /te same wartości, inne bity/, 'wyjaśnienie przy |Δ| = 0');
  assert.equal(rel.why, ex.why);
  assert.equal(O.classify({ o: a, r: out('y', 'f32', [f32b(0x7fc00000), 1]) }, { kind: 'exact' }).cls, 'same');
  const c = out('y', 'f64', [f64b(0x7ff80000, 0)]),
    d = out('y', 'f64', [f64b(0xfff80000, 0)]);
  assert.equal(O.classify({ o: d, r: c }, { kind: 'rel', value: 1e-12 }).cls, 'round');
  assert.equal(O.classify({ o: c, r: out('y', 'f64', [f64b(0x7ff80000, 0)]) }, { kind: 'exact' }).cls, 'same');
  // NaN wobec liczby nie przechodzi żadnej tolerancji (także w referencji), NaN o tych samych bitach jest identyczny
  for (const tol of [
    { kind: 'abs', value: 1e30 },
    { kind: 'rel', value: 1e30 },
    { kind: 'ulp', value: 1e30 },
  ]) {
    assert.equal(O.classify({ o: a, r: out('y', 'f32', [0, 1]) }, tol).cls, 'float', tol.kind);
    assert.equal(O.classify({ o: out('y', 'f32', [0, 1]), r: a }, tol).cls, 'float', tol.kind + ', NaN w referencji');
  }
});

test('f64 ULP counts steps between bits, also across a power of two and through zero (like f32)', () => {
  assert.equal(O.ulpDist(1, 1 - 2 ** -53, 'f64'), 1, 'sąsiednie liczby pod 1');
  assert.equal(O.ulpDist(2, 2 - 2 ** -52, 'f64'), 1);
  assert.equal(O.ulpDist(1, 1 + 3 * 2 ** -52, 'f64'), 3);
  assert.equal(O.ulpDist(5e-324, -5e-324, 'f64'), 2, 'najmniejsze subnormalne po obu stronach zera');
  assert.equal(O.ulpDist(0, -0, 'f64'), 0);
  assert.equal(O.ulpDist(1.7976931348623157e308, Infinity, 'f64'), Infinity);
  assert.equal(O.ulpDist(Math.fround(1), Math.fround(1 - 2 ** -24), 'f32'), 1, 'f32 tak samo');
  assert.equal(O.ulpDist(f32b(1), f32b(0x80000001), 'f32'), 2, 'subnormalne f32 przez zero');
  const r = O.classify({ o: out('y', 'f64', [1 - 2 ** -53]), r: out('y', 'f64', [1]) }, { kind: 'ulp', value: 0.5 });
  assert.equal(r.cls, 'float', '1 ULP to nie 0,5 ULP');
});

test('expected -0 stays -0 in a float output; length mismatch says how many elements', () => {
  assert.ok(Object.is(O.toType(-0, 'f32'), -0));
  assert.ok(Object.is(O.toType(-0, 'f64'), -0));
  assert.ok(Object.is(O.toType(-0, 'i64'), 0));
  const specs = new Map([['f → y', { tol: { kind: 'exact' }, type: 'f32', expect: [-0], label: 'y', func: 'f' }]]);
  const builds = [{ key: 'A|O2', variant: 'A', outputs: [out('f → y', 'f32', [-0, -0])] }];
  assert.equal(O.extraChecks(builds, specs).cells.get('A|O2').get(0).cls, 'same');
  const x = O.classify({ o: out('y', 'i32', [1, 2, 3]), r: out('y', 'i32', [1, 2]) }, { kind: 'exact' });
  assert.equal(x.cls, 'shape');
  assert.equal(x.why, '3 elementy w tym buildzie, 2 w referencji');
});

/** Część widoku zakładki Wyjścia (nagłówek, podpowiedzi) bez przeglądarki: etykieta buildu = klucz. */
let viewLoaded = false;
function viewPart() {
  if (viewLoaded) return;
  viewLoaded = true;
  Object.assign(CL, {
    Views: {},
    ViewsHelpers: { M: (k) => ({ label: k }), esc: (s) => String(s) },
    Charts: { SERIES: [] },
    S: {},
    App: {},
  });
  load(['app/outputs.js']);
}

test('headline: one float difference next to an output without a pair is not "bit for bit"; verbs agree', () => {
  viewPart();
  const b = (key, outs) => ({ key, variant: key[0], outputs: outs, files: [] });
  const ref = b('A|x', [out('a', 'f32', [1]), out('b', 'i32', [3])]);
  const cur = b('A|y', [out('a', 'f32', [Math.fround(1 + 2 ** -23)]), out('b', 'f32', [3])]);
  const c = O.consistency([ref, cur], 'A|x', new Map());
  assert.equal(c.cells.get('A|y').cls, 'skip', 'najgorsza klasa buildu: wyjście bez pary');
  const h = O.headline(c, 2);
  assert.doesNotMatch(h.text, /bit w bit/, 'jest różnica float w tolerancji');
  assert.match(h.text, /różnice float mieszczą się w tolerancji; części wyjść nie da się porównać/);
  const same = O.headline(O.consistency([ref, b('A|z', [out('a', 'f32', [1]), out('b', 'f32', [3])])], 'A|x'), 2);
  assert.match(same.text, /identyczne .* bit w bit; części wyjść nie da się porównać/);
  const all = O.headline(O.consistency([ref, b('A|z', ref.outputs)], 'A|x'), 2);
  assert.equal(all.text, 'Wyjścia identyczne we wszystkich 2 buildach, bit w bit');
  // „1 z 3 buildów daje”, „2 z 3 buildów dają”, „5 z 6 buildów daje”
  const bad = (n, tot) => {
    const list = [
      ref,
      ...Array.from({ length: tot - 1 }, (_, i) =>
        b('A|' + i, [out('a', 'f32', [1]), out('b', 'i32', [i < n ? 4 : 3])]),
      ),
    ];
    return O.headline(O.consistency(list, 'A|x'), tot).text;
  };
  assert.match(bad(1, 3), /^1 z 3 buildów daje inne/);
  assert.match(bad(2, 3), /^2 z 3 buildów dają inne/);
  assert.match(bad(5, 6), /^5 z 6 buildów daje inne/);
  // wszystkie buildy zgodne między sobą, ale inne niż oczekiwana wartość albo funkcja referencyjna w C: to błąd,
  // nie „identyczne”
  const sp = new Map([
    ['f → y', { tol: { kind: 'exact' }, type: 'i32', expect: [5], label: 'y', func: 'f', ref: 'f_ref' }],
  ]);
  const agree = (o) => [b('A|x', o), b('A|y', o)];
  const ex = O.headline(O.consistency(agree([out('f → y', 'i32', [4])]), 'A|x', sp), 2);
  assert.equal(ex.level, 2);
  assert.equal(ex.text, 'f → y: wynik różni się od oczekiwanej wartości');
  const rc = O.headline(
    O.consistency(agree([out('f → y', 'i32', [5]), out('f → y [ref C]', 'i32', [6])]), 'A|x', sp),
    2,
  );
  assert.equal(rc.level, 2);
  assert.equal(rc.text, 'f → y: wynik różni się od funkcji referencyjnej f_ref');
});

test('preview scale: the largest finite |value| of 250 000 elements (no Math.max(...array) stack overflow)', () => {
  viewPart();
  // podgląd 2 × 100 000 elementów: bez Math.max(...tablica), które przepełnia stos
  const big = new Array(250000).fill(1);
  big[123456] = -7;
  assert.equal(O.maxAbsOf(big), 7);
  assert.equal(O.maxAbsOf([NaN, -Infinity, -2]), 2);
});

test('cell tooltip above the threshold: "float poza tolerancją", the worst element and the error in the measure of the threshold', () => {
  viewPart();
  // docs/user-guide.md: „Werdykt, podpowiedź komórki i kolumna »błąd« w podglądzie liczą błąd w tej samej mierze co próg”
  const ref = out('y', 'f32', [100, 2, 50].map(Math.fround));
  const cur = out('y', 'f32', [100, 2.5, 50].map(Math.fround));
  const tol = { kind: 'rel', value: 1e-3 };
  const x = Object.assign(O.classify({ o: cur, r: ref }, tol), { kind: 'out' });
  assert.equal(x.cls, 'float');
  const tip = O.cellTip(x, { tol });
  assert.match(tip, /^float poza tolerancją/);
  assert.doesNotMatch(tip, /w tolerancji/);
  assert.match(tip, /kryterium: \|Δ\| ≤ 0,001 × max\|ref\|/);
  assert.match(tip, /1 z 3 elementów różnych/);
  // |2,5 − 2| / max|ref| = 0,5 / 100 = 0,005
  assert.match(tip, /najgorszy element 1: \|Δ\| \/ max\|ref\| = 0,005 \(próg 0,001\)/);
  // w tolerancji: ta sama różnica przy progu 1e-2
  const ok = Object.assign(O.classify({ o: cur, r: ref }, { kind: 'rel', value: 1e-2 }), { kind: 'out' });
  assert.equal(ok.cls, 'round');
  assert.match(O.cellTip(ok, { tol: { kind: 'rel', value: 1e-2 } }), /^różnica w tolerancji/);
  // ULP: błąd w krokach float, nie w |Δ|: 0,5 / 2^-22 (krok float32 w [2, 4)) = 2^21 ≈ 2,1e6
  const u = Object.assign(O.classify({ o: cur, r: ref }, { kind: 'ulp', value: 4 }), { kind: 'out' });
  assert.equal(u.err, 2 ** 21);
  assert.equal(O.errText(u), 'element 1: ULP = 2.1e+6 (próg 4)');
});
