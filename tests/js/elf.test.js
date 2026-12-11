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
  const elf = ELF.parseELF(makeELF({ '.debug_line': dwarf5Lines() }));
  const lf = ELF.lineFor(elf, 0x08000100);
  assert.ok(lf, 'row found');
  assert.equal(lf.file, '/src/b.c');
  assert.equal(lf.line, 4);
  assert.equal(ELF.lineFor(elf, 0x08000102), null, 'end of sequence');
});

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
    ...[5, ...cstr('cortex-m33')], // Tag_CPU_name
    ...[32, 0, ...cstr('')], // Tag_compatibility: ULEB128 flag + NTBS vendor
    ...[65, 6, 17, 0], // Tag_also_compatible_with: NTBS (Tag_CPU_arch v8-M.mainline)
    ...[69, ...cstr('xyz')], // unknown odd tag above 32: NTBS
    ...[70, 0x81, 0x01], // unknown even tag above 32: ULEB128 (two bytes)
    ...[71, ...cstr('A')], // unknown odd tag: read as a number it would swallow the tag that follows
    ...[6, 17, 7, 0x4d, 10, 8, 27, 1, 28, 1, 46, 1, 48, 0],
  ];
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

// Same checks as the readelf comparison used in the audit, on the demo builds (GCC and clang, every core, LTO).
const READELF = spawnSync('arm-none-eabi-readelf', ['--version'], { stdio: 'ignore' }).status === 0;
test('demo builds: symbols, attributes and line rows agree with arm-none-eabi-readelf', { skip: !READELF }, () => {
  load(['demo_data.js']);
  const keys = [];
  for (const [ex, e] of Object.entries(CL.DEMO.examples))
    for (const k of Object.keys(e.builds || {})) if (/lto/.test(k)) keys.push([ex, k]);
  const fs = require('fs');
  const os = require('os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-elf-'));
  for (const [ex, k] of keys) {
    const bytes = zlib.gunzipSync(Buffer.from(CL.DEMO.examples[ex].builds[k], 'base64'));
    const f = path.join(dir, 'a.elf');
    fs.writeFileSync(f, bytes);
    const elf = ELF.parseELF(bytes);
    const rd = (args) => spawnSync('arm-none-eabi-readelf', [...args, f], { maxBuffer: 1 << 26 }).stdout.toString();
    // decoded line rows (the last row at each address; a row at the end address of a sequence describes no code)
    const ref = new Map();
    for (const l of rd(['--debug-dump=decodedline']).split('\n')) {
      const m = l.match(/^(\S+)\s+(\d+|-)\s+(0x[0-9a-f]+)(?:\s+\d+)?\s*x?\s*$/);
      if (!m) continue;
      const a = parseInt(m[3], 16);
      if (m[2] === '-') ref.delete(a);
      else if (a >= 0x1000) ref.set(a, [path.basename(m[1]), +m[2]]);
    }
    for (const [a, [file, line]] of ref) {
      const lf = ELF.lineFor(elf, a);
      assert.ok(lf, `${ex}/${k} 0x${a.toString(16)}`);
      assert.deepEqual([path.basename(lf.file), lf.line], [file, line], `${ex}/${k} 0x${a.toString(16)}`);
    }
    // function symbols: address without the Thumb bit, size
    for (const l of rd(['-s', '-W']).split('\n')) {
      const m = l.match(/^\s*\d+:\s+([0-9a-f]{8})\s+(\d+)\s+FUNC\s+\w+\s+\w+\s+\d+\s+(\S+)$/);
      if (!m) continue;
      const s = elf.symbols.find((x) => x.name === m[3] && x.value === parseInt(m[1], 16));
      assert.ok(s, `${ex}/${k} ${m[3]}`);
      assert.equal(s.addr, parseInt(m[1], 16) & ~1);
      assert.equal(s.size, +m[2]);
    }
    const A = rd(['-A']);
    const cpu = (A.match(/Tag_CPU_name: "(.*)"/) || [])[1] || '';
    assert.equal(elf.attrs.cpu, cpu, `${ex}/${k}`);
    assert.equal(!!elf.attrs.mve, /Tag_MVE_arch: MVE/.test(A), `${ex}/${k}`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});
