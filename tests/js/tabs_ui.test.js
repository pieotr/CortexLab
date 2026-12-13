'use strict';
// Zakładki Kod, Testy, Sugestie, ELF i Przegląd na danych demo (bez przeglądarki): kolory przyczyn przestojów (grupy
// rodzeństwa, stała kolejność, wykonanie var(--line2)), klawiatura (osobne przyciski „×” i „Zmień nazwę”, klikalne
// wiersze z jednym miejscem w kolejności Tab, wzorzec „roving tabindex” z WAI-ARIA APG), tabela pomiaru czasu w Testach,
// Sugestie liczone same po porównaniu, ELF z bieżącym buildem od razu i kafelek testów w Przeglądzie.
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
const { U, S, App: A, Charts: Ch, Pipeline: P } = CL;
U.toast = () => {};
A.render = () => {};
A.renderRunbar = () => {};
CL.Views = CL.Views || {};
load([
  'app/views.js',
  'app/views2.js',
  'app/views3.js',
  'app/views4.js',
  'app/outputs.js',
  'app/elfdiff.js',
  'app/elfview.js',
]);
A.setTab = (t) => (S.tab = t);
CL.Runner.helper.online = false;
// edytor potrzebuje przeglądarki: zastępnik z tym samym interfejsem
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
async function run(id, prep) {
  A.loadExample(id);
  if (prep) prep();
  await A.runAll({ demo: true });
  assert.ok(S.results, `wyniki ${id}`);
}

test('stall colours: every timing reason has a group, groups have distinct colours, fixed order', () => {
  const groups = P.STALL_GROUPS;
  assert.ok(groups.length <= 8, 'at most 8 colour slots (s1…s8)');
  assert.equal(new Set(groups.map((g) => g.color)).size, groups.length, 'one colour per group');
  for (const g of groups) assert.match(g.color, /^var\(--s[1-8]\)$/, g.id);
  for (const k of Object.keys(CL.Timing.REASON)) {
    const g = groups.find((x) => x.keys.includes(k));
    assert.ok(g, `reason ${k} without a group`);
    assert.equal(P.REASON_COL[k], g.color, `${k}: the colour of its group`);
    assert.ok(P.REASON_PL[k], `reason ${k} without a Polish label`);
  }
  assert.equal(P.EXEC_COL, 'var(--line2)');
  // siblings fold into one segment; the order is fixed, not by size
  const gs = P.stallGroups({ mispredict: 5, branch: 40, load: 1, fetch: 2, dfetch: 3, alu: 7, agu: 8, irq: 0 });
  assert.deepEqual(
    gs.map((g) => g.id),
    ['load', 'alu', 'branch', 'fetch'],
  );
  assert.deepEqual(
    gs.map((g) => g.cyc),
    [1, 15, 45, 5],
  );
  assert.deepEqual(gs[2].parts, [
    ['mispredict', 5],
    ['branch', 40],
  ]);
  // unknown reason: its own last segment, not a reused colour
  const un = P.stallGroups({ load: 1, nowy: 2 });
  assert.equal(un[un.length - 1].id, 'other');
});

