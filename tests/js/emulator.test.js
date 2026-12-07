'use strict';
// Runs every precompiled demo build in the emulator: programs must halt normally, unit tests must
// pass (except the intentional -flto trap) and all builds of an example must agree on the results.
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { CL, load } = require('./helpers.js');

load(['demo_data.js']);

function parse(b64) {
  return CL.ELF.parseELF(zlib.gunzipSync(Buffer.from(b64, 'base64')));
}

/** The -flto example deliberately breaks variant A under LTO (variable written only "from outside"). */
function expectedFailure(example, key) {
  const [variant, config] = key.split('|');
  return example === 'lto' && variant === 'A' && /lto/i.test(config);
}

function close(a, b, type) {
  if (type !== 'f32' && type !== 'f64') return a === b;
  if (Number.isNaN(a) && Number.isNaN(b)) return true;
  return Math.abs(a - b) <= 1e-3 * Math.max(1, Math.abs(b));
}

for (const [example, data] of Object.entries(CL.DEMO.examples)) {
  test(`demo: ${example}`, () => {
    let reference = null;
    for (const [key, b64] of Object.entries(data.builds)) {
      const core = (key.split('|')[1].match(/^(m0p|m0|m33|m3|m4|m7)(?=_|$)/) || [])[1] || 'm4';
      const run = CL.Machine.run(parse(b64), { maxIns: 40e6, core: { id: core } });
      assert.ok(run.ok, `${key}: halted with ${JSON.stringify(run.halted)}`);
      const failed = run.tests.filter((t) => !t.pass).map((t) => t.name);
      if (expectedFailure(example, key)) {
        assert.ok(failed.length > 0, `${key}: the LTO trap should make a test fail`);
        continue;
      }
      assert.deepEqual(failed, [], `${key}: failing unit tests`);
      if (!reference) {
        reference = run.outputs;
        continue;
      }
      for (const out of run.outputs) {
        const ref = reference.find((o) => o.name === out.name);
        if (!ref) continue;
        assert.equal(out.values.length, ref.values.length, `${key}: ${out.name} length`);
        out.values.forEach((v, i) =>
          assert.ok(close(v, ref.values[i], out.type), `${key}: ${out.name}[${i}] = ${v}, ref ${ref.values[i]}`),
        );
      }
    }
  });
}
