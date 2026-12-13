'use strict';
// Optimisation suggestions: expected rules fire, every rewritten source still compiles and computes the same, profile
// hints, escaping and order; also the optimizer (budget, verification, ranking per core).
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

// ---------------------------------------------------------------- rewrites on code that used to break them
// Bugs found by building every rewrite of every example and of these cases (GCC and clang, M4 and M0) and comparing
// the outputs with the original in the emulator.
const EDGE = `#include <stdint.h>
typedef struct { int i; int k; } pt_t;
int total;
float inv_g;
static int peek(int v) { return v + total; }
void acc_call(const int *x, int n) { for (int i = 0; i < n; i++) total += peek(x[i]); }
void cnt(int *y, int n) { for (int i = 0; i < n; i++) { static int c; c++; y[i] = c; } }
void members(const pt_t *p, int *y, int n) { for (int i = 0; i < n; i++) y[i] = p[i].i * 2 + p[i].k; }
void divif(const float *x, float *y, int n, float g, int c) { if (c) for (int i = 0; i < n; i++) y[i] = x[i] / g; else y[0] = 0; }
void divd(const float *x, double *y, int n, double g) { for (int i = 0; i < n; i++) { float s = x[i]; y[i] = s / g; } }
uint16_t sum16(const uint16_t *x, int n) { uint16_t s = 7; for (int i = 0; i < n; i++) s += x[i] * 3u; return s; }
int8_t sum8(const int8_t *x, int n) { int8_t s = 0; for (int i = 0; i < n; i++) s -= x[i]; return s; }
int gn = 9;
static int step(int v) { gn--; return v * 2; }
void zero_lim(int *p, int n) { (void)n; for (int i = 0; i < p[0]; i++) p[i] = 0; }
int acc_lim(const int *x) { int s = 0; for (int i = 0; i < gn; i++) s += step(x[i]); return s; }
`;
const EDGE_MAIN = `
#include <stdio.h>
int main(void)
{
    int x[13], y[13] = {0}, z[13] = {0};
    pt_t p[13];
    float xf[13], yf[13];
    double yd[13];
    uint16_t u[13];
    int8_t b[13];
    for (int k = 0; k < 13; k++) {
        x[k] = 7 * k - 40; p[k].i = k; p[k].k = 3 - k; xf[k] = (float)(k * k); u[k] = (uint16_t)(60000 - k * 999); b[k] = (int8_t)(k * 37 - 100);
    }
    acc_call(x, 13);
    cnt(y, 13);
    members(p, z, 11);
    divif(xf, yf, 9, 4.0f, 1);
    divd(xf, yd, 9, 0.5);
    int pz[13];
    for (int k = 0; k < 13; k++) pz[k] = 5;
    zero_lim(pz, 13);
    int as = acc_lim(x);
    int ys = 0, zs = 0, ps = 0;
    for (int k = 0; k < 13; k++) { ys = ys * 31 + y[k]; zs = zs * 31 + z[k]; ps = ps * 31 + pz[k]; }
    printf("%d %d %d %.3f %.3f %u %d %d %d\\n", total, ys, zs, yf[8], yd[8], (unsigned)sum16(u, 13), (int)sum8(b, 13), ps, as);
    return 0;
}
`;
test('rewrites keep the meaning: members named like the loop variable, static locals, accumulators a call reads', () => {
  const out = run(EDGE, 'm4');
  const fnOut = (fn, rule) => out.find((s) => s.fn === fn && s.rule === rule);
  assert.ok(!out.some((s) => s.fn === 'acc_call' && s.rule === 'acc'), 'peek() reads the global accumulator');
  assert.ok(!out.some((s) => s.fn === 'cnt' && /^(acc|unroll)$/.test(s.rule)), 'one static c for all iterations');
  assert.match(fnOut('members', 'unroll').code, /p\[i \+ 1\]\.i \* 2 \+ p\[i \+ 1\]\.k;/, 'the member i stays i');
  const own = run(
    'int f(int *y, int n) { int s = 0; int *q = &s; for (int i = 0; i < n; i++) { s += y[i]; y[i] = *q; } return s; }\n',
    'm4',
  );
  assert.ok(!own.some((s) => s.rule === 'acc'), 'the address of the accumulator is taken');
  // division: a block when the loop is the body of if/else or follows a label, a free name, double stays double
  assert.match(
    fnOut('divif', 'recip').code,
    /if \(c\) \{ const float inv_g_ = 1\.0f \/ g;[^\n]*\nfor \([^;]*;[^;]*;[^)]*\) y\[i\] = x\[i\] \* inv_g_; \} else/,
  );
  assert.match(fnOut('divd', 'recip').code, /const double inv_g_ = 1\.0 \/ g;/);
  const wh = run(
    'void f(const float *x, float *y, int n, float g) { while (n-- > 4) for (int i = 0; i < n; i++) y[i] = x[i] / g; }\n',
    'm4',
  );
  assert.match(wh.find((s) => s.rule === 'recip').code, /while \(n-- > 4\) \{ const float inv_g = /);
});

