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
 * Cortex-M55: Arm Cortex-M55 Software Optimization Guide (102692_0101_03): in-order, dual-issue tylko par
 *   instrukcji 16-bitowych (kolumna "Dual-issue"), latencje i przepustowości z tabel SOG, pętle LOB (LE bez
 *   narzutu od drugiej iteracji), Helium (MVE): 2 takty na instrukcję, potoki LS/I/F/SY, nakładanie taktu 1
 *   starszej instrukcji z taktem 0 nowszej, gdy używają różnych potoków (rozdz. 4.1 SOG).
 * Przerwania: wejście według ARM (M0 16, M0+ 15, M3/M4/M33 12, M7 12–14 cykli), tail-chaining 6 według TRM
 *   M3/M4, wyjście M3 12 i M4 10, kontekst FPU M4 17 (TRM M4: wejście 29, wyjście 27); wyjście i tail-chaining
 *   pozostałych rdzeni oraz koszt odkładania FPU na M33/M7/M55 to założenia modelu.
 * Źródło każdej wartości domyślnej opisuje PROVENANCE (pokazywane w Ustawieniach).
 *
 * Każdy przebieg liczy też: "bez potoku" (instrukcja przechodzi wszystkie etapy, zanim ruszy następna),
 * "ideał" (pełny potok bez przestojów i kar za skoki) oraz koszty wejścia i wyjścia z przerwań.
 */
