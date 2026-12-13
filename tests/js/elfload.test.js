'use strict';
// ELF files that users load themselves (ui/js/emu/elf.js, ui/js/app/elfan.js, Machine funcIndex): damaged and
// unusual headers, .ARM.attributes that do not advance, line sequences of code removed by --gc-sections with flash at
// 0, RAM functions, functions without st_size, "$" names that are not mapping symbols, compressed debug sections,
// sizes by placement, SDK paths, Armv7-A, split DWARF skeletons. Inputs are built here with the local compilers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

load(['app/elfan.js', 'demo_data.js']);
const ELF = CL.ELF,
  EA = CL.ElfAn;

function have(cmd) {
  return spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0;
}
const HAVE_GCC = have('arm-none-eabi-gcc') && have('arm-none-eabi-objcopy');
const HAVE_CLANG = have('clang') && have('ld.lld');
const NO_GCC = !HAVE_GCC && 'arm-none-eabi-gcc not available';

const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `${cmd} ${args.join(' ')}\n${r.stderr}`);
  return r;
};
const dirs = [];
test.after(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});
/** Builds the files in a new temporary folder (removed after the tests); returns the path of a.elf. */
function build(cc, args, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-elfload-'));
  dirs.push(dir);
  for (const [rel, code] of Object.entries(files)) fs.writeFileSync(path.join(dir, rel), code);
  const out = path.join(dir, 'a.elf');
  const src = Object.keys(files).filter((f) => !/\.ld$/.test(f));
  run(cc, [...args, '-o', out, ...src], dir);
  return out;
}
const parse = (file) => ELF.parseELF(new Uint8Array(fs.readFileSync(file)));
const byName = (A, name) => A.fns.find((f) => f.name === name || f.aliases.includes(name));

// vecInText: the vector table at the start of .text (one executable section from the flash origin)
const LINK = (
  flash,
  vecInText,
) => `MEMORY { FLASH (rx) : ORIGIN = ${flash}, LENGTH = 512K  RAM (rwx) : ORIGIN = 0x20000000, LENGTH = 128K }
ENTRY(Reset_Handler)
SECTIONS {
${vecInText ? '' : '  .isr_vector : { KEEP(*(.isr_vector)) } > FLASH\n'}  .text : { ${vecInText ? 'KEEP(*(.isr_vector)) ' : ''}*(.text*) *(.rodata*) } > FLASH
  .data : { *(.data*) *(.ramfunc*) } > RAM AT > FLASH
  .bss : { *(.bss*) *(COMMON) } > RAM
}
`;
// a vector table of non-const pointers (a writable section in flash), a function in RAM, code removed by gc-sections
const SRC = {
  'main.c': `volatile int sink;
extern int used_one(int);
void Reset_Handler(void);
__attribute__((section(".isr_vector"), used)) const void *vt[2] = {(void *)0x20010000u, Reset_Handler};
__attribute__((noinline)) int work(int n) { int s = 0; for (int i = 0; i < n; i++) s += i * i; return s; }
int tab[16] = {3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8, 9, 7, 9, 3};
__attribute__((section(".ramfunc"), noinline)) int ramfn(int x) { int s = 0; for (int i = 0; i < x; i++) s += tab[i & 15] * x; return s; }
int main(void) { sink = work(sink) + used_one(sink) + ramfn(sink & 15); return 0; }
void Reset_Handler(void) { main(); for (;;); }
`,
  'unused.c': `volatile int sink2;
int unused_big(int n) { int s = 0; for (int i = 0; i < n; i++) { s += i * 7; s ^= n; s -= 3; s *= 5; s += 11; } return s; }
int unused2(int n) { return n * 3 + sink2; }
int used_one(int n) { return n + 1; }
`,
};
const GCC_ARGS = (ld) => [
  '-mcpu=cortex-m4',
  '-mthumb',
  '-O2',
  '-g',
  '-nostdlib',
  '-nostartfiles',
  '-ffunction-sections',
  '-Wl,--gc-sections',
  '-Wl,--no-warn-rwx-segments',
  '-T',
  ld,
];
const cache = new Map();
/** The test program linked with flash at `flash` (GCC or clang + lld). */
function prog(flash, cc, vecInText) {
  const k = flash + cc + !!vecInText;
  if (!cache.has(k)) {
    const files = Object.assign({ 'link.ld': LINK(flash, vecInText) }, SRC);
    const args =
      cc === 'clang'
        ? [
            '--target=arm-none-eabi',
            '-mcpu=cortex-m4',
            '-mthumb',
            '-O2',
            '-g',
            '-nostdlib',
            '-ffunction-sections',
          ].concat(['-fuse-ld=lld', '-Wl,--gc-sections', '-Wl,-T,link.ld'])
        : GCC_ARGS('link.ld');
    cache.set(k, build(cc === 'clang' ? 'clang' : 'arm-none-eabi-gcc', args, files));
  }
  return cache.get(k);
}

