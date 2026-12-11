'use strict';
// Runs the board firmware (tests/calib/board) in the CortexLab emulator and prints its result block as JSON, so that
// tests/calib/board.py --simulate can decode and compare it exactly like a block read from a board.
//
// Generic firmware (calib_<core>.elf, block version 1): the emulator does not model ACTLR, so every measurement pass
// is a separate run with the model parameters that stand for the ACTLR bits of that pass (DISOOFP: fpOoo = 0,
// DISFOLD: itFold = 0; --pass overrides them); the values of pass k come from run k.
//
// NUCLEO-G474RE firmware (calib_nucleo_g474re.elf, block version 2, tests/calib/board/g474.c): the program reads
// DBGMCU_IDCODE and drives RCC, PWR, FLASH, GPIO and LPUART1. The emulator has no STM32 peripherals, so this file
// models the registers the program waits on (G4Periph below) and runs the program several times, each run with the
// model parameters of the conditions of some phases (G4_RUNS), then merges the phases into one block.
// Usage: node tests/calib/board_emu.js FILE.elf [--core=m4] [--pass=<k>:<param>=<value>[,...]]...
//        [--mbox=w0,w1,...,w15] [--maxins=N] [--devid=0x...] [--runs=0,3] [--set=<param>=<value>[,...]]
// --set: model parameters for every run (on top of those of the run), e.g. to try a value against a board report
const fs = require('fs');
const path = require('path');
const { CL } = require(path.join(__dirname, '..', 'js', 'load.js'));

const MBOX = 0x20000000;
const BLOCK = 0x20000040;
const HDR_WORDS = 44; // board.c: sizeof(cb_header_t) / 4
const CB_MAGIC = 0x42434c43;
const MB_MAGIC = 0x424d4c43;

const args = process.argv.slice(2);
const opt = (name) => args.filter((a) => a.startsWith(`--${name}=`)).map((a) => a.slice(name.length + 3));
const elfFile = args.find((a) => !a.startsWith('--'));
const core = opt('core')[0] || 'm4';
const maxIns0 = Number(opt('maxins')[0] || 1e6);
const mbox = (opt('mbox')[0] || '')
  .split(',')
  .filter((s) => s)
  .map((s) => Number(s) >>> 0);
const passParams = {};
for (const p of opt('pass')) {
  const m = /^(\d+):(.+)$/.exec(p);
  if (!m) throw new Error('Zły --pass: ' + p);
  passParams[m[1]] = {};
  for (const kv of m[2].split(',')) {
    const [k, v] = kv.split('=');
    passParams[m[1]][k] = Number(v);
  }
}

// mem.<name>=<value> sets a parameter of the memory model (on top of the run's own mem); true/false are booleans
const setParams = {};
const setMem = {};
for (const p of opt('set'))
  for (const kv of p.split(',')) {
    const [k, v] = kv.split('=');
    const val = v === 'true' ? true : v === 'false' ? false : /^[a-z]/i.test(v) ? v : Number(v);
    if (k.startsWith('mem.')) setMem[k.slice(4)] = val;
    else setParams[k] = val;
  }
const coreParams = (params) => {
  const c = Object.assign({ id: core }, params, setParams);
  if (Object.keys(setMem).length) c.mem = Object.assign({}, params.mem, setMem);
  return c;
};

const elf = CL.ELF.parseELF(fs.readFileSync(elfFile));
const isG474 = elf.symbols.some((s) => s.name === 'g4_vectors');
// DBGMCU_IDCODE seen by the program: REV_ID 0x2001 (revision Z), DEV_ID 0x469 (category 3: STM32G471/473/474/483/484)
// [RM0440 Rev 9, 47.6.1]. --devid=0 runs the G474 firmware as on another chip (generic measurement, block version 1).
const devid = opt('devid').length ? Number(opt('devid')[0]) >>> 0 : isG474 ? 0x20010469 : null;
// The profile index of Machine.run spans the address range of all function symbols: functions copied to CCM
// (0x1000_0000) or SRAM (0x2000_C000) would make it hundreds of MB. build.py demotes them (FUNC -> NOTYPE); this keeps
// a hand-built ELF working too.
elf.funcs = elf.funcs.filter((f) => f.addr >= 0x08000000 && f.addr < 0x10000000);

