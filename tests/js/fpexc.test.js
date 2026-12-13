'use strict';
// Scalar FP exceptions and FPSCR modes: cumulative flags (IOC, DZC, OFC, UFC, IXC, IDC), RMode, FZ, DN and AHP.
// Instructions are hand-encoded (no assembler needed) and run on the CPU. Expected values come from the Arm
// pseudocode (Armv7-M A2.7: FPUnpack, FPProcessNaNs, FPRound, FPAdd ... FPToFixed, FixedToFP, FPConvert;
// Armv8-M: FPRoundInt, FPMaxNum) and were checked on a NUCLEO-G474RE (Cortex-M4F, phase I of the calibration
// program); the random part compares the emulator with an exact BigInt model of that pseudocode (rational
// arithmetic, written apart from the emulator's double-based code in thumb.js).
// Independent check (2026-12-12): every directed single/double case below and all 34 000 random cases with the
// model's expectations were replayed in Unicorn (QEMU) on a Cortex-M7: results and FPSCR agree, except the one
// fixed-to-float case marked below, where QEMU rounds with FPSCR.RMode and the board and the Arm pseudocode do not.
// The scalar half-precision test (Armv8.1-M) cannot run there; its values follow FPRound with N = 16 by hand.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL } = require('./helpers.js');

const IOC = 0x01,
  DZC = 0x02,
  OFC = 0x04,
  UFC = 0x08,
  IXC = 0x10,
  IDC = 0x80;
const RP = 0x00400000,
  RM = 0x00800000,
  RZ = 0x00c00000,
  FZ = 0x01000000,
  DN = 0x02000000,
  AHP = 0x04000000;
const hex = (v) => '0x' + (v >>> 0).toString(16).padStart(8, '0');
const flagNames = (f) =>
  [
    [IOC, 'IOC'],
    [DZC, 'DZC'],
    [OFC, 'OFC'],
    [UFC, 'UFC'],
    [IXC, 'IXC'],
    [IDC, 'IDC'],
  ]
    .filter(([b]) => f & b)
    .map(([, n]) => n)
    .join(' ') || '-';

// ---------------------------------------------------------------- encodings
// VFP data processing: hw1 = top | T D o45 Vn, hw2 = Vd 101 sz N op M 0 Vm (top 0xee00, FPv5 0xfe00)
function vfp(T, o45, vn, N, vd, D, sz, op, vm, M, top = 0xee00) {
  return [
    top | (T << 7) | (D << 6) | (o45 << 4) | vn,
    (vd << 12) | 0xa00 | (sz << 8) | (N << 7) | (op << 6) | (M << 5) | vm,
  ];
}
const S = (i) => [i >> 1, i & 1];
const Dr = (i) => [i & 15, i >> 4];
/** Three-register arithmetic (opc1: 0 VMLA/VMLS, 1 VNMLS/VNMLA, 2 VMUL/VNMUL, 3 VADD/VSUB, 4 VDIV, 5 VFNMS/VFNMA, 6 VFMA/VFMS). */
function dp3(opc1, op, sz, d = 0, n = 1, m = 2) {
  const R = sz ? Dr : S,
    [vd, D] = R(d),
    [vn, N] = R(n),
    [vm, M] = R(m);
  return vfp(opc1 >> 2, opc1 & 3, vn, N, vd, D, sz, op, vm, M);
}
/** opc1 = 7 (VSQRT, VCMP, VRINT, VCVT): rd/rm are [field, bit] pairs. */
const dp7 = (opc2, opc3, sz, rd, rm) => vfp(1, 3, opc2, opc3 >> 1, rd[0], rd[1], sz, opc3 & 1, rm[0], rm[1]);
const ENC = {
  vadd: (sz) => dp3(3, 0, sz),
  vsub: (sz) => dp3(3, 1, sz),
  vmul: (sz) => dp3(2, 0, sz),
  vnmul: (sz) => dp3(2, 1, sz),
  vdiv: (sz) => dp3(4, 0, sz),
  vmla: (sz) => dp3(0, 0, sz),
  vmls: (sz) => dp3(0, 1, sz),
  vnmla: (sz) => dp3(1, 1, sz),
  vnmls: (sz) => dp3(1, 0, sz),
  vfma: (sz) => dp3(6, 0, sz),
  vfms: (sz) => dp3(6, 1, sz),
  vfnma: (sz) => dp3(5, 1, sz),
  vfnms: (sz) => dp3(5, 0, sz),
  vsqrt: (sz) => dp7(1, 3, sz, (sz ? Dr : S)(0), (sz ? Dr : S)(2)),
  vcmp: (sz) => dp7(4, 1, sz, (sz ? Dr : S)(1), (sz ? Dr : S)(2)),
  vcmpe: (sz) => dp7(4, 3, sz, (sz ? Dr : S)(1), (sz ? Dr : S)(2)),
  vcmpz: (sz) => dp7(5, 1, sz, (sz ? Dr : S)(1), [0, 0]),
  vcmpez: (sz) => dp7(5, 3, sz, (sz ? Dr : S)(1), [0, 0]),
  vrintr: (sz) => dp7(6, 1, sz, (sz ? Dr : S)(0), (sz ? Dr : S)(2)),
  vrintz: (sz) => dp7(6, 3, sz, (sz ? Dr : S)(0), (sz ? Dr : S)(2)),
  vrintx: (sz) => dp7(7, 1, sz, (sz ? Dr : S)(0), (sz ? Dr : S)(2)),
  'vcvt.f32.f64': () => dp7(7, 3, 1, S(0), Dr(1)),
  'vcvt.f64.f32': () => dp7(7, 3, 0, Dr(0), S(2)),
  'vcvt.f.s32': (sz) => dp7(8, 3, sz, (sz ? Dr : S)(0), S(2)),
  'vcvt.f.u32': (sz) => dp7(8, 1, sz, (sz ? Dr : S)(0), S(2)),
  'vcvt.s32.f': (sz) => dp7(13, 3, sz, S(0), (sz ? Dr : S)(2)),
  'vcvt.u32.f': (sz) => dp7(12, 3, sz, S(0), (sz ? Dr : S)(2)),
  'vcvtr.s32.f': (sz) => dp7(13, 1, sz, S(0), (sz ? Dr : S)(2)),
  'vcvtr.u32.f': (sz) => dp7(12, 1, sz, S(0), (sz ? Dr : S)(2)),
  // fixed point in place (s0 / d0): imm = size - fbits in Vm:M
  fixed: (toFix, U, size, fb, sz) =>
    dp7(toFix ? 14 + U : 10 + U, ((size === 32 ? 1 : 0) << 1) | 1, sz, (sz ? Dr : S)(0), S(size - fb)),
  'vcvtb.f32.f16': () => dp7(2, 1, 0, S(0), S(2)),
  'vcvtt.f32.f16': () => dp7(2, 3, 0, S(0), S(2)),
  'vcvtb.f16.f32': () => dp7(3, 1, 0, S(0), S(2)),
  'vcvtt.f16.f32': () => dp7(3, 3, 0, S(0), S(2)),
  'vcvtb.f64.f16': () => dp7(2, 1, 1, Dr(0), S(2)),
  'vcvtb.f16.f64': () => dp7(3, 1, 1, S(0), Dr(1)),
};
// FPv5 (Armv8-M): VMAXNM/VMINNM, VRINT{A,N,P,M} (rm 0..3), VCVT{A,N,P,M}.s32/.u32
ENC.vmaxnm = (sz) => {
  const R = sz ? Dr : S,
    [vd, D] = R(0),
    [vn, N] = R(1),
    [vm, M] = R(2);
  return vfp(1, 0, vn, N, vd, D, sz, 0, vm, M, 0xfe00);
};
ENC.vminnm = (sz) => {
  const R = sz ? Dr : S,
    [vd, D] = R(0),
    [vn, N] = R(1),
    [vm, M] = R(2);
  return vfp(1, 0, vn, N, vd, D, sz, 1, vm, M, 0xfe00);
};
ENC.vrintanpm = (rm, sz) => {
  const R = sz ? Dr : S,
    [vd, D] = R(0),
    [vm, M] = R(2);
  return vfp(1, 3, 8 | rm, 0, vd, D, sz, 1, vm, M, 0xfe00);
};
ENC.vcvtanpm = (rm, sgn, sz) => {
  const [vd, D] = S(0),
    [vm, M] = (sz ? Dr : S)(2);
  return vfp(1, 3, 12 | rm, sgn, vd, D, sz, 1, vm, M, 0xfe00);
};