test('stall bars: Porównanie, Przegląd and Analiza draw exec in var(--line2) and one colour per segment', async () => {
  await run('dot');
  const drawn = [];
  const bars = Ch.bars;
  Ch.bars = (el, rows, o) => {
    drawn.push(rows);
    return bars(el, rows, o);
  };
  try {
    draw('porownanie');
  } finally {
    Ch.bars = bars;
  }
  const stall = drawn.find((rows) => rows.length && rows[0].segs[0].color === P.EXEC_COL && rows[0].val.includes('%'));
  assert.ok(stall, 'stall chart drawn with exec in var(--line2)');
  for (const r of stall) {
    const cols = r.segs.map((s) => s.color);
    assert.equal(new Set(cols).size, cols.length, `${r.label}: a colour repeats (${cols.join(', ')})`);
  }
  for (const tab of ['przeglad', 'analiza']) {
    const html = draw(tab);
    const bar = html.match(/<div class="stackbar[^"]*" role="img" aria-label="Podział cykli">(.*?)<\/div>/s);
    assert.ok(bar, `${tab}: stack of cycles`);
    const cols = [...bar[1].matchAll(/background:([^"]+)"/g)].map((m) => m[1]);
    assert.equal(cols[0], 'var(--line2)', `${tab}: exec first`);
    assert.equal(new Set(cols).size, cols.length, `${tab}: ${cols.join(', ')}`);
  }
});

test('Kod: delete and rename are separate buttons with labels, no button inside a button, one project name', async () => {
  await run('dot');
  const html = draw('kod');
  // no <button> inside another <button>
  let depth = 0;
  for (const m of html.matchAll(/<(\/?)button\b/g)) {
    depth += m[1] ? -1 : 1;
    assert.ok(depth <= 1, 'nested button');
  }
  assert.equal(depth, 0);
  assert.doesNotMatch(html, /<span class="x"/, 'no × as a span');
  // przyciski po atrybutach, nie po ich kolejności w znacznikach
  const buttons = [...html.matchAll(/<button\b([^>]*)>/g)].map((m) =>
    Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])),
  );
  const label = (attr, v) => (buttons.find((b) => b[attr] === v) || {})['aria-label'];
  assert.equal(label('data-del', '1'), 'Usuń wariant B');
  assert.equal(label('data-renb', '0'), 'Zmień nazwę wariantu A');
  assert.match(html, /data-ren="0"/, 'double click on the name still works');
  assert.match(label('data-cdel', '0') || '', /^Usuń konfigurację \S/);
  assert.doesNotMatch(html, /role="tablist"[^>]*>\s*<span/, 'no tablist with non-tab children');
  // the visible heading does not repeat the project name; the example picker starts with an action
  assert.match(html, /<h1 class="vh">Kod projektu /);
  assert.match(html, /<select id="exSel"><option value="" selected>Otwórz przykład…<\/option>/);
  assert.match(html, /\(otwarty\)<\/option>/);
});

test('Testy: one measurement per build is a sentence, repeats get the table', async () => {
  await run('dot');
  let html = draw('testy');
  assert.doesNotMatch(html, /Pomiar czasu w każdym buildzie/);
  assert.match(html, /<h2>Pomiar czasu<\/h2>/);
  assert.match(html, /<details class="howto"><summary>Jak to czytać<\/summary>/);
  for (const k of S.results.order) {
    const b = S.results.builds.get(k).run.benches[0];
    Object.assign(b, {
      kind: 'repeat',
      cold: b.cycles + 50,
      min: b.cycles,
      avg: b.cycles + 5,
      max: b.cycles + 50,
      reps: 3,
    });
  }
  html = draw('testy');
  assert.match(html, /Pomiar czasu w każdym buildzie/);
  assert.match(html, /pierwszy \(zimny\)/);
});

test('Sugestie run by themselves when there are results, and again after a new comparison', async () => {
  await run('dot');
  S.suggestions = null;
  S.sgProf = undefined;
  const html = draw('sugestie');
  assert.ok(Array.isArray(S.suggestions), 'analysed without a click');
  assert.ok(S.suggestions.length > 0);
  assert.match(html, /Analizuj ponownie/);
  assert.match(html, /Porady i liczby cykli dla rdzenia/);
  const first = S.suggestions;
  draw('sugestie');
  assert.equal(S.suggestions, first, 'the same results: no new analysis on redraw');
  await A.runAll({ demo: true });
  draw('sugestie');
  assert.notEqual(S.suggestions, first, 'new results: analysed again');
  // „bez profilu” stays chosen
  S.sgProf = '';
  S.suggestions = null;
  const sg = draw('sugestie').match(/<select id="sgP">(.*?)<\/select>/s)[1];
  assert.match(sg, /^<option value="">bez profilu<\/option>/);
  assert.doesNotMatch(sg, / selected/, 'no build profile chosen');
});

