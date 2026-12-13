'use strict';
// Pipeline view: compact trace of one span of a measurement window (R.traceSpan, Machine.run opts.trace),
// loop and call folding, the C column of the diagram and per-line costs of the measured scope.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync, spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/cparse.js', 'app/harness.js', 'app/runner.js', 'app/pipeline.js', 'demo_data.js']);
const R = CL.Runner,
  P = CL.Pipeline,
  TF = CL.Machine.TF;
const core = CL.Timing.CORES.m4;

const built = new Map();
function demo(ex, opts) {
  const k = ex + JSON.stringify(opts || {});
  if (!built.has(k))
    built.set(k, R.analyze(zlib.gunzipSync(Buffer.from(CL.DEMO.examples[ex].builds['A|O2'], 'base64')), core, opts));
  const a = built.get(k);
  return { a, b: a.run.benches[0] };
}
const span = (a, b, extra) =>
  R.traceSpan(a.elf, core, Object.assign({ bench: b.id, run: b.repIndex, scope: b.scope }, extra || {})).trace;
const fnSpec = (a, name) => {
  const f = a.elf.funcs.find((x) => x.name === name);
  return { addr: f.addr, size: f.size };
};
const count = (B, p) => {
  let k = 0;
  for (let i = 0; i < B.n; i++) if (p(i)) k++;
  return k;
};
const cycles = (B, p, lo, hi) => {
  let s = 0;
  for (let i = lo || 0; i < (hi == null ? B.n : hi); i++) if (!p || p(i)) s += B.c[i];
  return s;
};
const isH = (B) => (i) => B.fl[i] & TF.H;

test('whole measurement window: every instruction with its cost, the harness frame flagged', () => {
  const { a, b } = demo('fir');
  assert.equal(b.scope, 'call');
  const B = span(a, b);
  assert.ok(B.started && B.complete && !B.truncated);
  assert.equal(B.pos0, 0);
  assert.equal(B.n, b.window.ins);
  assert.equal(cycles(B), b.window.cycles, 'costs add up to the window');
  assert.equal(count(B, isH(B)), b.overhead.ins, 'harness frame: argument setup, BL, result store');
  assert.equal(B.n - count(B, isH(B)), b.ins);
  assert.equal(
    cycles(B, (i) => !isH(B)(i)),
    b.cycles,
    'rows outside the harness frame = the measured call',
  );
});

test('trace from the entry of a function: the measured call with its numbers', () => {
  const { a, b } = demo('fir');
  const fn = fnSpec(a, b.name);
  const B = span(a, b, { fn });
  assert.ok(B.complete, 'ends when the call returns');
  assert.equal(B.a[0], fn.addr & ~1, 'starts at the first instruction of the function');
  assert.equal(B.n, b.ins);
  assert.equal(cycles(B), b.cycles);
  assert.equal(count(B, isH(B)), 0, 'no harness rows inside the call');
  // per-instruction costs of the trace = statistics of the measured scope
  const st = P.traceStats(B).stats;
  assert.equal(st.size, b.stats.size);
  for (const [addr, s] of b.stats) {
    assert.equal(st.get(addr).n, s.n);
    assert.equal(st.get(addr).cyc, s.cyc);
  }
});

test('n-th call of a library function called many times', () => {
  const { a, b } = demo('cm_sin');
  const fn = fnSpec(a, 'sinf');
  const calls = b.stats.get(fn.addr).n;
  assert.equal(calls, 256);
  const t1 = span(a, b, { fn, nth: 1 }),
    t2 = span(a, b, { fn, nth: 2 }),
    tl = span(a, b, { fn, nth: calls });
  for (const B of [t1, t2, tl]) {
    assert.ok(B.complete);
    assert.equal(B.a[0], fn.addr & ~1);
    assert.equal(B.d[0], 0);
  }
  assert.ok(t1.t0 < t2.t0 && t2.t0 < tl.t0, 'later calls start later');
  assert.equal(tl.entries, calls);
  const none = span(a, b, { fn, nth: calls + 1 });
  assert.equal(none.n, 0);
  assert.ok(!none.started, 'there is no such call in the window');
});