// ---------------------------------------------------------------- running one instruction
/** A CPU with the instruction at 0x08000000 (FP context already active, so FPSCR stays as set). */
function cpu(hw) {
  const mem = new CL.Thumb.Memory();
  mem.add(0x08000000, 0x100, 'flash', false);
  mem.load(0x08000000, Uint8Array.from(hw.flatMap((h) => [h & 255, h >>> 8])));
  const c = new CL.Thumb.CPU(mem);
  c.fpca = 1;
  return c;
}
/** Runs the instruction once with the given FPSCR and registers (`regs(c)` sets them). */
function exec(c, fpscr, regs) {
  c.pc = 0x08000000;
  c.it = 0;
  c.fpscr = fpscr >>> 0;
  regs(c);
  c.step();
  return c;
}
const d64 = (c, i) => (BigInt(c.s[2 * i + 1] >>> 0) << 32n) | BigInt(c.s[2 * i] >>> 0);
function setD(c, i, x) {
  c.s[2 * i] = Number(BigInt(x) & 0xffffffffn);
  c.s[2 * i + 1] = Number(BigInt(x) >> 32n);
}
/** Single precision: s1 op s2 (s0 = accumulator), result s0 and FPSCR. */
function f32op(name, fpscr, a, b, acc = 0) {
  const c = exec(cpu(ENC[name](0)), fpscr, (c) => {
    c.s[0] = acc;
    c.s[1] = a;
    c.s[2] = b;
  });
  return { r: c.s[0] >>> 0, st: c.fpscr >>> 0 };
}

// ---------------------------------------------------------------- reference model (BigInt, exact)
const FMT = { 16: { N: 16, E: 5, F: 10 }, 32: { N: 32, E: 8, F: 23 }, 64: { N: 64, E: 11, F: 52 } };
const bias = (f) => (1 << (f.E - 1)) - 1;
const minE = (f) => 1 - bias(f);
const bitlen = (x) => (x === 0n ? 0 : x.toString(2).length);
const qbit = (f) => 1n << BigInt(f.F - 1);
const defNaN = (f) => (((1n << BigInt(f.E)) - 1n) << BigInt(f.F)) | qbit(f);
const fpInf = (s, f) => (BigInt(s) << BigInt(f.N - 1)) | (((1n << BigInt(f.E)) - 1n) << BigInt(f.F));
const fpZero = (s, f) => BigInt(s) << BigInt(f.N - 1);
const fpMax = (s, f) =>
  (BigInt(s) << BigInt(f.N - 1)) | (((1n << BigInt(f.E)) - 2n) << BigInt(f.F)) | ((1n << BigInt(f.F)) - 1n);

/** FPUnpack: { t: zero | inf | qnan | snan | num, s, m, e } with value m * 2^e; FZ flushes (IDC) except half. */
function unpack(x, f, st, fl, ahp = false) {
  const s = Number((x >> BigInt(f.N - 1)) & 1n),
    be = Number((x >> BigInt(f.F)) & ((1n << BigInt(f.E)) - 1n)),
    fr = x & ((1n << BigInt(f.F)) - 1n);
  if (be === 0) {
    if (fr === 0n) return { t: 'zero', s };
    if (st & FZ && f.N !== 16) {
      fl.v |= IDC;
      return { t: 'zero', s };
    }
    return { t: 'num', s, m: fr, e: minE(f) - f.F };
  }
  if (be === (1 << f.E) - 1 && !ahp) {
    if (fr === 0n) return { t: 'inf', s };
    return { t: fr & qbit(f) ? 'qnan' : 'snan', s, x };
  }
  return { t: 'num', s, m: fr | (1n << BigInt(f.F)), e: be - bias(f) - f.F };
}
/** FPRound of (-1)^s * num / den (num > 0). */
function fpRound(s, num, den, f, st, fl, ahp = false) {
  let e = bitlen(num) - bitlen(den);
  const below = (k) => (k >= 0 ? num < den << BigInt(k) : num << BigInt(-k) < den);
  if (below(e)) e--;
  const mE = minE(f);
  if (st & FZ && f.N !== 16 && e < mE) {
    fl.v |= UFC;
    return fpZero(s, f);
  }
  let be = Math.max(e - mE + 1, 0);
  const u = Math.max(e, mE) - f.F;
  const Nn = u >= 0 ? num : num << BigInt(-u),
    Dd = u >= 0 ? den << BigInt(u) : den;
  let q = Nn / Dd;
  const r = Nn - q * Dd;
  if (be === 0 && r !== 0n) fl.v |= UFC;
  const rm = (st >>> 22) & 3;
  let up, ovInf;
  if (rm === 0) {
    up = 2n * r > Dd || (2n * r === Dd && (q & 1n) === 1n);
    ovInf = true;
  } else if (rm === 1) {
    up = r !== 0n && s === 0;
    ovInf = s === 0;
  } else if (rm === 2) {
    up = r !== 0n && s === 1;
    ovInf = s === 1;
  } else {
    up = false;
    ovInf = false;
  }
  if (up) {
    q++;
    if (q === 1n << BigInt(f.F)) be = 1;
    if (q === 1n << BigInt(f.F + 1)) {
      be++;
      q >>= 1n;
    }
  }
  if (ahp) {
    if (be >= 32) {
      fl.v |= IOC;
      return (BigInt(s) << 15n) | 0x7fffn;
    }
  } else if (be >= (1 << f.E) - 1) {
    fl.v |= OFC | IXC;
    return ovInf ? fpInf(s, f) : fpMax(s, f);
  }
  if (r !== 0n) fl.v |= IXC;
  return (BigInt(s) << BigInt(f.N - 1)) | (BigInt(be) << BigInt(f.F)) | (q & ((1n << BigInt(f.F)) - 1n));
}
/** Rounds the exact dyadic value m * 2^e (m signed BigInt); exact zero: sign from the rounding mode. */
function roundDy(m, e, f, st, fl) {
  if (m === 0n) return fpZero(((st >>> 22) & 3) === 2 ? 1 : 0, f);
  const s = m < 0n ? 1 : 0,
    a = m < 0n ? -m : m;
  return e >= 0 ? fpRound(s, a << BigInt(e), 1n, f, st, fl) : fpRound(s, a, 1n << BigInt(-e), f, st, fl);
}
/** FPProcessNaNs over unpacked operands (null when none is a NaN). */
function nans(ops, f, st, fl) {
  for (const o of ops)
    if (o.t === 'snan') {
      fl.v |= IOC;
      return st & DN ? defNaN(f) : o.x | qbit(f);
    }
  for (const o of ops) if (o.t === 'qnan') return st & DN ? defNaN(f) : o.x;
  return null;
}
const dy = (o, s = o.s) => (o.t === 'zero' ? [0n, 0] : [s ? -o.m : o.m, o.e]);
function dyAdd([ma, ea], [mb, eb]) {
  const e = Math.min(ea, eb);
  return [(ma << BigInt(ea - e)) + (mb << BigInt(eb - e)), e];
}
const neg = (x, f) => x ^ (1n << BigInt(f.N - 1));

