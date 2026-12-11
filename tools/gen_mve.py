#!/usr/bin/env python3
"""Generate ui/js/emu/mve_tab.js: encodings of Armv8.1-M instructions (Helium/MVE, FP16, CSEL, CLRM, BF…).

The table comes from LLVM's ARM TableGen records, so bit patterns and operand fields match llvm-objdump.
Dump the records first (LLVM sources of the same version as the installed llvm-tblgen):

    llvm-tblgen --dump-json -I llvm/include -I llvm/lib/Target/ARM llvm/lib/Target/ARM/ARM.td -o arm.json
    python3 tools/gen_mve.py arm.json            # writes ui/js/emu/mve_tab.js

Each entry: [record, mask, value, asm, operands]. An operand is "io:name:kind:bits" (o = output, i = input), bits
are instruction bit numbers from the operand's most significant bit down to bit 0 (empty for operands not encoded
in the word).
The emulator (ui/js/emu/mve.js) gives the records their meaning.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "ui" / "js" / "emu" / "mve_tab.js"

# Records outside the MVE_ prefix that Cortex-M55 adds to Armv8-M Mainline + FPv5.
EXTRA_PREDICATES = {"HasFullFP16", "HasFP16", "HasFPRegs16"}
# fmt: off
EXTRA_NAMES = {
    "t2CSEL", "t2CSINC", "t2CSINV", "t2CSNEG", "t2CLRM", "t2BFi", "t2BFic", "t2BFr", "t2BFLi", "t2BFLr",
    "VLDR_FPSCR_NZCVQC_off", "VLDR_FPSCR_NZCVQC_post", "VLDR_FPSCR_NZCVQC_pre",
    "VLDR_FPSCR_off", "VLDR_FPSCR_post", "VLDR_FPSCR_pre",
    "VLDR_P0_off", "VLDR_P0_post", "VLDR_P0_pre", "VLDR_VPR_off", "VLDR_VPR_post", "VLDR_VPR_pre",
    "VSTR_FPSCR_NZCVQC_off", "VSTR_FPSCR_NZCVQC_post", "VSTR_FPSCR_NZCVQC_pre",
    "VSTR_FPSCR_off", "VSTR_FPSCR_post", "VSTR_FPSCR_pre",
    "VSTR_P0_off", "VSTR_P0_post", "VSTR_P0_pre", "VSTR_VPR_off", "VSTR_VPR_post", "VSTR_VPR_pre",
    "VMRS_FPSCR_NZCVQC", "VMRS_P0", "VMRS_VPR", "VMSR_FPSCR_NZCVQC", "VMSR_P0", "VMSR_VPR",
    "VCVTBHD", "VCVTBDH", "VCVTTHD", "VCVTTDH",
}
SKIP_NAMESPACES = {"NEONData", "v8NEON", "NEON", "Thumb2CDE"}
# SoftFail ("Unpredictable") bits are left out of the mask: a word with a wrong (0)/(1) bit is CONSTRAINED
# UNPREDICTABLE and decodes as the instruction, as in llvm-objdump. LLVM also marks bit 0 of VCTP that way, but the
# Arm v8-M ARM (DDI0553B.z, C2.4 VCTP T1) fixes it to 1: with bit 0 = 0 the word is unallocated in "Branches and
# miscellaneous control" (op6 = 0) and UNDEFINED, so these bits stay in the mask.
SOFTFAIL_FIXED = {f"MVE_VCTP{n}": (0,) for n in (8, 16, 32, 64)}
# Already decoded by thumb.js (lob32) or pseudo instructions.
SKIP_NAMES = {"MVE_MEMCPYLOOPINST", "MVE_MEMSETLOOPINST"}

# Operand kinds: map LLVM operand classes to a short kind the emulator understands.
REG_KINDS = {
    "MQPR": "q", "MQQPR": "q", "MQQQQPR": "q", "VecList2Q": "q2", "VecList4Q": "q4",
    "rGPR": "r", "GPR": "ra", "GPRnopc": "rn", "tGPR": "ra", "tGPREven": "re", "tGPROdd": "ro", "GPRlr": "lr",
    "GPRwithZR": "rz", "GPRwithZRnosp": "rzn", "SPR": "s", "HPR": "s", "DPR": "d", "VCCR": "p0",
    "cl_FPSCR_NZCV": "nzcv",
}
# fmt: on


def kind_of(recs: dict, t: str) -> str:
    if t in REG_KINDS:
        return REG_KINDS[t]
    rec = recs.get(t, {})
    dec = rec.get("DecoderMethod", "") or ""
    pm = rec.get("PrintMethod", "") or ""
    enc = rec.get("EncoderMethod", "") or ""
    m = re.match(r"DecodeTAddrModeImm7<(\d)>", dec)
    if m:
        return "ai7t" + m.group(1)
    m = re.match(r"DecodeT2AddrModeImm7<(\d), ?(\d)>", dec)
    if m:
        # p: offset 0 is printed (pre-indexed form), w: base cannot be SP (writeback)
        return "ai7" + m.group(1) + ("p" if "<true>" in pm else "") + ("w" if m.group(2) == "1" else "")
    m = re.match(r"DecodeT2Imm7<(\d)>", dec)
    if m:
        return "pi7" + m.group(1)
    if dec == "DecodeT2Imm7S4":
        return "pi72"
    if dec == "DecodeMveAddrModeRQ":
        return "arq" + re.search(r"<(\d)>", pm).group(1)
    m = re.match(r"DecodeMveAddrModeQ<(\d)>", dec)
    if m:
        return "aq" + m.group(1)
    if t in ("t2_addr_offset_none", "t2_nosp_addr_offset_none", "t_addr_offset_none"):
        return {"t2_addr_offset_none": "rbn", "t2_nosp_addr_offset_none": "rbr", "t_addr_offset_none": "rbt"}[t]
    if pm == "printVectorIndex" and not dec:
        return "idx"
    m = re.match(r"DecodeMVEPairVectorIndexOperand<(\d)>", dec)
    if m:
        return "pidx" + m.group(1)
    if t in ("pred", "vpred_n", "vpred_r", "vpt_mask", "pred_noal"):
        return {"pred": "p", "vpred_n": "vpn", "vpred_r": "vpr", "vpt_mask": "mask", "pred_noal": "cond"}[t]
    m = re.match(r"DecodeRestricted(I|S|U|FP)PredicateOperand", dec)
    if m:
        return "fc" + m.group(1).lower()
    m = re.match(r"DecodeShiftRight(8|16|32)Imm", dec)
    if m:
        return "shr" + m.group(1)
    if t.startswith("mve_shift_imm"):
        return "imm"
    if re.match(r"imm\d+_\d+$", t) or t in ("i32imm", "imm0_255", "imm0_65535"):
        return "imm"
    if dec == "DecodeLongShiftOperand":
        return "lsh"
    if t == "saturateop":
        return "sat"
    if t.startswith("nImm"):
        return "mimm"
    if t == "MVE_VIDUP_imm":
        return "p2"
    if t == "complexrotateop":
        return "rot"
    if t == "complexrotateopodd":
        return "rot1"
    if dec == "DecodeVCVTImmOperand":
        return "fbits"
    if t in ("fbits16", "fbits32"):
        return t
    if "BFLabel" in dec or "BFAfterTarget" in dec or t.startswith("bf") or t.endswith("label_u11"):
        return "lbl:" + t
    if t == "vfp_f16imm" or t == "vfp_f32imm":
        return "fimm"
    if t in ("reglist_with_apsr",):
        return "rlist"
    if t == "addrmode5fp16":
        return "am5h"
    raise SystemExit(f"unknown operand class {t} (DecoderMethod={dec}, PrintMethod={pm}, EncoderMethod={enc})")


def collect(recs: dict) -> list:
    out = []
    for name in recs["!instanceof"]["Instruction"]:
        r = recs[name]
        if r.get("isPseudo") or r.get("isCodeGenOnly") or r.get("isAsmParserOnly") or name in SKIP_NAMES:
            continue
        if "Inst" not in r or r.get("Size") != 4:
            continue
        ns = r.get("DecoderNamespace") or ""
        preds = {p["def"] for p in r.get("Predicates", [])}
        if ns in SKIP_NAMESPACES or "HasNEON" in preds:
            continue
        extra_fp = preds & EXTRA_PREDICATES and ns in ("VFP", "VFPV8")
        if not (name.startswith("MVE_") or name in EXTRA_NAMES or extra_fp):
            continue
        out.append(name)
    return out


def entry(recs: dict, name: str) -> list:
    r = recs[name]
    inst = r["Inst"]
    soft = list(r.get("SoftFail") or [0] * 32)
    for bit in SOFTFAIL_FIXED.get(name, ()):
        soft[bit] = 0
    mask = value = 0
    fields: dict[str, dict[int, int]] = {}
    for bit, b in enumerate(inst):
        if isinstance(b, int):
            if not soft[bit]:
                mask |= 1 << bit
                value |= b << bit
        elif isinstance(b, dict):
            fields.setdefault(b["var"], {})[b.get("index", 0)] = bit
    # tied operands ("$Qd = $Qd_src"): the encoded one lends its bits to the other
    for c in (r.get("Constraints") or "").split(","):
        m = re.match(r"\s*\$(\w+)\s*=\s*\$(\w+)", c)
        if m:
            a, b = m.group(1), m.group(2)
            if a in fields and b not in fields:
                fields[b] = fields[a]
            elif b in fields and a not in fields:
                fields[a] = fields[b]
    ops = []
    seen = set()
    for lst in ("OutOperandList", "InOperandList"):
        io = "o" if lst == "OutOperandList" else "i"
        for arg in r[lst]["args"]:
            t, nm = arg[0]["def"], arg[1]
            if nm in seen or t == "variable_ops":
                continue
            seen.add(nm)
            bits = fields.get(nm, {})
            kind = kind_of(recs, t)
            if kind in ("mimm", "rlist"):
                bits = {}  # modified immediate (cmode/op/imm8), register list: decoded from the whole word
            if bits and sorted(bits) != list(range(min(bits), max(bits) + 1)):
                raise SystemExit(f"{name}: operand {nm} has gaps {sorted(bits)}")
            if bits and min(bits):
                # tGPREven / tGPROdd: register number without its fixed low bit
                if t not in ("tGPREven", "tGPROdd") or min(bits) != 1:
                    raise SystemExit(f"{name}: operand {nm} starts at bit {min(bits)}")
                kind = "re" if t == "tGPREven" else "ro"
            order = ",".join(str(bits[i]) for i in sorted(bits, reverse=True))
            ops.append(f"{io}:{nm}:{kind}:{order}")
    if "i:p:p:31,30,29,28" in ops:
        # VFP records use the A32 layout with the condition in bits 31:28; in T32 these bits are 1110
        ops[ops.index("i:p:p:31,30,29,28")] = "i:p:p:"
        mask |= 0xF0000000
        value = (value & 0x0FFFFFFF) | 0xE0000000
    asm = r["AsmString"].replace("\t", " ")
    return [name, mask & 0xFFFFFFFF, value & 0xFFFFFFFF, asm, ops]


def main() -> None:
    src = Path(sys.argv[1] if len(sys.argv) > 1 else "arm.json")
    recs = json.loads(src.read_text())
    rows = [entry(recs, n) for n in collect(recs)]
    rows.sort(key=lambda e: (-bin(e[1]).count("1"), e[0]))
    lines = [
        "/* Generated by tools/gen_mve.py from LLVM ARM TableGen records. Do not edit.",
        " * [record, mask, value, asm, operands]: an instruction word w matches when (w & mask) === value;",
        " * operand = 'io:name:kind:bits' (io: o = output, i = input) with instruction bit numbers"
        " from the operand's top bit down to bit 0. */",
        "(function (CL) {",
        "  'use strict';",
        "  CL.MVE_TAB = [",
    ]
    for e in rows:
        ops = ", ".join("'" + o + "'" for o in e[4])
        lines.append(f"    ['{e[0]}', 0x{e[1]:08x}, 0x{e[2]:08x}, '{e[3]}', [{ops}]],")
    lines += [
        "  ];",
        "})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));",
        "",
    ]
    OUT.write_text("\n".join(lines), encoding="utf-8")
    print(OUT, len(rows), "records")


if __name__ == "__main__":
    main()
