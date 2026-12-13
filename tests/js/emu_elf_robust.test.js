'use strict';
// ELF parser (ui/js/emu/elf.js) on damaged and unusual files. Expected behaviour from the ELF gABI ("Sections":
// extended section numbering, SHN_XINDEX, SHT_SYMTAB_SHNDX), DWARF 5 (6.2.4 line number program header, 7.4 DWARF64
// unit length), RFC 1951 (deflate: at most 258 bytes out of 2 bits) and the rule of the app: a damaged file gives a
// readable message or a warning, never a hang or gigabytes of memory.
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { CL, load } = require('./helpers.js');

const ELF = CL.ELF;
const cstr = (s) => [...Buffer.from(s, 'latin1'), 0];
const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24];

/** ELF32 ARM file with sections [{name, type, flags, addr, link, info, entsize, data}] after the null section and
 *  before .shstrtab (the last one). */
function makeELF(secs) {
  const all = [{ name: '' }, ...secs, { name: '.shstrtab', type: 3 }];
  let strtab = [];
  const nameOff = all.map((s) => {
    const o = strtab.length;
    strtab = strtab.concat(cstr(s.name));
    return o;
  });
  all[all.length - 1].data = strtab;
  let off = 52;
  const offs = all.map((s) => {
    off = (off + 3) & ~3;
    const o = off;
    off += s.data ? s.data.length : 0;
    return o;
  });
  const shoff = (off + 3) & ~3;
  const out = Buffer.alloc(shoff + 40 * all.length);
  out.set([0x7f, 0x45, 0x4c, 0x46, 1, 1, 1], 0);
  out.writeUInt16LE(2, 16);
  out.writeUInt16LE(40, 18);
  out.writeUInt32LE(1, 20);
  out.writeUInt32LE(shoff, 32);
  out.writeUInt16LE(52, 40);
  out.writeUInt16LE(32, 42);
  out.writeUInt16LE(40, 46);
  out.writeUInt16LE(all.length, 48);
  out.writeUInt16LE(all.length - 1, 50);
  all.forEach((s, i) => {
    if (!i) return;
    if (s.data) out.set(Buffer.from(s.data), offs[i]);
    const v = [nameOff[i], s.type || 1, s.flags || 0, s.addr || 0, offs[i], s.data ? s.data.length : s.size || 0];
    v.push(s.link || 0, s.info || 0, 4, s.entsize || 0);
    v.forEach((x, k) => out.writeUInt32LE(x >>> 0, shoff + 40 * i + 4 * k));
  });
  return { u8: new Uint8Array(out), shoff, count: all.length };
}

/** A function symbol table: .text at 0x08000000 (0x40 bytes), symbols f (0x08000001, size 0x10) and g. */
function withSymbols(gSize, gShndx) {
  const strtab = [0, ...cstr('f'), ...cstr('g')];
  const sym = (name, value, size, info, shndx) => [
    ...u32(name),
    ...u32(value),
    ...u32(size),
    info,
    0,
    shndx & 255,
    shndx >>> 8,
  ];
  const symtab = [
    ...new Array(16).fill(0),
    ...sym(1, 0x08000001, 0x10, 0x12, 1), // STB_GLOBAL, STT_FUNC
    ...sym(3, 0x08000021, gSize, 0x12, gShndx),
  ];
  return [
    { name: '.text', type: 1, flags: 6, addr: 0x08000000, data: new Array(0x40).fill(0) },
    { name: '.symtab', type: 2, link: 3, info: 1, entsize: 16, data: symtab },
    { name: '.strtab', type: 3, data: strtab },
  ];
}

test('extended section numbering: e_shnum = 0 and e_shstrndx = SHN_XINDEX take the values from section 0', () => {
  const { u8, shoff, count } = makeELF(withSymbols(0x10, 1));
  const ref = ELF.parseELF(u8.slice());
  const dv = new DataView(u8.buffer);
  dv.setUint16(48, 0, true); // e_shnum = 0: the count is in sh_size of section 0
  dv.setUint32(shoff + 20, count, true);
  dv.setUint16(50, 0xffff, true); // e_shstrndx = SHN_XINDEX: the index is in sh_link of section 0
  dv.setUint32(shoff + 24, count - 1, true);
  const elf = ELF.parseELF(u8);
  assert.deepEqual(
    elf.sections.map((s) => s.name),
    ref.sections.map((s) => s.name),
  );
  assert.deepEqual(
    elf.sections.map((s) => s.name),
    ['', '.text', '.symtab', '.strtab', '.shstrtab'],
  );
  assert.deepEqual(
    elf.funcs.map((f) => f.name),
    ['f', 'g'],
  );
});