const REF = {
  add(x, y, f, st, fl, sub = false) {
    const a = unpack(x, f, st, fl),
      b = unpack(y, f, st, fl);
    const n = nans([a, b], f, st, fl);
    if (n !== null) return n;
    const sb = sub ? b.s ^ 1 : b.s;
    if (a.t === 'inf' && b.t === 'inf' && a.s !== sb) {
      fl.v |= IOC;
      return defNaN(f);
    }
    if (a.t === 'inf') return fpInf(a.s, f);
    if (b.t === 'inf') return fpInf(sb, f);
    if (a.t === 'zero' && b.t === 'zero' && a.s === sb) return fpZero(a.s, f);
    return roundDy(...dyAdd(dy(a), dy(b, sb)), f, st, fl);
  },
  sub(x, y, f, st, fl) {
    return REF.add(x, y, f, st, fl, true);
  },
  mul(x, y, f, st, fl) {
    const a = unpack(x, f, st, fl),
      b = unpack(y, f, st, fl);
    const n = nans([a, b], f, st, fl);
    if (n !== null) return n;
    const s = a.s ^ b.s;
    if ((a.t === 'inf' && b.t === 'zero') || (a.t === 'zero' && b.t === 'inf')) {
      fl.v |= IOC;
      return defNaN(f);
    }
    if (a.t === 'inf' || b.t === 'inf') return fpInf(s, f);
    if (a.t === 'zero' || b.t === 'zero') return fpZero(s, f);
    return fpRound(
      s,
      ...(a.e + b.e >= 0 ? [(a.m * b.m) << BigInt(a.e + b.e), 1n] : [a.m * b.m, 1n << BigInt(-a.e - b.e)]),
      f,
      st,
      fl,
    );
  },
  div(x, y, f, st, fl) {
    const a = unpack(x, f, st, fl),
      b = unpack(y, f, st, fl);
    const n = nans([a, b], f, st, fl);
    if (n !== null) return n;
    const s = a.s ^ b.s;
    if ((a.t === 'inf' && b.t === 'inf') || (a.t === 'zero' && b.t === 'zero')) {
      fl.v |= IOC;
      return defNaN(f);
    }
    if (a.t === 'inf' || b.t === 'zero') {
      if (a.t !== 'inf') fl.v |= DZC;
      return fpInf(s, f);
    }
    if (a.t === 'zero' || b.t === 'inf') return fpZero(s, f);
    const k = a.e - b.e;
    return fpRound(s, k >= 0 ? a.m << BigInt(k) : a.m, k >= 0 ? b.m : b.m << BigInt(-k), f, st, fl);
  },
  sqrt(x, f, st, fl) {
    const a = unpack(x, f, st, fl);
    const n = nans([a], f, st, fl);
    if (n !== null) return n;
    if (a.t === 'zero') return fpZero(a.s, f);
    if (a.s) {
      fl.v |= IOC;
      return defNaN(f);
    }
    if (a.t === 'inf') return fpInf(0, f);
    let { m, e } = a;
    if (e & 1) {
      m <<= 1n;
      e--;
    }
    const K = 200n,
      N = m << (2n * K);
    let r = 1n << BigInt((bitlen(N) >> 1) + 1);
    for (;;) {
      const y = (r + N / r) >> 1n;
      if (y >= r) break;
      r = y;
    }
    // r = floor(sqrt(N)); with a remainder any value strictly between r and r + 1 rounds the same: r + 1/2
    const exact = r * r === N,
      num = exact ? r : 2n * r + 1n,
      sh = e / 2 - Number(K) - (exact ? 0 : 1);
    return fpRound(0, sh >= 0 ? num << BigInt(sh) : num, sh >= 0 ? 1n : 1n << BigInt(-sh), f, st, fl);
  },
  /** FPMulAdd(addend, op1, op2) with the operands already negated as the instruction says. */
  fma(ad, x, y, f, st, fl) {
    const A = unpack(ad, f, st, fl),
      a = unpack(x, f, st, fl),
      b = unpack(y, f, st, fl);
    const infZ = (a.t === 'inf' && b.t === 'zero') || (a.t === 'zero' && b.t === 'inf');
    let r = nans([A, a, b], f, st, fl);
    if (A.t === 'qnan' && infZ) {
      fl.v |= IOC;
      r = defNaN(f);
    }
    if (r !== null) return r;
    const sP = a.s ^ b.s,
      infP = a.t === 'inf' || b.t === 'inf',
      zeroP = a.t === 'zero' || b.t === 'zero';
    if (infZ || (A.t === 'inf' && infP && A.s !== sP)) {
      fl.v |= IOC;
      return defNaN(f);
    }
    if ((A.t === 'inf' && A.s === 0) || (infP && sP === 0)) return fpInf(0, f);
    if ((A.t === 'inf' && A.s === 1) || (infP && sP === 1)) return fpInf(1, f);
    if (A.t === 'zero' && zeroP && A.s === sP) return fpZero(A.s, f);
    const p = zeroP ? [0n, 0] : [sP ? -(a.m * b.m) : a.m * b.m, a.e + b.e];
    return roundDy(...dyAdd(dy(A), p), f, st, fl);
  },
  /** VMLA family: FPAdd(±d, ±FPMul(n, m)). */
  chain(d, x, y, negP, negD, f, st, fl) {
    let p = REF.mul(x, y, f, st, fl);
    if (negP) p = neg(p, f);
    return REF.add(negD ? neg(d, f) : d, p, f, st, fl);
  },
  /** FPCompare: NZCV. */
  cmp(x, y, quiet, f, st, fl) {
    const a = unpack(x, f, st, fl),
      b = unpack(y, f, st, fl);
    const isNaN = (o) => o.t === 'qnan' || o.t === 'snan';
    if (isNaN(a) || isNaN(b)) {
      if (a.t === 'snan' || b.t === 'snan' || quiet) fl.v |= IOC;
      return 3;
    }
    const big = (o) => (o.t === 'inf' ? (o.s ? -1 : 1) : 0);
    let c;
    if (big(a) || big(b)) c = Math.sign(big(a) - big(b));
    else {
      const [m] = dyAdd(dy(a), dy(b, b.s ^ 1)); // a - b
      c = m === 0n ? 0 : m > 0n ? 1 : -1;
    }
    return c === 0 ? 6 : c < 0 ? 8 : 2;
  },
  /** FPToFixed: rm 0 RN, 1 RP, 2 RM, 3 RZ, 4 ties away; returns the integer (BigInt). */
  toFixed(x, f, fb, size, uns, rm, st, fl) {
    const a = unpack(x, f, st, fl);
    if (a.t === 'qnan' || a.t === 'snan') {
      fl.v |= IOC;
      return 0n;
    }
    const lo = uns ? 0n : -(1n << BigInt(size - 1)),
      hi = uns ? (1n << BigInt(size)) - 1n : (1n << BigInt(size - 1)) - 1n;
    if (a.t === 'inf') {
      fl.v |= IOC;
      return a.s ? lo : hi;
    }
    if (a.t === 'zero') return 0n;
    const e = a.e + fb,
      m = a.s ? -a.m : a.m;
    let i, num, den;
    if (e >= 0) {
      i = m << BigInt(e);
      num = 0n;
      den = 1n;
    } else {
      den = 1n << BigInt(-e);
      i = m >= 0n ? m / den : -((-m + den - 1n) / den); // RoundDown
      num = m - i * den; // 0 <= num < den
    }
    let up = false;
    if (num !== 0n)
      up = [
        2n * num > den || (2n * num === den && (i & 1n) === 1n),
        true,
        false,
        i < 0n,
        2n * num > den || (2n * num === den && i >= 0n),
      ][rm];
    if (up) i++;
    if (i < lo || i > hi) {
      fl.v |= IOC;
      return i < lo ? lo : hi;
    }
    if (num !== 0n) fl.v |= IXC;
    return i;
  },
};

