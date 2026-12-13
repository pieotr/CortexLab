'use strict';
// Projects kept between launches, one project per browser tab, examples that do not wipe the user's code,
// project export/import and importing .c/.h files.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, load } = require('./helpers.js');

/** Storage z interfejsem localStorage/sessionStorage, w pamięci. */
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
const local = memStorage();
let session = memStorage();
const def = (name, get) => Object.defineProperty(globalThis, name, { configurable: true, get });
def('localStorage', () => local);
def('sessionStorage', () => session);
def('BroadcastChannel', () => undefined);

load([
  'app/util.js',
  'app/cparse.js',
  'app/harness.js',
  'app/examples.js',
  'app/runner.js',
  'app/accuracy.js',
  'app/main.js',
  'app/projects.js',
]);
const { U, S, App: A, Projects: P, Examples: EX } = CL;
U.toast = () => {};
A.render = () => {};
let answer = null;
U.choose = async () => answer;
U.dialog = async () => true;

/** Nowa karta przeglądarki: własny sessionStorage, ten sam localStorage. Zwraca id otwartego projektu. */
function newTab() {
  session = memStorage();
  const id = P.init();
  if (id) A.applyState(P.load(id));
  else {
    A.loadExample('dot');
    A.persist();
  }
  return P.current();
}
const file = (name, text) => ({ name, size: text.length, text: async () => text });

test('the old single saved state becomes the first project', () => {
  local.clear();
  A.loadExample('fir');
  S.variants[0].files[0].code += '\n/* moja zmiana */\n';
  local.setItem('cortexlab:state', JSON.stringify(A.snapshot()));
  const id = newTab();
  assert.ok(id);
  assert.equal(P.list().length, 1);
  assert.equal(P.name(), EX.byId('fir').title);
  assert.match(S.variants[0].files[0].code, /moja zmiana/);
  assert.equal(local.getItem('cortexlab:state'), null, 'old key migrated');
});

test('choosing an example does not wipe a changed project', async () => {
  local.clear();
  newTab();
  S.variants[0].files[0].code = 'float mine(float x) { return x; }\n';
  A.persist();
  const mine = P.current();
  answer = 'new';
  assert.equal(await P.replaceCode('FIR', () => A.loadExample('fir', true)), true);
  assert.notEqual(P.current(), mine, 'example opened as a new project');
  assert.equal(S.exId, 'fir');
  assert.match(JSON.parse(local.getItem('cortexlab:project:' + mine)).variants[0].files[0].code, /mine/);
  // niezmieniony przykład zastępujemy bez pytania, a projekt bierze nazwę nowego przykładu
  answer = null;
  const id = P.current();
  assert.equal(await P.replaceCode(EX.byId('q15').title, () => A.loadExample('q15', true)), true);
  assert.equal(P.current(), id);
  assert.equal(P.name(), EX.byId('q15').title);
  // anulowanie zostawia zmieniony kod
  S.tests += '\n// zmiana\n';
  assert.equal(await P.replaceCode('dot', () => A.loadExample('dot', true)), false);
  assert.match(S.tests, /zmiana/);
});

test('two tabs work on different projects without overwriting each other', () => {
  local.clear();
  const a = newTab();
  S.variants[0].files[0].code = '/* karta A */\n' + S.variants[0].files[0].code;
  A.persist();
  const tabA = session;
  const b = newTab();
  assert.equal(b, a, 'a new tab opens the last used project');
  P.create('Drugi', () => A.loadEmpty());
  const second = P.current();
  S.variants[0].files[0].code = '/* karta B */\n';
  A.persist();
  session = tabA; // powrót do karty A: jej sessionStorage pamięta projekt A
  assert.equal(P.init(), a);
  A.applyState(P.load(a));
  assert.match(S.variants[0].files[0].code, /karta A/);
  assert.match(P.load(second).variants[0].files[0].code, /karta B/);
});

