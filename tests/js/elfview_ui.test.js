'use strict';
// Zakładka ELF z plikami wczytanymi przez użytkownika (ui/js/app/elfview.js): plik, którego analiza się nie udaje,
// nie psuje całej zakładki (tabela różnic go pomija, lista plików go oznacza, przycisk „usuń” działa), ostrzeżenia
// czytnika ELF (plik po strip) są widoczne na liście, a przy sekcjach debug skompresowanych zstd podpowiedź mówi
// o rozpakowaniu, nie o -g.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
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
  'app/insights.js',
  'app/main.js',
  'demo_data.js',
]);
const { U, S, App: A } = CL;
U.toast = () => {};
A.render = () => {};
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
const EA = CL.ElfAn;
console.error = () => {}; // elfview.js logs the failed analysis

const demo = (ex, k) => new Uint8Array(zlib.gunzipSync(Buffer.from(CL.DEMO.examples[ex].builds[k], 'base64')));
const entry = (name, bytes) => {
  const elf = CL.ELF.parseELF(bytes);
  return { name, bytes, elf, size: CL.ELF.sizeStats(elf), harness: false };
};
/** The ELF tab drawn into a fake page: hosts by selector, the "usuń" buttons as objects with onclick. */
function draw() {
  const hosts = new Map(),
    rm = S.elfs.map((_, i) => ({ dataset: { rm: String(i) } }));
  const el = fakeEl();
  el.querySelector = (s) => {
    if (!hosts.has(s)) hosts.set(s, fakeEl());
    return hosts.get(s);
  };
  el.querySelectorAll = (s) => (s === '[data-rm]' ? rm : []);
  CL.Views.elf(el);
  return { html: el.innerHTML, host: (s) => (hosts.get(s) || { innerHTML: '' }).innerHTML, rm };
}
const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('one file whose analysis fails: the tab still works, the file is marked and can be removed', () => {
  const good = entry('dobry.elf', demo('dot', 'A|O2')),
    bad = entry('zly.elf', demo('dot', 'A|O1'));
  const analyze = EA.analyze;
  let calls = 0;
  EA.analyze = (elf, o) => {
    if (elf !== bad.elf) return analyze(elf, o);
    calls++;
    throw new RangeError('Array buffer allocation failed');
  };
  try {
    S.elfs = [good, bad];
    S.ea = 0;
    S.elfDiff = { on: false };
    let p = draw();
    // the file list marks the failing file, the table of differences lists the other one, the selected file is shown
    const rowBad = p.html.match(/<tr[^>]*data-row="1"[^>]*>(.*?)<\/tr>/s)[1];
    assert.match(rowBad, /błąd analizy/);
    assert.match(rowBad, /Array buffer allocation failed/);
    assert.doesNotMatch(p.html.match(/<tr[^>]*data-row="0"[^>]*>(.*?)<\/tr>/s)[1], /błąd analizy/);
    assert.match(p.host('#elfF'), /<code>dot_f32<\/code>/, 'functions of the good file in the table of differences');
    assert.match(strip(p.host('#elfMain')), /dobry\.elf/);
    // the failing file selected: an error in the main panel instead of "Błąd widoku"
    S.ea = 1;
    p = draw();
    assert.match(strip(p.host('#elfMain')), /Analiza pliku zly\.elf nie powiodła się: Array buffer allocation failed/);
    assert.equal(calls, 1, 'a failed analysis is not repeated on every redraw');
    // removing it leaves the good file
    p.rm[1].onclick();
    assert.deepEqual(
      S.elfs.map((e) => e.name),
      ['dobry.elf'],
    );
    p = draw();
    assert.doesNotMatch(p.html, /błąd analizy/);
  } finally {
    EA.analyze = analyze;
    S.elfs = [];
  }
});

const HAVE = (cmd) => spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0;
test(
  'warnings of the ELF reader in the file list; zstd debug sections: unpack them, not "add -g"',
  { skip: !HAVE('arm-none-eabi-gcc') && 'arm-none-eabi-gcc not available' },
  () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-elfview-'));
    fs.writeFileSync(
      path.join(dir, 'main.c'),
      'int work(int n) { int s = 0; for (int i = 0; i < n; i++) s += i * i; return s; }\nint main(void) { return work(9); }\n',
    );
    const f = path.join(dir, 'a.elf');
    const cc = spawnSync(
      'arm-none-eabi-gcc',
      ['-mcpu=cortex-m4', '-mthumb', '-O2', '-g', '-nostdlib', '-Wl,-e,main', '-o', f, 'main.c'],
      { cwd: dir, encoding: 'utf8' },
    );
    assert.equal(cc.status, 0, cc.stderr);
    const stripped = path.join(dir, 's.elf');
    assert.equal(spawnSync('arm-none-eabi-objcopy', ['--strip-all', f, stripped]).status, 0);
    S.elfs = [entry('s.elf', new Uint8Array(fs.readFileSync(stripped)))];
    S.ea = 0;
    let p = draw();
    assert.match(p.html, /uwaga/);
    assert.match(p.html, /bez tablicy symboli/i);
    const z = path.join(dir, 'z.elf');
    const ok = ['llvm-objcopy', 'arm-none-eabi-objcopy'].some(
      (t) => spawnSync(t, ['--compress-debug-sections=zstd', f, z], { stdio: 'ignore' }).status === 0,
    );
    if (ok) {
      S.elfs = [entry('z.elf', new Uint8Array(fs.readFileSync(z)))];
      S.elfOpt.staticAll = true;
      p = draw();
      const main = p.host('#elfMain') + p.host('#eaLines');
      assert.match(main, /skompresowane \(zstd\)/);
      assert.match(main, /--decompress-debug-sections/);
      assert.doesNotMatch(main, /Dodaj <code>-g<\/code>|zbudowany bez <code>-g/);
      assert.match(p.html, /decompress-debug-sections/, 'the warning in the file list');
    }
    S.elfs = [];
    S.elfOpt.staticAll = false;
  },
);