test('fragments of a long trace: skip, seek and limit', () => {
  const { a, b } = demo('fir');
  const full = span(a, b);
  const fr = span(a, b, { skip: 1000, limit: 500 });
  assert.equal(fr.pos0, 1000);
  assert.equal(fr.n, 500);
  assert.ok(fr.truncated && !fr.complete);
  for (let i = 0; i < fr.n; i++) {
    assert.equal(fr.a[i], full.a[1000 + i]);
    assert.equal(fr.c[i], full.c[1000 + i]);
  }
  // seek: from the first execution of an address (double-click in the cost table)
  const addr = full.a[3000];
  const first = P.firstAt(full, addr, 0);
  const sk = span(a, b, { seek: addr });
  assert.equal(sk.pos0, first);
  assert.equal(sk.a[0], addr);
  assert.ok(sk.complete);
  assert.equal(sk.n, full.n - first);
  // seek after a position: the next execution
  const sk2 = span(a, b, { seek: addr, skip: first + 1 });
  assert.equal(sk2.pos0, P.firstAt(full, addr, first + 1));
});

test('code inlined by LTO: from the first entry into its source lines to the end of the window', () => {
  const a = R.analyze(zlib.gunzipSync(Buffer.from(CL.DEMO.examples.fir.builds['A|Os_lto'], 'base64')), core);
  const b = a.run.benches[0];
  assert.equal(b.scope, 'window', 'fir_f32 inlined: the whole window is measured');
  const full = span(a, b);
  assert.equal(count(full, isH(full)), 0, 'no harness flag when the window is the measurement');
  // instructions of fir.c inside a function of another file (as the „wstawiona” choice of the pipeline view)
  const home = (addr) => CL.ELF.lineFor(a.elf, CL.ELF.funcAt(a.elf, addr).addr);
  const ranges = [];
  for (const [addr] of b.stats) {
    const lf = CL.ELF.lineFor(a.elf, addr);
    if (lf && /fir\.c$/.test(lf.file) && !/fir\.c$/.test((home(addr) || {}).file || ''))
      ranges.push([addr, addr + full.ins.get(addr).size]);
  }
  assert.ok(ranges.length > 10);
  const inSet = (x) => ranges.some((r) => x >= r[0] && x < r[1]);
  const B = span(a, b, { ranges });
  const k = [...Array(full.n).keys()].find((i) => inSet(full.a[i]));
  assert.ok(B.complete);
  assert.ok(inSet(B.a[0]));
  assert.equal(B.a[0], full.a[k]);
  assert.equal(B.n, full.n - k, 'to the end of the window');
  // entries: an instruction of the code reached from another instruction (scheduling interleaves the lines)
  const entries = [...Array(full.n).keys()].filter((i) => inSet(full.a[i]) && (i === 0 || !inSet(full.a[i - 1])));
  assert.equal(entries[0], k);
  if (entries.length > 1) {
    const B2 = span(a, b, { ranges, nth: 2 });
    assert.equal(B2.n, full.n - entries[1], 'second entry');
  }
  assert.equal(span(a, b, { ranges, nth: entries.length + 1 }).started, false);
});

/** Array trace of a 3-instruction loop run `iters` times, then one instruction after it. */
function loopTrace(iters) {
  const ins = (addr, mn, target) => ({
    addr,
    size: 2,
    mn,
    ops: '',
    cls: target >= 0 ? 'branch' : 'alu',
    target,
    br: target >= 0 ? 'b' : '',
  });
  const body = [ins(0x100, 'adds', -1), ins(0x102, 'subs', -1), ins(0x104, 'bne', 0x100)];
  const out = [];
  let s = 10;
  for (let k = 0; k < iters; k++)
    for (const x of body) {
      const taken = x.target >= 0 && k < iters - 1;
      out.push({ a: x.addr, ins: x, s, st: 0, ex: 1, bp: taken ? 2 : 0, why: '' });
      s += taken ? 3 : 1;
    }
  out.push({ a: 0x106, ins: ins(0x106, 'movs', -1), s, st: 0, ex: 1, bp: 0, why: '' });
  return out;
}

test('loops: middle iterations folded into one row with per-iteration numbers', () => {
  const tr = loopTrace(10);
  const an = P.analyze(tr);
  assert.equal(an.runs.length, 1);
  const R0 = an.runs[0];
  assert.deepEqual([R0.src, R0.dst, R0.start, R0.ends.length, R0.complete], [0x104, 0x100, 0, 10, true]);
  assert.equal(an.folds.length, 1);
  const f = an.folds[0];
  assert.deepEqual([f.k0, f.k1, f.n, f.insMin, f.insMax], [2, 8, 7, 3, 3]);
  assert.deepEqual([f.cycMin, f.cycMax], [5, 5], '3 instructions + 2 cycles of pipeline refill');
  assert.equal(f.cycSum, cycles(an.B, null, f.lo, f.hi + 1));
  assert.equal(f.stall, 7 * 2);
  assert.deepEqual(f.why, [['branch', 2]], 'reasons of one folded iteration');
  // layout: 2 first iterations, one folded row, the last iteration, the instruction after the loop
  const L = P.layout(an, true, new Set());
  assert.equal(L.n, 6 + 1 + 3 + 1);
  assert.equal(L.kind[6], 1);
  assert.deepEqual(P.posOf(L, 12), { pos: 6, hidden: f.id });
  assert.deepEqual(P.foldsHiding(an, 12), [f.id]);
  assert.equal(P.posOf(L, 27).pos, 7, 'last iteration after the folded row');
  // expanded: a header row and every instruction
  const E = P.layout(an, true, new Set([f.id]));
  assert.equal(E.n, tr.length + 1);
  assert.equal(P.posOf(E, 12).hidden, -1);
  // short loops are not folded
  assert.equal(P.analyze(loopTrace(P.FOLD_MIN - 1)).folds.length, 0);
  assert.equal(P.nextOf([0, 12, 27], 3, +1, L), 27, 'navigation skips hidden rows');
});

