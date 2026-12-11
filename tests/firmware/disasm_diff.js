'use strict';
// Compares the emulator's disassembly (CL.Thumb.disasm + insText) with arm-none-eabi-objdump (GNU) or llvm-objdump,
// instruction by instruction, on real ELF files: mnemonic, condition and operands. Pure notation differences
// (`.n`, `#0` offsets, register lists as ranges, hex/decimal immediates, sl/fp/ip register names, comments) are
// normalised away; whatever is left is printed grouped by mnemonic pair.
//
// Usage: node tests/firmware/disasm_diff.js [--llvm] [--examples N] [--width] <ELF files or directories>…
//   (directories are searched for *.elf; the core is taken from a path component such as m4_O2 or m55_Os)
//   --llvm      compare with llvm-objdump instead of arm-none-eabi-objdump
//   --width     report missing/extra .w suffixes too (otherwise .w is ignored)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { CL } = require(path.join(__dirname, '..', 'js', 'load.js'));

const args = process.argv.slice(2);
const opt = { llvm: false, examples: 3, width: false };
const inputs = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--llvm') opt.llvm = true;
  else if (args[i] === '--width') opt.width = true;
  else if (args[i] === '--examples') opt.examples = Number(args[++i]);
  else inputs.push(args[i]);
}

function findElfs(p, out) {
  const st = fs.statSync(p);
  if (st.isDirectory()) for (const e of fs.readdirSync(p).sort()) findElfs(path.join(p, e), out);
  else if (/\.elf$/.test(p)) out.push(p);
  return out;
}
const CORE_RE = /(?:^|[/_|])(m0p|m0|m33|m3|m4|m55|m7)_/;
function coreOf(file) {
  const m = file.match(CORE_RE);
  return m ? m[1] : 'm4';
}