// ---------------------------------------------------------------- random operands
function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x;
  };
}
/** Random encodings of format f biased to the interesting cases (subnormals, near overflow, NaNs, ties). */
function operand(R, f, near) {
  const N = BigInt(f.N),
    F = BigInt(f.F),
    top = (1n << BigInt(f.E)) - 1n;
  const rnd64 = () => (BigInt(R()) << 32n) | BigInt(R());
  const frac = () => rnd64() & ((1n << F) - 1n);
  const sign = () => BigInt(R() & 1) << (N - 1n);
  const k = R() % 20;
  if (near !== undefined && k < 6) {
    // a neighbour of the other operand (cancellation, ties), sometimes negated
    const d = BigInt((R() % 5) - 2);
    let x = near + d;
    if (k < 3) x ^= 1n << (N - 1n);
    return x & ((1n << N) - 1n);
  }
  if (k < 1) return sign();
  if (k < 4) return sign() | frac(); // subnormal
  if (k < 5) return sign() | (1n << F) | (frac() * BigInt(R() & 1)); // smallest normals
  if (k < 7) return sign() | ((top - 1n - BigInt(R() % 3)) << F) | frac(); // near overflow
  if (k < 8) return sign() | (top << F); // infinity
  if (k < 9) return sign() | (top << F) | (1n << (F - 1n)) | (frac() >> 1n); // quiet NaN
  if (k < 10) return sign() | (top << F) | ((frac() >> 1n) | 1n); // signalling NaN
  if (k < 13) return sign() | (BigInt(bias(f) + (R() % 9) - 4) << F) | (frac() & ~((1n << (F - 3n)) - 1n)); // short
  return sign() | ((1n + (rnd64() % (top - 1n))) << F) | frac();
}
// FPSCR values of the random tests (the last one has every cumulative flag already set)
const MODES = [0, RP, RM, RZ, FZ, FZ | RP, FZ | RZ, DN, DN | FZ | RM, 0x9f];

// ---------------------------------------------------------------- directed tests

test('rounding modes: VADD, VMUL, VDIV, VSQRT, VFMA round as FPSCR.RMode says', () => {
  const one = 0x3f800000,
    ulpHalf = 0x33800000; // 2^-24: 1 + 2^-24 is halfway between 1 and the next float
  assert.equal(hex(f32op('vadd', 0, one, ulpHalf).r), '0x3f800000'); // ties to even
  assert.equal(hex(f32op('vadd', RP, one, ulpHalf).r), '0x3f800001');
  assert.equal(hex(f32op('vadd', RM, one, 0xb3800000).r), '0x3f7fffff');
  assert.equal(hex(f32op('vadd', RZ, one, 0xb3800000).r), '0x3f7fffff');
  // 1/3
  const third = (m) => hex(f32op('vdiv', m, one, 0x40400000).r);
  assert.deepEqual(
    [third(0), third(RP), third(RM), third(RZ)],
    ['0x3eaaaaab', '0x3eaaaaab', '0x3eaaaaaa', '0x3eaaaaaa'],
  );
  // sqrt(2)
  const sq = (m) => hex(f32op('vsqrt', m, 0, 0x40000000).r);
  assert.deepEqual([sq(0), sq(RP), sq(RM), sq(RZ)], ['0x3fb504f3', '0x3fb504f4', '0x3fb504f3', '0x3fb504f3']);
  // overflow: an infinity or the largest normal, as the mode says (OFC and IXC either way)
  const big = (m, a) => f32op('vmul', m, a, 0x40000000);
  assert.deepEqual(
    [big(0, 0x7f7fffff), big(RP, 0x7f7fffff), big(RM, 0x7f7fffff), big(RZ, 0xff7fffff), big(RP, 0xff7fffff)].map(
      (x) => [hex(x.r), flagNames(x.st)],
    ),
    [
      ['0x7f800000', 'OFC IXC'],
      ['0x7f800000', 'OFC IXC'],
      ['0x7f7fffff', 'OFC IXC'],
      ['0xff7fffff', 'OFC IXC'],
      ['0xff7fffff', 'OFC IXC'],
    ],
  );
  // exact cancellation: +0, but -0 when rounding towards minus infinity
  assert.equal(hex(f32op('vsub', 0, one, one).r), '0x00000000');
  assert.equal(hex(f32op('vsub', RM, one, one).r), '0x80000000');
  assert.equal(hex(f32op('vfma', RM, one, 0xbf800000, one).r), '0x80000000');
});

