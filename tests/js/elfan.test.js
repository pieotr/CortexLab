'use strict';
// ELF analysis (ui/js/app/elfan.js): function categories, compile-unit info, control flow and loops,
// rules that read machine code, and source lookup.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const { CL, load, tmpDir } = require('./helpers.js');

load(['app/elfan.js', 'demo_data.js']);
const EA = CL.ElfAn;

const demoBytes = (example, key) => zlib.gunzipSync(Buffer.from(CL.DEMO.examples[example].builds[key], 'base64'));
function demo(example, key) {
  return CL.ELF.parseELF(demoBytes(example, key));
}
const READELF = ['arm-none-eabi-readelf', 'readelf'].find(
  (t) => spawnSync(t, ['--version'], { stdio: 'ignore' }).status === 0,
);
/** Functions of an ELF by GNU readelf -sW (an oracle independent of elf.js): FUNC symbols with a size, one per
 *  address (aliases such as __aeabi_dadd and __adddf3 share one). */
function readelfFuncs(bytes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-elfan-re-'));
  try {
    fs.writeFileSync(path.join(dir, 'a.elf'), bytes);
    const out = spawnSync(READELF, ['-sW', path.join(dir, 'a.elf')], { encoding: 'utf8' }).stdout;
    const size = new Map();
    for (const m of out.matchAll(/^\s*\d+: ([0-9a-f]+)\s+(\d+) FUNC /gm)) if (+m[2]) size.set(m[1], +m[2]);
    return { n: size.size, bytes: [...size.values()].reduce((a, b) => a + b, 0) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
/** Analysis with the emulator profile, as the ELF tab does for a build opened from the comparison. */
function profiled(elf) {
  const core = CL.Timing.CORES[EA.coreIdFor(elf)];
  const run = CL.Machine.run(elf, { core, maxIns: 40e6 });
  return EA.analyze(elf, { core, stats: run.stats });
}
const byName = (A, name) => A.fns.find((f) => f.name === name || f.aliases.includes(name));

test('categories from source paths', () => {
  const cases = [
    ['/home/a/proj/Drivers/STM32F4xx_HAL_Driver/Src/stm32f4xx_hal_gpio.c', 'hal'],
    ['C:\\proj\\Drivers\\CMSIS\\Include\\core_cm4.h', 'hal'],
    ['./Core/Startup/startup_stm32f429zitx.s', 'hal'],
    ['Core/Src/system_stm32f4xx.c', 'hal'],
    ['Core/Src/syscalls.c', 'hal'],
    ['Core/Src/stm32f4xx_hal_msp.c', 'user'],
    ['Core/Src/stm32f4xx_it.c', 'user'],
    ['Core/Src/stm32f4xx_hal_timebase_tim.c', 'user'],
    ['Drivers/STM32F4xx_HAL_Driver/Src/stm32f4xx_hal_msp_template.c', 'hal'],
    ['Middlewares/Third_Party/FreeRTOS/Source/tasks.c', 'mw'],
    ['Drivers/CMSIS/DSP/Source/FilteringFunctions/arm_fir_f32.c', 'dsp'],
    ['third_party/CMSIS-DSP/Source/BasicMathFunctions/arm_add_f32.c', 'dsp'],
    ['/build/newlib/libc/string/memcpy.c', 'lib'],
    ['/build/gcc/libgcc/config/arm/ieee754-df.S', 'lib'],
    ['/opt/cortexlab/runtime/cl_harness.c', 'harness'],
    // clang builds: CortexLab's soft-float and libc stand in for compiler-rt and newlib
    ['/opt/cortexlab/runtime/clang/cl_softfloat_min.c', 'lib'],
    ['cl_libc_min.c', 'lib'],
    ['src/testy.c', 'harness'],
    ['libc_a-findfp.o', 'lib'],
    ['/src/newlib-cygwin/newlib/libm/math/s_sin.c', 'lib'],
    ['Core/ThreadSafe/newlib_lock_glue.c', 'lib'],
  ];
  for (const [p, cat] of cases) assert.equal((EA.classifyPath(p) || { cat: 'none' }).cat, cat, p);
  assert.equal(EA.classifyPath('/home/a/proj/Core/Src/main.c'), null, 'own code matches no library rule');
  // a file name with "newlib" in it is not the library (tests/firmware/src/t_newlib.c was counted as newlib)
  assert.equal(EA.classifyPath('/home/a/tests/firmware/src/t_newlib.c'), null);
  assert.equal(EA.classifyPath('Core/Src/newlib_stubs.c'), null);
});

test('categories from names when there is no debug info', () => {
  const cases = [
    ['__aeabi_dmul', 'lib'],
    ['__udivmoddi4', 'lib'],
    ['__adddf3', 'lib'],
    ['memcpy', 'lib'],
    ['_printf_float', 'lib'],
    ['_malloc_r', 'lib'],
    ['sqrtf', 'lib'],
    ['HAL_GPIO_Init', 'hal'],
    ['SystemInit', 'hal'],
    ['xTaskCreate', 'mw'],
    ['prvIdleTask', 'mw'],
    ['arm_fir_f32', 'dsp'],
  ];
  for (const [n, cat] of cases) assert.equal((EA.classifyName([n], false) || { cat: 'none' }).cat, cat, n);
  assert.equal(EA.classifyName(['filter_step'], false), null);
  assert.equal(EA.classifyName(['cl_exit'], true).cat, 'harness');
});

test('optimisation level and float ABI from DW_AT_producer', () => {
  const gcc = (flags) => EA.producerInfo({ producer: 'GNU C17 14.3.1 20250623 -mcpu=cortex-m4 -mthumb ' + flags });
  assert.equal(gcc('-mfloat-abi=hard -g3 -O2 -ffunction-sections').opt, 'O2');
  assert.equal(gcc('-g -Os').opt, 'Os');
  assert.equal(gcc('-g -O2 -O0').opt, 'O0', 'the last -O wins');
  assert.equal(gcc('-g -O').opt, 'O1');
  assert.equal(gcc('-g3').opt, 'O0', 'GCC defaults to -O0');
  assert.equal(gcc('-mfloat-abi=softfp -O2').abi, 'softfp');
  assert.equal(EA.producerInfo({ producer: 'clang version 19.1.0' }).opt, '', 'clang does not record options');
});

test('source lookup by the longest matching path suffix', () => {
  const pool = new Map([
    ['proj/Core/Src/main.c', 'A'],
    ['other/Src/main.c', 'B'],
    ['proj/Core/Src/dsp.c', 'C'],
  ]);
  assert.equal(EA.findSource(pool, '/home/x/proj/Core/Src/main.c').text, 'A');
  assert.equal(EA.findSource(pool, 'C:\\work\\proj\\Core\\Src\\dsp.c').text, 'C');
  assert.equal(EA.findSource(pool, '/elsewhere/util.c'), null);
});

test('demo build: categories, profile and soft double in a loop', () => {
  const A = profiled(demo('double', 'A|O2'));
  assert.ok(A.dynamic, 'cycles come from the emulator');
  assert.equal(byName(A, 'rms').cat, 'user');
  assert.equal(byName(A, '__aeabi_dmul').cat, 'lib');
  assert.equal(byName(A, 'cl_run_tests').cat, 'harness');
  assert.ok(
    A.fns.filter((f) => /^cl_test_/.test(f.name)).every((f) => f.cat === 'harness'),
    'unit tests belong to the harness',
  );
  const sum = Object.values(A.cats).reduce((a, c) => a + c.size, 0);
  assert.equal(sum, A.text, 'categories cover all code');
  if (READELF) {
    const re = readelfFuncs(demoBytes('double', 'A|O2'));
    assert.deepEqual([A.fns.length, A.text], [re.n, re.bytes], 'functions and their bytes as readelf -sW');
  }
  const loop = A.loops.find((L) => L.fn.name === 'rms');
  assert.ok(loop && loop.incl > loop.dyn, 'loop cost includes the soft-float calls');
  const s = A.suggestions.find((x) => x.rule === 'loop-soft-double');
  assert.ok(s, 'soft double reported');
  assert.equal(s.fn, 'rms');
  assert.equal(s.impact, 'duży');
  assert.ok(s.line > 0 && /rms\.c$/.test(s.path));
  assert.ok(A.suggestions.some((x) => x.rule === 'size-soft-double'));
  assert.ok(
    !A.suggestions.some((x) => x.rule === 'size-ram-tables'),
    'benchmark data in harness builds is not flagged',
  );
});

test('demo build: 16-bit MAC loop on a DSP core suggests SMLAD', () => {
  const A = profiled(demo('q15', 'A|O2'));
  const s = A.suggestions.find((x) => x.rule === 'loop-q15');
  assert.ok(s, 'q15 rule');
  assert.equal(s.fn, 'dot_q15');
  const B = profiled(demo('q15', 'B|O2'));
  assert.ok(!B.suggestions.some((x) => x.rule === 'loop-q15'), 'variant with __SMLAD is not flagged');
});

test('demo builds: one natural loop per counted loop, hot lines inside it', () => {
  const A = profiled(demo('dot', 'A|O2'));
  // dot_f32 has one for loop; in this build it is one conditional backward branch (GNU objdump: bne back to the
  // unrolled body, the remainder is straight-line code)
  const loops = A.loops.filter((L) => L.fn.name === 'dot_f32' && L.dyn > 0);
  assert.equal(loops.length, 1);
  assert.ok(loops[0].ins.length > 1 && loops[0].depth === 1);
  const hot = A.lines.filter((l) => /kod\.c$/.test(l.path)).sort((a, b) => b.dyn - a.dyn)[0];
  assert.ok(hot && hot.dyn > 0 && hot.bytes > 0, 'per-line cycles and bytes');
  // kod.c line 5 is the body of the loop (acc += a[i] * b[i]): its cycles are part of the loop's cycles
  assert.equal(hot.line, 5);
  assert.ok(hot.dyn <= loops[0].dyn, `line ${hot.dyn} cycles, loop ${loops[0].dyn}`);
});

test('demo builds: a loop takes the line of its loop statement, also when entered in the middle', () => {
  // clang and GCC often enter a loop with a jump into its body (the test placed after the first statements);
  // the head is then the block that dominates the loop, reached by a forward fall-through from the latch
  const want = { dot: ['kod.c', 4], q15: ['q15.c', 6], clone: ['dsp.c', 4] };
  for (const [ex, [file, line]] of Object.entries(want))
    for (const key of Object.keys(CL.DEMO.examples[ex].builds)) {
      if (!key.startsWith('A|') || key.endsWith('_lto')) continue;
      const elf = demo(ex, key);
      const A = EA.analyze(elf, { core: CL.Timing.CORES[EA.coreIdFor(elf)] });
      const own = A.loops.filter((L) => L.line && path.basename(L.line.file) === file);
      assert.ok(own.length, `${ex} ${key}: loop found`);
      for (const L of own) assert.equal(L.line.line, line, `${ex} ${key}: loop at ${L.addr.toString(16)}`);
      const bodies = own.map((L) => L.ins.map((i) => i.addr).join(','));
      assert.equal(new Set(bodies).size, bodies.length, `${ex} ${key}: one loop per body`);
      for (const s of A.suggestions.filter((x) => /^loop-/.test(x.rule) && path.basename(x.path || '') === file))
        assert.equal(s.line, line, `${ex} ${key}: ${s.rule} at the loop line, as in the loop list`);
    }
});

test('demo builds: harness functions stay harness, no suggestion points into the harness, no loop runs through a return', () => {
  let loops = 0;
  for (const [ex, e] of Object.entries(CL.DEMO.examples))
    for (const key of Object.keys(e.builds)) {
      const elf = demo(ex, key);
      const A = EA.analyze(elf, { core: CL.Timing.CORES[EA.coreIdFor(elf)] });
      for (const f of A.fns)
        if (/^(cl_|Reset_Handler$)/.test(f.name)) assert.equal(f.cat, 'harness', `${ex} ${key}: ${f.name}`);
      for (const s of A.suggestions)
        assert.doesNotMatch(s.path || '', /cl_harness|cl_startup|cl_main|testy\.c/, `${ex} ${key}: ${s.rule}`);
      // a backward jump into a shared epilogue is not a loop: no loop body contains an unconditional return
      for (const L of A.loops) {
        loops++;
        const ret = L.ins.find((i) => i.br === 'ret' && i.cond < 0 && !(i.itc >= 0));
        assert.ok(!ret, `${ex} ${key}: loop at 0x${L.addr.toString(16)} in ${L.fn.name} runs through a return`);
      }
    }
  assert.ok(loops > 1000, `${loops} loops checked`);
});

test("function file from its own first line row: code inlined at the entry and the previous function's tail do not count", () => {
  const elf = {
    symbols: [{ name: 'cl_exit' }],
    funcs: [
      { name: 'Reset_Handler', addr: 0x100, size: 0x40 },
      { name: 'dot', addr: 0x140, size: 0x20 },
      { name: 'cl_test_a', addr: 0x160, size: 0x20 },
      { name: 'cl_test_b', addr: 0x180, size: 0x20 },
    ],
    lineFiles: ['/w/runtime/cl_startup.c', 'kod.c', 'testy.c'],
    // [address, file (-2: end of sequence), line, unit]
    lines: [
      // -flto: user code inlined at the very entry of Reset_Handler, its row comes last at that address
      [0x100, 0, 40, 0],
      [0x100, 1, 7, 0],
      [0x110, 0, 47, 0],
      [0x140, 1, 3, 0],
      [0x15c, 1, 9, 0],
      // one sequence for the whole program: the previous function's last line repeated at the end address
      [0x160, 1, 9, 0],
      [0x160, 2, 1, 0],
      [0x170, 2, 2, 0],
      // separate units: the previous unit's sequence ends here and GCC repeats its last row
      [0x180, -2, 0, 0],
      [0x180, 1, 9, 0],
      [0x180, 2, 5, 1],
      [0x1a0, -2, 0, 1],
    ],
    units: [],
    objects: [],
  };
  const fns = EA.classify(elf, {});
  const f = (n) => fns.find((x) => x.name === n);
  assert.deepEqual([f('Reset_Handler').cat, f('Reset_Handler').line], ['harness', 40]);
  assert.deepEqual([f('dot').cat, f('dot').path], ['user', 'kod.c']);
  assert.deepEqual([f('cl_test_a').cat, f('cl_test_a').path], ['harness', 'testy.c']);
  assert.deepEqual([f('cl_test_b').cat, f('cl_test_b').line], ['harness', 5]);
});

test('static estimate without a profile: nested loops weigh more, every function analysed', () => {
  const elf = demo('fir', 'A|O2');
  const A = EA.analyze(elf, { core: CL.Timing.CORES.m4, iters: 16 });
  assert.ok(!A.dynamic);
  for (const f of A.fns) assert.ok(f.est >= 0 && Number.isFinite(f.est), f.name);
  const fir = A.fns.find((f) => f.name === 'fir_f32');
  assert.equal(fir.cat, 'user');
  assert.equal(Math.max(...fir.loops.map((L) => L.depth)), 2, 'for k inside for i');
  // user guide: a bound from an argument takes the data size N. fir_f32 has both bounds (n, taps) from arguments,
  // so its body runs N² times: four times the N gives up to 16 times the cycles, over 8 when the N² body is at least
  // half of the cost at N = 16 (it is: the outer loop only stores y[i]). dot_f32 has one loop: at most four times.
  const est = (ex, fn, N) =>
    EA.analyze(demo(ex, 'A|O2'), { core: CL.Timing.CORES.m4, iters: N }).fns.find((f) => f.name === fn).est;
  const firRatio = est('fir', 'fir_f32', 64) / est('fir', 'fir_f32', 16),
    dotRatio = est('dot', 'dot_f32', 64) / est('dot', 'dot_f32', 16);
  assert.ok(firRatio > 8 && firRatio <= 16, `fir_f32 ×${firRatio}`);
  assert.ok(dotRatio > 2 && dotRatio <= 4, `dot_f32 ×${dotRatio}`);
});

// ---------------------------------------------------------------- ELFs built here (debug info with compile units)
function have(cmd) {
  return spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0;
}
const SRC = {
  'proj/Core/Src/main.c': `
int HAL_Toggle(int);
__attribute__((noinline)) static int clip(int v) { return v > 99 ? 99 : v; }
int process(int *x, int n, int d) {
  int s = 0;
  for (int i = 0; i < n; i++) s += clip(x[i] / d);
  return HAL_Toggle(s);
}
int main(void) { static int buf[8]; return process(buf, 8, 3); }
`,
  'proj/Drivers/STM32F4xx_HAL_Driver/Src/stm32f4xx_hal_gpio.c': `int HAL_Toggle(int v) { return v ^ 1; }`,
};
function buildTiny(cc, args, src, libs) {
  return CL.ELF.parseELF(fs.readFileSync(buildTinyFile(cc, args, src, libs)));
}
function buildTinyFile(cc, args, src, libs) {
  const dir = tmpDir('cl-elfan-');
  const files = [];
  for (const [rel, code] of Object.entries(src || SRC)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, code);
    files.push(rel);
  }
  const out = path.join(dir, 'tiny.elf');
  const r = spawnSync(cc, [...args, '-g', '-nostdlib', '-Wl,-e,main', '-o', out, ...files, ...(libs || [])], {
    cwd: dir,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
  return out;
}

const HAVE_CLANG = have('clang') && have('ld.lld');
test(
  'clang + lld: compile units, paths and rules on a linked ELF',
  { skip: !HAVE_CLANG && 'clang/ld.lld not available' },
  () => {
    const elf = buildTiny('clang', ['--target=arm-none-eabi', '-mcpu=cortex-m4', '-mthumb', '-O2', '-fuse-ld=lld']);
    assert.ok(elf.units.length >= 2, 'compile units read from .debug_info');
    assert.ok(elf.units.some((u) => /main\.c$/.test(u.name) && /clang/.test(u.producer)));
    const A = EA.analyze(elf, { core: CL.Timing.CORES.m4 });
    assert.equal(byName(A, 'process').cat, 'user');
    assert.equal(byName(A, 'HAL_Toggle').cat, 'hal');
    assert.ok(
      A.suggestions.some((s) => s.rule === 'loop-div' && s.fn === 'process'),
      'division in the loop',
    );
    assert.ok(
      A.suggestions.some((s) => s.rule === 'loop-call' && s.fn === 'process'),
      'small call in the loop',
    );
  },
);

const HAVE_GCC = have('arm-none-eabi-gcc');
test(
  'small call in a loop: only calls of functions up to 48 bytes, the size as nm -S gives it',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  (t) => {
    // user guide, table of rules: "BL do funkcji do 48 bajtów"; with GCC 14 clamp_a has 44 B and clamp_b 52 B
    const file = buildTinyFile('arm-none-eabi-gcc', ['-mcpu=cortex-m4', '-mthumb', '-O2'], {
      'call/calls.c': `#define BODY int r = v * 3 + w; if (r > 1000) r = 1000; if (r < -1000) r = -1000; r ^= w >> 3; r += (v & 7) * 5;
__attribute__((noinline)) int clamp_a(int v, int w) { BODY return r; }
__attribute__((noinline)) int clamp_b(int v, int w) { BODY r |= (v >> 2) & w; return r; }
int run_a(const int *x, int n) { int s = 0; for (int i = 0; i < n; i++) s += clamp_a(x[i], i); return s; }
int run_b(const int *x, int n) { int s = 0; for (int i = 0; i < n; i++) s += clamp_b(x[i], i); return s; }
int main(void) { static int b[8]; return run_a(b, 8) + run_b(b, 8); }`,
    });
    const nm = spawnSync('arm-none-eabi-nm', ['-S', file], { encoding: 'utf8' }).stdout;
    const size = (fn) => parseInt(nm.match(new RegExp(`^[0-9a-f]+ ([0-9a-f]+) T ${fn}$`, 'm'))[1], 16);
    const A = EA.analyze(CL.ELF.parseELF(fs.readFileSync(file)), { core: CL.Timing.CORES.m4 });
    for (const [caller, callee] of [
      ['run_a', 'clamp_a'],
      ['run_b', 'clamp_b'],
    ]) {
      const s = A.suggestions.find((x) => x.rule === 'loop-call' && x.fn === caller);
      assert.equal(!!s, size(callee) <= 48, `${callee}: ${size(callee)} B`);
      if (s) assert.match(s.why, new RegExp(`<code>${callee}</code> \\(${size(callee)} B kodu\\)`));
    }
    if (size('clamp_a') > 48 || size('clamp_b') <= 48) t.diagnostic('this GCC does not put the two sizes around 48 B');
  },
);
test(
  'GCC -O0: recorded options are reported for the whole build',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  () => {
    const elf = buildTiny('arm-none-eabi-gcc', ['-mcpu=cortex-m4', '-mthumb', '-O0']);
    assert.ok(elf.units.every((u) => /^GNU /.test(u.producer)));
    const A = EA.analyze(elf, { core: CL.Timing.CORES.m4 });
    assert.equal(byName(A, 'process').opt, 'O0');
    const s = A.suggestions.find((x) => x.rule === 'build-O0');
    assert.ok(s && s.impact === 'duży');
    assert.ok(!A.suggestions.some((x) => x.rule === 'loop-stack'), 'no per-loop noise when the build rule fires');
    const B = EA.analyze(buildTiny('arm-none-eabi-gcc', ['-mcpu=cortex-m4', '-mthumb', '-O2']), {
      core: CL.Timing.CORES.m4,
    });
    assert.ok(!B.suggestions.some((x) => x.rule === 'build-O0'));
  },
);

test(
  'clang -O0: options are not in the ELF, DWARF shows every variable in memory: build rule, no per-loop advice',
  { skip: !HAVE_CLANG && 'clang/ld.lld not available' },
  () => {
    const args = ['--target=arm-none-eabi', '-mcpu=cortex-m4', '-mthumb', '-fuse-ld=lld'];
    const A = EA.analyze(buildTiny('clang', [...args, '-O0']), { core: CL.Timing.CORES.m4 });
    const s = A.suggestions.find((x) => x.rule === 'build-O0-guess');
    assert.ok(s, 'unoptimised code recognised without recorded options');
    assert.match(s.why, /informacje debug/);
    assert.ok(!A.suggestions.some((x) => x.rule === 'loop-stack'), 'no stack advice for -O0 loops');
    const B = EA.analyze(buildTiny('clang', [...args, '-O2']), { core: CL.Timing.CORES.m4 });
    assert.ok(!B.suggestions.some((x) => x.rule === 'build-O0-guess'));
  },
);

// a counter kept on the stack inside a loop (as arm_wt_q15_fwt with GCC -Ofast): every register but SP is
// clobbered in the loop, so whatever lives across it stays in memory whatever the compiler version
const SPILL = {
  'wt/wt.c': `void fwt(const short *src, short *lo, unsigned n, unsigned c_len)
{
    for (unsigned k = 0; k < n; k++) {
        int acc = 0;
        unsigned cnt_b = c_len >> 2;
        while (cnt_b) {
            __asm volatile("" ::: "r0", "r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8", "r9", "r10", "r11", "r12", "lr", "memory");
            acc += src[2 * k + cnt_b];
            cnt_b--;
        }
        lo[k] = (short)(acc >> 4);
    }
}
short s[300], l[64];
int main(void) { fwt(s, l, 64, 16); return l[3]; }
`,
};
function checkSpill(elf) {
  const A = EA.analyze(elf, { core: CL.Timing.CORES[EA.coreIdFor(elf)] });
  const L = A.loops.find((x) => x.fn.name === 'fwt' && x.line && x.line.line === 6);
  assert.ok(L, 'the while loop in the loop list, at its line');
  const s = A.suggestions.find((x) => x.rule === 'loop-stack' && x.fn === 'fwt' && x.addr === L.addr);
  assert.ok(s, 'values of the loop kept on the stack');
  assert.equal(s.line, L.line.line, 'same line as in the loop list');
  const hl = s.asm.filter((r) => r.hl);
  assert.ok(hl.length >= 2, 'stack accesses listed');
  for (const r of hl) {
    assert.match(r.text, /\[sp(, #\d+)?\]/, 'highlighted rows are the stack accesses: ' + r.text);
    assert.ok(
      L.ins.some((i) => i.addr === r.addr),
      'inside the loop',
    );
  }
  const why = s.why.replace(/<[^>]+>/g, '');
  assert.match(why, /\[sp(, #\d+)?\]/, 'slots named by their address');
  assert.match(why, /tu r\d/, 'the temporary registers that carry the values');
  // a variable is named only where DWARF puts it on the stack
  const sv = EA.stackVars(
    elf,
    A.fns.find((f) => f.name === 'fwt'),
  );
  const cnt = sv.vars.find((v) => v.name === 'cnt_b');
  if (cnt && cnt.locs.some((l) => l.base === 13 || l.base === 'cfa' || l.base === 7)) assert.match(why, /cnt_b w \[sp/);
  else assert.doesNotMatch(why, /cnt_b/);
  return why;
}
test(
  'GCC -Ofast: a loop counter on the stack: its accesses, slot and line',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  () => {
    checkSpill(
      buildTiny(
        'arm-none-eabi-gcc',
        ['-mcpu=cortex-m4', '-mthumb', '-mfloat-abi=hard', '-mfpu=fpv4-sp-d16', '-Ofast'],
        SPILL,
      ),
    );
    checkSpill(buildTiny('arm-none-eabi-gcc', ['-mcpu=cortex-m0', '-mthumb', '-O2'], SPILL));
  },
);
test(
  'clang -O2: a loop counter on the stack is named from DWARF',
  { skip: !HAVE_CLANG && 'clang/ld.lld not available' },
  () => {
    const why = checkSpill(
      buildTiny('clang', ['--target=arm-none-eabi', '-mcpu=cortex-m4', '-mthumb', '-O2', '-fuse-ld=lld'], SPILL),
    );
    assert.match(why, /zmieniane w pętli[^;]*cnt_b w \[sp, #\d+\]/, 'the counter changes in every iteration');
  },
);

// ---------------------------------------------------------------- Armv8.1-M (Cortex-M55/M85) and core detection
test('Armv8.1-M low-overhead loops: decoding matches GNU objdump, LE/WLS semantics', () => {
  // arm-none-eabi-as -march=armv8.1-m.main+mve.fp+fp.dp; expected text from arm-none-eabi-objdump -d
  const hw = [
    0xf042, 0xc803, 0x1840, 0xf00f, 0xc803, 0xf043, 0xe001, 0x3801, 0xf00f, 0xc803, 0xf021, 0xe001, 0xecb0, 0x1f04,
    0xf01f, 0xc005, 0xf002, 0xc803, 0xbf00, 0xf01f, 0xc803, 0xf00f, 0xe001, 0xf02f, 0xc013, 0x4770,
  ];
  const bytes = new Uint8Array(hw.length * 2);
  hw.forEach((h, i) => ((bytes[2 * i] = h & 0xff), (bytes[2 * i + 1] = h >>> 8)));
  const base = 0x08000000;
  const mem = new CL.Thumb.Memory();
  mem.add(base, 0x1000, 'flash', true);
  mem.load(base, bytes);
  const list = CL.Thumb.disasm(mem, base, base + bytes.length, null);
  const at = (off) => list.find((i) => i.addr === base + off);
  const expect = [
    [0x00, 'wls', 0x0a],
    [0x06, 'le', 0x04],
    [0x0a, 'dls', -1],
    [0x10, 'le', 0x0e],
    [0x14, 'dlstp.32', -1],
    [0x1c, 'letp', 0x18],
    [0x20, 'wlstp.8', 0x2a],
    [0x26, 'letp', 0x24],
    [0x2a, 'lctp', -1],
    [0x2e, 'le', 0x0e],
  ];
  for (const [off, mn, tgt] of expect) {
    const ins = at(off);
    assert.equal(ins.mn, mn, '0x' + off.toString(16));
    if (tgt >= 0) assert.equal(ins.target, base + tgt, mn + ' target');
  }
  assert.equal(at(0x0a).ops, 'lr, r3');
  assert.equal(at(0x06).br, 'cb', 'LE with LR is a conditional backward branch');
  assert.equal(at(0x2e).br, 'b', 'LE without LR always loops');
  // LE: while LR > 1 decrement and branch back, so DLS LR = n runs the body n times
  const c = { r: new Uint32Array(16) };
  c.r[3] = 3;
  at(0x0a).x(c);
  let runs = 1;
  for (;;) {
    c.taken = false;
    at(0x10).x(c);
    if (!c.taken) break;
    runs++;
  }
  assert.equal(runs, 3);
  // WLS skips the loop when the count is 0
  const w = { r: new Uint32Array(16) };
  at(0x00).x(w);
  assert.ok(w.taken && w.nextPC === base + 0x0a);
});

test('core from .ARM.attributes: exact model, nearest model with a reason, or unknown', () => {
  const det = (attrs) => EA.detectCore({ attrs }, 'm4');
  assert.deepEqual(
    [det({ cpu: 'cortex-m4', arch: 'v7E-M', fp: 6, fpUse: 1 }).model, det({ cpu: 'Cortex-M4.fp' }).exact],
    ['m4', true],
  );
  assert.equal(det({ cpu: 'cortex-m0plus', arch: 'v6S-M' }).model, 'm0p');
  const m85 = det({ cpu: 'cortex-m85', arch: 'v8.1-M.main', fp: 8, mve: 2 });
  assert.deepEqual([m85.name, m85.model, m85.exact], ['Cortex-M85', 'm7', false]);
  assert.ok(m85.why && m85.limits.some((l) => /DLS|LE/.test(l)), 'says why and what is approximate');
  assert.ok(
    m85.limits.some((l) => /Helium/.test(l)),
    'vector timing is approximate on the M7 model',
  );
  const m55 = det({ cpu: 'cortex-m55', arch: 'v8.1-M.main', fp: 8, mve: 2 });
  assert.deepEqual([m55.name, m55.model, m55.exact, m55.limits], ['Cortex-M55', 'm55', true, []]);
  const m52 = det({ cpu: 'cortex-m52', arch: 'v8.1-M.main', mve: 1 });
  assert.deepEqual([m52.model, m52.exact], ['m55', false]);
  assert.equal(det({ cpu: '8.1-M.MAIN', arch: 'v8.1-M.main' }).model, 'm55', 'Armv8.1-M without a CPU name');
  const m23 = det({ cpu: 'cortex-m23', arch: 'v8-M.base' });
  assert.deepEqual([m23.model, m23.exact], ['m0p', false]);
  const archOnly = det({ cpu: '7E-M', arch: 'v7E-M' });
  assert.deepEqual([archOnly.model, archOnly.exact], ['m4', false]);
  assert.match(archOnly.why, /architektur/);
  const none = det({});
  assert.deepEqual([none.model, none.exact], ['m4', null]);
  assert.equal(det({ cpu: 'cortex-a7', profile: 'A' }).exact, false);
  assert.equal(EA.coreIdFor({ attrs: { cpu: 'cortex-m33', arch: 'v8-M.main' } }), 'm33');
});

test(
  'GCC -g0: global functions take the file of their neighbours, callbacks in user files are user code',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  () => {
    const dir = tmpDir('cl-elfan-g0-');
    const src = {
      'servo.c': `static int deg(int d) { return d * 11 + 500; }
int Servo_Init(int d) { return deg(d); }
int Servo_Step(int d) { return deg(d + 1); }
void HAL_TIM_PeriodElapsedCallback(void *h) { (void)h; }`,
      'mixer.c': `static int clampv(int v) { return v > 9 ? 9 : v; }
int Mix_Run(int v) { return clampv(v); }
int helper_two(int v) { return clampv(v) + 2; }`,
      'stm32f4xx_hal_tim.c': `static int tim_reg(int v) { return v | 4; }
int HAL_TIM_Base_Start(int v) { return tim_reg(v); }
__attribute__((weak)) void HAL_TIM_PeriodElapsedCallback(void *h) { (void)h; }`,
      'main.c': `int Servo_Init(int); int Servo_Step(int); int Mix_Run(int); int HAL_TIM_Base_Start(int);
int main(void) { return Servo_Init(1) + Servo_Step(2) + Mix_Run(3) + HAL_TIM_Base_Start(4); }`,
    };
    for (const [n, code] of Object.entries(src)) fs.writeFileSync(path.join(dir, n), code);
    const out = path.join(dir, 'g0.elf');
    const r = spawnSync(
      'arm-none-eabi-gcc',
      [
        '-mcpu=cortex-m4',
        '-mthumb',
        '-Os',
        '-g0',
        '-fno-inline',
        '-nostdlib',
        '-Wl,-e,main',
        '-o',
        out,
        ...Object.keys(src),
      ],
      { cwd: dir, encoding: 'utf8' },
    );
    assert.equal(r.status, 0, r.stderr);
    const fns = EA.classify(CL.ELF.parseELF(fs.readFileSync(out)), {});
    const f = (n) => fns.find((x) => x.name === n);
    // layout: deg Servo_Init Servo_Step HAL_TIM_PeriodElapsedCallback | clampv Mix_Run helper_two | tim_reg HAL_TIM_…
    assert.deepEqual(
      [f('Servo_Init').objFile, f('Servo_Init').objGuess, f('Servo_Init').cat],
      ['servo.c', 'name', 'user'],
    );
    assert.equal(f('Mix_Run').objFile, 'mixer.c', 'between two functions of mixer.c');
    assert.equal(f('helper_two').objFile, '', 'between mixer.c and a HAL file: no guess');
    assert.equal(f('HAL_TIM_Base_Start').cat, 'hal');
    const cb = f('HAL_TIM_PeriodElapsedCallback');
    assert.equal(cb.cat, 'user', 'HAL callback between two user files is user code');
    assert.match(cb.why, /servo\.c i mixer\.c/);
  },
);

test(
  'GCC for Cortex-M55: hardware loops become loops, the core is detected',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  (t) => {
    // a loop without calls: LR is free, so GCC 14 closes it with DLS/LE; GCC 13 (Ubuntu 24.04, CI) keeps a compare
    // and a branch. GNU objdump of the same file says which one this compiler made.
    const file = buildTinyFile('arm-none-eabi-gcc', ['-mcpu=cortex-m55', '-mthumb', '-mfloat-abi=hard', '-Os'], {
      'm55/sum.c': `int process(const int *x, int n) { int s = 0; for (int i = 0; i < n; i++) s += x[i] * 3 + (s >> 3); return s; }
int main(void) { static int b[16]; return process(b, 16); }`,
    });
    const elf = CL.ELF.parseELF(fs.readFileSync(file));
    const d = EA.detectCore(elf);
    assert.equal(d.name, 'Cortex-M55');
    assert.deepEqual([d.model, d.exact], ['m55', true]);
    assert.ok(d.feats.some((x) => /Helium/.test(x)));
    const A = EA.analyze(elf, { core: CL.Timing.CORES[d.model] });
    const p = byName(A, 'process');
    const gnu = spawnSync('arm-none-eabi-objdump', ['-d', file], { encoding: 'utf8' }).stdout || '';
    const lob = /\t(dls|wls)(tp\.\d+)?\t/.test(gnu);
    assert.equal(
      p.list.some((i) => /^(dls|wls)/.test(i.mn)),
      lob,
      lob ? 'loop start decoded as GNU objdump shows it' : 'no loop start where GNU objdump shows none',
    );
    if (!lob) {
      const v = spawnSync('arm-none-eabi-gcc', ['-dumpversion'], { encoding: 'utf8' }).stdout.trim();
      t.diagnostic(`GCC ${v} made no DLS/LE here: the loop is checked as an ordinary one`);
    }
    assert.ok(p.loops.length >= 1, lob ? 'loop closed by LE found' : 'loop found');
    assert.equal(A.unsup.unknown, 0);
  },
);

test('core from build attributes: GCC records only the architecture; FPv5 on Armv7E-M is a Cortex-M7', () => {
  const m = { cpu: '7E-M', arch: 'v7E-M', profile: 'M', fp: 8, fpUse: 0, vfpArgs: 1 };
  let d = EA.detectCore({ attrs: m });
  assert.deepEqual([d.name, d.model, d.exact], ['Cortex-M7', 'm7', true]);
  d = EA.detectCore({ attrs: Object.assign({}, m, { fpUse: 1 }) }); // -mfpu=fpv5-sp-d16 (STM32F746)
  assert.equal(d.model, 'm7');
  d = EA.detectCore({ attrs: Object.assign({}, m, { fp: 6, fpUse: 1 }) }, 'm7'); // FPv4-SP: Cortex-M4
  assert.deepEqual([d.model, d.exact], ['m4', false]);
  // without an FPU the ELF fits both: the core chosen in the settings decides
  d = EA.detectCore({ attrs: Object.assign({}, m, { fp: 0, fpUse: 0, vfpArgs: 0 }) }, 'm7');
  assert.deepEqual([d.model, d.exact], ['m7', false]);
  d = EA.detectCore({ attrs: { cpu: '6S-M', arch: 'v6S-M', profile: 'M' } }, 'm0p');
  assert.equal(d.model, 'm0p');
  d = EA.detectCore({ attrs: { cpu: '6S-M', arch: 'v6S-M', profile: 'M' } }, 'm33');
  assert.equal(d.model, 'm0', 'a core of another architecture is not used');
});

const FP_SRC = {
  'proj/Core/Src/main.c': `#include <stdint.h>
float sum64(const int64_t *x, int n) { float s = 0; for (int i = 0; i < n; i++) s += (float)x[i]; return s; }
double sum64d(const int64_t *x, int n) { double s = 0; for (int i = 0; i < n; i++) s += (double)x[i]; return s; }
double dsum(const double *x, int n) { double s = 0; for (int i = 0; i < n; i++) s += x[i] * 0.5; return s; }
int32_t dotq(const int16_t *a, const int16_t *b, int n) { int32_t s = 0; for (int i = 0; i < n; i++) s += a[i] * b[i]; return s; }
int main(void) {
  static int64_t b[8]; static double d[8]; static int16_t q[8];
  return (int)sum64(b, 8) + (int)sum64d(b, 8) + (int)dsum(d, 8) + dotq(q, q, 8);
}`,
};
test(
  'FPU use from the build attributes: int64 conversions, soft-float builds, M33 without DSP',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  () => {
    const run = (cpu, core) => {
      const elf = buildTiny('arm-none-eabi-gcc', [...cpu, '-mthumb', '-O2'], FP_SRC, ['-lgcc']);
      return { elf, A: EA.analyze(elf, { core: CL.Timing.CORES[core || EA.coreIdFor(elf)] }) };
    };
    const rules = (A, fn) => A.suggestions.filter((s) => s.fn === fn).map((s) => s.rule);
    // M4F: VCVT converts only 32-bit integers, so __aeabi_l2f is a call with the FPU; it is not "soft float"
    const { A } = run(['-mcpu=cortex-m4', '-mfloat-abi=hard', '-mfpu=fpv4-sp-d16']);
    assert.ok(rules(A, 'sum64').includes('loop-cvt64'));
    assert.ok(!rules(A, 'sum64').includes('loop-soft-float'), 'not: "the build uses -mfloat-abi=soft"');
    const sd = A.suggestions.find((s) => s.fn === 'dsum' && s.rule === 'loop-soft-double');
    assert.ok(sd && /tylko float/.test(sd.why));
    // M7 with FPv5-D16: double on the FPU; only the int64 conversion is a call
    let r = run(['-mcpu=cortex-m7', '-mfloat-abi=hard', '-mfpu=fpv5-d16']);
    assert.equal(EA.detectCore(r.elf).model, 'm7');
    assert.ok(rules(r.A, 'sum64d').includes('loop-cvt64'));
    assert.ok(!r.A.suggestions.some((s) => s.rule === 'loop-soft-double'));
    // M7 built soft-float, analysed on the M7 model: the FPU computes double, but this build does not use it
    r = run(['-mcpu=cortex-m7', '-mfloat-abi=soft'], 'm7');
    const sd7 = r.A.suggestions.find((s) => s.fn === 'dsum' && s.rule === 'loop-soft-double');
    assert.ok(sd7 && /nie używa FPU/.test(sd7.why) && !/tylko float/.test(sd7.why), sd7 && sd7.why);
    assert.ok(rules(r.A, 'sum64').includes('loop-soft-float'));
    // Cortex-M33 without the DSP extension: no SMLAD advice; the attribute decides
    r = run(['-mcpu=cortex-m33+nodsp', '-mfloat-abi=hard', '-mfpu=fpv5-sp-d16']);
    assert.equal(r.elf.attrs.dsp, 0);
    assert.ok(!rules(r.A, 'dotq').includes('loop-q15'));
    r.elf.attrs.dsp = 1;
    const B = EA.analyze(r.elf, { core: CL.Timing.CORES.m33 });
    assert.ok(rules(B, 'dotq').includes('loop-q15'), 'same code with Tag_DSP_extension');
  },
);

test('run-time ABI helper names (RTABI32 floating-point helpers, incl. compares that return flags)', () => {
  const S = EA.SOFT;
  for (const n of ['__aeabi_dadd', '__aeabi_cdcmple', '__aeabi_cdrcmple', '__aeabi_cdcmpeq', '__aeabi_d2f', '__adddf3'])
    assert.match(n, S.D);
  for (const n of ['__aeabi_fmul', '__aeabi_cfcmple', '__aeabi_cfrcmple', '__aeabi_cfcmpeq', '__aeabi_f2iz'])
    assert.match(n, S.F);
  for (const n of ['__aeabi_l2f', '__aeabi_ul2d', '__aeabi_f2lz', '__aeabi_d2ulz', '__floatdisf', '__fixunsdfdi'])
    assert.match(n, S.CVT64);
  for (const n of ['__aeabi_i2f', '__aeabi_d2iz', '__aeabi_f2d']) assert.doesNotMatch(n, S.CVT64);
  for (const n of ['__aeabi_uidiv', '__aeabi_idivmod', '__aeabi_uldivmod', '__udivmoddi4']) assert.match(n, S.DIV);
});

test('analysis in steps: the same result as analyze(), progress only grows, over 3 steps per function', () => {
  const elf = demo('fir', 'A|O2');
  const core = CL.Timing.CORES[EA.coreIdFor(elf)];
  const it = EA.analyzeSteps(elf, { core, iters: 16 });
  let r,
    last = -1,
    n = 0;
  for (;;) {
    r = it.next();
    if (r.done) break;
    assert.ok(r.value >= last && r.value < 6, `progress ${r.value} after ${last}`);
    last = r.value;
    n++;
  }
  assert.ok(n > 3 * elf.funcs.length, `${n} steps`);
  const p = EA.progressOf(last);
  assert.ok(p.pct > 90 && p.pct <= 100 && p.label, JSON.stringify(p));
  assert.deepEqual(EA.progressOf(0), { pct: 0, label: 'dekodowanie instrukcji' });
  const A = r.value,
    B = EA.analyze(demo('fir', 'A|O2'), { core, iters: 16 });
  const sum = (X) => ({
    fns: X.fns.map((f) => [f.name, f.cat, f.est, f.estIncl, f.nIns, f.loops.map((L) => [L.addr, L.est, L.perIter])]),
    lines: X.lines.map((l) => [l.key, l.est, l.bytes]),
    sugg: X.suggestions.map((s) => [s.rule, s.fn, s.title, s.why]),
  });
  assert.deepEqual(sum(A), sum(B));
});

test('memory of a large analysis: shared instruction texts and operands, no timer left in the instructions', () => {
  const elf = demo('cm_fft', Object.keys(CL.DEMO.examples.cm_fft.builds)[0]);
  const core = CL.Timing.CORES[EA.coreIdFor(elf)];
  const A = EA.analyze(elf, { core, iters: 16 });
  const all = A.fns.flatMap((f) => f.list);
  assert.ok(all.length > 1000);
  // Timer.stat keeps its record in the instruction: none is left (it kept the timers of every function alive)
  assert.ok(
    all.every((i) => i._st === null && i._stT === null),
    'no timer statistics in the instructions',
  );
  // analysed, never executed: no closure; texts, register lists and parsed operands shared between instructions
  assert.ok(all.every((i) => i.x === null));
  const byOps = new Map();
  for (const i of all) if (i._sx) (byOps.get(i.ops) || byOps.set(i.ops, []).get(i.ops)).push(i);
  const rep = [...byOps.values()].filter((l) => l.length > 1);
  assert.ok(rep.length > 50, 'repeated operand texts');
  for (const l of rep)
    assert.ok(
      l.every((i) => i._sx === l[0]._sx && Object.isFrozen(i._sx)),
      l[0].ops,
    );
  const lists = new Map();
  for (const i of all)
    if (i.ri.length) {
      const k = i.ri.join(',');
      if (!lists.has(k)) lists.set(k, i.ri);
      assert.equal(i.ri, lists.get(k), 'one copy of each register list');
    }
  // the instructions are cached per ELF: a second analysis (another core) uses the same objects
  const B = EA.analyze(elf, { core: CL.Timing.CORES.m7, iters: 16 });
  assert.equal(B.fns[0].list[0], A.fns[0].list[0]);
  // the emulator decodes its own instructions: they keep their closures
  const run = CL.Machine.run(elf, { core, maxIns: 2e5 });
  assert.ok(run.halted, 'the program still runs');
  // the loop timing used by the views leaves no timer either
  const L = A.loops.find((x) => x.ins.length > 2);
  EA.loopTiming(L.ins, core, 4);
  assert.ok(L.ins.every((i) => i._stT === null));
});

test(
  'double library on an FPU with double: pulled in with the int64 conversion, the advice says who calls it',
  { skip: !HAVE_GCC && 'arm-none-eabi-gcc not available' },
  () => {
    // libgcc keeps __aeabi_l2d in one object file with __adddf3, __aeabi_dsub…: nobody calls those on FPv5-D16
    const elf = buildTiny(
      'arm-none-eabi-gcc',
      ['-mcpu=cortex-m7', '-mthumb', '-O2', '-mfloat-abi=hard', '-mfpu=fpv5-d16'],
      FP_SRC,
      ['-lgcc'],
    );
    const A = EA.analyze(elf, { core: CL.Timing.CORES.m7 });
    const sz = A.suggestions.find((s) => s.rule === 'size-soft-double');
    assert.ok(sz, 'the library is in the program');
    assert.equal(sz.impact, 'mały');
    assert.match(sz.why, /liczy double sprzętowo/);
    assert.match(sz.why, /\(<code>__aeabi_l2d<\/code>\), którą wywołuje <code>[^<]*sum64d/);
    assert.doesNotMatch(sz.why, /Typowe źródła|stałe bez/);
    assert.match(sz.why, /^Program zawiera \d+ funkcj/);
  },
);
