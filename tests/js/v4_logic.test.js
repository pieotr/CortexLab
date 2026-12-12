'use strict';
// 4.0, „Co mierzymy” i generator harnessu (cparse.js, harness.js) na kodzie, który dawał złą listę funkcji, zły typ
// argumentu, zapis poza buforem albo błąd kompilacji. Na końcu prawdziwe buildy GCC i clang z uruchomieniem.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js']);
const H = CL.Harness;

const kod = (code, name = 'kod.c') => [{ name, code }];
const names = (files) => H.funcList(files).map((f) => f.name);
const spec = (files, name) => H.guessSpec(H.funcList(files).find((f) => f.name === name).fn, files);
const arg = (call, name) => call.args.find((a) => a.name === name);

// ---------------------------------------------------------------- sources shared by unit and end-to-end tests
// #if z niezbalansowanymi klamrami: martwy fragment w #if 0 i nagłówek funkcji w każdej gałęzi
const PP_C = `#include <stdint.h>
#if 0
int dead(int a) { return a
#endif
#ifdef BIG_TYPES
int32_t pick(int64_t v) {
#else
int32_t pick(int32_t v) {
#endif
  return v * 2;
}
#define INLINE static inline
INLINE int helper(int a) { return a * 2; }
#define NOINL __attribute__((noinline))
NOINL int usehelper(int a) { return helper(a) + 1; }
`;
const TYPES_C = `#include <stdint.h>
typedef unsigned short u16;
typedef u16 u16x2[2];
typedef const float *cf32p;
u16 wsum(const u16x2 *pairs, int n) { u16 s = 0; for (int i = 0; i < n; i++) s = (u16)(s + pairs[i][0] + pairs[i][1]); return s; }
float sumc(cf32p x, int n) { float s = 0; for (int i = 0; i < n; i++) s += x[i]; return s; }
int attr5(int a __attribute__((unused)), int b) { return b; }
int enum_param(enum { E0, E1 = 5 } e) { return (int)e; }
`;
const REC_C = `#include <stdint.h>
typedef struct { int16_t x, y; } pt_t;
typedef union { float f; uint32_t u; } pun_t;
void shapes(pt_t *s, int n) { for (int i = 0; i < n; i++) { s[i].x = (int16_t)(10 * i); s[i].y = (int16_t)(-i); } }
uint32_t raw(pun_t v) { return v.u; }
`;
const CPP = `template <typename T> T tw(T v) { return v; }
void byref(float &v) { v *= 2; }
int over(int v) { return v; }
float over(float v) { return v; }
int defa(int a, int b = 3) { return a + b; }
float total(const float *x, int n) { float s = 0; for (int i = 0; i < n; i++) s += x[i]; return s; }
extern "C" int ec(int v) { return -v; }
`;

// ---------------------------------------------------------------- unit tests (no compiler)
test('#if branches with unbalanced braces: functions after them are still found, the compiled branch counts', () => {
  assert.deepEqual(names(kod(PP_C)), ['pick', 'usehelper']);
  // BIG_TYPES nie jest zdefiniowane: liczy się gałąź #else (int32_t), jak w kompilatorze
  assert.equal(spec(kod(PP_C), 'pick').args[0].type, 'i32');
  const big = kod('#define BIG_TYPES\n' + PP_C);
  assert.equal(spec(big, 'pick').args[0].type, 'i64');
  // nagłówek z extern "C" { w #ifdef __cplusplus: bez zmian
  const guard =
    '#ifdef __cplusplus\nextern "C" {\n#endif\nint a1(int v) { return v; }\n#ifdef __cplusplus\n}\n#endif\nint a2(int v) { return v; }';
  assert.deepEqual(names(kod(guard)), ['a1', 'a2']);
  // #if w ciele funkcji z klamrą w obu gałęziach
  const body =
    'void h(int k) {\n#ifdef A\n  if (k) {\n#else\n  if (!k) {\n#endif\n    k++;\n  }\n}\nint after(int v) { return v; }';
  assert.deepEqual(names(kod(body)), ['h', 'after']);
});

