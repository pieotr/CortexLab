'use strict';
// Benchmark harness: arguments guessed from a function signature.
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js', 'app/runner.js', 'demo_data.js']);
const R = CL.Runner;

/** Guessed arguments of the only function in `code`, as { name: value or buffer length }. */
function guess(code) {
  const fn = CL.C.scanTop(code).funcs[0];
  const call = CL.Harness.guessSpec(fn);
  return Object.fromEntries(call.args.map((a) => [a.name, a.kind === 'buf' ? `[${a.len}]` : a.value]));
}

test('size parameters get N', () => {
  for (const name of ['n', 'len', 'N', 'blockSize', 'n_len', 'x_len', 'numSamples', 'num_samples', 'sample_count']) {
    assert.equal(guess(`void f(const float *x, int ${name}) {}`)[name], 'N', name);
  }
});

test('filter length parameters get 32 and size the coefficient and input buffers', () => {
  for (const name of ['taps', 'numTaps', 'c_len', 'h_len', 'coef_len', 'numCoeffs']) {
    assert.equal(guess(`void f(const float *x, int ${name}) {}`)[name], 32, name);
  }
  const fir = guess('void fir(const float *in, float *out, int n_len, const float *c, int c_len) {}');
  assert.deepEqual(fir, { in: '[n_len + c_len - 1]', out: '[N]', n_len: 'N', c: '[c_len]', c_len: 32 });
});

test('other integer parameters default to 1', () => {
  assert.equal(guess('void f(float *y, int mode) {}').mode, 1);
  assert.equal(guess('void f(float *y, int count_limit) {}').count_limit, 1);
});

test('opaque arguments hide constants and buffer addresses from LTO', () => {
  const fn = CL.C.scanTop('void fir(const float *x, float *y, int n, int taps) {}').funcs[0];
  const spec = { N: 64, seed: 1, calls: [CL.Harness.guessSpec(fn)] };
  const plain = CL.Harness.mainC(spec, [], []).code;
  assert.match(plain, /fir\(cl_0_x, cl_0_y, 64, 32\)/);
  spec.opaque = true;
  const opq = CL.Harness.mainC(spec, [], []).code;
  assert.match(opq, /volatile int32_t cl_0_n_v = 64;/);
  assert.match(opq, /float \*volatile cl_0_x_vp = cl_0_x;/);
  assert.match(opq, /fir\(cl_0_x_p, cl_0_y_p, cl_0_n, cl_0_taps\)/);
  assert.match(opq, /CL_OUTPUT\("fir → y", cl_0_y, 64/, 'outputs still read the real buffer');
});

// ---------------------------------------------------------------- measurements of one benchmark (runner.js)

/** Raw measurement as CL.Machine.run reports it (only the fields used by R.groupBenches). */
function raw(id, cycles, ins, irqIns) {
  return { id, name: 'f', cycles, ins, irqIns: irqIns || 0, nonPipe: 3 * cycles, ideal: cycles / 2, reasons: {} };
}

test('one measurement: single', () => {
  const run = R.groupBenches({ benches: [raw(0, 500, 300)] });
  const b = run.benches[0];
  assert.equal(b.kind, 'single');
  assert.equal(b.reps, 1);
  assert.equal(b.cycles, 500);
  assert.equal(b.cold, 500);
  assert.equal(b.warm, null);
  assert.equal(run.benchRuns.length, 1);
});

test('repetitions of the same call: cold first run, best warm run represents the benchmark', () => {
  // the same program path (300 instructions outside interrupt handlers), the 2nd run took one interrupt more
  const run = R.groupBenches({
    benches: [raw(0, 540, 300), raw(1, 90, 40), raw(0, 520, 330, 30), raw(0, 505, 300), raw(1, 80, 40)],
  });
  const [b, c] = run.benches;
  assert.equal(b.kind, 'repeat');
  assert.equal(b.reps, 3);
  assert.equal(b.repIndex, 2);
  assert.equal(b.cycles, 505);
  assert.equal(b.cold, 540);
  assert.equal(b.warm, 505);
  assert.equal(b.warmAvg, (520 + 505) / 2);
  assert.deepEqual([b.min, b.max, b.total], [505, 540, 1565]);
  assert.equal(b.pipe.cold, 540);
  assert.equal(b.pipe.warm, 505);
  assert.deepEqual(
    b.runs.map((x) => x.cycles),
    [540, 520, 505],
  );
  assert.equal(c.kind, 'repeat');
  assert.equal(c.cycles, 80);
});

test('measurements of different data (another program path): median run, not the fastest one', () => {
  const run = R.groupBenches({
    benches: [raw(0, 900, 500), raw(0, 300, 150), raw(0, 700, 400), raw(0, 100, 50), raw(0, 500, 300)],
  });
  const b = run.benches[0];
  assert.equal(b.kind, 'samples');
  assert.equal(b.cycles, 500, 'median of 900, 300, 700, 100, 500');
  assert.equal(b.ins, 300, 'every field comes from the same (median) run');
  assert.equal(b.repIndex, 4);
  assert.equal(b.warm, null);
  assert.equal(b.avg, 500);
  assert.deepEqual([b.min, b.max], [100, 900]);
});

test('pipeline trace and the comparison without interrupts replay the analysed run', () => {
  const bytes = zlib.gunzipSync(Buffer.from(CL.DEMO.examples.irq.builds['A|O2'], 'base64'));
  const core = CL.Timing.CORES.m4;
  const irq = { sources: [{ handler: 'TIM2_IRQHandler', period: 900, prio: 1 }], window: 'bench' };
  const a = R.analyze(bytes, core, { irq });
  const b = a.run.benches[0];
  assert.ok(b.irq > 0, 'interrupts inside the benchmark');
  const t = R.trace(a.elf, core, b.id, 1e6).benches[0];
  assert.equal(t.cycles, b.cycles, 'trace run = analysed run (with interrupts)');
  assert.ok(
    t.trace.some((e) => e.ins.cls === 'exc'),
    'interrupt entries in the trace',
  );
  assert.equal(t.trace.filter((e) => !e.h && e.a >= 0).length, b.ins, 'measured instructions in the trace');
  const n = R.withoutIrq(a.elf, core).benches[0];
  assert.equal(n.irq, 0);
  assert.ok(n.cycles < b.cycles);
  assert.equal(n.kind, b.kind);
});

// Zastępcze __SMLAD/__SMUAD/__QADD16 z cl_harness.h (rdzenie bez DSP) liczą jak instrukcja:
// suma iloczynów 16×16 modulo 2^32, bez UB z przepełnienia int (C11 6.5 p5); 0x8000·0x8000 dwa razy
// to 2^31, czyli już poza int.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOST_CC = ['cc', 'clang', 'gcc'].find((c) => spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0);
const UBSAN =
  HOST_CC &&
  (() => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'clh-'));
    fs.writeFileSync(path.join(d, 'u.c'), 'int main(void){return 0;}\n');
    return spawnSync(HOST_CC, ['-fsanitize=undefined', path.join(d, 'u.c'), '-o', path.join(d, 'u')]).status === 0;
  })();

