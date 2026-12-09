'use strict';
// Writes the build requests for all examples (the same files the UI sends to the helper).
// Usage: node tools/gen_requests.js /tmp/demo_req.json
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = undefined;
for (const file of ['emu/timing.js', 'app/util.js', 'app/cparse.js', 'app/harness.js', 'app/examples.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'ui', 'js', file), 'utf8'), { filename: file });
}
const CL = global.CL;

const requests = CL.Examples.list.map((ex) => {
  const variants = ex.variants.map((v) => {
    const vf = CL.Harness.variantFiles(v, ex.bench, ex.tests, null);
    if (vf.problems.length) console.error(ex.id, vf.problems);
    return { id: v.id, name: v.name, files: vf.files };
  });
  let configs;
  if (ex.preset) configs = CL.Examples.presetConfigs(ex.preset);
  else {
    configs = CL.Examples.presetConfigs('standard', ['m4']);
    for (const core of ['m0', 'm0p', 'm3', 'm33', 'm7', 'm55']) {
      configs.push(CL.Examples.mkCfg('O2', false, 'hard', '', core), CL.Examples.mkCfg('O3', true, 'hard', '', core));
    }
  }
  return { example: ex.id, variants, configs, hash: CL.U.hash(JSON.stringify(variants)) };
});

fs.writeFileSync(process.argv[2] || path.join(require('os').tmpdir(), 'demo_req.json'), JSON.stringify(requests));
console.log(
  `przykładów: ${requests.length}, buildów: ${requests.reduce((n, r) => n + r.variants.length * r.configs.length, 0)}`,
);
