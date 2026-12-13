'use strict';
// Liczby z przewodnika użytkownika (docs/user-guide.md) sprawdzone na gotowych buildach z demo_data.js (clang).
// Oczekiwanie pochodzi z tekstu przewodnika, wynik z emulatora: jeśli po regeneracji demo albo zmianie tekstu
// przestaną się zgadzać, któryś z nich jest nieprawdziwy.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/examples.js', 'demo_data.js']);

const GUIDE = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'user-guide.md'), 'utf8').replace(/\s+/g, ' ');
const elfOf = (ex, key) => CL.ELF.parseELF(zlib.gunzipSync(Buffer.from(CL.DEMO.examples[ex].builds[key], 'base64')));
const core = (key) => CL.Timing.CORES[(key.split('|')[1].match(/^(m0|m7)_/) || [])[1] || 'm4'];
function cycles(ex, key) {
  const r = CL.Machine.run(elfOf(ex, key), { maxIns: 40e6, core: core(key) });
  assert.ok(r.ok, `${ex} ${key}: ${JSON.stringify(r.halted)}`);
  return r.benches[0].cycles;
}

test('user guide, q31/q15 vs float: q15 3 to 3.7 times faster on M0, float the fastest on M7 with clang', () => {
  // Przewodnik: „na Cortex-M0 bez FPU wersje stałoprzecinkowe są szybsze (q15 od 3 do 3,7 razy), a na Cortex-M7
  // z FPU najszybszy jest float: z clangiem i z GCC przy -O3 -flto”. Warianty: A float, B q31, C q15.
  assert.match(GUIDE, /q15 od 3 do 3,7 razy/);
  assert.match(GUIDE, /najszybszy jest float: z clangiem/);
  for (const cfg of ['m0_O2', 'm0_O3_lto']) {
    const [a, b, c] = ['A', 'B', 'C'].map((v) => cycles('qfloat', `${v}|${cfg}`));
    assert.ok(a / c >= 3 && a / c <= 3.7, `${cfg}: float/q15 = ${(a / c).toFixed(2)}`);
    assert.ok(b < a, `${cfg}: q31 ${b} nie szybszy od float ${a}`);
  }
  for (const cfg of ['m7_O2', 'm7_O3_lto']) {
    const [a, b, c] = ['A', 'B', 'C'].map((v) => cycles('qfloat', `${v}|${cfg}`));
    assert.ok(a < b && a < c, `${cfg}: float ${a}, q31 ${b}, q15 ${c}`);
  }
});

test('user guide, interrupt overload on M0: TIM2_IRQHandler 469 cycles in the clang demo build, period 240 cycles', () => {
  // Przewodnik: „TIM2_IRQHandler trwa 469 cykli w buildzie demo z clangiem (…), a przerwanie przychodzi co 240 cykli
  // przy 48 MHz i 200 kHz”. Okres: 48 MHz / 200 kHz = 240 cykli (ręcznie).
  assert.match(GUIDE, /trwa 469 cykli w buildzie demo z clangiem/);
  assert.match(GUIDE, /co 240 cykli przy 48 MHz i 200 kHz/);
  const m0 = CL.Timing.CORES.m0;
  assert.equal(m0.clockMHz, 48);
  const ex = CL.Examples.byId('irq');
  const tim2 = ex.irq.sources.find((s) => s.handler === 'TIM2_IRQHandler');
  assert.equal(tim2.hz, 200e3);
  const sources = ex.irq.sources.map((s) => ({
    handler: s.handler,
    period: Math.round((m0.clockMHz * 1e6) / s.hz),
    prio: s.prio,
  }));
  assert.equal(sources.find((s) => s.handler === 'TIM2_IRQHandler').period, 240);
  const run = CL.Machine.run(elfOf('irq', 'A|m0_O2'), {
    maxIns: 40e6,
    core: m0,
    irq: { sources, window: 'bench', lazyFp: true },
  });
  assert.ok(run.irq && run.irq.overload, 'oczekiwane przeciążenie przerwaniami');
  const top = run.irq.list.slice().sort((x, y) => y.busy - x.busy)[0];
  assert.equal(top.name, 'TIM2_IRQHandler');
  assert.equal(Math.round(top.durAvg), 469);
});