// ---- STM32G474 peripherals ------------------------------------------------------------------------------------
// Only what g474.c needs: registers keep what is written, reset values from RM0440 Rev 9 (section in brackets), ready
// flags follow the enable bits at once (HSIRDY = HSION, PLLRDY = PLLON, SWS = SW), LPUART1 is always ready (TXE, TC,
// TEACK) and TDR collects the text. Peripherals the program does not use read 0 like in the plain emulator.
const G4_RESET = [
  [0x40022000, 0x00040601], // FLASH_ACR [3.7.1]: LATENCY 1, ICEN, DCEN, DBG_SWEN
  [0x40022020, 0xffeff8aa], // FLASH_OPTR: ST production value [3.4.1] (DBANK = 1)
  [0x40021000, 0x00000500], // RCC_CR [7.4.1]: HSION, HSIRDY
  [0x40021008, 0x00000005], // RCC_CFGR [7.4.3]: SW = SWS = HSI16
  [0x4002100c, 0x00001000], // RCC_PLLCFGR [7.4.4]
  [0x40007000, 0x00000200], // PWR_CR1 [6.4.1]: VOS = 01 (range 1)
  [0x40007080, 0x00000100], // PWR_CR5 [6.4.22]: R1MODE = 1 (range 1 normal)
  [0x48000000, 0xabffffff], // GPIOA_MODER [9.4.1]
  [0x48000800, 0xffffffff], // GPIOC_MODER
  [0x4800000c, 0x64000000], // GPIOA_PUPDR [9.4.4]
];
const RCC_CR = 0x40021000,
  RCC_CFGR = 0x40021008,
  GPIOA_ODR = 0x48000014,
  GPIOA_BSRR = 0x48000018,
  GPIOC_IDR = 0x48000810,
  LPUART1 = 0x40008000,
  STATE = BLOCK + 12;
class G4Periph {
  constructor() {
    this.regs = new Map(G4_RESET);
    this.text = [];
    this.stop = null;
    this.chars = 0; // characters sent since the last LED write
  }
  word(a) {
    const v = this.regs.get(a) || 0;
    switch (a) {
      case RCC_CR: // HSIRDY (10) = HSION (8), PLLRDY (25) = PLLON (24)
        return ((v & ~((1 << 10) | (1 << 25))) | ((v & (1 << 8)) << 2) | ((v & (1 << 24)) << 1)) >>> 0;
      case RCC_CFGR: // SWS (3:2) = SW (1:0)
        return ((v & ~0xc) | ((v & 3) << 2)) >>> 0;
      case LPUART1 + 0x1c: // LPUART1_ISR [41.7.7]: TXE (7), TC (6); TEACK (21) once TE and UE are set
        return 0xc0 | (((this.regs.get(LPUART1) || 0) & 9) === 9 ? 1 << 21 : 0);
      default:
        return v >>> 0;
    }
  }
  read(a, size, mem) {
    if (a === 0xe0042000) return devid;
    const k = (a & ~3) >>> 0;
    // g4_finish polls B1 (PC13) after the final printout: the run is complete
    if (k === GPIOC_IDR && mem.r32(STATE) === 3) this.halt('done');
    const w = this.word(k) >>> ((a & 3) * 8);
    return size === 4 ? w >>> 0 : w & (size === 2 ? 0xffff : 0xff);
  }
  write(a, v, size, mem) {
    const k = (a & ~3) >>> 0,
      sh = (a & 3) * 8,
      m = size === 4 ? 0xffffffff : ((size === 2 ? 0xffff : 0xff) << sh) >>> 0;
    if (k === LPUART1 + 0x28) {
      this.text.push(v & 0xff); // LPUART1_TDR
      this.chars++;
      return;
    }
    if (k === GPIOA_BSRR) {
      // BSRR [9.4.7]: bits 15:0 set, bits 31:16 reset ODR. The error loop of g4_error_hook only blinks: two LED writes
      // in a row without a character in between mean that the error report has been sent.
      const odr = this.regs.get(GPIOA_ODR) || 0;
      this.regs.set(GPIOA_ODR, ((odr | (v & 0xffff)) & ~(v >>> 16)) >>> 0);
      if (mem.r32(STATE) === 4 && this.chars === 0) this.halt('error');
      this.chars = 0;
      return;
    }
    const old = this.regs.get(k) || 0;
    this.regs.set(k, ((old & ~m) | ((v << sh) & m)) >>> 0);
  }
  halt(why) {
    this.stop = why;
    throw new CL.Thumb.MemFault('koniec programu (' + why + ')');
  }
}

