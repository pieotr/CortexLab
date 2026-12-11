'use strict';
// Consistency of the teaching content: lessons, ISA reference, CMSIS catalog and examples.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { CL, load, HAVE_LLVM_MC } = require('./helpers.js');

global.CL.U = { esc: (s) => String(s), fmt: (x) => String(x), $: () => null, $$: () => [] };
global.CL.S = {};
load(['app/lessons_data.js', 'app/lessons.js', 'data/isa.js', 'data/cmsis_catalog.js']);

test('every lesson fragment is assembled and has one C line per instruction', () => {
  for (const lesson of CL.Lessons.list) {
    for (const v of lesson.widget ? lesson.widget.variants : []) {
      assert.ok(CL.LESSON_BIN[v.id], `${v.id}: missing machine code (run tools/build_lessons.js)`);
      const lines = v.asm.split('\n').filter((l) => l.trim()).length;
      if (v.c) assert.equal(v.c.length, lines, `${v.id}: C lines`);
    }
  }
});

test('lessons simulate on every core they offer', () => {
  for (const lesson of CL.Lessons.list) {
    if (!lesson.widget) continue;
    const cores = lesson.sec === 'wspolne' ? CL.Timing.CORE_ORDER : lesson.sec === 'm0' ? ['m0', 'm0p'] : [lesson.sec];
    for (const id of cores) {
      const core = CL.Timing.CORES[id];
      for (const v of lesson.widget.variants) {
        const r = CL.Lessons.simulate(v, core, lesson.sec);
        if (core.arch === 'v6m' && lesson.sec === 'wspolne' && !CL.LESSON_BIN_V6M[v.id]) {
          assert.equal(r, null, `${v.id} must be unavailable on ${id}`);
          continue;
        }
        assert.ok(r && r.cycles > 0, `${lesson.id}/${v.id} on ${id}`);
        assert.ok(r.ideal <= r.cycles + 1e-9, `${v.id} on ${id}: ideal <= cycles`);
      }
    }
  }
});

test('pipeline lesson: dependent ADDs cost the same as independent ones on M0–M4, not on M7', () => {
  const lesson = CL.Lessons.list.find((l) => l.id === 'potok');
  const [alu, dep] = lesson.widget.variants;
  for (const id of ['m0', 'm0p', 'm3', 'm4', 'm33']) {
    const core = CL.Timing.CORES[id];
    assert.equal(
      CL.Lessons.simulate(alu, core, 'wspolne').cycles,
      CL.Lessons.simulate(dep, core, 'wspolne').cycles,
      id,
    );
  }
  const m7 = CL.Timing.CORES.m7;
  assert.ok(CL.Lessons.simulate(alu, m7, 'wspolne').cycles < CL.Lessons.simulate(dep, m7, 'wspolne').cycles);
});

test('M55 lessons: Helium, low-overhead loops and 16-bit pairs show their effect', () => {
  const m55 = CL.Timing.CORES.m55;
  const sim = (lid, vid) => {
    const v = CL.Lessons.list.find((l) => l.id === lid).widget.variants.find((x) => x.id === vid);
    const r = CL.Lessons.simulate(v, m55, 'm55');
    return r.loop ? r.cycles / r.per : r.cycles;
  };
  assert.ok(sim('m55_helium', 'm55_dot_v') * 4 <= sim('m55_helium', 'm55_dot_s'), 'Helium: at least 4x per element');
  assert.ok(sim('m55_lob', 'm55_loop_le') < sim('m55_lob', 'm55_loop_bne'), 'LE is cheaper than SUBS+BNE');
  assert.ok(sim('m55_pair', 'm55_p16') < sim('m55_pair', 'm55_p32'), '16-bit pairs dual issue');
  assert.ok(sim('m55_pair', 'm55_p16') < sim('m55_pair', 'm55_pdep'), 'dependent 16-bit ops do not pair');
});

test('ISA reference entries are complete and searchable', () => {
  const groups = new Set(CL.ISA.GROUP_ORDER);
  for (const e of CL.ISA.list) {
    assert.ok(e.m && e.d && e.syn.length && e.cy, e.m);
    assert.ok(groups.has(e.g), `${e.m}: group ${e.g}`);
    assert.ok(CL.ISA.ISA_CORES[e.isa], `${e.m}: isa ${e.isa}`);
  }
  for (const mn of [
    'adds',
    'ldr.w',
    'vfma.f32',
    'smlabb',
    'bne',
    'vrintm.f32',
    'uxtb',
    'qadd8',
    'vpop',
    'cbnz',
    'neg',
  ]) {
    assert.ok(CL.ISA.lookup(mn), mn);
  }
  assert.equal(CL.ISA.lookup('udiv').m, 'SDIV');
});