test('flush-to-zero: subnormal operands become zeros (IDC), tiny results become zeros (UFC, no IXC)', () => {
  const sub = 0x00000001,
    minN = 0x00800000;
  let x = f32op('vadd', FZ, sub, sub);
  assert.deepEqual([hex(x.r), flagNames(x.st & 0xff)], ['0x00000000', 'IDC']);
  x = f32op('vadd', 0, sub, sub);
  assert.deepEqual([hex(x.r), flagNames(x.st & 0xff)], ['0x00000002', '-']); // exact subnormal: no UFC
  x = f32op('vmul', FZ, minN, 0x3f000000); // 2^-127: tiny before rounding
  assert.deepEqual([hex(x.r), flagNames(x.st & 0xff)], ['0x00000000', 'UFC']);
  x = f32op('vmul', 0, minN, 0x3f000000); // exact subnormal result, FZ = 0
  assert.deepEqual([hex(x.r), flagNames(x.st & 0xff)], ['0x00400000', '-']);
  x = f32op('vmul', 0, 0x00800001, 0x3f000000); // inexact subnormal: UFC and IXC
  assert.deepEqual([hex(x.r), flagNames(x.st & 0xff)], ['0x00400000', 'UFC IXC']);
  // tininess is detected before rounding: just below 2^-126 rounds up to it and still signals UFC
  x = f32op('vmul', 0, 0x007fffff, 0x3f800001);
  assert.deepEqual([hex(x.r), flagNames(x.st & 0xff)], ['0x00800000', 'UFC IXC']);
  // VCMP flushes too: a subnormal equals zero
  const c = exec(cpu(ENC.vcmpz(0)), FZ, (c) => (c.s[1] = 0x80000005));
  assert.equal(hex(c.fpscr), '0x61000080');
  // sqrt of a negative subnormal: flushed to -0 first, so -0 and no IOC
  x = f32op('vsqrt', FZ, 0, 0x80000001);
  assert.deepEqual([hex(x.r), flagNames(x.st & 0xff)], ['0x80000000', 'IDC']);
});

test('default NaN: DN = 1 replaces every NaN result by 0x7fc00000 (VNMUL negates it)', () => {
  const q = 0x7fc12345,
    s = 0x7f812345;
  assert.equal(hex(f32op('vadd', 0, 0x3f800000, q).r), '0x7fc12345');
  assert.equal(hex(f32op('vadd', DN, 0x3f800000, q).r), '0x7fc00000');
  let x = f32op('vmul', DN, s, 0x3f800000);
  assert.deepEqual([hex(x.r), flagNames(x.st)], ['0x7fc00000', 'IOC']);
  x = f32op('vnmul', DN, s, 0x3f800000);
  assert.equal(hex(x.r), '0xffc00000');
  // conversions: to half the default NaN is 0x7e00, to single 0x7fc00000
  let c = exec(cpu(ENC['vcvtb.f16.f32']()), DN, (c) => {
    c.s[0] = 0xdeadbeef;
    c.s[2] = 0xffc12345;
  });
  assert.equal(hex(c.s[0]), '0xdead7e00');
  c = exec(cpu(ENC['vcvtb.f32.f16']()), DN, (c) => (c.s[2] = 0xfe01));
  assert.equal(hex(c.s[0]), '0x7fc00000');
});

test('every cumulative flag: IOC, DZC, OFC, UFC, IXC, IDC (and they stay set)', () => {
  const cases = [
    ['vsqrt', 0, 0, 0xbf800000, 'IOC', '0x7fc00000'], // sqrt(-1)
    ['vmul', 0, 0x7f800000, 0, 'IOC', '0x7fc00000'], // inf * 0
    ['vadd', 0, 0x7f800000, 0xff800000, 'IOC', '0x7fc00000'], // inf - inf
    ['vdiv', 0, 0, 0, 'IOC', '0x7fc00000'], // 0 / 0
    ['vdiv', 0, 0x3f800000, 0x80000000, 'DZC', '0xff800000'], // 1 / -0
    ['vdiv', 0, 0x7f800000, 0, '-', '0x7f800000'], // inf / 0: exact, no DZC
    ['vmul', 0, 0x7f000000, 0x7f000000, 'OFC IXC', '0x7f800000'],
    ['vmul', 0, 0x00800000, 0x00800000, 'UFC IXC', '0x00000000'],
    ['vadd', 0, 0x3f800000, 0x33000000, 'IXC', '0x3f800000'],
    ['vadd', FZ, 0x3f800000, 0x00000001, 'IDC', '0x3f800000'],
  ];
  for (const [op, st, a, b, fl, r] of cases) {
    const x = f32op(op, st, a, b);
    assert.deepEqual([hex(x.r), flagNames(x.st & 0x9f)], [r, fl], `${op} ${hex(a)}, ${hex(b)}`);
  }
  // cumulative: an exact operation keeps flags already set
  const x = f32op('vadd', 0x9f, 0x3f800000, 0x3f800000);
  assert.deepEqual([hex(x.r), hex(x.st)], ['0x40000000', '0x0000009f']);
});

test('NaN propagation order: signalling NaNs first (quietened, IOC), then the first quiet NaN', () => {
  const qa = 0x7fc00001,
    qb = 0xffc00002,
    sa = 0x7f800003,
    sb = 0xff800004;
  const r = (op, a, b, acc) => {
    const x = f32op(op, 0, a, b, acc);
    return [hex(x.r), flagNames(x.st)];
  };
  assert.deepEqual(r('vadd', qa, qb), ['0x7fc00001', '-']);
  assert.deepEqual(r('vadd', qa, sb), ['0xffc00004', 'IOC']);
  assert.deepEqual(r('vsub', 0x3f800000, qb), ['0xffc00002', '-']); // VSUB does not negate a NaN
  assert.deepEqual(r('vmul', sa, sb), ['0x7fc00003', 'IOC']);
  // VFMA: addend first, then op1, op2 (FPProcessNaNs3)
  assert.deepEqual(r('vfma', qa, qb, 0x7fc00009), ['0x7fc00009', '-']);
  assert.deepEqual(r('vfma', qa, sb, 0x7fc00009), ['0xffc00004', 'IOC']);
  // a quiet NaN addend with inf * 0 gives the default NaN and IOC
  assert.deepEqual(r('vfma', 0x7f800000, 0, 0x7fc00009), ['0x7fc00000', 'IOC']);
  // VFMS negates op1 (FPNeg also flips a NaN), VFNMA the addend too
  assert.deepEqual(r('vfms', qa, 0x3f800000, 0), ['0xffc00001', '-']);
  assert.deepEqual(r('vfnma', 0x3f800000, 0x3f800000, qa), ['0xffc00001', '-']);
  // VMLS: product NaN negated, then the accumulator first
  assert.deepEqual(r('vmls', qa, 0x3f800000, 0x3f800000), ['0xffc00001', '-']);
  assert.deepEqual(r('vmla', qa, 0x3f800000, 0x7fc00009), ['0x7fc00009', '-']);
});

