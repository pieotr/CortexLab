'use strict';
// Zakładka ELF z plikami wczytanymi przez użytkownika (ui/js/app/elfview.js): plik, którego analiza się nie udaje,
// nie psuje całej zakładki (tabela różnic go pomija, lista plików go oznacza, przycisk „usuń” działa), ostrzeżenia
// czytnika ELF (plik po strip) są widoczne na liście, a przy sekcjach debug skompresowanych zstd podpowiedź mówi
// o rozpakowaniu, nie o -g. Nazwy z dysku i z informacji debug są tekstem (escapowane), liczby cykli w podpowiedziach
// mają poprawną formę („2 cykle”), lista buildów z Porównania i analiza dużego pliku w tle.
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
// the tab analyses a file in slices when it takes long (a large ELF); here every analysis finishes before the tab
// is drawn, as it does in the browser for these small files, whatever the speed of the machine
CL.ElfView.slice.first = Infinity;

const demo = (ex, k) => new Uint8Array(zlib.gunzipSync(Buffer.from(CL.DEMO.examples[ex].builds[k], 'base64')));
const entry = (name, bytes) => {
  const elf = CL.ELF.parseELF(bytes);
  return { name, bytes, elf, size: CL.ELF.sizeStats(elf), harness: false };
};
/** The ELF tab drawn into a fake page: hosts by selector (also inside other hosts, e.g. #eaLines in #elfMain), the
 *  "usuń" buttons as objects with onclick. */
function draw() {
  const hosts = new Map(),
    rm = S.elfs.map((_, i) => ({ dataset: { rm: String(i) } }));
  const el = fakeEl();
  const q = (s) => {
    if (!hosts.has(s)) hosts.set(s, Object.assign(fakeEl(), { querySelector: q }));
    return hosts.get(s);
  };
  el.querySelector = q;
  el.querySelectorAll = (s) => (s === '[data-rm]' ? rm : []);
  CL.Views.elf(el);
  return { html: el.innerHTML, host: (s) => (hosts.get(s) || { innerHTML: '' }).innerHTML, rm };
}
const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('one file whose analysis fails: the tab still works, the file is marked and can be removed', () => {
  const good = entry('dobry.elf', demo('dot', 'A|O2')),
    bad = entry('zly.elf', demo('dot', 'A|O1'));
  const analyze = EA.analyze,
    steps = EA.analyzeSteps;
  let calls = 0;
  EA.analyze = (elf, o) => {
    if (elf !== bad.elf) return analyze(elf, o);
    calls++;
    throw new RangeError('Array buffer allocation failed');
  };
  // the tab runs the analysis in steps (analyzeSteps), elfdiff.js and other callers all at once (analyze)
  EA.analyzeSteps = function* (elf, o) {
    if (elf !== bad.elf) return yield* steps(elf, o);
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
    EA.analyzeSteps = steps;
    S.elfs = [];
  }
});

const HAVE = (cmd) => spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0;
const rowOf = (html, i) => (html.match(new RegExp(`<tr[^>]*data-row="${i}"[^>]*>(.*?)</tr>`, 's')) || [])[1] || '';
/** A small ELF with debug info built here, and copies made by objcopy; the directory is removed afterwards. */
function withBuilt(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-elfview-'));
  try {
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
    const copy = (tool, args, name) => {
      const out = path.join(dir, name);
      assert.equal(spawnSync(tool, [...args, f, out]).status, 0, `${tool} ${args.join(' ')}`);
      return new Uint8Array(fs.readFileSync(out));
    };
    return fn(copy);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    S.elfs = [];
    S.elfOpt.staticAll = false;
  }
}

test(
  'a stripped file: the warning of the ELF reader is in its row of the file list',
  { skip: !HAVE('arm-none-eabi-gcc') && 'arm-none-eabi-gcc not available' },
  () =>
    withBuilt((copy) => {
      S.elfs = [entry('s.elf', copy('arm-none-eabi-objcopy', ['--strip-all'], 's.elf'))];
      S.ea = 0;
      const row = rowOf(draw().html, 0);
      assert.match(row, /s\.elf/);
      assert.match(row, />uwaga<\/span>/);
      assert.match(row, /bez tablicy symboli/i);
    }),
);