test('"static" behind a macro (static inline, CMSIS __STATIC_INLINE): not a function main() can call', () => {
  assert.ok(!names(kod(PP_C)).includes('helper'));
  assert.deepEqual(names(kod('__STATIC_INLINE int q(int a) { return a; }\nint r(int a) { return a; }')), ['r']);
});

test('parameter types: pointer to an array typedef, const behind a typedef, attribute after the name', () => {
  const f = kod(TYPES_C);
  const p = arg(spec(f, 'wsum'), 'pairs');
  assert.ok(p.supported, 'const u16x2 * is a pointer to arrays of 2, not a pointer to a pointer');
  assert.equal(p.type, 'u16');
  assert.equal(arg(spec(f, 'sumc'), 'x').dir, 'in', 'typedef const float *cf32p: input data');
  const a = arg(spec(f, 'attr5'), 'a');
  assert.ok(a.supported && a.kind === 'val', 'int a __attribute__((unused)) is not a function pointer');
  // enum zdefiniowany w liście parametrów: main() nie zna nazwy E0, więc wartość liczbowa
  const e = arg(spec(f, 'enum_param'), 'e');
  assert.equal(e.value, 0);
  assert.ok(!e._enum && !e._consts);
});

test('a struct buffer named s or p next to a size is an array of n structs, a state or config stays one object', () => {
  const f = kod(
    REC_C + 'typedef struct { float k; } st_t;\nvoid run(st_t *state, const float *x, float *y, int n) {}\n',
  );
  assert.equal(arg(spec(f, 'shapes'), 's').len, 'N', 'one struct would be written past its end');
  assert.equal(arg(spec(f, 'run'), 'state').len, '1');
});

test('C++: overloads, templates, references and default arguments are not offered (main() in C cannot call them)', () => {
  assert.deepEqual(names(kod(CPP, 'kod.cpp')), ['total', 'ec']);
  // w pliku C te same nazwy to zwykłe funkcje (bez przeciążeń)
  assert.deepEqual(names(kod('int over(int v) { return v; }')), ['over']);
});

