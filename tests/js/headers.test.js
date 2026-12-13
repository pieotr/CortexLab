'use strict';
// Code with its own types: cl_user.h gets the #include lines, macros, #if blocks and types the signatures
// need, the harness fills enums, typedefs and structs; end to end with real GCC and clang in the emulator.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js', 'app/examples.js']);
const H = CL.Harness;

const fnOf = (files, name) => files.flatMap((f) => CL.C.scanTop(f.code).funcs).find((f) => f.name === name);
const specOf = (files, name) => H.guessSpec(fnOf(files, name), files);
const argOf = (call, name) => call.args.find((a) => a.name === name);
const includes = (text) => text.split('\n').filter((l) => /^#include/.test(l));
const count = (text, part) => text.split(part).length - 1;
/** `a` and `b` are both in `text`, `a` first (indexOf -1 of a missing line would pass a bare comparison). */
function before(text, a, b, msg) {
  const i = text.indexOf(a),
    j = text.indexOf(b);
  assert.ok(i >= 0 && j >= 0 && i < j, `${msg}: ${a} before ${b}\n${text}`);
}

// dwa pliki .c, nagłówek ze strażnikiem, makra konfiguracyjne i typedef zależny od #if
const A_C = `#include <stdint.h>
#include "typy.h"
#include <string.h>
#define GAIN 3
#define LIMIT (GAIN * 4)
#define UNUSED_MACRO 99
#if LIMIT > 10
typedef int16_t sample_t;
#else
typedef float sample_t;
#endif
typedef enum { MODE_A, MODE_B = 5, MODE_C } mode_t;
struct point { float x, y; };
static int helper(int v) { return v * GAIN; }
int counter = 5;
static const int tab[4] = { 1, 2, 3, 4 };
mode_t pick(int v) { return v > LIMIT ? MODE_C : MODE_A; }
struct point mid(struct point a, const struct point *b) { struct point r = { a.x + b->x, a.y + b->y }; return r; }
int scale(const cfg_t *c, sample_t s) { return (int)(c->gain * s) + helper(counter) + tab[0]; }
`;
const B_C = `#include <stdint.h>
#include "typy.h"
#include <math.h>
struct point { float x, y; };
float len(struct point p) { return sqrtf(p.x * p.x + p.y * p.y); }
`;
const TYPY_H = `#ifndef TYPY_H
#define TYPY_H
#include <stdint.h>
typedef struct { float gain; } cfg_t;
typedef enum { LO, HI } level_t;
typedef int16_t q_t;
#endif
`;
const FILES = [
  { name: 'a.c', code: A_C },
  { name: 'b.c', code: B_C },
  { name: 'typy.h', code: TYPY_H },
];

test('cl_user.h: #include lines of every .c file, in source order, each once', () => {
  const h = H.userHeader(FILES);
  assert.deepEqual(includes(h), [
    '#include <stdint.h>',
    '#include <stddef.h>',
    '#include "typy.h"',
    '#include <string.h>',
    '#include <math.h>',
  ]);
});

test('cl_user.h: macros, #if blocks and types the signatures need, no bodies or initializers', () => {
  const h = H.userHeader(FILES);
  // bez GAIN preprocesor liczyłby #if LIMIT > 10 jako 0 * 4 > 10 i wybrałby inny typ niż kod
  before(h, '#define GAIN 3', '#define LIMIT (GAIN * 4)', 'macro dependencies first');
  before(h, '#define LIMIT (GAIN * 4)', '#if LIMIT > 10', 'macros before the #if that reads them');
  assert.ok(!h.includes('UNUSED_MACRO'), 'macros nothing depends on stay in the .c file');
  assert.ok(h.includes('#if LIMIT > 10\ntypedef int16_t sample_t;\n#else\ntypedef float sample_t;\n#endif'), h);
  assert.ok(h.includes('typedef enum { MODE_A, MODE_B = 5, MODE_C } mode_t;'));
  assert.equal(count(h, 'struct point { float x, y; };'), 1, 'the same struct in two .c files: defined once');
  assert.ok(h.includes('extern int counter;'));
  for (const p of ['mode_t pick(int v);', 'int scale(const cfg_t *c, sample_t s);', 'float len(struct point p);'])
    assert.ok(h.includes(p), p);
  for (const code of ['helper', 'tab', 'counter = 5', 'return', 'cfg_t;', 'TYPY_H'])
    assert.ok(!h.includes(code), `${code} stays out of the header`);
});

test('types from a header with an include guard: enum, typedef and struct resolved', () => {
  const c = `#include "typy.h"
#ifdef TYPY_H
int g(level_t l, q_t s, const cfg_t *c, const q_t *x, int n) { return l + s + (int)c->gain + x[n - 1]; }
#endif
`;
  const files = [
    { name: 'k.c', code: c },
    { name: 'typy.h', code: TYPY_H },
  ];
  const s = specOf(files, 'g');
  assert.deepEqual(argOf(s, 'l'), {
    name: 'l',
    kind: 'val',
    type: 'i32',
    supported: true,
    value: 'LO',
    _enum: true,
    _ctype: 'level_t',
    _consts: ['LO', 'HI'],
  });
  assert.equal(argOf(s, 's').type, 'i16');
  assert.equal(argOf(s, 'x').type, 'i16');
  assert.equal(argOf(s, 'x').len, 'N');
  assert.deepEqual(argOf(s, 'c')._mask, ['gain']);
  assert.equal(argOf(s, 'c').len, '1', 'a struct behind a pointer is one object by default');
  const h = H.userHeader(files);
  assert.ok(h.includes('#include "typy.h"\n#ifdef TYPY_H\nint g('), h);
});

test('signature types: typedef chains, bool, char, long, size_t, qualifiers, 64-bit', () => {
  const files = [
    {
      name: 'k.c',
      code: `#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
typedef unsigned short u16_t;
typedef u16_t word_t;
int f(bool b, char c, signed char sc, long l, unsigned long ul, size_t z, unsigned int u,
      const volatile int cv, word_t w, long long ll, double d, uint64_t q) { return 0; }
`,
    },
  ];
  const s = specOf(files, 'f');
  const got = Object.fromEntries(s.args.map((a) => [a.name, [a.kind, a.type, a._ctype]]));
  assert.deepEqual(got, {
    b: ['val', 'u8', 'bool'],
    c: ['val', 'u8', 'char'],
    sc: ['val', 'i8', 'signed char'],
    l: ['val', 'i32', 'long'],
    ul: ['val', 'u32', 'unsigned long'],
    z: ['val', 'u32', 'size_t'],
    u: ['val', 'u32', 'unsigned int'],
    cv: ['val', 'i32', 'int'],
    w: ['val', 'u16', 'word_t'],
    ll: ['val', 'i64', 'long long'],
    d: ['val', 'f64', 'double'],
    q: ['val', 'u64', 'uint64_t'],
  });
});

const TYPES_C = `#include <stdint.h>
typedef enum { RED, GREEN = 4, BLUE } color_t;
enum dir { UP, DOWN };
typedef struct { uint8_t a; uint32_t b; } pkt_t;
union val { float f; uint32_t u; };
#define FAST 7
#ifdef __ARM_FEATURE_DSP
typedef int16_t acc_t;
#else
typedef float acc_t;
#endif
#define USE_F 0
#if USE_F
typedef float v_t;
#else
typedef int32_t v_t;
#endif
color_t paint(color_t col, enum dir d, const color_t *cs, int n, int speed) { return col; }
void edit(pkt_t *p, union val *v, pkt_t byval, const struct handle_s *h) {}
pkt_t make(int i) { pkt_t r = { 1, 2 }; return r; }
int apply(int (*cb)(int), int **pp, const char *const *names) { return 0; }
void mix(acc_t *x, v_t *y, int n) {}
const char *name_of(int i) { return 0; }
`;
const TFILES = [{ name: 'k.c', code: TYPES_C }];

test('enums: integer values, first constant by default, the element size of a buffer left to the compiler', () => {
  const s = specOf(TFILES, 'paint');
  assert.equal(s.retC, 'color_t');
  assert.equal(s.ret, 'i32');
  assert.equal(argOf(s, 'col').value, 'RED');
  assert.deepEqual(argOf(s, 'col')._consts, ['RED', 'GREEN', 'BLUE']);
  assert.equal(argOf(s, 'd')._ctype, 'enum dir');
  // arm-none-eabi-gcc: sizeof(enum) 1, 2 albo 4 (-fshort-enums domyślnie), clang: 4 (sprawdzone kompilatorami);
  // wyjście takiego bufora idzie element po elemencie (CL_ENUM_T, harness_gen.test.js), nie jako bajty
  assert.equal(argOf(s, 'cs')._bytes, true, 'enum size differs between GCC (short enums) and clang');
  assert.equal(argOf(s, 'cs')._enum, true);
  argOf(s, 'col').value = 'BLUE';
  argOf(s, 'speed').value = 'FAST';
  const main = H.mainC(H.resolveSpec({ N: 8, calls: [s] }, TFILES), [], []).code;
  assert.match(main, /cl_ret = paint\(BLUE, UP, cl_0_cs, 8, 7\);/, 'enum constant as is, a .c macro as its value');
  assert.match(main, /CL_KEEP color_t cl_0_cs\[8\]/);
  assert.match(main, /CL_OUTPUT\("paint → wynik", &cl_out, 1, \d+\)/);
});

test('structs and unions: pointers are byte buffers with a padding mask, values are objects', () => {
  const s = specOf(TFILES, 'edit');
  assert.deepEqual(
    [argOf(s, 'p')._rec, argOf(s, 'p')._ctype, argOf(s, 'p')._mask, argOf(s, 'p').dir],
    [true, 'pkt_t', ['a', 'b'], 'inout'],
  );
  assert.equal(argOf(s, 'v')._ctype, 'union val');
  assert.equal(argOf(s, 'byval').kind, 'obj');
  assert.equal(argOf(s, 'h').supported, false, 'a pointer to a struct without a definition');
  argOf(s, 'h').supported = true; // pomijamy uchwyt, żeby sprawdzić resztę
  s.args.pop();
  argOf(s, 'byval').fill = 'csv';
  argOf(s, 'byval').csv = '1, 2, 3';
  const main = H.mainC({ N: 8, calls: [s] }, [], []).code;
  assert.match(main, /CL_KEEP pkt_t cl_0_p\[1\];/);
  assert.match(main, /CL_KEEP pkt_t cl_0_byval;/);
  // wzorzec CSV (3 bajty) powtarzany na całą strukturę; nazwa tablicy wzorca to szczegół generatora,
  // a wynik (bajty w obiekcie) sprawdza test od początku do końca niżej (mid: argument przez wartość z CSV)
  const pat = /static const uint8_t (\w+)\[3\] = \{\n\s*1, 2, 3\n\};/.exec(main);
  assert.ok(pat, main);
  assert.ok(main.includes(`cl_fill(&cl_0_byval, sizeof cl_0_byval, ${pat[1]}, 3);`), main);
  assert.match(main, /__builtin_memset\(\(void \*\)&cl_m\.a, 0xff, sizeof cl_m\.a\);/);
  assert.match(main, /CL_OUTPUT\("edit → p", cl_0_p, sizeof cl_0_p, 7\);/);
});

test('struct buffers: one object (state, config) or an array next to a size parameter', () => {
  const code = `#include <stdint.h>
typedef struct { float x, y; } pt_t;
typedef struct { float k; } cfg_t;
void norm(pt_t *pts, int n) {}
void fill(pt_t *out, int n) {}
void apply_cfg(const cfg_t *c, const float *x, float *y, int n) {}
void move(pt_t *pts, const float *dx, int n) {}
void step(cfg_t *state, pt_t *p, int n) {}
float dist(const pt_t *a, const pt_t *b) { return 0; }
void shapes(pt_t *s, int n) {}
void run(cfg_t *state, const float *x, float *y, int n) {}
`;
  const files = [{ name: 'k.c', code }];
  const lens = (name) =>
    Object.fromEntries(
      specOf(files, name)
        .args.filter((a) => a._rec)
        .map((a) => [a.name, a.len]),
    );
  assert.deepEqual(lens('norm'), { pts: 'N' });
  assert.deepEqual(lens('fill'), { out: 'N' });
  assert.deepEqual(lens('apply_cfg'), { c: '1' });
  assert.deepEqual(lens('move'), { pts: 'N' });
  // p obok rozmiaru: tablica n struktur (bufor jednej dałby zapis poza nim, gdy funkcja czyta p[0..n-1])
  assert.deepEqual(lens('step'), { state: '1', p: 'N' });
  assert.deepEqual(lens('dist'), { a: '1', b: '1' });
  // s obok rozmiaru też tablica; stan obok buforów liczb zostaje jednym obiektem
  assert.deepEqual(lens('shapes'), { s: 'N' });
  assert.deepEqual(lens('run'), { state: '1' });
});

test('struct return: bytes of the result without padding', () => {
  const s = specOf(TFILES, 'make');
  assert.deepEqual([s._retKind, s._retCt, s._retMask], ['rec', 'pkt_t', ['a', 'b']]);
  const main = H.mainC({ N: 8, calls: [s] }, [], []).code;
  assert.match(main, /static volatile pkt_t cl_ret;/);
  assert.match(main, /cl_mask\(\(void \*\)&cl_ret, sizeof cl_ret, &cl_m, sizeof cl_m\);/);
  assert.match(main, /CL_OUTPUT\("make → wynik", &cl_ret, sizeof cl_ret, 7\);/);
  const ptr = specOf(TFILES, 'name_of');
  assert.equal(ptr._retKind, 'ptr');
  assert.ok(!/CL_OUTPUT/.test(H.mainC({ N: 8, calls: [ptr] }, [], []).code), 'addresses are not compared');
});

test('function pointers and pointers to pointers: no call, a readable problem instead of a compile error', () => {
  const s = specOf(TFILES, 'apply');
  assert.deepEqual(
    s.args.map((a) => [a.supported, a._why]),
    [
      [false, 'wskaźnik na funkcję'],
      [false, 'wskaźnik na wskaźnik'],
      [false, 'wskaźnik na wskaźnik'],
    ],
  );
  const g = H.mainC({ N: 8, calls: [s] }, [], []);
  assert.ok(!/apply\(/.test(g.code));
  assert.equal(g.problems.length, 3);
  assert.match(g.problems[0], /apply: parametr „cb” \(wskaźnik na funkcję\).*napisz main ręcznie/);
});

test('#if: the active branch decides the type, compiler macros leave the size to the compiler', () => {
  const s = specOf(TFILES, 'mix');
  assert.equal(argOf(s, 'y').type, 'i32', '#define USE_F 0 selects int32_t');
  assert.equal(argOf(s, 'y')._bytes, undefined);
  assert.equal(argOf(s, 'x')._bytes, true, '__ARM_FEATURE_DSP: float or int16_t');
});

test('two definitions under #ifdef/#else: the compiled one gives the signature', () => {
  const code = `#define FAST_PATH
#ifdef FAST_PATH
int run(const int16_t *x, int n) { return x[0] + n; }
#else
int run(const float *x, int n) { return (int)x[0] + n; }
#endif
`;
  const s = specOf([{ name: 'k.c', code: '#include <stdint.h>\n' + code }], 'run');
  assert.equal(argOf(s, 'x').type, 'i16');
});

test('header with definitions: declarations in cl_user.h, its #include in the tests becomes a comment', () => {
  const a = `#define USE_Q 1
#include "wspolne.h"
#if USE_Q
typedef int16_t val_t;
#else
typedef float val_t;
#endif
typedef struct { int x, y; } vec2;
val_t dot2(const vec2 *a, const vec2 *b) { return (val_t)(a->x * b->x + a->y * b->y + TABLE[1]); }
`;
  const b = `extern const int TABLE[2];
typedef struct { int x, y; } vec2;
int len2(vec2 v) { return v.x * v.x + v.y * v.y + TABLE[0]; }
`;
  const w = `#pragma once
#include <stdint.h>
const int TABLE[2] = { 10, 20 };
static inline int twice(int x) { return 2 * x; }
`;
  const files = [
    { name: 'a.c', code: a },
    { name: 'b.c', code: b },
    { name: 'wspolne.h', code: w },
  ];
  const spec = { N: 4, seed: 1, calls: [specOf(files, 'dot2')] };
  const vf = H.variantFiles(
    { id: 'A', files },
    spec,
    '#include "wspolne.h"\nTEST(t1) { EXPECT_EQ(twice(2), 4); }\n',
    null,
  );
  const h = vf.files['cl_user.h'];
  assert.ok(h.includes('extern const int TABLE[];'), h);
  assert.ok(h.includes('static inline int twice(int x) { return 2 * x; }'));
  assert.ok(!h.includes('{ 10, 20 }') && !h.includes('#include "wspolne.h"'));
  before(h, '#define USE_Q 1', '#if USE_Q', 'the macro before the #if that reads it');
  assert.equal(count(h, 'typedef struct { int x, y; } vec2;'), 1);
  assert.match(vf.files['testy.c'], /\/\* #include "wspolne.h" — już w cl_user.h \*\/\nTEST\(t1\)/);
  assert.equal(argOf(spec.calls[0], 'a')._ctype, 'vec2');
});

test('CMSIS or an unknown header: the harness does not define its own intrinsics', () => {
  const code = '#include "arm_math.h"\n#include "moj.h"\nq15_t g(const q15_t *x, int n) { return x[0]; }\n';
  const files = [{ name: 'k.c', code }];
  const vf = H.variantFiles({ id: 'A', files }, { N: 4, seed: 1, calls: [specOf(files, 'g')] }, '', null);
  for (const f of ['cl_main.c', 'testy.c', 'k.c']) assert.match(vf.files[f], /^#define CL_NO_INTRINSICS 1\n/, f);
  assert.deepEqual(includes(vf.files['cl_user.h']).slice(2), ['#include "arm_math.h"', '#include "moj.h"']);
  // nagłówek spoza wariantu (w projekcie np. obok pliku .c, bez -I): tylko gdy kompilator go znajdzie
  assert.match(
    vf.files['cl_user.h'],
    /\n#include "arm_math.h"\n#if __has_include\("moj.h"\)\n#include "moj.h"\n#endif\n/,
  );
});

test('examples: specs synced with their code stay unchanged (example still pristine, demo builds used)', () => {
  // jak isPristine w main.js: JSON bez pól „_”, z kolejnością kluczy
  const strip = (x) => JSON.stringify(x, (k, v) => (k.charAt(0) === '_' ? undefined : v));
  let n = 0;
  for (const ex of CL.Examples.list) {
    if (!ex.bench || !ex.bench.calls) continue;
    for (const v of ex.variants)
      for (const call of ex.bench.calls) {
        assert.equal(strip(H.syncCall(call, v.files)), strip(call), `${ex.id}/${v.id}: ${call.func}`);
        n++;
      }
  }
  assert.ok(n >= 20, `only ${n} example calls checked`);
});

// ---- end to end: generated files built by cortexlab.build (GCC and clang), run in the emulator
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
    job = Job("headers")
    res = fragment_build(job, dict(req, toolchain=tc["id"]))
    out[tc["kind"]] = [dict(b, path=job.files.get((b.get("elf") or "").rsplit("/", 1)[-1])) for b in res["builds"]]
json.dump(out, sys.stdout)
`;

const E2E_KOD = `#include <stdint.h>
#include <stdbool.h>
#include "typy.h"
#define SCALE 3
typedef int16_t sample_t;
typedef enum { MODE_A, MODE_B = 5, MODE_C } mode_t;
struct point { float x, y; };
typedef struct { uint8_t a; float b; uint16_t c; } rec_t;
int classify(mode_t m, const sample_t *x, int n) { int s = 0; for (int i = 0; i < n; i++) s += x[i]; return m == MODE_B ? s : -s; }
mode_t pick(int v) { return v > 0 ? MODE_C : MODE_A; }
struct point mid(struct point a, const struct point *b) { struct point r = { (a.x + b->x) / 2 + 1, (a.y + b->y) / 2 + 2 }; return r; }
void scale_cfg(const cfg_t *cfg, float *y, int n) { for (int i = 0; i < n; i++) y[i] = cfg->gain * i + cfg->off; }
rec_t build(int k) { rec_t r; r.a = (uint8_t)k; r.b = k * 0.5f; r.c = (uint16_t)(k * 3 + 1); return r; }
int apply(int (*f)(int), int x) { return f(x); }
`;
const E2E_TYPY = `#ifndef TYPY_H
#define TYPY_H
typedef struct { float gain; float off; } cfg_t;
#endif
`;
const E2E_TESTS = `#include "typy.h"
static int inc(int x) { return x + 1; }
TEST(typy_z_kodu) {
  sample_t x[3] = { 1, 2, 3 };
  EXPECT_EQ(classify(MODE_B, x, 3), 6);
  EXPECT_EQ(pick(-1), MODE_A);
  struct point a = { 2, 4 }, b = { 4, 8 };
  EXPECT_NEAR(mid(a, &b).x, 4.0f, 1e-6f);
  cfg_t c = { 2.0f, 1.0f };
  float y[2];
  scale_cfg(&c, y, 2);
  EXPECT_NEAR(y[1], 3.0f, 1e-6f);
  EXPECT_EQ(apply(inc, 1), 2);
}
`;

test(
  'generated files compile with GCC and clang and give the same outputs in the emulator',
  { skip: !HAVE_PY && 'python3 not available', timeout: 600e3 },
  (t) => {
    const files = [
      { name: 'kod.c', code: E2E_KOD },
      { name: 'typy.h', code: E2E_TYPY },
    ];
    // A: zwykłe wywołanie; B: argumenty „spoza modułu” (volatile), struktura przez wartość kopiowana bajtami
    const variants = ['A', 'B'].map((id) => {
      const calls = ['classify', 'pick', 'mid', 'scale_cfg', 'build', 'apply'].map((f) => specOf(files, f));
      const cfg = argOf(calls[3], 'cfg');
      cfg.fill = 'csv';
      cfg.csv = '0,0,0,64, 0,0,128,63'; // gain = 2.0f, off = 1.0f
      // mid(): a przez wartość z bajtów CSV = {6.0f, 10.0f}, b zera (wynik znany z góry)
      argOf(calls[2], 'a').fill = 'csv';
      argOf(calls[2], 'a').csv = '0,0,192,64, 0,0,32,65';
      argOf(calls[2], 'b').fill = 'zeros';
      const vf = H.variantFiles({ id, files }, { N: 4, seed: 1, calls, opaque: id === 'B' }, E2E_TESTS, null);
      assert.equal(vf.problems.length, 1, 'apply: function pointer');
      return { id, name: id, files: vf.files };
    });
    const configs = [
      { id: 'm4_O2', core: 'm4', opt: 'O2', lto: false, fpu: 'hard' },
      // clang -Oz na M0 zamieniał kopię struktury na __aeabi_uread4, którego nie ma w runtime
      { id: 'm0_Oz_lto', core: 'm0', opt: 'Oz', lto: true, fpu: 'soft' },
    ];
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-headers-'));
    t.after(() => fs.rmSync(work, { recursive: true, force: true }));
    const r = spawnSync('python3', ['-c', BUILD_PY, ROOT], {
      input: JSON.stringify({ variants, configs }),
      env: Object.assign({}, process.env, { CORTEXLAB_WORK: work }),
      maxBuffer: 1 << 26,
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    const res = JSON.parse(r.stdout);
    if (!Object.keys(res).length) return t.skip('no ARM toolchain found');
    t.diagnostic(`toolchains: ${Object.keys(res).join(', ')}`);
    const u8 = (...v) => v;
    const expected = {
      'pick → wynik': [6],
      'mid → wynik': u8(0, 0, 128, 64, 0, 0, 224, 64), // {6 / 2 + 1, 10 / 2 + 2} = {4.0f, 7.0f}
      'scale_cfg → y': [1, 3, 5, 7],
      // a = 32, b = 16.0f, c = 97; bajty wypełnienia wyzerowane maską
      'build → wynik': u8(32, 0, 0, 0, 0, 0, 128, 65, 97, 0, 0, 0),
    };
    let reference = null;
    for (const [kind, builds] of Object.entries(res)) {
      assert.equal(builds.length, variants.length * configs.length, kind);
      for (const b of builds) {
        const key = `${kind} ${b.variant}|${b.config}`;
        assert.ok(b.ok, `${key}: ${b.log}`);
        const core = configs.find((c) => c.id === b.config).core;
        const run = CL.Machine.run(CL.ELF.parseELF(fs.readFileSync(b.path)), {
          maxIns: 20e6,
          core: CL.Timing.CORES[core],
        });
        assert.ok(run.ok, `${key}: ${JSON.stringify(run.halted)}`);
        assert.deepEqual(
          run.tests.map((x) => [x.name, x.pass]),
          [['typy_z_kodu', true]],
          key,
        );
        const outs = Object.fromEntries(run.outputs.map((o) => [o.name, Array.from(o.values)]));
        for (const [name, values] of Object.entries(expected)) assert.deepEqual(outs[name], values, `${key}: ${name}`);
        assert.equal(outs['classify → wynik'].length, 1);
        if (!reference) reference = outs;
        else assert.deepEqual(outs, reference, `${key}: same outputs as the first build`);
      }
    }
  },
);
