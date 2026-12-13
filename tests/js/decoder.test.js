'use strict';
// The Thumb decoder (ui/js/emu/thumb.js): the whole text of every instruction of every demo build agrees with
// llvm-objdump (an independent decoder), hand-picked encodings with the Arm ARM, and each core decodes only its own
// instruction set.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync, spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

load(['demo_data.js']);

const HAVE_OBJDUMP = spawnSync('llvm-objdump', ['--version'], { stdio: 'ignore' }).status === 0;

// Spellings that differ between the two disassemblers but mean the same instruction: condition aliases HS/LO
// (Arm ARM A7.3 table A7-1), LDMIA/STMIA (LDM/STM), register ranges, hexadecimal and floating-point immediates,
// .W/.N qualifiers, symbol annotations; ADR with the offset from Align(PC, 4) (llvm) or the target (decoder); ADD (SP
// plus register) T1 written with two operands. Brackets, "!" (writeback), registers and values must agree.
const COND = { hs: 'cs', lo: 'cc' };
const ALIAS = { ldmia: 'ldm', stmia: 'stm', ldmfd: 'ldm', stmea: 'stm' };
function normalise(text, addr) {
  let t = text
    .toLowerCase()
    .replace(/<.*?>/g, '')
    .replace(/\.[wn]\b/g, '')
    .replace(/\b([rsdq])(\d+)-\1(\d+)\b/g, (_, k, a, b) =>
      Array.from({ length: +b - +a + 1 }, (_, i) => k + (+a + i)).join(', '),
    )
    .replace(/#?(-?0x[0-9a-f]+)\b/g, (_, h) => '#' + Number(h))
    .replace(/#(-?[0-9]+(?:\.[0-9]+)?(?:e[-+]?[0-9]+)?)\b/g, (_, x) => '#' + Number(x))
    .replace(/,/g, ' ')
    .replace(/([{}[\]!])/g, ' $1 ')
    .replace(/\s+/g, ' ')
    .trim();
  const w = t.split(' ');
  const [base, ...sfx] = w[0].replace(/(hs|lo)(?=\.|$)/, (c) => COND[c]).split('.');
  w[0] = [ALIAS[base] || base, ...sfx].join('.');
  if (/^it/.test(w[0]) && w[1]) w[1] = COND[w[1]] || w[1];
  if (w[0] === 'adr' && /^#\d{1,5}$/.test(w[2] || '')) w[2] = '#' + (((addr + 4) & ~3) + Number(w[2].slice(1)));
  if (w[0] === 'add' && w.length === 3 && w[2] === 'sp') w.push(w[1]);
  t = w.join(' ');
  return t;
}

/** llvm-objdump of many ELF files in one call: Map file -> Map address -> text. */
function objdump(files, m55) {
  const out = execFileSync(
    'llvm-objdump',
    [
      '-d',
      '--no-show-raw-insn',
      m55 ? '--triple=thumbv8.1m.main-none-eabihf' : '--triple=thumbv8m.main-none-eabihf',
      m55 ? '--mattr=+mve.fp,+fp64,+lob,+dsp' : '--mattr=+fp-armv8d16,+dsp',
      ...files,
    ],
    { maxBuffer: 1 << 30 },
  ).toString();
  const all = new Map();
  let map = null;
  for (const line of out.split('\n')) {
    const h = line.match(/^(\S+\.elf):\s+file format/);
    if (h) all.set(h[1], (map = new Map()));
    const m = line.match(/^\s*([0-9a-f]+):\s+(\S+)\s*(.*)$/);
    if (m && map) map.set(parseInt(m[1], 16), `${m[2]} ${m[3].replace(/@.*$/, '').trim()}`.trim());
  }
  return all;
}

test(
  'decoder: the text of every instruction of the demo builds agrees with llvm-objdump',
  {
    skip: !HAVE_OBJDUMP && 'llvm-objdump not available',
  },
  () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-dis-'));
    const builds = [];
    for (const [example, data] of Object.entries(CL.DEMO.examples))
      for (const [key, b64] of Object.entries(data.builds)) {
        const bytes = zlib.gunzipSync(Buffer.from(b64, 'base64'));
        const file = path.join(dir, `${builds.length}.elf`);
        fs.writeFileSync(file, bytes);
        builds.push({ example, key, bytes, file, m55: /(^|\|)m55_/.test(key) });
      }
    // two llvm-objdump runs for all builds (one per instruction set) instead of one process per build
    const ref = new Map([
      ...objdump(
        builds.filter((b) => !b.m55).map((b) => b.file),
        false,
      ),
      ...objdump(
        builds.filter((b) => b.m55).map((b) => b.file),
        true,
      ),
    ]);
    fs.rmSync(dir, { recursive: true, force: true });
    assert.equal(ref.size, builds.length, 'llvm-objdump output for every build');
    let total = 0;
    const mismatches = [];
    for (const { example, key, bytes, file } of builds) {
      const theirs = ref.get(file);
      const elf = CL.ELF.parseELF(bytes);
      const { mem } = CL.Machine.buildMemory(elf);
      CL.Machine.loadSegments(elf, mem, false);
      // decoded with the instruction set of the build's core: nothing the compiler emitted may be UNDEFINED there
      const isa = CL.Thumb.isaOf(CL.Timing.CORES[(key.match(/(?:^|\|)(m0p|m0|m33|m3|m55|m7)_/) || [])[1] || 'm4']);
      for (const fn of elf.funcs)
        for (const [s, e] of CL.ELF.codeRanges(elf, fn.addr, fn.addr + fn.size))
          for (const ins of CL.Thumb.disasm(mem, s, e, null, isa)) {
            total++;
            const mine = CL.Thumb.insText(ins);
            const other = theirs.get(ins.addr) || '?';
            if (ins.cls === 'undef' || normalise(mine, ins.addr) !== normalise(other, ins.addr))
              mismatches.push(`${example} ${key} ${fn.name}+${ins.addr.toString(16)}: ${mine} | ${other}`);
          }
    }
    assert.ok(total > 300000, `decoded ${total} instructions`);
    assert.deepEqual(mismatches.slice(0, 20), []);
  },
);

// ---- regression cases of the differential check against llvm-mc (every 16-bit encoding, 2.3 million 32-bit
// encodings per core; Arm v7-M/v8-M Architecture Reference Manuals). The expected text is llvm-mc's (checked with
// llvm-mc --disassemble, triple thumbv8.1m.main, +mve.fp,+fp64,+lob,+dsp) except where a comment says otherwise.
const T = CL.Thumb;
const CORE_IDS = ['m0', 'm3', 'm4', 'm7', 'm33', 'm55'];

/** Decodes halfwords ("f891 f004") at 0x08000100 for a core (default: every encoding up to Armv8.1-M). */
function dis(hex, core) {
  const bytes = [];
  for (const h of hex.trim().split(/\s+/)) {
    const v = parseInt(h, 16);
    bytes.push(v & 0xff, v >>> 8);
  }
  const mem = new T.Memory();
  mem.add(0x08000000, 0x1000, 'flash', true);
  mem.load(0x08000100, Uint8Array.from(bytes));
  const isa = core ? T.isaOf(CL.Timing.CORES[core]) : undefined;
  return T.disasm(mem, 0x08000100, 0x08000100 + bytes.length, null, isa)
    .map((i) => (i.cls === 'undef' ? 'UNDEF' : T.insText(i)))
    .join(' | ');
}

/** Runs the halfwords followed by BKPT at 0x08000100 on a CPU of the given core; returns the CPU. */
function run(hex, core, setup) {
  const bytes = [];
  for (const h of (hex + ' be00').split(/\s+/)) {
    const v = parseInt(h, 16);
    bytes.push(v & 0xff, v >>> 8);
  }
  const mem = new T.Memory();
  mem.add(0x08000000, 0x1000, 'flash', true);
  mem.add(0x20000000, 0x1000, 'ram', false);
  mem.load(0x08000100, Uint8Array.from(bytes));
  const c = new T.CPU(mem);
  c.isa = T.isaOf(CL.Timing.CORES[core]);
  c.pc = 0x08000100;
  c.r[13] = 0x20000800;
  c.r[1] = 0x20000000;
  if (setup) setup(c);
  c.run(100);
  return c;
}

test('decoder: operands and names as in the ARM ARM', () => {
  const cases = [
    // preload hints keep their addressing mode; LDRH to PC is an unallocated memory hint, executed as NOP (DDI0403E
    // A5.3.8; llvm-mc rejects the word, Unicorn/QEMU on Cortex-M3/M4 runs it as NOP)
    ['f891 f004', 'pld [r1, #4]'],
    ['f811 fc08', 'pld [r1, #-8]'],
    ['f811 f022', 'pld [r1, r2, lsl #2]'],
    ['f81f f010', 'pld [pc, #-16]'],
    ['f991 f004', 'pli [r1, #4]'],
    ['f8b1 f004', 'nop.w'],
    // PKHTB with imm5 = 0 shifts by 32
    ['eac1 0022', 'pkhtb r0, r1, r2, asr #32'],
    // MSR APSR mask, Armv8-M stack limit registers
    ['f380 8800', 'msr apsr_nzcvq, r0'],
    ['f380 8400', 'msr apsr_g, r0'],
    ['f380 8c00', 'msr apsr_nzcvqg, r0'],
    ['f380 8808', 'msr msp, r0'],
    ['f3ef 800a', 'mrs r0, msplim'],
    // barrier options, hints
    ['f3bf 8f5b', 'dmb ish'],
    ['f3bf 8f4e', 'dsb st'],
    ['f3bf 8f6f', 'isb sy'],
    ['bf50', 'hint #5'],
    ['f3af 8005', 'hint.w #5'],
    ['f3af 80f3', 'dbg #3'],
    // Armv8-M: SG, TT, TTT (not STREX/LDRD)
    ['e97f e97f', 'sg'],
    ['e841 f000', 'tt r0, r1'],
    ['e841 f040', 'ttt r0, r1'],
    // VMOV: two registers, 32-bit lane, FLDMX
    ['ec41 0b10', 'vmov d0, r0, r1'],
    // the 32-bit lane is a Q register lane with MVE (llvm-objdump, Armv8.1-M), a D register lane on FPv4/FPv5
    ['ee23 2b10', 'vmov.32 q1[3], r2'],
    ['ec90 0b03', 'fldmiax r0, {d0}'],
    // U = 0 with a zero offset keeps its sign (#-0)
    ['f852 0c00', 'ldr r0, [r2, #-0]'],
    ['f852 0900', 'ldr r0, [r2], #-0'],
    ['e952 0100', 'ldrd r0, r1, [r2, #-0]'],
    ['ed10 0a00', 'vldr s0, [r0, #-0]'],
    // branch future: the branch point is PC + boff * 2, the BFCSEL else address follows it (llvm-mc prints the same
    // targets as offsets from PC = 0x8000104: bf #2, #4; bfcsel #2, #6, #4, ne)
    ['f0c0 e003', 'bf 0x8000106, 0x8000108'],
    ['f084 e803', 'bfcsel 0x8000106, 0x800010a, 0x8000108, ne'],
    ['f0e3 e001', 'bfx 0x8000106, r3'],
    ['f080 c003', 'bfl 0x8000106, 0x8000108'],
    ['f0f4 e001', 'bflx 0x8000106, r4'],
    // 8- and 16-bit lanes (MVE) are not VMOV.32
    ['ee00 0b70', 'vmov.16 q0[1], r0'],
    ['ee10 0b70', 'vmov.s16 r0, q0[1]'],
    ['ee90 0b70', 'vmov.u16 r0, q0[1]'],
    ['ee60 1b30', 'vmov.8 q0[5], r1'],
    ['ee70 1b30', 'vmov.s8 r1, q0[5]'],
    ['ea51 8012', 'csel r0, r1, r2, ne'],
  ];
  const bad = cases.filter(([hex, want]) => dis(hex) !== want).map(([hex, want]) => `${hex}: ${dis(hex)} ≠ ${want}`);
  assert.deepEqual(bad, []);
});

// llvm-mc rejects these words or warns "potentially undefined instruction encoding", except the Security Extension
// instructions (BXNS, TTA, VSCCLRM, VLLDM, VLSTM: UNDEFINED when it is not implemented, DDI0553 C2.4 pseudocode
// "if !HaveSecurityExt() then UNDEFINED"), RBIT with Rm fields that differ (!Consistent(m), DDI0403E A7.7.112), ADD
// with a (0) bit set and VLDM with Rn = PC in Thumb (UNPREDICTABLE, DDI0403E A7.7.4, A7.7.229), which llvm-mc decodes.
test('decoder: UNDEFINED and UNPREDICTABLE encodings stop the program', () => {
  const cases = [
    ['4774', 'BXNS (Security Extension, not modelled)'],
    ['e841 f080', 'TTA (Security Extension)'],
    ['c800', 'LDM with an empty list'],
    ['b400', 'PUSH {}'],
    ['bc00', 'POP {}'],
    ['b650', 'SETEND (no CPS)'],
    ['f361 1003', 'BFI msb < lsb'],
    ['fa91 f0a2', 'RBIT with two different Rm fields'],
    ['fb01 f0c2', 'MUL with bits 7:6 set'],
    ['eb01 8002', 'ADD (register) with bit 15 set'],
    ['ec41 0b90', 'VMOV two registers with bit 7 set'],
    ['ec41 0b30', 'VMOV D16'],
    ['ee71 0b02', 'VADD.F64 D16 (Cortex-M FPUs have D0-D15)'],
    ['ecd0 fa02', 'VLDM past S31'],
    ['ec9f 0a01', 'VLDM with PC (VSCCLRM in Armv8.1-M)'],
    ['ec9f 0a10', 'VSCCLRM {s0-s15, vpr} (Security Extension)'],
    ['ec30 0a00', 'VLLDM r0 (Security Extension)'],
    ['ec20 0a00', 'VLSTM r0 (Security Extension)'],
    ['eef1 cb60', 'VNEG.F64 d28, d16'],
    ['f04f e001', 'DLS with PC'],
    ['f040 e003', 'BF with boff = 0'],
    ['ea51 80e2', 'CSEL with condition 1110'],
    // LDR/STR (immediate) T4 with P = 0 and W = 0 (Armv7-M A7.7.43, A7.7.161)
    ['f852 0800', 'LDR [Rn], P = 0, W = 0'],
    ['f842 0a00', 'STR [Rn], P = 0, W = 0'],
    // FPv5 (Armv8-M C2.4): VSEL has bit 6 = 0, VRINT{A,N,P,M} bit 7 = 0
    ['fe00 0a40', 'VSEL with bit 6 set'],
    ['feb8 0ae0', 'VRINTA with bit 7 set'],
    // 32-bit LDM/STM with no registers (UNPREDICTABLE, like the 16-bit forms)
    ['e880 0000', 'STM.W {}'],
    ['e8bd 0000', 'POP.W {}'],
  ];
  const bad = cases.filter(([hex]) => dis(hex) !== 'UNDEF').map(([hex, why]) => `${hex} (${why}): ${dis(hex)}`);
  assert.deepEqual(bad, []);
  // executed, each one stops the CPU with a fault before the BKPT that follows it
  const ran = cases
    .map(([hex, why]) => [hex, why, run(hex, 'm55').halted])
    .filter(([, , h]) => !h || h.kind !== 'fault')
    .map(([hex, why, h]) => `${hex} (${why}): ${JSON.stringify(h)}`);
  assert.deepEqual(ran, []);
});

test('decoder: every core decodes only its own instruction set', () => {
  // [encoding, text, cores implementing it]; checked with llvm-mc --disassemble for each core (thumbv6m, thumbv7m,
  // thumbv7em +vfp4d16sp, thumbv7em +fp-armv8d16, thumbv8m.main +fp-armv8d16sp, thumbv8.1m.main +mve.fp,+fp64). On
  // older cores llvm-mc reads SG, TT, LSLL and CLRM as other instructions with UNPREDICTABLE fields (LDRD/STREX/ORR
  // with PC, LDM with Rn = PC; DDI0403E A7.7.40) and BXNS as BX: the decoder stops on those
  const ALL = CORE_IDS,
    T2 = ['m3', 'm4', 'm7', 'm33', 'm55'],
    DSP = ['m4', 'm7', 'm33', 'm55'],
    V8 = ['m33', 'm55'];
  const cases = [
    ['f7ff fffe', 'bl 0x8000100', ALL],
    ['f380 8800', 'msr apsr_nzcvq, r0', ALL],
    ['f3bf 8f5f', 'dmb sy', ALL],
    ['f3bf 8f4f', 'dsb sy', ALL],
    ['f3bf 8f6f', 'isb sy', ALL],
    ['f3ef 8010', 'mrs r0, primask', ALL],
    // Armv6-M has only BL, MSR, MRS, DSB, DMB, ISB (and UDF) as 32-bit instructions: no CLREX (DDI0419E A5.3)
    ['f3bf 8f2f', 'clrex', T2],
    ['b108', 'cbz r0, 0x8000106', T2],
    ['bf08', 'it eq', T2],
    ['eb01 0002', 'add.w r0, r1, r2', T2],
    ['f241 2034', 'movw r0, #0x1234', T2],
    ['fab1 f081', 'clz r0, r1', T2],
    ['f8dd 0004', 'ldr.w r0, [sp, #4]', T2],
    ['e85d 0f00', 'ldrex r0, [sp]', T2],
    ['fb91 f0f2', 'sdiv r0, r1, r2', T2],
    ['fbc2 0103', 'smlal r0, r1, r2, r3', T2],
    ['fa91 f002', 'sadd16 r0, r1, r2', DSP],
    ['fb11 3002', 'smlabb r0, r1, r2, r3', DSP],
    ['fbc2 0183', 'smlalbb r0, r1, r2, r3', DSP],
    ['ee30 0a81', 'vadd.f32 s0, s1, s2', DSP],
    ['eeb2 0a60', 'vcvtb.f32.f16 s0, s1', DSP],
    ['ee31 0b02', 'vadd.f64 d0, d1, d2', ['m7', 'm55']],
    ['eeb7 0ae0', 'vcvt.f64.f32 d0, s1', ['m7', 'm55']],
    ['feb8 0a60', 'vrinta.f32 s0, s1', ['m7', 'm33', 'm55']],
    ['fe30 0a81', 'vselgt.f32 s0, s1, s2', ['m7', 'm33', 'm55']],
    ['e8dd 0faf', 'lda r0, [sp]', V8],
    ['f3ef 800a', 'mrs r0, msplim', V8],
    ['e97f e97f', 'sg', V8],
    ['e841 f000', 'tt r0, r1', V8],
    ['ef22 0844', 'vadd.i32 q0, q1, q2', ['m55']],
    ['ee00 0b70', 'vmov.16 q0[1], r0', ['m55']],
    ['ea50 01cf', 'lsll r0, r1, #3', ['m55']],
    ['ea51 8012', 'csel r0, r1, r2, ne', ['m55']],
    ['e89f 0003', 'clrm {r0, r1}', ['m55']],
    ['f040 e001', 'dls lr, r0', ['m55']],
    ['f0c0 e003', 'bf 0x8000106, 0x8000108', ['m55']],
    ['4774', 'bxns lr', []],
  ];
  const bad = [];
  for (const [hex, text, cores] of cases)
    for (const core of CORE_IDS) {
      const want = cores.includes(core) ? text : 'UNDEF';
      if (dis(hex, core) !== want) bad.push(`${core} ${hex}: ${dis(hex, core)} ≠ ${want}`);
    }
  assert.deepEqual(bad, []);
  assert.equal(dis('eb01 0002', 'm0p'), 'UNDEF');
  // MVE-F needs the scalar FPU (DDI0553B.z B1 ISLHH): an MVE-I only core lacks the floating-point lanes
  const mveI = T.isaOf({ arch: 'v81m', mve: true, hasFPU: false, hasDSP: true });
  const disIsa = (hex, isa) => {
    const mem = new T.Memory();
    mem.add(0x08000000, 0x1000, 'flash', true);
    const b = hex.split(' ').flatMap((h) => [parseInt(h, 16) & 0xff, parseInt(h, 16) >>> 8]);
    mem.load(0x08000100, Uint8Array.from(b));
    const i = T.disasm(mem, 0x08000100, 0x08000104, null, isa)[0];
    return i.cls === 'undef' ? 'UNDEF' : T.insText(i);
  };
  assert.equal(disIsa('ef02 0d44', mveI), 'UNDEF');
  assert.equal(disIsa('ef22 0844', mveI), 'vadd.i32 q0, q1, q2');
  assert.equal(disIsa('ef02 0d44', T.isaOf(CL.Timing.CORES.m55)), 'vadd.f32 q0, q1, q2');
  // VMOV.32 lane: D register lane on FPv4/FPv5, Q register lane with MVE (as llvm-objdump prints it)
  assert.deepEqual(
    CORE_IDS.map((c) => dis('ee23 2b10', c)),
    ['UNDEF', 'UNDEF', 'vmov.32 d3[1], r2', 'vmov.32 d3[1], r2', 'vmov.32 d3[1], r2', 'vmov.32 q1[3], r2'],
  );
});

test('decoder: an instruction the core lacks halts the CPU with a message naming it', () => {
  const m0 = run('fb91 f0f2', 'm0').halted;
  assert.equal(m0.kind, 'fault');
  assert.match(m0.msg, /sdiv r0, r1, r2: instrukcja Thumb-2, brak w ARMv6-M/);
  assert.equal(run('fb91 f0f2', 'm3').halted.kind, 'bkpt');
  // every Thumb-2 and DSP form executed on the M0 stops with the Armv6-M HardFault (CBZ, IT, MOVW, LDR.W, SADD16,
  // CLZ, LDREX, CLREX); the 32-bit Armv6-M instructions run (DDI0419E A5.3: BL, MSR, MRS, DMB, DSB, ISB)
  for (const hex of [
    'b108',
    'bf08 4608',
    'f241 2034',
    'f8dd 0004',
    'fa91 f002',
    'fab1 f081',
    'e85d 0f00',
    'f3bf 8f2f',
  ]) {
    const h = run(hex, 'm0').halted;
    assert.equal(h.kind, 'fault', hex);
    assert.match(h.msg, /^HardFault: .*ARMv6-M/, hex);
  }
  assert.equal(run('f000 f800 f3ef 8010 f380 8810 f3bf 8f5f f3bf 8f4f f3bf 8f6f', 'm0').halted.kind, 'bkpt');
  assert.match(run('ee31 0b02', 'm4').halted.msg, /vadd\.f64 d0, d1, d2: FPU tylko pojedynczej precyzji/);
  assert.match(run('ea51 8012', 'm33').halted.msg, /csel r0, r1, r2, ne: instrukcja Armv8\.1-M/);
  // the fault the core would take: HardFault on Armv6-M, UsageFault UNDEFINSTR, or NOCP for an FP instruction
  // without an FPU (Armv7-M A5.3.18, B3.2.20)
  assert.match(m0.msg, /^HardFault: /);
  assert.match(run('ee30 0a81', 'm3').halted.msg, /^UsageFault \(NOCP\): .*vadd\.f32 s0, s1, s2: rdzeń bez FPU/);
  assert.match(run('ee31 0b02', 'm4').halted.msg, /^UsageFault \(UNDEFINSTR\): /);
  assert.match(run('ee30 0a81', 'm0').halted.msg, /^HardFault: /);
  // UDF.W is an Armv6-M encoding too (DDI0419E A6.7.72): undefined, not "Thumb-2 only"
  const udf = run('f7f0 a000', 'm0').halted.msg;
  assert.match(udf, /^HardFault: nieobsługiwana lub niezdefiniowana instrukcja 0xf7f0a000/);
  assert.doesNotMatch(udf, /Thumb-2/);
  assert.match(run('ec30 0a00', 'm55').halted.msg, /vlldm r0: wymaga rozszerzenia Security/);
  // VCVTB.F16.F32 q6, q0 with bit 4 set, as GNU as 2.39-2.42 encodes it (seen in CI with Ubuntu's GCC 13.2):
  // UNDEFINED like in GNU objdump 2.44 and LLVM, and the message names the cause; the correct word runs
  assert.match(run('ee3f ce11', 'm55').halted.msg, /^UsageFault \(UNDEFINSTR\): .*0xee3fce11.*GNU as 2\.39–2\.42/);
  assert.equal(run('ee3f ce01', 'm55').halted.kind, 'bkpt');
  assert.doesNotMatch(run('ee31 0b02', 'm4').halted.msg, /GNU as/);
});

test('decoder: VMOV of 8/16-bit MVE lanes and TT execute as the Arm ARM says', () => {
  // VMOV (general-purpose register to vector lane) and back (DDI0553B.z C2.4): Q0 = S0..S3, 16-bit lane 1 is the
  // upper half of S0; VMOV.S16 sign-extends the lane, VMOV.U16 zero-extends it
  const set = (c) => {
    c.s[0] = 0x8001abcd;
    c.r[0] = 0x1234;
  };
  assert.equal(run('ee00 0b70', 'm55', set).s[0] >>> 0, 0x1234abcd);
  assert.equal(run('ee10 0b70', 'm55', set).r[0] >>> 0, 0xffff8001);
  assert.equal(run('ee90 0b70', 'm55', set).r[0] >>> 0, 0x8001);
  // VMOV.S8 r1, q0[5]: byte 1 of S1
  assert.equal(run('ee70 1b30', 'm55', (c) => (c.s[1] = 0x0000f000)).r[1] >>> 0, 0xfffffff0);
  // TT r0, r1 on Cortex-M33 without MPU regions and without the Security Extension: R (bit 18) and RW (bit 19) for
  // SRAM at 0x20000000, MRVALID and S clear (DDI0553B.z TT_RESP; Unicorn/QEMU, whose M33 has the Security
  // Extension, answers 0x004c0000: the same bits and S)
  const tt = run('e841 f000', 'm33');
  assert.equal(tt.halted.kind, 'bkpt');
  assert.equal(tt.r[0], 0x000c0000);
});

test('Machine.run executes with the instruction set of the selected core', () => {
  const elfOf = (ex, key) => CL.ELF.parseELF(zlib.gunzipSync(Buffer.from(CL.DEMO.examples[ex].builds[key], 'base64')));
  const run = (ex, key, core) => CL.Machine.run(elfOf(ex, key), { core: { id: core }, maxIns: 5e6 });
  assert.ok(run('dot', 'A|O2', 'm4').ok);
  // a Cortex-M4 build on Cortex-M0 / M3, a Cortex-M7 build (double precision) on M4, a Cortex-M55 build on M33
  assert.match(run('dot', 'A|O2', 'm0').halted.msg, /brak w ARMv6-M/);
  assert.match(run('dot', 'A|O2', 'm3').halted.msg, /rdzeń bez FPU/);
  assert.match(run('double', 'A|m7_O2', 'm4').halted.msg, /FPU tylko pojedynczej precyzji/);
  assert.match(run('dot', 'A|m55_O2', 'm33').halted.msg, /Armv8\.1-M, brak w tym rdzeniu/);
  assert.ok(run('dot', 'A|m55_O2', 'm55').ok);
});
