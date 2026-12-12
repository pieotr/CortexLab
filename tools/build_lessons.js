'use strict';
// Assembles the code fragments of the lessons with llvm-mc into ui/js/app/lessons_data.js.
//
// Each lesson section is assembled for the instruction set of its core. Common lessons are
// assembled for ARMv7E-M and additionally for ARMv6-M: fragments that use Thumb-2-only
// instructions get no ARMv6-M encoding and are shown as unavailable on Cortex-M0/M0+.
//
// Usage: node tools/build_lessons.js   (needs llvm-mc and llvm-objcopy on PATH)
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const UI_JS = path.join(__dirname, '..', 'ui', 'js');
global.window = undefined;
for (const file of ['app/util.js', 'app/lessons.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(UI_JS, file), 'utf8'), { filename: file });
}

const V7EM_FP4 = ['-triple=thumbv7em-none-eabihf', '-mattr=+vfp4d16sp,+dsp'];
const V6M = ['-triple=thumbv6m-none-eabi'];
const TRIPLE = {
  wspolne: V7EM_FP4,
  m0: V6M,
  m3: ['-triple=thumbv7m-none-eabi'],
  m4: V7EM_FP4,
  m7: ['-triple=thumbv7em-none-eabihf', '-mattr=+fp-armv8d16,+dsp'],
  m33: ['-triple=thumbv8m.main-none-eabihf', '-mattr=+fp-armv8d16sp,+dsp'],
  m55: ['-triple=thumbv8.1m.main-none-eabihf', '-mattr=+mve.fp,+fp64,+lob,+dsp'],
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-lessons-'));

/** Machine code of `asm` as a hex string, or null when the instruction set rejects it. */
function assemble(asm, triple) {
  const src = path.join(tmp, 'a.s');
  const obj = path.join(tmp, 'a.o');
  const bin = path.join(tmp, 'a.bin');
  fs.writeFileSync(src, '.syntax unified\n.thumb\n' + asm + '\n');
  try {
    execFileSync('llvm-mc', [...triple, '-filetype=obj', '-o', obj, src], { stdio: 'pipe' });
    execFileSync('llvm-objcopy', ['-O', 'binary', '--only-section=.text', obj, bin], { stdio: 'pipe' });
  } catch (err) {
    if (err.code === 'ENOENT') {
      fs.rmSync(tmp, { recursive: true, force: true });
      console.error(`Nie znaleziono ${err.path} w PATH: zainstaluj LLVM albo dodaj jego katalog bin do PATH.`);
      process.exit(1);
    }
    return { error: String(err.stderr) };
  }
  return { hex: fs.readFileSync(bin).toString('hex') };
}

const bin = {};
const binV6m = {};
let errors = 0;
for (const lesson of global.CL.Lessons.list) {
  for (const variant of lesson.widget ? lesson.widget.variants : []) {
    const res = assemble(variant.asm, TRIPLE[lesson.sec] || V7EM_FP4);
    if (res.error) {
      console.error('BŁĄD', lesson.id, variant.id, res.error);
      errors++;
      continue;
    }
    bin[variant.id] = res.hex;
    if (lesson.sec === 'wspolne') {
      const v6 = assemble(variant.asm, V6M);
      if (v6.hex) binV6m[variant.id] = v6.hex;
    }
    const lines = variant.asm.split('\n').filter((l) => l.trim()).length;
    if (variant.c && variant.c.length !== lines) {
      console.error('UWAGA: liczba linii C ≠ asm', variant.id, variant.c.length, lines);
    }
  }
}

fs.rmSync(tmp, { recursive: true, force: true });
if (errors) {
  // bez części fragmentów lekcje pokazałyby „Brak zasemblowanych danych”: stary plik zostaje
  console.error(`${errors} fragmentów się nie zasemblowało; popraw asembler lekcji, lessons_data.js bez zmian.`);
  process.exit(1);
}
const data = JSON.stringify({ bin, v6m: binV6m });
fs.writeFileSync(
  path.join(UI_JS, 'app', 'lessons_data.js'),
  '/* CortexLab: kod maszynowy fragmentów z lekcji. Plik generowany przez tools/build_lessons.js (llvm-mc). */\n' +
    `(function (CL) { const d = ${data}; CL.LESSON_BIN = d.bin; CL.LESSON_BIN_V6M = d.v6m; })(` +
    "typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));\n",
);
console.log(
  `fragmentów: ${Object.keys(bin).length}, w tym zgodnych z ARMv6-M (lekcje wspólne): ${Object.keys(binV6m).length}`,
);