(function (CL) {
  'use strict';

  const MEM_DEF = {
    model: 'ideal',
    ws: 5,
    art: true,
    artLines: 64,
    dLines: 8,
    icKB: 16,
    dcKB: 16,
    line: 32,
    icWays: 2,
    dcWays: 4,
    miss: 10,
  };
  const BASE = {
    clockMHz: 168,
    stages: 3,
    dual: false,
    arch: 'v7em',
    branchP: 2,
    blP: 2,
    bxP: 2,
    popPcP: 3,
    alignP: 0,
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
    // TRM M3 3.3.2 / M4 3.3.3 "Load/store timings": LDR PC = 2 + 3 (pipeline reload), TBB/TBH = 2 + 1 (add) + 3
    ldPcP: 3,
    tbCycles: 3,
    // MRS/MSR (TRM: 1 or 2), DMB/DSB 1+B (B >= 0), ISB 1+B with B = P; WFI/WFE 1+W
    sysCycles: 1,
    barrierCycles: 1,
    wfiCycles: 1,
    ioPort: false,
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
    // ACTLR.DISOOFP = 0 after reset: FP instructions complete out of order with respect to integer instructions, so
    // integer work continues while VDIV/VSQRT/VFMA/VMLA keep the FPU busy (TRM M4 tab. 4-2, 7.2.3; GCC
    // cortex-m4-fpu.md). 0 = DISOOFP set: an instruction after them waits until the FPU is free.
    fpOoo: 1,
    // TRM M4 tab. 7-1: VMOV one float to/from one core register 2, top/bottom half of a double 1, two registers 2
    fpXferCycles: 2,
    fpXferHalfCycles: 1,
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
  // Taken branches on M3/M4 (and M33 by assumption) cost 1+P, P = 1…3 "depending on the alignment and width of the
  // target instruction, and whether the processor manages to speculate the address early" (TRM M3/M4 tab. 3-1).
  // Branch forwarding (TRM M3 r2p0, 1.4–1.5): B, B<c>, CBZ, BL (PC + immediate) and BX LR present the target address in
  // decode, a cycle before execute: P = 1 (TRM M3 r2p0 tab. 18-1 note a: "Taken branches with an immediate are
  // normally 1 cycle of pipeline reload"; measured by modm: SUBS + taken BPL = 3 cycles on M4 with code on the ICode
  // bus, STM32F303/G476, and on M33; 4 with code fetched over the System bus, e.g. STM32F4 SRAM, not modelled).
  // ALU branches (MOV/ADD PC, BX/BLX Rm) are not forwarded: P = 2 (note a: "with register operand are normally 2
  // cycles of pipeline reload"). A target that is a 32-bit instruction at a halfword address needs a second fetch
  // (note a: "Pipeline reload is longer when branching to unaligned 32-bit instructions"): +1 (alignP, the amount is
  // the model's), P at most 3. Branches through a load (LDR PC, TBB, POP/LDM with PC) reload the pipeline in 3 cycles
  // (TRM M3 3.3.2, M4 3.3.3: LDR PC = 2 + 3).
  const V7BR = { branchP: 1, blP: 1, bxP: 2, popPcP: 3, alignP: 1 };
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
      bxP: 2,
      popPcP: 3,
      alignP: 0,
      itFold: false,
      ldCycles: 2,
      ldPipelined: 2,
      stImmCycles: 2,
      stRegCycles: 2,
      sysCycles: 4,
      barrierCycles: 4,
      wfiCycles: 2,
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
      bxP: 1,
      popPcP: 2,
      alignP: 0,
      itFold: false,
      ldCycles: 2,
      ldPipelined: 2,
      stImmCycles: 2,
      stRegCycles: 2,
      sysCycles: 3,
      barrierCycles: 3,
      wfiCycles: 2,
      // single-cycle I/O port (TRM tab. 3-1, note b); STM32G0/L0/C0/U0 map GPIO there at 0x5000_0000
      ioPort: true,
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
      ...V7BR,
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
      ...V7BR,
      id: 'm4',
      name: 'Cortex-M4F (FPv4-SP)',
      short: 'M4F',
      family: 'STM32F3 / F4 / G4 / L4 / WB',
      clockMHz: 168,
      // TRM M4 r0p1 (100166) 3.9.2: "Returns from interrupts similarly take ten cycles" (M3: twelve); with an active
      // FP context in the frame 27 = 10 + irqLazyFp, entry without lazy stacking 29 = 12 + irqLazyFp
      irqExit: 10,
      gcc: { cpu: 'cortex-m4', fpu: 'fpv4-sp-d16' },
    }),
    m33: core({
      ...V7BR,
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
    m55: core({
      id: 'm55',
      name: 'Cortex-M55 (Helium, FPv5-DP + FP16)',
      short: 'M55',
      family: 'STM32N6',
      clockMHz: 800,
      arch: 'v81m',
      m55: true,
      mve: true,
      stages: 4,
      hasDP: true,
      fpv5: true,
      // skoki (SOG tab. 3-1, 3-2): koszt całkowity = 1 + kara
      branchP: 1,
      blP: 1,
      retP: 1,
      bxP: 2,
      cbP: 2,
      ldPcP: 3,
      leFirst: 3,
      wlsSkip: 3,
      // liczby całkowite (tab. 3-3…3-14)
      aluLat: 1,
      cxLat: 2,
      mulLat: 2,
      ldLat: 2,
      aguPenalty: 0,
      // FPU skalarne (tab. 3-15)
      fpAddLat: 2,
      fpMulLat: 2,
      fpArithLat: 2,
      fpMovLat: 2,
      fpCvtLat: 2,
      fpCmpLat: 2,
      fpXferLat: 2,
      fpMacLat: 2,
      fpMacOcc: 1,
      fpMlaLat: 4,
      fpMlaOcc: 3,
      fpDivLat: 16,
      fpDivOcc: 15,
      hpDivLat: 9,
      hpDivOcc: 8,
      dpAddLat: 15,
      dpAddOcc: 14,
      dpMulLat: 21,
      dpMulOcc: 20,
      dpMacLat: 24,
      dpMacOcc: 23,
      dpMlaLat: 36,
      dpMlaOcc: 35,
      dpDivLat: 29,
      dpDivOcc: 28,
      fpLdLat: 2,
      // Helium (tab. 3-16…3-21)
      mveIntLat: 1,
      mveMulLat: 2,
      mveLdLat: 1,
      mveIlLat: 2,
      mveRedLat: 3,
      mveRedAccLat: 2,
      mveCmpLat: 1,
      mveFpCmpLat: 2,
      gatherFwd: 4,
      tcmBank: 1,
      irqEntry: 12,
      irqExit: 12,
      irqTail: 6,
      irqLazyFp: 18,
      mem: { model: 'tcm' },
      gcc: { cpu: 'cortex-m55', fpu: 'auto' },
    }),
  };
  const CORE_ORDER = ['m0', 'm0p', 'm3', 'm4', 'm33', 'm7', 'm55'];
  const M4_DEFAULT = CORES.m4;

  // Skąd pochodzi wartość domyślna parametru: trm = Technical Reference Manual, arm = inne publikacje ARM,
  // gcc = model potoku w GCC, meas = niezależne pomiary, typ = typowe taktowanie rodziny STM32, model = założenie.
  const SRC_LABEL = { trm: 'TRM', arm: 'ARM', gcc: 'GCC', meas: 'pomiary', typ: 'typowe', model: 'założenie' };
  const PROVENANCE = (() => {
    const v6 = {
      clockMHz: 'typ',
      branchP: 'trm',
      blP: 'trm',
      bxP: 'trm',
      popPcP: 'trm',
      ldCycles: 'trm',
      ldPipelined: 'trm',
      stImmCycles: 'trm',
      stRegCycles: 'trm',
      mulCycles: 'trm',
      sysCycles: 'trm',
      barrierCycles: 'trm',
      wfiCycles: 'trm',
      ioPort: 'trm',
      irqEntry: 'arm',
    };
    // branchP: P = 1 for forwarded branches (TRM M3 1.5, r2p0 tab. 18-1 note a) confirmed by measurements on M4
    // (SUBS + BNE loop: 3 cycles); popPcP: POP/LDM with PC reloads like LDR PC (2 + 3, TRM 3.3.2), an assumption for
    // POP; alignP: the TRM names the alignment of the target as a factor of P ("longer when branching to unaligned
    // 32-bit instructions"), the +1 for a 32-bit target at a halfword address is the model's; aguPenalty: TRM M3 3.3.2,
    // M4 3.3.3 "Any load or store that generates an address dependent on the result of a preceding data processing
    // operation stalls the pipeline for an additional cycle"; irqExit: TRM M3 3.9.2 twelve, M4 3.9.2 ten cycles
    const v7 = {
      clockMHz: 'typ',
      branchP: 'meas',
      mulCycles: 'trm',
      itFold: 'trm',
      blP: 'trm',
      bxP: 'trm',
      ldCycles: 'trm',
      ldPipelined: 'trm',
      stImmCycles: 'trm',
      stRegCycles: 'trm',
      ldrdCycles: 'trm',
      ldPcP: 'trm',
      tbCycles: 'trm',
      barrierCycles: 'trm',
      wfiCycles: 'trm',
      aguPenalty: 'trm',
      mlaCycles: 'trm',
      divMin: 'trm',
      divMax: 'trm',
      longMulFast: 'trm',
      longMulSlow: 'trm',
      longMacFast: 'trm',
      longMacSlow: 'trm',
      irqEntry: 'arm',
      irqExit: 'trm',
      irqTail: 'trm',
    };
    // TRM M4 tab. 7-1: 1 cycle (VADD, VMUL, VCVT), 3 (VMLA/VFMA), 14 (VDIV/VSQRT); note 2 "take one cycle longer if
    // their result is consumed by the following instruction" gives latencies 2, 4 and 15, note 3 (addend read one cycle
    // later) the accumulator chain of 3; GCC cortex-m4-fpu.md has the same numbers. irqLazyFp: TRM M4 3.9.2, entry 29
    // instead of 12 and return 27 instead of 10 with an FP context in the frame.
    const fp4 = {
      fpAddLat: 'trm',
      fpMulLat: 'trm',
      fpArithLat: 'gcc',
      fpMovLat: 'trm',
      fpCvtLat: 'trm',
      fpCmpLat: 'gcc',
      fpMacOcc: 'trm',
      fpMacLat: 'trm',
      fpMacAccLat: 'trm',
      fpOoo: 'trm',
      fpDivOcc: 'trm',
      fpDivLat: 'trm',
      fpXferCycles: 'trm',
      fpXferHalfCycles: 'trm',
      fpXfer2Cycles: 'trm',
      fpLdCycles: 'trm',
      fpLdDCycles: 'trm',
      fpStCycles: 'gcc',
      irqLazyFp: 'trm',
    };
    return {
      m0: v6,
      // TRM M0+ (DDI0484C) 3.6.1: "The worst case interrupt latency ... in a zero wait-state system ... is 15 cycles"
      m0p: Object.assign({}, v6, { irqEntry: 'trm' }),
      // TRM M3 r2p0 (DDI0337G) tab. 18-1 note a: taken branches with an immediate: 1 cycle of pipeline reload
      m3: Object.assign({}, v7, { branchP: 'trm' }),
      m4: Object.assign({}, v7, fp4),
      // M33: only the taken-branch cost is measured (modm delay loop: SUBS + BPL = 3 cycles on H5/L5/U5)
      m33: { clockMHz: 'typ', irqEntry: 'arm', branchP: 'meas' },
      // meas = quinapalus.com/cm7cycles.html (STM32H730): "vadd.d d0,d1,d2" 2 (occupancy), "vmul.d" 5, "vdiv.d" 30,
      // "vsqrt.d" 28 / 30 with a dependency; gcc = gcc/config/arm/cortex-m7.md (cortex_m7_fpalu: VABS/VNEG, VCVT,
      // VCMP latency 3; fmacs/fmacd FPU occupancy). VMOV Sd,Sm (fpMovLat 1), bpMispredict, bpFirst and
      // ldAguPenalty are model assumptions.
      m7: {
        clockMHz: 'typ',
        irqEntry: 'arm',
        ldLat: 'gcc',
        mulLat: 'meas',
        aguPenalty: 'meas',
        shiftLat: 'meas',
        fpAddLat: 'meas',
        fpMulLat: 'meas',
        fpArithLat: 'gcc',
        fpCvtLat: 'gcc',
        fpCmpLat: 'gcc',
        fpMacLat: 'meas',
        fpMlaLat: 'meas',
        fpMacAccLat: 'meas',
        fpMacOcc: 'gcc',
        fpDivOcc: 'meas',
        fpDivLat: 'meas',
        fpSqrtOcc: 'meas',
        fpSqrtLat: 'meas',
        dpAddOcc: 'meas',
        dpAddLat: 'meas',
        dpMulOcc: 'meas',
        dpMulLat: 'meas',
        dpDivOcc: 'meas',
        dpDivLat: 'meas',
        dpSqrtOcc: 'meas',
        dpSqrtLat: 'meas',
        dpMacLat: 'meas',
        dpMlaLat: 'meas',
        dpMacOcc: 'gcc',
      },
      // arm = Cortex-M55 Software Optimization Guide (102692_0101_03) tab. 3-1…3-21 and 4.1.3, listed one by one:
      // parameters inherited from BASE that the M55 path does not use (popPcP, alignP, shiftLat, fpMacAccLat…) are
      // not sourced from the SOG. Branch through a load (ldPcP), interrupt costs: model assumptions.
      m55: Object.fromEntries(
        [
          'branchP',
          'blP',
          'retP',
          'bxP',
          'cbP',
          'leFirst',
          'wlsSkip',
          'aluLat',
          'cxLat',
          'mulLat',
          'ldLat',
          'fpAddLat',
          'fpMulLat',
          'fpArithLat',
          'fpMovLat',
          'fpCvtLat',
          'fpCmpLat',
          'fpXferLat',
          'fpMacLat',
          'fpMacOcc',
          'fpMlaLat',
          'fpMlaOcc',
          'fpDivLat',
          'fpDivOcc',
          'hpDivLat',
          'hpDivOcc',
          'dpAddLat',
          'dpAddOcc',
          'dpMulLat',
          'dpMulOcc',
          'dpMacLat',
          'dpMacOcc',
          'dpMlaLat',
          'dpMlaOcc',
          'dpDivLat',
          'dpDivOcc',
          'fpLdLat',
          'mveIntLat',
          'mveMulLat',
          'mveLdLat',
          'mveIlLat',
          'mveRedLat',
          'mveRedAccLat',
          'mveCmpLat',
          'mveFpCmpLat',
          'gatherFwd',
          'tcmBank',
        ]
          .map((k) => [k, 'arm'])
          .concat([['clockMHz', 'typ']]),
      ),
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
    pair: 'brak pary do dual-issue (M7; M55: tylko pary 16-bit)',
    vpipe: 'potok Helium zajęty (bez nakładania z poprzednią instrukcją wektorową)',
    vec: 'czeka na wynik instrukcji wektorowej / FPU',
    vpr: 'czeka na predykat VPR (VPT/VCMP/VCTP)',
  };

  // Set-associative cache with LRU replacement inside a set (the replacement policy is a model assumption). Cortex-M7
  // and Cortex-M55: instruction cache 2-way, data cache 4-way, 32-byte lines (TRM DDI0489F 5.9 "The data cache is
  // four-way set-associative, the instruction cache is two-way set-associative. Both caches use a line-length of
  // 32-bytes"; TRM 101051_0101_03 10.9). ways = 0: fully associative.
  class Cache {
    constructor(kb, line, ways) {
      this.line = line || 32;
      const lines = Math.max(1, Math.floor(((kb || 16) * 1024) / this.line));
      this.ways = ways > 0 && ways < lines ? ways : lines;
      this.nSets = Math.max(1, Math.floor(lines / this.ways));
      this.sets = new Map();
      this.t = 0;
    }
    touch(addr) {
      const l = Math.floor(addr / this.line);
      const si = l % this.nSets;
      let m = this.sets.get(si);
      if (!m) this.sets.set(si, (m = new Map()));
      if (m.has(l)) {
        m.set(l, ++this.t);
        return true;
      }
      m.set(l, ++this.t);
      if (m.size > this.ways) {
        let o = -1,
          ot = Infinity;
        for (const [k, v] of m)
          if (v < ot) {
            ot = v;
            o = k;
          }
        m.delete(o);
      }
      return false;
    }
  }
  // instruction classes as small integers (per-class cycle totals are summed in a typed array)
  const CLS_NAMES = [],
    CLS_IDX = new Map();
  function clsIndex(ins) {
    let i = ins._ci;
    if (i >= 0) return i;
    i = CLS_IDX.get(ins.cls);
    if (i === undefined) {
      i = CLS_NAMES.length;
      CLS_NAMES.push(ins.cls);
      CLS_IDX.set(ins.cls, i);
    }
    if (ins._ci !== undefined || Object.isExtensible(ins)) ins._ci = i;
    return i;
  }
  /** Memory instruction? (cached on the decoded instruction) */
  function isMemIns(ins) {
    let m = ins._mem;
    if (m === true || m === false) return m;
    m = MEMCLS.has(ins.cls);
    if (ins._mem !== undefined || Object.isExtensible(ins)) ins._mem = m;
    return m;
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

  // Cortex-M7: does the instruction use the shifter? A shifted register operand, a standalone shift, or a Thumb-2
  // modified immediate that needs a rotation (imm12<11:10> != 00, e.g. #0x124; #2 or #0x00ab00ab do not):
  // measurements show two of them never dual issue.
  function m7Shift(ins) {
    if (ins.shift) return true;
    const r = ins.raw;
    return ins.size === 4 && ((r >>> 16) & 0xfa00) === 0xf000 && (r & 0x8000) === 0 && (r & 0x04004000) !== 0;
  }
  // Reguły parowania Cortex-M7 (dual-issue): dwie instrukcje z jednego cyklu nie mogą być zależne,
  // nie mogą obie dostępować do pamięci, obie mnożyć, obie liczyć FP, obie przesuwać.
  // Skoki: TRM DDI0489F tab. 3-3, ACTLR.DISDI[17:16] "Nothing can be dual-issued when this instruction type is in
  // channel 0" (direct / indirect branches) — normally a branch in channel 0 does pair. A taken (or mispredicted)
  // branch redirects the fetch, so accountDual() never offers it as `a`; only a correctly predicted not-taken
  // conditional branch (B<c>, CBZ/CBNZ) pairs with the next instruction. TBB/TBH always branch.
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
    if (ca === 'call' || ca === 'tb') return false;
    if (MEMCLS.has(ca) && MEMCLS.has(cb)) return false;
    if (MULCLS.has(ca) && MULCLS.has(cb)) return false;
    if (FPARITH.has(ca) && FPARITH.has(cb)) return false;
    if (m7Shift(a) && m7Shift(b)) return false;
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

  // ---- Cortex-M55 (Software Optimization Guide 102692_0101_03) -------------------------------------
  // Dual-issue of 16-bit instructions (tab. 3-2…3-14): 3 = "11" (slot 0 or 1), 1 = "01" (slot 0 only), 0 = "00".
  function dual16(ins) {
    if (ins.size !== 2) return 0;
    const hw = ins.raw & 0xffff;
    if (ins.wi.indexOf(15) >= 0 || (ins.br && ins.br !== 'b')) return (hw & 0xff87) === 0x4700 ? 3 : 0; // BX Rm: 11
    if (ins.wi.indexOf(13) >= 0) return 0; // ADD/SUB SP: stack limit check, bubble
    if ((hw & 0xfc00) === 0x1c00 || (hw & 0xe000) === 0x2000) return 3; // ADD/SUB/MOV/CMP (immediate)
    if ((hw & 0xf800) === 0xa800) return 3; // ADD Rd, SP, #imm
    if ((hw & 0xff00) === 0xb200) return 3; // SXTB/SXTH/UXTB/UXTH
    if ((hw & 0xff00) === 0xbf00) return 3; // NOP, IT
    if ((hw & 0xf800) === 0xe000) return 3; // B (T2)
    if ((hw & 0xf000) === 0xd000) return (hw & 0x0e00) === 0x0e00 ? 0 : 3; // B<c> (T1); UDF/SVC: 00
    if ((hw & 0xff00) === 0x4600) return 3; // MOV (register) T1
    if ((hw & 0xffc0) === 0x42c0) return 0; // CMN
    if ((hw & 0xf500) === 0xb100 || (hw & 0xf000) === 0xc000 || (hw & 0xf600) === 0xb400) return 0; // CBZ, LDM/STM, PUSH/POP
    if ((hw & 0xff00) === 0xbe00 || (hw & 0xffe0) === 0xb660) return 0; // BKPT, CPS
    return 1;
  }
  // Instructions executed in the CX stage (latency 2): SIMD, saturating, PKH, SEL, extend-and-add, TT
  const M55_CX =
    /^((q|uq|sh|uh|s|u)(add|sub)(8|16)|(q|uq|sh|uh|s|u)(asx|sax)|qd?(add|sub)|usada?8|pkh(bt|tb)|sel|[su]xta(b|h|b16)|[su]xtb16|[su]sat16|tta?t?)$/;
  // Data processing (register) instructions whose shifted operand costs latency 2 when the shift amount is non-zero
  // (SOG tab. 3-3, notes 1 and 2). Standalone shifts, SXTB/UXTB with rotation, SSAT/USAT: latency 1.
  const M55_DPREG = /^(add|adc|sub|sbc|rsb|and|orr|orn|eor|bic|mvn|cmp|cmn|tst|teq)s?$/;
  // System instructions: not in the SOG list of scalar instructions that overlap a vector instruction
  const M55_SYS = /^(mrs|msr|dmb|dsb|isb|cps|svc|wf[ei]|sev|clrex|bkpt|udf)/;
  // Scalar instructions which may not overlap tick 1 of the preceding vector instruction (SOG 4.1): the SOG lists
  // the ones that may (immediate branches, LOB, BF, integer arithmetic except DIV/CSEL/PC writes, loads and stores
  // except load/store multiple, which in the SOG tables include LDRD/STRD); no instruction that checks the stack
  // limit (SP write); no arithmetic after a vector load/store with base writeback; nothing after the vector
  // instruction that carries an implicit LE (last instruction of a low-overhead loop).
  function m55NoOverlap(ins, v) {
    const cls = ins.cls;
    if (cls === 'div' || ins.csel || cls === 'loadm' || cls === 'storem' || cls === 'clrm' || cls === 'tb') return true;
    if (cls === 'loadd' || cls === 'stored' || M55_SYS.test(ins.mn)) return true;
    if (ins.br && ins.br !== 'b' && ins.br !== 'bl' && ins.br !== 'cb') return true;
    if (ins.wi.indexOf(13) >= 0 || v.le) return true;
    return !!(v.wbMem && cls === 'alu');
  }
  function laneBits(mn) {
    const m = /\.[a-z]*?(8|16|32|64)\b/.exec(mn);
    return m ? +m[1] : 32;
  }
  /** Pipes (one per tick), latency, SRF write-port hazard and decode occupancy of an EPU instruction. */
  function m55Epu(ins, P) {
    const cached = ins._m55;
    if (cached && cached.P === P) return cached;
    const cls = ins.cls,
      rec = ins.rec || '',
      mn = ins.mn,
      es = laneBits(mn),
      fl = /\.f(16|32|64)\b/.test(mn);
    let pipes = ['I', 'I'],
      lat = P.mveIntLat,
      srf = '',
      noOverI = false,
      de = 1,
      busy = 0,
      accLat = 0,
      t1 = false,
      alt = '';
    const ticks = (p, k) => Array(Math.max(1, k)).fill(p);
    switch (cls) {
      case 'vsys':
        pipes = ['SY'];
        lat = 1;
        break;
      case 'vld':
      case 'vst': {
        const st = cls === 'vst';
        if (/_rq/.test(rec)) {
          // gather / scatter [Rn, Qm]: 2 accesses per cycle, the decode-stage sequencer is busy meanwhile
          pipes = ticks('LS', 64 / es);
          lat = st ? 1 : 64 / es + 1;
          de = Math.max(1, pipes.length - 1);
          // VLDRB gathers (encoding T1, any lane size) cannot read forwarded offsets (SOG tab. 3-20, note 1)
          t1 = !st && /^MVE_VLDRB/.test(rec);
        } else if (/_qi/.test(rec)) {
          pipes = es === 64 ? ['LS', 'I', 'LS', 'I'] : ['LS', 'I'];
          lat = st || es === 64 || /_pre$/.test(rec) ? 2 : 1;
        } else {
          pipes = ['LS', 'LS'];
          lat = st ? 1 : ins.ileave ? P.mveIlLat : P.mveLdLat;
        }
        break;
      }
      case 'vred':
        if (/^MVE_V(MAX|MIN)(NM)?A?V/.test(rec)) {
          // integer VMAXV…: I pipe, SRF write in E3 (tab. 3-16, note 2); VMAXNMV…: F pipe, E2 (tab. 3-18, note 1)
          const nm = /NM/.test(rec);
          pipes = ticks(nm ? 'F' : 'I', 64 / es);
          lat = 64 / es + 1;
          srf = nm ? 'E2' : 'E3';
        } else if (/^MVE_VABAV/.test(rec)) {
          pipes = ['I', 'F', 'I', 'F'];
          lat = 5;
        } else {
          pipes = ['F', 'F'];
          lat = P.mveRedLat;
          accLat = P.mveRedAccLat;
          srf = 'E3';
        }
        break;
      case 'vcmp':
        pipes = ['F', 'F'];
        lat = fl ? P.mveFpCmpLat : P.mveCmpLat;
        // floating-point VPT: no forwarding path from F to I (tab. 3-18, note 2; VCMP has no such note)
        noOverI = fl && /^MVE_VPT/.test(rec);
        break;
      case 'vmovr':
        // lane -> general-purpose register: F pipe, SRF write in E2; register -> lane: I pipe, or F when I is busy
        // (SOG tab. 3-17, notes 1 and 2)
        if (ins.wi.length) {
          pipes = ['F'];
          srf = 'E2';
        } else {
          pipes = ['I'];
          alt = 'F';
        }
        lat = 1;
        break;
      case 'lshift':
        pipes = ['I'];
        lat = 2;
        break;
      case 'vmul':
      case 'vfp':
        pipes = ['F', 'F'];
        lat = P.mveMulLat;
        break;
      case 'fpadd':
      case 'fpmul':
      case 'fpmac':
      case 'fpdiv':
      case 'fparith':
      case 'fpcvt':
      case 'fpcmp':
      case 'fpmov': {
        pipes = ['F'];
        const dp = !!ins.dp,
          hp = /\.f16\b/.test(mn);
        if (cls === 'fpadd') [lat, busy] = dp ? [P.dpAddLat, P.dpAddOcc] : [P.fpAddLat, 1];
        else if (cls === 'fpmul') [lat, busy] = dp ? [P.dpMulLat, P.dpMulOcc] : [P.fpMulLat, 1];
        else if (cls === 'fpmac') {
          if (ins.fused) [lat, busy] = dp ? [P.dpMacLat, P.dpMacOcc] : [P.fpMacLat, P.fpMacOcc];
          else [lat, busy] = dp ? [P.dpMlaLat, P.dpMlaOcc] : [P.fpMlaLat, P.fpMlaOcc];
        } else if (cls === 'fpdiv')
          [lat, busy] = dp ? [P.dpDivLat, P.dpDivOcc] : hp ? [P.hpDivLat, P.hpDivOcc] : [P.fpDivLat, P.fpDivOcc];
        else {
          lat = { fparith: P.fpArithLat, fpcvt: P.fpCvtLat, fpcmp: P.fpCmpLat, fpmov: P.fpMovLat }[cls];
          busy = 1;
        }
        break;
      }
      case 'fpxfer':
      case 'fpxfer2':
        pipes = [ins.ws.length ? 'I' : 'F'];
        lat = P.fpXferLat;
        if (!ins.ws.length) srf = 'E2';
        break;
      case 'fpflag':
        pipes = ['SY'];
        lat = 1;
        break;
      case 'fpload':
      case 'fploadd':
        pipes = ['LS'];
        lat = P.fpLdLat;
        break;
      case 'fpstore':
      case 'fpstored':
        pipes = ['LS'];
        lat = 1;
        break;
      case 'fploadm':
      case 'fpstorem': {
        // two 32-bit accesses per cycle (SOG tab. 3-15, note 2)
        const n = Math.ceil((ins.n || 1) / 2) + 1;
        pipes = ['LS'];
        busy = n;
        lat = n;
        de = n;
        break;
      }
      default:
        // vint and the rest: integer vector pipe; multiplies use the F pipe
        if (/^MVE_V(MULL|QDMULL|QR?DML|QR?DMULH|R?MULH|MLA|MUL)/.test(rec)) {
          pipes = ['F', 'F'];
          lat = P.mveMulLat;
        } else if (/^MVE_V[ID]W?DUP/.test(rec)) srf = 'E3'; // VIDUP… write Rn back in E3 (tab. 3-16, note 3)
    }
    // instructions which alternate two pipes (VABAV: I/F, VLDRW/VSTRW [Qm, #imm]: LS/I) keep their SOG throughput
    // (1/2, 1/4) when repeated: no overlap with the previous instruction that uses the same two pipes
    const mix = new Set(pipes).size > 1 ? [...new Set(pipes)].sort().join() : '';
    return (ins._m55 = { P, pipes, lat, srf, noOverI, de, busy, accLat, t1, alt, mix });
  }
  // VPT/VPST mask: number of predicated instructions in the block
  function vptLen(m) {
    return m ? 4 - (31 - Math.clz32(m & -m)) : 0;
  }
  // Divider (SOG tab. 3-7, note 1): [latency, 1 / throughput]
  function m55Div(ins, c) {
    const b = c.divB;
    if (!b) return [2, 1];
    const u = ins.mn.startsWith('udiv');
    const lsb = (x) => (u ? Math.clz32(x >>> 0) : Math.clz32((x ^ (x >> 31)) >>> 0) - 1);
    const d = lsb(b | 0) - lsb(c.divA | 0);
    if (d < 0) return [3, 2];
    const k = Math.ceil(d / 4);
    return [4 + k, 3 + k];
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
      this.brPen = 0;
      this.stats = new Map();
      this.reasonTotals = {};
      this.clsAcc = new Float64Array(256);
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
      this.ic = new Cache(m.icKB, m.line, m.icWays);
      this.dc = new Cache(m.dcKB, m.line, m.dcWays);
      this.bpt = new Map();
      this.dpWarn = 0;
      // M7
      this.cyc = -1;
      this.slot = 2;
      this.busy = -1;
      this.lastIns = null;
      this.dpFree = 0;
      // M55
      this.pf = { LS: 0, I: 0, F: 0, SY: 0 };
      this.ve = null;
      this.fs = new Float64Array(32);
      this.racc = new Float64Array(16);
      this.vprReady = 0;
      this.vptLeft = 0;
      this.divFree = 0;
      this.pairCand = null;
      this.lob = -1;
      this.lastVec = false;
    }
    now() {
      return this.p.dual ? Math.max(this.cyc + 1, this.busy + 1) : this.exFree;
    }
    /** Cycles per instruction class ({cls: cycles}). */
    get classTotals() {
      const o = {};
      for (let i = 0; i < CLS_NAMES.length; i++) if (this.clsAcc[i]) o[CLS_NAMES[i]] = this.clsAcc[i];
      return o;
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
    /** Cortex-M0+ single-cycle I/O port (GPIO of STM32G0/L0/C0/U0 at 0x5000_0000). */
    ioPortAddr(a) {
      return a >= 0x50000000 && a < 0x60000000;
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
      // returns (BX LR, POP/LDM with PC): first +3, then +1; LDR PC and TBB/TBH: target never predicted.
      // BX Rm / BLX Rm / MOV PC (br 'bx', 'blxr') fall through to the BTAC like direct branches.
      if (ins.br === 'ret') return this.bpt.has(a) ? 1 : (this.bpt.set(a, 1), P.bpFirst + 1);
      if (ins.br === 'ldrpc' || ins.cls === 'tb') return P.bpMispredict;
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
      this.pairCand = null;
      this.prevLoad = false;
      this.prevBlocks = false;
      this.prevBranch = true;
      this.brPen = 0;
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
      this.pairCand = null;
      return t - n;
    }

    account(ins, pass, c) {
      if (this.p.m55) this.accountM55(ins, pass, c);
      else if (this.p.dual) this.accountDual(ins, pass, c);
      else this.accountScalar(ins, pass, c);
    }
    // ---- Cortex-M55 ---------------------------------------------------------------------------------
    accountM55(ins, pass, c) {
      const cls = ins.cls;
      const epu =
        cls.charCodeAt(0) === 118 || cls === 'lshift' || (cls.charCodeAt(0) === 102 && cls.charCodeAt(1) === 112);
      if (epu) this.m55Vector(ins, pass, c);
      else this.m55Scalar(ins, pass, c);
    }
    m55Scalar(ins, pass, c) {
      const P = this.p,
        cls = ins.cls,
        before = this.exFree,
        taken = c.taken,
        a = ins.addr;
      const fpen = this.fetchPenalty(ins);
      let ready = 0,
        why = '';
      const v = this.ve;
      if (pass) {
        const ri = ins.ri;
        for (let k = 0; k < ri.length; k++) {
          const r = ri[k];
          if (r === 15) continue;
          if (this.ir[r] > ready) {
            ready = this.ir[r];
            why = this.iw[r];
          }
        }
        if ((ins.rf || c.inIT) && this.flagsReady > ready) {
          ready = this.flagsReady;
          why = 'flags';
        }
        if (cls === 'div' && this.divFree > ready) {
          ready = this.divFree;
          why = 'div';
        }
      }
      if (v && v.end > ready && m55NoOverlap(ins, v)) {
        ready = v.end;
        why = 'vpipe';
      }
      // cost: occupancy of the issue slot, result latency, branch penalty
      let occ = 1,
        lat = P.aluLat,
        wcls = 'alu',
        bpen = 0,
        extra = 0,
        divOcc = 0;
      if (pass)
        switch (cls) {
          case 'alu': {
            const mn = ins.mn.replace(/\.w$/, '');
            if (ins.wi.indexOf(13) >= 0) {
              lat = 2;
              occ = 2;
            } else if (M55_CX.test(mn)) lat = P.cxLat;
            else if (ins.shift && M55_DPREG.test(mn) && /, (lsl|lsr|asr|ror) #[1-9]|, rrx$/.test(ins.ops)) lat = 2;
            break;
          }
          case 'store':
            // STREX/STLEX status result: latency 2 (SOG tab. 3-11)
            if (ins.wi.length && !ins.wb) {
              lat = P.ldLat;
              wcls = 'load';
            }
            break;
          case 'mul':
          case 'mac':
            lat = P.mulLat;
            wcls = 'mul';
            break;
          case 'div': {
            const [l, o] = m55Div(ins, c);
            lat = l;
            divOcc = o;
            wcls = 'div';
            break;
          }
          case 'load':
          case 'loadd':
            lat = P.ldLat;
            wcls = 'load';
            extra = Math.min(1, this.unaligned(ins, c)) + this.dataPenalty(c.ea);
            if (ins.br === 'ldrpc' && taken) bpen = P.ldPcP;
            break;
          case 'loadm':
          case 'storem':
          case 'clrm': {
            // two registers per cycle: N = floor((regs + 1) / 2), latency N + 1
            const n = Math.max(1, Math.floor(((ins.n || 1) + 1) / 2));
            occ = n;
            lat = n + 1;
            wcls = cls === 'loadm' ? 'load' : 'alu';
            // POP {…, PC}: the PC is loaded first (SOG 2.2, CX stage), so the refill overlaps the other transfers
            if (cls === 'loadm' && ins.br === 'ret' && taken) bpen = Math.max(0, 1 + P.ldPcP - n);
            break;
          }
          case 'tb':
            wcls = 'load';
            lat = P.ldLat;
            bpen = P.ldPcP;
            break;
          case 'bkpt':
            occ = 0;
            break;
          case 'branch':
          case 'call': {
            const mn = ins.mn;
            if (mn === 'le' || mn === 'letp') {
              // low-overhead loop: after the first iteration the loop end is handled in the fetch stage, which
              // remembers one loop (LO_BRANCH_INFO); the last instruction of the body carries an implicit LE
              if (taken) {
                if (this.lob === a) {
                  occ = 0;
                  if (this.lastVec && this.ve) this.ve.le = true;
                } else {
                  this.lob = a;
                  bpen = P.leFirst - 1;
                }
              }
            } else if (mn.startsWith('wls')) {
              if (taken) bpen = P.wlsSkip - 1;
            } else if (mn.startsWith('cb')) {
              if (taken) bpen = P.cbP;
            } else if (ins.br === 'bl') bpen = P.blP;
            else if (ins.br === 'ret') bpen = P.retP;
            else if (ins.br === 'blxr') bpen = P.bxP;
            else if (ins.br === 'bx') bpen = mn === 'bx' ? P.bxP : P.bxP + 1;
            else if (taken) {
              // B: a backward branch taken once is predicted taken (SOG tab. 3-1, note 2)
              const back = ins.target >= 0 && ins.target <= a;
              if (!(back && this.bpt.has(a))) {
                bpen = P.branchP;
                if (back) this.bpt.set(a, 1);
              }
            }
            break;
          }
          default:
            break;
        }
      // dual issue: this "11" instruction joins the previous 16-bit instruction in slot 1
      const pc = this.pairCand;
      const d = dual16(ins);
      let start,
        paired = false;
      if (
        pc &&
        d === 3 &&
        occ === 1 &&
        !fpen &&
        before === pc.start + 1 &&
        ready <= pc.start &&
        pc.ins.ri.length + ins.ri.length <= 3 &&
        !this.m55Dep(pc.ins, ins, c)
      ) {
        start = pc.start;
        paired = true;
        this.pairs++;
      } else start = Math.max(before + fpen, ready);
      const stall = paired ? 0 : Math.max(0, start - before - fpen);
      if (fpen && !stall) why = 'fetch';
      if (pass) {
        const wi = ins.wi;
        for (let k = 0; k < wi.length; k++) {
          const r = wi[k];
          this.ir[r] = start + lat + extra;
          this.racc[r] = this.ir[r];
          this.iw[r] = wcls;
        }
        if (ins.wb && ins.ar.length && cls !== 'alu') {
          this.ir[ins.ar[0]] = start + 1;
          this.racc[ins.ar[0]] = start + 1;
          this.iw[ins.ar[0]] = 'alu';
        }
        if (ins.wf) this.flagsReady = start + lat;
        if (divOcc) this.divFree = start + divOcc;
      }
      this.exFree = paired ? before + bpen : start + occ + extra + bpen;
      this.pairCand = !paired && pass && d && occ === 1 && !extra && !bpen && !taken ? { ins, start } : null;
      if (extra) this.memCycles += extra;
      this.m55Finish(ins, before, start, stall, why, occ + extra, bpen, fpen, paired, false, occ + extra);
      this.prevBranch = taken;
      this.lastVec = false;
    }
    // Does `b` (slot 1) depend on `a` (slot 0)?
    m55Dep(a, b, c) {
      for (let i = 0; i < a.wi.length; i++) if (b.ri.indexOf(a.wi[i]) >= 0 || b.wi.indexOf(a.wi[i]) >= 0) return true;
      if (a.wf && (b.rf || b.cond >= 0 || c.inIT)) return true;
      return !!(a.br || a.cls === 'branch');
    }
    m55Vector(ins, pass, c) {
      const P = this.p,
        cls = ins.cls,
        before = this.exFree;
      const E = m55Epu(ins, P);
      const fpen = this.fetchPenalty(ins);
      const v = this.ve,
        base = before + fpen;
      let pw = '';
      // earliest start allowed by the pipes: tick 0 may overlap the last tick of the previous vector instruction
      // if the pipes differ (SOG 4.1; MVE scalar shifts never overlap), and each tick needs its pipe free
      const pipeReady = (pipes) => {
        let t = base;
        pw = '';
        if (v) {
          const overlap =
            cls !== 'lshift' &&
            v.lastPipe !== pipes[0] &&
            !(E.mix && E.mix === v.mix) &&
            !(E.srf && E.srf === v.srf) &&
            !(v.noOverI && pipes[0] === 'I');
          const tv = v.s + v.k - (overlap ? 1 : 0);
          if (tv > t) {
            t = tv;
            pw = 'vpipe';
          }
        }
        for (let i = 0; i < pipes.length; i++)
          if (this.pf[pipes[i]] - i > t) {
            t = this.pf[pipes[i]] - i;
            pw = 'fpu-busy';
          }
        return t;
      };
      let pipes = E.pipes,
        need = pipeReady(pipes),
        why = pw || (fpen ? 'fetch' : '');
      if (E.alt && need > base) {
        // VMOV register -> lane: the F pipe when the I pipe is busy
        const alt = [E.alt],
          t = pipeReady(alt);
        if (t < need) {
          pipes = alt;
          need = t;
          why = pw || (fpen ? 'fetch' : '');
        }
      }
      const k = pipes.length;
      if (pass) {
        const ri = ins.ri;
        for (let j = 0; j < ri.length; j++) {
          const r = ri[j];
          if (r === 15) continue;
          let t = this.ir[r];
          if (E.accLat && this.racc[r] < t) t = this.racc[r]; // accumulator chain VMLADAVA / VADDVA
          if (t > need) {
            need = t;
            why = this.iw[r];
          }
        }
        if ((ins.rf || c.inIT) && this.flagsReady > need) {
          need = this.flagsReady;
          why = 'flags';
        }
        const rs = ins.rs,
          st = cls === 'vst' || cls === 'fpstore' || cls === 'fpstored' || cls === 'fpstorem';
        const dataN = !st ? 0 : cls === 'vst' && !ins.ileave ? 4 : rs.length;
        for (let j = 0; j < rs.length; j++) {
          const s = rs[j];
          // store data does not wait for the full latency of its producer (SOG tab. 3-21)
          let t = j < dataN ? this.fs[s] : this.fr[s];
          // VLDRB gathers cannot read forwarded offsets: +4 on top of the producer's latency (none if never written)
          if (E.t1 && j >= rs.length - 4 && t > 0) t += P.gatherFwd;
          if (t > need) {
            need = t;
            why = this.fw[s] || 'vec';
          }
        }
        if (ins.rfp && this.fpflagsReady > need) {
          need = this.fpflagsReady;
          why = 'fpu';
        }
        const readsP0 = (ins.vpred && this.vptLeft > 0) || ins.rec === 'MVE_VPSEL' || ins.rec === 'MVE_VPNOT';
        if (readsP0 && this.vprReady > need) {
          need = this.vprReady;
          why = 'vpr';
        }
      }
      const start = need,
        stall = Math.max(0, start - before - fpen);
      // TCM: 4 banks of 32-bit words; two accesses of one cycle in the same bank cost +1 (SOG 4.1.3)
      let extra = 0;
      if (pass && ins.gather && c.vaddrs && laneBits(ins.mn) < 64) {
        const ad = c.vaddrs;
        for (let i = 0; i + 1 < ad.length; i += 2)
          if (((ad[i] >>> 2) & 3) === ((ad[i + 1] >>> 2) & 3) && ad[i] >>> 2 !== ad[i + 1] >>> 2) extra += P.tcmBank;
      }
      const lat = E.lat + extra;
      if (pass) {
        const ws = ins.ws,
          scalarFP = cls.charCodeAt(0) === 102;
        const load = cls === 'vld' || cls === 'fpload' || cls === 'fploadd' || cls === 'fploadm';
        for (let j = 0; j < ws.length; j++) {
          const s = ws[j];
          this.fr[s] = start + lat;
          this.fa[s] = start + lat;
          this.fs[s] = scalarFP ? start + lat : start + 1;
          this.fw[s] = load ? 'load' : 'vec';
        }
        const wi = ins.wi;
        for (let j = 0; j < wi.length; j++) {
          const r = wi[j];
          this.ir[r] = start + lat;
          this.iw[r] = 'vec';
          this.racc[r] = E.accLat ? start + E.accLat : start + lat;
        }
        if (ins.wb && ins.ar.length) {
          this.ir[ins.ar[0]] = start + 1;
          this.racc[ins.ar[0]] = start + 1;
          this.iw[ins.ar[0]] = 'alu';
        }
        if (ins.wf) this.flagsReady = start + lat;
        if (ins.wfp) this.fpflagsReady = start + lat;
        if (cls === 'vcmp' || /^MVE_V(CTP|PNOT)|P0|VPR/.test(ins.rec || '')) this.vprReady = start + lat;
      }
      for (let i = 0; i < k; i++) this.pf[pipes[i]] = Math.max(this.pf[pipes[i]], start + i + 1);
      if (E.busy > 1) this.pf[pipes[0]] = Math.max(this.pf[pipes[0]], start + E.busy);
      const kk = k + extra;
      this.ve = {
        s: start,
        k: kk,
        end: start + kk,
        lastPipe: pipes[k - 1],
        srf: E.srf,
        noOverI: E.noOverI,
        mix: E.mix,
        wbMem: !!(ins.wb && (cls === 'vld' || cls === 'vst')),
        le: false,
      };
      if (ins.vptMk) this.vptLeft = vptLen(ins.vptMk);
      else if (ins.vpred && this.vptLeft > 0) this.vptLeft--;
      this.exFree = start + Math.max(E.de, extra ? kk - 1 : 1);
      this.pairCand = null;
      if (extra) this.memCycles += extra;
      this.m55Finish(ins, before, start, stall, why, kk, 0, fpen, false, true, this.exFree - start);
      this.prevBranch = false;
      this.lastVec = true;
    }
    m55Finish(ins, before, start, stall, why, ex, bpen, fpen, paired, isFP, de) {
      this.lastStart = start;
      this.lastCost = this.exFree - before;
      this.nIns++;
      // SOG 2.2: 4 stages for integer instructions, 5 for floating-point and MVE instructions (EPU)
      this.nonPipe += this.p.stages - (isFP ? 0 : 1) + Math.max(ex, 1) + fpen;
      this.ideal += paired ? 0 : de;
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
      this.clsAcc[clsIndex(ins)] += ex;
      this.stat(ins, stall, bpen, why, paired);
      if (this.trace && this.trace.length < this.traceLimit)
        this.trace.push({ a: ins.addr, ins, s: start, st: stall + fpen, ex, bp: bpen, why, pair: paired });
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
      // first instruction after a taken branch: a 32-bit instruction at a halfword address needs a second fetch
      // before it can be decoded (alignP; TRM: P = 1…3 depending on the alignment and width of the target)
      if (this.brPen && ins.size === 4 && ins.addr & 2) {
        const ap = Math.min(P.alignP || 0, 3 - this.brPen);
        if (ap > 0) {
          need += ap;
          why = why || 'branch';
        }
      }
      this.brPen = 0;
      const isFP = cls.charCodeAt(0) === 102 && cls.charCodeAt(1) === 112;
      const isMem = isMemIns(ins);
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
      if (!isFP && !P.fpOoo && this.fpuFree > need) {
        need = this.fpuFree;
        why = 'fpu-busy';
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
      // LDR/STR pipelining (TRM M3 3.3.2, M4 3.3.3): a load, STR with register offset or STREX right after a load
      // (or STREX) costs one cycle less, unless its address uses the destination of that load
      const pipeOK =
        P.ldPipelined < P.ldCycles &&
        this.prevLoad &&
        !this.prevBlocks &&
        (this.prevLoadDst < 0 || ar.indexOf(this.prevLoadDst) < 0);
      let strex = false;
      switch (cls) {
        case 'alu': {
          // MRS/MSR and barriers (M0 4, M0+ 3; M3/M4: MRS/MSR 1, DMB/DSB 1+B, ISB 1+P)
          const c0 = ins.mn.charCodeAt(0);
          if (c0 === 109 || c0 === 100 || c0 === 105) {
            const mn = ins.mn;
            if (mn === 'mrs' || mn === 'msr') ex = P.sysCycles;
            else if (mn === 'dmb' || mn === 'dsb') ex = P.barrierCycles;
            else if (mn === 'isb') {
              ex = P.barrierCycles;
              if (P.arch !== 'v6m') bpen = P.bxP;
            }
          }
          break;
        }
        case 'nop':
          // WFI/WFE without waiting (M0/M0+ 2, M3/M4 1+W); the sleep itself is Timer.skipTo
          if (ins.mn.charCodeAt(0) === 119 && /^wf[ie]/.test(ins.mn)) ex = P.wfiCycles;
          break;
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
            // M3: UMULL/SMULL/UMLAL/SMLAL terminate early for small source values, "ABS(inputs) < 64K terminates
            // early" (TRM M3 r2p0 tab. 18-1 note c; the model takes the minimum only when both inputs are small).
            // Static estimates without multiply operands use the typical division operands instead.
            const a = c.mulA === undefined ? c.divA : c.mulA,
              b = c.mulB === undefined ? c.divB : c.mulB;
            const big = Math.abs(a) >= 65536 || Math.abs(b) >= 65536;
            if (cls === 'mac') {
              // note c: "For MLAL, the signed version is one cycle longer than the unsigned": of the range 4 to 7
              // (longMacFast…longMacSlow), UMLAL takes 4 to 6 and SMLAL 5 to 7
              let lo = P.longMacFast,
                hi = P.longMacSlow;
              if (hi > lo) {
                if (ins.mn.charCodeAt(0) === 115) lo++;
                else hi--;
              }
              ex = big ? hi : lo;
            } else ex = big ? P.longMulSlow : P.longMulFast;
          } else ex = ins.mla ? P.mlaCycles : P.mul32 && ins.size === 2 ? 32 : P.mulCycles;
          lat = Math.max(ex, P.mulLat);
          wcls = 'mul';
          break;
        case 'div': {
          // 2 to 12 cycles; "Minimum time is for cases of divisor larger than dividend and divisor of zero" (TRM M3
          // r2p0 tab. 18-1 note e); in between 2 + ceil(b/4), b = difference of the operand lengths in bits (model)
          const a = Math.abs(c.divA),
            b = Math.abs(c.divB);
          const bits = b ? Math.max(0, 32 - Math.clz32(a) - (32 - Math.clz32(b))) : 0;
          ex = Math.min(P.divMax, Math.max(P.divMin, 2 + Math.ceil(bits / 4)));
          lat = ex;
          wcls = 'div';
          break;
        }
        case 'load':
        case 'fpload': {
          // LDR PC is always blocking: 2 cycles for the load + 3 for the pipeline reload (TRM M3 3.3.2, M4 3.3.3)
          const ldpc = ins.br === 'ldrpc';
          const pipe = pipeOK && !ins.wb && !ldpc;
          ex = pipe ? P.ldPipelined : cls === 'fpload' ? P.fpLdCycles : P.ldCycles;
          if (P.ioPort && this.ioPortAddr(c.ea)) ex = 1;
          lat = ex;
          wcls = 'load';
          extra += this.unaligned(ins, c) + this.dataPenalty(c.ea);
          if (ldpc && taken) bpen = P.ldPcP;
          if (cls === 'fpload') occ = ex;
          break;
        }
        case 'store':
          // STREX (and STLEX) has a result register and is timed like LDR: 2 cycles, pipelined (TRM M3 3.3.2, M4 3.3.3)
          strex = ins.wi.length > 0 && !ins.wb;
          if (strex) {
            ex = pipeOK ? P.ldPipelined : P.ldCycles;
            lat = ex;
            wcls = 'load';
          } else if (ins.regoff) ex = pipeOK ? P.ldPipelined : P.stRegCycles;
          else ex = P.stImmCycles;
          if (P.ioPort && this.ioPortAddr(c.ea)) ex = 1;
          // unaligned word or halfword loads or stores add 1 or 2 cycles (TRM M3 3.3.2, M4 3.3.3)
          extra += this.unaligned(ins, c);
          break;
        case 'fpstore':
          ex = P.fpStCycles;
          occ = ex;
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
          if (ins.br === 'ret' && taken) bpen = P.popPcP;
          break; // POP{..,PC}: M3/M4 1+N+P (P = 3, like LDR PC), M0 4+N, M0+ 3+N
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
          // TBB/TBH: 2 cycles for the load, 1 for the add, 3 for the pipeline reload (TRM M3 3.3.2, M4 3.3.3)
          ex = P.tbCycles;
          bpen = P.ldPcP;
          extra += this.dataPenalty(c.ea);
          break;
        case 'branch':
        case 'call': {
          ex = 1;
          if (!taken) break;
          // forwarded in decode (V7BR): B, B<c>, CBZ/CBNZ, BL, and BX LR unless the previous instruction wrote LR
          const br = ins.br;
          if (br === 'bl') bpen = P.blP;
          else if (br === 'b' || br === 'cb') bpen = P.branchP;
          else if (br === 'ret') bpen = this.ir[14] > 0 && this.ir[14] >= start ? P.bxP : P.branchP;
          else bpen = P.bxP;
          break;
        }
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
          // VMOV Sn <-> Rt 2 cycles, VMOV.32 Dd[x] <-> Rt 1 (TRM M4 tab. 7-1)
          ex = ins.mn === 'vmov.32' ? P.fpXferHalfCycles : P.fpXferCycles;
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
      this.prevLoad = ((cls === 'load' || cls === 'fpload') && !ins.wb && ins.br !== 'ldrpc') || strex;
      this.prevLoadDst = (cls === 'load' || strex) && ins.wi.length ? ins.wi[0] : -1;
      this.prevBlocks = cls === 'store' && ins.regoff;
      this.prev16 = ins.size === 2;
      this.prevBranch = taken;
      this.brPen = taken ? bpen : 0;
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
      this.clsAcc[clsIndex(ins)] += ex;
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
      let s = ins._st;
      if (s === null || s === undefined || ins._stT !== this) {
        s = this.stats.get(ins.addr);
        if (!s) {
          s = { n: 0, cyc: 0, stall: 0, br: 0, why: {}, pair: 0 };
          this.stats.set(ins.addr, s);
        }
        ins._st = s;
        ins._stT = this;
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
      const isMem = isMemIns(ins);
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
          // accumulator of MLA/SMLAD… (class 'mul', ins.mla) and UMLAL/SMLAL… (class 'mac'): bypass, 1 per cycle
          if (
            (cls === 'mac' || ins.mla) &&
            this.iw[r] === 'mul' &&
            (r === ins.iacc || (ins.iaccs && ins.iaccs.indexOf(r) >= 0))
          )
            t -= 1;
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
        // LDM/STM wait for a double-precision operation to leave the FPU (MEAS: VADD.F64 + LDM = 3 cycles,
        // VADD.F64 + LDR = 2)
        if ((cls === 'loadm' || cls === 'storem') && this.dpFree > need) {
          need = this.dpFree;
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
      // F64 VFMA/VMLA have no accumulator shortcut (MEAS: VFMA.F64 10, VMLA.F64 11 through the accumulator too)
      if (pass && cls === 'fpmac' && ins.dp) for (const s of ins.ws) this.fa[s] = this.fr[s];
      if (fpOcc) this.fpuFree = start + fpOcc;
      if (fpOcc && ins.dp && cls !== 'fpdiv') this.dpFree = start + fpOcc;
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
      this.clsAcc[clsIndex(ins)] += Math.max(occ, 1);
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
