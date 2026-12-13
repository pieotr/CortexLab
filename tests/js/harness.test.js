'use strict';
// Benchmark harness (harness.js): arguments guessed from a function signature, arguments hidden from the compiler,
// C fallbacks of the DSP intrinsics in cl_harness.h, renames of the measured function followed across the variants
// and testy.c, checks of the settings and of the variants before compiling. The generated files themselves:
// harness_gen.test.js; grouping of the measurements: runner.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, load, tmpDir } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js']);

/** Guessed arguments of the only function in `code`, as { name: value or buffer length }. */
function guess(code) {
  const fn = CL.C.scanTop(code).funcs[0];
  const call = CL.Harness.guessSpec(fn);
  return Object.fromEntries(call.args.map((a) => [a.name, a.kind === 'buf' ? `[${a.len}]` : a.value]));
}

// docs/user-guide.md (Rozmiar danych N): parameters of the size (`n`, `len`, `count`, `blockSize`…) get N, numbers of
// coefficients (`taps`, `numTaps`, `h_len`…) get 32 and the input buffer of a filter `n + taps - 1`
test('size parameters get N', () => {
  for (const name of [
    'n',
    'len',
    'count',
    'size',
    'N',
    'blockSize',
    'n_len',
    'x_len',
    'numSamples',
    'num_samples',
    'sample_count',
  ]) {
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

// docs/user-guide.md (Ukryj wartości argumentów przed kompilatorem): the arguments are read from volatile variables
// just before the call, so the compiler (also with -flto) does not know their values. Checked by following each
// argument of the call back to its volatile source, whatever the generated names are.
test('opaque arguments: the call gets values read from volatile variables, not constants or buffer addresses', () => {
  const fn = CL.C.scanTop('void fir(const float *x, float *y, int n, int taps) {}').funcs[0];
  const spec = { N: 64, seed: 1, calls: [CL.Harness.guessSpec(fn)] };
  const callArgs = (code) => /\bfir\(([^)]*)\);/.exec(code)[1].split(/,\s*/);
  // without the option: n = N and taps = 32 are constants of the call
  const plain = CL.Harness.mainC(spec, [], []).code;
  assert.deepEqual(callArgs(plain).slice(2), ['64', '32']);
  spec.opaque = true;
  const opq = CL.Harness.mainC(spec, [], []).code;
  const args = callArgs(opq);
  // argument ← local copy made from a volatile variable ← value the volatile variable holds
  const readFrom = (a) => (new RegExp(`\\b${a} = (\\w+);`).exec(opq) || [])[1];
  const held = (v) => (new RegExp(`\\bvolatile\\s+(?:[\\w ]+\\s)?${v} = (\\w+);`).exec(opq) || [])[1];
  const values = args.map((a) => held(readFrom(a)));
  assert.deepEqual(values.slice(2), ['64', '32'], `${args}`);
  // buffers: the volatile pointers hold the real buffers; the output is read from the buffer the call got
  const yBuf = /CL_OUTPUT\("fir → y", (\w+), 64,/.exec(opq)[1];
  assert.equal(values[1], yBuf);
  assert.match(opq, new RegExp(`\\b${values[0]}\\[95\\]`), 'x: n + taps - 1 = 64 + 32 - 1 elements');
  for (const a of args) assert.ok(!/^\d/.test(a) && a !== values[0] && a !== yBuf, `${a}: not a constant nor a buffer`);
});

// Zastępcze __SMLAD/__SMUAD/__QADD16 z cl_harness.h (rdzenie bez DSP) liczą jak instrukcja:
// suma iloczynów 16×16 modulo 2^32, bez UB z przepełnienia int (C11 6.5 p5); 0x8000·0x8000 dwa razy
// to 2^31, czyli już poza int.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const HOST_CC = ['cc', 'clang', 'gcc'].find((c) => spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0);
const UBSAN =
  HOST_CC &&
  (() => {
    const d = tmpDir('clh-');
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
    const d = tmpDir('clh-');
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

test('measured function renamed in the code: settings kept, its calls in testy.c follow; no guess when unsure', () => {
  const H = CL.Harness;
  const fn = (name, params) =>
    `void ${name}(${params || 'const float *x, float *mag, int n'}) { (void)x; (void)mag; }\n`;
  const vars = (...codes) => codes.map((code, i) => ({ id: 'AB'[i], files: [{ name: 'kod.c', code }] }));
  const spec = () => {
    const call = H.guessSpec(CL.C.scanTop(fn('spectrum')).funcs[0]);
    call.args[0].fill = 'sine2'; // the user's choices must survive the rename
    call.args[1].dir = 'out';
    return { calls: [call] };
  };
  const tests =
    'TEST(sinus_10) { static float x[256], m[128]; spectrum(x, m, 256); /* spectrum(x) */\n' +
    '  const char *s = "spectrum("; (void)s; spectrum_ref(x, m, 1); spectrum (x, m, 2); }\n';
  // only calls change: not comments, strings or other names that start the same
  const rc = H.renameCalls(tests, 'spectrum', 'spectrumDUpa');
  assert.equal(rc.n, 2);
  assert.match(rc.code, /spectrumDUpa\(x, m, 256\).*\/\* spectrum\(x\) \*\//);
  assert.match(rc.code, /"spectrum\(".*spectrum_ref\(x, m, 1\); spectrumDUpa \(x, m, 2\)/s);
  // pole struktury o tej samej nazwie to inna przestrzeń nazw (C11 6.2.3), nie funkcja: zostaje
  const member = 'TEST(m) { struct { int spectrum; } r = { 0 }; r.spectrum++; EXPECT_EQ(r.spectrum, 1); }';
  assert.deepEqual(H.renameCalls(member, 'spectrum', 'spectrumDUpa'), { code: member, n: 0 });
  // renamed in the code (the only variant): found without asking, settings kept
  const r = H.renameCall(spec(), vars(fn('spectrumDUpa')), tests, null);
  assert.deepEqual([r.from, r.to, r.call.func, r.n], ['spectrum', 'spectrumDUpa', 'spectrumDUpa', 2]);
  assert.deepEqual([r.call.args[0].fill, r.call.args[1].dir], ['sine2', 'out']);
  assert.equal(r.tests, rc.code);
  // the reference function has the same signature but is not a candidate
  const withRef = spec();
  withRef.calls[0].ref = 'spectrum_ref';
  assert.equal(H.renameCall(withRef, vars(fn('spectrumDUpa') + fn('spectrum_ref')), tests, null).to, 'spectrumDUpa');
  // not a plain rename: the old name still exists (here or in another variant), another signature, two candidates
  assert.equal(H.renameCall(spec(), vars(fn('spectrum')), tests, null), null);
  assert.equal(H.renameCall(spec(), vars(fn('spectrumDUpa'), fn('spectrum')), tests, null), null);
  assert.equal(H.renameCall(spec(), vars(fn('spectrumDUpa', 'const float *x, int n')), tests, null), null);
  assert.equal(H.renameCall(spec(), vars(fn('fast') + fn('slow')), tests, null), null);
  // chosen in the list: the name decides among several, the signature must still match
  assert.equal(H.renameCall(spec(), vars(fn('fast') + fn('slow')), tests, 'slow').call.func, 'slow');
  assert.equal(H.renameCall(spec(), vars(fn('other', 'int *p, int n')), tests, 'other'), null);
  // testy.c already uses the new name for something else, or defines the old function itself
  assert.equal(H.renameCall(spec(), vars(fn('s')), 'TEST(t) { int s = 0; spectrum(0, 0, s); }', null), null);
  const own =
    'void spectrum(const float *x, float *mag, int n) { (void)x; (void)mag; (void)n; }\nTEST(t) { spectrum(0, 0, 0); }';
  const r2 = H.renameCall(spec(), vars(fn('spectrumDUpa')), own, null);
  assert.deepEqual([r2.to, r2.n, r2.tests], ['spectrumDUpa', 0, own]);
});

test('function renamed in several variants: followed per variant, testy.c changes once the old name is gone', () => {
  const H = CL.Harness;
  const fn = (name) =>
    `float ${name}(const float *x, int n) { float s = 0; for (int i = 0; i < n; i++) s += x[i]; return s; }\n`;
  const A = { id: 'A', files: [{ name: 'a.c', code: fn('rms') }] };
  const B = { id: 'B', files: [{ name: 'b.c', code: fn('rms') + 'static int helper(int k) { return k; }\n' }] };
  const vs = [A, B];
  const tests = 'TEST(t) { float x[4] = {1, 2, 3, 4}; EXPECT_NEAR(rms(x, 4), 10.0f, 1e-6f); }\n';
  const spec = { calls: [H.guessSpec(CL.C.scanTop(fn('rms')).funcs[0])] };
  let tA = H.trackFuncs(null, A.files, 0);
  let tB = H.trackFuncs(null, B.files, 0);
  // A: the name typed anew, with a moment where it is gone (deleted, then typed)
  for (const n of ['rm', '', 're', 'remes']) {
    A.files[0].code = fn(n).replace('float (', 'float (');
    tA = H.trackFuncs(tA, A.files, 1000);
  }
  let st = H.renameState(vs, [tA, tB]);
  assert.deepEqual(st.done, []);
  assert.deepEqual(st.partial, [{ from: 'rms', to: 'remes', done: ['A'], left: ['B'], clash: [] }]);
  // before compiling: A would not compile (testy.c uses rms); the fix renames it in B too
  let xs = H.crossCheck(spec, vs, tests, { partial: st.partial });
  const e = xs.find((x) => x.level === 'err');
  assert.deepEqual(e.variants, ['A']);
  assert.equal(e.all, false);
  assert.deepEqual(e.xfix, {
    key: 'rename',
    from: 'rms',
    to: 'remes',
    vids: ['B'],
    label: 'Zmień rms → remes w wariancie B',
  });
  // the same fix without the session's history (project opened again): the only counterpart, same direction
  // because testy.c and the measurement still use rms only when nothing else says otherwise
  assert.deepEqual(H.counterpart(vs, 'rms'), { to: 'remes', left: ['B'], done: ['A'] });
  // the measured function chosen anew from the list (remes): the fix still finishes the rename, not reverts it
  const picked = JSON.parse(JSON.stringify(spec));
  picked.calls[0].func = 'remes';
  // (A has no rms any more and testy.c calls it: A does not compile; the fix renames B, the rename's last variant)
  const xp = H.crossCheck(picked, vs, tests, {});
  assert.deepEqual(
    xp.map((x) => [x.level, x.variants, x.xfix && [x.xfix.key, x.xfix.from, x.xfix.to, x.xfix.vids]]),
    [['err', ['A'], ['rename', 'rms', 'remes', ['B']]]],
  );
  // B renamed (by the fix): the rename is complete, the rest of the project follows
  B.files[0].code = H.renameIdent(B.files[0].code, 'rms', 'remes').code;
  tB = H.trackFuncs(tB, B.files, 2000);
  st = H.renameState(vs, [tA, tB]);
  assert.deepEqual(st.done, [{ from: 'rms', to: 'remes' }]);
  assert.deepEqual(st.partial, []);
  H.acceptRename([tA, tB], 'rms');
  assert.deepEqual(H.renameState(vs, [tA, tB]).done, []);
  // testy.c and the hand-written harness: every use of the name, not members, comments, strings or other names
  const r = H.renameIdent(
    '#define F rms\nTEST(t) { float rms_v = rms(x, 4); run(rms); s.rms = 1; p->rms(); /* rms */ (void)"rms"; }',
    'rms',
    'remes',
  );
  assert.equal(r.n, 3);
  assert.equal(
    r.code,
    '#define F remes\nTEST(t) { float rms_v = remes(x, 4); run(remes); s.rms = 1; p->rms(); /* rms */ (void)"rms"; }',
  );
  // a variable with the old name: only calls change; the new name already used for something else: clash
  assert.equal(H.renameIdent('float rms = 0; rms = rms(x, 4);', 'rms', 'q').code, 'float rms = 0; rms = q(x, 4);');
  assert.equal(H.renameIdent('float remes = rms(x, 4);', 'rms', 'remes').clash, true);
  // after the rename testy.c still using the old name is an error for every variant, with its fix
  xs = H.crossCheck(spec, vs, tests, { renamed: new Map([['rms', 'remes']]) });
  const t = xs.find((x) => x.all);
  assert.deepEqual(t.xfix, { key: 'tests', from: 'rms', to: 'remes', label: 'Zmień rms na remes w testy.c' });
  // a variant that still calls the old name in another file
  B.files.push({ name: 'use.c', code: 'float use(const float *x) { return rms(x, 4); }\n' });
  xs = H.crossCheck({ calls: [] }, vs, '', { renamed: new Map([['rms', 'remes']]) });
  assert.deepEqual(
    xs.map((x) => [x.variants, x.xfix.vids]),
    [[['B'], ['B']]],
  );
});

test('project renamed before it was opened: testy.c still calls the old name, found before compiling', () => {
  const H = CL.Harness;
  const fn = (name) =>
    `float ${name}(const float *x, int n) { float s = 0; for (int i = 0; i < n; i++) s += x[i]; return s; }\n`;
  const vs = [
    { id: 'A', files: [{ name: 'a.c', code: '// rms: suma\n' + fn('remes') }] },
    { id: 'B', files: [{ name: 'b.c', code: fn('remes') }] },
  ];
  const spec = { calls: [H.guessSpec(CL.C.scanTop(fn('remes')).funcs[0])] };
  const tests =
    'float rms(const float *x, int n);\nTEST(t) { float x[4] = {1, 2, 3, 4}; EXPECT_NEAR(rms(x, 4), 10.0f, 1e-6f); }\n';
  // no history of the rename (no `renamed`, no `partial`): every variant fails to link, the fix renames testy.c
  const e = H.crossCheck(spec, vs, tests, {}).find((x) => x.xfix);
  assert.equal(e.level, 'err');
  assert.equal(e.all, true);
  assert.deepEqual(e.variants, ['A', 'B']);
  assert.match(e.msg, /testy\.c woła rms, a takiej funkcji nie ma w żadnym wariancie\. Mierzona funkcja remes/);
  assert.deepEqual(e.xfix, { key: 'tests', from: 'rms', to: 'remes', label: 'Zmień rms na remes w testy.c' });
  // other argument count, a library function, or the measured function already used: no guess
  const two = 'TEST(t) { EXPECT_NEAR(rms(0, 4, 1), 1.0f, 1e-6f); }\n';
  const w = H.crossCheck(spec, vs, two, {});
  assert.deepEqual(
    w.map((x) => [x.level, x.xfix]),
    [['warn', null]],
  );
  assert.match(w[0].msg, /linker zgłosi brak rms/);
  assert.deepEqual(H.crossCheck(spec, vs, 'TEST(t) { EXPECT_NEAR(sqrtf(2.0f) + fabsf(1.0f), 2.4f, 0.1f); }\n', {}), []);
  assert.equal(
    H.crossCheck(spec, vs, 'TEST(t) { float x[2] = {0}; EXPECT_NEAR(rms(x, 2) + remes(x, 2), 0.0f, 1e-6f); }\n', {})[0]
      .xfix,
    null,
  );
  // a name the variants define some other way (macro, variable): not a missing function
  vs[0].files[0].code = '#define rms(x, n) remes(x, n)\n' + fn('remes');
  vs[1].files[0].code = '#define rms(x, n) remes(x, n)\n' + fn('remes');
  assert.deepEqual(H.crossCheck(spec, vs, tests, {}), []);
});

test('renames told from new functions: same file and signature, file order, two minutes to type a name anew', () => {
  const H = CL.Harness;
  const f = (n, p) => `int ${n}(${p || 'int a'}) { return a; }\n`;
  const files = (code) => [{ name: 'k.c', code }];
  let t = H.trackFuncs(null, files(f('a') + f('b')), 0);
  // find and replace in one edit: both renamed, paired in file order
  t = H.trackFuncs(t, files(f('a2') + f('b2')), 10);
  assert.deepEqual(
    t.ids.map((x) => [x.orig, x.cur]),
    [
      ['a', 'a2'],
      ['b', 'b2'],
    ],
  );
  // another signature is a new function, not a rename
  t = H.trackFuncs(t, files(f('a2') + f('c', 'float a')), 20);
  assert.deepEqual(
    t.ids.filter((x) => x.cur).map((x) => [x.orig, x.cur]),
    [
      ['a', 'a2'],
      ['c', 'c'],
    ],
  );
  // a name deleted and typed again within two minutes: the same function, renamed
  let u = H.trackFuncs(null, files(f('p')), 0);
  u = H.trackFuncs(u, files(''), 10);
  u = H.trackFuncs(u, files(f('q')), 10 + 119000);
  assert.deepEqual(
    u.ids.map((x) => [x.orig, x.cur]),
    [['p', 'q']],
  );
  // a name deleted and typed again after more than two minutes: a new function
  t = H.trackFuncs(t, files(f('c', 'float a')), 30);
  t = H.trackFuncs(t, files(f('c', 'float a') + f('d')), 30 + 121000);
  assert.deepEqual(t.ids.find((x) => x.cur === 'd').orig, 'd');
  // cut and pasted to another file: the same function
  t = H.trackFuncs(
    null,
    [
      { name: 'k.c', code: f('m') },
      { name: 'l.c', code: '' },
    ],
    0,
  );
  t = H.trackFuncs(
    t,
    [
      { name: 'k.c', code: '' },
      { name: 'l.c', code: '' },
    ],
    1,
  );
  t = H.trackFuncs(
    t,
    [
      { name: 'k.c', code: '' },
      { name: 'l.c', code: f('m') },
    ],
    2,
  );
  assert.deepEqual(
    t.ids.map((x) => [x.orig, x.cur, x.file]),
    [['m', 'm', 'l.c']],
  );
});

test('no bundled example trips the cross-variant check', () => {
  load(['app/examples.js']);
  const H = CL.Harness;
  assert.ok(CL.Examples.list.length > 10, 'the examples are loaded');
  for (const ex of CL.Examples.list) {
    const xs = H.crossCheck(H.migrateSpec(ex.bench), ex.variants, ex.tests, {});
    assert.deepEqual(
      xs.filter((x) => x.level === 'err' || /testy\.c woła/.test(x.msg)).map((x) => x.msg),
      [],
      ex.id,
    );
  }
});

test('panel settings follow the code: const buffers are inputs, scalar types from the code, settings of absent parameters kept', () => {
  const H = CL.Harness;
  const fl = (code) => [{ name: 'k.c', code }];
  const first = (files) => H.guessSpec(H.funcList(files)[0].fn, files);
  // an output that became const: an input with data again (it vanished from the panel and got zeros)
  let c = first(fl('void scale(float *y, unsigned char sh, int n) { (void)y; (void)sh; (void)n; }\n'));
  assert.deepEqual([c.args[0].dir, c.args[0].fill, c.args[1].type], ['out', 'zeros', 'u8']);
  c = H.syncCall(c, fl('void scale(const float *y, int sh, int n) { (void)y; (void)sh; (void)n; }\n'));
  assert.deepEqual([c.args[0].dir, c.args[0].fill, c.args[1].type], ['in', 'sine', 'i32']);
  // a variant with fewer parameters: the settings of the others wait for the next variant that has them
  const fir = fl(
    'void fir(const float *x, float *y, int n, const float *h, int taps) { (void)x; (void)y; (void)n; (void)h; (void)taps; }\n',
  );
  c = first(fir);
  Object.assign(c.args[3], { fill: 'csv', csv: '1,2,3' });
  c.args[4].value = '5';
  c = H.syncCall(c, fl('void fir(const float *x, float *y, int n) { (void)x; (void)y; (void)n; }\n'));
  assert.equal(c.args.length, 3);
  c = H.syncCall(c, fir);
  assert.deepEqual([c.args[3].fill, c.args[3].csv, c.args[4].value, c.stash], ['csv', '1,2,3', '5', undefined]);
});

test('functions that cannot be measured are not offered: #if 0, a header no .c includes, inline without a definition', () => {
  const H = CL.Harness;
  const files = [
    {
      name: 'k.c',
      code: '#include "one.h"\n#if 0\nfloat old(int n) { return n; }\n#endif\nfloat cur(int n) { return n; }\n',
    },
    { name: 'one.h', code: 'int once(int a) { return a; }\n' },
    { name: 'none.h', code: 'int nowhere(int a) { return a; }\n' },
  ];
  assert.deepEqual(
    H.funcList(files).map((f) => f.name),
    ['cur', 'once'],
  );
  // C99 inline without static and without a plain prototype: no external definition, the link fails
  const inl = [{ name: 'k.c', code: 'inline float f(const float *x, int n) { (void)n; return x[0]; }\n' }];
  const spec = { calls: [H.guessSpec(H.funcList(inl)[0].fn, inl)] };
  assert.match(H.checkSpec(spec, inl, '').find((x) => x.level === 'err').msg, /inline” bez static/);
  inl[0].code = 'float f(const float *x, int n);\n' + inl[0].code;
  assert.equal(H.checkSpec(spec, inl, '').filter((x) => x.level === 'err').length, 0);
});

test('reference function with other parameters than the measured one is an error; typedef aliases are not', () => {
  const H = CL.Harness;
  const v = [{ name: 'k.c', code: 'float g(const float *x, int n) { (void)n; return x[0]; }\n' }];
  const spec = { calls: [Object.assign(H.guessSpec(H.funcList(v)[0].fn, v), { ref: 'g_ref' })] };
  const errs = (tests) => H.checkSpec(spec, v, tests).filter((x) => x.level === 'err' && x.field === 'ref');
  assert.match(errs('float g_ref(const float *x) { return x[0]; }\n')[0].msg, /inne parametry albo wynik/);
  assert.equal(errs('float g_ref(const float32_t *x, int32_t n) { (void)n; return x[0]; }\n').length, 0);
});

test('one variant defining the same function in two files is reported before the linker does', () => {
  const H = CL.Harness;
  const vs = [
    {
      id: 'B',
      files: [
        { name: 'kod.c', code: 'float suma(const float *x, int n) { (void)n; return x[0]; }\n' },
        {
          name: 'fast.c',
          code: 'float suma(const float *x, int n) { (void)n; return x[1]; }\nstatic int h(void) { return 0; }\n',
        },
        { name: 'other.c', code: 'static int h(void) { return 1; }\n' },
      ],
    },
  ];
  const xs = H.crossCheck({ calls: [] }, vs, '', {});
  assert.deepEqual(
    xs.map((x) => [x.variants, x.all, /suma.*kod\.c, fast\.c.*multiple definition/.test(x.msg)]),
    [[['B'], true, true]],
  );
  assert.ok(H.RESERVED_RE.test('testy.c') && H.RESERVED_RE.test('CL_MAIN.C') && !H.RESERVED_RE.test('testy2.c'));
});
