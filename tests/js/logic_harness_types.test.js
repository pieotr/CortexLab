'use strict';
// Generator harnessu (harness.js) na parametrach, które dawały złe dane albo zły typ: napisy bez '\0', tablice
// o zmiennej długości (int m[n][n]), enum z 8 bajtami, funkcje ze zmienną liczbą argumentów. Oczekiwane wartości
// wynikają ze standardu C (C11 7.1.1 napis kończy się znakiem zerowym, 6.7.6.2 tablice o zmiennej długości,
// 6.7.2.2 enum), a nie z wyniku kodu. Na końcu prawdziwe buildy GCC i clang z uruchomieniem w emulatorze.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js']);
const H = CL.Harness;

const files = (code) => [{ name: 'kod.c', code }];
const callsOf = (fs0) => H.funcList(fs0).map((f) => H.guessSpec(f.fn, fs0));
const argOf = (call, name) => call.args.find((a) => a.name === name);
const MAN = /przycisk „harness” nad edytorem, potem „edytuję harness ręcznie”/;

const SRC = `#include <stdint.h>
enum big { B0 = 0, B1 = 0x100000000LL, B2 };
enum big f_enum8(enum big e) { return e == B1 ? B2 : e; }
int f_str(const char *s) { int n = 0; while (s[n]) n++; return n; }
typedef char mychar;
int f_up(mychar *buf) { int k = 0; while (buf[k]) { if (buf[k] >= 'a' && buf[k] <= 'z') buf[k] = (char)(buf[k] - 32); k++; } return k; }
int f_vla(int n, int m[n][n]) { int s = 0; for (int i = 0; i < n; i++) s += m[i][i]; return s; }
void f_rows(int rows, int cols, const float a[rows][cols], float y[rows]) {
  for (int r = 0; r < rows; r++) { float s = 0; for (int c = 0; c < cols; c++) s += a[r][c]; y[r] = s; }
}
float f_vla1(int n, const float x[n]) { float s = 0; for (int i = 0; i < n; i++) s += x[i]; return s; }
int64_t f_i64(int64_t a) { return a + 1; }
uint64_t f_u64(uint64_t b) { return b ^ 1u; }
`;

const CPP = `constexpr int sq(int a) { return a * a; }
int usesq(int a) { return sq(a); }
int plain(int a) { return a + 1; }
`;

test('C++: constexpr functions are not offered and have no prototype in cl_user.h (they are inline)', () => {
  const cpp = [{ name: 'kod.cpp', code: CPP }];
  assert.deepEqual(
    H.funcList(cpp).map((f) => f.name),
    ['usesq', 'plain'],
  );
  const vf = H.variantFiles({ id: 'P', files: cpp }, { N: 4, seed: 1, calls: callsOf(cpp), opaque: true }, '', null);
  assert.doesNotMatch(vf.files['cl_user.h'], /constexpr|\bsq\b/);
});

test('const char *: every data set is a string, printable characters ending with one \\0', () => {
  const fs0 = files(SRC);
  const calls = callsOf(fs0).filter((c) => c.func === 'f_str' || c.func === 'f_up');
  const vf = H.variantFiles({ id: 'A', files: fs0 }, { N: 6, seed: 1, calls, opaque: true, sets: 3 }, '', null);
  assert.deepEqual(vf.problems, []);
  const main = vf.files['cl_main.c'];
  for (const p of ['cl_0init_s', 'cl_1init_buf']) {
    const at = main.indexOf(p + '[3][6] = {');
    assert.ok(at > 0, p);
    const rows = [...main.slice(at, main.indexOf('};', at)).matchAll(/\{ \/\* zestaw \d \*\/\s*([^}]*)\}/g)].map((m) =>
      m[1].split(',').map((x) => Number(x.trim())),
    );
    assert.equal(rows.length, 3, p);
    for (const r of rows) {
      assert.equal(r.length, 6, p);
      assert.equal(r[5], 0, `${p}: the last element is the terminator`);
      for (const c of r.slice(0, 5)) assert.ok(c >= 32 && c <= 126, `${p}: ${c} is a printable character`);
    }
  }
});

test('const char * with data from the user: only the terminator is added', () => {
  const fs0 = files(SRC);
  const call = callsOf(fs0).find((c) => c.func === 'f_str');
  Object.assign(argOf(call, 's'), { fill: 'csv', csv: '72,1,105,2' });
  const vf = H.variantFiles({ id: 'A', files: fs0 }, { N: 4, seed: 1, calls: [call], opaque: true }, '', null);
  assert.match(vf.files['cl_main.c'], /char cl_0_s\[4\] = \{\s*72, 1, 105, 0\s*\}/);
});

