'use strict';
// ELF parser (ui/js/emu/elf.js) on small hand-made ELF files: DWARF line programs and ARM build attributes.
// The parser is also compared with arm-none-eabi-readelf (-S, -s, -A, --debug-dump=decodedline) over the demo builds
// when readelf is installed.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

const ELF = CL.ELF;

/** Minimal ELF32 little-endian ARM file with the given non-alloc sections ({name: bytes}). */
function makeELF(secs) {
  const names = ['', ...Object.keys(secs), '.shstrtab'];
  let strtab = [];
  const nameOff = names.map((n) => {
    const o = strtab.length;
    strtab = strtab.concat([...Buffer.from(n)], [0]);
    return o;
  });
  const bodies = [Buffer.alloc(0), ...Object.values(secs).map((b) => Buffer.from(b)), Buffer.from(strtab)];
  let off = 52;
  const offs = bodies.map((b) => {
    const o = off;
    off += b.length;
    return o;
  });
  const shoff = (off + 3) & ~3;
  const out = Buffer.alloc(shoff + 40 * names.length);
  out.set([0x7f, 0x45, 0x4c, 0x46, 1, 1, 1], 0);
  out.writeUInt16LE(2, 16); // ET_EXEC
  out.writeUInt16LE(40, 18); // EM_ARM
  out.writeUInt32LE(1, 20);
  out.writeUInt32LE(shoff, 32);
  out.writeUInt16LE(52, 40);
  out.writeUInt16LE(32, 42);
  out.writeUInt16LE(40, 46);
  out.writeUInt16LE(names.length, 48);
  out.writeUInt16LE(names.length - 1, 50);
  bodies.forEach((b, i) => {
    out.set(b, offs[i]);
    const h = shoff + 40 * i;
    if (!i) return;
    out.writeUInt32LE(nameOff[i], h);
    out.writeUInt32LE(names[i] === '.ARM.attributes' ? 0x70000003 : names[i] === '.shstrtab' ? 3 : 1, h + 4);
    out.writeUInt32LE(offs[i], h + 16);
    out.writeUInt32LE(b.length, h + 20);
  });
  return new Uint8Array(out);
}
const cstr = (s) => [...Buffer.from(s), 0];
const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24];

/** DWARF 5 line program with file 0 = a.c, file 1 = b.c and a row that does not set the file register. */
function dwarf5Lines() {
  const hdr = [
    ...[2, 1, 1, -5 & 255, 14, 13], // min_inst 2, max_ops 1, default_is_stmt, line_base -5, line_range 14, opcode_base
    ...[0, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 1], // standard_opcode_lengths
    1, // directory_entry_format_count: (DW_LNCT_path, DW_FORM_string)
    1,
    0x08,
    1,
    ...cstr('/src'),
    2, // file_name_entry_format_count: path (string), directory_index (data1)
    1,
    0x08,
    2,
    0x0b,
    2,
    ...cstr('a.c'),
    0,
    ...cstr('b.c'),
    0,
  ];
  const prog = [
    ...[0, 5, 2, ...u32(0x08000100)], // DW_LNE_set_address
    13 + 8, // special opcode: line += 3, address += 0
    2, // DW_LNS_advance_pc 1 × min_inst
    1,
    ...[0, 1, 1], // DW_LNE_end_sequence
  ];
  const body = [5, 0, 4, 0, ...u32(hdr.length), ...hdr, ...prog];
  return [...u32(body.length), ...body];
}

test('DWARF 5 line program: the file register starts at 1, not at file 0 (DWARF 5, 6.2.2, Table 6.4)', () => {
  // special opcode 21: line += -5 + (21 - 13) % 14 = 3, address += 0 (DWARF 5, 6.2.5.1); arm-none-eabi-readelf
  // --debug-dump=decodedline on this file prints b.c line 4 at 0x8000100 and the end of the sequence at 0x8000102
  const elf = ELF.parseELF(makeELF({ '.debug_line': dwarf5Lines() }));
  const lf = ELF.lineFor(elf, 0x08000100);
  assert.ok(lf, 'row found');
  assert.equal(lf.file, '/src/b.c');
  assert.equal(lf.line, 4);
  assert.equal(ELF.lineFor(elf, 0x08000102), null, 'end of sequence');
});

// LineRows (addr, file, line, unit, row(i); file -2 ends a sequence) is the interface ui/js/app/elfan.js reads.
test('line table rows are kept in typed columns; a plain array of rows (older callers) reads the same', () => {
  const elf = ELF.parseELF(makeELF({ '.debug_line': dwarf5Lines() }));
  const L = elf.lines;
  assert.ok(L instanceof ELF.LineRows);
  assert.ok(L.addr instanceof Uint32Array && L.file instanceof Int32Array);
  assert.equal(L.length, 2);
  assert.deepEqual(L.row(0).slice(0, 3), [0x08000100, L.file[0], 4]);
  assert.equal(L.file[1], -2, 'end of sequence');
  // the same rows as arrays [addr, file, line, unit]
  const rows = [
    [0x100, 0, 7, 0],
    [0x110, 1, 9, 0],
    [0x120, -2, 0, 0],
    [0x200, 1, 2 ** 40, 0],
  ];
  const fake = { lines: rows, lineFiles: ['a.c', 'b.c'] };
  assert.deepEqual(ELF.lineFor(fake, 0x112), { file: 'b.c', line: 9, unit: 0 });
  assert.equal(ELF.lineFor(fake, 0x120), null);
  assert.equal(ELF.lineFor(fake, 0xff), null);
  // a value that does not fit the usual column type keeps its exact value
  assert.equal(ELF.lineFor(fake, 0x200).line, 2 ** 40);
  assert.equal(ELF.lineRows(fake), ELF.lineRows(fake), 'packed once');
  assert.equal(ELF.lineRows({ lines: null }), null);
});

