'use strict';
// Runs the board firmware (tests/calib/board, calib_<core>.elf) in the CortexLab emulator and prints its result
// block as JSON, so that tests/calib/board.py --simulate can decode and compare it exactly like a block read from a
// board. The emulator does not model ACTLR, so every measurement pass is a separate run with the model parameters
// that stand for the ACTLR bits of that pass (DISOOFP: fpOoo = 0, DISFOLD: itFold = 0; --pass overrides them);
// the values of pass k come from run k.
// Usage: node tests/calib/board_emu.js calib_m4.elf --core=m4 [--pass=<k>:<param>=<value>[,...]]...
//        [--mbox=w0,w1,...,w15] [--maxins=N]
const fs = require('fs');
const path = require('path');
const { CL } = require(path.join(__dirname, '..', 'js', 'load.js'));

const MBOX = 0x20000000;
const BLOCK = 0x20000040;
const HDR_WORDS = 44; // board.c: sizeof(cb_header_t) / 4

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

// the memory of the last run (Machine.run builds it internally); the mailbox is written after the ELF is loaded,
// like board.py does with STM32_Programmer_CLI -w32 before the reset
const Orig = CL.Thumb.Memory;
let lastMem = null;
CL.Thumb.Memory = class extends Orig {
  constructor() {
    super();
    lastMem = this;
  }
  load(addr, bytes) {
    super.load(addr, bytes);
    mbox.forEach((w, i) => this.find(MBOX + 4 * i) && this.w32(MBOX + 4 * i, w));
  }
};

const elf = CL.ELF.parseELF(fs.readFileSync(elfFile));
// The program never stops (it spins after the measurement), so it runs up to an instruction limit: start small and
// retry with a larger one until the block says "done" or "error".
function runOnce(params) {
  let res, mem;
  for (let maxIns = maxIns0; ; maxIns *= 4) {
    res = CL.Machine.run(elf, { maxIns, core: Object.assign({ id: core }, params) });
    mem = lastMem;
    const st = mem.find(BLOCK) ? mem.r32(BLOCK + 12) : 0;
    if (st === 3 || st === 4 || maxIns >= 64 * maxIns0) break;
  }
  const words = (addr, n) => Array.from({ length: n }, (_, i) => mem.r32(addr + 4 * i) >>> 0);
  const hdr = words(BLOCK, HDR_WORDS);
  const [magic, , headerSize, state] = hdr;
  let total = HDR_WORDS;
  if (magic === 0x42434c43 && headerSize === HDR_WORDS * 4) total += hdr[11] * hdr[12] * hdr[10]; // npasses*nreps*ncases
  const block = words(BLOCK, total);
  let names = [];
  const namesAddr = hdr[14],
    namesSize = hdr[15];
  if (namesAddr && namesSize) names = words(namesAddr, Math.ceil(namesSize / 4));
  return { halted: res.halted, cycles: res.cycles, ins: res.ins, state, block, names, namesAddr };
}

// ACTLR bits of a pass (board.c cb_pass_req) -> model parameters (the same mapping as ACTLR_PARAMS in board.py)
const ACTLR_PARAMS = { [1 << 9]: { fpOoo: 0 }, [1 << 2]: { itFold: 0 } };
function paramsOf(p, req) {
  if (passParams[p]) return passParams[p];
  const out = {};
  for (const [bit, params] of Object.entries(ACTLR_PARAMS)) if (req & Number(bit)) Object.assign(out, params);
  return out;
}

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
process.stdout.write(
  JSON.stringify({
    core,
    elf: elfFile,
    blockAddr: BLOCK,
    block: base.block, // 32-bit words (little endian in memory)
    namesAddr: base.namesAddr,
    names: base.names,
    passes,
    cycles: base.cycles,
    ins: base.ins,
  }) + '\n',
);
