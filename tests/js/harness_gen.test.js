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
// nazwy z <math.h>/<string.h>/<stdlib.h> w kodzie, a testy używają biblioteki C (fabsf, memset, <stdlib.h>)
const LIBC_C = `#include <stdint.h>
float x1, y1;
int j0 = 3;
int index(const int *a, int n, int v) { for (int i = 0; i < n; i++) if (a[i] == v) return i; return -1; }
float gamma(float g, float x) { return g * x; }
int log2(uint32_t x) { int r = -1; while (x) { x >>= 1; r++; } return r; }
int round(int v, int q) { return (v + q / 2) / q * q; }
int div(int a, int b) { return a / b; }
void filt(const float *in, float *out, int n) {
  for (int i = 0; i < n; i++) { float y = 0.5f * in[i] - 0.125f * y1; x1 = in[i]; y1 = y; out[i] = gamma(y, 2.0f) + (float)(j0 + log2(8u) + round(7, 4)); }
}`;
const LIBC_TESTS = `#include <stdlib.h>
TEST(libc) {
  int a[3] = { 4, 5, 6 };
  EXPECT_EQ(index(a, 3, 5), 1);
  EXPECT_EQ(log2(8u) + round(7, 4) + div(9, 2) + j0, 18);
  EXPECT_NEAR(fabsf(gamma(2.0f, -1.5f)), 3.0f, 0);
  char b[4];
  memset(b, 7, sizeof b);
  EXPECT_EQ(b[3], 7);
}`;
// własne typy <stdint.h> w nagłówku (GCC/newlib: uint32_t to unsigned long, clang: int32_t to int)
const TYPES_H = `#ifndef TYPES_H
#define TYPES_H
typedef unsigned char uint8_t;
typedef unsigned int uint32_t;
typedef long int32_t;
#endif
`;
const CSUM_C = `#include "types.h"
uint32_t csum(const uint8_t *p, int32_t n) { uint32_t s = 0; while (n--) s += *p++; return s; }`;
const ENUM_C = `typedef enum { LOW, MID = 5, HIGH } level_t;
typedef enum { NEG = -3, ZERO = 0, BIG = 300 } sv_t;
void classify(const float *x, level_t *out, int n) { for (int i = 0; i < n; i++) out[i] = x[i] > 0.5f ? HIGH : x[i] > -0.5f ? MID : LOW; }
sv_t sgn(const int *x, sv_t *out, int n) { for (int i = 0; i < n; i++) out[i] = x[i] < 0 ? NEG : x[i] > 0 ? BIG : ZERO; return out[0]; }`;
// nagłówek bez extern "C" dla plików C++ (przeciążenia tylko dla C++)
const DSP_NOC_H = `#ifndef DSP_H
#define DSP_H
typedef float real_t;
typedef enum { M_A, M_B = 7 } mode_t;
void scale(const real_t *x, real_t *y, int n, mode_t m);
extern float sum(const real_t *x, int n);
#ifdef __cplusplus
int over(int v);
float over(float v);
#endif
#endif
`;
const SCALE_CPP = `#include "dsp.h"
void scale(const real_t *x, real_t *y, int n, mode_t m) { for (int i = 0; i < n; i++) y[i] = x[i] * (m == M_B ? 3.0f : 0.5f); }
int over(int v) { return v; }
float over(float v) { return v; }
`;
const SUM_CPP = `#include "dsp.h"
float sum(const real_t *x, int n) { real_t t[4] = { 1, 2, 3, 4 }, u[4]; scale(t, u, 4, M_B); float s = u[3]; for (int i = 0; i < n; i++) s += x[i]; return s; }
`;
// struktury z enumem: GCC id@0 m@1 g@4 (8 bajtów), clang id@0 m@4 g@8 (12 bajtów); zagnieżdżone, tablice, pola bitowe
const REC_ENUM_C = `#include <stdint.h>
typedef enum { M_NEG = -2, M_OFF = 0, M_ON = 3, M_AUTO = 100 } mode_e;
typedef struct { uint8_t id; mode_e m; float g; } ch_t;
typedef mode_e pair_e[2];
typedef struct {
  int16_t v;
  ch_t ch[2];
  pair_e p[2];
  struct { mode_e a; uint8_t b; } in;
  const char *name;
  unsigned flag : 1;
  mode_e bm : 8;
  float tail;
} unit_t;
typedef struct { uint8_t id; float g; } plain_t;
void chans(ch_t *out, int n) { for (int i = 0; i < n; i++) { out[i].id = (uint8_t)(i + 1); out[i].m = (i & 1) ? M_ON : M_NEG; out[i].g = 0.5f * (float)i; } }
ch_t pick(int k) { ch_t c = { 9, k ? M_AUTO : M_OFF, 1.25f }; return c; }
void units(unit_t *res, int n) {
  for (int i = 0; i < n; i++) {
    unit_t *u = &res[i];
    u->v = (int16_t)(-100 * i);
    for (int j = 0; j < 2; j++) { u->ch[j].id = (uint8_t)(10 * i + j); u->ch[j].m = j ? M_AUTO : M_NEG; u->ch[j].g = 0.25f * (float)(i + j); }
    for (int a = 0; a < 2; a++) for (int b = 0; b < 2; b++) u->p[a][b] = (a + b + i) & 1 ? M_ON : M_NEG;
    u->in.a = M_AUTO; u->in.b = (uint8_t)(200 + i);
    u->name = "x"; u->flag = i & 1; u->bm = M_NEG; u->tail = -1.5f * (float)i;
  }
}
void plain(plain_t *out, int n) { for (int i = 0; i < n; i++) { out[i].id = (uint8_t)i; out[i].g = 2.0f; } }`;
// enumy z 8 bajtami (stała spoza 32 bitów): i64, u64, także w strukturze
const ENUM64_C = `#include <stdint.h>
typedef enum { S_ONE = 1, S_BIG = 0x100000000LL, S_NEG = -0x100000001LL } s64_e;
typedef enum { U_ONE = 1, U_TOP = 0x8000000000000000ULL } u64_e;
typedef struct { uint8_t k; s64_e e; } w_t;
void fill64(s64_e *out, int n) { for (int i = 0; i < n; i++) out[i] = i == 0 ? S_ONE : i == 1 ? S_BIG : S_NEG; }
void fillu(u64_e *out, int n) { for (int i = 0; i < n; i++) out[i] = (i & 1) ? U_TOP : U_ONE; }
void fillw(w_t *out, int n) { for (int i = 0; i < n; i++) { out[i].k = (uint8_t)i; out[i].e = (i & 1) ? S_NEG : S_BIG; } }`;
// własne typedef z <stdint.h> w nagłówku, który dołączają tylko testy (kod ma <stdint.h>)
const TYPES2_H = `#ifndef TYPES2_H
#define TYPES2_H
typedef unsigned char uint8_t;
typedef unsigned int uint32_t;
typedef long int32_t;
#define TWO 2
#endif
`;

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
  // y1 i log2 z kodu są też w <math.h> (log2 także jako makro): tam pod inną nazwą
  assert.match(
    pre('TEST(b) { EXPECT_NEAR(fabsf(-2.0f), 2.0f, 1e-6f); }'),
    /#define log2 cl_libc_log2\n#define y1 cl_libc_y1\n#include <math\.h>\n#undef log2\n#undef y1\n#include "cl_user\.h"/,
  );
  assert.match(
    pre('TEST(c) { EXPECT_EQ((int)strlen("ab"), 2); }'),
    /#define index cl_libc_index\n#include <string\.h>\n#undef index\n#include "cl_user\.h"/,
  );
  assert.doesNotMatch(pre('TEST(d) { /* sqrtf */ EXPECT_EQ(1, 1); }'), /<math\.h>/, 'komentarz się nie liczy');
  // kod bez nazw z biblioteki C: zwykłe #include jak dotąd
  const k = kod('void acc(const float *in, int n) { (void)in; (void)n; }');
  const t = H.variantFiles({ id: 'A', files: k }, { N: 4, calls: [specOf(k, 'acc')] }, 'TEST(e) { sqrtf(2); }', null);
  assert.match(t.files['testy.c'], /^#include "cl_harness\.h"\n#include <math\.h>\n#include "cl_user\.h"\n/);
});