test('globals: one entry per declarator, pointers to functions, array sizes from macros are not names', () => {
  const g = (code) => CL.C.scanTop(code).globals.map((x) => [x.name, x.base, x.isArray, x.isConst, x.isVolatile]);
  assert.deepEqual(g('int a, b = 2;'), [
    ['a', 'int', false, false, false],
    ['b', 'int', false, false, false],
  ]);
  assert.deepEqual(
    g('float x1 = 2.0f, y1;').map((x) => x[0]),
    ['x1', 'y1'],
  );
  assert.deepEqual(g('void (*cb)(void);'), [['cb', 'void', false, false, false]]);
  assert.deepEqual(g('#define N 4\nfloat buf[N];'), [['buf', 'float', true, false, false]]);
  assert.deepEqual(g('int *const cp = 0, *volatile vp;'), [
    ['cp', 'int', false, true, false],
    ['vp', 'int', false, false, true],
  ]);
  assert.deepEqual(
    g('__attribute__((aligned(8))) static int tbl[4] = { 1 };').map((x) => x[0]),
    ['tbl'],
  );
  assert.deepEqual(g('struct { int k; float g; } cfg = { 3, 0.5f };'), [['cfg', '', false, false, false]]);
  assert.deepEqual(g('int f(int);\nstruct pt { int x; };\ntypedef int t;'), []);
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
    job = Job("v4_logic")
    res = fragment_build(job, dict(req, toolchain=tc["id"]))
    out[tc["kind"]] = [dict(b, path=job.files.get((b.get("elf") or "").rsplit("/", 1)[-1])) for b in res["builds"]]
json.dump(out, sys.stdout)
`;
const le = (n, w) =>
  Array.from({ length: w }, (_, i) => Number((BigInt.asUintN(64, BigInt(n)) >> BigInt(8 * i)) & 255n));
const E2E = [
  {
    id: 'pp',
    files: kod(PP_C),
    set: { pick: { v: { value: -21 } }, usehelper: { a: { value: 5 } } },
    out: { 'pick → wynik': [-42], 'usehelper → wynik': [11] },
  },
  {
    id: 'types',
    files: kod(TYPES_C),
    set: {
      wsum: { pairs: { fill: 'const', value: '3' } },
      sumc: { x: { fill: 'const', value: '0.5' } },
      attr5: { a: { value: 9 }, b: { value: 8 } },
      enum_param: { e: { value: 5 } },
    },
    out: { 'wsum → wynik': [30], 'sumc → wynik': [2.5], 'attr5 → wynik': [8], 'enum_param → wynik': [5] },
  },
  {
    // shapes pisze n struktur: z buforem jednej nadpisywał dane raw (wynik zależał od kompilatora)
    id: 'rec',
    files: kod(REC_C),
    set: { raw: { v: { fill: 'csv', csv: '0,0,192,63' } } },
    out: {
      'shapes → s': [0, 1, 2, 3, 4].flatMap((i) => [...le(10 * i, 2), ...le(-i, 2)]),
      'raw → wynik': [0x3fc00000],
    },
  },
  {
    id: 'cpp',
    files: kod(CPP, 'kod.cpp'),
    set: { total: { x: { fill: 'const', value: '0.5' } }, ec: { v: { value: 4 } } },
    out: { 'total → wynik': [2.5], 'ec → wynik': [-4] },
  },
];

test(
  'hard user code: the generated harness builds with GCC and clang and gives the expected outputs',
  { skip: !HAVE_PY && 'python3 not available', timeout: 600e3 },
  (t) => {
    const variants = E2E.map((c) => {
      const calls = names(c.files).map((n) => {
        const call = spec(c.files, n);
        for (const [an, props] of Object.entries((c.set || {})[n] || {})) Object.assign(arg(call, an), props);
        return call;
      });
      const vf = H.variantFiles({ id: c.id, files: c.files }, { N: 5, seed: 1, calls, opaque: true }, '', null);
      assert.deepEqual(vf.problems, [], c.id);
      return { id: c.id, name: c.id, files: vf.files };
    });
    const configs = [
      { id: 'm4_O2', core: 'm4', opt: 'O2', lto: false, fpu: 'hard' },
      { id: 'm0_O0', core: 'm0', opt: 'O0', lto: false, fpu: 'soft' },
    ];
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-v4-logic-'));
    const r = spawnSync('python3', ['-c', BUILD_PY, ROOT], {
      input: JSON.stringify({ variants, configs }),
      env: Object.assign({}, process.env, { CORTEXLAB_WORK: work }),
      maxBuffer: 1 << 27,
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    const res = JSON.parse(r.stdout);
    if (!Object.keys(res).length) return t.skip('no ARM toolchain found');
    for (const [kind, builds] of Object.entries(res)) {
      assert.equal(builds.length, variants.length * configs.length, kind);
      for (const b of builds) {
        const key = `${kind} ${b.variant}|${b.config}`;
        assert.ok(b.ok, `${key}: ${b.log}`);
        const core = configs.find((x) => x.id === b.config).core;
        const run = CL.Machine.run(CL.ELF.parseELF(fs.readFileSync(b.path)), {
          maxIns: 20e6,
          core: CL.Timing.CORES[core],
        });
        assert.ok(run.ok, `${key}: ${JSON.stringify(run.halted)}`);
        const outs = Object.fromEntries(run.outputs.map((o) => [o.name, Array.from(o.values)]));
        const c = E2E.find((x) => x.id === b.variant);
        for (const [name, want] of Object.entries(c.out)) assert.deepEqual(outs[name], want, `${key} ${name}`);
      }
    }
    fs.rmSync(work, { recursive: true, force: true });
  },
);

// ---------------------------------------------------------------- Przegląd: przerwanie bez procedury obsługi
test('builds stopped in Default_Handler: the headline names the interrupt configuration, not an emulator failure', () => {
  load(['app/insights.js']);
  const I = CL.Insights;
  const saved = { S: CL.S, VH: CL.ViewsHelpers, App: CL.App };
  const msg =
    'Przerwanie bez procedury obsługi (Default_Handler): SysTick_Handler. Dodaj tę procedurę w kodzie albo usuń źródło w zakładce Przerwania.';
  const b = (key, error) => ({ key, variant: key[0], config: key.slice(2), ok: true, error, run: null });
  try {
    const set = (builds) => {
      CL.S = {
        results: {
          stamp: Math.random(),
          order: builds.map((x) => x.key),
          builds: new Map(builds.map((x) => [x.key, x])),
        },
        benchIdx: 0,
      };
      CL.ViewsHelpers = { keysOk: () => [], M: (k) => ({ key: k, label: k, ok: false }) };
      CL.App = {};
    };
    set([b('A|m4', msg), b('B|m4', msg)]);
    assert.match(I.whyEmpty().title, /^Przerwanie bez procedury obsługi/);
    const f = I.findings().find((x) => x.id === 'fail');
    assert.equal(f.title, 'Przerwanie bez procedury obsługi (2 buildy)');
    assert.equal(f.tab, 'przerwania');
    assert.match(f.text, /SysTick_Handler/);
    // inny błąd w emulatorze: dawny opis
    set([b('A|m4', msg), b('B|m4', 'HardFault (kod 1)')]);
    assert.equal(I.whyEmpty().title, 'Wszystkie buildy przerwały pracę w emulatorze');
    assert.match(I.findings().find((x) => x.id === 'fail').title, /przerwały pracę w emulatorze/);
  } finally {
    Object.assign(CL, { S: saved.S, ViewsHelpers: saved.VH, App: saved.App });
  }
});

// ---------------------------------------------------------------- teksty zgodne z modelem czasu
test('advice follows the timing model: load stalls on M4 are PPB reads, VFMA chains on M4F, newlib names', () => {
  load(['app/elfan.js', 'app/insights.js']);
  const I = CL.Insights;
  const C = CL.Timing.CORES;
  assert.match(I.adviceFor('load', C.m4), /PPB/);
  assert.doesNotMatch(I.adviceFor('load', C.m7), /PPB/, 'M7 ma opóźnienie wyniku LDR');
  assert.match(I.adviceFor('fpu', C.m4), /nie przyspieszy/);
  assert.doesNotMatch(I.adviceFor('fpu', C.m7), /nie przyspieszy/);
  for (const n of ['_mprec_log10', '_init_signal', '__sigtramp', 'sysconf', '__register_exitproc'])
    assert.equal((CL.ElfAn.classifyName([n]) || {}).sub, 'libc', n);
  assert.equal(CL.ElfAn.classifyName(['sysconfig']), null);
});

test('array parameters with a constant size get a buffer of that size (the function may read all of it)', () => {
  const f = kod(`#define N 16
#define SIZE 8
typedef float vec4[4];
float sumN(const float v[N]) { return v[N - 1]; }
float last(const float a[SIZE]) { return a[SIZE - 1]; }
void four(float y[static 4]) { y[3] = 1; }
void addv(const vec4 a, vec4 out) { out[3] = a[3]; }
void any(const float x[], float *y, int n) { y[0] = x[n - 1]; }
`);
  // N z kodu to nie N harnessu: liczba, inne nazwy zostają (czytelniej w panelu)
  assert.equal(arg(spec(f, 'sumN'), 'v').len, '16');
  assert.equal(arg(spec(f, 'last'), 'a').len, 'SIZE');
  assert.equal(arg(spec(f, 'four'), 'y').len, '4');
  assert.deepEqual(
    spec(f, 'addv').args.map((a) => a.len),
    ['4', '4'],
  );
  assert.deepEqual(
    spec(f, 'any')
      .args.slice(0, 2)
      .map((a) => a.len),
    ['N', 'N'],
  );
});