test('loops and library calls of a real trace: folded rows keep the totals', () => {
  const { a, b } = demo('double');
  const B = span(a, b);
  const lib = (addr) => /^(__aeabi_|f_pack|d_pack)/.test((CL.ELF.funcAt(a.elf, addr) || {}).name || '');
  const an = P.analyze(B, { foldCall: lib });
  const callFolds = an.folds.filter((f) => f.call);
  assert.ok(callFolds.length > 100, 'soft-float calls folded');
  // the cycles of a folded row are those of its trace rows (summed again from B.c, not from P.analyze's prefix sums)
  for (const f of an.folds.slice(0, 50)) {
    assert.ok(f.lo <= f.hi);
    assert.equal(f.cycSum, cycles(B, null, f.lo, f.hi + 1));
  }
  for (const f of callFolds.slice(0, 20)) {
    assert.ok(lib(B.a[f.lo]), 'a folded call starts at the entry of the library function');
    assert.ok(B.d[f.lo] > B.d[f.call.i], 'one level deeper than the BL');
  }
  const L = P.layout(an, true, new Set());
  assert.ok(L.n < B.n / 50, `${L.n} rows to show instead of ${B.n}`);
  let prev = -1;
  for (let p = 0; p < L.n; p++) {
    assert.ok(L.key[p] > prev, 'positions in trace order');
    prev = L.key[p];
  }
});

test('interrupts in the window: entry and exit rows, handler rows flagged', () => {
  const irq = { sources: [{ handler: 'TIM2_IRQHandler', period: 900, prio: 1 }], window: 'bench' };
  const { a, b } = demo('irq', { irq });
  const B = span(a, b);
  assert.ok(count(B, (i) => B.fl[i] & TF.EXC) > 0);
  assert.ok(count(B, (i) => B.fl[i] & TF.IRQ) > 0);
  assert.equal(cycles(B), b.window.cycles);
  assert.equal(P.traceStats(B).tot.irq, b.irq);
  const e = B.get([...Array(B.n).keys()].find((i) => B.fl[i] & TF.EXC));
  assert.equal(e.a, -1);
  assert.ok(e.exc);
});

test('diagram: C column on line changes, harness rows marked, folded loops', () => {
  const { a, b } = demo('fir');
  const B = span(a, b);
  const src = () => Array.from({ length: 400 }, (_, i) => `/* LINE ${i + 1} */`).join('\n');
  const host = { innerHTML: '' };
  const an = P.analyze(B);
  const L = P.layout(an, true, new Set());
  P.diagram(host, B, { start: 0, rows: 300, elf: a.elf, layout: L, src, fnAt: () => 'fir_f32', cCol: true });
  const html = host.innerHTML;
  assert.match(html, /class="pipe withc"/);
  assert.match(html, /<span class="pcl">fir\.c:\d+<\/span>/);
  assert.match(html, /LINE \d+/, 'text of the source line');
  const shownH = (html.match(/class="pr[^"]* harn/g) || []).length;
  assert.equal(
    shownH,
    count(B, (i) => isH(B)(i) && P.posOf(L, i).hidden < 0 && P.posOf(L, i).pos < 300),
  );
  assert.ok(shownH > 0);
  assert.match(html, /class="hmark"/);
  assert.match(html, /data-fold="\d+"/);
  assert.match(html, /zwinięte — \d+ × \d+ instr\./);
  // without sources: file:line and the function name
  P.diagram(host, B, { start: 0, rows: 40, elf: a.elf, src: () => null, fnAt: () => 'fir_f32', cCol: true });
  assert.match(host.innerHTML, /<span class="pcl">fir\.c:\d+<\/span> <span class="muted">fir_f32<\/span>/);
  // code without line info (a library built without -g): the function name when it changes
  const noLines = Object.assign({}, a.elf, { lines: [] });
  let k0 = 0;
  while (isH(B)(k0)) k0++;
  assert.ok(k0 > 0, 'the window starts with the harness frame');
  const frame = new Set([...Array(k0).keys()].map((i) => B.a[i]));
  P.diagram(host, B, { start: 0, rows: 40, elf: noLines, fnAt: (x) => (frame.has(x) ? 'f' : 'g'), cCol: true });
  assert.match(host.innerHTML, /<span class="pcl">f<\/span> <span class="muted">bez informacji o liniach C<\/span>/);
  assert.equal((host.innerHTML.match(/bez informacji o liniach C/g) || []).length, 2, 'once per function change');
  // the old array trace (lessons, ELF tab) still draws
  P.diagram(host, loopTrace(3), { rows: 40 });
  assert.equal((host.innerHTML.match(/class="pr[ "]/g) || []).length, 1 + 10);
});