// ---------------------------------------------------------------- header and section table
test(
  'damaged headers: Polish messages instead of RangeError/TypeError; .o and other ELF types are rejected',
  { skip: NO_GCC },
  () => {
    const good = fs.readFileSync(prog('0x08000000'));
    const elf = ELF.parseELF(new Uint8Array(good));
    const shoff = good.readUInt32LE(32);
    const patched = (fn) => {
      const b = Buffer.from(good);
      fn(b);
      return new Uint8Array(b);
    };
    const fails = (bytes, re, what) => {
      let err = null;
      try {
        ELF.parseELF(bytes);
      } catch (e) {
        err = e;
      }
      assert.ok(err, what + ': rejected');
      assert.ok(!(err instanceof RangeError) && !(err instanceof TypeError), `${what}: ${err && err.stack}`);
      assert.match(err.message, re, what);
    };
    fails(good.subarray(0, 16), /^Uszkodzony plik ELF: nagłówek jest ucięty/, 'cut to 16 B');
    fails(good.subarray(0, 40), /^Uszkodzony plik ELF: nagłówek jest ucięty/, 'cut to 40 B');
    fails(
      patched((b) => b.writeUInt16LE(1, 16)),
      /plik obiektowy \.o.*wczytaj zlinkowany plik \.elf/,
      'ET_REL',
    );
    fails(
      patched((b) => b.writeUInt16LE(3, 16)),
      /nie jest zlinkowany program \(e_type=3\)/,
      'ET_DYN',
    );
    fails(
      patched((b) => b.writeUInt32LE(0x7ffff000, 28)),
      /^Uszkodzony plik ELF: nagłówki programu/,
      'e_phoff',
    );
    fails(
      patched((b) => b.writeUInt32LE(0x7ffffff0, 32)),
      /^Uszkodzony plik ELF: tablica sekcji/,
      'e_shoff',
    );
    const symIdx = elf.sections.findIndex((s) => s.type === 2);
    fails(
      patched((b) => b.writeUInt32LE(999, shoff + 40 * symIdx + 24)),
      /nie wskazuje tablicy nazw/,
      'sh_link',
    );
    fails(
      patched((b) => b.writeUInt32LE(0x7ffff000, shoff + 40 * symIdx + 16)),
      /sekcja \.symtab wychodzi poza plik/,
      'symtab',
    );
    const phoff = good.readUInt32LE(28);
    fails(
      patched((b) => b.writeUInt32LE(0x01000000, phoff + 16)),
      /segment programu wychodzi poza plik/,
      'p_filesz',
    );
    // every cut of the file and random bytes after the header: a Polish error or a parsed file, never a crash
    for (let n = 52; n < good.length; n += Math.max(1, good.length >> 6))
      fails(good.subarray(0, n), /^(Uszkodzony|To )/, 'cut ' + n);
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) >>> 16) & 255;
    for (let k = 0; k < 20; k++) {
      const b = patched((x) => {
        for (let i = 52; i < x.length; i++) x[i] = rnd();
      });
      try {
        ELF.parseELF(b);
      } catch (e) {
        assert.ok(!(e instanceof RangeError) && !(e instanceof TypeError), e.stack);
      }
    }
    // the real .o: no longer read as if it were a program
    const dir = path.dirname(prog('0x08000000'));
    run('arm-none-eabi-gcc', ['-mcpu=cortex-m4', '-mthumb', '-O2', '-g', '-c', '-o', 'main.o', 'main.c'], dir);
    fails(new Uint8Array(fs.readFileSync(path.join(dir, 'main.o'))), /plik obiektowy \.o/, 'main.o');
  },
);

