'use strict';
// Spójność wyjść między buildami i wariantami w zakładce Wyjścia bez pisania testów (CL.Outputs.consistency
// z domyślną tolerancją typu: liczby całkowite dokładnie, float względna 1e-5 — docs/user-guide.md, „Wyjścia”),
// parowanie wyjść wariantów, tekst z printf/fopen (CL.Runner.compareText), porównanie wyjść w weryfikacji
// Optymalizatora (CL.Runner.compareOutputs) i przechwytywanie printf/fopen w prawdziwym buildzie GCC.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { CL, load, tmpDir } = require('./helpers.js');

load([
  'emu/thumb.js',
  'app/util.js',
  'app/cparse.js',
  'app/harness.js',
  'app/examples.js',
  'app/runner.js',
  'app/outputs.js',
]);
const R = CL.Runner,
  O = CL.Outputs,
  H = CL.Harness;
/** Spójność jak w zakładce Wyjścia, gdy „Co mierzymy” nie ustawia tolerancji: domyślna tolerancja typu. */
const consistency = (builds, refKey) => O.consistency(builds, refKey, new Map());

const f32 = (name, values) => ({ name, type: 'f32', values: values.map(Math.fround) });
const i32 = (name, values) => ({ name, type: 'i32', values });
const build = (key, outputs, files) => ({ key, variant: key.split('|')[0], outputs, files: files || [] });
const ulpUp = (x, n) => {
  const b = new Float32Array([x]);
  new Int32Array(b.buffer)[0] += n;
  return b[0];
};

test('integers must match bit for bit, floats may differ by rounding (default tolerance of the type)', () => {
  const ref = [f32('f → y', [1, 2, 3]), i32('f → idx', [4, 5, 6])];
  // 2 ULP przy 2 to 4,8e-7, względem max|ref| = 3: 1,6e-7 ≤ 1e-5; 0,5 / 3 = 0,17 > 1e-5
  const c = consistency(
    [
      build('A|O0', ref),
      build('A|O2', [f32('f → y', [1, 2, 3]), i32('f → idx', [4, 5, 6])]),
      build('A|O3', [f32('f → y', [1, ulpUp(2, 2), 3]), i32('f → idx', [4, 5, 6])]),
      build('A|Ofast', [f32('f → y', [1, 2, 3.5]), i32('f → idx', [4, 5, 6])]),
      build('A|Os', [f32('f → y', [1, 2, 3]), i32('f → idx', [4, 5, 7])]),
    ],
    'A|O0',
  );
  assert.equal(c.cells.get('A|O2').cls, 'same');
  assert.equal(c.cells.get('A|O3').cls, 'round', 'two ULP is rounding (FMA, order of additions)');
  assert.equal(c.cells.get('A|Ofast').cls, 'float', 'far beyond rounding');
  assert.equal(c.cells.get('A|Os').cls, 'int', 'one integer off is an error');
  assert.equal(O.OC[c.cells.get('A|Os').cls].level, 2);
  assert.equal(O.OC[c.cells.get('A|Ofast').cls].level, 1, 'float outside the tolerance is a warning');
  const row = c.cells.get('A|Os').row.get(1);
  assert.equal(row.first, 2);
  assert.equal(row.diff, 1);
  assert.deepEqual(
    c.rows.map((r) => r.name),
    ['f → y', 'f → idx'],
  );
});

test('variants with other function names are matched by parameter name, then by position', () => {
  const pairs = R.pairOutputs(
    [f32('fir_ref → out', [1]), f32('fir_ref → wynik', [2])],
    [f32('fir_fast → out', [1]), f32('fir_fast → wynik', [2])],
  );
  assert.deepEqual(
    pairs.map((p) => [p.o.name, p.r.name, p.how]),
    [
      ['fir_fast → out', 'fir_ref → out', 'arg'],
      ['fir_fast → wynik', 'fir_ref → wynik', 'arg'],
    ],
  );
  const pos = R.pairOutputs([f32('a', [1]), i32('b', [2])], [f32('x', [1]), i32('y', [2])]);
  assert.deepEqual(
    pos.map((p) => p.how),
    ['pos', 'pos'],
  );
  const miss = R.pairOutputs([f32('a', [1]), f32('b', [2])], [f32('a', [1])]);
  assert.equal(miss[1].how, 'missing');
  assert.equal(O.classify(miss[1], H.defTol('f32')).cls, 'shape');
});

test('q15 against float is not compared value by value', () => {
  const p = { o: { name: 'q', type: 'i16', values: [16384] }, r: f32('q', [0.5]), how: 'pos' };
  assert.equal(O.classify(p, H.defTol('i16')).cls, 'skip');
  assert.equal(O.classify({ o: p.r, r: p.o }, H.defTol('f32')).cls, 'skip');
});

