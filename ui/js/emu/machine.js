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
  const MEM_LIMIT = 256 * 2 ** 20; // najwięcej pamięci (wszystkie obszary ELF-u razem) dla jednego przebiegu
  const OUT_TYPES = ['f32', 'i32', 'i16', 'u32', 'f64', 'i8', 'u16', 'u8', 'i64', 'u64'];
  // 64-bit float from two little-endian words (one scratch buffer instead of a new DataView per value)
  const F64 = new DataView(new ArrayBuffer(8));
  function f64of(lo, hi) {
    F64.setUint32(0, lo, true);
    F64.setUint32(4, hi, true);
    return F64.getFloat64(0, true);
  }
  /** Zatrzymanie przez BK.FAULT (runtime/cl_startup.c). Kod 3: cl_HardFault (prawdziwy HardFault). Kod 1:
   *  cl_Default_Handler, czyli przerwanie bez własnej procedury obsługi: IPSR mówi, który wyjątek trwa, a srcNames
   *  (numer wyjątku → procedura podana w źródle przerwań) daje nazwę, pod którą użytkownik je dodał. */
  function faultHalt(code, ipsr, pc, srcNames) {
    if (code !== 1) return { kind: 'fault', msg: 'HardFault (kod ' + code + ')', pc };
    const num = ipsr & 0x1ff;
    if (!num)
      return {
        kind: 'fault',
        msg: 'Program wywołał domyślną procedurę obsługi przerwań (Default_Handler) poza przerwaniem.',
        pc,
        exc: 0,
      };
    const src = srcNames && srcNames[num];
    const sys = num < 16 && NV && NV.NAMES[num];
    const name =
      src ||
      (num >= 16
        ? 'IRQn ' + (num - 16) + ' (wyjątek ' + num + ')'
        : sys
          ? (sys === 'SVCall' ? 'SVC' : sys) + '_Handler'
          : 'wyjątek ' + num);
    const fix = src
      ? 'Dodaj tę procedurę w kodzie albo usuń źródło w zakładce Przerwania.'
      : 'Dodaj tę procedurę w kodzie albo nie włączaj tego przerwania.';
    return {
      kind: 'fault',
      msg: 'Przerwanie bez procedury obsługi (Default_Handler): ' + name + '. ' + fix,
      pc,
      exc: num,
    };
  }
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
    // 0xE0000000 and above: registers of the core (PPB: NVIC, SysTick, DWT…) and of the vendor, no memory
    // (Armv7-M ARM B3.1, Table B3-1). Contents placed there cannot be loaded; an empty section there (a struct laid
    // over the registers by the linker script) gets no RAM, so the accesses still reach the modelled registers.
    const SYS = 0xe0000000;
    const sysLoad = (a) => {
      throw new Error(
        `Segment ELF pod adresem 0x${(a >>> 0).toString(16)} leży w obszarze rejestrów rdzenia (od 0xE0000000), ` +
          'gdzie nie ma pamięci. Sprawdź adresy w skrypcie linkera.',
      );
    };
    const add = (lo, hi) => {
      if (lo < SYS) ranges.push([lo, Math.min(hi, SYS)]);
    };
    for (const p of elf.segments)
      if (p.type === 1 && p.memsz) {
        if (p.filesz) {
          if (p.paddr >>> 0 >= SYS) sysLoad(p.paddr);
          add(p.paddr >>> 0, (p.paddr >>> 0) + p.filesz);
        }
        add(p.vaddr >>> 0, (p.vaddr >>> 0) + p.memsz);
      }
    for (const s of elf.sections) if (s.flags & ELF.SHF_ALLOC && s.size) add(s.addr >>> 0, (s.addr >>> 0) + s.size);
    // initial SP
    const vt = vectorBase(elf);
    let sp0 = 0;
    if (vt !== null) {
      const seg = segFor(elf, vt);
      if (seg && vt - seg.paddr + 4 <= seg.filesz)
        sp0 = new DataView(elf.u8.buffer, elf.u8.byteOffset).getUint32(seg.offset + (vt - seg.paddr), true);
    }
    if (sp0) add((sp0 - 4) >>> 0, sp0 >>> 0);
    ranges.sort((a, b) => a[0] - b[0]);
    const clusters = [];
    for (const r of ranges) {
      const last = clusters[clusters.length - 1];
      const sameBank = last && r[0] >>> 24 === last[0] >>> 24;
      if (last && sameBank && r[0] <= last[1] + 0x100000) last[1] = Math.max(last[1], r[1]);
      else clusters.push([r[0], r[1]]);
    }
    const regions = clusters.map(([lo, hi]) => {
      const base = (lo & ~0xfff) >>> 0,
        end = Math.min(SYS, Math.ceil((hi + 0x400) / 0x1000) * 0x1000);
      return [base, end - base];
    });
    // druga linia obrony po elf.js (MAX_REGION): emulator trzyma każdy bajt obszarów w pamięci przeglądarki
    const total = regions.reduce((s, r) => s + r[1], 0);
    if (total > MEM_LIMIT)
      throw new Error(
        `Program potrzebuje ${Math.ceil(total / 2 ** 20)} MiB pamięci (sekcje i segmenty ELF), a emulator ` +
          `mieści najwyżej ${MEM_LIMIT / 2 ** 20} MiB. Zmniejsz bufory statyczne (duże tablice globalne, .bss) ` +
          'albo sprawdź adresy w skrypcie linkera.',
      );
    for (const [base, size] of regions) {
      const isFlash = base >= 0x08000000 && base < 0x10000000;
      try {
        mem.add(base, size, isFlash ? 'flash' : 'ram', isFlash);
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        throw new Error(
          `Brak pamięci na obszar ${Math.ceil(size / 2 ** 20)} MiB od 0x${base.toString(16)}. Zamknij inne karty ` +
            'albo zmniejsz bufory statyczne programu.',
        );
      }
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
  /** A memory fault just below the RAM that holds the initial stack, with SP down there too: the stack overflowed
   *  (the message of the fault alone only gives the address). */
  function stackHint(halted, mem, sp0, sp) {
    const m = halted.kind === 'fault' && /spoza mapy pamięci @0x([0-9a-f]+)/i.exec(halted.msg || '');
    const ram = m && sp0 ? mem.find((sp0 - 4) >>> 0) : null;
    if (!ram) return halted;
    const a = parseInt(m[1], 16);
    if (a >= ram.base || a < ram.base - 0x10000 || sp >>> 0 >= ram.base + 0x100) return halted;
    return Object.assign({}, halted, {
      msg:
        `Przepełnienie stosu: SP (0x${(sp >>> 0).toString(16)}) zszedł poniżej początku RAM ` +
        `(0x${ram.base.toString(16)}). Zmniejsz tablice lokalne albo głębokość rekurencji. (${halted.msg})`,
    });
  }
  /** Entry point: the reset vector (second word of the vector table). It has to point into the program's memory: an
   *  image without a vector table at its start gives a word of code as the address, and running from there would
   *  only execute garbage. */
  function resetPC(elf, mem) {
    const vt = vectorBase(elf);
    const a = vt === null ? 0 : (vt + 4) >>> 0;
    const r = vt === null ? null : mem.find(a);
    const pc = r && a + 4 <= r.end ? (mem.r32(a) & ~1) >>> 0 : 0;
    if (!pc) throw new Error('Brak wektora resetu w ELF');
    if (!mem.find(pc))
      throw new Error(
        `Wektor resetu (0x${pc.toString(16)}) nie wskazuje kodu programu: na początku obrazu nie ma tablicy wektorów ` +
          '(sekcja .isr_vector). Zbuduj program ze skryptem linkera, który ją tam umieszcza.',
      );
    return pc;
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
  /**
   * Function of every halfword of code: arr[key(addr)] = index into elf.funcs or -1; key(addr) = arr.length outside
   * the code. One table per cluster of functions (flash, RAM, ITCM…), stored one after another in arr: a single table
   * from the lowest to the highest function would take ~1 GB when code sits both in flash (0x08000000) and in RAM
   * (0x20000000). The largest cluster is checked first, the others only for addresses outside it.
   */
  function funcIndex(elf) {
    if (elf._fidx) return elf._fidx;
    const F = elf.funcs;
    const GAP = 0x10000; // a longer gap between two functions starts a new cluster
    const regs = [];
    for (const f of F) {
      // >>> 0: a function at 0x80000000 or above (a damaged symbol) must not become a negative address that merges
      // with the lowest cluster into one table of billions of entries
      const a = (f.addr & ~1) >>> 0,
        e = f.addr + f.size;
      const r = regs[regs.length - 1];
      if (r && a <= r.end + GAP) r.end = Math.max(r.end, e);
      else regs.push({ base: a, end: e });
    }
    regs.sort((x, y) => y.end - y.base - (x.end - x.base));
    let n = 0;
    for (const r of regs) {
      r.off = n;
      r.n = Math.max(0, (r.end - r.base + 1) >>> 1);
      n += r.n;
    }
    const arr = new Int32Array(n).fill(-1);
    const rb = regs.map((r) => r.base),
      rn = regs.map((r) => r.n),
      ro = regs.map((r) => r.off);
    const b0 = regs.length ? rb[0] : 0,
      n0 = regs.length ? rn[0] : 0;
    const key = (a) => {
      let k = (a - b0) >>> 1;
      if (k < n0) return k;
      for (let i = 1; i < rb.length; i++) {
        k = (a - rb[i]) >>> 1;
        if (k < rn[i]) return ro[i] + k;
      }
      return n;
    };
    F.forEach((f, i) => {
      for (let a = f.addr; a < f.addr + f.size; a += 2) arr[key(a)] = i;
    });
    // b0, n0: the largest cluster, for the inline fast path of the instruction loop
    return (elf._fidx = { arr, key, regions: regs.length, b0, n0 });
  }

  /** Sum of two snapshot differences (TM.diffSnap results); a may be null. */
  function addDiff(a, b) {
    if (!a)
      return Object.assign({}, b, { reasons: Object.assign({}, b.reasons), classes: Object.assign({}, b.classes) });
    for (const k in b) if (typeof b[k] === 'number') a[k] = (a[k] || 0) + b[k];
    for (const g of ['reasons', 'classes']) for (const k in b[g]) a[g][k] = (a[g][k] || 0) + b[g][k];
    return a;
  }
  // ---- compact pipeline trace -----------------------------------------------------------------------------------
  // Row flags (TraceBuf.fl)
  const TF = { PAIR: 1, H: 2, EXC: 4, IRQ: 8 };
  /** Decoded instruction as data only (no exec closure, no `_` scratch fields): what the pipeline view reads. */
  function plainIns(ins) {
    const o = {};
    for (const k in ins) {
      if (k.charAt(0) === '_') continue;
      const v = ins[k];
      if (v === null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') o[k] = v;
      else if (Array.isArray(v)) o[k] = v.slice();
    }
    return o;
  }
  /**
   * Pipeline trace in typed arrays (one row per executed instruction or exception event), for long traces:
   * ~30 bytes per row instead of an object. Columns: a address, s start cycle of E, st stall cycles before E, ex E
   * cycles, bp branch refill cycles after E, c cost (cycles the row added to the total, as in the profile), why stall
   * reason (index into whyNames), fl flags (TF), d call depth relative to the start of the traced span (0 = the
   * function the span starts in, clamped to 0…255). ins: address → decoded instruction; xs: row → exception event
   * {mn, kind}. get(i) returns a row in the shape of the array trace ({a, ins, s, st, ex, bp, why, pair, h, exc}).
   */
  class TraceBuf {
    constructor(limit) {
      this.limit = Math.max(1, limit | 0);
      this.n = 0;
      this.cap = 0;
      this.ins = new Map();
      this.xs = new Map();
      this.whyNames = [''];
      this.wi = new Map([['', 0]]);
      // set by Machine.run: position of row 0 in the traced span, start cycle of the span, end state
      this.pos0 = 0;
      this.t0 = 0;
      this.started = false;
      this.complete = false;
      this.truncated = false;
      this.grow(Math.min(this.limit, 4096));
    }
    grow(cap) {
      const cp = (A, B) => {
        if (A) B.set(A.subarray(0, this.n));
        return B;
      };
      this.a = cp(this.a, new Uint32Array(cap));
      this.s = cp(this.s, new Float64Array(cap));
      this.st = cp(this.st, new Float32Array(cap));
      this.ex = cp(this.ex, new Float32Array(cap));
      this.bp = cp(this.bp, new Float32Array(cap));
      this.c = cp(this.c, new Float32Array(cap));
      this.why = cp(this.why, new Uint8Array(cap));
      this.fl = cp(this.fl, new Uint8Array(cap));
      this.d = cp(this.d, new Uint8Array(cap));
      this.cap = cap;
    }
    /** Adds a timing-model trace entry; false when the buffer is full. */
    add(e, depth, irq) {
      if (this.n >= this.limit) return false;
      if (this.n >= this.cap) this.grow(Math.min(this.limit, this.cap * 2));
      const i = this.n++;
      let w = this.wi.get(e.why || '');
      if (w === undefined) {
        w = this.whyNames.push(e.why) - 1;
        this.wi.set(e.why, w);
      }
      let f = (e.pair ? TF.PAIR : 0) | (irq ? TF.IRQ : 0);
      if (e.exc) {
        f |= TF.EXC;
        this.xs.set(i, { mn: e.ins.mn, kind: e.exc });
        this.a[i] = 0xffffffff;
        this.c[i] = e.ex;
      } else {
        this.a[i] = e.a;
        if (!this.ins.has(e.a)) this.ins.set(e.a, e.ins);
        this.c[i] = 0;
      }
      this.s[i] = e.s;
      this.st[i] = e.st;
      this.ex[i] = e.ex;
      this.bp[i] = e.bp;
      this.why[i] = w;
      this.fl[i] = f;
      this.d[i] = depth < 0 ? 0 : depth > 255 ? 255 : depth;
      return true;
    }
    get length() {
      return this.n;
    }
    /**
     * Plain-object form for postMessage (pipeline trace computed in a Web Worker): columns cut to n rows (their
     * buffers go in `transfer`), decoded instructions without the execute closure and the timing model's scratch
     * fields. TraceBuf.unpack restores a TraceBuf with the same rows.
     */
    pack() {
      const o = {},
        transfer = [];
      for (const k of Object.keys(this)) {
        const v = this[k];
        if (ArrayBuffer.isView(v)) {
          o[k] = v.slice(0, this.n);
          transfer.push(o[k].buffer);
        } else if (k === 'ins') o.ins = [...v].map(([a, ins]) => [a, plainIns(ins)]);
        else if (typeof v !== 'function') o[k] = v;
      }
      o.cap = this.n;
      return { o, transfer };
    }
    static unpack(o) {
      o.ins = new Map(o.ins);
      return Object.setPrototypeOf(o, TraceBuf.prototype);
    }
    /** Row i as an object (fields of the array trace, plus c, d, irq). */
    get(i) {
      const f = this.fl[i];
      if (f & TF.EXC) {
        const x = this.xs.get(i);
        return {
          a: -1,
          ins: { mn: x.mn, ops: '', cls: 'exc', size: 0, addr: -1, target: -1, ri: [], wi: [], rs: [], ws: [] },
          s: this.s[i],
          st: 0,
          ex: this.ex[i],
          bp: 0,
          why: 'irq',
          exc: x.kind,
          c: this.c[i],
          d: this.d[i],
          irq: true,
          i,
        };
      }
      const a = this.a[i];
      return {
        a,
        ins: this.ins.get(a),
        s: this.s[i],
        st: this.st[i],
        ex: this.ex[i],
        bp: this.bp[i],
        why: this.whyNames[this.why[i]],
        pair: !!(f & TF.PAIR),
        h: f & TF.H ? 1 : 0,
        irq: !!(f & TF.IRQ),
        c: this.c[i],
        d: this.d[i],
        i,
      };
    }
  }

  /** Does function F[i] have the benchmark's name (also as an alias or a GCC/LLVM clone such as dot.constprop.0)? */
  function namedLike(f, name) {
    if (ELF.baseName(f.name) === name) return true;
    return (f.aliases || []).some((a) => ELF.baseName(a) === name);
  }

  /**
   * Uruchamia ELF. opts: { core: params, maxIns, traceBench: name|id|null, traceLimit, initData, call: {name, args},
   *   irq: { sources: [{handler|num, period, first, count, jitter, prio}], window: 'bench'|'all', lazyFp },
   *   trace: { bench: name|id, run, fn: {addr, size}, ranges: [[lo, hi], …], nth, seek, skip, limit, scope, halt } }
   *
   * opts.trace (pipeline view) records a compact trace (TraceBuf, res.trace) in the `run`-th window (0-based) of the
   * benchmark `bench` (only windows with detailed statistics, i.e. not nested in another benchmark). The traced span
   * starts at the window's first instruction, or at the `nth` (1-based) entry into function `fn` (its first
   * instruction reached from outside it: BL, BLX or a tail call) and then ends when that call returns, or at the
   * `nth` entry into the address ranges `ranges` (code inlined by LTO) and then ends with the window. `seek` (an
   * address) and `skip` (a row count) leave out the beginning of the span: rows are recorded from the first execution
   * of `seek` at or after position `skip`, at most `limit` rows. trace.pos0 is the position of row 0 in the span,
   * trace.complete = the span ended inside the buffer, trace.truncated = the buffer filled first. With `halt` the
   * program stops as soon as the trace is done (the other results are then incomplete). `scope` 'window' (known from
   * the analysis run) leaves the harness flag off, as in run.benches[].trace. The measurement itself is unchanged.
   *
   * Benchmarks (BKPT 0x10 … BKPT 0x11). The BKPT markers are not part of the measured program (on a board the same
   * macros read DWT->CYCCNT), so the timing model never sees them: a window holds exactly the instructions executed
   * between the two markers. Inside a window, a call made directly from the harness frame to the function named like
   * the benchmark (CL_BENCH_BEGIN(id, "dot") … dot(…)) is the measured call: cycles, instructions, pipeline modes,
   * reasons, profile and per-instruction stats then cover only that call (from the first instruction of the function to
   * its return, inclusive; the BL and argument setup are the caller's), scope = 'call'. Without such a call (function
   * inlined by LTO, own harness measuring a fragment) the whole window is measured, scope = 'window'.
   * `window` / `overhead` give the window totals and what the harness frame added (argument setup, BL, result store).
   * Invariant: Σ profile.self + irq + idle = cycles (cycles of code without a symbol are not in the profile).
   */
  function run(elf, opts) {
    opts = opts || {};
    const { mem, sp0 } = buildMemory(elf);
    loadSegments(elf, mem, !!opts.initData || !!opts.call);
    const cpu = new T.CPU(mem);
    const timer = new TM.Timer(opts.core);
    if (!timer.p.mve) cpu.noMve();
    cpu.isa = T.isaOf(timer.p); // encodings the core does not implement are UNDEFINED
    cpu.resetCcr(); // Armv6-M: every unaligned LDR/STR(H) faults (CCR.UNALIGN_TRP reads as one)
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
    const irqWarn = [],
      srcNames = {}; // numer wyjątku → procedura ze źródła przerwań (komunikat o przerwaniu bez procedury obsługi)
    if (exc && irqOpts.sources)
      for (const src of irqOpts.sources) {
        let num = src.num;
        if (num == null && src.handler) num = hmap.byName[src.handler];
        // SysTick (wyjątek 15) tylko wtedy, gdy program go definiuje: inaczej trafiłby do domyślnej procedury (HardFault)
        if (num == null && src.handler === 'SysTick_Handler' && (elf.funcs || []).some((f) => f.name === src.handler))
          num = 15;
        if (num == null || num < 2) {
          irqWarn.push('Nie znaleziono „' + src.handler + '” w tablicy wektorów');
          continue;
        }
        exc.addSource(Object.assign({}, src, { num }));
        if (src.handler && !srcNames[num]) srcNames[num] = src.handler;
      }
    const fidx = funcIndex(elf);
    const F = elf.funcs;
    const self = new Float64Array(F.length),
      incl = new Float64Array(F.length),
      calls = new Uint32Array(F.length),
      // active frames of each function on the profile stack: a recursive function adds its inclusive time only when
      // its outermost frame returns, so nested calls of itself are not counted twice
      open = new Uint32Array(F.length);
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
    // ---- compact trace (opts.trace), see the comment of run(). trState: 0 window not open yet, 1 waiting for the
    // start of the span, 2 inside the span, before the first recorded row (seek/skip), 3 recording, 4 done.
    const tro = opts.trace || null;
    let trHook = false, // the instruction loop calls traceBefore/traceAfter
      trState = 0,
      trBuf = null,
      trWin = null, // window being traced
      trSeen = 0, // windows of the traced benchmark seen so far
      trNth = 0, // entries into the target seen so far
      trPrev = -1, // address of the previous instruction (entry detection)
      trD0 = 0, // call depth at the start of the span
      trPos = 0, // rows of the span so far, the skipped ones too
      trIpsr = 0,
      trInCall = false,
      trLast = null, // instruction of the last recorded row: its cost and harness flag are set after accounting
      trFull = false;
    const trFn =
      tro && tro.fn ? { lo: (tro.fn.addr & ~1) >>> 0, hi: ((tro.fn.addr & ~1) + (tro.fn.size || 2)) >>> 0 } : null;
    let trIn = null; // address test for tro.ranges
    if (tro && tro.ranges && tro.ranges.length) {
      const lo = [],
        hi = [];
      tro.ranges
        .map((r) => [r[0] >>> 0, r[1] >>> 0])
        .sort((x, y) => x[0] - y[0])
        .forEach((r) => {
          lo.push(r[0]);
          hi.push(r[1]);
        });
      trIn = (a) => {
        let l = 0,
          h = lo.length - 1,
          k = -1;
        while (l <= h) {
          const m = (l + h) >> 1;
          if (lo[m] <= a) {
            k = m;
            l = m + 1;
          } else h = m - 1;
        }
        return k >= 0 && a < hi[k];
      };
    }
    const trNthWant = tro ? Math.max(1, tro.nth | 0) : 1,
      trSkip = tro ? Math.max(0, tro.skip | 0) : 0,
      trSeek = tro && tro.seek != null ? tro.seek >>> 0 : -1,
      trMarkH = !!tro && tro.scope !== 'window' && !trFn && !trIn;
    // receives the entries of the timing model (timer.trace) while the span is open
    const trSink = {
      get length() {
        return 0; // the timer's own limit never applies: TraceBuf has one
      },
      push(e) {
        if (trState === 2) {
          trPos++;
          return;
        }
        if (trState !== 3) return;
        if (!trBuf.add(e, stack.length - trD0, (cpu.ipsr | 0) !== trIpsr)) {
          trFull = true;
          trBuf.truncated = true;
          return;
        }
        trPos++;
        trLast = e.exc ? null : e.ins;
        if (trBuf.n >= trBuf.limit) trFull = true;
      },
    };
    const traceDone = () => {
      trState = 4;
      trHook = false;
      if (timer.trace === trSink) timer.trace = null;
      trBuf.entries = trNth;
      if (tro.halt) cpu.halted = { kind: 'trace', msg: 'Ślad zapisany' };
    };
    const traceBefore = (ins) => {
      const a = ins.addr;
      if (trState === 1) {
        let entry = true;
        if (trFn !== null) entry = a === trFn.lo && !(trPrev >= trFn.lo && trPrev < trFn.hi);
        else if (trIn !== null) entry = trIn(a) && !(trPrev >= 0 && trIn(trPrev));
        trPrev = a;
        if (!entry || ++trNth < trNthWant) return;
        trState = 2;
        trBuf.started = true;
        trD0 = stack.length;
        trBuf.t0 = timer.now();
        timer.trace = trSink;
      }
      if (trState === 2 && trPos >= trSkip && (trSeek < 0 || a === trSeek)) {
        trState = 3;
        trBuf.pos0 = trPos;
      }
      trInCall = cTag !== 0;
    };
    const traceAfter = (ins) => {
      if (trState < 2) return;
      if (trLast === ins) {
        const i = trBuf.n - 1;
        trBuf.c[i] = timer.lastCost;
        if (trMarkH && !trInCall) trBuf.fl[i] |= TF.H;
        trLast = null;
      }
      if (trFn !== null && stack.length < trD0) {
        trBuf.complete = trState === 3 && !trBuf.truncated;
        traceDone(); // the traced call returned
      } else if (trFull) {
        trBuf.truncated = true;
        traceDone();
      }
    };
    const benchOpen = new Map();
    let curTest = null,
      benchWin = 0;
    // harness BKPT just handled: the timing model skips it (bkSkip), nBk counts them
    let bkSkip = false,
      nBk = 0;
    // window with detailed statistics (the outermost open benchmark; nested benchmarks get totals only)
    let win = null;
    let syncWin = () => {}; // copies the state of `win` into the instruction loop (set below)
    // Per-instruction statistics of a span of execution, same shape as timer.stats: the global entry of an
    // instruction is copied the first time it runs in the span (tag on the instruction) and subtracted at the end.
    let spanTag = 0;
    const span = () => ({ tag: ++spanTag, base: new Map(), out: new Map() });
    const spanTouch = (sp, ins) => {
      const s = timer.stats.get(ins.addr);
      sp.base.set(
        ins.addr,
        s ? { n: s.n, cyc: s.cyc, stall: s.stall, br: s.br, pair: s.pair, why: Object.assign({}, s.why) } : null,
      );
    };
    const spanClose = (sp) => {
      for (const [a, b0] of sp.base) {
        const s = timer.stats.get(a);
        if (!s) continue;
        let o = sp.out.get(a);
        if (!o) sp.out.set(a, (o = { n: 0, cyc: 0, stall: 0, br: 0, why: {}, pair: 0 }));
        o.n += s.n - (b0 ? b0.n : 0);
        o.cyc += s.cyc - (b0 ? b0.cyc : 0);
        o.stall += s.stall - (b0 ? b0.stall : 0);
        o.br += s.br - (b0 ? b0.br : 0);
        o.pair += s.pair - (b0 ? b0.pair : 0);
        for (const k in s.why) {
          const v = s.why[k] - ((b0 && b0.why[k]) || 0);
          if (v) o.why[k] = (o.why[k] || 0) + v;
        }
      }
      sp.base.clear();
      sp.tag = ++spanTag; // the next interval of the same span copies its bases again
    };
    const callOpen = (w) => {
      w.sc = w.callSpan;
      w.callSnap = timer.snapshot();
      w.nCalls++;
      syncWin();
    };
    const callClose = (w) => {
      w.callAcc = addDiff(w.callAcc, TM.diffSnap(w.callSnap, timer.snapshot()));
      spanClose(w.callSpan);
      w.sc = null;
      syncWin();
    };
    // system registers
    const sys = { dwtCtrl: 0, demcr: 0, cpacr: 0, stCtrl: 0, stLoad: 0, stStart: 0, vtor: 0 };
    mem.sysRead = (a) => {
      if (exc) {
        const v = exc.read(a);
        if (v !== null) return v;
      }
      switch (a) {
        case 0xe0001004:
          return Math.floor(timer.ppbNow(cpu.curIns())) >>> 0; // DWT->CYCCNT
        case 0xe0001000:
          return sys.dwtCtrl;
        case 0xe000edfc:
          return sys.demcr;
        case 0xe000ed88:
          return sys.cpacr;
        case 0xe000ed14:
          return cpu.ccr;
        case 0xe000ef3c:
          return cpu.isa.fp ? cpu.fpdscr : 0;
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
        case 0xe000ed14:
          cpu.writeCcr(v);
          break;
        case 0xe000ef3c:
          if (cpu.isa.fp) cpu.writeFpdscr(v);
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
        case 4:
          return f64of(mem.r32(a), mem.r32(a + 4));
        case 5:
          return (mem.r8(a) << 24) >> 24;
        case 6:
          return mem.r16(a);
        case 8: // i64, u64 (enum z 8 bajtami): liczba JS, dokładna do 2^53
          return (mem.r32(a + 4) | 0) * 4294967296 + (mem.r32(a) >>> 0);
        case 9:
          return (mem.r32(a + 4) >>> 0) * 4294967296 + (mem.r32(a) >>> 0);
        default:
          return mem.r8(a);
      }
    };
    const tsize = [4, 4, 2, 4, 8, 1, 2, 1, 8, 8];
    cpu.onBkpt = (imm, c) => {
      const r0 = c.r[0],
        r1 = c.r[1],
        r2 = c.r[2],
        r3 = c.r[3];
      bkSkip = true;
      nBk++;
      switch (imm) {
        case BK.EXIT:
          c.halted = { kind: 'exit', code: r0 | 0 };
          break;
        case BK.FAULT:
          c.halted = faultHalt(r0 | 0, c.ipsr | 0, c.pc, srcNames);
          break;
        case BK.BENCH_BEGIN: {
          const name = r1 ? mem.cstr(r1) : 'bench' + r0;
          const prev = benchOpen.get(r0);
          if (prev && prev === win) {
            win = null; // BEGIN again without END: the old window is dropped
            syncWin();
          }
          const w = {
            id: r0,
            name,
            snap: timer.snapshot(),
            selfSnap: Float64Array.from(self),
            t0: timer.now(),
            depth: stack.length,
            ipsr: c.ipsr | 0,
            nCalls: 0,
            hw: 0, // instructions of exception handlers in the window / in the measured call
            hc: 0,
            callAcc: null,
            callSnap: null,
            sc: null,
          };
          if (win === null) {
            w.sw = span();
            w.callSpan = span();
            w.cself = new Float64Array(F.length);
            win = w;
            syncWin();
          }
          benchOpen.set(r0, w);
          if (exc) exc.startWindow();
          if (
            tro &&
            trState === 0 &&
            w === win &&
            (tro.bench === name || tro.bench === r0) &&
            trSeen++ === (tro.run | 0)
          ) {
            trState = 1;
            trHook = true;
            trWin = w;
            trIpsr = c.ipsr | 0;
            trBuf = new TraceBuf(tro.limit || 200000);
          }
          if (
            !tro &&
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
          const dw = TM.diffSnap(b.snap, timer.snapshot());
          const detail = b === win;
          if (detail) {
            if (b.sc) callClose(b); // END inside the measured call: the call ends here
            spanClose(b.sw);
            win = null;
            syncWin();
          }
          const isCall = detail && b.nCalls > 0;
          const d = isCall ? b.callAcc : dw;
          const prof = [];
          for (let i = 0; i < F.length; i++) {
            const v = isCall ? b.cself[i] : self[i] - b.selfSnap[i];
            if (v > 0) prof.push({ name: F[i].name, self: v });
          }
          prof.sort((x, y) => y.self - x.self);
          const trace = !tro && timer.trace ? timer.stopTrace() : null;
          if (trace && !isCall) for (const e of trace) delete e.h;
          if (b === trWin && trState > 0 && trState < 4) {
            // the traced window ends: the span (whole window, inlined code, or a call still open) ends here
            if (trState === 3) trBuf.complete = !trBuf.truncated;
            if (!isCall) for (let i = 0; i < trBuf.n; i++) trBuf.fl[i] &= ~TF.H;
            traceDone();
          }
          res.benches.push({
            id: b.id,
            name: b.name,
            ...d,
            scope: isCall ? 'call' : 'window',
            calls: b.nCalls,
            irqIns: detail ? (isCall ? b.hc : b.hw) : null,
            window: { cycles: dw.cycles, ins: dw.ins },
            overhead: { cycles: dw.cycles - d.cycles, ins: dw.ins - d.ins },
            profile: prof,
            stats: detail ? (isCall ? b.callSpan.out : b.sw.out) : null,
            trace,
          });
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
          const i64 = (lo, hi) => (hi | 0) * 4294967296 + (lo >>> 0);
          switch (ck.kind) {
            case 2:
              ck.a = T.bitsf32(alo);
              ck.b = T.bitsf32(blo);
              ck.tol = T.bitsf32(tlo);
              break;
            case 3:
              ck.a = f64of(alo, ahi);
              ck.b = f64of(blo, bhi);
              ck.tol = f64of(tlo, thi);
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
            type = (r3 & 15) <= 9 ? r3 & 15 : r3 & 7, // 0…7 jak dawniej, 8/9: i64/u64
            sz = tsize[type];
          const vals = new Array(n);
          for (let i = 0; i < n; i++) vals[i] = rdVal(type, (r1 + i * sz) >>> 0);
          const out = { name, type: OUT_TYPES[type], values: vals };
          if (r2 >>> 0 > n) out.total = r2 >>> 0; // obcięte: zakładka Wyjścia o tym mówi
          res.outputs.push(out);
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
          bkSkip = false; // not a harness code: an ordinary instruction that stops the program
          nBk--;
          c.halted = { kind: 'bkpt', imm, pc: c.pc, msg: 'BKPT #' + imm };
      }
    };
    // profile-aware timer wrapper
    const fkey = fidx.key,
      fa = fidx.arr,
      nTag = fa.length,
      fb0 = fidx.b0,
      fn0 = fidx.n0;
    // span tags of instructions, indexed like fa (a Map for code outside the symbol table): an instruction whose tag
    // differs from the span's runs for the first time in it. wTag / cTag: tags of the open window / measured call
    // (0 = none); copied from `win` into closure variables because this runs for every instruction.
    const tagW = new Int32Array(nTag),
      tagC = new Int32Array(nTag),
      tagWX = new Map(),
      tagCX = new Map();
    let wTag = 0,
      cTag = 0,
      wIpsr = 0,
      cself = null;
    syncWin = () => {
      wTag = win !== null ? win.sw.tag : 0;
      cTag = win !== null && win.sc !== null ? win.sc.tag : 0;
      wIpsr = win !== null ? win.ipsr : 0;
      cself = win !== null ? win.cself : null;
    };
    // calls and returns: call stack of the profile (inclusive time) and the measured call of the window
    const flow = (ins, c, inCall) => {
      // neither a branch nor a write to PC: no call and no return (a frame is popped only when the next PC is its
      // return address, i.e. the address right after a BL/BLX, which only that BL/BLX falls through to)
      if (!c.taken && ins.br === '') return;
      if (c.taken && (ins.br === 'bl' || ins.br === 'blxr')) {
        const tk = fkey(c.nextPC),
          tf = tk < nTag ? fa[tk] : -1;
        if (tf >= 0) {
          calls[tf]++;
          open[tf]++;
        }
        stack.push({ ret: (ins.addr + ins.size) >>> 0, f: tf, t0: timer.now() });
        const w = win;
        if (
          w !== null &&
          !inCall &&
          stack.length === w.depth + 1 &&
          tf >= 0 &&
          (c.ipsr | 0) === w.ipsr &&
          namedLike(F[tf], w.name)
        )
          callOpen(w);
      } else if (stack.length) {
        // return: to the newest frame, or (indirect branch) to one of the few below it. Some "calls" never return
        // to their BL, e.g. the Thumb-1 switch helpers __gnu_thumb1_case_* jump straight to the case label.
        let j = stack.length - 1;
        if (c.nextPC !== stack[j].ret) {
          j = -1;
          if (c.taken && (ins.br === 'ret' || ins.br === 'bx' || ins.br === 'ldrpc'))
            for (let i = stack.length - 2, lim = 8; i >= 0 && lim > 0; i--, lim--)
              if (stack[i].ret === c.nextPC) {
                j = i;
                break;
              }
        }
        if (j >= 0) {
          const now = timer.now();
          while (stack.length > j) {
            const fr = stack.pop();
            if (fr.f >= 0 && --open[fr.f] === 0) incl[fr.f] += now - fr.t0;
          }
          if (inCall && stack.length <= win.depth) callClose(win);
        }
      }
    };
    // instruction inside a benchmark window with detailed statistics
    const accountWin = (ins, pass, c) => {
      let k = (ins.addr - fb0) >>> 1;
      if (k >= fn0) k = fkey(ins.addr);
      const inCall = cTag !== 0;
      if (k < nTag) {
        if (tagW[k] !== wTag) {
          tagW[k] = wTag;
          spanTouch(win.sw, ins);
        }
        if (inCall && tagC[k] !== cTag) {
          tagC[k] = cTag;
          spanTouch(win.sc, ins);
        }
      } else {
        if (tagWX.get(ins.addr) !== wTag) {
          tagWX.set(ins.addr, wTag);
          spanTouch(win.sw, ins);
        }
        if (inCall && tagCX.get(ins.addr) !== cTag) {
          tagCX.set(ins.addr, cTag);
          spanTouch(win.sc, ins);
        }
      }
      timer.account(ins, pass, c);
      const cost = timer.lastCost;
      const fi = k < nTag ? fa[k] : -1;
      if (fi >= 0) {
        self[fi] += cost;
        if (inCall) cself[fi] += cost;
      }
      if (c.ipsr !== wIpsr) {
        win.hw++;
        if (inCall) win.hc++;
      }
      if (!inCall && timer.trace !== null && !tro) {
        // trace entry of the harness frame (argument setup, BL, result store): h = 1
        const tr = timer.trace,
          e = tr[tr.length - 1];
        if (e && e.ins === ins) e.h = 1;
      }
      flow(ins, c, inCall);
    };
    cpu.timer = {
      now() {
        return timer.now();
      },
      account(ins, pass, c) {
        if (bkSkip) {
          bkSkip = false; // harness BKPT: costs nothing and does not disturb the pipeline model
          return;
        }
        if (trHook) traceBefore(ins);
        if (wTag !== 0) {
          accountWin(ins, pass, c);
          if (trHook) traceAfter(ins);
          return;
        }
        timer.account(ins, pass, c);
        let k = (ins.addr - fb0) >>> 1;
        if (k >= fn0) k = fkey(ins.addr);
        const fi = k < nTag ? fa[k] : -1;
        if (fi >= 0) self[fi] += timer.lastCost;
        flow(ins, c, false);
        if (trHook) traceAfter(ins);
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
      cpu.r[13] = sp0;
      cpu.pc = resetPC(elf, mem);
      cpu.r[14] = T.MAGIC_RET | 1;
    }
    const t0 = Date.now();
    const halted = cpu.run(opts.maxIns || 50e6);
    res.wallMs = Date.now() - t0;
    res.halted = stackHint(halted, mem, sp0, cpu.r[13]);
    for (const [name, f] of fbufs)
      res.files.push({ name, size: f.size, truncated: f.size > f.bytes.length, text: decodeText(f.bytes) });
    res.cycles = timer.now();
    res.ins = cpu.icount - nBk; // without the harness BKPTs, like every other count
    res.bkpts = nBk;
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
    res.trace = trBuf;
    res.periph = mem.periph;
    res.periphLog = [...mem.periphLog.entries()].map(([a, n]) => ({ addr: a, n }));
    res.dpWarn = timer.dpWarn;
    res.ok = halted.kind === 'exit' || halted.kind === 'return';
    res.core = timer.p.id;
    if (exc) {
      const allWin = opts.call || irqOpts.window === 'all';
      res.irq = exc.report(res.cycles, allWin ? res.cycles : benchWin || res.cycles);
      // overload: the NVIC model stopped a run starved by periodic sources (NV.STARVED_CHAIN tail-chains in a row),
      // or the instruction limit came while the handlers chained into each other or took >= 90% of the time;
      // a long program with light interrupts keeps the plain limit message
      res.irq.overload =
        halted.kind === 'overload' ||
        (halted.kind === 'limit' && exc.over.n > 0 && (exc.chain >= 100 || res.irq.load >= 0.9));
      if (res.irq.overload) {
        // procedury obsługi zajmują cały czas procesora: lepszy opis niż ogólny limit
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

  /**
   * Szybki przebieg funkcjonalny (bez modelu czasu, przerwań i profilu) dla harnessu dokładności: program woła
   * mierzoną funkcję w pętli, a przed każdą iteracją CL_ACC_NEXT() (BKPT 0x70) pyta o dane, po niej CL_ACC_DONE()
   * (BKPT 0x71) oddaje wyniki. opts: { core: parametry rdzenia (CL.Timing.CORES[…]), next(mem) → true/false (false:
   * koniec), done(mem), perIter: limit instrukcji jednej iteracji (domyślnie 50 mln), maxIns: limit całości }.
   * Zwraca { ok, halted, ins, iters }. Wynik halted.kind 'exit' to zwykły koniec (next zwróciło false).
   */
  function loop(elf, opts) {
    // rdzeń: obiekt modelu albo jego identyfikator (wątek roboczy dostaje tylko 'm4', 'm7'…)
    const p = (typeof opts.core === 'string' ? TM.CORES[opts.core] : opts.core) || TM.CORES.m4;
    const { mem, sp0 } = buildMemory(elf);
    loadSegments(elf, mem, false);
    const cpu = new T.CPU(mem);
    if (!p.mve) cpu.noMve();
    cpu.isa = T.isaOf(p);
    cpu.resetCcr();
    mem.sysRead = (a) => {
      switch (a) {
        case 0xe0001004:
          return cpu.icount >>> 0; // DWT->CYCCNT: bez modelu czasu liczba instrukcji
        case 0xe000ed14:
          return cpu.ccr;
        case 0xe000ef3c:
          return cpu.isa.fp ? cpu.fpdscr : 0;
        case 0xe000ed00:
          return CPUID[p.id] || 0x410fc241;
        default:
          return 0;
      }
    };
    mem.sysWrite = (a, v) => {
      if (a === 0xe000ed14) cpu.writeCcr(v);
      else if (a === 0xe000ef3c && cpu.isa.fp) cpu.writeFpdscr(v);
    };
    const perIter = opts.perIter || 50e6;
    let iters = 0,
      iterStart = 0,
      inIter = false;
    cpu.onBkpt = (imm, c) => {
      switch (imm) {
        case BK.EXIT:
          c.halted = { kind: 'exit', code: c.r[0] | 0 };
          break;
        case BK.FAULT:
          c.halted = faultHalt(c.r[0] | 0, c.ipsr | 0, c.pc, null);
          break;
        case 0x70: {
          const go = !!opts.next(mem);
          c.r[0] = go ? 1 : 0;
          inIter = go;
          iterStart = c.icount;
          break;
        }
        case 0x71:
          opts.done(mem);
          inIter = false;
          iters++;
          iterStart = c.icount;
          break;
        case BK.WRITE:
          c.r[0] = c.r[2]; // printf w funkcji: tekst pominięty
          break;
        case BK.OPEN:
          c.r[0] = 0xffffffff;
          break;
        case BK.CLOSE:
          c.r[0] = 0;
          break;
        case BK.BENCH_BEGIN:
        case BK.BENCH_END:
        case BK.EXT_WRITE:
        case BK.CHECK:
        case BK.TEST_BEGIN:
        case BK.TEST_END:
        case BK.OUTPUT:
        case BK.LOG:
          break;
        default:
          c.halted = { kind: 'bkpt', imm, pc: c.pc, msg: 'BKPT #' + imm };
      }
    };
    cpu.r[13] = sp0;
    cpu.pc = resetPC(elf, mem);
    cpu.r[14] = T.MAGIC_RET | 1;
    const maxIns = opts.maxIns || Infinity;
    const slice = Math.min(perIter, 1e6);
    let halted = null;
    while (!halted) {
      halted = cpu.run(slice);
      if (halted.kind === 'limit') {
        halted = null;
        cpu.halted = null;
        if (inIter && cpu.icount - iterStart > perIter)
          halted = {
            kind: 'limit',
            msg: `Funkcja nie wróciła po ${Math.round(perIter / 1e6)} mln instrukcji w iteracji ${iters + 1} (pętla bez końca?).`,
          };
        // outside the measured function the harness runs a few instructions between iterations (the start-up code
        // before the first one: data copy, .bss zeroing): a program stuck there must stop too, maxIns is often unset
        else if (!inIter && cpu.icount - iterStart > 4 * perIter)
          halted = {
            kind: 'limit',
            msg: iters
              ? `Program nie wrócił do pętli iteracji po ${Math.round((4 * perIter) / 1e6)} mln instrukcji od końca ` +
                `iteracji ${iters}: funkcja mogła nadpisać pamięć programu (zapis poza bufor?).`
              : `Program nie doszedł do pierwszej iteracji po ${Math.round((4 * perIter) / 1e6)} mln instrukcji: ` +
                'start programu (inicjalizacja, konstruktory) się zapętlił.',
          };
        else if (cpu.icount > maxIns)
          halted = { kind: 'limit', msg: `Przekroczono limit ${Math.round(maxIns / 1e6)} mln instrukcji.` };
      }
    }
    return { ok: halted.kind === 'exit' || halted.kind === 'return', halted, ins: cpu.icount, iters };
  }

  CL.Machine = { run, loop, buildMemory, loadSegments, vectorBase, BK, OUT_TYPES, TraceBuf, TF };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