test('loop limit read once per 4 iterations: not when the body writes what it reads, it is volatile or a call may change it', () => {
  const code = `#define N 16
enum { M = 8 };
volatile int vn;
int gn;
int step(int v);
void a1(int *p, int n) { for (int i = 0; i < p[0]; i++) p[i] = 0; }
void a2(int *p, const int *pn) { for (int i = 0; i < *pn; i++) p[i] = 0; }
void a3(int *y) { for (int i = 0; i < vn; i++) y[i] = 0; }
int a4(const int *x) { int s = 0; for (int i = 0; i < gn; i++) s += step(x[i]); return s; }
int a5(const int *x) { int s = 0; for (int i = 0; i < N; i++) s += step(x[i]); return s; }
int a6(const int *x, int n) { int s = 0; for (int i = 0; i < n * 2; i++) s += step(x[i]); return s; }
void a7(int *b, const int *a) { for (unsigned i = 0; i < sizeof(int[40]) / sizeof(a[0]); i++) b[i] = a[i] * 3; }
typedef struct { int n; } s_t;
void a9(s_t *p, int *y) { for (int i = 0; i < p->n; i++) y[i] = 0; }
volatile int va, vb;
void a10(volatile const int *reg, int *y, int n) { for (int i = 0; i < n; i++) y[i] = *reg; }
void a11(int *y) { for (int i = 0; i < vb; i++) y[i] = 0; }
`;
  const got = run(code, 'm4')
    .filter((s) => /^(acc|unroll)$/.test(s.rule))
    .map((s) => s.fn);
  assert.deepEqual(got.sort(), ['a10', 'a5', 'a6', 'a7'], 'n after a volatile parameter is not volatile, vb is');
});

