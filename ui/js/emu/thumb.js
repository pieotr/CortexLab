/* CortexLab — emulator Thumb-2 (ARMv7E-M + DSP + FPv4-SP / FPv5-DP)
 * Dekoder, wykonanie i deasembler w jednym miejscu.
 * Każda zdekodowana instrukcja niesie metadane dla modelu czasowego:
 *   cls  – klasa czasowa, ri/wi – rejestry całkowite czytane/pisane,
 *   rs/ws – rejestry S czytane/pisane, ar – rejestry adresowe, acc – akumulator MAC.
 */
(function (CL) {
  'use strict';

  const REG = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9', 'r10', 'r11', 'r12', 'sp', 'lr', 'pc'];
  const CC = ['eq', 'ne', 'cs', 'cc', 'mi', 'pl', 'vs', 'vc', 'hi', 'ls', 'ge', 'lt', 'gt', 'le', '', ''];
  const SHN = ['lsl', 'lsr', 'asr', 'ror', 'rrx'];
  const E = Object.freeze([]);
  const MAGIC_RET = 0xfffffffe;
  // instructions an exception abandons (UDIV/SDIV) or interrupts (LDM/STM, PUSH/POP) when it arrives during them
  const ABANDON = { div: 1, loadm: 1, storem: 1 };

  function hx(v) {
    return '0x' + (v >>> 0).toString(16);
  }
  function imms(v) {
    v = v >>> 0;
    return v < 1000 ? '#' + v : '#' + hx(v);
  }
  // signed immediate offset; -0 (U = 0, imm = 0) keeps its sign like objdump
  function simms(v) {
    return v < 0 || Object.is(v, -0) ? '#-' + -v : '#' + v;
  }
  function sx(v, bits) {
    const s = 32 - bits;
    return (v << s) >> s;
  }
  function ror(v, r) {
    r &= 31;
    return r ? ((v >>> r) | (v << (32 - r))) >>> 0 : v >>> 0;
  }

  // ---------------------------------------------------------------- shifter
  let SC = 0;
  function shiftC(v, t, n, cin) {
    v >>>= 0;
    if (t === 4) {
      SC = v & 1;
      return ((cin << 31) | (v >>> 1)) >>> 0;
    }
    if (n === 0) {
      SC = cin;
      return v;
    }
    switch (t) {
      case 0:
        if (n < 32) {
          SC = (v >>> (32 - n)) & 1;
          return (v << n) >>> 0;
        }
        SC = n === 32 ? v & 1 : 0;
        return 0;
      case 1:
        if (n < 32) {
          SC = (v >>> (n - 1)) & 1;
          return v >>> n;
        }
        SC = n === 32 ? v >>> 31 : 0;
        return 0;
      case 2:
        if (n < 32) {
          SC = ((v | 0) >> (n - 1)) & 1;
          return ((v | 0) >> n) >>> 0;
        }
        SC = v >>> 31;
        return ((v | 0) >> 31) >>> 0;
      default: {
        const r = n & 31;
        if (r === 0) {
          SC = v >>> 31;
          return v;
        }
        const res = ror(v, r);
        SC = res >>> 31;
        return res;
      }
    }
  }
  function decImmShift(type, imm5) {
    if (type === 0) return [0, imm5];
    if (type === 1) return [1, imm5 === 0 ? 32 : imm5];
    if (type === 2) return [2, imm5 === 0 ? 32 : imm5];
    return imm5 === 0 ? [4, 1] : [3, imm5];
  }
  function shStr(t, n) {
    if (t === 4) return ', rrx';
    if (t === 0 && n === 0) return '';
    return ', ' + SHN[t] + ' #' + n;
  }

  // ---------------------------------------------------------------- arithmetic helpers
  function adc(c, a, b, cin, sf) {
    a >>>= 0;
    b >>>= 0;
    const u = a + b + cin;
    const res = u >>> 0;
    if (sf) {
      c.N = res >>> 31;
      c.Z = res === 0 ? 1 : 0;
      c.C = u > 0xffffffff ? 1 : 0;
      const s = (a | 0) + (b | 0) + cin;
      c.V = s > 2147483647 || s < -2147483648 ? 1 : 0;
    }
    return res;
  }
  function nz(c, v) {
    c.N = v >>> 31;
    c.Z = v >>> 0 === 0 ? 1 : 0;
  }
  let TE_C = -1;
  function teImm(imm12) {
    if (imm12 >>> 10 === 0) {
      const b = imm12 & 0xff;
      let v;
      switch ((imm12 >>> 8) & 3) {
        case 0:
          v = b;
          break;
        case 1:
          v = (b << 16) | b;
          break;
        case 2:
          v = (b << 24) | (b << 8);
          break;
        default:
          v = b * 0x01010101;
      }
      TE_C = -1;
      return v >>> 0;
    }
    const v = ror(0x80 | (imm12 & 0x7f), (imm12 >>> 7) & 0x1f);
    TE_C = v >>> 31;
    return v;
  }
  function condOK(c, cond) {
    let r;
    switch (cond >>> 1) {
      case 0:
        r = c.Z === 1;
        break;
      case 1:
        r = c.C === 1;
        break;
      case 2:
        r = c.N === 1;
        break;
      case 3:
        r = c.V === 1;
        break;
      case 4:
        r = c.C === 1 && c.Z === 0;
        break;
      case 5:
        r = c.N === c.V;
        break;
      case 6:
        r = c.N === c.V && c.Z === 0;
        break;
      default:
        return true;
    }
    return cond & 1 ? !r : r;
  }
  function ssat(c, v, n) {
    const mx = 2 ** (n - 1) - 1,
      mn = -(2 ** (n - 1));
    if (v > mx) {
      c.Q = 1;
      return mx;
    }
    if (v < mn) {
      c.Q = 1;
      return mn;
    }
    return v;
  }
  function usat(c, v, n) {
    const mx = 2 ** n - 1;
    if (v > mx) {
      c.Q = 1;
      return mx;
    }
    if (v < 0) {
      c.Q = 1;
      return 0;
    }
    return v;
  }
  function ssatQ(v, n) {
    const mx = 2 ** (n - 1) - 1,
      mn = -(2 ** (n - 1));
    return v > mx ? mx : v < mn ? mn : v;
  }
  function usatQ(v, n) {
    const mx = 2 ** n - 1;
    return v > mx ? mx : v < 0 ? 0 : v;
  }

  let HI = 0,
    LO = 0;
  function umul64(a, b) {
    a >>>= 0;
    b >>>= 0;
    const al = a & 0xffff,
      ah = a >>> 16,
      bl = b & 0xffff,
      bh = b >>> 16;
    const ll = al * bl,
      mid = al * bh + ah * bl,
      hh = ah * bh;
    const midLo = mid % 65536,
      midHi = Math.floor(mid / 65536);
    const lo = ll + midLo * 65536;
    LO = lo >>> 0;
    HI = (hh + midHi + (lo >= 4294967296 ? 1 : 0)) >>> 0;
  }
  function smul64(a, b) {
    umul64(a, b);
    let h = HI;
    if (a & 0x80000000) h -= b >>> 0;
    if (b & 0x80000000) h -= a >>> 0;
    HI = h >>> 0;
  }
  function add64(h, l, ah, al) {
    const s = (l >>> 0) + (al >>> 0);
    LO = s >>> 0;
    HI = ((h >>> 0) + (ah >>> 0) + (s >= 4294967296 ? 1 : 0)) >>> 0;
  }

  const S16 = (v) => (v << 16) >> 16;
  const H16 = (v) => v >> 16;
  const S8 = (v) => (v << 24) >> 24;

  // ---------------------------------------------------------------- FP helpers
  const FPB = new ArrayBuffer(8),
    FPF = new Float32Array(FPB),
    FPU32 = new Uint32Array(FPB),
    FPD = new Float64Array(FPB);
  function f32bits(f) {
    FPF[0] = f;
    return FPU32[0];
  }
  function bitsf32(b) {
    FPU32[0] = b;
    return FPF[0];
  }
  function vfpImm32(i8) {
    const s = (i8 >>> 7) & 1,
      b6 = (i8 >>> 6) & 1;
    return (
      ((s << 31) | ((b6 ? 0 : 1) << 30) | ((b6 ? 0x1f : 0) << 25) | (((i8 >>> 4) & 3) << 23) | ((i8 & 15) << 19)) >>> 0
    );
  }
  function vfpImm64(i8) {
    // returns [lo, hi]
    const s = (i8 >>> 7) & 1,
      b6 = (i8 >>> 6) & 1;
    const hi =
      ((s << 31) | ((b6 ? 0 : 1) << 30) | ((b6 ? 0xff : 0) << 22) | (((i8 >>> 4) & 3) << 20) | ((i8 & 15) << 16)) >>> 0;
    return [0, hi];
  }

  // ---- NaN results. With FPSCR.DN = 0 (the reset value) a NaN operand propagates (signalling NaNs first,
  // quietened), an invalid operation (inf - inf, 0 * inf, sqrt(-1)) gives the default NaN; DN = 1 always gives the
  // default NaN (nanOut). JS does not define NaN bit patterns, so NaN results are rebuilt from the operand
  // encodings (BigInt: rare path only).
  const NANF = {
    16: { sign: 0x8000n, inf: 0x7c00n, q: 0x200n, fb: 10 },
    32: { sign: 0x80000000n, inf: 0x7f800000n, q: 0x400000n, fb: 23 },
    64: { sign: 0x8000000000000000n, inf: 0x7ff0000000000000n, q: 0x8000000000000n, fb: 52 },
  };
  const nanIs = (F, x) => (x & (F.sign - 1n)) > F.inf;
  const nanIsS = (F, x) => nanIs(F, x) && !(x & F.q);
  const nanInf = (F, x) => (x & (F.sign - 1n)) === F.inf;
  const nanZero = (F, x) => (x & (F.sign - 1n)) === 0n;
  /** FPProcessNaNs: first signalling NaN (quietened), else first quiet NaN, else the default NaN. */
  function nanPick(F, ops) {
    for (const x of ops) if (nanIsS(F, x)) return x | F.q;
    for (const x of ops) if (nanIs(F, x)) return x;
    return F.inf | F.q;
  }
  /** NaN result of addend + op1 * op2 (VFMA family, operands already negated as the instruction requires). */
  function nanFused(F, a, x, y) {
    const infZero = (nanInf(F, x) && nanZero(F, y)) || (nanZero(F, x) && nanInf(F, y));
    if (nanIs(F, a) && !nanIsS(F, a) && infZero) return F.inf | F.q;
    return nanPick(F, [a, x, y]);
  }
  /** NaN result of (+/-)d + (+/-)round(n * m) (VMLA family, not fused). */
  function nanChained(F, n, m, d, negP, negD) {
    let p = 0n;
    if (nanIs(F, n) || nanIs(F, m)) p = nanPick(F, [n, m]);
    else if ((nanInf(F, n) && nanZero(F, m)) || (nanZero(F, n) && nanInf(F, m))) p = F.inf | F.q;
    if (negP) p ^= F.sign;
    return nanPick(F, [negD ? d ^ F.sign : d, p]);
  }
  /** VMAXNM/VMINNM: a quiet NaN loses against a number; signalling NaNs propagate. null = no NaN involved. */
  function nanMinMax(F, a, b) {
    const na = nanIs(F, a),
      nb = nanIs(F, b);
    if (!na && !nb) return null;
    if (na && !nanIsS(F, a) && !nb) return b;
    if (nb && !nanIsS(F, b) && !na) return a;
    return nanPick(F, [a, b]);
  }
  /** FPConvertNaN between formats (payload kept, quiet bit set). */
  function nanConvert(from, to, x) {
    const A = NANF[from],
      B = NANF[to];
    let frac = x & (A.q * 2n - 1n);
    const df = B.fb - A.fb;
    frac = df >= 0 ? frac << BigInt(df) : frac >> BigInt(-df);
    return (x & A.sign ? B.sign : 0n) | B.inf | B.q | frac;
  }
  const encS = (c, i) => BigInt(c.s[i]);
  const encD = (c, i) => (BigInt(c.s[2 * i + 1]) << 32n) | BigInt(c.s[2 * i]);
  function putD(c, i, x) {
    c.s[2 * i] = Number(x & 0xffffffffn);
    c.s[2 * i + 1] = Number(x >> 32n);
  }
  /** Result with zero sign fixed: rounding a negative value to zero gives -0. */
  const keepSign = (r, x) => (r === 0 && (x < 0 || Object.is(x, -0)) ? -0 : r);

  // ---- fused multiply-add
  const FMA_D = new Float64Array(1),
    FMA_W = new Uint32Array(FMA_D.buffer);
  /** x + y rounded to odd: a later rounding to a narrower format gives the correctly rounded sum. */
  function addOdd(x, y) {
    const s = x + y;
    if (!Number.isFinite(s)) return s;
    const bb = s - x,
      err = x - (s - bb) + (y - bb);
    if (err === 0) return s;
    FMA_D[0] = s;
    if (FMA_W[0] & 1) return s;
    // s is even and inexact: the odd neighbour lies towards the exact value
    if (s > 0 === err > 0) {
      FMA_W[0] = (FMA_W[0] + 1) >>> 0;
      if (FMA_W[0] === 0) FMA_W[1]++;
    } else {
      if (FMA_W[0] === 0) FMA_W[1]--;
      FMA_W[0] = (FMA_W[0] - 1) >>> 0;
    }
    return FMA_D[0];
  }
  /** a*b + c for f32/f16 operands (the product is exact in a double), rounded to odd. */
  function fmaOdd(a, b, c) {
    return addOdd(a * b, c);
  }
  const SPLIT = 134217729; // 2^27 + 1 (Veltkamp)
  /** Correctly rounded fused a*b + c in double precision. */
  function fma64(a, b, c) {
    const p = a * b;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return p + c;
    if (!Number.isFinite(c)) return c;
    if (a === 0 || b === 0) return p + c; // the product is exact (a signed zero)
    if (c === 0) {
      if (Number.isFinite(p) && Math.abs(p) >= 2 ** -969) return p;
      return fma64Big(a, b, c);
    }
    const ap = Math.abs(p);
    if (
      !(ap >= 2 ** -969 && ap < 2 ** 1000) ||
      Math.abs(a) > 2 ** 995 ||
      Math.abs(b) > 2 ** 995 ||
      Math.abs(c) > 2 ** 1020
    )
      return fma64Big(a, b, c);
    // Boldo & Melquiond: exact product (p, e), TwoSum(c, p), the low parts added with rounding to odd
    let t = SPLIT * a;
    const ah = t - (t - a),
      al = a - ah;
    t = SPLIT * b;
    const bh = t - (t - b),
      bl = b - bh;
    const e = ah * bh - p + ah * bl + al * bh + al * bl;
    const th = c + p,
      bb = th - c,
      tl = c - (th - bb) + (p - bb);
    return th + addOdd(tl, e);
  }
  function decompose(x) {
    FMA_D[0] = x;
    const hi = FMA_W[1],
      be = (hi >>> 20) & 0x7ff;
    let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(FMA_W[0]);
    if (be) m |= 1n << 52n;
    return [hi >>> 31 ? -m : m, be ? be - 1075 : -1074];
  }
  /** Exact fallback (overflowing or subnormal intermediates): a, b finite and non-zero, c finite. */
  function fma64Big(a, b, c) {
    const [ma, ea] = decompose(a),
      [mb, eb] = decompose(b);
    let m = ma * mb,
      e = ea + eb;
    if (c !== 0) {
      const [mc, ec] = decompose(c),
        e0 = Math.min(e, ec);
      m = (m << BigInt(e - e0)) + (mc << BigInt(ec - e0));
      e = e0;
    }
    if (m === 0n) return 0;
    const neg = m < 0n;
    if (neg) m = -m;
    let shift = m.toString(2).length - 53;
    if (e + shift < -1074) shift = -1074 - e;
    if (shift > 0) {
      const sh = BigInt(shift),
        q = m >> sh,
        r = m - (q << sh),
        half = 1n << (sh - 1n);
      m = q + (r > half || (r === half && q & 1n) ? 1n : 0n);
      e += shift;
    }
    const x = Number(m),
      res = e > 1023 ? x * 2 ** (e - 1023) * 2 ** 1023 : x * 2 ** e;
    return neg ? -res : res;
  }

  // ---- FP exceptions, rounding modes, flush-to-zero and default NaN (scalar FP)
  // Every operation follows the Arm pseudocode (Armv7-M A2.7, Armv8-M): FPUnpack flushes a subnormal operand to
  // a signed zero when FPSCR.FZ = 1 (IDC), NaN operands go through FPProcessNaN(s) (IOC for a signalling NaN, the
  // default NaN when FPSCR.DN = 1), and the exact result is rounded by FPRound with FPSCR.RMode: IXC when
  // inexact, UFC when tiny before rounding and inexact (or flushed to zero with FZ = 1), OFC on overflow (an
  // infinity or the largest normal, as the rounding mode says). The exact result is a double plus the sign of
  // what rounding it to a double lost (TwoSum, Dekker product, division and square root residuals), or a BigInt
  // when that does not fit; single precision rounds to nearest straight from the double when nothing else applies.
  const XIOC = 0x01,
    XDZC = 0x02,
    XOFC = 0x04,
    XUFC = 0x08,
    XIXC = 0x10,
    XIDC = 0x80;
  const M_FZ = 0x01000000,
    M_DN = 0x02000000,
    M_AHP = 0x04000000,
    M_FZ16 = 0x00080000;
  const MAX32 = 3.4028234663852886e38,
    MIN32 = 1.1754943508222875e-38,
    MIN64 = 2.2250738585072014e-308,
    MINV = Number.MIN_VALUE; // residual that carries only a sign (the exact value is not halfway)
  // formats: N, fraction bits F, minimum normal exponent, all-ones biased exponent, largest normal, smallest
  // normal, FPSCR bit that flushes subnormals (half precision: FZ16, none for conversions), AHP honoured
  const FMT16 = { N: 16, F: 10, minE: -14, top: 31, max: 65504, minN: 2 ** -14, fz: M_FZ16, ahp: false },
    FMT16CV = { N: 16, F: 10, minE: -14, top: 31, max: 65504, minN: 2 ** -14, fz: 0, ahp: true },
    FMT32 = { N: 32, F: 23, minE: -126, top: 255, max: MAX32, minN: MIN32, fz: M_FZ, ahp: false },
    FMT64 = { N: 64, F: 52, minE: -1022, top: 2047, max: Number.MAX_VALUE, minN: MIN64, fz: M_FZ, ahp: false };
  const T960 = 2 ** -960,
    T969 = 2 ** -969,
    T995 = 2 ** 995,
    T1000 = 2 ** 1000,
    T1020 = 2 ** 1020;
  function fpx(c, f) {
    if ((c.fpscr & f) !== f) c.fpscr = (c.fpscr | f) >>> 0;
  }
  // 2^k for k = -1074..1023 at P2[k + 1074] (exact: repeated doubling and halving)
  const P2 = new Float64Array(2098);
  P2[1074] = 1;
  for (let k = 1; k <= 1023; k++) P2[1074 + k] = P2[1073 + k] * 2;
  for (let k = 1; k <= 1074; k++) P2[1074 - k] = P2[1075 - k] / 2;
  /** m * 2^k (k >= -1074), exact for the scalings used here. */
  const scale2 = (m, k) => (k > 1023 ? m * P2[2097] * P2[k + 51] : m * P2[k + 1074]);
  /** floor(log2(m)) of a positive finite double. */
  function ilog2(m) {
    FPD[0] = m;
    const be = FPU32[1] >>> 20;
    if (be) return be - 1023;
    FPD[0] = m * 18446744073709551616; // subnormal: scale by 2^64
    return (FPU32[1] >>> 20) - 1087;
  }
  /** Zero result of an exact cancellation: -0 when rounding towards minus infinity, else +0. */
  const rmZero = (c) => (((c.fpscr >>> 22) & 3) === 2 ? -0 : 0);
  /** a + b = 0 exactly: a zero of the same sign as two same-signed zero operands, else rmZero. */
  const zeroSum = (c, a, b) => (a === 0 && b === 0 && Object.is(a, b) ? a : rmZero(c));
  /** FPUnpack with flush-to-zero on: a subnormal operand becomes a signed zero (IDC; half precision: no flag). */
  function flushIn(c, x, f) {
    if (x === 0 || x >= f.minN || x <= -f.minN || Number.isNaN(x)) return x;
    if (f.N !== 16) fpx(c, XIDC);
    return x < 0 ? -0 : 0;
  }
  /** FPProcessNaNs over operand encodings (BigInt): IOC for a signalling NaN, the default NaN when FPSCR.DN = 1. */
  function nanOut(c, F, ops) {
    for (let i = 0; i < ops.length; i++)
      if (nanIsS(F, ops[i])) {
        fpx(c, XIOC);
        break;
      }
    return c.fpscr & M_DN ? F.inf | F.q : nanPick(F, ops);
  }
  /**
   * End of FPRound. |x| = (im + err) * 2^(max(ex, minE) - F) with ex = floor(log2 |x|) and err in [0, 1) given by
   * its class ec: 0 exact, 1 below one half, 2 one half, 3 above. Returns the rounded value (±0, ±inf included).
   */
  function fpFinish(c, neg, ex, im, ec, f) {
    const st = c.fpscr;
    if (ex < f.minE && st & f.fz) {
      fpx(c, XUFC); // flush-to-zero: UFC even when exact, no IXC
      return neg ? -0 : 0;
    }
    let be = ex < f.minE ? 0 : ex - f.minE + 1;
    if (be === 0 && ec) fpx(c, XUFC); // tiny before rounding and inexact
    const rm = (st >>> 22) & 3;
    if (ec && (rm === 0 ? ec === 3 || (ec === 2 && im % 2 === 1) : rm === 1 ? !neg : rm === 2 && neg)) {
      im++;
      const one = P2[f.F + 1074];
      if (im === one) be = 1;
      else if (im === 2 * one) {
        be++;
        im = one;
      }
    }
    if (f.ahp && st & M_AHP) {
      // alternative half precision: exponent 31 is a normal number; overflow saturates (IOC, no IXC)
      if (be > 31) {
        fpx(c, XIOC);
        return neg ? -131008 : 131008;
      }
    } else if (be >= f.top) {
      fpx(c, XOFC | XIXC);
      const inf = rm === 0 || (rm === 1 && !neg) || (rm === 2 && neg);
      return neg ? (inf ? -Infinity : -f.max) : inf ? Infinity : f.max;
    }
    if (ec) fpx(c, XIXC);
    const v = im * P2[(be > 1 ? be : 1) + f.minE - 1 - f.F + 1074];
    return neg ? -v : v;
  }
  /** FPRound of x = v + e: v is x rounded to a double (finite, non-zero), e carries the sign of x - v. */
  function fpRoundD(c, v, e, f) {
    const neg = v < 0,
      m = neg ? -v : v,
      em = neg ? -e : e;
    let ex = ilog2(m);
    if (em < 0 && m === P2[ex + 1074]) ex--; // just below a power of two
    const u = (ex < f.minE ? f.minE : ex) - f.F,
      q = scale2(m, -u);
    let im = Math.floor(q),
      ec;
    const fr = q - im;
    if (fr === 0) {
      if (em === 0) ec = 0;
      else {
        const t = scale2(em, -u);
        if (em > 0) ec = t < 0.5 ? 1 : t === 0.5 ? 2 : 3;
        else {
          im--;
          ec = t > -0.5 ? 3 : t === -0.5 ? 2 : 1;
        }
      }
    } else if (fr === 0.5) ec = em === 0 ? 2 : em > 0 ? 3 : 1;
    else ec = fr < 0.5 ? 1 : 3;
    return fpFinish(c, neg, ex, im, ec, f);
  }
  /** FPRound of x = (-1)^neg * (M + d) * 2^E: M a positive BigInt, d = 0, or strictly between 0 and 1 (sticky). */
  function fpRoundBig(c, neg, M, E, sticky, f) {
    const ex = M.toString(2).length - 1 + E,
      u = (ex < f.minE ? f.minE : ex) - f.F;
    let im, ec;
    if (u <= E) {
      im = Number(M << BigInt(E - u)); // exact (callers keep enough bits that u > E when sticky)
      ec = sticky ? 1 : 0;
    } else {
      const sh = BigInt(u - E),
        q = M >> sh,
        r = M - (q << sh),
        half = 1n << (sh - 1n);
      im = Number(q);
      ec = r === 0n ? (sticky ? 1 : 0) : r < half ? 1 : r === half ? (sticky ? 3 : 2) : 3;
    }
    return fpFinish(c, neg, ex, im, ec, f);
  }
  /** Single precision FPRound; to nearest without flush-to-zero a normal result comes straight from Math.fround. */
  function rnd32(c, v, e) {
    if (!(c.fpscr & 0x01c00000) && e === 0) {
      const r = Math.fround(v);
      if (r === v) return r;
      const a = v < 0 ? -v : v;
      if (a >= MIN32 && a <= MAX32) {
        fpx(c, XIXC);
        return r;
      }
    }
    return fpRoundD(c, v, e, FMT32);
  }
  /** Double precision FPRound of v + e (v is already the result to nearest). */
  function rnd64(c, v, e) {
    if (!(c.fpscr & 0x01c00000)) {
      if (e === 0) return v;
      if (v > MIN64 || v < -MIN64) {
        fpx(c, XIXC);
        return v;
      }
    }
    return fpRoundD(c, v, e, FMT64);
  }
  const rnd = (c, v, e, f) => (f === FMT32 ? rnd32(c, v, e) : f === FMT64 ? rnd64(c, v, e) : fpRoundD(c, v, e, f));
  /** Exact a + b of two finite doubles as [BigInt, exponent]. */
  function bigSum(a, b) {
    const [ma, ea] = decompose(a),
      [mb, eb] = decompose(b),
      e0 = Math.min(ea, eb);
    return [(ma << BigInt(ea - e0)) + (mb << BigInt(eb - e0)), e0];
  }
  const roundBig = (c, M, E, f) => fpRoundBig(c, M < 0n, M < 0n ? -M : M, E, false, f);
  function isqrt(n) {
    let x = 1n << BigInt((n.toString(2).length >> 1) + 1);
    for (;;) {
      const y = (x + n / x) >> 1n;
      if (y >= x) return x;
      x = y;
    }
  }
  // Arithmetic on unpacked operands (flushed, not NaN). A NaN return is an invalid operation (IOC already set):
  // the caller stores the default NaN.
  function fadd64(c, a, b) {
    const s = a + b;
    if (s - s !== 0) {
      if (Number.isNaN(s)) fpx(c, XIOC);
      else if (a - a === 0 && b - b === 0) return roundBig(c, ...bigSum(a, b), FMT64); // overflow
      return s;
    }
    if (s === 0) return zeroSum(c, a, b);
    const bb = s - a;
    return rnd64(c, s, a - (s - bb) + (b - bb));
  }
  function fAdd(c, a, b, f) {
    if (f === FMT64) return fadd64(c, a, b);
    const s = a + b; // operands of at most 24 bits: no overflow, TwoSum exact
    if (s - s !== 0) {
      if (Number.isNaN(s)) fpx(c, XIOC);
      return s;
    }
    if (s === 0) return zeroSum(c, a, b);
    const bb = s - a;
    return rnd(c, s, a - (s - bb) + (b - bb), f);
  }
  const fSub = (c, a, b, f) => fAdd(c, a, -b, f);
  function fmul64(c, a, b) {
    const p = a * b;
    if (Number.isNaN(p)) {
      fpx(c, XIOC);
      return p;
    }
    if (a === 0 || b === 0 || a - a !== 0 || b - b !== 0) return p;
    const ap = p < 0 ? -p : p;
    if (ap >= T969 && ap < T1000 && a < T995 && a > -T995 && b < T995 && b > -T995) {
      let t = SPLIT * a;
      const ah = t - (t - a),
        al = a - ah;
      t = SPLIT * b;
      const bh = t - (t - b),
        bl = b - bh;
      return rnd64(c, p, ah * bh - p + ah * bl + al * bh + al * bl);
    }
    const [ma, ea] = decompose(a),
      [mb, eb] = decompose(b);
    return roundBig(c, ma * mb, ea + eb, FMT64);
  }
  function fMul(c, a, b, f) {
    if (f === FMT64) return fmul64(c, a, b);
    const p = a * b; // exact for single and half precision operands
    if (Number.isNaN(p)) {
      fpx(c, XIOC);
      return p;
    }
    if (p === 0 || p - p !== 0) return p;
    return rnd(c, p, 0, f);
  }
  function fdiv64(c, a, b) {
    const q = a / b;
    if (Number.isNaN(q)) {
      fpx(c, XIOC);
      return q;
    }
    if (a - a !== 0 || a === 0 || b - b !== 0) return q;
    if (b === 0) {
      fpx(c, XDZC);
      return q;
    }
    const aa = a < 0 ? -a : a,
      ab = b < 0 ? -b : b,
      aq = q < 0 ? -q : q;
    if (aa >= T969 && aa < T1000 && ab < T995 && aq >= T969 && aq < T995) {
      // residual a - q * b: Dekker product, a - p exact (Sterbenz)
      let t = SPLIT * q;
      const qh = t - (t - q),
        ql = q - qh;
      t = SPLIT * b;
      const bh = t - (t - b),
        bl = b - bh,
        p = q * b,
        r = a - p - (qh * bh - p + qh * bl + ql * bh + ql * bl);
      return rnd64(c, q, r === 0 ? 0 : r > 0 === b > 0 ? MINV : -MINV);
    }
    const [ma, ea] = decompose(aa),
      [mb, eb] = decompose(ab),
      N = ma << 128n,
      M = N / mb;
    return fpRoundBig(c, a < 0 !== b < 0, M, ea - eb - 128, M * mb !== N, FMT64);
  }
  function fDiv(c, a, b, f) {
    if (f === FMT64) return fdiv64(c, a, b);
    const q = a / b;
    if (Number.isNaN(q)) {
      fpx(c, XIOC);
      return q;
    }
    if (q - q !== 0) {
      if (b === 0 && a - a === 0) fpx(c, XDZC); // finite / 0 (inf / 0 is exact)
      return q;
    }
    if (q === 0) return q;
    // a quotient of 11- or 24-bit numbers that lands on (or halfway between) target numbers is exact
    return rnd(c, q, 0, f);
  }
  function fSqrt(c, a, f) {
    if (a === 0 || a === Infinity) return a;
    if (a < 0) {
      fpx(c, XIOC);
      return NaN;
    }
    const q = Math.sqrt(a);
    if (f !== FMT64) return rnd(c, q, 0, f); // as for division: exact whenever it matters
    if (a >= T960 && a < T1020) {
      const t = SPLIT * q,
        qh = t - (t - q),
        ql = q - qh,
        p = q * q,
        r = a - p - (qh * qh - p + 2 * qh * ql + ql * ql);
      return rnd64(c, q, r === 0 ? 0 : r > 0 ? MINV : -MINV);
    }
    let [m, e] = decompose(a);
    if (e & 1) {
      m <<= 1n;
      e--;
    }
    const N = m << 128n,
      s = isqrt(N);
    return fpRoundBig(c, false, s, (e - 128) / 2, s * s !== N, FMT64);
  }
  /** FPMulAdd: A + X * Y with one rounding (operands already negated as the instruction says). */
  function fmaV(c, A, X, Y, f) {
    const infX = X - X !== 0,
      infY = Y - Y !== 0;
    if ((infX && Y === 0) || (X === 0 && infY)) {
      fpx(c, XIOC);
      return NaN;
    }
    if (infX || infY || A - A !== 0) {
      const s = infX || infY ? A + X * Y : A;
      if (Number.isNaN(s)) fpx(c, XIOC);
      return s;
    }
    if (X === 0 || Y === 0) return A === 0 ? zeroSum(c, A, X * Y) : A;
    if (f !== FMT64) {
      const p = X * Y,
        s = A + p;
      if (s === 0) return rmZero(c);
      const bb = s - A;
      return rnd(c, s, A - (s - bb) + (p - bb), f);
    }
    const [mx, ex] = decompose(X),
      [my, ey] = decompose(Y);
    let M = mx * my,
      E = ex + ey;
    if (A !== 0) {
      const [ma, ea] = decompose(A),
        e0 = Math.min(E, ea);
      M = (M << BigInt(E - e0)) + (ma << BigInt(ea - e0));
      E = e0;
    }
    return M === 0n ? rmZero(c) : roundBig(c, M, E, FMT64);
  }
  /** Round-up decision of FPRoundInt / FPToFixed (0 RN, 1 RP, 2 RM, 3 RZ, 4 ties away): i = RoundDown, err > 0. */
  function roundUp(rm, i, err) {
    switch (rm) {
      case 0:
        return err > 0.5 || (err === 0.5 && i % 2 !== 0);
      case 1:
        return true;
      case 2:
        return false;
      case 3:
        return i < 0;
      default:
        return err > 0.5 || (err === 0.5 && i >= 0);
    }
  }
  /** FPRoundInt of an unpacked operand (not NaN); exact = VRINTX (IXC when the value changes). */
  function roundIntV(c, a, rm, exact) {
    if (a === 0 || a - a !== 0) return a;
    const i = Math.floor(a),
      err = a - i; // exact (0 from 2^52 on)
    if (err === 0) return a;
    const r = roundUp(rm, i, err) ? i + 1 : i;
    if (exact) fpx(c, XIXC);
    return r === 0 ? (a < 0 ? -0 : 0) : r;
  }
  /** FPToFixed: a * 2^fb rounded as rm says and saturated to size bits (IOC for NaN and overflow, else IXC). */
  function toFixed(c, a, fb, size, uns, rm) {
    if (Number.isNaN(a)) {
      fpx(c, XIOC);
      return 0;
    }
    const lo = uns ? 0 : -(2 ** (size - 1)),
      hi = uns ? 2 ** size - 1 : 2 ** (size - 1) - 1;
    const x = fb ? scale2(a, fb) : a;
    let r = x; // an infinity saturates
    if (x - x === 0) {
      const i = Math.floor(x),
        err = x - i;
      r = err !== 0 && roundUp(rm, i, err) ? i + 1 : i;
      if (r >= lo && r <= hi) {
        if (err !== 0) fpx(c, XIXC);
        return r;
      }
    }
    fpx(c, XIOC);
    return r < lo ? lo : hi;
  }
  /**
   * FixedToFP: the integer iv divided by 2^fb (+0 for zero), rounded with FPSCR.RMode, or to nearest (rn: the
   * fixed-point VCVT, "round_to_nearest" in the pseudocode; the integer VCVT uses FPSCR.RMode).
   */
  function fromFixed(c, iv, fb, f, rn) {
    if (iv === 0) return 0;
    const v = fb ? scale2(iv, -fb) : iv; // exact
    if (f === FMT64) return v;
    const st = c.fpscr;
    if (!rn || !(st & 0x00c00000)) return rnd(c, v, 0, f);
    c.fpscr = (st & ~0x00c00000) >>> 0;
    const r = rnd(c, v, 0, f);
    c.fpscr = (c.fpscr | (st & 0x00c00000)) >>> 0;
    return r;
  }
  /** FPConvert of an unpacked number (not NaN) to format f (exact zeros and infinities, else FPRound). */
  const cvtV = (c, v, f) => (v === 0 || v - v !== 0 ? v : rnd(c, v, 0, f));
  /** FPConvert of a NaN operand: IOC for a signalling NaN; the default NaN with DN = 1, else payload kept, quiet. */
  function cvtNaN(c, from, to, x) {
    if (nanIsS(NANF[from], x)) fpx(c, XIOC);
    return c.fpscr & M_DN ? NANF[to].inf | NANF[to].q : nanConvert(from, to, x);
  }

  // Executors shared by the scalar instructions. A kit gives the register access of one format: f (format),
  // F (NaN encodings), get/put (values), enc/putE (encodings, BigInt).
  const K32 = {
    f: FMT32,
    F: NANF[32],
    get: (c, i) => c.f[i],
    put: (c, i, v) => {
      c.f[i] = v;
    },
    enc: (c, i) => BigInt(c.s[i]),
    putE: (c, i, x) => {
      c.s[i] = Number(x);
    },
  };
  const K64 = {
    f: FMT64,
    F: NANF[64],
    get: (c, i) => c.d[i],
    put: (c, i, v) => {
      c.d[i] = v;
    },
    enc: (c, i) => (BigInt(c.s[2 * i + 1]) << 32n) | BigInt(c.s[2 * i]),
    putE: (c, i, x) => {
      c.s[2 * i] = Number(x & 0xffffffffn);
      c.s[2 * i + 1] = Number(x >> 32n);
    },
  };
  /** d = n op m (VADD, VSUB, VMUL, VDIV; negR: VNMUL, FPNeg of the result, NaN included). */
  function xBin(K, d, n, m, op, negR) {
    if (K === K32) return xBin32(d, n, m, op, negR);
    const f = K.f,
      F = K.F,
      get = K.get,
      dnan = negR ? F.sign | F.inf | F.q : F.inf | F.q;
    return (c) => {
      let a = get(c, n),
        b = get(c, m);
      if (c.fpscr & f.fz) {
        a = flushIn(c, a, f);
        b = flushIn(c, b, f);
      }
      if (Number.isNaN(a) || Number.isNaN(b)) {
        const x = nanOut(c, F, [K.enc(c, n), K.enc(c, m)]);
        K.putE(c, d, negR ? x ^ F.sign : x);
        return;
      }
      const r = op(c, a, b, f);
      if (!Number.isNaN(r)) K.put(c, d, negR ? -r : r);
      else K.putE(c, d, dnan);
    };
  }
  /** xBin for single precision: registers read directly (the common case of every FP program). */
  function xBin32(d, n, m, op, negR) {
    const F = NANF[32],
      dnan = negR ? 0xffc00000 : 0x7fc00000;
    return (c) => {
      let a = c.f[n],
        b = c.f[m];
      if (c.fpscr & M_FZ) {
        a = flushIn(c, a, FMT32);
        b = flushIn(c, b, FMT32);
      }
      if (Number.isNaN(a) || Number.isNaN(b)) {
        const x = nanOut(c, F, [BigInt(c.s[n]), BigInt(c.s[m])]);
        c.s[d] = Number(negR ? x ^ F.sign : x);
        return;
      }
      const r = op(c, a, b, FMT32);
      if (!Number.isNaN(r)) c.f[d] = negR ? -r : r;
      else c.s[d] = dnan;
    };
  }
  /** d = (±d) + (±round(n * m)): VMLA, VMLS, VNMLA, VNMLS (FPMul, then FPAdd: two roundings). */
  function xChain(K, d, n, m, negP, negD) {
    const f = K.f,
      F = K.F,
      get = K.get;
    return (c) => {
      const fz = c.fpscr & f.fz;
      let a = get(c, n),
        b = get(c, m),
        p = 0,
        pn = null;
      if (fz) {
        a = flushIn(c, a, f);
        b = flushIn(c, b, f);
      }
      if (Number.isNaN(a) || Number.isNaN(b)) pn = nanOut(c, F, [K.enc(c, n), K.enc(c, m)]);
      else {
        p = fMul(c, a, b, f);
        if (Number.isNaN(p)) pn = F.inf | F.q;
      }
      if (negP) {
        if (pn !== null) pn ^= F.sign;
        else p = -p;
      }
      let s = get(c, d);
      if (negD) s = -s;
      if (fz) s = flushIn(c, s, f);
      if (Number.isNaN(s) || pn !== null) {
        const ed = negD ? K.enc(c, d) ^ F.sign : K.enc(c, d);
        K.putE(c, d, nanOut(c, F, [ed, pn !== null ? pn : 0n]));
        return;
      }
      const r = fAdd(c, s, p, f);
      if (!Number.isNaN(r)) K.put(c, d, r);
      else K.putE(c, d, F.inf | F.q);
    };
  }
  /** d = (±d) + (±n) * m with one rounding: VFMA, VFMS, VFNMA, VFNMS (FPMulAdd). */
  function xFma(K, d, n, m, negN, negD) {
    const slow = fmaSlow(K, d, n, m, negN, negD);
    if (K === K32)
      return (c) => {
        // single precision, round to nearest, no flush, finite non-zero operands: TwoSum of the exact product
        const A = negD ? -c.f[d] : c.f[d],
          X = negN ? -c.f[n] : c.f[n],
          Y = c.f[m];
        if (!(c.fpscr & 0x01c00000) && A * X * Y !== 0 && Number.isFinite(A * X * Y)) {
          const p = X * Y,
            s = A + p;
          if (s !== 0) {
            const bb = s - A;
            c.f[d] = rnd32(c, s, A - (s - bb) + (p - bb));
            return;
          }
        }
        slow(c);
      };
    return slow;
  }
  function fmaSlow(K, d, n, m, negN, negD) {
    const f = K.f,
      F = K.F,
      get = K.get;
    return (c) => {
      let A = get(c, d),
        X = get(c, n),
        Y = get(c, m);
      if (negD) A = -A;
      if (negN) X = -X;
      if (c.fpscr & f.fz) {
        A = flushIn(c, A, f);
        X = flushIn(c, X, f);
        Y = flushIn(c, Y, f);
      }
      if (Number.isNaN(A) || Number.isNaN(X) || Number.isNaN(Y)) {
        const eA = negD ? K.enc(c, d) ^ F.sign : K.enc(c, d);
        let r = nanOut(c, F, [eA, negN ? K.enc(c, n) ^ F.sign : K.enc(c, n), K.enc(c, m)]);
        // a quiet NaN addend with infinity * zero is an invalid operation (default NaN)
        const infZ = (!Number.isNaN(X) && X - X !== 0 && Y === 0) || (X === 0 && !Number.isNaN(Y) && Y - Y !== 0);
        if (Number.isNaN(A) && !nanIsS(F, eA) && infZ) {
          fpx(c, XIOC);
          r = F.inf | F.q;
        }
        K.putE(c, d, r);
        return;
      }
      const r = fmaV(c, A, X, Y, f);
      if (!Number.isNaN(r)) K.put(c, d, r);
      else K.putE(c, d, F.inf | F.q);
    };
  }
  /** d = sqrt(m) (VSQRT). */
  function xSqrt(K, d, m) {
    const f = K.f,
      F = K.F;
    return (c) => {
      let a = K.get(c, m);
      if (c.fpscr & f.fz) a = flushIn(c, a, f);
      if (Number.isNaN(a)) K.putE(c, d, nanOut(c, F, [K.enc(c, m)]));
      else {
        const r = fSqrt(c, a, f);
        if (!Number.isNaN(r)) K.put(c, d, r);
        else K.putE(c, d, F.inf | F.q);
      }
    };
  }
  /** d = FPRoundInt(m): rm 0..4 (4 ties away), -1 = FPSCR.RMode; exact: VRINTX. */
  function xRint(K, d, m, rm, exact) {
    const f = K.f,
      F = K.F;
    return (c) => {
      let a = K.get(c, m);
      if (c.fpscr & f.fz) a = flushIn(c, a, f);
      if (Number.isNaN(a)) K.putE(c, d, nanOut(c, F, [K.enc(c, m)]));
      else K.put(c, d, roundIntV(c, a, rm < 0 ? (c.fpscr >>> 22) & 3 : rm, exact));
    };
  }
  /** FPCompare of d with m (or +0): NZCV to FPSCR, IOC for a signalling NaN or (VCMPE) any NaN. */
  function xCmp(K, d, m, zero, quietExc) {
    const f = K.f,
      F = K.F;
    return (c) => {
      let a = K.get(c, d),
        b = zero ? 0 : K.get(c, m);
      if (c.fpscr & f.fz) {
        a = flushIn(c, a, f);
        b = flushIn(c, b, f);
      }
      let fl;
      if (Number.isNaN(a) || Number.isNaN(b)) {
        fl = 3;
        if (quietExc || nanIsS(F, K.enc(c, d)) || (!zero && nanIsS(F, K.enc(c, m)))) fpx(c, XIOC);
      } else fl = a === b ? 6 : a < b ? 8 : 2;
      c.fpscr = ((c.fpscr & 0x0fffffff) | (fl << 28)) >>> 0;
    };
  }
  /** FPMaxNum / FPMinNum: a quiet NaN loses against a number; otherwise FPProcessNaNs. */
  function xMaxMin(K, d, n, m, min) {
    const f = K.f,
      F = K.F,
      sel = min ? minnm : maxnm;
    return (c) => {
      let a = K.get(c, n),
        b = K.get(c, m);
      if (c.fpscr & f.fz) {
        a = flushIn(c, a, f);
        b = flushIn(c, b, f);
      }
      if (!Number.isNaN(a) && !Number.isNaN(b)) {
        K.put(c, d, sel(a, b));
        return;
      }
      const ea = K.enc(c, n),
        eb = K.enc(c, m);
      if (Number.isNaN(a) && !Number.isNaN(b) && !nanIsS(F, ea)) K.put(c, d, b);
      else if (Number.isNaN(b) && !Number.isNaN(a) && !nanIsS(F, eb)) K.put(c, d, a);
      else K.putE(c, d, nanOut(c, F, [ea, eb]));
    };
  }
  /** Half-precision value -> bits (the value is exactly representable, or ±inf in the IEEE format). */
  function halfBits(v) {
    const s = v < 0 || Object.is(v, -0) ? 0x8000 : 0,
      a = v < 0 ? -v : v;
    if (a === Infinity) return s | 0x7c00;
    if (a === 0) return s;
    if (a < 2 ** -14) return s | (a * 2 ** 24);
    const ex = ilog2(a);
    return s | ((ex + 15) << 10) | (scale2(a, 10 - ex) - 1024);
  }
  /** FPConvert to half precision (VCVTB/VCVTT): v from format `from` with encoding x (BigInt); AHP honoured. */
  function toHalf(c, v, x, from) {
    const ahp = c.fpscr & M_AHP,
      ff = from === 64 ? FMT64 : FMT32;
    if (c.fpscr & M_FZ) v = flushIn(c, v, ff);
    if (Number.isNaN(v)) {
      if (ahp) {
        fpx(c, XIOC);
        if (nanIsS(NANF[from], x)) fpx(c, XIOC);
        return x & NANF[from].sign ? 0x8000 : 0;
      }
      return Number(cvtNaN(c, from, 16, x));
    }
    if (v - v !== 0 && ahp) {
      fpx(c, XIOC);
      return v < 0 ? 0xffff : 0x7fff;
    }
    return halfBits(cvtV(c, v, FMT16CV)); // with AHP exponent 31 encodes 65536..131008 the same way
  }
  /** FPConvert from half precision: a number, or { nan: encoding } for a NaN (format `to`). */
  function fromHalf(c, h, to) {
    if ((h & 0x7c00) === 0x7c00) {
      if (c.fpscr & M_AHP) return (h & 0x8000 ? -1 : 1) * (1 + (h & 0x3ff) / 1024) * 65536;
      if (h & 0x3ff) return { nan: cvtNaN(c, 16, to, BigInt(h)) };
      return h & 0x8000 ? -Infinity : Infinity;
    }
    const m = h & 0x3ff,
      e = (h >>> 10) & 31,
      v = e ? (1024 + m) * 2 ** (e - 25) : m * 2 ** -24;
    return h & 0x8000 ? -v : v;
  }

  // ---- alignment and the exclusive monitor
  /** LDM/STM, LDRD/STRD, LDREX/STREX, LDA/STL and FP/vector loads need aligned addresses on every Cortex-M. */
  function needAlign(c, a, n) {
    if (a & (n - 1)) c.alignFault(a, n, true);
  }
  function sname(i) {
    return 's' + i;
  }
  function dname(i) {
    return 'd' + i;
  }

  // ---------------------------------------------------------------- instruction object
  function Ins(addr, size, raw) {
    this.addr = addr;
    this.size = size;
    this.raw = raw;
    this.mn = 'udf';
    this.ops = '';
    this.cls = 'alu';
    this.ri = E;
    this.wi = E;
    this.rs = E;
    this.ws = E;
    this.ar = E;
    this.rf = false;
    this.wf = false;
    this.rfp = false;
    this.wfp = false;
    this.acc = -1;
    this.n = 0;
    this.wb = false;
    this.regoff = false;
    this.br = '';
    this.cond = -1;
    this.target = -1;
    this.lit = -1;
    this.dp = false;
    this.mem = '';
    this.isIT = false;
    this.x = null;
    // optional fields, declared here so that every decoded instruction has the same shape (fast property
    // access in the emulator and the timing models)
    this.itc = -1;
    this.vpc = '';
    this.rec = '';
    this.vec = false;
    this.vpred = false;
    this.vptMk = 0;
    this.gather = false;
    this.ileave = false;
    this.fused = false;
    this.csel = false;
    this._jt = false;
    // set by annotate()
    this._ann = false;
    this.fp = false;
    this.shift = false;
    this.long = false;
    this.mla = false;
    this.iacc = -1;
    this.iaccs = null;
    this.accFrom = -1;
    this.shr = -1;
    // timing model caches: per-address statistics (Timer.stat), class index, memory class
    this._st = null;
    this._stT = null;
    this._ci = -1;
    this._mem = null;
    // operands parsed by the ELF analysis (elfan.js parseOps), declared here like the timing caches: a property
    // added later would need its own backing store in every instruction of a large program
    this._sx = null;
  }
  function undef(ins, why) {
    // VCVTB/VCVTT.F16.F32 (Q form) with bit 4 set: GNU as 2.39-2.42 (GCC 12.2-13.3) encodes the instruction like this;
    // the word is UNDEFINED (Armv8.1-M ARM; GNU as 2.44 and LLVM agree), so the hardware faults on it too
    if (ins.size === 4 && (ins.raw & 0xefff0fd1) >>> 0 === 0xee3f0e11)
      why = (why ? why + '; ' : '') + 'VCVTB/VCVTT źle zakodowane przez GNU as 2.39–2.42, sprzęt też to odrzuci';
    ins.mn = '.inst';
    ins.ops = hx(ins.raw) + (why ? ' ; ' + why : '');
    ins.cls = 'undef';
    // coprocessor space (Armv7-M A5.3.18): without the coprocessor (no FPU, or not CP10/CP11 on a core without MVE)
    // the fault is NOCP, otherwise UNDEFINSTR (Armv7-M A5.3.18, B3.2.20 CPACR)
    const cop = ins.size === 4 && ((ins.raw >>> 16) & 0xec00) === 0xec00,
      cp = (ins.raw >>> 8) & 15;
    ins.x = (c) => {
      const nocp = cop && (!c.isa.fp || (!c.isa.mve && (cp & 0xe) !== 0xa));
      c.fault(
        c.ufName(nocp ? 'NOCP' : 'UNDEFINSTR') +
          ': nieobsługiwana lub niezdefiniowana instrukcja ' +
          hx(ins.raw) +
          ' @' +
          hx(ins.addr) +
          (why ? ' (' + why + ')' : ''),
      );
    };
    return ins;
  }
  /** Register write; a write to PC from an ALU instruction is a plain branch (ALUWritePC: bit 0 ignored). */
  function W(c, d, v) {
    if (d === 15) {
      c.nextPC = (v & ~1) >>> 0;
      c.taken = true;
    } else c.r[d] = v >>> 0;
  }
  // Interworking branches (Armv7-M A2.3.1 BXWritePC, LoadWritePC; Armv8-M BranchReturn, BranchCall): BX and loads to
  // PC (POP, LDM, LDR) in Handler mode with an EXC_RETURN value (bits 31:28 = 0xF on Armv6-M/Armv7-M, bits 31:24 =
  // 0xFF on Armv8-M) return from the exception after the instruction (CPU.step). Otherwise bit 0 is EPSR.T: 0 selects
  // the Arm state, which M-profile lacks, so the next instruction faults (INVSTATE).
  function BXW(c, v) {
    v >>>= 0;
    if (c.ipsr && (c.isa.v8 ? v >>> 24 === 0xff : v >>> 28 === 0xf)) c.excRet = v;
    else if (!(v & 1)) return c.invState(v);
    c.nextPC = (v & ~1) >>> 0;
    c.taken = true;
  }
  /** BLX (BLXWritePC): interworking, never an exception return. */
  function BLXW(c, v) {
    if (!(v & 1)) return c.invState(v);
    c.nextPC = (v & ~1) >>> 0;
    c.taken = true;
  }
  /** Load to a register: a load to PC is LoadWritePC. */
  function LW(c, d, v) {
    if (d === 15) BXW(c, v);
    else c.r[d] = v >>> 0;
  }
  function regList(mask) {
    const out = [];
    for (let i = 0; i < 16; ) {
      if (!(mask & (1 << i))) {
        i++;
        continue;
      }
      let j = i;
      if (i <= 12) while (j + 1 <= 12 && mask & (1 << (j + 1))) j++;
      if (j >= i + 2) out.push(REG[i] + '-' + REG[j]);
      else for (let k = i; k <= j; k++) out.push(REG[k]);
      i = j + 1;
    }
    return '{' + out.join(', ') + '}';
  }
  function maskRegs(mask) {
    const a = [];
    for (let i = 0; i < 16; i++) if (mask & (1 << i)) a.push(i);
    return a;
  }

  // load/store primitives (set c.ea for timing)
  function LDw(c, a) {
    c.ea = a;
    if (c.strict && a & 3) c.alignFault(a, 4);
    return c.mem.r32(a);
  }
  function LDh(c, a) {
    c.ea = a;
    if (c.strict && a & 1) c.alignFault(a, 2);
    return c.mem.r16(a);
  }
  function LDb(c, a) {
    c.ea = a;
    return c.mem.r8(a);
  }
  function LDsh(c, a) {
    c.ea = a;
    if (c.strict && a & 1) c.alignFault(a, 2);
    return S16(c.mem.r16(a)) >>> 0;
  }
  function LDsb(c, a) {
    c.ea = a;
    return S8(c.mem.r8(a)) >>> 0;
  }
  function STw(c, a, v) {
    c.ea = a;
    if (c.strict && a & 3) c.alignFault(a, 4);
    c.mem.w32(a, v);
  }
  function STh(c, a, v) {
    c.ea = a;
    if (c.strict && a & 1) c.alignFault(a, 2);
    c.mem.w16(a, v & 0xffff);
  }
  function STb(c, a, v) {
    c.ea = a;
    c.mem.w8(a, v & 0xff);
  }

  // ================================================================ 16-bit decoder
  function dec16(hw, a, inIT) {
    const ins = new Ins(a, 2, hw);
    const S = inIT ? '' : 's';
    const top = hw >>> 11;
    switch (top) {
      case 0:
      case 1:
      case 2: {
        // shift by immediate
        const imm5 = (hw >>> 6) & 31,
          m = (hw >>> 3) & 7,
          d = hw & 7;
        const [t, n] = decImmShift(top, imm5);
        ins.ri = [m];
        ins.wi = [d];
        ins.wf = !inIT;
        if (top === 0 && imm5 === 0) {
          ins.mn = 'mov' + S;
          ins.ops = REG[d] + ', ' + REG[m];
          ins.x = (c) => {
            const v = c.r[m];
            c.r[d] = v;
            if (!c.inIT) nz(c, v);
          };
        } else {
          ins.mn = SHN[t] + S;
          ins.ops = REG[d] + ', ' + REG[m] + ', #' + n;
          ins.x = (c) => {
            const v = shiftC(c.r[m], t, n, c.C);
            c.r[d] = v;
            if (!c.inIT) {
              nz(c, v);
              c.C = SC;
            }
          };
        }
        return ins;
      }
      case 3: {
        const I = (hw >>> 10) & 1,
          sub = (hw >>> 9) & 1,
          m = (hw >>> 6) & 7,
          n = (hw >>> 3) & 7,
          d = hw & 7;
        ins.wi = [d];
        ins.wf = !inIT;
        ins.mn = (sub ? 'sub' : 'add') + S;
        if (I) {
          ins.ri = [n];
          ins.ops = REG[d] + ', ' + REG[n] + ', #' + m;
          ins.x = sub
            ? (c) => {
                c.r[d] = adc(c, c.r[n], ~m >>> 0, 1, !c.inIT);
              }
            : (c) => {
                c.r[d] = adc(c, c.r[n], m, 0, !c.inIT);
              };
        } else {
          ins.ri = [n, m];
          ins.ops = REG[d] + ', ' + REG[n] + ', ' + REG[m];
          ins.x = sub
            ? (c) => {
                c.r[d] = adc(c, c.r[n], ~c.r[m] >>> 0, 1, !c.inIT);
              }
            : (c) => {
                c.r[d] = adc(c, c.r[n], c.r[m], 0, !c.inIT);
              };
        }
        return ins;
      }
      case 4: {
        const d = (hw >>> 8) & 7,
          imm = hw & 0xff;
        ins.mn = 'mov' + S;
        ins.ops = REG[d] + ', #' + imm;
        ins.wi = [d];
        ins.wf = !inIT;
        ins.x = (c) => {
          c.r[d] = imm;
          if (!c.inIT) nz(c, imm);
        };
        return ins;
      }
      case 5: {
        const n = (hw >>> 8) & 7,
          imm = hw & 0xff;
        ins.mn = 'cmp';
        ins.ops = REG[n] + ', #' + imm;
        ins.ri = [n];
        ins.wf = true;
        ins.x = (c) => {
          adc(c, c.r[n], ~imm >>> 0, 1, true);
        };
        return ins;
      }
      case 6: {
        const d = (hw >>> 8) & 7,
          imm = hw & 0xff;
        ins.mn = 'add' + S;
        ins.ops = REG[d] + ', #' + imm;
        ins.ri = [d];
        ins.wi = [d];
        ins.wf = !inIT;
        ins.x = (c) => {
          c.r[d] = adc(c, c.r[d], imm, 0, !c.inIT);
        };
        return ins;
      }
      case 7: {
        const d = (hw >>> 8) & 7,
          imm = hw & 0xff;
        ins.mn = 'sub' + S;
        ins.ops = REG[d] + ', #' + imm;
        ins.ri = [d];
        ins.wi = [d];
        ins.wf = !inIT;
        ins.x = (c) => {
          c.r[d] = adc(c, c.r[d], ~imm >>> 0, 1, !c.inIT);
        };
        return ins;
      }
      case 8: {
        if (((hw >>> 10) & 1) === 0) return dp16(ins, hw, inIT);
        const op = (hw >>> 8) & 3,
          D = (hw >>> 7) & 1,
          m = (hw >>> 3) & 15,
          dn = (D << 3) | (hw & 7);
        if (op === 0) {
          ins.mn = 'add';
          ins.ops = REG[dn] + ', ' + REG[m];
          ins.ri = [dn, m];
          ins.wi = [dn];
          if (dn === 15) {
            ins.br = 'bx';
            ins.cls = 'branch';
          }
          ins.x = (c) => {
            W(c, dn, c.r[dn] + c.r[m]);
          };
          return ins;
        }
        if (op === 1) {
          ins.mn = 'cmp';
          ins.ops = REG[dn] + ', ' + REG[m];
          ins.ri = [dn, m];
          ins.wf = true;
          ins.x = (c) => {
            adc(c, c.r[dn], ~c.r[m] >>> 0, 1, true);
          };
          return ins;
        }
        if (op === 2) {
          ins.mn = 'mov';
          ins.ops = REG[dn] + ', ' + REG[m];
          ins.ri = [m];
          ins.wi = [dn];
          if (dn === 15) {
            ins.br = 'bx';
            ins.cls = 'branch';
          }
          ins.x = (c) => {
            W(c, dn, c.r[m]);
          };
          return ins;
        }
        const L = (hw >>> 7) & 1;
        // bit 2 set: BXNS/BLXNS (Armv8-M Security Extension)
        ins.mn = (L ? 'blx' : 'bx') + ((hw & 7) === 4 ? 'ns' : '');
        ins.ops = REG[m];
        ins.ri = [m];
        ins.cls = L ? 'call' : 'branch';
        ins.br = L ? 'blxr' : m === 14 ? 'ret' : 'bx';
        if (L) ins.wi = [14];
        ins.x = L
          ? (c) => {
              const t = c.r[m];
              c.r[14] = (a + 2) | 1;
              BLXW(c, t);
            }
          : (c) => {
              BXW(c, c.r[m]);
            };
        return ins;
      }
      case 9: {
        const t = (hw >>> 8) & 7,
          imm = (hw & 0xff) << 2,
          ad = ((a + 4) & ~3) + imm;
        ins.mn = 'ldr';
        ins.ops = REG[t] + ', [pc, #' + imm + ']';
        ins.cls = 'load';
        ins.wi = [t];
        ins.lit = ad;
        ins.mem = 'w';
        ins.x = (c) => {
          c.r[t] = LDw(c, ad);
        };
        return ins;
      }
      case 10:
      case 11: {
        const opB = (hw >>> 9) & 7,
          m = (hw >>> 6) & 7,
          n = (hw >>> 3) & 7,
          t = hw & 7;
        const names = ['str', 'strh', 'strb', 'ldrsb', 'ldr', 'ldrh', 'ldrb', 'ldrsh'];
        ins.mn = names[opB];
        ins.ops = REG[t] + ', [' + REG[n] + ', ' + REG[m] + ']';
        ins.ar = [n, m];
        ins.regoff = true;
        if (opB < 3) {
          ins.cls = 'store';
          ins.ri = [t, n, m];
          ins.mem = ['w', 'h', 'b'][opB];
          const f = [STw, STh, STb][opB];
          ins.x = (c) => {
            f(c, (c.r[n] + c.r[m]) >>> 0, c.r[t]);
          };
        } else {
          ins.cls = 'load';
          ins.ri = [n, m];
          ins.wi = [t];
          ins.mem = ['sb', 'w', 'h', 'b', 'sh'][opB - 3];
          const f = [LDsb, LDw, LDh, LDb, LDsh][opB - 3];
          ins.x = (c) => {
            c.r[t] = f(c, (c.r[n] + c.r[m]) >>> 0);
          };
        }
        return ins;
      }
      case 12:
      case 13:
      case 14:
      case 15:
      case 16:
      case 17: {
        const imm5 = (hw >>> 6) & 31,
          n = (hw >>> 3) & 7,
          t = hw & 7;
        const L = top & 1;
        let sz, scale, f;
        if (top <= 13) {
          sz = 'w';
          scale = 4;
        } else if (top <= 15) {
          sz = 'b';
          scale = 1;
        } else {
          sz = 'h';
          scale = 2;
        }
        const imm = imm5 * scale;
        const nm = (L ? 'ldr' : 'str') + (sz === 'w' ? '' : sz);
        ins.mn = nm;
        ins.ops = REG[t] + ', [' + REG[n] + (imm ? ', #' + imm : '') + ']';
        ins.ar = [n];
        ins.mem = sz;
        if (L) {
          ins.cls = 'load';
          ins.ri = [n];
          ins.wi = [t];
          f = { w: LDw, b: LDb, h: LDh }[sz];
          ins.x = (c) => {
            c.r[t] = f(c, (c.r[n] + imm) >>> 0);
          };
        } else {
          ins.cls = 'store';
          ins.ri = [t, n];
          f = { w: STw, b: STb, h: STh }[sz];
          ins.x = (c) => {
            f(c, (c.r[n] + imm) >>> 0, c.r[t]);
          };
        }
        return ins;
      }
      case 18:
      case 19: {
        const L = top & 1,
          t = (hw >>> 8) & 7,
          imm = (hw & 0xff) << 2;
        ins.mn = L ? 'ldr' : 'str';
        ins.ops = REG[t] + ', [sp' + (imm ? ', #' + imm : '') + ']';
        ins.ar = [13];
        ins.mem = 'w';
        if (L) {
          ins.cls = 'load';
          ins.ri = [13];
          ins.wi = [t];
          ins.x = (c) => {
            c.r[t] = LDw(c, (c.r[13] + imm) >>> 0);
          };
        } else {
          ins.cls = 'store';
          ins.ri = [t, 13];
          ins.x = (c) => {
            STw(c, (c.r[13] + imm) >>> 0, c.r[t]);
          };
        }
        return ins;
      }
      case 20: {
        const d = (hw >>> 8) & 7,
          imm = (hw & 0xff) << 2,
          v = (((a + 4) & ~3) + imm) >>> 0;
        ins.mn = 'adr';
        ins.ops = REG[d] + ', ' + hx(v);
        ins.wi = [d];
        ins.x = (c) => {
          c.r[d] = v;
        };
        return ins;
      }
      case 21: {
        const d = (hw >>> 8) & 7,
          imm = (hw & 0xff) << 2;
        ins.mn = 'add';
        ins.ops = REG[d] + ', sp, #' + imm;
        ins.ri = [13];
        ins.wi = [d];
        ins.x = (c) => {
          c.r[d] = (c.r[13] + imm) >>> 0;
        };
        return ins;
      }
      case 22:
      case 23:
        return misc16(ins, hw, a, inIT);
      case 24:
      case 25: {
        const L = top & 1,
          n = (hw >>> 8) & 7,
          list = hw & 0xff,
          regs = maskRegs(list),
          cnt = regs.length;
        const wb = !L || !(list & (1 << n));
        if (!list) return undef(ins, 'UNPREDICTABLE: pusta lista rejestrów');
        ins.mn = L ? 'ldmia' : 'stmia';
        ins.ops = REG[n] + (wb ? '!' : '') + ', ' + regList(list);
        ins.cls = L ? 'loadm' : 'storem';
        ins.n = cnt;
        ins.wb = wb;
        ins.ar = [n];
        if (L) {
          ins.ri = [n];
          ins.wi = wb ? regs.concat([n]) : regs;
          ins.x = (c) => {
            let ad = c.r[n];
            c.ea = ad;
            needAlign(c, ad, 4);
            for (let i = 0; i < cnt; i++) {
              c.r[regs[i]] = c.mem.r32(ad);
              ad = (ad + 4) >>> 0;
            }
            if (wb) c.r[n] = ad;
          };
        } else {
          ins.ri = regs.concat([n]);
          ins.wi = [n];
          ins.x = (c) => {
            let ad = c.r[n];
            c.ea = ad;
            needAlign(c, ad, 4);
            for (let i = 0; i < cnt; i++) {
              c.mem.w32(ad, c.r[regs[i]]);
              ad = (ad + 4) >>> 0;
            }
            c.r[n] = ad;
          };
        }
        return ins;
      }
      case 26:
      case 27: {
        const cond = (hw >>> 8) & 15;
        if (cond === 14) return undef(ins, 'udf');
        if (cond === 15) {
          ins.mn = 'svc';
          ins.ops = '#' + (hw & 0xff);
          ins.cls = 'branch';
          ins.x = (c) => {
            if (c.exc) c.exc.svc(c, hw & 0xff);
            else c.fault('SVC #' + (hw & 0xff) + ' – wywołania systemowe wymagają modelu przerwań');
          };
          return ins;
        }
        const tgt = (a + 4 + sx((hw & 0xff) << 1, 9)) >>> 0;
        ins.mn = 'b' + CC[cond];
        ins.ops = hx(tgt);
        ins.cls = 'branch';
        ins.br = 'b';
        ins.cond = cond;
        ins.target = tgt;
        ins.rf = true;
        ins.x = (c) => {
          if (condOK(c, cond)) {
            c.nextPC = tgt;
            c.taken = true;
          }
        };
        return ins;
      }
      case 28: {
        const tgt = (a + 4 + sx((hw & 0x7ff) << 1, 12)) >>> 0;
        ins.mn = 'b';
        ins.ops = hx(tgt);
        ins.cls = 'branch';
        ins.br = 'b';
        ins.target = tgt;
        ins.x = (c) => {
          c.nextPC = tgt;
          c.taken = true;
        };
        return ins;
      }
    }
    return undef(ins);
  }

  function dp16(ins, hw, inIT) {
    const opc = (hw >>> 6) & 15,
      m = (hw >>> 3) & 7,
      dn = hw & 7;
    const S = inIT ? '' : 's';
    const NM = [
      'and',
      'eor',
      'lsl',
      'lsr',
      'asr',
      'adc',
      'sbc',
      'ror',
      'tst',
      'rsb',
      'cmp',
      'cmn',
      'orr',
      'mul',
      'bic',
      'mvn',
    ];
    ins.mn = NM[opc] + (opc === 8 || opc === 10 || opc === 11 ? '' : S);
    ins.ops = REG[dn] + ', ' + REG[m] + (opc === 9 ? ', #0' : '') + (opc === 13 ? ', ' + REG[dn] : '');
    ins.ri = [dn, m];
    ins.wi = [dn];
    ins.wf = opc === 8 || opc === 10 || opc === 11 ? true : !inIT;
    switch (opc) {
      case 0:
        ins.x = (c) => {
          const v = (c.r[dn] & c.r[m]) >>> 0;
          c.r[dn] = v;
          if (!c.inIT) nz(c, v);
        };
        break;
      case 1:
        ins.x = (c) => {
          const v = (c.r[dn] ^ c.r[m]) >>> 0;
          c.r[dn] = v;
          if (!c.inIT) nz(c, v);
        };
        break;
      case 2:
      case 3:
      case 4:
      case 7: {
        const t = opc === 2 ? 0 : opc === 3 ? 1 : opc === 4 ? 2 : 3;
        ins.x = (c) => {
          const v = shiftC(c.r[dn], t, c.r[m] & 0xff, c.C);
          c.r[dn] = v;
          if (!c.inIT) {
            nz(c, v);
            c.C = SC;
          }
        };
        break;
      }
      case 5:
        ins.rf = true;
        ins.x = (c) => {
          c.r[dn] = adc(c, c.r[dn], c.r[m], c.C, !c.inIT);
        };
        break;
      case 6:
        ins.rf = true;
        ins.x = (c) => {
          c.r[dn] = adc(c, c.r[dn], ~c.r[m] >>> 0, c.C, !c.inIT);
        };
        break;
      case 8:
        ins.wi = E;
        ins.x = (c) => {
          nz(c, (c.r[dn] & c.r[m]) >>> 0);
        };
        break;
      case 9:
        ins.ri = [m];
        ins.ops = REG[dn] + ', ' + REG[m] + ', #0';
        ins.x = (c) => {
          c.r[dn] = adc(c, ~c.r[m] >>> 0, 0, 1, !c.inIT);
        };
        break;
      case 10:
        ins.wi = E;
        ins.x = (c) => {
          adc(c, c.r[dn], ~c.r[m] >>> 0, 1, true);
        };
        break;
      case 11:
        ins.wi = E;
        ins.x = (c) => {
          adc(c, c.r[dn], c.r[m], 0, true);
        };
        break;
      case 12:
        ins.x = (c) => {
          const v = (c.r[dn] | c.r[m]) >>> 0;
          c.r[dn] = v;
          if (!c.inIT) nz(c, v);
        };
        break;
      case 13:
        ins.cls = 'mul';
        ins.ops = REG[dn] + ', ' + REG[m] + ', ' + REG[dn];
        ins.x = (c) => {
          const v = Math.imul(c.r[m], c.r[dn]) >>> 0;
          c.r[dn] = v;
          if (!c.inIT) nz(c, v);
        };
        break;
      case 14:
        ins.x = (c) => {
          const v = (c.r[dn] & ~c.r[m]) >>> 0;
          c.r[dn] = v;
          if (!c.inIT) nz(c, v);
        };
        break;
      case 15:
        ins.ri = [m];
        ins.ops = REG[dn] + ', ' + REG[m];
        ins.x = (c) => {
          const v = ~c.r[m] >>> 0;
          c.r[dn] = v;
          if (!c.inIT) nz(c, v);
        };
        break;
    }
    return ins;
  }

  function misc16(ins, hw, a, inIT) {
    const b11_8 = (hw >>> 8) & 15;
    if (b11_8 === 0) {
      const imm = (hw & 0x7f) << 2,
        sub = (hw >>> 7) & 1;
      ins.mn = sub ? 'sub' : 'add';
      ins.ops = 'sp, #' + imm;
      ins.ri = [13];
      ins.wi = [13];
      ins.x = sub
        ? (c) => {
            c.r[13] = (c.r[13] - imm) >>> 0;
          }
        : (c) => {
            c.r[13] = (c.r[13] + imm) >>> 0;
          };
      return ins;
    }
    if ((b11_8 & 5) === 1) {
      // CBZ/CBNZ: 1011 o0i1
      const nzr = (hw >>> 11) & 1,
        i = (hw >>> 9) & 1,
        n = hw & 7,
        off = (i << 6) | (((hw >>> 3) & 31) << 1);
      const tgt = (a + 4 + off) >>> 0;
      ins.mn = nzr ? 'cbnz' : 'cbz';
      ins.ops = REG[n] + ', ' + hx(tgt);
      ins.cls = 'branch';
      ins.br = 'cb';
      ins.ri = [n];
      ins.target = tgt;
      ins.x = nzr
        ? (c) => {
            if (c.r[n] !== 0) {
              c.nextPC = tgt;
              c.taken = true;
            }
          }
        : (c) => {
            if (c.r[n] === 0) {
              c.nextPC = tgt;
              c.taken = true;
            }
          };
      return ins;
    }
    if (b11_8 === 2) {
      const op = (hw >>> 6) & 3,
        m = (hw >>> 3) & 7,
        d = hw & 7;
      ins.mn = ['sxth', 'sxtb', 'uxth', 'uxtb'][op];
      ins.ops = REG[d] + ', ' + REG[m];
      ins.ri = [m];
      ins.wi = [d];
      ins.x = [
        (c) => {
          c.r[d] = S16(c.r[m]) >>> 0;
        },
        (c) => {
          c.r[d] = S8(c.r[m]) >>> 0;
        },
        (c) => {
          c.r[d] = c.r[m] & 0xffff;
        },
        (c) => {
          c.r[d] = c.r[m] & 0xff;
        },
      ][op];
      return ins;
    }
    if ((b11_8 & 0xe) === 4) {
      // PUSH
      const list = (hw & 0xff) | (((hw >>> 8) & 1) << 14),
        regs = maskRegs(list),
        cnt = regs.length;
      if (!list) return undef(ins, 'UNPREDICTABLE: pusta lista rejestrów');
      ins.mn = 'push';
      ins.ops = regList(list);
      ins.cls = 'storem';
      ins.n = cnt;
      ins.ri = regs.concat([13]);
      ins.wi = [13];
      ins.ar = [13];
      ins.wb = true;
      ins.x = (c) => {
        let ad = (c.r[13] - 4 * cnt) >>> 0;
        c.r[13] = ad;
        c.ea = ad;
        for (let i = 0; i < cnt; i++) {
          c.mem.w32(ad, c.r[regs[i]]);
          ad = (ad + 4) >>> 0;
        }
      };
      return ins;
    }
    if ((b11_8 & 0xe) === 0xc) {
      // POP
      const P = (hw >>> 8) & 1,
        list = (hw & 0xff) | (P << 15),
        regs = maskRegs(list),
        cnt = regs.length;
      if (!list) return undef(ins, 'UNPREDICTABLE: pusta lista rejestrów');
      ins.mn = 'pop';
      ins.ops = regList(list);
      ins.cls = 'loadm';
      ins.n = cnt;
      ins.ri = [13];
      ins.wi = regs.filter((r) => r !== 15).concat([13]);
      ins.ar = [13];
      ins.wb = true;
      if (P) {
        ins.br = 'ret';
        ins.cls = 'loadm';
      }
      ins.x = (c) => {
        let ad = c.r[13],
          pc = null;
        c.ea = ad;
        for (let i = 0; i < cnt; i++) {
          const v = c.mem.r32(ad);
          ad = (ad + 4) >>> 0;
          if (regs[i] !== 15) c.r[regs[i]] = v;
          else pc = v;
        }
        c.r[13] = ad;
        if (pc !== null) BXW(c, pc);
      };
      return ins;
    }
    if (b11_8 === 6 && (hw & 0xe0) === 0x60) {
      // CPS
      const dis = (hw >>> 4) & 1,
        F = hw & 1,
        I = (hw >>> 1) & 1;
      ins.mn = dis ? 'cpsid' : 'cpsie';
      ins.ops = (I ? 'i' : '') + (F ? 'f' : '');
      ins.cls = 'alu';
      // Armv7-M B5.2.1: ignored when unprivileged; CPSID f only below priority -1
      ins.x = (c) => {
        if (!c.priv()) return;
        if (I) c.primask = dis;
        if (F && (!dis || c.fmOk())) c.faultmask = dis;
        if (c.exc) {
          if (dis) c.exc.dirty = true;
          else c.exc.unmasked(c.nextPC);
        }
      };
      return ins;
    }
    if (b11_8 === 0xa) {
      const op = (hw >>> 6) & 3,
        m = (hw >>> 3) & 7,
        d = hw & 7;
      if (op === 2) return undef(ins);
      ins.mn = ['rev', 'rev16', '', 'revsh'][op];
      ins.ops = REG[d] + ', ' + REG[m];
      ins.ri = [m];
      ins.wi = [d];
      ins.x = [
        (c) => {
          const v = c.r[m];
          c.r[d] = (((v & 0xff) << 24) | ((v & 0xff00) << 8) | ((v >>> 8) & 0xff00) | (v >>> 24)) >>> 0;
        },
        (c) => {
          const v = c.r[m];
          c.r[d] = (((v & 0x00ff00ff) << 8) | ((v >>> 8) & 0x00ff00ff)) >>> 0;
        },
        null,
        (c) => {
          const v = c.r[m];
          c.r[d] = ((S8(v) << 8) | ((v >>> 8) & 0xff)) >>> 0;
        },
      ][op];
      return ins;
    }
    if (b11_8 === 0xe) {
      const imm = hw & 0xff;
      ins.mn = 'bkpt';
      ins.ops = '0x' + imm.toString(16).padStart(4, '0');
      ins.cls = 'bkpt';
      ins.x = (c) => {
        c.bkpt(imm);
      };
      return ins;
    }
    if (b11_8 === 0xf) {
      const fc = (hw >>> 4) & 15,
        mask = hw & 15;
      if (mask === 0) {
        const h = (hw >>> 4) & 15;
        ins.mn = ['nop', 'yield', 'wfe', 'wfi', 'sev'][h] || 'hint';
        if (h > 4) ins.ops = '#' + h;
        ins.cls = 'nop';
        ins.x =
          h === 2 || h === 3
            ? (c) => {
                c.sleep = h;
              }
            : (c) => {};
        return ins;
      }
      let suf = '';
      const tz = mask & -mask; // lowest set bit marks the end
      for (let bit = 3; 1 << bit > tz; bit--) suf += ((mask >>> bit) & 1) === (fc & 1) ? 't' : 'e';
      ins.mn = 'it' + suf;
      ins.ops = CC[fc] || 'al';
      ins.cls = 'it';
      ins.isIT = true;
      ins.rf = true;
      const st = hw & 0xff;
      ins.x = (c) => {
        c.itNew = st;
      };
      return ins;
    }
    return undef(ins);
  }

  // ================================================================ instruction set of a core
  // The decoder knows every encoding up to Armv8.1-M; isaOf(core parameters) says which of them a core implements.
  // An encoding the core does not implement is UNDEFINED there (UsageFault UNDEFINSTR, NOCP for FP/MVE without an
  // FPU), so the emulator stops on it. The Security Extension (TrustZone) is not modelled: BXNS, BLXNS, TTA, VLLDM,
  // VLSTM, VSCCLRM and the _NS system registers are UNDEFINED as on a core without it, SG is a NOP.
  const ISA_FULL = Object.freeze({
    t2: true,
    dsp: true,
    v8: true,
    v81: true,
    fp: true,
    dp: true,
    fpv5: true,
    mve: true,
    mvef: true,
    npriv: true,
  });
  function isaOf(p) {
    if (!p) return ISA_FULL;
    const fp = !!p.hasFPU;
    return Object.freeze({
      t2: p.arch !== 'v6m',
      dsp: p.arch !== 'v6m' && !!p.hasDSP,
      v8: p.arch === 'v8mm' || p.arch === 'v81m',
      v81: p.arch === 'v81m',
      fp,
      dp: fp && !!p.hasDP,
      fpv5: fp && !!p.fpv5,
      mve: p.arch === 'v81m' && !!p.mve,
      // MVE-F (floating-point lanes) requires the scalar Floating-point Extension (Armv8-M B1 ISLHH)
      mvef: p.arch === 'v81m' && !!p.mve && fp,
      // Unprivileged/Privileged Extension (CONTROL.nPRIV): Cortex-M0 has no unprivileged Thread mode, bit 0 is
      // RAZ/WI (DDI0419E B1.4.4, DUI0497A table 2-8)
      npriv: p.id !== 'm0',
    });
  }
  const NEED = {
    t2: 'instrukcja Thumb-2, brak w ARMv6-M (Cortex-M0/M0+)',
    dsp: 'rozszerzenie DSP, brak w tym rdzeniu',
    fp: 'rdzeń bez FPU',
    dp: 'FPU tylko pojedynczej precyzji',
    fpv5: 'instrukcja FPv5 (Armv8), brak w FPv4',
    v8: 'instrukcja Armv8-M, brak w tym rdzeniu',
    v81: 'instrukcja Armv8.1-M, brak w tym rdzeniu',
    mve: 'Helium (MVE), brak w tym rdzeniu',
    mvef: 'Helium zmiennoprzecinkowy (MVE-F) wymaga FPU',
    sec: 'wymaga rozszerzenia Security (TrustZone), którego emulator nie modeluje',
  };
  function gate(ins, keys, isa) {
    for (const k of keys)
      if (!isa[k]) return undef(new Ins(ins.addr, ins.size, ins.raw), insText(ins) + ': ' + NEED[k]);
    return ins;
  }
  function need16(hw) {
    if ((hw & 0xf500) === 0xb100 || ((hw & 0xff00) === 0xbf00 && hw & 15)) return ['t2']; // CBZ/CBNZ, IT
    if ((hw & 0xff07) === 0x4704) return ['sec']; // BXNS, BLXNS
    return E;
  }
  function isDSP(hw1, hw2) {
    if ((hw1 & 0xffe0) === 0xeac0) return true; // PKHBT, PKHTB
    if (((hw1 & 0xfbf0) === 0xf320 || (hw1 & 0xfbf0) === 0xf3a0) && !(hw2 & 0xf0c0)) return true; // SSAT16, USAT16
    if ((hw1 & 0xff80) === 0xfa00 && hw2 & 0x80) {
      // extends: the accumulating forms and SXTB16/UXTB16
      const kind = (hw1 >>> 4) & 7;
      return (hw1 & 15) !== 15 || kind === 2 || kind === 3;
    }
    if ((hw1 & 0xff80) === 0xfa80 && !(hw2 & 0x80)) return true; // parallel add/subtract
    if ((hw1 & 0xffc0) === 0xfa80 && (hw2 & 0xc0) === 0x80) return !(hw1 & 0x10); // QADD/QSUB/QDADD/QDSUB, SEL
    if ((hw1 & 0xff80) === 0xfb00) return ((hw1 >>> 4) & 7) !== 0; // all but MUL/MLA/MLS
    if ((hw1 & 0xff80) === 0xfb80) {
      const op1 = (hw1 >>> 4) & 7,
        op2 = (hw2 >>> 4) & 15;
      return (op1 === 4 && op2 !== 0) || op1 === 5 || (op1 === 6 && op2 === 6); // SMLALxy, SMLALD, SMLSLD, UMAAL
    }
    return false;
  }
  function need32(ins, hw1, hw2) {
    const k = [];
    const r = ins.rec;
    if (r) {
      // generated table (mve.js): Armv8.1-M except the half-precision conversions of FPv4/FPv5
      if (/^VCVT[BT](HS|SH)$/.test(r)) k.push('fp');
      else if (/^VCVT[BT](HD|DH)$/.test(r)) k.push('fp', 'fpv5', 'dp');
      else k.push('t2', 'v81', r.startsWith('MVE_') ? 'mve' : 'fp');
      if (r.startsWith('t2')) k.pop();
      else if (r.startsWith('MVE_') && /f(16|32)/.test(r)) k.push('mvef');
      return k;
    }
    const bl = (hw1 & 0xf800) === 0xf000 && (hw2 & 0xd000) === 0xd000,
      sysreg = ((hw1 & 0xffe0) === 0xf380 || (hw1 & 0xffe0) === 0xf3e0) && (hw2 & 0xd000) === 0x8000,
      barrier = hw1 === 0xf3bf && (hw2 & 0xff00) === 0x8f00 && ((hw2 >>> 4) & 15) >= 4 && ((hw2 >>> 4) & 15) <= 6,
      udf = (hw1 & 0xfff0) === 0xf7f0 && (hw2 & 0xf000) === 0xa000;
    // Armv6-M has only BL, MSR, MRS, DSB, DMB, ISB and UDF as 32-bit instructions (CLREX is Armv7-M)
    if (!bl && !sysreg && !barrier && !udf) k.push('t2');
    if (sysreg) {
      const sysm = hw2 & 0xff;
      if ([0x88, 0x89, 0x8a, 0x8b, 0x90, 0x91, 0x93, 0x94, 0x98].includes(sysm))
        k.push('sec'); // *_NS
      else if (sysm === 10 || sysm === 11) k.push('v8'); // MSPLIM, PSPLIM
    }
    if (isDSP(hw1, hw2)) k.push('dsp');
    if (ins.cls.startsWith('fp')) {
      k.push('fp');
      const cdp = (hw1 & 0xef00) === 0xee00 && !(hw2 & 0x10);
      if (
        (hw1 & 0xff00) === 0xfe00 ||
        ((hw1 & 0xffbf) === 0xeeb6 && hw2 & 0x40) ||
        ((hw1 & 0xffbf) === 0xeeb7 && (hw2 & 0xc0) === 0x40)
      )
        k.push('fpv5'); // VSEL, VMAXNM, VMINNM, VRINT*, VCVT{A,N,P,M}
      if (cdp && ins.dp) k.push('dp');
    }
    if ((hw1 & 0xffe0) === 0xe8c0 && hw2 & 0x80) k.push('v8'); // LDA, STL, LDAEX, STLEX
    if ((hw1 & 0xfff0) === 0xe840 && (hw2 & 0xf000) === 0xf000) k.push('v8', hw2 & 0x80 ? 'sec' : 'v8'); // TT*
    if (hw1 === 0xe97f && hw2 === 0xe97f) k.push('v8'); // SG
    if ((hw1 & 0xffe0) === 0xec20 && (hw2 & 0x0f00) === 0x0a00) k.push('sec'); // VLSTM, VLLDM
    if ((hw1 & 0xff80) === 0xf000 && (hw2 & 0xd001) === 0xc001) k.push('v81'); // low-overhead loops
    return k;
  }

  // ================================================================ 32-bit decoder
  // Armv8.1-M (Cortex-M55): Helium, FP16, CSEL, CLRM… come from the generated table in mve.js. Encodings that
  // Armv8-M Mainline leaves UNPREDICTABLE (ORRS with Rm = SP/PC or bit 15 set, LDM with Rn = PC) are tried there
  // first on every core: on older cores they are UNDEFINED and the message names the Armv8.1-M instruction
  // (CSEL, LSLL, CLRM…) instead of executing it as ORRS/LDM.
  function d32(hw1, hw2, a, inIT, isa) {
    isa = isa || ISA_FULL;
    const M = CL.MVE;
    const raw = ((hw1 << 16) | hw2) >>> 0;
    if (M && (hw1 === 0xe89f || ((hw1 & 0xfff0) === 0xea50 && (hw2 & 0x8000 || (hw2 & 0xd) === 0xd)))) {
      const m = M.decode(new Ins(a, 4, raw), raw, a);
      if (m) return gate(m, need32(m, hw1, hw2), isa);
      // the Armv8-M meaning (LDM PC, ORR with SP/PC or bit 15 set) is UNPREDICTABLE as well
      return undef(new Ins(a, 4, raw), 'UNPREDICTABLE');
    }
    let ins = d32v8(hw1, hw2, a, inIT);
    if (ins.cls === 'undef' && M) {
      const m = M.decode(new Ins(a, 4, raw), raw, a);
      if (m) ins = m;
    }
    if (ins.qOps && isa.mve) ins.ops = ins.qOps;
    return ins.cls === 'undef' ? ins : gate(ins, need32(ins, hw1, hw2), isa);
  }
  function d16(hw, a, inIT, isa) {
    const ins = dec16(hw, a, inIT);
    return ins.cls === 'undef' ? ins : gate(ins, need16(hw), isa || ISA_FULL);
  }
  function d32v8(hw1, hw2, a, inIT) {
    const ins = new Ins(a, 4, ((hw1 << 16) | hw2) >>> 0);
    const op1 = (hw1 >>> 11) & 3,
      op2 = (hw1 >>> 4) & 0x7f;
    if (op1 === 1) {
      if ((op2 & 0x64) === 0x00) return lsm32(ins, hw1, hw2);
      if ((op2 & 0x64) === 0x04) return lsd32(ins, hw1, hw2, a);
      if ((op2 & 0x60) === 0x20) return dpsr32(ins, hw1, hw2);
      if (op2 & 0x40) return cop32(ins, hw1, hw2, a);
    } else if (op1 === 2) {
      if (hw2 & 0x8000) return brmisc32(ins, hw1, hw2, a);
      if ((op2 & 0x20) === 0) return dpmi32(ins, hw1, hw2);
      return dppb32(ins, hw1, hw2, a);
    } else if (op1 === 3) {
      if ((op2 & 0x71) === 0x00 || (op2 & 0x67) === 0x01 || (op2 & 0x67) === 0x03 || (op2 & 0x67) === 0x05)
        return ls32(ins, hw1, hw2, a);
      if ((op2 & 0x70) === 0x20) return dpr32(ins, hw1, hw2);
      if ((op2 & 0x78) === 0x30) return mul32(ins, hw1, hw2);
      if ((op2 & 0x78) === 0x38) return lmul32(ins, hw1, hw2);
      if (op2 & 0x40) return cop32(ins, hw1, hw2, a);
    }
    return undef(ins);
  }

  // ---- load/store multiple
  function lsm32(ins, hw1, hw2) {
    const op = (hw1 >>> 7) & 3,
      W = (hw1 >>> 5) & 1,
      L = (hw1 >>> 4) & 1,
      n = hw1 & 15;
    if (op !== 1 && op !== 2) return undef(ins, 'srs/rfe');
    const list = L ? hw2 & 0xdfff : hw2 & 0x5fff,
      regs = maskRegs(list),
      cnt = regs.length;
    if (!list) return undef(ins, 'UNPREDICTABLE: pusta lista rejestrów');
    const ia = op === 1;
    ins.n = cnt;
    ins.ar = [n];
    ins.wb = !!W;
    if (n === 13 && W && ((ia && L) || (!ia && !L))) {
      ins.mn = L ? 'pop.w' : 'push.w';
      ins.ops = regList(list);
    } else {
      ins.mn = (L ? 'ldm' : 'stm') + (ia ? '' : 'db') + '.w';
      ins.ops = REG[n] + (W ? '!' : '') + ', ' + regList(list);
    }
    if (L) {
      ins.cls = 'loadm';
      ins.ri = [n];
      ins.wi = regs.filter((r) => r !== 15).concat(W ? [n] : []);
      if (list & 0x8000) ins.br = 'ret';
      ins.x = (c) => {
        let ad = ia ? c.r[n] : (c.r[n] - 4 * cnt) >>> 0,
          pc = null;
        const start = ad;
        c.ea = ad;
        needAlign(c, ad, 4);
        for (let i = 0; i < cnt; i++) {
          const v = c.mem.r32(ad);
          ad = (ad + 4) >>> 0;
          if (regs[i] !== 15) c.r[regs[i]] = v;
          else pc = v;
        }
        if (W && !(list & (1 << n))) c.r[n] = ia ? ad : start;
        if (pc !== null) BXW(c, pc);
      };
    } else {
      ins.cls = 'storem';
      ins.ri = regs.concat([n]);
      ins.wi = W ? [n] : E;
      ins.x = (c) => {
        let ad = ia ? c.r[n] : (c.r[n] - 4 * cnt) >>> 0;
        const start = ad;
        c.ea = ad;
        needAlign(c, ad, 4);
        for (let i = 0; i < cnt; i++) {
          c.mem.w32(ad, c.r[regs[i]]);
          ad = (ad + 4) >>> 0;
        }
        if (W) c.r[n] = ia ? ad : start;
      };
    }
    return ins;
  }

  // ---- load/store dual, exclusive, table branch
  function lsd32(ins, hw1, hw2, a) {
    const op1 = (hw1 >>> 7) & 3,
      op2 = (hw1 >>> 4) & 3,
      op3 = (hw2 >>> 4) & 15,
      n = hw1 & 15;
    const t = (hw2 >>> 12) & 15,
      t2 = (hw2 >>> 8) & 15;
    if (hw1 === 0xe97f && hw2 === 0xe97f) {
      // SG (Armv8-M): a NOP without the Security Extension
      ins.mn = 'sg';
      ins.cls = 'nop';
      ins.x = () => {};
      return ins;
    }
    if (op1 === 0 && op2 === 0 && t === 15) {
      // TT, TTT, TTA, TTAT (Armv8-M; STREX with Rt = PC before). No MPU or SAU is modelled: MRVALID = 0 and the
      // R/RW bits follow the default memory map, where only the PPB is privileged-only.
      const d = t2,
        A = (hw2 >>> 7) & 1,
        T = (hw2 >>> 6) & 1;
      if (hw2 & 0x3f) return undef(ins);
      ins.mn = 'tt' + (A ? 'a' : '') + (T ? 't' : '');
      ins.ops = REG[d] + ', ' + REG[n];
      ins.ri = [n];
      ins.wi = [d];
      ins.x = (c) => {
        const unpriv = T || (c.control & 1 && !c.ipsr);
        c.r[d] = unpriv && c.r[n] >>> 20 === 0xe00 ? 0 : 0x000c0000;
      };
      return ins;
    }
    if (op1 === 0 && op2 === 0) {
      // STREX
      const d = t2,
        imm = (hw2 & 0xff) << 2;
      ins.mn = 'strex';
      ins.ops = REG[d] + ', ' + REG[t] + ', [' + REG[n] + (imm ? ', #' + imm : '') + ']';
      ins.cls = 'store';
      ins.ri = [t, n];
      ins.wi = [d];
      ins.ar = [n];
      ins.mem = 'w';
      ins.x = (c) => {
        const ad = (c.r[n] + imm) >>> 0;
        needAlign(c, ad, 4);
        c.ea = ad;
        if (c.excl === ad) {
          c.mem.w32(ad, c.r[t]);
          c.r[d] = 0;
        } else c.r[d] = 1;
        c.excl = -1;
      };
      return ins;
    }
    if (op1 === 0 && op2 === 1) {
      const imm = (hw2 & 0xff) << 2;
      ins.mn = 'ldrex';
      ins.ops = REG[t] + ', [' + REG[n] + (imm ? ', #' + imm : '') + ']';
      ins.cls = 'load';
      ins.ri = [n];
      ins.wi = [t];
      ins.ar = [n];
      ins.mem = 'w';
      ins.x = (c) => {
        const ad = (c.r[n] + imm) >>> 0;
        needAlign(c, ad, 4);
        c.r[t] = LDw(c, ad);
        c.excl = ad;
      };
      return ins;
    }
    if (op1 & 2 || op2 & 2) {
      // LDRD/STRD
      const P = (hw1 >>> 8) & 1,
        U = (hw1 >>> 7) & 1,
        Wb = (hw1 >>> 5) & 1,
        L = (hw1 >>> 4) & 1,
        imm = (hw2 & 0xff) << 2;
      const off = U ? imm : -imm;
      ins.mn = L ? 'ldrd' : 'strd';
      ins.cls = L ? 'loadd' : 'stored';
      ins.n = 2;
      ins.wb = !!Wb;
      ins.ar = [n];
      ins.ops =
        REG[t] +
        ', ' +
        REG[t2] +
        ', [' +
        REG[n] +
        (P ? (imm || !U ? ', ' + simms(off) : '') + ']' + (Wb ? '!' : '') : '], ' + simms(off));
      if (n === 15 && L) {
        const ad = (((a + 4) & ~3) + off) >>> 0;
        ins.lit = ad;
        ins.ri = E;
        ins.wi = [t, t2];
        ins.x = (c) => {
          c.ea = ad;
          c.r[t] = c.mem.r32(ad);
          c.r[t2] = c.mem.r32((ad + 4) >>> 0);
        };
        return ins;
      }
      if (L) {
        ins.ri = [n];
        ins.wi = Wb ? [t, t2, n] : [t, t2];
      } else {
        ins.ri = [t, t2, n];
        ins.wi = Wb ? [n] : E;
      }
      ins.x = (c) => {
        const base = c.r[n],
          oa = (base + off) >>> 0,
          ad = P ? oa : base;
        c.ea = ad;
        needAlign(c, ad, 4);
        if (L) {
          c.r[t] = c.mem.r32(ad);
          c.r[t2] = c.mem.r32((ad + 4) >>> 0);
        } else {
          c.mem.w32(ad, c.r[t]);
          c.mem.w32((ad + 4) >>> 0, c.r[t2]);
        }
        if (Wb) c.r[n] = oa;
      };
      return ins;
    }
    if (op1 === 1 && op2 === 1 && (op3 === 0 || op3 === 1)) {
      // TBB/TBH
      const m = hw2 & 15,
        h = op3 === 1;
      ins.mn = h ? 'tbh' : 'tbb';
      ins.ops = '[' + REG[n] + ', ' + REG[m] + (h ? ', lsl #1' : '') + ']';
      ins.cls = 'tb';
      ins.br = 'tb';
      ins.ri = [n, m];
      ins.ar = [n, m];
      ins.x = (c) => {
        const ad = h ? (c.r[n] + (c.r[m] << 1)) >>> 0 : (c.r[n] + c.r[m]) >>> 0;
        c.ea = ad;
        const v = h ? c.mem.r16(ad) : c.mem.r8(ad);
        c.nextPC = (a + 4 + 2 * v) >>> 0;
        c.taken = true;
      };
      return ins;
    }
    // STREXB/H, STL*, STLEX* (op3 4/5: exclusive, 8-10: release, 12-14: release exclusive; byte/half/word)
    if (op1 === 1 && op3 & 0xc && op3 !== 7 && op3 !== 11 && op3 !== 15) {
      const L = op2 === 1,
        sz = op3 & 3,
        excl = op3 < 8 || op3 >= 12,
        bytes = 1 << sz,
        d = hw2 & 15,
        name = ['b', 'h', ''][sz];
      if (op2 > 1 || (op3 < 8 && sz > 1)) return undef(ins);
      ins.mem = ['b', 'h', 'w'][sz];
      ins.ar = [n];
      if (L) {
        ins.mn = (op3 < 8 ? 'ldrex' : excl ? 'ldaex' : 'lda') + name;
        ins.ops = REG[t] + ', [' + REG[n] + ']';
        ins.cls = 'load';
        ins.ri = [n];
        ins.wi = [t];
        ins.x = (c) => {
          const ad = c.r[n];
          needAlign(c, ad, bytes);
          c.r[t] = bytes === 4 ? LDw(c, ad) : bytes === 2 ? LDh(c, ad) : LDb(c, ad);
          if (excl) c.excl = ad;
        };
        return ins;
      }
      ins.mn = (op3 < 8 ? 'strex' : excl ? 'stlex' : 'stl') + name;
      ins.ops = (excl ? REG[d] + ', ' : '') + REG[t] + ', [' + REG[n] + ']';
      ins.cls = 'store';
      ins.ri = [t, n];
      ins.wi = excl ? [d] : E;
      ins.x = (c) => {
        const ad = c.r[n];
        needAlign(c, ad, bytes);
        if (excl) {
          const ok = c.excl === ad;
          c.excl = -1;
          c.r[d] = ok ? 0 : 1;
          if (!ok) {
            c.ea = ad;
            return;
          }
        }
        if (bytes === 4) STw(c, ad, c.r[t]);
        else if (bytes === 2) STh(c, ad, c.r[t]);
        else STb(c, ad, c.r[t]);
      };
      return ins;
    }
    return undef(ins);
  }

  // ---- data processing, shifted register
  function dpsr32(ins, hw1, hw2) {
    if (hw2 & 0x8000) return undef(ins, 'UNPREDICTABLE: bit 15 = 1'); // "(0)" in the ARM ARM; CSEL space in v8.1-M
    const op = (hw1 >>> 5) & 15,
      S = (hw1 >>> 4) & 1,
      n = hw1 & 15,
      d = (hw2 >>> 8) & 15,
      m = hw2 & 15;
    const imm5 = (((hw2 >>> 12) & 7) << 2) | ((hw2 >>> 6) & 3),
      type = (hw2 >>> 4) & 3;
    const [t, sn] = decImmShift(type, imm5);
    const sh = shStr(t, sn),
      s = S ? 's' : '';
    const R3 = (nm) => {
      ins.mn = nm + s + '.w';
      ins.ops = REG[d] + ', ' + REG[n] + ', ' + REG[m] + sh;
      ins.ri = [n, m];
      ins.wi = [d];
      ins.wf = !!S;
    };
    const needC = t === 4;
    switch (op) {
      case 0:
        if (d === 15 && S) {
          ins.mn = 'tst.w';
          ins.ops = REG[n] + ', ' + REG[m] + sh;
          ins.ri = [n, m];
          ins.wf = true;
          ins.x = (c) => {
            const v = shiftC(c.r[m], t, sn, c.C);
            nz(c, (c.r[n] & v) >>> 0);
            c.C = SC;
          };
          return ins;
        }
        R3('and');
        ins.x = (c) => {
          const v = shiftC(c.r[m], t, sn, c.C);
          const r = (c.r[n] & v) >>> 0;
          W(c, d, r);
          if (S) {
            nz(c, r);
            c.C = SC;
          }
        };
        return ins;
      case 1:
        R3('bic');
        ins.x = (c) => {
          const v = shiftC(c.r[m], t, sn, c.C);
          const r = (c.r[n] & ~v) >>> 0;
          W(c, d, r);
          if (S) {
            nz(c, r);
            c.C = SC;
          }
        };
        return ins;
      case 2:
        if (n === 15) {
          if (t === 0 && sn === 0) {
            ins.mn = 'mov' + s + '.w';
            ins.ops = REG[d] + ', ' + REG[m];
          } else if (t === 4) {
            ins.mn = 'rrx' + s;
            ins.ops = REG[d] + ', ' + REG[m];
          } else {
            ins.mn = SHN[t] + s + '.w';
            ins.ops = REG[d] + ', ' + REG[m] + ', #' + sn;
          }
          ins.ri = [m];
          ins.wi = [d];
          ins.wf = !!S;
          if (needC) ins.rf = true;
          ins.x = (c) => {
            const r = shiftC(c.r[m], t, sn, c.C);
            W(c, d, r);
            if (S) {
              nz(c, r);
              c.C = SC;
            }
          };
          return ins;
        }
        R3('orr');
        ins.x = (c) => {
          const v = shiftC(c.r[m], t, sn, c.C);
          const r = (c.r[n] | v) >>> 0;
          W(c, d, r);
          if (S) {
            nz(c, r);
            c.C = SC;
          }
        };
        return ins;
      case 3:
        if (n === 15) {
          ins.mn = 'mvn' + s + '.w';
          ins.ops = REG[d] + ', ' + REG[m] + sh;
          ins.ri = [m];
          ins.wi = [d];
          ins.wf = !!S;
          ins.x = (c) => {
            const r = ~shiftC(c.r[m], t, sn, c.C) >>> 0;
            W(c, d, r);
            if (S) {
              nz(c, r);
              c.C = SC;
            }
          };
          return ins;
        }
        R3('orn');
        ins.x = (c) => {
          const v = shiftC(c.r[m], t, sn, c.C);
          const r = (c.r[n] | ~v) >>> 0;
          W(c, d, r);
          if (S) {
            nz(c, r);
            c.C = SC;
          }
        };
        return ins;
      case 4:
        if (d === 15 && S) {
          ins.mn = 'teq.w';
          ins.ops = REG[n] + ', ' + REG[m] + sh;
          ins.ri = [n, m];
          ins.wf = true;
          ins.x = (c) => {
            const v = shiftC(c.r[m], t, sn, c.C);
            nz(c, (c.r[n] ^ v) >>> 0);
            c.C = SC;
          };
          return ins;
        }
        R3('eor');
        ins.x = (c) => {
          const v = shiftC(c.r[m], t, sn, c.C);
          const r = (c.r[n] ^ v) >>> 0;
          W(c, d, r);
          if (S) {
            nz(c, r);
            c.C = SC;
          }
        };
        return ins;
      case 6: {
        const tb = (hw2 >>> 5) & 1;
        if (S || hw2 & 0x10) return undef(ins);
        ins.mn = tb ? 'pkhtb' : 'pkhbt';
        // PKHTB with imm5 = 0 is ASR #32
        ins.ops = REG[d] + ', ' + REG[n] + ', ' + REG[m] + (tb ? ', asr #' + sn : imm5 ? ', lsl #' + imm5 : '');
        ins.ri = [n, m];
        ins.wi = [d];
        if (tb)
          ins.x = (c) => {
            const v = shiftC(c.r[m], 2, imm5 === 0 ? 32 : imm5, 0);
            c.r[d] = ((c.r[n] & 0xffff0000) | (v & 0xffff)) >>> 0;
          };
        else
          ins.x = (c) => {
            const v = shiftC(c.r[m], 0, imm5, 0);
            c.r[d] = ((c.r[n] & 0xffff) | (v & 0xffff0000)) >>> 0;
          };
        return ins;
      }
      case 8:
        if (d === 15 && S) {
          ins.mn = 'cmn.w';
          ins.ops = REG[n] + ', ' + REG[m] + sh;
          ins.ri = [n, m];
          ins.wf = true;
          ins.x = (c) => {
            adc(c, c.r[n], shiftC(c.r[m], t, sn, c.C), 0, true);
          };
          return ins;
        }
        R3('add');
        ins.x = (c) => {
          W(c, d, adc(c, c.r[n], shiftC(c.r[m], t, sn, c.C), 0, !!S));
        };
        return ins;
      case 10:
        R3('adc');
        ins.rf = true;
        ins.x = (c) => {
          W(c, d, adc(c, c.r[n], shiftC(c.r[m], t, sn, c.C), c.C, !!S));
        };
        return ins;
      case 11:
        R3('sbc');
        ins.rf = true;
        ins.x = (c) => {
          W(c, d, adc(c, c.r[n], ~shiftC(c.r[m], t, sn, c.C) >>> 0, c.C, !!S));
        };
        return ins;
      case 13:
        if (d === 15 && S) {
          ins.mn = 'cmp.w';
          ins.ops = REG[n] + ', ' + REG[m] + sh;
          ins.ri = [n, m];
          ins.wf = true;
          ins.x = (c) => {
            adc(c, c.r[n], ~shiftC(c.r[m], t, sn, c.C) >>> 0, 1, true);
          };
          return ins;
        }
        R3('sub');
        ins.x = (c) => {
          W(c, d, adc(c, c.r[n], ~shiftC(c.r[m], t, sn, c.C) >>> 0, 1, !!S));
        };
        return ins;
      case 14:
        R3('rsb');
        ins.x = (c) => {
          W(c, d, adc(c, ~c.r[n] >>> 0, shiftC(c.r[m], t, sn, c.C), 1, !!S));
        };
        return ins;
    }
    return undef(ins);
  }

  // ---- data processing, modified immediate
  function dpmi32(ins, hw1, hw2) {
    const i = (hw1 >>> 10) & 1,
      op = (hw1 >>> 5) & 15,
      S = (hw1 >>> 4) & 1,
      n = hw1 & 15;
    const imm12 = (i << 11) | (((hw2 >>> 12) & 7) << 8) | (hw2 & 0xff),
      d = (hw2 >>> 8) & 15;
    const imm = teImm(imm12),
      ic = TE_C,
      s = S ? 's' : '',
      is = imms(imm);
    const L = (nm, f) => {
      ins.mn = nm + s + '.w';
      ins.ops = REG[d] + ', ' + REG[n] + ', ' + is;
      ins.ri = [n];
      ins.wi = [d];
      ins.wf = !!S;
      ins.x = (c) => {
        const r = f(c.r[n]) >>> 0;
        W(c, d, r);
        if (S) {
          nz(c, r);
          if (ic >= 0) c.C = ic;
        }
      };
    };
    switch (op) {
      case 0:
        if (d === 15 && S) {
          ins.mn = 'tst.w';
          ins.ops = REG[n] + ', ' + is;
          ins.ri = [n];
          ins.wf = true;
          ins.x = (c) => {
            nz(c, (c.r[n] & imm) >>> 0);
            if (ic >= 0) c.C = ic;
          };
          return ins;
        }
        L('and', (v) => v & imm);
        return ins;
      case 1:
        L('bic', (v) => v & ~imm);
        return ins;
      case 2:
        if (n === 15) {
          ins.mn = 'mov' + s + '.w';
          ins.ops = REG[d] + ', ' + is;
          ins.wi = [d];
          ins.wf = !!S;
          ins.x = (c) => {
            W(c, d, imm);
            if (S) {
              nz(c, imm);
              if (ic >= 0) c.C = ic;
            }
          };
          return ins;
        }
        L('orr', (v) => v | imm);
        return ins;
      case 3:
        if (n === 15) {
          const v = ~imm >>> 0;
          ins.mn = 'mvn' + s + '.w';
          ins.ops = REG[d] + ', ' + is;
          ins.wi = [d];
          ins.wf = !!S;
          ins.x = (c) => {
            W(c, d, v);
            if (S) {
              nz(c, v);
              if (ic >= 0) c.C = ic;
            }
          };
          return ins;
        }
        L('orn', (v) => v | ~imm);
        return ins;
      case 4:
        if (d === 15 && S) {
          ins.mn = 'teq.w';
          ins.ops = REG[n] + ', ' + is;
          ins.ri = [n];
          ins.wf = true;
          ins.x = (c) => {
            nz(c, (c.r[n] ^ imm) >>> 0);
            if (ic >= 0) c.C = ic;
          };
          return ins;
        }
        L('eor', (v) => v ^ imm);
        return ins;
      case 8:
        if (d === 15 && S) {
          ins.mn = 'cmn.w';
          ins.ops = REG[n] + ', ' + is;
          ins.ri = [n];
          ins.wf = true;
          ins.x = (c) => {
            adc(c, c.r[n], imm, 0, true);
          };
          return ins;
        }
        ins.mn = 'add' + s + '.w';
        ins.ops = REG[d] + ', ' + REG[n] + ', ' + is;
        ins.ri = [n];
        ins.wi = [d];
        ins.wf = !!S;
        ins.x = (c) => {
          W(c, d, adc(c, c.r[n], imm, 0, !!S));
        };
        return ins;
      case 10:
        ins.mn = 'adc' + s + '.w';
        ins.ops = REG[d] + ', ' + REG[n] + ', ' + is;
        ins.ri = [n];
        ins.wi = [d];
        ins.wf = !!S;
        ins.rf = true;
        ins.x = (c) => {
          W(c, d, adc(c, c.r[n], imm, c.C, !!S));
        };
        return ins;
      case 11:
        ins.mn = 'sbc' + s + '.w';
        ins.ops = REG[d] + ', ' + REG[n] + ', ' + is;
        ins.ri = [n];
        ins.wi = [d];
        ins.wf = !!S;
        ins.rf = true;
        ins.x = (c) => {
          W(c, d, adc(c, c.r[n], ~imm >>> 0, c.C, !!S));
        };
        return ins;
      case 13:
        if (d === 15 && S) {
          ins.mn = 'cmp.w';
          ins.ops = REG[n] + ', ' + is;
          ins.ri = [n];
          ins.wf = true;
          ins.x = (c) => {
            adc(c, c.r[n], ~imm >>> 0, 1, true);
          };
          return ins;
        }
        ins.mn = 'sub' + s + '.w';
        ins.ops = REG[d] + ', ' + REG[n] + ', ' + is;
        ins.ri = [n];
        ins.wi = [d];
        ins.wf = !!S;
        ins.x = (c) => {
          W(c, d, adc(c, c.r[n], ~imm >>> 0, 1, !!S));
        };
        return ins;
      case 14:
        ins.mn = 'rsb' + s + '.w';
        ins.ops = REG[d] + ', ' + REG[n] + ', ' + is;
        ins.ri = [n];
        ins.wi = [d];
        ins.wf = !!S;
        ins.x = (c) => {
          W(c, d, adc(c, ~c.r[n] >>> 0, imm, 1, !!S));
        };
        return ins;
    }
    return undef(ins);
  }

  // ---- data processing, plain binary immediate
  function dppb32(ins, hw1, hw2, a) {
    const i = (hw1 >>> 10) & 1,
      op = (hw1 >>> 4) & 31,
      n = hw1 & 15;
    const imm3 = (hw2 >>> 12) & 7,
      d = (hw2 >>> 8) & 15,
      imm8 = hw2 & 0xff,
      imm2 = (hw2 >>> 6) & 3,
      lo5 = hw2 & 31;
    const imm12 = (i << 11) | (imm3 << 8) | imm8;
    switch (op) {
      case 0:
      case 10: {
        const sub = op === 10;
        if (n === 15) {
          const v = ((((a + 4) & ~3) >>> 0) + (sub ? -imm12 : imm12)) >>> 0;
          ins.mn = 'adr.w';
          ins.ops = REG[d] + ', ' + hx(v);
          ins.wi = [d];
          ins.x = (c) => {
            c.r[d] = v;
          };
          return ins;
        }
        ins.mn = sub ? 'subw' : 'addw';
        ins.ops = REG[d] + ', ' + REG[n] + ', #' + imm12;
        ins.ri = [n];
        ins.wi = [d];
        ins.x = sub
          ? (c) => {
              W(c, d, c.r[n] - imm12);
            }
          : (c) => {
              W(c, d, c.r[n] + imm12);
            };
        return ins;
      }
      case 4:
      case 12: {
        const imm16 = (n << 12) | (i << 11) | (imm3 << 8) | imm8;
        if (op === 4) {
          ins.mn = 'movw';
          ins.ops = REG[d] + ', #' + (imm16 < 1000 ? imm16 : hx(imm16));
          ins.wi = [d];
          ins.x = (c) => {
            c.r[d] = imm16;
          };
        } else {
          ins.mn = 'movt';
          ins.ops = REG[d] + ', #' + (imm16 < 1000 ? imm16 : hx(imm16));
          ins.ri = [d];
          ins.wi = [d];
          ins.x = (c) => {
            c.r[d] = ((c.r[d] & 0xffff) | (imm16 << 16)) >>> 0;
          };
        }
        return ins;
      }
      case 16:
      case 18:
      case 24:
      case 26: {
        const uns = op >= 24,
          shamt = (imm3 << 2) | imm2,
          shT = op === 18 || op === 26 ? 2 : 0;
        if ((op === 18 || op === 26) && shamt === 0) {
          // SSAT16/USAT16
          const sat = uns ? hw2 & 15 : (hw2 & 15) + 1;
          ins.mn = uns ? 'usat16' : 'ssat16';
          ins.ops = REG[d] + ', #' + sat + ', ' + REG[n];
          ins.ri = [n];
          ins.wi = [d];
          ins.x = (c) => {
            const v = c.r[n];
            const lo = uns ? usat(c, S16(v), sat) : ssat(c, S16(v), sat);
            const hi = uns ? usat(c, H16(v), sat) : ssat(c, H16(v), sat);
            c.r[d] = ((lo & 0xffff) | (hi << 16)) >>> 0;
          };
          return ins;
        }
        const sat = uns ? lo5 : lo5 + 1;
        ins.mn = uns ? 'usat' : 'ssat';
        ins.ops = REG[d] + ', #' + sat + ', ' + REG[n] + (shamt ? (shT ? ', asr #' : ', lsl #') + shamt : '');
        ins.ri = [n];
        ins.wi = [d];
        ins.x = (c) => {
          const v = shiftC(c.r[n], shT, shT === 2 && shamt === 0 ? 32 : shamt, c.C) | 0;
          c.r[d] = (uns ? usat(c, v, sat) : ssat(c, v, sat)) >>> 0;
        };
        return ins;
      }
      case 20:
      case 28: {
        const lsb = (imm3 << 2) | imm2,
          w = lo5 + 1,
          uns = op === 28;
        if (lsb + w > 32) return undef(ins, 'UNPREDICTABLE: lsb + width > 32');
        ins.mn = uns ? 'ubfx' : 'sbfx';
        ins.ops = REG[d] + ', ' + REG[n] + ', #' + lsb + ', #' + w;
        ins.ri = [n];
        ins.wi = [d];
        ins.x = uns
          ? (c) => {
              c.r[d] = w === 32 ? c.r[n] : (c.r[n] >>> lsb) & (2 ** w - 1);
            }
          : (c) => {
              c.r[d] = (((c.r[n] >>> lsb) << (32 - w)) >> (32 - w)) >>> 0;
            };
        return ins;
      }
      case 22: {
        const lsb = (imm3 << 2) | imm2,
          msb = lo5,
          w = msb - lsb + 1;
        if (w < 1) return undef(ins, 'UNPREDICTABLE: msb < lsb');
        const mask = (w >= 32 ? 0xffffffff : (2 ** w - 1) * 2 ** lsb) >>> 0;
        if (n === 15) {
          ins.mn = 'bfc';
          ins.ops = REG[d] + ', #' + lsb + ', #' + w;
          ins.ri = [d];
          ins.wi = [d];
          ins.x = (c) => {
            c.r[d] = (c.r[d] & ~mask) >>> 0;
          };
        } else {
          ins.mn = 'bfi';
          ins.ops = REG[d] + ', ' + REG[n] + ', #' + lsb + ', #' + w;
          ins.ri = [d, n];
          ins.wi = [d];
          ins.x = (c) => {
            c.r[d] = ((c.r[d] & ~mask) | ((c.r[n] << lsb) & mask)) >>> 0;
          };
        }
        return ins;
      }
    }
    return undef(ins);
  }

  // ---- branches and misc control
  function brmisc32(ins, hw1, hw2, a) {
    const op1 = (hw2 >>> 12) & 7,
      S = (hw1 >>> 10) & 1,
      J1 = (hw2 >>> 13) & 1,
      J2 = (hw2 >>> 11) & 1;
    if ((op1 & 5) === 0) {
      const op = (hw1 >>> 4) & 0x7f;
      if (((hw1 >>> 7) & 7) !== 7) {
        const cond = (hw1 >>> 6) & 15;
        const off = sx((S << 20) | (J2 << 19) | (J1 << 18) | ((hw1 & 0x3f) << 12) | ((hw2 & 0x7ff) << 1), 21);
        const tgt = (a + 4 + off) >>> 0;
        ins.mn = 'b' + CC[cond] + '.w';
        ins.ops = hx(tgt);
        ins.cls = 'branch';
        ins.br = 'b';
        ins.cond = cond;
        ins.target = tgt;
        ins.rf = true;
        ins.x = (c) => {
          if (condOK(c, cond)) {
            c.nextPC = tgt;
            c.taken = true;
          }
        };
        return ins;
      }
      if ((op & 0x7e) === 0x38) {
        // MSR
        const n = hw1 & 15,
          sysm = hw2 & 0xff,
          mask = (hw2 >>> 10) & 3;
        ins.mn = 'msr';
        // APSR, IAPSR, EAPSR, XPSR: mask<1> writes N, Z, C, V, Q, mask<0> GE
        ins.ops = sysName(sysm) + (sysm <= 3 ? ['', '_g', '_nzcvq', '_nzcvqg'][mask] : '') + ', ' + REG[n];
        ins.ri = [n];
        ins.wf = sysm <= 3;
        ins.x = (c) => {
          const v = c.r[n];
          if (sysm <= 3) {
            if (mask & 2) {
              c.N = v >>> 31;
              c.Z = (v >>> 30) & 1;
              c.C = (v >>> 29) & 1;
              c.V = (v >>> 28) & 1;
              c.Q = (v >>> 27) & 1;
            }
            if (mask & 1) c.GE = (v >>> 16) & 15;
          } else c.msr(sysm, v);
        };
        return ins;
      }
      if (op === 0x3a) {
        // hints; op1 (hw2<10:8>) != 0 would be CPS.W, UNDEFINED in M-profile. Unallocated hints execute as NOP.
        if (hw2 & 0x700) return undef(ins);
        const h = hw2 & 0xff;
        ins.mn = ['nop.w', 'yield.w', 'wfe.w', 'wfi.w', 'sev.w'][h] || ((h & 0xf0) === 0xf0 ? 'dbg' : 'hint.w');
        if (h > 4) ins.ops = '#' + ((h & 0xf0) === 0xf0 ? h & 15 : h);
        ins.cls = 'nop';
        ins.x =
          h === 2 || h === 3
            ? (c) => {
                c.sleep = h;
              }
            : (c) => {};
        return ins;
      }
      if (op === 0x3b) {
        const o = (hw2 >>> 4) & 15,
          opt = hw2 & 15;
        ins.mn = { 2: 'clrex', 4: 'dsb', 5: 'dmb', 6: 'isb' }[o];
        if (!ins.mn) return undef(ins);
        // every option behaves as SY on Cortex-M; the text keeps the encoded one
        if (o === 6) ins.ops = opt === 15 ? 'sy' : '#' + opt;
        else if (o >= 4) ins.ops = BARRIER[opt] || '#' + opt;
        ins.cls = 'alu';
        ins.x =
          o === 2
            ? (c) => {
                c.excl = -1;
              }
            : (c) => {};
        return ins;
      }
      if ((op & 0x7e) === 0x3e) {
        // MRS
        const d = (hw2 >>> 8) & 15,
          sysm = hw2 & 0xff;
        ins.mn = 'mrs';
        ins.ops = REG[d] + ', ' + sysName(sysm);
        ins.wi = [d];
        ins.rf = sysm <= 3;
        ins.x = (c) => {
          c.r[d] = sysm <= 7 ? ((sysm <= 3 ? c.apsr() : 0) | (sysm & 1 ? c.ipsr : 0)) >>> 0 : c.mrs(sysm);
        };
        return ins;
      }
      return undef(ins);
    }
    if ((op1 & 5) === 1 || (op1 & 5) === 5) {
      const I1 = ~(J1 ^ S) & 1,
        I2 = ~(J2 ^ S) & 1;
      const off = sx((S << 24) | (I1 << 23) | (I2 << 22) | ((hw1 & 0x3ff) << 12) | ((hw2 & 0x7ff) << 1), 25);
      const tgt = (a + 4 + off) >>> 0;
      if ((op1 & 5) === 1) {
        ins.mn = 'b.w';
        ins.ops = hx(tgt);
        ins.cls = 'branch';
        ins.br = 'b';
        ins.target = tgt;
        ins.x = (c) => {
          c.nextPC = tgt;
          c.taken = true;
        };
      } else {
        ins.mn = 'bl';
        ins.ops = hx(tgt);
        ins.cls = 'call';
        ins.br = 'bl';
        ins.target = tgt;
        ins.wi = [14];
        ins.x = (c) => {
          c.r[14] = (a + 4) | 1;
          c.nextPC = tgt;
          c.taken = true;
        };
      }
      return ins;
    }
    if ((op1 & 5) === 4 && hw2 & 1 && (hw1 & 0xff80) === 0xf000) return lob32(ins, hw1, hw2, a);
    return undef(ins, 'udf');
  }

  // ---- Armv8.1-M low-overhead loops (Cortex-M55/M85): DLS/WLS start a loop with LR = count, LE closes it.
  // The *TP forms are the tail-predicated variants for Helium: LR counts elements, LETP subtracts a vector's worth.
  /** FPSCR.LTPSIZE = sz (DLSTP/WLSTP: element size 0-3; LETP at loop end, LCTP: 4). */
  function setLtp(c, sz) {
    c.ltp = sz < 4 ? 16 >>> sz : 0;
    if (c.mve) c.fpscr = ((c.fpscr & ~0x70000) | (sz << 16)) >>> 0;
  }
  /** ExecuteFPCheck of DLSTP/WLSTP/LETP/LCTP (they are not FP instructions for the timing model). */
  function lobFpCheck(c) {
    if (c.fpca) return;
    c.fpCheck();
    if (c.exc) c.exc.fpUse(c);
  }
  /** LE without tail predication requires LTPSIZE = 4, otherwise UsageFault (INVSTATE). LTPSIZE reads as 4 without
   * an active FP context (Armv8.1-M LTPSIZE, ActiveFPState: CONTROL.FPCA = 0 with FPCCR.ASPEN = 1), e.g. in a
   * handler that interrupted a tail-predicated loop and has not used the FPU yet. */
  function ltpBad(c) {
    if (!c.mve || ((c.fpscr >>> 16) & 7) === 4 || (!c.fpca && !(c.exc && !c.exc.aspen))) return false;
    c.fault('UsageFault (INVSTATE): LE przy FPSCR.LTPSIZE ≠ 4 (pętla bez predykcji ogona) @' + hx(c.pc));
    return true;
  }
  function lob32(ins, hw1, hw2, a) {
    const n = hw1 & 15,
      lo = hw1 & 0x7f,
      label = !(hw2 & 0x2000),
      imm = (((hw2 >>> 1) & 0x3ff) << 2) | (((hw2 >>> 11) & 1) << 1),
      size = (lo >>> 4) & 3;
    const elems = (c) => c.ltp || 1;
    if (n === 15 && lo & 0x40) return undef(ins, 'UNPREDICTABLE: WLS/DLS z PC');
    if (n === 15) {
      if (!label) {
        if (lo !== 0x0f || (hw2 & 0x1ffe) !== 0) return undef(ins);
        ins.mn = 'lctp';
        ins.cls = 'nop';
        ins.x = (c) => {
          lobFpCheck(c);
          setLtp(c, 4);
        };
        return ins;
      }
      if (size === 3) return undef(ins);
      const tgt = (a + 4 - imm) >>> 0;
      ins.cls = 'branch';
      ins.target = tgt;
      if (size === 2) {
        // LE without LR: always loops back
        ins.mn = 'le';
        ins.ops = hx(tgt);
        ins.br = 'b';
        ins.x = (c) => {
          if (ltpBad(c)) return;
          c.nextPC = tgt;
          c.taken = true;
        };
        return ins;
      }
      const tp = size === 1;
      ins.mn = tp ? 'letp' : 'le';
      ins.ops = 'lr, ' + hx(tgt);
      ins.br = 'cb';
      ins.ri = [14];
      ins.wi = [14];
      ins.x = (c) => {
        if (tp) lobFpCheck(c);
        else if (ltpBad(c)) return;
        const step = tp ? elems(c) : 1;
        if (c.r[14] > step) {
          c.r[14] = (c.r[14] - step) >>> 0;
          c.nextPC = tgt;
          c.taken = true;
        } else if (tp) setLtp(c, 4);
      };
      return ins;
    }
    if (n === 13) return undef(ins);
    const wls = (lo & 0x70) === 0x40,
      tp = !(lo & 0x40);
    if (!wls && !tp) return undef(ins);
    const sfx = tp ? '.' + [8, 16, 32, 64][size] : '';
    ins.ri = [n];
    ins.wi = [14];
    if (!label) {
      if ((hw2 & 0x1ffe) !== 0) return undef(ins);
      ins.mn = (tp ? 'dlstp' : 'dls') + sfx;
      ins.ops = 'lr, ' + REG[n];
      // DLS leaves FPSCR.LTPSIZE as it is, DLSTP sets it to the element size
      ins.x = tp
        ? (c) => {
            c.r[14] = c.r[n];
            lobFpCheck(c);
            setLtp(c, size);
          }
        : (c) => {
            c.r[14] = c.r[n];
          };
      return ins;
    }
    const tgt = (a + 4 + imm) >>> 0;
    ins.mn = (tp ? 'wlstp' : 'wls') + sfx;
    ins.ops = 'lr, ' + REG[n] + ', ' + hx(tgt);
    ins.cls = 'branch';
    ins.br = 'cb';
    ins.target = tgt;
    ins.x = (c) => {
      if (c.r[n] === 0) {
        c.nextPC = tgt;
        c.taken = true;
      } else {
        c.r[14] = c.r[n];
        if (tp) {
          lobFpCheck(c);
          setLtp(c, size);
        }
      }
    };
    return ins;
  }
  // DMB/DSB options (all act as SY on Cortex-M)
  const BARRIER = {
    15: 'sy',
    14: 'st',
    13: 'ld',
    11: 'ish',
    10: 'ishst',
    9: 'ishld',
    7: 'nsh',
    6: 'nshst',
    5: 'nshld',
    3: 'osh',
    2: 'oshst',
    1: 'oshld',
  };
  function sysName(s) {
    return (
      {
        0: 'apsr',
        1: 'iapsr',
        2: 'eapsr',
        3: 'xpsr',
        5: 'ipsr',
        6: 'epsr',
        7: 'iepsr',
        8: 'msp',
        9: 'psp',
        16: 'primask',
        17: 'basepri',
        18: 'basepri_max',
        19: 'faultmask',
        20: 'control',
        10: 'msplim',
        11: 'psplim',
        0x88: 'msp_ns',
        0x89: 'psp_ns',
        0x8a: 'msplim_ns',
        0x8b: 'psplim_ns',
        0x90: 'primask_ns',
        0x91: 'basepri_ns',
        0x93: 'faultmask_ns',
        0x94: 'control_ns',
        0x98: 'sp_ns',
      }[s] || 'sys' + s
    );
  }

  // ---- load/store single (32-bit)
  function ls32(ins, hw1, hw2, a) {
    const Sg = (hw1 >>> 8) & 1,
      A = (hw1 >>> 7) & 1,
      size = (hw1 >>> 5) & 3,
      L = (hw1 >>> 4) & 1,
      n = hw1 & 15,
      t = (hw2 >>> 12) & 15;
    if (size === 3) return undef(ins);
    if (Sg && !L) return undef(ins);
    const kind = L
      ? Sg
        ? size === 0
          ? 'sb'
          : size === 1
            ? 'sh'
            : null
        : size === 0
          ? 'b'
          : size === 1
            ? 'h'
            : 'w'
      : size === 0
        ? 'b'
        : size === 1
          ? 'h'
          : 'w';
    if (!kind) return undef(ins);
    // preload hints: byte loads to PC are PLD/PLI, halfword loads to PC unallocated memory hints (NOP); the forms
    // with writeback and LDRBT/LDRHT to PC are UNPREDICTABLE
    if (L && t === 15 && kind !== 'w') {
      const imm8 = hw2 & 0xff;
      let addr = null;
      if (n === 15) addr = '[pc, #' + (A ? '' : '-') + (hw2 & 0xfff) + ']';
      else if (A) addr = '[' + REG[n] + (hw2 & 0xfff ? ', #' + (hw2 & 0xfff) : '') + ']';
      else if ((hw2 & 0xf00) === 0xc00) addr = '[' + REG[n] + ', #-' + imm8 + ']';
      else if (!(hw2 & 0xfc0))
        addr = '[' + REG[n] + ', ' + REG[hw2 & 15] + ((hw2 >>> 4) & 3 ? ', lsl #' + ((hw2 >>> 4) & 3) : '') + ']';
      if (addr === null) return undef(ins, 'UNPREDICTABLE: ładowanie do PC');
      ins.mn = kind === 'b' ? 'pld' : kind === 'sb' ? 'pli' : 'nop.w';
      ins.ops = kind === 'b' || kind === 'sb' ? addr : '';
      ins.cls = 'nop';
      ins.x = (c) => {};
      return ins;
    }
    const nm = (L ? 'ldr' : 'str') + (kind === 'w' ? '' : kind);
    const ld = { w: LDw, h: LDh, b: LDb, sh: LDsh, sb: LDsb }[kind],
      st = { w: STw, h: STh, b: STb }[kind];
    ins.mem = kind;
    ins.cls = L ? 'load' : 'store';
    if (L && t === 15) {
      ins.br = 'ldrpc';
    }
    if (n === 15) {
      // literal
      if (!L) return undef(ins);
      const U = A,
        imm = hw2 & 0xfff,
        ad = ((((a + 4) & ~3) >>> 0) + (U ? imm : -imm)) >>> 0;
      ins.mn = nm + '.w';
      ins.ops = REG[t] + ', [pc, #' + (U ? '' : '-') + imm + ']';
      ins.lit = ad;
      ins.wi = [t];
      ins.x = (c) => {
        LW(c, t, ld(c, ad));
      };
      return ins;
    }
    if (A) {
      // imm12
      const imm = hw2 & 0xfff;
      ins.mn = nm + '.w';
      ins.ops = REG[t] + ', [' + REG[n] + (imm ? ', #' + imm : '') + ']';
      ins.ar = [n];
      if (L) {
        ins.ri = [n];
        ins.wi = [t];
        ins.x = (c) => {
          LW(c, t, ld(c, (c.r[n] + imm) >>> 0));
        };
      } else {
        ins.ri = [t, n];
        ins.x = (c) => {
          st(c, (c.r[n] + imm) >>> 0, c.r[t]);
        };
      }
      return ins;
    }
    if (hw2 & 0x800) {
      // imm8 with P/U/W; P = 0 with W = 0 is UNDEFINED
      const P = (hw2 >>> 10) & 1,
        U = (hw2 >>> 9) & 1,
        Wb = (hw2 >>> 8) & 1,
        imm = hw2 & 0xff,
        off = U ? imm : -imm;
      if (!P && !Wb) return undef(ins);
      const T = P && U && !Wb;
      ins.mn = nm + (T ? 't' : '');
      ins.ar = [n];
      ins.wb = !!Wb;
      ins.ops =
        REG[t] +
        ', [' +
        REG[n] +
        (P ? (imm || !U ? ', ' + simms(off) : '') + ']' + (Wb ? '!' : '') : '], ' + simms(off));
      if (L) {
        ins.ri = [n];
        ins.wi = Wb ? [t, n] : [t];
        ins.x = (c) => {
          const b = c.r[n],
            oa = (b + off) >>> 0;
          const v = ld(c, P ? oa : b);
          if (Wb) c.r[n] = oa;
          LW(c, t, v);
        };
      } else {
        ins.ri = [t, n];
        ins.wi = Wb ? [n] : E;
        ins.x = (c) => {
          const b = c.r[n],
            oa = (b + off) >>> 0;
          st(c, P ? oa : b, c.r[t]);
          if (Wb) c.r[n] = oa;
        };
      }
      return ins;
    }
    if (((hw2 >>> 6) & 63) === 0) {
      // register offset
      const m = hw2 & 15,
        sh = (hw2 >>> 4) & 3;
      ins.mn = nm + '.w';
      ins.ops = REG[t] + ', [' + REG[n] + ', ' + REG[m] + (sh ? ', lsl #' + sh : '') + ']';
      ins.ar = [n, m];
      ins.regoff = true;
      if (L) {
        ins.ri = [n, m];
        ins.wi = [t];
        ins.x = (c) => {
          LW(c, t, ld(c, (c.r[n] + (c.r[m] << sh)) >>> 0));
        };
      } else {
        ins.ri = [t, n, m];
        ins.x = (c) => {
          st(c, (c.r[n] + (c.r[m] << sh)) >>> 0, c.r[t]);
        };
      }
      return ins;
    }
    return undef(ins);
  }

  // ---- data processing (register): shifts, extends, parallel, misc
  function dpr32(ins, hw1, hw2) {
    const op1 = (hw1 >>> 4) & 15,
      n = hw1 & 15,
      d = (hw2 >>> 8) & 15,
      op2 = (hw2 >>> 4) & 15,
      m = hw2 & 15;
    if (((hw2 >>> 12) & 15) !== 15) return undef(ins);
    if ((op1 & 8) === 0 && op2 === 0) {
      // shift by register
      const t = (op1 >>> 1) & 3,
        S = op1 & 1;
      ins.mn = SHN[t] + (S ? 's' : '') + '.w';
      ins.ops = REG[d] + ', ' + REG[n] + ', ' + REG[m];
      ins.ri = [n, m];
      ins.wi = [d];
      ins.wf = !!S;
      ins.x = (c) => {
        const r = shiftC(c.r[n], t, c.r[m] & 0xff, c.C);
        W(c, d, r);
        if (S) {
          nz(c, r);
          c.C = SC;
        }
      };
      return ins;
    }
    if ((op1 & 8) === 0 && op2 & 8) {
      // extend (+add)
      const rot = (op2 & 3) * 8,
        kind = op1 & 7;
      if (kind > 5) return undef(ins);
      const base = ['sxth', 'uxth', 'sxtb16', 'uxtb16', 'sxtb', 'uxtb'][kind];
      const add = n !== 15;
      ins.mn = add ? base.replace('xt', 'xta') : base + (kind === 2 || kind === 3 ? '' : '.w');
      ins.ops = REG[d] + ', ' + (add ? REG[n] + ', ' : '') + REG[m] + (rot ? ', ror #' + rot : '');
      ins.ri = add ? [n, m] : [m];
      ins.wi = [d];
      const ext = [(v) => S16(v), (v) => v & 0xffff, null, null, (v) => S8(v), (v) => v & 0xff][kind];
      if (kind === 2 || kind === 3) {
        const sg = kind === 2;
        ins.x = (c) => {
          const v = ror(c.r[m], rot);
          const b0 = sg ? S8(v) : v & 0xff,
            b2 = sg ? S8(v >>> 16) : (v >>> 16) & 0xff;
          const rn = add ? c.r[n] : 0;
          const lo = ((rn & 0xffff) + b0) & 0xffff,
            hi = ((rn >>> 16) + b2) & 0xffff;
          c.r[d] = (lo | (hi << 16)) >>> 0;
        };
      } else
        ins.x = (c) => {
          const v = ext(ror(c.r[m], rot));
          c.r[d] = ((add ? c.r[n] : 0) + v) >>> 0;
        };
      return ins;
    }
    if (op1 & 8 && (op2 & 8) === 0) return par32(ins, hw1, hw2);
    if ((op1 & 0xc) === 8 && (op2 & 0xc) === 8) {
      const o1 = op1 & 3,
        o2 = op2 & 3;
      if (o1 & 1 && n !== m) return undef(ins, 'UNPREDICTABLE: dwa różne pola Rm');
      ins.ri = [n, m];
      ins.wi = [d];
      if (o1 === 0) {
        const nm = ['qadd', 'qdadd', 'qsub', 'qdsub'][o2];
        ins.mn = nm;
        ins.ops = REG[d] + ', ' + REG[m] + ', ' + REG[n];
        ins.x = (c) => {
          let rn = c.r[n] | 0;
          if (o2 & 1) rn = ssat(c, rn * 2, 32);
          const r = o2 & 2 ? (c.r[m] | 0) - rn : (c.r[m] | 0) + rn;
          c.r[d] = ssat(c, r, 32) >>> 0;
        };
        return ins;
      }
      if (o1 === 1) {
        ins.mn = ['rev.w', 'rev16.w', 'rbit', 'revsh.w'][o2];
        ins.ops = REG[d] + ', ' + REG[m];
        ins.ri = [m];
        ins.x = [
          (c) => {
            const v = c.r[m];
            c.r[d] = (((v & 0xff) << 24) | ((v & 0xff00) << 8) | ((v >>> 8) & 0xff00) | (v >>> 24)) >>> 0;
          },
          (c) => {
            const v = c.r[m];
            c.r[d] = (((v & 0x00ff00ff) << 8) | ((v >>> 8) & 0x00ff00ff)) >>> 0;
          },
          (c) => {
            let v = c.r[m],
              r = 0;
            for (let i = 0; i < 32; i++) {
              r = (r << 1) | (v & 1);
              v >>>= 1;
            }
            c.r[d] = r >>> 0;
          },
          (c) => {
            const v = c.r[m];
            c.r[d] = ((S8(v) << 8) | ((v >>> 8) & 0xff)) >>> 0;
          },
        ][o2];
        return ins;
      }
      if (o1 === 2 && o2 === 0) {
        ins.mn = 'sel';
        ins.ops = REG[d] + ', ' + REG[n] + ', ' + REG[m];
        ins.rf = true;
        ins.x = (c) => {
          const a = c.r[n],
            b = c.r[m];
          let r = 0;
          for (let i = 0; i < 4; i++) {
            const sel = (c.GE >>> i) & 1;
            r |= (((sel ? a : b) >>> (8 * i)) & 0xff) << (8 * i);
          }
          c.r[d] = r >>> 0;
        };
        return ins;
      }
      if (o1 === 3 && o2 === 0) {
        ins.mn = 'clz';
        ins.ops = REG[d] + ', ' + REG[m];
        ins.ri = [m];
        ins.x = (c) => {
          c.r[d] = Math.clz32(c.r[m]);
        };
        return ins;
      }
    }
    return undef(ins);
  }

  // parallel add/sub (signed/unsigned, plain/Q/H)
  function par32(ins, hw1, hw2) {
    const op1 = (hw1 >>> 4) & 7,
      n = hw1 & 15,
      d = (hw2 >>> 8) & 15,
      U = (hw2 >>> 6) & 1,
      mode = (hw2 >>> 4) & 3,
      m = hw2 & 15;
    const ops = { 1: 'add16', 2: 'asx', 6: 'sax', 5: 'sub16', 0: 'add8', 4: 'sub8' };
    if (!(op1 in ops) || mode === 3) return undef(ins);
    const pre = U ? 'u' : 's',
      mpre = ['', 'q', 'h'][mode];
    ins.mn = (mode === 0 ? pre : U ? 'u' + mpre : mpre === 'h' ? 'sh' : 'q') + ops[op1];
    ins.ops = REG[d] + ', ' + REG[n] + ', ' + REG[m];
    ins.ri = [n, m];
    ins.wi = [d];
    const is8 = op1 === 0 || op1 === 4;
    const lanes = is8 ? 4 : 2,
      bits = is8 ? 8 : 16,
      mask = is8 ? 0xff : 0xffff;
    const get = (v, i) => {
      const x = (v >>> (bits * i)) & mask;
      return U ? x : (x << (32 - bits)) >> (32 - bits);
    };
    ins.x = (c) => {
      const a = c.r[n],
        b = c.r[m];
      let res = 0,
        ge = 0;
      for (let i = 0; i < lanes; i++) {
        let r;
        const x = get(a, i);
        let y;
        if (op1 === 2) {
          y = get(b, 1 - i);
          r = i === 0 ? x - y : x + y;
        } // ASX: lo = a.lo - b.hi, hi = a.hi + b.lo
        else if (op1 === 6) {
          y = get(b, 1 - i);
          r = i === 0 ? x + y : x - y;
        } // SAX: lo = a.lo + b.hi, hi = a.hi - b.lo
        else {
          y = get(b, i);
          r = op1 === 1 || op1 === 0 ? x + y : x - y;
        }
        let o;
        if (mode === 1) o = U ? usatQ(r, bits) : ssatQ(r, bits);
        else if (mode === 2) o = Math.floor(r / 2);
        else {
          o = r;
          const isAdd = op1 === 1 || op1 === 0 || (op1 === 2 && i === 1) || (op1 === 6 && i === 0);
          let g;
          if (U) g = isAdd ? r >= 1 << bits : r >= 0;
          else g = r >= 0;
          if (g) ge |= is8 ? 1 << i : 3 << (2 * i);
        }
        res |= (o & mask) << (bits * i);
      }
      c.r[d] = res >>> 0;
      if (mode === 0) c.GE = ge;
    };
    if (mode === 0) ins.wf = true;
    return ins;
  }

  // ---- multiply, MAC, DSP multiply
  function mul32(ins, hw1, hw2) {
    const op1 = (hw1 >>> 4) & 7,
      n = hw1 & 15,
      ra = (hw2 >>> 12) & 15,
      d = (hw2 >>> 8) & 15,
      op2 = (hw2 >>> 4) & 3,
      m = hw2 & 15;
    if (hw2 & 0xc0) return undef(ins);
    ins.cls = 'mul';
    ins.wi = [d];
    const acc = ra !== 15;
    ins.ri = acc ? [n, m, ra] : [n, m];
    const R3 = REG[d] + ', ' + REG[n] + ', ' + REG[m],
      R4 = R3 + ', ' + REG[ra];
    switch (op1) {
      case 0:
        if (op2 === 0) {
          if (acc) {
            ins.mn = 'mla';
            ins.ops = R4;
            ins.x = (c) => {
              c.r[d] = (Math.imul(c.r[n], c.r[m]) + c.r[ra]) >>> 0;
            };
          } else {
            ins.mn = 'mul.w';
            ins.ops = R3;
            ins.x = (c) => {
              c.r[d] = Math.imul(c.r[n], c.r[m]) >>> 0;
            };
          }
          return ins;
        }
        if (op2 === 1) {
          ins.mn = 'mls';
          ins.ops = R4;
          ins.ri = [n, m, ra];
          ins.x = (c) => {
            c.r[d] = (c.r[ra] - Math.imul(c.r[n], c.r[m])) >>> 0;
          };
          return ins;
        }
        break;
      case 1: {
        const nh = (op2 >>> 1) & 1,
          mh = op2 & 1,
          xy = (nh ? 't' : 'b') + (mh ? 't' : 'b');
        const g = (v, h) => (h ? H16(v) : S16(v));
        if (acc) {
          ins.mn = 'smla' + xy;
          ins.ops = R4;
          ins.x = (c) => {
            const r = g(c.r[n], nh) * g(c.r[m], mh) + (c.r[ra] | 0);
            if (r > 2147483647 || r < -2147483648) c.Q = 1;
            c.r[d] = r >>> 0;
          };
        } else {
          ins.mn = 'smul' + xy;
          ins.ops = R3;
          ins.x = (c) => {
            c.r[d] = (g(c.r[n], nh) * g(c.r[m], mh)) >>> 0;
          };
        }
        return ins;
      }
      case 2:
      case 4: {
        if (op2 > 1) break;
        const X = op2 & 1,
          sub = op1 === 4;
        ins.mn = (acc ? (sub ? 'smlsd' : 'smlad') : sub ? 'smusd' : 'smuad') + (X ? 'x' : '');
        ins.ops = acc ? R4 : R3;
        ins.cls = 'mac';
        ins.x = (c) => {
          const a = c.r[n],
            b = X ? ror(c.r[m], 16) : c.r[m];
          const p1 = S16(a) * S16(b),
            p2 = H16(a) * H16(b);
          const r = (sub ? p1 - p2 : p1 + p2) + (acc ? c.r[ra] | 0 : 0);
          if (r > 2147483647 || r < -2147483648) c.Q = 1;
          c.r[d] = r >>> 0;
        };
        return ins;
      }
      case 3: {
        if (op2 > 1) break;
        const mh = op2 & 1;
        ins.mn = (acc ? 'smlaw' : 'smulw') + (mh ? 't' : 'b');
        ins.ops = acc ? R4 : R3;
        ins.x = (c) => {
          const p = (c.r[n] | 0) * (mh ? H16(c.r[m]) : S16(c.r[m]));
          let r = Math.floor(p / 65536);
          if (acc) {
            r += c.r[ra] | 0;
            if (r > 2147483647 || r < -2147483648) c.Q = 1;
          }
          c.r[d] = r >>> 0;
        };
        return ins;
      }
      case 5:
      case 6: {
        if (op2 > 1) break;
        const R = op2 & 1,
          sub = op1 === 6;
        ins.mn = (sub ? 'smmls' : acc ? 'smmla' : 'smmul') + (R ? 'r' : '');
        ins.ops = acc || sub ? R4 : R3;
        ins.x = (c) => {
          smul64(c.r[n], c.r[m]);
          let h = HI,
            l = LO;
          if (acc || sub) {
            const ah = c.r[ra];
            if (sub) {
              const nl = (~l + 1) >>> 0;
              const nh2 = (~h + (l === 0 ? 1 : 0)) >>> 0;
              add64(ah, 0, nh2, nl);
            } else add64(ah, 0, h, l);
            h = HI;
            l = LO;
          }
          if (R) {
            add64(h, l, 0, 0x80000000);
            h = HI;
          }
          c.r[d] = h >>> 0;
        };
        return ins;
      }
      case 7:
        if (op2 === 0) {
          ins.mn = acc ? 'usada8' : 'usad8';
          ins.ops = acc ? R4 : R3;
          ins.x = (c) => {
            const a = c.r[n],
              b = c.r[m];
            let s = 0;
            for (let i = 0; i < 4; i++) s += Math.abs(((a >>> (8 * i)) & 0xff) - ((b >>> (8 * i)) & 0xff));
            c.r[d] = (s + (acc ? c.r[ra] : 0)) >>> 0;
          };
          return ins;
        }
    }
    return undef(ins);
  }

  function lmul32(ins, hw1, hw2) {
    const op1 = (hw1 >>> 4) & 7,
      n = hw1 & 15,
      lo = (hw2 >>> 12) & 15,
      hi = (hw2 >>> 8) & 15,
      op2 = (hw2 >>> 4) & 15,
      m = hw2 & 15;
    const R4 = REG[lo] + ', ' + REG[hi] + ', ' + REG[n] + ', ' + REG[m];
    ins.cls = 'mul';
    if (op1 === 1 && op2 === 15) {
      ins.mn = 'sdiv';
      ins.ops = REG[hi] + ', ' + REG[n] + ', ' + REG[m];
      ins.cls = 'div';
      ins.ri = [n, m];
      ins.wi = [hi];
      // operands for the timing model are taken before Rd is written (Rd may be Rn); INT_MIN / -1 = 0x80000000
      ins.x = (c) => {
        const a = c.r[n] | 0,
          b = c.r[m] | 0;
        if (b === 0 && c.ccr & 0x10) return c.div0();
        c.divA = a;
        c.divB = b;
        c.r[hi] = b === 0 ? 0 : ((a / b) | 0) >>> 0;
      };
      return ins;
    }
    if (op1 === 3 && op2 === 15) {
      ins.mn = 'udiv';
      ins.ops = REG[hi] + ', ' + REG[n] + ', ' + REG[m];
      ins.cls = 'div';
      ins.ri = [n, m];
      ins.wi = [hi];
      ins.x = (c) => {
        const a = c.r[n],
          b = c.r[m];
        if (b === 0 && c.ccr & 0x10) return c.div0();
        c.divA = a;
        c.divB = b;
        c.r[hi] = b === 0 ? 0 : Math.floor(a / b) >>> 0;
      };
      return ins;
    }
    ins.wi = [lo, hi];
    if (op1 === 0 && op2 === 0) {
      ins.mn = 'smull';
      ins.ops = R4;
      ins.ri = [n, m];
      ins.x = (c) => {
        c.mulA = c.r[n] | 0;
        c.mulB = c.r[m] | 0;
        smul64(c.r[n], c.r[m]);
        c.r[lo] = LO;
        c.r[hi] = HI;
      };
      return ins;
    }
    if (op1 === 2 && op2 === 0) {
      ins.mn = 'umull';
      ins.ops = R4;
      ins.ri = [n, m];
      ins.x = (c) => {
        c.mulA = c.r[n];
        c.mulB = c.r[m];
        umul64(c.r[n], c.r[m]);
        c.r[lo] = LO;
        c.r[hi] = HI;
      };
      return ins;
    }
    ins.ri = [n, m, lo, hi];
    if (op1 === 4 && op2 === 0) {
      ins.mn = 'smlal';
      ins.ops = R4;
      ins.cls = 'mac';
      ins.x = (c) => {
        c.mulA = c.r[n] | 0;
        c.mulB = c.r[m] | 0;
        smul64(c.r[n], c.r[m]);
        add64(c.r[hi], c.r[lo], HI, LO);
        c.r[lo] = LO;
        c.r[hi] = HI;
      };
      return ins;
    }
    if (op1 === 6 && op2 === 0) {
      ins.mn = 'umlal';
      ins.ops = R4;
      ins.cls = 'mac';
      ins.x = (c) => {
        c.mulA = c.r[n];
        c.mulB = c.r[m];
        umul64(c.r[n], c.r[m]);
        add64(c.r[hi], c.r[lo], HI, LO);
        c.r[lo] = LO;
        c.r[hi] = HI;
      };
      return ins;
    }
    if (op1 === 6 && op2 === 6) {
      ins.mn = 'umaal';
      ins.ops = R4;
      ins.cls = 'mac';
      ins.x = (c) => {
        umul64(c.r[n], c.r[m]);
        add64(HI, LO, 0, c.r[lo]);
        add64(HI, LO, 0, c.r[hi]);
        c.r[lo] = LO;
        c.r[hi] = HI;
      };
      return ins;
    }
    if (op1 === 4 && (op2 & 0xc) === 8) {
      const nh = (op2 >>> 1) & 1,
        mh = op2 & 1;
      ins.mn = 'smlal' + (nh ? 't' : 'b') + (mh ? 't' : 'b');
      ins.ops = R4;
      ins.cls = 'mac';
      ins.x = (c) => {
        const p = (nh ? H16(c.r[n]) : S16(c.r[n])) * (mh ? H16(c.r[m]) : S16(c.r[m]));
        add64(c.r[hi], c.r[lo], p < 0 ? 0xffffffff : 0, p >>> 0);
        c.r[lo] = LO;
        c.r[hi] = HI;
      };
      return ins;
    }
    if ((op1 === 4 || op1 === 5) && (op2 & 0xe) === 0xc) {
      const X = op2 & 1,
        sub = op1 === 5;
      ins.mn = (sub ? 'smlsld' : 'smlald') + (X ? 'x' : '');
      ins.ops = R4;
      ins.cls = 'mac';
      ins.x = (c) => {
        const a = c.r[n],
          b = X ? ror(c.r[m], 16) : c.r[m];
        const p = sub ? S16(a) * S16(b) - H16(a) * H16(b) : S16(a) * S16(b) + H16(a) * H16(b);
        add64(c.r[hi], c.r[lo], p < 0 ? 0xffffffff : 0, p >>> 0);
        c.r[lo] = LO;
        c.r[hi] = HI;
      };
      return ins;
    }
    return undef(ins);
  }

  // ================================================================ FP (FPv4-SP / FPv5)
  // Cortex-M FPUs have 16 double registers: an encoding naming D16-D31 is UNDEFINED
  const HIGH_D = /\bd(1[6-9]|2\d|3[01])\b/;
  function cop32(ins, hw1, hw2, a) {
    // VLLDM/VLSTM (lazy FP state of the Secure state) are UNDEFINED without the Security Extension
    if ((hw1 & 0xffe0) === 0xec20 && (hw2 & 0x0e00) === 0x0a00)
      return undef(ins, (hw1 & 0x10 ? 'vlldm ' : 'vlstm ') + REG[hw1 & 15] + ': ' + NEED.sec);
    const r = fpCop(ins, hw1, hw2, a);
    if (r.cls === 'undef' || !HIGH_D.test(r.ops)) return r;
    return undef(new Ins(a, 4, ins.raw), r.mn + ' ' + r.ops + ': rejestrów D16-D31 nie ma w Cortex-M');
  }
  function fpCop(ins, hw1, hw2, a) {
    const cp = (hw2 >>> 9) & 7;
    if (cp !== 5) return undef(ins, 'koprocesor');
    if (hw1 >>> 12 === 0xf) return fpV8(ins, hw1, hw2);
    const b118 = (hw1 >>> 8) & 15;
    if (b118 === 0xe) {
      if (hw2 & 0x10) return fpXfer32(ins, hw1, hw2);
      return fpDP(ins, hw1, hw2);
    }
    if ((hw1 & 0x0fe0) === 0x0c40) return (hw2 & 0xd0) === 0x10 ? fpXfer64(ins, hw1, hw2) : undef(ins);
    if ((b118 & 0xe) === 0xc) return fpLS(ins, hw1, hw2, a);
    return undef(ins);
  }

  function fpXfer64(ins, hw1, hw2) {
    const toCore = (hw1 >>> 4) & 1,
      t2 = hw1 & 15,
      t = (hw2 >>> 12) & 15,
      dbl = (hw2 >>> 8) & 1,
      M = (hw2 >>> 5) & 1,
      vm = hw2 & 15;
    const s0 = dbl ? ((M << 4) | vm) * 2 : (vm << 1) | M;
    const dn = dbl ? 'd' + ((M << 4) | vm) : sname(s0) + ', ' + sname(s0 + 1);
    ins.mn = 'vmov';
    ins.cls = 'fpxfer2';
    if (toCore) {
      ins.ops = REG[t] + ', ' + REG[t2] + ', ' + dn;
      ins.rs = [s0, s0 + 1];
      ins.wi = [t, t2];
      ins.x = (c) => {
        c.r[t] = c.s[s0];
        c.r[t2] = c.s[s0 + 1];
      };
    } else {
      ins.ops = dn + ', ' + REG[t] + ', ' + REG[t2];
      ins.ri = [t, t2];
      ins.ws = [s0, s0 + 1];
      ins.x = (c) => {
        c.s[s0] = c.r[t];
        c.s[s0 + 1] = c.r[t2];
      };
    }
    return ins;
  }

  function fpXfer32(ins, hw1, hw2) {
    const A = (hw1 >>> 5) & 7,
      L = (hw1 >>> 4) & 1,
      vn = hw1 & 15,
      t = (hw2 >>> 12) & 15,
      C = (hw2 >>> 8) & 1,
      N = (hw2 >>> 7) & 1;
    if (!C && A === 0) {
      const sn = (vn << 1) | N;
      ins.mn = 'vmov';
      ins.cls = 'fpxfer';
      if (L) {
        ins.ops = REG[t] + ', ' + sname(sn);
        ins.rs = [sn];
        ins.wi = [t];
        ins.x = (c) => {
          c.r[t] = c.s[sn];
        };
      } else {
        ins.ops = sname(sn) + ', ' + REG[t];
        ins.ri = [t];
        ins.ws = [sn];
        ins.x = (c) => {
          c.s[sn] = c.r[t];
        };
      }
      return ins;
    }
    if (!C && A === 7) {
      if (vn !== 1) return undef(ins, 'vmrs/vmsr'); // FPSCR_nzcvqc, VPR, P0: mve.js
      if (L) {
        ins.mn = 'vmrs';
        ins.cls = 'fpflag';
        if (t === 15) {
          ins.ops = 'APSR_nzcv, fpscr';
          ins.rfp = true;
          ins.wf = true;
          ins.x = (c) => {
            const f = c.fpscr >>> 28;
            c.N = (f >>> 3) & 1;
            c.Z = (f >>> 2) & 1;
            c.C = (f >>> 1) & 1;
            c.V = f & 1;
          };
        } else {
          ins.ops = REG[t] + ', fpscr';
          ins.rfp = true;
          ins.wi = [t];
          ins.x = (c) => {
            c.r[t] = c.fpscr >>> 0;
          };
        }
      } else {
        ins.mn = 'vmsr';
        ins.ops = 'fpscr, ' + REG[t];
        ins.cls = 'fpflag';
        ins.ri = [t];
        ins.wfp = true;
        ins.x = (c) => {
          c.setFpscr(c.r[t]);
        };
      }
      return ins;
    }
    if (C && (A & 6) === 0 && !(hw2 & 0x60)) {
      // VMOV.32 Dd[x], Rt (8- and 16-bit lanes: MVE)
      const D = N,
        dd = (D << 4) | vn,
        x = A & 1,
        si = dd * 2 + x;
      ins.mn = 'vmov.32';
      ins.cls = 'fpxfer';
      // with MVE the lane is written as a Q register lane (llvm-objdump for Armv8.1-M), see d32
      const ql = dd < 16 ? 'q' + (dd >>> 1) + '[' + (((dd & 1) << 1) | x) + ']' : null;
      if (L) {
        ins.ops = REG[t] + ', ' + dname(dd) + '[' + x + ']';
        if (ql) ins.qOps = REG[t] + ', ' + ql;
        ins.rs = [si];
        ins.wi = [t];
        ins.x = (c) => {
          c.r[t] = c.s[si];
        };
      } else {
        ins.ops = dname(dd) + '[' + x + '], ' + REG[t];
        if (ql) ins.qOps = ql + ', ' + REG[t];
        ins.ri = [t];
        ins.ws = [si];
        ins.x = (c) => {
          c.s[si] = c.r[t];
        };
      }
      return ins;
    }
    return undef(ins);
  }

  function fpLS(ins, hw1, hw2, a) {
    const P = (hw1 >>> 8) & 1,
      U = (hw1 >>> 7) & 1,
      D = (hw1 >>> 6) & 1,
      Wb = (hw1 >>> 5) & 1,
      L = (hw1 >>> 4) & 1,
      n = hw1 & 15;
    const vd = (hw2 >>> 12) & 15,
      sz = (hw2 >>> 8) & 1,
      imm8 = hw2 & 0xff;
    const first = sz ? ((D << 4) | vd) * 2 : (vd << 1) | D;
    if (P && !Wb) {
      // VLDR/VSTR
      const imm = imm8 << 2,
        off = U ? imm : -imm;
      const rn = sz ? dname((D << 4) | vd) : sname(first);
      ins.mn = L ? 'vldr' : 'vstr';
      ins.ops = rn + ', [' + REG[n] + (imm || !U ? ', ' + simms(off) : '') + ']';
      ins.cls = L ? (sz ? 'fploadd' : 'fpload') : sz ? 'fpstored' : 'fpstore';
      ins.mem = 'w';
      ins.dp = !!sz;
      const regs = sz ? [first, first + 1] : [first];
      if (n === 15) {
        const ad = ((((a + 4) & ~3) >>> 0) + off) >>> 0;
        ins.lit = ad;
        if (!L) return undef(ins);
        ins.ws = regs;
        ins.x = (c) => {
          c.ea = ad;
          c.s[first] = c.mem.r32(ad);
          if (sz) c.s[first + 1] = c.mem.r32((ad + 4) >>> 0);
        };
        return ins;
      }
      ins.ar = [n];
      if (L) {
        ins.ri = [n];
        ins.ws = regs;
        ins.x = (c) => {
          const ad = (c.r[n] + off) >>> 0;
          c.ea = ad;
          needAlign(c, ad, 4);
          c.s[first] = c.mem.r32(ad);
          if (sz) c.s[first + 1] = c.mem.r32((ad + 4) >>> 0);
        };
      } else {
        ins.ri = [n];
        ins.rs = regs;
        ins.x = (c) => {
          const ad = (c.r[n] + off) >>> 0;
          c.ea = ad;
          needAlign(c, ad, 4);
          c.mem.w32(ad, c.s[first]);
          if (sz) c.mem.w32((ad + 4) >>> 0, c.s[first + 1]);
        };
      }
      return ins;
    }
    if ((!P && U) || (P && !U && Wb)) {
      // VLDM/VSTM (incl. VPUSH/VPOP); an odd imm8 of the D form is FLDMX/FSTMX
      const words = imm8 & ~(sz ? 1 : 0),
        cnt = sz ? imm8 >>> 1 : imm8,
        ia = !P;
      if (n === 15) return undef(ins, 'UNPREDICTABLE: VLDM/VSTM z PC (w Armv8.1-M VSCCLRM: ' + NEED.sec + ')');
      if (!cnt || first + words > 32) return undef(ins, 'UNPREDICTABLE: lista rejestrów');
      const regs = [];
      for (let i = 0; i < words; i++) regs.push(first + i);
      const lst = sz
        ? '{' + dname(first / 2) + (cnt > 1 ? '-' + dname(first / 2 + cnt - 1) : '') + '}'
        : '{' + sname(first) + (cnt > 1 ? '-' + sname(first + cnt - 1) : '') + '}';
      const x = sz && imm8 & 1 ? 'x' : '';
      if (n === 13 && Wb && ((ia && L) || (!ia && !L)) && !x) {
        ins.mn = L ? 'vpop' : 'vpush';
        ins.ops = lst;
      } else {
        ins.mn = x ? (L ? 'fldm' : 'fstm') + (ia ? 'iax' : 'dbx') : (L ? 'vldm' : 'vstm') + (ia ? 'ia' : 'db');
        ins.ops = REG[n] + (Wb ? '!' : '') + ', ' + lst;
      }
      ins.cls = L ? 'fploadm' : 'fpstorem';
      ins.n = words;
      ins.ar = [n];
      ins.wb = !!Wb;
      ins.ri = [n];
      ins.wi = Wb ? [n] : E;
      if (L) ins.ws = regs;
      else ins.rs = regs;
      // the address and the writeback move by imm32 = imm8 * 4 even for FLDMX/FSTMX (odd imm8, D registers),
      // which transfer only imm8 DIV 2 doublewords
      const span = 4 * imm8;
      ins.x = (c) => {
        let ad = ia ? c.r[n] : (c.r[n] - span) >>> 0;
        const start = ad;
        c.ea = ad;
        needAlign(c, ad, 4);
        for (let i = 0; i < words; i++) {
          if (L) c.s[first + i] = c.mem.r32(ad);
          else c.mem.w32(ad, c.s[first + i]);
          ad = (ad + 4) >>> 0;
        }
        if (Wb) c.r[n] = ia ? (start + span) >>> 0 : start;
      };
      return ins;
    }
    return undef(ins);
  }

  function fpDP(ins, hw1, hw2) {
    const T = (hw1 >>> 7) & 1,
      D = (hw1 >>> 6) & 1,
      o45 = (hw1 >>> 4) & 3,
      vn = hw1 & 15;
    const vd = (hw2 >>> 12) & 15,
      sz = (hw2 >>> 8) & 1,
      N = (hw2 >>> 7) & 1,
      op = (hw2 >>> 6) & 1,
      M = (hw2 >>> 5) & 1,
      vm = hw2 & 15;
    const opc1 = (T << 2) | o45;
    const dd = sz ? (D << 4) | vd : (vd << 1) | D,
      dn = sz ? (N << 4) | vn : (vn << 1) | N,
      dm = sz ? (M << 4) | vm : (vm << 1) | M;
    const nmR = sz ? dname : sname,
      ty = sz ? '.f64' : '.f32';
    const sreg = (i) => (sz ? [2 * i, 2 * i + 1] : [i]);
    ins.dp = !!sz;
    const set3 = (mn, cls) => {
      ins.mn = mn + ty;
      ins.ops = nmR(dd) + ', ' + nmR(dn) + ', ' + nmR(dm);
      ins.cls = cls;
      ins.rs = sreg(dn).concat(sreg(dm));
      ins.ws = sreg(dd);
    };
    if (opc1 !== 7) {
      const K = sz ? K64 : K32;
      switch (opc1) {
        case 0:
          set3(op ? 'vmls' : 'vmla', 'fpmac');
          ins.acc = sz ? 2 * dd : dd;
          ins.rs = ins.rs.concat(sreg(dd));
          ins.x = xChain(K, dd, dn, dm, op, 0);
          break;
        case 1:
          set3(op ? 'vnmla' : 'vnmls', 'fpmac');
          ins.acc = sz ? 2 * dd : dd;
          ins.rs = ins.rs.concat(sreg(dd));
          ins.x = xChain(K, dd, dn, dm, op, 1);
          break;
        case 2:
          set3(op ? 'vnmul' : 'vmul', 'fpmul');
          ins.x = xBin(K, dd, dn, dm, fMul, op);
          break;
        case 3:
          set3(op ? 'vsub' : 'vadd', 'fpadd');
          ins.x = xBin(K, dd, dn, dm, op ? fSub : fAdd, 0);
          break;
        case 4:
          if (op) return undef(ins);
          set3('vdiv', 'fpdiv');
          ins.x = xBin(K, dd, dn, dm, fDiv, 0);
          break;
        case 5:
          // VFNMA: -d - n * m, VFNMS: -d + n * m
          set3(op ? 'vfnma' : 'vfnms', 'fpmac');
          ins.acc = sz ? 2 * dd : dd;
          ins.rs = ins.rs.concat(sreg(dd));
          ins.x = xFma(K, dd, dn, dm, op, 1);
          break;
        case 6:
          set3(op ? 'vfms' : 'vfma', 'fpmac');
          ins.acc = sz ? 2 * dd : dd;
          ins.rs = ins.rs.concat(sreg(dd));
          ins.x = xFma(K, dd, dn, dm, op, 0);
          break;
      }
      if (opc1 === 6 || opc1 === 5) ins.fused = true;
      return ins;
    }
    // opc1 == 7: other
    const opc2 = vn,
      opc3 = (N << 1) | op;
    if ((opc3 & 1) === 0) {
      // VMOV immediate
      const i8 = (vn << 4) | vm;
      ins.mn = 'vmov' + ty;
      ins.cls = 'fpmov';
      ins.ws = sreg(dd);
      if (sz) {
        const [lo, hi] = vfpImm64(i8);
        FPU32[0] = lo;
        FPU32[1] = hi;
        ins.ops = nmR(dd) + ', #' + FPD[0];
        ins.x = (c) => {
          c.s[2 * dd] = lo;
          c.s[2 * dd + 1] = hi;
        };
      } else {
        const b = vfpImm32(i8);
        ins.ops = nmR(dd) + ', #' + bitsf32(b);
        ins.x = (c) => {
          c.s[dd] = b;
        };
      }
      return ins;
    }
    const K = sz ? K64 : K32;
    // one-operand arithmetic (VSQRT, VRINTR/Z/X): FPUnpack, FPProcessNaN, then the operation
    const un = (mn, cls, x) => {
      ins.mn = mn + ty;
      ins.ops = nmR(dd) + ', ' + nmR(dm);
      ins.cls = cls;
      ins.rs = sreg(dm);
      ins.ws = sreg(dd);
      ins.x = x;
      return ins;
    };
    // VABS/VNEG only change the sign bit (NaN payloads, signalling NaNs included, pass through; no flags)
    const signOp = (mn, abs) => {
      ins.mn = mn + ty;
      ins.ops = nmR(dd) + ', ' + nmR(dm);
      ins.cls = 'fparith';
      ins.rs = sreg(dm);
      ins.ws = sreg(dd);
      ins.x = sz
        ? (c) => {
            c.s[2 * dd] = c.s[2 * dm];
            c.s[2 * dd + 1] = abs ? c.s[2 * dm + 1] & 0x7fffffff : c.s[2 * dm + 1] ^ 0x80000000;
          }
        : (c) => {
            c.s[dd] = abs ? c.s[dm] & 0x7fffffff : c.s[dm] ^ 0x80000000;
          };
      return ins;
    };
    switch (opc2) {
      case 0:
        if (opc3 === 1) {
          ins.mn = 'vmov' + ty;
          ins.ops = nmR(dd) + ', ' + nmR(dm);
          ins.cls = 'fpmov';
          ins.rs = sreg(dm);
          ins.ws = sreg(dd);
          ins.x = sz
            ? (c) => {
                c.s[2 * dd] = c.s[2 * dm];
                c.s[2 * dd + 1] = c.s[2 * dm + 1];
              }
            : (c) => {
                c.s[dd] = c.s[dm];
              };
          return ins;
        }
        return signOp('vabs', true);
      case 1:
        if (opc3 === 1) return signOp('vneg', false);
        return un('vsqrt', 'fpdiv', xSqrt(K, dd, dm));
      case 4:
      case 5: {
        // VCMPE also signals IOC for a quiet NaN
        const E2 = (opc3 >>> 1) & 1,
          zero = opc2 === 5;
        ins.mn = (E2 ? 'vcmpe' : 'vcmp') + ty;
        ins.ops = nmR(dd) + ', ' + (zero ? '#0.0' : nmR(dm));
        ins.cls = 'fpcmp';
        ins.wfp = true;
        ins.rs = zero ? sreg(dd) : sreg(dd).concat(sreg(dm));
        ins.x = xCmp(K, dd, dm, zero, E2);
        return ins;
      }
      // VRINTR and VRINTX round as FPSCR.RMode says (FPRoundInt with FPSCR rounding), VRINTZ toward zero;
      // only VRINTX signals IXC
      case 6:
        return un(opc3 & 2 ? 'vrintz' : 'vrintr', 'fpcvt', xRint(K, dd, dm, opc3 & 2 ? 3 : -1, false));
      case 7:
        if (opc3 === 1) return un('vrintx', 'fpcvt', xRint(K, dd, dm, -1, true));
        if (opc3 === 3) {
          // VCVT f64<->f32 (FPDoubleToSingle rounds with FPSCR; FPSingleToDouble is exact)
          if (sz) {
            const sd = (vd << 1) | D;
            ins.mn = 'vcvt.f32.f64';
            ins.ops = sname(sd) + ', ' + dname(dm);
            ins.cls = 'fpcvt';
            ins.rs = [2 * dm, 2 * dm + 1];
            ins.ws = [sd];
            ins.x = (c) => {
              let v = c.d[dm];
              if (c.fpscr & M_FZ) v = flushIn(c, v, FMT64);
              if (!Number.isNaN(v)) c.f[sd] = cvtV(c, v, FMT32);
              else c.s[sd] = Number(cvtNaN(c, 64, 32, encD(c, dm)));
            };
          } else {
            const ddd = (D << 4) | vd;
            ins.mn = 'vcvt.f64.f32';
            ins.ops = dname(ddd) + ', ' + sname(dm);
            ins.cls = 'fpcvt';
            ins.rs = [dm];
            ins.ws = [2 * ddd, 2 * ddd + 1];
            ins.x = (c) => {
              let v = c.f[dm];
              if (c.fpscr & M_FZ) v = flushIn(c, v, FMT32);
              if (!Number.isNaN(v)) c.d[ddd] = v;
              else putD(c, ddd, cvtNaN(c, 32, 64, encS(c, dm)));
            };
          }
          ins.dp = true;
          return ins;
        }
        break;
      case 8: {
        // int -> float (FixedToFP with FPSCR rounding; exact in double precision)
        const sgn = (opc3 >>> 1) & 1,
          sm = (vm << 1) | M;
        ins.mn = 'vcvt' + ty + (sgn ? '.s32' : '.u32');
        ins.ops = nmR(dd) + ', ' + sname(sm);
        ins.cls = 'fpcvt';
        ins.rs = [sm];
        ins.ws = sreg(dd);
        ins.x = sz
          ? (c) => {
              c.d[dd] = sgn ? c.s[sm] | 0 : c.s[sm];
            }
          : (c) => {
              c.f[dd] = fromFixed(c, sgn ? c.s[sm] | 0 : c.s[sm], 0, FMT32);
            };
        return ins;
      }
      case 12:
      case 13: {
        // float -> int (FPToFixed): VCVT rounds towards zero, VCVTR as FPSCR.RMode says
        const uns = !(opc2 & 1),
          rz = (opc3 >>> 1) & 1,
          sdd = (vd << 1) | D;
        ins.mn = (rz ? 'vcvt' : 'vcvtr') + (uns ? '.u32' : '.s32') + ty;
        ins.ops = sname(sdd) + ', ' + nmR(dm);
        ins.cls = 'fpcvt';
        ins.rs = sreg(dm);
        ins.ws = [sdd];
        const f = K.f;
        ins.x = (c) => {
          let v = K.get(c, dm);
          if (c.fpscr & M_FZ) v = flushIn(c, v, f);
          c.s[sdd] = toFixed(c, v, 0, 32, uns, rz ? 3 : (c.fpscr >>> 22) & 3) >>> 0;
        };
        return ins;
      }
      case 10:
      case 11:
      case 14:
      case 15: {
        // fixed-point: to fixed rounds towards zero and saturates (the result is sign/zero-extended to the
        // register), from fixed rounds to nearest whatever FPSCR.RMode says
        const toFix = (opc2 >>> 2) & 1,
          U = opc2 & 1,
          sx32 = (opc3 >>> 1) & 1,
          imm = (vm << 1) | M,
          size = sx32 ? 32 : 16,
          fb = size - imm;
        ins.mn = 'vcvt' + (toFix ? (U ? '.u' : '.s') + size + ty : ty + (U ? '.u' : '.s') + size);
        ins.ops = nmR(dd) + ', ' + nmR(dd) + ', #' + fb;
        ins.cls = 'fpcvt';
        ins.rs = sreg(dd);
        ins.ws = sreg(dd);
        const raw = (r) => (size === 16 ? (U ? r & 0xffff : S16(r)) : U ? r >>> 0 : r | 0);
        const f = K.f;
        const fix = (c) => {
          let v = K.get(c, dd);
          if (c.fpscr & M_FZ) v = flushIn(c, v, f);
          return toFixed(c, v, fb, size, !!U, 3);
        };
        if (sz)
          ins.x = (c) => {
            if (toFix) {
              const v = fix(c);
              c.s[2 * dd] = v >>> 0;
              c.s[2 * dd + 1] = v < 0 ? 0xffffffff : 0;
            } else c.d[dd] = fromFixed(c, raw(c.s[2 * dd]), fb, FMT64, true);
          };
        else
          ins.x = (c) => {
            if (toFix) c.s[dd] = fix(c) >>> 0;
            else c.f[dd] = fromFixed(c, raw(c.s[dd]), fb, FMT32, true);
          };
        return ins;
      }
    }
    return undef(ins, 'FP');
  }

  // ---- FPv5 (ARMv8-M / Cortex-M7, M33): VSEL, VMAXNM/VMINNM, VRINTA/N/P/M, VCVTA/N/P/M
  // VRINT{A,N,P,M} / VCVT{A,N,P,M} rounding (RM field) as FPRoundInt / FPToFixed modes: ties away, even, +inf, -inf
  const RM_ANPM = [4, 0, 1, 2];
  function maxnm(a, b) {
    if (Number.isNaN(a)) return b;
    if (Number.isNaN(b)) return a;
    return a === 0 && b === 0 ? (Object.is(a, -0) && Object.is(b, -0) ? -0 : 0) : Math.max(a, b);
  }
  function minnm(a, b) {
    if (Number.isNaN(a)) return b;
    if (Number.isNaN(b)) return a;
    return a === 0 && b === 0 ? (Object.is(a, 0) && Object.is(b, 0) ? 0 : -0) : Math.min(a, b);
  }
  function fpV8(ins, hw1, hw2) {
    if ((hw1 & 0xff00) !== 0xfe00 || ((hw2 >>> 9) & 7) !== 5 || hw2 & 0x10) return undef(ins, 'FP v8');
    const D = (hw1 >>> 6) & 1,
      vn = hw1 & 15,
      vd = (hw2 >>> 12) & 15,
      sz = (hw2 >>> 8) & 1,
      N = (hw2 >>> 7) & 1,
      op = (hw2 >>> 6) & 1,
      M = (hw2 >>> 5) & 1,
      vm = hw2 & 15;
    const dd = sz ? (D << 4) | vd : (vd << 1) | D,
      dn = sz ? (N << 4) | vn : (vn << 1) | N,
      dm = sz ? (M << 4) | vm : (vm << 1) | M;
    const nmR = sz ? dname : sname,
      ty = sz ? '.f64' : '.f32',
      sreg = (i) => (sz ? [2 * i, 2 * i + 1] : [i]);
    ins.dp = !!sz;
    if (!(hw1 & 0x80)) {
      // VSEL (hw2 bit 6 = 0)
      if (hw2 & 0x40) return undef(ins);
      const cc = (hw1 >>> 4) & 3,
        cname = ['eq', 'vs', 'ge', 'gt'][cc];
      ins.mn = 'vsel' + cname + ty;
      ins.ops = nmR(dd) + ', ' + nmR(dn) + ', ' + nmR(dm);
      ins.cls = 'fpmov';
      ins.rf = true;
      ins.rs = sreg(dn).concat(sreg(dm));
      ins.ws = sreg(dd);
      const test = [(c) => c.Z === 1, (c) => c.V === 1, (c) => c.N === c.V, (c) => c.Z === 0 && c.N === c.V][cc];
      ins.x = sz
        ? (c) => {
            c.d[dd] = test(c) ? c.d[dn] : c.d[dm];
          }
        : (c) => {
            c.s[dd] = test(c) ? c.s[dn] : c.s[dm];
          };
      return ins;
    }
    const o45 = (hw1 >>> 4) & 3;
    if (o45 === 0) {
      // VMAXNM / VMINNM
      ins.mn = (op ? 'vminnm' : 'vmaxnm') + ty;
      ins.ops = nmR(dd) + ', ' + nmR(dn) + ', ' + nmR(dm);
      ins.cls = 'fparith';
      ins.rs = sreg(dn).concat(sreg(dm));
      ins.ws = sreg(dd);
      ins.x = xMaxMin(sz ? K64 : K32, dd, dn, dm, op);
      return ins;
    }
    if (o45 === 3 && hw2 & 0x40) {
      const rm = hw1 & 3,
        suf = 'anpm'[rm];
      if ((vn & 0xc) === 0x8) {
        // VRINT{A,N,P,M} (hw2 bit 7 = 0)
        if (hw2 & 0x80) return undef(ins);
        ins.mn = 'vrint' + suf + ty;
        ins.ops = nmR(dd) + ', ' + nmR(dm);
        ins.cls = 'fpcvt';
        ins.rs = sreg(dm);
        ins.ws = sreg(dd);
        // rounding: A ties away, N ties to even, P towards +inf, M towards -inf (no IXC)
        ins.x = xRint(sz ? K64 : K32, dd, dm, RM_ANPM[rm], false);
        return ins;
      }
      if ((vn & 0xc) === 0xc) {
        // VCVT{A,N,P,M} -> int (Sd)
        const sgn = N,
          sdd = (vd << 1) | D,
          K = sz ? K64 : K32,
          f = K.f,
          r = RM_ANPM[rm];
        ins.mn = 'vcvt' + suf + (sgn ? '.s32' : '.u32') + ty;
        ins.ops = sname(sdd) + ', ' + nmR(dm);
        ins.cls = 'fpcvt';
        ins.rs = sreg(dm);
        ins.ws = [sdd];
        ins.x = (c) => {
          let v = K.get(c, dm);
          if (c.fpscr & M_FZ) v = flushIn(c, v, f);
          c.s[sdd] = toFixed(c, v, 0, 32, !sgn, r) >>> 0;
        };
        return ins;
      }
    }
    return undef(ins, 'FP v8');
  }

  // Dodatkowe adnotacje dla modeli czasowych (M3 long-mul, M7 pary, MLA)
  const SHIFT_RE = /^(lsl|lsr|asr|ror|rrx)/,
    LONG_RE = /^(smull|umull|smlal|umlal|umaal|smlsld|smlald)/;
  function annotate(ins) {
    if (ins._ann) return ins;
    ins._ann = true;
    const mn = ins.mn;
    // FP or MVE instruction (ExecuteFPCheck: VMSR/VMRS P0 and VPR, VPST, VCTP count as well)
    ins.fp = (ins.cls.charCodeAt(0) === 102 && ins.cls.charCodeAt(1) === 112) || !!ins.vec || ins.cls === 'vsys';
    ins.shift = SHIFT_RE.test(mn) || /, (lsl|lsr|asr|ror) #/.test(ins.ops) || /, rrx$/.test(ins.ops);
    ins.long = LONG_RE.test(mn);
    ins.mla = /^(mla|mls|smla[bt]|smlaw|smlad|smlsd|smmla|smmls)/.test(mn);
    if (ins.mla && ins.ri.length >= 3) ins.iacc = ins.ri[ins.ri.length - 1];
    // VMLA/VFMA: the accumulator registers are appended last to rs (multiplicands come first)
    ins.accFrom = ins.cls === 'fpmac' ? ins.rs.length - (ins.dp ? 2 : 1) : -1;
    // 64-bit accumulate (UMLAL, SMLAL, SMLALD, SMLSLD, UMAAL): RdLo/RdHi are read as accumulators
    if (ins.long && /^(umlal|smlal|smlsld|umaal)/.test(mn)) ins.iaccs = ins.wi.slice();
    // register that goes through the barrel shifter (standalone shift: first source, shifted operand: last)
    ins.shr = -1;
    if (ins.shift && ins.cls === 'alu' && ins.ri.length)
      ins.shr = SHIFT_RE.test(mn) ? ins.ri[0] : ins.ri[ins.ri.length - 1];
    return ins;
  }

  // ================================================================ Memory
  class MemFault extends Error {}
  class Memory {
    constructor() {
      this.regions = [];
      this.last = null;
      this.periph = 0;
      this.periphLog = new Map();
      this.sysRead = null;
      this.sysWrite = null;
    }
    add(base, size, name, ro) {
      const buf = new ArrayBuffer(size);
      const r = {
        base: base >>> 0,
        size,
        end: (base + size) >>> 0,
        name,
        ro: !!ro,
        u8: new Uint8Array(buf),
        dv: new DataView(buf),
      };
      this.regions.push(r);
      this.last = r;
      return r;
    }
    find(a) {
      const l = this.last;
      if (l && a >= l.base && a < l.end) return l;
      for (const r of this.regions)
        if (a >= r.base && a < r.end) {
          this.last = r;
          return r;
        }
      return null;
    }
    isCode(a) {
      const r = this.find(a);
      return !!r && r.name === 'flash';
    }
    region(a) {
      const r = this.find(a >>> 0);
      return r
        ? r.name
        : a >>> 0 >= 0xe0000000
          ? 'sys'
          : a >>> 0 >= 0x40000000 && a >>> 0 < 0x60000000
            ? 'periph'
            : '?';
    }
    bad(a, w, size) {
      a >>>= 0;
      if (a >= 0xe0000000) {
        if (w) {
          if (this.sysWrite) this.sysWrite(a, w.v, size);
          return 0;
        }
        return this.sysRead ? this.sysRead(a, size) >>> 0 : 0;
      }
      if (a >= 0x40000000 && a < 0x60000000) {
        this.periph++;
        const k = (a & ~0xff) >>> 0;
        this.periphLog.set(k, (this.periphLog.get(k) || 0) + 1);
        return 0;
      }
      throw new MemFault((w ? 'Zapis' : 'Odczyt') + ' spoza mapy pamięci @' + hx(a));
    }
    r32(a) {
      a >>>= 0;
      const r = this.find(a);
      if (r && a + 4 <= r.end) return r.dv.getUint32(a - r.base, true);
      return this.slow(a, 4);
    }
    r16(a) {
      a >>>= 0;
      const r = this.find(a);
      if (r && a + 2 <= r.end) return r.dv.getUint16(a - r.base, true);
      return this.slow(a, 2);
    }
    r8(a) {
      a >>>= 0;
      const r = this.find(a);
      if (r) return r.u8[a - r.base];
      return this.bad(a, null, 1);
    }
    slow(a, n) {
      const r = this.find(a);
      if (!r) return this.bad(a, null, n);
      let v = 0;
      for (let i = n - 1; i >= 0; i--) v = v * 256 + this.r8(a + i);
      return v >>> 0;
    }
    w32(a, v) {
      a >>>= 0;
      const r = this.find(a);
      if (r && a + 4 <= r.end) {
        if (r.ro) this.roFault(a);
        r.dv.setUint32(a - r.base, v >>> 0, true);
        return;
      }
      this.wslow(a, v, 4);
    }
    w16(a, v) {
      a >>>= 0;
      const r = this.find(a);
      if (r && a + 2 <= r.end) {
        if (r.ro) this.roFault(a);
        r.dv.setUint16(a - r.base, v & 0xffff, true);
        return;
      }
      this.wslow(a, v, 2);
    }
    w8(a, v) {
      a >>>= 0;
      const r = this.find(a);
      if (r) {
        if (r.ro) this.roFault(a);
        r.u8[a - r.base] = v & 0xff;
        return;
      }
      this.bad(a, { v }, 1);
    }
    wslow(a, v, n) {
      const r = this.find(a);
      if (!r) {
        this.bad(a, { v }, n);
        return;
      }
      for (let i = 0; i < n; i++) this.w8(a + i, (v >>> (8 * i)) & 0xff);
    }
    roFault(a) {
      throw new MemFault('Zapis do pamięci tylko do odczytu (flash) @' + hx(a));
    }
    load(addr, bytes) {
      // used by ELF loader; bypasses ro
      for (let i = 0; i < bytes.length; i++) {
        const a = (addr + i) >>> 0;
        const r = this.find(a);
        if (!r) throw new MemFault('Segment ELF poza mapą pamięci @' + hx(a));
        r.u8[a - r.base] = bytes[i];
      }
    }
    cstr(a, max = 256) {
      const b = [];
      for (let i = 0; i < max; i++) {
        const ch = this.r8(a + i);
        if (!ch) break;
        b.push(ch);
      }
      return new TextDecoder().decode(new Uint8Array(b));
    }
  }

  // ================================================================ CPU
  class CPU {
    constructor(mem) {
      this.mem = mem;
      this.r = new Uint32Array(16);
      const fb = new ArrayBuffer(32 * 4);
      this.s = new Uint32Array(fb);
      this.f = new Float32Array(fb);
      this.d = new Float64Array(fb);
      this.N = 0;
      this.Z = 0;
      this.C = 0;
      this.V = 0;
      this.Q = 0;
      this.GE = 0;
      // FPSCR with the Armv8.1-M fields (QC, FZ16, LTPSIZE = 4 at reset); noMve() drops them for M4/M7/M33
      this.mve = true;
      this.fpscrMask = 0xffcf009f;
      this.fpscr = 0x00040000;
      // FPDSCR (0xE000EF3C): FPSCR defaults of a new FP context (AHP, DN, FZ, RMode; FZ16, LTPSIZE = 4 with MVE)
      this.fpdscr = 0x00040000;
      this.excl = -1; // exclusive monitor: address tagged by LDREX/LDAEX (-1 = open)
      // MVE (Cortex-M55): VPR.P0 predicate (bit per byte lane), VPT block mask, FPSCR.LTPSIZE as elements per
      // vector (0 = LTPSIZE 4, no tail predication); setFpscr/setLtp keep both views in step
      this.p0 = 0;
      this.vptMask = 0;
      this.ltp = 0;
      this.primask = 0;
      this.faultmask = 0;
      this.basepri = 0;
      this.control = 0;
      this.ipsr = 0;
      // R13 is the selected stack pointer; the other one is banked here (psp in Handler mode or with
      // CONTROL.SPSEL = 0, mspB while Thread mode runs on the process stack)
      this.psp = 0;
      this.mspB = 0;
      this.sys = {};
      this.exc = null;
      this.sleep = 0;
      this.strict = false;
      this.fpca = 0;
      this.isa = ISA_FULL; // instruction set of the core (isaOf), set by Machine.run
      this.it = 0;
      this.inIT = false;
      this.itNew = -1;
      this.pc = 0;
      this.nextPC = 0;
      this.excRet = 0; // EXC_RETURN loaded to PC in Handler mode by the current instruction (BXW)
      this.taken = false;
      this.ea = 0;
      this.halted = null;
      this.icount = 0;
      // decoded instructions: 4 KiB pages (Map page -> array indexed by halfword), last page cached
      this.cache = new Map();
      this._pgN = -1;
      this._pg = null;
      this.onBkpt = null;
      this.timer = null;
      this.divA = 0;
      this.divB = 1;
      // CCR (0xE000ED14): UNALIGN_TRP (bit 3) and DIV_0_TRP (bit 4) act here; resetCcr() gives the core's reset value
      this.ccr = 0x200;
      // operands of the last UMULL/SMULL/UMLAL/SMLAL (Cortex-M3 terminates long multiplies early)
      this.mulA = 0;
      this.mulB = 0;
    }
    /** Core without MVE (Cortex-M4/M7/M33): FPSCR has no QC, FZ16 and LTPSIZE fields (RES0). */
    noMve() {
      this.mve = false;
      this.fpscrMask = 0xf7c0009f;
      this.fpscr &= this.fpscrMask;
      this.fpdscr = 0;
      this.ltp = 0;
    }
    /** FPDSCR write: AHP, DN, FZ, RMode (Armv7-M B3.2.23); with MVE also FZ16, LTPSIZE reads as 4 (Armv8-M D1.2.102). */
    writeFpdscr(v) {
      this.fpdscr = this.mve ? ((v & 0x07c80000) | 0x40000) >>> 0 : (v & 0x07c00000) >>> 0;
    }
    /** ExecuteFPCheck before an FP or MVE instruction while CONTROL.FPCA = 0. With FPCCR.ASPEN = 1 the instruction
     * creates a new FP context: FPCA = 1 and FPSCR takes the FPDSCR defaults (Armv7-M B1.6.3: AHP, DN, FZ, RMode;
     * Armv8-M ExecuteFPCheck: the whole FPSCR, and VPR = 0). The lazy save itself is costed by Exc.fpUse. */
    fpCheck() {
      if (this.exc && !this.exc.aspen) return;
      this.fpca = 1;
      if (!this.isa.v8) this.fpscr = ((this.fpscr & ~0x07c00000) | (this.fpdscr & 0x07c00000)) >>> 0;
      else {
        this.setFpscr(this.fpdscr);
        this.p0 = 0;
        this.vptMask = 0;
      }
    }
    /** FPSCR write (VMSR, VLDR, exception return): only implemented bits change; LTPSIZE drives tail predication. */
    setFpscr(v) {
      this.fpscr = (v & this.fpscrMask) >>> 0;
      if (this.mve) {
        const sz = (v >>> 16) & 7;
        this.ltp = sz < 4 ? 16 >>> sz : 0;
      }
    }
    apsr() {
      return (
        ((this.N << 31) | (this.Z << 30) | (this.C << 29) | (this.V << 28) | (this.Q << 27) | (this.GE << 16)) >>> 0
      );
    }
    fault(msg) {
      this.halted = { kind: 'fault', msg, pc: this.pc };
    }
    /** A UsageFault of the Main Extension (UFSR bit `kind`); Armv6-M has none and takes HardFault instead. */
    ufName(kind) {
      return this.isa.t2 ? 'UsageFault (' + kind + ')' : 'HardFault';
    }
    /** CCR reset value (Armv6-M B3.2.8 read-only, Armv7-M B3.2.8, Armv8-M D1.2.9: STKALIGN = 1, traps off). */
    resetCcr() {
      this.ccr = !this.isa.t2 ? 0x208 : this.isa.v8 ? 0x201 : 0x200;
      this.strict = !this.isa.t2;
    }
    /** CCR write: read-only on Armv6-M; UNALIGN_TRP makes every unaligned LDR/STR(H) fault. Cache, prediction and
     * BusFault-ignore bits are kept for read-back only; STKALIGN stays 1 (and NONBASETHRDENA 0 on Armv7-M). */
    writeCcr(v) {
      if (!this.isa.t2) return;
      this.ccr = this.isa.v8 ? ((v & 0xf051a) | 0x201) >>> 0 : ((v & 0x7011a) | 0x200) >>> 0;
      this.strict = (this.ccr & 8) !== 0;
    }
    /** SDIV/UDIV by zero with CCR.DIV_0_TRP = 1. */
    div0() {
      this.fault(this.ufName('DIVBYZERO') + ': dzielenie przez zero (CCR.DIV_0_TRP = 1)');
    }
    /** EPSR.T = 0 after BX/BLX/POP/LDM/LDR to PC with an even address: the next instruction faults. */
    invState(v) {
      this.fault(
        this.ufName('INVSTATE') +
          ': skok pod adres ' +
          hx(v) +
          ' z bitem 0 = 0 (stan Arm, którego Cortex-M nie ma); adres kodu Thumb musi mieć bit 0 = 1',
      );
    }
    alignFault(a, n, always) {
      throw new MemFault(
        this.ufName('UNALIGNED') +
          ': niewyrównany dostęp ' +
          n +
          '-bajtowy @' +
          hx(a) +
          (always
            ? ' (LDM/STM, LDRD/STRD, LDREX/STREX, VLDR/VSTR i ładowania wektorowe wymagają wyrównania na każdym Cortex-M)'
            : this.isa.t2
              ? ' (CCR.UNALIGN_TRP = 1)'
              : ' (ARMv6-M nie obsługuje niewyrównanych dostępów)'),
      );
    }
    /** Thread mode with CONTROL.SPSEL = 1: R13 is SP_process. */
    onPsp() {
      return !this.ipsr && (this.control & 2) !== 0;
    }
    /** CONTROL.SPSEL write: R13 switches between SP_main and SP_process, the other one is banked. */
    setSpsel(on) {
      const was = this.onPsp();
      this.control = (this.control & ~2) | (on ? 2 : 0);
      const now = this.onPsp();
      if (was === now) return;
      if (now) {
        this.mspB = this.r[13];
        this.r[13] = this.psp;
      } else {
        this.psp = this.r[13];
        this.r[13] = this.mspB;
      }
    }
    /** Privileged execution: Handler mode or CONTROL.nPRIV = 0. */
    priv() {
      return this.ipsr !== 0 || !(this.control & 1);
    }
    /** Execution priority is above -1 (no HardFault/NMI active, FAULTMASK clear): FAULTMASK can be set. */
    fmOk() {
      return !this.exc || this.exc.execPrio() > -1;
    }
    /** MSR to a special register other than APSR (Armv7-M B5.2.3, Armv8-M MSR): ignored in unprivileged Thread
     * mode; FAULTMASK set only above priority -1; CONTROL.SPSEL only in Thread mode, CONTROL.FPCA only with an FPU. */
    msr(sysm, v) {
      v >>>= 0;
      if (sysm < 8 || !this.priv()) return; // IPSR, EPSR: read-only
      switch (sysm) {
        case 8:
          if (this.onPsp()) this.mspB = v & ~3;
          else this.r[13] = v & ~3;
          break;
        case 9:
          if (this.onPsp()) this.r[13] = v & ~3;
          else this.psp = v & ~3;
          break;
        case 16:
          this.primask = v & 1;
          break;
        case 17:
          // priority bits the core does not implement read as zero
          this.basepri = v & (this.exc ? this.exc.mask : 0xff);
          break;
        case 18:
          if (v & 0xff && (!this.basepri || (v & 0xff) < this.basepri))
            this.basepri = v & (this.exc ? this.exc.mask : 0xff);
          break;
        case 19:
          // setting needs execution priority > -1, clearing is always allowed (Armv8-M MSR pseudocode)
          if (!(v & 1) || this.fmOk()) this.faultmask = v & 1;
          break;
        case 20:
          // CONTROL: nPRIV (bit 0), SPSEL (bit 1, writable in Thread mode only), FPCA (bit 2)
          this.control = (this.control & ~1) | (this.isa.npriv ? v & 1 : 0);
          if (!this.ipsr) this.setSpsel(v & 2);
          if (this.isa.fp) this.fpca = (v >>> 2) & 1;
          break;
        default:
          this.sys[sysm] = v;
      }
      if (this.exc) {
        if (sysm === 16 || sysm === 17 || sysm === 19) this.exc.unmasked(this.nextPC);
        else this.exc.dirty = true;
      }
    }
    /** MRS of a special register other than xPSR: stack pointers and masks read as zero when unprivileged. */
    mrs(sysm) {
      if (sysm !== 20 && !this.priv()) return 0;
      switch (sysm) {
        case 8:
          return this.onPsp() ? this.mspB : this.r[13];
        case 9:
          return this.onPsp() ? this.r[13] : this.psp;
        case 16:
          return this.primask;
        case 17:
        case 18:
          return this.basepri;
        case 19:
          return this.faultmask;
        case 20:
          return ((this.control & 3) | (this.fpca << 2)) >>> 0;
        default:
          return (this.sys[sysm] || 0) >>> 0;
      }
    }
    bkpt(imm) {
      if (this.onBkpt) this.onBkpt(imm, this);
      else this.halted = { kind: 'bkpt', imm, pc: this.pc };
    }
    decodeAt(a, inIT) {
      const pn = a >>> 12;
      let pg = this._pg;
      if (pn !== this._pgN) {
        pg = this.cache.get(pn);
        if (!pg) this.cache.set(pn, (pg = new Array(2048).fill(null)));
        this._pg = pg;
        this._pgN = pn;
      }
      const k = (a & 0xfff) >>> 1;
      let ins = pg[k];
      if (ins !== null) return ins;
      const hw = this.mem.r16(a);
      if (hw >>> 11 >= 0x1d) ins = d32(hw, this.mem.r16(a + 2), a, inIT, this.isa);
      else ins = d16(hw, a, inIT, this.isa);
      annotate(ins);
      pg[k] = ins;
      return ins;
    }
    /** The instruction being executed (or next to execute), null when PC is not in readable memory. */
    curIns() {
      try {
        return this.decodeAt(this.pc, (this.it & 15) !== 0);
      } catch (e) {
        return null;
      }
    }
    step() {
      const a = this.pc;
      if (this.snap) this.snap.on = false;
      const inIT = (this.it & 0xf) !== 0;
      const ins = this.decodeAt(a, inIT);
      this.inIT = inIT;
      this.r[15] = (a + 4) >>> 0;
      this.nextPC = (a + ins.size) >>> 0;
      this.taken = false;
      let pass = true;
      if (inIT) pass = condOK(this, this.it >>> 4);
      const fpNew = pass && ins.fp && !this.fpca;
      if (fpNew) this.fpCheck();
      // an exception that arrives during UDIV/SDIV or LDM/STM may abandon it (nvic.js poll, irqAtPend): its state before
      const ex = this.exc;
      if (ex && ex.p.irqAtPend && pass && !ins.br && ABANDON[ins.cls]) {
        const sn = this.snap || (this.snap = { r: new Uint32Array(16), pc: 0, it: 0, t: 0, on: false, cls: '' });
        sn.r.set(this.r);
        sn.pc = a;
        sn.it = this.it;
        sn.t = this.timer ? this.timer.now() : 0;
        sn.cls = ins.cls;
        sn.on = true;
      } else if (this.snap) this.snap.on = false;
      if (pass) ins.x(this);
      if (ins.isIT) {
        if (pass) this.it = this.itNew;
      } else if (inIT) this.it = (this.it & 7) === 0 ? 0 : (this.it & 0xe0) | ((this.it << 1) & 0x1f);
      if (this.timer) this.timer.account(ins, pass, this);
      if (this.contCredit && this.contCredit.pc === a) this.contCredit = null; // LDM/STM continued (nvic.js rollback)
      this.icount++;
      this.pc = this.nextPC;
      if (fpNew && this.exc) this.exc.fpUse(this);
      if (this.excRet) {
        const er = this.excRet;
        this.excRet = 0;
        if (this.exc) this.exc.ret(this, er);
      }
      return ins;
    }
    run(maxIns) {
      const lim = this.icount + maxIns;
      try {
        const ex = this.exc;
        while (!this.halted && this.icount < lim) {
          if (ex && (ex.dirty || this.timer.now() >= ex.next)) ex.poll(this);
          if (this.pc === MAGIC_RET) {
            this.halted = { kind: 'return' };
            break;
          }
          this.step();
          if (this.sleep) {
            if (ex) ex.wait(this);
            else this.sleep = 0;
          }
        }
      } catch (e) {
        if (e instanceof MemFault) this.halted = { kind: 'fault', msg: e.message, pc: this.pc };
        else throw e;
      }
      if (!this.halted)
        this.halted = {
          kind: 'limit',
          msg:
            'Przekroczono limit symulacji (' +
            maxIns / 1e6 +
            ' mln instrukcji): program jest bardzo długi albo się zapętlił. Zmniejsz N albo uprość benchmark.',
        };
      return this.halted;
    }
  }

  // ---- shared parts of decoded instructions kept for long (ELF analysis of a large program: ~800 000 instructions
  // for 20 000 functions)
  /** Pool for disasm(): the texts and register lists of the instructions decoded with it are stored once and shared
   *  (they are not modified after decoding; the shared lists are frozen), and the executable closure ins.x is dropped,
   *  because these instructions are only read (analysis, timing model), never executed. */
  function sharePool() {
    return { str: new Map(), arr: new Map() };
  }
  function shareStr(P, s) {
    const v = P.str.get(s);
    if (v !== undefined) return v;
    P.str.set(s, s);
    return s;
  }
  function shareArr(P, a) {
    if (!a || !a.length || Object.isFrozen(a)) return a;
    // key: up to four registers 0-63 as one number (the usual case), else the text of the list
    let k = a.length <= 4 ? a.length : -1;
    for (let i = 0; k >= 0 && i < a.length; i++) {
      const v = a[i];
      k = v === (v & 63) ? k * 64 + v : -1;
    }
    if (k < 0) k = a.join(',');
    const v = P.arr.get(k);
    if (v) return v;
    P.arr.set(k, Object.freeze(a));
    return a;
  }
  function share(ins, P) {
    ins.mn = shareStr(P, ins.mn);
    ins.ops = shareStr(P, ins.ops);
    ins.ri = shareArr(P, ins.ri);
    ins.wi = shareArr(P, ins.wi);
    ins.rs = shareArr(P, ins.rs);
    ins.ws = shareArr(P, ins.ws);
    ins.ar = shareArr(P, ins.ar);
    ins.x = null;
    return ins;
  }

  // Linear-sweep disassembly honoring IT blocks; ranges = [[start,end],...] of code ($t).
  // isa: instruction set of the core (isaOf); without it every encoding up to Armv8.1-M is decoded.
  // pool (sharePool()): the new instructions share their texts and register lists and cannot be executed.
  function disasm(mem, start, end, cache, isa, pool) {
    const out = [];
    let a = start >>> 0,
      it = 0,
      vpt = 0;
    while (a < end) {
      const hw = mem.r16(a);
      const is32 = hw >>> 11 >= 0x1d;
      if (is32 && a + 2 >= end) break;
      const inIT = (it & 0xf) !== 0;
      let ins = cache ? cache.get(a) : null;
      if (!ins) {
        ins = annotate(is32 ? d32(hw, mem.r16(a + 2), a, inIT, isa) : d16(hw, a, inIT, isa));
        if (pool) share(ins, pool);
        if (cache) cache.set(a, ins);
      }
      ins.itc = inIT ? it >>> 4 : -1;
      // MVE VPT block: suffix t/e of predicated vector instructions (same mask stepping as VPR.MASK)
      if (vpt && ins.vpred) {
        ins.vpc = vpt & 0x10 ? 'e' : 't';
        const m = vpt & 15;
        vpt = m & 7 ? (m > 8 !== !!(vpt & 0x10) ? 0x10 : 0) | ((m << 1) & 15) : 0;
      } else {
        ins.vpc = '';
        vpt = 0;
      }
      if (ins.vptMk) vpt = ins.vptMk;
      out.push(ins);
      if (ins.isIT) it = ins.raw & 0xff;
      else if (inIT) it = (it & 7) === 0 ? 0 : (it & 0xe0) | ((it << 1) & 0x1f);
      a = (a + ins.size) >>> 0;
    }
    return out;
  }
  function insText(ins) {
    let mn = ins.mn;
    if (ins.itc !== undefined && ins.itc >= 0 && !ins.isIT && ins.cond < 0) {
      // conditional in IT: insert condition before width suffix
      const c = CC[ins.itc];
      const dot = mn.indexOf('.');
      mn = dot >= 0 ? mn.slice(0, dot) + c + mn.slice(dot) : mn + c;
    }
    if (ins.vpc) {
      const dot = mn.indexOf('.');
      mn = dot >= 0 ? mn.slice(0, dot) + ins.vpc + mn.slice(dot) : mn + ins.vpc;
    }
    return mn + (ins.ops ? ' ' + ins.ops : '');
  }

  CL.Thumb = {
    CPU,
    Memory,
    MemFault,
    disasm,
    sharePool,
    insText,
    REG,
    CC,
    hx,
    MAGIC_RET,
    f32bits,
    bitsf32,
    d16,
    d32,
    isaOf,
    ISA_FULL,
    annotate,
    // shared with mve.js (FP16 scalar instructions, vector loads)
    fp: {
      NANF,
      nanPick,
      nanFused,
      nanChained,
      nanMinMax,
      nanConvert,
      fmaOdd,
      fma64,
      keepSign,
      // FPSCR exceptions, rounding modes, flush-to-zero and default NaN (scalar half precision in mve.js, tests)
      FMT16,
      FMT16CV,
      FMT32,
      FMT64,
      fpx,
      flushIn,
      nanOut,
      xBin,
      xChain,
      xFma,
      xSqrt,
      xRint,
      xCmp,
      xMaxMin,
      fAdd,
      fSub,
      fMul,
      fDiv,
      fSqrt,
      fmaV,
      toFixed,
      fromFixed,
      roundIntV,
      cvtV,
      cvtNaN,
      toHalf,
      fromHalf,
      halfBits,
    },
    needAlign,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
