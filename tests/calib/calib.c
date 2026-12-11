/*
 * CortexLab — mikrobenchmarki kalibracyjne potoku. Opis: calib.h i docs/calibration.md.
 *
 * Rejestry w fragmentach: r2 = calib_buf (tylko do odczytu), r0, r1, r3, r12 — robocze, s0–s15 — robocze FPU,
 * s8 = 1.0 i s9 = 0.5 ustawia przygotowanie (CAL_FP_PRE). Licznik: DWT->CYCCNT (M3 i nowsze) albo SysTick->VAL
 * (M0/M0+, licznik w dół, 24 bity; zobacz calib_main.c).
 *
 * Wszystkie przypadki są na JEDNEJ liście (CAL_LIST niżej): z niej powstają funkcje pomiaru, tablica wywołań,
 * nazwy (calib_names) i blok nazw dla programu na płytce (calib_name_blob, czyta go tests/calib/board.py).
 */
#include "calib.h"

#if defined(__ARM_ARCH_6M__)
#  define CAL_V6M 1
#endif
#if defined(__ARM_FP) && (__ARM_FP & 4)
#  define CAL_FP 1
#endif
#if defined(__ARM_FEATURE_DSP) && __ARM_FEATURE_DSP
#  define CAL_DSP 1
#endif

#define CAL_NOINLINE __attribute__((noinline, used))

uint32_t calib_buf[64] __attribute__((aligned(8)));

#ifdef CAL_V6M
/* SysTick->VAL: licznik w dół. Odczyt przez 16-bitowy LDR; NOP wyrównuje początek mierzonego kodu do 4 bajtów. */
#  define CAL_TIMER 0xE000E018u
#  define CAL_T0 ".p2align 2\n\tnop\n\tldr %[t0], [%[tm]]\n"
#  define CAL_T1 "ldr %[t1], [%[tm]]\n"
#  define CAL_ELAPSED(t0, t1) (((t0) - (t1)) & 0xFFFFFFu)
#else
/* DWT->CYCCNT: 32-bitowy LDR.W, więc mierzony kod zaczyna się pod adresem podzielnym przez 4 */
#  define CAL_TIMER 0xE0001004u
#  define CAL_T0 ".p2align 2\n\tldr.w %[t0], [%[tm]]\n"
#  define CAL_T1 "ldr.w %[t1], [%[tm]]\n"
#  define CAL_ELAPSED(t0, t1) ((t1) - (t0))
#endif

#define CAL_STR2(x) #x
#define CAL_STR(x) CAL_STR2(x)
#define CAL_CLOB_INT "r0", "r1", "r3", "r12", "lr", "cc", "memory"
#ifdef CAL_FP
#  define CAL_CLOB CAL_CLOB_INT, "s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10", "s11", \
     "s12", "s13", "s14", "s15"
#else
#  define CAL_CLOB CAL_CLOB_INT
#endif

/* GCC dla Thumb-1 traktuje wstawki jako składnię „divided” (po wstawce sam przywraca swoją). Wyrównanie na początku
 * sprawia, że oba bloki (N1 i N2 kopii) mają identyczny układ aż do pierwszej kopii, więc różnica nie zależy od tego,
 * pod jakim adresem kompilator je umieścił. */
#define CAL_SYNTAX ".syntax unified\n\t.p2align 2\n\t"
/* przygotowanie (poza pomiarem) wspólne dla wszystkich przypadków */
#define CAL_INT_PRE "movs r0, #1\n\tmovs r1, #3\n\tmovs r3, #5\n\tmov r12, r3\n\t"
#ifdef CAL_FP
#  define CAL_FP_PRE "vmov.f32 s8, #1.0\n\tvmov.f32 s9, #0.5\n\tvmov.f32 s0, #1.0\n\tvmov.f32 s1, #1.0\n\t" \
     "vmov.f32 s2, #1.0\n\tvmov.f32 s3, #1.0\n\tvmov.f32 s4, #1.0\n\tvmov.f32 s5, #1.0\n\tvmov.f32 s6, #1.0\n\t" \
     "vmov.f32 s7, #1.0\n\tvmov.f32 s10, #1.0\n\t"
