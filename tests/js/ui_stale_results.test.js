'use strict';
// Wyniki nieaktualne po zmianie kodu: Przegląd, Porównanie, Analiza, Potok i Testy mówią, że kod (albo testy) zmienił
// się po kompilacji i że wyniki dotyczą poprzedniej wersji; zmiana nazwy wariantu tego nie robi. Zapis odłożony
// o 400 ms (save) wykonuje się od razu, gdy karta jest zamykana albo przeładowywana (pagehide), więc ostatnie znaki
// wpisane w edytorze nie giną.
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
    insertBefore() {},
    remove() {},
    focus() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
    clientWidth: 0,
    clientHeight: 0,
    nextElementSibling: null,
    get parentElement() {
      return fakeEl();
    },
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
  'app/suggest.js',
  'app/insights.js',
  'app/main.js',
  'demo_data.js',
]);
const { U, S, App: A } = CL;
U.toast = () => {};
A.render = () => {};
A.renderRunbar = () => {};
CL.Views = CL.Views || {};
// okno przeglądarki z obsługą zdarzeń (pagehide, visibilitychange); moduły dopisują się do tego samego CL
const winListeners = {};
global.window = { CL, addEventListener: (t, f) => (winListeners[t] = winListeners[t] || []).push(f) };
load(['app/views.js', 'app/views2.js', 'app/views3.js', 'app/views4.js', 'app/outputs.js']);
A.setTab = (t) => (S.tab = t);
CL.Runner.helper.online = false;
CL.Editor = class {
  constructor() {
    this.value = '';
  }
  setNotes() {}
  setMarks() {}
  goto() {}
};
CL.highlightC = CL.highlightC || ((src) => U.esc(src));
const V = CL.Views,
  VH = CL.ViewsHelpers;
const draw = (tab) => {
  const el = fakeEl();
  V[tab](el);
  return el.innerHTML;
};
const TABS = ['przeglad', 'porownanie', 'analiza', 'potok', 'testy'];
const STALE = /class="callout warn stale"/;

test('results after a code edit say they belong to the previous code, and stop saying it after a new run', async () => {
  A.loadExample('dot');
  await A.runAll({ demo: true });
  assert.ok(S.results);
  for (const t of TABS) assert.doesNotMatch(draw(t), STALE, `${t}: fresh results`);
  const code0 = S.variants[0].files[0].code;
  S.variants[0].files[0].code = code0.replace('acc +=', 'acc -=');
  for (const t of TABS) {
    const html = draw(t);
    assert.match(html, STALE, `${t}: edited code`);
    assert.match(html, /Kod zmienił się po tej kompilacji/);
    assert.match(html, /<button class="lnk" data-runall>Kompiluj i porównaj<\/button>/);
  }
  // cofnięcie zmiany: kod znów jak przy kompilacji
  S.variants[0].files[0].code = code0;
  for (const t of TABS) assert.doesNotMatch(draw(t), STALE, `${t}: code back as compiled`);
  // nazwa wariantu nie zmienia wyników
  S.variants[1].name = 'Inna nazwa';
  assert.doesNotMatch(draw('przeglad'), STALE);
  // testy
  S.tests = S.tests + '\nTEST(nowy) { EXPECT(1); }\n';
  assert.match(draw('testy'), /Testy zmieniły się po tej kompilacji/);
  // nowy plik w wariancie
  S.variants[0].files.push({ name: 'x.c', code: 'int x;' });
  assert.match(draw('porownanie'), /Kod i testy zmieniły się po tej kompilacji/);
});

test('a delayed save runs at once when the page is hidden or closed (pagehide)', () => {
  let n = 0;
  const persist = A.persist;
  A.persist = () => n++;
  try {
    VH.save();
    assert.equal(n, 0, 'save waits 400 ms');
    for (const f of winListeners.pagehide || []) f();
    assert.equal(n, 1, 'pagehide writes the pending change at once');
    for (const f of winListeners.pagehide || []) f();
    assert.equal(n, 1, 'nothing pending: no second write');
  } finally {
    A.persist = persist;
  }
});