/** .ARM.attributes with one file-scope subsection of the "aeabi" vendor. */
function attrSection(tags) {
  const sub = [1, ...u32(5 + tags.length), ...tags];
  const vend = [...cstr('aeabi'), ...sub];
  return [0x41, ...u32(4 + vend.length), ...vend];
}

test('build attributes: parameter types of tags the parser does not use (Addenda to the ABI, build attributes)', () => {
  const tags = [
    ...[67, ...cstr('2.09')], // Tag_conformance: NTBS
    // Tag_compatibility: ULEB128 flag + NTBS vendor; read as a plain number, the vendor ("T" is an even tag) would
    // shift the tags that follow and lose Tag_CPU_name
    ...[32, 1, ...cstr('TI')],
    ...[5, ...cstr('cortex-m33')], // Tag_CPU_name
    ...[65, 6, 17, 0], // Tag_also_compatible_with: NTBS (Tag_CPU_arch v8-M.mainline)
    ...[69, ...cstr('xyz')], // unknown odd tag above 32: NTBS
    ...[70, 0x81, 0x01], // even tag above 32 (Tag_MPextension_use of old addenda): ULEB128 (two bytes)
    ...[71, ...cstr('A')], // unknown odd tag: read as a number it would swallow the tag that follows
    ...[6, 17, 7, 0x4d, 10, 8, 27, 1, 28, 1, 46, 1, 48, 0],
  ];
  // arm-none-eabi-readelf -A and llvm-readelf --arch-specific read this section the same way (checked 2026-12-13:
  // compatibility flag 1, vendor TI; CPU_name cortex-m33): v8-M.mainline,
  // FPv5/FP-D16 for ARMv8 (8), HardFP_use SP only (1), VFP args in registers (1), DSP allowed, no MVE
  const at = ELF.parseELF(makeELF({ '.ARM.attributes': attrSection(tags) })).attrs;
  assert.equal(at.cpu, 'cortex-m33');
  assert.equal(at.arch, 'v8-M.main');
  assert.equal(at.profile, 'M');
  assert.equal(at.fp, 8);
  assert.equal(at.fpUse, 1);
  assert.equal(at.vfpArgs, 1);
  assert.equal(at.dsp, 1);
  assert.equal(at.mve, 0);
});

// The demo builds (clang, every core, -O0 to -Ofast, LTO) compared with arm-none-eabi-readelf, an independent parser:
// decoded line rows, function symbols, Tag_CPU_name and Tag_MVE_arch.
const READELF = spawnSync('arm-none-eabi-readelf', ['--version'], { stdio: 'ignore' }).status === 0;
test('demo builds: symbols, attributes and line rows agree with arm-none-eabi-readelf', { skip: !READELF }, () => {
  load(['demo_data.js']);
  const fs = require('fs');
  const os = require('os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-elf-'));
  const builds = [];
  for (const [ex, e] of Object.entries(CL.DEMO.examples))
    for (const [k, b64] of Object.entries(e.builds || {})) {
      const bytes = zlib.gunzipSync(Buffer.from(b64, 'base64'));
      const file = path.join(dir, `${builds.length}.elf`);
      fs.writeFileSync(file, bytes);
      builds.push({ name: `${ex}/${k}`, bytes, file });
    }
  // one readelf run per kind of dump for all builds; the output of each file starts with "File: <name>"
  const rd = (args) => {
    const out = spawnSync('arm-none-eabi-readelf', [...args, ...builds.map((b) => b.file)], { maxBuffer: 1 << 30 });
    const per = new Map();
    let cur = null;
    for (const l of out.stdout.toString().split('\n')) {
      const h = l.match(/^File: (\S+)$/);
      if (h) per.set(h[1], (cur = []));
      else if (cur) cur.push(l);
    }
    return per;
  };
  const decoded = rd(['--debug-dump=decodedline']);
  const symAttr = rd(['-s', '-W', '-A']);
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(decoded.size, builds.length);
  assert.equal(symAttr.size, builds.length);
  for (const { name, bytes, file } of builds) {
    const elf = ELF.parseELF(bytes);
    // decoded line rows (the last row at each address; a row at the end address of a sequence describes no code)
    const ref = new Map();
    for (const l of decoded.get(file)) {
      const m = l.match(/^(\S+)\s+(\d+|-)\s+(0x[0-9a-f]+)(?:\s+\d+)?\s*x?\s*$/);
      if (!m) continue;
      const a = parseInt(m[3], 16);
      if (m[2] === '-') ref.delete(a);
      else if (a >= 0x1000) ref.set(a, [path.basename(m[1]), +m[2]]);
    }
    assert.ok(ref.size > 10, `${name}: ${ref.size} line rows`);
    for (const [a, [file, line]] of ref) {
      const lf = ELF.lineFor(elf, a);
      assert.ok(lf, `${name} 0x${a.toString(16)}`);
      assert.deepEqual([path.basename(lf.file), lf.line], [file, line], `${name} 0x${a.toString(16)}`);
    }
    // function symbols: address without the Thumb bit, size
    const lines = symAttr.get(file);
    let funcs = 0;
    for (const l of lines) {
      const m = l.match(/^\s*\d+:\s+([0-9a-f]{8})\s+(\d+)\s+FUNC\s+\w+\s+\w+\s+\d+\s+(\S+)$/);
      if (!m) continue;
      funcs++;
      const s = elf.symbols.find((x) => x.name === m[3] && x.value === parseInt(m[1], 16));
      assert.ok(s, `${name} ${m[3]}`);
      assert.equal(s.addr, parseInt(m[1], 16) & ~1);
      assert.equal(s.size, +m[2]);
    }
    assert.ok(funcs > 3, `${name}: ${funcs} function symbols`);
    const A = lines.join('\n');
    const cpu = (A.match(/Tag_CPU_name: "(.*)"/) || [])[1] || '';
    assert.equal(elf.attrs.cpu, cpu, name);
    assert.equal(!!elf.attrs.mve, /Tag_MVE_arch: MVE/.test(A), name);
  }
});