#else
#  define CAL_FP_PRE ""
#endif

/* Jeden pomiar: PRE, odczyt licznika, BODY powtórzone N razy, odczyt licznika. Przygotowanie rejestrów FPU jest
 * w każdym przypadku (także całkowitym): kilkanaście instrukcji przed pierwszym odczytem licznika wygasza skutki
 * kodu sprzed bloku (na M7 bez tego wynik przypadku całkowitego zależał od kompilatora o 1 cykl na 16 kopii). */
#define CAL_BLOCK(N, PRE, BODY, el) CAL_BLOCKC(N, PRE, BODY, el, CAL_CLOB)
#define CAL_BLOCKC(N, PRE, BODY, el, CLOB)                                                         \
  do {                                                                                             \
    uint32_t t0_, t1_;                                                                             \
    register uint32_t *b_ __asm("r2") = calib_buf;                                                 \
    __asm volatile(CAL_SYNTAX CAL_INT_PRE CAL_FP_PRE PRE "\n\t" CAL_T0 ".rept " CAL_STR(N) "\n\t" BODY "\n\t" \
                   ".endr\n\t" CAL_T1                                                              \
                   : [t0] "=&l"(t0_), [t1] "=&l"(t1_)                                              \
                   : [tm] "l"(CAL_TIMER), "r"(b_)                                                  \
                   : CLOB);                                                                        \
    (el) = CAL_ELAPSED(t0_, t1_);                                                                  \
  } while (0)

/* Pętla: licznik iteracji w r0 (N), LOOP to ciało pętli z etykietą 1: i skokiem wstecz. */
#define CAL_LOOPBLOCK(N, LOOP, el)                                                                 \
  do {                                                                                             \
    uint32_t t0_, t1_;                                                                             \
    register uint32_t *b_ __asm("r2") = calib_buf;                                                 \
    __asm volatile(CAL_SYNTAX CAL_INT_PRE "movs r0, #" CAL_STR(N) "\n\t" CAL_T0 LOOP "\n\t" CAL_T1            \
                   : [t0] "=&l"(t0_), [t1] "=&l"(t1_)                                              \
                   : [tm] "l"(CAL_TIMER), "r"(b_)                                                  \
                   : CAL_CLOB);                                                                    \
    (el) = CAL_ELAPSED(t0_, t1_);                                                                  \
  } while (0)

/* Rodzaje przypadków: BLK — BODY powtórzone N1 i N2 razy (.rept), LOOP — pętla wykonana N1 i N2 razy. */
#define CAL_DEF_BLK(name, PRE, BODY)                                                               \
  static CAL_NOINLINE uint32_t cal_##name(void)                                                    \
  {                                                                                                \
    uint32_t a, b;                                                                                 \
    CAL_BLOCK(CALIB_N1, PRE, BODY, a);                                                             \
    CAL_BLOCK(CALIB_N2, PRE, BODY, b);                                                             \
    return b - a;                                                                                  \
  }
#define CAL_DEF_LOOP(name, PRE, LOOP)                                                              \
  static CAL_NOINLINE uint32_t cal_##name(void)                                                    \
  {                                                                                                \
    uint32_t a, b;                                                                                 \
    CAL_LOOPBLOCK(CALIB_N1, LOOP, a);                                                              \
    CAL_LOOPBLOCK(CALIB_N2, LOOP, b);                                                              \
    return b - a;                                                                                  \
  }
#ifdef CAL_FP
/* BLKF: jak BLK, ale BODY może używać też s16 (pętla arm_fir_f32 z CMSIS-DSP ma 17 rejestrów S); kompilator zachowuje
 * s16 w prologu funkcji przypadku, poza pomiarem */
