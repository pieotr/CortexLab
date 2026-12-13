'use strict';
// "Co mierzymy": saved specs keep loading (format migration), the configuration proposed from the types compiles,
// configuration errors are found before compiling, the function list follows the code, and every example and
// randomly configured function compiles with GCC and clang and runs in the emulator.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js', 'app/examples.js', 'app/runner.js', 'app/outputs.js']);
const H = CL.Harness,
  EX = CL.Examples,
  O = CL.Outputs;

const fnOf = (files, name) => H.funcList(files).find((f) => f.name === name).fn;
const argOf = (call, name) => call.args.find((a) => a.name === name);
const errs = (spec, files, tests) => H.checkSpec(spec, files, tests || '').filter((x) => x.level === 'err');

// ------------------------------------------------------------------ format zapisu
test('old saved specs keep what they measured: one data set, arguments known to the compiler', () => {
  const old = {
    N: 128,
    seed: 3,
    reps: 2,
    calls: [
      {
        func: 'f',
        ret: 'f32',
        retC: 'float',
        args: [{ name: 'x', kind: 'buf', type: 'f32', supported: true, len: 'N', fill: 'sine', dir: 'in' }],
      },
    ],
  };
  const m = H.migrateSpec(old);
  assert.equal(m.v, H.SPEC_V);
  assert.equal(m.sets, 1);
  assert.equal(m.opaque, false);
  assert.equal(m.N, 128);
  assert.equal(m.reps, 2);
  assert.equal(H.migrateSpec(Object.assign({}, old, { opaque: true })).opaque, true);
  // idempotentna i bez zmiany oryginału
  assert.deepEqual(H.migrateSpec(m), m);
  assert.equal(old.v, undefined);
  // nowy format: trzy zestawy (user-guide: „Zestawy danych (domyślnie 3)”), argumenty ukryte przed kompilatorem
  const n = H.migrateSpec({ v: 2, calls: [] });
  assert.equal(n.sets, 3);
  assert.equal(n.opaque, true);
  // śmieci z pliku: wartości przycięte do tego, co pozwala formularz (Powtórzenia 1–20, Zestawy 1–MAX_SETS),
  // wywołania bez funkcji pominięte
  const j = H.migrateSpec({ N: -5, reps: 99, sets: 'x', calls: [null, { args: [] }, { func: 'g' }] });
  assert.equal(j.N, 1);
  assert.equal(j.reps, 20);
  assert.equal(j.sets, 1, 'an old spec has one set');
  assert.equal(H.migrateSpec({ v: 2, sets: 'x' }).sets, 3, 'a new spec with an unreadable count: the default');
  assert.equal(H.migrateSpec({ v: 2, sets: 99 }).sets, H.MAX_SETS, 'not more sets than the form allows');
  assert.equal(H.migrateSpec({ v: 2, sets: 0, reps: 0 }).sets, 1);
  assert.deepEqual(
    j.calls.map((c) => [c.func, c.args.length]),
    [['g', 0]],
  );
  assert.deepEqual(H.migrateSpec(null).calls, []);
});

test('the old global float tolerance (ULP of the output scale) becomes a relative tolerance of float outputs', () => {
  const old = {
    calls: [
      {
        func: 'f',
        ret: 'f32',
        args: [
          { name: 'y', kind: 'buf', type: 'f32', supported: true, len: 'N', dir: 'out' },
          { name: 'k', kind: 'buf', type: 'i32', supported: true, len: 'N', dir: 'out' },
        ],
      },
    ],
  };
  const m = H.migrateSpec(old, 64);
  assert.deepEqual(m.calls[0].retTol, { kind: 'rel', value: Number((64 * 2 ** -23).toPrecision(3)) });
  assert.equal(m.calls[0].args[0].tol.kind, 'rel');
  assert.equal(m.calls[0].args[1].tol, undefined, 'integers stay exact');
  // 16 ULP to dawna wartość domyślna (nie wybór użytkownika): wyjścia dostają nową domyślną tolerancję
  assert.equal(H.migrateSpec(old, 16).calls[0].retTol, undefined, 'the old default sets no tolerance of its own');
});

