'use strict';
// Benchmark harness: arguments guessed from a function signature.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js']);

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
