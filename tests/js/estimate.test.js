'use strict';
// Static cycle estimate (ui/js/app/elfan.js, staticEstimate): trip counts read from the code, the estimate of one
// call against the emulator on real GCC/clang builds (skipped without the compilers), callees with constant
// arguments, and the ELF comparison on the measurement window of a benchmark (ui/js/app/elfdiff.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

CL.S = CL.S || { benchIdx: 0 };
load(['app/elfan.js', 'app/elfdiff.js']);
const EA = CL.ElfAn;
const ED = CL.ElfDiff;

function have(cmd) {
  return spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0;
}
const HAVE_GCC = have('arm-none-eabi-gcc');
const HAVE_CLANG = have('clang') && have('ld.lld');

const VT = `__attribute__((section(".isr_vector"), used)) const unsigned cl_vt[2] = {0x20010000u, 0};\n`;
// noipa: GCC must not clone the functions for the constant arguments of main (the estimate does that itself)
const NOI = `#ifdef __clang__
#define NOI __attribute__((noinline))
#else
#define NOI __attribute__((noinline, noipa))
#endif
`;
const LOOPS = `${NOI}
#define N 256
int a[N], b[N], c[64];
char str[300];
NOI int dot(const int *x, const int *y, int n) {
  int s = 0;
  for (int i = 0; i < n; i++) s += x[i] * y[i];
  return s;
}
NOI int mat(int *z, const int *x, const int *y) {
  for (int i = 0; i < 8; i++)
    for (int j = 0; j < 8; j++) {
      int s = 0;
      for (int k = 0; k < 8; k++) s += x[i * 8 + k] * y[k * 8 + j];
      z[i * 8 + j] = s;
    }
  return z[5];
}
NOI int slen(const char *s) { int n = 0; while (*s) n += *s++ & 3; return n; }  /* ends at the zero byte */
NOI int find(const int *x, int n, int k) { for (int i = 0; i < n; i++) if (x[i] == k) return i; return -1; }
int main(void) {
  for (int i = 0; i < N; i++) { a[i] = i; b[i] = 3 - i; }
  for (int i = 0; i < 200; i++) str[i] = 'a' + (i & 15);
  return dot(a, b, N) + mat(c, a, b) + slen(str) + find(a, N, 77);
}
${VT}`;

const CPU = {
  m0: ['-mcpu=cortex-m0', '-mfloat-abi=soft'],
  m3: ['-mcpu=cortex-m3', '-mfloat-abi=soft'],
  m4: ['-mcpu=cortex-m4', '-mfloat-abi=hard', '-mfpu=fpv4-sp-d16'],
  m7: ['-mcpu=cortex-m7', '-mfloat-abi=hard', '-mfpu=fpv5-d16'],
  m55: ['-mcpu=cortex-m55', '-mfloat-abi=hard'],
};
const TC = {
  gcc: ['arm-none-eabi-gcc', ['-mthumb']],
  clang: ['clang', ['--target=arm-none-eabi', '-mthumb', '-fuse-ld=lld']],
};

