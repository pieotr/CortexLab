'use strict';
// Consistency of the teaching content: lessons, ISA reference, CMSIS catalog and examples.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, load } = require('./helpers.js');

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
