/* CortexLab — model wyjątków Cortex-M: NVIC, SysTick, SVC/PendSV, priorytety i wywłaszczanie,
 * tail-chaining, leniwe odkładanie kontekstu FPU (lazy stacking), WFI, symulowane źródła przerwań.
 *
 * Koszty wejścia/wyjścia/tail-chain pochodzą z profilu rdzenia (CL.Timing.CORES). Zbierane są
 * statystyki na każde przerwanie: opóźnienie obsługi, czas ciała ISR, narzut, obciążenie CPU, oś czasu.
 */
(function (CL) {
  'use strict';
  const T = CL.Thumb;
  // consecutive tail-chains into source interrupts after which Thread mode counts as starved for good (overload)
  const STARVED_CHAIN = 20000;
  const NAMES = {
    1: 'Reset',
    2: 'NMI',
    3: 'HardFault',
    4: 'MemManage',
    5: 'BusFault',
    6: 'UsageFault',
    11: 'SVCall',
    12: 'DebugMon',
    14: 'PendSV',
    15: 'SysTick',
  };
  /** Armv8-M Mainline / Armv8.1-M core (EXC_RETURN format, FAULTMASK on return). */
  const isV8 = (p) => p.arch === 'v8mm' || p.arch === 'v81m';

  class Exc {
    constructor(cpu, timer, opts) {
      this.cpu = cpu;
      this.timer = timer;
      this.mem = cpu.mem;
      this.p = timer.p;
      this.opts = opts || {};
      this.nexc = 16 + (this.opts.nIrq || 96);
      this.prio = new Int16Array(this.nexc); // wartości z rejestrów (8 bit)
      this.enabled = new Uint8Array(this.nexc);
      this.pending = new Uint8Array(this.nexc);
      this.pendAt = new Float64Array(this.nexc).fill(-1);
      this.srcPend = new Uint8Array(this.nexc); // pending set by a simulated source or the SysTick counter
      // Thread mode starved: consecutive tail-chains (any) and consecutive tail-chains into exceptions pended by
      // the simulated sources; both are reset by a return to the preempted context (Thread mode or a handler)
      this.chain = 0;
      this.chainSrc = 0;
      this.active = []; // stos aktywnych wyjątków
      this.dirty = false;
      // the last CPSIE / MSR to a mask register (excRetFold): { t: when it started, pc: address of the next instruction }
      this.unmask = null;
      this.next = Infinity;
      this.vtor = this.opts.vtor || 0;
      this.lspen = this.opts.lazyFp !== false;
      this.aspen = true;
      this.fpcar = 0; // FPCAR: reserved FP space of the most recent extended frame made with LSPEN = 1
      this.scr = 0; // SCR: SLEEPONEXIT (bit 1), SLEEPDEEP (bit 2), SEVONPEND (bit 4)
      this.st = { ctrl: 0, load: 0, start: 0, flag: 0, next: Infinity, val: 0 }; // val: SYST_CVR while stopped
      this.sources = [];
      // set-pending and clear-pending writes to the NVIC / SCB that take effect ppbPend cycles after the store
      // started ({num, at, clr}, in program order)
      this.later = [];
      this.windowOn = this.opts.window !== 'bench';
      this.stats = new Map();
      this.timeline = [];
      this.tlLimit = this.opts.timelineLimit || 3000;
      // late: late-arrival preemptions, popPre: pop pre-emptions (both also counted in n; popPre in tails)
      this.over = { entry: 0, exit: 0, tail: 0, lazy: 0, n: 0, tails: 0, preempt: 0, late: 0, popPre: 0 };
      this.names = this.opts.names || {};
      for (let i = 0; i < 16; i++) this.enabled[i] = 1;
      this.mask = (0xff << (8 - (this.p.prioBits || 4))) & 0xff;
      this.prigroup = 0; // AIRCR.PRIGROUP: priority bits below 2 << PRIGROUP are subpriority
    }
    name(num) {
      return this.names[num] || NAMES[num] || 'IRQ' + (num - 16);
    }
    st_(num) {
      let s = this.stats.get(num);
      if (!s) {
        s = {
          num,
          name: this.name(num),
          n: 0,
          done: 0, // completed handlers (n also counts one still running when the program stops)
          lat: [0, Infinity, 0],
          dur: [0, Infinity, 0],
          incl: 0,
          excl: 0,
          preempted: 0,
          nested: 0,
          lost: 0,
          tail: 0,
          pends: 0,
        };
        this.stats.set(num, s);
      }
      return s;
    }
    now() {
      return this.timer.now();
    }
    // ---- priorytety ---------------------------------------------------------
    prioOf(num) {
      if (num === 1) return -3;
      if (num === 2) return -2;
      if (num === 3) return -1;
      return this.prio[num] & this.mask;
    }
    /** Group priority (Arm ARM ExecutionPriority): subpriority bits do not take part in preemption. */
    group(p) {
      return p < 0 ? p : p & ~((2 << this.prigroup) - 1);
    }
    /** Highest group priority among the active exceptions, read from the priority registers now (Arm ARM
     *  ExecutionPriority uses ExceptionPriority[i], so a handler that changes its own priority changes it too). */
    activePrio() {
      let p = 256;
      for (const a of this.active) p = Math.min(p, this.group(this.prioOf(a.num)));
      return p;
    }
    execPrio() {
      const c = this.cpu;
      let p = this.activePrio();
      if (c.basepri && c.basepri & this.mask) p = Math.min(p, this.group(c.basepri & this.mask));
      if (c.primask) p = Math.min(p, 0);
      if (c.faultmask) p = Math.min(p, -1);
      return p;
    }
    best() {
      let bn = 0,
        bp = 1e9;
      for (let n = 2; n < this.nexc; n++)
        if (this.pending[n] && this.enabled[n]) {
          const p = this.prioOf(n);
          if (p < bp) {
            bp = p;
            bn = n;
          }
        }
      return bn ? { num: bn, prio: bp } : null;
    }
    pend(num, at, src) {
      if (num <= 0 || num >= this.nexc) return;
      const s = this.st_(num);
      s.pends++;
      if (this.pending[num]) {
        s.lost++;
        return;
      }
      this.pending[num] = 1;
      this.pendAt[num] = at === undefined ? this.now() : at;
      this.srcPend[num] = src ? 1 : 0;
      this.dirty = true;
    }
    // ---- źródła zdarzeń ------------------------------------------------------
    addSource(src) {
      const per = Math.max(1, Math.round(src.period || 1000));
      const s = {
        num: src.num,
        period: per,
        jitter: Math.max(0, src.jitter || 0),
        left: src.count > 0 ? src.count : Infinity,
        first: Math.round(src.first != null ? src.first : per),
        at: Infinity,
        seed: 12345 + src.num,
      };
      if (src.prio != null) this.prio[src.num] = (src.prio << (8 - (this.p.prioBits || 4))) & 0xff;
      if (src.enable !== false) this.enabled[src.num] = 1;
      this.sources.push(s);
      if (this.windowOn) this.armSources(this.now());
    }
    armSources(t0) {
      for (const s of this.sources) if (s.at === Infinity && s.left > 0) s.at = t0 + s.first;
      this.recalc();
    }
    startWindow() {
      if (this.windowOn) return;
      this.windowOn = true;
      this.armSources(this.now());
    }
    stopWindow() {
      if (this.opts.window !== 'bench') return;
      this.windowOn = false;
      for (const s of this.sources) s.at = Infinity;
      this.recalc();
    }
    rnd(s) {
      s.seed = (s.seed * 1103515245 + 12345) & 0x7fffffff;
      return s.seed / 0x7fffffff;
    }
    recalc() {
      let n = Infinity;
      for (const s of this.sources) if (s.at < n) n = s.at;
      for (const l of this.later) if (l.at < n) n = l.at;
      if (this.st.next < n) n = this.st.next;
      this.next = n;
    }
    /** SYST_CVR of the running SysTick at time t; el < 0: the rest of a count started before a LOAD write or
     *  before the counter was stopped. */
    cvr(t) {
      const st = this.st,
        el = Math.floor(t - st.start);
      return (st.load - (el < 0 ? el : el % (st.load + 1))) >>> 0;
    }
    /** Pends the source and SysTick events due at time t (before t when `before` is set). */
    fire(t, before) {
      if (before) t -= 1e-9;
      if (this.later.length) {
        const keep = [];
        for (const l of this.later) {
          if (l.at > t) keep.push(l);
          else if (l.clr) {
            this.pending[l.num] = 0;
            this.pendAt[l.num] = -1;
          } else this.pend(l.num, l.at);
        }
        this.later = keep;
      }
      for (const s of this.sources) {
        while (s.at <= t && s.left > 0) {
          this.pend(s.num, s.at, true);
          s.left--;
          const j = s.jitter ? Math.round((this.rnd(s) * 2 - 1) * s.jitter * s.period) : 0;
          s.at = s.left > 0 ? s.at + Math.max(1, s.period + j) : Infinity;
        }
      }
      const st = this.st;
      while (st.next <= t) {
        st.flag = 1;
        if (st.ctrl & 2) this.pend(15, st.next, true);
        // SYST_RVR = 0 "disables the counter on the next wrap": it stays at 0, no COUNTFLAG, no SysTick (B3.3.1)
        st.next = st.load ? st.next + st.load + 1 : Infinity;
      }
      this.recalc();
    }
    // ---- wywoływane przez CPU -------------------------------------------------
    poll(cpu) {
      const t = this.now();
      if (t >= this.next) this.fire(t);
      this.dirty = false;
      const b = this.best();
      const go = b && this.group(b.prio) < this.execPrio();
      let adj = 0;
      // SVCall is synchronous (Armv7-M B1.5.6: return address = the instruction after SVC; B1.5.4: escalated when it
      // cannot be taken at once): when it can preempt, nothing after the SVC executes first, so neither the CPSIE / MSR
      // shadow nor retLook defers the entry
      const sync = this.pending[11] && this.group(this.prioOf(11)) < this.execPrio();
      if (sync) this.unmask = null;
      const u = this.unmask;
      if (u) {
        // AN321 4.7: after CPSIE i or MSR the processor "can execute up to TWO additional instructions before
        // entering the interrupt service routine", but an interrupt is taken between CPSIE and CPSID. Measured on M4
        // (STM32G474): the next 4 bytes execute (one 32-bit LDR, ISB or two 16-bit ADDS), CPSID does not; the
        // handler starts irqEntry cycles after the CPSIE / MSR began, whatever executed in between.
        const pc = cpu.pc,
          shadow = pc >= u.pc && pc < u.pc + 4;
        if (shadow && go && cpu.decodeAt(pc, (cpu.it & 15) !== 0).mn !== 'cpsid') {
          this.dirty = true;
          return;
        }
        if (go || !shadow) this.unmask = null;
        else this.dirty = true;
        if (go) adj = Math.max(-this.p.irqEntry, u.t - t);
      }
      // retLook (measured on M4, phase G la_31..33): an exception that arrives when one of the next two instructions
      // of a handler is its exception return (BX LR, POP {.., pc}) does not preempt it; the handler finishes and the
      // exception is taken by tail-chaining, irqLate cycles after it arrived. Not before the first instruction of a
      // handler: that window follows firstCut (measured), the combination was not measured.
      const le0 = this.lastEntry;
      if (go && !u && !sync && this.p.retLook && this.active.length && !(le0 && cpu.icount === le0.ic)) {
        const d = this.retDefer;
        if (d && d.num === b.num && cpu.pc >= d.pc && cpu.pc < d.pc + 8) {
          this.dirty = true;
          return;
        }
        this.retDefer = null;
        const tp = this.pendAt[b.num],
          lf = this.timer.lastFree === undefined ? this.timer.lastStart : this.timer.lastFree;
        if (tp >= 0 && tp >= lf && this.retNear(cpu)) {
          this.retDefer = { num: b.num, pc: cpu.pc, tp };
          this.dirty = true;
          return;
        }
      }
      if (go) {
        // irqAtPend (measured on M4): the entry starts when the exception arrives, also in the middle of an
        // instruction; UDIV/SDIV are abandoned (executed again after the return) and LDM/STM/PUSH/POP interrupted and
        // continued (the return address is the instruction itself; G474, st_ldm_N.end: the cycles it ran before the
        // entry are not repeated, rollback + contCredit), other instructions complete during the stacking
        // (it also starts during a stall before the instruction, e.g. VDIV waiting for the FPU). One that arrives in
        // the last firstCut cycles of another entry lets the first instruction of that handler execute first.
        const sn = cpu.snap,
          P = this.p;
        if (P.irqAtPend) {
          const tp = this.pendAt[b.num],
            le = this.lastEntry;
          if (u) {
            if (sn && sn.on && sn.t >= u.t) this.rollback(cpu, sn);
          } else if (le && cpu.icount === le.ic && tp >= le.h - (P.firstCut || 0)) {
            this.dirty = true;
            return;
          } else {
            const lf = this.timer.lastFree === undefined ? this.timer.lastStart : this.timer.lastFree;
            const from = le && cpu.icount <= le.ic + 1 ? Math.min(le.t0, lf) : lf;
            if (tp >= 0 && tp < t && tp >= from) {
              if (sn && sn.on) this.rollback(cpu, sn, tp);
              adj = Math.max(-P.irqEntry, tp - t);
            }
          }
        }
        if (sn) sn.on = false;
        this.enter(cpu, b.num, false, adj);
        // one that arrived during this entry, too late for a late arrival and before its last firstCut cycles,
        // preempts the new handler before its first instruction
        if (P.irqAtPend && !cpu.halted && this.lastEntry) {
          const t2 = this.now();
          if (t2 >= this.next) this.fire(t2);
          const b2 = this.best();
          if (b2 && this.group(b2.prio) < this.execPrio() && this.pendAt[b2.num] < this.lastEntry.h - (P.firstCut || 0))
            this.poll(cpu);
        }
      }
    }
    /** retLook: is one of the next two instructions an exception return (BX Rm or POP {.., pc} with EXC_RETURN)? */
    retNear(cpu) {
      let a = cpu.pc;
      for (let k = 0; k < 2; k++) {
        let ins;
        try {
          ins = cpu.decodeAt(a, false);
        } catch (e) {
          return false;
        }
        if (ins.br === 'ret') {
          let v = 0;
          try {
            v = ins.mn === 'bx' ? cpu.r[ins.ri[0]] : cpu.mem.r32((cpu.r[13] + 4 * (ins.n - 1)) >>> 0);
          } catch (e) {
            return false;
          }
          return v >>> 0 >= 0xf0000000;
        }
        if (ins.br) return false;
        a += ins.size;
      }
      return false;
    }
    /** Undoes the instruction recorded in cpu.snap (abandoned UDIV/SDIV, interrupted LDM/STM): registers, PC, IT.
     *  `tp`: when the exception arrived. An LDM/STM continues after the return (Armv7-M ICI; G474 phase G,
     *  st_ldm_N.end): it is executed again in full here, but its cycles before `tp` are not paid twice
     *  (cpu.contCredit, used by timing.js when the instruction at sn.pc runs next). */
    rollback(cpu, sn, tp) {
      cpu.r.set(sn.r);
      cpu.pc = sn.pc;
      cpu.it = sn.it;
      sn.on = false;
      cpu.contCredit =
        tp !== undefined && (sn.cls === 'loadm' || sn.cls === 'storem') && tp > sn.t
          ? { pc: sn.pc, c: tp - sn.t }
          : null;
      this.over.abandoned = (this.over.abandoned || 0) + 1;
    }
    /** CPSIE / MSR to PRIMASK, BASEPRI or FAULTMASK, executed now; `pc`: address of the next instruction. */
    unmasked(pc) {
      this.dirty = true;
      if (this.p.excRetFold) this.unmask = { t: this.now(), pc };
    }
    /** Priority an exception must beat to end WFI: the execution priority, but with PRIMASK = 1 only the active
     *  exceptions count (Armv7-M B1.5.19, Armv6-M B1.5.16): such an exception wakes the core and stays pending. */
    wakePrio() {
      const c = this.cpu;
      return !c.primask || c.faultmask ? this.execPrio() : this.activePrio();
    }
    wait(cpu) {
      cpu.sleep = 0;
      const b = this.best();
      if (b && this.group(b.prio) < this.wakePrio()) return;
      if (this.next === Infinity) return; // brak źródeł: WFI zachowuje się jak NOP
      this.timer.skipTo(this.next);
      this.tl(this.now(), this.now(), 0, 'sleep');
      this.poll(cpu);
    }
    svc(cpu, imm) {
      // SVCall is synchronous: when it cannot preempt at once (group priority not above the execution priority, e.g.
      // PRIMASK = 1 or inside a handler of the same or higher priority) it escalates to HardFault (Armv7-M B1.5.4)
      if (this.group(this.prioOf(11)) >= this.execPrio()) {
        cpu.halted = {
          kind: 'fault',
          msg:
            'HardFault: SVC #' +
            (imm | 0) +
            ' nie może wywłaszczyć bieżącego kodu (priorytet SVCall nie wyższy niż priorytet wykonania, np. PRIMASK = 1) – eskalacja do HardFault',
          pc: cpu.pc,
        };
        return;
      }
      this.pend(11);
    }
    // ---- wejście --------------------------------------------------------------
    /**
     * Exception entry (tail = false: stacking; tail = true: tail-chaining, `delay` = cycles of an abandoned unstacking
     * before it, see ret()).
     */
    enter(cpu, num, tail, delay) {
      const mem = this.mem,
        P = this.p;
      let pendT = this.pendAt[num] >= 0 ? this.pendAt[num] : this.now();
      let fromSrc = this.srcPend[num];
      this.pending[num] = 0;
      this.pendAt[num] = -1;
      this.srcPend[num] = 0;
      cpu.excl = -1; // exception entry clears the local exclusive monitor
      let frame = null;
      if (!tail) {
        const fpFrame = !!(cpu.fpca && P.hasFPU);
        // PushStack: the frame goes to the current stack (SP_process in Thread mode with CONTROL.SPSEL = 1)
        const onPsp = !!(cpu.onPsp && cpu.onPsp());
        let sp = cpu.r[13] >>> 0;
        const size = fpFrame ? 0x68 : 0x20;
        let align = 0;
        if (((sp - size) & 7) !== 0) {
          align = 1;
          sp = (sp - 4) >>> 0;
        }
        sp = (sp - size) >>> 0;
        const it = cpu.it & 0xff;
        const xpsr =
          (cpu.apsr() | (1 << 24) | ((it & 3) << 25) | ((it >>> 2) << 10) | (align << 9) | (cpu.ipsr & 0x1ff)) >>> 0;
        const ra = cpu.pc >>> 0;
        const w = [cpu.r[0], cpu.r[1], cpu.r[2], cpu.r[3], cpu.r[12], cpu.r[14], ra, xpsr];
        try {
          for (let i = 0; i < 8; i++) mem.w32(sp + 4 * i, w[i]);
          if (fpFrame) {
            for (let i = 0; i < 16; i++) mem.w32(sp + 0x20 + 4 * i, cpu.s[i]);
            mem.w32(sp + 0x60, cpu.fpscr);
            // Armv8.1-M with MVE: VPR in the last word of the extended frame
            if (cpu.mve) mem.w32(sp + 0x64, ((cpu.p0 & 0xffff) | (cpu.vptMask << 16) | (cpu.vptMask << 20)) >>> 0);
          }
        } catch (e) {
          cpu.halted = {
            kind: 'fault',
            msg: 'Przepełnienie stosu przy wejściu do przerwania (' + e.message + ')',
            pc: cpu.pc,
          };
          return;
        }
        // the handler runs on SP_main; EXC_RETURN = FType (bit 4), Mode (bit 3), SPSEL (bit 2)
        if (onPsp) {
          cpu.psp = sp;
          cpu.r[13] = cpu.mspB;
        } else cpu.r[13] = sp;
        cpu.control &= ~2;
        const handlerMode = this.active.length > 0;
        // Armv8-M without the Security Extension (PushStack, ExceptionTaken): S = 0, DCRS = 1, ES = 0 (0xFFFFFFB8…)
        cpu.r[14] =
          (((fpFrame ? 0xffffffe1 : 0xfffffff1) & (isV8(P) ? 0xffffffb0 : ~0)) |
            (handlerMode ? 0 : 0x8) |
            (onPsp ? 0x4 : 0)) >>>
          0;
        frame = { sp, fpFrame, lazy: fpFrame && this.lspen, fpSaved: fpFrame && !this.lspen };
        if (frame.lazy) this.fpcar = (sp + 0x20) >>> 0;
        cpu.fpca = 0;
      } else {
        frame = this.retFrame;
        cpu.r[14] = this.retLR;
        // ExceptionTaken also clears CONTROL.FPCA when tail-chaining (Armv7-M ARM B1.5.6, B1.5.12 TailChain)
        cpu.fpca = 0;
      }
      cpu.it = 0;
      this.unmask = null;
      // delay: abandoned unstacking before a tail-chain (> 0) or cycles since CPSIE / MSR (< 0, poll)
      let cost = (tail ? P.irqTail : P.irqEntry) + (delay || 0);
      if (!tail && frame.fpSaved) cost += P.irqLazyFp;
      // Late arrival (Armv6-M/Armv7-M ARM B1.5.11-12, TRM M3 r2p0 5.7): an exception of higher group priority than
      // `num` that arrives before the first instruction of the handler is taken instead, with the same stacking (no
      // second frame); `num` stays pending and is tail-chained after it. Its handler starts when the stacking is done,
      // but not earlier than irqLate cycles after it arrived (new vector fetch and pipeline fill; irqLate defaults to
      // irqTail, an assumption of the model, Arm gives no number). lateCut: the last lateCut cycles of the entry no
      // longer accept a late arrival (measured on M4: until 6 cycles before the handler, then 8 cycles after it
      // arrived; a later one preempts the new handler before its first instruction or after it).
      const t0 = this.now();
      const lateEnd = t0 + cost - (P.lateCut || 0),
        late = P.irqLate || P.irqTail;
      while (this.next < lateEnd) {
        this.fire(lateEnd, true);
        const b = this.best();
        if (!b || this.group(b.prio) >= this.group(this.prioOf(num))) break;
        this.pending[num] = 1;
        this.pendAt[num] = pendT;
        this.srcPend[num] = fromSrc;
        num = b.num;
        pendT = this.pendAt[num];
        fromSrc = this.srcPend[num];
        this.pending[num] = 0;
        this.pendAt[num] = -1;
        this.srcPend[num] = 0;
        cost = Math.max(cost, pendT - t0 + late);
        this.over.late++;
      }
      // entry start, handler start, instruction count: poll() (irqAtPend)
      this.lastEntry = { t0: t0 + Math.min(0, delay || 0), h: t0 + cost, ic: cpu.icount };
      const s = this.st_(num);
      // wywłaszczenie
      if (!tail && this.active.length) {
        const top = this.active[this.active.length - 1];
        top.preempts++;
        this.st_(top.num).preempted++;
        s.nested++;
        this.over.preempt++;
      }
      const kind = tail ? 'tail' : 'entry';
      this.timer.excEvent(kind, cost, (tail ? 'tail-chain → ' : 'wejście → ') + this.name(num));
      if (tail) {
        this.over.tail += cost;
        this.over.tails++;
        s.tail++;
        this.chain++;
        // counted only while every source still firing is periodic without a count limit (the load cannot drop)
        this.chainSrc = fromSrc && this.periodic() ? this.chainSrc + 1 : 0;
      } else {
        this.over.entry += cost - (frame.fpSaved ? P.irqLazyFp : 0);
        if (frame.fpSaved) this.over.lazy += P.irqLazyFp;
      }
      this.over.n++;
      this.tl(t0, t0 + cost, num, kind);
      const vec = (this.vtor + 4 * num) >>> 0;
      let h = 0;
      try {
        h = mem.r32(vec);
      } catch (e) {
        h = 0;
      }
      if (!h || h === 0xffffffff) {
        cpu.halted = {
          kind: 'fault',
          msg: 'Brak procedury obsługi dla ' + this.name(num) + ' w tablicy wektorów (VTOR=' + T.hx(this.vtor) + ')',
          pc: cpu.pc,
        };
        return;
      }
      if (!(h & 1)) {
        // ExceptionTaken: EPSR.T = vector bit 0, so an even handler address faults on its first instruction
        cpu.halted = {
          kind: 'fault',
          msg:
            (cpu.ufName ? cpu.ufName('INVSTATE') : 'UsageFault (INVSTATE)') +
            ': wektor ' +
            this.name(num) +
            ' = ' +
            T.hx(h) +
            ' ma bit 0 = 0 (adres procedury obsługi w kodzie Thumb musi mieć bit 0 = 1)',
          pc: cpu.pc,
        };
        return;
      }
      cpu.pc = (h & ~1) >>> 0;
      cpu.ipsr = num;
      const start = this.now();
      const lat = start - pendT;
      s.n++;
      s.lat[0] += lat;
      s.lat[1] = Math.min(s.lat[1], lat);
      s.lat[2] = Math.max(s.lat[2], lat);
      this.active.push({
        num,
        prio: this.prioOf(num),
        frame,
        start,
        child: 0,
        preempts: 0,
        chainStart: tail ? this.retChainStart : t0,
      });
      this.dirty = true;
      if (tail && this.chainSrc >= STARVED_CHAIN) {
        // Every handler ended with the next source interrupt already pending, STARVED_CHAIN times in a row, and the
        // sources fire forever: the preempted code can never run again, so the run stops here instead of at the
        // instruction limit (Machine.run reports it as an interrupt overload).
        cpu.halted = { kind: 'overload', msg: 'Przeciążenie przerwaniami', pc: cpu.pc };
      }
    }
    /** All sources still firing are periodic without a count limit (the load cannot drop later). */
    periodic() {
      for (const s of this.sources) if (s.at !== Infinity && s.left !== Infinity) return false;
      return true;
    }
    fpUse(cpu) {
      // First FP instruction with CONTROL.FPCA = 0 in a handler. When lazy state preservation is pending
      // (FPCCR.LSPACT), S0–S15 and FPSCR go to the space reserved in the most recent extended frame, also when that
      // frame belongs to a handler preempted by this one (AN298 sec. 2 and sec. 3 fig. 5: FPCAR still points to the
      // space reserved in the first frame, and the higher-priority handler's first FP instruction triggers the save).
      if (!this.active.length) return;
      const top = this.active[this.active.length - 1];
      const f = this.lazyFrame();
      if (f) {
        f.fpSaved = true;
        // irqLazySave: M4 19 measured (STM32G474), 2 more than the stacking at entry (irqLazyFp, TRM 3.9.2); cores
        // without the measurement: irqLazyFp
        const c = this.p.irqLazySave ?? this.p.irqLazyFp;
        const t0 = this.timer.excEvent('lazy', c, 'lazy stacking FPU (' + this.name(top.num) + ')');
        this.over.lazy += c;
        this.tl(t0, t0 + c, top.num, 'lazy');
      }
    }
    /** FPCCR.LSPACT: the most recent extended frame of the active exceptions, when its FP state is still to be saved
     *  (lazy state preservation pending), else null. */
    lazyFrame() {
      for (let i = this.active.length - 1; i >= 0; i--) {
        const f = this.active[i].frame;
        if (f && f.fpFrame) return f.lazy && !f.fpSaved ? f : null;
      }
      return null;
    }
    // ---- powrót z wyjątku --------------------------------------------------------
    ret(cpu, er) {
      // EXC_RETURN as loaded by BX/POP/LDM/LDR (CPU.step); bit 0 must be 1 on Armv7-M, it is ES on Armv8-M
      const excRet = (er === undefined ? cpu.pc | 1 : er) >>> 0,
        P = this.p,
        mem = this.mem;
      const top = this.active.pop();
      cpu.excl = -1;
      if (!top) {
        cpu.halted = { kind: 'fault', msg: 'EXC_RETURN poza trybem obsługi wyjątku', pc: cpu.pc };
        return;
      }
      // ExceptionReturn: EXC_RETURN<3> = return to Thread mode, <2> = process stack, <4> = 0: extended FP frame
      const toThread = (excRet >>> 3) & 1,
        usePsp = (excRet >>> 2) & 1;
      // Armv7-M ExceptionReturn: EXC_RETURN<3:0> other than 0001, 1001, 1101 is INVPC (bit 1 is 0 on Armv8-M too)
      const badBits = excRet & 2 || (!(excRet & 1) && !isV8(P)) || (usePsp && !toThread);
      if (badBits || !toThread !== this.active.length > 0) {
        this.active.push(top);
        cpu.halted = {
          kind: 'fault',
          msg:
            (P.arch === 'v6m' ? 'HardFault' : 'UsageFault (INVPC)') +
            ': niepoprawna wartość EXC_RETURN ' +
            T.hx(excRet) +
            (badBits
              ? ''
              : toThread
                ? ' (powrót do trybu wątku przy aktywnym innym wyjątku)'
                : ' (powrót do trybu obsługi)'),
          pc: cpu.pc,
        };
        return;
      }
      // DeActivate: FAULTMASK is cleared on every return except from NMI (Armv7-M), from priority < 0 (Armv8-M)
      if (P.arch !== 'v6m' && (isV8(P) ? top.prio >= 0 : top.num !== 2)) cpu.faultmask = 0;
      const end = this.now(),
        s = this.st_(top.num);
      const incl = end - top.start,
        excl = incl - top.child;
      s.incl += incl;
      s.excl += excl;
      s.done++;
      s.dur[0] += excl;
      s.dur[1] = Math.min(s.dur[1], excl);
      s.dur[2] = Math.max(s.dur[2], excl);
      this.tl(top.start, end, top.num, 'body');
      // tail-chaining: oczekujący wyjątek o priorytecie wyższym niż kontekst, do którego wracamy
      if (this.next <= end) this.fire(end);
      const fr = top.frame;
      let cost = P.irqExit;
      if (fr.fpFrame && fr.fpSaved) cost += P.irqLazyFp;
      let b = this.best(),
        delay = 0;
      const dr = this.retDefer;
      this.retDefer = null;
      if (b && dr && b.num === dr.num && this.group(b.prio) < this.execPrio())
        // retLook: deferred at its arrival, the handler starts irqLate cycles after it (may be less than irqTail after
        // the start of the return)
        delay = Math.max(1 - P.irqTail, dr.tp + (P.irqLate || P.irqTail) - end - P.irqTail);
      if (!(b && this.group(b.prio) < this.execPrio())) {
        b = null;
        // Pop pre-emption (TRM M3 r2p0 5.8.1: "If a higher priority exception occurs during the stack pop, the
        // processor abandons the stack pop, rewinds the stack pointer, and services the exception as a tail-chain
        // case"; Armv6-M/Armv7-M ARM B1.5.12: the exception "might arrive during the exception return"): its handler
        // starts irqLate cycles after it arrives, not earlier than a tail-chain (irqLate defaults to irqTail: model;
        // measured on M4: 8).
        const popEnd = end + cost,
          late = P.irqLate || P.irqTail;
        if (this.next < popEnd) {
          this.fire(popEnd, true);
          const p = this.best();
          if (p && this.group(p.prio) < this.execPrio()) {
            b = p;
            delay = Math.max(0, this.pendAt[p.num] - end + late - P.irqTail);
            this.over.popPre++;
          }
        }
      }
      if (b) {
        this.retFrame = top.frame;
        this.retLR = excRet;
        this.retChainStart = top.chainStart;
        this.enter(cpu, b.num, true, delay);
        return;
      }
      this.chain = 0;
      this.chainSrc = 0;
      // zdjęcie ramki ze stosu wskazanego przez EXC_RETURN (PopStack)
      const fpFrame = !((excRet >>> 4) & 1) && !!P.hasFPU;
      const fsp = (usePsp ? cpu.psp : cpu.r[13]) >>> 0;
      let w;
      try {
        w = [];
        for (let i = 0; i < 8; i++) w.push(mem.r32(fsp + 4 * i));
      } catch (e) {
        cpu.halted = { kind: 'fault', msg: 'Błąd odczytu ramki wyjątku: ' + e.message, pc: cpu.pc };
        return;
      }
      // PopStack restores EPSR.T and IPSR from the frame's xPSR; ExceptionReturn then checks that IPSR fits the mode
      // (Armv7-M B1.5.8, Armv6-M B1.5.8, Armv8-M ExceptionReturn): INVPC, and T = 0 is INVSTATE at the return address
      // (e.g. a hand-made task frame with xPSR = 0 instead of 0x01000000)
      const fx = w[7] >>> 0,
        fipsr = fx & 0x1ff;
      if (!((fx >>> 24) & 1) || !fipsr !== !!toThread) {
        const tbit = !((fx >>> 24) & 1) && !fipsr === !!toThread;
        cpu.halted = {
          kind: 'fault',
          msg: tbit
            ? (cpu.ufName ? cpu.ufName('INVSTATE') : 'UsageFault (INVSTATE)') +
              ': powrót z wyjątku do ramki z xPSR = ' +
              T.hx(fx) +
              ' (bit T = 0); ramka startowa zadania musi mieć xPSR z bitem 24 = 1, np. 0x01000000'
            : (P.arch === 'v6m' ? 'HardFault' : 'UsageFault (INVPC)') +
              ': powrót do trybu ' +
              (toThread ? 'wątku' : 'obsługi') +
              ' z IPSR = ' +
              fipsr +
              ' w xPSR ramki (' +
              T.hx(fx) +
              '); w ramce powrotu do trybu wątku pole IPSR (bity 8:0) musi być 0, przy powrocie do procedury obsługi nie może być 0',
          pc: (w[6] & ~1) >>> 0,
        };
        return;
      }
      cpu.r[0] = w[0];
      cpu.r[1] = w[1];
      cpu.r[2] = w[2];
      cpu.r[3] = w[3];
      cpu.r[12] = w[4];
      cpu.r[14] = w[5];
      // PopStack with FPCCR.LSPACT = 1 (lazy state preservation still pending: no FP instruction since the extended
      // frame was made): LSPACT is cleared and S0-S15, FPSCR (and VPR) keep their values, the frame is not read
      // (Armv7-M B1.5.8 PopStack, Armv8-M PopStack). Differs from reading it only when the handler switched to
      // another task's frame without an FP instruction or wrote into the reserved space.
      if (fpFrame && !(fr.fpFrame && fr.lazy && !fr.fpSaved)) {
        try {
          for (let i = 0; i < 16; i++) cpu.s[i] = mem.r32(fsp + 0x20 + 4 * i);
          cpu.setFpscr(mem.r32(fsp + 0x60));
          if (cpu.mve) {
            const vpr = mem.r32(fsp + 0x64);
            cpu.p0 = vpr & 0xffff;
            cpu.vptMask = (vpr >>> 16) & 15;
          }
        } catch (e) {
          /* ramka poza pamięcią */
        }
      }
      const xpsr = w[7];
      cpu.N = xpsr >>> 31;
      cpu.Z = (xpsr >>> 30) & 1;
      cpu.C = (xpsr >>> 29) & 1;
      cpu.V = (xpsr >>> 28) & 1;
      cpu.Q = (xpsr >>> 27) & 1;
      cpu.GE = (xpsr >>> 16) & 15;
      cpu.it = (((xpsr >>> 25) & 3) | (((xpsr >>> 10) & 0x3f) << 2)) & 0xff;
      const size = fpFrame ? 0x68 : 0x20;
      const nsp = (fsp + size + ((xpsr >>> 9) & 1 ? 4 : 0)) >>> 0;
      if (usePsp) cpu.psp = nsp;
      else cpu.r[13] = nsp;
      cpu.pc = (w[6] & ~1) >>> 0;
      cpu.fpca = fpFrame ? 1 : 0;
      const t0 = this.timer.excEvent('exit', cost, 'wyjście ← ' + this.name(top.num));
      this.over.exit += cost - (fr.fpFrame && fr.fpSaved ? P.irqLazyFp : 0);
      if (fr.fpFrame && fr.fpSaved) this.over.lazy += P.irqLazyFp;
      this.tl(t0, t0 + cost, top.num, 'exit');
      const parent = this.active[this.active.length - 1];
      if (parent) parent.child += this.now() - top.chainStart;
      cpu.ipsr = parent ? parent.num : 0;
      // Thread mode on the process stack: CONTROL.SPSEL = 1, R13 = SP_process
      if (usePsp) {
        cpu.mspB = cpu.r[13];
        cpu.r[13] = cpu.psp;
        cpu.control |= 2;
      } else cpu.control &= ~2;
      this.dirty = true;
      // ExceptionReturn: "if CurrentMode==Mode_Thread AND NestedActivation == 0 AND SCR.SLEEPONEXIT == '1' then
      // SleepOnExit()" (Armv7-M B1.5.8, Armv6-M B1.5.8): the core sleeps as after WFI (CPU.run calls wait()) and the
      // Thread code runs only when no interrupt will come any more (WFI without sources is a NOP here)
      if (!parent && this.scr & 2) cpu.sleep = 3;
    }
    tl(t0, t1, num, kind) {
      if (this.timeline.length < this.tlLimit) this.timeline.push([t0, t1, num, kind]);
    }
    // ---- rejestry systemowe ----------------------------------------------------------
    /** Read of a system register by an access of `size` bytes (1, 2 or 4; undefined: 4) at address a: the bytes
     *  from a on (NVIC_IPRn and SHPRn are byte-accessible, Armv7-M B3.4.9, B3.2.10: LDRB of IP[n] gives one priority). */
    read(a, size) {
      this.privCheck(a, false);
      const v = this.read32(a);
      return v === null || !size || size >= 4 ? v : (v & (size === 1 ? 0xff : 0xffff)) >>> 0;
    }
    read32(a) {
      if (a >= 0xe000e100 && a < 0xe000e140) {
        const base = (a - 0xe000e100) * 8 + 16;
        let v = 0;
        for (let i = 0; i < 32; i++) if (this.enabled[base + i]) v |= 1 << i;
        return v >>> 0;
      }
      if (a >= 0xe000e180 && a < 0xe000e1c0) return this.read32(a - 0x80);
      if (a >= 0xe000e200 && a < 0xe000e240) {
        const base = (a - 0xe000e200) * 8 + 16;
        let v = 0;
        for (let i = 0; i < 32; i++) if (this.pending[base + i]) v |= 1 << i;
        return v >>> 0;
      }
      if (a >= 0xe000e280 && a < 0xe000e2c0) return this.read32(a - 0x80);
      if (a >= 0xe000e300 && a < 0xe000e340) {
        const base = (a - 0xe000e300) * 8 + 16;
        let v = 0;
        for (const x of this.active) if (x.num >= base && x.num < base + 32) v |= 1 << (x.num - base);
        return v >>> 0;
      }
      if (a >= 0xe000e400 && a < 0xe000e5f0) {
        const n = 16 + (a - 0xe000e400);
        let v = 0;
        for (let i = 0; i < 4; i++) v |= ((this.prio[n + i] || 0) & 0xff) << (8 * i);
        return v >>> 0;
      }
      if (a >= 0xe000ed18 && a < 0xe000ed24) {
        const n = 4 + (a - 0xe000ed18);
        let v = 0;
        for (let i = 0; i < 4; i++) v |= ((this.prio[n + i] || 0) & 0xff) << (8 * i);
        return v >>> 0;
      }
      switch (a) {
        case 0xe000e010: {
          const t = this.timer.ppbNow(this.cpu.curIns());
          if (t >= this.next) this.fire(t);
          const v = (this.st.ctrl & 7) | (this.st.flag ? 0x10000 : 0);
          this.st.flag = 0;
          return v;
        }
        case 0xe000e014:
          return this.st.load;
        case 0xe000e018:
          return this.st.ctrl & 1 ? this.cvr(this.timer.ppbNow(this.cpu.curIns())) : this.st.val;
        case 0xe000e01c:
          return 0x40000000 | Math.round(((this.p.clockMHz || 100) * 1000) / 8);
        case 0xe000ed04: {
          let v = this.cpu.ipsr & 0x1ff;
          const b = this.best();
          if (b) v |= (b.num & 0x1ff) << 12;
          // RETTOBASE (Armv7-M: Handler mode with no other active exception), ISRPENDING (an external interrupt
          // pending), NMIPENDSET
          if (this.p.arch !== 'v6m' && this.cpu.ipsr && this.active.length <= 1) v |= 1 << 11;
          for (let n = 16; n < this.nexc; n++)
            if (this.pending[n]) {
              v |= 1 << 22;
              break;
            }
          if (this.pending[2]) v |= 1 << 31;
          if (this.pending[14]) v |= 1 << 28;
          if (this.pending[15]) v |= 1 << 26;
          return v >>> 0;
        }
        case 0xe000ed08:
          return this.vtor;
        case 0xe000ed0c:
          return (0xfa050000 | (this.prigroup << 8)) >>> 0;
        case 0xe000ed10:
          return this.scr;
        case 0xe000ef34:
          // LSPACT (bit 0): lazy state preservation pending for the most recent extended frame
          return (((this.aspen ? 1 : 0) << 31) | ((this.lspen ? 1 : 0) << 30) | (this.lazyFrame() ? 1 : 0)) >>> 0;
        case 0xe000ef38:
          return this.fpcar;
        default:
          return null;
      }
    }
    /** The System Control Space (NVIC, SCB, SysTick, FPU) is privileged only: an unprivileged access is a precise
     *  BusFault, except STIR writes with CCR.USERSETMPEND = 1 (Armv7-M B3.2.1, B3.4.1, B3.3.1, B3.2.8). */
    privCheck(a, isWrite) {
      if (a < 0xe000e000 || a >= 0xe000f000) return;
      const c = this.cpu;
      if (!c.priv || c.priv() || (isWrite && a === 0xe000ef00 && c.ccr & 2)) return;
      throw new T.MemFault(
        'BusFault: ' +
          (isWrite ? 'zapis do' : 'odczyt z') +
          ' rejestru systemowego ' +
          T.hx(a) +
          ' w trybie nieuprzywilejowanym (CONTROL.nPRIV = 1); NVIC, SCB i SysTick są dostępne tylko w trybie ' +
          'uprzywilejowanym: zmień je przed obniżeniem uprawnień albo w procedurze obsługi (np. SVC)',
      );
    }
    write(a, v, size) {
      this.privCheck(a, true);
      // STRB / STRH write only their bytes (the value comes unmasked from the register)
      v = (size === 1 ? v & 0xff : size === 2 ? v & 0xffff : v) >>> 0;
      const bits = (base, fn) => {
        for (let i = 0; i < 32; i++) if (v & (1 << i)) fn(base + i);
      };
      if (a >= 0xe000e100 && a < 0xe000e140) {
        bits((a - 0xe000e100) * 8 + 16, (n) => {
          if (n < this.nexc) this.enabled[n] = 1;
        });
        this.dirty = true;
        return true;
      }
      if (a >= 0xe000e180 && a < 0xe000e1c0) {
        bits((a - 0xe000e180) * 8 + 16, (n) => {
          if (n < this.nexc) this.enabled[n] = 0;
        });
        return true;
      }
      if (a >= 0xe000e200 && a < 0xe000e240) {
        bits((a - 0xe000e200) * 8 + 16, (n) => this.setPend(n));
        return true;
      }
      if (a >= 0xe000e280 && a < 0xe000e2c0) {
        bits((a - 0xe000e280) * 8 + 16, (n) => {
          if (n < this.nexc) this.clrPend(n);
        });
        return true;
      }
      if (a >= 0xe000e400 && a < 0xe000e5f0) {
        const n = 16 + (a - 0xe000e400);
        const k = size || 4;
        for (let i = 0; i < k; i++) if (n + i < this.nexc) this.prio[n + i] = (v >>> (8 * i)) & 0xff & this.mask;
        this.dirty = true;
        return true;
      }
      if (a >= 0xe000ed18 && a < 0xe000ed24) {
        const n = 4 + (a - 0xe000ed18);
        const k = size || 4;
        for (let i = 0; i < k; i++) this.prio[n + i] = (v >>> (8 * i)) & 0xff & this.mask;
        this.dirty = true;
        return true;
      }
      switch (a) {
        case 0xe000e010: {
          const st = this.st,
            was = st.ctrl & 1;
          if (was && !(v & 1)) {
            // stop: SYST_CVR keeps the count reached (B3.3.1)
            const t = this.now();
            if (t >= st.next) this.fire(t);
            st.val = this.cvr(t);
          }
          st.ctrl = v & 7;
          if (v & 1 && !was) {
            // the count goes on from SYST_CVR; from 0 (after a write to SYST_CVR) the counter reloads SYST_RVR first
            st.start = this.now() + (this.p.stStart || 0) + (st.val ? st.val - st.load : 0);
            // from 0 with SYST_RVR = 0 it reloads 0 and never counts (Armv7-M B3.3.1)
            st.next = st.load || st.val ? st.start + st.load + 1 : Infinity;
          }
          if (!(v & 1)) st.next = Infinity;
          this.recalc();
          return true;
        }
        case 0xe000e014: {
          // RVR (Armv7-M B3.3.3): the count in progress goes on to zero, the new value is loaded at the wrap
          const st = this.st;
          if (st.ctrl & 1) {
            const t = this.now();
            if (t >= st.next) this.fire(t);
            st.load = v & 0xffffff;
            if (st.next === Infinity) {
              // stopped at 0 by SYST_RVR = 0: the next cycle reloads the new value
              if (st.load) {
                st.start = t;
                st.next = st.start + st.load + 1;
              }
            } else st.start = st.next - (st.load + 1); // later periods start from the new value
            this.recalc();
          } else st.load = v & 0xffffff;
          return true;
        }
        case 0xe000e018:
          this.st.start = this.now();
          this.st.flag = 0;
          this.st.val = 0;
          if (this.st.ctrl & 1) {
            this.st.next = this.st.load ? this.st.start + this.st.load + 1 : Infinity;
            this.recalc();
          }
          return true;
        case 0xe000ed04:
          // ICSR: NMIPENDSET (bit 31), PENDSVSET/CLR (28/27), PENDSTSET/CLR (26/25)
          if (v & (1 << 31)) this.setPend(2);
          if (v & (1 << 28)) this.setPend(14);
          if (v & (1 << 26)) this.setPend(15);
          if (v & (1 << 27)) this.clrPend(14);
          if (v & (1 << 25)) this.clrPend(15);
          return true;
        case 0xe000ed08:
          this.vtor = v & ~0x7f;
          return true;
        case 0xe000ed0c:
          // AIRCR: writes need VECTKEY 0x05FA; PRIGROUP does not exist on Armv6-M
          if (v >>> 16 === 0x05fa && this.p.arch !== 'v6m') {
            this.prigroup = (v >>> 8) & 7;
            this.dirty = true;
          }
          return true;
        case 0xe000ed10:
          this.scr = v & 0x16;
          return true;
        case 0xe000ef00:
          this.setPend(16 + (v & 0x1ff));
          return true;
        case 0xe000ef34:
          this.aspen = !!(v >>> 31);
          this.lspen = !!((v >>> 30) & 1);
          return true;
        default:
          return false;
      }
    }
    /** Set-pending by a store to ISPR, ICSR or STIR: at once, or ppbPend cycles after the store started (measured on
     *  M4: PendSV set through ICSR is taken after the next instruction, 2 cycles after the store). */
    setPend(num) {
      const d = this.p.ppbPend || 0;
      if (!d) return this.pend(num);
      this.later.push({ num, at: this.now() + d, clr: false });
      this.recalc();
    }
    clrPend(num) {
      const d = this.p.ppbPend || 0;
      if (!d) {
        this.pending[num] = 0;
        return;
      }
      this.later.push({ num, at: this.now() + d, clr: true });
      this.recalc();
    }
    // ---- raport ---------------------------------------------------------------------
    report(totalCycles, windowCycles) {
      const P = this.p,
        mhz = P.clockMHz || 100;
      const W = windowCycles || totalCycles || 1;
      const list = [];
      for (const s of this.stats.values()) {
        if (!s.n && !s.pends) continue;
        const avgDur = s.done ? s.dur[0] / s.done : 0,
          avgLat = s.n ? s.lat[0] / s.n : 0;
        const perCall = avgDur + P.irqEntry + P.irqExit;
        list.push({
          num: s.num,
          name: s.name,
          n: s.n,
          pends: s.pends,
          lost: s.lost,
          tail: s.tail,
          preempted: s.preempted,
          nested: s.nested,
          latAvg: avgLat,
          latMin: s.n ? s.lat[1] : 0,
          latMax: s.lat[2],
          durAvg: avgDur,
          durMin: s.done ? s.dur[1] : 0,
          durMax: s.dur[2],
          busy: s.excl,
          load: s.excl / W,
          perCall,
          maxRateHz: perCall ? (mhz * 1e6) / perCall : 0,
          prio: this.prioOf(s.num) >> (8 - (P.prioBits || 4)),
        });
      }
      list.sort((a, b) => a.num - b.num);
      const ovh = this.over.entry + this.over.exit + this.over.tail + this.over.lazy;
      const body = list.reduce((x, y) => x + y.busy, 0);
      return {
        list,
        overhead: Object.assign({ total: ovh }, this.over),
        body,
        load: (body + ovh) / W,
        window: W,
        clockMHz: mhz,
        entry: P.irqEntry,
        exit: P.irqExit,
        tailCost: P.irqTail,
        lazyCost: P.irqLazyFp,
        timeline: this.timeline,
        idle: this.timer.idle,
      };
    }
  }

  // mapowanie nazwy funkcji obsługi na numer wyjątku przez przeszukanie tablicy wektorów
  function handlerMap(elf, mem, vtBase, n) {
    const byAddr = new Map(),
      skip = new Set();
    for (const f of elf.funcs) {
      const a = f.addr >>> 0;
      byAddr.set(a, f);
      // procedura domyślna i jej słabe aliasy (SysTick_Handler, PendSV_Handler… z runtime/cl_startup.c albo ze
      // startupu CubeMX): to procedury, których program nie ma, a nie obsługa pierwszego wektora, który na nie wskazuje
      if ([f.name, ...(f.aliases || [])].some((nm) => /^(cl_Default_Handler|Default_Handler|Reset_Handler)$/.test(nm)))
        skip.add(a);
    }
    const out = {},
      names = {};
    for (let i = 1; i < (n || 256); i++) {
      let v;
      try {
        v = mem.r32((vtBase + 4 * i) >>> 0);
      } catch (e) {
        break;
      }
      const a = (v & ~1) >>> 0;
      const f = byAddr.get(a);
      if (!f || skip.has(a)) continue;
      if (!(f.name in out)) {
        out[f.name] = i;
        names[i] = f.name;
      }
      for (const al of f.aliases || []) if (!(al in out)) out[al] = i;
    }
    return { byName: out, names };
  }

  CL.NVIC = { Exc, handlerMap, NAMES, STARVED_CHAIN };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
