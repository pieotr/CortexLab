'use strict';
// Optimisation suggestions: expected rules fire, and every rewritten source still compiles.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js', 'app/examples.js', 'app/pipeline.js', 'app/suggest.js']);

const RUNTIME = path.join(__dirname, '..', '..', 'runtime');
const HAVE_CLANG = spawnSync('clang', ['--version'], { stdio: 'ignore' }).status === 0;

const EXTRA = {
  name: 'extra',
  files: [
    {
      name: 'k.c',
      code: `#include <stdint.h>
int mode_flag;
void scale(const float *x, float *y, int n, float g)
{
    for (int i = 0; i < n; i++) {
        y[i] = x[i] / g + 0.25;
    }
}
void sel(const float *x, float *y, int n)
{
    for (int i = 0; i < n; i++) {
        if (mode_flag > 1) y[i] = x[i] * 2.0f;
        else y[i] = x[i];
    }
}
int32_t mac(const int16_t *a, const int16_t *b, int n)
{
    int32_t s = 0;
    for (int i = 0; i < n; i++) s += (int32_t)a[i] * b[i];
    return s;
}
`,
    },
  ],
};

function variants() {
  return [...CL.Examples.list.map((e) => Object.assign({}, e.variants[0], { tests: e.tests })), EXTRA];
}

test('rules detect the patterns they are written for', () => {
  const rules = new Set(CL.Suggest.analyze(EXTRA, { tests: '' }).map((s) => s.rule));
  for (const rule of ['recip', 'double', 'unswitch', 'smlad', 'restrict', 'volatile']) assert.ok(rules.has(rule), rule);
});

const plain = (s) => s.why.replace(/<[^>]+>/g, '');
const run = (code, core, prof) =>
  CL.Suggest.analyze({ name: 'x', files: [{ name: 'k.c', code }] }, { tests: '', core, prof });

test('advice follows the core: SMLAD only with the DSP extension, cycle counts from the core model', () => {
  const on = (core) => CL.Suggest.analyze(EXTRA, { tests: '', core });
  const m0 = on('m0');
  assert.ok(!m0.some((s) => s.rule === 'smlad'), 'Cortex-M0 has no SMLAD');
  assert.ok(!m0.some((s) => s.rule === 'acc'), 'extra accumulators spill on Cortex-M0');
  assert.ok(!m0.some((s) => s.rule === 'restrict'), 'no measurable gain on Cortex-M0');
  assert.match(plain(m0.find((s) => s.rule === 'recip')), /nie ma FPU: dzielenie float to funkcja __aeabi_fdiv/);
  assert.match(m0.find((s) => s.rule === 'double').title, /double jest wolniejsze/);
  const m4 = on('m4');
  assert.equal(m4.find((s) => s.rule === 'smlad').impact, 'duży');
  assert.match(plain(m4.find((s) => s.rule === 'recip')), /VDIV\.F32 na Cortex-M4F zajmuje FPU na 14 cykli/);
  assert.match(m4.find((s) => s.rule === 'double').title, /FPU Cortex-M4F liczy tylko float/);
  const m7 = on('m7');
  assert.match(plain(m7.find((s) => s.rule === 'recip')), /na Cortex-M7 zajmuje FPU na 16 cykli/);
  assert.match(plain(m7.find((s) => s.rule === 'double')), /liczy double sprzętowo, ale wolniej: VMUL\.F64/);
  const m55 = on('m55').find((s) => s.rule === 'smlad');
  assert.equal(m55.impact, 'średni', 'clang vectorises this loop with Helium');
  assert.match(plain(m55), /VMLAVA/);
  // the same default as before without a core: Cortex-M4F
  assert.deepEqual(
    CL.Suggest.analyze(EXTRA, { tests: '' }).map((s) => s.rule + s.impact),
    m4.map((s) => s.rule + s.impact),
  );
});

