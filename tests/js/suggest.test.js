'use strict';
// Optimisation suggestions: expected rules fire, and every rewritten source still compiles.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js', 'app/examples.js', 'app/pipeline.js', 'app/suggest.js']);

const RUNTIME = path.join(__dirname, '..', '..', 'runtime');
const HAVE_CLANG = spawnSync('clang', ['--version'], { stdio: 'ignore' }).status === 0;

const EXTRA = {
  name: 'extra',
  files: [
    {
      name: 'k.c',
      code: `#include <stdint.h>
int mode_flag;
void scale(const float *x, float *y, int n, float g)
{
    for (int i = 0; i < n; i++) {
        y[i] = x[i] / g + 0.25;
    }
}
void sel(const float *x, float *y, int n)
{
    for (int i = 0; i < n; i++) {
        if (mode_flag > 1) y[i] = x[i] * 2.0f;
        else y[i] = x[i];
    }
}
int32_t mac(const int16_t *a, const int16_t *b, int n)
{
    int32_t s = 0;
    for (int i = 0; i < n; i++) s += (int32_t)a[i] * b[i];
    return s;
}
`,
    },
  ],
};

function variants() {
  return [...CL.Examples.list.map((e) => Object.assign({}, e.variants[0], { tests: e.tests })), EXTRA];
}

test('rules detect the patterns they are written for', () => {
  const rules = new Set(CL.Suggest.analyze(EXTRA, { tests: '' }).map((s) => s.rule));
  for (const rule of ['recip', 'double', 'unswitch', 'smlad', 'restrict', 'volatile']) assert.ok(rules.has(rule), rule);
});

test('every suggested rewrite compiles for Cortex-M4', { skip: !HAVE_CLANG && 'clang not available' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-suggest-'));
  for (const v of variants()) {
    for (const s of CL.Suggest.analyze(v, { tests: v.tests || '' })) {
      if (!s.code) continue;
      const src = path.join(dir, 'sg.c');
      fs.writeFileSync(src, '#include "cl_harness.h"\n' + s.code);
      const res = spawnSync(
        'clang',
        [
          '--target=arm-none-eabi',
          '-mcpu=cortex-m4',
          '-mthumb',
          '-mfloat-abi=hard',
          '-mfpu=fpv4-sp-d16',
          '-O2',
          '-ffreestanding',
          '-I',
          RUNTIME,
          '-I',
          path.join(RUNTIME, 'clang', 'include'),
          '-c',
          src,
          '-o',
          path.join(dir, 'sg.o'),
        ],
        { encoding: 'utf8' },
      );
      assert.equal(res.status, 0, `[${v.name}] ${s.rule}: ${res.stderr}`);
    }
  }
  fs.rmSync(dir, { recursive: true, force: true });
});
