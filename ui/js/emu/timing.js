/* CortexLab: modele czasowe rdzeni Cortex-M.
 *
 * Rdzenie skalarne in-order (M0, M0+, M3, M4, M33) to scoreboard: instrukcja startuje, gdy wolny jest etap
 * wykonania (i FPU, jeśli go używa) i gotowe są jej argumenty.
 *   M0/M0+: tabele czasów instrukcji z Technical Reference Manual (TRM).
 *   M3/M4:  TRM (czasy instrukcji, nakładanie odczytów, P = 1…3) i modele potoku GCC
 *           (gcc/config/arm/cortex-m4.md, cortex-m4-fpu.md).
 *   M33:    ARM nie publikuje czasów instrukcji, model używa wartości M4.
 * Cortex-M7: dual-issue. Reguły parowania i latencje z niezależnych pomiarów na STM32H730
 *   (quinapalus.com/cm7cycles.html) uzupełnione modelem gcc/config/arm/cortex-m7.md; predykcja skoków
 *   (licznik 2-bitowy + BTAC), cache I/D albo TCM. Kara za błędną predykcję to założenie modelu.
 * Przerwania: wejście według ARM (M0 16, M0+ 15, M3/M4/M33 12, M7 12–14 cykli), tail-chaining 6 według TRM
 *   M3/M4; wyjście, tail-chaining pozostałych rdzeni i koszt odkładania FPU to założenia modelu.
 * Źródło każdej wartości domyślnej opisuje PROVENANCE (pokazywane w Ustawieniach).
 *
 * Każdy przebieg liczy też: "bez potoku" (instrukcja przechodzi wszystkie etapy, zanim ruszy następna),
 * "ideał" (pełny potok bez przestojów i kar za skoki) oraz koszty wejścia i wyjścia z przerwań.
 */