test('C library names in the code: every generated file includes the header with those names changed', () => {
  // a.c dołącza <math.h> i <string.h>, b.c ma globalne y1, własne index, round i zmienną M_PI (każdy plik osobno jest
  // poprawny); testy same dołączają <stdlib.h>, a kod ma div
  const files = [
    {
      name: 'a.c',
      code: '#include <math.h>\n#include <string.h>\nfloat mag(const float *v, int n) { return sqrtf(v[0] * n); }',
    },
    {
      name: 'b.c',
      code: `${GLOBALS_C}\nint round(int v, int q) { return v / q * q; }\nconst float M_PI = 3.0f;\nint div(int a, int b) { return a / b; }`,
    },
  ];
  const vf = H.variantFiles(
    { id: 'A', files },
    { N: 4, calls: [specOf(files, 'mag'), specOf(files, 'acc')] },
    '#include <stdlib.h>\nTEST(t) { EXPECT_EQ(div(9, 2), 4); }',
    null,
  );
  const hdr = vf.files['cl_user.h'];
  const block = hdr.split('/* z pliku')[0];
  assert.match(
    block,
    /^#include <stddef\.h>\n\/\* CortexLab: <math\.h> bez nazw, które ma też kod \(M_PI, log2, round, y1\) \*\//m,
  );
  assert.match(
    block,
    /#define log2 cl_libc_log2\n#define round cl_libc_round\n#define y1 cl_libc_y1\n#include <math\.h>\n/,
  );
  assert.doesNotMatch(block, /#define M_PI/, 'makro z nagłówka: tylko #undef po nim');
  assert.match(block, /#include <math\.h>\n#undef M_PI\n#undef log2\n#undef round\n#undef y1\n/);
  assert.match(block, /#define index cl_libc_index\n#include <string\.h>\n#undef index\n/);
  assert.doesNotMatch(block, /stdlib/, 'cl_user.h nie dołącza <stdlib.h>');
  assert.match(hdr, /\/\* z pliku a\.c \*\/\n#include <math\.h>\n#include <string\.h>\n/, 'dołączenia kodu zostają');
  // testy.c: <stdlib.h> z testów najpierw, bez div (ich #include niczego już nie dodaje)
  assert.match(vf.files['testy.c'], /#define div cl_libc_div\n#include <stdlib\.h>\n#undef div\n#include "cl_user\.h"/);
  // nagłówek wariantu z <math.h> też się liczy, a bez kolizji nic się nie zmienia
  const viaHdr = [
    { name: 'm.h', code: '#pragma once\n#include <math.h>\nfloat mag(const float *v, int n);' },
    { name: 'a.c', code: '#include "m.h"\nfloat mag(const float *v, int n) { return sqrtf(v[0] * n); }' },
    { name: 'b.c', code: 'float y1;' },
  ];
  assert.match(H.userHeader(viaHdr), /#define y1 cl_libc_y1\n#include <math\.h>\n#undef y1\n/);
  assert.doesNotMatch(H.userHeader(viaHdr.slice(0, 2)), /cl_libc_/);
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

test('own <stdint.h> typedefs in a header: cl_user.h copies it without them, the file gets cl_harness.h only if it uses it', () => {
  const files = [
    { name: 'csum.c', code: CSUM_C },
    { name: 'types.h', code: TYPES_H },
  ];
  const vf = H.variantFiles(
    { id: 'A', files },
    { N: 4, calls: [specOf(files, 'csum')] },
    '#include "types.h"\nTEST(a) {}',
    null,
  );
  assert.equal(vf.files['csum.c'], `#line 1 "csum.c"\n${CSUM_C}`);
  assert.equal(vf.files['types.h'], TYPES_H, 'nagłówek bez zmian');
  const hdr = vf.files['cl_user.h'];
  assert.doesNotMatch(hdr, /#include "types\.h"|^typedef/m);
  assert.match(hdr, /types\.h: bez własnych typedef nazw z <stdint\.h>/);
  assert.match(hdr, /^uint32_t csum\(const uint8_t \*p, int32_t n\);$/m);
  assert.match(vf.files['testy.c'], /\/\* #include "types\.h" — już w cl_user\.h \*\//);
  // kod używa cl_harness.h (CL_NOINLINE): jest, a typy kodu mają w <stdint.h> inną nazwę
  const use = [{ name: 'csum.c', code: CSUM_C.replace('uint32_t csum', 'CL_NOINLINE uint32_t csum') }, files[1]];
  const uv = H.variantFiles({ id: 'A', files: use }, { N: 4, calls: [specOf(use, 'csum')] }, '', null);
  assert.match(
    uv.files['csum.c'],
    /^#define int32_t cl_std_int32_t\n#define uint32_t cl_std_uint32_t\n#define uint8_t cl_std_uint8_t\n#include "cl_harness\.h"\n#undef int32_t\n#undef uint32_t\n#undef uint8_t\n#line 1 "csum\.c"\n/,
  );
});

test('enum buffers go out as elements of the type the compiler chose (CL_ENUM_T), not as bytes', () => {
  const files = kod(ENUM_C);
  const calls = [specOf(files, 'classify'), specOf(files, 'sgn')];
  assert.ok(argOf(calls[0], 'out')._enum);
  const main = H.variantFiles({ id: 'A', files }, { N: 4, sets: 2, calls }, '', null).files['cl_main.c'];
  assert.match(main, /^#define CL_ENUM_T\(T\) \(sizeof\(T\) == 1 \? \(\(T\)-1 < 0 \? CL_T_I8 : CL_T_U8\) : \\$/m);
  assert.match(main, /CL_OUTPUT\(cl_on_0_0\[cl_s\], cl_0_out, 4, CL_ENUM_T\(level_t\)\);/);
  assert.match(main, /CL_OUTPUT\(cl_on_1_1\[cl_s\], cl_1_out, 4, CL_ENUM_T\(sv_t\)\);/);
  assert.match(
    main,
    /\{ int32_t cl_out = cl_ret; CL_OUTPUT\(cl_on_1_0\[cl_s\], &cl_out, 1, 1\); \}/,
    'wynik enum: i32',
  );
  const o = H.observed(calls[0]).find((x) => x.label === 'out');
  assert.equal(o.tol.kind, 'exact');
  const plain = kod('void f(const float *x, float *y, int n) { for (int i = 0; i < n; i++) y[i] = x[i]; }');
  const pm = H.variantFiles({ id: 'A', files: plain }, { N: 4, calls: [specOf(plain, 'f')] }, '', null);
  assert.doesNotMatch(pm.files['cl_main.c'], /CL_ENUM_T/);
});

test('enums with 8 bytes go out as i64/u64; type codes of the runtime match the emulator', () => {
  const files = kod(ENUM64_C);
  const main = H.variantFiles(
    { id: 'A', files },
    { N: 4, calls: [specOf(files, 'fill64'), specOf(files, 'fillu')] },
    '',
    null,
  ).files['cl_main.c'];
  assert.match(
    main,
    /^ {2}sizeof\(T\) == 8 \? \(\(T\)-1 < 0 \? CL_T_I64 : CL_T_U64\) : \(\(T\)-1 < 0 \? CL_T_I32 : CL_T_U32\)\)$/m,
  );
  assert.match(main, /CL_OUTPUT\("fill64 → out", cl_0_out, 4, CL_ENUM_T\(s64_e\)\);/);
  // CL_T_… z cl_harness.h: ten sam numer co typ wyjścia w emulatorze (machine.js)
  const h = fs.readFileSync(path.join(__dirname, '..', '..', 'runtime', 'cl_harness.h'), 'utf8');
  const codes = [...h.matchAll(/^#define CL_T_(\w+) +(\d+)$/gm)].map((m) => [m[1].toLowerCase(), Number(m[2])]);
  assert.equal(codes.length, 10);
  for (const [t, n] of codes) assert.equal(CL.Machine.OUT_TYPES[n], t, `CL_T_${t.toUpperCase()}`);
});

test('structures with an enum member go out member by member (layout of the compiler), others as masked bytes', () => {
  const files = kod(REC_ENUM_C);
  const calls = ['chans', 'pick', 'units', 'plain'].map((n) => specOf(files, n));
  assert.deepEqual(argOf(calls[0], 'out')._pack, [
    { k: 'raw', path: 'id' },
    { k: 'enum', path: 'm', dims: 0 },
    { k: 'raw', path: 'g' },
  ]);
  assert.ok(calls[1]._retPack, 'wynik: struktura z enumem');
  assert.equal(argOf(calls[3], 'out')._pack, undefined, 'bez enuma: bajty z maską jak dotąd');
  const pack = argOf(calls[2], 'res')._pack;
  assert.deepEqual(
    pack.map((x) => [x.k, x.path, x.dims || 0]),
    [
      ['raw', 'v', 0],
      ['rec', 'ch', 1],
      ['enum', 'p', 2],
      ['rec', 'in', 0],
      ['bits', 'flag', 0],
      ['bits', 'bm', 0],
      ['raw', 'tail', 0],
    ],
    'wskaźnik name pominięty, tablica tablic enumów (typedef) ma 2 wymiary',
  );
  const main = H.variantFiles({ id: 'A', files }, { N: 4, sets: 2, calls }, '', null).files['cl_main.c'];
  assert.match(
    main,
    /^static __attribute__\(\(unused\)\) size_t cl_put_e\(uint8_t \*d, size_t n, int64_t x, size_t k\)$/m,
  );
  // bufor na pola: rozmiar z sizeof pól (enum 4 bajty, 8 gdy enum ma 8), bez wypełnienia
  assert.match(
    main,
    /^static uint8_t cl_0pk_out\[4 \* \(sizeof cl_0_out\[0\]\.id \+ \(sizeof cl_0_out\[0\]\.m == 8 \? 8 : 4\) \+ sizeof cl_0_out\[0\]\.g\)\];$/m,
  );
  assert.match(
    main,
    /^static uint8_t cl_1pr\[sizeof \(\*\(ch_t \*\)0\)\.id \+ \(sizeof \(\*\(ch_t \*\)0\)\.m == 8 \? 8 : 4\) \+ /m,
  );
  assert.match(
    main,
    /cl_n = cl_put_e\(cl_pk, cl_n, \(int64_t\)cl_0_out\[cl_i\]\.m, sizeof cl_0_out\[cl_i\]\.m == 8 \? 8 : 4\);/,
  );
  assert.match(main, /CL_OUTPUT\(cl_on_0_0\[cl_s\], cl_0pk_out, sizeof cl_0pk_out, 7\);/);
  // wynik i wynik funkcji z pętli zestawów: pola z cl_ret
  assert.match(main, /cl_n = cl_put\(cl_pk, cl_n, \(const void \*\)&cl_ret\.g, sizeof cl_ret\.g\);/);
  assert.match(main, /CL_OUTPUT\(cl_on_1_0\[cl_s\], cl_1pr, sizeof cl_1pr, 7\);/);
  // tablica struktur, tablica wielowymiarowa enumów, zagnieżdżona struktura, pola bitowe
  assert.match(
    main,
    /for \(size_t cl_k0 = 0; cl_k0 < sizeof cl_2_res\[cl_i\]\.ch \/ sizeof cl_2_res\[cl_i\]\.ch\[0\]; cl_k0\+\+\) \{\n\s+cl_n = cl_put\(cl_pk, cl_n, \(const void \*\)&cl_2_res\[cl_i\]\.ch\[cl_k0\]\.id,/,
  );
  assert.match(main, /\(int64_t\)\(\(__typeof__\(&cl_2_res\[cl_i\]\.p\[0\]\[0\]\)\)cl_2_res\[cl_i\]\.p\)\[cl_k0\]/);
  assert.match(main, /cl_put_e\(cl_pk, cl_n, \(int64_t\)cl_2_res\[cl_i\]\.in\.a, /);
  assert.match(main, /cl_put_e\(cl_pk, cl_n, \(int64_t\)cl_2_res\[cl_i\]\.bm, 4\);/);
  assert.doesNotMatch(main, /cl_2_res\[cl_i\]\.name/, 'adres zależy od buildu');
  // struktura bez enuma: maska wypełnienia i bajty struktury jak dotąd
  assert.match(main, /cl_mask\(cl_3_out, sizeof cl_3_out, &cl_m, sizeof cl_m\);/);
  assert.match(main, /CL_OUTPUT\(cl_on_3_0\[cl_s\], cl_3_out, sizeof cl_3_out, 7\);/);
  // wyjście dalej jedno, bajtowe i porównywane dokładnie
  const o = H.observed(calls[0])[0];
  assert.deepEqual([o.type, o.bytes, o.tol.kind], ['u8', true, 'exact']);
  // bez struktur z enumem nic z tego w cl_main.c
  const pf = kod(REC_ENUM_C);
  const pm = H.variantFiles({ id: 'A', files: pf }, { N: 4, calls: [specOf(pf, 'plain')] }, '', null);
  assert.doesNotMatch(pm.files['cl_main.c'], /cl_put/);
});

test('built-in names from the code: no GCC -Wbuiltin-declaration-mismatch, no clang -Wincompatible-library-redeclaration in cl_user.h and the tests that declare them', () => {
  const files = kod(GLOBALS_C);
  const calls = [specOf(files, 'acc')];
  const vf = H.variantFiles(
    { id: 'A', files },
    { N: 4, calls },
    'static int y0(int v) { return v + 1; }\nTEST(t) { EXPECT_EQ(y0(1), 2); EXPECT_NEAR(sqrtf(4.0f), 2.0f, 0); }',
    null,
  );
  const hdr = vf.files['cl_user.h'];
  const CL1 = '#if defined\\(__clang__\\)\n';
  const G = '#elif defined\\(__GNUC__\\)\n';
  const CW = '#pragma clang diagnostic ignored "-Wincompatible-library-redeclaration"\n';
  const GW = '#pragma GCC diagnostic ignored "-Wbuiltin-declaration-mismatch"\n';
  // tylko w cl_user.h (push … pop); clang bez -ffreestanding też zna te funkcje jako wbudowane
  assert.match(
    hdr,
    new RegExp(
      `^#include <stddef\\.h>\n/\\* CortexLab: index, log2, y1 z kodu to nie funkcje biblioteki C .*\\*/\n${CL1}#pragma clang diagnostic push\n${CW}${G}#pragma GCC diagnostic push\n${GW}#endif\n/\\* z pliku kod\\.c \\*/`,
      'm',
    ),
  );
  assert.match(hdr, new RegExp(`${CL1}#pragma clang diagnostic pop\n${G}#pragma GCC diagnostic pop\n#endif\n$`));
  // testy.c: y0 testów pod nazwą funkcji z <math.h>, do końca pliku
  const t = vf.files['testy.c'].split('#line')[0];
  assert.match(
    t,
    new RegExp(
      `#include <math\\.h>\n#undef log2\n#undef y0\n#undef y1\n/\\* CortexLab: y0 z kodu .*\\*/\n${CL1}${CW}${G}${GW}#endif\n#include "cl_user\\.h"\n`,
    ),
  );
  assert.doesNotMatch(t, /diagnostic push/);
  // bez nazw z biblioteki C: bez pragm
  const k = kod('void acc(const float *in, int n) { (void)in; (void)n; }');
  const kv = H.variantFiles({ id: 'A', files: k }, { N: 4, calls: [specOf(k, 'acc')] }, 'TEST(e) { sqrtf(2); }', null);
  assert.doesNotMatch(kv.files['cl_user.h'] + kv.files['testy.c'], /pragma (GCC|clang)/);
});

test('own <stdint.h> typedefs in a header only the tests include: testy.c sees <stdint.h> types under other names', () => {
  const files = [
    { name: 'kod.c', code: '#include <stdint.h>\nuint32_t mix(uint32_t a, uint32_t b) { return a * 3u + b; }' },
    { name: 'types2.h', code: TYPES2_H },
  ];
  const tests = '#include "types2.h"\nTEST(t) { uint32_t a = TWO; EXPECT_EQ(mix(a, 5), 11); }';
  const vf = H.variantFiles({ id: 'A', files }, { N: 4, calls: [specOf(files, 'mix')] }, tests, null);
  assert.match(
    vf.files['testy.c'],
    /^\/\* CortexLab: int32_t, uint32_t, uint8_t z testów — w <stdint\.h> pod inną nazwą \*\/\n#define int32_t cl_std_int32_t\n#define uint32_t cl_std_uint32_t\n#define uint8_t cl_std_uint8_t\n#include "cl_harness\.h"\n#include "cl_user\.h"\n#undef int32_t\n#undef uint32_t\n#undef uint8_t\n/,
  );
  assert.doesNotMatch(vf.files['cl_user.h'], /types2/, 'kod nie dołącza types2.h');
  // nagłówek, który jest w cl_user.h (kod go dołącza): w testach komentarz, bez zmian nazw
  const both = [
    { name: 'kod.c', code: '#include "types2.h"\nuint32_t mix(uint32_t a, uint32_t b) { return a * 3u + b; }' },
    files[1],
  ];
  const bv = H.variantFiles({ id: 'A', files: both }, { N: 4, calls: [specOf(both, 'mix')] }, tests, null);
  assert.match(bv.files['testy.c'], /^#include "cl_harness\.h"\n#include "cl_user\.h"\n/);
  assert.match(bv.files['testy.c'], /\/\* #include "types2\.h" — już w cl_user\.h \*\//);
});

test('C++ with a header without extern "C": its declarations of functions C calls get CL_EXTERN_C', () => {
  const files = [
    { name: 'a.cpp', code: SCALE_CPP },
    { name: 'b.cpp', code: SUM_CPP },
    { name: 'dsp.h', code: DSP_NOC_H },
  ];
  const vf = H.variantFiles(
    { id: 'A', files },
    { N: 4, calls: [specOf(files, 'scale'), specOf(files, 'sum')] },
    '#include "dsp.h"\nTEST(t) { EXPECT_EQ(over(2), 2); }',
    null,
  );
  const h = vf.files['dsp.h'];
  const [pre, body] = h.split('#line 1 "dsp.h"\n');
  assert.match(pre, /#ifdef __cplusplus\n#define CL_EXTERN_C extern "C"\n#else\n#define CL_EXTERN_C extern\n#endif/);
  assert.equal(body.split('\n').length, DSP_NOC_H.split('\n').length, 'numery linii bez zmian');
  assert.match(body, /^CL_EXTERN_C void scale\(const real_t \*x, real_t \*y, int n, mode_t m\);$/m);
  assert.match(body, /^CL_EXTERN_C float sum\(const real_t \*x, int n\);$/m, 'extern zamienione');
  assert.match(body, /^int over\(int v\);$/m, 'przeciążenia zostają w C++');
  assert.match(vf.files['a.cpp'], /^extern "C" void scale\(/m);
  assert.match(vf.files['b.cpp'], /^extern "C" float sum\(/m);
  // cl_user.h (C) dołącza nagłówek, bo prototypy z plików C++ używają jego typów
  assert.match(vf.files['cl_user.h'], /\/\* z pliku a\.cpp \*\/\n#include "dsp\.h"\nvoid scale\(/);
  // nagłówek z extern "C" { … } i nagłówek tylko dla C++ zostają bez zmian (ten drugi nie trafia do cl_user.h)
  const guarded = [
    { name: 'a.cpp', code: DSP_C },
    { name: 'dsp.h', code: DSP_H },
  ];
  const gv = H.variantFiles({ id: 'A', files: guarded }, { N: 4, calls: [specOf(guarded, 'scale')] }, '', null);
  assert.equal(gv.files['dsp.h'], DSP_H);
  assert.match(gv.files['a.cpp'], /^extern "C" void scale\(/m);
  const cxx = [
    { name: 'a.cpp', code: '#include "q.hpp"\nfloat run(const real_t *x, int n) { return Acc().add(x[0]) * n; }' },
    { name: 'q.hpp', code: 'typedef float real_t;\nclass Acc { public: float add(float v) { return v; } };\n' },
  ];
  const cv = H.variantFiles({ id: 'A', files: cxx }, { N: 4, calls: [specOf(cxx, 'run')] }, '', null);
  assert.doesNotMatch(cv.files['cl_user.h'], /q\.hpp/);
  assert.equal(cv.files['q.hpp'], cxx[1].code);
  // C++ poza #ifdef __cplusplus: przeciążenia, argument domyślny, referencja (prototyp ma typ z nagłówka)
  for (const extra of ['int over(int v);\nfloat over(float v);', 'int pick(int v = 0);', 'void get(int &v);']) {
    const h = DSP_NOC_H.replace('#ifdef __cplusplus', `${extra}\n#ifdef __cplusplus`);
    const fs2 = [files[0], { name: 'dsp.h', code: h }];
    const v2 = H.variantFiles({ id: 'A', files: fs2 }, { N: 4, calls: [specOf(fs2, 'scale')] }, '', null);
    assert.doesNotMatch(v2.files['cl_user.h'], /#include "dsp\.h"/, extra);
  }
  // wcześniejsza deklaracja z extern: extern "C" zamiast extern (extern "C" extern … nie kompiluje się w g++)
  const ext = [{ name: 'k.cpp', code: 'extern int twice(int v);\nint twice(int v) { return 2 * v; }' }];
  const ev = H.variantFiles({ id: 'A', files: ext }, { N: 4, calls: [specOf(ext, 'twice')] }, '', null);
  assert.match(ev.files['k.cpp'], /^extern "C" int twice\(int v\);\nextern "C" int twice\(int v\) \{/m);
  // deklaracje w bloku extern "C" { … } są tak oznaczone przez parser
  const sc = CL.C.scanTop(DSP_H);
  const decl = sc.items.filter((it) => it.kind === 'decl');
  assert.deepEqual(
    decl.map((it) => it.externC),
    [true, true, true],
  );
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
/** Bytes of a float (little-endian) and of an integer on w bytes (two's complement, little-endian). */
const f32b = (x) => Array.from(new Uint8Array(new Float32Array([x]).buffer));
const le = (n, w) =>
  Array.from({ length: w }, (_, i) => Number((BigInt.asUintN(64, BigInt(n)) >> BigInt(8 * i)) & 255n));
/** ch_t of REC_ENUM_C member by member: id, m (4 bytes), g. */
const chB = (id, m, g) => [id, ...le(m, 4), ...f32b(g)];
// ostrzeżenie kompilatora w pliku wygenerowanym przez harness
const GEN_WARN = /(?:cl_user\.h|cl_main\.c|testy\.c):\d+:\d+: warning/;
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
  {
    // nazwy z biblioteki C w kodzie; <math.h> i <string.h> dołącza też drugi plik (cl_user.h)
    id: 'libc',
    files: [
      { name: 'kod.c', code: LIBC_C },
      {
        name: 'm.c',
        code: '#include <math.h>\n#include <string.h>\nfloat mag(float v) { return sqrtf(v) + (float)strlen("a"); }',
      },
    ],
    calls(files) {
      const s = specOf(files, 'filt');
      setArg(s, 'in', { fill: 'const', value: '0' });
      const m = specOf(files, 'mag');
      setArg(m, 'v', { value: 4 });
      return [s, m];
    },
    tests: LIBC_TESTS,
    out: { 'filt → out': f32(14, 14, 14, 14), 'mag → wynik': f32(3) },
    passed: ['libc'],
    noWarn: GEN_WARN, // GCC: y1, index… z kodu bez -Wbuiltin-declaration-mismatch w cl_user.h i testy.c
  },
  {
    // uint32_t i int32_t z nagłówka kodu: inne niż w <stdint.h> GCC (uint32_t) i clang (int32_t)
    id: 'stdint',
    files: [
      { name: 'csum.c', code: CSUM_C },
      { name: 'sat.c', code: '#include "types.h"\nCL_NOINLINE int32_t sat(int32_t v) { return __SSAT(v, 8); }' },
      { name: 'types.h', code: TYPES_H },
    ],
    calls(files) {
      const s = specOf(files, 'csum');
      setArg(s, 'p', { fill: 'const', value: '3' });
      const t = specOf(files, 'sat');
      setArg(t, 'v', { value: 1000 });
      return [s, t];
    },
    tests:
      '#include "types.h"\nTEST(csum) { const uint8_t d[3] = { 1, 2, 3 }; EXPECT_EQ(csum(d, 3), 6); EXPECT_EQ(sat(-999), -128); }',
    out: { 'csum → wynik': [12], 'sat → wynik': [127] },
    passed: ['csum'],
  },
  {
    // enumy: GCC 1 albo 2 bajty (-fshort-enums), clang 4; te same wartości elementów
    id: 'enum',
    files: kod(ENUM_C),
    calls(files) {
      const c = specOf(files, 'classify');
      setArg(c, 'x', { fill: 'const', value: '0' });
      const s = specOf(files, 'sgn');
      setArg(s, 'x', { fill: 'csv', csv: '-5, 0, 7, -1' });
      return [c, s];
    },
    out: { 'classify → out': [5, 5, 5, 5], 'sgn → out': [-3, 0, 300, -3], 'sgn → wynik': [-3] },
  },
  {
    // C++: nagłówek bez extern "C" (deklaracje mierzonych funkcji) dołączany przez oba pliki .cpp
    id: 'cpphdr',
    files: [
      { name: 'a.cpp', code: SCALE_CPP },
      { name: 'b.cpp', code: SUM_CPP },
      { name: 'dsp.h', code: DSP_NOC_H },
    ],
    calls(files) {
      const s = specOf(files, 'scale');
      setArg(s, 'x', { fill: 'const', value: '1' });
      setArg(s, 'm', { value: 'M_B' });
      const u = specOf(files, 'sum');
      setArg(u, 'x', { fill: 'const', value: '0.5' });
      return [s, u];
    },
    tests: '#include "dsp.h"\nTEST(sum2) { const real_t x[2] = { 1, 2 }; EXPECT_NEAR(sum(x, 2), 15.0f, 0); }',
    out: { 'scale → y': f32(3, 3, 3, 3), 'sum → wynik': f32(14) },
    passed: ['sum2'],
  },
  {
    // struktury z enumem: inny układ w GCC (enum 1 bajt) i clang (4), te same bajty pól po kolei
    id: 'recenum',
    files: kod(REC_ENUM_C),
    calls: (files) => ['chans', 'pick', 'units', 'plain'].map((n) => specOf(files, n)),
    out: {
      'chans → out': [0, 1, 2, 3].flatMap((i) => chB(i + 1, i & 1 ? 3 : -2, 0.5 * i)),
      'pick → wynik': chB(9, 100, 1.25),
      'units → res': [0, 1, 2, 3].flatMap((i) => [
        ...le(-100 * i, 2),
        ...[0, 1].flatMap((j) => chB(10 * i + j, j ? 100 : -2, 0.25 * (i + j))),
        ...[0, 1, 2, 3].flatMap((k) => le(((k >> 1) + (k & 1) + i) & 1 ? 3 : -2, 4)), // p[a][b], k = 2a + b
        ...le(100, 4),
        200 + i,
        ...le(i & 1, 4),
        ...le(-2, 4),
        ...f32b(-1.5 * i),
      ]),
      'plain → out': [0, 1, 2, 3].flatMap((i) => [i, 0, 0, 0, ...f32b(2)]),
    },
    noWarn: GEN_WARN,
  },
  {
    // enumy z 8 bajtami: i64 i u64 (w strukturze 8 bajtów)
    id: 'enum64',
    files: kod(ENUM64_C),
    calls: (files) => ['fill64', 'fillu', 'fillw'].map((n) => specOf(files, n)),
    out: {
      'fill64 → out': [1, 4294967296, -4294967297, -4294967297],
      'fillu → out': [1, 2 ** 63, 1, 2 ** 63],
      'fillw → out': [0, 1, 2, 3].flatMap((i) => [i, ...le(i & 1 ? -4294967297 : 4294967296, 8)]),
    },
    noWarn: GEN_WARN,
  },
  {
    // testy: nagłówek z własnymi uint32_t/int32_t (kod ma <stdint.h>) i własne y0 (funkcja z <math.h>)
    id: 'tstd',
    files: [
      { name: 'kod.c', code: '#include <stdint.h>\nuint32_t mix(uint32_t a, uint32_t b) { return a * 3u + b; }' },
      { name: 'types2.h', code: TYPES2_H },
    ],
    calls: (files) => [specOf(files, 'mix')],
    tests:
      '#include "types2.h"\nstatic int y0(int v) { return v + 1; }\nTEST(tstd) { uint32_t a = TWO; int32_t b = 5; uint8_t c = 1; EXPECT_EQ(mix(a, (uint32_t)b) + c, 12); EXPECT_EQ(y0(2), 3); EXPECT_NEAR(sqrtf(4.0f), 2.0f, 0); }',
    out: { 'mix → wynik': [4] },
    passed: ['tstd'],
    noWarn: GEN_WARN,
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
        if (c.noWarn) assert.doesNotMatch(b.log || '', c.noWarn, key);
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