#  define CAL_CLOB_F CAL_CLOB, "s16"
/* adres bufora i licznika przez MOVW/MOVT: przy tak długim BODY pula literałów za funkcją jest dalej niż 4 KB */
#  define CAL_BLOCKF(N, PRE, BODY, el)                                                             \
  do {                                                                                             \
    uint32_t t0_, t1_, tm_;                                                                        \
    register uint32_t *b_ __asm("r2");                                                             \
    __asm volatile("movw %0, #:lower16:%c2\n\tmovt %0, #:upper16:%c2\n\tmovw %1, #:lower16:%c3\n\t"  \
                   "movt %1, #:upper16:%c3"                                                        \
                   : "=r"(b_), "=l"(tm_)                                                           \
                   : "i"(calib_buf), "i"(CAL_TIMER));                                              \
    __asm volatile(CAL_SYNTAX CAL_INT_PRE CAL_FP_PRE PRE "\n\t" CAL_T0 ".rept " CAL_STR(N) "\n\t" BODY "\n\t" \
                   ".endr\n\t" CAL_T1                                                              \
                   : [t0] "=&l"(t0_), [t1] "=&l"(t1_)                                              \
                   : [tm] "l"(tm_), "r"(b_)                                                        \
                   : CAL_CLOB_F);                                                                  \
    (el) = CAL_ELAPSED(t0_, t1_);                                                                  \
  } while (0)
#  define CAL_DEF_BLKF(name, PRE, BODY)                                                            \
  static CAL_NOINLINE uint32_t cal_##name(void)                                                    \
  {                                                                                                \
    uint32_t a, b;                                                                                 \
    CAL_BLOCKF(CALIB_N1, PRE, BODY, a);                                                            \
    CAL_BLOCKF(CALIB_N2, PRE, BODY, b);                                                            \
    return b - a;                                                                                  \
  }
#endif

/* funkcje wywoływane w przypadkach bl_* (adres calib_leaf trafia też do calib_buf[63] dla BLX Rm). Nazwy przez
 * CAL_STR: program na NUCLEO-G474RE (board/g474.c) kompiluje calib.c jeszcze dwa razy z -Dcalib_leaf=… (kopie kodu
 * w CCM SRAM i SRAM1); bez takich definicji kod jest identyczny. */
#define CAL_LEAF CAL_STR(calib_leaf)
#define CAL_LEAF_PP CAL_STR(calib_leaf_pp)
__asm(".text\n\t.p2align 2\n\t.thumb\n\t.thumb_func\n\t.type " CAL_LEAF ", %function\n\t.global " CAL_LEAF "\n"
      CAL_LEAF ":\n\tbx lr\n\t.size " CAL_LEAF ", .-" CAL_LEAF "\n"
      "\t.p2align 2\n\t.thumb_func\n\t.type " CAL_LEAF_PP ", %function\n\t.global " CAL_LEAF_PP "\n"
      CAL_LEAF_PP ":\n\tpush {r4, lr}\n\tpop {r4, pc}\n\t.size " CAL_LEAF_PP ", .-" CAL_LEAF_PP "\n");
void calib_leaf(void);
void calib_leaf_pp(void);

/*
 * Lista przypadków: X(nazwa, rodzaj, PRE, BODY). PRE = przygotowanie poza pomiarem (po CAL_INT_PRE i CAL_FP_PRE),
 * BODY = jedna kopia. Nowe przypadki dopisuj na końcu listy grupy; oczekiwane wartości są w tests/calib/expected.json
 * (python3 tests/calib/run.py --expect), opis w docs/calibration.md.
 */
