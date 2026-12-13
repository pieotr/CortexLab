'use strict';
// Zakładka Potok (widok): oś czasu dopasowana do szerokości, ślad przesyłany między wątkami (TraceBuf.pack/unpack
// dla Web Workera, traceSpanAsync bez workera) i linie źródeł CMSIS-DSP w danych demo (R.demoSrc) dla kolumny C.
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js', 'app/runner.js', 'app/pipeline.js', 'demo_data.js']);
const R = CL.Runner,
  P = CL.Pipeline,
  TF = CL.Machine.TF;
const core = CL.Timing.CORES.m4;

function demo(ex, opts) {
  const a = R.analyze(zlib.gunzipSync(Buffer.from(CL.DEMO.examples[ex].builds['A|O2'], 'base64')), core, opts);
  return { a, b: a.run.benches[0] };
}
const span = (a, b, extra) =>
  R.traceSpan(a.elf, core, Object.assign({ bench: b.id, run: b.repIndex, scope: b.scope }, extra || {})).trace;
/** Widest grid of the drawn diagram and the cell width. */
const grid = (html) => ({
  w: Math.max(...[...html.matchAll(/class="pg" style="width:(\d+)px"/g)].map((m) => +m[1])),
  cw: +html.match(/--cw:(\d+)px/)[1],
});

test('diagram: time axis fitted to the width — a page of 48 rows without horizontal scrolling', () => {
  const { a, b } = demo('dot');
  const B = span(a, b);
  const L = P.layout(P.analyze(B), true, new Set());
  const host = { innerHTML: '' };
  const opt = { start: 0, rows: 48, elf: a.elf, layout: L, cCol: true, labelW: 540 };
  P.diagram(host, B, opt);
  const fixed = grid(host.innerHTML);
  assert.equal(fixed.cw, 22, 'without fitW: the fixed 22 px cell');
  assert.ok(540 + fixed.w > 1300, `fixed cell: ${fixed.w} px of axis do not fit on a laptop screen`);
  assert.match(host.innerHTML, /--plw:540px/);

  P.diagram(host, B, Object.assign({ fitW: 1300 }, opt));
  const fit = grid(host.innerHTML);
  assert.ok(fit.cw < 22 && fit.cw >= 5, `cell ${fit.cw} px`);
  assert.ok(540 + fit.w <= 1300, 'fitted: labels and axis within the width');
  // ruler numbers at least 36 px apart, so they do not overlap at narrow cells
  const ruler = host.innerHTML.match(/class="pr ruler">.*?<\/div><\/div>/)[0];
  const xs = [...ruler.matchAll(/left:(\d+)px/g)].map((m) => +m[1]);
  assert.ok(xs.length >= 3);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= 36, `ruler step ${xs[i] - xs[i - 1]} px`);
  assert.doesNotMatch(host.innerHTML, /pnarrow/, 'letters F/D/E stay at 10 px and more');

  // very little space: the narrowest cell, without letters
  P.diagram(host, B, Object.assign({ fitW: 600 }, opt));
  assert.equal(grid(host.innerHTML).cw, 5);
  assert.match(host.innerHTML, /class="pipe withc pnarrow"/);
  // a wide screen never gets cells wider than the fixed ones
  P.diagram(host, B, Object.assign({ fitW: 20000 }, opt));
  assert.equal(grid(host.innerHTML).cw, 22);
});

test('trace between threads: TraceBuf.pack/unpack keeps every row, also interrupt rows', () => {
  const irq = { sources: [{ handler: 'TIM2_IRQHandler', period: 900, prio: 1 }], window: 'bench' };
  for (const [ex, opts] of [
    ['fir', null],
    ['irq', { irq }],
  ]) {
    const { a, b } = demo(ex, opts);
    const B = span(a, b);
    const { o, transfer } = B.pack();
    assert.ok(transfer.length >= 9, 'typed columns are transferred, not copied');
    // the same copy postMessage makes (with the transfer list) — fails on functions, e.g. the exec closure
    const C = CL.Machine.TraceBuf.unpack(globalThis.structuredClone(o, { transfer }));
    assert.ok(C instanceof CL.Machine.TraceBuf);
    assert.equal(C.n, B.n);
    for (const k of ['pos0', 't0', 'started', 'complete', 'truncated']) assert.equal(C[k], B[k], k);
    for (let i = 0; i < B.n; i++) {
      const x = B.get(i),
        y = C.get(i);
      for (const k of ['a', 's', 'st', 'ex', 'bp', 'c', 'd', 'why', 'pair', 'h', 'irq', 'exc'])
        assert.equal(y[k], x[k], `${ex}: row ${i}, ${k}`);
      assert.equal(CL.Thumb.insText(y.ins), CL.Thumb.insText(x.ins), `${ex}: row ${i}`);
      assert.equal(y.ins.cls, x.ins.cls);
    }
    assert.deepEqual(P.traceStats(C).tot, P.traceStats(B).tot);
    const fa = P.analyze(B),
      fb = P.analyze(C);
    assert.equal(fb.folds.length, fa.folds.length, 'loops and calls folded the same way');
    assert.deepEqual(fb.calls, fa.calls);
    if (ex === 'irq')
      assert.ok(
        [...Array(C.n).keys()].some((i) => C.fl[i] & TF.EXC),
        'exception rows',
      );
    assert.equal(B.n > 0 && B.a.length >= B.n, true, 'the original trace is untouched');
  }
});

test('demo data: CMSIS-DSP source lines for the pipeline C column are real lines of the shipped files', () => {
  const src = CL.DEMO.src;
  assert.ok(src && Object.keys(src).length > 5, 'tools/build_demo.py ships the used lines');
  const fft = Object.keys(src).find((k) => /CMSIS-DSP\/Source\/.*arm_cfft_f32\.c$/.test(k));
  assert.ok(fft, 'cm_fft: arm_cfft_f32.c');
  const [n, line] = Object.entries(src[fft])[0];
  // DWARF paths: absolute (build machine) or relative (clang with LTO), / or \
  for (const p of [`/home/x/repo/${fft}`, fft, `C:\\work\\repo\\${fft.replace(/\//g, '\\')}`]) {
    const text = R.demoSrc(p);
    assert.equal(text.split('\n')[+n - 1], line, p);
  }
  const t = R.demoSrc(fft);
  assert.equal(t.split('\n').filter(Boolean).length, Object.values(src[fft]).filter(Boolean).length);
  assert.equal(R.demoSrc('/home/x/kod.c'), null, 'user files come from the editor, not from the demo');
  assert.equal(R.demoSrc('third_party/CMSIS-DSP/Source/none.c'), null);
  // the demo lines are real lines of the shipped files
  const fs = require('fs');
  const path = require('path');
  const real = fs.readFileSync(path.join(__dirname, '..', '..', fft), 'utf8').split('\n');
  for (const [k, v] of Object.entries(src[fft])) assert.equal(real[+k - 1].trimEnd(), v);
});

test('traceSpanAsync without a worker (file://, tests): the same trace as traceSpan', async () => {
  const { a, b } = demo('fir');
  const spec = { bench: b.id, run: b.repIndex, scope: b.scope, nth: 1, skip: 0 };
  const s = R.traceSpan(a.elf, core, spec).trace;
  const r = await R.traceSpanAsync(a.elf, core, spec, null, 'fir');
  assert.ok(!r.stale && !r.error);
  assert.equal(r.trace.n, s.n);
  assert.deepEqual(P.traceStats(r.trace).tot, P.traceStats(s).tot);
});