test('VCMP signals IOC only for signalling NaNs, VCMPE for any NaN; NZCV = 0011 when unordered', () => {
  const cmp = (name, a, b) => {
    const c = exec(cpu(ENC[name](0)), 0, (c) => {
      c.s[1] = a;
      c.s[2] = b;
    });
    return hex(c.fpscr);
  };
  assert.equal(cmp('vcmp', 0x7fc00000, 0x3f800000), '0x30000000');
  assert.equal(cmp('vcmpe', 0x7fc00000, 0x3f800000), '0x30000001');
  assert.equal(cmp('vcmp', 0x3f800000, 0x7f800001), '0x30000001');
  assert.equal(cmp('vcmpe', 0x3f800000, 0x40000000), '0x80000000');
  assert.equal(cmp('vcmpe', 0x80000000, 0x00000000), '0x60000000');
  const z = exec(cpu(ENC.vcmpez(0)), 0, (c) => (c.s[1] = 0xffc00000));
  assert.equal(hex(z.fpscr), '0x30000001');
});

test('VCVT to integer and fixed point: rounding, saturation (IOC), inexact (IXC), NaN -> 0 (IOC)', () => {
  const cv = (name, st, a, sz = 0) => {
    const c = exec(cpu(ENC[name](sz)), st, (c) => {
      if (sz) setD(c, 2, a);
      else c.s[2] = a;
    });
    return [hex(c.s[0]), flagNames(c.fpscr & 0x9f)];
  };
  assert.deepEqual(cv('vcvt.s32.f', 0, 0xc0300000), ['0xfffffffe', 'IXC']); // -2.75 -> -2 (towards zero)
  assert.deepEqual(cv('vcvtr.s32.f', 0, 0xc0300000), ['0xfffffffd', 'IXC']); // to nearest
  assert.deepEqual(cv('vcvtr.s32.f', RP, 0xc0300000), ['0xfffffffe', 'IXC']);
  assert.deepEqual(cv('vcvtr.s32.f', RM, 0x40200000), ['0x00000002', 'IXC']);
  assert.deepEqual(cv('vcvtr.s32.f', 0, 0x40200000), ['0x00000002', 'IXC']); // 2.5 ties to even
  assert.deepEqual(cv('vcvt.s32.f', 0, 0x4f000000), ['0x7fffffff', 'IOC']); // 2^31 saturates
  assert.deepEqual(cv('vcvt.u32.f', 0, 0xbf800000), ['0x00000000', 'IOC']); // -1 to unsigned
  assert.deepEqual(cv('vcvt.u32.f', 0, 0xbf000000), ['0x00000000', 'IXC']); // -0.5 truncates to 0
  assert.deepEqual(cv('vcvt.s32.f', 0, 0x7fc00000), ['0x00000000', 'IOC']);
  assert.deepEqual(cv('vcvt.s32.f', 0, 0x3ff8000000000000n, 1), ['0x00000001', 'IXC']); // 1.5 (double)
  assert.deepEqual(cv('vcvt.s32.f', FZ, 0x00000001), ['0x00000000', 'IDC']);
  // int -> float rounds with FPSCR.RMode
  assert.deepEqual(cv('vcvt.f.u32', 0, 0xffffffff), ['0x4f800000', 'IXC']);
  assert.deepEqual(cv('vcvt.f.u32', RZ, 0xffffffff), ['0x4f7fffff', 'IXC']);
  assert.deepEqual(cv('vcvt.f.s32', RM, 0x7fffffff), ['0x4effffff', 'IXC']);
  // fixed point: to fixed towards zero and saturated to the size, from fixed always to nearest
  const fx = (toFix, U, size, fb, st, a) => {
    const c = exec(cpu(ENC.fixed(toFix, U, size, fb, 0)), st, (c) => (c.s[0] = a));
    return [hex(c.s[0]), flagNames(c.fpscr & 0x9f)];
  };
  assert.deepEqual(fx(1, 0, 16, 8, 0, 0x43000000), ['0x00007fff', 'IOC']); // 128 * 256 saturates s16
  assert.deepEqual(fx(1, 0, 16, 8, 0, 0xbf000000), ['0xffffff80', '-']); // -0.5 * 256 = -128 (sign-extended)
  assert.deepEqual(fx(1, 1, 32, 1, 0, 0x3fc00000), ['0x00000003', '-']);
  assert.deepEqual(fx(1, 1, 32, 1, 0, 0x3fa00000), ['0x00000002', 'IXC']); // 2.5 towards zero
  // from fixed point always to nearest, FPSCR.RMode ignored: Armv7-M A7.7.226 (round_nearest = !to_fixed) and the
  // board (phase I test 2563, vcvt.f32.u32 s0, s0, #1 with RMode = RM, 2026-12-11); QEMU differs here
  assert.deepEqual(fx(0, 1, 32, 1, RM, 0x7fffffff), ['0x4e800000', 'IXC']);
});

test('VCVTB/VCVTT half precision: rounding, overflow, AHP (IOC), subnormals (UFC), FZ ignored for half', () => {
  const h = (st, a, name = 'vcvtb.f16.f32') => {
    const c = exec(cpu(ENC[name]()), st, (c) => {
      c.s[0] = 0xdeadbeef;
      c.s[2] = a;
    });
    return [hex(c.s[0]), flagNames(c.fpscr & 0x9f)];
  };
  assert.deepEqual(h(0, 0x3eaaaaab), ['0xdead3555', 'IXC']);
  assert.deepEqual(h(RP, 0x3eaaaaab), ['0xdead3556', 'IXC']);
  assert.deepEqual(h(0, 0x477ff000), ['0xdead7c00', 'OFC IXC']); // 65520 rounds up to infinity
  assert.deepEqual(h(RZ, 0x477ff000), ['0xdead7bff', 'IXC']); // just a large normal
  assert.deepEqual(h(0, 0x33000001), ['0xdead0001', 'UFC IXC']); // just above 2^-25
  assert.deepEqual(h(FZ, 0x38800000), ['0xdead0400', '-']); // 2^-14 is normal in half
  assert.deepEqual(h(FZ, 0x387fc000), ['0xdead03ff', '-']); // FZ does not flush half results
  assert.deepEqual(h(AHP, 0x48000000), ['0xdead7fff', 'IOC']); // 131072 overflows the AHP format
  assert.deepEqual(h(AHP, 0x7f800000), ['0xdead7fff', 'IOC']);
  assert.deepEqual(h(AHP, 0xffc00000), ['0xdead8000', 'IOC']);
  assert.deepEqual(h(AHP, 0x477ff000), ['0xdead7c00', 'IXC']); // 65520 -> 65536: exponent 31 is a number
  assert.deepEqual(h(0, 0x7f812345, 'vcvtt.f16.f32'), ['0x7e09beef', 'IOC']);
  const f = (st, a, name = 'vcvtb.f32.f16') => {
    const c = exec(cpu(ENC[name]()), st, (c) => (c.s[2] = a));
    return [hex(c.s[0]), flagNames(c.fpscr & 0x9f)];
  };
  assert.deepEqual(f(0, 0x7d00), ['0x7fe00000', 'IOC']); // signalling NaN quietened, payload kept
  assert.deepEqual(f(0, 0x7c017e01, 'vcvtt.f32.f16'), ['0x7fc02000', 'IOC']);
  assert.deepEqual(f(FZ, 0x0001), ['0x33800000', '-']); // half subnormal: never flushed
  assert.deepEqual(f(AHP, 0x7c00), ['0x47800000', '-']);
  // double <-> half
  let c = exec(cpu(ENC['vcvtb.f16.f64']()), 0, (c) => {
    c.s[0] = 0;
    setD(c, 1, 0x3fd5555555555555n);
  });
  assert.deepEqual([hex(c.s[0]), flagNames(c.fpscr)], ['0x00003555', 'IXC']);
  c = exec(cpu(ENC['vcvtb.f64.f16']()), 0, (c) => (c.s[2] = 0x3555));
  assert.equal(d64(c, 0).toString(16), '3fd5540000000000');
});