test('a symbol with st_shndx = SHN_XINDEX takes its section from SHT_SYMTAB_SHNDX', () => {
  const secs = withSymbols(0x10, 0xffff);
  // SHT_SYMTAB_SHNDX (18): one word per symbol, sh_link = the symbol table (section 2)
  secs.push({ name: '.symtab_shndx', type: 18, link: 2, entsize: 4, data: [...u32(0), ...u32(0), ...u32(1)] });
  const elf = ELF.parseELF(makeELF(secs).u8);
  const g = elf.funcs.find((f) => f.name === 'g');
  assert.ok(g, 'g is a function of .text');
  assert.equal(g.addr, 0x08000020);
});

test('a function symbol larger than its section is cut to the section, with a warning', () => {
  const elf = ELF.parseELF(makeELF(withSymbols(0xffffffff, 1)).u8);
  const g = elf.funcs.find((f) => f.name === 'g');
  assert.ok(g);
  assert.equal(g.addr + g.size, 0x08000040, 'ends with .text');
  assert.ok(
    elf.warnings.some((w) => /funkcje większe niż ich sekcja albo spoza niej \(1\)/.test(w)),
    elf.warnings.join('; '),
  );
});

test('a real build with a damaged st_size analyses quickly instead of taking gigabytes', () => {
  load(['demo_data.js']);
  const ex = Object.values(CL.DEMO.examples).find((e) => e.builds && Object.keys(e.builds).length);
  const key = Object.keys(ex.builds)[0];
  const u8 = new Uint8Array(zlib.gunzipSync(Buffer.from(ex.builds[key], 'base64')));
  const elf0 = ELF.parseELF(u8);
  const symtab = elf0.sections.find((s) => s.type === 2);
  const strtab = elf0.sections[symtab.link];
  const dv = new DataView(u8.buffer, u8.byteOffset);
  let hit = 0;
  for (let o = symtab.offset + 16; o < symtab.offset + symtab.size; o += 16) {
    if ((u8[o + 12] & 15) !== 2 || !dv.getUint32(o + 8, true)) continue;
    const name = Buffer.from(u8.subarray(strtab.offset + dv.getUint32(o, true)))
      .toString('latin1')
      .split('\0')[0];
    if (name !== 'main') continue;
    dv.setUint32(o + 8, 0xffffffff, true);
    hit++;
  }
  assert.equal(hit, 1, 'main found');
  const t0 = Date.now();
  const elf = ELF.parseELF(u8);
  for (const f of elf.funcs) {
    const sec = elf.sections.find((s) => s.flags & 2 && f.addr >= s.addr && f.addr < s.addr + s.size);
    assert.ok(sec && f.addr + f.size <= sec.addr + sec.size, f.name);
  }
  const run = CL.Machine.run(elf, { core: CL.Timing.CORES.m4, maxIns: 2e5 });
  assert.ok(run.halted);
  assert.ok(Date.now() - t0 < 20000);
});

/** DWARF 4 line program: include directory `dir`, files a.c and b.c in it, one row in file 2 (b.c), line 7. */
function dwarf4Lines(dir) {
  const hdr = [
    ...[2, 1, 1, -5 & 255, 14, 13], // min_inst 2, max_ops 1, default_is_stmt, line_base -5, line_range 14, opcode_base
    ...[0, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 1], // standard_opcode_lengths
    ...cstr(dir), // include_directories
    0,
    ...[...cstr('a.c'), 1, 0, 0], // file_names: name, directory index, mtime, length
    ...[...cstr('b.c'), 1, 0, 0],
    0,
  ];
  const prog = [
    ...[0, 5, 2, ...u32(0x08000100)], // DW_LNE_set_address
    ...[4, 2], // DW_LNS_set_file 2 (b.c)
    ...[3, 6], // DW_LNS_advance_line +6: line 7
    1, // DW_LNS_copy
    ...[2, 1], // DW_LNS_advance_pc
    ...[0, 1, 1], // DW_LNE_end_sequence
  ];
  const body = [4, 0, ...u32(hdr.length), ...hdr, ...prog];
  return [...u32(body.length), ...body];
}

test('DWARF 4 line header: a directory name that is not UTF-8 does not shift the file names after it', () => {
  // "ł" in CP1250 is the single byte 0xB3; decoded as UTF-8 it becomes U+FFFD (3 bytes when encoded again)
  const elf = ELF.parseELF(makeELF([{ name: '.debug_line', data: dwarf4Lines('C:/src\xb3x') }]).u8);
  const lf = ELF.lineFor(elf, 0x08000100);
  assert.ok(lf, 'row found: ' + elf.lineError);
  assert.match(lf.file, /b\.c$/);
  assert.equal(lf.line, 7);
});

