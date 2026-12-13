'use strict';
// Nazwy projektów (jedna linia, najwyżej 80 znaków, także nowy projekt, kopia i import), odmiana „plik” po liczebniku
// przy imporcie plików oraz skróty klawiszowe przy otwartym oknie: „?”, Ctrl+K i Alt+cyfra nie podmieniają okna, które
// czeka na odpowiedź, ani nie zmieniają zakładki pod nim; paleta poleceń trzyma fokus (Tab) i Esc zamyka tylko ją.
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

/** Minimalny element strony: klasy, zdarzenia i pod-elementy po selektorze (stałe obiekty dla tego samego selektora). */
function el(name) {
  const cls = new Set();
  const kids = new Map();
  const ls = {};
  const e = {
    name,
    innerHTML: '',
    textContent: '',
    value: '',
    hidden: false,
    style: {},
    dataset: {},
    children: [],
    classList: {
      add: (c) => cls.add(c),
      remove: (c) => cls.delete(c),
      toggle: (c, on) => ((on === undefined ? !cls.has(c) : on) ? cls.add(c) : cls.delete(c)),
      contains: (c) => cls.has(c),
    },
    querySelector(s) {
      if (!kids.has(s)) kids.set(s, el(s));
      return kids.get(s);
    },
    querySelectorAll: () => [],
    addEventListener: (t, f) => (ls[t] = ls[t] || []).push(f),
    removeEventListener() {},
    dispatch(t, ev) {
      for (const f of ls[t] || []) f(ev);
    },
    setAttribute() {},
    getAttribute: () => null,
    contains: () => false,
    closest: () => null,
    focus() {
      globalThis.__focused = e;
    },
    scrollIntoView() {},
    click() {},
  };
  return e;
}
const docEls = new Map();
const docListeners = {};
const doc = {
  querySelector(s) {
    const k = s.startsWith('#') ? s.slice(1) : s;
    if (!docEls.has(k)) docEls.set(k, el(k));
    return docEls.get(k);
  },
  querySelectorAll: () => [],
  getElementById(id) {
    return doc.querySelector('#' + id);
  },
  createElement: (t) => el(t),
  addEventListener: (t, f) => (docListeners[t] = docListeners[t] || []).push(f),
  documentElement: { dataset: {} },
  body: el('body'),
  get activeElement() {
    return globalThis.__focused || null;
  },
};
const local = memStorage();
def('localStorage', local);
def('sessionStorage', memStorage());
def('BroadcastChannel', undefined);
def('document', doc);

load([
  'app/util.js',
  'app/shell.js',
  'app/cparse.js',
  'app/harness.js',
  'app/examples.js',
  'app/runner.js',
  'app/accuracy.js',
  'app/main.js',
  'app/projects.js',
]);
const { U, App: A, Projects: P } = CL;
const toasts = [];
U.toast = (m, k) => toasts.push([k, m]);
A.render = () => {};
U.choose = async () => 'all';
const file = (name, text) => ({ name, size: text.length, text: async () => text });

function fresh() {
  local.clear();
  A.loadExample('dot');
  A.persist();
}

test('new project: tabs, CR LF and repeated spaces become one space, the name has at most 80 characters', () => {
  fresh();
  P.create('  Mój\t\tprojekt\r\nnowy  ', () => A.loadEmpty());
  assert.equal(P.name(), 'Mój projekt nowy');
  P.create('Nazwa '.repeat(100), () => A.loadEmpty());
  assert.ok(P.name().length <= 80, `${P.name().length} znaków`);
  assert.doesNotMatch(P.name(), /\s$/, 'no trailing space after cutting');
  // nazwa z samych białych znaków: nazwa od przykładu, nie pusty wpis na liście
  P.create(' \t ', () => A.loadEmpty());
  assert.ok(P.name().trim().length > 0);
});

test('copy of a project with a long name keeps the „(kopia)” suffix within 80 characters', () => {
  fresh();
  P.rename(P.current(), 'x'.repeat(200));
  assert.equal(P.name().length, 80);
  // przycisk „Kopia” w pasku projektu
  const bar = el('bar');
  P.bindBar(bar);
  bar.querySelector('#prjDup').onclick();
  assert.ok(P.name().length <= 80, `${P.name().length} znaków`);
  assert.match(P.name(), / \(kopia\)$/);
});

test('imported project: a name with a line break and tabs is one line', () => {
  fresh();
  const f = P.exportJson();
  const o = JSON.parse(f.text);
  o.name = 'Z pliku\r\n\tdrugi  wiersz' + 'y'.repeat(200);
  P.importJson(JSON.stringify(o));
  assert.match(P.name(), /^Z pliku drugi wiersz/);
  assert.ok(P.name().length <= 80);
});