test('double precision: VCVT f64 -> f32 rounds and flushes, VRINTX signals IXC, VRINTR/Z/N do not', () => {
  let c = exec(cpu(ENC['vcvt.f32.f64']()), RZ, (c) => setD(c, 1, 0x3fd5555555555555n));
  assert.deepEqual([hex(c.s[0]), flagNames(c.fpscr & 0x9f)], ['0x3eaaaaaa', 'IXC']);
  c = exec(cpu(ENC['vcvt.f32.f64']()), FZ, (c) => setD(c, 1, 0x3690000000000000n)); // 2^-150
  assert.deepEqual([hex(c.s[0]), flagNames(c.fpscr & 0x9f)], ['0x00000000', 'UFC']);
  c = exec(cpu(ENC['vcvt.f32.f64']()), 0, (c) => setD(c, 1, 0x47f0000000000000n)); // 2^128
  assert.deepEqual([hex(c.s[0]), flagNames(c.fpscr & 0x9f)], ['0x7f800000', 'OFC IXC']);
  c = exec(cpu(ENC['vcvt.f64.f32']()), 0, (c) => (c.s[2] = 0x7f800001));
  assert.deepEqual([d64(c, 0).toString(16), flagNames(c.fpscr & 0x9f)], ['7ff8000020000000', 'IOC']);
  const ri = (name, st, a) => {
    const c = exec(cpu(ENC[name](0)), st, (c) => (c.s[2] = a));
    return [hex(c.s[0]), flagNames(c.fpscr & 0x9f)];
  };
  assert.deepEqual(ri('vrintx', 0, 0x40200000), ['0x40000000', 'IXC']); // 2.5 -> 2
  assert.deepEqual(ri('vrintr', 0, 0x40200000), ['0x40000000', '-']);
  assert.deepEqual(ri('vrintx', RP, 0xbe99999a), ['0x80000000', 'IXC']); // -0.3 -> -0
  assert.deepEqual(ri('vrintz', 0, 0x7f800001), ['0x7fc00001', 'IOC']);
  const anpm = (rm, a) => {
    const c = exec(cpu(ENC.vrintanpm(rm, 0)), 0, (c) => (c.s[2] = a));
    return hex(c.s[0]);
  };
  assert.deepEqual(
    [0, 1, 2, 3].map((rm) => anpm(rm, 0xc0200000)),
    ['0xc0400000', '0xc0000000', '0xc0000000', '0xc0400000'],
  );
  const cva = (rm, sgn, a) => {
    const c = exec(cpu(ENC.vcvtanpm(rm, sgn, 0)), 0, (c) => (c.s[2] = a));
    return [hex(c.s[0]), flagNames(c.fpscr & 0x9f)];
  };
  assert.deepEqual(cva(0, 1, 0xc0200000), ['0xfffffffd', 'IXC']); // -2.5 ties away -> -3
  assert.deepEqual(cva(1, 1, 0xc0200000), ['0xfffffffe', 'IXC']); // even -> -2
  assert.deepEqual(cva(0, 0, 0xc0200000), ['0x00000000', 'IOC']); // -3 to unsigned
  // VMAXNM: a quiet NaN loses, a signalling NaN wins (IOC); FZ flushes the operands
  const mm = (st, a, b, min = false) => {
    const c = exec(cpu(ENC[min ? 'vminnm' : 'vmaxnm'](0)), st, (c) => {
      c.s[1] = a;
      c.s[2] = b;
    });
    return [hex(c.s[0]), flagNames(c.fpscr & 0x9f)];
  };
  assert.deepEqual(mm(0, 0x7fc00000, 0xbf800000), ['0xbf800000', '-']);
  assert.deepEqual(mm(0, 0x7f800001, 0xbf800000), ['0x7fc00001', 'IOC']);
  assert.deepEqual(mm(FZ, 0x00000001, 0x80000000, true), ['0x80000000', 'IDC']);
});

test('scalar half precision (Armv8.1-M, M55): RMode, flags, FZ16 flushes without IDC, DN', () => {
  // VADD.F16 / VMUL.F16 s0, s1, s2: the VFP encoding with bits 11:8 = 1001
  const h3 = (opc1, op) => {
    const [hw1, hw2] = dp3(opc1, op, 0);
    return [hw1, (hw2 & ~0xf00) | 0x900];
  };
  const FZ16 = 0x00080000;
  const run = (enc, st, a, b) => {
    const c = exec(cpu(enc), st, (c) => {
      c.s[1] = a;
      c.s[2] = b;
    });
    return [hex(c.s[0]), flagNames(c.fpscr & 0x9f)];
  };
  const vadd = h3(3, 0),
    vmul = h3(2, 0);
  assert.deepEqual(run(vadd, 0, 0x3c00, 0x0e00), ['0x00003c00', 'IXC']); // 1 + 2^-12: to nearest
  assert.deepEqual(run(vadd, RP, 0x3c00, 0x0e00), ['0x00003c01', 'IXC']);
  assert.deepEqual(run(vmul, 0, 0x7bff, 0x4000), ['0x00007c00', 'OFC IXC']);
  assert.deepEqual(run(vmul, RZ, 0x7bff, 0x4000), ['0x00007bff', 'OFC IXC']);
  assert.deepEqual(run(vadd, 0, 0x0001, 0x0001), ['0x00000002', '-']);
  assert.deepEqual(run(vadd, FZ16, 0x0001, 0x0001), ['0x00000000', '-']); // flushed, no IDC for half
  assert.deepEqual(run(vadd, FZ, 0x0001, 0x0001), ['0x00000002', '-']); // FZ is for single/double only
  assert.deepEqual(run(vmul, FZ16, 0x0400, 0x3800), ['0x00000000', 'UFC']); // 2^-15 flushed
  assert.deepEqual(run(vadd, DN, 0x7e01, 0x3c00), ['0x00007e00', '-']);
  assert.deepEqual(run(vadd, 0, 0x7d01, 0x3c00), ['0x00007f01', 'IOC']);
});

// ---------------------------------------------------------------- random comparison with the reference

const OPS2 = ['vadd', 'vsub', 'vmul', 'vdiv'];
const OPS3 = [
  ['vfma', 0, 0],
  ['vfms', 1, 0],
  ['vfnma', 1, 1],
  ['vfnms', 0, 1],
  ['vmla', 0, 0],
  ['vmls', 1, 0],
  ['vnmla', 1, 1],
  ['vnmls', 0, 1],
];