test('ELF: the current build opens at once; opening another build from the comparison replaces it', async () => {
  await run('dot');
  S.elfs = [];
  S.sel = S.results.order[3];
  draw('elf');
  assert.equal(S.elfs.length, 1);
  assert.equal(S.elfs[0].fromKey, S.sel);
  assert.equal(S.elfs[S.ea].fromKey, S.sel);
  A.openElf(S.results.order[5]);
  assert.equal(S.elfs.length, 1, 'the preview is replaced, not kept');
  assert.equal(S.elfs[0].fromKey, S.results.order[5]);
  // removed by the user: it does not come back for the same results
  S.elfs = [];
  draw('elf');
  assert.equal(S.elfs.length, 0);
  // a new comparison: the preview again; „różnice” in Porównanie opens the pair without the preview as a third file
  S.tab = 'przeglad'; // runAll draws the current tab: not the ELF tab here
  await A.runAll({ demo: true });
  S.sel = S.results.order[2];
  draw('elf');
  assert.equal(S.elfs.length, 1);
  globalThis.window = { scrollTo() {}, scrollY: 0 }; // openElfDiff scrolls to the comparison
  try {
    A.openElfDiff(S.results.order[0], S.results.order[1]);
  } finally {
    delete globalThis.window;
  }
  assert.deepEqual(
    S.elfs.map((e) => e.fromKey),
    [S.results.order[0], S.results.order[1]],
  );
  assert.ok(S.elfs.every((e) => !e.auto));
  S.elfDiff.on = false;
  // the preview of one example does not stay when another example is compared: the tab shows the new build
  S.elfs = [];
  S.tab = 'przeglad';
  await run('q15');
  const elfHtml = draw('elf');
  assert.match(elfHtml, /data-rm="0"/, 'the file table is drawn');
  assert.doesNotMatch(elfHtml, /data-runelf/, 'a build of the comparison is not offered „do porównania” again');
  assert.equal(S.elfs.length, 1);
  await run('dot');
  draw('elf');
  assert.equal(S.elfs.length, 1, 'the old preview is replaced, not kept next to the new one');
  assert.ok(S.results.order.includes(S.elfs[0].fromKey));
  assert.equal(S.elfs[0].stamp, S.results.stamp);
  assert.ok(S.elfs[0].auto);
});

test('keyboard: one tab stop per group of clickable rows (the selected one), the rest reachable with arrows', () => {
  const mk = (tag, attrs, sel) => {
    const a = new Map(Object.entries(attrs));
    return {
      tagName: tag,
      parentNode: null,
      classList: { contains: (c) => c === 'sel' && !!sel },
      hasAttribute: (k) => a.has(k),
      getAttribute: (k) => (a.has(k) ? a.get(k) : null),
      setAttribute: (k, v) => a.set(k, String(v)),
    };
  };
  const tbody = {},
    svg = {};
  const rows = [0, 1, 2].map((i) => Object.assign(mk('TR', { 'data-k': 'A|O' + i }, i === 1), { parentNode: tbody }));
  const pts = [0, 1].map((i) =>
    Object.assign(mk('g', { 'data-key': 'k' + i, 'data-tip': '<b>A · M4 -O' + i + '</b><br>1496 cykli' }), {
      parentNode: svg,
    }),
  );
  const root = { querySelectorAll: () => rows.concat(pts) };
  VH.kbPrep(root);
  assert.deepEqual(
    rows.map((r) => r.getAttribute('tabindex')),
    ['-1', '0', '-1'],
  );
  assert.deepEqual(
    pts.map((r) => r.getAttribute('tabindex')),
    ['0', '-1'],
  );
  assert.equal(pts[0].getAttribute('role'), 'button');
  assert.equal(pts[0].getAttribute('aria-label'), 'A · M4 -O0 1496 cykli');
  // prepared groups are left alone (a roving position survives a redraw of other parts)
  rows[1].setAttribute('tabindex', '-1');
  rows[2].setAttribute('tabindex', '0');
  VH.kbPrep(root);
  assert.equal(rows[2].getAttribute('tabindex'), '0');
  assert.match(VH.KB_ROWS, /tr\[data-k\]/);
  assert.match(VH.KB_ROWS, /\.pt\[data-key\]/);
});

test('Przegląd: the tests tile says in how many builds the tests ran when some builds failed', async () => {
  await run('dot');
  const ks = S.results.order.filter((k) => k.startsWith('B|'));
  for (const k of ks) Object.assign(S.results.builds.get(k), { ok: false, run: null, error: 'Błąd kompilacji' });
  S.results.stamp++;
  const n = S.results.order.length;
  const html = draw('przeglad');
  assert.match(html, new RegExp(`wszystkie przechodzą w ${n - ks.length} z ${n} buildów`));
});