/** DWARF 5 unit whose file entry format uses an unknown form: the unit cannot be read. */
function badUnit() {
  const hdr = [2, 1, 1, -5 & 255, 14, 13, ...[0, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 1], 1, 1, 0x7e, 1, 0, 0, 0];
  const body = [5, 0, 4, 0, ...u32(hdr.length), ...hdr, 1];
  return [...u32(body.length), ...body];
}

test('.debug_line: a damaged or DWARF64 unit is skipped, the other units keep their lines, with a warning', () => {
  // DWARF64 unit (initial length 0xffffffff + 64-bit length) of 4 bytes, then a damaged unit, then a good one
  const dwarf64 = [...u32(0xffffffff), ...u32(4), ...u32(0), 5, 0, 4, 0];
  const data = [...dwarf64, ...badUnit(), ...dwarf4Lines('/src')];
  const elf = ELF.parseELF(makeELF([{ name: '.debug_line', data }]).u8);
  const lf = ELF.lineFor(elf, 0x08000100);
  assert.ok(lf, 'row of the good unit: ' + elf.lineError);
  assert.equal(lf.file, '/src/b.c');
  assert.equal(lf.line, 7);
  assert.ok(
    elf.warnings.some((w) => /\.debug_line, 2 jednostki\)/.test(w)),
    elf.warnings.join('; '),
  );
});

test('zlib section declaring an impossible size is refused before the buffer is allocated', () => {
  const z = zlib.deflateSync(Buffer.from('abc'));
  assert.throws(() => ELF.inflate(z, 0x30000000), /za duża sekcja/);
  assert.deepEqual([...ELF.inflate(z, 3)], [...Buffer.from('abc')]);
});

test('a loadable segment past the end of the 4 GB address space is reported as damaged', () => {
  const { u8 } = makeELF([{ name: '.text', type: 1, flags: 6, addr: 0x08000000, data: [0, 0, 0, 0] }]);
  // add one program header (in a copy with room for it)
  const out = new Uint8Array(u8.length + 32);
  out.set(u8);
  const dv = new DataView(out.buffer);
  const ph = u8.length;
  dv.setUint32(28, ph, true);
  dv.setUint16(44, 1, true);
  [1, 52, 0x20000000, 0xfffffff0, 0x20, 0x20, 6, 4].forEach((v, k) => dv.setUint32(ph + 4 * k, v >>> 0, true));
  // p_filesz 0x20 from offset 52 fits in the file, p_paddr + p_filesz = 0x1_0000_0010
  assert.throws(() => ELF.parseELF(out), /Uszkodzony plik ELF: segment programu ma niemożliwy rozmiar lub adres/);
});

test('a function symbol moved to 0xFFFFFFFE: left out, and the run does not try to allocate gigabytes', () => {
  // found by fuzzing: st_value 0xfffffffe in .text made a negative address in Machine's function table, which merged
  // with the flash cluster into a table of 2 billion entries (RangeError: Array buffer allocation failed)
  load(['demo_data.js']);
  const ex = Object.values(CL.DEMO.examples).find((e) => e.builds && Object.keys(e.builds).length);
  const u8 = new Uint8Array(zlib.gunzipSync(Buffer.from(ex.builds[Object.keys(ex.builds)[0]], 'base64')));
  const elf0 = ELF.parseELF(u8);
  const symtab = elf0.sections.find((s) => s.type === 2);
  const dv = new DataView(u8.buffer, u8.byteOffset);
  let o = symtab.offset + 16;
  while (
    (u8[o + 12] & 15) !== 2 ||
    !dv.getUint32(o + 8, true) ||
    !(elf0.sections[dv.getUint16(o + 14, true)].flags & 2)
  )
    o += 16;
  dv.setUint32(o + 4, 0xfffffffe, true);
  const elf = ELF.parseELF(u8);
  assert.equal(elf.funcs.length, elf0.funcs.length - 1);
  assert.ok(elf.funcs.every((f) => f.addr < 0x80000000));
  assert.ok(
    elf.warnings.some((w) => /spoza niej \(1\)/.test(w)),
    elf.warnings.join('; '),
  );
  const r = CL.Machine.run(elf, { core: CL.Timing.CORES.m4, maxIns: 2e5 });
  assert.ok(r.halted);
});
