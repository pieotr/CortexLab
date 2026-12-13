'use strict';
// What README.md and docs/*.md tell the user agrees with the application, the timing model, the board measurements
// (tests/calib) and the compilers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { CL, load } = require('./helpers.js');

global.CL.U = { esc: (s) => String(s), fmt: (x) => String(x), $: () => null, $$: () => [] };
global.CL.S = {};
load(['data/isa.js', 'data/cmsis_catalog.js']);

const REPO = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8');
/** Markdown text with line breaks folded, so that a phrase wrapped over two lines still matches. */
const flat = (f) => read(f).replace(/\s+/g, ' ');

test('README and user guide: number of ISA entries and CMSIS-DSP functions, CMSIS-DSP version', () => {
  const readme = flat('README.md');
  const guide = flat('docs/user-guide.md');
  const n = Number(readme.match(/opis (\d+) grup instrukcji/)[1]);
  assert.equal(n, CL.ISA.list.length, 'README: „opis N grup instrukcji” = wpisy CL.ISA.list');
  for (const [doc, txt] of [
    ['README.md', readme],
    ['docs/user-guide.md', guide],
  ]) {
    const m = txt.match(/ponad (\d+) funkcji/);
    assert.ok(m, `${doc}: „ponad N funkcji”`);
    assert.ok(CL.CMSIS_CATALOG.funcs.length > Number(m[1]), `${doc}: katalog ma ${CL.CMSIS_CATALOG.funcs.length}`);
  }
  const v = readme.match(/CMSIS-DSP (\d+\.\d+\.\d+)\*\* w zestawie/)[1];
  assert.ok(read('third_party/README.md').includes(`| ${v} `), 'third_party/README.md');
  assert.ok(read('cortexlab/cmsis.py').includes(`"CMSIS-DSP ${v} `), 'cortexlab/cmsis.py VERSION_TEXT');
});

test('calibration.md: the table of expected results equals tests/calib/expected.json', () => {
  const doc = read('docs/calibration.md');
  const exp = JSON.parse(read('tests/calib/expected.json'));
  const cores = ['m0', 'm0p', 'm3', 'm4', 'm33', 'm7'];
  const rows = [
    ...doc.matchAll(
      /^\| `([a-z0-9_]+)` \| [a-f] \| .*?\| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| (.*) \|$/gm,
    ),
  ];
  assert.ok(rows.length >= 80, 'rows ' + rows.length);
  const seen = new Set();
  for (const r of rows) {
    const id = r[1];
    seen.add(id);
    cores.forEach((c, i) => {
      const v = r[2 + i].trim();
      const want = exp[c][id];
      if (v === '–') assert.equal(want, undefined, `${id} ${c}: „–”, a expected.json ma ${want}`);
      else assert.equal(Number(v.replace(',', '.')), want, `${id} ${c}`);
    });
    // „DISOOFP: n” w kolumnie źródła = wariant m4:fpOoo=0
    const d = r[8].match(/DISOOFP: (\d+)/);
    if (d) assert.equal(exp['m4:fpOoo=0'][id], Number(d[1]), `${id} DISOOFP`);
  }
  assert.deepEqual(
    Object.keys(exp.m4).filter((k) => !seen.has(k)),
    [],
    'every M4 case of expected.json is in the table',
  );
  // „Przebieg DISFOLD różni się od zwykłego tylko w it_fold (2 → 3)”
  for (const c of ['m3', 'm4', 'm33']) {
    const v = exp[`${c}:itFold=0`];
    const diff = Object.keys(v).filter((k) => v[k] !== exp[c][k]);
    assert.deepEqual(diff, ['it_fold'], c);
    assert.equal(exp[c].it_fold, 2);
    assert.equal(v.it_fold, 3);
  }
});

test('user guide: tab groups, tab names and keyboard shortcuts match shell.js and main.js', () => {
  const guide = flat('docs/user-guide.md');
  const guideLines = read('docs/user-guide.md');
  const shell = read('ui/js/app/shell.js');
  const main = read('ui/js/app/main.js');
  const label = Object.fromEntries([...main.matchAll(/\['([a-z]+)', '([^']+)'\]/g)].map((m) => [m[1], m[2]]));
  const groups = [...shell.matchAll(/label: '([^']*)',\s*tabs: \[([^\]]*)\]/g)].map((m) => ({
    label: m[1],
    tabs: [...m[2].matchAll(/'([a-z]+)'/g)].map((x) => label[x[1]]),
  }));
  assert.ok(groups.length >= 4, 'GROUPS');
  for (const g of groups.filter((x) => x.label)) {
    // „**Pomiar** (Kod, Przegląd, …)”
    assert.ok(guide.includes(`**${g.label}** (${g.tabs.join(', ')})`), `docs/user-guide.md: ${g.label}`);
  }
  assert.equal(label.projekt, 'Firmware');
  assert.equal(label.optymalizator, 'Optymalizator');
  assert.ok(guide.includes('## Zakładka Firmware'));
  assert.doesNotMatch(guide + flat('README.md'), /[Aa]utooptymalizator|zakładk\w* Projekt\b/);
  // skróty z listy „?” (KEYS w shell.js) są w tabeli przewodnika
  const keys = shell.slice(shell.indexOf('const KEYS'), shell.indexOf('function shortcuts'));
  for (const k of ['Ctrl+K', 'Ctrl+Enter', 'Ctrl+B', 'Esc']) {
    assert.ok(keys.includes(`'${k}'`), `shell.js KEYS: ${k}`);
    assert.match(guideLines, new RegExp(`^\\| ${k.replace('+', '\\+')} \\|`, 'm'), `docs/user-guide.md: ${k}`);
  }
});

