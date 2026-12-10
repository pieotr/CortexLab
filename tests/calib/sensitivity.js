'use strict';
// Sensitivity of the calibration cases to the timing-model parameters: runs the ELFs built by run.py with every
// listed parameter changed by -1 / +1 (booleans flipped) and writes the cases whose cycles per copy change.
// tests/calib/board.py uses the result (sensitivity.json) to tell which parameter explains a board measurement.
// Usage: node tests/calib/sensitivity.js index.json out.json   (normally: python3 tests/calib/run.py --sensitivity)
const fs = require('fs');
const path = require('path');
const { CL } = require(path.join(__dirname, '..', 'js', 'load.js'));

const COPIES = 16; // CALIB_N2 - CALIB_N1
// parameters the calibration cases can settle (docs/calibration.md, „Co mają rozstrzygnąć pomiary”)
const PARAMS = [
  'branchP',
  'blP',
  'bxP',
  'popPcP',
  'alignP',
  'ldPcP',
  'itFold',
  'aguPenalty',
  'ldAguPenalty',
  'ldCycles',
  'ldPipelined',
  'ldLat',
  'stImmCycles',
  'stRegCycles',
  'mulCycles',
  'mulLat',
  'mlaCycles',
  'longMulFast',
  'longMacFast',
  'shiftLat',
  'divMin',
  'fpOoo',
  'fpStCycles',
  'fpLdCycles',
  'fpLdDCycles',
  'fpMacOcc',
  'fpMacLat',
  'fpMacAccLat',
  'fpArithLat',
  'fpAddLat',
  'fpMulLat',
  'fpCmpLat',
  'fpMovLat',
  'fpXferCycles',
  'fpCvtLat',
  'fpDivOcc',
  'fpDivLat',
];

const [indexFile, outFile] = process.argv.slice(2);
const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));

function measure(elf, params) {
  const run = CL.Machine.run(elf, { maxIns: 5e6, core: params });
  if (!run.ok) return null;
  const out = {};
  for (const o of run.outputs) out[o.name] = o.values[0] / COPIES;
  return out;
}

const result = {
  _doc:
    'Cykle na kopię, które zmieniają się po zmianie jednego parametru modelu (rdzeń → "parametr=wartość" → przypadki). ' +
    'Generuje: python3 tests/calib/run.py --sensitivity tests/calib/sensitivity.json',
  _base: {},
};
for (const [core, file] of Object.entries(index)) {
  if (!file) continue;
  const elf = CL.ELF.parseELF(fs.readFileSync(file));
  const def = CL.Timing.CORES[core];
  const base = measure(elf, { id: core });
  if (!base) throw new Error(core + ': program nie zakończył się w emulatorze');
  result[core] = {};
  for (const p of PARAMS) {
    const v = def[p];
    if (v === undefined || (typeof v !== 'number' && typeof v !== 'boolean')) continue;
    result._base[core] = result._base[core] || {};
    result._base[core][p] = typeof v === 'boolean' ? Number(v) : v;
    const alts = typeof v === 'boolean' ? [Number(!v)] : [v - 1, v + 1].filter((x) => x >= 0);
    for (const a of alts) {
      const got = measure(elf, { id: core, [p]: a });
      if (!got) continue;
      const diff = {};
      for (const n of Object.keys(base)) if (got[n] !== base[n]) diff[n] = got[n];
      if (Object.keys(diff).length) result[core][`${p}=${a}`] = diff;
    }
  }
  console.log(`${core}: ${Object.keys(result[core]).length} zmian parametrów wpływa na wyniki`);
}
fs.writeFileSync(outFile, JSON.stringify(result, null, 1) + '\n');
