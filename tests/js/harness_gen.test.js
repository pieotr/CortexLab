'use strict';
// Generator of the harness (harness.js, cparse.js) on code that used to give compile errors or wrong data:
// names built from parameter names, return types behind macros, C arithmetic in lengths and constants, K&R and
// other definitions the parser did not know, user globals named like libc functions, const and flexible array
// members, C++ files, user main(), reserved file names and the test table. End to end with GCC and clang.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js']);
const H = CL.Harness;

const fnOf = (files, name) => files.flatMap((f) => CL.C.scanTop(f.code).funcs).find((f) => f.name === name);
const specOf = (files, name) => H.guessSpec(fnOf(files, name), files);
const argOf = (call, name) => call.args.find((a) => a.name === name);
const kod = (code) => [{ name: 'kod.c', code }];
const setArg = (call, name, props) => Object.assign(argOf(call, name), props);

// ---------------------------------------------------------------- sources shared by unit and end-to-end tests
const NAMES_C = `void predict(const float *x, float *x_p, const float *n_v, int n, float *state, const float *state_init)
{ for (int i = 0; i < n; i++) { x_p[i] = x[i] + n_v[i]; state[i] = state_init[i] * 2.0f; } }
int pick(int n_v, int n) { return n_v * 100 + n; }`;
const DSP_H = `#ifndef DSP_H
#define DSP_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef float real_t;
typedef enum { M_A, M_B = 7 } mode_t;
void scale(const real_t *x, real_t *y, int n, mode_t m);
#ifdef __cplusplus
}
#endif
#endif
`;
const DSP_C = `#include "dsp.h"
void scale(const real_t *x, real_t *y, int n, mode_t m) { for (int i = 0; i < n; i++) y[i] = x[i] * (m == M_B ? 3.0f : 0.5f); }`;
const RET_C = `#define WITH_GAIN 1
#define RAMFUNC __attribute__((noinline))
#define API
static int add(int a, int b) { return a + b; }
static int sub(int a, int b) { return a - b; }
int (*getop(int k))(int, int) { return k ? add : sub; }
float gain(const float *x, int n
#ifdef WITH_GAIN
  , float g
#endif
#ifdef NO_SUCH
  , float h
#endif
) { float s = 0; for (int i = 0; i < n; i++) s += x[i]; return s * g; }
RAMFUNC double mean(const float *x, int n) { double s = 0; for (int i = 0; i < n; i++) s += x[i]; return s / n; }
API float twice(float v) { return 2 * v; }`;
const CONST_C = `#include <stdint.h>
typedef struct { const float gain; float off; } cfg_t;
typedef struct { const uint8_t id; float val; } item_t;
typedef struct { uint16_t n; float gain; float data[]; } pkt_t;
void scale(const cfg_t *cfg, float *y, int n) { for (int i = 0; i < n; i++) y[i] = cfg->gain * i + cfg->off; }
void upd(item_t *items, int n) { for (int i = 0; i < n; i++) items[i].val *= 2; }
float psum(const pkt_t *p) { float s = 0; for (int i = 0; i < p->n; i++) s += p->data[i] * p->gain; return s; }
item_t make(int k) { item_t r = { (uint8_t)k, k * 0.5f }; return r; }
float use(item_t it) { return it.val * it.id; }`;
const ARITH_C = `#define HALF (7/2)
#define PERM 010
#define COLS (9/2)
int shift(int k, int m) { return k * 100 + m; }
float msum(const float m[][COLS], int n) { float s = 0; for (int i = 0; i < n; i++) for (int j = 0; j < COLS; j++) s += m[i][j]; return s; }
void tail(const float *x, float *y, int n) { int h = n - n / 2; for (int i = 0; i < h; i++) y[i] = x[n / 2 + i]; }`;
const GLOBALS_C = `#include <stdint.h>
float x1, y1;
int index(const int *a, int n, int v) { for (int i = 0; i < n; i++) if (a[i] == v) return i; return -1; }
int log2(uint32_t x) { int r = -1; while (x) { x >>= 1; r++; } return r; }
void acc(const float *in, int n) { for (int i = 0; i < n; i++) { y1 += in[i]; x1 = in[i]; } }`;
const OWN_C = `typedef unsigned char uint8_t;
typedef unsigned int uint32_t;
uint32_t csum(const uint8_t *p, uint32_t n) { uint32_t s = 0; while (n--) s += *p++; return s; }
int main(void) { return (int)csum(0, 0); }`;
const CPP = `float dot(const float *a, const float *b, int n);
static float sq(float v) { return v * v; }
float dot(const float *a, const float *b, int n) { float s = 0; for (int i = 0; i < n; i++) s += a[i] * b[i]; return s; }
float norm2(const float *a, int n) { return dot(a, a, n) + sq(0); }
int over(int v) { return v; }
float over(float v) { return v; }
extern "C" int already(int v) { return v; }`;