// GNU objcopy of binutils older than 2.40 has no zstd; llvm-objcopy has it
const ZSTD = ['llvm-objcopy', 'arm-none-eabi-objcopy'].find((t) =>
  /zstd/.test(spawnSync(t, ['--help'], { encoding: 'utf8' }).stdout || ''),
);
test(
  'zstd-compressed debug sections: the hint says unpack them, not "add -g"',
  { skip: (!HAVE('arm-none-eabi-gcc') || !ZSTD) && 'arm-none-eabi-gcc or an objcopy with zstd not available' },
  () =>
    withBuilt((copy) => {
      S.elfs = [entry('z.elf', copy(ZSTD, ['--compress-debug-sections=zstd'], 'z.elf'))];
      S.ea = 0;
      S.elfOpt.staticAll = true;
      const p = draw();
      const main = p.host('#elfMain') + p.host('#eaLines');
      assert.match(main, /skompresowane \(zstd\)/);
      assert.match(main, /--decompress-debug-sections/);
      assert.doesNotMatch(main, /Dodaj <code>-g<\/code>|zbudowany bez <code>-g/);
      assert.match(rowOf(p.html, 0), /decompress-debug-sections/, 'the warning in the file list');
    }),
);

test('names from the user and from the ELF are HTML-escaped: file name, path of a C line', () => {
  // a file name comes from the user's disk and a source path from the debug info of any ELF: both are text
  const evil = '<img src=x onerror=alert(1)>';
  const e = entry(`${evil}.elf`, demo('dot', 'A|O2'));
  e.elf.lineFiles = e.elf.lineFiles.map((f) => (/kod\.c$/.test(f) ? `src/${evil}kod.c` : f));
  try {
    S.elfs = [e];
    S.ea = 0;
    const p = draw();
    const all = p.html + p.host('#elfMain') + p.host('#eaLines');
    assert.match(rowOf(p.html, 0), /&lt;img src=x onerror=alert\(1\)&gt;\.elf/, 'the file list');
    assert.match(p.host('#eaLines'), /&lt;img src=x onerror=alert\(1\)&gt;kod\.c:\d+/, 'hot lines name the file');
    assert.doesNotMatch(all, /<img/);
  } finally {
    S.elfs = [];
  }
});

test('tooltips of the overview: the word "cykl" agrees with the number (2 cykle, 5 cykli, 22 cykle)', (t) => {
  // Polish grammar: 1 cykl; 2–4, 22–24… cykle (not 12–14); 0, 5–21, 25–31… cykli. A tooltip line that starts with
  // the number is in the nominative, so the rule applies there.
  const word = (n) =>
    n === 1 ? 'cykl' : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? 'cykle' : 'cykli';
  const unesc = (x) =>
    x
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&');
  let checked = 0,
    few = 0;
  try {
    for (const ex of ['dot', 'fir', 'q15']) {
      S.elfs = [entry(`${ex}.elf`, demo(ex, 'A|O2'))];
      S.ea = 0;
      const p = draw();
      const html = [p.html, ...['#elfMain', '#eaLines', '#eaLoops', '#eaCyc', '#eaBig'].map(p.host)].join('');
      for (const m of html.matchAll(/data-tip="([^"]*)"/g))
        for (const x of unesc(unesc(m[1])).matchAll(/(?:^|<br>)(\d[\d   ]*) (cykl[aei]?)(?=[ ·(<,]|$)/g)) {
          const n = Number(x[1].replace(/\D/g, ''));
          checked++;
          if (word(n) === 'cykle') few++;
          assert.equal(x[2], word(n), `${ex}: „${x[0].replace(/^<br>/, '')}”`);
        }
    }
  } finally {
    S.elfs = [];
  }
  assert.ok(checked > 10, `${checked} tooltips`);
  t.diagnostic(`${checked} tooltips checked, ${few} with "cykle"`);
});

test('builds of the comparison in the ELF tab: every build with an ELF, also without a measurement (0 cycles)', () => {
  const bytes = demo('dot', 'A|O2');
  const run = (cycles) => ({
    benches: cycles == null ? [] : [{ name: 'dot', cycles, ins: 1, stall: 0, branch: 0 }],
    tests: [],
  });
  const builds = new Map([
    ['A|o2', { variant: 'A', config: 'o2', ok: true, bytes, run: run(1200) }],
    // the compiler removed the measured code: 0 cycles in the window
    ['A|o3', { variant: 'A', config: 'o3', ok: true, bytes, run: run(0) }],
    // the program never reached the benchmark window
    ['B|o2', { variant: 'B', config: 'o2', ok: true, bytes, run: run(null) }],
    // interrupt overload: no result, but the ELF is there
    ['B|o3', { variant: 'B', config: 'o3', ok: true, bytes, run: run(5), error: 'przeciążenie przerwaniami' }],
    // did not compile: no ELF
    ['C|o2', { variant: 'C', config: 'o2', ok: false, bytes: null, error: 'Błąd kompilacji' }],
  ]);
  const prev = { results: S.results, elfs: S.elfs, benchIdx: S.benchIdx },
    setTab = A.setTab;
  A.setTab = (t) => (S.tab = t);
  try {
    S.benchIdx = 0;
    S.results = {
      stamp: 7,
      builds,
      order: ['A|o2', 'A|o3', 'B|o2', 'B|o3', 'C|o2'],
      configs: [
        { id: 'o2', label: 'M4 -O2', core: 'm4' },
        { id: 'o3', label: 'M4 -O3', core: 'm4' },
      ],
      variants: [
        { id: 'A', name: 'A' },
        { id: 'B', name: 'B' },
        { id: 'C', name: 'C' },
      ],
    };
    assert.deepEqual(CL.ViewsHelpers.keysOk(), ['A|o2'], 'the ranking keeps only measured builds');
    assert.deepEqual(CL.ElfView.elfKeys(), ['A|o2', 'A|o3', 'B|o2', 'B|o3']);
    S.elfs = [];
    const p = draw();
    const sel = p.html.match(/<select id="elfRes">(.*?)<\/select>/s);
    assert.ok(sel, 'the list of builds');
    const opts = [...sel[1].matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]);
    assert.deepEqual(opts, ['', 'A|o2', 'A|o3', 'B|o2', 'B|o3'], 'in the order of the comparison');
    // a 0-cycle build opens like any other
    A.openElf('A|o3');
    assert.equal(S.elfs.length, 1);
    assert.equal(S.elfs[0].fromKey, 'A|o3');
  } finally {
    Object.assign(S, prev);
    A.setTab = setTab;
  }
});

