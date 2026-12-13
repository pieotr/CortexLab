'use strict';
// Wykresy (CL.Charts): etykiety wykresu punktowego nie nachodzą na siebie ani na punkty, paski z przyciętą skalą
// i znacznikiem buildu bazowego poza nią, nazwy z programu użytkownika w pasku są escapowane.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/charts.js']);

/** Element wystarczający do narysowania pasków do innerHTML. */
const fakeEl = () => ({ innerHTML: '', classList: { add() {} } });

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

test('a base build far outside the trimmed bar scale stays on the chart edge', () => {
  const el = fakeEl();
  const rows = [1, 1.1, 1.2, 1.3, 40].map((v, i) => ({
    label: 'b' + i,
    segs: [{ v }],
    val: '',
    key: 'k' + i,
    mark: 40,
  }));
  CL.Charts.bars(el, rows);
  assert.doesNotMatch(el.innerHTML, /left:\d{4,}/, 'no marker thousands of percent to the right');
  assert.match(el.innerHTML, /mk out/);
  // mediana 1,2: skala przycięta do 2,2 × 1,2 = 2,64, pasek 40 ma znacznik „poza skalą”, pasek 1 ma 1 / 2,64 szerokości
  assert.equal((el.innerHTML.match(/class="ov"/g) || []).length, 1);
  assert.match(el.innerHTML, /<i style="width:37\.879%;/);
});

test('bars: labels, tips and keys from the user code are escaped', () => {
  const el = fakeEl();
  CL.Charts.bars(el, [
    { label: '<img src=x onerror=alert(1)>', sub: 'a"b', segs: [{ v: 1, tip: '<b>x</b>' }], val: '', key: 'A|"x' },
  ]);
  assert.doesNotMatch(el.innerHTML, /<img/);
  assert.match(el.innerHTML, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(el.innerHTML, /<small>a&quot;b<\/small>/);
  assert.match(el.innerHTML, /data-key="A\|&quot;x"/);
  assert.match(el.innerHTML, /data-tip="&lt;b&gt;x&lt;\/b&gt;"/);
});