test('signed char * and uint8_t * stay byte buffers (not strings)', () => {
  const fs0 = files(
    '#include <stdint.h>\nint g(const uint8_t *u, const signed char *v, int n) { return u[0] + v[0] + n; }',
  );
  const call = callsOf(fs0)[0];
  assert.equal(argOf(call, 'u')._str, undefined);
  assert.equal(argOf(call, 'v')._str, undefined);
});

test('variable length arrays: the dimension comes from the other parameter, in every data set', () => {
  const fs0 = files(SRC);
  const calls = callsOf(fs0);
  const vla = calls.find((c) => c.func === 'f_vla');
  const m = argOf(vla, 'm');
  assert.equal(m.supported, true);
  assert.equal(m.len, 'n');
  assert.equal(
    argOf(
      calls.find((c) => c.func === 'f_vla1'),
      'x',
    ).len,
    'n',
  );
  const rows = calls.find((c) => c.func === 'f_rows');
  assert.equal(argOf(rows, 'a').len, 'rows');
  assert.equal(argOf(rows, 'y').len, 'rows');
  Object.assign(argOf(vla, 'n'), { value: '3', vary: true, min: 2, max: 9 });
  Object.assign(argOf(rows, 'rows'), { value: '2' });
  Object.assign(argOf(rows, 'cols'), { value: '5' });
  const spec = { N: 4, seed: 1, calls: [vla, rows], opaque: true, sets: 3 };
  const chk = H.checkSpec(spec, fs0, '');
  assert.deepEqual(
    chk.filter((x) => x.level === 'err'),
    [],
  );
  // n wyznacza wymiar tablicy, więc nie zmienia się w zestawach (jak długość bufora)
  assert.ok(chk.some((x) => x.ci === 0 && x.field === 'vary'));
  const main = H.variantFiles({ id: 'A', files: fs0 }, spec, '', null).files['cl_main.c'];
  assert.match(main, /CL_KEEP int cl_0_m\[3\]\[3\];/);
  assert.match(main, /volatile int32_t cl_0v_n = 3;/);
  assert.match(main, /CL_KEEP float cl_1_a\[2\]\[5\];/);
  assert.match(main, /CL_OUTPUT\([^,]+, cl_0_m, 9, 1\)/);
});

test('variable length arrays: a dimension that is not an integer parameter is reported with the way out', () => {
  const fs0 = files(
    'int h(double d, int k, int m[k][d > 1 ? 2 : 3]) { return m[0][0]; }\nint w(float d, int m[2][d]) { return m[0][0]; }',
  );
  for (const call of callsOf(fs0)) {
    const m = argOf(call, 'm');
    assert.equal(m.supported, false, call.func);
    const vf = H.variantFiles({ id: 'A', files: fs0 }, { N: 4, seed: 1, calls: [call], opaque: true }, '', null);
    assert.match(vf.problems.join('\n'), MAN, call.func);
  }
  // wymiar 0: błąd przed kompilacją
  const fs1 = files(SRC);
  const vla = callsOf(fs1).find((c) => c.func === 'f_vla');
  Object.assign(argOf(vla, 'n'), { value: '0' });
  const chk = H.checkSpec({ N: 4, seed: 1, calls: [vla], opaque: true }, fs1, '');
  assert.ok(chk.some((x) => x.level === 'err' && x.ai === 1 && /wymiar tablicy \(n\)/.test(x.msg)));
});

test('enum with a constant above 32 bits: the argument and the result are 64-bit', () => {
  const fs0 = files(SRC);
  const call = callsOf(fs0).find((c) => c.func === 'f_enum8');
  assert.equal(argOf(call, 'e').type, 'i64');
  assert.equal(call.ret, 'i64');
  argOf(call, 'e').value = 'B1';
  const main = H.variantFiles({ id: 'A', files: fs0 }, { N: 4, seed: 1, calls: [call], opaque: true }, '', null).files[
    'cl_main.c'
  ];
  assert.match(main, /volatile int64_t cl_0v_e = B1;/);
  assert.match(main, /int64_t cl_out = cl_ret; CL_OUTPUT\("f_enum8 → wynik", &cl_out, 1, 8\);/);
  // panel i porównanie wyjść: jedna liczba i64 z tolerancją jak dla liczb całkowitych (nie „bajt po bajcie”)
  const ret = H.observed(call).find((o) => o.key === 'ret');
  assert.deepEqual([ret.type, ret.bytes, ret.tol.kind], ['i64', false, 'exact']);
  // enum mieszczący się w 32 bitach bez zmian
  const small = callsOf(files('enum s { S0, S1 = 0xffffffffu };\nenum s fs(enum s v) { return v; }'))[0];
  assert.equal(small.ret, 'i32');
  assert.equal(small.args[0].type, 'i32');
});