/* ------------------------------------------------------------------ liczby całkowite (każdy rdzeń) */
#define CAL_LIST_INT(X)                                                                            \
  X(alu, BLK, "", "adds r0, #1")                                         /* 1 cykl: sprawdzenie pomiaru */ \
  X(alu_pair, BLK, "", "adds r0, #1\n\tadds r1, #1")                     /* dual-issue (M33?) */ \
  X(ldr_x4, BLK, "", "ldr r0, [r2]\n\tldr r1, [r2, #4]\n\tldr r3, [r2, #8]\n\tldr r0, [r2, #12]") \
  X(ldr_use, BLK, "", "ldr r0, [r2]\n\tadds r1, r0, #1")                 /* wynik odczytu od razu */ \
  X(agu, BLK, "", "adds r3, r2, #0\n\tldr r0, [r3]")                     /* adres z ALU tuż przed */ \
  X(str_x2, BLK, "", "str r0, [r2, #16]\n\tstr r1, [r2, #20]")                                         \
  X(muls, BLK, "", "muls r0, r1, r0")                                    /* łańcuch MULS */ \
  X(b_fwd, BLK, "", "b 1f\n1:")                                          /* wykonany skok w przód */ \
  X(bl_bxlr, BLK, "", "bl " CAL_LEAF)                                    /* BL + BX LR */ \
  X(blx_bxlr, BLK, "movs r3, #252\n\tldr r3, [r2, r3]", "blx r3")             /* BLX Rm + BX LR */ \
  X(bl_pushpop, BLK, "", "bl " CAL_LEAF_PP)                              /* BL + PUSH {r4,lr} + POP {r4,pc} */ \
  X(loop_subs_bne, LOOP, "", ".p2align 2\n1:\n\tsubs r0, #1\n\tbne 1b")  /* pętla: cykle/iterację = wynik/16 */ \
  /* odczyt po odczycie: adres z poprzedniego LDR (calib_buf[30] = &calib_buf) i LDR rozdzielone ADDS */          \
  X(ldr_ldr_dep, BLK, "", "ldr r3, [r2, #120]\n\tldr r0, [r3]")                                        \
  X(ldr_alu_ldr, BLK, "", "ldr r0, [r2]\n\tadds r1, #1\n\tldr r3, [r2, #4]")                           \
  X(b_unal16, BLK, "", ".p2align 2\n\tb.n 1f\n1:\n\tadds r0, #1")       /* cel 16-bit pod 4n+2 */ \
  /* (e) pary instrukcji 16-bit różnych typów: na M33 kandydaci do dual issue (ACTLR.DISFOLD je wyłącza) */         \
  X(dual_add_dep, BLK, "", "adds r0, #1\n\tadds r0, #1")                 /* zależne: nigdy razem */ \
  X(dual_add_ldr, BLK, "", "adds r0, #1\n\tldr r1, [r2]")                                              \
  X(dual_ldr_add, BLK, "", "ldr r1, [r2]\n\tadds r0, #1")                                              \
  X(dual_ldr_ldr, BLK, "", "ldr r0, [r2]\n\tldr r1, [r2, #4]")                                         \
  X(dual_add_str, BLK, "", "adds r0, #1\n\tstr r1, [r2, #16]")                                         \
  X(dual_mov_b, BLK, "", "movs r0, #1\n\tb 1f\n1:")                                                     \
  /* (f) STR po LDR i LDR po STR (TRM M3 3.3.2, M4 3.3.3: „one cycle is removed from the cost of the next instruction”) */ \
  X(str_ldr, BLK, "", "str r1, [r2, #24]\n\tldr r0, [r2]")                                            \
  X(ldr_str_alu, BLK, "", "ldr r0, [r2]\n\tstr r0, [r2, #24]\n\tadds r1, #1")

