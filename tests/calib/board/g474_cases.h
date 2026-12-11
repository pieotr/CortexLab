/*
 * CortexLab — dodatkowe przypadki pomiaru tylko dla programu NUCLEO-G474RE (fazy X16, XC i XD w g474.c). Opis:
 * docs/calibration.md, sekcja „NUCLEO-G474RE”.
 *
 * build.py kompiluje tests/calib/calib.c jeszcze raz z -DCAL_LIST_FILE="g474_cases.h" i nazwami z przyrostkiem _x
 * (calib_run_x, calib_cycles_x, calib_name_blob_x …): ten sam pomiar co przypadki calib.c (CALIB_N2 − CALIB_N1 = 16
 * kopii, r2 = bufor, r0, r1, r3, r12 i lr robocze, s0–s15 robocze FPU, s8 = 1.0, s9 = 0.5), ale kod jest tylko we
 * flashu, bez kopii w CCM i SRAM1 (tam brak miejsca), a przypadki nie trafiają do ogólnego programu calib_m4 (limit
 * 32 KB flasha). Model dla tych przypadków to emulator CortexLab uruchomiony na tym samym ELF-ie (board_emu.js).
 *
 * Przypadki sprawdzają to, czego zestaw calib.c nie mierzy, a model CortexLab zakłada bez pomiaru: LDRD/STRD,
 * LDM/STM i PUSH/POP z wieloma rejestrami, TBB/TBH, niewyrównane zapisy, LDR względem PC, odczyty stałych z flasha
 * i danych z CCM SRAM, LDREX/STREX, bariery, MRS/MSR, VMRS/VMSR, instrukcje DSP, odmiany VFMA (VFMS, VFNMA, VFNMS,
 * VMLS, VNMLA, VNMLS), VNMUL, konwersje, VLDM/VSTM z 8 i 16 rejestrami oraz czasy VDIV, VSQRT, VMUL, VADD i VFMA
 * dla liczb subnormalnych, zera, NaN i nieskończoności (grupy a–h). Grupy i–s dopisały kolejne rundy pomiaru
 * 2026-12-10 (tests/calib/measurements/nucleo_g474re_2026-12-10_sprawozdanie.md): odczyty i zapisy na przemian
 * w różnych pamięciach (flash, CCM, SRAM1, SRAM2 pod 0x2001_7F00, PPB), fragmenty pętli kerneli fazy H z ich
 * wyrównaniem i krótkie ciągi 32-bitowych instrukcji pod 4n i 4n+2; grupy od t dopisały pomiary w nocy 10/11.12
 * (przykłady z TRM M4 3.3.3 i dalsze). Rodzaj BLKF (calib.c) to BLK z s16 w ciele.
 */
#ifndef G474_CASES_H
#define G474_CASES_H

/* Kompilacja calib.c z tą listą (CAL_LIST_FILE): lista zastępuje CAL_LIST, a stałe trafiają do flasha (4 KB,
 * wyrównane do 64 B; ldr_flash_* i vldr_flash ładują adres przez MOVW/MOVT). g474.c dołącza ten plik tylko po to, żeby
 * policzyć przypadki (G4_NXCASES). */
#ifdef CAL_LIST_FILE
const uint32_t calib_xconst[1024] __attribute__((aligned(64), used)) = {[0 ... 1023] = 0x3f800000u};
#  define CAL_LIST(X) G474_CASES(X)
#endif