// the memory of the last run (Machine.run builds it internally); the mailbox is written after the ELF is loaded,
// like board.py does with STM32_Programmer_CLI -w32 before the reset
const Orig = CL.Thumb.Memory;
let lastMem = null;
let runMbox = mbox;
CL.Thumb.Memory = class extends Orig {
  constructor() {
    super();
    lastMem = this;
    this.g4 = devid !== null ? new G4Periph() : null;
  }
  load(addr, bytes) {
    // SRAM2 of the G474 (0x2001_4000, 16 KB): the ELF has nothing there, X cases s2_s_ld and s_s2_st use 0x2001_7F00
    if (this.g4)
      for (let a = 0x20014000; a < 0x20018000; a += 0x1000)
        if (!this.find(a)) this.add(a, 0x20018000 - a, 'ram', false);
    super.load(addr, bytes);
    runMbox.forEach((w, i) => this.find(MBOX + 4 * i) && this.w32(MBOX + 4 * i, w));
  }
  bad(a, w, size) {
    a >>>= 0;
    // DBGMCU_IDCODE and DBGMCU_CR (g4_sleep_seq clears DBG_SLEEP for a while and writes the old value back)
    if (this.g4 && ((a & ~4) >>> 0 === 0xe0042000 || (a >= 0x40000000 && a < 0x60000000))) {
      if (!w) return this.g4.read(a, size, this) >>> 0;
      this.g4.write(a, w.v >>> 0, size, this);
      return 0;
    }
    return super.bad(a, w, size);
  }
};

const words = (mem, addr, n) => Array.from({ length: n }, (_, i) => mem.r32(addr + 4 * i) >>> 0);

// ---- generic firmware (block version 1) -------------------------------------------------------------------------
// The program never stops (it spins after the measurement), so it runs up to an instruction limit: start small and
// retry with a larger one until the block says "done" or "error".
function runOnce(params) {
  let res, mem;
  for (let maxIns = maxIns0; ; maxIns *= 4) {
    res = CL.Machine.run(elf, { maxIns, core: coreParams(params) });
    mem = lastMem;
    const st = mem.find(BLOCK) ? mem.r32(STATE) : 0;
    if (st === 3 || st === 4 || maxIns >= 64 * maxIns0) break;
  }
  const hdr = words(mem, BLOCK, HDR_WORDS);
  const [magic, , headerSize, state] = hdr;
  let total = HDR_WORDS;
  if (magic === CB_MAGIC && headerSize === HDR_WORDS * 4) total += hdr[11] * hdr[12] * hdr[10]; // npasses*nreps*ncases
  const block = words(mem, BLOCK, total);
  let names = [];
  const namesAddr = hdr[14],
    namesSize = hdr[15];
  if (namesAddr && namesSize) names = words(mem, namesAddr, Math.ceil(namesSize / 4));
  return { halted: res.halted, cycles: res.cycles, ins: res.ins, state, block, names, namesAddr };
}

// ACTLR bits of a pass (board.c cb_pass_req) -> model parameters (the same mapping as ACTLR_PASSES in board.py)
const ACTLR_PARAMS = { [1 << 9]: { fpOoo: 0 }, [1 << 2]: { itFold: 0 } };
function paramsOf(p, req) {
  if (passParams[p]) return passParams[p];
  const out = {};
  for (const [b, params] of Object.entries(ACTLR_PARAMS)) if (req & Number(b)) Object.assign(out, params);
  return out;
}

function runGeneric() {
  const base = runOnce(paramsOf(0, 0));
  const npasses = base.block[12] || 1,
    nreps = base.block[11] || 0,
    ncases = base.block[10] || 0;
  const passes = [{ params: paramsOf(0, 0), halted: base.halted }];
  for (let p = 1; p < npasses; p++) {
    const params = paramsOf(p, base.block[26 + p]); // pass_req[p]
    const r = runOnce(params);
    passes.push({ params, halted: r.halted });
    const off = HDR_WORDS + p * nreps * ncases;
    for (let i = 0; i < nreps * ncases; i++) base.block[off + i] = r.block[off + i];
  }
  return {
    core,
    elf: elfFile,
    blockAddr: BLOCK,
    block: base.block, // 32-bit words (little endian in memory)
    namesAddr: base.namesAddr,
    names: base.names,
    passes,
    cycles: base.cycles,
    ins: base.ins,
  };
}