#ifndef CAL_V6M
/* ------------------------------------------------------------------ ARMv7-M i nowsze */
#  define CAL_LIST_V7(X)                                                                           \
  X(add32, BLK, "", "add.w r0, r0, #1")                                  /* 32-bit: przepustowość pobierania */ \
  X(b_al32, BLK, "", ".p2align 2\n\tnop\n\tb.n 1f\n1:\n\tadd.w r0, r0, #1")  /* cel 32-bit pod 4n */ \
  X(b_unal32, BLK, "", ".p2align 2\n\tb.n 1f\n1:\n\tadd.w r0, r0, #1")       /* cel 32-bit pod 4n+2 (+NOP) */ \
  X(mla, BLK, "", "mla r0, r1, r3, r0")                                  /* łańcuch przez akumulator */ \
  X(umull, BLK, "", "umull r0, r1, r3, r12")                                                           \
  X(udiv_small, BLK, "movw r1, #1000\n\tmovs r3, #7", "udiv r0, r1, r3")                               \
  X(udiv_big, BLK, "mvn r1, #0\n\tmovs r3, #3", "udiv r0, r1, r3")                                     \
  X(lsl_use, BLK, "", "lsls r0, r1, #2\n\tadds r3, r0, r1")                                            \
  X(ldr_unal, BLK, "", "ldr.w r0, [r2, #1]\n\tadds r1, #1")             /* niewyrównany LDR */ \
  X(ldr_str, BLK, "", "ldr r0, [r2]\n\tstr r0, [r2, #24]")                                             \
  X(it_fold, BLK, "", "cmp r0, #0\n\tit eq\n\taddeq r1, #1")            /* IT po 16-bit: 0 cykli */ \
  X(loop_al32, LOOP, "", ".p2align 2\n1:\n\tsubs.w r0, r0, #1\n\tbne 1b")        /* cel 32-bit pod 4n */ \
  X(loop_unal32, LOOP, "", ".p2align 2\n\tnop\n1:\n\tsubs.w r0, r0, #1\n\tbne 1b") /* cel 32-bit pod 4n+2 */ \
  X(dual_add_w, BLK, "", "adds r0, #1\n\tadd.w r1, r1, #1")              /* para 16 + 32 bit */ \
  /* (f) dzielenie: iloraz 16 (5 bitów; różnica długości argumentów 4), dzielnik większy, dzielnik 0, SDIV z ujemną dzielną */ \
  X(udiv_b4, BLK, "movw r1, #0x100\n\tmovs r3, #0x10", "udiv r0, r1, r3")                              \
  X(udiv_lt, BLK, "movs r1, #7\n\tmovw r3, #1000", "udiv r0, r1, r3")                                  \
  X(udiv_zero, BLK, "movw r1, #1000\n\tmovs r3, #0", "udiv r0, r1, r3")                                \
  X(sdiv_neg, BLK, "movw r1, #1000\n\tnegs r1, r1\n\tmovs r3, #7", "sdiv r0, r1, r3")                  \
  /* (f) dwa odczyty z zapisem bazy po sobie: pętla iloczynu skalarnego Q15 (dot_q15_c, faza H płytki NUCLEO-G474RE) */  \
  X(ldrh_wb2, BLK, "mov r3, r2\n\tmov r12, r2", "ldrh r0, [r3, #2]!\n\tldrh r1, [r12, #2]!")
#else
#  define CAL_LIST_V7(X)
#endif

#ifdef CAL_DSP
#  define CAL_LIST_DSP(X)                                                                          \
  X(smlad, BLK, "", "smlad r0, r1, r3, r0")                                                            \
  X(smlal, BLK, "", "smlal r0, r1, r3, r12")
#else
#  define CAL_LIST_DSP(X)
#endif

