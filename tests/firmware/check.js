'use strict';
// Runs the firmware test ELFs listed in index.json in the emulator (see run.py).
// Usage: node tests/firmware/check.js index.json refs.json
// Every suite in HOST_SUITES must have reference values in refs.json (run.py builds them with the host compiler):
// without them the numeric results would not be checked at all, so that is an error, not a skip.
const fs = require('fs');
const path = require('path');
const { CL } = require(path.join(__dirname, '..', 'js', 'load.js'));

const index = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const refs = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3], 'utf8')) : {};
const HOST_SUITES = new Set(['t_int', 't_float', 't_dsp', 't_newlib', 't_mve']);
// unit tests a suite must run on these cores (a test left out by an #if would otherwise pass unnoticed)
const REQUIRED_TESTS = { t_dsp: [{ name: 'q_flag', cores: ['m4', 'm7', 'm33', 'm55'] }] };
// t_irq: ICSR.VECTACTIVE read in TIM2_IRQHandler = exception number 16 + IRQ 28 (ARMv7-M ARM, B3.2.4)
const TIM2_EXCEPTION = 16 + 28;

// t_unit checks the harness itself: "fails" must fail, "external" fails only under LTO (variable
// written "from outside" is constant-folded), "passes" must pass.
function unitExpectations(config) {
  return { passes: true, fails: false, external: !/lto/.test(config) };
}

function coreOf(config) {
  return (config.match(/^(m0p|m0|m33|m3|m4|m55|m7)(?=_|$)/) || [])[1] || 'm4';
}

function compareWithHost(run, reference) {
  const problems = [];
  const names = new Set(run.outputs.map((o) => o.name));
  for (const name of Object.keys(reference))
    if (!names.has(name)) problems.push(`brak wyniku ${name} (host go wypisał, emulator nie)`);
  for (const out of run.outputs) {
    const ref = reference[out.name];
    if (!ref) {
      problems.push(`brak wartości referencyjnej ${out.name}`);
      continue;
    }
    if (ref.length !== out.values.length) {
      problems.push(`${out.name}: ${out.values.length} wartości zamiast ${ref.length}`);
      continue;
    }
    const bad = out.values.findIndex((a, i) => {
      const b = ref[i];
      if (out.type !== 'f32') return a !== b;
      // float: the host does not fuse a * b + c (x86-64 -O1) while GCC for an FPU core does (VFMA), and newlib's
      // sinf/expf differ from glibc's by an ulp. Measured 2026-12-13 (GCC 14.3 and clang 23, all cores and levels,
      // 11076 values): at most 6 ulp, relative 3.7e-7, absolute 1.2e-7 below 1.0. The bound keeps a margin of about
      // 10x (relative) and 8x (absolute); the old 1e-5 * max(1, |b|) let a value of 1e-3 be 1 % off. Integers are exact.
      return !(Math.abs(a - b) <= 4e-6 * Math.abs(b) + 1e-6 || (Number.isNaN(a) && Number.isNaN(b)));
    });
    if (bad >= 0) problems.push(`${out.name}[${bad}]: emulator ${out.values[bad]}, host ${ref[bad]}`);
  }
  return problems;
}

function checkIrq(elf, core) {
  const plain = CL.Machine.run(elf, { core: { id: core }, maxIns: 5e6 });
  const irq = CL.Machine.run(elf, {
    core: { id: core },
    maxIns: 5e6,
    irq: { sources: [{ handler: 'TIM2_IRQHandler', period: 2000, prio: 1 }], window: 'all' },
  });
  const a = plain.outputs.find((o) => o.name === 'r');
  const b = irq.outputs.find((o) => o.name === 'r');
  const tim2 = irq.irq && irq.irq.list.find((s) => s.name === 'TIM2_IRQHandler');
  const problems = [];
  if (!plain.ok || !irq.ok) problems.push('program nie zakończył się poprawnie');
  if (!a || !b || a.values[0] !== b.values[0])
    problems.push(`wynik z przerwaniami ${b && b.values[0]} ≠ bez ${a && a.values[0]}`);
  if (!tim2 || !(tim2.n > 0)) problems.push('przerwanie nie zostało obsłużone');
  // o = [ticks, tim_count, nest_seen] as the program itself counted them
  const po = (plain.outputs.find((o) => o.name === 'o') || {}).values || [];
  const io = (irq.outputs.find((o) => o.name === 'o') || {}).values || [];
  if (po[1] !== 0 || po[2] !== 0) problems.push(`bez przerwań TIM2: o = [${po}], oczekiwano tim_count 0, nest_seen 0`);
  if (!(io[1] > 0) || (tim2 && io[1] > tim2.n))
    problems.push(`program policzył ${io[1]} wywołań TIM2, emulator ${tim2 && tim2.n}`);
  if (io[2] !== TIM2_EXCEPTION)
    problems.push(`ICSR.VECTACTIVE w TIM2_IRQHandler: ${io[2]}, oczekiwano ${TIM2_EXCEPTION}`);
  return { run: irq, problems };
}

let failures = 0;
if (!Object.keys(index).length) {
  failures++;
  console.log('Brak programów do sprawdzenia (pusty index.json).');
}
for (const [key, file] of Object.entries(index)) {
  if (!file) {
    failures++;
    console.log(`${key.padEnd(26)} BRAK BUILDU`);
    continue;
  }
  const [suite, config] = key.split('/');
  const core = coreOf(config);
  const elf = CL.ELF.parseELF(fs.readFileSync(file));
  let run;
  let problems = [];
  try {
    if (suite === 't_irq') ({ run, problems } = checkIrq(elf, core));
    else {
      run = CL.Machine.run(elf, { maxIns: 40e6, core: { id: core } });
      if (!run.ok) problems.push('zatrzymanie: ' + JSON.stringify(run.halted));
      else if (refs[suite]) problems = compareWithHost(run, refs[suite]);
      else if (HOST_SUITES.has(suite))
        problems.push(`brak wartości z hosta dla ${suite} (run.py: kompilator hosta cc nie zbudował ${suite}.c)`);
      if (suite === 't_unit') {
        const want = unitExpectations(config);
        const wrong = run.tests.filter((t) => t.name in want && t.pass !== want[t.name]).map((t) => t.name);
        if (wrong.length) problems.push('niezgodne z oczekiwaniem: ' + wrong.join(', '));
        const missing = Object.keys(want).filter((name) => !run.tests.some((t) => t.name === name));
        if (missing.length) problems.push('brak testów: ' + missing.join(', '));
      } else {
        const failed = run.tests.filter((t) => !t.pass).map((t) => t.name);
        if (failed.length) problems.push('testy: ' + failed.join(', '));
        const missing = (REQUIRED_TESTS[suite] || []).filter(
          (t) => t.cores.includes(core) && !run.tests.some((r) => r.name === t.name),
        );
        if (missing.length) problems.push('brak testów: ' + missing.map((t) => t.name).join(', '));
      }
      if ((suite === 't_unit' || suite === 't_cmsis') && !run.tests.length) problems.push('brak testów');
    }
  } catch (err) {
    problems.push('wyjątek: ' + err.message);
  }
  if (problems.length) failures++;
  const cycles = run ? String(run.cycles).padStart(9) : '-'.padStart(9);
  console.log(`${key.padEnd(26)} ${problems.length ? 'BŁĄD' : 'OK  '} cykle ${cycles}  ${problems.join('; ')}`);
}
console.log(`\nbłędów: ${failures} / ${Object.keys(index).length}`);
process.exitCode = failures ? 1 : 0;