const REGALIAS = { sb: 'r9', sl: 'r10', fp: 'r11', ip: 'r12', r13: 'sp', r14: 'lr', r15: 'pc' };
/** Expands {r4-r7, lr} / {s16-s19} / {d8-d9} into single registers. */
function expandList(s) {
  return s.replace(/\{([^}]*)\}/g, (_, body) => {
    const regs = [];
    for (let part of body.split(',')) {
      part = part.trim();
      const m = part.match(/^([rsdq])(\d+)-\1?(\d+)$/);
      if (m) for (let k = +m[2]; k <= +m[3]; k++) regs.push(m[1] + k);
      else if (part) regs.push(part);
    }
    return '{' + regs.join(',') + '}';
  });
}
function norm(text, gnu) {
  let s = text.toLowerCase();
  s = s.replace(/<[^>]*>/g, ''); // symbol annotations
  s = s.replace(/\s[@;].*$/, ''); // comments
  s = s.replace(/\t/g, ' ').trim();
  const sp = s.indexOf(' ');
  let mn = sp < 0 ? s : s.slice(0, sp),
    ops = sp < 0 ? '' : s.slice(sp + 1);
  mn = mn.replace(/\.n$/, '');
  // UAL aliases: PUSH/POP for STMDB/LDMIA SP!, LDM/STM without IA
  const mw = mn.replace(/\.w$/, '');
  if ((mw === 'stmdb' || mw === 'stmfd') && /^sp!,/.test(ops)) [mn, ops] = ['push' + mn.slice(mw.length), ops.slice(4)];
  else if ((mw === 'ldmia' || mw === 'ldm' || mw === 'ldmfd') && /^sp!,/.test(ops))
    [mn, ops] = ['pop' + mn.slice(mw.length), ops.slice(4)];
  mn = mn.replace(/^(ldm|stm)ia\b/, '$1');
  // llvm-objdump names the carry conditions hs/lo (cs/cc here and in GNU objdump)
  if (!gnu && !/^v/.test(mn)) mn = mn.replace(/hs(?=(\.w)?$)/, 'cs').replace(/lo(?=(\.w)?$)/, 'cc');
  const w = /\.w$/.test(mn) || /\.w\./.test(mn);
  if (!opt.width) mn = mn.replace(/\.w$/, '').replace(/\.w\./, '.');
  ops = ops.replace(/\s+/g, '');
  ops = ops.replace(/\b(sb|sl|fp|ip|r13|r14|r15)\b/g, (r) => REGALIAS[r]);
  ops = expandList(ops);
  // immediates and addresses as decimal numbers
  ops = ops.replace(/#(-?)0x([0-9a-f]+)/g, (_, sg, h) => '#' + sg + BigInt('0x' + h).toString());
  ops = ops.replace(/(^|[,[])0x([0-9a-f]+)/g, (_, p, h) => p + BigInt('0x' + h).toString());
  if (gnu)
    // GNU prints branch targets as bare hex
    ops = ops.replace(/(^|,)([0-9a-f]{5,8})(?=,|$)/g, (_, p, h) => p + BigInt('0x' + h).toString());
  ops = ops.replace(/,#0\]/g, ']').replace(/,#-0\]/g, ',#-0]');
  if (mn === 'bkpt') ops = ops.replace(/^#/, '');
  return { mn, ops, w };
}

// llvm-objdump decodes FP, DSP and MVE only with the core's target features
const LLVM_TARGET = {
  m0: ['--triple=thumbv6m-none-eabi'],
  m0p: ['--triple=thumbv6m-none-eabi'],
  m3: ['--triple=thumbv7m-none-eabi'],
  m4: ['--triple=thumbv7em-none-eabihf', '--mattr=+vfp4d16sp,+dsp'],
  m7: ['--triple=thumbv7em-none-eabihf', '--mattr=+fp-armv8d16,+dsp'],
  m33: ['--triple=thumbv8m.main-none-eabihf', '--mattr=+fp-armv8d16sp,+dsp'],
  m55: ['--triple=thumbv8.1m.main-none-eabihf', '--mattr=+mve.fp,+fp64,+lob,+dsp'],
};
function reference(file, core) {
  const out = opt.llvm
    ? execFileSync('llvm-objdump', ['-d', '--no-show-raw-insn', ...LLVM_TARGET[core], file], {
        maxBuffer: 1 << 28,
      }).toString()
    : execFileSync('arm-none-eabi-objdump', ['-d', '--no-show-raw-insn', file], { maxBuffer: 1 << 28 }).toString();
  const map = new Map();
  for (const line of out.split('\n')) {
    const m = line.match(/^\s*([0-9a-f]+):\s+(.*)$/);
    if (m) map.set(parseInt(m[1], 16), m[2]);
  }
  return map;
}

const groups = new Map();
let total = 0,
  diffs = 0,
  files = 0;
const seen = new Set();
for (const input of inputs)
  for (const file of findElfs(input, [])) {
    files++;
    const core = coreOf(file);
    const ref = reference(file, core);
    const bytes = fs.readFileSync(file);
    const elf = CL.ELF.parseELF(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length));
    const { mem } = CL.Machine.buildMemory(elf);
    CL.Machine.loadSegments(elf, mem, false);
    const isa = CL.Thumb.isaOf(CL.Timing.CORES[core]);
    for (const fn of elf.funcs)
      for (const [s, e] of CL.ELF.codeRanges(elf, fn.addr & ~1, (fn.addr & ~1) + fn.size))
        for (const ins of CL.Thumb.disasm(mem, s, e, null, isa)) {
          const theirs = ref.get(ins.addr);
          if (theirs === undefined) continue;
          total++;
          const mine = CL.Thumb.insText(ins);
          const a = norm(mine, false),
            b = norm(theirs, !opt.llvm);
          if (a.mn === b.mn && a.ops === b.ops && (!opt.width || a.w === b.w)) continue;
          // the same instruction text in many builds is reported once
          const key = mine + ' | ' + theirs.replace(/\s[@;].*$/, '').replace(/<[^>]*>/g, '');
          diffs++;
          const g = a.mn + ' ~ ' + b.mn;
          if (!groups.has(g)) groups.set(g, { n: 0, ex: [] });
          const gr = groups.get(g);
          gr.n++;
          if (!seen.has(key) && gr.ex.length < opt.examples) {
            seen.add(key);
            gr.ex.push(
              `${path.relative(process.cwd(), file)} ${core} @${ins.addr.toString(16)}: ${mine}  |  ${theirs}`,
            );
          }
        }
  }
const list = [...groups.entries()].sort((x, y) => y[1].n - x[1].n);
for (const [g, gr] of list) {
  console.log(`${String(gr.n).padStart(7)}  ${g}`);
  for (const e of gr.ex) console.log('           ' + e);
}
console.log(`${files} plików, ${total} instrukcji, różnic: ${diffs} w ${list.length} grupach`);