#ifdef CAL_FP
/* ------------------------------------------------------------------ FPU (a: VFMA/VMLA) */
#  define CAL_LIST_FP(X)                                                                           \
  X(vfma_acc, BLK, "", "vfma.f32 s0, s8, s9")                            /* łańcuch przez akumulator */ \
  X(vfma_x4, BLK, "",                                                                                  \
    "vfma.f32 s0, s8, s9\n\tvfma.f32 s1, s8, s9\n\tvfma.f32 s2, s8, s9\n\tvfma.f32 s3, s8, s9")       \
  X(vfma_x8, BLK, "",                                                                                  \
    "vfma.f32 s0, s8, s9\n\tvfma.f32 s1, s8, s9\n\tvfma.f32 s2, s8, s9\n\tvfma.f32 s3, s8, s9\n\t"    \
    "vfma.f32 s4, s8, s9\n\tvfma.f32 s5, s8, s9\n\tvfma.f32 s6, s8, s9\n\tvfma.f32 s7, s8, s9")       \
  X(vfma_mul, BLK, "", "vfma.f32 s1, s0, s9\n\tvfma.f32 s0, s1, s9")     /* wynik jako mnożna */ \
  X(vmla_acc, BLK, "", "vmla.f32 s0, s8, s9")                                                          \
  X(vmla_x4, BLK, "",                                                                                  \
    "vmla.f32 s0, s8, s9\n\tvmla.f32 s1, s8, s9\n\tvmla.f32 s2, s8, s9\n\tvmla.f32 s3, s8, s9")       \
  X(vmul_vadd, BLK, "", "vmul.f32 s4, s8, s9\n\tvadd.f32 s0, s0, s4")    /* MAC jako VMUL + VADD */ \
  X(vmul_vadd_x2, BLK, "",                                                                             \
    "vmul.f32 s4, s8, s9\n\tvmul.f32 s5, s8, s9\n\tvadd.f32 s0, s0, s4\n\tvadd.f32 s1, s1, s5")       \
  /* (b) instrukcje całkowite i odczyty w czasie VFMA / VDIV */                                        \
  X(vfma_2alu, BLK, "", "vfma.f32 s0, s8, s9\n\tadds r0, #1\n\tadds r1, #1")                           \
  X(vfma_ldr_alu, BLK, "", "vfma.f32 s0, s8, s9\n\tldr r0, [r2]\n\tadds r1, #1")                       \
  X(vfma_mul_alu, BLK, "", "vfma.f32 s0, s8, s9\n\tmuls r0, r1, r0\n\tadds r1, #1")                    \
  X(vfma_vldr, BLK, "", "vfma.f32 s0, s8, s9\n\tvldr s10, [r2]")                                       \
  X(vfma_vstr, BLK, "", "vfma.f32 s0, s8, s9\n\tvstr s10, [r2, #32]")                                  \
  X(vfma_vadd, BLK, "", "vfma.f32 s0, s8, s9\n\tvadd.f32 s1, s8, s9")                                  \
  X(vdiv_8alu, BLK, "",                                                                                \
    "vdiv.f32 s0, s8, s9\n\tadds r0, #1\n\tadds r1, #1\n\tadds r0, #1\n\tadds r1, #1\n\t"              \
    "adds r0, #1\n\tadds r1, #1\n\tadds r0, #1\n\tadds r1, #1")                                        \
  X(vdiv_vadd, BLK, "", "vdiv.f32 s0, s8, s9\n\tvadd.f32 s1, s8, s9")                                  \
  X(vsqrt, BLK, "", "vsqrt.f32 s0, s8")                                                                \
  /* (c) VADD/VMUL, przesłania, porównania, konwersje */                                               \
  X(vadd_x4, BLK, "",                                                                                  \
    "vadd.f32 s0, s8, s9\n\tvadd.f32 s1, s8, s9\n\tvadd.f32 s2, s8, s9\n\tvadd.f32 s3, s8, s9")       \
  X(vadd_dep, BLK, "", "vadd.f32 s0, s0, s9")                                                          \
  X(vmul_dep, BLK, "", "vmul.f32 s0, s0, s8")                                                          \
  X(vadd_vstr, BLK, "", "vadd.f32 s0, s8, s9\n\tvstr s0, [r2, #32]")                                   \
  X(vldr_vadd, BLK, "", "vldr s0, [r2]\n\tvadd.f32 s1, s0, s0")                                        \
  X(vmov_rs_use, BLK, "", "vmov r0, s8\n\tadds r1, r0, #1")                                            \
  X(vmov_sr_use, BLK, "", "vmov s0, r1\n\tvadd.f32 s1, s0, s0")                                        \
  X(vmov_rs_x2, BLK, "", "vmov r0, s8\n\tvmov r1, s9")                                                 \
  X(vcmp_vmrs, BLK, "", "vcmp.f32 s8, s9\n\tvmrs APSR_nzcv, fpscr")                                    \
  X(vcvt_use, BLK, "", "vcvt.s32.f32 s0, s8\n\tvmov r0, s0")                                           \
  X(vcvt_x4, BLK, "",                                                                                  \
    "vcvt.f32.s32 s0, s4\n\tvcvt.f32.s32 s1, s5\n\tvcvt.f32.s32 s2, s6\n\tvcvt.f32.s32 s3, s7")       \
  /* (d) odczyty i zapisy FPU */                                                                       \
  X(vldr_x4, BLK, "", "vldr s0, [r2]\n\tvldr s1, [r2, #4]\n\tvldr s2, [r2, #8]\n\tvldr s3, [r2, #12]") \
  X(vstr_x4, BLK, "",                                                                                  \
    "vstr s0, [r2, #32]\n\tvstr s1, [r2, #36]\n\tvstr s2, [r2, #40]\n\tvstr s3, [r2, #44]")           \
  X(ldr_vldr, BLK, "", "ldr r0, [r2]\n\tvldr s1, [r2, #4]")                                            \
  X(vldm4, BLK, "", "vldmia r2, {s0-s3}")                                                              \
  X(vpush_vpop4, BLK, "", "vpush {s0-s3}\n\tvpop {s0-s3}")                                             \
  X(vldr64, BLK, "", "vldr d4, [r2]")                                                                  \
  /* (b) cień VFMA dla 1, 3 i 4 instrukcji całkowitych (2: vfma_2alu) */                               \
  X(vfma_1alu, BLK, "", "vfma.f32 s0, s8, s9\n\tadds r0, #1")                                          \
  X(vfma_3alu, BLK, "", "vfma.f32 s0, s8, s9\n\tadds r0, #1\n\tadds r1, #1\n\tadds r0, #1")            \
  X(vfma_4alu, BLK, "", "vfma.f32 s0, s8, s9\n\tadds r0, #1\n\tadds r1, #1\n\tadds r0, #1\n\tadds r1, #1") \
  /* (c) VSTR wyniku VFMA / VADD po 0, 1 i 2 instrukcjach całkowitych */                               \
  X(vfma_vstr_dep, BLK, "", "vfma.f32 s0, s8, s9\n\tvstr s0, [r2, #32]")                               \
  X(vfma_alu_vstr, BLK, "", "vfma.f32 s0, s8, s9\n\tadds r0, #1\n\tvstr s0, [r2, #32]")                \
  X(vfma_2alu_vstr, BLK, "", "vfma.f32 s0, s8, s9\n\tadds r0, #1\n\tadds r1, #1\n\tvstr s0, [r2, #32]") \
  X(vadd_alu_vstr, BLK, "", "vadd.f32 s0, s8, s9\n\tadds r0, #1\n\tvstr s0, [r2, #32]")                \
  X(vadd_2alu_vstr, BLK, "", "vadd.f32 s0, s8, s9\n\tadds r0, #1\n\tadds r1, #1\n\tvstr s0, [r2, #32]") \
  /* (c) flagi z VCMP: VMRS i instrukcja, która ich używa; VMRS jedną instrukcję dalej */              \
  X(vcmp_vmrs_use, BLK, "", "vcmp.f32 s8, s9\n\tvmrs APSR_nzcv, fpscr\n\tadcs r0, r1")                 \
  X(vcmp_alu_vmrs, BLK, "", "vcmp.f32 s8, s9\n\tadds r0, #1\n\tvmrs APSR_nzcv, fpscr")                  \
  /* (c) VMOV: dwa rejestry rdzenia <- D, rejestr rdzenia <- połówka D */                                            \
  X(vmov_rrd, BLK, "", "vmov r0, r1, d4\n\tadds r3, r1, #1")                                            \
  /* VMOV.32 r0, d4[1] jako .inst.w: GNU as dla fpv4-sp-d16 go nie przyjmuje, choć TRM M4 (tab. 7-1, „top/bottom      \
   * half of double to/from core register”) podaje dla tej instrukcji 1 cykl */                                       \
  X(vmov32_rd, BLK, "", ".inst.w 0xee340b10\n\tadds r1, r0, #1")                                        \
  /* (d) zapis FPU i odczyt po sobie */                                                                \
  X(vstr_vldr, BLK, "", "vstr s0, [r2, #32]\n\tvldr s1, [r2]")
