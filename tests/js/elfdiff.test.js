'use strict';
// ELF comparison (ui/js/app/elfdiff.js): what changed between two builds of the same code. Pairs of ELFs are
// built here with real GCC/clang, run in the emulator (like a build of the comparison) and compared.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

load(['app/elfan.js', 'app/elfdiff.js', 'demo_data.js']);
const EA = CL.ElfAn;
const ED = CL.ElfDiff;

function have(cmd) {
  return spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0;
}
const HAVE_GCC = have('arm-none-eabi-gcc');
const HAVE_CLANG = have('clang') && have('ld.lld');

// the vector table gives the emulator an initial SP; main is entered with Machine.run({ call })
const VT = `__attribute__((section(".isr_vector"), used)) const unsigned cl_vt[2] = {0x20010000u, 0};\n`;
const DOT = `#ifndef N
#define N 1024
#endif
int a[N], b[N];
__attribute__((noinline)) int dot(const int *x, const int *y, int n) {
  int s = 0;
  for (int i = 0; i < n; i++) s += x[i] * y[i];
  return s;
}
int main(void) {
  for (int i = 0; i < N; i++) { a[i] = i; b[i] = 3 - i; }
  return dot(a, b, N);
}
${VT}`;
const INL = `#define N 256
int buf[N];
#ifdef NOINL
__attribute__((noinline))
#endif
static int helper(int v) { return v > 99 ? 99 : v * 3; }
__attribute__((noinline)) int process(const int *x, int n) {
  int s = 0;
  for (int i = 0; i < n; i++) s += helper(x[i]);
  return s;
}
int main(void) {
  for (int i = 0; i < N; i++) buf[i] = i;
  return process(buf, N);
}
${VT}`;

const GCC = ['arm-none-eabi-gcc', ['-mcpu=cortex-m4', '-mthumb']];
const CLANG = ['clang', ['--target=arm-none-eabi', '-mcpu=cortex-m4', '-mthumb', '-mfloat-abi=hard', '-fuse-ld=lld']];