test('stripped ELF: a warning that functions cannot be recognised', { skip: NO_GCC }, () => {
  const f = prog('0x08000000');
  const out = f.replace(/\.elf$/, '_strip.elf');
  run('arm-none-eabi-objcopy', ['--strip-all', f, out]);
  const elf = parse(out);
  assert.equal(elf.funcs.length, 0);
  assert.ok(
    elf.warnings.some((w) => /bez tablicy symboli/.test(w)),
    elf.warnings.join('; '),
  );
  assert.deepEqual(parse(f).warnings, []);
});

// ---------------------------------------------------------------- .ARM.attributes
test(
  '.ARM.attributes: a zero length or zero padding ends the list instead of looping forever',
  { skip: NO_GCC, timeout: 20000 },
  () => {
    const good = fs.readFileSync(prog('0x08000000'));
    const elf = ELF.parseELF(new Uint8Array(good));
    const shoff = good.readUInt32LE(32);
    const idx = elf.sections.findIndex((s) => s.name === '.ARM.attributes');
    const { offset: o, size: sz } = elf.sections[idx];
    assert.equal(elf.attrs.arch, 'v7E-M');
    // outer length 0
    let b = Buffer.from(good);
    Buffer.from('A\0\0\0\0').copy(b, o);
    assert.equal(ELF.parseELF(new Uint8Array(b)).attrs.cpu, '');
    // "aeabi" with a Tag_Section subsection of size 0
    b = Buffer.from(good);
    const body = Buffer.concat([Buffer.from('aeabi\0'), Buffer.from([2, 0, 0, 0, 0])]);
    const len = Buffer.alloc(4);
    len.writeUInt32LE(4 + body.length);
    Buffer.concat([Buffer.from('A'), len, body, Buffer.alloc(sz)]).copy(b, o, 0, sz);
    assert.equal(ELF.parseELF(new Uint8Array(b)).attrs.cpu, '');
    // the real section followed by 4 zero bytes (readelf -A reads it): same attributes as without the padding
    b = Buffer.concat([good, good.subarray(o, o + sz), Buffer.alloc(4)]);
    b.writeUInt32LE(good.length, shoff + 40 * idx + 16);
    b.writeUInt32LE(sz + 4, shoff + 40 * idx + 20);
    assert.deepEqual(ELF.parseELF(new Uint8Array(b)).attrs, elf.attrs);
  },
);

test(
  '.debug_line with a damaged unit length or line_range: read quickly, the rest of the ELF stays',
  { skip: NO_GCC },
  () => {
    const good = fs.readFileSync(prog('0x08000000'));
    const elf = ELF.parseELF(new Uint8Array(good));
    const o = elf.byName['.debug_line'].offset;
    for (const [what, patch] of [
      ['unit_length 0x7fffffff', (b) => b.writeUInt32LE(0x7fffffff, o)],
      // DWARF 5: unit_length, version, address/segment size, header_length, then min_inst, max_ops, default_is_stmt,
      // line_base, line_range
      ['line_range 0', (b) => (b[o + 4 + 2 + 2 + 4 + 4] = 0)],
    ]) {
      const b = Buffer.from(good);
      patch(b);
      const t0 = Date.now();
      const bad = ELF.parseELF(new Uint8Array(b));
      assert.ok(Date.now() - t0 < 2000, what);
      assert.equal(bad.funcs.length, elf.funcs.length, what);
    }
  },
);

// ---------------------------------------------------------------- line sequences of removed code
for (const cc of ['gcc', 'clang'])
  test(
    `${cc}: line sequences of code removed by --gc-sections do not cover real code when flash starts at 0`,
    { skip: cc === 'gcc' ? NO_GCC : !HAVE_CLANG && 'clang/ld.lld not available' },
    () => {
      const at0 = parse(prog('0x00000000', cc)),
        at8 = parse(prog('0x08000000', cc)),
        // the sequences at 0 then start inside an executable section: only "no function symbol at 0" drops them
        atT = parse(prog('0x00000000', cc, true));
      assert.ok(!at0.funcs.some((f) => f.name === 'unused_big'), 'removed by the linker');
      assert.equal(atT.sections.find((x) => x.name === '.text').addr, 0);
      // every halfword of the real code keeps a row of its own source (main.c), none of unused.c
      for (const elf of [at0, at8, atT]) {
        const fns = elf.funcs.filter((x) => ['main', 'work', 'Reset_Handler'].includes(x.name));
        assert.ok(fns.length >= 2, fns.map((f) => f.name).join());
        for (const f of fns)
          for (let a = f.addr; a < f.addr + f.size; a += 2) {
            const lf = ELF.lineFor(elf, a);
            assert.match((lf && lf.file) || 'no row', /main\.c$/, `${f.name}+${a - f.addr}`);
          }
      }
      // the same categories and source files as the build at 0x08000000
      const key = (A) => A.fns.map((f) => [f.name, f.cat, path.basename(f.path || '')].join(' ')).sort();
      const core = CL.Timing.CORES.m4;
      assert.deepEqual(key(EA.analyze(at0, { core })), key(EA.analyze(at8, { core })));
      const rh = at0.funcs.find((f) => f.name === 'Reset_Handler'); // clang inlines main and removes it
      assert.equal(path.basename(ELF.lineFor(at0, rh.addr).file), 'main.c');
    },
  );