#else
#  define CAL_LIST_FP(X)
#endif

/* Program NUCLEO-G474RE kompiluje ten plik jeszcze raz z -DCAL_LIST_FILE="g474_cases.h": wtedy CAL_LIST definiuje
 * ten nagłówek (dodatkowe przypadki faz X16, XC i XD, tylko na tej płytce). */
#ifdef CAL_LIST_FILE
#  include CAL_LIST_FILE
#else
#  define CAL_LIST(X) CAL_LIST_INT(X) CAL_LIST_V7(X) CAL_LIST_DSP(X) CAL_LIST_FP(X)
#endif

/* funkcje pomiaru */
#define CAL_X_DEF(n, kind, pre, body) CAL_DEF_##kind(n, pre, body)
CAL_LIST(CAL_X_DEF)

typedef uint32_t (*cal_fn)(void);
#define CAL_X_FN(n, kind, pre, body) cal_##n,
static const cal_fn cal_fns[] = {CAL_LIST(CAL_X_FN)};
#define CAL_NCASES (sizeof cal_fns / sizeof cal_fns[0])
_Static_assert(CAL_NCASES <= CALIB_MAX, "za dużo przypadków: zwiększ CALIB_MAX");

#define CAL_X_NAME(n, kind, pre, body) #n,
const char *const calib_names[] = {CAL_LIST(CAL_X_NAME) 0};
/* nazwy jedna po drugiej, każda zakończona zerem; po ostatniej dodatkowe zero (koniec listy) */
#define CAL_X_BLOB(n, kind, pre, body) #n "\0"
const char calib_name_blob[] = CAL_LIST(CAL_X_BLOB);
const uint32_t calib_name_blob_size = sizeof calib_name_blob;
const uint32_t calib_ncases = CAL_NCASES;
volatile uint32_t calib_cycles[CAL_NCASES];