test('ISA lookup: every mnemonic the decoder produces has a description', () => {
  // xorshift32: deterministyczne losowe kodowania, 1/8 z nich 16-bitowe
  let x = 2463534242;
  const rnd = () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x >>> 0;
  };
  const T = CL.Thumb;
  const miss = new Set();
  let n = 0;
  for (let i = 0; i < 300000; i++) {
    const hw1 = i % 8 === 0 ? rnd() % 0xe800 : 0xe800 + (rnd() % 0x1800);
    const ins = hw1 >= 0xe800 ? T.d32(hw1, rnd() & 0xffff, 0x08000000, false) : T.d16(hw1, 0x08000000, false);
    if (!ins || ins.cls === 'undef') continue;
    n++;
    const line = T.insText(ins);
    if (!CL.ISA.lookup(line)) miss.add(line.split(/\s/)[0]);
  }
  assert.ok(n > 100000, 'decoded ' + n);
  assert.deepEqual([...miss].sort(), []);
});

test('ISA lookup tells scalar FPU from Helium by operands and element type', () => {
  const m = (l) => (CL.ISA.lookup(l) || {}).m;
  const cases = {
    'vadd.f32 s0, s1, s2': 'VADD',
    'vadd.f32 q0, q1, q2': 'VFMA (wektor)',
    'vadd.i32': 'VADD.I (wektor)',
    'vmla.f32 s0, s1, s2': 'VMLA',
    'vmla.s32 q0, q1, r2': 'VADD.I (wektor)',
    'vmov.32 r0, d0[1]': 'VMOV',
    'vmov.f32 s0, #1.0': 'VMOV',
    'vmov.32 r0, q0[1]': 'VDUP (wektor)',
    'vmov q0, q1': 'VAND (wektor)',
    'vcmp.f32 s0, s1': 'VCMP',
    'vcmp.s32 gt, q0, q1': 'VPT',
    'vcvt.f32.s32 s0, s0': 'VCVT',
    'vcvt.f32.s32 q0, q1': 'VFMA (wektor)',
    'vcvtt.f16.f32 s0, s1': 'VCVT',
    'vmaxnm.f32 s0, s1, s2': 'VMAXNM',
    'vmaxnm.f32 q0, q1, q2': 'VMAX (wektor)',
    'vaddt.i32 q0, q1, q2': 'VADD.I (wektor)',
    'vstrwt.32 q0, [r0]': 'VLDRW',
    'vld21.32 {q0, q1}, [r0]': 'VLDRW',
    'vqmovnt.s32 q0, q1': 'VSHRN (zawężanie)',
    'vmovlt.s16 q0, q1': 'VSHRN (zawężanie)',
    vpstte: 'VPT',
    'ittet eq': 'IT',
    'movseq r0, #1': 'MOV',
    'stlexb r0, r1, [r2]': 'LDA',
    'ldrexh r0, [r1]': 'LDREX',
    'strd r0, r1, [r2]': 'LDRD',
    'uqasx r0, r1, r2': 'SADD16',
    'cinc r0, r1, eq': 'CSEL',
    'uqrshll r0, r1, #64, r2': 'ASRL',
  };
  for (const [line, want] of Object.entries(cases)) assert.equal(m(line), want, line);
  assert.equal(CL.ISA.lookup('mnożenie'), null);
});

