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
      for (let i = 1; i < n; i++) {
        const o = symtab.offset + i * 16;
        const name = cstrAt(u8, strtab.offset + dv.getUint32(o, true));
        const value = dv.getUint32(o + 4, true),
          size = dv.getUint32(o + 8, true),
          info = u8[o + 12],
          shndx = dv.getUint16(o + 14, true);
        const type = info & 15,
          bind = info >>> 4;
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
            if (t === 4 || t === 5 || t === 67 || t === 32) {
              const str = cstrAt(b, p);
              p += str.length + 1;
              out[t] = str;
            } else {
              let v = 0;
              sh = 0;
              do {
                bt = b[p++];
                v |= (bt & 0x7f) << sh;
                sh += 7;
              } while (bt & 0x80);
              out[t] = v;
            }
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
    return { cpu: out[5] || '', arch: archNames[out[6]] || '', fp: out[10] || 0, vfpArgs: out[28] || 0 };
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
      fileIndex = new Map();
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
      p = progStart;
      let addr = 0,
        file = ver >= 5 ? 0 : 1,
        line = 1,
        isStmt = defStmt;
      const emit = () => {
        rows.push([addr >>> 0, fidx[file] !== undefined ? fidx[file] : -1, line]);
      };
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
              rows.push([addr >>> 0, -2, 0]);
              addr = 0;
              file = ver >= 5 ? 0 : 1;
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
    rows.sort((a, b) => a[0] - b[0] || (a[1] === -2 ? -1 : 0));
    elf.lines = rows;
    elf.lineFiles = files;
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
    return { file: elf.lineFiles[r[1]] || '?', line: r[2] };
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

  CL.ELF = { parseELF, lineFor, funcAt, sym, codeRanges, sizeStats, baseName, SHF_ALLOC, SHF_EXEC, SHF_WRITE };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