test('variant summary: configurations among themselves and against the reference', () => {
  // B: 2,001 wobec 2 to 5e-4 max|ref| (poza 1e-5), O2 wobec O0 wariantu B o 1 ULP (w tolerancji)
  const c = consistency(
    [
      build('A|O0', [f32('y', [1, 2])]),
      build('A|O2', [f32('y', [1, 2])]),
      build('B|O0', [f32('y', [1, 2.001])]),
      build('B|O2', [f32('y', [1, ulpUp(2.001, 1)])]),
    ],
    'A|O0',
  );
  const b = c.variants.find((v) => v.id === 'B');
  assert.equal(b.ref, 'B|O0', 'variant compared within itself at the reference configuration');
  assert.equal(b.inner, 'round');
  assert.equal(b.vsRef, 'float');
  assert.equal(c.variants.find((v) => v.id === 'A').inner, 'same');
  // kolejność buildów nie ma znaczenia: wariant B porównuje się z buildem o konfiguracji referencji (O0), nie z pierwszym
  const r = consistency(
    [
      build('A|O2', [f32('y', [1, 2])]),
      build('A|O0', [f32('y', [1, 2])]),
      build('B|O2', [f32('y', [1, 2.5])]),
      build('B|O0', [f32('y', [1, 2])]),
    ],
    'A|O0',
  );
  const rb = r.variants.find((v) => v.id === 'B');
  assert.equal(rb.ref, 'B|O0');
  assert.equal(rb.vsRef, 'same');
  assert.deepEqual(rb.innerBad, ['B|O2']);
});

test('no outputs at all is reported, not hidden as success', () => {
  const c = consistency([build('A|O0', []), build('A|O2', [])], 'A|O0');
  assert.equal(c.empty, true);
  assert.equal(consistency([build('A|O0', [f32('y', [1])]), build('A|O2', [f32('y', [1])])], 'A|O0').empty, false);
});

test('printed text: integers exact, printed floats may differ in the last digit', () => {
  assert.equal(R.compareText('a 1\nb 2\n', 'a 1\nb 2\n').cls, 'same');
  assert.equal(R.compareText('x;0.3333\n', 'x;0.3334\n').cls, 'round');
  assert.equal(R.compareText('x;1.5e-03\n', 'x;1.6e-03\n').cls, 'round');
  assert.equal(R.compareText('x;0.3333\n', 'x;0.3400\n').cls, 'float');
  const t = R.compareText('n=1\nn=2\n', 'n=1\nn=3\n');
  assert.equal(t.cls, 'int');
  assert.equal(t.line, 2);
  assert.equal(R.compareText('ok\n', 'blad\n').cls, 'text');
  // printf: „nan” i „-nan” to dwa NaN (jak NaN o innych bitach w wyjściach binarnych), „inf” to nieskończoność
  assert.equal(R.compareText('y=nan\n', 'y=-nan\n').cls, 'round');
  assert.equal(R.compareText('y=inf\n', 'y=-inf\n').cls, 'float');
  assert.equal(R.compareText('y=inf\n', 'y=1.5\n').cls, 'float');
  assert.equal(R.compareText('y=nan\n', 'y=1.5\n').cls, 'float');
  const c = consistency(
    [
      build('A|O0', [], [{ name: 'stdout', text: 'sum=10\n' }]),
      build('A|O2', [], [{ name: 'stdout', text: 'sum=11\n' }]),
    ],
    'A|O0',
  );
  assert.equal(c.cells.get('A|O2').cls, 'int');
  assert.equal(c.rows[0].kind, 'file');
});

test('compareOutputs (check of Optymalizator candidates): differences, f64, missing and shorter outputs', () => {
  const r = R.compareOutputs(
    [{ name: 'd', type: 'f64', values: [1, 2] }],
    [{ name: 'd', type: 'f64', values: [1, 2 + 2 ** -51] }],
  );
  assert.equal(r[0].diff, 1);
  assert.equal(r[0].first, 1);
  assert.equal(r[0].maxAbs, 2 ** -51, 'f64 keeps the difference below float32 resolution');
  assert.equal(r[0].type, 'f64');
  assert.equal(r[0].lenMismatch, false);
  assert.equal(R.compareOutputs([], [f32('x', [1])])[0].missing, true);
  assert.equal(R.compareOutputs([i32('n', [1, 2])], [i32('n', [1])])[0].lenMismatch, true);
});

