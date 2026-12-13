'use strict';
// Zakładka Dokładność bez przeglądarki: stany bez helpera i bez kompilatora C, tabele danych, wyniki (remisy, identyczne
// rozkłady, przepełnienie, nieaktualne wyniki, skala histogramów) i zapis ustawień w projekcie.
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
  'app/accuracy.js',
  'app/examples.js',
  'app/runner.js',
  'app/charts.js',
  'app/main.js',
]);
const { S, App: A, Runner: R, Acc: AC } = CL;
A.render = () => {};
A.persist = () => {};
CL.Views = CL.Views || {};
// edytor potrzebuje przeglądarki: tu wystarczy pole value
CL.Editor = class {
  constructor() {
    this.value = '';
  }
};
load(['app/views5.js']);
const V = CL.Views;
const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const draw = () => {
  const el = fakeEl();
  V.dokladnosc(el);
  return el.innerHTML;
};

test('tab is registered: nav group, hint, icon', () => {
  assert.ok(A.TABS.some((t) => t[0] === 'dokladnosc' && t[1] === 'Dokładność'));
  assert.ok(CL.Shell.GROUPS[0].tabs.includes('dokladnosc'));
  assert.ok(CL.Shell.HINT.dokladnosc);
  assert.match(CL.Shell.icon('dokladnosc'), /<path/);
});

test('without the helper or a host C compiler the tab says what to install', () => {
  A.loadExample('q15');
  R.helper.online = false;
  let h = strip(draw());
  assert.match(h, /potrzebuje lokalnej aplikacji CortexLab/);
  assert.match(h, /Policz rozrzut błędów/);
  R.helper.online = true;
  R.helper.status = { host_cc: null, cpus: 8, toolchains: [] };
  h = strip(draw());
  assert.match(h, /Brak kompilatora C dla tego komputera/);
  R.helper.status.host_cc = '/usr/bin/gcc';
  h = draw();
  assert.doesNotMatch(strip(h), /Brak kompilatora|potrzebuje lokalnej/);
  // dane: dwa losowe bufory i długość; wynik z formatem; bez wzorca uruchomienie jest zablokowane z powodem
  assert.match(h, /data-aq="a"/);
  assert.match(h, /data-aq="b"/);
  assert.match(strip(h), /długość, stała 256/);
  assert.match(h, /data-oq="@ret"/);
  assert.match(strip(h), /Wstaw albo napisz wzorzec w kroku 1/);
  assert.match(h, /<button[^>]*id="accRun"[^>]*\sdisabled/);
  assert.doesNotMatch(h, /Q-1\.16/, 'signed formats end at Q15');
  assert.match(h, /<option value="15">Q15<\/option>/);
  // ułamkowe wejścia i całkowity wynik: podpowiedź formatu wyniku
  S.acc.args.a = { q: 15 };
  S.acc.args.b = { q: 15 };
  assert.match(strip(draw()), /Wynik jest liczbą całkowitą \(Q0\)/);
});

test('implementations: one chip per variant and configuration, first configuration of each variant by default', () => {
  A.loadExample('q15');
  const all = CL.AccView.implList();
  const on = S.configs.filter((c) => c.on).length;
  assert.equal(all.length, S.variants.length * on);
  const sel = CL.AccView.selected(all);
  assert.deepEqual(
    sel.map((i) => i.v.id),
    S.variants.map((v) => v.id),
  );
  S.acc.impls = [all[1].key];
  assert.deepEqual(
    CL.AccView.selected(all).map((i) => i.key),
    [all[1].key],
  );
  S.acc.impls = ['nie|ma'];
  assert.equal(CL.AccView.selected(all).length, S.variants.length, 'stale keys fall back to the default');
});