test(
  'code at address 0 with a function symbol (ITCM, flash at 0 without a vector table) keeps its lines',
  { skip: NO_GCC },
  () => {
    const f = build(
      'arm-none-eabi-gcc',
      ['-mcpu=cortex-m7', '-mthumb', '-O2', '-g', '-nostdlib', '-Wl,-e,first', '-T', 'l.ld'],
      {
        'l.ld': 'SECTIONS { .text 0 : { *(.text.first) *(.text*) } }',
        'first.c':
          '__attribute__((section(".text.first"))) int first(int x) { return x * 5 + 1; }\nint second(int x) { return first(x) + 2; }\n',
      },
    );
    const elf = parse(f);
    assert.equal(elf.funcs[0].name, 'first');
    assert.equal(elf.funcs[0].addr, 0);
    const lf = ELF.lineFor(elf, 0);
    assert.ok(lf && /first\.c$/.test(lf.file), JSON.stringify(lf));
  },
);

// ---------------------------------------------------------------- RAM functions, sizes by placement, profile index
test('function in RAM (.data, VMA ≠ LMA): analysed from its code, counted as .data, profiled', { skip: NO_GCC }, () => {
  const elf = parse(prog('0x08000000'));
  const fn = elf.funcs.find((f) => f.name === 'ramfn');
  assert.equal(fn.addr >>> 28, 2, 'runs from RAM');
  const A = EA.analyze(elf, { core: CL.Timing.CORES.m4 });
  const r = byName(A, 'ramfn');
  assert.equal(r.loops.length, 1, 'the loop of ramfn is found (the code is not read as zeros)');
  assert.ok(!r.list.some((i) => i.raw === 0), 'no zero halfwords in its disassembly');
  // sizes: .data holds ramfn (flash and RAM), the writable vector table stays in flash
  const st = ELF.sizeStats(elf);
  const sec = (n) => st.sections.find((s) => s.name === n);
  assert.equal(sec('.data').cat, 'data');
  assert.ok(elf.byName['.data'].flags & ELF.SHF_EXEC, 'GNU ld marks .data with .ramfunc executable');
  assert.ok(elf.byName['.isr_vector'].flags & ELF.SHF_WRITE, 'a table of non-const pointers is writable');
  assert.notEqual(sec('.isr_vector').cat, 'data');
  assert.equal(st.cat.data, elf.byName['.data'].size);
  assert.equal(st.ram, st.cat.data + st.cat.bss);
  assert.equal(st.flash, st.cat.text + st.cat.rodata + st.cat.data);
  // emulator profile: code in flash and in RAM; the function index of the profile covers the code of each region,
  // not the whole span from 0x08000000 to 0x20000000 (one entry per halfword there would take 0.8 GB)
  // (a freshly parsed file: EA.analyze above has already built the index of `elf`, so the run would not show it)
  const fresh = parse(prog('0x08000000'));
  // resident memory, not memoryUsage().arrayBuffers: Electron's Node (ELECTRON_RUN_AS_NODE) reports 0 for that
  const mem0 = process.memoryUsage().rss;
  const run = CL.Machine.run(fresh, { core: CL.Timing.CORES.m4, call: { name: 'main' }, maxIns: 1e5 });
  const grew = process.memoryUsage().rss - mem0;
  assert.equal(run.halted.kind, 'return');
  assert.ok(run.funcs.find((f) => f.name === 'ramfn').self > 0, 'cycles of ramfn are attributed to it');
  assert.ok(grew < 256e6, `the run took ${(grew / 1e6).toFixed(0)} MB more memory`);
});

