'use strict';
// Odporność przebiegu: uszkodzony plik ELF jednego buildu nie przerywa całości, a model rdzenia zmieniony w trakcie
// kompilacji daje wyniki z jednego modelu i przeliczenie nowym po jej końcu.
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
const statusEl = fakeEl(); // #status w nagłówku: stan helpera
def('document', {
  querySelectorAll: () => [],
  querySelector: (sel) => (sel === '#status' ? statusEl : fakeEl()),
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
  'app/pipeline.js',
  'app/elfan.js',
  'app/suggest.js',
  'app/insights.js',
  'app/main.js',
  'demo_data.js',
]);
const { U, S, App: A, Runner: R } = CL;
const toasts = [];
U.toast = (msg, kind) => toasts.push({ msg, kind });
A.render = () => {};
CL.Views = CL.Views || {};
load([
  'app/views.js',
  'app/views2.js',
  'app/optimizer.js',
  'app/views3.js',
  'app/views4.js',
  'app/outputs.js',
  'app/elfdiff.js',
  'app/elfview.js',
  'app/views5.js',
]);
CL.Editor = class {
  constructor() {
    this.value = '';
  }
  setNotes() {}
  setMarks() {}
  goto() {}
};
CL.Views.kod = () => {}; // edytor potrzebuje przeglądarki; runAll rysuje bieżącą zakładkę
A.setTab = () => {};
R.helper.online = false;
CL.highlightC = CL.highlightC || ((src) => U.esc(src)); // editor.js potrzebuje przeglądarki
const V = CL.Views;

const draw = (tab) => {
  const el = fakeEl();
  V[tab](el);
  return el.innerHTML;
};
async function demoWith(mutate) {
  const real = R.demoBuilds;
  R.demoBuilds = async (...a) => {
    const res = await real(...a);
    mutate(res);
    return res;
  };
  try {
    toasts.length = 0;
    await A.runAll({ demo: true });
  } finally {
    R.demoBuilds = real;
  }
}

test('a build whose ELF file cannot be read fails alone; the other builds keep their results', async () => {
  A.loadExample('dot');
  S.results = null;
  let bad = '';
  await demoWith((res) => {
    const b = res.builds.find((x) => x.ok && x.bytes);
    bad = b.variant + '|' + b.config;
    b.bytes = b.bytes.slice(0, 40); // obcięty plik: nagłówek ELF bez tablicy sekcji
  });
  assert.equal(S.runError, null, 'the run itself did not fail');
  assert.ok(S.results, 'results of the readable builds are shown');
  const e = S.results.builds.get(bad);
  assert.ok(e.error, 'the broken build has an error');
  assert.match(e.error, /ELF/);
  assert.equal(e.run, undefined);
  const others = S.results.order.filter((k) => k !== bad).map((k) => S.results.builds.get(k));
  assert.ok(others.length > 0);
  for (const o of others) assert.ok(o.run && !o.error, 'other builds ran');
  assert.ok(!toasts.some((t) => /^Błąd:/.test(t.msg)), 'no whole-run error toast');
  // the summary names the problem: an unreadable file, not a program that stopped in the emulator
  const n = S.results.order.length;
  assert.equal(toasts.at(-1).msg, `Gotowe: ${n - 1} z ${n} buildów. 1 z nieczytelnym plikiem ELF.`);
  // every results tab draws with the broken build selected and with a readable one selected
  const tabs = [
    'przeglad',
    'porownanie',
    'analiza',
    'wyjscia',
    'elf',
    'potok',
    'sugestie',
    'optymalizator',
    'dokladnosc',
  ];
  for (const sel of [bad, S.results.order.find((k) => k !== bad)]) {
    S.sel = sel;
    S.pipe.key = sel;
    for (const t of tabs) assert.doesNotThrow(() => draw(t), `${t} with ${sel} selected`);
  }
  // re-emulation (e.g. another core model) keeps the broken build as an error and does not throw
  assert.equal(await A.reanalyze(), true);
  assert.match(S.results.builds.get(bad).error, /ELF/);
});

test('every build unreadable: one message with the reason, not „program przerwał pracę w emulatorze”', async () => {
  A.loadExample('dot');
  S.results = null;
  await demoWith((res) => {
    for (const b of res.builds) if (b.bytes) b.bytes = b.bytes.slice(0, 40);
  });
  const n = S.results.order.length;
  assert.equal(
    toasts.at(-1).msg,
    `Żaden z ${n} buildów nie dał wyniku: Uszkodzony plik ELF: nagłówek jest ucięty (plik ma 40 B). Skompiluj jeszcze raz.`,
  );
});

const cyclesOf = () =>
  new Map(S.results.order.map((k) => [k, (S.results.builds.get(k).run || { cycles: null }).cycles]));