// ---- NUCLEO-G474RE firmware (block version 2) -------------------------------------------------------------------
// g474.c: header (44 words), extension g4_ext_t (32 words), 14 phase descriptors g4_phase_t (16 words each), data.
// Descriptor words: 1 kind, 2 status (1 = OK), 5 code, 6 npasses, 7 nreps, 8 nitems, 9 offset, 10 words. Phase I (kind
// 5) keeps its data outside the block: `words` words at address `code` (instruction results, g474_func.S).
const G4 = {
  EXT: HDR_WORDS,
  PH: HDR_WORDS + 32,
  PH_WORDS: 16,
  PHASES: ['A', 'B', 'G', 'H16', 'X16', 'C', 'D', 'E', 'F', 'H170', 'XC', 'XD', 'G170', 'I'],
  K_FUNC: 5,
  MB_F_ONEPASS: 1 << 2,
  MB_F_PHASES: 1 << 4,
  MB_F_NOUART: 1 << 5,
  FAMILY_G4: 9, // board.py FAMILY_CODES["G4"]
};
const phaseBits = (ids) => ids.reduce((m, id) => m | (1 << G4.PHASES.indexOf(id)), 0);
// Runs: model parameters, phases measured, what the merged block takes from the run (a phase, or "A:<k>": the values
// of the normal pass of A go to the slot of pass k). A, B, E, G, H16, X16, I: model "ideal" (A, B, X16: 16 MHz,
// 0 WS; E: code in CCM, where the model has no wait states; I: results only); the ACTLR passes of A: single-pass runs
// (MB_F_ONEPASS) with the parameters that stand for the bit (as for the generic firmware); C, H170, XC, G170: flash
// with 4 WS and ART; D, XD: 4 WS, no ART; F: code in SRAM1, fetched over the System bus (sFetch). The memory
// parameters of the flash runs are those of the STM32G4 preset (G4_MEM, timing.js MEM_G4).
const G4_MEM = CL.Timing.MEM_G4;
const G4_RUNS = [
  {
    // memory without wait states, with the bus matrix of the G4 (swPen: X16 groups i, m)
    label: 'model idealny',
    params: { mem: { swPen: G4_MEM.swPen } },
    phases: ['A', 'B', 'G', 'H16', 'X16', 'E', 'I'],
    take: ['A:0', 'B', 'G', 'H16', 'X16', 'E', 'I'],
  },
  { label: 'ACTLR.DISOOFP', params: { fpOoo: 0 }, phases: ['A'], onePass: true, take: ['A:1'] },
  { label: 'ACTLR.DISFOLD', params: { itFold: 0 }, phases: ['A'], onePass: true, take: ['A:2'] },
  {
    label: 'flash ws=4, ART',
    params: { mem: Object.assign({}, G4_MEM, { ws: 4, art: true }) },
    phases: ['C', 'H170', 'XC', 'G170'],
  },
  {
    label: 'flash ws=4, bez ART',
    params: { mem: Object.assign({}, G4_MEM, { ws: 4, art: false }) },
    phases: ['D', 'XD'],
  },
  {
    label: 'kod w SRAM1 (magistrala S)',
    params: { mem: Object.assign({}, G4_MEM, { ws: 4, art: true }) },
    phases: ['F'],
  },
];

function g4Mailbox(mask, flags) {
  const w = new Array(16).fill(0);
  w[0] = MB_MAGIC;
  w[1] = 1;
  w[2] = mbox.length === 16 && mbox[0] === MB_MAGIC ? mbox[2] : G4.FAMILY_G4;
  w[3] = flags | G4.MB_F_PHASES;
  w[4] = 0x40022000;
  w[12] = mask >>> 0;
  w[15] = ~w.slice(0, 15).reduce((s, x) => (s + x) >>> 0, 0) >>> 0;
  return w;
}

function runG474Once(params, mbx, maxIns) {
  runMbox = mbx;
  const t0 = Date.now();
  const res = CL.Machine.run(elf, { maxIns, core: coreParams(params) });
  const mem = lastMem;
  const v2 = mem.r32(BLOCK) === CB_MAGIC && mem.r32(BLOCK + 4) === 2;
  const n = v2 ? mem.r32(BLOCK + 4 * (G4.EXT + 4)) : HDR_WORDS; // ext.block_words
  return {
    mem,
    state: mem.r32(STATE),
    stop: mem.g4.stop,
    halted: res.halted,
    cycles: res.cycles,
    ins: res.ins,
    seconds: (Date.now() - t0) / 1000,
    block: words(mem, BLOCK, n),
    uart: Buffer.from(mem.g4.text).toString('latin1'),
  };
}

