/* CortexLab — uruchamianie ELF w emulatorze: mapa pamięci, rejestry systemowe (DWT/SysTick),
 * protokół harnessu (BKPT), profil funkcji, testy, wyjścia, benchmarki, ślad potoku. */
(function (CL) {
  'use strict';
  const T = CL.Thumb,
    ELF = CL.ELF,
    TM = CL.Timing,
    NV = CL.NVIC;
  const CPUID = {
    m0: 0x410cc200,
    m0p: 0x410cc601,
    m3: 0x412fc231,
    m4: 0x410fc241,
    m7: 0x411fc272,
    m33: 0x410fd210,
    m55: 0x411fd220,
  };

  const BK = {
    EXIT: 0x00,
    FAULT: 0x01,
    BENCH_BEGIN: 0x10,
    BENCH_END: 0x11,
    EXT_WRITE: 0x20,
    CHECK: 0x30,
    TEST_BEGIN: 0x40,
    TEST_END: 0x41,
    OUTPUT: 0x50,
    LOG: 0x60,
    WRITE: 0x61, // _write(fd, buf, len): printf/fwrite z newlib
    OPEN: 0x62, // _open(nazwa, flagi) -> fd
    CLOSE: 0x63,
  };
  const FILE_LIMIT = 1 << 20; // tyle bajtów pliku/strumienia trzymamy do podglądu
  const OUT_TYPES = ['f32', 'i32', 'i16', 'u32', 'f64', 'i8', 'u16', 'u8'];
  function decodeText(bytes) {
    const u8 = Uint8Array.from(bytes);
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(u8);
    let s = '';
    for (const b of u8) s += String.fromCharCode(b);
    return s;
  }

  function buildMemory(elf) {
    const mem = new T.Memory();
    const ranges = [];
    for (const p of elf.segments)
      if (p.type === 1 && p.memsz) {
        if (p.filesz) ranges.push([p.paddr >>> 0, (p.paddr + p.filesz) >>> 0]);
        ranges.push([p.vaddr >>> 0, (p.vaddr + p.memsz) >>> 0]);
      }
    for (const s of elf.sections)
      if (s.flags & ELF.SHF_ALLOC && s.size) ranges.push([s.addr >>> 0, (s.addr + s.size) >>> 0]);
    // initial SP
    const vt = vectorBase(elf);
    let sp0 = 0;
    if (vt !== null) {
      const seg = segFor(elf, vt);
      if (seg) sp0 = new DataView(elf.u8.buffer, elf.u8.byteOffset).getUint32(seg.offset + (vt - seg.paddr), true);
    }
    if (sp0) ranges.push([(sp0 - 4) >>> 0, sp0 >>> 0]);
    ranges.sort((a, b) => a[0] - b[0]);
    const clusters = [];
    for (const r of ranges) {
      const last = clusters[clusters.length - 1];
      const sameBank = last && r[0] >>> 24 === last[0] >>> 24;
      if (last && sameBank && r[0] <= last[1] + 0x100000) last[1] = Math.max(last[1], r[1]);
      else clusters.push([r[0], r[1]]);
    }
    for (const [lo, hi] of clusters) {
      const base = lo & ~0xfff,
        end = Math.ceil((hi + 0x400) / 0x1000) * 0x1000;
      const isFlash = base >>> 0 >= 0x08000000 && base >>> 0 < 0x10000000;
      mem.add(base >>> 0, (end - base) >>> 0, isFlash ? 'flash' : 'ram', isFlash);
    }
    return { mem, sp0, vt };
  }
  function segFor(elf, addr) {
    for (const p of elf.segments) if (p.type === 1 && addr >= p.paddr && addr < p.paddr + p.filesz) return p;
    return null;
  }
  function vectorBase(elf) {
    const s = elf.byName['.isr_vector'] || elf.byName['.vectors'] || elf.byName['.vector_table'];
    if (s) return s.lma >>> 0;
    let best = null;
    for (const p of elf.segments) if (p.type === 1 && p.filesz && (best === null || p.paddr < best)) best = p.paddr;
    return best;
  }
  function loadSegments(elf, mem, initData) {
    for (const p of elf.segments) {
      if (p.type !== 1 || !p.filesz) continue;
      const bytes = elf.u8.subarray(p.offset, p.offset + p.filesz);
      mem.load(p.paddr >>> 0, bytes);
      if (initData && p.vaddr !== p.paddr) mem.load(p.vaddr >>> 0, bytes);
    }
  }

  // function index lookup (cached per ELF)
  function funcIndex(elf) {
    if (elf._fidx) return elf._fidx;
    const F = elf.funcs;
    if (!F.length) return (elf._fidx = { base: 0, arr: new Int32Array(0) });
    const base = F[0].addr & ~1;
    let end = 0;
    for (const f of F) end = Math.max(end, f.addr + f.size);
    const arr = new Int32Array(Math.max(0, (end - base) >>> 1)).fill(-1);
    F.forEach((f, i) => {
      for (let a = f.addr; a < f.addr + f.size; a += 2) arr[(a - base) >>> 1] = i;
    });
    return (elf._fidx = { base, arr });
  }

  /**
   * Uruchamia ELF. opts: { core: params, maxIns, traceBench: name|id|null, traceLimit, initData, call: {name, args},
   *   irq: { sources: [{handler|num, period, first, count, jitter, prio}], window: 'bench'|'all', lazyFp } }
   */
  function run(elf, opts) {
    opts = opts || {};
    const { mem, sp0 } = buildMemory(elf);
    loadSegments(elf, mem, !!opts.initData || !!opts.call);
    const cpu = new T.CPU(mem);
    const timer = new TM.Timer(opts.core);
    cpu.strict = timer.p.arch === 'v6m';
    const vtBase = vectorBase(elf);
    const hmap = NV ? NV.handlerMap(elf, mem, vtBase || 0, 16 + 128) : { byName: {}, names: {} };
    const irqOpts = opts.irq || {};
    const exc = NV
      ? new NV.Exc(cpu, timer, {
          nIrq: 128,
          vtor: vtBase || 0,
          window: opts.call ? 'all' : irqOpts.window || 'bench',
          lazyFp: irqOpts.lazyFp,
          names: hmap.names,
        })
      : null;
    cpu.exc = exc;
    const irqWarn = [];
    if (exc && irqOpts.sources)
      for (const src of irqOpts.sources) {
        let num = src.num;
        if (num == null && src.handler) num = hmap.byName[src.handler];
        if (num == null && src.handler === 'SysTick_Handler') num = 15;
        if (num == null || num < 2) {
          irqWarn.push('Nie znaleziono „' + src.handler + '” w tablicy wektorów');
          continue;
        }
        exc.addSource(Object.assign({}, src, { num }));
      }
    const fidx = funcIndex(elf);
    const F = elf.funcs;
    const self = new Float64Array(F.length),
      incl = new Float64Array(F.length),
      calls = new Uint32Array(F.length);
    const stack = [];
    const res = {
      benches: [],
      tests: [],
      outputs: [],
      logs: [],
      files: [],
      ext: [],
      checks: [],
      halted: null,
      cycles: 0,
      ins: 0,
    };
    // pliki i strumienie zapisywane przez program (printf → stdout, fopen/fprintf → nazwa pliku)
    const fds = new Map([
      [1, 'stdout'],
      [2, 'stderr'],
    ]);
    const fbufs = new Map();
    let nextFd = 3;
    const fileBuf = (name) => {
      let f = fbufs.get(name);
      if (!f) fbufs.set(name, (f = { bytes: [], size: 0 }));
      return f;
    };
    const benchOpen = new Map();
    let curTest = null,
      benchWin = 0;
    // system registers
    const sys = { dwtCtrl: 0, demcr: 0, cpacr: 0, stCtrl: 0, stLoad: 0, stStart: 0, vtor: 0 };
    mem.sysRead = (a) => {
      if (exc) {
        const v = exc.read(a);
        if (v !== null) return v;
      }
      switch (a) {
        case 0xe0001004:
          return Math.floor(timer.now()) >>> 0; // DWT->CYCCNT
        case 0xe0001000:
          return sys.dwtCtrl;
        case 0xe000edfc:
          return sys.demcr;
        case 0xe000ed88:
          return sys.cpacr;
        case 0xe000ed00:
          return CPUID[timer.p.id] || 0x410fc241;
        default:
          return 0;
      }
    };
    mem.sysWrite = (a, v, size) => {
      if (exc && exc.write(a, v, size)) return;
      switch (a) {
        case 0xe0001000:
          sys.dwtCtrl = v;
          break;
        case 0xe000edfc:
          sys.demcr = v;
          break;
        case 0xe000ed88:
          sys.cpacr = v;
          break;
        default:
          break;
      }
    };
    const rd32 = (a) => mem.r32(a);
    const rdVal = (type, a) => {
      switch (type) {
        case 0:
          return T.bitsf32(mem.r32(a));
        case 1:
          return mem.r32(a) | 0;
        case 2:
          return (mem.r16(a) << 16) >> 16;
        case 3:
          return mem.r32(a) >>> 0;
        case 4: {
          const b = new DataView(new ArrayBuffer(8));
          b.setUint32(0, mem.r32(a), true);
          b.setUint32(4, mem.r32(a + 4), true);
          return b.getFloat64(0, true);
        }
        case 5:
          return (mem.r8(a) << 24) >> 24;
        case 6:
          return mem.r16(a);
        default:
          return mem.r8(a);
      }
    };
    const tsize = [4, 4, 2, 4, 8, 1, 2, 1];
    cpu.onBkpt = (imm, c) => {
      const r0 = c.r[0],
        r1 = c.r[1],
        r2 = c.r[2],
        r3 = c.r[3];
      switch (imm) {
        case BK.EXIT:
          c.halted = { kind: 'exit', code: r0 | 0 };
          break;
        case BK.FAULT:
          c.halted = { kind: 'fault', msg: 'HardFault (kod ' + (r0 | 0) + ')', pc: c.pc };
          break;
        case BK.BENCH_BEGIN: {
          const name = r1 ? mem.cstr(r1) : 'bench' + r0;
          benchOpen.set(r0, {
            id: r0,
            name,
            snap: timer.snapshot(),
            selfSnap: Float64Array.from(self),
            t0: timer.now(),
          });
          if (exc) exc.startWindow();
          if (
            opts.traceBench !== undefined &&
            opts.traceBench !== null &&
            (opts.traceBench === name || opts.traceBench === r0)
          )
            timer.startTrace(opts.traceLimit || 4000);
          break;
        }
        case BK.BENCH_END: {
          const b = benchOpen.get(r0);
          if (!b) break;
          benchOpen.delete(r0);
          const d = TM.diffSnap(b.snap, timer.snapshot());
          const prof = [];
          for (let i = 0; i < F.length; i++) {
            const v = self[i] - b.selfSnap[i];
            if (v > 0) prof.push({ name: F[i].name, self: v });
          }
          prof.sort((x, y) => y.self - x.self);
          const trace = timer.trace ? timer.stopTrace() : null;
          res.benches.push({ id: b.id, name: b.name, ...d, profile: prof, trace });
          benchWin += timer.now() - b.t0;
          if (exc && !benchOpen.size) exc.stopWindow();
          break;
        }
        case BK.EXT_WRITE: {
          const name = mem.cstr(r0),
            size = r2 || 4;
          const s = elf.symbols.find((x) => x.name === name && (x.type === 1 || x.type === 0) && x.shndx > 0);
          if (!s)
            res.ext.push({
              name,
              value: r1 | 0,
              ok: false,
              msg:
                'Zmiennej „' +
                name +
                '” nie ma w ELF – optymalizator/LTO usunął ją, bo uznał, że nikt jej nie zmienia.',
            });
          else {
            try {
              if (size === 1) mem.w8(s.addr, r1);
              else if (size === 2) mem.w16(s.addr, r1);
              else mem.w32(s.addr, r1);
              res.ext.push({ name, value: r1 | 0, ok: true, addr: s.addr });
            } catch (e) {
              res.ext.push({ name, ok: false, msg: String(e.message) });
            }
          }
          break;
        }
        case BK.CHECK: {
          const p = r0;
          const ck = {
            kind: rd32(p),
            line: rd32(p + 4),
            expr: mem.cstr(rd32(p + 8)),
            file: mem.cstr(rd32(p + 12)),
            pass: rd32(p + 16) !== 0,
          };
          const alo = rd32(p + 20),
            ahi = rd32(p + 24),
            blo = rd32(p + 28),
            bhi = rd32(p + 32),
            tlo = rd32(p + 36),
            thi = rd32(p + 40);
          const f64 = (lo, hi) => {
            const b = new DataView(new ArrayBuffer(8));
            b.setUint32(0, lo, true);
            b.setUint32(4, hi, true);
            return b.getFloat64(0, true);
          };
          const i64 = (lo, hi) => (hi | 0) * 4294967296 + (lo >>> 0);
          switch (ck.kind) {
            case 2:
              ck.a = T.bitsf32(alo);
              ck.b = T.bitsf32(blo);
              ck.tol = T.bitsf32(tlo);
              break;
            case 3:
              ck.a = f64(alo, ahi);
              ck.b = f64(blo, bhi);
              ck.tol = f64(tlo, thi);
              break;
            case 5:
              ck.a = alo | 0;
              ck.b = blo | 0;
              ck.tol = T.bitsf32(tlo);
              ck.idx = alo | 0;
              ck.bad = blo | 0;
              break;
            default:
              ck.a = i64(alo, ahi);
              ck.b = i64(blo, bhi);
          }
          ck.test = curTest ? curTest.name : null;
          res.checks.push(ck);
          if (curTest) {
            curTest.checks.push(ck);
            if (!ck.pass) curTest.pass = false;
          }
          break;
        }
        case BK.TEST_BEGIN:
          curTest = { name: mem.cstr(r0), checks: [], pass: true, snap: timer.snapshot() };
          break;
        case BK.TEST_END:
          if (curTest) {
            const d = TM.diffSnap(curTest.snap, timer.snapshot());
            delete curTest.snap;
            curTest.cycles = d.cycles;
            res.tests.push(curTest);
            curTest = null;
          }
          break;
        case BK.OUTPUT: {
          const name = mem.cstr(r0),
            n = Math.min(r2, 100000),
            type = r3 & 7,
            sz = tsize[type];
          const vals = new Array(n);
          for (let i = 0; i < n; i++) vals[i] = rdVal(type, (r1 + i * sz) >>> 0);
          res.outputs.push({ name, type: OUT_TYPES[type], values: vals });
          break;
        }
        case BK.LOG:
          res.logs.push(mem.cstr(r0, 1024));
          break;
        case BK.WRITE: {
          const name = fds.get(r0);
          if (!name) {
            c.r[0] = 0xffffffff;
            break;
          }
          const f = fileBuf(name);
          for (let i = 0; i < r2 && f.bytes.length < FILE_LIMIT; i++) f.bytes.push(mem.r8((r1 + i) >>> 0));
          f.size += r2;
          c.r[0] = r2;
          break;
        }
        case BK.OPEN: {
          const name = mem.cstr(r0, 256);
          if ((r1 & 3) === 0 || !name) {
            c.r[0] = 0xffffffff; // tylko zapis: odczytu plików nie symulujemy
            break;
          }
          const f = fileBuf(name);
          if (r1 & 0x400) {
            f.bytes.length = 0; // O_TRUNC
            f.size = 0;
          }
          fds.set(nextFd, name);
          c.r[0] = nextFd++;
          break;
        }
        case BK.CLOSE:
          c.r[0] = fds.delete(r0) || r0 < 3 ? 0 : 0xffffffff;
          break;
        default:
          c.halted = { kind: 'bkpt', imm, pc: c.pc, msg: 'BKPT #' + imm };
      }
    };
    // profile-aware timer wrapper
    const fb = fidx.base,
      fa = fidx.arr;
    cpu.timer = {
      now() {
        return timer.now();
      },
      account(ins, pass, c) {
        timer.account(ins, pass, c);
        const k = (ins.addr - fb) >>> 1;
        const fi = k < fa.length ? fa[k] : -1;
        if (fi >= 0) self[fi] += timer.lastCost;
        if (c.taken && (ins.br === 'bl' || ins.br === 'blxr')) {
          const tk = (c.nextPC - fb) >>> 1,
            tf = tk < fa.length ? fa[tk] : -1;
          if (tf >= 0) calls[tf]++;
          stack.push({ ret: (ins.addr + ins.size) >>> 0, f: tf, t0: timer.now() });
        } else if (stack.length && c.nextPC === stack[stack.length - 1].ret) {
          const fr = stack.pop();
          if (fr.f >= 0) incl[fr.f] += timer.now() - fr.t0;
        }
      },
    };
    // entry
    if (opts.call) {
      const fsym = elf.symbols.find((s) => s.name === opts.call.name && s.type === 2);
      if (!fsym) throw new Error('Brak funkcji ' + opts.call.name + ' w ELF');
      cpu.r[13] = sp0 || 0x20010000;
      cpu.pc = fsym.addr;
      cpu.r[14] = T.MAGIC_RET | 1;
      (opts.call.args || []).slice(0, 4).forEach((v, i) => {
        cpu.r[i] = v >>> 0;
      });
    } else {
      const vt = vectorBase(elf);
      cpu.r[13] = sp0;
      cpu.pc = (mem.r32(vt + 4) & ~1) >>> 0;
      cpu.r[14] = T.MAGIC_RET | 1;
      if (!cpu.pc) throw new Error('Brak wektora resetu w ELF');
    }
    const t0 = Date.now();
    const halted = cpu.run(opts.maxIns || 50e6);
    res.wallMs = Date.now() - t0;
    res.halted = halted;
    for (const [name, f] of fbufs)
      res.files.push({ name, size: f.size, truncated: f.size > f.bytes.length, text: decodeText(f.bytes) });
    res.cycles = timer.now();
    res.ins = cpu.icount;
    res.summary = timer.snapshot();
    res.stats = timer.stats;
    res.funcs = F.map((f, i) => ({
      name: f.name,
      addr: f.addr,
      size: f.size,
      self: self[i],
      incl: incl[i],
      calls: calls[i],
    }))
      .filter((x) => x.self > 0 || x.calls > 0)
      .sort((a, b) => b.self - a.self);
    res.periph = mem.periph;
    res.periphLog = [...mem.periphLog.entries()].map(([a, n]) => ({ addr: a, n }));
    res.dpWarn = timer.dpWarn;
    res.ok = halted.kind === 'exit' || halted.kind === 'return';
    res.core = timer.p.id;
    if (exc) {
      const allWin = opts.call || irqOpts.window === 'all';
      res.irq = exc.report(res.cycles, allWin ? res.cycles : benchWin || res.cycles);
      res.irq.overload = halted.kind === 'limit' && exc.over.n > 0;
      if (res.irq.overload) {
        // limit osiągnięty, bo procedury obsługi zajmują cały czas procesora: lepszy opis niż ogólny limit
        res.halted = Object.assign({}, halted, {
          kind: 'overload',
          msg: 'Przeciążenie przerwaniami: procedury obsługi zajmują cały czas procesora, więc program główny nie kończy pracy. Zmniejsz częstotliwość przerwań albo skróć procedurę obsługi (szczegóły w zakładce Przerwania).',
        });
      }
      res.irq.warn = irqWarn;
      res.irq.handlers = Object.keys(hmap.byName);
    }
    if (halted.kind === 'return') {
      res.ret = { r0: cpu.r[0], r1: cpu.r[1], s0: cpu.f[0] };
    }
    return res;
  }

  CL.Machine = { run, buildMemory, loadSegments, vectorBase, BK, OUT_TYPES };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