test(
  'a global in .data (VMA ≠ LMA) that no code writes: the loop bound is its initial value from the flash copy',
  {
    skip: NO_GCC,
  },
  () => {
    // `count` lives in RAM (VMA) and its initial value 37 in flash (LMA, `AT > FLASH`); the startup code here does not
    // copy .data, so only the flash copy holds 37. The static analysis reads the value at the LMA (ELF: p_paddr of the
    // segment holding .data); the emulator run copies .data like a startup code would and runs the loop 37 times.
    const elf = parse(
      build('arm-none-eabi-gcc', GCC_ARGS('link.ld'), {
        'link.ld': LINK('0x08000000'),
        'main.c': `volatile int sink;
void Reset_Handler(void);
__attribute__((section(".isr_vector"), used)) const void *vt[2] = {(void *)0x20010000u, Reset_Handler};
int count = 37;
__attribute__((noinline)) int work(void) { int s = 0; for (int i = 0; i < count; i++) s += i ^ sink; return s; }
int main(void) { sink = work(); return 0; }
void Reset_Handler(void) { main(); for (;;); }
`,
      }),
    );
    const data = elf.byName['.data'];
    assert.ok(data.addr >>> 28 === 2 && data.lma >>> 24 === 8, 'count: VMA in RAM, LMA in flash');
    const A = EA.analyze(elf, { core: CL.Timing.CORES.m4, iters: 5 });
    const loops = byName(A, 'work').loops.filter((L) => L.trips && L.trips.entry > 0);
    assert.equal(loops.length, 1, JSON.stringify(byName(A, 'work').loops.map((L) => L.trips)));
    assert.deepEqual([loops[0].trips.kind, loops[0].trips.n], ['const', 37]);
    const run = CL.Machine.run(elf, { core: CL.Timing.CORES.m4, call: { name: 'work' }, maxIns: 1e5 });
    assert.equal(run.halted.kind, 'return');
    assert.equal(run.ret.r0, (36 * 37) / 2, 'sink = 0: the sum of 0 … 36');
  },
);

// ---------------------------------------------------------------- symbols
test(
  'functions without st_size reach the next symbol (without trailing data); "$" names that are not mapping symbols stay',
  { skip: NO_GCC },
  () => {
    const f = build('arm-none-eabi-gcc', ['-mcpu=cortex-m4', '-mthumb', '-O2', '-g', '-nostdlib', '-Wl,-e,main'], {
      'nosize.s': `  .syntax unified
  .thumb
  .text
  .global nosize
  .type nosize, %function
  .thumb_func
nosize:
  movs r1, #0
1:
  adds r1, r1, r0
  subs r0, r0, #1
  bne 1b
  mov r0, r1
  bx lr
  .align 2
  .word 0x12345678
  .global sized
  .type sized, %function
  .thumb_func
sized:
  bx lr
  .size sized, .-sized
`,
      'main.c': `extern int nosize(int);\nextern int sized(int);\nint work(int n) { return n * 3; }\nint main(void) { return nosize(work(3)) + sized(1); }\n`,
    });
    const out = f.replace(/\.elf$/, '_sub.elf');
    run('arm-none-eabi-objcopy', ['--redefine-sym', 'work=$Sub$$work', f, out]);
    const elf = parse(out);
    const ns = elf.funcs.find((x) => x.name === 'nosize');
    assert.ok(ns && ns.sizeGuess, 'nosize found');
    assert.equal(elf.symbols.find((x) => x.name === 'nosize').size, 0, 'the symbol keeps st_size 0');
    const d = elf.mapping.find((m) => m.kind === 'd' && m.addr > ns.addr);
    assert.equal(ns.addr + ns.size, d.addr, 'ends where the data ($d) begins');
    assert.ok(ns.size >= 12 && ns.size <= 14, String(ns.size));
    const A = EA.analyze(elf, { core: CL.Timing.CORES.m4 });
    assert.equal(byName(A, 'nosize').loops.length, 1);
    // armlink-style patch symbol: a function, not a mapping symbol
    const sub = elf.funcs.find((x) => x.name === '$Sub$$work');
    assert.ok(sub && sub.size > 0, 'function $Sub$$work');
    assert.ok(byName(A, '$Sub$$work'));
    assert.ok(elf.mapping.every((m) => 'atdx'.includes(m.kind)));
  },
);