test('a large file is analysed in slices: progress first, the page stays usable, then the same result', async () => {
  const name = 'duzy.elf',
    bytes = demo('fir', 'A|O2');
  // the reference: analysed before the tab is drawn
  S.elfs = [entry(name, bytes)];
  S.ea = 0;
  S.eaFn = null;
  const ref = draw();
  // the same file "large": nothing at once, slices of 1 ms
  const slice = Object.assign({}, CL.ElfView.slice);
  const render = A.render,
    getById = globalThis.document.getElementById;
  const busy = { innerHTML: '' };
  let updates = 0;
  Object.defineProperty(busy, 'html', { get: () => busy.innerHTML });
  globalThis.document.getElementById = (id) => {
    if (id === 'elfBusy') updates++;
    return id === 'elfBusy' ? busy : getById(id);
  };
  try {
    Object.assign(CL.ElfView.slice, { first: 0, ms: 1 });
    S.elfs = [entry(name, bytes)];
    S.tab = 'elf';
    let p = draw();
    const main = p.html.match(/<div id="elfMain">(.*?)<\/section>/s)[1];
    assert.match(strip(main), /Analizuję kod maszynowy/);
    assert.match(main, /class="pbar"/);
    assert.equal(p.host('#elfMain'), '', 'no results yet');
    // the tab is drawn again when the analysis ends (main.js: A.render)
    await new Promise((resolve) => (A.render = resolve));
    assert.ok(updates > 2, `progress shown ${updates} times`);
    assert.match(busy.innerHTML, /duzy\.elf/);
    p = draw();
    assert.equal(p.host('#elfMain'), ref.host('#elfMain'), 'the same panels as without slices');
    assert.equal(p.host('#eaFnPanel'), ref.host('#eaFnPanel'));
    // other settings while it runs: the old analysis is dropped, the new one is the one shown
    S.elfs = [entry(name, bytes)];
    draw();
    S.elfOpt.iters = 64;
    draw();
    await new Promise((resolve) => (A.render = resolve));
    p = draw();
    assert.equal(S.elfs[0]._A.iters, 64);
    assert.match(p.host('#elfMain'), /<option selected>64<\/option>/);
    // a file removed while it is analysed: nothing is drawn for it
    S.elfs = [entry(name, bytes)];
    draw();
    let drawn = false;
    A.render = () => (drawn = true);
    S.elfs = [];
    await require('node:timers/promises').setTimeout(30);
    assert.equal(drawn, false);
  } finally {
    Object.assign(CL.ElfView.slice, slice);
    A.render = render;
    globalThis.document.getElementById = getById;
    S.elfOpt.iters = 16;
    S.elfs = [];
  }
});