test('int64_t and uint64_t parameters: values beyond 2^53 reach C exactly, the range in messages is the real one', () => {
  const fs0 = files(SRC);
  const calls = callsOf(fs0);
  const i = calls.find((c) => c.func === 'f_i64'),
    u = calls.find((c) => c.func === 'f_u64');
  // 2^60 + 1 i 2^64 − 1: liczba JS zaokrągliłaby je do 2^60 i 2^64
  i.args[0].value = '1152921504606846977';
  u.args[0].value = '18446744073709551615';
  const spec = { N: 4, seed: 1, calls: [i, u], opaque: true };
  assert.deepEqual(H.checkSpec(spec, fs0, ''), []);
  const main = H.variantFiles({ id: 'A', files: fs0 }, spec, '', null).files['cl_main.c'];
  assert.match(main, /volatile int64_t cl_0v_a = 1152921504606846977LL;/);
  assert.match(main, /volatile uint64_t cl_1v_b = 18446744073709551615ULL;/);
  // poza typem: komunikat z prawdziwym zakresem (C11 7.20.2.1) i właściwym kierunkiem poprawki
  i.args[0].value = '9223372036854775808';
  u.args[0].value = '-1';
  const chk = H.checkSpec(spec, fs0, '');
  const e0 = chk.find((x) => x.ci === 0 && x.field === 'value'),
    e1 = chk.find((x) => x.ci === 1 && x.field === 'value');
  assert.equal(
    e0.msg,
    '9223372036854775808 nie mieści się w typie int64_t (-9223372036854775808…9223372036854775807).',
  );
  assert.equal(e0.hint, 'Wpisz mniejszą wartość.');
  assert.equal(e1.msg, '-1 nie mieści się w typie uint64_t (0…18446744073709551615).');
  assert.equal(e1.hint, 'Wpisz większą wartość.');
  // dane bufora int64_t są liczbami JS: granica to 2^53 − 1 i komunikat mówi to wprost, a nie „poza typem”
  const b64 = callsOf(files('#include <stdint.h>\nint64_t h(const int64_t *x, int n) { return x[0] + n; }'));
  Object.assign(b64[0].args[0], { fill: 'const', value: '1152921504606846977' });
  const eb = H.checkSpec(
    { N: 4, seed: 1, calls: b64, opaque: true },
    files('#include <stdint.h>\nint64_t h(const int64_t *x, int n) { return x[0] + n; }'),
    '',
  );
  assert.match(eb[0].msg, /poza zakresem danych, które generator zapisuje dokładnie dla int64_t .*±\(2\^53 − 1\)/);
  // int8_t poniżej zakresu: też „większą”
  const s8 = callsOf(files('#include <stdint.h>\nint g(int8_t v) { return v; }'));
  s8[0].args[0].value = '-200';
  const e8 = H.checkSpec(
    { N: 4, seed: 1, calls: s8, opaque: true },
    files('#include <stdint.h>\nint g(int8_t v) { return v; }'),
    '',
  );
  assert.equal(e8[0].hint, 'Wpisz większą wartość.');
});

test('variadic function: a warning says that only the named parameters are passed', () => {
  const fs0 = files('int f_var(int n, ...) { return n; }');
  const chk = H.checkSpec({ N: 4, seed: 1, calls: callsOf(fs0), opaque: true }, fs0, '');
  const w = chk.find((x) => x.field === 'func');
  assert.ok(w, JSON.stringify(chk));
  assert.equal(w.level, 'warn');
  assert.match(w.msg, /zmienną liczbę argumentów/);
  assert.match(w.hint, MAN);
});

