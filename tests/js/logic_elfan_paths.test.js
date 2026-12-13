'use strict';
// ELF: ścieżki źródeł bez segmentów "./". Wbudowane buildy demo mają folder buildu zastąpiony ciągiem "./././."
// tej samej długości; lista funkcji pokazywała wtedy „./dsp.c”, a opis kategorii długi ciąg „./././…/dsp.c”.
// Oczekiwane nazwy plików pochodzą z plików przykładu (dsp.c, app.c) i z runtime/ w repozytorium.
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { CL, load } = require('./helpers.js');

load(['app/elfan.js', 'demo_data.js']);
const EA = CL.ElfAn;

test('normPath: "./" segments go, the file stays the same', () => {
  assert.equal(EA.normPath('./././runtime/cl_startup.c'), 'runtime/cl_startup.c');
  assert.equal(EA.normPath('././././././/jobs/x/src/kod.c'), 'jobs/x/src/kod.c');
  assert.equal(EA.normPath('/home/a/./src/./b.c'), '/home/a/src/b.c');
  assert.equal(EA.normPath('C:\\proj\\.\\Core\\Src\\main.c'), 'C:/proj/Core/Src/main.c');
  assert.equal(EA.normPath('../lib/x.c'), '../lib/x.c');
  assert.equal(EA.normPath('.hidden/x.c'), '.hidden/x.c');
  assert.equal(EA.baseFile('./././dsp.c'), 'dsp.c');
});

test('demo builds: functions name their source file without the hidden build folder', () => {
  const builds = CL.DEMO.examples.clone.builds;
  const keys = Object.keys(builds);
  assert.ok(keys.length > 0);
  let seen = 0;
  for (const key of keys) {
    const elf = CL.ELF.parseELF(zlib.gunzipSync(Buffer.from(builds[key], 'base64')));
    const fns = EA.classify(elf);
    const by = (n) => fns.find((f) => f.name === n);
    for (const f of fns) assert.doesNotMatch(f.path, /(^|\/)\.\//, `${key}: ${f.name} ${f.path}`);
    // licz_dsp i przetworz to kod użytkownika z plików dsp.c i app.c (z LTO bywają wstawione do wywołującego)
    if (by('licz_dsp')) assert.equal(by('licz_dsp').path, 'dsp.c', key);
    if (by('przetworz')) {
      seen++;
      assert.equal(by('przetworz').path, 'app.c', key);
      assert.equal(by('przetworz').cat, 'user', key);
      assert.doesNotMatch(by('przetworz').why, /\.\//, key);
    }
    assert.equal(by('Reset_Handler').path, 'runtime/cl_startup.c', key);
    assert.equal(by('Reset_Handler').cat, 'harness', key);
  }
  assert.ok(seen > 0, 'przetworz is a separate function in some build');
});

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const HAVE_GCC = spawnSync('arm-none-eabi-gcc', ['--version'], { stdio: 'ignore' }).status === 0;

/** ELF z n plików skompilowanych z -O0 (jak build Debug w CubeIDE): f0.c … f(n−1).c i main.c. */
function o0Elf(n) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-o0-'));
  try {
    const files = [];
    for (let i = 0; i < n; i++) {
      fs.writeFileSync(path.join(dir, `f${i}.c`), `int f${i}(int a) { return a * ${i + 3} + ${i}; }\n`);
      files.push(`f${i}.c`);
    }
    const calls = Array.from({ length: n }, (_, i) => `s += f${i}(s);`).join(' ');
    const decls = Array.from({ length: n }, (_, i) => `int f${i}(int);`).join(' ');
    fs.writeFileSync(path.join(dir, 'main.c'), `${decls}\nint main(void) { int s = 1; ${calls} return s; }\n`);
    const out = path.join(dir, 'o0.elf');
    const r = spawnSync(
      'arm-none-eabi-gcc',
      ['-mcpu=cortex-m4', '-mthumb', '-O0', '-g', '-nostdlib', '-Wl,-e,main', '-o', out, 'main.c', ...files],
      { cwd: dir, encoding: 'utf8' },
    );
    assert.equal(r.status, 0, r.stderr);
    return CL.ELF.parseELF(fs.readFileSync(out));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test(
  'GCC -O0: the number of files in the build rule title takes the right Polish form',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  () => {
    // pliki: main.c i n plików f*.c; 3 i 23: „pliki skompilowane”, 6: „plików skompilowanych” (odmiana po liczebniku)
    const want = { 2: '3 pliki skompilowane', 5: '6 plików skompilowanych', 22: '23 pliki skompilowane' };
    for (const [n, title] of Object.entries(want)) {
      const A = EA.analyze(o0Elf(+n), { core: CL.Timing.CORES.m4 });
      const s = A.suggestions.find((x) => x.rule === 'build-O0');
      assert.ok(s, `rule for ${n} files`);
      assert.equal(s.title, `${title} bez optymalizacji (-O0)`);
    }
  },
);
