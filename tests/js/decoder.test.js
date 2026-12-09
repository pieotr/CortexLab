'use strict';
// The Thumb decoder must agree with llvm-objdump on every instruction of every demo build.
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

function normalise(text) {
  return text
    .toLowerCase()
    .replace(/\.[wn]\b/g, '')
    .replace(/<.*?>/g, '')
    .replace(/#0x([0-9a-f]+)/g, (_, h) => '#' + parseInt(h, 16))
    .replace(/0x([0-9a-f]+)/g, (_, h) => String(parseInt(h, 16)))
    .replace(/[{}[\]!,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const ALIAS = { ldmia: 'ldm', stmia: 'stm', ldmfd: 'ldm', stmea: 'stm' };
function mnemonic(text) {
  const mn = normalise(text).split(' ')[0].replace(/hs\b/, 'cs').replace(/lo\b/, 'cc');
  return ALIAS[mn] || mn;
}

function objdump(file, m55) {
  const out = execFileSync('llvm-objdump', [
    '-d',
    '--no-show-raw-insn',
    m55 ? '--triple=thumbv8.1m.main-none-eabihf' : '--triple=thumbv8m.main-none-eabihf',
    m55 ? '--mattr=+mve.fp,+fp64,+lob,+dsp' : '--mattr=+fp-armv8d16,+dsp',
    file,
  ]).toString();
  const map = new Map();
  for (const line of out.split('\n')) {
    const m = line.match(/^\s*([0-9a-f]+):\s+(\S+)\s*(.*)$/);
    if (m) map.set(parseInt(m[1], 16), `${m[2]} ${m[3].replace(/@.*$/, '').trim()}`.trim());
  }
  return map;
}

test('decoder matches llvm-objdump on all demo builds', { skip: !HAVE_OBJDUMP && 'llvm-objdump not available' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-dis-'));
  let total = 0;
  const mismatches = [];
  for (const [example, data] of Object.entries(CL.DEMO.examples)) {
    for (const [key, b64] of Object.entries(data.builds)) {
      const bytes = zlib.gunzipSync(Buffer.from(b64, 'base64'));
      const file = path.join(dir, 'a.elf');
      fs.writeFileSync(file, bytes);
      const ref = objdump(file, /(^|\|)m55_/.test(key));
      const elf = CL.ELF.parseELF(bytes);
      const { mem } = CL.Machine.buildMemory(elf);
      CL.Machine.loadSegments(elf, mem, false);
      for (const fn of elf.funcs) {
        for (const [s, e] of CL.ELF.codeRanges(elf, fn.addr, fn.addr + fn.size)) {
          for (const ins of CL.Thumb.disasm(mem, s, e, null)) {
            total++;
            const mine = mnemonic(CL.Thumb.insText(ins));
            const theirs = mnemonic(ref.get(ins.addr) || '?');
            const same = mine === theirs || mine.replace(/s$/, '') === theirs.replace(/s$/, '');
            if (ins.cls === 'undef' || !same)
              mismatches.push(
                `${example} ${key} ${fn.name}+${ins.addr.toString(16)}: ${CL.Thumb.insText(ins)} | ${ref.get(ins.addr)}`,
              );
          }
        }
      }
    }
  }
  fs.rmSync(dir, { recursive: true, force: true });
  assert.ok(total > 10000, `decoded ${total} instructions`);
  assert.deepEqual(mismatches.slice(0, 20), []);
});
