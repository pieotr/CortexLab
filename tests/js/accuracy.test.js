'use strict';
// Tryb dokładności (CL.Acc): plan argumentów z „Co mierzymy”, harness ARM pętli iteracji, program wzorca na komputer,
// deterministyczne dane iteracji, pętla emulatora (Machine.loop, BKPT 0x70/0x71) i histogram (CL.Charts.hist).
// Widok zakładki: accuracy_ui.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js', 'app/examples.js', 'app/accuracy.js', 'app/charts.js']);
const H = CL.Harness,
  A = CL.Acc,
  EX = CL.Examples;
const ROOT = path.join(__dirname, '..', '..');
const have = (cmd, arg = '--version') => spawnSync(cmd, [arg], { stdio: 'ignore' }).status === 0;
const HAVE_CC = have('gcc');
const HAVE_LLD = have('llvm-mc') && have('ld.lld');

/** Harness dokładności wariantu przykładu: {vf, P, layout}. */
function gen(exId, acc, vi = 0) {
  const ex = EX.byId(exId);
  const vf = H.variantFiles(ex.variants[vi], H.migrateSpec(ex.bench), ex.tests, null, {
    main: (rs) => A.mainC(rs, acc, H),
  });
  return { vf, P: vf.gen.plan, layout: vf.gen.layout };
}
function q15acc() {
  const acc = A.newSettings();
  acc.args.a = { q: 15 };
  acc.args.b = { q: 15 };
  acc.outs[A.RET] = { q: 30 };
  return acc;
}

test('plan: random Q15 buffers, the length stays fixed, the result format comes from the settings', () => {
  const { P } = gen('q15', q15acc());
  assert.ok(P.ok, JSON.stringify(P.problems));
  assert.equal(P.func, 'dot_q15');
  const [a, b, n] = P.args;
  assert.deepEqual([a.role, b.role, n.role], ['rand', 'rand', 'len']);
  assert.deepEqual([a.q, a.n, a.in0, b.in0, n.in0], [15, 256, 0, 256, 512]);
  // pełny zakres Q15: −1 … 1 − 2^−15
  assert.equal(a.lo, -1);
  assert.equal(a.hi, 32767 / 32768);
  assert.equal(n.fixed[0], 256);
  assert.equal(P.nin, 513);
  assert.deepEqual(
    P.outs.map((o) => [o.key, o.n, o.type, o.q]),
    [[A.RET, 1, 'i32', 30]],
  );
  // ten sam układ wejść w obu wariantach: jeden wzorzec dla obu
  assert.equal(gen('q15', q15acc(), 1).P.sig, P.sig);
});

test('plan: an integer result of fractional inputs is flagged; ranges and roles follow the settings', () => {
  const acc = q15acc();
  delete acc.outs[A.RET];
  acc.args.a = { q: 15, lo: -0.25, hi: 0.5 };
  acc.args.b = { q: 15, mode: 'fixed' };
  const { P } = gen('q15', acc);
  assert.ok(P.ok);
  assert.ok(P.problems.some((p) => p.level === 'warn' && /Q30/.test(p.msg)));
  assert.deepEqual([P.args[0].lo, P.args[0].hi], [-0.25, 0.5]);
  assert.equal(P.args[1].role, 'fixed');
  assert.equal(P.args[1].fixed.length, 256);
  acc.args.a = { q: 15, lo: 1, hi: 0 };
  assert.ok(gen('q15', acc).P.problems.some((p) => p.level === 'err' && /„od” jest większe/.test(p.msg)));
});

test('plan: every example has a usable plan; a struct parameter asks for a wrapper', () => {
  for (const ex of EX.list)
    for (let vi = 0; vi < ex.variants.length; vi++) {
      const { P } = gen(ex.id, A.newSettings(), vi);
      assert.ok(P.ok, `${ex.id}/${ex.variants[vi].id}: ${JSON.stringify(P.problems)}`);
      assert.ok(P.nout > 0, ex.id);
    }
  const v = {
    id: 'A',
    name: 'S',
    files: [
      {
        name: 'kod.c',
        code: 'typedef struct { float k; int n; } st_t;\nfloat run(const st_t *s, const float *x, int n)\n{\n    float a = 0;\n    for (int i = 0; i < n; i++) a += s->k * x[i];\n    return a;\n}\n',
      },
    ],
  };
  const spec = H.newSpec(H.funcList(v.files).find((f) => f.fn.name === 'run').fn, v.files);
  const vf = H.variantFiles(v, spec, '', null, { main: (rs) => A.mainC(rs, A.newSettings(), H) });
  assert.equal(vf.gen.plan.ok, false);
  assert.ok(
    vf.gen.problems.some((m) => /strukturą/.test(m) && /opakuj/.test(m)),
    vf.gen.problems.join('\n'),
  );
  assert.equal(vf.gen.layout, null);
  assert.match(vf.files['cl_main.c'], /int main\(void\)/);
});