function runG474() {
  // the host may restrict the phases (MB_F_PHASES) or ask for the normal pass only (MB_F_ONEPASS)
  const userOk = mbox.length === 16 && mbox[0] === MB_MAGIC;
  const userFlags = userOk ? mbox[3] : 0;
  const userMask = userFlags & G4.MB_F_PHASES ? mbox[12] : (1 << G4.PHASES.length) - 1;
  const onePass = !!(userFlags & G4.MB_F_ONEPASS);
  const only = opt('runs').length ? opt('runs')[0].split(',').map(Number) : null;
  const maxIns = Number(opt('maxins')[0] || 2e9);
  const runs = [];
  let merged = null,
    base = null,
    funcData = null;
  G4_RUNS.forEach((spec, k) => {
    if ((only && !only.includes(k)) || (spec.onePass && onePass)) return;
    const mask = phaseBits(spec.phases) & userMask;
    if (!mask && base) return;
    const flags = (spec.onePass || onePass ? G4.MB_F_ONEPASS : 0) | (base ? G4.MB_F_NOUART : 0);
    const r = runG474Once(spec.params, g4Mailbox(mask, flags), maxIns);
    runs.push({
      index: k,
      label: spec.label,
      params: spec.params,
      phases: spec.phases.filter((id) => mask & phaseBits([id])),
      state: r.state,
      stop: r.stop,
      halted: r.halted,
      cycles: r.cycles,
      ins: r.ins,
      seconds: r.seconds,
    });
    // run 0 measures every pass of A with its own parameters (no ACTLR in the emulator); the ACTLR runs overwrite them
    if (!base) {
      base = r;
      merged = r.block.slice();
    }
    if (r.block.length !== merged.length) return;
    for (const t of spec.take || spec.phases) {
      const [id, pass] = t.split(':');
      const p = G4.PHASES.indexOf(id),
        d = G4.PH + p * G4.PH_WORDS;
      if (!(mask & (1 << p)) || r.block[d + 2] !== 1) continue; // not measured in this run
      const off = r.block[d + 9],
        per = r.block[d + 7] * r.block[d + 8];
      if (pass === undefined) {
        for (let i = 0; i < G4.PH_WORDS; i++) merged[d + i] = r.block[d + i];
        if (r.block[d + 1] === G4.K_FUNC) {
          // data outside the block: take it from this run's memory
          const at = r.block[d + 5] >>> 0,
            n = r.block[d + 10];
          if (at && n && r.mem.find(at)) funcData = { addr: at, words: words(r.mem, at, n) };
          continue;
        }
        for (let i = 0; i < r.block[d + 10]; i++) merged[off + i] = r.block[off + i];
      } else {
        const k2 = Number(pass);
        for (let i = 0; i < per; i++) merged[off + k2 * per + i] = r.block[off + i];
        merged[d + 6] = Math.max(merged[d + 6], k2 + 1); // npasses
        merged[12] = Math.max(merged[12], k2 + 1); // header npasses
      }
    }
  });
  if (!base) throw new Error('Żaden przebieg emulatora nie został wykonany (--runs, maska faz).');
  const mem = base.mem;
  const regions = {};
  const region = (addr, size) => {
    if (addr && size && mem.find(addr)) regions[addr >>> 0] = words(mem, addr, Math.ceil(size / 4));
  };
  const ext = (i) => merged[G4.EXT + i] || 0;
  region(merged[14], merged[15]); // calib_name_blob
  region(ext(20), ext(21)); // g4_kern_names
  region(ext(22), ext(23)); // g4_irq_names
  region(ext(30), ext(31)); // calib_name_blob_x (phases X16, XC, XD)
  return {
    core,
    board: 'nucleo-g474re',
    elf: elfFile,
    blockAddr: BLOCK,
    block: merged,
    namesAddr: merged[14],
    names: regions[merged[14]] || [],
    regions,
    func: funcData,
    uart: base.uart,
    runs,
    passes: runs.filter((r) => r.phases.includes('A')).map((r) => ({ params: r.params, halted: r.halted })),
    cycles: runs.reduce((s, r) => s + r.cycles, 0),
    ins: runs.reduce((s, r) => s + r.ins, 0),
  };
}

const out = isG474 && (devid & 0xfff) === 0x469 ? runG474() : runGeneric();
process.stdout.write(JSON.stringify(out) + '\n');
