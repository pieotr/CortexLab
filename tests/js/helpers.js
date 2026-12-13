'use strict';
// Shared helpers for the Node test suite (node --test tests/js).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { CL, load, UI_JS } = require('./load.js');

const TRIPLES = {
  v6m: ['-triple=thumbv6m-none-eabi'],
  v7m: ['-triple=thumbv7m-none-eabi'],
  v7em: ['-triple=thumbv7em-none-eabihf', '-mattr=+fp-armv8d16,+dsp'],
  v8m: ['-triple=thumbv8m.main-none-eabihf', '-mattr=+fp-armv8d16sp,+dsp'],
  v81m: ['-triple=thumbv8.1m.main-none-eabihf', '-mattr=+mve.fp,+fp64,+lob,+dsp'],
};
const CORE_TRIPLE = { m0: 'v6m', m0p: 'v6m', m3: 'v7m', m4: 'v7em', m33: 'v8m', m7: 'v7em', m55: 'v81m' };

function have(cmd) {
  return spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0;
}
const HAVE_LLVM_MC = have('llvm-mc') && have('llvm-objcopy');

const tmpDirs = [];
/** A new temporary directory, removed when the test process ends. */
function tmpDir(prefix) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  if (!tmpDirs.length) {
    const clean = () => {
      for (const x of tmpDirs.splice(0)) fs.rmSync(x, { recursive: true, force: true });
    };
    process.on('exit', clean); // node --test: one process per file
    globalThis.addEventListener?.('unload', clean); // deno test: one process for all files, no 'exit' event
  }
  tmpDirs.push(d);
  return d;
}

let tmp = null;
/** Assemble Thumb code with llvm-mc; returns the decoded instruction list. */
function assemble(asm, triple) {
  tmp = tmp || tmpDir('cl-test-');
  const src = path.join(tmp, 'a.s');
  const obj = path.join(tmp, 'a.o');
  const bin = path.join(tmp, 'a.bin');
  fs.writeFileSync(src, '.syntax unified\n.thumb\n' + asm + '\n');
  execFileSync('llvm-mc', [...TRIPLES[triple], '-filetype=obj', '-o', obj, src], { stdio: 'pipe' });
  execFileSync('llvm-objcopy', ['-O', 'binary', '--only-section=.text', obj, bin]);
  const bytes = fs.readFileSync(bin);
  const mem = new CL.Thumb.Memory();
  mem.add(0x08000000, 0x1000, 'flash', true);
  mem.load(0x08000000, bytes);
  return CL.Thumb.disasm(mem, 0x08000000, 0x08000000 + bytes.length, null);
}

/** Cycles of straight-line code (branches not taken unless `taken` is set). */
function straight(asm, coreId, opts = {}) {
  const list = assemble(asm, opts.triple || CORE_TRIPLE[coreId]);
  const t = new CL.Timing.Timer(CL.Timing.CORES[coreId]);
  const ctx = { inIT: false, taken: !!opts.taken, ea: 0x20000000, divA: opts.divA ?? 100, divB: opts.divB ?? 7 };
  for (const ins of list) t.account(ins, true, ctx);
  return t.now();
}

/** Steady-state cost of one copy of `asm` (difference between n and n-1 back-to-back copies). */
function steady(asm, coreId, opts = {}) {
  const n = opts.copies || 8;
  const many = Array(n).fill(asm).join('\n');
  const fewer = Array(n - 1)
    .fill(asm)
    .join('\n');
  return straight(many, coreId, opts) - straight(fewer, coreId, opts);
}

/** Cycles per iteration of a loop whose last instruction is the backward branch. */
function loop(asm, coreId) {
  return CL.Timing.staticLoop(assemble(asm, CORE_TRIPLE[coreId]), CL.Timing.CORES[coreId], 4).perIter;
}

module.exports = { CL, load, UI_JS, HAVE_LLVM_MC, tmpDir, assemble, straight, steady, loop };