test('ISA examples assemble for the ISA level they are listed under', { skip: !HAVE_LLVM_MC && 'no llvm-mc' }, () => {
  const TRIP = {
    v6m: ['-triple=thumbv6m-none-eabi'],
    v7m: ['-triple=thumbv7m-none-eabi'],
    dsp: ['-triple=thumbv7em-none-eabi', '-mattr=+dsp'],
    fp: ['-triple=thumbv7em-none-eabihf', '-mattr=+vfp4d16sp,+dsp'],
    fpv5: ['-triple=thumbv8m.main-none-eabihf', '-mattr=+fp-armv8d16sp,+dsp'],
    dp: ['-triple=thumbv8m.main-none-eabihf', '-mattr=+fp-armv8d16,+dsp'],
    v8m: ['-triple=thumbv8m.main-none-eabihf', '-mattr=+fp-armv8d16,+dsp,+8msecext'],
    v81m: ['-triple=thumbv8.1m.main-none-eabihf', '-mattr=+fp-armv8d16,+fullfp16,+lob,+dsp,+8msecext'],
    mve: ['-triple=thumbv8.1m.main-none-eabihf', '-mattr=+mve.fp,+fp64,+lob,+dsp,+8msecext'],
  };
  assert.deepEqual(Object.keys(TRIP).sort(), Object.keys(CL.ISA.ISA_CORES).sort());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-isa-'));
  const src = path.join(dir, 'a.s');
  const bad = [];
  for (const e of CL.ISA.list) {
    const ex = String(e.ex);
    // etykiety, do których przykład skacze, a których sam nie definiuje
    const stubs = ['petla', 'koniec', 'mniej', 'ustawiony', 'bufor', 'tab', 'cel', 'dot_f32']
      .filter((l) => new RegExp('\\b' + l + '\\b').test(ex) && !new RegExp('^\\s*' + l + ':', 'm').test(ex))
      .map((l) => l + ': nop');
    fs.writeFileSync(src, ['.syntax unified', '.thumb', ex, '.p2align 2', ...stubs, ''].join('\n'));
    const r = spawnSync('llvm-mc', [...TRIP[e.isa], '-filetype=obj', '-o', path.join(dir, 'a.o'), src], {
      encoding: 'utf8',
    });
    if (r.status !== 0) bad.push(`${e.m} (${e.isa}): ${(r.stderr.match(/error: .*/) || [''])[0]}`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(bad, []);
});

test('Thumb-2-only instructions are not listed for ARMv6-M', () => {
  for (const m of ['MLA', 'SDIV', 'CLZ', 'IT', 'UBFX', 'SSAT', 'TBB', 'CBZ', 'MOVW', 'LDRD']) {
    const e = CL.ISA.list.find((x) => x.m === m);
    assert.ok(!CL.ISA.cores(e).includes('m0'), m);
  }
});

test('CMSIS catalog and topics reference real functions', () => {
  const names = new Set(CL.CMSIS_CATALOG.funcs.map((f) => f.n));
  for (const fn of [
    'arm_dot_prod_f32',
    'arm_fir_f32',
    'arm_biquad_cascade_df2T_f32',
    'arm_rfft_fast_f32',
    'arm_sin_f32',
    'arm_scale_q15',
    'arm_add_q15',
    'arm_mat_mult_f32',
    'arm_clarke_f32',
    'arm_park_f32',
    'arm_rfft_fast_init_256_f32',
  ]) {
    assert.ok(names.has(fn), fn);
  }
});

test('CMSIS catalog shows the Cortex-M API, not the Neon variants of the headers', () => {
  const fn = (n) => CL.CMSIS_CATALOG.funcs.find((f) => f.n === n);
  assert.match(fn('arm_rfft_fast_f32').s, /float32_t \* pOut, uint8_t ifftFlag\);$/);
  assert.match(fn('arm_cfft_f32').s, /float32_t \* p1, uint8_t ifftFlag, uint8_t bitReverseFlag\);$/);
  assert.match(fn('arm_cfft_q15').s, /q15_t \* p1, uint8_t ifftFlag, uint8_t bitReverseFlag\);$/);
  assert.doesNotMatch(fn('arm_rfft_q31').s, /tmp|ifftFlag/);
  assert.equal(fn('arm_biquad_cascade_df2T_compute_coefs_f32'), undefined, 'Neon-only function');
  assert.match(fn('arm_biquad_cascade_df1_mve_init_f32').b, /Helium/);
});

test('ISA: Thumb-2-only forms inside ARMv6-M entries are marked M3+', () => {
  // TRM Cortex-M0 DDI0432C tab. 3-1: tylko LDM Rn!/LDM Rn (Rn na liście), STM Rn!, LDR [Rn, #imm]/[Rn, Rm], CPSID/CPSIE i
  const t2 = /LSL #n\]|\], #off|\]!|DB Rn!|CPSID f/;
  for (const e of CL.ISA.list.filter((x) => x.isa === 'v6m')) {
    for (const s of e.syn) if (t2.test(s)) assert.match(s, /M3\+/, `${e.m}: ${s}`);
  }
});

test('ISA: FPU compare, low-overhead loops and IT on M55 say what the sources say', () => {
  const e = (m) => CL.ISA.list.find((x) => x.m === m);
  // „mniejsze” po VCMP: MI (N=1); LT (N!=V) jest prawdą także dla NaN (C=V=1)
  assert.match(e('VCMP').ex, /\nbmi /);
  assert.doesNotMatch(e('VCMP').ex, /\nblt /);
  // TRM Cortex-M55 101051, 3.6: LO_BRANCH_INFO po resecie wyłączone (CCR.LOB)
  assert.match(e('LE').n, /LOB/);
  assert.match(e('LE').n, /CCR/);
  // SOG Cortex-M55 102692: IT to zwykła instrukcja ALU (klasa dual-issue), nie CSEL
  assert.doesNotMatch(e('IT').cy.m55, /CSEL/);
});

test('interrupt lesson: M3/M4 latencies follow TRM 3.9.2, M55 is marked as an estimate', () => {
  const html = CL.Lessons.list.find((l) => l.id === 'przerwania').html;
  assert.match(html, /<td>M3<\/td><td class="n">12<\/td><td class="n">12<\/td><td class="n">6<\/td>/);
  assert.match(
    html,
    /<td>M4<\/td><td class="n">12 [^<]*29\)<\/td><td class="n">10 [^<]*27\)<\/td><td class="n">6<\/td>/,
  );
  assert.match(html, /<td>M55<\/td><td class="n">≈12\*<\/td>/);
});
