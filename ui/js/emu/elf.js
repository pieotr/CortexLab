/* CortexLab — parser ELF32 (ARM) + symbole + linie DWARF (v2–v5) + statystyki rozmiaru */
(function (CL) {
  'use strict';

  const SHF_WRITE = 1,
    SHF_ALLOC = 2,
    SHF_EXEC = 4,
    SHF_COMPRESSED = 0x800;
  const SHT_SYMTAB = 2,
    SHT_NOBITS = 8,
    SHT_SYMTAB_SHNDX = 18;
  const SHN_XINDEX = 0xffff;

  const UTF8 = new TextDecoder();
  /** End of the NUL-terminated string at off (index of the NUL, or the end of u8). */
  function cstrEnd(u8, off) {
    let e = off;
    while (e < u8.length && u8[e]) e++;
    return e;
  }
  function cstrAt(u8, off) {
    return UTF8.decode(u8.subarray(off, cstrEnd(u8, off)));
  }
  /** Bytes taken by the NUL-terminated string at off, with its NUL. Counted on the raw bytes: a name that is not
   *  UTF-8 (a path in a Windows code page, e.g. "ł" = 0xB3 in CP1250) decodes to U+FFFD, which is 3 bytes long. */
  const cstrLen = (u8, off) => cstrEnd(u8, off) - off + 1;
  const broken = (what) => new Error('Uszkodzony plik ELF: ' + what);
  const MAX_REGION = 0x20000000; // one 512 MB region of the Cortex-M memory map

  function parseELF(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (u8[0] !== 0x7f || u8[1] !== 0x45 || u8[2] !== 0x4c || u8[3] !== 0x46) throw new Error('To nie jest plik ELF');
    if (u8[4] !== 1) throw new Error('Obsługiwany jest tylko ELF32 (ARM Cortex-M)');
    if (u8[5] !== 1) throw new Error('Obsługiwany jest tylko little-endian');
    if (u8.length < 52) throw broken('nagłówek jest ucięty (plik ma ' + u8.length + ' B)');
    const machine = dv.getUint16(18, true);
    if (machine !== 40) throw new Error('ELF nie jest dla ARM (e_machine=' + machine + ')');
    const etype = dv.getUint16(16, true);
    if (etype === 1) throw new Error('To plik obiektowy .o (przed linkowaniem): wczytaj zlinkowany plik .elf');
    if (etype !== 2)
      throw new Error('To nie jest zlinkowany program (e_type=' + etype + '): wczytaj plik .elf po linkowaniu');
    const entry = dv.getUint32(24, true),
      phoff = dv.getUint32(28, true),
      shoff = dv.getUint32(32, true),
      eflags = dv.getUint32(36, true);
    const phentsize = dv.getUint16(42, true),
      phnum = dv.getUint16(44, true),
      shentsize = dv.getUint16(46, true);
    let shnum = dv.getUint16(48, true),
      shstrndx = dv.getUint16(50, true);
    if (phnum && (phentsize < 32 || phoff + phnum * phentsize > u8.length))
      throw broken('nagłówki programu wychodzą poza plik (plik ucięty?)');
    // extended section numbering (gABI, "Sections"): 0xff00 sections or more keep e_shnum = 0 and the real count in
    // sh_size of section 0, and e_shstrndx = SHN_XINDEX with the real index in its sh_link
    if (shoff && (!shnum || shstrndx === SHN_XINDEX)) {
      if (shentsize < 40 || shoff + 40 > u8.length) throw broken('tablica sekcji wychodzi poza plik (plik ucięty?)');
      if (!shnum) shnum = dv.getUint32(shoff + 20, true);
      if (shstrndx === SHN_XINDEX) shstrndx = dv.getUint32(shoff + 24, true);
    }
    if (shnum && (shentsize < 40 || shoff + shnum * shentsize > u8.length))
      throw broken('tablica sekcji wychodzi poza plik (plik ucięty?)');
    const warnings = [];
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
        name: '',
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
    // contents that the headers place past the end of the file: a cut file (or not an ELF at all past the header)
    if (segments.some((p) => p.type === 1 && p.filesz && p.offset + p.filesz > u8.length))
      throw broken('segment programu wychodzi poza plik (plik ucięty?)');
    // a loadable segment or an allocated section bigger than a whole 512 MB region of the Cortex-M memory map (or
    // past 4 GB) cannot be real: without this check the emulator would try to allocate gigabytes for it
    if (
      segments.some(
        (p) =>
          p.type === 1 &&
          (p.memsz > MAX_REGION || p.vaddr + p.memsz > 2 ** 32 || p.paddr + p.filesz > 2 ** 32 || p.filesz > p.memsz),
      )
    )
      throw broken('segment programu ma niemożliwy rozmiar lub adres (p_memsz, p_vaddr, p_paddr)');
    if (shstrndx && shstrndx < sections.length && sections[shstrndx].offset < u8.length) {
      const ss = sections[shstrndx];
      for (const s of sections) s.name = s.nameOff < ss.size ? cstrAt(u8, ss.offset + s.nameOff) : '';
    } else if (sections.length) warnings.push('brak nazw sekcji (e_shstrndx): informacji debug nie da się odczytać');
    const outside = sections.find((s) => s.type && s.type !== SHT_NOBITS && s.offset + s.size > u8.length);
    if (outside) throw broken('sekcja ' + (outside.name || 'nr ' + outside.idx) + ' wychodzi poza plik (plik ucięty?)');
    const huge = sections.find((s) => s.flags & SHF_ALLOC && (s.size > MAX_REGION || s.addr + s.size > 2 ** 32));
    if (huge) throw broken('sekcja ' + (huge.name || 'nr ' + huge.idx) + ' ma niemożliwy rozmiar lub adres');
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
    if (!symtab)
      warnings.push(
        'bez tablicy symboli (.symtab, plik po strip?): funkcji nie da się rozpoznać, zostają tylko rozmiary sekcji',
      );
    if (symtab) {
      const strtab = sections[symtab.link];
      if (!symtab.link || !strtab || strtab.type !== 3)
        throw broken('tablica symboli nie wskazuje tablicy nazw (sh_link=' + symtab.link + ')');
      const n = Math.floor(symtab.size / 16);
      // st_shndx = SHN_XINDEX: the section index is in the SHT_SYMTAB_SHNDX section of this table (gABI, "Symbol Table")
      const shx = sections.find((s) => s.type === SHT_SYMTAB_SHNDX && s.link === symtab.idx);
      // STT_FILE names the source of the local symbols that follow it (globals come after all locals)
      let curFile = '';
      for (let i = 1; i < n; i++) {
        const o = symtab.offset + i * 16;
        const name = cstrAt(u8, strtab.offset + dv.getUint32(o, true));
        const value = dv.getUint32(o + 4, true),
          size = dv.getUint32(o + 8, true),
          info = u8[o + 12];
        let shndx = dv.getUint16(o + 14, true);
        if (shndx === SHN_XINDEX && shx && 4 * i + 4 <= shx.size) shndx = dv.getUint32(shx.offset + 4 * i, true);
        const type = info & 15,
          bind = info >>> 4;
        if (type === 4) {
          curFile = name;
          continue;
        }
        if (bind !== 0) curFile = '';
        // mapping symbols ($a, $t, $d, optionally .suffix; AAELF 5.5.5); other "$" names are real symbols, e.g. the
        // armlink patch symbols $Sub$$main and $Super$$main or the veneers $Ven$TT$L$$foo
        if (type === 0 && /^\$[atdx](\.|$)/.test(name)) {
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
    const funcs = funcSymbols(symbols, mapping, sections, warnings);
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
      warnings,
      debugCompressed: '',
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
    if (elf.debugCompressed)
      warnings.push(
        'skompresowane sekcje debug (' +
          elf.debugCompressed +
          '), których nie umiem rozpakować: użyj arm-none-eabi-objcopy --decompress-debug-sections',
      );
    return elf;
  }

  /**
   * Function symbols with their sizes, sorted by address. A function without st_size (assembly without .size, e.g.
   * newlib memchr, libgcc __aeabi_uldivmod, pico-sdk) reaches up to the next function, object or global label of
   * its section, or the section end, without the data ($d) at its end. One inside a sized function is left out.
   * The symbol itself keeps st_size 0: the function is a copy with sizeGuess set.
   */
  function funcSymbols(symbols, mapping, sections, warnings) {
    // a section index past the table is a reserved one (SHN_ABS, SHN_COMMON) or a damaged entry
    const isFn = (s) => s.type === 2 && s.shndx > 0 && s.shndx < sections.length;
    // st_size reaching past the end of the function's section (a damaged symbol table, e.g. 0xffffffff) is cut to
    // the section, and a function larger than its whole section is left out: the emulator keeps a table entry for
    // every halfword of every function, so one such symbol took gigabytes and minutes
    let cut = 0;
    const sized = [];
    for (const s of symbols) {
      if (!isFn(s) || !(s.size > 0)) continue;
      const sec = sections[s.shndx];
      const end = sec.addr + sec.size;
      if (s.addr >= sec.addr && s.addr < end && s.addr + s.size > end) {
        sized.push(Object.assign({}, s, { size: end - s.addr }));
        cut++;
      } else if (s.size > sec.size || (sec.flags & SHF_ALLOC && (s.addr < sec.addr || s.addr >= end))) cut++;
      else sized.push(s);
    }
    sized.sort((a, b) => a.addr - b.addr);
    if (cut && warnings)
      warnings.push(
        'tablica symboli jest uszkodzona: funkcje większe niż ich sekcja albo spoza niej (' +
          cut +
          ') są przycięte do sekcji albo pominięte',
      );
    const bare = symbols.filter((s) => isFn(s) && !s.size);
    if (!bare.length) return sized;
    // last index i with key(arr[i]) <= v, or -1
    const floor = (arr, v, key) => {
      let lo = 0,
        hi = arr.length - 1,
        best = -1;
      while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (key(arr[m]) <= v) {
          best = m;
          lo = m + 1;
        } else hi = m - 1;
      }
      return best;
    };
    const marks = new Map(); // section index → sorted start addresses of functions, objects and global labels
    for (const s of symbols) {
      if (!(s.type === 1 || s.type === 2 || (s.type === 0 && s.bind !== 0))) continue;
      if (!marks.has(s.shndx)) marks.set(s.shndx, []);
      marks.get(s.shndx).push(s.addr);
    }
    for (const m of marks.values()) m.sort((a, b) => a - b);
    const out = sized.slice();
    for (const s of bare) {
      const sec = sections[s.shndx];
      if (!sec || !(sec.flags & SHF_ALLOC) || s.addr < sec.addr || s.addr >= sec.addr + sec.size) continue;
      const k = floor(sized, s.addr, (f) => f.addr);
      if (k >= 0 && s.addr < sized[k].addr + sized[k].size) continue;
      const m = marks.get(s.shndx) || [];
      const j = floor(m, s.addr, (a) => a);
      let end = j + 1 < m.length ? m[j + 1] : sec.addr + sec.size;
      // data after the code (a literal pool, a table): the last mapping symbol before the end is $d
      for (let i = floor(mapping, end - 1, (x) => x.addr); i >= 0 && mapping[i].addr > s.addr; i--) {
        if (mapping[i].shndx !== s.shndx) continue;
        if (mapping[i].kind === 'd') end = mapping[i].addr;
        break;
      }
      if (end > s.addr) out.push(Object.assign({}, s, { size: end - s.addr, sizeGuess: true }));
    }
    return out.sort((a, b) => a.addr - b.addr);
  }

  // ---------------------------------------------------------------- section contents (compressed debug sections)
  /**
   * Bytes of a section by name, unpacked when compressed: SHF_COMPRESSED with an Elf32_Chdr (ELFCOMPRESS_ZLIB) or
   * the older GNU .zdebug_* ("ZLIB" + 8-byte big-endian size). A compression this reader cannot unpack (zstd) is
   * noted in elf.debugCompressed and the section reads as missing.
   */
  function sectionBytes(elf, name) {
    if (!elf.u8 || !elf.byName) return null;
    const cache = elf._sec || (elf._sec = new Map());
    if (cache.has(name)) return cache.get(name);
    let s = elf.byName[name],
      gnu = false;
    if (!s && name.startsWith('.debug_')) {
      s = elf.byName['.zdebug_' + name.slice(7)];
      gnu = !!s;
    }
    let b = null;
    if (s && s.type !== SHT_NOBITS) {
      b = elf.u8.subarray(s.offset, s.offset + s.size);
      try {
        if (s.flags & SHF_COMPRESSED) {
          const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
          const type = b.length >= 12 ? dv.getUint32(0, true) : 0;
          if (type !== 1) {
            elf.debugCompressed = type === 2 ? 'zstd' : 'typ ' + type;
            b = null;
          } else b = inflate(b.subarray(12), dv.getUint32(4, true));
        } else if (gnu && b.length >= 12 && cstrAt(b.subarray(0, 4), 0) === 'ZLIB') {
          const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
          b = inflate(b.subarray(12), dv.getUint32(4, false) * 2 ** 32 + dv.getUint32(8, false));
        }
      } catch (e) {
        elf.debugCompressed = elf.debugCompressed || 'zlib, uszkodzone';
        b = null;
      }
    }
    cache.set(name, b);
    return b;
  }

  // zlib stream (RFC 1950) with deflate blocks (RFC 1951): lengths and distances of the length/distance codes
  const LBASE = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
  ];
  const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DBASE = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145,
    8193, 12289, 16385, 24577,
  ];
  const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  const CLORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  /** Decoding table of a canonical Huffman code (RFC 1951, 3.2.2): indexed by the next `max` input bits (LSB
   *  first), entry = symbol << 4 | code length, -1 for bits that start no code. */
  function huffTable(lens, n) {
    let max = 1;
    const count = new Uint16Array(16),
      next = new Uint16Array(16);
    for (let i = 0; i < n; i++) {
      count[lens[i]]++;
      if (lens[i] > max) max = lens[i];
    }
    count[0] = 0;
    for (let b = 1, code = 0; b < 16; b++) next[b] = code = (code + count[b - 1]) << 1;
    const t = new Int32Array(1 << max).fill(-1);
    for (let s = 0; s < n; s++) {
      const L = lens[s];
      if (!L) continue;
      let c = next[L]++,
        r = 0;
      if (c >= 1 << L) throw new Error('nadmiarowy kod Huffmana');
      for (let k = 0; k < L; k++, c >>= 1) r = (r << 1) | (c & 1);
      for (let j = r; j < t.length; j += 1 << L) t[j] = (s << 4) | L;
    }
    return { t, max };
  }
  let FIXED = null;
  /** Unpacks a zlib stream into exactly `size` bytes; throws on a malformed stream. */
  function inflate(src, size) {
    // deflate packs at most 258 bytes into 2 bits (1032:1, RFC 1951 3.2.5): a larger declared size is damaged, and
    // the output buffer is not allocated for it
    if (size > 1 << 30 || size > src.length * 1032 + 1024) throw new Error('za duża sekcja');
    if ((src[0] & 15) !== 8 || ((src[0] << 8) | src[1]) % 31 || src[1] & 0x20) throw new Error('to nie jest zlib');
    const out = new Uint8Array(size),
      n = src.length;
    let o = 0,
      p = 2,
      bb = 0,
      bc = 0;
    const need = (k) => {
      while (bc < k) {
        if (p >= n + 4) throw new Error('strumień ucięty');
        bb |= (p < n ? src[p] : 0) << bc;
        p++;
        bc += 8;
      }
    };
    const bits = (k) => {
      need(k);
      const v = bb & ((1 << k) - 1);
      bb >>>= k;
      bc -= k;
      return v;
    };
    const sym = (h) => {
      need(h.max);
      const e = h.t[bb & ((1 << h.max) - 1)];
      if (e < 0) throw new Error('zły kod');
      bb >>>= e & 15;
      bc -= e & 15;
      return e >> 4;
    };
    let last = 0;
    while (!last) {
      last = bits(1);
      const type = bits(2);
      if (type === 0) {
        // stored: whole bytes from the next byte boundary
        p -= bc >> 3;
        bb = bc = 0;
        if (p + 4 > n) throw new Error('strumień ucięty');
        const len = src[p] | (src[p + 1] << 8);
        if ((len ^ (src[p + 2] | (src[p + 3] << 8))) !== 0xffff) throw new Error('zły blok');
        p += 4;
        if (p + len > n || o + len > size) throw new Error('zły blok');
        out.set(src.subarray(p, p + len), o);
        p += len;
        o += len;
        continue;
      }
      let lit, dist;
      if (type === 1) {
        if (!FIXED) {
          const l = new Uint8Array(288);
          l.fill(8, 0, 144);
          l.fill(9, 144, 256);
          l.fill(7, 256, 280);
          l.fill(8, 280, 288);
          FIXED = [huffTable(l, 288), huffTable(new Uint8Array(30).fill(5), 30)];
        }
        [lit, dist] = FIXED;
      } else if (type === 2) {
        const nl = bits(5) + 257,
          nd = bits(5) + 1,
          nc = bits(4) + 4;
        const cl = new Uint8Array(19);
        for (let i = 0; i < nc; i++) cl[CLORD[i]] = bits(3);
        const ch = huffTable(cl, 19);
        const lens = new Uint8Array(nl + nd);
        for (let i = 0; i < nl + nd; ) {
          const c = sym(ch);
          if (c < 16) lens[i++] = c;
          else {
            const [v, r] = c === 16 ? [i ? lens[i - 1] : -1, 3 + bits(2)] : [0, c === 17 ? 3 + bits(3) : 11 + bits(7)];
            if (v < 0 || i + r > nl + nd) throw new Error('złe długości kodów');
            lens.fill(v, i, i + r);
            i += r;
          }
        }
        lit = huffTable(lens.subarray(0, nl), nl);
        dist = huffTable(lens.subarray(nl), nd);
      } else throw new Error('zły typ bloku');
      for (;;) {
        const c = sym(lit);
        if (c < 256) {
          if (o >= size) throw new Error('za dużo danych');
          out[o++] = c;
          continue;
        }
        if (c === 256) break;
        if (c > 285) throw new Error('zły kod długości');
        const len = LBASE[c - 257] + bits(LEXT[c - 257]);
        const dc = sym(dist);
        if (dc > 29) throw new Error('zły kod odległości');
        const d = DBASE[dc] + bits(DEXT[dc]);
        if (d > o || o + len > size) throw new Error('zła odległość');
        for (let k = 0; k < len; k++, o++) out[o] = out[o - d];
      }
    }
    if (o !== size) throw new Error('rozmiar się nie zgadza');
    return out;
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
      while (p + 4 <= b.length) {
        const len = dv.getUint32(p, true);
        // a length that does not move on (0, padding after the last subsection) or runs past the section ends the list
        if (len < 5 || p + len > b.length) break;
        const end = p + len;
        p += 4;
        const vendor = cstrAt(b, p);
        p += vendor.length + 1;
        if (vendor !== 'aeabi') {
          p = end;
          continue;
        }
        while (p + 5 <= end) {
          const tag = b[p++];
          const slen = dv.getUint32(p, true);
          if (slen < 5) break;
          const send = Math.min(end, p - 1 + slen);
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
              p += cstrLen(b, p);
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
      p += cstrLen(dl, p);
      return s;
    };
    // Code removed by the linker (--gc-sections) keeps its line sequences: GNU ld moves them to address 0, lld to 0
    // or to a tombstone (0xffffffff, 0xfffffffe). Where flash starts at 0 they would cover real code, so a sequence
    // is dropped when it starts at a tombstone, outside every executable section, or at 0 with no function there
    // (an image at 0 begins with the vector table; code at 0, e.g. in ITCM, has a function symbol at 0).
    const exec = elf.sections
      .filter((s) => s.flags & SHF_EXEC && s.flags & SHF_ALLOC && s.size)
      .map((s) => [s.addr, s.addr + s.size]);
    const fnAt0 = !elf.symbols.length || elf.symbols.some((s) => s.type === 2 && s.addr === 0);
    const removed = (lo, hi) =>
      lo >= 0xfffffff0 ||
      hi > 0xffffffff ||
      (exec.length > 0 && !exec.some(([a, b]) => lo >= a && lo < b)) ||
      (lo === 0 && !fnAt0);
    const addFile = (name) => {
      let i = fileIndex.get(name);
      if (i === undefined) {
        i = files.length;
        files.push(name);
        fileIndex.set(name, i);
      }
      return i;
    };
    // a unit this reader cannot follow (damaged header, unknown form, DWARF64) is skipped: the other units keep
    // their lines, and a warning says that some are missing
    let bad = 0,
      why = '';
    while (p + 4 <= dl.length) {
      const unitOff = p;
      const ulen = dv.getUint32(p, true);
      p += 4;
      if (ulen === 0xffffffff) {
        // DWARF64 (DWARF 5, 7.4): 64-bit unit length follows
        bad++;
        why = why || 'DWARF64';
        if (p + 8 > dl.length) break;
        p += 8 + dv.getUint32(p, true) + dv.getUint32(p + 4, true) * 2 ** 32;
        continue;
      }
      const unitEnd = Math.min(dl.length, p + ulen); // a damaged length must not run the loop below past the section
      const rows0 = rows.length;
      try {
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
        if (!lineRange) {
          p = unitEnd; // damaged header (line_range 0): skip this unit
          continue;
        }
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
            // every entry takes at least one byte: a larger count is a damaged header, not a reason to loop for ages
            if (cnt > dl.length - p || (!fc && cnt)) throw new Error('Uszkodzony nagłówek .debug_line');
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
                  // DW_FORM_strx1…4, strx, strp_sup (DWARF 5, 7.5.6): string from another table, skipped (no name)
                  case 0x25:
                  case 0x26:
                  case 0x27:
                  case 0x28:
                    p += form - 0x24;
                    v = '';
                    break;
                  case 0x1a:
                    uleb();
                    v = '';
                    break;
                  case 0x1d:
                    p += 4;
                    v = '';
                    break;
                  default:
                    throw new Error('Nieznany DW_FORM 0x' + form.toString(16));
                }
                // DW_LNCT_path is a string (DWARF 5, 6.2.4.1); another form gives a file without a name, not a TypeError
                if (ct === 1) e.name = typeof v === 'string' ? v : '';
                else if (ct === 2) e.dir = v;
              }
              out.push(e);
            }
            return out;
          };
          const d = readEntries();
          for (const x of d) dirs.push(x.name || '');
          const f = readEntries();
          for (const x of f)
            fnames.push({ name: x.name || '', dir: dirs[typeof x.dir === 'number' ? x.dir : 0] || '' });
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
        let seqLo = -1; // address of the first row of the current sequence
        const emit = () => {
          if (seqLo < 0) seqLo = addr;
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
                if (removed(seqLo < 0 ? addr : seqLo, addr)) rows.length = seqStart;
                else rows.push([addr >>> 0, -2, 0, unitOff]);
                seqStart = rows.length;
                seqLo = -1;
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
      } catch (e) {
        rows.length = rows0;
        bad++;
        why = why || (e instanceof RangeError ? 'ucięta jednostka' : String(e.message || e));
      }
      p = unitEnd;
    }
    if (bad) {
      elf.lineError = why;
      elf.warnings.push(
        'części numerów linii (.debug_line, ' +
          bad +
          (bad === 1
            ? ' jednostka'
            : bad % 10 >= 2 && bad % 10 <= 4 && (bad % 100 < 12 || bad % 100 > 14)
              ? ' jednostki'
              : ' jednostek') +
          ') nie umiem odczytać (' +
          why +
          '): funkcje z tych plików nie mają przypisanych linii kodu C',
      );
    }
    // sort rows by address, keep end_sequence markers to split
    rows.sort((a, b) => a[0] - b[0] || (b[1] === -2) - (a[1] === -2));
    elf.lines = new LineRows(rows);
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
      // compile unit, type unit, or the skeleton of a split unit (-gsplit-dwarf, DWARF 5): the skeleton has the line
      // program, the build directory and the .dwo file; the producer and the rest stay in the .dwo
      if (ab && (ab.tag === 0x11 || ab.tag === 0x41 || ab.tag === 0x4a)) {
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
              at.p += cstrLen(di, at.p);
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
          dwo: s(v[0x76] !== undefined ? v[0x76] : v[0x2130]), // DW_AT_dwo_name, DW_AT_GNU_dwo_name
        });
      }
      p = end;
    }
    return out;
  }

  // ---------------------------------------------------------------- line table rows
  /** One column of the rows in a typed array: the given type when it holds every value exactly, else Float64Array. */
  function column(rows, k, Type) {
    const a = new Type(rows.length);
    for (let i = 0; i < rows.length; i++) {
      a[i] = rows[i][k];
      if (a[i] !== rows[i][k]) return Float64Array.from(rows, (r) => r[k]);
    }
    return a;
  }
  /**
   * Rows of the line table in address order, as columns: addr, file (index into elf.lineFiles; -2 marks the end of a
   * sequence), line, unit (offset of the line program). A large program has a million rows: as arrays of four
   * numbers they took ~70 MB of the page's memory. row(i) gives the row as [addr, file, line, unit].
   */
  class LineRows {
    constructor(rows) {
      this.length = rows.length;
      this.addr = column(rows, 0, Uint32Array);
      this.file = column(rows, 1, Int32Array);
      this.line = column(rows, 2, Int32Array);
      this.unit = column(rows, 3, Uint32Array);
    }
    row(i) {
      return [this.addr[i], this.file[i], this.line[i], this.unit[i]];
    }
  }
  const packed = new WeakMap();
  /** The line table of elf as LineRows (also when elf.lines is a plain array of rows), or null. */
  function lineRows(elf) {
    const L = elf.lines;
    if (!L || L instanceof LineRows) return L || null;
    let t = packed.get(L);
    if (!t) packed.set(L, (t = new LineRows(L)));
    return t;
  }
  /** Index of the last row at or below addr, -1 when there is none. */
  function lineIndex(L, addr) {
    const A = L.addr;
    let lo = 0,
      hi = L.length - 1,
      best = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (A[m] <= addr) {
        best = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    return best;
  }

  function lineFor(elf, addr) {
    const L = lineRows(elf);
    if (!L || !L.length) return null;
    const best = lineIndex(L, addr);
    if (best < 0) return null;
    // walk back over end-of-sequence markers at same address
    if (L.file[best] === -2) return null;
    return { file: elf.lineFiles[L.file[best]] || '?', line: L.line[best], unit: L.unit[best] };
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
    // mapping state at start: the last mapping symbol at or before it (binary search, M is sorted by address)
    let lo = 0,
      hi = M.length - 1,
      k = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (M[m].addr <= start) {
        k = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    if (k >= 0) cur = M[k].kind;
    for (let i = k + 1; i < M.length && M[i].addr < end; i++) {
      const m = M[i];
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
    // Category by placement: a section copied from flash to RAM at start-up (VMA ≠ LMA) is .data, in flash and in
    // RAM, also when it holds code (.RamFunc). A writable section that is not copied in an image that copies its
    // data (a vector table of non-const pointers) stays in flash.
    const copies = elf.sections.some((s) => s.flags & SHF_ALLOC && s.type !== SHT_NOBITS && s.size && s.lma !== s.addr);
    for (const s of elf.sections) {
      if (!(s.flags & SHF_ALLOC) || s.size === 0) continue;
      let c;
      const n = s.name;
      if (s.type === SHT_NOBITS) c = 'bss';
      else if (s.lma !== s.addr || (s.flags & SHF_WRITE && !copies)) c = 'data';
      else if (s.flags & SHF_EXEC) c = 'text';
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
    lineRows,
    LineRows,
    unitAt,
    unitSource,
    funcAt,
    sym,
    codeRanges,
    sizeStats,
    baseName,
    sectionBytes,
    inflate,
    SHF_ALLOC,
    SHF_EXEC,
    SHF_WRITE,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