(function (CL) {
  'use strict';

  const MEM_DEF = { model: 'ideal', ws: 5, art: true, artLines: 64, dLines: 8, icKB: 16, dcKB: 16, line: 32, miss: 10 };
  const BASE = {
    clockMHz: 168,
    stages: 3,
    dual: false,
    arch: 'v7em',
    branchP: 2,
    blP: 2,
    itFold: true,
    aluLat: 1,
    mulCycles: 1,
    mulLat: 1,
    mlaCycles: 1,
    mul32: false,
    longMulFast: 1,
    longMulSlow: 1,
    longMacFast: 1,
    longMacSlow: 1,
    ldCycles: 2,
    ldPipelined: 1,
    stImmCycles: 1,
    stRegCycles: 2,
    ldrdCycles: 3,
    aguPenalty: 1,
    ldAguPenalty: 0,
    shiftLat: 0,
    divMin: 2,
    divMax: 12,
    hwDiv: true,
    fpAddLat: 2,
    fpMulLat: 2,
    fpArithLat: 1,
    fpMovLat: 1,
    fpCvtLat: 2,
    fpCmpLat: 1,
    fpMacOcc: 3,
    fpMacLat: 4,
    fpMacAccLat: 3,
    fpDivOcc: 14,
    fpDivLat: 15,
    fpXferCycles: 1,
    fpXfer2Cycles: 2,
    fpLdCycles: 2,
    fpStCycles: 1,
    fpLdDCycles: 3,
    hasFPU: true,
    hasDP: false,
    hasDSP: true,
    fpv5: false,
    unaligned: true,
    prioBits: 4,
    irqEntry: 12,
    irqExit: 12,
    irqTail: 6,
    irqLazyFp: 17,
    bpMispredict: 0,
    bpFirst: 0,
  };
  function core(over) {
    const c = Object.assign({}, BASE, over);
    c.mem = Object.assign({}, MEM_DEF, over.mem || {});
    c.gcc = Object.assign({}, over.gcc || { cpu: 'cortex-m4', fpu: 'fpv4-sp-d16' });
    return c;
  }

  const CORES = {
    m0: core({
      id: 'm0',
      name: 'Cortex-M0',
      short: 'M0',
      family: 'STM32F0',
      clockMHz: 48,
      arch: 'v6m',
      stages: 3,
      branchP: 2,
      blP: 3,
      itFold: false,
      ldCycles: 2,
      ldPipelined: 2,
      stImmCycles: 2,
      stRegCycles: 2,
      aguPenalty: 0,
      hwDiv: false,
      hasFPU: false,
      hasDSP: false,
      unaligned: false,
      prioBits: 2,
      irqEntry: 16,
      irqExit: 16,
      irqTail: 6,
      gcc: { cpu: 'cortex-m0', fpu: null },
    }),
    m0p: core({
      id: 'm0p',
      name: 'Cortex-M0+',
      short: 'M0+',
      family: 'STM32G0 / L0 / C0 / U0',
      clockMHz: 64,
      arch: 'v6m',
      stages: 2,
      branchP: 1,
      blP: 2,
      itFold: false,
      ldCycles: 2,
      ldPipelined: 2,
      stImmCycles: 2,
      stRegCycles: 2,
      aguPenalty: 0,
      hwDiv: false,
      hasFPU: false,
      hasDSP: false,
      unaligned: false,
      prioBits: 2,
      irqEntry: 15,
      irqExit: 15,
      irqTail: 6,
      gcc: { cpu: 'cortex-m0plus', fpu: null },
    }),
    m3: core({
      id: 'm3',
      name: 'Cortex-M3',
      short: 'M3',
      family: 'STM32F1 / F2 / L1',
      clockMHz: 72,
      arch: 'v7m',
      mlaCycles: 2,
      mulLat: 1,
      longMulFast: 3,
      longMulSlow: 5,
      longMacFast: 4,
      longMacSlow: 7,
      hasFPU: false,
      hasDSP: false,
      gcc: { cpu: 'cortex-m3', fpu: null },
    }),
    m4: core({
      id: 'm4',
      name: 'Cortex-M4F (FPv4-SP)',
      short: 'M4F',
      family: 'STM32F3 / F4 / G4 / L4 / WB',
      clockMHz: 168,
      gcc: { cpu: 'cortex-m4', fpu: 'fpv4-sp-d16' },
    }),
    m33: core({
      id: 'm33',
      name: 'Cortex-M33 (FPv5-SP)',
      short: 'M33',
      family: 'STM32L5 / U5 / H5 / WBA',
      clockMHz: 160,
      arch: 'v8mm',
      fpv5: true,
      gcc: { cpu: 'cortex-m33', fpu: 'fpv5-sp-d16' },
    }),
    m7: core({
      id: 'm7',
      name: 'Cortex-M7 (FPv5-DP)',
      short: 'M7',
      family: 'STM32F7 / H7',
      clockMHz: 480,
      dual: true,
      stages: 6,
      hasDP: true,
      fpv5: true,
      mulLat: 2,
      ldLat: 2,
      aguPenalty: 0,
      ldAguPenalty: 1,
      shiftLat: 1,
      fpAddLat: 3,
      fpMulLat: 3,
      fpArithLat: 3,
      fpMovLat: 1,
      fpCvtLat: 3,
      fpCmpLat: 3,
      fpMacOcc: 1,
      fpMacLat: 5,
      fpMlaLat: 6,
      fpMacAccLat: 3,
      fpDivOcc: 16,
      fpDivLat: 18,
      fpSqrtOcc: 14,
      fpSqrtLat: 16,
      dpAddOcc: 2,
      dpAddLat: 4,
      dpMulOcc: 5,
      dpMulLat: 7,
      dpMacOcc: 4,
      dpMacLat: 10,
      dpMlaLat: 11,
      dpDivOcc: 30,
      dpDivLat: 32,
      dpSqrtOcc: 28,
      dpSqrtLat: 30,
      bpMispredict: 7,
      bpFirst: 2,
      irqEntry: 12,
      irqExit: 12,
      irqTail: 6,
      mem: { model: 'tcm' },
      gcc: { cpu: 'cortex-m7', fpu: 'fpv5-d16' },
    }),
  };
  const CORE_ORDER = ['m0', 'm0p', 'm3', 'm4', 'm33', 'm7'];
  const M4_DEFAULT = CORES.m4;

  // Skąd pochodzi wartość domyślna parametru: trm = Technical Reference Manual, arm = inne publikacje ARM,
  // gcc = model potoku w GCC, meas = niezależne pomiary, typ = typowe taktowanie rodziny STM32, model = założenie.
  const SRC_LABEL = { trm: 'TRM', arm: 'ARM', gcc: 'GCC', meas: 'pomiary', typ: 'typowe', model: 'założenie' };
  const PROVENANCE = (() => {
    const v6 = {
      clockMHz: 'typ',
      branchP: 'trm',
      blP: 'trm',
      ldCycles: 'trm',
      ldPipelined: 'trm',
      stImmCycles: 'trm',
      mulCycles: 'trm',
      irqEntry: 'arm',
    };
    const v7 = {
      clockMHz: 'typ',
      branchP: 'trm',
      ldCycles: 'trm',
      ldPipelined: 'trm',
      stImmCycles: 'trm',
      stRegCycles: 'trm',
      aguPenalty: 'gcc',
      mlaCycles: 'trm',
      divMin: 'trm',
      divMax: 'trm',
      longMulFast: 'trm',
      longMulSlow: 'trm',
      longMacFast: 'trm',
      longMacSlow: 'trm',
      irqEntry: 'arm',
      irqTail: 'trm',
    };
    const fp4 = {
      fpAddLat: 'gcc',
      fpMulLat: 'gcc',
      fpMacOcc: 'trm',
      fpMacLat: 'gcc',
      fpMacAccLat: 'gcc',
      fpDivOcc: 'trm',
      fpDivLat: 'gcc',
    };
    return {
      m0: v6,
      m0p: v6,
      m3: v7,
      m4: Object.assign({}, v7, fp4),
      m33: { clockMHz: 'typ', irqEntry: 'arm' },
      m7: {
        clockMHz: 'typ',
        irqEntry: 'arm',
        ldLat: 'gcc',
        mulLat: 'meas',
        aguPenalty: 'meas',
        shiftLat: 'meas',
        fpAddLat: 'meas',
        fpMulLat: 'meas',
        fpMacLat: 'meas',
        fpMlaLat: 'meas',
        fpMacAccLat: 'meas',
        fpMacOcc: 'gcc',
        fpDivOcc: 'meas',
        fpDivLat: 'meas',
        fpSqrtOcc: 'meas',
        fpSqrtLat: 'meas',
        dpAddLat: 'meas',
        dpMulLat: 'meas',
        dpDivLat: 'meas',
        dpMacLat: 'meas',
        dpMlaLat: 'meas',
        dpMacOcc: 'gcc',
      },
    };
  })();
  function provenance(coreId, key) {
    const s = (PROVENANCE[coreId] || {})[key] || 'model';
    return { key: s, label: SRC_LABEL[s] };
  }

  const REASON = {
    load: 'czeka na dane z pamięci (load)',
    agu: 'adres zależy od wyniku poprzedniej instrukcji',
    mul: 'czeka na wynik mnożenia',
    div: 'czeka na wynik dzielenia',
    alu: 'czeka na wynik ALU',
    fpu: 'latencja FPU (wynik potrzebny od razu)',
    'fpu-busy': 'jednostka FPU zajęta (VMLA/VFMA/VDIV)',
    flags: 'czeka na flagi',
    branch: 'opróżnienie potoku po skoku',
    mispredict: 'błędnie przewidziany skok (M7)',
    fetch: 'pobieranie instrukcji (flash / chybienie cache)',
    dfetch: 'odczyt danych (flash / chybienie cache)',
    irq: 'wejście / wyjście z przerwania',
    pair: 'brak pary do dual-issue (M7)',
  };

  class Cache {
    constructor(kb, line) {
      this.line = line || 32;
      this.cap = Math.max(1, Math.floor(((kb || 16) * 1024) / this.line));
      this.m = new Map();
      this.t = 0;
    }
    touch(addr) {
      const l = Math.floor(addr / this.line);
      if (this.m.has(l)) {
        this.m.set(l, ++this.t);
        return true;
      }
      this.m.set(l, ++this.t);
      if (this.m.size > this.cap) {
        let o = -1,
          ot = Infinity;
        for (const [k, v] of this.m)
          if (v < ot) {
            ot = v;
            o = k;
          }
        this.m.delete(o);
      }
      return false;
    }
  }
  const MEMCLS = new Set([
    'load',
    'store',
    'loadm',
    'storem',
    'loadd',
    'stored',
    'tb',
    'fpload',
    'fpstore',
    'fploadd',
    'fpstored',
    'fploadm',
    'fpstorem',
  ]);
  const FPARITH = new Set(['fpadd', 'fpmul', 'fparith', 'fpmov', 'fpcvt', 'fpcmp', 'fpmac', 'fpdiv', 'fpflag']);
  const MULCLS = new Set(['mul', 'mac']);

  // Reguły parowania Cortex-M7 (dual-issue): dwie instrukcje z jednego cyklu nie mogą być zależne,
  // nie mogą obie dostępować do pamięci, obie mnożyć, obie liczyć FP, obie przesuwać; skok tylko jako druga.
  function pairOK(a, b) {
    if (!a || !b) return false;
    const ca = a.cls,
      cb = b.cls;
    if (
      ca === 'div' ||
      cb === 'div' ||
      ca === 'bkpt' ||
      cb === 'bkpt' ||
      ca === 'undef' ||
      cb === 'undef' ||
      ca === 'it'
    )
      return false;
    if (a.br || ca === 'branch' || ca === 'call' || ca === 'tb') return false;
    if (MEMCLS.has(ca) && MEMCLS.has(cb)) return false;
    if (MULCLS.has(ca) && MULCLS.has(cb)) return false;
    if (FPARITH.has(ca) && FPARITH.has(cb)) return false;
    if (a.shift && b.shift) return false;
    if (
      ca === 'loadm' ||
      ca === 'storem' ||
      cb === 'loadm' ||
      cb === 'storem' ||
      ca === 'fploadm' ||
      cb === 'fploadm' ||
      ca === 'fpstorem' ||
      cb === 'fpstorem'
    )
      return false;
    if (a.dp || b.dp) return false;
    if (ca === 'fpxfer2' || cb === 'fpxfer2' || ca === 'loadd' || cb === 'loadd' || ca === 'stored' || cb === 'stored')
      return false;
    for (let i = 0; i < a.wi.length; i++) if (b.ri.indexOf(a.wi[i]) >= 0 || b.wi.indexOf(a.wi[i]) >= 0) return false;
    for (let i = 0; i < a.ws.length; i++) if (b.rs.indexOf(a.ws[i]) >= 0 || b.ws.indexOf(a.ws[i]) >= 0) return false;
    if (a.wf && (b.rf || b.cond >= 0)) return false; // druga instrukcja nie może czytać flag ustawianych przez pierwszą
    if (a.wfp && (b.rfp || b.wfp)) return false;
    return true;
  }

  class Timer {
    constructor(params) {
      const base = (params && params.id && CORES[params.id]) || CORES.m4;
      this.p = Object.assign({}, base, params || {});
      this.p.mem = Object.assign({}, base.mem, (params && params.mem) || {});
      this.reset();
    }
    reset() {
      this.exFree = 0;
      this.fpuFree = 0;
      this.ir = new Float64Array(16);
      this.ia = new Float64Array(16);
      this.iw = new Array(16).fill('');
      this.fr = new Float64Array(32);
      this.fa = new Float64Array(32);
      this.fw = new Array(32).fill('');
      this.flagsReady = 0;
      this.fpflagsReady = 0;
      this.prevLoad = false;
      this.prevLoadDst = -1;
      this.prevBlocks = false;
      this.prev16 = false;
      this.prevBranch = false;
      this.stats = new Map();
      this.reasonTotals = {};
      this.classTotals = {};
      this.trace = null;
      this.traceLimit = 4000;
      this.lastCost = 0;
      this.lastStart = 0;
      this.nIns = 0;
      this.nFP = 0;
      this.fpCycles = 0;
      this.stallTotal = 0;
      this.branchCycles = 0;
      this.nonPipe = 0;
      this.ideal = 0;
      this.irqCycles = 0;
      this.idle = 0;
      this.pairs = 0;
      this.memCycles = 0;
      this.icache = new Map();
      this.dcache = new Map();
      this.icTick = 0;
      this.lastLine = -1;
      this.lineStart = 0;
      const m = this.p.mem;
      this.ic = new Cache(m.icKB, m.line);
      this.dc = new Cache(m.dcKB, m.line);
      this.bpt = new Map();
      this.dpWarn = 0;
      // M7
      this.cyc = -1;
      this.slot = 2;
      this.busy = -1;
      this.lastIns = null;
    }
    now() {
      return this.p.dual ? Math.max(this.cyc + 1, this.busy + 1) : this.exFree;
    }
    startTrace(limit) {
      this.trace = [];
      if (limit) this.traceLimit = limit;
    }
    stopTrace() {
      const t = this.trace;
      this.trace = null;
      return t;
    }

    // ---- pamięć ---------------------------------------------------------------
    inFlash(a) {
      return a >= 0x08000000 && a < 0x08400000;
    }
    cacheable(a) {
      return (
        this.inFlash(a) ||
        (a >= 0x24000000 && a < 0x24100000) ||
        (a >= 0x30000000 && a < 0x30050000) ||
        (a >= 0xc0000000 && a < 0xe0000000)
      );
    }
    fetchPenalty(ins) {
      const m = this.p.mem,
        a = ins.addr;
      if (m.model === 'cache') return this.cacheable(a) ? (this.ic.touch(a) ? 0 : m.miss) : 0;
      if (m.model !== 'flash' || !this.inFlash(a)) return 0;
      const line = a >>> 4;
      if (line === this.lastLine) return 0;
      const wasSeq = !this.prevBranch,
        spent = this.now() - this.lineStart;
      this.lastLine = line;
      this.lineStart = this.now();
      if (m.art) {
        if (this.icache.has(line)) {
          this.icache.set(line, ++this.icTick);
          return 0;
        }
        this.icache.set(line, ++this.icTick);
        if (this.icache.size > m.artLines) {
          let o = -1,
            ot = Infinity;
          for (const [k, v] of this.icache)
            if (v < ot) {
              ot = v;
              o = k;
            }
          this.icache.delete(o);
        }
      }
      return wasSeq ? Math.max(0, m.ws - Math.max(0, spent - 1)) : m.ws;
    }
    dataPenalty(addr) {
      const m = this.p.mem;
      if (m.model === 'cache') return this.cacheable(addr) ? (this.dc.touch(addr) ? 0 : m.miss) : 0;
      if (m.model !== 'flash' || !this.inFlash(addr)) return 0;
      if (!m.art) return m.ws;
      const line = addr >>> 4;
      if (this.dcache.has(line)) {
        this.dcache.set(line, ++this.icTick);
        return 0;
      }
      this.dcache.set(line, ++this.icTick);
      if (this.dcache.size > m.dLines) {
        let o = -1,
          ot = Infinity;
        for (const [k, v] of this.dcache)
          if (v < ot) {
            ot = v;
            o = k;
          }
        this.dcache.delete(o);
      }
      return m.ws;
    }
    unaligned(ins, c) {
      const a = c.ea,
        k = ins.mem;
      if (k === 'w') return (a & 3) === 0 ? 0 : a & 1 ? 2 : 1;
      if (k === 'h' || k === 'sh') return a & 1 ? 1 : 0;
      return 0;
    }
    // ---- predykcja skoków (M7): licznik 2-bit dla warunkowych, BTAC dla bezwarunkowych
    predict(ins, taken) {
      const P = this.p,
        a = ins.addr;
      if (ins.cond >= 0 || ins.br === 'cb' || ins.itc >= 0) {
        let s = this.bpt.get(a);
        if (s === undefined) s = ins.target >= 0 && ins.target < a ? 2 : 1; // wstecz = taken
        const pred = s >= 2;
        this.bpt.set(a, taken ? Math.min(3, s + 1) : Math.max(0, s - 1));
        return pred === taken ? 0 : P.bpMispredict;
      }
      if (!taken) return 0;
      if (ins.br === 'ret' || ins.br === 'bxr' || ins.br === 'ldrpc' || ins.cls === 'tb') {
        // pośrednie: stos powrotów / brak predykcji celu
        if (ins.br === 'ret' || (ins.br === 'bxr' && ins.ops === 'lr'))
          return this.bpt.has(a) ? 1 : (this.bpt.set(a, 1), P.bpFirst + 1);
        return P.bpMispredict;
      }
      if (this.bpt.has(a)) return 0;
      this.bpt.set(a, 3);
      return P.bpFirst;
    }

    // ---- wyjątki ---------------------------------------------------------------
    excEvent(kind, cycles, label) {
      const start = this.now();
      if (this.p.dual) {
        this.busy = start + cycles - 1;
        this.cyc = this.busy;
        this.slot = 2;
        this.lastIns = null;
      } else this.exFree = start + cycles;
      this.prevLoad = false;
      this.prevBlocks = false;
      this.prevBranch = true;
      this.lastLine = -1;
      this.irqCycles += cycles;
      this.reasonTotals.irq = (this.reasonTotals.irq || 0) + cycles;
      this.nonPipe += cycles;
      this.ideal += cycles;
      this.lastStart = start;
      this.lastCost = cycles;
      if (this.trace && this.trace.length < this.traceLimit)
        this.trace.push({
          a: -1,
          ins: { mn: label, ops: '', cls: 'exc', size: 0, addr: -1, target: -1, ri: [], wi: [], rs: [], ws: [] },
          s: start,
          st: 0,
          ex: cycles,
          bp: 0,
          why: 'irq',
          exc: kind,
        });
      return start;
    }
    skipTo(t) {
      // WFI/WFE: czas bezczynności do najbliższego zdarzenia
      const n = this.now();
      if (t <= n) return 0;
      this.idle += t - n;
      if (this.p.dual) {
        this.busy = t - 1;
        this.cyc = t - 1;
        this.slot = 2;
        this.lastIns = null;
      } else this.exFree = t;
      return t - n;
    }

    account(ins, pass, c) {
      if (this.p.dual) this.accountDual(ins, pass, c);
      else this.accountScalar(ins, pass, c);
    }

    // ---- rdzenie skalarne (M0/M0+/M3/M4/M33) --------------------------------------
    accountScalar(ins, pass, c) {
      const P = this.p,
        cls = ins.cls,
        free = this.exFree;
      let need = free,
        why = '';
      const fpen = this.fetchPenalty(ins);
      if (fpen) {
        need += fpen;
        why = 'fetch';
      }
      const isFP = cls.charCodeAt(0) === 102 && cls.charCodeAt(1) === 112;
      const isMem = MEMCLS.has(cls);
      if (!pass) {
        this.finish(ins, need, need - free, why, 1, 0, false, fpen);
        this.exFree = need + 1;
        this.prevLoad = false;
        this.prevBlocks = false;
        this.prev16 = ins.size === 2;
        this.prevBranch = false;
        return;
      }
      const ri = ins.ri,
        ar = ins.ar;
      for (let k = 0; k < ri.length; k++) {
        const r = ri[k];
        if (r === 15) continue;
        const isA = isMem && ar.length && ar.indexOf(r) >= 0;
        const t = isA ? this.ia[r] : this.ir[r];
        if (t > need) {
          need = t;
          why = isA && this.iw[r] === 'alu' ? 'agu' : this.iw[r];
        }
      }
      if ((ins.rf || c.inIT) && this.flagsReady > need) {
        need = this.flagsReady;
        why = 'flags';
      }
      if (isFP || ins.rs.length) {
        const rs = ins.rs;
        for (let k = 0; k < rs.length; k++) {
          const s = rs[k];
          const t = cls === 'fpmac' && k >= ins.accFrom ? this.fa[s] : this.fr[s];
          if (t > need) {
            need = t;
            why = this.fw[s] || 'fpu';
          }
        }
        if (ins.rfp && this.fpflagsReady > need) {
          need = this.fpflagsReady;
          why = 'fpu';
        }
        if (isFP && this.fpuFree > need) {
          need = this.fpuFree;
          why = 'fpu-busy';
        }
      }
      const start = need,
        stall = start - free - fpen;
      let ex = 1,
        occ = 0,
        lat = P.aluLat,
        wcls = 'alu',
        bpen = 0,
        extra = 0;
      const taken = c.taken;
      switch (cls) {
        case 'alu':
        case 'nop':
        case 'undef':
          break;
        case 'it':
          ex = P.itFold && this.prev16 && !this.prevBranch ? 0 : 1;
          break;
        case 'bkpt':
          ex = 0;
          break;
        case 'mul':
        case 'mac':
          if (ins.long) {
            const big = c.divA >= 65536 || c.divA < -65536 || c.divB >= 65536 || c.divB < -65536;
            ex = cls === 'mac' ? (big ? P.longMacSlow : P.longMacFast) : big ? P.longMulSlow : P.longMulFast;
          } else ex = ins.mla ? P.mlaCycles : P.mul32 && ins.size === 2 ? 32 : P.mulCycles;
          lat = Math.max(ex, P.mulLat);
          wcls = 'mul';
          break;
        case 'div': {
          const a = Math.abs(c.divA),
            b = Math.abs(c.divB) || 1;
          const bits = Math.max(0, 32 - Math.clz32(a) - (32 - Math.clz32(b)));
          ex = Math.min(P.divMax, Math.max(P.divMin, 2 + Math.ceil(bits / 4)));
          lat = ex;
          wcls = 'div';
          break;
        }
        case 'load':
        case 'fpload': {
          const pipe =
            P.ldPipelined < P.ldCycles &&
            this.prevLoad &&
            !ins.wb &&
            !this.prevBlocks &&
            !(ar.indexOf(this.prevLoadDst) >= 0);
          ex = pipe ? P.ldPipelined : cls === 'fpload' ? P.fpLdCycles : P.ldCycles;
          lat = ex;
          wcls = 'load';
          extra += this.unaligned(ins, c) + this.dataPenalty(c.ea);
          if (ins.br === 'ldrpc' && taken) bpen = P.branchP;
          if (cls === 'fpload') occ = ex;
          break;
        }
        case 'store':
        case 'fpstore':
          ex = ins.regoff ? P.stRegCycles : cls === 'fpstore' ? P.fpStCycles : P.stImmCycles;
          if (cls === 'fpstore') occ = ex;
          break;
        case 'loadd':
        case 'stored':
          ex = P.ldrdCycles;
          lat = ex;
          wcls = 'load';
          if (cls === 'loadd') extra += this.dataPenalty(c.ea);
          break;
        case 'fploadd':
        case 'fpstored':
          ex = P.fpLdDCycles;
          lat = ex;
          wcls = 'load';
          occ = ex;
          break;
        case 'loadm':
          ex = 1 + ins.n;
          lat = ex;
          wcls = 'load';
          if (ins.br === 'ret' && taken) bpen = P.branchP + (P.arch === 'v6m' ? 1 : 0);
          break; // POP{..,PC}: M3/M4 1+N+P, M0 4+N, M0+ 3+N
        case 'storem':
          ex = 1 + ins.n;
          break;
        case 'fploadm':
        case 'fpstorem':
          ex = 1 + ins.n;
          lat = ex;
          wcls = 'load';
          occ = ex;
          break;
        case 'tb':
          ex = 2;
          bpen = P.branchP;
          break; // TRM M4: TBB/TBH 2+P
        case 'branch':
        case 'call':
          ex = 1;
          if (taken) bpen = cls === 'call' && ins.size === 4 ? P.blP : P.branchP;
          break;
        case 'fpadd':
          occ = 1;
          lat = P.fpAddLat;
          wcls = 'fpu';
          break;
        case 'fpmul':
          occ = 1;
          lat = P.fpMulLat;
          wcls = 'fpu';
          break;
        case 'fparith':
          occ = 1;
          lat = P.fpArithLat;
          wcls = 'fpu';
          break;
        case 'fpmov':
          occ = 1;
          lat = P.fpMovLat;
          wcls = 'fpu';
          break;
        case 'fpcvt':
          occ = 1;
          lat = P.fpCvtLat;
          wcls = 'fpu';
          break;
        case 'fpcmp':
          occ = 1;
          lat = P.fpCmpLat;
          wcls = 'fpu';
          break;
        case 'fpflag':
          occ = 1;
          lat = 1;
          wcls = 'fpu';
          break;
        case 'fpxfer':
          ex = P.fpXferCycles;
          occ = ex;
          lat = ex;
          wcls = 'fpu';
          break;
        case 'fpxfer2':
          ex = P.fpXfer2Cycles;
          occ = ex;
          lat = ex;
          wcls = 'fpu';
          break;
        case 'fpmac':
          occ = P.fpMacOcc;
          lat = P.fpMacLat;
          wcls = 'fpu';
          break;
        case 'fpdiv':
          occ = P.fpDivOcc;
          lat = P.fpDivLat;
          wcls = 'fpu';
          break;
        default:
          break;
      }
      if (ins.dp && !P.hasDP) this.dpWarn++;
      ex += extra;
      if (extra) this.memCycles += extra;
      this.writeResults(ins, start, lat, ex, wcls);
      if (occ) this.fpuFree = start + occ;
      this.finish(ins, start, stall, why, ex, bpen, isFP, fpen);
      this.exFree = start + ex + bpen;
      this.prevLoad = (cls === 'load' || cls === 'fpload') && !ins.wb;
      this.prevLoadDst = cls === 'load' && ins.wi.length ? ins.wi[0] : -1;
      this.prevBlocks = cls === 'store' && ins.regoff;
      this.prev16 = ins.size === 2;
      this.prevBranch = taken;
    }
    writeResults(ins, start, lat, ex, wcls) {
      const P = this.p,
        wi = ins.wi,
        cls = ins.cls;
      for (let k = 0; k < wi.length; k++) {
        const r = wi[k];
        const rl = wcls === 'load' && (cls === 'loadm' || cls === 'fploadm') ? ex : lat;
        this.ir[r] = start + rl;
        this.iw[r] = wcls;
        this.ia[r] =
          start + rl + (wcls === 'alu' || wcls === 'mul' ? P.aguPenalty : wcls === 'load' ? P.ldAguPenalty : 0);
      }
      if (ins.wb && ins.ar.length) {
        const b = ins.ar[0];
        this.ir[b] = start + 1;
        this.ia[b] = start + 1 + P.aguPenalty;
        this.iw[b] = 'alu';
      }
      // fa: kiedy wynik może być akumulatorem VMLA/VFMA (wynik MAC: fpMacAccLat, inne wyniki FPU: o cykl wcześniej)
      const accAt = wcls === 'load' ? start + lat : cls === 'fpmac' ? start + P.fpMacAccLat : start + lat - 1;
      const ws = ins.ws;
      for (let k = 0; k < ws.length; k++) {
        this.fr[ws[k]] = start + lat;
        this.fa[ws[k]] = accAt;
        this.fw[ws[k]] = wcls === 'load' ? 'load' : 'fpu';
      }
      if (ins.wf) this.flagsReady = start + 1;
      if (ins.wfp) this.fpflagsReady = start + lat;
    }
    finish(ins, start, stall, why, ex, bpen, isFP, fpen) {
      const before = this.exFree;
      this.lastStart = start;
      this.lastCost = start - before + ex + bpen;
      this.nIns++;
      this.nonPipe += this.p.stages - 1 + ex + (fpen || 0);
      this.ideal += ex;
      if (isFP) {
        this.nFP++;
        this.fpCycles += ex;
      }
      if (fpen) {
        this.reasonTotals.fetch = (this.reasonTotals.fetch || 0) + fpen;
        this.memCycles += fpen;
      }
      if (stall > 0) {
        this.stallTotal += stall;
        this.reasonTotals[why || 'alu'] = (this.reasonTotals[why || 'alu'] || 0) + stall;
      }
      if (bpen) {
        this.branchCycles += bpen;
        this.reasonTotals.branch = (this.reasonTotals.branch || 0) + bpen;
      }
      this.classTotals[ins.cls] = (this.classTotals[ins.cls] || 0) + ex;
      this.stat(ins, stall, bpen, why, false);
      if (this.trace && this.trace.length < this.traceLimit)
        this.trace.push({
          a: ins.addr,
          ins,
          s: start,
          st: stall + (fpen || 0),
          ex,
          bp: bpen,
          why: fpen && !stall ? 'fetch' : why,
        });
    }
    stat(ins, stall, bpen, why, paired) {
      let s = this.stats.get(ins.addr);
      if (!s) {
        s = { n: 0, cyc: 0, stall: 0, br: 0, why: {}, pair: 0 };
        this.stats.set(ins.addr, s);
      }
      s.n++;
      s.cyc += this.lastCost;
      s.stall += stall;
      s.br += bpen;
      if (paired) s.pair++;
      if (stall > 0) s.why[why || 'alu'] = (s.why[why || 'alu'] || 0) + stall;
    }

    // ---- Cortex-M7: dual-issue -----------------------------------------------------
    accountDual(ins, pass, c) {
      const P = this.p,
        cls = ins.cls;
      const isFP = cls.charCodeAt(0) === 102 && cls.charCodeAt(1) === 112;
      const isMem = MEMCLS.has(cls);
      const before = this.now();
      let need = 0,
        why = '';
      const fpen = this.fetchPenalty(ins);
      if (fpen) {
        need = before + fpen;
        why = 'fetch';
      }
      if (pass) {
        const ri = ins.ri,
          ar = ins.ar;
        for (let k = 0; k < ri.length; k++) {
          const r = ri[k];
          if (r === 15) continue;
          const isA = isMem && ar.length && ar.indexOf(r) >= 0;
          let t = isA ? this.ia[r] : this.ir[r];
          if (cls === 'mac' && this.iw[r] === 'mul' && (r === ins.iacc || (ins.iaccs && ins.iaccs.indexOf(r) >= 0)))
            t -= 1; // akumulator MLA/UMLAL: bypass
          if (r === ins.shr && this.iw[r] === 'alu') t += P.shiftLat; // przesunięcie wyniku poprzedniej instrukcji
          if (t > need) {
            need = t;
            why = isA && this.iw[r] === 'alu' ? 'agu' : this.iw[r];
          }
        }
        if ((ins.rf || c.inIT) && this.flagsReady > need) {
          need = this.flagsReady;
          why = 'flags';
        }
        const rs = ins.rs;
        for (let k = 0; k < rs.length; k++) {
          const s = rs[k];
          const t = cls === 'fpmac' && k >= ins.accFrom ? this.fa[s] : this.fr[s];
          if (t > need) {
            need = t;
            why = this.fw[s] || 'fpu';
          }
        }
        if (ins.rfp && this.fpflagsReady > need) {
          need = this.fpflagsReady;
          why = 'fpu';
        }
        if (isFP && !isMem && this.fpuFree > need) {
          need = this.fpuFree;
          why = 'fpu-busy';
        }
      }
      const canPair =
        pass && this.slot === 1 && this.cyc > this.busy && pairOK(this.lastIns, ins) && need <= this.cyc && !fpen;
      const start = canPair ? this.cyc : Math.max(need, before);
      const stall = canPair ? 0 : Math.max(0, start - before - fpen);
      let occ = 1,
        lat = 1,
        wcls = 'alu',
        fpOcc = 0,
        bpen = 0,
        extra = 0;
      const taken = c.taken;
      if (pass)
        switch (cls) {
          case 'alu':
          case 'nop':
          case 'undef':
            break;
          case 'it':
            occ = 0;
            break;
          case 'bkpt':
            occ = 0;
            break;
          case 'mul':
          case 'mac':
            lat = P.mulLat;
            wcls = 'mul';
            break; // UMULL/UMLAL: przepustowość 1, latencja jak MUL (pomiary)
          case 'div': {
            const q = c.divB ? Math.floor(Math.abs(c.divA) / Math.abs(c.divB)) : 0;
            occ = 3 + Math.ceil((32 - Math.clz32(q)) / 2);
            lat = occ;
            wcls = 'div';
            break;
          }
          case 'load':
            lat = P.ldLat;
            wcls = 'load';
            extra = this.unaligned(ins, c) + this.dataPenalty(c.ea);
            break;
          case 'fpload':
            lat = P.ldLat;
            wcls = 'load';
            extra = this.dataPenalty(c.ea);
            break;
          case 'store':
          case 'fpstore':
            break;
          case 'loadd':
            lat = P.ldLat + 1;
            occ = 1;
            wcls = 'load';
            extra = this.dataPenalty(c.ea);
            break;
          case 'stored':
            break;
          case 'fploadd':
            lat = 3;
            occ = 2;
            wcls = 'load';
            break;
          case 'fpstored':
            occ = 2;
            break;
          case 'loadm':
          case 'fploadm':
            occ = Math.max(1, Math.ceil(ins.n / (cls === 'loadm' ? 2 : 1)));
            lat = occ + 1;
            wcls = 'load';
            break;
          case 'storem':
          case 'fpstorem':
            occ = Math.max(1, Math.ceil(ins.n / (cls === 'storem' ? 2 : 1)));
            break;
          case 'tb':
            occ = 2;
            lat = 2;
            break;
          case 'branch':
          case 'call':
            break;
          case 'fpadd':
            lat = ins.dp ? P.dpAddLat : P.fpAddLat;
            fpOcc = ins.dp ? P.dpAddOcc : 1;
            wcls = 'fpu';
            break;
          case 'fpmul':
            lat = ins.dp ? P.dpMulLat : P.fpMulLat;
            fpOcc = ins.dp ? P.dpMulOcc : 1;
            wcls = 'fpu';
            break;
          case 'fparith':
          case 'fpcvt':
          case 'fpcmp':
            lat = ins.dp ? 4 : P.fpArithLat;
            fpOcc = ins.dp ? 2 : 1;
            wcls = 'fpu';
            break;
          case 'fpmov':
            lat = P.fpMovLat;
            fpOcc = 1;
            wcls = 'fpu';
            break;
          case 'fpflag':
            lat = 1;
            fpOcc = 1;
            wcls = 'fpu';
            break;
          case 'fpxfer':
            lat = 1;
            wcls = 'fpu';
            break;
          case 'fpxfer2':
            lat = 2;
            occ = 1;
            wcls = 'fpu';
            break;
          case 'fpmac':
            lat = ins.dp ? (ins.fused ? P.dpMacLat : P.dpMlaLat) : ins.fused ? P.fpMacLat : P.fpMlaLat;
            fpOcc = ins.dp ? P.dpMacOcc : P.fpMacOcc;
            wcls = 'fpu';
            break;
          case 'fpdiv': {
            const sq = ins.mn.startsWith('vsqrt');
            lat = ins.dp ? (sq ? P.dpSqrtLat : P.dpDivLat) : sq ? P.fpSqrtLat : P.fpDivLat;
            fpOcc = ins.dp ? (sq ? P.dpSqrtOcc : P.dpDivOcc) : sq ? P.fpSqrtOcc : P.fpDivOcc;
            wcls = 'fpu';
            break;
          }
          default:
            break;
        }
      if (
        pass &&
        (cls === 'branch' ||
          cls === 'call' ||
          cls === 'tb' ||
          ins.br === 'ret' ||
          ins.br === 'ldrpc' ||
          ins.cond >= 0 ||
          ins.br === 'cb')
      ) {
        if (ins.br || cls === 'branch' || cls === 'call' || cls === 'tb') bpen = this.predict(ins, !!taken);
      }
      occ += extra;
      if (extra) this.memCycles += extra;
      if (pass) this.writeResults(ins, start, lat + extra, occ, wcls);
      if (fpOcc) this.fpuFree = start + fpOcc;
      // stan issue
      if (canPair) {
        this.slot = 2;
        this.lastIns = null;
        this.pairs++;
      } else {
        this.cyc = start;
        this.slot = 1;
        this.lastIns = ins;
      }
      if (occ > 1) {
        this.busy = Math.max(this.busy, start + occ - 1);
        this.slot = 2;
        this.lastIns = null;
      }
      if (occ === 0 && !canPair) {
        this.cyc = start - 1;
        this.slot = 2;
      }
      const redirect = taken && (cls === 'branch' || cls === 'call' || cls === 'tb' || ins.br);
      if (redirect || bpen) {
        this.slot = 2;
        this.lastIns = null;
        if (bpen) this.busy = Math.max(this.busy, start + bpen);
      }
      // statystyki
      const after = this.now();
      this.lastStart = start;
      this.lastCost = after - before;
      this.nIns++;
      this.nonPipe += P.stages - 1 + Math.max(1, occ) + (fpen || 0);
      this.ideal += Math.max(occ, 1) / 2;
      if (isFP) {
        this.nFP++;
        this.fpCycles += Math.max(occ, 1);
      }
      if (fpen) {
        this.reasonTotals.fetch = (this.reasonTotals.fetch || 0) + fpen;
        this.memCycles += fpen;
      }
      if (stall > 0) {
        this.stallTotal += stall;
        this.reasonTotals[why || 'alu'] = (this.reasonTotals[why || 'alu'] || 0) + stall;
      }
      if (bpen) {
        this.branchCycles += bpen;
        const k = bpen >= P.bpMispredict ? 'mispredict' : 'branch';
        this.reasonTotals[k] = (this.reasonTotals[k] || 0) + bpen;
      }
      this.classTotals[cls] = (this.classTotals[cls] || 0) + Math.max(occ, 1);
      this.stat(ins, stall, bpen, why, canPair);
      if (this.trace && this.trace.length < this.traceLimit)
        this.trace.push({
          a: ins.addr,
          ins,
          s: start,
          st: stall + (fpen || 0),
          ex: Math.max(occ, 1),
          bp: bpen,
          why: fpen && !stall ? 'fetch' : why,
          pair: canPair,
        });
      this.prevBranch = taken;
    }

    snapshot() {
      return {
        cycles: this.now(),
        ins: this.nIns,
        stall: this.stallTotal,
        branch: this.branchCycles,
        fpIns: this.nFP,
        fpCycles: this.fpCycles,
        nonPipe: this.nonPipe,
        ideal: this.ideal,
        irq: this.irqCycles,
        idle: this.idle,
        pairs: this.pairs,
        mem: this.memCycles,
        reasons: Object.assign({}, this.reasonTotals),
        classes: Object.assign({}, this.classTotals),
      };
    }
  }

  function diffSnap(a, b) {
    const r = { reasons: {}, classes: {} };
    for (const k of [
      'cycles',
      'ins',
      'stall',
      'branch',
      'fpIns',
      'fpCycles',
      'nonPipe',
      'ideal',
      'irq',
      'idle',
      'pairs',
      'mem',
    ])
      r[k] = (b[k] || 0) - (a[k] || 0);
    for (const k in b.reasons) {
      const v = b.reasons[k] - (a.reasons[k] || 0);
      if (v) r.reasons[k] = v;
    }
    for (const k in b.classes) {
      const v = b.classes[k] - (a.classes[k] || 0);
      if (v) r.classes[k] = v;
    }
    return r;
  }

  // Tryby potoku dla jednego pomiaru: bez potoku / zimny / rozgrzany / ideał
  function pipeModes(sn, warm) {
    const ideal = Math.max(1, Math.round(sn.ideal));
    return {
      nonPipe: Math.round(sn.nonPipe),
      cold: sn.cycles,
      warm: warm != null ? warm : null,
      ideal,
      util: sn.cycles ? Math.min(1, ideal / sn.cycles) : 0,
      cpi: sn.ins ? sn.cycles / sn.ins : 0,
      ipc: sn.cycles ? sn.ins / sn.cycles : 0,
      speedup: sn.cycles ? sn.nonPipe / sn.cycles : 0,
    };
  }

  function staticLoop(bodyIn, params, iters) {
    const byAddr = new Map(bodyIn.map((x, i) => [x.addr, i]));
    const body = [];
    let k = 0,
      guard = 0;
    while (k < bodyIn.length && guard++ < 4 * bodyIn.length) {
      const ins = bodyIn[k];
      body.push(ins);
      if (k === bodyIn.length - 1) break;
      if (
        ins.cls === 'branch' &&
        ins.cond < 0 &&
        !(ins.itc >= 0) &&
        ins.br === 'b' &&
        byAddr.has(ins.target) &&
        byAddr.get(ins.target) > k
      ) {
        ins._jt = true;
        k = byAddr.get(ins.target);
        continue;
      }
      k++;
    }
    const t = new Timer(params);
    iters = iters || 4;
    const fake = { inIT: false, taken: false, ea: 0x20000000, divA: 1 << 16, divB: 1 << 8 };
    const per = [];
    for (let it = 0; it < iters; it++) {
      const s0 = t.now(),
        n0 = t.nonPipe,
        i0 = t.ideal;
      for (let i = 0; i < body.length; i++) {
        const ins = body[i];
        fake.taken = (i === body.length - 1 && ins.cls === 'branch') || !!ins._jt;
        fake.inIT = ins.itc !== undefined && ins.itc >= 0;
        if (it === iters - 1 && i === 0) t.startTrace(body.length + 2);
        t.account(ins, true, fake);
      }
      per.push({ c: t.now() - s0, np: t.nonPipe - n0, id: t.ideal - i0 });
    }
    const last = per[per.length - 1];
    return {
      perIter: last.c,
      warm: per.map((x) => x.c),
      trace: t.stopTrace(),
      reasons: t.reasonTotals,
      nonPipe: last.np,
      ideal: last.id,
    };
  }

  CL.Timing = {
    Timer,
    CORES,
    CORE_ORDER,
    M4_DEFAULT,
    REASON,
    diffSnap,
    staticLoop,
    pairOK,
    pipeModes,
    provenance,
    PROVENANCE,
    SRC_LABEL,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