// ---------------------------------------------------------------- compressed debug sections
test('zlib inflate matches node:zlib (stored, fixed and dynamic blocks) and rejects damaged streams', () => {
  let seed = 1;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) >>> 16) & 255;
  const text = Buffer.from('DW_TAG_subprogram DW_AT_name main.c '.repeat(3000));
  const random = Buffer.from(Array.from({ length: 70000 }, rnd));
  const inputs = [Buffer.alloc(0), Buffer.from('a'), text, random, Buffer.concat([random.subarray(0, 5000), text])];
  const opts = [
    { level: 0 },
    { level: 1 },
    { level: 9 },
    { strategy: zlib.constants.Z_FIXED },
    { strategy: zlib.constants.Z_HUFFMAN_ONLY },
    { strategy: zlib.constants.Z_RLE },
  ];
  for (const inp of inputs)
    for (const o of opts) {
      const z = zlib.deflateSync(inp, o);
      assert.deepEqual(Buffer.from(ELF.inflate(new Uint8Array(z), inp.length)), inp, JSON.stringify(o));
    }
  const z = zlib.deflateSync(text);
  assert.throws(() => ELF.inflate(new Uint8Array(z), text.length + 1), /rozmiar/);
  assert.throws(() => ELF.inflate(new Uint8Array(z.subarray(0, z.length >> 1)), text.length));
  assert.throws(() => ELF.inflate(new Uint8Array([0x78, 0x9c, 0xff, 0xff, 0xff]), 10));
});

test(
  'compressed debug sections: zlib (SHF_COMPRESSED, .zdebug) read like plain ones; zstd gives a clear warning',
  { skip: NO_GCC },
  () => {
    const f = prog('0x08000000');
    const plain = parse(f);
    const core = CL.Timing.CORES.m4;
    const key = (elf) => EA.analyze(elf, { core }).fns.map((x) => [x.name, x.cat, x.path, x.line, x.opt].join(' '));
    const ref = key(plain);
    for (const fmt of ['zlib', 'zlib-gnu']) {
      const out = f.replace(/\.elf$/, `_${fmt}.elf`);
      run('arm-none-eabi-objcopy', [`--compress-debug-sections=${fmt}`, f, out]);
      const elf = parse(out);
      assert.ok(
        elf.sections.some((s) => (fmt === 'zlib' ? s.flags & 0x800 : /^\.zdebug_/.test(s.name))),
        `${fmt}: compressed`,
      );
      assert.deepEqual(elf.lines, plain.lines, fmt);
      assert.deepEqual(elf.units, plain.units, fmt);
      assert.equal(elf.debugCompressed, '');
      assert.deepEqual(key(elf), ref, fmt);
    }
    // zstd: llvm-objcopy, or binutils built with zstd
    const out = f.replace(/\.elf$/, '_zstd.elf');
    const ok = ['llvm-objcopy', 'arm-none-eabi-objcopy'].some(
      (t) => spawnSync(t, ['--compress-debug-sections=zstd', f, out], { stdio: 'ignore' }).status === 0,
    );
    if (!ok) return;
    const elf = parse(out);
    assert.equal(elf.debugCompressed, 'zstd');
    assert.equal(elf.lines, null);
    assert.ok(elf.warnings.some((w) => /skompresowane sekcje debug \(zstd\).*--decompress-debug-sections/.test(w)));
    assert.equal(EA.analyze(elf, { core }).fns.length, plain.funcs.length, 'functions still analysed');
  },
);