// ---- damaged files

/** The first demo build as bytes (an ordinary GCC ELF with DWARF and attributes). */
function demoElf() {
  load(['demo_data.js']);
  const ex = Object.values(CL.DEMO.examples)[0];
  return new Uint8Array(zlib.gunzipSync(Buffer.from(Object.values(ex.builds)[0], 'base64')));
}

test('ELF: a segment or section of impossible size gives a readable error, not a RangeError', () => {
  const base = demoElf();
  const dv0 = new DataView(base.buffer, base.byteOffset);
  const phoff = dv0.getUint32(28, true),
    shoff = dv0.getUint32(32, true),
    shnum = dv0.getUint16(48, true);
  // PT_LOAD p_memsz = 2 GB: Machine.run used to fail allocating it ("Array buffer allocation failed")
  for (const v of [0x7fffffff, 0x80000000, 0xfffffff0]) {
    const u8 = Uint8Array.from(base);
    new DataView(u8.buffer).setUint32(phoff + 20, v, true);
    assert.throws(
      () => CL.ELF.parseELF(u8),
      (e) => e.constructor === Error && /Uszkodzony plik ELF/.test(e.message),
    );
  }
  // an allocated section without file contents (.bss) of 2 GB
  const u8 = Uint8Array.from(base);
  const dv = new DataView(u8.buffer);
  let done = false;
  for (let i = 0; i < shnum && !done; i++) {
    const o = shoff + 40 * i;
    if (dv.getUint32(o + 4, true) === 8 && dv.getUint32(o + 8, true) & 2) {
      dv.setUint32(o + 20, 0x80000000, true);
      done = true;
    }
  }
  assert.ok(done);
  assert.throws(() => CL.ELF.parseELF(u8), /Uszkodzony plik ELF: sekcja .* niemożliwy rozmiar/);
  // the unmodified file still loads and runs
  assert.ok(CL.ELF.parseELF(base).funcs.length > 0);
});

test('ELF: randomly damaged files give a Polish Error quickly (fuzzing, fixed seed)', () => {
  const base = demoElf();
  let seed = 7;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const t0 = Date.now();
  for (let it = 0; it < 400; it++) {
    let u8 = Uint8Array.from(base);
    if (it % 4 === 0) u8 = u8.subarray(0, Math.floor(rnd() * u8.length));
    else {
      const n = 1 + Math.floor(rnd() * 30);
      for (let k = 0; k < n; k++) {
        // half of the flips go to the headers (ELF header, program and section headers)
        const o =
          rnd() < 0.5
            ? Math.floor(rnd() * u8.length)
            : rnd() < 0.3
              ? Math.floor(rnd() * 52)
              : u8.length - 1 - Math.floor(rnd() * 1200);
        u8[o] = Math.floor(rnd() * 256);
      }
    }
    try {
      const elf = CL.ELF.parseELF(u8);
      CL.ELF.sizeStats(elf);
      for (const f of elf.funcs.slice(0, 10)) CL.ELF.lineFor(elf, f.addr);
    } catch (e) {
      assert.equal(e.constructor, Error, `iteration ${it}: ${e.stack}`);
      assert.match(e.message, /[ąćęłńóśźż]|ELF|plik/i, `iteration ${it}`);
    }
  }
  assert.ok(Date.now() - t0 < 5000, 'fuzzing took too long');
});
