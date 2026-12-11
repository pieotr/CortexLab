/* CortexLab — parser ELF32 (ARM) + symbole + linie DWARF (v2–v5) + statystyki rozmiaru */
(function (CL) {
  'use strict';

  const SHF_WRITE = 1,
    SHF_ALLOC = 2,
    SHF_EXEC = 4;
  const SHT_SYMTAB = 2,
    SHT_NOBITS = 8;

  function cstrAt(u8, off) {
    let e = off;
    while (e < u8.length && u8[e]) e++;
    return new TextDecoder().decode(u8.subarray(off, e));
  }

  function parseELF(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (u8[0] !== 0x7f || u8[1] !== 0x45 || u8[2] !== 0x4c || u8[3] !== 0x46) throw new Error('To nie jest plik ELF');
    if (u8[4] !== 1) throw new Error('Obsługiwany jest tylko ELF32 (ARM Cortex-M)');
    if (u8[5] !== 1) throw new Error('Obsługiwany jest tylko little-endian');
    const machine = dv.getUint16(18, true);
    if (machine !== 40) throw new Error('ELF nie jest dla ARM (e_machine=' + machine + ')');
    const entry = dv.getUint32(24, true),
      phoff = dv.getUint32(28, true),
      shoff = dv.getUint32(32, true),
      eflags = dv.getUint32(36, true);
    const phentsize = dv.getUint16(42, true),
      phnum = dv.getUint16(44, true),
      shentsize = dv.getUint16(46, true),
      shnum = dv.getUint16(48, true),
      shstrndx = dv.getUint16(50, true);
    const segments = [];
    for (let i = 0; i < phnum; i++) {
      const o = phoff + i * phentsize;
      segments.push({
        type: dv.getUint32(o, true),
        offset: dv.getUint32(o + 4, true),
        vaddr: dv.getUint32(o + 8, true),
        paddr: dv.getUint32(o + 12, true),
        filesz: dv.getUint32(o + 16, true),
        memsz: dv.getUint32(o + 20, true),
        flags: dv.getUint32(o + 24, true),
      });
    }
    const sections = [];
    for (let i = 0; i < shnum; i++) {
      const o = shoff + i * shentsize;
      sections.push({
        idx: i,
        nameOff: dv.getUint32(o, true),
        type: dv.getUint32(o + 4, true),
        flags: dv.getUint32(o + 8, true),
        addr: dv.getUint32(o + 12, true),
        offset: dv.getUint32(o + 16, true),
        size: dv.getUint32(o + 20, true),
        link: dv.getUint32(o + 24, true),
        info: dv.getUint32(o + 28, true),
        entsize: dv.getUint32(o + 36, true),
      });
    }
    if (shstrndx < sections.length) {
      const ss = sections[shstrndx];
      for (const s of sections) s.name = cstrAt(u8, ss.offset + s.nameOff);
    }
    const byName = {};
    for (const s of sections) byName[s.name] = s;
    // LMA for sections (from segments)
    for (const s of sections) {
      s.lma = s.addr;
      if (s.flags & SHF_ALLOC)
        for (const p of segments) {
          if (p.type === 1 && s.addr >= p.vaddr && s.addr < p.vaddr + Math.max(p.memsz, 1) && s.type !== SHT_NOBITS) {
            s.lma = (p.paddr + (s.addr - p.vaddr)) >>> 0;
            break;
          }
        }
    }
    // symbols
    const symbols = [],
      mapping = [];
    const symtab = sections.find((s) => s.type === SHT_SYMTAB);
    if (symtab) {
      const strtab = sections[symtab.link];
      const n = symtab.size / 16;
      // STT_FILE names the source of the local symbols that follow it (globals come after all locals)
      let curFile = '';
      for (let i = 1; i < n; i++) {
        const o = symtab.offset + i * 16;
        const name = cstrAt(u8, strtab.offset + dv.getUint32(o, true));
        const value = dv.getUint32(o + 4, true),
          size = dv.getUint32(o + 8, true),
          info = u8[o + 12],
          shndx = dv.getUint16(o + 14, true);
        const type = info & 15,
          bind = info >>> 4;
        if (type === 4) {
          curFile = name;
          continue;
        }
        if (bind !== 0) curFile = '';
        if (name.startsWith('$')) {
          mapping.push({ addr: value & ~1, kind: name[1], shndx });
          continue;
        }
        if (!name) continue;
        symbols.push({
          name,
          value,
          addr: (type === 2 ? value & ~1 : value) >>> 0,
          size,
          type,
          bind,
          shndx,
          section: sections[shndx] ? sections[shndx].name : '',
          file: curFile,
        });
      }
    }
    mapping.sort((a, b) => a.addr - b.addr);
    const funcs = symbols
      .filter((s) => s.type === 2 && s.size > 0 && s.shndx > 0 && s.shndx < 0xff00)
      .sort((a, b) => a.addr - b.addr);
    // dedupe aliases (same address)
    const fdedup = [];
    for (const f of funcs) {
      const last = fdedup[fdedup.length - 1];
      if (last && last.addr === f.addr) {
        (last.aliases = last.aliases || []).push(f.name);
        continue;
      }
      fdedup.push(f);
    }
    const objects = symbols.filter((s) => s.type === 1);
    const elf = {
      u8,
      entry,
      eflags,
      segments,
      sections,
      byName,
      symbols,
      funcs: fdedup,
      objects,
      mapping,
      lines: null,
      lineFiles: [],
    };
    try {
      parseLines(elf);
    } catch (e) {
      elf.lineError = String(e.message || e);
    }
    try {
      elf.units = parseUnits(elf);
    } catch (e) {
      elf.units = [];
    }
    elf.attrs = parseAttrs(elf);
    return elf;
  }

  function sectionBytes(elf, name) {
    const s = elf.byName[name];
    if (!s || s.type === SHT_NOBITS) return null;
    return elf.u8.subarray(s.offset, s.offset + s.size);
  }

  // ---------------------------------------------------------------- ARM build attributes (cpu name, fp)
  function parseAttrs(elf) {
    const s = elf.byName['.ARM.attributes'];
    if (!s) return {};
    const b = elf.u8.subarray(s.offset, s.offset + s.size);
    const out = {};
    try {
      if (b[0] !== 0x41) return out;
      let p = 1;
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
      while (p < b.length) {
        const len = dv.getUint32(p, true);
        const end = p + len;
        p += 4;
        const vendor = cstrAt(b, p);
        p += vendor.length + 1;
        if (vendor !== 'aeabi') {
          p = end;
          continue;
        }
        while (p < end) {
          const tag = b[p++];
          const slen = dv.getUint32(p, true);
          const send = p - 1 + slen;
          p += 4;
          if (tag !== 1) {
            p = send;
            continue;
          }
          while (p < send) {
            let t = 0,
              sh = 0,
              bt;
            do {
              bt = b[p++];
              t |= (bt & 0x7f) << sh;
              sh += 7;
            } while (bt & 0x80);
            // parameter type (Addenda to the ABI, "Coding extensibility and compatibility"): tags 1-32 one by
            // one (4, 5: NTBS; 32 Tag_compatibility: ULEB128 flag + NTBS vendor), above 32 odd = NTBS, even = ULEB128
            const ntbs = () => {
              const str = cstrAt(b, p);
              p += new TextEncoder().encode(str).length + 1;
              return str;
            };
            const ul = () => {
              let v = 0;
              sh = 0;
              do {
                bt = b[p++];
                v += (bt & 0x7f) * 2 ** sh;
                sh += 7;
              } while (bt & 0x80);
              return v;
            };
            if (t === 4 || t === 5 || (t > 32 && t & 1)) out[t] = ntbs();
            else if (t === 32) out[t] = { flag: ul(), vendor: ntbs() };
            else out[t] = ul();
          }
        }
        p = end;
      }
    } catch (e) {
      /* ignore */
    }
    const archNames = {
      10: 'v7',
      11: 'v6-M',
      12: 'v6S-M',
      13: 'v7E-M',
      16: 'v8-M.base',
      17: 'v8-M.main',
      21: 'v8.1-M.main',
    };
    // 7 profile ('M' = 77), 10 FP arch, 27 HardFP use (1 = single only), 28 VFP args, 46 DSP, 48 MVE (1 int, 2 int+fp)
    return {
      cpu: out[5] || '',
      arch: archNames[out[6]] || '',
      archNum: out[6] || 0,
      profile: out[7] ? String.fromCharCode(out[7]) : '',
      fp: out[10] || 0,
      fpUse: out[27] || 0,
      vfpArgs: out[28] || 0,
      dsp: out[46] || 0,
      mve: out[48] || 0,
    };
  }

  // ---------------------------------------------------------------- DWARF .debug_line
  function parseLines(elf) {
    const dl = sectionBytes(elf, '.debug_line');
    if (!dl) return;
    const lstr = sectionBytes(elf, '.debug_line_str'),
      dstr = sectionBytes(elf, '.debug_str');
    const dv = new DataView(dl.buffer, dl.byteOffset, dl.byteLength);
    let p = 0;
    const rows = [],
      files = [],
      fileIndex = new Map(),
      unitFile = new Map(); // line program offset → its primary source (DWARF 5 file 0)
    const uleb = () => {
      let r = 0,
        s = 0,
        b;
      do {
        b = dl[p++];
        r += (b & 0x7f) * 2 ** s;
        s += 7;
      } while (b & 0x80);
      return r;
    };
    const sleb = () => {
      let r = 0,
        s = 0,
        b;
      do {
        b = dl[p++];
        r += (b & 0x7f) * 2 ** s;
        s += 7;
      } while (b & 0x80);
      if (b & 0x40) r -= 2 ** s;
      return r;
    };
    const str = () => {
      const s = cstrAt(dl, p);
      p += new TextEncoder().encode(s).length + 1;
      return s;
    };
    const addFile = (name) => {
      let i = fileIndex.get(name);
      if (i === undefined) {
        i = files.length;
        files.push(name);
        fileIndex.set(name, i);
      }
      return i;
    };
    while (p < dl.length) {
      const unitOff = p;
      const ulen = dv.getUint32(p, true);
      p += 4;
      if (ulen === 0xffffffff) throw new Error('DWARF64 nieobsługiwany');
      const unitEnd = p + ulen;
      const ver = dv.getUint16(p, true);
      p += 2;
      if (ver >= 5) {
        p += 2;
      }
      const hlen = dv.getUint32(p, true);
      p += 4;
      const progStart = p + hlen;
      const minInst = dl[p++];
      if (ver >= 4) p++;
      const defStmt = dl[p++];
      const lineBase = (dl[p++] << 24) >> 24;
      const lineRange = dl[p++];
      const opBase = dl[p++];
      const stdLen = [];
      for (let i = 1; i < opBase; i++) stdLen[i] = dl[p++];
      const dirs = [],
        fnames = [];
      if (ver < 5) {
        dirs.push('');
        while (dl[p]) dirs.push(str());
        p++;
        fnames.push(null);
        while (dl[p]) {
          const nm = str();
          const di = uleb();
          uleb();
          uleb();
          fnames.push({ name: nm, dir: dirs[di] || '' });
        }
        p++;
      } else {
        const readEntries = () => {
          const fc = dl[p++];
          const fmt = [];
          for (let i = 0; i < fc; i++) fmt.push([uleb(), uleb()]);
          const cnt = uleb();
          const out = [];
          for (let i = 0; i < cnt; i++) {
            const e = {};
            for (const [ct, form] of fmt) {
              let v;
              switch (form) {
                case 0x08:
                  v = str();
                  break;
                case 0x1f: {
                  const off = dv.getUint32(p, true);
                  p += 4;
                  v = lstr ? cstrAt(lstr, off) : '';
                  break;
                }
                case 0x0e: {
                  const off = dv.getUint32(p, true);
                  p += 4;
                  v = dstr ? cstrAt(dstr, off) : '';
                  break;
                }
                case 0x0f:
                  v = uleb();
                  break;
                case 0x0b:
                  v = dl[p];
                  p += 1;
                  break;
                case 0x05:
                  v = dv.getUint16(p, true);
                  p += 2;
                  break;
                case 0x06:
                  v = dv.getUint32(p, true);
                  p += 4;
                  break;
                case 0x07:
                  p += 8;
                  v = 0;
                  break;
                case 0x1e:
                  p += 16;
                  v = 0;
                  break;
                case 0x09: {
                  const l = uleb();
                  p += l;
                  v = 0;
                  break;
                }
                default:
                  throw new Error('Nieznany DW_FORM 0x' + form.toString(16));
              }
              if (ct === 1) e.name = v;
              else if (ct === 2) e.dir = v;
            }
            out.push(e);
          }
          return out;
        };
        const d = readEntries();
        for (const x of d) dirs.push(x.name || '');
        const f = readEntries();
        for (const x of f) fnames.push({ name: x.name, dir: dirs[x.dir || 0] || '' });
      }
      const fidx = fnames.map((f) =>
        f
          ? addFile(
              f.name.startsWith('/') || /^[A-Za-z]:/.test(f.name) ? f.name : f.dir ? f.dir + '/' + f.name : f.name,
            )
          : -1,
      );
      if (ver >= 5 && fidx[0] >= 0) unitFile.set(unitOff, files[fidx[0]]);
      p = progStart;
      // DWARF 5 numbers files from 0, but the file register still starts at 1 (DWARF 5, 6.2.2, Table 6.4);
      // clang (LTO) emits rows in file 1 without DW_LNS_set_file, and file 0 is then another source
      let addr = 0,
        file = 1,
        line = 1,
        isStmt = defStmt;
      const emit = () => {
        rows.push([addr >>> 0, fidx[file] !== undefined ? fidx[file] : -1, line, unitOff]);
      };
      let seqStart = rows.length; // first row of the current sequence
      while (p < unitEnd) {
        const op = dl[p++];
        if (op >= opBase) {
          const adj = op - opBase;
          addr += Math.floor(adj / lineRange) * minInst;
          line += lineBase + (adj % lineRange);
          emit();
          continue;
        }
        switch (op) {
          case 0: {
            const len = uleb();
            const sub = dl[p];
            const next = p + len;
            p++;
            if (sub === 1) {
              // A row at the end address of a sequence describes no instruction (GCC emits one before
              // DW_LNE_end_sequence): the address belongs to the code that follows, e.g. a library function
              // without line info, so drop it.
              while (rows.length > seqStart && rows[rows.length - 1][0] === addr >>> 0) rows.pop();
              rows.push([addr >>> 0, -2, 0, unitOff]);
              seqStart = rows.length;
              addr = 0;
              file = 1;
              line = 1;
              isStmt = defStmt;
            } else if (sub === 2) {
              addr = dv.getUint32(p, true);
            }
            p = next;
            break;
          }
          case 1:
            emit();
            break;
          case 2:
            addr += uleb() * minInst;
            break;
          case 3:
            line += sleb();
            break;
          case 4:
            file = uleb();
            break;
          case 5:
            uleb();
            break;
          case 6:
            isStmt = !isStmt;
            break;
          case 7:
            break;
          case 8:
            addr += Math.floor((255 - opBase) / lineRange) * minInst;
            break;
          case 9:
            addr += dv.getUint16(p, true);
            p += 2;
            break;
          case 10:
          case 11:
            break;
          case 12:
            uleb();
            break;
          default:
            for (let i = 0; i < (stdLen[op] || 0); i++) uleb();
        }
      }
      p = unitEnd;
    }
    // sort rows by address, keep end_sequence markers to split
    rows.sort((a, b) => a[0] - b[0] || (b[1] === -2) - (a[1] === -2));
    elf.lines = rows;
    elf.lineFiles = files;
    elf.lineUnitFile = unitFile;
  }

  // ---------------------------------------------------------------- DWARF .debug_info: compile units
  /**
   * Top-level DIE of every compile unit: source name, build directory, producer (compiler and, for GCC,
   * the recorded options such as -O2) and the offset of its line program (matches the `unit` of line rows).
   */
  function parseUnits(elf) {
    const di = sectionBytes(elf, '.debug_info'),
      da = sectionBytes(elf, '.debug_abbrev');
    if (!di || !da) return [];
    const dstr = sectionBytes(elf, '.debug_str'),
      lstr = sectionBytes(elf, '.debug_line_str'),
      soff = sectionBytes(elf, '.debug_str_offsets');
    const dv = new DataView(di.buffer, di.byteOffset, di.byteLength);
    const out = [];
    let p = 0;
    const uleb = (b, at) => {
      let r = 0,
        s = 0,
        x;
      do {
        x = b[at.p++];
        r += (x & 0x7f) * 2 ** s;
        s += 7;
      } while (x & 0x80);
      return r;
    };
    const sleb = (b, at) => {
      let r = 0,
        s = 0,
        x;
      do {
        x = b[at.p++];
        r += (x & 0x7f) * 2 ** s;
        s += 7;
      } while (x & 0x80);
      if (x & 0x40) r -= 2 ** s;
      return r;
    };
    const abbrevCache = new Map();
    const abbrevs = (off) => {
      if (abbrevCache.has(off)) return abbrevCache.get(off);
      const m = new Map();
      const at = { p: off };
      for (;;) {
        const code = uleb(da, at);
        if (!code) break;
        const tag = uleb(da, at);
        at.p++; // children
        const attrs = [];
        for (;;) {
          const name = uleb(da, at),
            form = uleb(da, at);
          if (!name && !form) break;
          attrs.push([name, form, form === 0x21 ? sleb(da, at) : 0]);
        }
        m.set(code, { tag, attrs });
      }
      abbrevCache.set(off, m);
      return m;
    };
    while (p + 11 <= di.length) {
      const ulen = dv.getUint32(p, true);
      if (ulen === 0xffffffff || ulen === 0) break;
      const end = p + 4 + ulen;
      const ver = dv.getUint16(p + 4, true);
      let abOff,
        asz,
        q = p + 6;
      if (ver >= 5) {
        const ut = di[q];
        asz = di[q + 1];
        abOff = dv.getUint32(q + 2, true);
        q += 6;
        if (ut === 4 || ut === 5)
          q += 8; // skeleton / split: dwo_id
        else if (ut === 2 || ut === 6) q += 12; // type units: signature + offset
      } else {
        abOff = dv.getUint32(q, true);
        asz = di[q + 4];
        q += 5;
      }
      const at = { p: q };
      const code = uleb(di, at);
      const ab = abbrevs(abOff).get(code);
      if (ab && (ab.tag === 0x11 || ab.tag === 0x41)) {
        const v = {};
        const readForm = (form, ic) => {
          switch (form) {
            case 0x01:
              at.p += asz;
              return asz === 4 ? dv.getUint32(at.p - 4, true) : 0;
            case 0x05:
              at.p += 2;
              return dv.getUint16(at.p - 2, true);
            case 0x06:
            case 0x17:
            case 0x1c:
            case 0x1d:
            case 0x13:
            case 0x1f20:
            case 0x1f21:
              at.p += 4;
              return dv.getUint32(at.p - 4, true);
            case 0x10:
              at.p += ver <= 2 ? asz : 4;
              return 0;
            case 0x0e:
              at.p += 4;
              return { str: dv.getUint32(at.p - 4, true) };
            case 0x1f:
              at.p += 4;
              return { lstr: dv.getUint32(at.p - 4, true) };
            case 0x07:
            case 0x14:
            case 0x20:
            case 0x24:
              at.p += 8;
              return 0;
            case 0x1e:
              at.p += 16;
              return 0;
            case 0x08: {
              const s = cstrAt(di, at.p);
              at.p += new TextEncoder().encode(s).length + 1;
              return s;
            }
            case 0x09:
            case 0x18: {
              const l = uleb(di, at);
              at.p += l;
              return 0;
            }
            case 0x0a:
              at.p += 1 + di[at.p];
              return 0;
            case 0x03:
              at.p += 2 + dv.getUint16(at.p, true);
              return 0;
            case 0x04:
              at.p += 4 + dv.getUint32(at.p, true);
              return 0;
            case 0x0b:
            case 0x0c:
            case 0x11:
              return di[at.p++];
            case 0x12:
              at.p += 2;
              return 0;
            case 0x0d:
              return sleb(di, at);
            case 0x0f:
            case 0x15:
            case 0x1b:
            case 0x22:
            case 0x23:
            case 0x1f01:
              return uleb(di, at);
            case 0x1a:
            case 0x1f02:
              return { strx: uleb(di, at) };
            case 0x25:
              return { strx: di[at.p++] };
            case 0x26:
              at.p += 2;
              return { strx: dv.getUint16(at.p - 2, true) };
            case 0x27:
              at.p += 3;
              return { strx: di[at.p - 3] | (di[at.p - 2] << 8) | (di[at.p - 1] << 16) };
            case 0x28:
              at.p += 4;
              return { strx: dv.getUint32(at.p - 4, true) };
            case 0x29:
              at.p += 1;
              return 0;
            case 0x2a:
              at.p += 2;
              return 0;
            case 0x2b:
              at.p += 3;
              return 0;
            case 0x2c:
              at.p += 4;
              return 0;
            case 0x19:
              return 1;
            case 0x21:
              return ic;
            case 0x16:
              return readForm(uleb(di, at), ic);
            default:
              throw new Error('Nieznany DW_FORM 0x' + form.toString(16));
          }
        };
        for (const [name, form, ic] of ab.attrs) v[name] = readForm(form, ic);
        const strBase = typeof v[0x72] === 'number' ? v[0x72] : 8;
        const s = (x) => {
          if (x == null || typeof x === 'string') return x || '';
          if (x.str !== undefined) return dstr ? cstrAt(dstr, x.str) : '';
          if (x.lstr !== undefined) return lstr ? cstrAt(lstr, x.lstr) : '';
          if (x.strx !== undefined && soff && dstr) {
            const o = strBase + 4 * x.strx;
            if (o + 4 > soff.length) return '';
            return cstrAt(dstr, new DataView(soff.buffer, soff.byteOffset, soff.byteLength).getUint32(o, true));
          }
          return '';
        };
        out.push({
          name: s(v[0x03]),
          compDir: s(v[0x1b]),
          producer: s(v[0x25]),
          lang: typeof v[0x13] === 'number' ? v[0x13] : 0,
          stmtList: typeof v[0x10] === 'number' ? v[0x10] : -1,
        });
      }
      p = end;
    }
    return out;
  }

  function lineFor(elf, addr) {
    const L = elf.lines;
    if (!L || !L.length) return null;
    let lo = 0,
      hi = L.length - 1,
      best = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (L[m][0] <= addr) {
        best = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    if (best < 0) return null;
    // walk back over end-of-sequence markers at same address
    const r = L[best];
    if (r[1] === -2) return null;
    return { file: elf.lineFiles[r[1]] || '?', line: r[2], unit: r[3] };
  }

  /** Primary source file of the compile unit that owns a line program (unit = offset of the program, as in the rows):
   *  DWARF 5 file 0 of the program, else DW_AT_name of the unit from .debug_info; '' when unknown. */
  function unitSource(elf, unit) {
    const f = elf.lineUnitFile && elf.lineUnitFile.get(unit);
    if (f) return f;
    const u = (elf.units || []).find((x) => x.stmtList === unit);
    if (!u || !u.name) return '';
    return u.name.startsWith('/') || /^[A-Za-z]:/.test(u.name) || !u.compDir ? u.name : u.compDir + '/' + u.name;
  }

  /** Compile unit (from .debug_info) whose line program covers addr, or null. */
  function unitAt(elf, addr) {
    const lf = lineFor(elf, addr);
    if (!lf || !elf.units || !elf.units.length) return null;
    if (!elf._ubs) elf._ubs = new Map(elf.units.map((u) => [u.stmtList, u]));
    return elf._ubs.get(lf.unit) || null;
  }

  function funcAt(elf, addr) {
    const F = elf.funcs;
    let lo = 0,
      hi = F.length - 1,
      best = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (F[m].addr <= addr) {
        best = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    if (best < 0) return null;
    const f = F[best];
    return addr < f.addr + f.size ? f : null;
  }
  function sym(elf, name) {
    return elf.symbols.find((s) => s.name === name) || null;
  }

  // code ranges ($t mapping) inside a function or section
  function codeRanges(elf, start, end) {
    const M = elf.mapping;
    const out = [];
    let cur = 't',
      curStart = start;
    // find mapping state at start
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
  }

  // ---------------------------------------------------------------- size statistics
  function sizeStats(elf) {
    const cat = { text: 0, rodata: 0, data: 0, bss: 0, other: 0 };
    const secs = [];
    for (const s of elf.sections) {
      if (!(s.flags & SHF_ALLOC) || s.size === 0) continue;
      let c;
      const n = s.name;
      if (s.type === SHT_NOBITS) c = 'bss';
      else if (s.flags & SHF_EXEC) c = 'text';
      else if (s.flags & SHF_WRITE) c = 'data';
      else if (/rodata|ARM\.ex|init_array|fini_array|preinit/.test(n)) c = 'rodata';
      else c = /isr|vector/.test(n) ? 'text' : 'rodata';
      if (/heap|stack/i.test(n) && s.type === SHT_NOBITS) c = 'other';
      cat[c] += s.size;
      secs.push({ name: n, size: s.size, addr: s.addr, lma: s.lma, cat: c });
    }
    const flash = cat.text + cat.rodata + cat.data;
    const ram = cat.data + cat.bss;
    // per function
    const funcs = elf.funcs.map((f) => ({
      name: f.name,
      size: f.size,
      addr: f.addr,
      base: baseName(f.name),
      aliases: f.aliases || [],
    }));
    const objs = elf.objects
      .filter((o) => o.size > 0)
      .map((o) => ({ name: o.name, size: o.size, addr: o.addr, section: o.section }));
    return { cat, flash, ram, sections: secs, funcs, objs };
  }
  function baseName(n) {
    return n.replace(/\.(constprop|isra|part|lto_priv|cold|clone|specialized|llvm)\.?\d*/g, '').replace(/\.\d+$/, '');
  }

  CL.ELF = {
    parseELF,
    lineFor,
    unitAt,
    unitSource,
    funcAt,
    sym,
    codeRanges,
    sizeStats,
    baseName,
    SHF_ALLOC,
    SHF_EXEC,
    SHF_WRITE,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