// ---------------------------------------------------------------- categories, cores, split DWARF
test('SDK paths: pico-sdk, PlatformIO packages, Arduino core; Zephyr kernel but not an app inside the tree', () => {
  const cases = [
    ['/home/a/pico/pico-sdk/src/rp2_common/hardware_gpio/gpio.c', 'hal'],
    ['/home/a/.pico-sdk/sdk/2.1.1/src/rp2_common/pico_stdio/stdio.c', 'hal'],
    ['/home/a/pico-sdk/src/rp2_common/pico_float/float_aeabi.S', 'lib'],
    ['/home/a/pico-sdk/src/rp2_common/pico_divider/divider.S', 'lib'],
    ['/home/a/pico-sdk/lib/tinyusb/src/device/usbd.c', 'mw'],
    ['/home/a/.platformio/packages/framework-arduinoststm32/libraries/SrcWrapper/src/stm32/clock.c', 'hal'],
    ['C:\\Users\\a\\.platformio\\packages\\framework-espidf\\components\\log\\log.c', 'hal'],
    ['/home/a/.arduino15/packages/arduino/hardware/mbed_nano/4.0.0/cores/arduino/main.cpp', 'hal'],
    ['/home/a/zephyrproject/zephyr/kernel/sched.c', 'mw'],
    ['/home/a/zephyrproject/zephyr/drivers/serial/uart_stm32.c', 'mw'],
    ['/home/a/zephyrproject/zephyr/arch/arm/core/cortex_m/fault.c', 'mw'],
    ['/build/gcc/libgcc/crtstuff.c', 'lib'],
  ];
  for (const [p, cat] of cases) assert.equal((EA.classifyPath(p) || { cat: 'none' }).cat, cat, p);
  for (const p of [
    '/home/a/zephyrproject/zephyr/samples/basic/blinky/src/main.c',
    '/home/a/proj/src/zephyr_app.c',
    '/home/a/.platformio/packages/toolchain-gccarmnoneeabi/arm-none-eabi/include/sys/reent.h',
    '/home/a/projekt/src/main.c',
  ])
    assert.equal(EA.classifyPath(p), null, p);
  assert.equal(EA.classifyName(['__do_global_dtors_aux'], false).cat, 'lib');
  assert.equal(EA.classifyName(['_mainCRTStartup'], false).cat, 'lib');
});

test('Armv7-A ELF: named Armv7-A, not Armv7-M, and reported as not a Cortex-M', { skip: NO_GCC }, () => {
  const f = build('arm-none-eabi-gcc', ['-march=armv7-a', '-marm', '-O2', '-nostdlib', '-Wl,-e,main'], {
    'a.c': 'int f(int x) { return x * 3; }\nint main(void) { return f(2); }\n',
  });
  const d = EA.detectCore(parse(f), 'm4');
  assert.equal(d.feats[0], 'Armv7-A');
  assert.equal(d.name, 'Armv7-A');
  assert.match(d.why, /nie jest Cortex-M \(profil A\)/);
  assert.equal(EA.detectCore(parse(prog('0x08000000')), 'm4').feats[0], 'Armv7E-M');
});

test(
  'split DWARF (-gsplit-dwarf): the skeleton unit gives the build directory, the line program and the .dwo',
  { skip: NO_GCC },
  () => {
    const f = build(
      'arm-none-eabi-gcc',
      ['-mcpu=cortex-m4', '-mthumb', '-O2', '-gdwarf-5', '-gsplit-dwarf', '-nostdlib', '-Wl,-e,main'],
      {
        'a.c': 'int f(int x) { return x * 3; }\nint main(void) { return f(2); }\n',
      },
    );
    const elf = parse(f);
    assert.equal(elf.units.length, 1);
    const u = elf.units[0];
    assert.match(u.dwo, /\.dwo$/);
    assert.ok(u.compDir && u.stmtList >= 0);
    assert.ok(ELF.unitAt(elf, elf.funcs.find((x) => x.name === 'f').addr), 'unit of a function found by its lines');
  },
);

// ---------------------------------------------------------------- lookups used for every function
test('codeRanges (binary search over the mapping symbols) agrees with a linear scan on the demo builds', () => {
  const linear = (M, start, end) => {
    const out = [];
    let cur = 't',
      curStart = start;
    for (const m of M) {
      if (m.addr <= start) cur = m.kind;
      else break;
    }
    for (const m of M) {
      if (m.addr <= start || m.addr >= end) continue;
      if (m.kind !== cur) {
        if (cur === 't') out.push([curStart, m.addr]);
        cur = m.kind;
        curStart = m.addr;
      }
    }
    if (cur === 't') out.push([curStart, end]);
    if (!M.length) return [[start, end]];
    return out.filter((r) => r[1] > r[0]);
  };
  let n = 0;
  for (const e of Object.values(CL.DEMO.examples))
    for (const b64 of Object.values(e.builds || {}).slice(0, 6)) {
      const elf = ELF.parseELF(zlib.gunzipSync(Buffer.from(b64, 'base64')));
      for (const f of elf.funcs) {
        assert.deepEqual(ELF.codeRanges(elf, f.addr, f.addr + f.size), linear(elf.mapping, f.addr, f.addr + f.size));
        n++;
      }
    }
  assert.ok(n > 100);
});