test('settings are saved with the project and reset by another example', () => {
  A.loadExample('q15');
  S.acc.ref.code = '/* wzorzec */';
  S.acc.args.a = { q: 15 };
  S.accRes = { fake: true };
  const snap = JSON.parse(JSON.stringify(A.snapshot()));
  assert.equal(snap.acc.ref.code, '/* wzorzec */');
  A.loadExample('dot');
  assert.equal(S.acc.ref.code, '');
  assert.equal(S.accRes, null);
  assert.ok(A.applyState(snap));
  assert.equal(S.acc.ref.code, '/* wzorzec */');
  assert.deepEqual(S.acc.args.a, { q: 15 });
  assert.equal(S.accRes, null, 'results are not stored in the project');
  // stary projekt bez ustawień dokładności
  delete snap.acc;
  assert.ok(A.applyState(snap));
  assert.equal(S.acc.ref.code, '');
});

/** Wyniki jak z przebiegu: statystyki zbudowane z listy błędów (w wartościach). */
function stats(errs, i0 = 0) {
  const n = errs.length;
  const mean = errs.reduce((a, b) => a + b, 0) / n;
  const m2 = errs.reduce((a, b) => a + (b - mean) ** 2, 0);
  const mn = Math.min(...errs),
    mx = Math.max(...errs);
  const worstMin = Math.abs(mn) >= Math.abs(mx);
  return {
    n,
    bad: 0,
    mean,
    std: Math.sqrt(m2 / (n - 1)),
    rms: Math.sqrt(errs.reduce((a, b) => a + b * b, 0) / n),
    mae: errs.reduce((a, b) => a + Math.abs(b), 0) / n,
    min: mn,
    max: mx,
    imin: i0 + errs.indexOf(mn),
    imax: i0 + errs.indexOf(mx),
    jmin: 0,
    jmax: 0,
    maxabs: Math.max(Math.abs(mn), Math.abs(mx)),
    iworst: i0 + errs.indexOf(worstMin ? mn : mx),
    jworst: 0,
    snr: 60,
    exact: errs.every((e) => e === 0),
  };
}
const hist = (lo, hi) => ({ lo, hi, bins: 60, counts: Array(60).fill(10), under: 0, over: 0 });
function fakeRes(errLists, outQ = 30) {
  A.loadExample('q15');
  S.acc.args.a = { q: 15 };
  S.acc.args.b = { q: 15 };
  S.acc.outs[AC.RET] = { q: outQ };
  const p = CL.AccView.plans()[0];
  const P = p.P;
  return {
    sig: 'inny',
    at: Date.now(),
    iters: 1000,
    seed: 1,
    refIn: 'quant',
    func: P.func,
    refFunc: 'dot_q15_wzorzec',
    info: { type: '__float128', mant: 113 },
    hostSec: 0.2,
    emu: { ms: 1500, ins: 0, threads: 4 },
    base: P,
    outs: P.outs.map((o) => ({ key: o.key, label: o.label, n: o.n })),
    impls: errLists.map((errs, k) => ({
      key: 'A|c' + k,
      label: 'A · konfiguracja ' + k,
      core: 'm4',
      P,
      layout: p.layout,
      bytes: new Uint8Array(0),
      outs: P.outs.map((o) =>
        Object.assign({}, o, { all: stats(errs), el: [stats(errs)], hist: hist(-1e-8, 1e-8), own: hist(-1e-8, 1e-8) }),
      ),
    })),
  };
}