function build([cc, base], flags, src) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-elfdiff-'));
  try {
    fs.writeFileSync(path.join(dir, 'kod.c'), src);
    const r = spawnSync(cc, [...base, '-g', ...flags, '-nostdlib', '-Wl,-e,main', '-o', 'kod.elf', 'kod.c'], {
      cwd: dir,
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    return CL.ELF.parseELF(fs.readFileSync(path.join(dir, 'kod.elf')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
/** One side of the comparison: analysis with the emulator profile of main (or the static estimate only). */
function side(elf, name, opts = {}) {
  const coreId = opts.coreId || EA.coreIdFor(elf);
  const core = CL.Timing.CORES[coreId];
  const run = opts.static ? null : CL.Machine.run(elf, { core, call: { name: 'main' }, maxIns: 5e6 });
  const A = EA.analyze(elf, { core, stats: run ? run.stats : null });
  return { name, A, run, stamp: opts.stamp === undefined ? 1 : opts.stamp, coreId: opts.coreId };
}
const strip = (html) => html.replace(/<[^>]+>/g, '');
const loopIn = (R, fn) => R.loops.find((g) => (g.a || g.b).fn.name === fn);
const findings = (R, kind) => R.findings.filter((f) => f.kind === kind).map((f) => strip(f.html));
const noteIds = (R) => R.notes.map((n) => n.id);

test('formatting: Polish numbers, signed deltas and plurals', () => {
  const F = ED.fmt;
  assert.equal(F.dB(96), '+96 B');
  assert.equal(F.dB(-12), '−12 B', 'a real minus sign');
  assert.equal(F.dP(100, 25), '−75%');
  assert.equal(F.pl(1, 'iteracja', 'iteracje', 'iteracji'), 'iteracja');
  assert.equal(F.pl(3, 'iteracja', 'iteracje', 'iteracji'), 'iteracje');
  assert.equal(F.pl(12, 'iteracja', 'iteracje', 'iteracji'), 'iteracji');
  assert.equal(F.pl(22, 'iteracja', 'iteracje', 'iteracji'), 'iteracje');
});

test(
  'GCC -O2 vs -O2 -funroll-loops: unrolling ×8, iterations 1024 → 128, added option',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  () => {
    const R = ED.compare(
      side(build(GCC, ['-O2'], DOT), 'O2'),
      side(build(GCC, ['-O2', '-funroll-loops'], DOT), 'unroll'),
    );
    assert.ok(R.dyn, 'both runs measured');
    assert.deepEqual(noteIds(R), ['measured']);
    const g = loopIn(R, 'dot');
    assert.equal(g.kind, 'unroll');
    assert.equal(g.factor, 8);
    assert.deepEqual([g.itersA, g.itersB], [1024, 128]);
    assert.ok(g.cycB < g.cycA, 'fewer cycles in the unrolled loop');
    assert.equal(loopIn(R, 'main').kind, 'unroll', 'the init loop in main is unrolled too');
    const top = strip(R.findings[0].html);
    assert.equal(R.findings[0].kind, 'unroll', 'unrolling is the headline');
    assert.match(top, /rozwinięta ×8: 1024 → 128 iteracji/);
    assert.match(top, /skoki −88%/);
    assert.deepEqual(R.flags.added, ['-funroll-loops']);
    assert.deepEqual(R.flags.removed, []);
    const dot = R.fns.find((r) => r.name === 'dot');
    assert.equal(dot.st, 'changed');
    assert.ok(dot.sizeB > dot.sizeA, 'unrolled code is bigger');
    // the reverse direction reads as "no longer unrolled"
    const back = ED.compare(
      side(build(GCC, ['-O2', '-funroll-loops'], DOT), 'unroll'),
      side(build(GCC, ['-O2'], DOT), 'O2'),
    );
    assert.equal(loopIn(back, 'dot').kind, 'roll');
    assert.ok(
      findings(back, 'roll').some((t) => /nie jest już rozwinięta \(w A była rozwinięta ×8\): 128 → 1024/.test(t)),
    );
  },
);

test(
  'clang -O2 -fno-unroll-loops vs -O2: unroll factor matches the iteration ratio',
  { skip: !HAVE_CLANG && 'clang/ld.lld not available' },
  () => {
    const R = ED.compare(
      side(build(CLANG, ['-O2', '-fno-unroll-loops'], DOT), 'no-unroll'),
      side(build(CLANG, ['-O2'], DOT), 'O2'),
    );
    const g = loopIn(R, 'dot');
    assert.equal(g.kind, 'unroll');
    assert.ok(g.factor >= 2, 'clang unrolls dot()');
    assert.deepEqual([g.itersA, g.itersB], [1024, 1024 / g.factor]);
    assert.ok(findings(R, 'unroll').some((t) => t.includes(`dot (kod.c:7) rozwinięta ×${g.factor}`)));
    assert.equal(R.flags.recorded, false, 'clang does not record its options');
    assert.ok(!noteIds(R).includes('comp'), 'same compiler');
  },
);

test(
  'GCC: helper() inlined into process() is reported with the removed calls',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  () => {
    const R = ED.compare(
      side(build(GCC, ['-O2', '-DNOINL'], INL), 'noinline'),
      side(build(GCC, ['-O2'], INL), 'inline'),
    );
    const h = R.fns.find((r) => r.name === 'helper');
    assert.equal(h.st, 'removed');
    assert.equal(h.how, 'inline');
    assert.deepEqual(h.into, ['process']);
    const t = findings(R, 'inline');
    assert.equal(t.length, 1);
    assert.match(t[0], /Funkcja helper wstawiona w process/);
    assert.match(t[0], /256 wywołań mniej/);
    assert.equal(R.findings[0].kind, 'inline', 'inlining is the headline');
    // the loop that called helper() is the same loop, cheaper per iteration and without the call
    const g = loopIn(R, 'process');
    assert.equal(g.kind, 'same');
    assert.equal(g.itersA, g.itersB);
    assert.ok(findings(R, 'periter').some((x) => /wywołania w pętli 1 → 0/.test(x)));
  },
);

test(
  'GCC -O0 vs -O2: cheaper iterations, no stack traffic, changed -O option',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  () => {
    const R = ED.compare(side(build(GCC, ['-O0'], DOT), 'O0'), side(build(GCC, ['-O2'], DOT), 'O2'));
    const g = loopIn(R, 'dot');
    assert.equal(g.kind, 'same', 'not unrolled at -O2');
    assert.deepEqual([g.itersA, g.itersB], [1024, 1024]);
    assert.ok(g.cpiB < g.cpiA / 2, 'much cheaper per iteration');
    assert.ok(findings(R, 'stack').some((t) => /Mniej dostępów do stosu w dot/.test(t)));
    assert.deepEqual([R.flags.added, R.flags.removed], [['-O2'], ['-O0']]);
    const user = (rows) => Object.fromEntries(rows.map((m) => [m.id, m]));
    const mix = user(R.mix.user);
    assert.ok(mix.sp.da > 0 && mix.sp.db === 0, 'executed stack accesses disappear');
  },
);

test(
  'GCC: a different trip count is not mistaken for unrolling and makes the cycle comparison unreliable',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  () => {
    const R = ED.compare(side(build(GCC, ['-O2'], DOT), 'N1024'), side(build(GCC, ['-O2', '-DN=512'], DOT), 'N512'));
    const g = loopIn(R, 'dot');
    assert.equal(g.kind, 'iters');
    assert.deepEqual([g.itersA, g.itersB], [1024, 512]);
    assert.ok(!R.findings.some((f) => f.kind === 'unroll'));
    const n = R.notes.find((x) => x.id === 'iters');
    assert.ok(n, 'warning about different trip counts');
    assert.match(strip(n.html), /wykonała się inną liczbę razy \(1024 → 512\)/);
  },
);

test(
  'static estimate only: unrolling still found from the code, comparison marked as an estimate',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  () => {
    const R = ED.compare(
      side(build(GCC, ['-O2'], DOT), 'O2', { static: true }),
      side(build(GCC, ['-O2', '-funroll-loops'], DOT), 'unroll', { static: true }),
    );
    assert.equal(R.dyn, false);
    assert.ok(noteIds(R).includes('static'));
    assert.equal(R.stalls, null, 'stalls are known only from a run');
    const g = loopIn(R, 'dot');
    assert.equal(g.kind, 'unroll');
    assert.equal(g.factor, 8);
    // with only one side measured, cycles of both sides are estimates
    const mixed = ED.compare(
      side(build(GCC, ['-O2'], DOT), 'O2'),
      side(build(GCC, ['-O2', '-funroll-loops'], DOT), 'unroll', { static: true }),
    );
    assert.equal(mixed.dyn, false);
    assert.ok(noteIds(mixed).includes('mixed'));
  },
);

test(
  'different cores and different runs are flagged as unreliable',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  () => {
    const elf = build(GCC, ['-O2'], DOT);
    const R = ED.compare(side(elf, 'm4', { coreId: 'm4' }), side(elf, 'm7', { coreId: 'm7' }));
    const core = R.notes.find((n) => n.id === 'core');
    assert.ok(core && core.lvl === 'bad');
    assert.match(strip(core.html), /Różne rdzenie: Cortex-M4F \(FPv4-SP\) i Cortex-M7/);
    assert.equal(R.findings.filter((f) => f.kind === 'unroll' || f.kind === 'inline').length, 0, 'same code');
    // files measured in separate runs: the inputs may differ
    const S = ED.compare(side(elf, 'a', { stamp: 1 }), side(elf, 'b', { stamp: 2 }));
    assert.ok(noteIds(S).includes('inputs'));
    assert.ok(!noteIds(S).includes('measured'));
  },
);

// ---------------------------------------------------------------- builds of the demo (harness, LTO, variants)
function demo(example, key) {
  const elf = CL.ELF.parseELF(zlib.gunzipSync(Buffer.from(CL.DEMO.examples[example].builds[key], 'base64')));
  const core = CL.Timing.CORES[EA.coreIdFor(elf)];
  const run = CL.Machine.run(elf, { core, maxIns: 40e6 });
  return { name: key, A: EA.analyze(elf, { core, stats: run.stats }), run, stamp: 1, variant: key[0] };
}

test('demo: the same build compares as identical', () => {
  const R = ED.compare(demo('dot', 'A|O2'), demo('dot', 'A|O2'));
  assert.ok(R.fns.every((r) => r.st === 'same'));
  assert.ok(R.loops.every((g) => g.kind === 'same'));
  assert.ok(!R.findings.some((f) => ['unroll', 'roll', 'inline', 'iters'].includes(f.kind)));
});

test('demo: different code variants are compared by function, not by C line', () => {
  const R = ED.compare(demo('fir', 'A|O2'), demo('fir', 'B|O2'));
  const n = R.notes.find((x) => x.id === 'src');
  assert.ok(n, 'note about different sources');
  assert.ok(R.srcDiff.all);
  assert.ok(
    !R.findings.some((f) => f.kind === 'unroll' && /rozwinięta ×/.test(strip(f.html))),
    'no unrolling claimed for changed code',
  );
});

test('demo -flto: filter_block inlined into main, its loop found there', () => {
  const R = ED.compare(demo('lto', 'A|O2'), demo('lto', 'A|O2_lto'));
  const f = R.fns.find((r) => r.name === 'filter_block');
  assert.equal(f.how, 'inline');
  assert.ok(f.into.includes('main'));
  const g = R.loops.find((x) => x.a && x.a.fn.name === 'filter_block');
  assert.ok(g && g.b && g.b.fn.name === 'main', 'the loop is matched by its C lines inside main');
  assert.ok(findings(R, 'inline').some((t) => /Funkcja filter_block wstawiona w main/.test(t)));
});

test('demo soft-float: library calls in the loop are not mistaken for a rolled-up loop', () => {
  const R = ED.compare(demo('dot', 'A|O2'), demo('dot', 'A|O2_soft'));
  const g = loopIn(R, 'dot_f32');
  assert.equal(g.kind, 'same', 'same trip count, the work moved to __aeabi_* calls');
  assert.equal(g.itersA, g.itersB);
  assert.ok(findings(R, 'calls').some((t) => /__aeabi_fmul/.test(t) && /programowy float/.test(t)));
  assert.ok(findings(R, 'mix').some((t) => /build bez FPU/.test(t)));
  assert.ok(
    R.notes.some((n) => n.id === 'abi'),
    'different float ABI',
  );
});

test('demo -O3: loop unswitching is reported as one loop split into versions', () => {
  const R = ED.compare(demo('clone', 'A|O2'), demo('clone', 'A|O3'));
  const g = R.loops.find((x) => x.kind === 'split');
  assert.ok(g, 'split loop');
  assert.equal(g.a.fn.name, 'licz_dsp');
  assert.equal(R.findings[0].kind, 'split');
  assert.match(strip(R.findings[0].html), /rozdzielona na 4 wersje/);
  assert.ok(!R.findings.some((f) => f.kind === 'iters' || f.kind === 'unroll'));
});