test('float instead of double: own functions named like <math.h>, constants outside the float range', () => {
  const src = `typedef struct { float (*sqrt)(float); } ops_t;
static float round(float v) { return (float)(int)(v + 0.5f); }
float q(const float *x, int n, const ops_t *o) { float s = 0; for (int i = 0; i < n; i++) s += round(x[i] * 2.5) + o->sqrt(x[i]); return s * 1e39 + 1e-50 * s; }
`;
  const d = run(src, 'm4').find((s) => s.rule === 'double');
  assert.ok(d, 'the literal 2.5 is still a double');
  assert.match(d.code, /round\(x\[i\] \* 2\.5f\)/, 'own round() keeps its name');
  assert.match(d.code, /o->sqrt\(/, 'a member is not sqrt()');
  assert.match(d.code, /s \* 1e39 \+ 1e-50 \* s/, '1e39f would be inf and 1e-50f zero');
  assert.ok(!/roundf|sqrtf/.test(d.code));
  const mac = run('#define sqrt(v) ((v) * 0.5)\nfloat h(float v) { return sqrt(v) + 0.25; }\n', 'm4').find(
    (s) => s.rule === 'double',
  );
  assert.ok(!/sqrtf/.test(mac.code), 'a macro named sqrt is not sqrt()');
});

test('unswitch: not for a volatile flag, a register read through a pointer or a global pointer', () => {
  const src = `#include <stdint.h>
volatile int vmode;
int *gcfg;
#define REG (*(volatile uint32_t *)0x40000000u)
void sel_v(const float *x, float *y, int n) { for (int i = 0; i < n; i++) { if (vmode) y[i] = x[i] * 2.0f; else y[i] = x[i]; } }
void sel_r(volatile const uint32_t *reg, int *y, int n) { for (int i = 0; i < n; i++) { if (*reg & 1u) y[i] = 1; else y[i] = 2; } }
void sel_m(int *y, int n) { for (int i = 0; i < n; i++) { if (REG & 1u) y[i] = 1; else y[i] = 2; } }
void sel_g(int *y, int n) { for (int i = 0; i < n; i++) { if (gcfg[0]) y[i] = 1; else y[i] = 2; } }
void sel_l(const float *x, float *y, int n, int m) { for (int i = 0; i < n; i++) { if (m > 1) y[i] = x[i] * 2.0f; else y[i] = x[i]; } }
`;
  const fns = run(src, 'm4')
    .filter((s) => s.rule === 'unswitch')
    .map((s) => s.fn);
  assert.deepEqual(fns, ['sel_l']);
});

test('volatile: a pointer gets "* volatile", an extern declaration elsewhere means no automatic variant', () => {
  const files = [
    {
      name: 'kod.c',
      code: '#include "g.h"\nint *gp;\nint gv = 5;\nint deref(int n) { return (gp ? *gp : gv) + n; }\n',
    },
    { name: 'g.h', code: 'extern int gv;\n' },
  ];
  const out = CL.Suggest.analyze({ name: 'x', files }, { tests: '', core: 'm4' }).filter((s) => s.rule === 'volatile');
  const gp = out.find((s) => /„gp”/.test(s.title));
  assert.match(gp.code, /^int \*volatile gp;$/m);
  const gv = out.find((s) => /„gv”/.test(s.title));
  assert.equal(gv.code, null);
  assert.match(plain(gv), /extern w g\.h/);
});

test('restrict on float code names the rounding: vectorised loops may compute VMUL + VADD instead of VFMA', () => {
  const r = run(
    'void ax(const float *x, float *y, int n) { for (int i = 0; i < n; i++) y[i] += 2.0f * x[i]; }\n',
    'm55',
  );
  assert.match(plain(r.find((s) => s.rule === 'restrict')), /ostatnich bitach/);
  const i = run('void ax(const int *x, int *y, int n) { for (int i = 0; i < n; i++) y[i] += 2 * x[i]; }\n', 'm55');
  assert.doesNotMatch(plain(i.find((s) => s.rule === 'restrict')), /ostatnich bitach/);
});

test('edge rewrites give the same output as the original (host compiler)', { skip: !HOST_CC }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-edge-'));
  const exec = (code, tag) => {
    const src = path.join(dir, tag + '.c'),
      exe = path.join(dir, tag);
    fs.writeFileSync(src, code + EDGE_MAIN);
    const c = spawnSync(HOST_CC, ['-O1', '-fwrapv', '-w', '-o', exe, src], { encoding: 'utf8' });
    assert.equal(c.status, 0, tag + ': ' + c.stderr);
    return spawnSync(exe, [], { encoding: 'utf8' }).stdout;
  };
  const ref = exec(EDGE, 'ref');
  let n = 0;
  for (const core of ['m4', 'm0'])
    for (const s of run(EDGE, core)) {
      if (!s.code) continue;
      assert.equal(exec(s.code, `${core}_${s.rule}_${n++}`), ref, `${core} ${s.rule} ${s.fn}`);
    }
  assert.ok(n >= 6, `sprawdzono ${n} przepisań`);
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------------------------------------------------------------- optimizer: budget, verification, ranking per core
test('optimizer: builds stay within the budget, verification needs every output, ranking and Pareto per core', async (t) => {
  load(['app/runner.js', 'app/optimizer.js']);
  const O = CL.Optimizer,
    R = CL.Runner;
  const ex = CL.Examples.list.find((e) => e.id === 'dot');
  const keep = { S: CL.S, App: CL.App, helper: R.helper, bf: R.buildFragment };
  const built = [];
  // cycles: M7 needs half of M4; -O3 and unrolled code are faster, -Os slower; flash the other way round
  const cyc = (c) =>
    (({ m7: 500, m0: 3000 })[c.core] || 1000) *
    (/O3|Ofast/.test(c.opt) ? 0.8 : c.opt === 'Os' ? 1.3 : 1) *
    (c.lto ? 0.95 : 1);
  try {
    CL.S = {
      toolchain: null,
      coreId: 'm4',
      variants: [ex.variants[0]],
      bench: CL.Harness.migrateSpec(ex.bench),
      tests: ex.tests,
    };
    R.helper = {
      online: true,
      status: {
        toolchains: [{ id: 'gcc:1', kind: 'gcc', banner: 'gcc' }],
        default_toolchain: 'gcc:1',
        cmsis: { available: false },
      },
    };
    R.buildFragment = async (req, cs) => {
      const builds = [];
      for (const v of req) {
        assert.ok(Array.isArray(v.only), 'each variant lists its configurations');
        for (const c of cs) if (v.only.includes(c.id)) builds.push({ variant: v.id, config: c.id, ok: true, bytes: c });
      }
      built.push(builds.length);
      return { builds };
    };
    CL.App = {
      analyzeOne: (c) => ({
        run: {
          tests: [{ name: 't', pass: true }],
          outputs: [{ name: 'dot → wynik', type: 'f32', values: [1.5] }],
          benches: [{ cycles: cyc(c) }],
        },
        size: { flash: c.opt === 'Os' ? 900 : /O3|Ofast/.test(c.opt) ? 1400 : 1000 },
      }),
    };
    const res = await O.run({ level: 'full', goal: 'time', tol: 1e-4, cores: ['m4', 'm7', 'm33', 'm0'] }, null);
    const total = built.reduce((a, n) => a + n, 0);
    assert.equal(res.builds, total);
    assert.ok(total <= res.budget, `${total} buildów przy budżecie ${res.budget}`);
    // the best candidate is the best ratio to its own core's -O2, not the fastest core
    const best = res.ranking[0];
    assert.ok(res.ranking.every((e) => e.speedup <= best.speedup + 1e-12));
    for (const core of ['m4', 'm7', 'm33', 'm0'])
      assert.ok(
        res.pareto.some((e) => e.c.core === core),
        `Pareto front of ${core}`,
      );
    t.diagnostic(`buildy: ${total}/${res.budget}`);
  } finally {
    CL.S = keep.S;
    CL.App = keep.App;
    R.helper = keep.helper;
    R.buildFragment = keep.bf;
  }
  // verification: an output the reference has and the candidate lacks is a failure
  const ref = {
    run: {
      tests: [],
      outputs: [
        { name: 'a', type: 'f32', values: [1] },
        { name: 'b', type: 'f32', values: [2] },
      ],
    },
  };
  const cand = { run: { tests: [], outputs: [{ name: 'a', type: 'f32', values: [1] }] } };
  assert.equal(O.verify(ref, cand, 1e-4).ok, false);
  assert.equal(O.verify(ref, { run: { tests: [], outputs: ref.run.outputs } }, 0).ok, true);
  const short = {
    run: {
      tests: [],
      outputs: [
        { name: 'a', type: 'f32', values: [1] },
        { name: 'b', type: 'f32', values: [] },
      ],
    },
  };
  assert.equal(O.verify(ref, short, 1e-4).ok, false, 'fewer elements');
  // integers: no tolerance unless the configuration has -ffast-math flags
  const iref = { run: { tests: [], outputs: [{ name: 'n', type: 'i32', values: [1000000] }] } };
  const icand = (fast) => ({
    c: { fast },
    run: { tests: [], outputs: [{ name: 'n', type: 'i32', values: [1000001] }] },
  });
  assert.equal(O.verify(iref, icand(false), 1e-4).ok, false);
  assert.equal(O.verify(iref, icand(true), 1e-4).ok, true);
  // an inf in the reference does not hide a difference elsewhere
  const fref = { run: { tests: [], outputs: [{ name: 'y', type: 'f32', values: [Infinity, 1, 2] }] } };
  const fcand = { run: { tests: [], outputs: [{ name: 'y', type: 'f32', values: [Infinity, 1, 3] }] } };
  assert.equal(O.verify(fref, fcand, 1e-4).ok, false);
  assert.equal(O.verify(fref, { run: { tests: [], outputs: fref.run.outputs } }, 0).ok, true);
});

test('profile hint "FPU busy" names double on a core whose FPU computes it slowly (Cortex-M55), not only VDIV', () => {
  const prof = (core) => ({
    label: 'x',
    bench: 0,
    core,
    run: { cycles: 1000, benches: [{ id: 0, name: 'b', cycles: 1000, reasons: { 'fpu-busy': 500 }, profile: [] }] },
  });
  const tip = (core) =>
    plain(
      CL.Suggest.analyze({ name: 'x', files: [] }, { tests: '', core, prof: prof(core) }).find(
        (s) => s.rule === 'prof-fpu-busy',
      ),
    );
  const m55 = CL.Timing.CORES.m55;
  assert.match(tip('m55'), new RegExp(`VFMA\\.F64 ${m55.dpMacOcc}\\)`));
  assert.match(tip('m55'), /zamień na float/);
  assert.doesNotMatch(tip('m4'), /F64/, 'Cortex-M4F has no double on the FPU');
  assert.match(tip('m4'), /VFMA\/VMLA \(3 cykle\), VDIV\/VSQRT \(14 cykli\)/);
});

test('profile hints: names from the project are escaped in the HTML text; the title is plain text', () => {
  // views2.js wstawia why jako HTML, a tytuł przez esc(): nazwa w tytule bez encji, w treści tylko jako encje
  const prof = {
    label: 'A <img src=x onerror=alert(1)> & co',
    bench: 0,
    run: {
      cycles: 1000,
      benches: [
        {
          id: 0,
          name: 'b<1> & 2',
          cycles: 1000,
          reasons: { load: 400 },
          profile: [{ name: '__aeabi_dadd', self: 300 }],
        },
      ],
    },
  };
  const hints = run('int f(int a) { return a; }\n', 'm4', prof).filter((s) => /^prof-/.test(s.rule));
  assert.deepEqual(hints.map((s) => s.rule).sort(), ['prof-load', 'prof-soft']);
  for (const h of hints) {
    assert.ok(!h.why.includes('<img') && !h.why.includes('b<1>'), h.why);
    assert.ok(h.why.includes('A &lt;img src=x onerror=alert(1)&gt; &amp; co'), h.why);
    assert.ok(h.why.includes('b&lt;1&gt; &amp; 2'), h.why);
    assert.match(h.title, /benchmarku „b<1> & 2”/, 'no entities in a text that the view escapes again');
  }
});

test('suggestions are ordered by impact (errors and large gains first), then by line', () => {
  const rank = ['błąd', 'duży', 'ostrzeżenie', 'średni', 'mały', 'info'];
  for (const core of ['m0', 'm4', 'm7', 'm55']) {
    const out = CL.Suggest.analyze(EXTRA, { tests: '', core });
    assert.ok(out.length >= 3, core);
    for (let i = 1; i < out.length; i++) {
      const a = rank.indexOf(out[i - 1].impact),
        b = rank.indexOf(out[i].impact);
      assert.ok(a >= 0 && b >= 0, out[i].impact);
      assert.ok(
        a < b || (a === b && out[i - 1].line <= out[i].line),
        `${core}: ${out[i - 1].rule} before ${out[i].rule}`,
      );
    }
  }
});