test('unsupported parameter: both messages name the harness button and the checkbox that exist in the app', () => {
  const fs0 = files('int f_fp(int (*cb)(int), int x) { return cb(x); }');
  const calls = callsOf(fs0);
  const chk = H.checkSpec({ N: 4, seed: 1, calls, opaque: true }, fs0, '');
  assert.match(chk.find((x) => x.field === 'type').hint, MAN);
  const vf = H.variantFiles({ id: 'A', files: fs0 }, { N: 4, seed: 1, calls, opaque: true }, '', null);
  assert.match(vf.problems[0], MAN);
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
    job = Job("logic_types")
    res = fragment_build(job, dict(req, toolchain=tc["id"]))
    out[tc["kind"]] = [dict(b, path=job.files.get((b.get("elf") or "").rsplit("/", 1)[-1])) for b in res["builds"]]
json.dump(out, sys.stdout)
`;

test(
  'strings, variable length arrays, an 8-byte enum and C++ constexpr: GCC and clang builds give the values of the C standard',
  { skip: !HAVE_PY && 'python3 not available', timeout: 600e3 },
  (t) => {
    const fs0 = files(SRC);
    const calls = callsOf(fs0);
    const c = (n) => calls.find((x) => x.func === n);
    argOf(c('f_enum8'), 'e').value = 'B1';
    Object.assign(argOf(c('f_up'), 'buf'), { fill: 'csv', csv: '97,66,122,33,0' });
    Object.assign(argOf(c('f_vla'), 'n'), { value: '3' });
    Object.assign(argOf(c('f_vla'), 'm'), { fill: 'const', value: '2' });
    Object.assign(argOf(c('f_rows'), 'rows'), { value: '2' });
    Object.assign(argOf(c('f_rows'), 'cols'), { value: '5' });
    Object.assign(argOf(c('f_rows'), 'a'), { fill: 'const', value: '0.5' });
    Object.assign(argOf(c('f_vla1'), 'x'), { fill: 'const', value: '0.25' });
    argOf(c('f_i64'), 'a').value = '1152921504606846977';
    argOf(c('f_u64'), 'b').value = '18446744073709551615';
    const vf = H.variantFiles({ id: 'A', files: fs0 }, { N: 6, seed: 1, calls, opaque: true }, '', null);
    assert.deepEqual(vf.problems, []);
    const cpp = [{ name: 'kod.cpp', code: CPP }];
    const pcalls = callsOf(cpp);
    for (const x of pcalls) x.args[0].value = '3';
    const pf = H.variantFiles({ id: 'P', files: cpp }, { N: 4, seed: 1, calls: pcalls, opaque: true }, '', null);
    assert.deepEqual(pf.problems, []);
    const configs = [
      { id: 'm4_O2', core: 'm4', opt: 'O2', lto: false, fpu: 'hard' },
      { id: 'm0_O0', core: 'm0', opt: 'O0', lto: false, fpu: 'soft' },
    ];
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-logic-types-'));
    try {
      const r = spawnSync('python3', ['-c', BUILD_PY, ROOT], {
        input: JSON.stringify({
          variants: [
            { id: 'A', name: 'A', files: vf.files },
            { id: 'P', name: 'P', files: pf.files },
          ],
          configs,
        }),
        env: Object.assign({}, process.env, { CORTEXLAB_WORK: work }),
        maxBuffer: 1 << 27,
        encoding: 'utf8',
      });
      assert.equal(r.status, 0, r.stderr);
      const res = JSON.parse(r.stdout);
      if (!Object.keys(res).length) return t.skip('no ARM toolchain found');
      // B2 = 0x100000000 + 1; napis N = 6: 5 znaków i '\\0'; f_up: "aBz!" → "ABZ!" (4 znaki przed '\\0');
      // ślad macierzy 3×3 dwójek = 6; suma wiersza 5 × 0,5 = 2,5; suma 6 × 0,25 = 1,5 (n = N = 6)
      const want = {
        // C++: constexpr sq(3) = 9 wołane z usesq, plain(3) = 3 + 1
        P: { 'usesq → wynik': { type: 'i32', values: [9] }, 'plain → wynik': { type: 'i32', values: [4] } },
      };
      want.A = {
        'f_enum8 → wynik': { type: 'i64', values: [4294967297] },
        'f_str → wynik': { type: 'i32', values: [5] },
        'f_up → wynik': { type: 'i32', values: [4] },
        'f_up → buf': { type: 'u8', values: [65, 66, 90, 33, 0, 0] },
        'f_vla → wynik': { type: 'i32', values: [6] },
        'f_rows → y': { type: 'f32', values: [2.5, 2.5] },
        'f_vla1 → wynik': { type: 'f32', values: [1.5] },
        // wynik 64-bitowy idzie jako 8 bajtów little-endian: 2^60 + 2 = 0x1000000000000002, 2^64 − 2 = 0xFFFF…FE
        'f_i64 → wynik': { type: 'u8', values: [2, 0, 0, 0, 0, 0, 0, 0x10] },
        'f_u64 → wynik': { type: 'u8', values: [0xfe, 255, 255, 255, 255, 255, 255, 255] },
      };
      t.diagnostic(`toolchains: ${Object.keys(res).join(', ')}`);
      for (const [kind, builds] of Object.entries(res)) {
        assert.equal(builds.length, 2 * configs.length, kind);
        for (const b of builds) {
          const key = `${kind} ${b.variant} ${b.config}`;
          assert.ok(b.ok, `${key}: ${b.log}`);
          const core = configs.find((x) => x.id === b.config).core;
          const run = CL.Machine.run(CL.ELF.parseELF(fs.readFileSync(b.path)), {
            maxIns: 20e6,
            core: CL.Timing.CORES[core],
          });
          assert.ok(run.ok, `${key}: ${JSON.stringify(run.halted)}`);
          for (const [name, w] of Object.entries(want[b.variant])) {
            const o = run.outputs.find((x) => x.name === name);
            assert.ok(o, `${key} ${name}`);
            assert.deepEqual({ type: o.type, values: Array.from(o.values) }, w, `${key} ${name}`);
          }
        }
      }
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  },
);