// ---------------------------------------------------------------- unit tests (no compiler)
test('names made from parameter names do not collide (x / x_p, n_v / n, state / state_init)', () => {
  const files = kod(NAMES_C);
  const calls = [specOf(files, 'predict'), specOf(files, 'pick')];
  const vf = H.variantFiles({ id: 'A', files }, { N: 4, seed: 1, calls, opaque: true }, '', null);
  const main = vf.files['cl_main.c'];
  assert.match(main, /predict\(cl_0p_x, cl_0p_x_p, cl_0p_n_v, cl_0_n, cl_0p_state, cl_0p_state_init\)/);
  assert.match(main, /pick\(cl_1_n_v, cl_1_n\)/);
  // każda zmienna harnessu zadeklarowana raz
  const decl = [
    ...main.matchAll(/^\s*(?:static |CL_KEEP |const |volatile )*[\w ]+?[\s*]+(?:volatile\s+)?(cl_\w+)\s*(?:\[|=|;)/gm),
  ];
  const names = decl.map((m) => m[1]);
  assert.ok(names.length > 10, names.join(' '));
  assert.deepEqual(
    names.filter((n, i) => names.indexOf(n) !== i),
    [],
  );
  // nazwy wyjść dla użytkownika bez zmian
  assert.match(main, /CL_OUTPUT\("predict → x_p", cl_0_x_p, 4, 0\);/);
  assert.match(main, /CL_OUTPUT\("predict → state", cl_0_state, 4, 0\);/);
});

test('types behind extern "C" { … } guards of a header are seen (enum parameter, typedef buffers)', () => {
  const files = [
    { name: 'a.c', code: DSP_C },
    { name: 'dsp.h', code: DSP_H },
  ];
  const s = specOf(files, 'scale');
  assert.deepEqual(
    s.args.map((a) => [a.name, a.kind, a.type, a.supported]),
    [
      ['x', 'buf', 'f32', true],
      ['y', 'buf', 'f32', true],
      ['n', 'val', 'i32', true],
      ['m', 'val', 'i32', true],
    ],
  );
  assert.ok(argOf(s, 'm')._enum, 'enum mode_t z bloku extern "C"');
  const sc = CL.C.scanTop(DSP_H);
  assert.deepEqual(sc.typedefs, ['real_t', 'mode_t']);
});

test('return type: attribute macros, empty macros, [[…]] and _Noreturn are not the type', () => {
  const files = kod(`${RET_C}
#define EXPORT extern
[[gnu::noinline]] float half(float v) { return v / 2; }
_Noreturn void die(int c) { for (;;) {} }
EXPORT unsigned short top(int v) { return v; }`);
  const got = (n) => {
    const s = specOf(files, n);
    return [s._retKind, s.ret, s.retC];
  };
  assert.deepEqual(got('mean'), ['num', 'f64', 'double']);
  assert.deepEqual(got('twice'), ['num', 'f32', 'float']);
  assert.deepEqual(got('half'), ['num', 'f32', 'float']);
  assert.deepEqual(got('die'), ['void', null, 'void']);
  assert.deepEqual(got('top'), ['num', 'u16', 'unsigned short']);
  assert.equal(got('getop')[0], 'fnptr');
});

test('constants and lengths follow C: integer division, octal, hex, binary, chars, shifts, bit operators', () => {
  const files = kod(`#define HALF (7 / 2)
#define NEGD (-7 / 2)
#define MODV (-7 % 3)
#define OCT 010
#define HEX 0x1F
#define BIN 0b101
#define CH 'a'
#define NL '\\n'
#define SH (1u << 31)
#define NOT (~0u)
#define WRAP (0u - 1)
#define TER (3 > 2 ? 4 : 5)
#define FRAC (5 / 2.0)
#define BITS ((0xF0 & 0x3C) | 1 ^ 3)
#define CAST ((unsigned char)300)
#define BAD (1 / 0)
enum { E1 = HALF * 2, E2, E3 = 'b' - 'a' };
void f(float *x, int n) {}`);
  const c = H.constsOf(H.typeEnv(files));
  assert.deepEqual(
    [c.HALF, c.NEGD, c.MODV, c.OCT, c.HEX, c.BIN, c.CH, c.NL, c.SH, c.NOT, c.WRAP, c.TER, c.FRAC, c.BITS, c.CAST],
    [3, -3, -1, 8, 31, 5, 97, 10, 2147483648, 4294967295, 4294967295, 4, 2.5, 50, 44],
  );
  assert.deepEqual([c.E1, c.E2, c.E3], [6, 7, 1]);
  assert.ok(!('BAD' in c), 'dzielenie przez 0 nie daje liczby');
  assert.equal(H.evalLen('n - n/2', { n: 5 }), 3);
  assert.equal(H.evalLen('n % 3 + 010', { n: 5 }), 10);
  assert.equal(H.evalLen('(n << 2) >> 1', { n: 5 }), 10);
  assert.ok(Number.isNaN(H.evalLen('toString', {})), 'nazwy z Object.prototype nie są stałymi');
});

test('a scalar value names something cl_main.c sees: a macro yes, a parameter or struct member no', () => {
  const files = kod(`#define TAPS 8
typedef struct { int len; } cfg_t;
void fir(const float *x, float *y, int n, int taps) { for (int i = 0; i < n; i++) y[i] = x[i] * taps; }`);
  for (const [v, call, bad] of [
    ['TAPS', 'fir(cl_0_x, cl_0_y, 4, 8)', false],
    ['n', 'fir(cl_0_x, cl_0_y, 4, 0)', true],
    ['len', 'fir(cl_0_x, cl_0_y, 4, 0)', true],
  ]) {
    const s = specOf(files, 'fir');
    argOf(s, 'taps').value = v;
    const vf = H.variantFiles({ id: 'A', files }, { N: 4, seed: 1, calls: [s] }, '', null);
    assert.ok(vf.files['cl_main.c'].includes(call), `${v}: ${call}`);
    assert.equal(
      vf.problems.some((p) => p.includes(`„${v}”`)),
      bad,
      v,
    );
  }
});

test('K&R definitions, functions returning function pointers and #ifdef in parameter lists', () => {
  const files = kod(`${RET_C}
int sum(a, n)
  const int *a;
  int n;
{ int s = 0; while (n--) s += *a++; return s; }
double knr2(x, s) float x; short s; { return x * s; }
int after(int v) { return v; }`);
  assert.deepEqual(
    H.funcList(files).map((f) => f.name),
    ['getop', 'gain', 'mean', 'twice', 'sum', 'knr2', 'after'],
  );
  const sum = specOf(files, 'sum');
  assert.deepEqual(
    sum.args.map((a) => [a.name, a.kind, a.type]),
    [
      ['a', 'buf', 'i32'],
      ['n', 'val', 'i32'],
    ],
  );
  // parametry definicji K&R: typy po promocji (float → double, short → int), jak w wywołaniu bez prototypu
  assert.deepEqual(
    specOf(files, 'knr2').args.map((a) => [a.name, a.type]),
    [
      ['x', 'f64'],
      ['s', 'i32'],
    ],
  );
  // parametr z #ifdef NO_SUCH nie istnieje, ten z #ifdef WITH_GAIN tak
  assert.deepEqual(
    specOf(files, 'gain').args.map((a) => a.name),
    ['x', 'n', 'g'],
  );
  const hdr = H.userHeader(files);
  assert.ok(!hdr.includes('{'), `cl_user.h bez ciał funkcji:\n${hdr}`);
  assert.match(hdr, /^int sum\(const int \*a, int n\);$/m);
  assert.match(hdr, /^double knr2\(double x, int s\);$/m);
  assert.match(hdr, /^int \(\*getop\(int k\)\)\(int, int\);$/m);
  assert.match(hdr, /^#ifdef WITH_GAIN\n {2}, float g\n#endif$/m);
  assert.match(hdr, /^int after\(int v\);$/m);
});

test('testy.c includes <math.h> and <string.h> only for tests that use them, not for user names', () => {
  const files = kod(GLOBALS_C);
  const calls = [specOf(files, 'acc')];
  const pre = (tests) =>
    H.variantFiles({ id: 'A', files }, { N: 4, calls }, tests, null).files['testy.c'].split('#line')[0];
  const plain = pre('TEST(a) { int v[3] = { 5, 6, 7 }; EXPECT_EQ(index(v, 3, 7), 2); EXPECT_EQ(log2(16u), 4); }');
  assert.doesNotMatch(plain, /<math\.h>|<string\.h>/);
  assert.match(pre('TEST(b) { EXPECT_NEAR(fabsf(-2.0f), 2.0f, 1e-6f); }'), /#include <math\.h>\n#include "cl_user\.h"/);
  assert.match(pre('TEST(c) { EXPECT_EQ((int)strlen("ab"), 2); }'), /#include <string\.h>\n#include "cl_user\.h"/);
  assert.doesNotMatch(pre('TEST(d) { /* sqrtf */ EXPECT_EQ(1, 1); }'), /<math\.h>/, 'komentarz się nie liczy');
});

test('const members: filled and returned through memcpy; flexible array members are skipped', () => {
  const files = kod(CONST_C);
  const calls = ['scale', 'upd', 'psum', 'make', 'use'].map((n) => specOf(files, n));
  const vf = H.variantFiles({ id: 'A', files }, { N: 4, seed: 1, calls, opaque: true }, '', null);
  const main = vf.files['cl_main.c'];
  assert.doesNotMatch(main, /cl_0_cfg\[cl_i\]\.gain = |\.id = /, 'bez przypisania do pola const');
  assert.match(main, /__builtin_memcpy\(\(void \*\)&cl_0_cfg\[cl_i\]\.gain, &cl_x, sizeof cl_x\);/);
  assert.match(main, /__builtin_memcpy\(\(void \*\)&cl_1_items\[cl_i\]\.id, &cl_x, sizeof cl_x\);/);
  assert.match(main, /cl_2_p\[cl_i\]\.gain = /, 'zwykłe pole jak dotąd');
  assert.match(main, /\{ item_t cl_t = make\([^;]*\); __builtin_memcpy\(\(void \*\)&cl_ret, &cl_t, sizeof cl_t\); \}/);
  assert.match(main, /item_t cl_4o_it = \{ 0 \};/);
  assert.doesNotMatch(main, /\.data/, 'tablica elastyczna nie jest wypełniana');
});

test('own typedefs: q31_t keeps the user type, uint32_t comes from <stdint.h> and the file gets no harness include', () => {
  const q = kod(`typedef int q31_t;
typedef short q15_t;
q31_t qdot(const q31_t *a, const q15_t *b, int n) { long long s = 0; for (int i = 0; i < n; i++) s += (long long)a[i] * b[i]; return (q31_t)(s >> 15); }`);
  const qv = H.variantFiles({ id: 'A', files: q }, { N: 4, seed: 1, calls: [specOf(q, 'qdot')] }, '', null);
  assert.match(qv.files['cl_main.c'], /CL_KEEP q31_t cl_0_a\[4\]/);
  assert.match(qv.files['cl_main.c'], /CL_KEEP q15_t cl_0_b\[4\]/);
  const own = kod(OWN_C);
  const ov = H.variantFiles({ id: 'A', files: own }, { N: 4, seed: 1, calls: [specOf(own, 'csum')] }, '', null);
  assert.equal(ov.files['kod.c'], `#define main cl_user_main\n#line 1 "kod.c"\n${OWN_C}`);
  assert.doesNotMatch(ov.files['cl_user.h'], /typedef unsigned/);
  assert.match(ov.files['cl_user.h'], /pominięto typedef uint8_t/);
  assert.match(ov.files['cl_user.h'], /^uint32_t csum\(const uint8_t \*p, uint32_t n\);$/m);
  assert.doesNotMatch(ov.files['cl_user.h'], /\bmain\b/);
});

test('C++: functions C code calls get extern "C" (also the earlier declaration); overloads stay C++', () => {
  const files = [{ name: 'kod.cpp', code: CPP }];
  const calls = [specOf(files, 'dot'), specOf(files, 'already')];
  const vf = H.variantFiles(
    { id: 'A', files },
    { N: 4, calls },
    'TEST(t) { float a[2] = { 1, 2 }; EXPECT_NEAR(norm2(a, 2), 5.0f, 1e-6f); }',
    null,
  );
  const cpp = vf.files['kod.cpp'];
  assert.equal(cpp.split('\n')[1], '#line 1 "kod.cpp"', 'numery linii bez zmian');
  assert.match(cpp, /^extern "C" float dot\(const float \*a, const float \*b, int n\);$/m);
  assert.match(cpp, /^extern "C" float dot\(const float \*a, const float \*b, int n\) \{/m);
  assert.match(cpp, /^extern "C" float norm2\(/m, 'funkcja z testów');
  assert.match(cpp, /^static float sq\(/m);
  assert.match(cpp, /^int over\(int v\)/m);
  assert.match(cpp, /^extern "C" int already\(/m);
  assert.doesNotMatch(cpp, /extern "C" extern "C"/);
  const hdr = vf.files['cl_user.h'];
  assert.match(hdr, /^float dot\(const float \*a, const float \*b, int n\);$/m);
  assert.match(hdr, /^int already\(int v\);$/m);
  assert.doesNotMatch(hdr, /\bover\b/, 'przeciążeń nie da się zadeklarować w C');
});

test('user files with names of generated files are built as user_…, with their #include lines fixed', () => {
  const files = [
    { name: 'testy.c', code: '#include "cl_user.h"\nint helper(int v) { return v + K; }' },
    { name: 'cl_user.h', code: '#define K 3\n' },
  ];
  const vf = H.variantFiles(
    { id: 'A', files },
    { N: 4, calls: [specOf(files, 'helper')] },
    'TEST(a) { EXPECT_EQ(helper(1), 4); }',
    null,
  );
  assert.deepEqual(Object.keys(vf.files).sort(), [
    'cl_main.c',
    'cl_user.h',
    'testy.c',
    'user_cl_user.h',
    'user_testy.c',
  ]);
  assert.match(vf.files['user_testy.c'], /#line 1 "testy\.c"\n#include "user_cl_user\.h"\n/);
  assert.match(vf.files['testy.c'], /TEST\(a\)/);
  assert.match(vf.files['cl_user.h'], /#include "user_cl_user\.h"/);
  assert.ok(vf.problems.some((p) => /testy\.c → user_testy\.c/.test(p)));
});

test('the test table lives in testy.c: weak entries, tests left out by #if are skipped, not a link error', () => {
  const files = kod('int helper(int v) { return v + 1; }');
  const tests = 'TEST(a) { EXPECT_EQ(helper(1), 2); }\n#if 0\nTEST(b) { EXPECT_EQ(1, 2); }\n#endif\nTEST(a) {}\n';
  const vf = H.variantFiles({ id: 'A', files }, { N: 4, calls: [specOf(files, 'helper')] }, tests, null);
  assert.deepEqual(vf.tests, ['a', 'b']);
  const t = vf.files['testy.c'];
  assert.match(t, /void cl_test_b\(void\) __attribute__\(\(weak\)\);/);
  assert.match(
    t,
    /const cl_test_t cl_test_list\[\] = \{\n {2}\{ "a", cl_test_a \},\n {2}\{ "b", cl_test_b \}\n\};\nconst int cl_test_count = 2;\n#line 1 "testy\.c"\n/,
  );
  const main = vf.files['cl_main.c'];
  assert.match(main, /extern const cl_test_t cl_test_list\[\];/);
  assert.match(main, /cl_run_tests\(cl_test_list, cl_test_count\);/);
  assert.doesNotMatch(main, /cl_test_a/, 'ręczny harness z cl_main.c widzi testy dopisane później');
  const none = H.variantFiles({ id: 'A', files }, { N: 4, calls: [] }, '', null).files['testy.c'];
  assert.match(none, /const cl_test_t cl_test_list\[1\] = \{ \{ 0, 0 \} \};\nconst int cl_test_count = 0;/);
});

test('impulse: first sample at the top of the range, the rest at 0 (or the bottom when 0 is outside)', () => {
  assert.deepEqual(H.genData('impulse', 4, 'u8', 1, 0, '', null), [126, 0, 0, 0]);
  assert.deepEqual(H.genData('impulse', 3, 'i16', 1, 0, '', null), [16383, 0, 0]);
  assert.deepEqual(H.genData('impulse', 3, 'u16', 1, 0, '', [10, 20]), [20, 10, 10]);
});

// ---------------------------------------------------------------- end to end: cortexlab.build (GCC, clang) + emulator
const ROOT = path.join(__dirname, '..', '..');
const HAVE_PY = spawnSync('python3', ['--version'], { stdio: 'ignore' }).status === 0;
const BUILD_PY = `
import json, sys
sys.path.insert(0, sys.argv[1])
from cortexlab import toolchains
from cortexlab.build import fragment_build
from cortexlab.jobs import Job
req = json.load(sys.stdin)
out = {}
for tc in toolchains.detect(force=True):
    if tc["kind"] in out or tc.get("problem"):
        continue
    job = Job("harness_gen")
    res = fragment_build(job, dict(req, toolchain=tc["id"]))
    out[tc["kind"]] = [dict(b, path=job.files.get((b.get("elf") or "").rsplit("/", 1)[-1])) for b in res["builds"]]
json.dump(out, sys.stdout)
`;

const f32 = (...v) => Array.from(new Float32Array(v));
/** Variants: files, calls (prepared), tests, expected outputs (name → values) and test results. */
const E2E = [
  {
    id: 'names',
    files: kod(NAMES_C),
    opaque: true,
    calls(files) {
      const p = specOf(files, 'predict');
      setArg(p, 'x', { fill: 'const', value: '1' });
      setArg(p, 'n_v', { fill: 'const', value: '2' });
      setArg(p, 'state_init', { fill: 'const', value: '3' });
      const k = specOf(files, 'pick');
      setArg(k, 'n_v', { value: 7 });
      setArg(k, 'n', { value: 3 });
      return [p, k];
    },
    out: { 'predict → x_p': f32(3, 3, 3, 3), 'predict → state': f32(6, 6, 6, 6), 'pick → wynik': [703] },
  },
  {
    id: 'cguard',
    files: [
      { name: 'a.c', code: DSP_C },
      { name: 'dsp.h', code: DSP_H },
    ],
    calls(files) {
      const s = specOf(files, 'scale');
      setArg(s, 'x', { fill: 'const', value: '1' });
      setArg(s, 'm', { value: 'M_B' });
      return [s];
    },
    out: { 'scale → y': f32(3, 3, 3, 3) },
  },
  {
    id: 'ret',
    files: kod(RET_C),
    calls(files) {
      const g = specOf(files, 'gain');
      setArg(g, 'x', { fill: 'const', value: '1' });
      setArg(g, 'g', { value: 2 });
      const m = specOf(files, 'mean');
      setArg(m, 'x', { fill: 'const', value: '0.75' });
      const t = specOf(files, 'twice');
      setArg(t, 'v', { value: 1.5 });
      return [g, m, t];
    },
    tests: 'TEST(fnptr) { EXPECT_EQ(getop(1)(2, 3), 5); EXPECT_EQ(getop(0)(2, 3), -1); }',
    out: { 'gain → wynik': f32(8), 'mean → wynik': [0.75], 'twice → wynik': f32(3) },
    passed: ['fnptr'],
  },
  {
    id: 'consts',
    files: kod(CONST_C),
    opaque: true,
    calls(files) {
      const c = ['scale', 'upd', 'psum', 'make', 'use'].map((n) => specOf(files, n));
      setArg(c[0], 'cfg', { fill: 'csv', csv: '0,0,0,64, 0,0,128,63' }); // gain = 2.0f, off = 1.0f
      setArg(c[2], 'p', { fill: 'zeros' });
      setArg(c[3], 'k', { value: 4 });
      setArg(c[4], 'it', { fill: 'csv', csv: '3,0,0,0, 0,0,0,64' }); // id = 3, val = 2.0f
      return c;
    },
    tests: 'TEST(math) { EXPECT_NEAR(fabsf(-2.0f), 2.0f, 1e-6f); }',
    out: {
      'scale → y': f32(1, 3, 5, 7),
      'psum → wynik': f32(0),
      'make → wynik': [4, 0, 0, 0, 0, 0, 0, 64],
      'use → wynik': f32(6),
    },
    passed: ['math'],
  },
  {
    id: 'arith',
    files: kod(ARITH_C),
    N: 5,
    calls(files) {
      const s = specOf(files, 'shift');
      setArg(s, 'k', { value: 'HALF' });
      setArg(s, 'm', { value: 'PERM' });
      const m = specOf(files, 'msum');
      setArg(m, 'm', { fill: 'const', value: '1' });
      const t = specOf(files, 'tail');
      setArg(t, 'x', { fill: 'const', value: '0.5' });
      setArg(t, 'y', { len: 'n - n/2' });
      return [s, m, t];
    },
    out: { 'shift → wynik': [308], 'msum → wynik': f32(20), 'tail → y': f32(0.5, 0.5, 0.5) },
  },
  {
    id: 'globals',
    files: kod(GLOBALS_C),
    calls: (files) => [specOf(files, 'acc')],
    tests: 'TEST(libc_names) { int a[3] = { 5, 6, 7 }; EXPECT_EQ(index(a, 3, 7), 2); EXPECT_EQ(log2(16u), 4); }',
    out: {},
    passed: ['libc_names'],
  },
  {
    // własne typy <stdint.h>, własny main() i plik o nazwie pliku generowanego; test wyłączony przez #if 0
    id: 'own',
    files: [{ name: 'testy.c', code: OWN_C }],
    calls(files) {
      const s = specOf(files, 'csum');
      setArg(s, 'p', { fill: 'const', value: '1' });
      return [s];
    },
    tests:
      'TEST(on) { uint8_t b[3] = { 1, 2, 3 }; EXPECT_EQ(csum(b, 3), 6); }\n#if 0\nTEST(off) { EXPECT_EQ(1, 2); }\n#endif\n',
    out: { 'csum → wynik': [4] },
    passed: ['on'],
  },
  {
    id: 'cpp',
    files: [{ name: 'kod.cpp', code: CPP }],
    calls(files) {
      const s = specOf(files, 'dot');
      setArg(s, 'a', { fill: 'const', value: '1' });
      setArg(s, 'b', { fill: 'const', value: '2' });
      return [s];
    },
    tests: 'TEST(cpp) { float a[2] = { 1, 2 }; EXPECT_NEAR(norm2(a, 2), 5.0f, 1e-6f); EXPECT_EQ(already(3), 3); }',
    out: { 'dot → wynik': f32(8) },
    passed: ['cpp'],
  },
];

test(
  'generated harness builds with GCC and clang and gives the expected outputs in the emulator',
  { skip: !HAVE_PY && 'python3 not available', timeout: 600e3 },
  (t) => {
    const variants = E2E.map((c) => {
      const calls = c.calls(c.files);
      const spec = { N: c.N || 4, seed: 1, calls, opaque: !!c.opaque };
      const vf = H.variantFiles({ id: c.id, files: c.files }, spec, c.tests || '', null);
      if (c.id !== 'own') assert.deepEqual(vf.problems, [], c.id);
      return { id: c.id, name: c.id, files: vf.files };
    });
    const configs = [
      { id: 'm4_O2', core: 'm4', opt: 'O2', lto: false, fpu: 'hard' },
      { id: 'm0_Oz_lto', core: 'm0', opt: 'Oz', lto: true, fpu: 'soft' },
    ];
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-harness-gen-'));
    const r = spawnSync('python3', ['-c', BUILD_PY, ROOT], {
      input: JSON.stringify({ variants, configs }),
      env: Object.assign({}, process.env, { CORTEXLAB_WORK: work }),
      maxBuffer: 1 << 27,
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    const res = JSON.parse(r.stdout);
    if (!Object.keys(res).length) return t.skip('no ARM toolchain found');
    t.diagnostic(`toolchains: ${Object.keys(res).join(', ')}`);
    for (const [kind, builds] of Object.entries(res)) {
      assert.equal(builds.length, variants.length * configs.length, kind);
      for (const b of builds) {
        const key = `${kind} ${b.variant}|${b.config}`;
        assert.ok(b.ok, `${key}: ${b.log}`);
        const c = E2E.find((x) => x.id === b.variant);
        const core = configs.find((x) => x.id === b.config).core;
        const run = CL.Machine.run(CL.ELF.parseELF(fs.readFileSync(b.path)), {
          maxIns: 20e6,
          core: CL.Timing.CORES[core],
        });
        assert.ok(run.ok, `${key}: ${JSON.stringify(run.halted)}`);
        assert.deepEqual(
          run.tests.map((x) => [x.name, x.pass]),
          (c.passed || []).map((n) => [n, true]),
          key,
        );
        const outs = Object.fromEntries(run.outputs.map((o) => [o.name, Array.from(o.values)]));
        for (const [name, want] of Object.entries(c.out)) assert.deepEqual(outs[name], want, `${key} ${name}`);
      }
    }
  },
);
