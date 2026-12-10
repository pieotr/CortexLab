/* CortexLab: Armv8.1-M (Cortex-M55) instructions outside Armv8-M Mainline: Helium (MVE), FP16, CSEL, CLRM, BF.
 *
 * Encodings come from mve_tab.js (generated from LLVM TableGen records by tools/gen_mve.py), so decoding and
 * the text agree with llvm-objdump. This file gives each record its meaning: registers read and written for
 * the timing models and an executor for the emulator.
 *
 * MVE state: Q0-Q7 alias S0-S31 (the same 128-byte buffer as the FPU registers), VPR.P0 (c.p0, one bit per
 * byte lane), the VPT block mask (c.vptMask) and tail predication of DLSTP/WLSTP loops (c.ltp = elements per
 * vector, 0 = off; set in thumb.js). Instructions execute whole (no beat interleaving). Predicated loads zero
 * inactive lanes, other instructions keep them, stores skip them.
 */
(function (CL) {
  'use strict';

  const REG = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9', 'r10', 'r11', 'r12', 'sp', 'lr', 'pc'];
  const CC = ['eq', 'ne', 'hs', 'lo', 'mi', 'pl', 'vs', 'vc', 'hi', 'ls', 'ge', 'lt', 'gt', 'le', 'al', ''];
  const E = Object.freeze([]);
  const hx = (v) => '0x' + (v >>> 0).toString(16);

  // ---------------------------------------------------------------- table
  const BUCKET = Array.from({ length: 256 }, () => []);
  const BY_NAME = new Map();
  for (const [name, mask, val, asm, ops] of CL.MVE_TAB || []) {
    const e = {
      name,
      mask: mask >>> 0,
      val: val >>> 0,
      asm,
      ops: ops.map((s) => {
        const i = s.indexOf(':', 2),
          j = s.lastIndexOf(':');
        const bits = s.slice(j + 1);
        return {
          o: s[0] === 'o',
          n: s.slice(2, i),
          k: s.slice(i + 1, j),
          bits: bits ? bits.split(',').map(Number) : E,
        };
      }),
    };
    BY_NAME.set(name, e);
    for (let b = 0; b < 256; b++) if ((((b << 24) ^ e.val) & e.mask & 0xff000000) === 0) BUCKET[b].push(e);
  }

  function field(raw, bits) {
    let v = 0;
    for (let i = 0; i < bits.length; i++) v = (v << 1) | ((raw >>> bits[i]) & 1);
    return v >>> 0;
  }
  function fieldValue(o, raw) {
    let v = field(raw, o.bits);
    if (o.k === 're') v <<= 1;
    else if (o.k === 'ro') v = (v << 1) | 1;
    return v;
  }
  function valid(k, v) {
    switch (k) {
      case 'q':
        return v < 8;
      case 'q2':
        return v < 7;
      case 'q4':
        return v < 5;
      case 'r':
      case 'rbr':
        return v !== 13 && v !== 15;
      case 'rn':
      case 'rbn':
        return v !== 15;
      case 'd':
        return v < 16;
      case 'fcfp':
        return v !== 2 && v !== 3;
      case 'ro':
        return v !== 13 && v !== 15;
      case 'rzn':
        return v !== 13;
      default:
        if (k.startsWith('ai7') && k[3] !== 't') {
          const b = (v >>> 8) & 15;
          return b !== 15 && !(b === 13 && k.endsWith('w'));
        }
        if (k.startsWith('arq')) return ((v >>> 3) & 15) !== 15;
        return true;
    }
  }

  /** Finds the record for a 32-bit word (hw1 << 16 | hw2); returns {e, f} (f: operand values) or null. */
  function lookup(raw) {
    raw >>>= 0;
    const list = BUCKET[raw >>> 24];
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if ((raw & e.mask) >>> 0 !== e.val) continue;
      const f = {};
      let ok = true;
      for (const o of e.ops) {
        if (!o.bits.length) continue;
        const v = fieldValue(o, raw);
        if (!valid(o.k, v)) {
          ok = false;
          break;
        }
        f[o.n] = v;
      }
      if (ok && extraCheck(e, f, raw)) return { e, f };
    }
    return null;
  }
  // checks LLVM makes in C++ decoders (DecodeMVEModImmInstruction, DecodeMVEOverlappingLongShift, …)
  function extraCheck(e, f, raw) {
    const n = e.name;
    if (n === 't2CLRM' && !(raw & 0xdfff)) return false;
    // CSEL family and BFCSEL with condition 111x, branch future with boff = 0 (LE/DLS/WLS space): UNPREDICTABLE
    if ((n.startsWith('t2CS') && f.fcond >= 14) || (n === 't2BFic' && f.bcond >= 14)) return false;
    if (n.startsWith('t2BF') && !f.b_label) return false;
    if (n.startsWith('MVE_VMOVimm') || n.startsWith('MVE_VMVNimm')) {
      const cmode = (raw >>> 8) & 15,
        op = (raw >>> 5) & 1;
      if (cmode === 15 && op) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- operand text
  function modImm(raw) {
    // AdvSIMDExpandImm(op, cmode, imm8) -> [lo32, hi32]
    const op = (raw >>> 5) & 1,
      cmode = (raw >>> 8) & 15,
      imm8 = (((raw >>> 28) & 1) << 7) | (((raw >>> 16) & 7) << 4) | (raw & 15);
    let lo = 0;
    switch (cmode >>> 1) {
      case 0:
        lo = imm8;
        break;
      case 1:
        lo = imm8 << 8;
        break;
      case 2:
        lo = imm8 << 16;
        break;
      case 3:
        lo = imm8 << 24;
        break;
      case 4:
        lo = imm8 | (imm8 << 16);
        break;
      case 5:
        lo = (imm8 << 8) | (imm8 << 24);
        break;
      case 6:
        lo = cmode & 1 ? (imm8 << 16) | 0xffff : (imm8 << 8) | 0xff;
        break;
      case 7:
        if (!(cmode & 1) && !op) lo = imm8 * 0x01010101;
        else if (!(cmode & 1) && op) {
          let l = 0,
            h = 0;
          for (let i = 0; i < 4; i++) if ((imm8 >>> i) & 1) l |= 0xff << (8 * i);
          for (let i = 0; i < 4; i++) if ((imm8 >>> (i + 4)) & 1) h |= 0xff << (8 * i);
          return [l >>> 0, h >>> 0];
        } else {
          // floating-point: aBbbbbbc defgh000 0x0000
          const a = (imm8 >>> 7) & 1,
            b = (imm8 >>> 6) & 1;
          lo = (a << 31) | ((b ? 0x1f : 0x20) << 25) | ((imm8 & 0x3f) << 19);
        }
        break;
    }
    return [lo >>> 0, lo >>> 0];
  }
  function f16ToF32(h) {
    const s = h & 0x8000 ? -1 : 1,
      ex = (h >>> 10) & 31,
      m = h & 0x3ff;
    if (ex === 0) return s * m * 2 ** -24;
    if (ex === 31) return m ? NaN : s * Infinity;
    return s * (1 + m / 1024) * 2 ** (ex - 15);
  }
  function fimm8(i8, bits) {
    // VFPExpandImm for half precision: value = (-1)^a * 2^(e) * (16+frac)/16
    const a = (i8 >>> 7) & 1,
      b = (i8 >>> 6) & 1,
      c = (i8 >>> 4) & 3,
      frac = i8 & 15;
    const e = (b ? -c : c + 1) - (b ? 0 : 0);
    const exp = b ? c - 3 : c + 1;
    void e;
    void bits;
    return (a ? -1 : 1) * (1 + frac / 16) * 2 ** exp;
  }
  function expStr(v) {
    // LLVM prints FP immediates as %e
    if (v === 0) return '0.000000e+00';
    const s = v.toExponential(6);
    return s.replace(/e([+-])(\d)$/, 'e$10$2');
  }
  function fcName(k, v) {
    if (k === 'fci') return v ? 'ne' : 'eq';
    if (k === 'fcu') return v ? 'hi' : 'cs';
    if (k === 'fcs') return ['ge', 'lt', 'gt', 'le'][v];
    return ['eq', 'ne', '?', '?', 'ge', 'lt', 'gt', 'le'][v];
  }
  function maskLetters(m) {
    if (!m) return '';
    const n = 4 - (31 - Math.clz32(m & -m));
    let cur = 't',
      s = '';
    for (let k = 1; k < n; k++) {
      if ((m >>> (4 - k)) & 1) cur = cur === 't' ? 'e' : 't';
      s += cur;
    }
    return s;
  }
  function signedImm(off, U, scale) {
    return (U ? 1 : -1) * (off << scale);
  }
  // Decoded address operands: {base, off} (register or Q base), offsets already scaled and signed
  function addrOf(o, v, raw) {
    const k = o.k;
    const neg0 = !((v >>> 7) & 1) && !(v & 127);
    if (k.startsWith('ai7t')) return { rb: (v >>> 8) & 7, off: signedImm(v & 127, (v >>> 7) & 1, +k[4]), neg0 };
    if (k.startsWith('ai7'))
      return { rb: (v >>> 8) & 15, off: signedImm(v & 127, (v >>> 7) & 1, +k[3]), neg0, pre: k.indexOf('p') > 3 };
    if (k.startsWith('pi7')) return { off: signedImm(v & 127, (v >>> 7) & 1, +k[3]), neg0 };
    if (k.startsWith('arq')) return { rb: (v >>> 3) & 15, qo: v & 7, sh: +k[3] };
    if (k.startsWith('aq')) return { qb: (v >>> 8) & 7, off: signedImm(v & 127, (v >>> 7) & 1, +k[2]), neg0 };
    if (k === 'am5h') return { rb: (v >>> 9) & 15, off: signedImm(v & 255, (v >>> 8) & 1, 1), neg0: !(v & 0x1ff) };
    void raw;
    return null;
  }

  function opText(o, f, raw, a, ent) {
    const v = f[o.n];
    switch (o.k) {
      case 'q':
        return 'q' + v;
      case 'q2':
        return '{q' + v + ', q' + (v + 1) + '}';
      case 'q4':
        return '{q' + v + ', q' + (v + 1) + ', q' + (v + 2) + ', q' + (v + 3) + '}';
      case 'r':
      case 'ra':
      case 'rn':
      case 're':
      case 'ro':
        return REG[v];
      case 'rz':
      case 'rzn':
        return v === 15 ? 'zr' : REG[v];
      case 'lr':
        return 'lr';
      case 's':
        return 's' + v;
      case 'd':
        return 'd' + v;
      case 'p0':
        return 'p0';
      case 'imm':
        return '#' + v;
      case 'shr8':
        return '#' + (8 - v);
      case 'shr16':
        return '#' + (16 - v);
      case 'shr32':
        return '#' + (32 - v);
      case 'lsh':
        return '#' + (v || 32);
      case 'sat':
        return '#' + (v ? 48 : 64);
      case 'p2':
        return '#' + (1 << v);
      case 'rot':
        return '#' + v * 90;
      case 'rot1':
        return '#' + (v ? 270 : 90);
      case 'fbits':
        return '#' + fbitsOf(ent, v);
      case 'fbits16':
        return '#' + (16 - v);
      case 'fbits32':
        return '#' + (32 - v);
      case 'fci':
      case 'fcu':
      case 'fcs':
      case 'fcfp':
        return fcName(o.k, v);
      case 'cond':
        return CC[v];
      case 'mask':
        return maskLetters(v);
      case 'idx':
        return '[' + v + ']';
      case 'pidx2':
        return '[' + (f[ent.ops.find((x) => x.k === 'pidx0').n] + 2) + ']';
      case 'pidx0':
        return '[' + v + ']';
      case 'rbn':
      case 'rbr':
      case 'rbt':
        return '[' + REG[v] + ']';
      case 'mimm':
        return mimmText(ent, raw);
      case 'fimm':
        return '#' + expStr(fimm8(((v >>> 4) << 4) | (v & 15)));
      case 'rlist':
        return rlistText(raw);
      default:
        break;
    }
    if (o.k === 'lbl:bfafter_target') {
      // BFCSEL: the else address follows the branch point instruction (T = 1: 32-bit, 0: 16-bit)
      const bo = ent.ops.find((x) => x.n === 'b_label');
      return hx(labelOf(bo, f[bo.n], a) + (v ? 4 : 2));
    }
    if (o.k.startsWith('lbl:')) return hx(labelOf(o, v, a));
    const ad = addrOf(o, v, raw);
    if (ad) {
      if (ad.qo !== undefined) return '[' + REG[ad.rb] + ', q' + ad.qo + (ad.sh ? ', uxtw #' + ad.sh : '') + ']';
      const base = ad.qb !== undefined ? 'q' + ad.qb : ad.rb !== undefined ? (ad.am5 ? REG[ad.rb] : REG[ad.rb]) : null;
      const imm = ad.neg0 ? '#-0' : '#' + ad.off;
      if (base === null) return ', ' + imm;
      if (ad.neg0 || ad.off !== 0 || ad.pre) return '[' + base + ', ' + imm + ']';
      return '[' + base + ']';
    }
    return '?' + o.k;
  }
  function fbitsOf(ent, v) {
    // MVE VCVT fixed-point: imm6 = bit21:bits20..16 (bit 21 set for 32-bit lanes, bit 20 set for 16-bit)
    return /f16|16f/.test(ent.name) ? 32 - (v | 16) + 0 : 64 - (v | 32);
  }
  function mimmText(ent, raw) {
    const [lo, hi] = modImm(raw);
    const n = ent.name;
    if (n === 'MVE_VMOVimmf32') return '#' + expStr(new Float32Array(new Uint32Array([lo]).buffer)[0]);
    if (n === 'MVE_VMOVimmi64') return '#0x' + ((BigInt(hi) << 32n) | BigInt(lo)).toString(16);
    if (/i8$/.test(n)) return '#0x' + (lo & 0xff).toString(16);
    if (/i16$/.test(n)) return '#0x' + (lo & 0xffff).toString(16);
    return '#0x' + lo.toString(16);
  }
  function rlistText(raw) {
    const out = [];
    for (let i = 0; i < 16; i++) if (raw & (1 << i)) out.push(i === 15 ? 'apsr' : REG[i]);
    return '{' + out.join(', ') + '}';
  }
  function labelOf(o, v, a) {
    const t = o.k.slice(4);
    const nb = o.bits.length;
    // branch point of BF/BFX/BFL/BFLX/BFCSEL: PC (address + 4) + boff * 2
    if (t.startsWith('bflabel_u')) return (a + 4 + v * 2) >>> 0;
    // signed / unsigned labels: field is imm:low bit (imm<<1 | bit11 as in LE/WLS)
    let off;
    if (t === 'lelabel_u11') off = -(((v >>> 1) << 2) | ((v & 1) << 1));
    else if (t === 'wlslabel_u11') off = ((v >>> 1) << 2) | ((v & 1) << 1);
    else {
      // bflabel_sNN: immediate with the T bit (bit 11) last, scaled by 2
      const raw = ((v >>> 1) << 1) | (v & 1);
      off = ((raw << (32 - nb)) >> (32 - nb)) * 2;
    }
    return (a + 4 + off) >>> 0;
  }

  // preferred names that llvm-objdump prints instead of the record's mnemonic
  const ALIAS = {
    vmladav: 'vmlav',
    vmladava: 'vmlava',
    vmlaldav: 'vmlalv',
    vmlaldava: 'vmlalva',
    vrmlaldavh: 'vrmlalvh',
    vrmlaldavha: 'vrmlalvha',
  };

  /** Disassembly text from the record's asm string: [mnemonic, operands]. */
  function text(e, f, raw, a) {
    let s = e.asm.replace(/\$\{(vp|p)\}|\{\$p\}/g, '');
    s = s.replace(/\$\{?(\w+)\}?/g, (m, nm) => {
      const o = e.ops.find((x) => x.n === nm);
      if (!o) return m;
      return opText(o, f, raw, a, e);
    });
    s = s.replace(/ ,/g, ',');
    const sp = s.indexOf(' ');
    let mn = sp < 0 ? s : s.slice(0, sp);
    const dot = mn.indexOf('.'),
      stem = dot < 0 ? mn : mn.slice(0, dot);
    if (ALIAS[stem]) mn = ALIAS[stem] + mn.slice(stem.length);
    if (e.name === 'MVE_VORR' && f.Qn === f.Qm) return ['vmov', 'q' + f.Qd + ', q' + f.Qm];
    if (e.name.startsWith('t2CS') && f.Rn === f.Rm && f.fcond < 14) {
      // CINC/CINV/CNEG, CSET/CSETM: condition printed inverted
      const inv = CC[f.fcond ^ 1],
        rd = REG[f.Rd],
        rn = f.Rn === 15 ? 'zr' : REG[f.Rn];
      if (f.Rn === 15 && e.name === 't2CSINC') return ['cset', rd + ', ' + inv];
      if (f.Rn === 15 && e.name === 't2CSINV') return ['csetm', rd + ', ' + inv];
      const al = { t2CSINC: 'cinc', t2CSINV: 'cinv', t2CSNEG: 'cneg' }[e.name];
      if (al) return [al, rd + ', ' + rn + ', ' + inv];
    }
    return [mn, sp < 0 ? '' : s.slice(sp + 1).trim()];
  }

  // ---------------------------------------------------------------- decode entry point (from thumb.js)
  function decode(ins, raw, a) {
    const m = lookup(raw);
    if (!m) return null;
    const { e, f } = m;
    const [mn, ops] = text(e, f, raw, a);
    ins.mn = mn;
    ins.ops = ops;
    ins.rec = e.name;
    ins.cls = 'mve';
    ins.vpred = e.ops.some((o) => o.k === 'vpn' || o.k === 'vpr');
    // VPT/VPST open a VPT block: its mask is used by disasm() to print the t/e suffixes
    if (f.Mk !== undefined && /^MVE_VP(T|ST)/.test(e.name)) ins.vptMk = f.Mk;
    ins.x = (c) => c.fault('MVE: brak semantyki ' + e.name + ' @' + hx(ins.addr));
    build(ins, e, f, raw);
    return ins;
  }

  // ================================================================ semantics
  // ---- vector register views over the FPU register buffer (Q0-Q7 = S0-S31)
  function V(c) {
    let v = c._qv;
    if (!v || v.buf !== c.s.buffer) {
      const b = c.s.buffer;
      v = c._qv = {
        buf: b,
        u8: new Uint8Array(b),
        i8: new Int8Array(b),
        u16: new Uint16Array(b),
        i16: new Int16Array(b),
        u32: new Uint32Array(b),
        i32: new Int32Array(b),
        f32: new Float32Array(b),
      };
    }
    return v;
  }
  /** Active byte lanes (bit i = byte i of a Q register): VPT predicate and tail predication. */
  function pmask(c) {
    let m = c.vptMask ? c.p0 & 0xffff : 0xffff;
    if (c.ltp && c.r[14] <= c.ltp) {
      const n = c.r[14] * (16 / c.ltp);
      m &= n >= 16 ? 0xffff : (1 << n) - 1;
    }
    return m;
  }
  function vptAdvance(c) {
    const m = c.vptMask;
    if (!m) return;
    if (m > 8) c.p0 = ~c.p0 & 0xffff;
    c.vptMask = (m << 1) & 15;
  }
  function get(v, q, e, es, sg) {
    if (es === 8) return sg ? v.i8[q * 16 + e] : v.u8[q * 16 + e];
    if (es === 16) return sg ? v.i16[q * 8 + e] : v.u16[q * 8 + e];
    return sg ? v.i32[q * 4 + e] : v.u32[q * 4 + e];
  }
  function set(v, q, e, es, x) {
    if (es === 8) v.u8[q * 16 + e] = x;
    else if (es === 16) v.u16[q * 8 + e] = x;
    else v.u32[q * 4 + e] = x;
  }
  const FB = new ArrayBuffer(8),
    FBf = new Float32Array(FB),
    FBu = new Uint32Array(FB);
  function b2f(b) {
    FBu[0] = b;
    return FBf[0];
  }
  function f2b(x) {
    if (Number.isNaN(x)) return 0x7fc00000;
    FBf[0] = x;
    return FBu[0];
  }
  function rneInt(v) {
    const f = Math.floor(v),
      d = v - f;
    if (d > 0.5) return f + 1;
    if (d < 0.5) return f;
    return f % 2 === 0 ? f : f + 1;
  }
  /**
   * Double -> half (bits), round to nearest even. alt: FPSCR.AHP alternative half precision (exponent 31 encodes
   * normal numbers; infinities and overflow saturate to the largest magnitude, NaNs are handled by the caller).
   */
  function f2h(x, alt) {
    if (Number.isNaN(x)) return 0x7e00;
    const s = x < 0 || Object.is(x, -0) ? 0x8000 : 0;
    x = Math.abs(x);
    if (x === Infinity) return s | (alt ? 0x7fff : 0x7c00);
    if (x === 0) return s;
    if (x < 2 ** -14) return s | rneInt(x * 2 ** 24);
    let e = Math.floor(Math.log2(x));
    if (2 ** e > x) e--;
    else if (2 ** (e + 1) <= x) e++;
    let m = rneInt((x / 2 ** e - 1) * 1024);
    if (m === 1024) {
      m = 0;
      e++;
    }
    if (e > (alt ? 16 : 15)) return s | (alt ? 0x7fff : 0x7c00);
    return s | ((e + 15) << 10) | m;
  }
  const h2f = f16ToF32;
  /** Half bits -> number for conversions: with FPSCR.AHP = 1 exponent 31 is a normal number (no inf/NaN). */
  const h2fA = (h, alt) =>
    alt && (h & 0x7c00) === 0x7c00 ? (h & 0x8000 ? -1 : 1) * (1 + (h & 0x3ff) / 1024) * 65536 : h2f(h);
  /** Number -> half bits for conversions (FPConvert): with AHP a NaN becomes a zero of the same sign. */
  const f2hA = (x, alt, neg) => (alt && Number.isNaN(x) ? (neg ? 0x8000 : 0) : f2h(x, alt));
  const AHP = (c) => (c.fpscr >>> 26) & 1;
  // MVE floating point uses StandardFPSCRValue(): single precision flushes subnormal inputs and results to
  // zero (FZ = 1) and returns the default NaN (DN = 1); half precision follows FPSCR.FZ16 (0 after reset):
  // FZH holds FPSCR.FZ16 for the vector instruction being executed (set by the executor wrapper in build()).
  const F32_MIN = 2 ** -126,
    F16_MIN = 2 ** -14;
  let FZH = 0;
  /** Half bits -> number, flushing subnormals to a signed zero when FPSCR.FZ16 = 1 (FPUnpack). */
  const h2fz = (h) => (FZH && !(h & 0x7c00) ? (h & 0x8000 ? -0 : 0) : h2f(h));
  function getf(v, q, e, es) {
    if (es === 16) return h2fz(v.u16[q * 8 + e]);
    const x = v.f32[q * 4 + e];
    return x !== 0 && x > -F32_MIN && x < F32_MIN ? (x < 0 ? -0 : 0) : x;
  }
  function setf(v, q, e, es, x) {
    // FPRound with FZ16: a result below the smallest normal (before rounding) becomes a signed zero
    if (es === 16) v.u16[q * 8 + e] = FZH && x !== 0 && x > -F16_MIN && x < F16_MIN ? (x < 0 ? 0x8000 : 0) : f2h(x);
    else if (Number.isNaN(x)) v.u32[q * 4 + e] = 0x7fc00000;
    else v.f32[q * 4 + e] = x !== 0 && x > -F32_MIN && x < F32_MIN ? (x < 0 ? -0 : 0) : x;
  }
  /** Rounds a double result to the element format (for chained operations). */
  function rnd(x, es) {
    return es === 16 ? h2f(f2h(x)) : es === 32 ? Math.fround(x) : x;
  }
  function scalarOf(r, es, sg, fl) {
    if (fl) {
      if (es === 16) return h2fz(r & 0xffff);
      const x = b2f(r >>> 0);
      return x !== 0 && x > -F32_MIN && x < F32_MIN ? (x < 0 ? -0 : 0) : x;
    }
    if (es === 8) return sg ? (r << 24) >> 24 : r & 0xff;
    if (es === 16) return sg ? (r << 16) >> 16 : r & 0xffff;
    return sg ? r | 0 : r >>> 0;
  }
  const QC = 0x08000000;
  // FPSCR.QC is set only when a lane that saturates is active (pseudocode: `if sat && elmtMask[e * (esize >> 3)]`);
  // element loops set QON to the predicate bit of the lowest byte of the destination element and restore it to 1.
  let QON = 1;
  function satS(c, x, es) {
    const mx = 2 ** (es - 1) - 1,
      mn = -(2 ** (es - 1));
    if (x > mx) {
      if (QON) c.fpscr |= QC;
      return mx;
    }
    if (x < mn) {
      if (QON) c.fpscr |= QC;
      return mn;
    }
    return x;
  }
  function satU(c, x, es) {
    const mx = 2 ** es - 1;
    if (x > mx) {
      if (QON) c.fpscr |= QC;
      return mx;
    }
    if (x < 0) {
      if (QON) c.fpscr |= QC;
      return 0;
    }
    return x;
  }
  function satSB(c, x, es) {
    const mx = (1n << BigInt(es - 1)) - 1n,
      mn = -(1n << BigInt(es - 1));
    if (x > mx) {
      if (QON) c.fpscr |= QC;
      return Number(mx);
    }
    if (x < mn) {
      if (QON) c.fpscr |= QC;
      return Number(mn);
    }
    return Number(x);
  }
  // (a*b) >> es with optional rounding, for es <= 32 (BigInt for 32-bit lanes)
  function mulHi(a, b, es, round) {
    if (es < 32) return Math.floor((a * b + (round ? 2 ** (es - 1) : 0)) / 2 ** es);
    return Number((BigInt(a) * BigInt(b) + (round ? 1n << 31n : 0n)) >> 32n);
  }
  // saturating doubling multiply high with rounding constant / accumulator, QEMU do_vqdmlah (a*b*2 + c<<es + rc) >> es
  function qdmlah(c, a, b, acc, es, round) {
    if (es < 32) {
      const r = 2 * a * b + acc * 2 ** es + (round ? 2 ** (es - 1) : 0);
      return satS(c, Math.floor(r / 2 ** es), es);
    }
    const r = 2n * BigInt(a) * BigInt(b) + (BigInt(acc) << 32n) + (round ? 1n << 31n : 0n);
    return satSB(c, r >> 32n, 32);
  }
  function qdmladh(c, a, b, cc, d, es, round, sub) {
    if (es < 32) {
      const r = 2 * (sub ? a * b - cc * d : a * b + cc * d) + (round ? 2 ** (es - 1) : 0);
      return satS(c, Math.floor(r / 2 ** es), es);
    }
    const p = BigInt(a) * BigInt(b),
      q = BigInt(cc) * BigInt(d);
    const r = 2n * (sub ? p - q : p + q) + (round ? 1n << 31n : 0n);
    return satSB(c, r >> 32n, 32);
  }
  // shift by a signed register amount (VSHL/VRSHL/VQSHL/VQRSHL by vector or scalar): shift = SInt(b<7:0>)
  function shlReg(c, a, sh, es, sg, round, sat) {
    sh = (sh << 24) >> 24;
    if (sh >= 0) {
      if (!sat) {
        if (sh >= es) return 0;
        return es === 32 ? (sg ? (a << sh) | 0 : (a << sh) >>> 0) : a * 2 ** sh;
      }
      if (a === 0) return 0;
      const r = sh >= 64 ? (a > 0 ? Infinity : -Infinity) : a * 2 ** sh;
      return sg ? satS(c, r, es) : satU(c, r, es);
    }
    const n = -sh;
    if (n >= 64 || (!round && n >= es)) return sg && a < 0 && !round ? -1 : 0;
    const d = 2 ** n;
    const r = round ? Math.floor((a + d / 2) / d) : Math.floor(a / d);
    return r;
  }
  function clz(v, es) {
    v = es === 32 ? v >>> 0 : v & (2 ** es - 1);
    return Math.clz32(v) - (32 - es);
  }
  function cls(v, es) {
    // count leading sign bits (excluding the sign bit)
    const u = v < 0 ? ~v : v;
    return clz(u & (2 ** es - 1), es) - 1;
  }
  function revbits(v, es) {
    let r = 0;
    for (let i = 0; i < es; i++) if ((v >>> i) & 1) r |= 1 << (es - 1 - i);
    return r >>> 0;
  }
  function maxnm(a, b) {
    if (Number.isNaN(a)) return b;
    if (Number.isNaN(b)) return a;
    if (a === 0 && b === 0) return Object.is(a, -0) && Object.is(b, -0) ? -0 : 0;
    return a > b ? a : b;
  }
  function minnm(a, b) {
    if (Number.isNaN(a)) return b;
    if (Number.isNaN(b)) return a;
    if (a === 0 && b === 0) return Object.is(a, -0) || Object.is(b, -0) ? -0 : 0;
    return a < b ? a : b;
  }
  // FPMaxNum / FPMinNum of vector lanes (StandardFPSCRValue, DN = 1): a quiet NaN loses against a number, a
  // signalling NaN (or two NaNs) gives the default NaN. The NaN kind is only visible in the element bits.
  const nanB = (b, es) => (es === 16 ? (b & 0x7fff) > 0x7c00 : (b & 0x7fffffff) >>> 0 > 0x7f800000);
  const sNanB = (b, es) => nanB(b, es) && !(b & (es === 16 ? 0x200 : 0x400000));
  function maxminNum(x, y, bx, by, es, isMax) {
    const nx = nanB(bx, es),
      ny = nanB(by, es);
    if (nx || ny) {
      if ((nx && ny) || sNanB(bx, es) || sNanB(by, es)) return NaN;
      return nx ? y : x;
    }
    return isMax ? maxnm(x, y) : minnm(x, y);
  }
  function rintEven(x) {
    if (!isFinite(x) || x === 0) return x;
    const r = rneInt(x);
    return r === 0 && x < 0 ? -0 : r;
  }
  function rintAway(x) {
    if (!isFinite(x)) return x;
    const r = Math.sign(x) * Math.round(Math.abs(x));
    return r === 0 && x < 0 ? -0 : r;
  }
  const RINT = { a: rintAway, n: rintEven, p: Math.ceil, m: Math.floor, z: Math.trunc, x: rintEven, r: rintEven };
  function fp2int(x, es, uns, rmode) {
    if (Number.isNaN(x)) return 0;
    const t = (RINT[rmode] || Math.trunc)(x);
    const mx = uns ? 2 ** es - 1 : 2 ** (es - 1) - 1,
      mn = uns ? 0 : -(2 ** (es - 1));
    return t > mx ? mx : t < mn ? mn : t;
  }
  function fcmp(cond, a, b) {
    const un = Number.isNaN(a) || Number.isNaN(b);
    switch (cond) {
      case 'eq':
        return a === b;
      case 'ne':
        return un || a !== b;
      case 'ge':
        return !un && a >= b;
      case 'lt':
        return un || a < b;
      case 'gt':
        return !un && a > b;
      default:
        return un || a <= b;
    }
  }
  function icmp(cond, a, b) {
    switch (cond) {
      case 'eq':
        return a === b;
      case 'ne':
        return a !== b;
      case 'cs':
      case 'ge':
        return a >= b;
      case 'hi':
      case 'gt':
        return a > b;
      case 'lt':
        return a < b;
      default:
        return a <= b;
    }
  }

  // ---- memory
  // vector loads and stores need addresses aligned to the access size (UsageFault otherwise)
  function ld(c, a, n) {
    if (a & (n - 1)) c.alignFault(a, n, true);
    if (c.ea === undefined || c._eaSet !== c.icount) {
      c.ea = a;
      c._eaSet = c.icount;
    }
    return n === 1 ? c.mem.r8(a) : n === 2 ? c.mem.r16(a) : c.mem.r32(a);
  }
  function st(c, a, n, v) {
    if (a & (n - 1)) c.alignFault(a, n, true);
    if (c._eaSet !== c.icount) {
      c.ea = a;
      c._eaSet = c.icount;
    }
    if (n === 1) c.mem.w8(a, v);
    else if (n === 2) c.mem.w16(a, v);
    else c.mem.w32(a, v);
  }
  function sext(v, bits) {
    return bits === 32 ? v | 0 : (v << (32 - bits)) >> (32 - bits);
  }

  // ---- register sets for the timing models
  const SQ = (q) => [4 * q, 4 * q + 1, 4 * q + 2, 4 * q + 3];
  function regsets(ins, e, f) {
    const ri = [],
      wi = [],
      rs = [],
      ws = [];
    const add = (arr, xs) => {
      for (const x of xs) if (arr.indexOf(x) < 0) arr.push(x);
    };
    for (const o of e.ops) {
      const v = f[o.n];
      if (v === undefined) {
        if (o.k === 'lr') add(o.o ? wi : ri, [14]);
        continue;
      }
      const R = o.o ? wi : ri,
        S = o.o ? ws : rs;
      switch (o.k) {
        case 'q':
          add(S, SQ(v));
          break;
        case 'q2':
          add(S, SQ(v).concat(SQ(v + 1)));
          break;
        case 'q4':
          for (let i = 0; i < 4; i++) add(S, SQ(v + i));
          break;
        case 's':
          add(S, [v]);
          break;
        case 'd':
          add(S, [2 * v, 2 * v + 1]);
          break;
        case 'r':
        case 'ra':
        case 'rn':
        case 're':
        case 'ro':
        case 'rbn':
        case 'rbr':
        case 'rbt':
          add(R, [v]);
          break;
        case 'rz':
        case 'rzn':
          if (v !== 15) add(R, [v]);
          break;
        default: {
          const ad = addrOf(o, v);
          if (!ad) break;
          if (ad.rb !== undefined) {
            add(ri, [ad.rb]);
            ins.ar = [ad.rb];
          }
          if (ad.qo !== undefined) add(rs, SQ(ad.qo));
          if (ad.qb !== undefined) add(rs, SQ(ad.qb));
        }
      }
    }
    ins.ri = ri;
    ins.wi = wi;
    ins.rs = rs;
    ins.ws = ws;
  }

  // ---- decoding of the record into a context
  function ctx(e, f, raw) {
    const asm0 = e.asm.split(' ')[0].replace(/\$\{\w+\}|\{\$p\}/g, '');
    const parts = asm0.split('.');
    const dt = parts.slice(1);
    const t0 = dt[0] || '';
    const m = t0.match(/^([a-z]*)(\d+)$/);
    const X = {
      e,
      f,
      raw,
      name: e.name,
      stem: parts[0],
      dt,
      sgch: m ? m[1] : '',
      es: m ? +m[2] : 32,
    };
    X.sg = X.sgch === 's';
    X.fl = X.sgch === 'f';
    X.qd = f.Qd !== undefined ? f.Qd : f.Qda;
    X.qn = f.Qn;
    X.qm = f.Qm;
    X.rm = f.Rm !== undefined ? f.Rm : -1;
    return X;
  }

  const TMP = new Array(16);
  const PB = new Uint8Array(8);
  /** Predicated element write (MVE predicates bytes, not lanes): bytes of element i whose predicate bit
   *  is 0 keep their previous value. es up to 64 (64-bit x is a BigInt). */
  function pset(v, q, i, es, x, m, fl) {
    const nb = es >>> 3,
      full = nb === 8 ? 0xff : (1 << nb) - 1,
      lm = (m >>> (i * nb)) & full;
    if (!lm) return;
    const o = q * 16 + i * nb;
    if (lm !== full) for (let k = 0; k < nb; k++) PB[k] = v.u8[o + k];
    if (es === 64) {
      v.u32[(o >>> 2) + 0] = Number(x & 0xffffffffn);
      v.u32[(o >>> 2) + 1] = Number((x >> 32n) & 0xffffffffn);
    } else if (fl) setf(v, q, i, es, x);
    else set(v, q, i, es, x);
    if (lm !== full) for (let k = 0; k < nb; k++) if (!((lm >>> k) & 1)) v.u8[o + k] = PB[k];
  }
  function lanesOut(c, v, X, n, step, out, fl) {
    const m = pmask(c),
      qd = X.qd,
      es = X.es;
    for (let i = 0; i < n; i++) pset(v, qd, i, es, out[i], m, fl);
  }
  /** Element-wise Qd = fn(Qn[e] | Qm[e], Qm[e] | Rm, d) */
  function binop(X, fn, opt) {
    const { es, sg, fl } = X;
    const n = 128 / es,
      step = es >>> 3;
    const qa = opt && opt.unary ? X.qm : X.qn,
      qb = X.qm,
      rm = X.rm,
      qd = X.qd;
    const sgB = opt && opt.sgB !== undefined ? opt.sgB : sg;
    return (c) => {
      const v = V(c),
        m = pmask(c);
      const bs = rm >= 0 ? scalarOf(rm === 15 ? 0 : c.r[rm], es, sgB, fl) : 0;
      for (let i = 0; i < n; i++) {
        const a = fl ? getf(v, qa, i, es) : get(v, qa, i, es, sg);
        const b = rm >= 0 ? bs : fl ? getf(v, qb, i, es) : get(v, qb, i, es, sgB);
        const d = fl ? getf(v, qd, i, es) : get(v, qd, i, es, sg);
        QON = (m >>> (i * step)) & 1;
        TMP[i] = fn(a, b, d, c, i);
      }
      QON = 1;
      lanesOut(c, v, X, n, step, TMP, fl);
    };
  }

  // integer element-wise operations: (a, b, d, c, i, X) -> result
  function intOps(X) {
    const es = X.es,
      sg = X.sg,
      M = 2 ** es;
    const wrap = (x) => ((x % M) + M) % M;
    switch (X.stem) {
      case 'vadd':
        return (a, b) => wrap(a + b);
      case 'vsub':
        return (a, b) => wrap(a - b);
      case 'vmul':
        return es === 32 ? (a, b) => Math.imul(a, b) >>> 0 : (a, b) => wrap(a * b);
      case 'vhadd':
        return (a, b) => Math.floor((a + b) / 2);
      case 'vhsub':
        return (a, b) => Math.floor((a - b) / 2);
      case 'vrhadd':
        return (a, b) => Math.floor((a + b + 1) / 2);
      case 'vqadd':
        return (a, b, d, c) => (sg ? satS(c, a + b, es) : satU(c, a + b, es));
      case 'vqsub':
        return (a, b, d, c) => (sg ? satS(c, a - b, es) : satU(c, a - b, es));
      case 'vabd':
        return (a, b) => Math.abs(a - b);
      case 'vmax':
        return (a, b) => (a > b ? a : b);
      case 'vmin':
        return (a, b) => (a < b ? a : b);
      case 'vmulh':
        return (a, b) => mulHi(a, b, es, false);
      case 'vrmulh':
        return (a, b) => mulHi(a, b, es, true);
      case 'vqdmulh':
        return (a, b, d, c) => qdmlah(c, a, b, 0, es, false);
      case 'vqrdmulh':
        return (a, b, d, c) => qdmlah(c, a, b, 0, es, true);
      case 'vand':
        return (a, b) => a & b;
      case 'vbic':
        return (a, b) => a & ~b;
      case 'vorr':
        return (a, b) => a | b;
      case 'vorn':
        return (a, b) => a | ~b;
      case 'veor':
        return (a, b) => a ^ b;
      case 'vshl':
        return (a, b, d, c) => shlReg(c, a, b, es, sg, false, false);
      case 'vrshl':
        return (a, b, d, c) => shlReg(c, a, b, es, sg, true, false);
      case 'vqshl':
        return (a, b, d, c) => shlReg(c, a, b, es, sg, false, true);
      case 'vqrshl':
        return (a, b, d, c) => shlReg(c, a, b, es, sg, true, true);
      case 'vmla':
        return (a, b, d) => wrap(d + (es === 32 ? Math.imul(a, b) : a * b));
      case 'vmlas':
        return (a, b, d) => wrap((es === 32 ? Math.imul(d, a) : d * a) + b);
      case 'vqdmlah':
        return (a, b, d, c) => qdmlah(c, a, b, d, es, false);
      case 'vqrdmlah':
        return (a, b, d, c) => qdmlah(c, a, b, d, es, true);
      case 'vqdmlash':
        return (a, b, d, c) => qdmlah(c, a, d, b, es, false);
      case 'vqrdmlash':
        return (a, b, d, c) => qdmlah(c, a, d, b, es, true);
      case 'vbrsr':
        return (a, b) => {
          const n = b & 0xff;
          if (!n) return 0;
          const r = revbits(a, es);
          return n < es ? r >>> (es - n) : r;
        };
      default:
        return null;
    }
  }
  // Fused multiply-add for f32/f16 operands: the product is exact in a double; the sum is rounded to odd so
  // that the later rounding to the element format gives the correctly rounded fused result.
  const FMA_F = new Float64Array(1),
    FMA_U = new Uint32Array(FMA_F.buffer);
  function fmaR(a, b, c) {
    const p = a * b,
      s = p + c;
    if (!Number.isFinite(s) || s === 0) return s;
    const bb = s - p,
      err = p - (s - bb) + (c - bb);
    if (err === 0) return s;
    FMA_F[0] = s;
    if (FMA_U[0] & 1) return s;
    // move one ulp towards the exact value (s is even and inexact)
    const up = s > 0 === err > 0;
    if (up) {
      FMA_U[0] = (FMA_U[0] + 1) >>> 0;
      if (FMA_U[0] === 0) FMA_U[1]++;
    } else {
      if (FMA_U[0] === 0) FMA_U[1]--;
      FMA_U[0] = (FMA_U[0] - 1) >>> 0;
    }
    return FMA_F[0];
  }
  function fpOps(X) {
    const es = X.es;
    switch (X.stem) {
      case 'vadd':
        return (a, b) => a + b;
      case 'vsub':
        return (a, b) => a - b;
      case 'vmul':
        return (a, b) => a * b;
      case 'vabd':
        return (a, b) => Math.abs(rnd(a - b, es));
      case 'vfma':
        return (a, b, d) => fmaR(a, b, d);
      case 'vfms':
        return (a, b, d) => fmaR(-a, b, d);
      case 'vfmas':
        return (a, b, d) => fmaR(d, a, b);
      default:
        return null;
    }
  }
  /** VMAXNM / VMINNM (Qd = op(Qn, Qm)) and VMAXNMA / VMINNMA (Qda = op(|Qda|, |Qm|)) on element bits. */
  function maxminNumOp(X, isMax, abs) {
    const es = X.es,
      n = 128 / es,
      step = es >>> 3;
    const qa = abs ? X.qd : X.qn,
      qb = X.qm,
      mag = es === 16 ? 0x7fff : 0x7fffffff;
    return (c) => {
      const v = V(c);
      for (let i = 0; i < n; i++) {
        let x = getf(v, qa, i, es),
          y = getf(v, qb, i, es),
          bx = es === 16 ? v.u16[qa * 8 + i] : v.u32[qa * 4 + i],
          by = es === 16 ? v.u16[qb * 8 + i] : v.u32[qb * 4 + i];
        if (abs) {
          x = Math.abs(x);
          y = Math.abs(y);
          bx &= mag;
          by &= mag;
        }
        TMP[i] = maxminNum(x, y, bx, by, es, isMax);
      }
      lanesOut(c, v, X, n, step, TMP, true);
    };
  }

  // ---- loads and stores
  function memSize(stem) {
    return { b: 1, h: 2, w: 4, d: 8 }[stem[stem.length - 1]];
  }
  function contiguous(ins, X, load) {
    const { f, name } = X;
    const msz = memSize(X.stem),
      es = X.es === 64 ? 64 : X.es,
      esz = es >>> 3;
    const n = 16 / esz;
    const ao = X.e.ops.find((o) => /^(ai7|pi7)/.test(o.k));
    const ad = addrOf(ao, f[ao.n]);
    const post = /_post$/.test(name),
      pre = /_pre$/.test(name);
    const rb = post ? f.Rn : ad.rb,
      off = ad.off,
      qd = X.qd;
    const sgn = X.sgch === 's';
    ins.wb = pre || post;
    ins.ar = [rb];
    ins.mem = 'v';
    return (c) => {
      const v = V(c),
        m = pmask(c);
      const base = c.r[rb],
        a0 = (post ? base : base + off) >>> 0;
      c.ea = a0;
      c._eaSet = c.icount;
      for (let i = 0; i < n; i++) {
        const act = (m >>> (i * esz)) & 1,
          a = (a0 + i * msz) >>> 0;
        if (load) {
          let x = act ? ld(c, a, msz) : 0;
          if (sgn) x = sext(x, msz * 8);
          set(v, qd, i, es, x);
        } else if (act) st(c, a, msz, get(v, qd, i, es, false));
      }
      if (pre || post) c.r[rb] = (base + off) >>> 0;
    };
  }
  function gather(ins, X, load) {
    const { f, name } = X;
    const msz = memSize(X.stem);
    const es = X.stem === 'vldrd' || X.stem === 'vstrd' ? 64 : X.es,
      esz = es >>> 3,
      n = 16 / esz;
    const ao = X.e.ops.find((o) => /^(arq|aq)/.test(o.k));
    const ad = addrOf(ao, f[ao.n]);
    const qd = X.qd,
      sgn = X.sgch === 's',
      wb = /_pre$/.test(name);
    ins.mem = 'g';
    ins.gather = true;
    if (ad.rb !== undefined) ins.ar = [ad.rb];
    return (c) => {
      const v = V(c),
        m = pmask(c);
      const addrs = [];
      for (let i = 0; i < n; i++) {
        let a;
        if (ad.qo !== undefined) {
          const o = es === 64 ? v.u32[ad.qo * 4 + 2 * i] : get(v, ad.qo, i, es, false);
          a = (c.r[ad.rb] + o * 2 ** ad.sh) >>> 0;
        } else {
          const o = es === 64 ? v.u32[ad.qb * 4 + 2 * i] : v.u32[ad.qb * 4 + i];
          a = (o + ad.off) >>> 0;
        }
        addrs.push(a);
      }
      c.ea = addrs[0];
      c._eaSet = c.icount;
      c.vaddrs = addrs;
      for (let i = 0; i < n; i++) {
        const act = (m >>> (i * esz)) & 1,
          a = addrs[i];
        if (es === 64) {
          // doublewords go as two 32-bit beats, each predicated by its own lowest byte (QEMU DO_VLDR64_SG)
          const act1 = (m >>> (8 * i + 4)) & 1;
          if (load) {
            v.u32[qd * 4 + 2 * i] = act ? ld(c, a, 4) : 0;
            v.u32[qd * 4 + 2 * i + 1] = act1 ? ld(c, (a + 4) >>> 0, 4) : 0;
          } else {
            if (act) st(c, a, 4, v.u32[qd * 4 + 2 * i]);
            if (act1) st(c, (a + 4) >>> 0, 4, v.u32[qd * 4 + 2 * i + 1]);
          }
        } else if (load) {
          let x = act ? ld(c, a, msz) : 0;
          if (sgn) x = sext(x, msz * 8);
          set(v, qd, i, es, x);
        } else if (act) st(c, a, msz, get(v, qd, i, es, false));
      }
      if (wb)
        for (let i = 0; i < n; i++) {
          // 64-bit elements: only the low word holds the address (the high word is kept)
          if (es === 64) v.u32[ad.qb * 4 + 2 * i] = addrs[i];
          else v.u32[ad.qb * 4 + i] = addrs[i];
        }
    };
  }
  // VLD2x / VLD4x / VST2x / VST4x: offsets per beat (QEMU mve_helper.c, checked against the full deinterleave)
  const IL = {
    2: {
      8: [
        [0, 2, 12, 14],
        [4, 6, 8, 10],
      ],
      16: [
        [0, 1, 6, 7],
        [2, 3, 4, 5],
      ],
      32: [
        [0, 4, 24, 28],
        [8, 12, 16, 20],
      ],
    },
    4: {
      8: [
        [0, 1, 10, 11],
        [2, 3, 12, 13],
        [4, 5, 14, 15],
        [6, 7, 8, 9],
      ],
      16: [
        [0, 0, 5, 5],
        [1, 1, 6, 6],
        [2, 2, 7, 7],
        [3, 3, 4, 4],
      ],
      32: [
        [0, 1, 10, 11],
        [2, 3, 12, 13],
        [4, 5, 14, 15],
        [6, 7, 8, 9],
      ],
    },
  };
  function interleaved(ins, X, load) {
    const ways = +X.stem[3],
      pat = +X.stem[4],
      es = X.es;
    const off = IL[ways][es][pat];
    const q = X.f.VQd,
      rn = X.f.Rn,
      wb = /_wb$/.test(X.name);
    ins.ar = [rn];
    ins.wb = wb;
    ins.mem = 'v';
    return (c) => {
      const v = V(c),
        base = c.r[rn];
      c.ea = base;
      c._eaSet = c.icount;
      for (let beat = 0; beat < 4; beat++) {
        const o = off[beat];
        if (ways === 2) {
          if (es === 8) {
            const a = base + o * 2;
            if (load) {
              let d = ld(c, a >>> 0, 4);
              for (let e = 0; e < 4; e++, d >>>= 8) v.u8[(q + (e & 1)) * 16 + o + (e >>> 1)] = d & 255;
            } else {
              let d = 0;
              for (let e = 3; e >= 0; e--) d = (d << 8) | v.u8[(q + (e & 1)) * 16 + o + (e >>> 1)];
              st(c, a >>> 0, 4, d >>> 0);
            }
          } else if (es === 16) {
            const a = base + o * 4;
            if (load) {
              const d = ld(c, a >>> 0, 4);
              v.u16[q * 8 + o] = d & 0xffff;
              v.u16[(q + 1) * 8 + o] = d >>> 16;
            } else st(c, a >>> 0, 4, (v.u16[q * 8 + o] | (v.u16[(q + 1) * 8 + o] << 16)) >>> 0);
          } else {
            const a = base + o,
              r = q + (beat & 1);
            if (load) v.u32[r * 4 + (o >>> 3)] = ld(c, a >>> 0, 4);
            else st(c, a >>> 0, 4, v.u32[r * 4 + (o >>> 3)]);
          }
        } else if (es === 8) {
          const a = base + o * 4;
          if (load) {
            let d = ld(c, a >>> 0, 4);
            for (let e = 0; e < 4; e++, d >>>= 8) v.u8[(q + e) * 16 + o] = d & 255;
          } else {
            let d = 0;
            for (let e = 3; e >= 0; e--) d = (d << 8) | v.u8[(q + e) * 16 + o];
            st(c, a >>> 0, 4, d >>> 0);
          }
        } else if (es === 16) {
          const a = base + o * 8 + (beat & 1) * 4,
            y = (beat & 1) * 2;
          if (load) {
            const d = ld(c, a >>> 0, 4);
            v.u16[(q + y) * 8 + o] = d & 0xffff;
            v.u16[(q + y + 1) * 8 + o] = d >>> 16;
          } else st(c, a >>> 0, 4, (v.u16[(q + y) * 8 + o] | (v.u16[(q + y + 1) * 8 + o] << 16)) >>> 0);
        } else {
          const a = base + o * 4,
            y = (beat + (off[0] & 2)) & 3;
          if (load) v.u32[(q + y) * 4 + (o >>> 2)] = ld(c, a >>> 0, 4);
          else st(c, a >>> 0, 4, v.u32[(q + y) * 4 + (o >>> 2)]);
        }
      }
      if (wb) c.r[rn] = (base + (ways === 2 ? 32 : 64)) >>> 0;
    };
  }

  // ---- 64-bit scalar shifts (ASRL, LSLL, …, UQRSHLL)
  const B64 = (lo, hi) => (BigInt(hi >>> 0) << 32n) | BigInt(lo >>> 0);
  function sat64(c, x, bits, uns) {
    const mx = uns ? (1n << BigInt(bits)) - 1n : (1n << BigInt(bits - 1)) - 1n,
      mn = uns ? 0n : -(1n << BigInt(bits - 1));
    if (x > mx) {
      c.Q = 1;
      return mx;
    }
    if (x < mn) {
      c.Q = 1;
      return mn;
    }
    return x;
  }
  // shift a (BigInt, signed or unsigned) left by sh (negative: right), with rounding / saturation to `bits`
  function shift64(c, a, sh, round, satBits, uns) {
    let r;
    if (sh >= 0) {
      r = a << BigInt(Math.min(sh, 127));
      if (satBits) r = sat64(c, r, satBits, uns);
    } else {
      const n = BigInt(Math.min(-sh, 127));
      r = round ? (a + (1n << (n - 1n))) >> n : a >> n;
      if (satBits) r = sat64(c, r, satBits, uns);
    }
    return r;
  }
  function longShift(ins, X) {
    const { f, stem } = X;
    const lo = f.RdaLo,
      hi = f.RdaHi,
      rm = f.Rm !== undefined ? f.Rm : -1;
    const imm = f.imm !== undefined ? f.imm || 32 : 0;
    const satBits = f.sat !== undefined ? (f.sat ? 48 : 64) : 0;
    ins.cls = 'lshift';
    if (lo === undefined) {
      // 32-bit forms: SQSHL, UQSHL, SRSHR, URSHR (immediate), SQRSHR, UQRSHL (register)
      const rd = f.RdaDest !== undefined ? f.RdaDest : f.Rda;
      return (c) => {
        const uns = stem[0] === 'u';
        const a = uns ? BigInt(c.r[rd] >>> 0) : BigInt(c.r[rd] | 0);
        let r;
        if (stem === 'sqshl' || stem === 'uqshl') r = shift64(c, a, imm, false, 32, uns);
        else if (stem === 'srshr' || stem === 'urshr') r = shift64(c, a, -imm, true, 0, uns);
        else {
          const sh = (c.r[rm] << 24) >> 24;
          r = shift64(c, a, stem === 'sqrshr' ? -sh : sh, true, 32, uns);
        }
        c.r[rd] = Number(BigInt.asUintN(32, r));
      };
    }
    return (c) => {
      const u = B64(c.r[lo], c.r[hi]);
      const s = BigInt.asIntN(64, u);
      let r;
      const sh = rm >= 0 ? (c.r[rm] << 24) >> 24 : 0;
      switch (stem) {
        case 'asrl':
          r = rm >= 0 ? shift64(c, s, -sh, false, 0, false) : s >> BigInt(imm);
          break;
        case 'lsll':
          r = rm >= 0 ? (sh >= 0 ? u << BigInt(Math.min(sh, 64)) : u >> BigInt(Math.min(-sh, 64))) : u << BigInt(imm);
          break;
        case 'lsrl':
          r = u >> BigInt(imm);
          break;
        case 'sqshll':
          r = shift64(c, s, imm, false, 64, false);
          break;
        case 'uqshll':
          r = shift64(c, u, imm, false, 64, true);
          break;
        case 'srshrl':
          r = shift64(c, s, -imm, true, 0, false);
          break;
        case 'urshrl':
          r = shift64(c, u, -imm, true, 0, true);
          break;
        case 'sqrshrl':
          r = shift64(c, s, -sh, true, satBits, false);
          break;
        default:
          // uqrshll
          r = shift64(c, u, sh, true, satBits, true);
      }
      if (satBits === 48) r = stem === 'sqrshrl' ? BigInt.asIntN(48, r) : BigInt.asUintN(48, r);
      r = BigInt.asUintN(64, r);
      c.r[lo] = Number(r & 0xffffffffn);
      c.r[hi] = Number(r >> 32n);
    };
  }

  // ---- FP16 / scalar FP records (VFP namespace)
  function fp16(ins, X) {
    const { f, name } = X;
    const sd = f.Sd !== undefined ? f.Sd : f.dst,
      sn = f.Sn,
      sm = f.Sm !== undefined ? f.Sm : f.a;
    const H = (c, s) => h2f(c.s[s] & 0xffff);
    const W = (c, s, x) => {
      c.s[s] = f2h(x);
    };
    // scalar half precision follows FPSCR.DN = 0: NaN results are rebuilt from the operands (see thumb.js)
    const FP = CL.Thumb.fp,
      F = FP.NANF[16];
    const e16 = (c, s) => BigInt(c.s[s] & 0xffff);
    ins.cls = 'fparith';
    const bin = (fn, cls, nan) => {
      ins.cls = cls;
      return (c) => {
        const r = fn(H(c, sn), H(c, sm), H(c, sd));
        if (!Number.isNaN(r)) W(c, sd, r);
        else c.s[sd] = Number(nan(c));
      };
    };
    const n2 = (c) => FP.nanPick(F, [e16(c, sn), e16(c, sm)]);
    const neg = (x) => x ^ F.sign;
    const chained = (negP, negD) => (c) => FP.nanChained(F, e16(c, sn), e16(c, sm), e16(c, sd), negP, negD);
    const fused = (negN, negD) => (c) =>
      FP.nanFused(F, negD ? neg(e16(c, sd)) : e16(c, sd), negN ? neg(e16(c, sn)) : e16(c, sn), e16(c, sm));
    const fma = FP.fmaOdd;
    switch (name) {
      case 'VADDH':
        return bin((a, b) => a + b, 'fpadd', n2);
      case 'VSUBH':
        return bin((a, b) => a - b, 'fpadd', n2);
      case 'VMULH':
        return bin((a, b) => a * b, 'fpmul', n2);
      case 'VNMULH':
        return bin(
          (a, b) => -rnd(a * b, 16),
          'fpmul',
          (c) => neg(n2(c)),
        );
      case 'VDIVH':
        return bin((a, b) => a / b, 'fpdiv', n2);
      case 'VFMAH':
        return bin((a, b, d) => fma(a, b, d), 'fpmac', fused(0, 0));
      case 'VFMSH':
        return bin((a, b, d) => fma(-a, b, d), 'fpmac', fused(1, 0));
      case 'VFNMAH':
        return bin((a, b, d) => fma(-a, b, -d), 'fpmac', fused(1, 1));
      case 'VFNMSH':
        return bin((a, b, d) => fma(a, b, -d), 'fpmac', fused(0, 1));
      case 'VMLAH':
        return bin((a, b, d) => d + rnd(a * b, 16), 'fpmac', chained(0, 0));
      case 'VMLSH':
        return bin((a, b, d) => d - rnd(a * b, 16), 'fpmac', chained(1, 0));
      case 'VNMLAH':
        return bin((a, b, d) => -d - rnd(a * b, 16), 'fpmac', chained(1, 1));
      case 'VNMLSH':
        return bin((a, b, d) => -d + rnd(a * b, 16), 'fpmac', chained(0, 1));
      case 'VFP_VMAXNMH':
      case 'VFP_VMINNMH': {
        const f = name === 'VFP_VMAXNMH' ? maxnm : minnm;
        return (c) => {
          const r = FP.nanMinMax(F, e16(c, sn), e16(c, sm));
          if (r === null) W(c, sd, f(H(c, sn), H(c, sm)));
          else c.s[sd] = Number(r);
        };
      }
      case 'VABSH':
        return (c) => {
          c.s[sd] = c.s[sm] & 0x7fff;
        };
      case 'VNEGH':
        return (c) => {
          c.s[sd] = (c.s[sm] ^ 0x8000) & 0xffff;
        };
      case 'VSQRTH':
        ins.cls = 'fpdiv';
        return (c) => {
          const r = Math.sqrt(H(c, sm));
          if (!Number.isNaN(r)) W(c, sd, r);
          else c.s[sd] = Number(FP.nanPick(F, [e16(c, sm)]));
        };
      case 'VCMPH':
      case 'VCMPEH':
      case 'VCMPZH':
      case 'VCMPEZH': {
        ins.cls = 'fpcmp';
        ins.wfp = true;
        const zero = /Z/.test(name.slice(4));
        return (c) => {
          const a = H(c, sd),
            b = zero ? 0 : H(c, sm);
          const fl = Number.isNaN(a) || Number.isNaN(b) ? 3 : a === b ? 6 : a < b ? 8 : 2;
          c.fpscr = ((c.fpscr & 0x0fffffff) | (fl << 28)) >>> 0;
        };
      }
      case 'VINSH':
        ins.cls = 'fpmov';
        return (c) => {
          c.s[sd] = ((c.s[sd] & 0xffff) | (c.s[sm] << 16)) >>> 0;
        };
      case 'VMOVH':
        ins.cls = 'fpmov';
        return (c) => {
          c.s[sd] = c.s[sm] >>> 16;
        };
      case 'FCONSTH': {
        ins.cls = 'fpmov';
        const i8 = f.imm,
          val = f2h(fimm8(i8));
        return (c) => {
          c.s[sd] = val;
        };
      }
      case 'VMOVHR':
        ins.cls = 'fpxfer';
        return (c) => {
          c.s[f.Sn] = c.r[f.Rt] & 0xffff;
        };
      case 'VMOVRH':
        ins.cls = 'fpxfer';
        return (c) => {
          c.r[f.Rt] = c.s[f.Sn] & 0xffff;
        };
      case 'VLDRH':
      case 'VSTRH': {
        const ad = addrOf(
          X.e.ops.find((o) => o.k === 'am5h'),
          f.addr,
        );
        ins.ar = [ad.rb];
        ins.mem = 'h';
        const load = name === 'VLDRH';
        ins.cls = load ? 'fpload' : 'fpstore';
        return (c) => {
          const a = ((ad.rb === 15 ? (ins.addr + 4) & ~3 : c.r[ad.rb]) + ad.off) >>> 0;
          c.ea = a;
          if (a & 1) c.alignFault(a, 2, true);
          if (load) c.s[sd] = c.mem.r16(a);
          else c.mem.w16(a, c.s[sd] & 0xffff);
        };
      }
      case 'VCVTBHS':
      case 'VCVTTHS':
        ins.cls = 'fpcvt';
        return (c) => {
          const h = name === 'VCVTTHS' ? c.s[sm] >>> 16 : c.s[sm] & 0xffff,
            x = h2fA(h, AHP(c));
          if (!Number.isNaN(x)) c.f[sd] = x;
          else c.s[sd] = Number(FP.nanConvert(16, 32, BigInt(h)));
        };
      case 'VCVTBSH':
      case 'VCVTTSH':
        ins.cls = 'fpcvt';
        return (c) => {
          const x = c.f[sm],
            alt = AHP(c),
            h = !Number.isNaN(x) || alt ? f2hA(x, alt, c.s[sm] >>> 31) : Number(FP.nanConvert(32, 16, BigInt(c.s[sm])));
          c.s[sd] = name === 'VCVTTSH' ? ((c.s[sd] & 0xffff) | (h << 16)) >>> 0 : ((c.s[sd] & 0xffff0000) | h) >>> 0;
        };
      case 'VCVTBHD':
      case 'VCVTTHD':
        ins.cls = 'fpcvt';
        ins.dp = true;
        return (c) => {
          const h = name === 'VCVTTHD' ? c.s[sm] >>> 16 : c.s[sm] & 0xffff,
            x = h2fA(h, AHP(c));
          if (!Number.isNaN(x)) c.d[f.Dd] = x;
          else {
            const r = FP.nanConvert(16, 64, BigInt(h));
            c.s[2 * f.Dd] = Number(r & 0xffffffffn);
            c.s[2 * f.Dd + 1] = Number(r >> 32n);
          }
        };
      case 'VCVTBDH':
      case 'VCVTTDH':
        ins.cls = 'fpcvt';
        ins.dp = true;
        return (c) => {
          const x = c.d[f.Dm],
            alt = AHP(c),
            h =
              !Number.isNaN(x) || alt
                ? f2hA(x, alt, c.s[2 * f.Dm + 1] >>> 31)
                : Number(FP.nanConvert(64, 16, (BigInt(c.s[2 * f.Dm + 1]) << 32n) | BigInt(c.s[2 * f.Dm])));
          c.s[sd] = name === 'VCVTTDH' ? ((c.s[sd] & 0xffff) | (h << 16)) >>> 0 : ((c.s[sd] & 0xffff0000) | h) >>> 0;
        };
      case 'VSITOH':
      case 'VUITOH':
        ins.cls = 'fpcvt';
        return (c) => W(c, sd, name === 'VSITOH' ? c.s[sm] | 0 : c.s[sm] >>> 0);
      case 'VTOSIZH':
      case 'VTOUIZH':
      case 'VTOSIRH':
      case 'VTOUIRH': {
        ins.cls = 'fpcvt';
        // VTO{S,U}I{Z,R}H: Z rounds towards zero, R uses FPSCR.RMode
        const uns = name[3] === 'U',
          rz = name[5] === 'Z';
        return (c) => {
          const rm = rz ? 'z' : ['n', 'p', 'm', 'z'][(c.fpscr >>> 22) & 3];
          c.s[sd] = fp2int(H(c, sm), 32, uns, rm) >>> 0;
        };
      }
      default:
        break;
    }
    // VCVTA/N/P/M .s32/.u32.f16, VRINT*H, VSEL*H, fixed-point conversions
    let m;
    if ((m = name.match(/^VCVT([ANPM])([SU])H$/))) {
      ins.cls = 'fpcvt';
      const rm = m[1].toLowerCase(),
        uns = m[2] === 'U';
      return (c) => {
        c.s[sd] = fp2int(H(c, sm), 32, uns, rm) >>> 0;
      };
    }
    if ((m = name.match(/^VRINT([ANPMRXZ])H$/))) {
      ins.cls = 'fpcvt';
      const k = m[1].toLowerCase();
      return (c) => {
        const fn = k === 'r' || k === 'x' ? RINT[['n', 'p', 'm', 'z'][(c.fpscr >>> 22) & 3]] : RINT[k];
        const r = fn(H(c, sm));
        if (!Number.isNaN(r)) W(c, sd, r);
        else c.s[sd] = Number(CL.Thumb.fp.nanPick(CL.Thumb.fp.NANF[16], [BigInt(c.s[sm] & 0xffff)]));
      };
    }
    if ((m = name.match(/^VSEL(EQ|GE|GT|VS)H$/))) {
      ins.cls = 'fpmov';
      ins.rf = true;
      const cc = m[1];
      return (c) => {
        const ok = cc === 'EQ' ? c.Z : cc === 'VS' ? c.V : cc === 'GE' ? c.N === c.V : !c.Z && c.N === c.V;
        c.s[sd] = c.s[ok ? sn : sm] & 0xffff;
      };
    }
    if ((m = name.match(/^V(SH|UH|SL|UL)TOH$|^VTO(SH|UH|SL|UL)H$/))) {
      ins.cls = 'fpcvt';
      const toFix = !!m[2],
        k = m[1] || m[2],
        uns = k[0] === 'U',
        size = k[1] === 'H' ? 16 : 32;
      const fb = size - f.fbits;
      return (c) => {
        if (toFix) {
          // the 16-bit result is sign- or zero-extended to 32 bits (pseudocode: SignExtend/ZeroExtend(result, 32))
          c.s[sd] = fp2int(H(c, sd) * 2 ** fb, size, uns, 'z') >>> 0;
        } else {
          let raw = c.s[sd];
          raw = size === 16 ? (uns ? raw & 0xffff : sext(raw, 16)) : uns ? raw >>> 0 : raw | 0;
          W(c, sd, raw / 2 ** fb);
        }
      };
    }
    return null;
  }

  // ---- system registers: VPR = P0 | MASK01 << 16 | MASK23 << 20
  function vprGet(c) {
    return ((c.p0 & 0xffff) | (c.vptMask << 16) | (c.vptMask << 20)) >>> 0;
  }
  function vprSet(c, x) {
    c.p0 = x & 0xffff;
    c.vptMask = (x >>> 16) & 15;
  }
  function sysreg(ins, X) {
    const { f, name } = X;
    const reg = /P0/.test(name) ? 'p0' : /VPR/.test(name) ? 'vpr' : /NZCVQC/.test(name) ? 'nzcvqc' : 'fpscr';
    const rd = (c) =>
      reg === 'p0'
        ? c.p0 & 0xffff
        : reg === 'vpr'
          ? vprGet(c)
          : reg === 'nzcvqc'
            ? c.fpscr & 0xf8000000
            : c.fpscr >>> 0;
    const wr = (c, x) => {
      if (reg === 'p0') c.p0 = x & 0xffff;
      else if (reg === 'vpr') vprSet(c, x);
      else if (reg === 'nzcvqc') c.fpscr = ((c.fpscr & 0x07ffffff) | (x & 0xf8000000)) >>> 0;
      else c.setFpscr(x);
    };
    ins.cls = 'vsys';
    if (name.startsWith('VMRS')) {
      const rt = f.Rt;
      return (c) => {
        const x = rd(c);
        if (rt === 15) {
          c.N = (x >>> 31) & 1;
          c.Z = (x >>> 30) & 1;
          c.C = (x >>> 29) & 1;
          c.V = (x >>> 28) & 1;
        } else c.r[rt] = x;
      };
    }
    if (name.startsWith('VMSR')) return (c) => wr(c, c.r[f.Rt]);
    // VLDR / VSTR <sysreg>
    const load = name.startsWith('VLDR'),
      post = /_post$/.test(name),
      pre = /_pre$/.test(name);
    const ao = X.e.ops.find((o) => /^(ai7|pi7)/.test(o.k));
    const ad = addrOf(ao, f[ao.n]);
    const rb = post ? f.Rn : ad.rb;
    ins.ar = [rb];
    ins.wb = pre || post;
    ins.mem = 'w';
    return (c) => {
      const base = c.r[rb],
        a = (post ? base : base + ad.off) >>> 0;
      c.ea = a;
      if (a & 3) c.alignFault(a, 4, true);
      if (load) wr(c, c.mem.r32(a));
      else c.mem.w32(a, rd(c));
      if (pre || post) c.r[rb] = (base + ad.off) >>> 0;
    };
  }

  // ---- reductions to general-purpose registers
  function reduction(ins, X) {
    const { f, stem, es, sg } = X;
    const n = 128 / es,
      step = es >>> 3;
    const qm = X.qm,
      qn = X.qn;
    ins.cls = 'vred';
    if (/^v(max|min)(a)?v$/.test(stem) || /^v(max|min)nm(a)?v$/.test(stem)) {
      const isMax = stem.startsWith('vmax'),
        abs = /av$/.test(stem),
        nm = /nm/.test(stem);
      const rd = f.RdaDest !== undefined ? f.RdaDest : f.RdaSrc;
      return (c) => {
        const v = V(c),
          m = pmask(c);
        if (nm) {
          // signalling NaNs are quietened first (QEMU DO_FP_VMAXMINV), so a NaN never wins against a number;
          // without active lanes Rda<esize-1:0> is kept as is (not flushed), zero-extended
          let r = scalarOf(c.r[rd], es, false, true),
            any = false;
          for (let i = 0; i < n; i++)
            if ((m >>> (i * step)) & 1) {
              let x = getf(v, qm, i, es);
              if (abs) x = Math.abs(x);
              r = isMax ? maxnm(r, x) : minnm(r, x);
              any = true;
            }
          c.r[rd] = !any ? (es === 16 ? c.r[rd] & 0xffff : c.r[rd]) : es === 16 ? f2h(r) : f2b(r);
          return;
        }
        // VMAXAV/VMINAV: general-purpose input unsigned, elements signed
        let r = abs ? scalarOf(c.r[rd], es, false, false) : scalarOf(c.r[rd], es, sg, false);
        for (let i = 0; i < n; i++)
          if ((m >>> (i * step)) & 1) {
            let x = get(v, qm, i, es, abs ? true : sg);
            if (abs) x = Math.abs(x);
            r = isMax ? Math.max(r, x) : Math.min(r, x);
          }
        c.r[rd] = r >>> 0;
      };
    }
    if (stem === 'vaddv' || stem === 'vaddva') {
      const rd = f.Rda,
        acc = stem === 'vaddva';
      return (c) => {
        const v = V(c),
          m = pmask(c);
        let s = acc ? c.r[rd] : 0;
        for (let i = 0; i < n; i++) if ((m >>> (i * step)) & 1) s += get(v, qm, i, es, sg);
        c.r[rd] = s >>> 0;
      };
    }
    if (stem === 'vaddlv' || stem === 'vaddlva') {
      const lo = f.RdaLo,
        hi = f.RdaHi,
        acc = stem === 'vaddlva';
      return (c) => {
        const v = V(c),
          m = pmask(c);
        let s = acc ? BigInt.asIntN(64, B64(c.r[lo], c.r[hi])) : 0n;
        for (let i = 0; i < 4; i++) if ((m >>> (i * 4)) & 1) s += BigInt(get(v, qm, i, 32, sg));
        s = BigInt.asUintN(64, s);
        c.r[lo] = Number(s & 0xffffffffn);
        c.r[hi] = Number(s >> 32n);
      };
    }
    if (stem === 'vabav') {
      const rd = f.Rda;
      return (c) => {
        const v = V(c),
          m = pmask(c);
        let s = c.r[rd];
        for (let i = 0; i < n; i++)
          if ((m >>> (i * step)) & 1) s += Math.abs(get(v, qn, i, es, sg) - get(v, qm, i, es, sg));
        c.r[rd] = s >>> 0;
      };
    }
    // VMLADAV / VMLSDAV / VMLALDAV / VMLSLDAV / VRMLALDAVH / VRMLSLDAVH (+A accumulate, +X exchange)
    const mm = stem.match(/^v(r)?ml([as])(l)?dav(h)?(a)?(x)?$/);
    if (!mm) return null;
    const round = !!mm[1],
      sub = mm[2] === 's',
      long = !!mm[3] || !!mm[4],
      hi8 = !!mm[4],
      acc = !!mm[5],
      xch = !!mm[6];
    const sgn = X.sgch !== 'u';
    if (!long) {
      const rd = f.RdaDest;
      return (c) => {
        const v = V(c),
          m = pmask(c);
        let s = acc ? c.r[rd] : 0;
        for (let i = 0; i < n; i++)
          if ((m >>> (i * step)) & 1) {
            const a = get(v, qn, xch ? i ^ 1 : i, es, sgn),
              b = get(v, qm, i, es, sgn);
            const p = es === 32 ? Math.imul(a, b) : a * b;
            s = sub && i & 1 ? s - p : s + p;
            s = s >>> 0;
          }
        c.r[rd] = s >>> 0;
      };
    }
    const lo = f.RdaLoDest,
      hi = f.RdaHiDest;
    return (c) => {
      const v = V(c),
        m = pmask(c);
      let s = acc ? (sgn ? BigInt.asIntN(64, B64(c.r[lo], c.r[hi])) : B64(c.r[lo], c.r[hi])) : 0n;
      for (let i = 0; i < n; i++)
        if ((m >>> (i * step)) & 1) {
          let p = BigInt(get(v, qn, xch ? i ^ 1 : i, es, sgn)) * BigInt(get(v, qm, i, es, sgn));
          if (sub && i & 1) p = -p;
          // VRMLALDAVH: every beat writes back the rounded top 64 bits of the 72-bit accumulator
          if (hi8) p = round ? (p + 128n) >> 8n : p >> 8n;
          s += p;
        }
      s = BigInt.asUintN(64, s);
      c.r[lo] = Number(s & 0xffffffffn);
      c.r[hi] = Number(s >> 32n);
    };
  }

  // ---- compares, VPT, predicates
  function compare(ins, X) {
    const { f, es, fl } = X;
    const cond = fcName(X.e.ops.find((o) => o.k.startsWith('fc')).k, f.fc);
    const sg = X.sgch === 's';
    const n = 128 / es,
      step = es >>> 3,
      emask = (1 << step) - 1;
    const qn = X.qn,
      qm = X.qm,
      rm = X.rm;
    const isVpt = X.stem === 'vpt',
      mk = f.Mk;
    ins.cls = 'vcmp';
    return (c) => {
      const v = V(c),
        m = pmask(c);
      const bs = rm >= 0 ? scalarOf(rm === 15 ? 0 : c.r[rm], es, sg, fl) : 0;
      let p = 0;
      for (let i = 0; i < n; i++) {
        const a = fl ? getf(v, qn, i, es) : get(v, qn, i, es, sg);
        const b = rm >= 0 ? bs : fl ? getf(v, qm, i, es) : get(v, qm, i, es, sg);
        if (fl ? fcmp(cond, a, b) : icmp(cond, a, b)) p |= emask << (i * step);
      }
      c.p0 = p & m;
      if (isVpt) c.vptMask = mk;
    };
  }

  // ---- widening / narrowing
  function narrow(ins, X) {
    // VMOVN, VQMOVN, VQMOVUN, VSHRN, VRSHRN, VQSHRN, VQRSHRN, VQSHRUN, VQRSHRUN (B: even lanes, T: odd lanes)
    const { f, stem, es } = X;
    const top = /t$/.test(stem),
      src = es,
      dst = es / 2;
    const n = 128 / src;
    const base = stem.replace(/[bt]$/, '');
    const sh = f.imm !== undefined ? src / 2 - f.imm : 0; // shr8/16 operands store 8-x / 16-x
    const shift = X.e.ops.some((o) => o.k === 'shr8' || o.k === 'shr16') ? sh : 0;
    const sgIn = X.sgch === 's';
    const qd = X.qd,
      qm = X.qm;
    return (c) => {
      const v = V(c),
        m = pmask(c);
      for (let i = 0; i < n; i++) {
        const lane = 2 * i + (top ? 1 : 0);
        if (!((m >>> (lane * (dst >>> 3))) & ((1 << (dst >>> 3)) - 1))) continue;
        let x = get(v, qm, i, src, sgIn);
        if (shift) {
          const d = 2 ** shift;
          x =
            /^vq?r/.test(base) && base !== 'vqshrun' && base !== 'vqshrn'
              ? Math.floor((x + d / 2) / d)
              : Math.floor(x / d);
        }
        let r;
        QON = (m >>> (lane * (dst >>> 3))) & 1;
        if (base === 'vqmovn' || base === 'vqshrn' || base === 'vqrshrn') r = sgIn ? satS(c, x, dst) : satU(c, x, dst);
        else if (base === 'vqmovun' || base === 'vqshrun' || base === 'vqrshrun') r = satU(c, x, dst);
        else r = x;
        QON = 1;
        pset(v, qd, lane, dst, r, m);
      }
    };
  }

  /** Fills ins (registers, class, executor) from the record. */
  function build(ins, e, f, raw) {
    regsets(ins, e, f);
    const X = ctx(e, f, raw);
    const { name } = X;
    let x = null;
    ins.vec = name.startsWith('MVE_') && !/^MVE_(ASRL|LSLL|LSRL|SQ|UQ|SR|UR|DLSTP|WLSTP|LETP|LCTP)/.test(name);
    if (ins.vec) ins.cls = 'vint';
    const q = (k) => e.ops.find((o) => o.k === k);
    if (!name.startsWith('MVE_')) {
      if (/^t2CS/.test(name)) {
        ins.cls = 'alu';
        const op = name.slice(3),
          cnd = f.fcond,
          rd = f.Rd,
          rn = f.Rn,
          rm = f.Rm;
        ins.rf = true;
        ins.csel = true;
        x = (c) => {
          const vn = rn === 15 ? 0 : c.r[rn],
            vm = rm === 15 ? 0 : c.r[rm];
          c.r[rd] = condPass(c, cnd)
            ? vn
            : op === 'SEL'
              ? vm
              : op === 'SINC'
                ? (vm + 1) >>> 0
                : op === 'SINV'
                  ? ~vm >>> 0
                  : -vm >>> 0;
        };
      } else if (name === 't2CLRM') {
        const list = raw & 0xdfff;
        ins.cls = 'clrm';
        ins.n = 0;
        const regs = [];
        for (let i = 0; i < 15; i++) if (list & (1 << i)) regs.push(i);
        ins.n = regs.length + (list & 0x8000 ? 1 : 0);
        ins.wi = regs;
        if (list & 0x8000) ins.wf = true;
        x = (c) => {
          for (const r of regs) c.r[r] = 0;
          if (list & 0x8000) {
            c.N = c.Z = c.C = c.V = c.Q = 0;
            c.GE = 0;
          }
        };
      } else if (name.startsWith('t2BF')) {
        ins.cls = 'nop';
        x = () => {};
      } else if (/^V(LDR|STR|MRS|MSR)_/.test(name)) x = sysreg(ins, X);
      else x = fp16(ins, X);
    } else if (/^MVE_(ASRL|LSLL|LSRL|SQRSHR|SQSHL|SRSHR|UQRSHL|UQSHL|URSHR)/.test(name)) x = longShift(ins, X);
    else {
      const vx = vector(ins, X, q);
      // vector FP: FPSCR.FZ16 flushes half-precision subnormals (see h2fz / setf)
      x =
        vx &&
        ((c) => {
          FZH = (c.fpscr >>> 19) & 1;
          vx(c);
          FZH = 0;
        });
    }
    if (!x) return;
    if (ins.vpred) {
      const body = x;
      ins.x = (c) => {
        body(c);
        vptAdvance(c);
      };
    } else ins.x = x;
  }
  function condPass(c, cond) {
    switch (cond >>> 1) {
      case 0:
        return !!c.Z !== !!(cond & 1);
      case 1:
        return !!c.C !== !!(cond & 1);
      case 2:
        return !!c.N !== !!(cond & 1);
      case 3:
        return !!c.V !== !!(cond & 1);
      case 4:
        return (!!c.C && !c.Z) !== !!(cond & 1);
      case 5:
        return (c.N === c.V) !== !!(cond & 1);
      case 6:
        return (!c.Z && c.N === c.V) !== !!(cond & 1);
      default:
        return true;
    }
  }

  // ---- vector instructions
  function vector(ins, X, q) {
    const { f, name, stem, es, sg, fl } = X;
    const qd = X.qd,
      qm = X.qm,
      qn = X.qn;
    const n = 128 / es,
      step = es >>> 3;
    // loads / stores
    if (/^v(ld|st)r[bhwd]$/.test(stem)) {
      const load = stem[1] === 'l';
      ins.cls = load ? 'vld' : 'vst';
      if (X.e.ops.some((o) => /^(arq|aq)/.test(o.k))) return gather(ins, X, load);
      return contiguous(ins, X, load);
    }
    if (/^v(ld|st)[24][0-3]$/.test(stem)) {
      const load = stem[1] === 'l';
      ins.cls = load ? 'vld' : 'vst';
      ins.ileave = true;
      return interleaved(ins, X, load);
    }
    // reductions to scalars
    if (
      /^v(addv|addva|addlv|addlva|abav|maxv|minv|maxav|minav|maxnmv|minnmv|maxnmav|minnmav)$/.test(stem) ||
      /dav/.test(stem)
    ) {
      const r = reduction(ins, X);
      if (r) return r;
    }
    if (stem === 'vcmp' || stem === 'vpt') return compare(ins, X);
    switch (stem) {
      case 'vpst':
        ins.cls = 'vsys';
        return (c) => {
          c.vptMask = f.Mk;
        };
      case 'vpnot':
        ins.cls = 'vsys';
        return (c) => {
          c.p0 = ~c.p0 & pmask(c) & 0xffff;
        };
      case 'vctp': {
        ins.cls = 'vsys';
        const sz = { 8: 0, 16: 1, 32: 2, 64: 3 }[es],
          rn = f.Rn;
        return (c) => {
          const r = c.r[rn],
            len = r <= 16 >>> sz ? r << sz : 16;
          c.p0 = (len >= 16 ? 0xffff : (1 << len) - 1) & pmask(c);
        };
      }
      case 'vpsel':
        return (c) => {
          const v = V(c),
            m = pmask(c),
            p = c.p0;
          for (let i = 0; i < 16; i++)
            if ((m >>> i) & 1) v.u8[qd * 16 + i] = (p >>> i) & 1 ? v.u8[qn * 16 + i] : v.u8[qm * 16 + i];
        };
      case 'vdup': {
        const rt = f.Rt;
        return (c) => {
          const v = V(c),
            m = pmask(c),
            x = c.r[rt];
          for (let i = 0; i < n; i++) pset(v, qd, i, es, x, m);
        };
      }
      case 'vmov':
      case 'vmvn':
      case 'vorr':
      case 'vbic':
        if (q('mimm')) return modImmOp(ins, X);
        if (name === 'MVE_VMOV_to_lane_32' || /^MVE_VMOV_to_lane/.test(name)) {
          ins.cls = 'vmovr';
          const idx = f.Idx,
            rt = f.Rt,
            ls = +X.dt[0];
          return (c) => set(V(c), qd, idx, ls, c.r[rt]);
        }
        if (/^MVE_VMOV_from_lane/.test(name)) {
          ins.cls = 'vmovr';
          const idx = f.Idx,
            rt = f.Rt,
            ls = es,
            s = X.sgch === 's';
          const qq = f.Qd;
          return (c) => {
            c.r[rt] = get(V(c), qq, idx, ls, s) >>> 0;
          };
        }
        // VMOV Qd[idx], Qd[idx2], Rt, Rt2: Rt (bits 3:0) goes to the lower lane idx2, Rt2 to lane idx = idx2 + 2
        // (as QEMU's trans_VMOV_from_2gp and as clang's codegen expects)
        if (name === 'MVE_VMOV_q_rr') {
          ins.cls = 'vmovr';
          const i0 = f.idx2;
          return (c) => {
            const v = V(c);
            v.u32[qd * 4 + i0] = c.r[f.Rt];
            v.u32[qd * 4 + i0 + 2] = c.r[f.Rt2];
          };
        }
        if (name === 'MVE_VMOV_rr_q') {
          ins.cls = 'vmovr';
          const i0 = f.idx2;
          return (c) => {
            const v = V(c);
            const lo = v.u32[qd * 4 + i0],
              hi = v.u32[qd * 4 + i0 + 2];
            c.r[f.Rt] = lo;
            c.r[f.Rt2] = hi;
          };
        }
        if (stem === 'vmvn') {
          X.es = 32;
          return binop(X, (a) => ~a >>> 0, { unary: true });
        }
        break;
      default:
        break;
    }
    // shifts by a register: by vector (value Qm, shift Qn) or by scalar (value Qda in place, shift Rm)
    if (/^v(q)?(r)?shl$/.test(stem) && /_(by_vec|qr)/.test(name)) {
      const ew = intOps(X);
      if (/_by_vec/.test(name)) {
        const Y = Object.assign({}, X, { qn: X.qm, qm: X.qn });
        return binop(Y, ew, { sgB: true });
      }
      const Y = Object.assign({}, X, { qn: X.qd });
      return binop(Y, ew, { sgB: true });
    }
    if (fl && (stem === 'vmaxnm' || stem === 'vminnm') && qn !== undefined) {
      ins.cls = 'vfp';
      return maxminNumOp(X, stem === 'vmaxnm', false);
    }
    // integer/fp element-wise binary ops (vector-vector and vector-scalar)
    const ew = fl ? fpOps(X) : intOps(X);
    if (ew && (qn !== undefined || stem === 'vmov')) {
      if (fl) ins.cls = 'vfp';
      if (/^v(mul|mla|mlas|mulh|rmulh|q[r]?dmulh|q[r]?dmlah|q[r]?dmlash)$/.test(stem)) ins.cls = 'vmul';
      if (/^v(and|bic|orr|orn|eor)$/.test(stem)) X.es = 32;
      return binop(X, ew);
    }
    switch (stem) {
      case 'vmaxa':
      case 'vmina':
        // Qda treated as unsigned, Qm as signed (absolute value)
        return binop(
          X,
          (a, b, d) => {
            const ab = Math.abs(b),
              ud = d < 0 ? d + 2 ** es : d;
            return stem === 'vmaxa' ? Math.max(ud, ab) : Math.min(ud, ab);
          },
          { unary: true },
        );
      case 'vmaxnma':
      case 'vminnma':
        ins.cls = 'vfp';
        return maxminNumOp(X, stem === 'vmaxnma', true);
      case 'vabs':
      case 'vneg': {
        if (!fl) return binop(X, stem === 'vabs' ? (a, b) => Math.abs(b) : (a, b) => -b, { unary: true });
        // FPAbs / FPNeg only touch the sign bit (no flushing, NaN payload kept)
        ins.cls = 'vfp';
        const sb = es === 16 ? 0x8000 : 0x80000000;
        const Y = Object.assign({}, X, { fl: false, sg: false });
        return binop(Y, stem === 'vabs' ? (a, b) => (b & ~sb) >>> 0 : (a, b) => (b ^ sb) >>> 0, { unary: true });
      }
      case 'vqabs':
        return binop(X, (a, b, d, c) => satS(c, Math.abs(b), es), { unary: true });
      case 'vqneg':
        return binop(X, (a, b, d, c) => satS(c, -b, es), { unary: true });
      case 'vclz':
        return binop(X, (a, b) => clz(b, es), { unary: true });
      case 'vcls':
        return binop(X, (a, b) => cls(b, es), { unary: true });
      case 'vrev16':
      case 'vrev32':
      case 'vrev64': {
        const cont = +stem.slice(4),
          per = cont / es;
        return (c) => {
          const v = V(c),
            m = pmask(c);
          for (let i = 0; i < n; i++) TMP[i] = get(v, qm, i, es, false);
          for (let i = 0; i < n; i++) {
            const j = i - (i % per) + (per - 1 - (i % per));
            pset(v, qd, i, es, TMP[j], m);
          }
        };
      }
      case 'vrinta':
      case 'vrintn':
      case 'vrintp':
      case 'vrintm':
      case 'vrintx':
      case 'vrintz': {
        ins.cls = 'vfp';
        const fn = RINT[stem[5]];
        return binop(X, (a, b) => fn(b), { unary: true });
      }
      case 'vshl':
      case 'vqshl':
      case 'vqshlu':
      case 'vshr':
      case 'vrshr':
      case 'vsli':
      case 'vsri':
        return shiftImm(ins, X);
      case 'vshllb':
      case 'vshllt':
      case 'vmovlb':
      case 'vmovlt': {
        const top = stem.endsWith('t'),
          sh = stem.startsWith('vshll') ? (f.imm !== undefined ? f.imm : es) : 0;
        const dst = 2 * es,
          s = X.sgch === 's';
        return (c) => {
          const v = V(c),
            m = pmask(c);
          for (let i = 0; i < 64 / es; i++) TMP[i] = get(v, qm, 2 * i + (top ? 1 : 0), es, s) * 2 ** sh;
          for (let i = 0; i < 64 / es; i++) pset(v, qd, i, dst, TMP[i], m);
        };
      }
      case 'vmovnb':
      case 'vmovnt':
      case 'vqmovnb':
      case 'vqmovnt':
      case 'vqmovunb':
      case 'vqmovunt':
      case 'vshrnb':
      case 'vshrnt':
      case 'vrshrnb':
      case 'vrshrnt':
      case 'vqshrnb':
      case 'vqshrnt':
      case 'vqrshrnb':
      case 'vqrshrnt':
      case 'vqshrunb':
      case 'vqshrunt':
      case 'vqrshrunb':
      case 'vqrshrunt':
        return narrow(ins, X);
      case 'vmullb':
      case 'vmullt':
      case 'vqdmullb':
      case 'vqdmullt': {
        ins.cls = 'vmul';
        const top = stem.endsWith('t'),
          poly = X.sgch === 'p',
          dbl = stem.startsWith('vqd');
        const s = X.sgch === 's' || dbl,
          rm = X.rm;
        const dst = 2 * es;
        return (c) => {
          const v = V(c),
            m = pmask(c);
          const bs = rm >= 0 ? scalarOf(c.r[rm], es, s, false) : 0;
          const k = 64 / es;
          for (let i = 0; i < k; i++) {
            const a = get(v, qn, 2 * i + (top ? 1 : 0), es, s),
              b = rm >= 0 ? bs : get(v, qm, 2 * i + (top ? 1 : 0), es, s);
            if (poly) {
              let r = 0;
              for (let j = 0; j < es; j++) if ((b >>> j) & 1) r ^= a << j;
              TMP[i] = r >>> 0;
            } else if (dst === 64) {
              let p = BigInt(a) * BigInt(b);
              if (dbl) {
                p *= 2n;
                if (p > 0x7fffffffffffffffn) {
                  // 32x32->64: QC if either 32-bit beat of the result is active (QEMU SATMASK32)
                  if ((m >>> (8 * i)) & 0x11) c.fpscr |= QC;
                  p = 0x7fffffffffffffffn;
                }
              }
              TMP[i] = BigInt.asUintN(64, p);
            } else {
              // 16x16->32: QC follows the predicate of the source half used (byte 0 for B, byte 2 for T)
              QON = (m >>> (i * 4 + (top ? 2 : 0))) & 1;
              TMP[i] = dbl ? satS(c, 2 * a * b, dst) : a * b;
              QON = 1;
            }
          }
          for (let i = 0; i < k; i++) pset(v, qd, i, dst, dst === 64 ? BigInt.asUintN(64, BigInt(TMP[i])) : TMP[i], m);
        };
      }
      case 'vqdmladh':
      case 'vqdmladhx':
      case 'vqrdmladh':
      case 'vqrdmladhx':
      case 'vqdmlsdh':
      case 'vqdmlsdhx':
      case 'vqrdmlsdh':
      case 'vqrdmlsdhx': {
        ins.cls = 'vmul';
        const xch = stem.endsWith('x'),
          round = stem.startsWith('vqr'),
          sub = /sdh/.test(stem);
        return (c) => {
          const v = V(c),
            m = pmask(c);
          for (let i = 0; i < n; i++) {
            if ((i & 1) !== (xch ? 1 : 0)) continue;
            let r;
            QON = (m >>> (i * step)) & 1;
            if (!xch)
              r = qdmladh(
                c,
                get(v, qn, i, es, true),
                get(v, qm, i, es, true),
                get(v, qn, i + 1, es, true),
                get(v, qm, i + 1, es, true),
                es,
                round,
                sub,
              );
            else
              r = qdmladh(
                c,
                get(v, qn, i, es, true),
                get(v, qm, i - 1, es, true),
                get(v, qn, i - 1, es, true),
                get(v, qm, i, es, true),
                es,
                round,
                sub,
              );
            TMP[i] = r;
          }
          QON = 1;
          for (let i = 0; i < n; i++) if ((i & 1) === (xch ? 1 : 0)) pset(v, qd, i, es, TMP[i], m);
        };
      }
      case 'vcadd':
      case 'vhcadd': {
        if (fl) ins.cls = 'vfp';
        const rot = f.rot ? 270 : 90,
          half = stem === 'vhcadd';
        return (c) => {
          const v = V(c);
          for (let i = 0; i < n; i += 2) {
            const n0 = fl ? getf(v, qn, i, es) : get(v, qn, i, es, sg),
              n1 = fl ? getf(v, qn, i + 1, es) : get(v, qn, i + 1, es, sg);
            const m0 = fl ? getf(v, qm, i, es) : get(v, qm, i, es, sg),
              m1 = fl ? getf(v, qm, i + 1, es) : get(v, qm, i + 1, es, sg);
            let r0 = rot === 90 ? n0 - m1 : n0 + m1,
              r1 = rot === 90 ? n1 + m0 : n1 - m0;
            if (half) {
              r0 = Math.floor(r0 / 2);
              r1 = Math.floor(r1 / 2);
            }
            TMP[i] = r0;
            TMP[i + 1] = r1;
          }
          lanesOut(c, v, X, n, step, TMP, fl);
        };
      }
      case 'vcmul':
      case 'vcmla': {
        ins.cls = 'vfp';
        const rot = f.rot,
          acc = stem === 'vcmla';
        return (c) => {
          const v = V(c);
          for (let i = 0; i < n; i += 2) {
            const n0 = getf(v, qn, i, es),
              n1 = getf(v, qn, i + 1, es),
              m0 = getf(v, qm, i, es),
              m1 = getf(v, qm, i + 1, es);
            const d0 = acc ? getf(v, qd, i, es) : 0,
              d1 = acc ? getf(v, qd, i + 1, es) : 0;
            let r0, r1;
            switch (rot) {
              case 0:
                r0 = n0 * m0;
                r1 = n0 * m1;
                break;
              case 1:
                r0 = -(n1 * m1);
                r1 = n1 * m0;
                break;
              case 2:
                r0 = -(n0 * m0);
                r1 = -(n0 * m1);
                break;
              default:
                r0 = n1 * m1;
                r1 = -(n1 * m0);
            }
            // VCMLA is fused: r0/r1 are exact products, add with a single rounding
            TMP[i] = acc ? fmaR(r0, 1, d0) : r0;
            TMP[i + 1] = acc ? fmaR(r1, 1, d1) : r1;
          }
          lanesOut(c, v, X, n, step, TMP, true);
        };
      }
      case 'vcvt':
      case 'vcvta':
      case 'vcvtn':
      case 'vcvtp':
      case 'vcvtm':
      case 'vcvtb':
      case 'vcvtt':
        ins.cls = 'vfp';
        return convert(ins, X);
      case 'vadc':
      case 'vadci':
      case 'vsbc':
      case 'vsbci': {
        const sub = stem.startsWith('vsbc'),
          imm = stem.endsWith('i');
        return (c) => {
          const v = V(c);
          const m = pmask(c);
          let carry = imm ? (sub ? 1 : 0) : (c.fpscr >>> 29) & 1;
          const upd = imm || m & 0x1111;
          for (let i = 0; i < 4; i++) {
            const r = carry + v.u32[qn * 4 + i] + (sub ? ~v.u32[qm * 4 + i] >>> 0 : v.u32[qm * 4 + i]);
            if ((m >>> (4 * i)) & 1) carry = r >= 4294967296 ? 1 : 0;
            pset(v, qd, i, 32, r >>> 0, m);
          }
          if (upd) c.fpscr = ((c.fpscr & 0x0fffffff) | (carry << 29)) >>> 0;
        };
      }
      case 'vshlc': {
        const rd = f.RdmDest !== undefined ? f.RdmDest : f.RdmSrc,
          sh = f.imm;
        return (c) => {
          const v = V(c);
          const m = pmask(c);
          let rdm = c.r[rd];
          for (let i = 0; i < 4; i++) {
            const d = v.u32[qd * 4 + i];
            const r = sh === 0 ? rdm : ((d << sh) | (rdm & ((1 << sh) - 1))) >>> 0;
            if ((m >>> (4 * i)) & 1) rdm = sh === 0 ? d : d >>> (32 - sh);
            pset(v, qd, i, 32, r, m);
          }
          c.r[rd] = rdm >>> 0;
        };
      }
      case 'vidup':
      case 'vddup':
      case 'viwdup':
      case 'vdwdup': {
        const inc = stem === 'vidup' || stem === 'viwdup',
          wrapR = stem.endsWith('wdup') ? f.Rm : -1;
        const rn = f.Rn,
          imm = 1 << f.imm;
        return (c) => {
          const v = V(c),
            m = pmask(c);
          let off = c.r[rn];
          const wrap = wrapR >= 0 ? c.r[wrapR] : 0;
          for (let i = 0; i < n; i++) {
            pset(v, qd, i, es, off, m);
            if (inc) {
              off = (off + imm) >>> 0;
              if (wrapR >= 0 && off === wrap) off = 0;
            } else {
              if (wrapR >= 0 && off === 0) off = wrap;
              off = (off - imm) >>> 0;
            }
          }
          c.r[rn] = off;
        };
      }
      default:
        break;
    }
    return null;
  }

  function shiftImm(ins, X) {
    const { f, stem, es } = X;
    const sgch = X.sgch;
    const k = X.e.ops.find((o) => o.n === 'imm');
    let sh = f.imm;
    if (k && k.k === 'shr8') sh = 8 - sh;
    else if (k && k.k === 'shr16') sh = 16 - sh;
    else if (k && k.k === 'shr32') sh = 32 - sh;
    const s = sgch === 's';
    const M = 2 ** es;
    const shl = (b) => (es === 32 ? (b << sh) >>> 0 : (b * 2 ** sh) % M);
    switch (stem) {
      case 'vshl':
        return binop(X, (a, b) => shl(b < 0 ? b + M : b), { unary: true });
      case 'vqshl':
        return binop(X, (a, b, d, c) => (s ? satS(c, b * 2 ** sh, es) : satU(c, b * 2 ** sh, es)), { unary: true });
      case 'vqshlu':
        X.sg = true;
        return binop(X, (a, b, d, c) => satU(c, b * 2 ** sh, es), { unary: true, sgB: true });
      case 'vshr':
        return binop(X, (a, b) => Math.floor(b / 2 ** sh), { unary: true });
      case 'vrshr':
        return binop(X, (a, b) => Math.floor((b + 2 ** (sh - 1)) / 2 ** sh), { unary: true });
      case 'vsli':
        return binop(X, (a, b, d) => shl(b) + (d % 2 ** sh), { unary: true });
      case 'vsri': {
        // keep the top `sh` bits of the destination
        return binop(
          X,
          (a, b, d) => {
            const keep = sh >= es ? d : d - (d % 2 ** (es - sh));
            return keep + Math.floor(b / 2 ** sh);
          },
          { unary: true },
        );
      }
      default:
        return null;
    }
  }

  function modImmOp(ins, X) {
    const { stem, name, raw } = X;
    const [lo, hi] = modImm(raw);
    const qd = X.qd;
    if (name === 'MVE_VMOVimmi64') {
      return (c) => {
        const v = V(c),
          m = pmask(c);
        for (let i = 0; i < 2; i++)
          for (let b = 0; b < 8; b++)
            if ((m >>> (i * 8 + b)) & 1) v.u8[qd * 16 + i * 8 + b] = ((b < 4 ? lo : hi) >>> (8 * (b & 3))) & 255;
      };
    }
    const es = name === 'MVE_VMOVimmf32' ? 32 : X.es;
    const val = es === 8 ? lo & 0xff : es === 16 ? lo & 0xffff : lo >>> 0;
    const step = es >>> 3,
      n = 16 / step;
    return (c) => {
      const v = V(c),
        m = pmask(c);
      for (let i = 0; i < n; i++) {
        const d = get(v, qd, i, es, false);
        const r = stem === 'vmov' ? val : stem === 'vmvn' ? ~val : stem === 'vorr' ? d | val : d & ~val;
        pset(v, qd, i, es, es === 32 ? r >>> 0 : r, m);
      }
    };
  }

  function convert(ins, X) {
    const { f, stem, dt } = X;
    const qd = X.qd,
      qm = X.qm;
    if (stem === 'vcvtb' || stem === 'vcvtt') {
      const top = stem === 'vcvtt',
        toHalf = dt[0] === 'f16';
      return (c) => {
        const v = V(c),
          m = pmask(c);
        // FPConvert honours FPSCR.AHP and ignores FZ16 (FPUnpackCV / FPRoundCV)
        const alt = AHP(c);
        for (let i = 0; i < 4; i++) {
          if (toHalf) TMP[i] = f2hA(getf(v, qm, i, 32), alt, v.u32[qm * 4 + i] >>> 31);
          else TMP[i] = h2fA(v.u16[qm * 8 + 2 * i + (top ? 1 : 0)], alt);
        }
        for (let i = 0; i < 4; i++) {
          if (toHalf) {
            const lane = 2 * i + (top ? 1 : 0);
            pset(v, qd, lane, 16, TMP[i], m);
          } else pset(v, qd, i, 32, TMP[i], m, true);
        }
      };
    }
    // vcvt{a,n,p,m}.sNN.fNN, vcvt.fNN.sNN, vcvt.sNN.fNN (toward zero), fixed point (#fbits)
    const d0 = dt[0],
      d1 = dt[1];
    const toInt = d0[0] !== 'f',
      es = +d0.slice(1);
    const uns = (toInt ? d0 : d1)[0] === 'u';
    const fbo = X.e.ops.find((o) => o.k === 'fbits');
    const fb = fbo ? +opText(fbo, f, X.raw, 0, X.e).slice(1) : 0;
    const rmode = stem.length === 5 ? stem[4] : 'z';
    const n = 128 / es;
    return (c) => {
      const v = V(c),
        m = pmask(c);
      for (let i = 0; i < n; i++) {
        if (toInt) TMP[i] = fp2int(getf(v, qm, i, es) * 2 ** fb, es, uns, rmode);
        else TMP[i] = get(v, qm, i, es, !uns) / 2 ** fb;
      }
      for (let i = 0; i < n; i++) pset(v, qd, i, es, TMP[i], m, !toInt);
    };
  }

  CL.MVE = { lookup, decode, text, BY_NAME, modImm, f16ToF32, maskLetters };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