test('old generated code is unchanged for old specs (one set, one measurement)', () => {
  const ex = EX.byId('dot');
  const old = JSON.parse(JSON.stringify(ex.bench));
  delete old.v;
  const gen = (spec) => H.mainC(H.resolveSpec(spec, ex.variants[0].files, ex.tests, ''), [], []).code;
  const code = gen(old);
  assert.match(code, /CL_KEEP float cl_0_a\[256\] = \{/);
  // argumenty jako stałe (kompilator je zna), jedno wywołanie bez pętli po zestawach
  assert.match(code, /cl_ret = dot_f32\(cl_0_a, cl_0_b, 256\);/);
  // kontrola: ten sam przykład w nowym formacie ma zestawy (licznik cl_s, wyjścia „[zestaw 2]”), więc brak tych
  // śladów w starym kodzie coś znaczy, także po zmianie nazw pomocniczych zmiennych
  const now = gen(H.migrateSpec(ex.bench));
  assert.match(now, /\bcl_s\b/);
  assert.match(now, /dot_f32 → wynik \[zestaw 2\]/);
  assert.doesNotMatch(code, /\bcl_s\b/);
  assert.doesNotMatch(code, /\[zestaw \d/);
});

test('with several data sets only set 1 opens and closes the measurement (a board keeps its time)', () => {
  const ex = EX.byId('dot');
  const markers = (spec) =>
    H.mainC(H.resolveSpec(spec, ex.variants[0].files, ex.tests, ''), [], [])
      .code.split('\n')
      .map((l) => l.trim().replace(/\s*\/\*.*$/, ''))
      .filter((l) => /^(if \(cl_s == 0\) )?CL_BENCH_(BEGIN|END)/.test(l));
  const spec = H.migrateSpec(ex.bench);
  assert.equal(spec.sets, 3);
  assert.deepEqual(markers(spec), ['if (cl_s == 0) CL_BENCH_BEGIN(0, "dot_f32");', 'if (cl_s == 0) CL_BENCH_END(0);']);
  // „mierz każdy zestaw”: każdy przebieg ma parę znaczników
  assert.deepEqual(markers(Object.assign({}, spec, { measure: 'all' })), [
    'CL_BENCH_BEGIN(0, "dot_f32");',
    'CL_BENCH_END(0);',
  ]);
});

test('every example and lesson spec loads, is valid and pristine after loading', () => {
  // jak isPristine w main.js: JSON bez pól „_” (dopisuje je generator)
  const strip = (x) => JSON.stringify(x, (k, v) => (k.charAt(0) === '_' ? undefined : v));
  for (const ex of EX.list) {
    const m = H.migrateSpec(ex.bench);
    assert.equal(m.v, H.SPEC_V, ex.id);
    for (const v of ex.variants) assert.deepEqual(errs(m, v.files, ex.tests), [], `${ex.id}/${v.id}`);
    // otwarty przykład (S.bench = migrateSpec(ex.bench)) porównany z przykładem: bez zmian, więc „nietknięty”
    assert.equal(strip(H.migrateSpec(m)), strip(m), `${ex.id}: loading twice changes nothing`);
  }
  assert.equal(H.migrateSpec(EX.byId('lto').bench).opaque, false, 'the -flto trap keeps constant arguments');
  assert.equal(H.migrateSpec(EX.byId('dot').bench).opaque, true);
});

// ------------------------------------------------------------------ propozycja z typów
const KOD = `#include <stdint.h>
#include <stdbool.h>
typedef enum { LOW, MID = 4, HIGH } level_t;
typedef struct { float gain; int16_t off; level_t lvl; bool on; float c[3]; int count; } cfg_t;
typedef struct { float z; int idx; } st_t;
float fz(const float *x, const float *h, float *y, int n, int taps)
{
  float s = 0;
  for (int i = 0; i < n; i++) { float a = 0; for (int k = 0; k < taps; k++) a += x[i + k] * h[k]; y[i] = a; s += a; }
  return s;
}
int32_t iq(const int16_t *a, int16_t *b, int len, level_t m, uint8_t k)
{
  int32_t s = 0;
  for (int i = 0; i < len; i++) { b[i] = (int16_t)(a[i] >> (k & 7)); s += b[i] * (int)m; }
  return s;
}
void sv(const cfg_t *cfg, st_t *st, float *out, int n)
{
  for (int i = 0; i < n; i++) { st->z = st->z * 0.5f + cfg->gain * (float)i + cfg->off + cfg->c[i % 3]; out[i] = cfg->on ? st->z : -st->z; }
  st->idx += n + (int)cfg->lvl;
}
double dd(const double *x, uint32_t n, double g) { double s = 0; for (uint32_t i = 0; i < n; i++) s += x[i] * g; return s; }
level_t pick(int8_t v, const uint16_t *t, int count) { int s = v; for (int i = 0; i < count; i++) s += t[i] & 3; return s > 4 ? HIGH : s > 0 ? MID : LOW; }
cfg_t mk(cfg_t c, float g) { c.gain *= g; c.count = 0; return c; }
static int hidden(int x) { return x; }
int main_like(void) { return hidden(1); }
`;
const FILES = [{ name: 'kod.c', code: KOD }];

test('the proposal from the types: roles, sizes, enum and structure members', () => {
  const s = H.newSpec(fnOf(FILES, 'fz'), FILES);
  assert.equal(s.v, H.SPEC_V);
  const c = s.calls[0];
  assert.equal(argOf(c, 'x').dir, 'in');
  assert.equal(argOf(c, 'x').len, 'n + taps - 1');
  assert.equal(argOf(c, 'h').len, 'taps');
  assert.equal(argOf(c, 'y').dir, 'out');
  assert.equal(argOf(c, 'n').value, 'N');
  assert.equal(argOf(c, 'taps').value, 32);
  assert.deepEqual(
    H.observed(c).map((o) => o.name),
    ['fz → wynik', 'fz → y'],
  );
  const iq = H.newSpec(fnOf(FILES, 'iq'), FILES).calls[0];
  assert.equal(argOf(iq, 'b').dir, 'inout', 'non-const buffer without an output name: data in, result out');
  assert.equal(argOf(iq, 'm').value, 'LOW');
  assert.deepEqual(argOf(iq, 'm')._consts, ['LOW', 'MID', 'HIGH']);
  const sv = H.newSpec(fnOf(FILES, 'sv'), FILES).calls[0];
  const cfg = argOf(sv, 'cfg');
  assert.equal(cfg.fill, 'fields');
  assert.deepEqual(
    cfg._fields.map((e) => e.path + (e.zero ? '=0' : '')),
    ['gain', 'off', 'lvl', 'on', 'c', 'count=0'],
  );
  assert.equal(argOf(sv, 'st').fill, 'fields', 'state structure: members get values too');
  // user-guide: „liczniki i indeksy (count, idx, len, head…) 0”
  assert.deepEqual(
    argOf(sv, 'st')._fields.map((e) => e.path + (e.zero ? '=0' : '')),
    ['z', 'idx=0'],
  );
  assert.equal(argOf(sv, 'cfg').len, '1');
  const code = H.mainC(H.resolveSpec(H.newSpec(fnOf(FILES, 'sv'), FILES), FILES, '', ''), [], []).code;
  assert.match(code, /static const int cl_e0\[3\] = \{ LOW, MID, HIGH \};/);
  assert.match(code, /cl_0_cfg\[cl_i\]\.gain = \(float\)/);
  assert.match(code, /sizeof cl_0_cfg\[cl_i\]\.c \/ sizeof cl_0_cfg\[cl_i\]\.c\[0\]/);
  assert.doesNotMatch(code, /\.count =/, 'counters stay 0');
  // pole ustalone przez użytkownika
  const s2 = H.newSpec(fnOf(FILES, 'sv'), FILES);
  argOf(s2.calls[0], 'cfg').fieldVals = { lvl: 'HIGH', gain: '0.25' };
  const code2 = H.mainC(H.resolveSpec(s2, FILES, '', ''), [], []).code;
  assert.match(code2, /\.lvl = HIGH;/);
  assert.match(code2, /\.gain = 0\.25f;/);
});

test('the function list follows the code in the editor, without compiling', () => {
  const files = [
    {
      name: 'kod.c',
      code: 'int a(int x) { return x; }\nstatic int s(void) { return 0; }\nint main(void) { return 0; }\n',
    },
  ];
  assert.deepEqual(
    H.funcList(files).map((f) => f.name),
    ['a'],
  );
  files[0].code += 'float b(const float *x, int n) { return x[n - 1]; }\n';
  files.push({ name: 'dsp.c', code: 'void c(short *y, int n) { (void)y; (void)n; }\nint a(int x);\n' });
  assert.deepEqual(
    H.funcList(files).map((f) => f.name + '@' + f.file),
    ['a@kod.c', 'b@kod.c', 'c@dsp.c'],
  );
  files[0].code = files[0].code.replace('int a(int x) {', 'static int a(int x) {');
  assert.deepEqual(
    H.funcList(files).map((f) => f.name),
    ['b', 'c'],
  );
  // nagłówek dołączony przez jeden plik .c: jego funkcje są na liście, ale static inline nie (user-guide: bez static)
  files[1].code = '#include "pom.h"\n' + files[1].code;
  files.push({
    name: 'pom.h',
    code: 'static inline int pom_s(int x) { return x; }\nint pom(int x) { return pom_s(x); }\n',
  });
  assert.deepEqual(
    H.funcList(files).map((f) => f.name),
    ['b', 'c', 'pom'],
  );
  files.pop();
  files[1].code = files[1].code.replace('#include "pom.h"\n', '');
  // wybrana funkcja zniknęła z kodu: błąd przed kompilacją, a generator i tak daje kod bez wywołania
  const spec = H.newSpec(fnOf([{ name: 'k.c', code: 'int a(int x) { return x; }' }], 'a'), files);
  const e = errs(spec, files);
  assert.equal(e[0].field, 'func');
  assert.match(e[0].msg, /nie ma w kodzie/);
});

// ------------------------------------------------------------------ błędy przed kompilacją
// user-guide („Błędy konfiguracji”): wartość spoza typu, nieznana stała, długość, której nie da się policzyć, „od”
// większe niż „do”, CSV z tekstem albo liczbami spoza typu, ULP dla liczb całkowitych, za dużo danych na RAM, brak
// funkcji referencyjnej to błędy (blokują kompilację); bufor krótszy niż n + taps - 1 i krótkie CSV to uwagi
test('configuration errors are found at the field, with a hint, before compiling', () => {
  const spec = H.newSpec(fnOf(FILES, 'iq'), FILES);
  const c = spec.calls[0];
  const at = (ai, field) => H.checkSpec(spec, FILES, '').filter((x) => x.ai === ai && x.field === field);
  const a = c.args.indexOf(argOf(c, 'a')),
    k = c.args.indexOf(argOf(c, 'k')),
    m = c.args.indexOf(argOf(c, 'm'));
  assert.deepEqual(errs(spec, FILES), []);
  // pierwsza uwaga przy polu: musi być błędem (blokuje kompilację), nie uwagą
  const err = (ai, field, re) => {
    const x = at(ai, field)[0];
    assert.ok(x, `no message at ${ai}/${field}`);
    assert.equal(x.level, 'err', x.msg);
    if (re) assert.match(x.msg, re);
  };
  argOf(c, 'k').value = '300';
  err(k, 'value', /nie mieści się w typie uint8_t/);
  argOf(c, 'k').value = 'NIE_MA';
  err(k, 'value', /nie jest liczbą ani stałą/);
  argOf(c, 'k').value = '3';
  argOf(c, 'm').value = 'MAX';
  err(m, 'value');
  argOf(c, 'm').value = '*';
  assert.deepEqual(errs(spec, FILES), []);
  argOf(c, 'a').min = '100';
  argOf(c, 'a').max = '-100';
  err(a, 'max');
  assert.equal(at(a, 'max')[0].fix.key, 'swap');
  argOf(c, 'a').min = '-40000';
  argOf(c, 'a').max = '';
  err(a, 'min', /int16_t/);
  delete argOf(c, 'a').min;
  argOf(c, 'a').fill = 'csv';
  argOf(c, 'a').csv = 'x;y;1';
  err(a, 'csv', /„x” nie jest liczbą/);
  argOf(c, 'a').csv = '1;70000;3';
  err(a, 'csv', /70000 nie mieści się w typie int16_t/);
  argOf(c, 'a').csv = '1;2;3';
  assert.equal(at(a, 'csv')[0].level, 'warn', 'fewer values than elements: repeated');
  assert.deepEqual(
    [at(a, 'csv')[0].fix.key, at(a, 'csv')[0].fix.value],
    ['len', '3'],
    'fix: buffer as long as the data',
  );
  argOf(c, 'a').fill = 'const';
  argOf(c, 'a').value = '1e9';
  err(a, 'const');
  argOf(c, 'a').value = '7';
  argOf(c, 'a').len = 'len +';
  err(a, 'len', /nie da się policzyć/);
  argOf(c, 'a').len = '0';
  err(a, 'len');
  argOf(c, 'a').len = 'N';
  c.retTol = { kind: 'ulp', value: 4 };
  err(-1, 'tol', /ULP dotyczy tylko liczb float/);
  c.retTol = { kind: 'abs', value: 'dużo' };
  err(-1, 'tol');
  c.retTol = { kind: 'abs', value: 2 };
  c.retExpect = '1, 2';
  err(-1, 'expect', /jedna liczba/);
  c.retExpect = '12';
  c.ref = 'iq_ref';
  err(null, 'ref', /nie ma w kodzie ani w testy\.c/);
  assert.deepEqual(
    errs(spec, FILES, 'int32_t iq_ref(const int16_t *a, int16_t *b, int len, level_t m, uint8_t k) { return 0; }'),
    [],
  );
  c.watchRet = false;
  argOf(c, 'b').watch = false;
  assert.equal(H.checkSpec(spec, FILES, '').find((x) => x.field === 'watch').level, 'warn');
  // za dużo danych na RAM: runtime/cl_link.ld ma 512 KiB RAM, z tego 32 KiB sterta i stos, więc bufor double
  // 61440 × 8 B = 480 KiB nie zmieści się obok danych harnessu; 32768 × 8 B = 256 KiB się mieści
  const s2 = H.newSpec(fnOf(FILES, 'dd'), FILES);
  const ram = (n) => {
    s2.N = n;
    return H.checkSpec(s2, FILES, '')
      .filter((x) => x.field === 'N')
      .map((x) => x.level);
  };
  assert.deepEqual(ram(61440), ['err']);
  assert.deepEqual(ram(65536), ['err']);
  assert.deepEqual(ram(32768), []);
  // struktura: wartość pola
  const s3 = H.newSpec(fnOf(FILES, 'sv'), FILES);
  argOf(s3.calls[0], 'cfg').fieldVals = { lvl: 'BARDZO', off: '70000' };
  assert.deepEqual(
    errs(s3, FILES)
      .map((x) => x.field)
      .sort(),
    ['f:lvl', 'f:off'],
  );
  // parametr rozmiaru nie zmienia się między zestawami (bufory mają stałą długość)
  const s4 = H.newSpec(fnOf(FILES, 'fz'), FILES);
  argOf(s4.calls[0], 'taps').vary = true;
  assert.equal(H.checkSpec(s4, FILES, '').find((x) => x.field === 'vary').level, 'warn');
  // tablica wartości na zestaw (3 zestawy): „<coś>_<parametr>[3] = {”
  const perSet = (code, p) => new RegExp(`\\w_${p}\\[3\\] = \\{`).test(code);
  const code4 = H.mainC(H.resolveSpec(s4, FILES, '', ''), [], []).code;
  assert.match(code4, /fz\(cl_0p_x, cl_0p_h, cl_0p_y, cl_0_n, cl_0_taps\)/);
  assert.ok(!perSet(code4, 'taps'), 'taps: one value for every set');
  // kontrola: skalar, od którego nie zależy długość (k w iq), dostaje wartość na każdy zestaw
  const s5 = H.newSpec(fnOf(FILES, 'iq'), FILES);
  Object.assign(argOf(s5.calls[0], 'k'), { vary: true, min: '1', max: '5' });
  assert.deepEqual(errs(s5, FILES), []);
  assert.ok(perSet(H.mainC(H.resolveSpec(s5, FILES, '', ''), [], []).code, 'k'), 'k: a value per set');
  // derived length too short: a warning with the fix
  argOf(s4.calls[0], 'x').len = 'n';
  const w = H.checkSpec(s4, FILES, '').find((x) => x.field === 'len');
  assert.equal(w.level, 'warn');
  assert.equal(w.fix.value, 'n + taps - 1');
});

test('compiling is blocked only by errors present in every variant (a missing function only where it is missing)', () => {
  const spec = H.newSpec(fnOf(FILES, 'iq'), FILES);
  const other = [{ name: 'b.c', code: 'int inna(int x) { return x; }' }];
  assert.deepEqual(
    H.blockers(
      spec,
      [
        { id: 'A', files: FILES },
        { id: 'B', files: other },
      ],
      '',
    ),
    [],
  );
  assert.equal(H.blockers(spec, [{ id: 'B', files: other }], '')[0].field, 'func');
  argOf(spec.calls[0], 'k').value = '-1';
  const b = H.blockers(spec, [{ id: 'A', files: FILES }], '');
  assert.equal(b.length, 1);
  assert.deepEqual(b[0].variants, ['A']);
});

test('two input buffers never get the same data, also with the sine', () => {
  const s = H.newSpec(fnOf(FILES, 'fz'), FILES);
  argOf(s.calls[0], 'h').fill = 'sine';
  argOf(s.calls[0], 'h').len = 'N + taps - 1';
  const code = H.mainC(H.resolveSpec(s, FILES, '', ''), [], []).code;
  const block = (n) => code.split(`cl_0init_${n}`)[1].split('};')[0];
  assert.notEqual(block('x'), block('h'));
  const g1 = H.genData('sine', 64, 'f32', 11, 0, '', [-1, 1]);
  const g2 = H.genData('sine', 64, 'f32', 12, 0, '', [-1, 1]);
  assert.notDeepEqual(g1, g2);
  assert.ok(g1.every((v) => v >= -1 && v <= 1));
});

// user-guide (Wejścia): „Enum: lista stałych z kodu albo »każda stała po kolei« (zestaw 1 pierwsza, zestaw 2 druga…)”
test('enum "each constant in turn": set 1 gets the first constant, set 2 the second, set 3 the third', () => {
  for (const opaque of [true, false]) {
    const s = H.newSpec(fnOf(FILES, 'iq'), FILES);
    s.opaque = opaque;
    argOf(s.calls[0], 'm').value = '*';
    assert.deepEqual(errs(s, FILES), []);
    const code = H.mainC(H.resolveSpec(s, FILES, '', ''), [], []).code;
    assert.match(code, /\w_m\[3\] = \{ LOW, MID, HIGH \};/, `opaque ${opaque}`);
  }
});

// ------------------------------------------------------------------ GCC i clang od początku do końca
const HAVE_PY = spawnSync('python3', ['--version'], { stdio: 'ignore' }).status === 0;
const ROOT = path.join(__dirname, '..', '..');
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
    job = Job("cfg")
    res = fragment_build(job, dict(req, toolchain=tc["id"]))
    out[tc["kind"]] = [dict(b, path=job.files.get((b.get("elf") or "").rsplit("/", 1)[-1])) for b in res["builds"]]
json.dump(out, sys.stdout)
`;
function buildAll(t, variants, configs) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-cfg-'));
  try {
    const r = spawnSync('python3', ['-c', BUILD_PY, ROOT], {
      input: JSON.stringify({ variants, configs }),
      env: Object.assign({}, process.env, { CORTEXLAB_WORK: work }),
      maxBuffer: 1 << 28,
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    const res = JSON.parse(r.stdout);
    // ELF-y do pamięci, zanim katalog zniknie
    for (const builds of Object.values(res)) for (const b of builds) if (b.ok) b.bytes = fs.readFileSync(b.path);
    return res;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
const runElf = (b, core) =>
  CL.Runner.groupBenches(CL.Machine.run(CL.ELF.parseELF(b.bytes), { maxIns: 40e6, core: CL.Timing.CORES[core] }));
/** Expected generated output names of a spec (every observed output in every data set, also of the reference). */
function expectedOuts(spec) {
  const out = [];
  for (const c of spec.calls)
    for (const o of H.observed(c))
      for (let s = 0; s < spec.sets; s++) {
        out.push(H.outName(o.name, s, false));
        if (c.ref) out.push(H.outName(o.name, s, true));
      }
  return out.sort();
}

test(
  'every example compiles with GCC and clang (M4 -O0, M4 -O2 -flto, M0 -Oz) and gives consistent outputs',
  { skip: !HAVE_PY && 'python3 not available', timeout: 900e3 },
  (t) => {
    const variants = [];
    for (const ex of EX.list) {
      const spec = H.migrateSpec(ex.bench);
      for (const v of ex.variants) {
        const vf = H.variantFiles(v, spec, ex.tests, null);
        assert.deepEqual(vf.problems, [], `${ex.id}/${v.id}`);
        variants.push({ id: `${ex.id}_${v.id}`, name: ex.id, files: vf.files });
      }
    }
    const configs = [
      { id: 'm4_O0', core: 'm4', opt: 'O0', lto: false, fpu: 'hard' },
      { id: 'm4_O2_lto', core: 'm4', opt: 'O2', lto: true, fpu: 'hard' },
      // clang -Oz na M0: kopie bez wyrównania przez __aeabi_uread4/8 (runtime/clang/cl_libc_min.c)
      { id: 'm0_Oz', core: 'm0', opt: 'Oz', lto: false, fpu: 'soft' },
    ];
    const res = buildAll(t, variants, configs);
    if (!Object.keys(res).length) return t.skip('no ARM toolchain found');
    t.diagnostic(`toolchains: ${Object.keys(res).join(', ')}`);
    const byVariant = new Map();
    for (const [kind, builds] of Object.entries(res))
      for (const b of builds) {
        const key = `${kind} ${b.variant}|${b.config}`;
        assert.ok(b.ok, `${key}: ${b.log}`);
        const run = runElf(b, b.config.split('_')[0]);
        assert.ok(run.ok, `${key}: ${JSON.stringify(run.halted)}`);
        assert.ok(run.outputs.length > 0, key);
        if (!byVariant.has(b.variant)) byVariant.set(b.variant, []);
        byVariant
          .get(b.variant)
          .push({ key: `${kind}|${b.config}`, variant: b.variant, outputs: run.outputs, files: [] });
      }
    for (const [v, builds] of byVariant) {
      const ex = EX.byId(v.replace(/_[A-Z]$/, ''));
      const c = O.consistency(builds, builds[0].key, H.outputSpecs(H.migrateSpec(ex.bench), {}));
      for (const [k, x] of c.cells)
        for (const [i, y] of x.row)
          // „skip” (nie do porównania) też ma poziom 0, ale znaczyłby, że wyjście nie zostało porównane
          assert.ok(['same', 'round'].includes(y.cls), `${v} ${k} ${c.rows[i].name}: ${y.cls} ${y.err}`);
    }
  },
);

/** Deterministic random numbers for the fuzzed configurations. */
function prng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
/** A random configuration the UI can produce (values, ranges, data kinds, roles, outputs, tolerances, options). */
function fuzzSpec(func, r) {
  const pick = (list) => list[Math.floor(r() * list.length)];
  const spec = H.newSpec(fnOf(FILES, func), FILES);
  spec.N = 1 + Math.floor(r() * 48);
  spec.sets = 1 + Math.floor(r() * 4);
  spec.reps = 1 + Math.floor(r() * 3);
  spec.seed = 1 + Math.floor(r() * 1000);
  spec.opaque = r() < 0.7;
  if (r() < 0.3) spec.measure = 'all';
  const c = spec.calls[0];
  if (r() < 0.3) c.ref = func + '_ref';
  if (r() < 0.3) c.watchRet = false;
  for (const a of c.args) {
    const [lo, hi] = H.typeRange(a);
    const fl = a.type === 'f32' || a.type === 'f64';
    const num = () => (fl ? (r() * 2 - 1) * 10 : Math.round(lo + r() * Math.min(hi - lo, 1e6)));
    if (a.kind === 'val') {
      if (a._consts) a.value = pick(a._consts.concat(['*']));
      else if (!H.fixedScalar(a, H.lenRefs(c))) {
        if (a.value !== 'N' && r() < 0.5) a.value = String(num());
        if (r() < 0.5) {
          a.vary = true;
          const x = num(),
            y = num();
          a.min = String(Math.min(x, y));
          a.max = String(Math.max(x, y));
        }
      }
      continue;
    }
    if (a.kind === 'buf' && !a._const && !a._rec && r() < 0.3) a.dir = pick(['in', 'out', 'inout']);
    if (a.kind === 'buf' && r() < 0.2) a.len = `(${a.len}) + ${1 + Math.floor(r() * 5)}`;
    if (a._rec || a.kind === 'obj') {
      a.fill = pick(['fields', 'fields', 'zeros', 'noise', 'const', 'csv']);
      if (a.fill === 'const') a.value = String(Math.floor(r() * 256));
      if (a.fill === 'csv') a.csv = '1, 2, 3, 250';
      if (a.fill === 'fields' && r() < 0.5) a.fieldVals = { gain: '0.5', lvl: 'MID' };
    } else if (a.kind === 'buf' && a.dir !== 'out') {
      a.fill = pick(H.FILLS.map((f) => f[0]));
      if (r() < 0.6) {
        const x = num(),
          y = num();
        a.min = String(Math.min(x, y));
        a.max = String(Math.max(x, y));
      }
      if (a.fill === 'const') a.value = String(num());
      if (a.fill === 'csv') a.csv = [num(), num(), num()].join('; ');
    }
    if (a.kind === 'buf' && !a._const) {
      if (r() < 0.3) a.watch = r() < 0.5;
      if (fl && r() < 0.5) a.tol = pick([{ kind: 'abs', value: 1e-3 }, { kind: 'ulp', value: 8 }, { kind: 'exact' }]);
      if (r() < 0.2) a.expect = '0';
    }
  }
  return spec;
}
const REF_TESTS = `
float fz_ref(const float *x, const float *h, float *y, int n, int taps) { return fz(x, h, y, n, taps); }
int32_t iq_ref(const int16_t *a, int16_t *b, int len, level_t m, uint8_t k) { return iq(a, b, len, m, k); }
void sv_ref(const cfg_t *cfg, st_t *st, float *out, int n) { sv(cfg, st, out, n); }
double dd_ref(const double *x, uint32_t n, double g) { return dd(x, n, g); }
level_t pick_ref(int8_t v, const uint16_t *t, int count) { return pick(v, t, count); }
cfg_t mk_ref(cfg_t c, float g) { return mk(c, g); }
`;

test(
  'random configurations from the configurator always compile with GCC and clang; valid ones run with all outputs',
  { skip: !HAVE_PY && 'python3 not available', timeout: 900e3 },
  (t) => {
    const r = prng(20261210);
    const funcs = ['fz', 'iq', 'sv', 'dd', 'pick', 'mk'];
    const cases = [];
    for (let i = 0; i < 18; i++) {
      const spec = fuzzSpec(funcs[i % funcs.length], r);
      // co trzeci przypadek celowo błędny: generator i tak daje kod, który się kompiluje
      if (i % 3 === 2) {
        const a = spec.calls[0].args[0];
        if (a.kind === 'val') a.value = 'NIE_MA_TAKIEJ';
        else a.len = 'n +';
      }
      const issues = H.checkSpec(spec, FILES, REF_TESTS);
      const valid = !issues.some((x) => x.level === 'err' || (x.field === 'len' && x.level === 'warn'));
      const vf = H.variantFiles({ id: 'F' + i, files: FILES }, spec, REF_TESTS, null);
      cases.push({ id: 'F' + i, spec, valid, files: vf.files });
    }
    assert.ok(cases.filter((c) => c.valid).length >= 8, 'enough valid configurations');
    const configs = [
      { id: 'm4_O2_lto', core: 'm4', opt: 'O2', lto: true, fpu: 'hard' },
      { id: 'm0_Os', core: 'm0', opt: 'Os', lto: false, fpu: 'soft' },
    ];
    const res = buildAll(
      t,
      cases.map((c) => ({ id: c.id, name: c.id, files: c.files })),
      configs,
    );
    if (!Object.keys(res).length) return t.skip('no ARM toolchain found');
    let ran = 0;
    for (const [kind, builds] of Object.entries(res))
      for (const b of builds) {
        const cs = cases.find((c) => c.id === b.variant);
        const key = `${kind} ${b.variant}|${b.config} ${JSON.stringify(cs.spec)}`;
        assert.ok(b.ok, `${key}: ${b.log}`);
        if (!cs.valid) continue;
        const run = runElf(b, b.config.split('_')[0]);
        assert.ok(run.ok, `${key}: ${JSON.stringify(run.halted)}`);
        assert.deepEqual(run.outputs.map((o) => o.name).sort(), expectedOuts(cs.spec), key);
        assert.equal(run.benches.length, 1, key);
        // funkcja referencyjna liczy to samo na tych samych danych
        for (const o of run.outputs) {
          const p = H.parseOutName(o.name);
          if (!p.ref) continue;
          const mine = run.outputs.find((x) => x.name === H.outName(p.base, p.set, false));
          assert.deepEqual(Array.from(o.values), Array.from(mine.values), `${key}: ${o.name}`);
        }
        const reps = cs.spec.measure === 'all' ? cs.spec.sets * cs.spec.reps : cs.spec.reps;
        assert.equal(run.benches[0].reps, reps, key);
        ran++;
      }
    t.diagnostic(`${Object.keys(res).join(', ')}: ${cases.length} configurations, ${ran} runs`);
    assert.ok(ran >= 8 * configs.length);
  },
);

test(
  'runtime: unaligned 4- and 8-byte reads and writes (__aeabi_uread4/8, __aeabi_uwrite4/8)',
  { skip: !HAVE_PY && 'python3 not available', timeout: 300e3 },
  (t) => {
    const main = `#include "cl_harness.h"
int __aeabi_uread4(void *p);
int __aeabi_uwrite4(int v, void *p);
long long __aeabi_uread8(void *p);
long long __aeabi_uwrite8(long long v, void *p);
static uint8_t buf[24] __attribute__((aligned(4)));
int main(void)
{
  for (int i = 0; i < 24; i++) buf[i] = (uint8_t)(i * 17 + 3);
  int32_t r[4];
  r[0] = __aeabi_uread4(buf + 1);
  r[1] = __aeabi_uread4(buf + 3);
  long long q = __aeabi_uread8(buf + 5);
  r[2] = (int32_t)q;
  r[3] = (int32_t)(q >> 32);
  __aeabi_uwrite4(0x11223344, buf + 9);
  __aeabi_uwrite8(0x0102030405060708LL, buf + 14);
  CL_OUTPUT_I32("r", r, 4);
  CL_OUTPUT("bytes", buf, 24, 7);
  return 0;
}
`;
    const vf = H.variantFiles(
      { id: 'U', files: [{ name: 'kod.c', code: 'int dummy(int x) { return x; }\n' }] },
      H.newSpec(null),
      '',
      main,
    );
    const res = buildAll(
      t,
      [{ id: 'U', name: 'U', files: vf.files }],
      [{ id: 'm0_Oz', core: 'm0', opt: 'Oz', lto: false, fpu: 'soft' }],
    );
    if (!Object.keys(res).length) return t.skip('no ARM toolchain found');
    const b0 = Array.from({ length: 24 }, (_, i) => (i * 17 + 3) & 255);
    const le = (i) => b0[i] | (b0[i + 1] << 8) | (b0[i + 2] << 16) | (b0[i + 3] << 24) | 0;
    const bytes = b0.slice();
    [0x44, 0x33, 0x22, 0x11].forEach((v, i) => (bytes[9 + i] = v));
    [8, 7, 6, 5, 4, 3, 2, 1].forEach((v, i) => (bytes[14 + i] = v));
    for (const [kind, builds] of Object.entries(res)) {
      const b = builds[0];
      assert.ok(b.ok, `${kind}: ${b.log}`);
      const run = runElf(b, 'm0');
      assert.ok(run.ok, `${kind}: ${JSON.stringify(run.halted)}`);
      const by = Object.fromEntries(run.outputs.map((o) => [o.name, Array.from(o.values)]));
      assert.deepEqual(by.r, [le(1), le(3), le(5), le(9)], kind);
      assert.deepEqual(by.bytes, bytes, kind);
    }
  },
);