test(
  'C fallbacks of the DSP intrinsics wrap like the instruction, without signed overflow',
  { skip: !UBSAN && 'no host C compiler with -fsanitize=undefined' },
  () => {
    const vals = [0, 1, 0x7fff, 0x8000, 0xffff, 0x1234, 0xedcb];
    const words = [];
    for (const lo of vals) for (const hi of vals) words.push(((hi << 16) | lo) >>> 0);
    const s16 = (v) => (v & 0x8000 ? (v & 0xffff) - 0x10000 : v & 0xffff);
    const sat = (v) => Math.max(-32768, Math.min(32767, v));
    const ref = (x, y, acc) => {
      const p = s16(x) * s16(y) + s16(x >>> 16) * s16(y >>> 16);
      const q = ((sat(s16(x) + s16(y)) & 0xffff) | ((sat(s16(x >>> 16) + s16(y >>> 16)) & 0xffff) << 16)) >>> 0;
      return [(p + acc) >>> 0, p >>> 0, q].map((v) => (v >>> 0).toString(16)).join(' ');
    };
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'clh-'));
    const list = words.map((w) => `0x${w.toString(16)}u`).join(',');
    fs.writeFileSync(
      path.join(d, 't.c'),
      `#include <stdio.h>\n#include "cl_harness.h"\nstatic const uint32_t W[] = {${list}};\n` +
        'int main(void) { unsigned n = sizeof W / sizeof W[0];\n' +
        '  for (unsigned i = 0; i < n; i++) for (unsigned j = 0; j < n; j++)\n' +
        '    printf("%x %x %x\\n", (unsigned)__SMLAD(W[i], W[j], 0x7fffffffu), (unsigned)__SMUAD(W[i], W[j]), (unsigned)__QADD16(W[i], W[j]));\n' +
        '  return 0; }\n',
    );
    const exe = path.join(d, 't');
    const cc = spawnSync(
      HOST_CC,
      [
        '-O1',
        '-fsanitize=undefined',
        '-fno-sanitize-recover=all',
        '-I',
        path.join(__dirname, '..', '..', 'runtime'),
        path.join(d, 't.c'),
        '-o',
        exe,
      ],
      { encoding: 'utf8' },
    );
    assert.equal(cc.status, 0, cc.stderr);
    const run = spawnSync(exe, [], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const got = run.stdout.trim().split('\n');
    let k = 0;
    for (const x of words)
      for (const y of words) assert.equal(got[k++], ref(x, y, 0x7fffffff), `x=${x.toString(16)} y=${y.toString(16)}`);
  },
);