test('mainC: the call loops on CL_ACC_NEXT, buffers are kept, the layout matches the plan', () => {
  const { vf, layout } = gen('q15', q15acc());
  const c = vf.files['cl_main.c'];
  assert.match(c, /while \(CL_ACC_NEXT\(\)\)/);
  assert.match(c, /CL_ACC_DONE\(\);/);
  assert.match(c, /CL_KEEP volatile int32_t cl_acc_ret;/);
  assert.match(c, /cl_acc_ret = dot_q15\(cl_acc_0, cl_acc_1, cl_v2\);/);
  assert.deepEqual(
    layout.syms.map((s) => [s.sym, s.bytes, s.in, s.out]),
    [
      ['cl_acc_ret', 4, -1, 0],
      ['cl_acc_0', 512, 0, -1],
      ['cl_acc_1', 512, 512, -1],
      ['cl_acc_2', 4, 1024, -1],
    ],
  );
  assert.deepEqual([layout.inRow, layout.outRow], [1028, 4]);
  // harness z cl_harness.h: BKPT 0x70/0x71 tylko w symulatorze
  const h = fs.readFileSync(path.join(ROOT, 'runtime', 'cl_harness.h'), 'utf8');
  assert.match(h, /bkpt #0x70/);
  assert.match(h, /CL_ACC_DONE\(\) CL__SIM0\(0x71\)/);
});

test('output buffers: in/out roles, the format of an output without q*_t follows its input twin', () => {
  const acc = A.newSettings();
  acc.args.a = { q: 15 };
  acc.args.b = { q: 15 };
  const { P, layout } = gen('cm_q15', acc);
  assert.deepEqual(
    P.args.map((x) => [x.name, x.role]),
    [
      ['a', 'rand'],
      ['b', 'rand'],
      ['y', 'out'],
      ['n', 'len'],
    ],
  );
  const out = P.outs.find((o) => o.key !== A.RET);
  assert.ok(out, JSON.stringify(P.outs));
  assert.equal(out.n, 256);
  assert.equal(out.q, 15, 'format of the output buffer from the Q15 input');
  const s = layout.syms.find((x) => x.out >= 0 && x.sym !== 'cl_acc_ret');
  assert.ok(s.zero, 'output buffer is cleared before each iteration');
  assert.deepEqual(A.outFormats(P).slice(0, 2), [A.TCODE.i16, 15]);
});

test('iteration data: deterministic per (seed, i), in range, quantised like the implementation', () => {
  const { P } = gen('q15', q15acc());
  const x1 = A.iterReals(P, 7, 12345);
  A.iterReals(P, 7, 3); // inna iteracja wcześniej nie zmienia wyniku
  assert.deepEqual(A.iterReals(P, 7, 12345), x1);
  assert.notDeepEqual(A.iterReals(P, 7, 12346), x1);
  assert.notDeepEqual(A.iterReals(P, 8, 12345), x1);
  for (let k = 0; k < 512; k++) assert.ok(x1[k] >= -1 && x1[k] < 1, `x[${k}] = ${x1[k]}`);
  assert.equal(x1[512], 256);
  const r = A.iterRng(1, 2);
  let lo = 1,
    hi = 0,
    sum = 0;
  for (let k = 0; k < 20000; k++) {
    const v = r();
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
    sum += v;
  }
  assert.ok(lo >= 0 && hi < 1 && Math.abs(sum / 20000 - 0.5) < 0.01);
  assert.equal(A.quant(1, 'i16', 15), 32767, 'clamped to the type');
  assert.equal(A.quant(-1, 'i16', 15), -32768);
  assert.equal(A.quant(0.1, 'i16', 15), 3277);
  assert.equal(A.quant(0.1, 'f32'), Math.fround(0.1));
  assert.equal(A.quant(2 ** 70, 'i64', 0), A.rawRange('i64')[1]);
  assert.ok(Number.isSafeInteger(A.rawRange('u64')[1] / 2048));
  // wejścia wzorca: te same liczby co implementacja albo wartości przed kwantyzacją
  const yq = A.refInputs(P, P, x1, 'quant');
  const yx = A.refInputs(P, P, x1, 'exact');
  assert.equal(yq[0], A.quant(x1[0], 'i16', 15) / 32768);
  assert.equal(yx[0], x1[0]);
  assert.equal(yq[512], 256);
  const blk = A.refBlock({ base: P, impl: P, refIn: 'quant', seed: 7, from: 12344, count: 2 });
  assert.deepEqual(Array.from(blk.subarray(513, 1026)), Array.from(yq));
  // grupy wzorca: ten sam format → wspólne wyniki wzorca; 'exact' łączy różne formaty losowych danych
  const acc2 = q15acc();
  acc2.args.a = { q: 14 };
  const P2 = gen('q15', acc2).P;
  assert.notEqual(A.groupKey(P, 'quant'), A.groupKey(P2, 'quant'));
  assert.equal(A.groupKey(P, 'exact'), A.groupKey(P2, 'exact'));
});

test('raw inputs: the bytes of every buffer in the layout, little endian, in the implementation format', () => {
  const { P, layout } = gen('q15', q15acc());
  const x = A.iterReals(P, 3, 0);
  const row = new Uint8Array(layout.inRow);
  const dv = new DataView(row.buffer);
  A.rawInputs(P, P, layout, x, dv, 0);
  assert.equal(dv.getInt16(0, true), A.quant(x[0], 'i16', 15));
  assert.equal(dv.getInt16(512 + 2 * 7, true), A.quant(x[256 + 7], 'i16', 15));
  assert.equal(dv.getInt32(1024, true), 256);
});

test('reference: template and host program match the plan; refFuncs lists only non-static functions', () => {
  const { P } = gen('q15', q15acc());
  const t = A.template(P);
  assert.equal(t.name, 'dot_q15_wzorzec');
  assert.match(t.code, /#include "cl_ref.h"/);
  assert.ok(t.code.includes(A.f0Proto(P, t.name)));
  assert.equal(A.f0Proto(P, 'f'), 'cl_real f(const cl_real *a, const cl_real *b, int32_t n)');
  const hc = A.hostC(P, t.name);
  assert.match(hc, /#define CL_NIN 513/);
  assert.match(hc, /#define CL_NOUT 1/);
  assert.match(hc, /out\[0\] = \(cl_real\)dot_q15_wzorzec\(cl_a0, cl_a1, \(int32_t\)in\[512\]\);/);
  assert.match(hc, /#include "cl_acc_host.h"/);
  const code =
    '#include "cl_ref.h"\nstatic cl_real sq(cl_real x) { return x * x; }\n/* f(void) { */\ncl_real dot_q15_wzorzec(const cl_real *a, const cl_real *b, int32_t n)\n{\n  if (n) { for (int i = 0; i < n; i++) {} }\n  return 0;\n}\nvoid other(void) {}\n';
  assert.deepEqual(A.refFuncs(code), ['dot_q15_wzorzec', 'other']);
});

test(
  'reference program: compiles with the host C compiler and computes binary128 errors',
  { skip: !HAVE_CC && 'gcc not available' },
  () => {
    const { P } = gen('q15', q15acc());
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-acc-'));
    try {
      const t = A.template(P);
      fs.writeFileSync(path.join(dir, 'wzorzec.c'), t.code.replace('acc += a[i];', 'acc += a[i] * b[i];'));
      fs.writeFileSync(path.join(dir, 'cl_acc_host.c'), A.hostC(P, t.name));
      const exe = path.join(dir, 'w');
      const inc = ['-I', path.join(ROOT, 'runtime', 'host'), '-I', dir];
      const srcs = [path.join(dir, 'wzorzec.c'), path.join(dir, 'cl_acc_host.c')];
      let r = spawnSync('gcc', ['-O2', '-std=gnu11', '-Wall', ...inc, ...srcs, '-o', exe, '-lquadmath', '-lm'], {
        encoding: 'utf8',
      });
      if (r.status !== 0)
        r = spawnSync('gcc', ['-O2', '-std=gnu11', '-DCL_REF_NO_QUADMATH', ...inc, ...srcs, '-o', exe, '-lm'], {
          encoding: 'utf8',
        });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr.trim(), '', 'no compiler warnings in the generated code');
      const info = JSON.parse(execFileSync(exe, ['info'], { encoding: 'utf8' }).split('@@CLACC@@')[1]);
      assert.ok(info.mant >= 64, JSON.stringify(info));
      // 50 iteracji: wejścia wzorca z JS, wyniki f1 = dokładny iloczyn w Q30 z błędem +1 LSB w iteracji 7
      const N = 50;
      const ins = A.refBlock({ base: P, impl: P, refIn: 'quant', seed: 5, from: 0, count: N });
      const f1 = new Int32Array(N);
      const err = []; // błąd dokładny w LSB (różnica liczb całkowitych: bez zaokrągleń w double)
      const ref = []; // dokładny wynik wzorca w LSB
      for (let i = 0; i < N; i++) {
        let s = 0;
        for (let k = 0; k < 256; k++)
          s += Math.round(ins[i * 513 + k] * 32768) * Math.round(ins[i * 513 + 256 + k] * 32768);
        f1[i] = (s | 0) + (i === 7 ? 1 : 0); // zawinięcie jak int32 na rdzeniu
        err.push(f1[i] - s);
        ref.push(s);
      }
      fs.writeFileSync(path.join(dir, 'in_0.bin'), new Uint8Array(ins.buffer));
      fs.writeFileSync(path.join(dir, 'f1_0.bin'), new Uint8Array(f1.buffer));
      fs.writeFileSync(
        path.join(dir, 'd.txt'),
        `0 ${N}\n1\n${path.join(dir, 'in_0.bin')}\n1\n${path.join(dir, 'f1_0.bin')}\n0 4\n${A.outFormats(P).join(' ')}\n1\n-1 0 1 -1e-8 1e-8 4\n`,
      );
      const out = execFileSync(exe, ['run', path.join(dir, 'd.txt')], { encoding: 'utf8' });
      const res = JSON.parse(out.split('@@CLACC@@')[1]);
      const [n, bad, mean, m2, mn, imn, mx, imx, sabs, se2, sr2] = res.impls[0].el[0];
      assert.deepEqual([n, bad], [N, 0]);
      // błąd w wartościach (LSB × 2^−30): przepełnienie daje wielokrotności 4, iteracja 7 ma dodatkowe +1 LSB
      const lsb = 2 ** -30;
      const near = (a, b, what) =>
        assert.ok(Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b)), `${what}: ${a} ≠ ${b}`);
      near(mx, Math.max(...err) * lsb, 'max');
      near(mn, Math.min(...err) * lsb, 'min');
      assert.equal(imx, err.indexOf(Math.max(...err)));
      assert.equal(imn, err.indexOf(Math.min(...err)));
      near(mean, (err.reduce((x, y) => x + y, 0) / N) * lsb, 'mean');
      near(sabs, err.reduce((x, y) => x + Math.abs(y), 0) * lsb, 'sum |e|');
      near(se2, err.reduce((x, y) => x + y * y, 0) * lsb * lsb, 'sum e²');
      const avg = err.reduce((x, y) => x + y, 0) / N;
      near(m2, err.reduce((x, y) => x + (y - avg) ** 2, 0) * lsb * lsb, 'sum (e − mean)²');
      near(sr2, ref.reduce((x, y) => x + y * y, 0) * lsb * lsb, 'sum f0² (SNR)');
      assert.ok(err.includes(1), 'iteration 7 without overflow has exactly +1 LSB');
      // histogram −1e-8 … 1e-8, 4 przedziały, potem „poniżej” i „powyżej” (opis w cl_acc_host.h)
      const want = [0, 0, 0, 0, 0, 0];
      for (const e of err) {
        const v = e * lsb;
        if (v < -1e-8) want[4]++;
        else if (v > 1e-8) want[5]++;
        else want[Math.min(3, Math.floor(((v + 1e-8) / 2e-8) * 4))]++;
      }
      assert.ok(want[4] > 0 && want[5] > 0 && want[2] > 0, `the data cover both tails: ${want}`);
      assert.deepEqual(res.impls[0].hist[0], want);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);

/** Program dokładności w asemblerze: suma 4 liczb int16 (bufor cl_acc_0) do int32 (cl_acc_ret), pętla BKPT 0x70/0x71. */
const ACC_ASM = `
.global _start
.type _start,%function
_start:
1:
  movs r0, #0
  bkpt #0x70
  cmp r0, #0
  beq 2f
  ldr r1, =cl_acc_0
  movs r2, #0
  movs r3, #4
3:
  ldrsh r4, [r1]
  adds r2, r2, r4
  adds r1, r1, #2
  subs r3, r3, #1
  bne 3b
  ldr r1, =cl_acc_ret
  str r2, [r1]
  bkpt #0x71
  b 1b
2:
  movs r0, #0
  bkpt #0
  .ltorg
.section .bss
.global cl_acc_0
.type cl_acc_0,%object
cl_acc_0: .space 8
.global cl_acc_ret
.type cl_acc_ret,%object
cl_acc_ret: .space 4
`;
const SPIN_ASM = `
.global _start
.type _start,%function
_start:
  movs r0, #0
  bkpt #0x70
1:
  b 1b
.section .bss
.global cl_acc_0
cl_acc_0: .space 8
.global cl_acc_ret
cl_acc_ret: .space 4
`;
function linkElf(asm) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-acc-elf-'));
  const file = (n) => path.join(dir, n);
  try {
    fs.writeFileSync(
      file('a.s'),
      `.syntax unified\n.thumb\n.section .isr_vector,"a"\n.word 0x20001000\n.word _start\n.text\n${asm}\n`,
    );
    fs.writeFileSync(
      file('a.ld'),
      'SECTIONS { . = 0x08000000; .isr_vector : { KEEP(*(.isr_vector)) } .text : { *(.text*) } . = 0x20000000; .bss (NOLOAD) : { *(.bss*) } }',
    );
    execFileSync('llvm-mc', ['-triple=thumbv7em-none-eabi', '-filetype=obj', '-o', file('a.o'), file('a.s')]);
    execFileSync('ld.lld', ['-T', file('a.ld'), '-e', '_start', '-o', file('a.elf'), file('a.o')]);
    return new Uint8Array(fs.readFileSync(file('a.elf')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
// plan i układ jak z mainC: wynik int32, jeden bufor wejściowy 4 × Q15
const BASE = {
  nin: 4,
  args: [{ ai: 0, name: 'x', kind: 'buf', type: 'i16', q: 15, n: 4, role: 'rand', f0: 'real', in0: 0, lo: -1, hi: 1 }],
  ret: { type: 'i32', q: 15 },
  outs: [{ key: A.RET, n: 1, type: 'i32', q: 15, off: 0 }],
};
const LAYOUT = {
  syms: [
    { sym: 'cl_acc_ret', bytes: 4, in: -1, out: 0, zero: true },
    { sym: 'cl_acc_0', bytes: 8, in: 0, out: -1, zero: false },
  ],
  inRow: 8,
  outRow: 4,
};

test(
  'Machine.loop: one call per iteration, inputs written and results read by the emulator',
  { skip: !HAVE_LLD && 'llvm-mc or ld.lld not available' },
  () => {
    const elf = CL.ELF.parseELF(linkElf(ACC_ASM));
    const syms = A.bindSyms(elf, LAYOUT);
    const task = { base: BASE, impl: BASE, layout: LAYOUT, seed: 11, from: 100, count: 300, core: 'm4' };
    const r = A.runTask(elf, syms, task);
    assert.equal(r.error, null);
    assert.equal(r.iters, 300);
    const out = new Int32Array(r.out.buffer);
    for (let i = 0; i < 300; i++) {
      const x = A.iterReals(BASE, 11, 100 + i);
      const want = [0, 1, 2, 3].reduce((s, k) => s + A.quant(x[k], 'i16', 15), 0);
      assert.equal(out[i], want, `iteration ${100 + i}`);
    }
    // podział na zakresy nie zmienia wyników (wątki liczą osobne zakresy)
    const a = A.runTask(elf, syms, Object.assign({}, task, { count: 120 }));
    const b = A.runTask(elf, syms, Object.assign({}, task, { from: 220, count: 180 }));
    assert.deepEqual([...new Int32Array(a.out.buffer), ...new Int32Array(b.out.buffer)], Array.from(out));
    // ten sam program z modelem rdzenia jako obiektem
    const c = A.runTask(elf, syms, Object.assign({}, task, { count: 5, core: CL.Timing.CORES.m7 }));
    assert.equal(c.error, null);
    assert.deepEqual(Array.from(new Int32Array(c.out.buffer)), Array.from(out.subarray(0, 5)));
    // Cortex-M0 nie ma 32-bitowego LDRSH z przesunięciem: program kończy się błędem, nie zerami
    const m0 = A.runTask(elf, syms, Object.assign({}, task, { count: 5, core: 'm0' }));
    assert.ok(m0.error, 'M0 reports the undefined instruction');
  },
);

test(
  'Machine.loop: a function that never returns stops with a clear message',
  { skip: !HAVE_LLD && 'llvm-mc or ld.lld not available' },
  () => {
    const elf = CL.ELF.parseELF(linkElf(SPIN_ASM));
    const r = A.runTask(elf, A.bindSyms(elf, LAYOUT), {
      base: BASE,
      impl: BASE,
      layout: LAYOUT,
      seed: 1,
      from: 0,
      count: 3,
      core: 'm4',
      perIter: 20000,
    });
    assert.match(r.error, /nie wróciła/);
    assert.equal(r.iters, 0);
    assert.throws(() => A.bindSyms(elf, { syms: [{ sym: 'cl_acc_9' }] }), /cl_acc_9/);
  },
);

test('settings: migrate keeps valid values and repairs the rest', () => {
  // user guide: „liczbę iteracji (do 10 mln)”
  assert.equal(A.MAX_ITERS, 10000000);
  const a = A.migrate({ iters: 1e9, refIn: 'x', units: 'val', call: -3, impls: 'A|O2', ref: { code: 'x' } });
  assert.equal(a.iters, A.MAX_ITERS);
  assert.equal(a.refIn, 'quant');
  assert.equal(a.units, 'val');
  assert.equal(a.call, 0);
  assert.equal(a.impls, null);
  assert.deepEqual(a.ref, { func: '', code: 'x' });
  // plik projektu z ręczną zmianą: klucze implementacji to tylko napisy
  assert.deepEqual(A.migrate({ impls: ['A|O2', 5, null, { k: 1 }] }).impls, ['A|O2']);
  assert.equal(A.migrate(null).iters, A.DEF_ITERS);
  assert.equal(A.clampIters('abc'), A.DEF_ITERS);
  // jedna iteracja to jedno wywołanie (user guide): mniej niż jedna nie ma sensu, ułamek zaokrąglony
  assert.equal(A.clampIters(0), 1);
  assert.equal(A.clampIters(-5), 1);
  assert.equal(A.clampIters(2.6), 3);
  assert.equal(A.fmtName('i16', 15), 'Q15');
  assert.equal(A.fmtName('i32', 30), 'Q1.30');
  assert.equal(A.fmtName('i32', 0), 'liczba całkowita');
  assert.equal(A.fmtName('f32'), 'float');
  assert.equal(A.lsb('i16', 15), 2 ** -15);
  assert.equal(A.lsb('f32', null), null);
});

test('Charts.hist: overlaid step histograms with a zero line and a tooltip per bin', () => {
  let drawn = null;
  const saved = CL.U.mount;
  CL.U.mount = (el, draw) => {
    draw(600, 300);
    drawn = el.innerHTML;
  };
  try {
    const el = { innerHTML: '' };
    CL.Charts.hist(
      el,
      [
        { label: 'A', color: 'var(--s1)', counts: [0, 5, 10, 5, 0] },
        { label: 'B', color: 'var(--s2)', counts: [1, 2, 3, 2, 1] },
      ],
      { lo: -2.5, hi: 2.5, pct: true, aria: 'test' },
    );
    assert.equal((drawn.match(/class="ln"/g) || []).length, 2);
    assert.equal((drawn.match(/class="xh"/g) || []).length, 5);
    assert.match(drawn, /class="zero"/);
    assert.match(drawn, /A: 10 \(50,00 %\)/);
  } finally {
    CL.U.mount = saved;
  }
});