test('project export and import round trip', () => {
  local.clear();
  newTab();
  S.variants[0].name = 'Eksport';
  P.rename(P.current(), 'Mój FIR: wersja 1/2');
  const f = P.exportJson();
  // nazwa pliku z nazwy projektu: litery z ogonkami zostają, spacje i znaki niedozwolone w nazwach plików → _
  assert.equal(f.name, 'Mój_FIR_wersja_1_2.cortexlab.json');
  const saved = JSON.parse(JSON.stringify(A.snapshot()));
  const before = P.list().length;
  P.importJson(f.text);
  assert.equal(P.list().length, before + 1);
  // the imported copy is the same project: code, tests, configurations, core model, interrupts
  assert.deepEqual(JSON.parse(JSON.stringify(A.snapshot())), saved);
  assert.equal(P.name(), 'Mój FIR: wersja 1/2 (2)', 'imported copy gets a unique name');
  assert.equal(P.autoNamed(), false, 'the user’s name stays the user’s name after the round trip');
  assert.throws(() => P.importJson('{"a":1}'), /projektu CortexLab/);
});

test('importing .c/.h files replaces the empty template and picks the function to measure', async () => {
  local.clear();
  newTab();
  P.create('Import', () => A.loadEmpty());
  await P.importFiles([
    file(
      'filtr.c',
      '#include "filtr.h"\nvoid filtr(const float *x, float *y, int n)\n{\n  for (int i = 0; i < n; i++) y[i] = 0.5f * x[i];\n}\n',
    ),
    file('filtr.h', 'void filtr(const float *x, float *y, int n);\n'),
    file('notatki.txt', 'nie kod'),
  ]);
  assert.deepEqual(
    S.variants[0].files.map((f) => f.name),
    ['filtr.c', 'filtr.h'],
  );
  assert.equal(S.tests, '', 'template test removed');
  assert.equal(S.bench.calls[0].func, 'filtr');
  // drugi wariant: import tylko do niego zostawia wariant A bez zmian
  S.variants.push({ id: 'B', name: 'Szybki', files: JSON.parse(JSON.stringify(S.variants[0].files)) });
  S.av = 1;
  answer = 'one';
  await P.importFiles([
    file('filtr.c', 'void filtr(const float *x, float *y, int n) { (void)x; (void)y; (void)n; }\n'),
  ]);
  assert.match(S.variants[0].files[0].code, /0\.5f/);
  assert.match(S.variants[1].files[0].code, /\(void\)x/);
});