#define G474_CASES(X)                                                                                       \
  /* (a) odczyty i zapisy: LDRD/STRD, LDM/STM, PUSH/POP, przesunięcie w rejestrze, post-indeks, bajty i półsłowa */\
  X(ldrd, BLK, "", "ldrd r0, r1, [r2]") \
  X(ldrd_use, BLK, "", "ldrd r0, r1, [r2]\n\tadds r3, r1, #1") \
  X(ldrd_ldr, BLK, "", "ldrd r0, r1, [r2]\n\tldr r3, [r2, #8]") \
  X(ldr_ldrd, BLK, "", "ldr r3, [r2, #8]\n\tldrd r0, r1, [r2]") \
  X(ldrd_alu, BLK, "", "ldrd r0, r1, [r2]\n\tadds r3, #1") \
  X(strd, BLK, "", "strd r0, r1, [r2, #16]") \
  X(strd_ldr, BLK, "", "strd r0, r1, [r2, #16]\n\tldr r3, [r2]") \
  X(ldm3, BLK, "", "ldmia.w r2, {r0, r1, r3}") \
  X(ldm5, BLK, "", "ldmia.w r2, {r0, r1, r3, r12, lr}") \
  X(ldm3_use, BLK, "", "ldmia.w r2, {r0, r1, r3}\n\tadds r1, r3, #1") \
  X(ldm2_wb, BLK, "mov r3, r2", "ldmia r3!, {r0, r1}") \
  X(stm4, BLK, "add r12, r2, #32", "stmia.w r12, {r0, r1, r3, lr}") \
  X(stm4_ldr, BLK, "add r12, r2, #32", "stmia.w r12, {r0, r1, r3, lr}\n\tldr r0, [r2]") \
  X(push4_pop4, BLK, "", "push {r4-r7}\n\tpop {r4-r7}") \
  X(push8_pop8, BLK, "", "push {r4-r11}\n\tpop {r4-r11}") \
  X(push_pop_lr, BLK, "", "push {r4, lr}\n\tpop {r4, lr}") \
  X(ldr_reg, BLK, "movs r3, #8", "ldr r0, [r2, r3]") \
  X(ldr_reglsl, BLK, "movs r3, #2", "ldr.w r0, [r2, r3, lsl #2]") \
  X(ldr_reg_use, BLK, "movs r3, #8", "ldr r0, [r2, r3]\n\tadds r1, r0, #1") \
  X(ldr_post, BLK, "mov r3, r2", "ldr r0, [r3], #4") \
  X(ldr_post_ldr, BLK, "mov r3, r2", "ldr r0, [r3], #4\n\tldr r1, [r3]") \
  X(ldrb_use, BLK, "", "ldrb r0, [r2, #1]\n\tadds r1, r0, #1") \
  X(ldrsh_use, BLK, "", "ldrsh.w r0, [r2, #2]\n\tadds r1, r0, #1") \
  X(strb_strh, BLK, "", "strb r0, [r2, #16]\n\tstrh r1, [r2, #20]") \
  X(str_reg, BLK, "movs r3, #16", "str r0, [r2, r3]") \
  X(add_lsl_ldr, BLK, "", "add.w r3, r2, r1, lsl #2\n\tldr r0, [r3]") \
  X(lsls_ldr_reg, BLK, "", "lsls r0, r1, #2\n\tldr r3, [r2, r0]") \
  /* (b) niewyrównane odczyty i zapisy */                                                              \
  X(str_unal, BLK, "", "str.w r0, [r2, #17]\n\tadds r1, #1") \
  X(str_unal_x2, BLK, "", "str.w r0, [r2, #17]\n\tstr.w r1, [r2, #21]") \
  X(strh_unal, BLK, "", "strh.w r0, [r2, #17]\n\tadds r1, #1") \
  X(ldrh_unal, BLK, "", "ldrh.w r0, [r2, #17]\n\tadds r1, #1") \
  X(ldr_unal2, BLK, "", "ldr.w r0, [r2, #18]\n\tadds r1, #1") \
  X(ldr_unal_use, BLK, "", "ldr.w r0, [r2, #17]\n\tadds r1, r0, #1") \
  /* (c) stałe: LDR względem PC (odczyt kodu), tablica we flashu, dane w CCM SRAM (0x1000_7F00, poza kopią kodu) */\
  X(ldr_lit, BLK, "", "ldr r0, [pc, #4]\n\tadds r1, #1") \
  X(ldr_lit_use, BLK, "", "ldr r0, [pc, #4]\n\tadds r1, r0, #1") \
  X(ldr_litw, BLK, "", "ldr.w r0, [pc, #8]\n\tadds r1, #1") \
  X(ldr_lit_x2, BLK, "", "ldr r0, [pc, #4]\n\tldr r1, [pc, #4]") \
  X(ldr_flash, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r0, [r3]\n\tadds r1, #1") \
  X(ldr_flash_use, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r0, [r3]\n\tadds r1, r0, #1") \
  X(ldr_flash_x4, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r0, [r3]\n\tldr r1, [r3, #4]\n\tldr.w r12, [r3, #8]\n\tldr r0, [r3, #12]") \
  X(ldr_flash_str, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r0, [r3, #4]\n\tstr r0, [r2, #24]") \
  X(ldr_flash_s32, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r0, [r3], #32") \
  X(ldr_flash_s128, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r0, [r3], #128") \
  X(vldr_flash, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "vldr s0, [r3]\n\tvadd.f32 s1, s0, s0") \
  X(ldr_ccm, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tadds r1, #1") \
  X(ldr_ccm_use, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tadds r1, r0, #1") \
  X(ldr_ccm_x4, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tldr r1, [r3, #4]\n\tldr.w r12, [r3, #8]\n\tldr r0, [r3, #12]") \
  X(str_ccm, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "str r0, [r3]\n\tadds r1, #1") \
  /* (d) wyłączny dostęp, skoki przez tablicę, CBZ/CBNZ, skoki warunkowe, bloki IT, NOP */             \
  X(ldrex_strex, BLK, "", "ldrex r0, [r2, #16]\n\tstrex r1, r0, [r2, #16]") \
  X(ldrex_use, BLK, "", "ldrex r0, [r2, #16]\n\tadds r1, r0, #1") \
  X(clrex, BLK, "", "clrex") \
  X(tbb, BLK, "movs r3, #0", ".p2align 2\n\ttbb [pc, r3]\n\t.byte 1, 0") \
  X(tbh, BLK, "movs r3, #0", ".p2align 2\n\ttbh [pc, r3, lsl #1]\n\t.hword 1") \
  X(nop_al, BLK, "", ".p2align 2\n\tadds r0, #1\n\tadds r1, #1\n\tnop") \
  X(cbz_nt, BLK, "", "cbz r3, 1f\n\tadds r0, #1\n1:") \
  X(cbnz_t, BLK, "", "cbnz r3, 1f\n\tadds r0, #1\n1:") \
  X(beq_t, BLK, "", "cmp r0, r0\n\tbeq 1f\n\tadds r1, #1\n1:") \
  X(bne_nt, BLK, "", "cmp r0, r0\n\tbne 1f\n\tadds r1, #1\n1:") \
  X(beqw_t, BLK, "", "cmp r0, r0\n\tbeq.w 1f\n\tadds r1, #1\n1:") \
  X(it_skip, BLK, "", "cmp r0, r0\n\tit ne\n\taddne r1, #1") \
  X(ite, BLK, "", "cmp r0, r0\n\tite eq\n\taddeq r1, #1\n\taddne r3, #1") \
  X(itttt, BLK, "", "cmp r0, r0\n\titttt eq\n\taddeq r1, #1\n\taddeq r1, #1\n\taddeq r1, #1\n\taddeq r1, #1") \
  X(it_after32, BLK, "", "cmp.w r0, #1\n\tit eq\n\taddeq r1, #1") \
  X(it_32, BLK, "", "cmp r0, r0\n\tit eq\n\taddeq.w r1, r1, #1") \
  X(it_ldr_skip, BLK, "", "cmp r0, r0\n\tit ne\n\tldrne r1, [r2]") \
  X(it_ldr_exec, BLK, "", "cmp r0, r0\n\tit eq\n\tldreq r1, [r2]") \
  X(nop, BLK, "", "nop") \
  X(nop_w, BLK, "", "nop.w") \
  /* (e) bariery, rejestry specjalne, SEV + WFE (zdarzenie ustawione: WFE nie usypia) */               \
  X(dmb, BLK, "", "dmb") \
  X(dsb, BLK, "", "dsb") \
  X(str_dmb, BLK, "", "str r0, [r2, #16]\n\tdmb") \
  X(str_dsb, BLK, "", "str r0, [r2, #16]\n\tdsb") \
  X(sev_wfe, BLK, "", "sev\n\twfe") \
  X(mrs_apsr, BLK, "", "mrs r0, apsr") \
  X(msr_apsr, BLK, "", "msr apsr_nzcvq, r0") \
  X(mrs_use, BLK, "", "mrs r0, apsr\n\tadds r1, r0, #1") \
  X(msr_it, BLK, "", "msr apsr_nzcvq, r0\n\tit eq\n\taddeq r1, #1") \
  X(mrs_primask, BLK, "", "mrs r0, primask") \
  X(msr_basepri, BLK, "movs r3, #0", "msr basepri, r3") \
  X(msr_primask, BLK, "mrs r3, primask", "msr primask, r3") \
  X(vmrs_fpscr, BLK, "", "vmrs r0, fpscr") \
  X(vmsr_fpscr, BLK, "vmrs r3, fpscr", "vmsr fpscr, r3") \
  X(vmsr_vadd, BLK, "vmrs r3, fpscr", "vmsr fpscr, r3\n\tvadd.f32 s0, s8, s9") \
  X(vadd_vmrs, BLK, "", "vadd.f32 s0, s8, s9\n\tvmrs r0, fpscr") \
  /* (f) DSP, nasycanie, mnożenia z użyciem wyniku, operacje na bitach */                              \
  X(qadd, BLK, "", "qadd r0, r1, r3") \
  X(qadd_use, BLK, "", "qadd r0, r1, r3\n\tadds r1, r0, #1") \
  X(sadd16, BLK, "", "sadd16 r0, r1, r3") \
  X(uqsub8, BLK, "", "uqsub8 r0, r1, r3") \
  X(shadd16, BLK, "", "shadd16 r0, r1, r3") \
  X(sadd16_sel, BLK, "", "sadd16 r0, r1, r3\n\tsel r0, r1, r3") \
  X(ssat, BLK, "", "ssat r0, #16, r1") \
  X(usat_use, BLK, "", "usat r0, #8, r1\n\tadds r3, r0, #1") \
  X(ssat16, BLK, "", "ssat16 r0, #8, r1") \
  X(pkhbt, BLK, "", "pkhbt r0, r1, r3, lsl #16") \
  X(smulbb, BLK, "", "smulbb r0, r1, r3") \
  X(smlabb, BLK, "", "smlabb r0, r1, r3, r0") \
  X(smulwb, BLK, "", "smulwb r0, r1, r3") \
  X(smlawb, BLK, "", "smlawb r0, r1, r3, r0") \
  X(smmul, BLK, "", "smmul r0, r1, r3") \
  X(smmla, BLK, "", "smmla r0, r1, r3, r0") \
  X(smlald, BLK, "", "smlald r0, r1, r3, r12") \
  X(smuad, BLK, "", "smuad r0, r1, r3") \
  X(smlsd, BLK, "", "smlsd r0, r1, r3, r0") \
  X(usad8, BLK, "", "usad8 r0, r1, r3") \
  X(usada8, BLK, "", "usada8 r0, r1, r3, r0") \
  X(mls, BLK, "", "mls r0, r1, r3, r0") \
  X(smull, BLK, "", "smull r0, r1, r3, r12") \
  X(umlal, BLK, "", "umlal r0, r1, r3, r12") \
  X(umaal, BLK, "", "umaal r0, r1, r3, r12") \
  X(muls_use, BLK, "", "muls r0, r1, r0\n\tadds r3, r0, #1") \
  X(mla_use, BLK, "", "mla r0, r1, r3, r0\n\tadds r1, r0, #1") \
  X(umull_use, BLK, "", "umull r0, r1, r3, r12\n\tadds r3, r1, #1") \
  X(smlal_use, BLK, "", "smlal r0, r1, r3, r12\n\tadds r3, r1, #1") \
  X(sxtb, BLK, "", "sxtb r0, r1") \
  X(uxtb16, BLK, "", "uxtb16 r0, r1") \
  X(sxtah, BLK, "", "sxtah r0, r1, r3") \
  X(rev, BLK, "", "rev r0, r1") \
  X(rbit, BLK, "", "rbit r0, r1") \
  X(clz_use, BLK, "", "clz r0, r1\n\tadds r3, r0, #1") \
  X(bfi, BLK, "", "bfi r0, r1, #4, #8") \
  X(ubfx, BLK, "", "ubfx r0, r1, #4, #8") \
  X(lsl_reg, BLK, "", "lsl.w r0, r1, r3") \
  X(add_lsl, BLK, "", "add.w r0, r1, r3, lsl #2") \
  X(rrx, BLK, "", "rrx r0, r1") \
  X(movw_movt, BLK, "", "movw r0, #0x1234\n\tmovt r0, #0x5678") \
  /* (g) FPU: odmiany VFMA/VMLA, VNMUL, VNEG, VABS, VMOV, konwersje, porównania, VLDM/VSTM, VDIV/VSQRT */\
  X(vfms_acc, BLK, "", "vfms.f32 s0, s8, s9") \
  X(vfnma_acc, BLK, "", "vfnma.f32 s0, s8, s9") \
  X(vfnms_acc, BLK, "", "vfnms.f32 s0, s8, s9") \
  X(vmls_acc, BLK, "", "vmls.f32 s0, s8, s9") \
  X(vnmla_acc, BLK, "", "vnmla.f32 s0, s8, s9") \
  X(vnmls_acc, BLK, "", "vnmls.f32 s0, s8, s9") \
  X(vfms_2alu, BLK, "", "vfms.f32 s0, s8, s9\n\tadds r0, #1\n\tadds r1, #1") \
  X(vnmla_x4, BLK, "", "vnmla.f32 s0, s8, s9\n\tvnmla.f32 s1, s8, s9\n\tvnmla.f32 s2, s8, s9\n\tvnmla.f32 s3, s8, s9") \
  X(vnmul_x4, BLK, "", "vnmul.f32 s0, s8, s9\n\tvnmul.f32 s1, s8, s9\n\tvnmul.f32 s2, s8, s9\n\tvnmul.f32 s3, s8, s9") \
  X(vneg_x4, BLK, "", "vneg.f32 s0, s8\n\tvneg.f32 s1, s8\n\tvneg.f32 s2, s8\n\tvneg.f32 s3, s8") \
  X(vabs_dep, BLK, "", "vabs.f32 s0, s0") \
  X(vmov_imm_x4, BLK, "", "vmov.f32 s0, #1.0\n\tvmov.f32 s1, #1.0\n\tvmov.f32 s2, #1.0\n\tvmov.f32 s3, #1.0") \
  X(vmov_reg_use, BLK, "", "vmov.f32 s1, s8\n\tvadd.f32 s0, s1, s9") \
  X(vcvt_fix, BLK, "", "vcvt.f32.u32 s1, s1, #16") \
  X(vcvtb_f16, BLK, "", "vcvtb.f16.f32 s0, s8") \
  X(vcvtb_f32, BLK, "", "vcvtb.f32.f16 s0, s8") \
  X(vcvtr, BLK, "", "vcvtr.s32.f32 s0, s8") \
  X(vcvt_u32, BLK, "", "vcvt.u32.f32 s0, s8") \
  X(vcmp_zero, BLK, "", "vcmp.f32 s8, #0\n\tvmrs APSR_nzcv, fpscr") \
  X(vcmpe, BLK, "", "vcmpe.f32 s8, s9\n\tvmrs APSR_nzcv, fpscr") \
  X(vcmp_x2, BLK, "", "vcmp.f32 s8, s9\n\tvcmp.f32 s9, s8") \
  X(vldm8, BLK, "", "vldmia r2, {s0-s7}") \
  X(vldm16, BLK, "", "vldmia r2, {s0-s15}") \
  X(vstm8, BLK, "add r3, r2, #32", "vstmia r3, {s0-s7}") \
  X(vpush8_vpop8, BLK, "", "vpush {s0-s7}\n\tvpop {s0-s7}") \
  X(vstr64, BLK, "", "vstr d4, [r2, #32]") \
  X(vldm2_wb, BLK, "mov r3, r2", "vldmia r3!, {s0-s1}") \
  X(vdiv_dep, BLK, "", "vdiv.f32 s0, s0, s9") \
  X(vdiv_use, BLK, "", "vdiv.f32 s0, s8, s9\n\tvadd.f32 s1, s0, s9") \
  X(vdiv_vldr, BLK, "", "vdiv.f32 s0, s8, s9\n\tvldr s10, [r2]") \
  X(vdiv_vstr, BLK, "", "vdiv.f32 s0, s8, s9\n\tvstr s10, [r2, #32]") \
  X(vdiv_vmov, BLK, "", "vdiv.f32 s0, s8, s9\n\tvmov r0, s10") \
  X(vdiv_vmrs, BLK, "", "vdiv.f32 s0, s8, s9\n\tvmrs r0, fpscr") \
  X(vdiv_ldr_use, BLK, "", "vdiv.f32 s0, s8, s9\n\tldr r0, [r2]\n\tadds r1, r0, #1") \
  X(vsqrt_vadd, BLK, "", "vsqrt.f32 s0, s8\n\tvadd.f32 s1, s8, s9") \
  X(vsqrt_use, BLK, "", "vsqrt.f32 s0, s8\n\tvadd.f32 s1, s0, s9") \
  /* (h) FPU: czas zależny od danych (s10 najmniejsza subnormalna, s11 = +0, s12 = cichy NaN, s13 = +inf, s14 = -1) */\
  X(vdiv_subn, BLK, "movs r0, #1\n\tvmov s10, r0\n\tmovs r0, #0\n\tvmov s11, r0\n\tmovw r0, #0\n\tmovt r0, #0x7fc0\n\tvmov s12, r0\n\tmovt r0, #0x7f80\n\tvmov s13, r0\n\tvmov.f32 s14, #-1.0", "vdiv.f32 s0, s10, s9") \
  X(vdiv_by0, BLK, "movs r0, #1\n\tvmov s10, r0\n\tmovs r0, #0\n\tvmov s11, r0\n\tmovw r0, #0\n\tmovt r0, #0x7fc0\n\tvmov s12, r0\n\tmovt r0, #0x7f80\n\tvmov s13, r0\n\tvmov.f32 s14, #-1.0", "vdiv.f32 s0, s8, s11") \
  X(vdiv_nan, BLK, "movs r0, #1\n\tvmov s10, r0\n\tmovs r0, #0\n\tvmov s11, r0\n\tmovw r0, #0\n\tmovt r0, #0x7fc0\n\tvmov s12, r0\n\tmovt r0, #0x7f80\n\tvmov s13, r0\n\tvmov.f32 s14, #-1.0", "vdiv.f32 s0, s12, s9") \
  X(vdiv_inf, BLK, "movs r0, #1\n\tvmov s10, r0\n\tmovs r0, #0\n\tvmov s11, r0\n\tmovw r0, #0\n\tmovt r0, #0x7fc0\n\tvmov s12, r0\n\tmovt r0, #0x7f80\n\tvmov s13, r0\n\tvmov.f32 s14, #-1.0", "vdiv.f32 s0, s13, s9") \
  X(vsqrt_subn, BLK, "movs r0, #1\n\tvmov s10, r0\n\tmovs r0, #0\n\tvmov s11, r0\n\tmovw r0, #0\n\tmovt r0, #0x7fc0\n\tvmov s12, r0\n\tmovt r0, #0x7f80\n\tvmov s13, r0\n\tvmov.f32 s14, #-1.0", "vsqrt.f32 s0, s10") \
  X(vsqrt_neg, BLK, "movs r0, #1\n\tvmov s10, r0\n\tmovs r0, #0\n\tvmov s11, r0\n\tmovw r0, #0\n\tmovt r0, #0x7fc0\n\tvmov s12, r0\n\tmovt r0, #0x7f80\n\tvmov s13, r0\n\tvmov.f32 s14, #-1.0", "vsqrt.f32 s0, s14") \
  X(vsqrt_zero, BLK, "movs r0, #1\n\tvmov s10, r0\n\tmovs r0, #0\n\tvmov s11, r0\n\tmovw r0, #0\n\tmovt r0, #0x7fc0\n\tvmov s12, r0\n\tmovt r0, #0x7f80\n\tvmov s13, r0\n\tvmov.f32 s14, #-1.0", "vsqrt.f32 s0, s11") \
  X(vmul_subn, BLK, "movs r0, #1\n\tvmov s10, r0\n\tmovs r0, #0\n\tvmov s11, r0\n\tmovw r0, #0\n\tmovt r0, #0x7fc0\n\tvmov s12, r0\n\tmovt r0, #0x7f80\n\tvmov s13, r0\n\tvmov.f32 s14, #-1.0", "vmul.f32 s0, s10, s9") \
  X(vadd_subn, BLK, "movs r0, #1\n\tvmov s10, r0\n\tmovs r0, #0\n\tvmov s11, r0\n\tmovw r0, #0\n\tmovt r0, #0x7fc0\n\tvmov s12, r0\n\tmovt r0, #0x7f80\n\tvmov s13, r0\n\tvmov.f32 s14, #-1.0", "vadd.f32 s0, s10, s10") \
  X(vfma_subn, BLK, "movs r0, #1\n\tvmov s10, r0\n\tmovs r0, #0\n\tvmov s11, r0\n\tmovw r0, #0\n\tmovt r0, #0x7fc0\n\tvmov s12, r0\n\tmovt r0, #0x7f80\n\tvmov s13, r0\n\tvmov.f32 s14, #-1.0", "vfma.f32 s0, s10, s9") \
  X(vmul_nan, BLK, "movs r0, #1\n\tvmov s10, r0\n\tmovs r0, #0\n\tvmov s11, r0\n\tmovw r0, #0\n\tmovt r0, #0x7fc0\n\tvmov s12, r0\n\tmovt r0, #0x7f80\n\tvmov s13, r0\n\tvmov.f32 s14, #-1.0", "vmul.f32 s0, s12, s9") \
  X(vadd_inf, BLK, "movs r0, #1\n\tvmov s10, r0\n\tmovs r0, #0\n\tvmov s11, r0\n\tmovw r0, #0\n\tmovt r0, #0x7fc0\n\tvmov s12, r0\n\tmovt r0, #0x7f80\n\tvmov s13, r0\n\tvmov.f32 s14, #-1.0", "vadd.f32 s0, s13, s8") \
  X(vcvt_nan, BLK, "movs r0, #1\n\tvmov s10, r0\n\tmovs r0, #0\n\tvmov s11, r0\n\tmovw r0, #0\n\tmovt r0, #0x7fc0\n\tvmov s12, r0\n\tmovt r0, #0x7f80\n\tvmov s13, r0\n\tvmov.f32 s14, #-1.0", "vcvt.s32.f32 s0, s12") \
  /* (i) druga runda: odczyt z flasha albo z CCM, a po nim odczyt lub zapis w SRAM1 (która magistrala, która zależność) */\
  X(ldr_flash_ldr, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r0, [r3, #4]\n\tldr r1, [r2, #24]") \
  X(ldr_ldr_flash, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r1, [r2, #24]\n\tldr r0, [r3, #4]") \
  X(ldr_flash_str_ind, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r0, [r3, #4]\n\tstr r1, [r2, #24]") \
  X(ldr_flash_nop_str, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r0, [r3, #4]\n\tnop\n\tstr r0, [r2, #24]") \
  X(str_ldr_flash, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "str r1, [r2, #24]\n\tldr r0, [r3, #4]") \
  X(ldr_flash_str_ccm, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst\n\tmovw r12, #0x7F00\n\tmovt r12, #0x1000", "ldr r0, [r3, #4]\n\tstr r0, [r12]") \
  X(ldr_sram_str, BLK, "", "ldr r0, [r2, #4]\n\tstr r0, [r2, #24]") \
  X(ldr_ccm_str, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tstr r0, [r2, #24]") \
  X(ldr_ccm_str_ccm, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tstr r0, [r3, #8]") \
  X(ldr_sram_str_ccm, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r2, #4]\n\tstr r0, [r3, #8]") \
  X(ldr_ccm_ldr, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tldr r1, [r2, #24]") \
  X(ldr_ldr_ccm, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r1, [r2, #24]\n\tldr r0, [r3]") \
  X(ldr_ccm_x2, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tldr r1, [r3, #4]") \
  X(ldr_ccm_nop2, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tnop\n\tnop") \
  X(str_ccm_x2, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "str r0, [r3]\n\tstr r1, [r3, #4]") \
  X(vldr_ccm, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "vldr s0, [r3]\n\tvadd.f32 s1, s8, s9") \
  /* (j) CBZ/CBNZ i skok warunkowy zaraz po LDR (calib_buf[7] = 1.0f ≠ 0), CBNZ po ALU */\
  X(ldr_cbz_nt, BLK, "", "ldr r0, [r2, #28]\n\tcbz r0, 1f\n\tadds r1, #1\n1:") \
  X(ldr_cbnz_t, BLK, "", "ldr r0, [r2, #28]\n\tcbnz r0, 1f\n\tadds r1, #1\n1:") \
  X(ldr_alu_cbz_nt, BLK, "", "ldr r0, [r2, #28]\n\tadds r1, #1\n\tcbz r0, 1f\n\tadds r1, #1\n1:") \
  X(ldr_cmp_beq_nt, BLK, "", "ldr r0, [r2, #28]\n\tcmp r0, #0\n\tbeq 1f\n\tadds r1, #1\n1:") \
  X(movs_cbnz_t, BLK, "", "movs r0, #1\n\tcbnz r0, 1f\n\tadds r1, #1\n1:") \
  /* (k) zapis i odczyt w PPB: NVIC_IPR24 (priorytety IRQ 96–99, wyłączonych), zapis tej samej wartości */\
  X(str_ppb_alu, BLK, "movw r3, #0xE460\n\tmovt r3, #0xE000\n\tldr r0, [r3]", "str r0, [r3]\n\tadds r1, #1") \
  X(str_ppb_x2, BLK, "movw r3, #0xE460\n\tmovt r3, #0xE000\n\tldr r0, [r3]", "str r0, [r3]\n\tstr r0, [r3]") \
  X(str_ppb_str, BLK, "movw r3, #0xE460\n\tmovt r3, #0xE000\n\tldr r0, [r3]", "str r0, [r3]\n\tstr r1, [r2, #24]") \
  X(str_ppb_ldr, BLK, "movw r3, #0xE460\n\tmovt r3, #0xE000\n\tldr r0, [r3]", "str r0, [r3]\n\tldr r1, [r2, #24]") \
  X(ldr_ppb_alu, BLK, "movw r3, #0xE460\n\tmovt r3, #0xE000\n\tldr r0, [r3]", "ldr r1, [r3]\n\tadds r0, #1") \
  /* (l) wzorce pętli kerneli: FIR (arm_fir_f32), mnożenie macierzy (matmul_f32_c), biquad (arm_biquad_cascade_df1_f32) */\
  X(vldr_vfma, BLK, "", "vldr s10, [r2]\n\tvfma.f32 s0, s10, s9") \
  X(vldr2_vfma, BLK, "", "vldr s10, [r2]\n\tvldr s11, [r2, #4]\n\tvfma.f32 s0, s10, s11") \
  X(vfma_ind2, BLK, "", "vfma.f32 s0, s8, s9\n\tvfma.f32 s1, s8, s9") \
  X(vfma_ind8, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vfma.f32 s0, s10, s12\n\tvfma.f32 s1, s10, s13\n\tvfma.f32 s2, s10, s14\n\tvfma.f32 s3, s10, s15\n\tvfma.f32 s4, s10, s8\n\tvfma.f32 s5, s10, s9\n\tvfma.f32 s6, s11, s10\n\tvfma.f32 s7, s10, s11") \
  X(fir_blk, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vldr s10, [r2]\n\tvldr s11, [r2, #4]\n\tvfma.f32 s0, s10, s12\n\tadds r0, #1\n\tadds r1, #1\n\tvfma.f32 s1, s10, s13\n\tvfma.f32 s2, s10, s14\n\tvfma.f32 s3, s10, s15\n\tvfma.f32 s4, s10, s8\n\tvfma.f32 s5, s10, s9\n\tvfma.f32 s6, s11, s10\n\tvfma.f32 s7, s10, s11") \
  X(matmul_blk, BLK, "mov r3, r2\n\tmovs r1, #4", "vldmia r3!, {s13}\n\tvldr s14, [r2]\n\tcmp r0, r3\n\tvfma.f32 s15, s13, s14\n\tadd r12, r1\n\tbne 1f\n1:") \
  X(matmul_fp, BLK, "mov r3, r2", "vldmia r3!, {s13}\n\tvldr s14, [r2]\n\tvfma.f32 s15, s13, s14") \
  X(vldr_vfma_acc, BLK, "", "vldr s14, [r2]\n\tvfma.f32 s15, s13, s14") \
  X(vmul_vfma_acc, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vmul.f32 s12, s8, s11\n\tvfma.f32 s12, s9, s3") \
  X(vfma_acc2, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vfma.f32 s12, s7, s10\n\tvfma.f32 s12, s6, s15") \
  X(vfma_vstr_vldr, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vfma.f32 s12, s5, s14\n\tvstr s12, [r2, #32]\n\tvldr s4, [r2, #4]\n\tvfma.f32 s13, s9, s4") \
  X(biquad_blk, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vldr s3, [r2]\n\tvmul.f32 s12, s8, s11\n\tvmul.f32 s13, s8, s3\n\tvfma.f32 s12, s9, s3\n\tsubs.w r0, r0, #1\n\tadd.w r1, r1, #16\n\tadd.w r3, r3, #16\n\tvfma.f32 s12, s7, s10\n\tvfma.f32 s12, s6, s15\n\tvfma.f32 s12, s5, s14\n\tvstr s12, [r2, #32]\n\tvldr s4, [r2, #4]\n\tvfma.f32 s13, s9, s4\n\tvmul.f32 s14, s8, s4\n\tvfma.f32 s13, s7, s11\n\tvfma.f32 s13, s6, s12\n\tvfma.f32 s13, s5, s15\n\tvstr s13, [r2, #36]") \
  /* (m) trzecia runda: kierunek i odstęp przy zmianie pamięci (F flash, C CCM, S SRAM1, S2 SRAM2, P PPB, L literał) */\
  X(f_s_ld, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r0, [r3, #4]\n\tldr r1, [r2, #24]\n\tnop\n\tnop") \
  X(s_f_ld, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r1, [r2, #24]\n\tldr r0, [r3, #4]\n\tnop\n\tnop") \
  X(f_alu_s_ld, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r0, [r3, #4]\n\tadds r1, #1\n\tldr r1, [r2, #24]\n\tnop\n\tnop") \
  X(f_alu_s_st, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r0, [r3, #4]\n\tadds r1, #1\n\tstr r1, [r2, #24]\n\tnop\n\tnop") \
  X(f_f_s_st, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "ldr r0, [r3, #4]\n\tldr r1, [r3, #8]\n\tstr r0, [r2, #24]\n\tnop\n\tnop") \
  X(vf_vs, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst", "vldr s0, [r3]\n\tvldr s1, [r2]\n\tnop\n\tnop") \
  X(l_s_st, BLK, "", "ldr r0, [pc, #8]\n\tstr r0, [r2, #24]\n\tnop\n\tnop") \
  X(l_s_ld, BLK, "", "ldr r0, [pc, #8]\n\tldr r1, [r2, #24]\n\tnop\n\tnop") \
  X(s_l_ld, BLK, "", "ldr r1, [r2, #24]\n\tldr r0, [pc, #8]\n\tnop\n\tnop") \
  X(c_s_ld, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tldr r1, [r2, #24]\n\tnop\n\tnop") \
  X(s_c_ld, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r1, [r2, #24]\n\tldr r0, [r3]\n\tnop\n\tnop") \
  X(cst_s_ld, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "str r0, [r3]\n\tldr r1, [r2, #24]\n\tnop\n\tnop") \
  X(s_cst, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r1, [r2, #24]\n\tstr r0, [r3]\n\tnop\n\tnop") \
  X(cst_sst, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "str r0, [r3]\n\tstr r1, [r2, #24]\n\tnop\n\tnop") \
  X(sst_cst, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "str r1, [r2, #24]\n\tstr r0, [r3]\n\tnop\n\tnop") \
  X(c_alu_s_ld, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tadds r1, #1\n\tldr r1, [r2, #24]\n\tnop\n\tnop") \
  X(c_alu_c, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tadds r1, #1\n\tldr r0, [r3, #4]\n\tnop\n\tnop") \
  X(c_alu2_c, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tadds r1, #1\n\tadds r1, #1\n\tldr r0, [r3, #4]\n\tnop\n\tnop") \
  X(f_c_ld, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst\n\tmovw r12, #0x7F00\n\tmovt r12, #0x1000", "ldr r0, [r3, #4]\n\tldr r1, [r12]\n\tnop\n\tnop") \
  X(c_f_ld, BLK, "movw r3, #:lower16:calib_xconst\n\tmovt r3, #:upper16:calib_xconst\n\tmovw r12, #0x7F00\n\tmovt r12, #0x1000", "ldr r1, [r12]\n\tldr r0, [r3, #4]\n\tnop\n\tnop") \
  X(s2_s_ld, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x2001", "ldr r0, [r3]\n\tldr r1, [r2, #24]") \
  X(s_s2_st, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x2001", "ldr r0, [r2, #4]\n\tstr r0, [r3]") \
  X(pst_nop2, BLK, "movw r3, #0xE460\n\tmovt r3, #0xE000\n\tldr r0, [r3]", "str r0, [r3]\n\tnop\n\tnop") \
  X(pst_alu2, BLK, "movw r3, #0xE460\n\tmovt r3, #0xE000\n\tldr r0, [r3]", "str r0, [r3]\n\tadds r1, #1\n\tadds r1, #1") \
  X(pst_nop_s_ld, BLK, "movw r3, #0xE460\n\tmovt r3, #0xE000\n\tldr r0, [r3]", "str r0, [r3]\n\tnop\n\tldr r1, [r2, #24]\n\tnop\n\tnop") \
  X(s_pst, BLK, "movw r3, #0xE460\n\tmovt r3, #0xE000\n\tldr r0, [r3]", "ldr r1, [r2, #24]\n\tstr r0, [r3]\n\tnop\n\tnop") \
  X(sst_pst, BLK, "movw r3, #0xE460\n\tmovt r3, #0xE000\n\tldr r0, [r3]", "str r1, [r2, #24]\n\tstr r0, [r3]\n\tnop\n\tnop") \
  X(pst_s_ld, BLK, "movw r3, #0xE460\n\tmovt r3, #0xE000\n\tldr r0, [r3]", "str r0, [r3]\n\tldr r1, [r2, #24]\n\tnop\n\tnop") \
  /* (n) trzecia runda: pętle kerneli z płytki (grupa FIR z użyciem drugiego VLDR, pełny obieg biquada, CRC32, matmul) */\
  X(fir_grp, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vldr s11, [r2]\n\tvldr s10, [r2, #4]\n\tvfma.f32 s0, s10, s12\n\tvfma.f32 s1, s10, s13\n\tvfma.f32 s2, s10, s8\n\tvfma.f32 s3, s10, s9\n\tvfma.f32 s4, s10, s12\n\tvfma.f32 s5, s10, s13\n\tvfma.f32 s6, s8, s10\n\tvfma.f32 s7, s10, s11") \
  X(vfma_vldr2_u2, BLK, "", "vfma.f32 s7, s8, s9\n\tvldr s11, [r2]\n\tvldr s10, [r2, #4]\n\tvfma.f32 s0, s10, s9") \
  X(vfma_vldr2_u1, BLK, "", "vfma.f32 s7, s8, s9\n\tvldr s10, [r2]\n\tvldr s11, [r2, #4]\n\tvfma.f32 s0, s10, s9") \
  X(vldr2_vfma_u2, BLK, "", "vldr s11, [r2]\n\tvldr s10, [r2, #4]\n\tvfma.f32 s0, s10, s9") \
  X(biquad_iter, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vldr s3, [r2]\n\tvmul.f32 s12, s8, s11\n\tvmul.f32 s13, s8, s3\n\tvfma.f32 s12, s9, s3\n\tsubs.w r12, r12, #1\n\tadd.w r0, r0, #16\n\tadd.w r3, r3, #16\n\tvfma.f32 s12, s7, s10\n\tvfma.f32 s12, s6, s15\n\tvfma.f32 s12, s5, s14\n\tvstr s12, [r2, #32]\n\tvldr s4, [r2, #4]\n\tvfma.f32 s13, s9, s4\n\tvmul.f32 s14, s8, s4\n\tvfma.f32 s13, s7, s11\n\tvfma.f32 s13, s6, s12\n\tvfma.f32 s13, s5, s15\n\tvstr s13, [r2, #36]\n\tvldr s10, [r2, #8]\n\tvfma.f32 s14, s9, s10\n\tvmul.f32 s15, s8, s10\n\tvfma.f32 s14, s7, s3\n\tvfma.f32 s14, s6, s13\n\tvfma.f32 s14, s5, s12\n\tvstr s14, [r2, #40]\n\tvldr s11, [r2, #12]\n\tvfma.f32 s15, s9, s11\n\tvfma.f32 s15, s7, s4\n\tvfma.f32 s15, s6, s14\n\tvfma.f32 s15, s5, s13\n\tvstr s15, [r2, #44]\n\tbne 1f\n1:") \
  X(crc_iter, BLK, "mov r12, r2\n\tmovw lr, #0x8320\n\tmovt lr, #0xEDB8\n\tmovs r0, #0", ".p2align 2\n\tcmp r12, r2\n\tbne 2f\n\tnop\n2:\n\tldrb.w r3, [r12, #1]!\n\tmovs r1, #8\n\teors r0, r3\n1:\n\tsbfx r3, r0, #0, #1\n\tand.w r3, r3, lr\n\tsubs.w r1, r1, #1\n\teor.w r0, r3, r0, lsr #1\n\tbne 1b") \
  X(mm_outer, BLK, "mov r3, r2", ".p2align 2\n\tcmp r0, r3\n\tvstmia r3!, {s15}\n\tbne 2f\n\tnop\n2:\n\tvldr s15, [pc, #8]\n\tmov r12, r2\n\tmov r1, r3\n\tvldmia r1!, {s13}\n\tvldr s14, [r12]\n\tcmp r0, r1") \
  /* (o) czwarta runda: skok do 32-bitowego odczytu pod 4n+2 (VLDR literału w matmul_f32_c) i pod 4n; odcinki biquada */\
  X(b42_vldr_pc, BLK, "", ".p2align 2\n\tcmp r0, r2\n\tbne 2f\n\tnop\n2:\n\tvldr s15, [pc, #4]\n\tmov r12, r2") \
  X(b40_vldr_pc, BLK, "", ".p2align 2\n\tcmp r0, r2\n\tbne 2f\n\tnop\n\tnop\n2:\n\tvldr s15, [pc, #4]\n\tmov.w r12, r2") \
  X(b42_vldr_r, BLK, "", ".p2align 2\n\tcmp r0, r2\n\tbne 2f\n\tnop\n2:\n\tvldr s15, [r2]\n\tmov r12, r2") \
  X(b40_vldr_r, BLK, "", ".p2align 2\n\tcmp r0, r2\n\tbne 2f\n\tnop\n\tnop\n2:\n\tvldr s15, [r2]\n\tmov.w r12, r2") \
  X(b42_ldrw_r, BLK, "", ".p2align 2\n\tcmp r0, r2\n\tbne 2f\n\tnop\n2:\n\tldr.w r1, [r2]\n\tmov r12, r2") \
  X(b40_ldrw_r, BLK, "", ".p2align 2\n\tcmp r0, r2\n\tbne 2f\n\tnop\n\tnop\n2:\n\tldr.w r1, [r2]\n\tmov.w r12, r2") \
  X(b42_ldrw_pc, BLK, "", ".p2align 2\n\tcmp r0, r2\n\tbne 2f\n\tnop\n2:\n\tldr.w r1, [pc, #4]\n\tmov r12, r2") \
  X(vstm_b42_vldr_pc, BLK, "mov r3, r2", ".p2align 2\n\tcmp r0, r3\n\tvstmia r3!, {s15}\n\tbne 2f\n\tnop\n2:\n\tvldr s14, [pc, #4]\n\tmov r12, r2") \
  X(vstm_b42_vldr_r, BLK, "mov r3, r2", ".p2align 2\n\tcmp r0, r3\n\tvstmia r3!, {s15}\n\tbne 2f\n\tnop\n2:\n\tvldr s14, [r2]\n\tmov r12, r2") \
  X(vstm_b42_ldrw, BLK, "mov r3, r2", ".p2align 2\n\tcmp r0, r3\n\tvstmia r3!, {s15}\n\tbne 2f\n\tnop\n2:\n\tldr.w r1, [r2]\n\tmov r12, r2") \
  X(str_b42_ldrw, BLK, "", ".p2align 2\n\tcmp r0, r2\n\tstr r1, [r2, #24]\n\tbne 2f\n2:\n\tldr.w r1, [r2]\n\tmov r12, r2") \
  X(bq_q34, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vldr s10, [r2, #8]\n\tvfma.f32 s14, s9, s10\n\tvmul.f32 s15, s8, s10\n\tvfma.f32 s14, s7, s3\n\tvfma.f32 s14, s6, s13\n\tvfma.f32 s14, s5, s12\n\tvstr s14, [r2, #40]\n\tvldr s11, [r2, #12]\n\tvfma.f32 s15, s9, s11\n\tvfma.f32 s15, s7, s4\n\tvfma.f32 s15, s6, s14\n\tvfma.f32 s15, s5, s13\n\tvstr s15, [r2, #44]") \
  X(bq_q4, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vldr s11, [r2, #12]\n\tvfma.f32 s15, s9, s11\n\tvfma.f32 s15, s7, s4\n\tvfma.f32 s15, s6, s14\n\tvfma.f32 s15, s5, s13\n\tvstr s15, [r2, #44]") \
  X(vfma4_vstr, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vfma.f32 s15, s9, s11\n\tvfma.f32 s15, s7, s4\n\tvfma.f32 s15, s6, s14\n\tvfma.f32 s15, s5, s13\n\tvstr s15, [r2, #44]") \
  X(c_ld_nop, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tnop") \
  X(c_ld_mov, BLK, "movw r3, #0x7F00\n\tmovt r3, #0x1000", "ldr r0, [r3]\n\tmov r1, r12") \
  X(pst_nop, BLK, "movw r3, #0xE460\n\tmovt r3, #0xE000\n\tldr r0, [r3]", "str r0, [r3]\n\tnop") \
  X(pst_mov, BLK, "movw r3, #0xE460\n\tmovt r3, #0xE000\n\tldr r0, [r3]", "str r0, [r3]\n\tmov r1, r12") \
  /* (p) piąta runda: odcinki pętli biquada i bloku FIR (zapis wyników, wczytanie okna, inicjalizacja akumulatorów, kopia stanu) */\
  X(bq_q23, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vldr s4, [r2, #4]\n\tvfma.f32 s13, s9, s4\n\tvmul.f32 s14, s8, s4\n\tvfma.f32 s13, s7, s11\n\tvfma.f32 s13, s6, s12\n\tvfma.f32 s13, s5, s15\n\tvstr s13, [r2, #36]\n\tvldr s10, [r2, #8]\n\tvfma.f32 s14, s9, s10\n\tvmul.f32 s15, s8, s10\n\tvfma.f32 s14, s7, s3\n\tvfma.f32 s14, s6, s13\n\tvfma.f32 s14, s5, s12\n\tvstr s14, [r2, #40]") \
  X(bq_q41, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vldr s11, [r2, #12]\n\tvfma.f32 s15, s9, s11\n\tvfma.f32 s15, s7, s4\n\tvfma.f32 s15, s6, s14\n\tvfma.f32 s15, s5, s13\n\tvstr s15, [r2, #44]\n\tvldr s3, [r2]\n\tvmul.f32 s12, s8, s11\n\tvmul.f32 s13, s8, s3\n\tvfma.f32 s12, s9, s3\n\tsubs.w r12, r12, #1\n\tadd.w r0, r0, #16\n\tadd.w r3, r3, #16\n\tvfma.f32 s12, s7, s10\n\tvfma.f32 s12, s6, s15\n\tvfma.f32 s12, s5, s14\n\tvstr s12, [r2, #32]") \
  X(bq_iter_nob, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5", "vldr s3, [r2]\n\tvmul.f32 s12, s8, s11\n\tvmul.f32 s13, s8, s3\n\tvfma.f32 s12, s9, s3\n\tsubs.w r12, r12, #1\n\tadd.w r0, r0, #16\n\tadd.w r3, r3, #16\n\tvfma.f32 s12, s7, s10\n\tvfma.f32 s12, s6, s15\n\tvfma.f32 s12, s5, s14\n\tvstr s12, [r2, #32]\n\tvldr s4, [r2, #4]\n\tvfma.f32 s13, s9, s4\n\tvmul.f32 s14, s8, s4\n\tvfma.f32 s13, s7, s11\n\tvfma.f32 s13, s6, s12\n\tvfma.f32 s13, s5, s15\n\tvstr s13, [r2, #36]\n\tvldr s10, [r2, #8]\n\tvfma.f32 s14, s9, s10\n\tvmul.f32 s15, s8, s10\n\tvfma.f32 s14, s7, s3\n\tvfma.f32 s14, s6, s13\n\tvfma.f32 s14, s5, s12\n\tvstr s14, [r2, #40]\n\tvldr s11, [r2, #12]\n\tvfma.f32 s15, s9, s11\n\tvfma.f32 s15, s7, s4\n\tvfma.f32 s15, s6, s14\n\tvfma.f32 s15, s5, s13\n\tvstr s15, [r2, #44]") \
  X(vstr_x8, BLK, "", "vstr s0, [r2, #32]\n\tvstr s1, [r2, #36]\n\tvstr s2, [r2, #40]\n\tvstr s3, [r2, #44]\n\tvstr s4, [r2, #48]\n\tvstr s5, [r2, #52]\n\tvstr s6, [r2, #56]\n\tvstr s7, [r2, #60]") \
  X(vfma8_vstr8, BLK, "", "vfma.f32 s0, s8, s9\n\tvfma.f32 s1, s8, s9\n\tvfma.f32 s2, s8, s9\n\tvfma.f32 s3, s8, s9\n\tvfma.f32 s4, s8, s9\n\tvfma.f32 s5, s8, s9\n\tvfma.f32 s6, s8, s9\n\tvfma.f32 s7, s8, s9\n\tvstr s0, [r2, #32]\n\tvstr s1, [r2, #36]\n\tvstr s2, [r2, #40]\n\tvstr s3, [r2, #44]\n\tvstr s4, [r2, #48]\n\tvstr s5, [r2, #52]\n\tvstr s6, [r2, #56]\n\tvstr s7, [r2, #60]") \
  X(vldr_x7, BLK, "", "vldr s5, [r2, #4]\n\tvldr s6, [r2, #8]\n\tvldr s7, [r2, #12]\n\tvldr s10, [r2, #16]\n\tvldr s11, [r2, #20]\n\tvldr s12, [r2, #24]\n\tvldr s13, [r2, #28]") \
  X(vmov_ss_x6, BLK, "", "vmov.f32 s14, s15\n\tvmov.f32 s4, s15\n\tvmov.f32 s3, s15\n\tvmov.f32 s2, s15\n\tvmov.f32 s1, s15\n\tvmov.f32 s0, s15") \
  X(vldr7_vmov6, BLK, "", "vldr s5, [r2, #4]\n\tvldr s6, [r2, #8]\n\tvldr s7, [r2, #12]\n\tvldr s10, [r2, #16]\n\tvldr s11, [r2, #20]\n\tvldr s12, [r2, #24]\n\tvldr s13, [r2, #28]\n\tvmov.f32 s14, s15\n\tvmov.f32 s4, s15\n\tvmov.f32 s3, s15\n\tvmov.f32 s2, s15\n\tvmov.f32 s1, s15\n\tvmov.f32 s0, s15") \
  X(ldr_str_x8, BLK, "", "ldr.w r1, [r2, #4]\n\tstr.w r1, [r2, #36]\n\tldr.w r1, [r2, #8]\n\tstr.w r1, [r2, #40]\n\tldr.w r1, [r2, #12]\n\tstr.w r1, [r2, #44]\n\tldr.w r1, [r2, #16]\n\tstr.w r1, [r2, #48]\n\tldr.w r1, [r2, #20]\n\tstr.w r1, [r2, #52]\n\tldr.w r1, [r2, #24]\n\tstr.w r1, [r2, #56]\n\tldr.w r1, [r2, #28]\n\tstr.w r1, [r2, #60]\n\tldr.w r1, [r2, #32]\n\tstr.w r1, [r2, #64]") \
  /* (q) szósta runda: VSTR tuż przed skokiem do celu pod 4n+2 i 4n (koniec pętli arm_biquad_cascade_df1_f32); */ \
  /* jeden obieg pętli wewnętrznej arm_fir_f32 (16 współczynników: 2 obiegi na 8 próbek) ze skokiem i bez (BLKF: s16) */ \
  X(vstr_b42_vldr, BLK, "", ".p2align 2\n\tcmp.w r0, r2\n\tvstr s15, [r2, #32]\n\tbne 2f\n\t2:\n\tvldr s14, [r2]\n\tmov r12, r2") \
  X(vstr_b40_vldr, BLK, "", ".p2align 2\n\tcmp.w r0, r2\n\tvstr s15, [r2, #32]\n\tbne 2f\n\tnop\n\t2:\n\tvldr s14, [r2]\n\tmov.w r12, r2") \
  X(vstr_b42_ldrw, BLK, "", ".p2align 2\n\tcmp.w r0, r2\n\tvstr s15, [r2, #32]\n\tbne 2f\n\t2:\n\tldr.w r1, [r2]\n\tmov r12, r2") \
  X(vstr_b40_ldrw, BLK, "", ".p2align 2\n\tcmp.w r0, r2\n\tvstr s15, [r2, #32]\n\tbne 2f\n\tnop\n\t2:\n\tldr.w r1, [r2]\n\tmov.w r12, r2") \
  X(vstr_b42_adds, BLK, "", ".p2align 2\n\tcmp.w r0, r2\n\tvstr s15, [r2, #32]\n\tbne 2f\n\t2:\n\tadds r1, #1") \
  X(vstr_b40_adds, BLK, "", ".p2align 2\n\tcmp.w r0, r2\n\tvstr s15, [r2, #32]\n\tbne 2f\n\tnop\n\t2:\n\tadds r1, #1\n\tmov r12, r2") \
  X(vfma_vstr_b42_vldr, BLK, "", ".p2align 2\n\tcmp.w r0, r2\n\tvfma.f32 s15, s8, s9\n\tvstr s15, [r2, #32]\n\tbne 2f\n\t2:\n\tvldr s14, [r2]\n\tmov r12, r2") \
  X(vfma_vstr_b40_vldr, BLK, "", ".p2align 2\n\tcmp.w r0, r2\n\tvfma.f32 s15, s8, s9\n\tvstr s15, [r2, #32]\n\tbne 2f\n\tnop\n\t2:\n\tvldr s14, [r2]\n\tmov.w r12, r2") \
  X(vstr_bne_nt, BLK, "", ".p2align 2\n\tcmp.w r0, r0\n\tvstr s15, [r2, #32]\n\tbne 2f\n\t2:\n\tvldr s14, [r2]\n\tmov r12, r2") \
  X(fir_iter, BLKF, "add r3, r2, #128\n\tadd r12, r2, #64\n\tmov lr, r2\n\tvmov.f32 s11, #1.0\n\tvmov.f32 s12, #1.0\n\tvmov.f32 s13, #1.0\n\tvmov.f32 s14, #1.0\n\tvmov.f32 s15, #1.0\n\tvmov.f32 s16, #1.0", "vldr s16, [r3, #-32]\n\tvldr s5, [r12, #-32]\n\tvfma.f32 s0, s16, s6\n\tadds r0, #32\n\tadds r1, #32\n\tvfma.f32 s1, s16, s11\n\tvfma.f32 s2, s16, s10\n\tvfma.f32 s3, s16, s9\n\tvfma.f32 s4, s16, s8\n\tvfma.f32 s13, s16, s12\n\tvfma.f32 s14, s16, s7\n\tvfma.f32 s15, s16, s5\n\tvldr s6, [r12, #-28]\n\tvldr s16, [r3, #-28]\n\tvfma.f32 s0, s16, s11\n\tvfma.f32 s1, s16, s10\n\tvfma.f32 s2, s16, s9\n\tvfma.f32 s3, s16, s8\n\tvfma.f32 s4, s16, s12\n\tvfma.f32 s13, s16, s7\n\tvfma.f32 s14, s5, s16\n\tvfma.f32 s15, s16, s6\n\tvldr s11, [r12, #-24]\n\tvldr s16, [r3, #-24]\n\tvfma.f32 s0, s16, s10\n\tvfma.f32 s1, s16, s9\n\tvfma.f32 s2, s16, s8\n\tvfma.f32 s3, s16, s12\n\tvfma.f32 s4, s16, s7\n\tvfma.f32 s13, s5, s16\n\tvfma.f32 s14, s6, s16\n\tvfma.f32 s15, s16, s11\n\tvldr s10, [r12, #-20]\n\tvldr s16, [r3, #-20]\n\tvfma.f32 s0, s16, s9\n\tvfma.f32 s1, s16, s8\n\tvfma.f32 s2, s16, s12\n\tvfma.f32 s3, s16, s7\n\tvfma.f32 s4, s5, s16\n\tvfma.f32 s13, s6, s16\n\tvfma.f32 s14, s11, s16\n\tvfma.f32 s15, s16, s10\n\tvldr s9, [r12, #-16]\n\tvldr s16, [r3, #-16]\n\tvfma.f32 s0, s16, s8\n\tvfma.f32 s1, s16, s12\n\tvfma.f32 s2, s16, s7\n\tvfma.f32 s3, s5, s16\n\tvfma.f32 s4, s6, s16\n\tvfma.f32 s13, s11, s16\n\tvfma.f32 s14, s10, s16\n\tvfma.f32 s15, s16, s9\n\tvldr s8, [r12, #-12]\n\tvldr s16, [r3, #-12]\n\tvfma.f32 s0, s16, s12\n\tvfma.f32 s1, s16, s7\n\tvfma.f32 s2, s5, s16\n\tvfma.f32 s3, s6, s16\n\tvfma.f32 s4, s11, s16\n\tvfma.f32 s13, s10, s16\n\tvfma.f32 s14, s9, s16\n\tvfma.f32 s15, s16, s8\n\tvldr s12, [r12, #-8]\n\tvldr s16, [r3, #-8]\n\tvfma.f32 s0, s16, s7\n\tvfma.f32 s1, s5, s16\n\tvfma.f32 s2, s6, s16\n\tvfma.f32 s3, s11, s16\n\tvfma.f32 s4, s10, s16\n\tvfma.f32 s13, s9, s16\n\tvfma.f32 s14, s8, s16\n\tvfma.f32 s15, s16, s12\n\tvldr s7, [r12, #-4]\n\tvldr s16, [r3, #-4]\n\tcmp lr, r3\n\tvfma.f32 s0, s5, s16\n\tvfma.f32 s1, s6, s16\n\tvfma.f32 s2, s11, s16\n\tvfma.f32 s3, s10, s16\n\tvfma.f32 s4, s9, s16\n\tvfma.f32 s13, s8, s16\n\tvfma.f32 s14, s12, s16\n\tvfma.f32 s15, s16, s7\n\tbne.w 2f\n2:") \
  X(fir_iter_nob, BLKF, "add r3, r2, #128\n\tadd r12, r2, #64\n\tmov lr, r2\n\tvmov.f32 s11, #1.0\n\tvmov.f32 s12, #1.0\n\tvmov.f32 s13, #1.0\n\tvmov.f32 s14, #1.0\n\tvmov.f32 s15, #1.0\n\tvmov.f32 s16, #1.0", "vldr s16, [r3, #-32]\n\tvldr s5, [r12, #-32]\n\tvfma.f32 s0, s16, s6\n\tadds r0, #32\n\tadds r1, #32\n\tvfma.f32 s1, s16, s11\n\tvfma.f32 s2, s16, s10\n\tvfma.f32 s3, s16, s9\n\tvfma.f32 s4, s16, s8\n\tvfma.f32 s13, s16, s12\n\tvfma.f32 s14, s16, s7\n\tvfma.f32 s15, s16, s5\n\tvldr s6, [r12, #-28]\n\tvldr s16, [r3, #-28]\n\tvfma.f32 s0, s16, s11\n\tvfma.f32 s1, s16, s10\n\tvfma.f32 s2, s16, s9\n\tvfma.f32 s3, s16, s8\n\tvfma.f32 s4, s16, s12\n\tvfma.f32 s13, s16, s7\n\tvfma.f32 s14, s5, s16\n\tvfma.f32 s15, s16, s6\n\tvldr s11, [r12, #-24]\n\tvldr s16, [r3, #-24]\n\tvfma.f32 s0, s16, s10\n\tvfma.f32 s1, s16, s9\n\tvfma.f32 s2, s16, s8\n\tvfma.f32 s3, s16, s12\n\tvfma.f32 s4, s16, s7\n\tvfma.f32 s13, s5, s16\n\tvfma.f32 s14, s6, s16\n\tvfma.f32 s15, s16, s11\n\tvldr s10, [r12, #-20]\n\tvldr s16, [r3, #-20]\n\tvfma.f32 s0, s16, s9\n\tvfma.f32 s1, s16, s8\n\tvfma.f32 s2, s16, s12\n\tvfma.f32 s3, s16, s7\n\tvfma.f32 s4, s5, s16\n\tvfma.f32 s13, s6, s16\n\tvfma.f32 s14, s11, s16\n\tvfma.f32 s15, s16, s10\n\tvldr s9, [r12, #-16]\n\tvldr s16, [r3, #-16]\n\tvfma.f32 s0, s16, s8\n\tvfma.f32 s1, s16, s12\n\tvfma.f32 s2, s16, s7\n\tvfma.f32 s3, s5, s16\n\tvfma.f32 s4, s6, s16\n\tvfma.f32 s13, s11, s16\n\tvfma.f32 s14, s10, s16\n\tvfma.f32 s15, s16, s9\n\tvldr s8, [r12, #-12]\n\tvldr s16, [r3, #-12]\n\tvfma.f32 s0, s16, s12\n\tvfma.f32 s1, s16, s7\n\tvfma.f32 s2, s5, s16\n\tvfma.f32 s3, s6, s16\n\tvfma.f32 s4, s11, s16\n\tvfma.f32 s13, s10, s16\n\tvfma.f32 s14, s9, s16\n\tvfma.f32 s15, s16, s8\n\tvldr s12, [r12, #-8]\n\tvldr s16, [r3, #-8]\n\tvfma.f32 s0, s16, s7\n\tvfma.f32 s1, s5, s16\n\tvfma.f32 s2, s6, s16\n\tvfma.f32 s3, s11, s16\n\tvfma.f32 s4, s10, s16\n\tvfma.f32 s13, s9, s16\n\tvfma.f32 s14, s8, s16\n\tvfma.f32 s15, s16, s12\n\tvldr s7, [r12, #-4]\n\tvldr s16, [r3, #-4]\n\tcmp lr, r3\n\tvfma.f32 s0, s5, s16\n\tvfma.f32 s1, s6, s16\n\tvfma.f32 s2, s11, s16\n\tvfma.f32 s3, s10, s16\n\tvfma.f32 s4, s9, s16\n\tvfma.f32 s13, s8, s16\n\tvfma.f32 s14, s12, s16\n\tvfma.f32 s15, s16, s7") \
  /* (r) siódma runda: jeden obieg pętli zewnętrznej arm_fir_f32 przy 8 współczynnikach (wyrównania jak w bibliotece; */ \
  /* literał z flasha albo z SRAM); obieg biquada ze skokiem do celu zawsze pod 4n albo z 32-bitowymi pod 4n+2 */ \
  X(fir_outer8, BLKF, "add r3, r2, #128\n\tadd r12, r2, #64\n\tmovw lr, #:lower16:calib_xconst\n\tmovt lr, #:upper16:calib_xconst\n\tvmov.f32 s11, #1.0\n\tvmov.f32 s12, #1.0\n\tvmov.f32 s13, #1.0\n\tvmov.f32 s14, #1.0\n\tvmov.f32 s15, #1.0\n\tvmov.f32 s16, #1.0", "vmov.f32 s14, s15\n\tvmov.f32 s13, s15\n\tvmov.f32 s4, s15\n\tvmov.f32 s3, s15\n\tvmov.f32 s2, s15\n\tvmov.f32 s1, s15\n\tvmov.f32 s0, s15\n\tcmp r0, #0\n\tbeq.w 9f\n\tadd.w r1, r3, #32\n\tmov r1, r12\n\tmov r1, r0\n\tvldr s16, [r3, #-32]\n\tvldr s5, [r12, #-32]\n\tvfma.f32 s0, s16, s6\n\tadds r0, #32\n\tadds r1, #32\n\tvfma.f32 s1, s16, s11\n\tvfma.f32 s2, s16, s10\n\tvfma.f32 s3, s16, s9\n\tvfma.f32 s4, s16, s8\n\tvfma.f32 s13, s16, s12\n\tvfma.f32 s14, s16, s7\n\tvfma.f32 s15, s16, s5\n\tvldr s6, [r12, #-28]\n\tvldr s16, [r3, #-28]\n\tvfma.f32 s0, s16, s11\n\tvfma.f32 s1, s16, s10\n\tvfma.f32 s2, s16, s9\n\tvfma.f32 s3, s16, s8\n\tvfma.f32 s4, s16, s12\n\tvfma.f32 s13, s16, s7\n\tvfma.f32 s14, s5, s16\n\tvfma.f32 s15, s16, s6\n\tvldr s11, [r12, #-24]\n\tvldr s16, [r3, #-24]\n\tvfma.f32 s0, s16, s10\n\tvfma.f32 s1, s16, s9\n\tvfma.f32 s2, s16, s8\n\tvfma.f32 s3, s16, s12\n\tvfma.f32 s4, s16, s7\n\tvfma.f32 s13, s5, s16\n\tvfma.f32 s14, s6, s16\n\tvfma.f32 s15, s16, s11\n\tvldr s10, [r12, #-20]\n\tvldr s16, [r3, #-20]\n\tvfma.f32 s0, s16, s9\n\tvfma.f32 s1, s16, s8\n\tvfma.f32 s2, s16, s12\n\tvfma.f32 s3, s16, s7\n\tvfma.f32 s4, s5, s16\n\tvfma.f32 s13, s6, s16\n\tvfma.f32 s14, s11, s16\n\tvfma.f32 s15, s16, s10\n\tvldr s9, [r12, #-16]\n\tvldr s16, [r3, #-16]\n\tvfma.f32 s0, s16, s8\n\tvfma.f32 s1, s16, s12\n\tvfma.f32 s2, s16, s7\n\tvfma.f32 s3, s5, s16\n\tvfma.f32 s4, s6, s16\n\tvfma.f32 s13, s11, s16\n\tvfma.f32 s14, s10, s16\n\tvfma.f32 s15, s16, s9\n\tvldr s8, [r12, #-12]\n\tvldr s16, [r3, #-12]\n\tvfma.f32 s0, s16, s12\n\tvfma.f32 s1, s16, s7\n\tvfma.f32 s2, s5, s16\n\tvfma.f32 s3, s6, s16\n\tvfma.f32 s4, s11, s16\n\tvfma.f32 s13, s10, s16\n\tvfma.f32 s14, s9, s16\n\tvfma.f32 s15, s16, s8\n\tvldr s12, [r12, #-8]\n\tvldr s16, [r3, #-8]\n\tvfma.f32 s0, s16, s7\n\tvfma.f32 s1, s5, s16\n\tvfma.f32 s2, s6, s16\n\tvfma.f32 s3, s11, s16\n\tvfma.f32 s4, s10, s16\n\tvfma.f32 s13, s9, s16\n\tvfma.f32 s14, s8, s16\n\tvfma.f32 s15, s16, s12\n\tvldr s7, [r12, #-4]\n\tvldr s16, [r3, #-4]\n\tcmp r3, r3\n\tvfma.f32 s0, s5, s16\n\tvfma.f32 s1, s6, s16\n\tvfma.f32 s2, s11, s16\n\tvfma.f32 s3, s10, s16\n\tvfma.f32 s4, s9, s16\n\tvfma.f32 s13, s8, s16\n\tvfma.f32 s14, s12, s16\n\tvfma.f32 s15, s16, s7\n\tbne.w 4f\n4:\n\tadd.w r1, r3, r0\n\tmovs r1, #0\n\tcbz r1, 3f\n9:\n\tnop\n\tnop\n3:\n\tsubs r0, #1\n\tvstr s0, [r2, #192]\n\tvstr s1, [r2, #196]\n\tvstr s2, [r2, #200]\n\tvstr s3, [r2, #204]\n\tvstr s4, [r2, #208]\n\tvstr s13, [r2, #212]\n\tvstr s14, [r2, #216]\n\tvstr s15, [r2, #220]\n\tadd.w r1, r1, #32\n\tadd.w r0, r0, #32\n\tadd.w r1, r1, #32\n\tmov r1, r12\n\tbne.w 2f\n\tnop\n2:\n\tldr.w r1, [r2, #4]\n\tstr r1, [r3, #-32]\n\tldr.w r1, [r2, #8]\n\tstr r1, [r3, #-28]\n\tldr.w r1, [r2, #12]\n\tstr r1, [r3, #-24]\n\tldr.w r1, [r2, #16]\n\tstr r1, [r3, #-20]\n\tldr.w r1, [r2, #20]\n\tstr r1, [r3, #-16]\n\tldr.w r1, [r2, #24]\n\tstr r1, [r3, #-12]\n\tldr.w r1, [r2, #28]\n\tstr r1, [r3, #-8]\n\tvldr s15, [lr]\n\tldr.w r1, [r2, #32]\n\tstr r1, [r3, #-4]\n\tvldr s6, [r3, #-28]\n\tvldr s11, [r3, #-24]\n\tvldr s10, [r3, #-20]\n\tvldr s9, [r3, #-16]\n\tvldr s8, [r3, #-12]\n\tvldr s12, [r3, #-8]\n\tvldr s7, [r3, #-4]\n\tmov r1, r3") \
  X(fir_outer8_sram, BLKF, "add r3, r2, #128\n\tadd r12, r2, #64\n\tmovw lr, #:lower16:calib_xconst\n\tmovt lr, #:upper16:calib_xconst\n\tvmov.f32 s11, #1.0\n\tvmov.f32 s12, #1.0\n\tvmov.f32 s13, #1.0\n\tvmov.f32 s14, #1.0\n\tvmov.f32 s15, #1.0\n\tvmov.f32 s16, #1.0", "vmov.f32 s14, s15\n\tvmov.f32 s13, s15\n\tvmov.f32 s4, s15\n\tvmov.f32 s3, s15\n\tvmov.f32 s2, s15\n\tvmov.f32 s1, s15\n\tvmov.f32 s0, s15\n\tcmp r0, #0\n\tbeq.w 9f\n\tadd.w r1, r3, #32\n\tmov r1, r12\n\tmov r1, r0\n\tvldr s16, [r3, #-32]\n\tvldr s5, [r12, #-32]\n\tvfma.f32 s0, s16, s6\n\tadds r0, #32\n\tadds r1, #32\n\tvfma.f32 s1, s16, s11\n\tvfma.f32 s2, s16, s10\n\tvfma.f32 s3, s16, s9\n\tvfma.f32 s4, s16, s8\n\tvfma.f32 s13, s16, s12\n\tvfma.f32 s14, s16, s7\n\tvfma.f32 s15, s16, s5\n\tvldr s6, [r12, #-28]\n\tvldr s16, [r3, #-28]\n\tvfma.f32 s0, s16, s11\n\tvfma.f32 s1, s16, s10\n\tvfma.f32 s2, s16, s9\n\tvfma.f32 s3, s16, s8\n\tvfma.f32 s4, s16, s12\n\tvfma.f32 s13, s16, s7\n\tvfma.f32 s14, s5, s16\n\tvfma.f32 s15, s16, s6\n\tvldr s11, [r12, #-24]\n\tvldr s16, [r3, #-24]\n\tvfma.f32 s0, s16, s10\n\tvfma.f32 s1, s16, s9\n\tvfma.f32 s2, s16, s8\n\tvfma.f32 s3, s16, s12\n\tvfma.f32 s4, s16, s7\n\tvfma.f32 s13, s5, s16\n\tvfma.f32 s14, s6, s16\n\tvfma.f32 s15, s16, s11\n\tvldr s10, [r12, #-20]\n\tvldr s16, [r3, #-20]\n\tvfma.f32 s0, s16, s9\n\tvfma.f32 s1, s16, s8\n\tvfma.f32 s2, s16, s12\n\tvfma.f32 s3, s16, s7\n\tvfma.f32 s4, s5, s16\n\tvfma.f32 s13, s6, s16\n\tvfma.f32 s14, s11, s16\n\tvfma.f32 s15, s16, s10\n\tvldr s9, [r12, #-16]\n\tvldr s16, [r3, #-16]\n\tvfma.f32 s0, s16, s8\n\tvfma.f32 s1, s16, s12\n\tvfma.f32 s2, s16, s7\n\tvfma.f32 s3, s5, s16\n\tvfma.f32 s4, s6, s16\n\tvfma.f32 s13, s11, s16\n\tvfma.f32 s14, s10, s16\n\tvfma.f32 s15, s16, s9\n\tvldr s8, [r12, #-12]\n\tvldr s16, [r3, #-12]\n\tvfma.f32 s0, s16, s12\n\tvfma.f32 s1, s16, s7\n\tvfma.f32 s2, s5, s16\n\tvfma.f32 s3, s6, s16\n\tvfma.f32 s4, s11, s16\n\tvfma.f32 s13, s10, s16\n\tvfma.f32 s14, s9, s16\n\tvfma.f32 s15, s16, s8\n\tvldr s12, [r12, #-8]\n\tvldr s16, [r3, #-8]\n\tvfma.f32 s0, s16, s7\n\tvfma.f32 s1, s5, s16\n\tvfma.f32 s2, s6, s16\n\tvfma.f32 s3, s11, s16\n\tvfma.f32 s4, s10, s16\n\tvfma.f32 s13, s9, s16\n\tvfma.f32 s14, s8, s16\n\tvfma.f32 s15, s16, s12\n\tvldr s7, [r12, #-4]\n\tvldr s16, [r3, #-4]\n\tcmp r3, r3\n\tvfma.f32 s0, s5, s16\n\tvfma.f32 s1, s6, s16\n\tvfma.f32 s2, s11, s16\n\tvfma.f32 s3, s10, s16\n\tvfma.f32 s4, s9, s16\n\tvfma.f32 s13, s8, s16\n\tvfma.f32 s14, s12, s16\n\tvfma.f32 s15, s16, s7\n\tbne.w 4f\n4:\n\tadd.w r1, r3, r0\n\tmovs r1, #0\n\tcbz r1, 3f\n9:\n\tnop\n\tnop\n3:\n\tsubs r0, #1\n\tvstr s0, [r2, #192]\n\tvstr s1, [r2, #196]\n\tvstr s2, [r2, #200]\n\tvstr s3, [r2, #204]\n\tvstr s4, [r2, #208]\n\tvstr s13, [r2, #212]\n\tvstr s14, [r2, #216]\n\tvstr s15, [r2, #220]\n\tadd.w r1, r1, #32\n\tadd.w r0, r0, #32\n\tadd.w r1, r1, #32\n\tmov r1, r12\n\tbne.w 2f\n\tnop\n2:\n\tldr.w r1, [r2, #4]\n\tstr r1, [r3, #-32]\n\tldr.w r1, [r2, #8]\n\tstr r1, [r3, #-28]\n\tldr.w r1, [r2, #12]\n\tstr r1, [r3, #-24]\n\tldr.w r1, [r2, #16]\n\tstr r1, [r3, #-20]\n\tldr.w r1, [r2, #20]\n\tstr r1, [r3, #-16]\n\tldr.w r1, [r2, #24]\n\tstr r1, [r3, #-12]\n\tldr.w r1, [r2, #28]\n\tstr r1, [r3, #-8]\n\tvldr s15, [r2, #240]\n\tldr.w r1, [r2, #32]\n\tstr r1, [r3, #-4]\n\tvldr s6, [r3, #-28]\n\tvldr s11, [r3, #-24]\n\tvldr s10, [r3, #-20]\n\tvldr s9, [r3, #-16]\n\tvldr s8, [r3, #-12]\n\tvldr s12, [r3, #-8]\n\tvldr s7, [r3, #-4]\n\tmov r1, r3") \
  X(bq_iter_b40, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5\n\tmovw r12, #1000", "vldr s3, [r2]\n\tvmul.f32 s12, s8, s11\n\tvmul.f32 s13, s8, s3\n\tvfma.f32 s12, s9, s3\n\tsubs.w r12, r12, #1\n\tadd.w r0, r0, #16\n\tadd.w r3, r3, #16\n\tvfma.f32 s12, s7, s10\n\tvfma.f32 s12, s6, s15\n\tvfma.f32 s12, s5, s14\n\tvstr s12, [r2, #32]\n\tvldr s4, [r2, #4]\n\tvfma.f32 s13, s9, s4\n\tvmul.f32 s14, s8, s4\n\tvfma.f32 s13, s7, s11\n\tvfma.f32 s13, s6, s12\n\tvfma.f32 s13, s5, s15\n\tvstr s13, [r2, #36]\n\tvldr s10, [r2, #8]\n\tvfma.f32 s14, s9, s10\n\tvmul.f32 s15, s8, s10\n\tvfma.f32 s14, s7, s3\n\tvfma.f32 s14, s6, s13\n\tvfma.f32 s14, s5, s12\n\tvstr s14, [r2, #40]\n\tvldr s11, [r2, #12]\n\tvfma.f32 s15, s9, s11\n\tvfma.f32 s15, s7, s4\n\tvfma.f32 s15, s6, s14\n\tvfma.f32 s15, s5, s13\n\tvstr s15, [r2, #44]\n\tbne 2f\n\tnop\n2:") \
  X(bq_iter_b42s, BLK, "vmov.f32 s12, #1.0\n\tvmov.f32 s13, #0.5\n\tvmov.f32 s14, #2.0\n\tvmov.f32 s15, #1.5\n\tmovw r0, #1000", "subs r0, #1\n\tvldr s3, [r2]\n\tvmul.f32 s12, s8, s11\n\tvmul.f32 s13, s8, s3\n\tvfma.f32 s12, s9, s3\n\tadd.w r0, r0, #16\n\tadd.w r3, r3, #16\n\tvfma.f32 s12, s7, s10\n\tvfma.f32 s12, s6, s15\n\tvfma.f32 s12, s5, s14\n\tvstr s12, [r2, #32]\n\tvldr s4, [r2, #4]\n\tvfma.f32 s13, s9, s4\n\tvmul.f32 s14, s8, s4\n\tvfma.f32 s13, s7, s11\n\tvfma.f32 s13, s6, s12\n\tvfma.f32 s13, s5, s15\n\tvstr s13, [r2, #36]\n\tvldr s10, [r2, #8]\n\tvfma.f32 s14, s9, s10\n\tvmul.f32 s15, s8, s10\n\tvfma.f32 s14, s7, s3\n\tvfma.f32 s14, s6, s13\n\tvfma.f32 s14, s5, s12\n\tvstr s14, [r2, #40]\n\tvldr s11, [r2, #12]\n\tvfma.f32 s15, s9, s11\n\tvfma.f32 s15, s7, s4\n\tvfma.f32 s15, s6, s14\n\tvfma.f32 s15, s5, s13\n\tvstr s15, [r2, #44]\n\tbne 2f\n2:") \
  /* (s) ósma runda: te same 32-bitowe sekwencje pod adresem 4n (a_*) i 4n+2 (u_*): NOP przed albo za nimi */ \
  X(a_ldr_str, BLK, "", "ldr.w r1, [r2, #4]\n\tstr.w r1, [r2, #36]\n\tldr.w r1, [r2, #8]\n\tstr.w r1, [r2, #40]\n\tldr.w r1, [r2, #12]\n\tstr.w r1, [r2, #44]\n\tldr.w r1, [r2, #16]\n\tstr.w r1, [r2, #48]\n\tnop\n\tnop") \
  X(u_ldr_str, BLK, "", "nop\n\tldr.w r1, [r2, #4]\n\tstr.w r1, [r2, #36]\n\tldr.w r1, [r2, #8]\n\tstr.w r1, [r2, #40]\n\tldr.w r1, [r2, #12]\n\tstr.w r1, [r2, #44]\n\tldr.w r1, [r2, #16]\n\tstr.w r1, [r2, #48]\n\tnop") \
  X(a_str_ldr, BLK, "", "str.w r1, [r2, #36]\n\tldr.w r1, [r2, #4]\n\tstr.w r1, [r2, #40]\n\tldr.w r1, [r2, #8]\n\tstr.w r1, [r2, #44]\n\tldr.w r1, [r2, #12]\n\tstr.w r1, [r2, #48]\n\tldr.w r1, [r2, #16]\n\tnop\n\tnop") \
  X(u_str_ldr, BLK, "", "nop\n\tstr.w r1, [r2, #36]\n\tldr.w r1, [r2, #4]\n\tstr.w r1, [r2, #40]\n\tldr.w r1, [r2, #8]\n\tstr.w r1, [r2, #44]\n\tldr.w r1, [r2, #12]\n\tstr.w r1, [r2, #48]\n\tldr.w r1, [r2, #16]\n\tnop") \
  X(a_ldr4, BLK, "", "ldr.w r0, [r2, #4]\n\tldr.w r1, [r2, #8]\n\tldr.w r3, [r2, #12]\n\tldr.w r0, [r2, #16]\n\tnop\n\tnop") \
  X(u_ldr4, BLK, "", "nop\n\tldr.w r0, [r2, #4]\n\tldr.w r1, [r2, #8]\n\tldr.w r3, [r2, #12]\n\tldr.w r0, [r2, #16]\n\tnop") \
  X(a_str4, BLK, "", "str.w r1, [r2, #36]\n\tstr.w r1, [r2, #40]\n\tstr.w r1, [r2, #44]\n\tstr.w r1, [r2, #48]\n\tnop\n\tnop") \
  X(u_str4, BLK, "", "nop\n\tstr.w r1, [r2, #36]\n\tstr.w r1, [r2, #40]\n\tstr.w r1, [r2, #44]\n\tstr.w r1, [r2, #48]\n\tnop") \
  X(a_vldr4, BLK, "", "vldr s0, [r2, #4]\n\tvldr s1, [r2, #8]\n\tvldr s2, [r2, #12]\n\tvldr s3, [r2, #16]\n\tnop\n\tnop") \
  X(u_vldr4, BLK, "", "nop\n\tvldr s0, [r2, #4]\n\tvldr s1, [r2, #8]\n\tvldr s2, [r2, #12]\n\tvldr s3, [r2, #16]\n\tnop") \
  X(a_vstr4, BLK, "", "vstr s0, [r2, #36]\n\tvstr s1, [r2, #40]\n\tvstr s2, [r2, #44]\n\tvstr s3, [r2, #48]\n\tnop\n\tnop") \
  X(u_vstr4, BLK, "", "nop\n\tvstr s0, [r2, #36]\n\tvstr s1, [r2, #40]\n\tvstr s2, [r2, #44]\n\tvstr s3, [r2, #48]\n\tnop") \
  X(a_vstr_vldr, BLK, "", "vstr s0, [r2, #36]\n\tvldr s1, [r2, #4]\n\tvstr s2, [r2, #40]\n\tvldr s3, [r2, #8]\n\tnop\n\tnop") \
  X(u_vstr_vldr, BLK, "", "nop\n\tvstr s0, [r2, #36]\n\tvldr s1, [r2, #4]\n\tvstr s2, [r2, #40]\n\tvldr s3, [r2, #8]\n\tnop") \
  X(a_vfma4, BLK, "", "vfma.f32 s0, s8, s9\n\tvfma.f32 s1, s8, s9\n\tvfma.f32 s2, s8, s9\n\tvfma.f32 s3, s8, s9\n\tnop\n\tnop") \
  X(u_vfma4, BLK, "", "nop\n\tvfma.f32 s0, s8, s9\n\tvfma.f32 s1, s8, s9\n\tvfma.f32 s2, s8, s9\n\tvfma.f32 s3, s8, s9\n\tnop") \
  X(a_add4, BLK, "", "add.w r0, r0, #1\n\tadd.w r1, r1, #1\n\tadd.w r3, r3, #1\n\tadd.w r0, r0, #1\n\tnop\n\tnop") \
  X(u_add4, BLK, "", "nop\n\tadd.w r0, r0, #1\n\tadd.w r1, r1, #1\n\tadd.w r3, r3, #1\n\tadd.w r0, r0, #1\n\tnop") \
  /* (t) dziewiąta runda (noc 10/11.12): przykłady z TRM M4 100166 3.3.3 („normally 3 cycles total” itd.) w tej samej */ \
  /* postaci (16-bitowe kodowania, te same zależności; R1..R5 przemianowane, bo r2 = bufor). Kopie idą jedna za */ \
  /* drugą, więc odczyt na początku kopii nakłada się na odczyt z końca poprzedniej; _st i _mov kończą kopię */ \
  /* instrukcją, po której nic się nie nakłada (STR) albo która nie jest odczytem (MOV), czyli mierzą przykład osobno */ \
  X(trm_ld2, BLK, "mov r3, r2", "ldr r0, [r3]\n\tldr r1, [r2]") \
  X(trm_ld2_st, BLK, "mov r3, r2", "ldr r0, [r3]\n\tldr r1, [r2]\n\tstr r0, [r2, #40]") \
  X(trm_ld2_mov, BLK, "mov r3, r2", "ldr r0, [r3]\n\tldr r1, [r2]\n\tmov r12, r3") \
  X(trm_ldrr_str, BLK, "movs r1, #8\n\tadd r3, r2, #64", "ldr r0, [r2, r1]\n\tstr r0, [r3, #20]") \
  X(trm_ldrr_str_ind, BLK, "movs r1, #8\n\tadd r3, r2, #64", "ldr r0, [r2, r1]\n\tstr r1, [r3, #20]") \
  X(trm_ldrr_strr, BLK, "movs r1, #8\n\tadd r3, r2, #224", "ldr r0, [r2, r1]\n\tstr r2, [r3, r1]") \
  X(trm_ld3, BLK, "movs r1, #8", "ldr r0, [r2, r1]\n\tldr r3, [r2]\n\tldr r0, [r2, #4]") \
  X(trm_ld3_st, BLK, "movs r1, #8", "ldr r0, [r2, r1]\n\tldr r3, [r2]\n\tldr r0, [r2, #4]\n\tstr r0, [r2, #40]") \
  X(trm_ld3_mov, BLK, "movs r1, #8", "ldr r0, [r2, r1]\n\tldr r3, [r2]\n\tldr r0, [r2, #4]\n\tmov r12, r3") \
  /* (u) dziesiąta runda (noc 10/11.12): pętle wewnętrzne kerneli C skompilowanych clangiem (fir_f32_c, matmul_f32_c, */ \
  /* biquad_f32_c; VMUL i VADD zamiast VFMA, rejestry przemianowane, te same rozmiary i wyrównanie, BNE zastąpione NOP */ \
  /* albo pominięte; BLKF: adres bufora przez MOVW/MOVT, bo pula literałów jest za daleko) i pary VMUL/VADD z VLDR, */ \
  /* VSTR albo ALU pomiędzy (p_*, 10 przypadków: wszystkie = model, usunięte po przebiegu 23:41, miejsce w RAM); */ \
  /* trm_ldrr_str_mov: przykład 2 z TRM osobno */ \
  X(trm_ldrr_str_mov, BLK, "movs r1, #8\n\tadd r3, r2, #64", "ldr r0, [r2, r1]\n\tstr r0, [r3, #20]\n\tmov r12, r3") \
  X(cl_fir4, BLKF, "", "vldr s4, [r2]\n\tvldr s6, [r2, #16]\n\teor.w r0, r1, r3\n\tadd.w r0, r2, r0, lsl #2\n\tvldr s8, [r2, #20]\n\tvmul.f32 s4, s6, s4\n\tvldr s6, [r0]\n\teor.w r0, r1, r3\n\tadd.w r0, r2, r0, lsl #2\n\tvldr s10, [r2, #24]\n\tvadd.f32 s2, s4, s2\n\tvmul.f32 s4, s8, s6\n\tvldr s6, [r0]\n\teor.w r0, r1, r3\n\tadd.w r0, r2, r0, lsl #2\n\tvldr s12, [r2, #28]\n\tvadd.f32 s2, s4, s2\n\tvmul.f32 s4, s10, s6\n\tvldr s6, [r0]\n\tvadd.f32 s2, s4, s2\n\tvmul.f32 s4, s12, s6\n\tadds r0, #4\n\tadds r0, #16\n\tvadd.f32 s2, s4, s2\n\tsubs r0, #16\n\tcmp r3, r1") \
  X(cl_mm4, BLKF, "movs r0, #144\n\tmovs r1, #96\n\tmov.w r12, #48", "vldr s4, [r2]\n\tvldr s6, [r2, #16]\n\tadd.w r3, r2, r12\n\tvldr s8, [r2, #20]\n\tvmul.f32 s4, s6, s4\n\tvldr s6, [r3]\n\tadds r3, r2, r1\n\tvldr s10, [r2, #24]\n\tvadd.f32 s2, s4, s2\n\tvmul.f32 s4, s8, s6\n\tvldr s6, [r3]\n\tadds r3, r2, r0\n\tvldr s12, [r2, #28]\n\tvadd.f32 s2, s4, s2\n\tvmul.f32 s4, s10, s6\n\tvldr s6, [r3]\n\tvadd.f32 s2, s4, s2\n\tvmul.f32 s4, s12, s6\n\tsubs r3, #4\n\tadds r3, #16\n\tvadd.f32 s2, s4, s2\n\tadd r3, lr\n\tcmp r3, r0") \
  X(cl_bq4, BLKF, "add r3, r2, #128", "vldr s14, [r2, #16]\n\tsubs r0, #4\n\tvmul.f32 s1, s6, s14\n\tvadd.f32 s12, s1, s12\n\tvmul.f32 s1, s8, s12\n\tvmul.f32 s3, s2, s14\n\tvadd.f32 s1, s3, s1\n\tvstr s12, [r3, #16]\n\tvadd.f32 s10, s10, s1\n\tvldr s1, [r2, #20]\n\tvmul.f32 s12, s4, s12\n\tvmul.f32 s14, s0, s14\n\tvadd.f32 s12, s14, s12\n\tvmul.f32 s14, s6, s1\n\tvadd.f32 s10, s14, s10\n\tvmul.f32 s14, s8, s10\n\tvmul.f32 s3, s2, s1\n\tvadd.f32 s14, s3, s14\n\tvstr s10, [r3, #20]\n\tvadd.f32 s12, s12, s14\n\tvmul.f32 s14, s0, s1\n\tvldr s1, [r2, #24]\n\tvmul.f32 s10, s4, s10\n\tvadd.f32 s10, s14, s10\n\tvmul.f32 s14, s6, s1\n\tvadd.f32 s12, s14, s12\n\tvmul.f32 s14, s8, s12\n\tvmul.f32 s3, s2, s1\n\tvadd.f32 s14, s3, s14\n\tvstr s12, [r3, #24]\n\tvadd.f32 s10, s10, s14\n\tvmul.f32 s14, s0, s1\n\tvldr s1, [r2, #28]\n\tvmul.f32 s12, s4, s12\n\tvadd.f32 s12, s14, s12\n\tvmul.f32 s14, s6, s1\n\tvadd.f32 s14, s14, s10\n\tvmul.f32 s10, s8, s14\n\tvmul.f32 s3, s2, s1\n\tvadd.f32 s10, s3, s10\n\tvadd.f32 s12, s12, s10\n\tvmul.f32 s10, s0, s1\n\tvmul.f32 s1, s4, s14\n\tvadd.f32 s10, s10, s1\n\tvstr s14, [r3, #28]\n\tadds r1, #16\n\tadd.w r12, r12, #16\n\tcmp r0, r1\n\tnop") \
  /* lp_*: te same pętle z prawdziwym skokiem wstecz (rodzaj LOOP, licznik r0; stałe ustawione przed etykietą) */ \
  X(lp_fir4, LOOP, "", ".p2align 2\n\t1:\n\tvldr s4, [r2]\n\tvldr s6, [r2, #16]\n\teor.w r12, r1, r3\n\tadd.w r12, r2, r12, lsl #2\n\tvldr s8, [r2, #20]\n\tvmul.f32 s4, s6, s4\n\tvldr s6, [r12]\n\teor.w r12, r1, r3\n\tadd.w r12, r2, r12, lsl #2\n\tvldr s10, [r2, #24]\n\tvadd.f32 s2, s4, s2\n\tvmul.f32 s4, s8, s6\n\tvldr s6, [r12]\n\teor.w r12, r1, r3\n\tadd.w r12, r2, r12, lsl #2\n\tvldr s12, [r2, #28]\n\tvadd.f32 s2, s4, s2\n\tvmul.f32 s4, s10, s6\n\tvldr s6, [r12]\n\tvadd.f32 s2, s4, s2\n\tvmul.f32 s4, s12, s6\n\tadds r1, #0\n\tadds r3, #0\n\tvadd.f32 s2, s4, s2\n\tcmp r3, r1\n\tsubs r0, #1\n\tbne 1b") \
  X(lp_mm4, LOOP, "", "movs r1, #96\n\tmov.w r12, #48\n\t.p2align 2\n\t1:\n\tvldr s4, [r2]\n\tvldr s6, [r2, #16]\n\tadd.w r3, r2, r12\n\tvldr s8, [r2, #20]\n\tvmul.f32 s4, s6, s4\n\tvldr s6, [r3]\n\tadds r3, r2, r1\n\tvldr s10, [r2, #24]\n\tvadd.f32 s2, s4, s2\n\tvmul.f32 s4, s8, s6\n\tvldr s6, [r3]\n\tadds r3, r2, r1\n\tvldr s12, [r2, #28]\n\tvadd.f32 s2, s4, s2\n\tvmul.f32 s4, s10, s6\n\tvldr s6, [r3]\n\tvadd.f32 s2, s4, s2\n\tvmul.f32 s4, s12, s6\n\tsubs r3, #4\n\tadds r3, #16\n\tvadd.f32 s2, s4, s2\n\tadd r3, lr\n\tsubs r0, #1\n\tbne 1b") \
  X(lp_bq4, LOOP, "", "add r3, r2, #128\n\t.p2align 2\n\t1:\n\tvldr s14, [r2, #16]\n\tsubs r1, #4\n\tvmul.f32 s1, s6, s14\n\tvadd.f32 s12, s1, s12\n\tvmul.f32 s1, s8, s12\n\tvmul.f32 s3, s2, s14\n\tvadd.f32 s1, s3, s1\n\tvstr s12, [r3, #16]\n\tvadd.f32 s10, s10, s1\n\tvldr s1, [r2, #20]\n\tvmul.f32 s12, s4, s12\n\tvmul.f32 s14, s0, s14\n\tvadd.f32 s12, s14, s12\n\tvmul.f32 s14, s6, s1\n\tvadd.f32 s10, s14, s10\n\tvmul.f32 s14, s8, s10\n\tvmul.f32 s3, s2, s1\n\tvadd.f32 s14, s3, s14\n\tvstr s10, [r3, #20]\n\tvadd.f32 s12, s12, s14\n\tvmul.f32 s14, s0, s1\n\tvldr s1, [r2, #24]\n\tvmul.f32 s10, s4, s10\n\tvadd.f32 s10, s14, s10\n\tvmul.f32 s14, s6, s1\n\tvadd.f32 s12, s14, s12\n\tvmul.f32 s14, s8, s12\n\tvmul.f32 s3, s2, s1\n\tvadd.f32 s14, s3, s14\n\tvstr s12, [r3, #24]\n\tvadd.f32 s10, s10, s14\n\tvmul.f32 s14, s0, s1\n\tvldr s1, [r2, #28]\n\tvmul.f32 s12, s4, s12\n\tvadd.f32 s12, s14, s12\n\tvmul.f32 s14, s6, s1\n\tvadd.f32 s14, s14, s10\n\tvmul.f32 s10, s8, s14\n\tvmul.f32 s3, s2, s1\n\tvadd.f32 s10, s3, s10\n\tvadd.f32 s12, s12, s10\n\tvmul.f32 s10, s0, s1\n\tvmul.f32 s1, s4, s14\n\tvadd.f32 s10, s10, s1\n\tvstr s14, [r3, #28]\n\tadds r1, #16\n\tadd.w r12, r12, #16\n\tsubs r0, #1\n\tbne 1b") \
  /* (v) jedenasta runda (noc 10/11.12): pojedyncze 32-bitowe odczyty i zapisy pod 4n i 4n+2 (n = NOP) z jednym lub */ \
  /* dwoma NOP-ami, 16-bitowy LDR dla porównania, LDR.W z ADDS albo ADD.W zamiast NOP (10 z 14 usunięte po */ \
  /* przebiegu 23:52 dla miejsca w RAM; wynik: NOP zaraz po odczycie z SRAM1 nie kosztuje cyklu) */ \
  X(al_n_ldrw_n, BLK, "", "nop\n\tldr.w r0, [r2, #4]\n\tnop") \
  X(al_ldrw_add_n, BLK, "", "ldr.w r0, [r2, #4]\n\tadds r1, #1\n\tnop") \
  X(al_ldr_n, BLK, "", "ldr r0, [r2, #4]\n\tnop") \
  X(al_n_strw_n, BLK, "", "nop\n\tstr.w r1, [r2, #36]\n\tnop") \
  /* (w) dwunasta runda (noc 10/11.12): długość ciągu 32-bitowych odczytów, zapisów, ADD.W i VMUL pod 4n (a_*) i 4n+2 */ \
  /* (u_*): 3 i 8 zamiast 4; LDR.W przeplatane z ADD.W; ciąg odczytów zakończony ADDS zamiast NOP */ \
  X(a_ldr3, BLK, "", "ldr.w r0, [r2, #4]\n\tldr.w r1, [r2, #8]\n\tldr.w r3, [r2, #12]\n\tnop\n\tnop") \
  X(u_ldr3, BLK, "", "nop\n\tldr.w r0, [r2, #4]\n\tldr.w r1, [r2, #8]\n\tldr.w r3, [r2, #12]\n\tnop") \
  X(a_ldr8, BLK, "", "ldr.w r0, [r2, #4]\n\tldr.w r1, [r2, #8]\n\tldr.w r3, [r2, #12]\n\tldr.w r0, [r2, #16]\n\tldr.w r1, [r2, #20]\n\tldr.w r3, [r2, #24]\n\tldr.w r0, [r2, #28]\n\tldr.w r1, [r2, #32]\n\tnop\n\tnop") \
  X(u_ldr8, BLK, "", "nop\n\tldr.w r0, [r2, #4]\n\tldr.w r1, [r2, #8]\n\tldr.w r3, [r2, #12]\n\tldr.w r0, [r2, #16]\n\tldr.w r1, [r2, #20]\n\tldr.w r3, [r2, #24]\n\tldr.w r0, [r2, #28]\n\tldr.w r1, [r2, #32]\n\tnop") \
  X(a_str3, BLK, "", "str.w r1, [r2, #36]\n\tstr.w r1, [r2, #40]\n\tstr.w r1, [r2, #44]\n\tnop\n\tnop") \
  X(u_str3, BLK, "", "nop\n\tstr.w r1, [r2, #36]\n\tstr.w r1, [r2, #40]\n\tstr.w r1, [r2, #44]\n\tnop") \
  X(a_str8, BLK, "", "str.w r1, [r2, #36]\n\tstr.w r1, [r2, #40]\n\tstr.w r1, [r2, #44]\n\tstr.w r1, [r2, #48]\n\tstr.w r1, [r2, #52]\n\tstr.w r1, [r2, #56]\n\tstr.w r1, [r2, #60]\n\tstr.w r1, [r2, #64]\n\tnop\n\tnop") \
  X(u_str8, BLK, "", "nop\n\tstr.w r1, [r2, #36]\n\tstr.w r1, [r2, #40]\n\tstr.w r1, [r2, #44]\n\tstr.w r1, [r2, #48]\n\tstr.w r1, [r2, #52]\n\tstr.w r1, [r2, #56]\n\tstr.w r1, [r2, #60]\n\tstr.w r1, [r2, #64]\n\tnop") \
  X(u_ldr4_add, BLK, "", "nop\n\tldr.w r0, [r2, #4]\n\tldr.w r1, [r2, #8]\n\tldr.w r3, [r2, #12]\n\tldr.w r0, [r2, #16]\n\tadds r1, #1") \
  X(a_add8, BLK, "", "add.w r0, r0, #1\n\tadd.w r1, r1, #1\n\tadd.w r3, r3, #1\n\tadd.w r0, r0, #1\n\tadd.w r1, r1, #1\n\tadd.w r3, r3, #1\n\tadd.w r0, r0, #1\n\tadd.w r1, r1, #1\n\tnop\n\tnop") \
  X(u_add8, BLK, "", "nop\n\tadd.w r0, r0, #1\n\tadd.w r1, r1, #1\n\tadd.w r3, r3, #1\n\tadd.w r0, r0, #1\n\tadd.w r1, r1, #1\n\tadd.w r3, r3, #1\n\tadd.w r0, r0, #1\n\tadd.w r1, r1, #1\n\tnop") \
  X(a_vmul4, BLK, "", "vmul.f32 s0, s8, s9\n\tvmul.f32 s1, s8, s9\n\tvmul.f32 s2, s8, s9\n\tvmul.f32 s3, s8, s9\n\tnop\n\tnop") \
  X(u_vmul4, BLK, "", "nop\n\tvmul.f32 s0, s8, s9\n\tvmul.f32 s1, s8, s9\n\tvmul.f32 s2, s8, s9\n\tvmul.f32 s3, s8, s9\n\tnop") \
  X(a_ldr_add, BLK, "", "ldr.w r0, [r2, #4]\n\tadd.w r1, r1, #1\n\tldr.w r3, [r2, #8]\n\tadd.w r1, r1, #1\n\tnop\n\tnop") \
  X(u_ldr_add, BLK, "", "nop\n\tldr.w r0, [r2, #4]\n\tadd.w r1, r1, #1\n\tldr.w r3, [r2, #8]\n\tadd.w r1, r1, #1\n\tnop") \
  /* (x) trzynasta runda: ciągi 5 i 6 odczytów i zapisów, 6 i 8 VMUL pod 4n+2 (8 VMUL także pod 4n) */ \
  X(u_ldr5, BLK, "", "nop\n\tldr.w r0, [r2, #4]\n\tldr.w r1, [r2, #8]\n\tldr.w r3, [r2, #12]\n\tldr.w r0, [r2, #16]\n\tldr.w r1, [r2, #20]\n\tnop") \
  X(u_ldr6, BLK, "", "nop\n\tldr.w r0, [r2, #4]\n\tldr.w r1, [r2, #8]\n\tldr.w r3, [r2, #12]\n\tldr.w r0, [r2, #16]\n\tldr.w r1, [r2, #20]\n\tldr.w r3, [r2, #24]\n\tnop") \
  X(u_str5, BLK, "", "nop\n\tstr.w r1, [r2, #36]\n\tstr.w r1, [r2, #40]\n\tstr.w r1, [r2, #44]\n\tstr.w r1, [r2, #48]\n\tstr.w r1, [r2, #52]\n\tnop") \
  X(u_str6, BLK, "", "nop\n\tstr.w r1, [r2, #36]\n\tstr.w r1, [r2, #40]\n\tstr.w r1, [r2, #44]\n\tstr.w r1, [r2, #48]\n\tstr.w r1, [r2, #52]\n\tstr.w r1, [r2, #56]\n\tnop") \
  X(u_vmul6, BLK, "", "nop\n\tvmul.f32 s0, s8, s9\n\tvmul.f32 s1, s8, s9\n\tvmul.f32 s2, s8, s9\n\tvmul.f32 s3, s8, s9\n\tvmul.f32 s4, s8, s9\n\tvmul.f32 s5, s8, s9\n\tnop") \
  X(u_vmul8, BLK, "", "nop\n\tvmul.f32 s0, s8, s9\n\tvmul.f32 s1, s8, s9\n\tvmul.f32 s2, s8, s9\n\tvmul.f32 s3, s8, s9\n\tvmul.f32 s4, s8, s9\n\tvmul.f32 s5, s8, s9\n\tvmul.f32 s6, s8, s9\n\tvmul.f32 s7, s8, s9\n\tnop") \
  X(a_vmul8, BLK, "", "vmul.f32 s0, s8, s9\n\tvmul.f32 s1, s8, s9\n\tvmul.f32 s2, s8, s9\n\tvmul.f32 s3, s8, s9\n\tvmul.f32 s4, s8, s9\n\tvmul.f32 s5, s8, s9\n\tvmul.f32 s6, s8, s9\n\tvmul.f32 s7, s8, s9\n\tnop\n\tnop")

#endif