test('accumulator rule: chain latency of the core, no rewrite where it does not pay', () => {
  const dot = `float dot(const float *a, const float *b, int n)
{
    float s = 0.0f;
    for (int i = 0; i < n; i++) s += a[i] * b[i];
    return s;
}
`;
  const m4 = run(dot, 'm4').find((s) => s.rule === 'acc');
  assert.match(plain(m4), /VFMA daje wynik po 4 cyklach i zajmuje FPU na 3 cykle/);
  assert.match(plain(run(dot, 'm7').find((s) => s.rule === 'acc')), /FPU przyjmuje nową instrukcję co cykl/);
  const four = `float dot4(const float *a, const float *b, int n)
{
    float s0 = 0.0f, s1 = 0.0f, s2 = 0.0f, s3 = 0.0f;
    for (int i = 0; i < n; i += 4) { s0 += a[i] * b[i]; s1 += a[i + 1] * b[i + 1]; s2 += a[i + 2] * b[i + 2]; s3 += a[i + 3] * b[i + 3]; }
    return s0 + s1 + s2 + s3;
}
`;
  assert.ok(!run(four, 'm4').some((s) => s.rule === 'acc'), 'four independent chains already');
  const short = `#define TAPS 4
float tap(const float *c, const float *x)
{
    float s = 0.0f;
    for (int k = 0; k < TAPS; k++) s += c[k] * x[k];
    return s;
}
`;
  assert.ok(
    !run(short, 'm4').some((s) => s.rule === 'acc' || s.rule === 'unroll'),
    'the compiler unrolls 4 trips itself',
  );
  const dbl = `float rms(const float *x, int n)
{
    float s = 0.0f;
    for (int i = 0; i < n; i++) s += x[i] * x[i] * 0.5;
    return s;
}
`;
  assert.ok(
    !run(dbl, 'm4').some((s) => s.rule === 'acc'),
    'the sum is double (software on M4): the double rule covers it',
  );
  assert.ok(run(dbl, 'm4').some((s) => s.rule === 'double'));
});

test('no rewrite that changes behaviour or cannot help', () => {
  const alias = `void conv(const short *in, float *out, int n)
{
    for (int i = 0; i < n; i++) out[i] = in[i] * 0.5f;
}
void copy(const float *in, float *out, int n)
{
    for (int i = 0; i < n; i++) out[i] = in[i] * 0.5f;
}
`;
  const r = run(alias, 'm7').filter((s) => s.rule === 'restrict');
  assert.deepEqual(
    r.map((s) => s.fn),
    ['copy'],
    'short and float cannot alias under strict aliasing',
  );
  const sw = `int mode;
float f(float v);
void a(const float *x, float *y, int n)
{
    for (int i = 0; i < n; i++) {
        if (mode > 1) y[i] = f(x[i]);
        else y[i] = x[i];
    }
}
void b(const float *x, float *y, int n)
{
    for (int i = 0; i < n; i++) {
        if (mode > 1) y[i] = x[i] * 2.0f;
        else y[i] = x[i];
    }
}
`;
  assert.deepEqual(
    run(sw, 'm4')
      .filter((s) => s.rule === 'unswitch')
      .map((s) => s.fn),
    ['b'],
    'f() may change the global mode',
  );
  const ld = `float g(float x)
{
    return x * 0.5 + (float)1.0L;
}
`;
  const d = run(ld, 'm4').find((s) => s.rule === 'double');
  assert.ok(d && /x \* 0\.5f \+ \(float\)1\.0L;/.test(d.code), 'long double literal left alone');
  assert.match(plain(d), /^Literał 0\.5 bez sufiksu f ma typ double\./, 'names the literal found, not a stock example');
  assert.match(plain(d), /Poprawka: 0\.5f\./);
});

test('profile hints describe the selected benchmark, the whole run only without one', () => {
  const prof = {
    label: 'A · M4F -O2',
    bench: 1,
    run: {
      cycles: 100000,
      funcs: [{ name: '__aeabi_dmul', self: 40000 }],
      summary: { reasons: { load: 30000 } },
      benches: [
        { id: 0, name: 'b0', cycles: 10000, reasons: { branch: 3000 }, profile: [{ name: 'f', self: 10000 }] },
        {
          id: 1,
          name: 'b1',
          cycles: 20000,
          reasons: { 'fpu-busy': 6000 },
          profile: [
            { name: '__aeabi_dadd', self: 5000 },
            { name: 'f', self: 15000 },
          ],
        },
      ],
    },
  };
  const h = run('int f(int a) { return a; }\n', 'm4', prof);
  const soft = h.find((s) => s.rule === 'prof-soft');
  assert.match(soft.title, /^25% cykli benchmarku „b1”/, 'share of the benchmark window, not of the run');
  assert.match(plain(soft), /__aeabi_dadd/);
  assert.doesNotMatch(plain(soft), /__aeabi_dmul/, 'start-up and tests are outside the window');
  assert.match(h.find((s) => s.rule === 'prof-fpu-busy').title, /^30% cykli benchmarku „b1”/);
  const whole = run('int f(int a) { return a; }\n', 'm4', { ...prof, run: { ...prof.run, benches: [] } });
  assert.match(whole.find((s) => s.rule === 'prof-soft').title, /całego przebiegu programu/);
  assert.match(plain(whole.find((s) => s.rule === 'prof-load')), /cały przebieg programu/);
});