// docs/user-guide.md, „Import plików”: folder bez Debug/, Release/ i build/; pliki o nazwach plików generowanych
// (testy.c, cl_main.c, cl_user.h, …) jako user_…, z poprawionymi #include; plik o tej samej nazwie i innym kodzie
// jest zastępowany po potwierdzeniu
test('importing a folder: build folders skipped, generated file names become user_…, a changed file needs a yes', async () => {
  local.clear();
  newTab();
  P.create('Folder', () => A.loadEmpty());
  const inDir = (rel, text) => ({ ...file(rel.split('/').pop(), text), webkitRelativePath: rel });
  await P.importFiles([
    inDir('proj/src/filtr.c', '#include "cl_user.h"\nint filtr(int x) { return 2 * x; }\n'),
    inDir('proj/src/cl_user.h', 'int filtr(int x);\n'),
    inDir('proj/src/testy.c', '#include "inc/cl_user.h"\nint t(void) { return 0; }\n'),
    inDir('proj/Debug/stary.c', 'int stary(void) { return 1; }\n'),
    inDir('proj/Release/r.c', 'int r(void) { return 1; }\n'),
    inDir('proj/build/gen.c', 'int gen(void) { return 1; }\n'),
  ]);
  const files = () => Object.fromEntries(S.variants[0].files.map((f) => [f.name, f.code]));
  assert.deepEqual(Object.keys(files()), ['filtr.c', 'user_cl_user.h', 'user_testy.c']);
  assert.match(files()['filtr.c'], /^#include "user_cl_user\.h"\n/);
  assert.match(files()['user_testy.c'], /^#include "inc\/user_cl_user\.h"\n/);
  // the same name with other code: replaced only after a yes
  const dialog = U.dialog;
  try {
    U.dialog = async () => false;
    await P.importFiles([file('filtr.c', 'int filtr(int x) { return 3 * x; }\n')]);
    assert.match(files()['filtr.c'], /2 \* x/);
    U.dialog = async () => true;
    await P.importFiles([file('filtr.c', 'int filtr(int x) { return 3 * x; }\n')]);
    assert.match(files()['filtr.c'], /3 \* x/);
  } finally {
    U.dialog = dialog;
  }
});

test('importing files: the message counts them with the right Polish plural (1 plik, 2 pliki, 5 plików, 22 pliki)', async () => {
  const toasts = [];
  const toast = U.toast;
  U.toast = (m) => toasts.push(m);
  try {
    // Polish: 1 plik; 2–4, 22–24, 32–34… pliki (but 12–14 plików); the rest plików
    const WANT = {
      1: 'plik',
      2: 'pliki',
      4: 'pliki',
      5: 'plików',
      12: 'plików',
      13: 'plików',
      21: 'plików',
      22: 'pliki',
      24: 'pliki',
      25: 'plików',
    };
    for (const [n, want] of Object.entries(WANT).map(([k, v]) => [Number(k), v])) {
      local.clear();
      newTab();
      P.create('Liczba ' + n, () => A.loadEmpty());
      toasts.length = 0;
      await P.importFiles(
        Array.from({ length: n }, (_, i) => file(`f${i}.c`, `int f${i}(int x) { return x + ${i}; }\n`)),
      );
      assert.ok(
        toasts.some((m) => m.startsWith(`Zaimportowano ${n} ${want}`)),
        `${n}: ${toasts.join(' | ')}`,
      );
    }
  } finally {
    U.toast = toast;
  }
});

test('one project model: the name follows the example only when the app chose it, loading is explicit', async () => {
  local.clear();
  newTab();
  const asked = [];
  U.choose = async (title, text) => {
    asked.push(title + ' ' + text);
    return answer;
  };
  // a list entry saved before the `auto` field, named after its example: still an automatic name
  const l = P.list();
  delete l[0].auto;
  local.setItem('cortexlab:projects', JSON.stringify(l));
  assert.equal(P.name(), EX.byId('dot').title);
  assert.equal(P.autoNamed(), true, 'old entries are recognized by their name');
  answer = null;
  assert.equal(await P.replaceCode(EX.byId('fir').title, () => A.loadExample('fir', true)), true);
  assert.equal(asked.length, 0, 'an unchanged example with an automatic name is replaced without a question');
  assert.equal(P.name(), EX.byId('fir').title, 'project name = the example shown in the header');

  // the user's own name stays: a question, then the code goes in and the name is kept
  P.rename(P.current(), 'Moje filtry');
  assert.equal(P.autoNamed(), false);
  answer = 'replace';
  assert.equal(await P.replaceCode(EX.byId('irq').title, () => A.loadExample('irq', true)), true);
  assert.equal(asked.length, 1, 'loading into a project with the user’s name is explicit');
  assert.match(asked[0], /Moje filtry/);
  assert.equal(P.name(), 'Moje filtry');
  assert.equal(S.exId, 'irq');
  // … or a new project named after the example
  answer = 'new';
  const mine = P.current();
  assert.equal(await P.replaceCode(EX.byId('q15').title, () => A.loadExample('q15', true)), true);
  assert.notEqual(P.current(), mine);
  assert.equal(P.name(), EX.byId('q15').title);
  assert.equal(P.autoNamed(), true);
  // „Zmień nazwę” w projekcie nazwanym przez aplikację: od teraz to nazwa użytkownika (docs/user-guide.md, Projekt
  // i przykład), następny przykład już jej nie zastąpi bez pytania
  P.rename(P.current(), 'Mój q15');
  assert.equal(P.autoNamed(), false);
  P.rename(P.current(), EX.byId('q15').title, true);
  assert.equal(P.autoNamed(), true);
  assert.equal(P.name(mine), 'Moje filtry');
  assert.equal(P.load(mine).exId, 'irq', 'the other project keeps its code');

  // changed code with an automatic name: asked; replacing moves the name to the new example
  S.tests += '\n// zmiana\n';
  answer = 'replace';
  assert.equal(await P.replaceCode(EX.byId('fir').title, () => A.loadExample('fir', true)), true);
  assert.equal(asked.length, 3);
  assert.equal(P.name(), EX.byId('fir').title);
  // renaming to the same title does not produce „(2)” for the project itself
  assert.equal(P.list().filter((p) => p.name === EX.byId('fir').title).length, 1);
  U.choose = async () => answer;
});

test('a hand-edited or foreign project file cannot break the app state', () => {
  local.clear();
  newTab();
  const id0 = P.current();
  // not a project at all, or variants without usable files
  assert.throws(
    () => P.importJson('{"format":"cortexlab-project","state":{"variants":[{"files":[{"name":1}]}]}}'),
    /nie zawiera/,
  );
  assert.throws(() => P.importJson('[1,2]'), /nie zawiera/);
  assert.equal(P.current(), id0, 'a rejected file does not switch the project');
  // session fields and broken entries are dropped, the rest is repaired
  const text = JSON.stringify({
    format: 'cortexlab-project',
    name: 42,
    state: {
      exId: 'dot',
      variants: [
        { id: 'A', name: 'ok', files: [{ name: 'a.c', code: 'int f(int x){return x;}' }, { name: 'b.c' }, null] },
        { id: 'B', files: 'zle' },
      ],
      tests: 7,
      running: true,
      results: { fake: 1 },
      tab: 'ustawienia',
      configs: [
        { opt: 'O2', core: 'm4', flags: '-funroll-loops' },
        { opt: 'O2', core: 'm4', flags: '-funroll-loops' },
        { opt: 'O9', core: 'm4' },
        { opt: 'O1', core: 'nie-ma-takiego' },
        'x',
      ],
      cores: ['m4', 'zle', 3],
    },
  });
  const tabBefore = S.tab;
  P.importJson(text);
  assert.notEqual(P.current(), id0);
  assert.equal(S.running, false);
  assert.equal(S.results, null);
  assert.equal(S.tab, tabBefore, 'the open tab is not part of a project');
  assert.equal(S.variants.length, 1);
  assert.deepEqual(
    S.variants[0].files.map((f) => f.name),
    ['a.c'],
  );
  assert.equal(S.tests, '');
  assert.deepEqual(
    S.configs.map((c) => c.id),
    ['O2_' + U.hash('-funroll-loops').slice(0, 4), 'O1'],
    'duplicates and unknown levels dropped, unknown core → M4',
  );
  assert.deepEqual(S.cores, ['m4']);
  assert.equal(typeof P.name(), 'string');
  assert.deepEqual(P.customFlags(), ['-funroll-loops'], 'custom flags are reported after an import');
  // the stored copy is the repaired one
  assert.equal(P.load(P.current()).running, undefined);
  // renaming: spaces collapsed, an existing name gets a number, an empty name is ignored
  P.rename(P.current(), '  Mój   test  ');
  assert.equal(P.name(), 'Mój test');
  P.rename(id0, 'Mój test');
  assert.equal(P.name(id0), 'Mój test (2)');
  P.rename(P.current(), '   ');
  assert.equal(P.name(), 'Mój test');
});

test('a reference from an imported project must be confirmed before it runs on the computer', () => {
  local.clear();
  newTab();
  // foreign reference code: flagged
  const st = JSON.parse(JSON.stringify(A.snapshot()));
  st.acc = { ref: { func: 'f0', code: '__attribute__((constructor)) static void x(void) {}\n' } };
  P.importJson(JSON.stringify({ format: 'cortexlab-project', name: 'obcy', state: st }));
  assert.equal(P.foreignRef(), true);
  // the example's own ready reference (qfloat): not flagged
  A.loadExample('qfloat');
  P.importJson(JSON.stringify({ format: 'cortexlab-project', name: 'gotowiec', state: A.snapshot() }));
  assert.equal(P.foreignRef(), false);
  // a project without a reference: not flagged
  A.loadExample('dot');
  P.importJson(JSON.stringify({ format: 'cortexlab-project', name: 'bez', state: A.snapshot() }));
  assert.equal(P.foreignRef(), false);
});
