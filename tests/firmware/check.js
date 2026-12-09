'use strict';
// Runs the firmware test ELFs listed in index.json in the emulator (see run.py).
// Usage: node tests/firmware/check.js index.json refs.json
const fs = require('fs');
const path = require('path');
const { CL } = require(path.join(__dirname, '..', 'js', 'load.js'));

const index = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const refs = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3], 'utf8')) : {};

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
      return !(Math.abs(a - b) <= 1e-5 * Math.max(1, Math.abs(b)) || (Number.isNaN(a) && Number.isNaN(b)));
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
  const handled = irq.irq && irq.irq.list.some((s) => s.name === 'TIM2_IRQHandler' && s.n > 0);
  const problems = [];
  if (!plain.ok || !irq.ok) problems.push('program nie zakończył się poprawnie');
  if (!a || !b || a.values[0] !== b.values[0])
    problems.push(`wynik z przerwaniami ${b && b.values[0]} ≠ bez ${a && a.values[0]}`);
  if (!handled) problems.push('przerwanie nie zostało obsłużone');
  return { run: irq, problems };
}

let failures = 0;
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
      if (suite === 't_unit') {
        const want = unitExpectations(config);
        const wrong = run.tests.filter((t) => t.name in want && t.pass !== want[t.name]).map((t) => t.name);
        if (wrong.length) problems.push('niezgodne z oczekiwaniem: ' + wrong.join(', '));
      } else {
        const failed = run.tests.filter((t) => !t.pass).map((t) => t.name);
        if (failed.length) problems.push('testy: ' + failed.join(', '));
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