test('user guide: the clock sweep and G4 wait states are those of insights.js (RM0440 tab. 9)', () => {
  const guide = flat('docs/user-guide.md');
  const ins = read('ui/js/app/insights.js');
  const f = ins
    .match(/SWEEP_G4 = \[([^\]]+)\]/)[1]
    .split(',')
    .map((x) => x.trim());
  assert.ok(guide.includes(`przy ${f.slice(0, -1).join(', ')} i ${f[f.length - 1]} MHz`), f.join(','));
  // RM0440 tab. 9, zakres 1 boost: 0 WS do 34 MHz, potem +1 co 34 MHz
  load(['app/util.js', 'app/insights.js']);
  const ws = (mhz) => Math.max(0, Math.ceil(mhz / 34) - 1);
  for (let mhz = 1; mhz <= 170; mhz++) assert.equal(CL.Insights.g4ws(mhz), ws(mhz), mhz + ' MHz');
  assert.match(guide, /0 WS do 34 MHz, potem \+1 co 34 MHz/);
});

test('development.md lists every generated file of ui/js with its generator', () => {
  const dev = read('docs/development.md');
  const gen = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(REPO, d), { withFileTypes: true })) {
      const p = path.posix.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith('.js')) {
        const head = fs.readFileSync(path.join(REPO, p), 'utf8').slice(0, 300);
        const m = head.match(/(?:generowany przez|Generated by) (tools\/[a-z_]+\.(?:py|js))/);
        if (m) gen.push([p, m[1]]);
      }
    }
  };
  walk('ui/js');
  assert.ok(gen.length >= 4, gen.map((g) => g[0]).join(', '));
  for (const [file, tool] of gen) {
    const row = dev.split('\n').find((l) => l.startsWith(`| \`${file}\``));
    assert.ok(row, `docs/development.md: ${file}`);
    // build:demo i build:lessons w package.json wołają te same narzędzia
    const scripts = JSON.parse(read('package.json')).scripts;
    const via = Object.entries(scripts).find(([k, v]) => row.includes(`npm run ${k}`) && v.includes(tool));
    assert.ok(row.includes(tool) || via, `${file}: ${tool}`);
  }
});

test('user guide: the M33 row of the ISA reference is only where M4 lacks the instruction', () => {
  const guide = flat('docs/user-guide.md');
  assert.match(guide, /model przyjmuje wartości M4, więc wiersz M33 jest tylko przy instrukcjach, których M4 nie ma/);
  assert.doesNotMatch(guide, /źródło przy każdej wartości/);
  assert.match(guide, /transformacjami Clarke i Parka/);
  for (const e of CL.ISA.list.filter((x) => x.cy.m33)) {
    assert.ok(!CL.ISA.cores(e).includes('m4'), `${e.m}: M4 ma tę instrukcję, a cy.m33 = ${e.cy.m33}`);
  }
  // czasy instrukcji M33 liczą się jak M4 (Arm nie podaje czasów M33; koszty przerwań mają własne wartości)
  const { m4, m33 } = CL.Timing.CORES;
  for (const k of [
    'branchP',
    'cbP',
    'ldCycles',
    'fpMacOcc',
    'fpDivOcc',
    'divQ',
    'mulCycles',
    'stPipe',
    'fpXferCycles',
  ]) {
    assert.equal(m33[k], m4[k], k);
  }
});

test('user guide: enum sizes in GCC and clang for arm-none-eabi are what the compilers give', (t) => {
  const { spawnSync } = require('child_process');
  const os = require('os');
  const has = (c) => spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0;
  assert.match(
    flat('docs/user-guide.md'),
    /najmniejszy rozmiar, który mieści jego stałe \(1, 2 albo 4 bajty\), a w clangu zawsze 4/,
  );
  if (!has('arm-none-eabi-gcc') || !has('clang')) return t.skip('no arm-none-eabi-gcc or clang');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-enum-'));
  const src = path.join(dir, 'e.c');
  fs.writeFileSync(
    src,
    'enum a { A0, A1 }; enum b { B1 = 300 }; enum c { C1 = 70000 };\n' +
      'char sa[sizeof(enum a)], sb[sizeof(enum b)], sc[sizeof(enum c)];\n',
  );
  const sizes = (cmd, args) => {
    const r = spawnSync(cmd, [...args, '-mcpu=cortex-m4', '-mthumb', '-O2', '-S', '-o', '-', src], {
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    return ['sa', 'sb', 'sc'].map((n) => Number(new RegExp(`\\.(?:comm|lcomm)\\s+${n},\\s*(\\d+)`).exec(r.stdout)[1]));
  };
  try {
    assert.deepEqual(sizes('arm-none-eabi-gcc', ['-fcommon']), [1, 2, 4], 'GCC');
    assert.deepEqual(sizes('clang', ['--target=arm-none-eabi', '-fcommon']), [4, 4, 4], 'clang');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