test('results: summary table, a tie marks no winner, identical spreads are named, stale results are flagged', () => {
  const L = 2 ** -30;
  S.accRes = fakeRes([
    [0, L, -L, 2 * L],
    [0, L, -L, 2 * L],
  ]);
  let h = strip(draw());
  assert.match(h, /Rozrzut błędów f1 − f0/);
  assert.doesNotMatch(h, /najmniejszy RMS/, 'tie: no winner');
  assert.match(h, /A · konfiguracja 0 i A · konfiguracja 1 dają identyczne błędy/);
  assert.match(h, /zmieniły się po tym pomiarze/);
  assert.match(h, /1 LSB = 2⁻³⁰/);
  assert.match(h, /binary128, 113 bitów mantysy/);
  assert.match(h, /Najgorszy przypadek/);
  // różne rozrzuty: zwycięzca i automatycznie osobne histogramy (ponad 20× różnicy σ)
  S.accRes = fakeRes([
    [0, L, -L, 2 * L],
    [0, 100 * L, -100 * L, 200 * L],
  ]);
  const raw = draw();
  h = strip(raw);
  assert.match(h, /A · konfiguracja 0 najmniejszy RMS/);
  assert.doesNotMatch(h, /identyczne błędy/);
  assert.match(raw, /data-hown="0"/);
  assert.match(raw, /data-hmode="own"[^>]*aria-pressed="true"/);
  // błędy w jednostkach wartości zamiast LSB
  h = strip(draw());
  assert.match(h, /1,225 LSB/, 'RMS in LSB');
  S.acc.units = 'val';
  h = strip(draw());
  assert.doesNotMatch(h, /1,225 LSB/);
  assert.match(h, /1,14·10⁻⁹/, 'RMS in value units');
  S.acc.units = 'lsb';
});

test('results: implementation labels from the project (variant name, configuration) are shown as text', () => {
  const L = 2 ** -30;
  S.accRes = fakeRes([
    [0, L, -L, 2 * L],
    [0, 100 * L, -100 * L, 200 * L],
  ]);
  S.accRes.impls[0].label = 'A <img src=x onerror=alert(1)>';
  const raw = draw();
  assert.doesNotMatch(raw, /<img/);
  assert.match(raw, /A &lt;img src=x onerror=alert\(1\)&gt;/);
});

test('results: errors as large as the output range are reported as overflow', () => {
  // Q1.30 (int32): zakres −2 … 2; jedno zawinięcie int32 to błąd 2³² LSB = 2³² · 2⁻³⁰ = 4
  S.accRes = fakeRes([[0, 4, 0, -4]]);
  const h = strip(draw());
  assert.match(h, /Przepełnienie: błąd w A · konfiguracja 0 sięga zakresu formatu wyjścia \(Q1\.30: -2 … 2\)/);
  // duży, ale zwykły błąd zaokrągleń (1/8 zakresu) to nie przepełnienie
  S.accRes = fakeRes([[0, 0.25, -0.25, 0.125]]);
  assert.doesNotMatch(strip(draw()), /Przepełnienie:/);
  S.accRes = null;
});

test('results: an integer result without a format is named as the cause, not reported as overflow', () => {
  S.accRes = fakeRes([[0, 1.2e9, -1.2e9, 2e8]], 0); // Q0 przy danych Q15: wynik i wzorzec w innych jednostkach
  const h = strip(draw());
  assert.match(h, /Brak formatu wyniku: A · konfiguracja 0 zwraca liczbę całkowitą traktowaną jako Q0/);
  assert.match(h, /np\. Q30 dla sumy iloczynów Q15/);
  assert.doesNotMatch(h, /Przepełnienie:/);
  S.accRes = null;
});

test('results: pinning a variant to another core marks the results as stale', () => {
  S.accRes = fakeRes([[0, 2 ** -30, -(2 ** -30), 2 ** -29]]);
  S.accRes.sig = CL.AccView.sig();
  assert.doesNotMatch(strip(draw()), /zmieniły się po tym pomiarze/);
  S.variants[0].core = 'm0';
  assert.match(strip(draw()), /zmieniły się po tym pomiarze/, 'core change → stale');
  S.variants[0].core = undefined;
  assert.doesNotMatch(strip(draw()), /zmieniły się po tym pomiarze/, 'back to the same core');
  S.accRes = null;
});

test('number formatting: small errors in powers of ten, Polish decimal comma', () => {
  const fe = CL.AccView.fe;
  assert.equal(fe(0), '0');
  assert.equal(fe(1.5), '1,5');
  assert.equal(fe(-7.818e-8), '-7,82·10⁻⁸');
  assert.equal(fe(2.58e10), '2,58·10¹⁰');
  assert.equal(fe(null), '–');
});
