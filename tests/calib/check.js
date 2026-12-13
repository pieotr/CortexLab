'use strict';
// Runs the calibration ELFs built by run.py in the emulator and prints cycles per copy.
// Usage: node tests/calib/check.js index.json [--set=param=value]... [--variant=core:param=value[,param=value]]...
//        [--expect=expected.json] [--json=out.json] [--quiet]
// A variant runs the same ELF with model parameters changed (e.g. m4:fpOoo=0 = ACTLR.DISOOFP on a board). Keys of
// that form in expected.json are variants too: with --expect (and no --set) they are run and checked as well.
// With --expect every value must match exactly; a case or a run without a value in expected.json is an error too
// ("?"), so that a new case cannot pass unchecked. expected.json is only read, never written.
const fs = require('fs');
const path = require('path');
const { CL } = require(path.join(__dirname, '..', 'js', 'load.js'));

const COPIES = 16; // CALIB_N2 - CALIB_N1
const args = process.argv.slice(2);
const index = JSON.parse(fs.readFileSync(args[0], 'utf8'));
const opt = (name) => args.filter((a) => a.startsWith(`--${name}=`)).map((a) => a.slice(name.length + 3));
const parseSet = (list, into) => {
  for (const s of list) {
    const [k, v] = s.split('=');
    into[k] = Number(v);
  }
  return into;
};
const overrides = parseSet(opt('set'), {});
const expectFile = opt('expect')[0];
const expected = expectFile ? JSON.parse(fs.readFileSync(expectFile, 'utf8')) : null;
const quiet = args.includes('--quiet');

// runs: the cores of index.json (with --set), then the variants
const runs = [];
for (const [core, file] of Object.entries(index)) if (file) runs.push({ key: core, file, over: overrides });
const variantKeys = opt('variant');
if (expected && !Object.keys(overrides).length)
  for (const key of Object.keys(expected)) if (key.includes(':') && !variantKeys.includes(key)) variantKeys.push(key);
for (const key of variantKeys) {
  const m = /^([a-z0-9]+):(.+)$/.exec(key);
  if (!m) throw new Error('Zły wariant: ' + key + ' (oczekiwano rdzeń:parametr=wartość)');
  if (!index[m[1]]) continue;
  runs.push({ key, file: index[m[1]], over: parseSet(m[2].split(','), Object.assign({}, overrides)) });
}

const elfs = {};
const results = {};
const names = [];
let failures = 0;
for (const r of runs) {
  const core = r.key.split(':')[0];
  const elf = elfs[r.file] || (elfs[r.file] = CL.ELF.parseELF(fs.readFileSync(r.file)));
  const run = CL.Machine.run(elf, { maxIns: 5e6, core: Object.assign({ id: core }, r.over) });
  if (!run.ok) {
    failures++;
    console.log(`${r.key}: zatrzymanie ${JSON.stringify(run.halted)}`);
    continue;
  }
  results[r.key] = {};
  for (const o of run.outputs) {
    results[r.key][o.name] = o.values[0] / COPIES;
    if (!names.includes(o.name)) names.push(o.name);
  }
}

const keys = Object.keys(results);
const fmt = (v) => (v == null ? '-' : Number.isInteger(v) ? String(v) : v.toFixed(2));
const width = keys.map((k) => Math.max(7, k.length + 2));
if (!quiet) {
  console.log('cykle na kopię (wynik / 16)' + (Object.keys(overrides).length ? ' ' + JSON.stringify(overrides) : ''));
  console.log('przypadek'.padEnd(16) + keys.map((c, i) => c.padStart(width[i])).join(''));
}
for (const n of names) {
  let line = n.padEnd(16);
  keys.forEach((c, i) => {
    const v = results[c][n];
    let mark = '';
    if (expected && expected[c] && n in expected[c] && expected[c][n] !== v) {
      mark = '!';
      failures++;
    } else if (expected && expected[c] && v != null && !(n in expected[c])) {
      mark = '?';
      failures++;
    }
    line += (fmt(v) + mark).padStart(width[i]);
  });
  if (!quiet) console.log(line);
}
if (expected) {
  for (const c of keys)
    if (!expected[c]) {
      failures++;
      console.log(`${c}: brak wartości w expected.json`);
    }
  for (const c of keys)
    for (const n of Object.keys(expected[c] || {}))
      if (!(n in results[c])) {
        failures++;
        console.log(`${c}/${n}: brak wyniku`);
      }
  console.log(
    failures ? `niezgodne z expected.json: ${failures} (oznaczone „!”, „?” = brak wartości)` : 'zgodne z expected.json',
  );
}
const jsonOut = opt('json')[0];
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(results, null, 1) + '\n');
process.exit(failures ? 1 : 0);