function randomCheck(sz, count, seed) {
  const f = FMT[sz ? 64 : 32],
    R = rng(seed),
    bad = [];
  const cpus = {};
  const get = (name) => (cpus[name] ||= cpu(ENC[name](sz)));
  const rd = (c, i) => (sz ? d64(c, i) : BigInt(c.s[i] >>> 0));
  const wr = (c, i, x) => {
    if (sz) setD(c, i, x);
    else c.s[i] = Number(x);
  };
  for (let k = 0; k < count; k++) {
    const st = MODES[R() % MODES.length],
      a = operand(R, f),
      b = operand(R, f, a),
      d = operand(R, f, b);
    const fl = { v: 0 },
      kind = R() % 4;
    let name, exp;
    if (kind === 0) {
      name = OPS2[R() % 4];
      exp = REF[name.slice(1)](a, b, f, st, fl);
    } else if (kind === 1) {
      const [n, negN, negD] = OPS3[R() % OPS3.length];
      name = n;
      exp = n.startsWith('vf')
        ? REF.fma(negD ? neg(d, f) : d, negN ? neg(a, f) : a, b, f, st, fl)
        : REF.chain(d, a, b, negN, negD, f, st, fl);
    } else if (kind === 2) {
      name = 'vsqrt';
      exp = REF.sqrt(b, f, st, fl);
    } else {
      name = R() & 1 ? 'vcmpe' : 'vcmp';
      exp = BigInt(REF.cmp(a, b, name === 'vcmpe', f, st, fl));
    }
    const c = exec(get(name), st, (c) => {
      wr(c, 0, d);
      wr(c, 1, a);
      wr(c, 2, b);
    });
    const got = name.startsWith('vcmp') ? BigInt(c.fpscr >>> 28) : rd(c, 0);
    const want = exp;
    const flWant = (st | fl.v) & 0x9f,
      flGot = c.fpscr & 0x9f;
    if (got !== want || flGot !== flWant)
      bad.push(
        `${name}${sz ? '.f64' : '.f32'} fpscr=${hex(st)} d=${d.toString(16)} n=${a.toString(16)} m=${b.toString(16)}: ` +
          `got ${got.toString(16)} ${flagNames(flGot)}, want ${want.toString(16)} ${flagNames(flWant)}`,
      );
  }
  return bad;
}

test('random single precision operations agree with an exact model of the Arm pseudocode', () => {
  const bad = randomCheck(0, 20000, 0x5eed1);
  assert.deepEqual(bad.slice(0, 10), []);
});

test('random double precision operations agree with an exact model of the Arm pseudocode', () => {
  const bad = randomCheck(1, 8000, 0x5eed2);
  assert.deepEqual(bad.slice(0, 10), []);
});

test('random conversions: float <-> int, fixed, half and double agree with the model', () => {
  const R = rng(0x5eed3),
    bad = [];
  const f32 = FMT[32],
    f64 = FMT[64],
    f16 = FMT[16];
  for (let k = 0; k < 6000; k++) {
    const st = MODES[R() % MODES.length],
      sz = R() & 1,
      f = sz ? f64 : f32,
      a = operand(R, f),
      fl = { v: 0 };
    const kind = R() % 4;
    let c, got, want;
    if (kind === 0) {
      // float -> s32/u32, towards zero or FPSCR.RMode
      const uns = R() & 1,
        rz = R() & 1,
        name = (rz ? 'vcvt' : 'vcvtr') + (uns ? '.u32.f' : '.s32.f');
      want = REF.toFixed(a, f, 0, 32, uns, rz ? 3 : (st >>> 22) & 3, st, fl) & 0xffffffffn;
      c = exec(cpu(ENC[name](sz)), st, (c) => (sz ? setD(c, 2, a) : (c.s[2] = Number(a))));
      got = BigInt(c.s[0] >>> 0);
    } else if (kind === 1) {
      // to fixed (towards zero, saturated to 16 or 32 bits, extended)
      const U = R() & 1,
        size = R() & 1 ? 32 : 16,
        fb = 1 + (R() % size);
      const v = REF.toFixed(a, f, fb, size, U, 3, st, fl);
      want = sz ? v & 0xffffffffffffffffn : v & 0xffffffffn;
      c = exec(cpu(ENC.fixed(1, U, size, fb, sz)), st, (c) => (sz ? setD(c, 0, a) : (c.s[0] = Number(a))));
      got = sz ? d64(c, 0) : BigInt(c.s[0] >>> 0);
    } else if (kind === 2) {
      // integer -> float with FPSCR.RMode
      const i = BigInt(R()),
        sgn = R() & 1,
        v = sgn ? BigInt.asIntN(32, i) : i;
      want = v === 0n ? 0n : fpRound(v < 0n ? 1 : 0, v < 0n ? -v : v, 1n, f, st, fl);
      c = exec(cpu(ENC[sgn ? 'vcvt.f.s32' : 'vcvt.f.u32'](sz)), st, (c) => (c.s[2] = Number(i)));
      got = sz ? d64(c, 0) : BigInt(c.s[0] >>> 0);
    } else {
      // single/double -> half (FPConvert, AHP chosen at random)
      const ahp = R() & 1 ? AHP : 0,
        s2 = st | ahp;
      const o = unpack(a, f, s2, fl);
      if (o.t === 'qnan' || o.t === 'snan') {
        if (ahp) fl.v |= IOC;
        if (o.t === 'snan') fl.v |= IOC;
        const frac = (a >> BigInt(f.F - 10)) & 0x1ffn;
        want = ahp ? BigInt(o.s) << 15n : s2 & DN ? 0x7e00n : (BigInt(o.s) << 15n) | 0x7e00n | frac;
      } else if (o.t === 'inf') {
        if (ahp) fl.v |= IOC;
        want = ahp ? (BigInt(o.s) << 15n) | 0x7fffn : fpInf(o.s, f16);
      } else if (o.t === 'zero') want = fpZero(o.s, f16);
      else {
        const e = o.e;
        want =
          e >= 0
            ? fpRound(o.s, o.m << BigInt(e), 1n, f16, s2, fl, !!ahp)
            : fpRound(o.s, o.m, 1n << BigInt(-e), f16, s2, fl, !!ahp);
      }
      c = exec(cpu(sz ? ENC['vcvtb.f16.f64']() : ENC['vcvtb.f16.f32']()), s2, (c) => {
        c.s[0] = 0;
        if (sz) setD(c, 1, a);
        else c.s[2] = Number(a);
      });
      got = BigInt(c.s[0] & 0xffff);
    }
    const flWant = (st | fl.v) & 0x9f,
      flGot = c.fpscr & 0x9f;
    if (got !== want || flGot !== flWant)
      bad.push(
        `kind ${kind} sz ${sz} fpscr=${hex(c.fpscr & ~0x9f)} a=${a.toString(16)}: got ${got.toString(16)} ` +
          `${flagNames(flGot)}, want ${want.toString(16)} ${flagNames(flWant)}`,
      );
  }
  assert.deepEqual(bad.slice(0, 10), []);
});