test('every suggested rewrite compiles for Cortex-M4', { skip: !HAVE_CLANG && 'clang not available' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-suggest-'));
  for (const v of variants()) {
    for (const s of CL.Suggest.analyze(v, { tests: v.tests || '' })) {
      if (!s.code) continue;
      const src = path.join(dir, 'sg.c');
      fs.writeFileSync(src, '#include "cl_harness.h"\n' + s.code);
      const res = spawnSync(
        'clang',
        [
          '--target=arm-none-eabi',
          '-mcpu=cortex-m4',
          '-mthumb',
          '-mfloat-abi=hard',
          '-mfpu=fpv4-sp-d16',
          '-O2',
          '-ffreestanding',
          '-I',
          RUNTIME,
          '-I',
          path.join(RUNTIME, 'clang', 'include'),
          '-c',
          src,
          '-o',
          path.join(dir, 'sg.o'),
        ],
        { encoding: 'utf8' },
      );
      assert.equal(res.status, 0, `[${v.name}] ${s.rule}: ${res.stderr}`);
    }
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------------------------------------------------------------- rewrites keep the results of the original code
const KEEP = `#include <stdint.h>
int total;
void acc_global(const int *x, int n)
{
    for (int i = 0; i < n; i++) total += x[i] * 1000003;
}
int outer_i(const int *x, int *y, int n)
{
    int i;
    for (i = 0; i < n; i++) y[i] = x[i] * 3;
    return i;
}
int32_t dotu(const int16_t *a, const int16_t *b, int n)
{
    int32_t s = 0;
    for (int i = 0; i < n; i++) s += (uint16_t)a[i] * (uint16_t)b[i];
    return s;
}
void shrink(int *y, int n)
{
    for (int i = 0; i < n; i++) {
        y[i] = n;
        n--;
    }
}
`;
const KEEP_MAIN = `
#include <stdio.h>
int main(void)
{
    int x[23], y[23] = {0};
    int16_t a[23], b[23];
    for (int k = 0; k < 23; k++) { x[k] = 7 * k - 40; a[k] = (int16_t)(k * 3001 - 30000); b[k] = (int16_t)(-k * 977); }
    acc_global(x, 23);
    int r = outer_i(x, y, 21);
    int32_t d = dotu(a, b, 23);
    int z[23] = {0};
    shrink(z, 23);
    int zs = 0;
    for (int k = 0; k < 23; k++) zs = zs * 31 + z[k];
    printf("%d %d %d %ld %d\\n", total, r, y[20], (long)d, zs);
    return 0;
}
`;
test('rewrites keep the types and values of the original code (static checks)', () => {
  const out = run(KEEP, 'm4');
  const acc = out.find((s) => s.rule === 'acc' && s.fn === 'acc_global');
  assert.ok(acc, 'global accumulator found');
  assert.match(acc.code, /\bint total1 = 0, total2 = 0, total3 = 0;/, 'partial sums of an int are int, not float');
  const un = out.find((s) => s.rule === 'unroll' && s.fn === 'outer_i');
  const body = un ? un.code.split('outer_i')[1].split('dotu')[0] : '';
  assert.ok(un && /\bi = 0;/.test(body) && !/\bint i = 0;/.test(body), 'no second "i" hiding the one returned');
  assert.ok(!out.some((s) => s.rule === 'smlad' && s.fn === 'dotu'), 'unsigned products are not SMLAD');
  assert.ok(!out.some((s) => s.fn === 'shrink' && /^(unroll|acc)$/.test(s.rule)), 'the limit changes in the body');
});

const HOST_CC = spawnSync('cc', ['--version'], { stdio: 'ignore' }).status === 0 ? 'cc' : HAVE_CLANG ? 'clang' : '';
test('rewrites keep the results: original and rewritten code give the same output', { skip: !HOST_CC }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-keep-'));
  const exec = (code, tag) => {
    const src = path.join(dir, tag + '.c'),
      exe = path.join(dir, tag);
    fs.writeFileSync(src, code + KEEP_MAIN);
    const c = spawnSync(HOST_CC, ['-O1', '-fwrapv', '-o', exe, src], { encoding: 'utf8' });
    assert.equal(c.status, 0, tag + ': ' + c.stderr);
    return spawnSync(exe, [], { encoding: 'utf8' }).stdout;
  };
  const ref = exec(KEEP, 'ref');
  let n = 0;
  for (const core of ['m4', 'm7', 'm33'])
    for (const s of run(KEEP, core)) {
      if (!s.code || /restrict/.test(s.rule)) continue;
      // the SMLAD rewrite uses the DSP intrinsic, not host code
      if (/__SMLAD/.test(s.code)) continue;
      assert.equal(exec(s.code, `${core}_${s.rule}_${n++}`), ref, `${core} ${s.rule} ${s.fn}`);
    }
  assert.ok(n >= 2, `sprawdzono ${n} przepisań`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('CMSIS-DSP replacements only for a function that is just the loop', () => {
  load(['app/optimizer.js']);
  const cand = (code) => CL.Optimizer.cmsisCandidates({ files: [{ name: 'k.c', code }] }).map((c) => c.fn);
  const pure = `float dot(const float *x, const float *y, int n)
{
    float s = 0.0f;
    for (int i = 0; i < n; i++) s += x[i] * y[i];
    return s;
}
void sc(const float *x, float *y, int n)
{
    for (int i = 0; i < n; i++) y[i] = x[i] * 0.5f;
}
`;
  assert.deepEqual(cand(pure), ['dot', 'sc']);
  const more = `float dot(const float *x, const float *y, int n)
{
    float s = 0.5f;
    for (int i = 0; i < n; i++) s += x[i] * y[i];
    return s;
}
float dot2(const float *x, const float *y, int n)
{
    float s = 0;
    for (int i = 0; i < n; i++) s += x[i] * y[i];
    return s * 2.0f;
}
void sc(const float *x, float *y, int n)
{
    y[0] = 1.0f;
    for (int i = 0; i < n; i++) y[i] = x[i] * 0.5f;
    y[n] = 2.0f;
}
`;
  assert.deepEqual(cand(more), [], 'another start value, a scaled result or other statements would be lost');
});

test('restrict: added in place, #if lines and comments in the parameter list stay, C++ gets __restrict', () => {
  const pp = `void mix(const float *x, /* gain table */ const float *g,
#ifdef WIDE
         double *y,
#else
         float *y,
#endif
         int n)
{
    for (int i = 0; i < n; i++) y[i] = x[i] * g[i];
}
`;
  const r = run(pp, 'm7').find((s) => s.rule === 'restrict');
  assert.ok(r, 'restrict suggested');
  assert.equal(
    r.code.split('{')[0],
    `void mix(const float *restrict x, /* gain table */ const float *restrict g,
#ifdef WIDE
         double *restrict y,
#else
         float *restrict y,
#endif
         int n)
`,
  );
  // tablica jako parametr i kwalifikator za gwiazdką
  const arr = `void sc(const float x[], float * const y, int n)
{
    for (int i = 0; i < n; i++) y[i] = x[i] * 0.5f;
}
`;
  const a = run(arr, 'm7').find((s) => s.rule === 'restrict');
  assert.match(a.code, /^void sc\(const float x\[restrict\], float \* const restrict y, int n\)/);
  // C++ nie zna „restrict”
  const cpp = CL.Suggest.analyze({ name: 'x', files: [{ name: 'k.cpp', code: arr }] }, { tests: '', core: 'm7' });
  assert.match(
    cpp.find((s) => s.rule === 'restrict').code,
    /^void sc\(const float x\[__restrict\], float \* const __restrict y, int n\)/,
  );
  // definicja K&R: bez przepisywania na prototyp
  const knr = `void cp(x, y, n) const float *x; float *y; int n;
{
    for (int i = 0; i < n; i++) y[i] = x[i] * 0.5f;
}
`;
  assert.ok(!run(knr, 'm7').some((s) => s.rule === 'restrict'));
  if (HAVE_CLANG)
    for (const code of [r.code, '#define WIDE\n' + r.code, a.code]) {
      const res = spawnSync('clang', ['--target=arm-none-eabi', '-mcpu=cortex-m7', '-fsyntax-only', '-x', 'c', '-'], {
        input: code,
        encoding: 'utf8',
      });
      assert.equal(res.status, 0, res.stderr);
    }
});