test('line costs: the measured scope leaves out start-up, tests and output', () => {
  const { a, b } = demo('fir');
  const bench = P.lineCycles(a.elf, b.stats),
    all = P.lineCycles(a.elf, a.run.stats);
  assert.deepEqual(Object.keys(bench), ['fir.c']);
  for (const f of ['cl_main.c', 'testy.c']) assert.ok(all[f], f + ' in the whole program');
  const tot = (lc) => Object.values(lc).reduce((s, m) => s + Object.values(m).reduce((x, e) => x + e.cyc, 0), 0);
  assert.equal(tot(bench), b.cycles);
  assert.ok(tot(all) > tot(bench));
});

test('array traces convert to the compact form', () => {
  const tr = loopTrace(2);
  tr[0].h = 1;
  tr.push({
    a: -1,
    ins: { mn: 'wejście do przerwania', cls: 'exc' },
    s: 30,
    st: 0,
    ex: 12,
    bp: 0,
    why: 'irq',
    exc: 'entry',
  });
  const B = P.asBuf(tr);
  assert.equal(B.n, tr.length);
  assert.equal(P.asBuf(tr), B, 'converted once');
  assert.equal(B.get(0).h, 1);
  assert.equal(B.get(2).bp, 2);
  assert.equal(B.c[2], 3, 'cost of a row without c: stall + execute + refill');
  const e = B.get(tr.length - 1);
  assert.deepEqual([e.a, e.exc, e.ex, e.c], [-1, 'entry', 12, 12]);
  const t = P.traceStats(B);
  assert.equal(t.tot.ins, tr.length - 1);
  assert.equal(t.tot.harness, 1);
  assert.equal(t.tot.irq, 12);
});

const HAVE_GAS = ['arm-none-eabi-as', 'arm-none-eabi-ld'].every(
  (c) => spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0,
);
test(
  'DWARF lines: the row at the end of a sequence does not cover the next function',
  { skip: !HAVE_GAS && 'no arm-none-eabi-as/ld' },
  () => {
    // GCC ends a function's line sequence with a row at its end address (two .loc in a row); the next function
    // comes from an object without line info (newlib sinf, memset) and must not get the last line of the first one
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-endseq-'));
    const f = (n) => path.join(dir, n);
    const head = '.syntax unified\n.thumb\n';
    const fn = (name, body) =>
      `.section .text.${name},"ax",%progbits\n.globl ${name}\n.type ${name},%function\n.thumb_func\n${name}:\n${body}\n.size ${name}, .-${name}\n`;
    fs.writeFileSync(
      f('a.s'),
      head + '.file 1 "a.c"\n' + fn('f', '.loc 1 10\nmovs r0, #1\n.loc 1 11\nbx lr\n.loc 1 12\n.loc 1 13'),
    );
    fs.writeFileSync(f('b.s'), head + fn('g', 'movs r0, #2\nbx lr'));
    for (const n of ['a', 'b']) execFileSync('arm-none-eabi-as', ['-mcpu=cortex-m4', '-o', f(n + '.o'), f(n + '.s')]);
    execFileSync('arm-none-eabi-ld', ['-Ttext=0x08000000', '-e', 'f', '-o', f('a.elf'), f('a.o'), f('b.o')]);
    const elf = CL.ELF.parseELF(fs.readFileSync(f('a.elf')));
    const at = (name) => elf.funcs.find((x) => x.name === name).addr;
    assert.equal(CL.ELF.lineFor(elf, at('f')).line, 10);
    assert.equal(CL.ELF.lineFor(elf, at('f') + 2).line, 11);
    assert.equal(at('g'), at('f') + 4);
    assert.equal(CL.ELF.lineFor(elf, at('g')), null, 'g has no line info');
    fs.rmSync(dir, { recursive: true, force: true });
  },
);