#define CAL_REG(a) (*(volatile uint32_t *)(a))

/* Ile razy z rzędu wywołać każdy przypadek (zostaje ostatni wynik). Program płytkowy (board/board.c) ustawia 2: drugie
 * wywołanie zastaje kod przypadku w I-cache (M7) i w buforach akceleratora flash, a predyktor skoków już go zna. */
#ifndef CAL_CASE_RUNS
#  define CAL_CASE_RUNS 1
#endif

int calib_run(void)
{
  const int n = (int)CAL_NCASES;
  uint32_t primask;
  __asm volatile("mrs %0, primask\n\tcpsid i" : "=r"(primask)::"memory"); /* bez przerwań w czasie pomiaru */
#ifdef CAL_V6M
  const uint32_t st_ctrl = CAL_REG(0xE000E010u), st_load = CAL_REG(0xE000E014u);
  CAL_REG(0xE000E010u) = 0;         /* SysTick: stop */
  CAL_REG(0xE000E014u) = 0xFFFFFFu; /* LOAD: pełny zakres 24 bitów */
  CAL_REG(0xE000E018u) = 0;         /* VAL: start od LOAD */
  CAL_REG(0xE000E010u) = 5u;        /* CLKSOURCE = zegar procesora, ENABLE, bez przerwania */
#else
  CAL_REG(0xE000EDFCu) |= 1u << 24; /* DEMCR.TRCENA */
  CAL_REG(0xE0001FB0u) = 0xC5ACCE55u; /* Cortex-M7: odblokowanie DWT (LAR); gdzie indziej RAZ/WI */
  CAL_REG(0xE0001000u) |= 1u; /* DWT->CTRL.CYCCNTENA */
#endif
  for (int i = 0; i < 64; i++) calib_buf[i] = 0x3f800000u; /* 1.0f */
  calib_buf[30] = (uint32_t)(uintptr_t)calib_buf;            /* wskaźnik dla ldr_ldr_dep */
  calib_buf[63] = (uint32_t)(uintptr_t)&calib_leaf;          /* adres z bitem Thumb dla BLX Rm */
  for (int i = 0; i < n; i++)
    for (int k = 0; k < CAL_CASE_RUNS; k++) calib_cycles[i] = cal_fns[i]();
#ifdef CAL_V6M
  CAL_REG(0xE000E010u) = 0;
  CAL_REG(0xE000E014u) = st_load;
  CAL_REG(0xE000E018u) = 0;
  CAL_REG(0xE000E010u) = st_ctrl;
#endif
  if (!(primask & 1u)) __asm volatile("cpsie i" ::: "memory");
  return n;
}