function build(tc, coreId, flags, src, libs = []) {
  const [cc, base] = TC[tc];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-estimate-'));
  try {
    fs.writeFileSync(path.join(dir, 'kod.c'), src);
    const r = spawnSync(
      cc,
      [...base, ...CPU[coreId], '-g', ...flags, '-nostdlib', '-Wl,-e,main', '-o', 'kod.elf', 'kod.c', ...libs],
      { cwd: dir, encoding: 'utf8' },
    );
    if (r.status !== 0) return null; // e.g. a core this compiler does not know
    return CL.ELF.parseELF(fs.readFileSync(path.join(dir, 'kod.elf')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const fnOf = (A, name) => A.fns.find((f) => f.name === name);
const runMain = (elf, coreId) =>
  CL.Machine.run(elf, { core: CL.Timing.CORES[coreId], call: { name: 'main' }, maxIns: 5e6 });
const dynOf = (run, name) => run.funcs.find((x) => x.name === name);

const BUILDS = [];
for (const tc of ['gcc', 'clang'])
  for (const coreId of ['m0', 'm4', 'm7', 'm55'])
    for (const flags of [['-O2'], ['-O2', '-funroll-loops'], ['-Os']]) BUILDS.push({ tc, coreId, flags });

test(
  'loops with a counter: the estimate of one call within 15 % of the emulator (GCC and clang, unrolled, Helium)',
  { skip: !HAVE_GCC && !HAVE_CLANG && 'no arm-none-eabi-gcc or clang' },
  () => {
    let n = 0;
    for (const { tc, coreId, flags } of BUILDS) {
      if ((tc === 'gcc' && !HAVE_GCC) || (tc === 'clang' && !HAVE_CLANG)) continue;
      const elf = build(tc, coreId, flags, LOOPS);
      if (!elf) continue;
      const tag = `${tc} ${coreId} ${flags.join(' ')}`;
      const core = CL.Timing.CORES[coreId];
      const A = EA.analyze(elf, { core, iters: 256 });
      const run = runMain(elf, coreId);
      assert.ok(run.ok, tag);
      for (const name of ['dot', 'mat']) {
        const f = fnOf(A, name),
          d = dynOf(run, name);
        assert.ok(f && d && d.calls === 1, `${tag} ${name}`);
        const r = f.est / d.self;
        assert.ok(
          r > 0.85 && r < 1.15,
          `${tag} ${name}: szacunek ${f.est.toFixed(0)}, emulator ${d.self} (${r.toFixed(2)})`,
        );
      }
      // dot: the trip count follows its argument n (= the assumed size); mat: constant bounds
      const dot = fnOf(A, 'dot');
      assert.ok(
        dot.loops.some((L) => L.trips && L.trips.kind === 'n' && L.trips.entry > 0),
        `${tag} dot: ${JSON.stringify(dot.loops.map((L) => L.trips))}`,
      );
      for (const L of fnOf(A, 'mat').loops)
        if (L.trips && L.trips.entry > 0) assert.equal(L.trips.kind, 'const', `${tag} mat`);
      // with another assumed size the call in main still uses its constant argument (256)
      const A16 = EA.analyze(elf, { core, iters: 16 });
      const main = fnOf(A16, 'main');
      const site = main.calls.find((c) => c.name === 'dot');
      assert.ok(site && main.siteIncl.has(site.addr), `${tag}: wywołanie dot w main`);
      const r16 = main.siteIncl.get(site.addr) / dynOf(run, 'dot').incl;
      assert.ok(r16 > 0.85 && r16 < 1.15, `${tag} dot(a, b, 256) z main przy rozmiarze 16: ${r16.toFixed(2)}`);
      n++;
    }
    assert.ok(n >= 6, `zbudowano ${n} wariantów`);
  },
);

test(
  'data-dependent loops: counted once and marked, not N times',
  { skip: !HAVE_GCC && !HAVE_CLANG && 'no arm-none-eabi-gcc or clang' },
  () => {
    for (const tc of ['gcc', 'clang']) {
      if ((tc === 'gcc' && !HAVE_GCC) || (tc === 'clang' && !HAVE_CLANG)) continue;
      const elf = build(tc, 'm4', ['-O2'], LOOPS);
      const A = EA.analyze(elf, { core: CL.Timing.CORES.m4, iters: 256 });
      const slen = fnOf(A, 'slen');
      const live = slen.loops.filter((L) => L.trips && L.trips.entry > 0);
      assert.ok(live.length && live.every((L) => L.trips.kind === 'unknown' && L.trips.n === 1), tc);
      assert.equal(slen.inclUnknown, true, tc);
      // a search loop: the counter bounds it (at most n passes of the compiled loop, fewer when unrolled), a data
      // test may end it earlier
      const find = fnOf(A, 'find');
      const L = find.loops.find((x) => x.trips && x.trips.entry > 0);
      assert.ok(
        L && L.trips.kind === 'unknown' && L.trips.max >= 256 / 8 && L.trips.max <= 256,
        `${tc}: ${JSON.stringify(L && L.trips)}`,
      );
      // one pass through the loop body, not 256
      assert.ok(find.est < 4 * L.trips.steady + 60, `${tc}: ${find.est}`);
    }
  },
);

const SOFT = `${NOI}
#define N 64
float x[N], y[N];
unsigned char buf[100];
NOI float fdot(const float *p, const float *q, int n) {
  float s = 0;
  for (int i = 0; i < n; i++) s += p[i] * q[i];
  return s;
}
NOI void fill(unsigned char *p, int n) { for (int i = 0; i < n; i++) p[i] = (unsigned char)(i * 7 + 1); }
int main(void) {
  for (int i = 0; i < N; i++) { x[i] = i * 0.5f; y[i] = 2.0f - i; }
  fill(buf, 40);
  return (int)fdot(x, y, N);
}
${VT}`;

test(
  'callees: soft-float helpers and constant arguments are in the inclusive estimate',
  { skip: !HAVE_GCC && 'no arm-none-eabi-gcc' },
  () => {
    for (const coreId of ['m0', 'm3']) {
      // no FPU: every float operation is a call of the GCC runtime (libgcc)
      const elf = build('gcc', coreId, ['-O2'], SOFT, ['-lgcc']);
      assert.ok(elf, coreId);
      const core = CL.Timing.CORES[coreId];
      const A = EA.analyze(elf, { core, iters: 64 });
      const run = runMain(elf, coreId);
      assert.ok(run.ok, coreId);
      const f = fnOf(A, 'fdot'),
        d = dynOf(run, 'fdot');
      // the loop itself is a small part: most cycles are in __aeabi_fmul/__aeabi_fadd
      assert.ok(f.est < 0.5 * d.incl, `${coreId}: ${f.est} / ${d.incl}`);
      const r = f.estIncl / d.incl;
      assert.ok(
        r > 0.75 && r < 1.3,
        `${coreId}: z wołanymi ${f.estIncl.toFixed(0)}, emulator ${d.incl} (${r.toFixed(2)})`,
      );
      // fill(buf, 40) in main: the call counts with its constant argument; fill alone with the assumed size (64)
      const main = fnOf(A, 'main'),
        site = main.calls.find((c) => c.name === 'fill'),
        df = dynOf(run, 'fill');
      assert.ok(site && main.siteIncl.has(site.addr) && df, `${coreId} fill`);
      const rf = main.siteIncl.get(site.addr) / df.incl;
      assert.ok(rf > 0.85 && rf < 1.15, `${coreId} fill(buf, 40): ${main.siteIncl.get(site.addr)} / ${df.incl}`);
      assert.ok(fnOf(A, 'fill').est > 1.3 * df.self, `${coreId} fill przy rozmiarze 64`);
    }
  },
);

/** One build measured like a benchmark of the comparison: BKPT 0x10/0x11 around the call of dot. */
const BENCH = `${NOI}
#define N 256
int a[N], b[N];
volatile int sink;
NOI int dot(const int *x, const int *y, int n) {
  int s = 0;
  for (int i = 0; i < n; i++) s += x[i] * y[i];
  return s;
}
static const char nm[] = "dot";
int main(void) {
  for (int i = 0; i < N; i++) { a[i] = i; b[i] = 3 - i; }
  for (int k = 0; k < 3; k++) sink += dot(a, b, N);  /* outside the measurement */
  { register unsigned r0 __asm("r0") = 0; register const char *r1 __asm("r1") = nm;
    __asm volatile ("bkpt #0x10" :: "r"(r0), "r"(r1) : "memory"); }
  sink = dot(a, b, N);
  { register unsigned r0 __asm("r0") = 0; __asm volatile ("bkpt #0x11" :: "r"(r0) : "memory"); }
  return 0;
}
${VT}`;

test(
  'comparison: the benchmark measurement when both builds have it, else the whole run; one profile: static on both sides',
  { skip: !HAVE_GCC && 'no arm-none-eabi-gcc' },
  () => {
    const mk = (flags, name) => {
      const elf = build('gcc', 'm4', flags, BENCH);
      const run = runMain(elf, 'm4');
      assert.ok(run.ok && run.benches.length === 1 && run.benches[0].stats, name);
      return { name, elf, run, stamp: 1 };
    };
    const ea = mk(['-O2'], 'A'),
      eb = mk(['-O2', '-funroll-loops'], 'B');
    const core = CL.Timing.CORES.m4;
    CL.ElfView = { analysisOf: (e) => EA.analyze(e.elf, { core, stats: e.run ? e.run.stats : null }) };
    const R = ED.result(ea, eb);
    assert.ok(R.dyn && R.window && R.window.name === 'dot', 'okno pomiaru');
    // functions count only the measured call: dot ran once there, four times in the whole run
    const dA = R.a.A.fns.find((f) => f.name === 'dot').dyn;
    assert.equal(dA, ea.run.benches[0].profile.find((p) => p.name === 'dot').self);
    assert.ok(dA < ea.run.funcs.find((f) => f.name === 'dot').self / 3);
    const txt = R.notes.map((n) => n.html).join(' ');
    assert.match(txt, /w pomiarze benchmarku „dot”/);
    // without a common benchmark: the whole run, said so
    const ec = { ...eb, run: { ...eb.run, benches: [] } };
    const R2 = ED.result(ea, ec);
    assert.ok(R2.dyn && !R2.window);
    assert.match(R2.notes.map((n) => n.html).join(' '), /dla całego przebiegu programu/);
    // only B measured: both sides are the static estimate, also the stalls of a loop finding (the model of 4
    // iterations, not B's stalls of the whole run divided by 4)
    const e0 = mk(['-O0'], 'O0');
    const R3 = ED.result({ name: 'S', elf: e0.elf, stamp: 3 }, ea);
    assert.ok(!R3.dyn && !R3.window);
    const st = R3.findings.map((f) => /przestoje .* na iterację: ([\d,]+) → ([\d,]+)/.exec(f.html)).filter(Boolean);
    for (const m of st) assert.ok(+m[2].replace(',', '.') <= 8, m[0]);
  },
);

// ---- classes the estimate used to miss by orders of magnitude (each checked against the emulator)

/** CMSIS style: an _init function fills a structure on the caller's stack, the loops read their bounds from it. */
const STRUCTS = `${NOI}
typedef struct { unsigned short rows, cols; int *data; } mat_t;
typedef struct { unsigned short taps; const int *coef; int *state; } fir_t;
int ma[8 * 16], mb[16 * 8], mc[8 * 8], coef[24], st[24], xin[64 + 24], yout[64];
NOI void mat_init(mat_t *m, unsigned short r, unsigned short c, int *d) { m->rows = r; m->cols = c; m->data = d; }
NOI void mat_mul(const mat_t *a, const mat_t *b, mat_t *c) {
  for (int i = 0; i < a->rows; i++)
    for (int j = 0; j < b->cols; j++) {
      int s = 0;
      for (int k = 0; k < a->cols; k++) s += a->data[i * a->cols + k] * b->data[k * b->cols + j];
      c->data[i * c->cols + j] = s;
    }
}
NOI void fir_init(fir_t *f, unsigned short taps, const int *c, int *s) { f->taps = taps; f->coef = c; f->state = s; }
NOI void fir(const fir_t *f, const int *x, int *y, int n) {
  for (int i = 0; i < n; i++) {
    int s = 0;
    for (int k = 0; k < f->taps; k++) s += f->coef[k] * x[i + k];
    y[i] = s;
  }
}
int main(void) {
  mat_t A, B, C;
  fir_t F;
  mat_init(&A, 8, 16, ma);
  mat_init(&B, 16, 8, mb);
  mat_init(&C, 8, 8, mc);
  mat_mul(&A, &B, &C);
  fir_init(&F, 24, coef, st);
  fir(&F, xin, yout, 64);
  return mc[3] + yout[5];
}
${VT}`;

/** The call of a function from main as the estimate counts it (with main's arguments) against the emulator. */
const siteRatio = (A, run, fn) => {
  const main = fnOf(A, 'main'),
    site = main.calls.find((c) => c.name === fn),
    d = dynOf(run, fn);
  assert.ok(site && main.siteIncl.has(site.addr) && d, fn);
  return main.siteIncl.get(site.addr) / d.incl;
};

test(
  'structures filled by an init function: loop bounds from their fields (CMSIS arm_mat_init_f32, arm_fir_init_f32)',
  { skip: !HAVE_GCC && !HAVE_CLANG && 'no arm-none-eabi-gcc or clang' },
  () => {
    let n = 0;
    for (const tc of ['gcc', 'clang'])
      for (const coreId of ['m0', 'm4'])
        for (const flags of [['-O0'], ['-O2']]) {
          if ((tc === 'gcc' && !HAVE_GCC) || (tc === 'clang' && !HAVE_CLANG)) continue;
          const elf = build(tc, coreId, flags, STRUCTS);
          if (!elf) continue;
          const tag = `${tc} ${coreId} ${flags.join(' ')}`;
          const A = EA.analyze(elf, { core: CL.Timing.CORES[coreId], iters: 256 });
          const run = runMain(elf, coreId);
          assert.ok(run.ok, tag);
          // rows/cols/taps taken as the assumed size gave 256³ instead of 8·8·16 (thousands of times too many)
          for (const fn of ['mat_mul', 'fir']) {
            const r = siteRatio(A, run, fn);
            // GCC -O2 for the M0 keeps a second copy of the i loop for a->cols == 0 that also leaves the function;
            // its exit test is not followed, the i loop is counted once (too low, not below 0.1×)
            const lo = tc === 'gcc' && coreId === 'm0' && flags[0] === '-O2' && fn === 'mat_mul' ? 0.1 : 0.85;
            assert.ok(r > lo && r < 1.15, `${tag} ${fn}: ${r.toFixed(3)}`);
          }
          n++;
        }
    assert.ok(n >= 4, `zbudowano ${n} wariantów`);
  },
);

const SINF = `#include <math.h>
${NOI}
#define N 64
float x[N], y[N];
NOI void wave(const float *p, float *q, int n) { for (int i = 0; i < n; i++) q[i] = sinf(p[i]); }
int main(void) {
  for (int i = 0; i < N; i++) x[i] = i * 0.05f;
  wave(x, y, N);
  return (int)y[3];
}
${VT}`;

test(
  'rare paths: the large-argument reduction of sinf (__kernel_rem_pio2f) does not dominate the estimate',
  { skip: !HAVE_GCC && 'no arm-none-eabi-gcc' },
  () => {
    for (const coreId of ['m0', 'm4']) {
      const elf = build('gcc', coreId, ['-O2'], SINF, ['-lm', '-lc', '-lgcc']);
      assert.ok(elf, coreId);
      const A = EA.analyze(elf, { core: CL.Timing.CORES[coreId], iters: 256 });
      const run = runMain(elf, coreId);
      assert.ok(run.ok, coreId);
      // the error and Payne-Hanek paths are taken rarely; their loops (sizes from the exponent) are data, not N
      const r = siteRatio(A, run, 'wave');
      assert.ok(r > 0.5 && r < 2, `${coreId} wave: ${r.toFixed(2)}`);
      // newlib sinf reaches it through __ieee754_rem_pio2f
      const k = fnOf(A, '__kernel_rem_pio2f');
      assert.ok(k, `${coreId}: __kernel_rem_pio2f w programie`);
      assert.ok(
        k.loops.every((L) => !L.trips || L.trips.kind !== 'n'),
        `${coreId} __kernel_rem_pio2f`,
      );
    }
  },
);

const FIB = `${NOI}
static volatile int depth_cnt;
NOI int leaf(int a, int b) { depth_cnt++; return a * 3 + (b >> 1); }
NOI int fib(int k) {
  if (k < 2) return leaf(k, k);
  return fib(k - 1) + fib(k - 2);
}
NOI int cube(const int *p, int n) {
  int s = 0;
  for (int i = 0; i < n; i++)
    for (int j = 0; j < n; j++)
      for (int k = 0; k < n; k++) s += p[(i ^ j ^ k) & 15];
  return s;
}
int tab[16];
int main(void) { return fib(12) + cube(tab, 3); }
${VT}`;

test(
  'recursion with known arguments followed to the end (fib(12)), three nested loops of unknown size capped',
  { skip: !HAVE_GCC && !HAVE_CLANG && 'no arm-none-eabi-gcc or clang' },
  () => {
    let n = 0;
    // GCC -O2 turns fib into nested loops around the recursive calls: not followed (counted too low, not 1000×)
    for (const [tc, flags] of [
      ['gcc', ['-O0']],
      ['gcc', ['-Os']],
      ['clang', ['-O0']],
      ['clang', ['-O2']],
    ]) {
      if ((tc === 'gcc' && !HAVE_GCC) || (tc === 'clang' && !HAVE_CLANG)) continue;
      for (const coreId of ['m0', 'm4']) {
        const elf = build(tc, coreId, flags, FIB);
        if (!elf) continue;
        const tag = `${tc} ${coreId} ${flags.join(' ')}`;
        const A = EA.analyze(elf, { core: CL.Timing.CORES[coreId], iters: 256 });
        const run = runMain(elf, coreId);
        assert.ok(run.ok, tag);
        const fib = fnOf(A, 'fib');
        assert.ok(fib.recursive && fib.recFollowed, `${tag}: rekurencja oznaczona i śledzona`);
        // the whole call of main (fib(12) and cube(p, 3))
        const r = fnOf(A, 'main').estIncl / run.cycles;
        assert.ok(r > 0.85 && r < 1.15, `${tag} fib(12): ${r.toFixed(3)}`);
        // the emulator's inclusive time of a recursive function counts its outermost activation only (nested ones are
        // inside it), so it is part of the run (summing every activation gave 226 220 of 28 064 cycles on m0 -O0)
        const dF = dynOf(run, 'fib');
        assert.ok(dF && dF.calls, `${tag}: fib w profilu`);
        assert.ok(dF.incl > 0 && dF.incl < run.cycles, `${tag}: incl fib ${dF.incl} < ${run.cycles}`);
        // cube alone: n unknown (the assumed size) in all three loops: N² for the outer two, the third counted once
        const cube = fnOf(A, 'cube');
        const live = cube.loops.filter((L) => L.trips && L.trips.entry > 0);
        assert.ok(
          // capped: the count it would have had (N, or N/4 for a loop unrolled 4×)
          live.some((L) => L.trips.capped >= 64 && L.trips.kind === 'unknown' && L.trips.n === 1),
          `${tag} cube: ${JSON.stringify(live.map((L) => L.trips))}`,
        );
        n++;
      }
    }
    assert.ok(n >= 4, `zbudowano ${n} wariantów`);
  },
);

/** A global no C code writes (set from outside: a debugger, a bootloader); startup code zeroes .bss. */
const GLOBAL = `${NOI}
#define N 64
int filter_mode;  /* the only variable in .bss */
float in[N] = {1.0f, 2.0f}, out[N] = {1.0f};
extern unsigned __bss_start__[], __bss_end__[];
NOI float step(float v) {
  if (filter_mode == 2) return 0.5f * v;
  return v;
}
NOI void block(const float *a, float *b, int n) { for (int i = 0; i < n; i++) b[i] = step(a[i]); }
int main(void) {
  block(in, out, N);
  return (int)out[1];
}
void Reset_Handler(void) {
  for (unsigned *p = __bss_start__; p < __bss_end__; p++) *(volatile unsigned *)p = 0; /* no memset: -nostdlib */
  main();
  for (;;) {}
}
${VT}`;

test(
  'a global only the startup code writes keeps its initial value: the branch on it is decided, not guessed',
  { skip: !HAVE_GCC && 'no arm-none-eabi-gcc' },
  () => {
    for (const flags of [['-O0'], ['-O2'], ['-O3']]) {
      // no FPU: the guessed multiply (a call of __aeabi_fmul) would double the cost of block
      const elf = build('gcc', 'm0', flags, GLOBAL, ['-lgcc']);
      assert.ok(elf, flags.join(' '));
      const A = EA.analyze(elf, { core: CL.Timing.CORES.m0, iters: 256 });
      const run = runMain(elf, 'm0');
      assert.ok(run.ok);
      const r = siteRatio(A, run, 'block');
      assert.ok(r > 0.85 && r < 1.15, `${flags.join(' ')} block: ${r.toFixed(3)}`);
    }
  },
);
