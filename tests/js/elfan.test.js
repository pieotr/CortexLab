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
const { CL, load } = require('./helpers.js');

load(['app/elfan.js', 'demo_data.js']);
const EA = CL.ElfAn;

function demo(example, key) {
  return CL.ELF.parseELF(zlib.gunzipSync(Buffer.from(CL.DEMO.examples[example].builds[key], 'base64')));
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
    ['src/testy.c', 'harness'],
    ['libc_a-findfp.o', 'lib'],
  ];
  for (const [p, cat] of cases) assert.equal((EA.classifyPath(p) || { cat: 'none' }).cat, cat, p);
  assert.equal(EA.classifyPath('/home/a/proj/Core/Src/main.c'), null, 'own code matches no library rule');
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
  const loops = A.loops.filter((L) => L.fn.name === 'dot_f32' && L.dyn > 0);
  assert.ok(loops.length >= 1);
  for (const L of loops) assert.ok(L.ins.length > 1 && L.depth >= 1);
  const hot = A.lines.filter((l) => /kod\.c$/.test(l.path)).sort((a, b) => b.dyn - a.dyn)[0];
  assert.ok(hot && hot.dyn > 0 && hot.bytes > 0, 'per-line cycles and bytes');
  // a backward jump to a shared epilogue is not a loop
  for (const L of A.loops)
    assert.ok(!L.ins.some((i) => i.br === 'ret' && i.cond < 0 && !(i.itc >= 0)) || L.ins.length > 2);
});

test('static estimate without a profile: nested loops weigh more, every function analysed', () => {
  const elf = demo('fir', 'A|O2');
  const A = EA.analyze(elf, { core: CL.Timing.CORES.m4, iters: 16 });
  assert.ok(!A.dynamic);
  for (const f of A.fns) assert.ok(f.est >= 0 && Number.isFinite(f.est), f.name);
  const fir = A.fns.find((f) => f.cat === 'user' && f.loops.length);
  assert.ok(fir, 'user function with loops');
  const deep = fir.loops.reduce((a, L) => Math.max(a, L.depth), 0);
  assert.ok(deep >= 1);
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
function buildTiny(cc, args, src) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-elfan-'));
  const files = [];
  for (const [rel, code] of Object.entries(src || SRC)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, code);
    files.push(rel);
  }
  const out = path.join(dir, 'tiny.elf');
  const r = spawnSync(cc, [...args, '-g', '-nostdlib', '-Wl,-e,main', '-o', out, ...files], {
    cwd: dir,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
  return CL.ELF.parseELF(fs.readFileSync(out));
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
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-elfan-g0-'));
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
  () => {
    // a loop without calls: LR is free, so GCC closes it with DLS/LE
    const elf = buildTiny('arm-none-eabi-gcc', ['-mcpu=cortex-m55', '-mthumb', '-mfloat-abi=hard', '-Os'], {
      'm55/sum.c': `int process(const int *x, int n) { int s = 0; for (int i = 0; i < n; i++) s += x[i] * 3 + (s >> 3); return s; }
int main(void) { static int b[16]; return process(b, 16); }`,
    });
    const d = EA.detectCore(elf);
    assert.equal(d.name, 'Cortex-M55');
    assert.deepEqual([d.model, d.exact], ['m55', true]);
    assert.ok(d.feats.some((x) => /Helium/.test(x)));
    const A = EA.analyze(elf, { core: CL.Timing.CORES[d.model] });
    const p = byName(A, 'process');
    assert.ok(
      p.list.some((i) => i.mn === 'dls' || i.mn === 'wls'),
      'loop start decoded',
    );
    assert.ok(p.loops.length >= 1, 'loop closed by LE found');
    assert.equal(A.unsup.unknown, 0);
  },
);