test('import of .c files: „1 plik”, „3 pliki”, „5 plików”, „22 pliki”, „12 plików” (the dialog and the toast)', async () => {
  for (const [n, word] of [
    [1, 'plik'],
    [3, 'pliki'],
    [5, 'plików'],
    [12, 'plików'],
    [22, 'pliki'],
  ]) {
    fresh();
    let asked = '';
    U.choose = async (title) => {
      asked = title;
      return 'all';
    };
    toasts.length = 0;
    const fs = Array.from({ length: n }, (_, i) => file(`m${i}.c`, `int f${i}(void) { return ${i}; }\n`));
    await P.importFiles(fs);
    assert.equal(asked, `Importować ${n} ${word}?`);
    const ok = toasts.find((t) => t[0] === 'ok');
    assert.ok(ok && ok[1].startsWith(`Zaimportowano ${n} ${word}`), JSON.stringify(toasts));
  }
});

test('import replacing two files asks „Zastąpić 2 pliki?”', async () => {
  fresh();
  U.choose = async () => 'all';
  await P.importFiles([file('a.c', 'int a(void){return 1;}\n'), file('b.c', 'int b(void){return 1;}\n')]);
  let title = '';
  U.dialog = async (t) => {
    title = t;
    return false;
  };
  await P.importFiles([file('a.c', 'int a(void){return 2;}\n'), file('b.c', 'int b(void){return 2;}\n')]);
  assert.equal(title, 'Zastąpić 2 pliki?');
});

// ------------------------------------------------------------------ skróty przy otwartym oknie
test('shortcuts: „?”, Ctrl+K and Alt+1 do nothing while a dialog waits for an answer', () => {
  const tabs = [];
  CL.App.TABS = [
    ['kod', 'Kod'],
    ['przeglad', 'Przegląd'],
  ];
  CL.App.setTab = (t) => tabs.push(t);
  global.window = {}; // bez matchMedia: panel nawigacji według zapamiętanego wyboru
  CL.Shell.init();
  const modal = doc.getElementById('modal');
  const cmdk = doc.getElementById('cmdk');
  cmdk.hidden = true;
  modal.classList.add('show');
  modal.innerHTML = '<div class="dlg">Usunąć projekt?</div>';
  const key = (k, mods) => {
    const ev = Object.assign({ key: k, target: { tagName: 'BUTTON' }, preventDefault() {} }, mods || {});
    for (const f of docListeners.keydown) f(ev);
  };
  key('?');
  assert.equal(modal.innerHTML, '<div class="dlg">Usunąć projekt?</div>', '„?” does not replace the open dialog');
  key('k', { ctrlKey: true });
  assert.equal(cmdk.hidden, true, 'Ctrl+K does not open the palette over the dialog');
  // Alt+cyfra: przyciski zakładek są w panelu; nawet gdyby były, zakładka pod oknem się nie zmienia
  doc.querySelectorAll = (s) =>
    s === '.tabs button[data-tab]' ? [{ dataset: { tab: 'kod' } }, { dataset: { tab: 'przeglad' } }] : [];
  key('2', { altKey: true });
  assert.deepEqual(tabs, [], 'Alt+2 does not switch the tab under the dialog');
  // bez okna: skróty działają
  modal.classList.remove('show');
  key('2', { altKey: true });
  assert.deepEqual(tabs, ['przeglad']);
  key('?');
  assert.match(modal.innerHTML, /Skróty klawiszowe/);
  assert.ok(modal.classList.contains('show'));
});

test('palette: Tab stays in the search field and Esc closes only the palette', () => {
  const modal = doc.getElementById('modal');
  modal.classList.remove('show');
  CL.Shell.palette();
  const cmdk = doc.getElementById('cmdk');
  assert.equal(cmdk.hidden, false);
  const q = doc.getElementById('cmdkQ');
  let prevented = false;
  globalThis.__focused = null;
  cmdk.dispatch('keydown', { key: 'Tab', shiftKey: true, preventDefault: () => (prevented = true) });
  assert.ok(prevented, 'Shift+Tab does not leave the palette');
  assert.equal(globalThis.__focused, q, 'focus back in the search field');
  let stopped = false;
  q.dispatch('keydown', { key: 'Escape', preventDefault() {}, stopPropagation: () => (stopped = true) });
  assert.ok(stopped, 'Esc does not reach the dialog handler (main.js closes #modal on Esc)');
  assert.equal(cmdk.hidden, true);
});