test('a core model applied during a run: no mixed results, re-emulated with the new model after the run', async () => {
  A.loadExample('dot');
  S.results = null;
  const m = A.coreFor('m4');
  const ld0 = m.ldCycles;
  try {
    // reference cycles of every build with the old and with the new model
    await A.runAll({ demo: true });
    const before = cyclesOf();
    m.ldCycles = ld0 + 3;
    assert.equal(await A.reanalyze(), true);
    const after = cyclesOf();
    assert.ok(
      [...after].some(([k, c]) => c !== before.get(k)),
      'the changed parameter changes the cycles',
    );
    m.ldCycles = ld0;
    // the user clicks „Zastosuj” in Ustawienia while the builds are being emulated
    A.loadExample('dot');
    S.results = null;
    toasts.length = 0;
    const realA = R.analyzeAsync;
    let n = 0;
    R.analyzeAsync = async (...a) => {
      const r = await realA(...a);
      if (++n === 1) {
        m.ldCycles = ld0 + 3;
        await A.reanalyze();
      }
      return r;
    };
    try {
      await A.runAll({ demo: true });
    } finally {
      R.analyzeAsync = realA;
    }
    for (let i = 0; i < 400 && !toasts.some((t) => /Przeliczono/.test(t.msg)); i++) await U.sleep(5);
    assert.ok(
      toasts.some((t) => /Przeliczono/.test(t.msg)),
      'the results were re-emulated after the run',
    );
    assert.deepEqual(cyclesOf(), after, 'every build has the cycles of the new model');
  } finally {
    m.ldCycles = ld0;
  }
});

test('the progress bar keeps the number of builds while the helper has not counted them yet (no „0/0”)', async () => {
  A.loadExample('dot');
  S.results = null;
  const realB = R.buildFragment;
  const seen = [];
  R.helper.online = true;
  R.buildFragment = async (vs, cfgs, tc, onProgress) => {
    const res = await R.demoBuilds(S.exId, CL.DEMO.examples[S.exId].hash, cfgs);
    const n = res.builds.length;
    // the helper's job before it has listed the builds, then during and after the builds
    for (const j of [
      { done: 0, total: 0, log: [] },
      { done: 2, total: n, log: [] },
      { done: n, total: n, log: [] },
    ]) {
      onProgress(j);
      seen.push({ done: S.progress.done, total: S.progress.total });
    }
    return res;
  };
  try {
    await A.runAll();
  } finally {
    R.buildFragment = realB;
    R.helper.online = false;
  }
  const n = seen[2].total;
  assert.ok(n > 0);
  assert.deepEqual(seen, [
    { done: 0, total: n },
    { done: 2, total: n },
    { done: n, total: n },
  ]);
  assert.equal(S.runError, null);
});

test('the helper stops answering during a run: the header no longer shows it as working', async () => {
  A.loadExample('dot');
  S.results = null;
  const realB = R.buildFragment,
    realP = R.probe;
  R.helper.online = true;
  R.helper.status = { ok: true, toolchains: [{ id: 'gcc', kind: 'gcc', version: '14.3.1', source: 'x' }] };
  A.renderStatus();
  assert.match(statusEl.innerHTML, /dot ok/);
  R.buildFragment = async () => {
    const e = new Error(R.NET_ERROR);
    e.net = true;
    throw e;
  };
  // the helper window was closed: /api/status does not answer either
  R.probe = async () => {
    R.helper.online = false;
    R.helper.status = null;
    return R.helper;
  };
  try {
    toasts.length = 0;
    await A.runAll();
    for (let i = 0; i < 100 && !/tryb offline/.test(statusEl.innerHTML); i++) await U.sleep(5);
  } finally {
    R.buildFragment = realB;
    R.probe = realP;
    R.helper.online = false;
    R.helper.status = null;
  }
  assert.ok(toasts.some((t) => t.kind === 'err' && t.msg.includes(R.NET_ERROR)));
  assert.match(statusEl.innerHTML, /tryb offline/);
});

test('a program that ends with exit(n ≠ 0), abort() or a failed assert is reported, its measurements stay', async () => {
  A.loadExample('dot');
  S.results = null;
  const realRun = CL.Machine.run;
  let first = true;
  CL.Machine.run = (...a) => {
    const run = realRun(...a);
    // C: exit status ≠ 0 is a failure (C11 7.22.4.4); newlib's abort() ends with _exit(1)
    if (first) Object.assign(run.halted, { kind: 'exit', code: 3 });
    first = false;
    return run;
  };
  try {
    toasts.length = 0;
    await A.runAll({ demo: true });
  } finally {
    CL.Machine.run = realRun;
  }
  const k = S.results.order[0];
  const b = S.results.builds.get(k);
  assert.ok(!b.error, 'the run stays usable');
  assert.ok(b.run.benches.length > 0);
  assert.match(b.warn, /kodem 3/);
  const last = toasts[toasts.length - 1];
  assert.equal(last.kind, 'warn');
  assert.match(last.msg, /kodem 3/);
  assert.equal(
    S.results.order.filter((x) => S.results.builds.get(x).warn).length,
    1,
    'only the build that ended with 3',
  );
});
