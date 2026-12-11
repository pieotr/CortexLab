'use strict';
// Przeciążenie przerwaniami w interfejsie: przebieg demo przykładu „irq” (12 buildów) kończy się powiadomieniem
// ostrzegawczym o przeciążeniu dwóch buildów M0 wariantu A, a nie błędem; opis przyczyny podaje czas procedury
// i okres źródła w cyklach. Etykiety wykresu punktowego (CL.Charts.placeLabels) nie nachodzą na siebie.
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
def('localStorage', memStorage());
def('sessionStorage', memStorage());
def('BroadcastChannel', undefined);
// renderRunbar i podobne szukają elementów strony: w testach strony nie ma
def('document', { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null });

load([
  'app/util.js',
  'app/cparse.js',
  'app/harness.js',
  'app/examples.js',
  'app/runner.js',
  'app/charts.js',
  'app/main.js',
  'demo_data.js',
]);
const { U, S, App: A, Runner: R } = CL;
A.render = () => {};
CL.Views = { kod: () => {} }; // widoki (views*.js) nie są ładowane: rysują stronę
const toasts = [];
U.toast = (msg, kind) => toasts.push({ msg, kind });

test('demo irq: overloaded builds are an experiment result (warning), not a build error', async () => {
  A.loadExample('irq');
  R.helper.online = false;
  toasts.length = 0;
  await A.runAll({ demo: true });
  const r = S.results;
  assert.ok(r && r.order.length === 12, `12 buildów, jest ${r && r.order.length}`);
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
    assert.match(A.irqOverloadText(b), /^TIM2_IRQHandler trwa \d+ cykl(i|e)?, a przerwanie przychodzi co 240 cykli \(/);
    assert.match(A.buildLabel(k), /^A · M0 /);
  }
  // build bez przeciążenia: brak opisu
  const ok = r.builds.get('B|m0_O2');
  assert.equal(A.irqOverload(ok), null);
  assert.equal(A.irqOverloadText(ok), '');
});

test('run summary: a real build failure is still an error toast, also with an overload next to it', async () => {
  // ten sam wynik, jeden build udaje błąd kompilacji
  const r = S.results;
  const k = 'B|O2';
  const saved = r.builds.get(k);
  r.builds.set(k, { key: k, variant: 'B', config: 'O2', ok: false, error: 'Błąd kompilacji' });
  try {
    toasts.length = 0;
    A.runToast();
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].kind, 'err');
    assert.match(toasts[0].msg, /^Gotowe: 11 z 12 buildów\. 1 z błędem .* Przeciążenie przerwaniami w 2 buildach/);
  } finally {
    r.builds.set(k, saved);
  }
  toasts.length = 0;
  A.runToast();
  assert.equal(toasts[0].kind, 'warn');
});

test('scatter labels: no overlaps, inside the plot, not over other points; null when there is no room', () => {
  const box = { l: 64, r: 600, t: 30, b: 300 };
  // gęsta grupa punktów i kilka luźnych
  const dots = [];
  for (let i = 0; i < 6; i++) dots.push({ x: 300 + i * 4, y: 150 + (i % 2) * 3 });
  dots.push({ x: 100, y: 60 }, { x: 590, y: 290 }, { x: 450, y: 200 });
  const items = dots.map((d, i) => ({ x: d.x, y: d.y, w: 40 + (i % 3) * 20 }));
  const rects = CL.Charts.placeLabels(items, box, dots);
  assert.equal(rects.length, items.length);
  const placed = rects.filter(Boolean);
  assert.ok(placed.length >= 4, `umieszczone ${placed.length}`);
  assert.ok(
    rects.some((x) => !x),
    'w gęstej grupie nie każda etykieta ma miejsce',
  );
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  placed.forEach((a, i) => {
    assert.ok(a.x >= box.l && a.x + a.w <= box.r && a.y >= box.t && a.y + a.h <= box.b, 'w granicach wykresu');
    placed.forEach((b, j) => i !== j && assert.ok(!hit(a, b), 'etykiety nie nachodzą na siebie'));
  });
  rects.forEach((a, i) => {
    if (!a) return;
    for (const d of dots)
      if (d !== dots[i]) assert.ok(!hit(a, { x: d.x - 7, y: d.y - 7, w: 14, h: 14 }), 'etykieta nie zasłania punktu');
  });
  // kolejność = priorytet: pierwszy punkt (zaznaczony) zawsze dostaje etykietę, jeśli w ogóle jest miejsce
  assert.ok(rects[0]);
  // punkt przy prawym dolnym rogu: etykieta po lewej/u góry, nie poza wykresem
  const corner = rects[dots.findIndex((d) => d.x === 590)];
  assert.ok(corner && corner.x + corner.w <= 600 && corner.y + corner.h <= 300);

  // przypadek z cm_fft (Porównanie, 1440 px): punkt frontu tuż przy osi, 5,5 px obok niego build z tymi samymi
  // cyklami — z prawej brak miejsca (sąsiedni punkt), z lewej oś; etykieta idzie nad punkt, przesunięta w prawo
  const edge = [
    { x: 109.7, y: 105.6 },
    { x: 115.2, y: 105.6 },
    { x: 110.7, y: 149.8 },
    { x: 115.9, y: 149.8 },
  ];
  const lab = CL.Charts.placeLabels(
    [
      { x: 109.7, y: 105.6, w: 105 },
      { x: 110.7, y: 149.8, w: 105 },
    ],
    { l: 66, r: 726, t: 22, b: 356 },
    edge,
  );
  assert.ok(lab[0] && lab[1], 'oba punkty frontu mają etykiety');
  for (const r of lab) assert.ok(r.x >= 66 && r.y + r.h <= 149.8 - 7, 'nad punktem, w granicach wykresu');
  assert.ok(!hit(lab[0], lab[1]));
});

test('overload text: "cykl" agrees with the number (1 cykl, 2 cykle, 5 cykli, 22 cykle)', () => {
  const A = CL.App;
  const mk = (dur, period) => ({
    run: { irq: { overload: true, clockMHz: 170, list: [{ name: 'H', busy: 1, durAvg: dur }] } },
    irqOpts: { sources: [{ handler: 'H', period }] },
  });
  assert.match(A.irqOverloadText(mk(2, 1)), /^H trwa 2 cykle, a przerwanie przychodzi co 1 cykl \(/);
  assert.match(A.irqOverloadText(mk(5.4, 22)), /^H trwa 5 cykli, a przerwanie przychodzi co 22 cykle \(/);
  assert.match(A.irqOverloadText(mk(12, 112)), /^H trwa 12 cykli, a przerwanie przychodzi co 112 cykli \(/);
});