test('enum buffers: elements typed per build (GCC u8/i16, clang u32/i32) match, and the expected value is checked', () => {
  const O = CL.Outputs;
  const out = (name, type, values) => ({ name, type, values });
  const builds = [
    build('A|gcc', [out('f → m', 'u8', [5, 5, 5, 5]), out('f → s', 'i16', [-3, 300])]),
    build('A|clang', [out('f → m', 'u32', [5, 5, 5, 5]), out('f → s', 'i32', [-3, 300])]),
    build('A|bad', [out('f → m', 'u32', [5, 6, 5, 5]), out('f → s', 'i32', [-3, 300])]),
  ];
  const specs = new Map([
    ['f → m', { tol: { kind: 'exact' }, type: 'u8', bytes: true, expect: [5], enumElems: 4, func: 'f' }],
    ['f → s', { tol: { kind: 'exact' }, type: 'u8', bytes: true, expect: [-3, 300], enumElems: 2, func: 'f' }],
  ]);
  const c = O.consistency(builds, 'A|gcc', specs);
  assert.equal(c.cells.get('A|clang').cls, 'same', 'te same wartości, inny rozmiar elementu');
  assert.equal(c.cells.get('A|bad').cls, 'int');
  for (const k of ['A|gcc', 'A|clang'])
    assert.deepEqual(
      [...c.checks.cells.get(k).values()].map((x) => x.cls),
      ['same', 'same'],
      k,
    );
  assert.equal([...c.checks.cells.get('A|bad').values()][0].cls, 'int');
  // bez liczby elementów (enumElems -1) elementy z typem i tak są sprawdzane
  const unk = new Map([['f → m', Object.assign({}, specs.get('f → m'), { enumElems: -1 })]]);
  assert.equal(O.extraChecks([builds[1]], unk).cells.get('A|clang').get(0).cls, 'same');
});

test('enums with 8 bytes: i64/u64 outputs compare as integers, the expected value is checked in the type', () => {
  const O = CL.Outputs;
  const out = (name, type, values) => ({ name, type, values });
  const big = [1, 4294967296, -4294967297];
  const builds = [
    build('A|gcc', [out('f → s', 'i64', big), out('f → u', 'u64', [1, 2 ** 63])]),
    build('A|clang', [out('f → s', 'i64', big), out('f → u', 'u64', [1, 2 ** 63])]),
    build('A|bad', [out('f → s', 'i64', [1, 4294967296, -1]), out('f → u', 'u64', [1, 2 ** 63])]),
  ];
  const specs = new Map([
    ['f → s', { tol: { kind: 'exact' }, type: 'u8', bytes: true, expect: big, enumElems: 3, func: 'f' }],
    ['f → u', { tol: { kind: 'exact' }, type: 'u8', bytes: true, expect: [1, -(2 ** 63)], enumElems: 2, func: 'f' }],
  ]);
  const c = O.consistency(builds, 'A|gcc', specs);
  assert.equal(c.cells.get('A|clang').cls, 'same');
  assert.equal(c.cells.get('A|bad').cls, 'int');
  assert.equal(c.cells.get('A|bad').row.get(0).first, 2);
  // u64: -2^63 wpisane jako oczekiwana wartość to 2^63, jak przypisanie w C
  assert.deepEqual(
    [...c.checks.cells.get('A|gcc').values()].map((x) => x.cls),
    ['same', 'same'],
  );
});

// ---- printf / fopen in a real GCC build (newlib-nano), executed by the emulator
const HAVE_GCC = spawnSync('arm-none-eabi-gcc', ['--version'], { stdio: 'ignore' }).status === 0;
test(
  'printf and fopen/fprintf output is captured per build',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  () => {
    const rt = path.join(__dirname, '..', '..', 'runtime');
    const dir = tmpDir('cl-stdio-');
    fs.writeFileSync(
      path.join(dir, 'prog.c'),
      `#include <stdio.h>
#include "cl_harness.h"
int main(void)
{
  printf("start %d\\n", 42);
  FILE *f = fopen("wyniki.csv", "w");
  if (!f) cl_exit(1);
  for (int i = 0; i < 3; i++) fprintf(f, "%d;%.3f\\n", i, 0.5 * i);
  fclose(f);
  printf("koniec");
  fflush(stdout);
  cl_exit(0);
}
`,
    );
    const flags = ['-mcpu=cortex-m4', '-mthumb', '-mfloat-abi=hard', '-mfpu=fpv4-sp-d16', '-O2', '-ffunction-sections'];
    const r = spawnSync(
      'arm-none-eabi-gcc',
      [
        ...flags,
        '-DCL_SIM=1',
        '-I',
        rt,
        '-T',
        path.join(rt, 'cl_link.ld'),
        '-Wl,--gc-sections',
        '-nostartfiles',
        '--specs=nano.specs',
        '--specs=nosys.specs',
        '-u',
        '_printf_float',
        path.join(rt, 'cl_startup.c'),
        path.join(rt, 'cl_harness.c'),
        'prog.c',
        '-o',
        'p.elf',
      ],
      { cwd: dir, encoding: 'utf8' },
    );
    assert.equal(r.status, 0, r.stderr);
    const run = CL.Machine.run(CL.ELF.parseELF(fs.readFileSync(path.join(dir, 'p.elf'))), {
      core: CL.Timing.CORES.m4,
      maxIns: 40e6,
    });
    assert.equal(run.halted.kind, 'exit');
    assert.equal(run.halted.code, 0);
    const by = Object.fromEntries(run.files.map((f) => [f.name, f.text]));
    assert.equal(by.stdout, 'start 42\nkoniec');
    assert.equal(by['wyniki.csv'], '0;0.000\n1;0.500\n2;1.000\n');
  },
);
