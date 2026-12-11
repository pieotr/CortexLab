/* CortexLab — funkcjonalny test instrukcji Cortex-M4F (Armv7-M + DSP + FPv4-SP), NUCLEO-G474RE i emulator.
 * PLIK GENEROWANY przez tests/calib/board/gen_func.py — nie edytować ręcznie.
 * uint32_t g4_func_run(uint32_t *out, uint32_t *scratch): zwraca liczbę słów zapisanych do out
 * (5139 słów, 2622 testów; opis słów: g474_func.json). */
.syntax unified
.thumb

.section .text.g4_func_run, "ax", %progbits
.balign 4
.global g4_func_run
.type g4_func_run, %function
.thumb_func
g4_func_run:
    push {r3-r11, lr}
    vpush {s16-s31}
    push {r0, r1}
    mov r11, r0
    mov r9, r1
    movw r10, #:lower16:g4_func_tab
    movt r10, #:upper16:g4_func_tab
@ 0: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 2: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 3: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 4: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 5: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 6: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 7: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 8: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 9: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 10: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 11: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 12: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 13: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 14: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 15: adds
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 16: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 17: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 18: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 19: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 20: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 21: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 22: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 23: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 24: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 25: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 26: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 27: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 28: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 29: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 30: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 31: subs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 32: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 33: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 34: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 35: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 36: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 37: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 38: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 39: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 40: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 41: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 42: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 43: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 44: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 45: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 46: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 47: rsbs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rsbs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 48: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 49: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 50: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 51: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 52: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 53: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 54: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 55: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 56: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 57: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 58: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 59: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 60: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 61: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 62: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 63: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 64: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 65: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 66: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 67: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 68: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 69: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 70: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 71: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 72: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 73: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 74: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 75: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 76: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 77: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 78: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 79: adcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 80: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 81: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 82: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 83: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 84: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 85: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 86: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 87: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 88: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 89: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 90: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 91: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 92: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 93: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 94: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 95: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 96: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 97: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 98: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 99: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 100: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 101: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 102: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 103: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 104: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 105: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 106: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 107: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 108: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 109: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 110: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 111: sbcs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 112: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 113: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 114: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 115: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 116: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 117: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 118: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 119: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 120: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 121: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 122: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 123: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 124: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 125: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 126: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 127: cmp
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmp r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 128: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 129: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 130: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 131: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 132: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 133: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 134: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 135: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 136: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 137: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 138: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 139: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 140: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 141: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 142: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 143: cmn
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    cmn r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 144: ands
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 145: ands
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 146: ands
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 147: ands
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 148: ands
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 149: ands
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 150: ands
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 151: ands
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 152: ands
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 153: ands
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 154: orrs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 155: orrs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 156: orrs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 157: orrs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 158: orrs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 159: orrs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 160: orrs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 161: orrs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 162: orrs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 163: orrs
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 164: eors
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 165: eors
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 166: eors
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 167: eors
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 168: eors
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 169: eors
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 170: eors
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 171: eors
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 172: eors
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 173: eors
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 174: bics
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 175: bics
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 176: bics
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 177: bics
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 178: bics
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 179: bics
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 180: bics
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 181: bics
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 182: bics
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 183: bics
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 184: orns
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 185: orns
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 186: orns
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 187: orns
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 188: orns
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 189: orns
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 190: orns
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 191: orns
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 192: orns
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 193: orns
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 194: mvns
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 195: mvns
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 196: mvns
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 197: mvns
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 198: mvns
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 199: mvns
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 200: mvns
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 201: mvns
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 202: mvns
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 203: mvns
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 204: tst
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 205: tst
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 206: tst
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 207: tst
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 208: tst
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 209: tst
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 210: tst
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 211: tst
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 212: tst
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 213: tst
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 214: teq
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 215: teq
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 216: teq
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 217: teq
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 218: teq
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 219: teq
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 220: teq
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 221: teq
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 222: teq
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 223: teq
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq r1, r2
    mrs r12, APSR
    str r12, [r11], #4
@ 224: adds.n
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.n r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 225: adds.n
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.n r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 226: adds.n
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.n r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 227: adds.n
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.n r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 228: adds.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 229: adds.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 230: adds.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 231: adds.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 232: add.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    add.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 233: add.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    add.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 234: add.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    add.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 235: add.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    add.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 236: add.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    addcc.n r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 237: add.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    addcs.n r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 238: add.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    addcs.n r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 239: add.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    addcc.n r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 240: adds.w/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    addscc.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 241: adds.w/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    addscs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 242: adds.w/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    addscs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 243: adds.w/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    addscc.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 244: subs.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    subcc.n r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 245: subs.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    subcs.n r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 246: subs.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    subcs.n r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 247: subs.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    subcc.n r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 248: sub.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sub.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 249: sub.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sub.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 250: sub.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sub.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 251: sub.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sub.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 252: adds.imm3/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    addcc.n r0, r1, #7
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 253: adds.imm3/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    addcs.n r0, r1, #7
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 254: adds.imm3/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    addcs.n r0, r1, #7
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 255: adds.imm3/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    addcc.n r0, r1, #7
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 256: lsls.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    lslcc.n r0, r1, #3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 257: lsls.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    lslcs.n r0, r1, #3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 258: lsls.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    lslcs.n r0, r1, #3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 259: lsls.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    lslcc.n r0, r1, #3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 260: lsrs.reg.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    lsrcc.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 261: lsrs.reg.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    lsrcs.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 262: lsrs.reg.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    lsrcs.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 263: lsrs.reg.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    lsrcc.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 264: ands.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    andcc.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 265: ands.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    andcs.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 266: ands.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    andcs.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 267: ands.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    andcc.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 268: mvns.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    mvncc.n r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 269: mvns.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    mvncs.n r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 270: mvns.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    mvncs.n r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 271: mvns.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    mvncc.n r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 272: negs.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    rsbcc.n r0, r2, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 273: negs.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    rsbcs.n r0, r2, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 274: negs.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    rsbcs.n r0, r2, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 275: negs.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    rsbcc.n r0, r2, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 276: muls.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    mulcc.n r0, r2, r0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 277: muls.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    mulcs.n r0, r2, r0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 278: muls.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    mulcs.n r0, r2, r0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 279: muls.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    mulcc.n r0, r2, r0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 280: movs.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    movcc.n r0, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 281: movs.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    movcs.n r0, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 282: movs.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    movcs.n r0, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 283: movs.n/it
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    movcc.n r0, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 284: adcs.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    adccc.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 285: adcs.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    adccs.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 286: adcs.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cs
    adccs.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 287: adcs.n/it
    ldmia r10!, {r0, r1, r2, r12}
    msr APSR_nzcvqg, r12
    it cc
    adccc.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 288: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 289: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 290: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 291: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 292: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 293: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 294: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 295: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 296: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 297: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 298: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 299: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 300: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 301: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 302: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 303: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 304: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 305: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 306: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 307: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 308: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 309: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 310: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 311: movs.lsl
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 312: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 313: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 314: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 315: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 316: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 317: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 318: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 319: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 320: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 321: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 322: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 323: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 324: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 325: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 326: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 327: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 328: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 329: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 330: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 331: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 332: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 333: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 334: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 335: movs.lsr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 336: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 337: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 338: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 339: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 340: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 341: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 342: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 343: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 344: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 345: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 346: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 347: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 348: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 349: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 350: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 351: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 352: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 353: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 354: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 355: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 356: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 357: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 358: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 359: movs.asr
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 360: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 361: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 362: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 363: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 364: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 365: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 366: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 367: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 368: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 369: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 370: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 371: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 372: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 373: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 374: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 375: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 376: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 377: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 378: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 379: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 380: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 381: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 382: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 383: movs.ror
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 384: movs.rrx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rrxs r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 385: movs.rrx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rrxs r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 386: movs.rrx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rrxs r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 387: movs.rrx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rrxs r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 388: movs.rrx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rrxs r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 389: movs.rrx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rrxs r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 390: movs.rrx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rrxs r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 391: movs.rrx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rrxs r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 392: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 393: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 394: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 395: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 396: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 397: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 398: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 399: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 400: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 401: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 402: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 403: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 404: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 405: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 406: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 407: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 408: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 409: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 410: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 411: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 412: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 413: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 414: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 415: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 416: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 417: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 418: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 419: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 420: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 421: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 422: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 423: lsls.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 424: lsls.reg.n
    ldmia r10!, {r0, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 425: lsls.reg.n
    ldmia r10!, {r0, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 426: lsls.reg.n
    ldmia r10!, {r0, r2, r12}
    msr APSR_nzcvqg, r12
    lsls.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 427: lsl.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsl.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 428: lsl.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsl.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 429: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 430: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 431: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 432: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 433: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 434: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 435: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 436: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 437: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 438: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 439: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 440: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 441: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 442: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 443: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 444: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 445: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 446: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 447: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 448: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 449: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 450: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 451: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 452: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 453: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 454: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 455: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 456: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 457: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 458: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 459: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 460: lsrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 461: lsrs.reg.n
    ldmia r10!, {r0, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 462: lsrs.reg.n
    ldmia r10!, {r0, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 463: lsrs.reg.n
    ldmia r10!, {r0, r2, r12}
    msr APSR_nzcvqg, r12
    lsrs.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 464: lsr.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsr.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 465: lsr.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    lsr.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 466: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 467: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 468: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 469: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 470: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 471: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 472: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 473: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 474: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 475: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 476: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 477: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 478: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 479: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 480: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 481: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 482: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 483: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 484: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 485: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 486: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 487: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 488: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 489: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 490: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 491: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 492: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 493: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 494: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 495: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 496: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 497: asrs.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 498: asrs.reg.n
    ldmia r10!, {r0, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 499: asrs.reg.n
    ldmia r10!, {r0, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 500: asrs.reg.n
    ldmia r10!, {r0, r2, r12}
    msr APSR_nzcvqg, r12
    asrs.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 501: asr.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asr.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 502: asr.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    asr.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 503: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 504: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 505: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 506: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 507: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 508: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 509: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 510: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 511: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 512: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 513: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 514: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 515: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 516: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 517: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 518: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 519: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 520: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 521: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 522: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 523: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 524: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 525: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 526: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 527: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 528: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 529: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 530: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 531: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 532: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 533: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 534: rors.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    rors.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 535: rors.reg.n
    ldmia r10!, {r0, r2, r12}
    msr APSR_nzcvqg, r12
    rors.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 536: rors.reg.n
    ldmia r10!, {r0, r2, r12}
    msr APSR_nzcvqg, r12
    rors.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 537: rors.reg.n
    ldmia r10!, {r0, r2, r12}
    msr APSR_nzcvqg, r12
    rors.n r0, r0, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 538: ror.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ror.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 539: ror.reg
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ror.w r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 540: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, lsl #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 541: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, lsl #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 542: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 543: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 544: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, lsr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 545: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, lsr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 546: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 547: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 548: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 549: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 550: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 551: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 552: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 553: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 554: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, ror #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 555: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, ror #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 556: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 557: ands.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ands.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 558: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, lsl #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 559: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, lsl #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 560: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 561: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 562: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, lsr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 563: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, lsr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 564: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 565: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 566: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 567: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 568: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 569: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 570: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 571: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 572: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, ror #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 573: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, ror #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 574: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 575: orns.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orns.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 576: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, lsl #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 577: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, lsl #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 578: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 579: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 580: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, lsr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 581: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, lsr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 582: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 583: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 584: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 585: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 586: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 587: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 588: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 589: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 590: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, ror #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 591: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, ror #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 592: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 593: mvns.sr
    ldmia r10!, {r2, r12}
    msr APSR_nzcvqg, r12
    mvns.w r0, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 594: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, lsl #1
    mrs r12, APSR
    str r12, [r11], #4
@ 595: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, lsl #1
    mrs r12, APSR
    str r12, [r11], #4
@ 596: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, lsl #31
    mrs r12, APSR
    str r12, [r11], #4
@ 597: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, lsl #31
    mrs r12, APSR
    str r12, [r11], #4
@ 598: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, lsr #1
    mrs r12, APSR
    str r12, [r11], #4
@ 599: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, lsr #1
    mrs r12, APSR
    str r12, [r11], #4
@ 600: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, lsr #32
    mrs r12, APSR
    str r12, [r11], #4
@ 601: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, lsr #32
    mrs r12, APSR
    str r12, [r11], #4
@ 602: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, asr #31
    mrs r12, APSR
    str r12, [r11], #4
@ 603: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, asr #31
    mrs r12, APSR
    str r12, [r11], #4
@ 604: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, asr #32
    mrs r12, APSR
    str r12, [r11], #4
@ 605: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, asr #32
    mrs r12, APSR
    str r12, [r11], #4
@ 606: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, ror #1
    mrs r12, APSR
    str r12, [r11], #4
@ 607: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, ror #1
    mrs r12, APSR
    str r12, [r11], #4
@ 608: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, ror #31
    mrs r12, APSR
    str r12, [r11], #4
@ 609: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, ror #31
    mrs r12, APSR
    str r12, [r11], #4
@ 610: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, rrx
    mrs r12, APSR
    str r12, [r11], #4
@ 611: tst.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    tst.w r1, r2, rrx
    mrs r12, APSR
    str r12, [r11], #4
@ 612: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, lsl #1
    mrs r12, APSR
    str r12, [r11], #4
@ 613: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, lsl #1
    mrs r12, APSR
    str r12, [r11], #4
@ 614: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, lsl #31
    mrs r12, APSR
    str r12, [r11], #4
@ 615: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, lsl #31
    mrs r12, APSR
    str r12, [r11], #4
@ 616: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, lsr #1
    mrs r12, APSR
    str r12, [r11], #4
@ 617: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, lsr #1
    mrs r12, APSR
    str r12, [r11], #4
@ 618: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, lsr #32
    mrs r12, APSR
    str r12, [r11], #4
@ 619: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, lsr #32
    mrs r12, APSR
    str r12, [r11], #4
@ 620: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, asr #31
    mrs r12, APSR
    str r12, [r11], #4
@ 621: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, asr #31
    mrs r12, APSR
    str r12, [r11], #4
@ 622: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, asr #32
    mrs r12, APSR
    str r12, [r11], #4
@ 623: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, asr #32
    mrs r12, APSR
    str r12, [r11], #4
@ 624: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, ror #1
    mrs r12, APSR
    str r12, [r11], #4
@ 625: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, ror #1
    mrs r12, APSR
    str r12, [r11], #4
@ 626: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, ror #31
    mrs r12, APSR
    str r12, [r11], #4
@ 627: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, ror #31
    mrs r12, APSR
    str r12, [r11], #4
@ 628: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, rrx
    mrs r12, APSR
    str r12, [r11], #4
@ 629: teq.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    teq.w r1, r2, rrx
    mrs r12, APSR
    str r12, [r11], #4
@ 630: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, lsl #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 631: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, lsl #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 632: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 633: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 634: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, lsr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 635: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, lsr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 636: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 637: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 638: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 639: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 640: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 641: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 642: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 643: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 644: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, ror #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 645: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, ror #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 646: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 647: adds.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 648: orrs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 649: orrs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 650: orrs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 651: orrs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 652: orrs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 653: orrs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 654: orrs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 655: orrs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 656: orrs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 657: orrs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    orrs.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 658: eors.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 659: eors.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 660: eors.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 661: eors.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 662: eors.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 663: eors.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 664: eors.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 665: eors.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 666: eors.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 667: eors.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    eors.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 668: bics.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 669: bics.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 670: bics.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 671: bics.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 672: bics.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 673: bics.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 674: bics.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 675: bics.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 676: bics.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 677: bics.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    bics.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 678: subs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 679: subs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 680: subs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 681: subs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, r2, lsr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 682: subs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 683: subs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 684: subs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 685: subs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, r2, ror #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 686: subs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 687: subs.sr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, r2, rrx
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 688: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 689: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 690: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 691: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 692: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 693: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 694: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 695: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 696: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 697: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 698: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 699: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 700: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 701: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 702: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 703: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 704: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 705: ands.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ands r0, r1, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 706: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 707: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 708: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 709: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 710: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 711: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 712: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 713: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 714: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 715: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 716: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 717: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 718: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 719: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 720: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 721: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 722: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 723: orrs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orrs r0, r1, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 724: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 725: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 726: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 727: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 728: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 729: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 730: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 731: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 732: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 733: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 734: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 735: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 736: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 737: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 738: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 739: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 740: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 741: eors.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    eors r0, r1, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 742: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 743: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 744: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 745: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 746: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 747: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 748: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 749: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 750: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 751: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 752: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 753: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 754: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 755: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 756: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 757: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 758: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 759: bics.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    bics r0, r1, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 760: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 761: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 762: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 763: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 764: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 765: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 766: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 767: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 768: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 769: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 770: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 771: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 772: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 773: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 774: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 775: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 776: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 777: orns.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    orns r0, r1, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 778: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 779: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 780: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 781: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 782: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 783: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 784: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 785: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 786: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 787: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 788: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 789: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 790: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 791: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 792: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 793: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 794: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 795: movs.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    movs.w r0, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 796: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 797: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 798: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 799: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0x00ff00ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 800: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 801: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0xff00ff00
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 802: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 803: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 804: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 805: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 806: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 807: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0x7f800000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 808: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 809: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0x000003fc
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 810: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 811: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0xff000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 812: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 813: mvns.imm
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mvns.w r0, #0x00000100
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 814: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0x000000ff
    mrs r12, APSR
    str r12, [r11], #4
@ 815: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0x000000ff
    mrs r12, APSR
    str r12, [r11], #4
@ 816: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0x00ff00ff
    mrs r12, APSR
    str r12, [r11], #4
@ 817: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0x00ff00ff
    mrs r12, APSR
    str r12, [r11], #4
@ 818: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0xff00ff00
    mrs r12, APSR
    str r12, [r11], #4
@ 819: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0xff00ff00
    mrs r12, APSR
    str r12, [r11], #4
@ 820: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0xffffffff
    mrs r12, APSR
    str r12, [r11], #4
@ 821: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0xffffffff
    mrs r12, APSR
    str r12, [r11], #4
@ 822: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0x80000000
    mrs r12, APSR
    str r12, [r11], #4
@ 823: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0x80000000
    mrs r12, APSR
    str r12, [r11], #4
@ 824: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0x7f800000
    mrs r12, APSR
    str r12, [r11], #4
@ 825: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0x7f800000
    mrs r12, APSR
    str r12, [r11], #4
@ 826: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0x000003fc
    mrs r12, APSR
    str r12, [r11], #4
@ 827: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0x000003fc
    mrs r12, APSR
    str r12, [r11], #4
@ 828: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0xff000000
    mrs r12, APSR
    str r12, [r11], #4
@ 829: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0xff000000
    mrs r12, APSR
    str r12, [r11], #4
@ 830: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0x00000100
    mrs r12, APSR
    str r12, [r11], #4
@ 831: tst.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    tst r1, #0x00000100
    mrs r12, APSR
    str r12, [r11], #4
@ 832: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0x000000ff
    mrs r12, APSR
    str r12, [r11], #4
@ 833: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0x000000ff
    mrs r12, APSR
    str r12, [r11], #4
@ 834: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0x00ff00ff
    mrs r12, APSR
    str r12, [r11], #4
@ 835: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0x00ff00ff
    mrs r12, APSR
    str r12, [r11], #4
@ 836: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0xff00ff00
    mrs r12, APSR
    str r12, [r11], #4
@ 837: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0xff00ff00
    mrs r12, APSR
    str r12, [r11], #4
@ 838: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0xffffffff
    mrs r12, APSR
    str r12, [r11], #4
@ 839: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0xffffffff
    mrs r12, APSR
    str r12, [r11], #4
@ 840: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0x80000000
    mrs r12, APSR
    str r12, [r11], #4
@ 841: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0x80000000
    mrs r12, APSR
    str r12, [r11], #4
@ 842: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0x7f800000
    mrs r12, APSR
    str r12, [r11], #4
@ 843: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0x7f800000
    mrs r12, APSR
    str r12, [r11], #4
@ 844: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0x000003fc
    mrs r12, APSR
    str r12, [r11], #4
@ 845: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0x000003fc
    mrs r12, APSR
    str r12, [r11], #4
@ 846: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0xff000000
    mrs r12, APSR
    str r12, [r11], #4
@ 847: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0xff000000
    mrs r12, APSR
    str r12, [r11], #4
@ 848: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0x00000100
    mrs r12, APSR
    str r12, [r11], #4
@ 849: teq.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    teq r1, #0x00000100
    mrs r12, APSR
    str r12, [r11], #4
@ 850: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 851: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 852: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 853: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 854: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 855: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 856: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 857: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 858: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 859: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 860: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 861: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 862: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 863: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 864: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 865: adds.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.w r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 866: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 867: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 868: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 869: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 870: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 871: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 872: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 873: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 874: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 875: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 876: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 877: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 878: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 879: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 880: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 881: adcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adcs r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 882: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 883: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 884: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 885: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 886: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 887: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 888: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 889: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 890: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 891: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 892: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 893: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 894: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 895: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 896: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 897: subs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subs.w r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 898: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 899: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 900: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 901: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 902: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 903: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 904: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 905: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 906: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 907: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 908: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 909: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 910: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 911: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 912: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 913: sbcs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbcs r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 914: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 915: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 916: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 917: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0x00000001
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 918: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 919: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 920: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 921: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0x000000ff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 922: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 923: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 924: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 925: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0x80000000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 926: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 927: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 928: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 929: rsbs.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.w r0, r1, #0xffffffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 930: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0x00000001
    mrs r12, APSR
    str r12, [r11], #4
@ 931: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0x00000001
    mrs r12, APSR
    str r12, [r11], #4
@ 932: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0x00000001
    mrs r12, APSR
    str r12, [r11], #4
@ 933: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0x00000001
    mrs r12, APSR
    str r12, [r11], #4
@ 934: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0x000000ff
    mrs r12, APSR
    str r12, [r11], #4
@ 935: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0x000000ff
    mrs r12, APSR
    str r12, [r11], #4
@ 936: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0x000000ff
    mrs r12, APSR
    str r12, [r11], #4
@ 937: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0x000000ff
    mrs r12, APSR
    str r12, [r11], #4
@ 938: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0x80000000
    mrs r12, APSR
    str r12, [r11], #4
@ 939: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0x80000000
    mrs r12, APSR
    str r12, [r11], #4
@ 940: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0x80000000
    mrs r12, APSR
    str r12, [r11], #4
@ 941: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0x80000000
    mrs r12, APSR
    str r12, [r11], #4
@ 942: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0xffffffff
    mrs r12, APSR
    str r12, [r11], #4
@ 943: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0xffffffff
    mrs r12, APSR
    str r12, [r11], #4
@ 944: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0xffffffff
    mrs r12, APSR
    str r12, [r11], #4
@ 945: cmp.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmp.w r1, #0xffffffff
    mrs r12, APSR
    str r12, [r11], #4
@ 946: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0x00000001
    mrs r12, APSR
    str r12, [r11], #4
@ 947: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0x00000001
    mrs r12, APSR
    str r12, [r11], #4
@ 948: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0x00000001
    mrs r12, APSR
    str r12, [r11], #4
@ 949: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0x00000001
    mrs r12, APSR
    str r12, [r11], #4
@ 950: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0x000000ff
    mrs r12, APSR
    str r12, [r11], #4
@ 951: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0x000000ff
    mrs r12, APSR
    str r12, [r11], #4
@ 952: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0x000000ff
    mrs r12, APSR
    str r12, [r11], #4
@ 953: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0x000000ff
    mrs r12, APSR
    str r12, [r11], #4
@ 954: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0x80000000
    mrs r12, APSR
    str r12, [r11], #4
@ 955: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0x80000000
    mrs r12, APSR
    str r12, [r11], #4
@ 956: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0x80000000
    mrs r12, APSR
    str r12, [r11], #4
@ 957: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0x80000000
    mrs r12, APSR
    str r12, [r11], #4
@ 958: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0xffffffff
    mrs r12, APSR
    str r12, [r11], #4
@ 959: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0xffffffff
    mrs r12, APSR
    str r12, [r11], #4
@ 960: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0xffffffff
    mrs r12, APSR
    str r12, [r11], #4
@ 961: cmn.imm
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    cmn.w r1, #0xffffffff
    mrs r12, APSR
    str r12, [r11], #4
@ 962: addw
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    addw r0, r1, #4095
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 963: subw
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subw r0, r1, #4095
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 964: adds.imm8
    ldmia r10!, {r0, r12}
    msr APSR_nzcvqg, r12
    adds.n r0, #200
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 965: subs.imm8
    ldmia r10!, {r0, r12}
    msr APSR_nzcvqg, r12
    subs.n r0, #255
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 966: adds.imm3
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.n r0, r1, #7
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 967: rsbs.0
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.n r0, r1, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 968: addw
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    addw r0, r1, #4095
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 969: subw
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    subw r0, r1, #4095
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 970: adds.imm8
    ldmia r10!, {r0, r12}
    msr APSR_nzcvqg, r12
    adds.n r0, #200
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 971: subs.imm8
    ldmia r10!, {r0, r12}
    msr APSR_nzcvqg, r12
    subs.n r0, #255
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 972: adds.imm3
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    adds.n r0, r1, #7
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 973: rsbs.0
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.n r0, r1, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 974: rsbs.0
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.n r0, r1, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 975: rsbs.0
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rsbs.n r0, r1, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 976: mul.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    mul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 977: muls
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    muls.n r0, r1, r0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 978: mla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 979: mls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 980: umull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    umull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 981: smull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    smull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 982: umlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 983: smlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 984: umaal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umaal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 985: mul.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    mul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 986: muls
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    muls.n r0, r1, r0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 987: mla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 988: mls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 989: umull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    umull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 990: smull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    smull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 991: umlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 992: smlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 993: umaal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umaal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 994: mul.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    mul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 995: muls
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    muls.n r0, r1, r0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 996: mla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 997: mls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 998: umull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    umull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 999: smull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    smull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1000: umlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1001: smlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1002: umaal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umaal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1003: mul.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    mul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1004: muls
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    muls.n r0, r1, r0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1005: mla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1006: mls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1007: umull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    umull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1008: smull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    smull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1009: umlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1010: smlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1011: umaal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umaal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1012: mul.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    mul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1013: muls
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    muls.n r0, r1, r0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1014: mla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1015: mls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1016: umull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    umull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1017: smull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    smull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1018: umlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1019: smlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1020: umaal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umaal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1021: mul.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    mul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1022: muls
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    muls.n r0, r1, r0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1023: mla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1024: mls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1025: umull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    umull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1026: smull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    smull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1027: umlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1028: smlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1029: umaal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umaal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1030: mul.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    mul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1031: muls
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    muls.n r0, r1, r0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1032: mla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1033: mls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1034: umull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    umull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1035: smull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    smull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1036: umlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1037: smlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1038: umaal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umaal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1039: mul.w
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    mul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1040: muls
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    muls.n r0, r1, r0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1041: mla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1042: mls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    mls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1043: umull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    umull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1044: smull
    ldmia r10!, {r2, r3, r12}
    msr APSR_nzcvqg, r12
    smull r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1045: umlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1046: smlal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1047: umaal
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    umaal r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1048: sdiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sdiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1049: sdiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sdiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1050: sdiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sdiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1051: sdiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sdiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1052: sdiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sdiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1053: sdiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sdiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1054: sdiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sdiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1055: sdiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sdiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1056: sdiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sdiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1057: sdiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sdiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1058: sdiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sdiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1059: sdiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sdiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1060: sdiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sdiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1061: udiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    udiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1062: udiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    udiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1063: udiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    udiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1064: udiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    udiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1065: udiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    udiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1066: udiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    udiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1067: udiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    udiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1068: udiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    udiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1069: udiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    udiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1070: udiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    udiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1071: udiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    udiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1072: udiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    udiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1073: udiv
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    udiv r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1074: smulbb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulbb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1075: smulbb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulbb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1076: smulbb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulbb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1077: smulbb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulbb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1078: smulbb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulbb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1079: smulbb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulbb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1080: smlabb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlabb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1081: smlabb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlabb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1082: smlabb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlabb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1083: smlabb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlabb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1084: smlabb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlabb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1085: smlabb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlabb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1086: smlalbb
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlalbb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1087: smlalbb
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlalbb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1088: smlalbb
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlalbb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1089: smlalbb
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlalbb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1090: smulbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulbt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1091: smulbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulbt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1092: smulbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulbt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1093: smulbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulbt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1094: smulbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulbt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1095: smulbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulbt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1096: smlabt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlabt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1097: smlabt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlabt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1098: smlabt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlabt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1099: smlabt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlabt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1100: smlabt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlabt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1101: smlabt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlabt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1102: smlalbt
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlalbt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1103: smlalbt
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlalbt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1104: smlalbt
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlalbt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1105: smlalbt
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlalbt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1106: smultb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smultb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1107: smultb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smultb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1108: smultb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smultb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1109: smultb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smultb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1110: smultb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smultb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1111: smultb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smultb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1112: smlatb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlatb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1113: smlatb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlatb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1114: smlatb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlatb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1115: smlatb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlatb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1116: smlatb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlatb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1117: smlatb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlatb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1118: smlaltb
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlaltb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1119: smlaltb
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlaltb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1120: smlaltb
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlaltb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1121: smlaltb
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlaltb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1122: smultt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smultt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1123: smultt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smultt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1124: smultt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smultt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1125: smultt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smultt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1126: smultt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smultt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1127: smultt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smultt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1128: smlatt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlatt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1129: smlatt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlatt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1130: smlatt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlatt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1131: smlatt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlatt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1132: smlatt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlatt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1133: smlatt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlatt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1134: smlaltt
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlaltt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1135: smlaltt
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlaltt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1136: smlaltt
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlaltt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1137: smlaltt
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlaltt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1138: smulwb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulwb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1139: smlawb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlawb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1140: smulwb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulwb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1141: smlawb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlawb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1142: smulwb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulwb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1143: smlawb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlawb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1144: smulwb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulwb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1145: smlawb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlawb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1146: smulwb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulwb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1147: smlawb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlawb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1148: smulwb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulwb r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1149: smlawb
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlawb r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1150: smulwt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulwt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1151: smlawt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlawt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1152: smulwt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulwt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1153: smlawt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlawt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1154: smulwt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulwt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1155: smlawt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlawt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1156: smulwt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulwt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1157: smlawt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlawt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1158: smulwt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulwt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1159: smlawt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlawt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1160: smulwt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smulwt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1161: smlawt
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlawt r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1162: smuad
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smuad r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1163: smuad
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smuad r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1164: smuad
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smuad r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1165: smuad
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smuad r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1166: smuad
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smuad r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1167: smuad
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smuad r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1168: smuadx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smuadx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1169: smuadx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smuadx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1170: smuadx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smuadx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1171: smuadx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smuadx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1172: smuadx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smuadx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1173: smuadx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smuadx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1174: smusd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smusd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1175: smusd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smusd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1176: smusd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smusd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1177: smusd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smusd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1178: smusd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smusd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1179: smusd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smusd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1180: smusdx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smusdx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1181: smusdx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smusdx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1182: smusdx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smusdx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1183: smusdx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smusdx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1184: smusdx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smusdx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1185: smusdx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smusdx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1186: smlad
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlad r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1187: smlad
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlad r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1188: smlad
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlad r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1189: smlad
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlad r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1190: smlad
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlad r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1191: smlad
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlad r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1192: smladx
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smladx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1193: smladx
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smladx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1194: smladx
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smladx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1195: smladx
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smladx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1196: smladx
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smladx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1197: smladx
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smladx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1198: smlsd
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsd r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1199: smlsd
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsd r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1200: smlsd
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsd r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1201: smlsd
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsd r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1202: smlsd
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsd r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1203: smlsd
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsd r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1204: smlsdx
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsdx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1205: smlsdx
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsdx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1206: smlsdx
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsdx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1207: smlsdx
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsdx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1208: smlsdx
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsdx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1209: smlsdx
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsdx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1210: smlald
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlald r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1211: smlald
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlald r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1212: smlald
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlald r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1213: smlald
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlald r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1214: smlald
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlald r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1215: smlaldx
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlaldx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1216: smlaldx
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlaldx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1217: smlaldx
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlaldx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1218: smlaldx
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlaldx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1219: smlaldx
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlaldx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1220: smlsld
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsld r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1221: smlsld
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsld r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1222: smlsld
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsld r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1223: smlsld
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsld r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1224: smlsld
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsld r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1225: smlsldx
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsldx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1226: smlsldx
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsldx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1227: smlsldx
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsldx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1228: smlsldx
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsldx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1229: smlsldx
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smlsldx r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r1, r12}
@ 1230: smmul
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smmul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1231: smmul
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smmul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1232: smmul
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smmul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1233: smmul
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smmul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1234: smmul
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smmul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1235: smmul
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smmul r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1236: smmulr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smmulr r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1237: smmulr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smmulr r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1238: smmulr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smmulr r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1239: smmulr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smmulr r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1240: smmulr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smmulr r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1241: smmulr
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    smmulr r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1242: smmla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1243: smmla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1244: smmla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1245: smmla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1246: smmla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1247: smmla
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmla r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1248: smmlar
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmlar r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1249: smmlar
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmlar r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1250: smmlar
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmlar r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1251: smmlar
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmlar r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1252: smmlar
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmlar r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1253: smmlar
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmlar r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1254: smmls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1255: smmls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1256: smmls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1257: smmls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1258: smmls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1259: smmls
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmls r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1260: smmlsr
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmlsr r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1261: smmlsr
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmlsr r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1262: smmlsr
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmlsr r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1263: smmlsr
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmlsr r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1264: smmlsr
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmlsr r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1265: smmlsr
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    smmlsr r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1266: qadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1267: qadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1268: qadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1269: qadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1270: qadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1271: qadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1272: qadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1273: qadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1274: qsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1275: qsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1276: qsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1277: qsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1278: qsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1279: qsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1280: qsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1281: qsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1282: qdadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1283: qdadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1284: qdadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1285: qdadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1286: qdadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1287: qdadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1288: qdadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1289: qdadd
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdadd r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1290: qdsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1291: qdsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1292: qdsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1293: qdsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1294: qdsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1295: qdsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1296: qdsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1297: qdsub
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qdsub r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1298: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1299: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1300: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1301: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1302: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1303: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1304: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1305: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1306: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1307: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1308: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1309: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1310: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1311: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1312: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1313: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1314: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1315: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1316: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1317: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1318: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1319: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1320: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1321: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1322: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1323: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1324: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1325: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1326: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1327: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1328: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #32, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1329: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #32, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1330: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #32, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1331: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #32, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1332: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #32, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1333: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #32, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1334: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #32, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1335: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #32, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1336: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #32, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1337: ssat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #32, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1338: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1339: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1340: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1341: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1342: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1343: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1344: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1345: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1346: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1347: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1348: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1349: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1350: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1351: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1352: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1353: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1354: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1355: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1356: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1357: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1358: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1359: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1360: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1361: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1362: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1363: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1364: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1365: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1366: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1367: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1368: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #31, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1369: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #31, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1370: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #31, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1371: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #31, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1372: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #31, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1373: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #31, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1374: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #31, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1375: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #31, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1376: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #31, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1377: usat
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #31, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1378: ssat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1, lsl #4
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1379: usat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1, lsl #4
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1380: ssat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1, lsl #4
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1381: usat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1, lsl #4
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1382: ssat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1, lsl #4
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1383: usat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1, lsl #4
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1384: ssat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1, asr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1385: usat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1, asr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1386: ssat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1, asr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1387: usat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1, asr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1388: ssat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1, asr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1389: usat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1, asr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1390: ssat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1391: usat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1392: ssat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1393: usat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1394: ssat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1395: usat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1396: ssat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1397: usat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1398: ssat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1399: usat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1400: ssat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat r0, #16, r1, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1401: usat.sh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat r0, #16, r1, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1402: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1403: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1404: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1405: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1406: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1407: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #1, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1408: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1409: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1410: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1411: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1412: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1413: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1414: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1415: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1416: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1417: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1418: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1419: ssat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ssat16 r0, #16, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1420: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1421: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1422: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1423: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1424: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1425: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1426: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1427: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1428: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1429: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1430: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1431: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #8, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1432: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #15, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1433: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #15, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1434: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #15, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1435: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #15, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1436: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #15, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1437: usat16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    usat16 r0, #15, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1438: sadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1439: sadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1440: sadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1441: sadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1442: sadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1443: sadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1444: sadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1445: ssub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1446: ssub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1447: ssub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1448: ssub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1449: ssub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1450: ssub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1451: ssub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1452: sasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1453: sasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1454: sasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1455: sasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1456: sasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1457: sasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1458: sasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1459: ssax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1460: ssax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1461: ssax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1462: ssax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1463: ssax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1464: ssax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1465: ssax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1466: sadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1467: sadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1468: sadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1469: sadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1470: sadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1471: sadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1472: sadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1473: ssub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1474: ssub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1475: ssub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1476: ssub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1477: ssub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1478: ssub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1479: ssub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    ssub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1480: qadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1481: qadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1482: qadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1483: qadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1484: qadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1485: qadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1486: qadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1487: qsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1488: qsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1489: qsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1490: qsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1491: qsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1492: qsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1493: qsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1494: qasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1495: qasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1496: qasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1497: qasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1498: qasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1499: qasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1500: qasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1501: qsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1502: qsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1503: qsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1504: qsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1505: qsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1506: qsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1507: qsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1508: qadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1509: qadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1510: qadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1511: qadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1512: qadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1513: qadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1514: qadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1515: qsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1516: qsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1517: qsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1518: qsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1519: qsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1520: qsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1521: qsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    qsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1522: shadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1523: shadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1524: shadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1525: shadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1526: shadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1527: shadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1528: shadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1529: shsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1530: shsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1531: shsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1532: shsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1533: shsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1534: shsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1535: shsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1536: shasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1537: shasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1538: shasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1539: shasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1540: shasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1541: shasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1542: shasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1543: shsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1544: shsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1545: shsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1546: shsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1547: shsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1548: shsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1549: shsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1550: shadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1551: shadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1552: shadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1553: shadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1554: shadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1555: shadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1556: shadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1557: shsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1558: shsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1559: shsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1560: shsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1561: shsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1562: shsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1563: shsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    shsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1564: uadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1565: uadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1566: uadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1567: uadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1568: uadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1569: uadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1570: uadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1571: usub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1572: usub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1573: usub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1574: usub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1575: usub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1576: usub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1577: usub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1578: uasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1579: uasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1580: uasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1581: uasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1582: uasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1583: uasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1584: uasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1585: usax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1586: usax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1587: usax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1588: usax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1589: usax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1590: usax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1591: usax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1592: uadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1593: uadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1594: uadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1595: uadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1596: uadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1597: uadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1598: uadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1599: usub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1600: usub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1601: usub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1602: usub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1603: usub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1604: usub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1605: usub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1606: uqadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1607: uqadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1608: uqadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1609: uqadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1610: uqadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1611: uqadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1612: uqadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1613: uqsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1614: uqsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1615: uqsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1616: uqsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1617: uqsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1618: uqsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1619: uqsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1620: uqasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1621: uqasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1622: uqasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1623: uqasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1624: uqasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1625: uqasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1626: uqasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1627: uqsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1628: uqsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1629: uqsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1630: uqsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1631: uqsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1632: uqsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1633: uqsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1634: uqadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1635: uqadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1636: uqadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1637: uqadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1638: uqadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1639: uqadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1640: uqadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1641: uqsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1642: uqsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1643: uqsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1644: uqsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1645: uqsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1646: uqsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1647: uqsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uqsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1648: uhadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1649: uhadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1650: uhadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1651: uhadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1652: uhadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1653: uhadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1654: uhadd16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1655: uhsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1656: uhsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1657: uhsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1658: uhsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1659: uhsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1660: uhsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1661: uhsub16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1662: uhasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1663: uhasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1664: uhasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1665: uhasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1666: uhasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1667: uhasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1668: uhasx
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhasx r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1669: uhsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1670: uhsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1671: uhsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1672: uhsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1673: uhsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1674: uhsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1675: uhsax
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsax r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1676: uhadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1677: uhadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1678: uhadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1679: uhadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1680: uhadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1681: uhadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1682: uhadd8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhadd8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1683: uhsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1684: uhsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1685: uhsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1686: uhsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1687: uhsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1688: uhsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1689: uhsub8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uhsub8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1690: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1691: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1692: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1693: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1694: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1695: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1696: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1697: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1698: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1699: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1700: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1701: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1702: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1703: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1704: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1705: sel
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sel r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1706: usad8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usad8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1707: usada8
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    usada8 r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1708: usad8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usad8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1709: usada8
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    usada8 r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1710: usad8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usad8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1711: usada8
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    usada8 r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1712: usad8
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    usad8 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1713: usada8
    ldmia r10!, {r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    usada8 r0, r1, r2, r3
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1714: pkhbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhbt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1715: pkhbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhbt r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1716: pkhbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhbt r0, r1, r2, lsl #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1717: pkhbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhbt r0, r1, r2, lsl #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1718: pkhbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhbt r0, r1, r2, lsl #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1719: pkhbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhbt r0, r1, r2, lsl #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1720: pkhbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhbt r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1721: pkhbt
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhbt r0, r1, r2, lsl #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1722: pkhtb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhtb r0, r1, r2, asr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1723: pkhtb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhtb r0, r1, r2, asr #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1724: pkhtb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhtb r0, r1, r2, asr #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1725: pkhtb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhtb r0, r1, r2, asr #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1726: pkhtb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhtb r0, r1, r2, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1727: pkhtb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhtb r0, r1, r2, asr #31
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1728: pkhtb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhtb r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1729: pkhtb
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    pkhtb r0, r1, r2, asr #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1730: sxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1731: sxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1732: sxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb.w r0, r1, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1733: sxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb.w r0, r1, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1734: sxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb.w r0, r1, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1735: sxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb.w r0, r1, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1736: sxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb.w r0, r1, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1737: sxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb.w r0, r1, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1738: sxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxth.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1739: sxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxth.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1740: sxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxth.w r0, r1, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1741: sxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxth.w r0, r1, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1742: sxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxth.w r0, r1, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1743: sxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxth.w r0, r1, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1744: sxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxth.w r0, r1, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1745: sxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxth.w r0, r1, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1746: uxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1747: uxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1748: uxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb.w r0, r1, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1749: uxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb.w r0, r1, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1750: uxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb.w r0, r1, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1751: uxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb.w r0, r1, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1752: uxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb.w r0, r1, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1753: uxtb
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb.w r0, r1, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1754: uxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxth.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1755: uxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxth.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1756: uxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxth.w r0, r1, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1757: uxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxth.w r0, r1, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1758: uxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxth.w r0, r1, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1759: uxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxth.w r0, r1, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1760: uxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxth.w r0, r1, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1761: uxth
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxth.w r0, r1, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1762: sxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb16 r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1763: sxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb16 r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1764: sxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb16 r0, r1, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1765: sxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb16 r0, r1, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1766: sxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb16 r0, r1, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1767: sxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb16 r0, r1, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1768: sxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb16 r0, r1, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1769: sxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sxtb16 r0, r1, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1770: uxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb16 r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1771: uxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb16 r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1772: uxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb16 r0, r1, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1773: uxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb16 r0, r1, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1774: uxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb16 r0, r1, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1775: uxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb16 r0, r1, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1776: uxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb16 r0, r1, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1777: uxtb16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    uxtb16 r0, r1, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1778: sxtab
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sxtab r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1779: sxtab
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sxtab r0, r1, r2, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1780: sxtab
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sxtab r0, r1, r2, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1781: sxtab
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sxtab r0, r1, r2, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1782: sxtah
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sxtah r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1783: sxtah
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sxtah r0, r1, r2, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1784: sxtah
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sxtah r0, r1, r2, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1785: sxtah
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sxtah r0, r1, r2, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1786: uxtab
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uxtab r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1787: uxtab
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uxtab r0, r1, r2, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1788: uxtab
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uxtab r0, r1, r2, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1789: uxtab
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uxtab r0, r1, r2, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1790: uxtah
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uxtah r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1791: uxtah
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uxtah r0, r1, r2, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1792: uxtah
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uxtah r0, r1, r2, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1793: uxtah
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uxtah r0, r1, r2, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1794: sxtab16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sxtab16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1795: sxtab16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sxtab16 r0, r1, r2, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1796: sxtab16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sxtab16 r0, r1, r2, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1797: sxtab16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    sxtab16 r0, r1, r2, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1798: uxtab16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uxtab16 r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1799: uxtab16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uxtab16 r0, r1, r2, ror #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1800: uxtab16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uxtab16 r0, r1, r2, ror #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1801: uxtab16
    ldmia r10!, {r1, r2, r12}
    msr APSR_nzcvqg, r12
    uxtab16 r0, r1, r2, ror #24
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1802: clz
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    clz r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1803: clz
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    clz r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1804: clz
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    clz r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1805: clz
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    clz r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1806: clz
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    clz r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1807: clz
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    clz r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1808: rbit
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rbit r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1809: rbit
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rbit r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1810: rbit
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rbit r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1811: rbit
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rbit r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1812: rev
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rev.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1813: rev
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rev.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1814: rev
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rev.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1815: rev
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rev.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1816: rev16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rev16.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1817: rev16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rev16.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1818: rev16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rev16.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1819: rev16
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    rev16.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1820: revsh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    revsh.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1821: revsh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    revsh.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1822: revsh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    revsh.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1823: revsh
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    revsh.w r0, r1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1824: bfi
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    bfi r0, r1, #0, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1825: bfi
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    bfi r0, r1, #0, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1826: bfi
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    bfi r0, r1, #0, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1827: bfi
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    bfi r0, r1, #0, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1828: bfi
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    bfi r0, r1, #31, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1829: bfi
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    bfi r0, r1, #31, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1830: bfi
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    bfi r0, r1, #8, #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1831: bfi
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    bfi r0, r1, #8, #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1832: bfi
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    bfi r0, r1, #4, #4
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1833: bfi
    ldmia r10!, {r0, r1, r12}
    msr APSR_nzcvqg, r12
    bfi r0, r1, #4, #4
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1834: bfc
    ldmia r10!, {r0, r12}
    msr APSR_nzcvqg, r12
    bfc r0, #0, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1835: bfc
    ldmia r10!, {r0, r12}
    msr APSR_nzcvqg, r12
    bfc r0, #31, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1836: bfc
    ldmia r10!, {r0, r12}
    msr APSR_nzcvqg, r12
    bfc r0, #0, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1837: bfc
    ldmia r10!, {r0, r12}
    msr APSR_nzcvqg, r12
    bfc r0, #8, #8
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1838: ubfx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ubfx r0, r1, #0, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1839: sbfx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbfx r0, r1, #0, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1840: ubfx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ubfx r0, r1, #0, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1841: sbfx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbfx r0, r1, #0, #32
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1842: ubfx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ubfx r0, r1, #31, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1843: sbfx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbfx r0, r1, #31, #1
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1844: ubfx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ubfx r0, r1, #15, #2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1845: sbfx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbfx r0, r1, #15, #2
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1846: ubfx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ubfx r0, r1, #8, #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1847: sbfx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbfx r0, r1, #8, #16
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1848: ubfx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    ubfx r0, r1, #4, #12
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1849: sbfx
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    sbfx r0, r1, #4, #12
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1850: movw
    ldmia r10!, {r0, r12}
    msr APSR_nzcvqg, r12
    movw r0, #0xffff
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1851: movw
    ldmia r10!, {r0, r12}
    msr APSR_nzcvqg, r12
    movw r0, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1852: movt
    ldmia r10!, {r0, r12}
    msr APSR_nzcvqg, r12
    movt r0, #0x8000
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1853: movt
    ldmia r10!, {r0, r12}
    msr APSR_nzcvqg, r12
    movt r0, #0
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ scratch[0..15] = wzorzec
    ldmia r10!, {r0-r7}
    stmia r9, {r0-r7}
    ldmia r10!, {r0-r7}
    add r12, r9, #32
    stmia r12, {r0-r7}
@ 1854: ldrb
    ldrb r0, [r9, #0]
    str r0, [r11], #4
@ 1855: ldrsb
    ldrsb r0, [r9, #0]
    str r0, [r11], #4
@ 1856: ldrb
    ldrb r0, [r9, #1]
    str r0, [r11], #4
@ 1857: ldrsb
    ldrsb r0, [r9, #1]
    str r0, [r11], #4
@ 1858: ldrb
    ldrb r0, [r9, #2]
    str r0, [r11], #4
@ 1859: ldrsb
    ldrsb r0, [r9, #2]
    str r0, [r11], #4
@ 1860: ldrb
    ldrb r0, [r9, #3]
    str r0, [r11], #4
@ 1861: ldrsb
    ldrsb r0, [r9, #3]
    str r0, [r11], #4
@ 1862: ldrb
    ldrb r0, [r9, #4]
    str r0, [r11], #4
@ 1863: ldrsb
    ldrsb r0, [r9, #4]
    str r0, [r11], #4
@ 1864: ldrb
    ldrb r0, [r9, #5]
    str r0, [r11], #4
@ 1865: ldrsb
    ldrsb r0, [r9, #5]
    str r0, [r11], #4
@ 1866: ldrb
    ldrb r0, [r9, #6]
    str r0, [r11], #4
@ 1867: ldrsb
    ldrsb r0, [r9, #6]
    str r0, [r11], #4
@ 1868: ldrb
    ldrb r0, [r9, #7]
    str r0, [r11], #4
@ 1869: ldrsb
    ldrsb r0, [r9, #7]
    str r0, [r11], #4
@ 1870: ldrh
    ldrh r0, [r9, #0]
    str r0, [r11], #4
@ 1871: ldrsh
    ldrsh r0, [r9, #0]
    str r0, [r11], #4
@ 1872: ldrh
    ldrh r0, [r9, #1]
    str r0, [r11], #4
@ 1873: ldrsh
    ldrsh r0, [r9, #1]
    str r0, [r11], #4
@ 1874: ldrh
    ldrh r0, [r9, #2]
    str r0, [r11], #4
@ 1875: ldrsh
    ldrsh r0, [r9, #2]
    str r0, [r11], #4
@ 1876: ldrh
    ldrh r0, [r9, #3]
    str r0, [r11], #4
@ 1877: ldrsh
    ldrsh r0, [r9, #3]
    str r0, [r11], #4
@ 1878: ldrh
    ldrh r0, [r9, #6]
    str r0, [r11], #4
@ 1879: ldrsh
    ldrsh r0, [r9, #6]
    str r0, [r11], #4
@ 1880: ldrh
    ldrh r0, [r9, #7]
    str r0, [r11], #4
@ 1881: ldrsh
    ldrsh r0, [r9, #7]
    str r0, [r11], #4
@ 1882: ldr
    ldr r0, [r9, #0]
    str r0, [r11], #4
@ 1883: ldr
    ldr r0, [r9, #1]
    str r0, [r11], #4
@ 1884: ldr
    ldr r0, [r9, #2]
    str r0, [r11], #4
@ 1885: ldr
    ldr r0, [r9, #3]
    str r0, [r11], #4
@ 1886: ldr
    ldr r0, [r9, #5]
    str r0, [r11], #4
@ 1887: ldr
    ldr r0, [r9, #7]
    str r0, [r11], #4
@ 1888: ldr.reg
    ldr r2, [r10], #4
    ldr r0, [r9, r2, lsl #2]
    str r0, [r11], #4
@ 1889: ldrh.reg
    ldr r2, [r10], #4
    ldrh r0, [r9, r2, lsl #1]
    str r0, [r11], #4
@ 1890: ldrsb.reg
    ldr r2, [r10], #4
    ldrsb r0, [r9, r2]
    str r0, [r11], #4
@ 1891: ldrsh.reg
    ldr r2, [r10], #4
    ldrsh r0, [r9, r2, lsl #3]
    str r0, [r11], #4
@ 1892: ldr.wb
    add r1, r9, #8
    ldr r0, [r1, #4]!
    sub r1, r1, r9
    stmia r11!, {r0, r1}
@ 1893: ldr.wb
    add r1, r9, #8
    ldr r0, [r1], #-4
    sub r1, r1, r9
    stmia r11!, {r0, r1}
@ 1894: ldrb.wb
    add r1, r9, #8
    ldrb r0, [r1, #-3]!
    sub r1, r1, r9
    stmia r11!, {r0, r1}
@ 1895: ldrsb.wb
    add r1, r9, #8
    ldrsb r0, [r1], #3
    sub r1, r1, r9
    stmia r11!, {r0, r1}
@ 1896: ldrsh.wb
    add r1, r9, #8
    ldrsh r0, [r1, #-2]!
    sub r1, r1, r9
    stmia r11!, {r0, r1}
@ 1897: ldrh.wb
    add r1, r9, #8
    ldrh r0, [r1], #255
    sub r1, r1, r9
    stmia r11!, {r0, r1}
@ 1898: ldr.wb
    add r1, r9, #8
    ldr r0, [r1, #-8]!
    sub r1, r1, r9
    stmia r11!, {r0, r1}
@ 1899: ldrt
    ldrt r0, [r9, #4]
    str r0, [r11], #4
@ 1900: ldrd
    ldrd r0, r1, [r9, #8]
    stmia r11!, {r0, r1}
@ 1901: ldrd.wb
    add r2, r9, #16
    ldrd r0, r1, [r2, #-8]!
    sub r2, r2, r9
    stmia r11!, {r0, r1, r2}
@ 1902: ldrd.post
    add r2, r9, #16
    ldrd r0, r1, [r2], #8
    sub r2, r2, r9
    stmia r11!, {r0, r1, r2}
@ 1903: ldm.wb
    mov r8, r9
    ldmia r8!, {r0-r3}
    sub r8, r8, r9
    stmia r11!, {r0, r1, r2, r3, r8}
@ 1904: ldmdb.wb
    add r8, r9, #32
    ldmdb r8!, {r0, r2, r4}
    sub r8, r8, r9
    stmia r11!, {r0, r2, r4, r8}
@ 1905: ldm
    add r8, r9, #4
    ldmia r8, {r1, r5, r7}
    stmia r11!, {r1, r5, r7}
@ scratch[0..15] = wzorzec
    ldmia r10!, {r0-r7}
    stmia r9, {r0-r7}
    ldmia r10!, {r0-r7}
    add r12, r9, #32
    stmia r12, {r0-r7}
@ 1906: str.u1
    ldr r1, [r10], #4
    str r1, [r9, #1]
    ldmia r9, {r4-r6}
    stmia r11!, {r4, r5, r6}
@ scratch[0..15] = wzorzec
    ldmia r10!, {r0-r7}
    stmia r9, {r0-r7}
    ldmia r10!, {r0-r7}
    add r12, r9, #32
    stmia r12, {r0-r7}
@ 1907: str.u3
    ldr r1, [r10], #4
    str r1, [r9, #3]
    ldmia r9, {r4-r6}
    stmia r11!, {r4, r5, r6}
@ scratch[0..15] = wzorzec
    ldmia r10!, {r0-r7}
    stmia r9, {r0-r7}
    ldmia r10!, {r0-r7}
    add r12, r9, #32
    stmia r12, {r0-r7}
@ 1908: strh.u3
    ldr r1, [r10], #4
    strh r1, [r9, #3]
    ldmia r9, {r4-r6}
    stmia r11!, {r4, r5, r6}
@ scratch[0..15] = wzorzec
    ldmia r10!, {r0-r7}
    stmia r9, {r0-r7}
    ldmia r10!, {r0-r7}
    add r12, r9, #32
    stmia r12, {r0-r7}
@ 1909: strh.u1
    ldr r1, [r10], #4
    strh r1, [r9, #1]
    ldmia r9, {r4-r6}
    stmia r11!, {r4, r5, r6}
@ scratch[0..15] = wzorzec
    ldmia r10!, {r0-r7}
    stmia r9, {r0-r7}
    ldmia r10!, {r0-r7}
    add r12, r9, #32
    stmia r12, {r0-r7}
@ 1910: strb
    ldr r1, [r10], #4
    strb r1, [r9, #6]
    ldmia r9, {r4-r6}
    stmia r11!, {r4, r5, r6}
@ scratch[0..15] = wzorzec
    ldmia r10!, {r0-r7}
    stmia r9, {r0-r7}
    ldmia r10!, {r0-r7}
    add r12, r9, #32
    stmia r12, {r0-r7}
@ 1911: strd
    ldmia r10!, {r1, r2}
    strd r1, r2, [r9, #0]
    ldmia r9, {r4-r6}
    stmia r11!, {r4, r5, r6}
@ scratch[0..15] = wzorzec
    ldmia r10!, {r0-r7}
    stmia r9, {r0-r7}
    ldmia r10!, {r0-r7}
    add r12, r9, #32
    stmia r12, {r0-r7}
@ 1912: str.wb
    ldr r1, [r10], #4
    add r2, r9, #4
    str r1, [r2, #4]!
    strb r1, [r2], #-7
    sub r2, r2, r9
    ldmia r9, {r4-r6}
    stmia r11!, {r2, r4, r5, r6}
@ scratch[0..15] = wzorzec
    ldmia r10!, {r0-r7}
    stmia r9, {r0-r7}
    ldmia r10!, {r0-r7}
    add r12, r9, #32
    stmia r12, {r0-r7}
@ 1913: strd.wb
    ldmia r10!, {r1, r2}
    add r3, r9, #8
    strd r1, r2, [r3, #-8]!
    sub r3, r3, r9
    ldmia r9, {r4-r6}
    stmia r11!, {r3, r4, r5, r6}
@ scratch[0..15] = wzorzec
    ldmia r10!, {r0-r7}
    stmia r9, {r0-r7}
    ldmia r10!, {r0-r7}
    add r12, r9, #32
    stmia r12, {r0-r7}
@ 1914: stm.wb
    ldmia r10!, {r1, r2, r3}
    mov r8, r9
    stmia r8!, {r1-r3}
    sub r8, r8, r9
    ldmia r9, {r4-r6}
    stmia r11!, {r4, r5, r6, r8}
@ scratch[0..15] = wzorzec
    ldmia r10!, {r0-r7}
    stmia r9, {r0-r7}
    ldmia r10!, {r0-r7}
    add r12, r9, #32
    stmia r12, {r0-r7}
@ 1915: stmdb.wb
    ldmia r10!, {r1, r3}
    add r8, r9, #12
    stmdb r8!, {r1, r3}
    sub r8, r8, r9
    ldmia r9, {r4-r6}
    stmia r11!, {r4, r5, r6, r8}
@ scratch[0..15] = wzorzec
    ldmia r10!, {r0-r7}
    stmia r9, {r0-r7}
    ldmia r10!, {r0-r7}
    add r12, r9, #32
    stmia r12, {r0-r7}
@ 1916: strex
    ldr r2, [r10], #4
    ldrex r0, [r9, #4]
    strex r1, r2, [r9, #4]
    ldr r3, [r9, #4]
    stmia r11!, {r0, r1, r3}
@ 1917: strex.clrex
    ldr r2, [r10], #4
    ldrex r0, [r9, #8]
    clrex
    strex r1, r2, [r9, #8]
    ldr r3, [r9, #8]
    stmia r11!, {r0, r1, r3}
@ 1918: strex.twice
    ldr r2, [r10], #4
    ldrex r0, [r9, #12]
    strex r1, r2, [r9, #12]
    strex r4, r2, [r9, #12]
    ldr r3, [r9, #12]
    stmia r11!, {r0, r1, r3, r4}
@ 1919: strexb
    ldr r2, [r10], #4
    add r5, r9, #17
    ldrexb r0, [r5]
    strexb r1, r2, [r5]
    ldr r3, [r9, #16]
    stmia r11!, {r0, r1, r3}
@ 1920: strexh
    ldr r2, [r10], #4
    add r5, r9, #22
    ldrexh r0, [r5]
    strexh r1, r2, [r5]
    ldr r3, [r9, #20]
    stmia r11!, {r0, r1, r3}
@ 1921: tbb
    ldr r1, [r10], #4
    mov.w r0, #0
    tbb [pc, r1]
.Lf1:
.byte (.Lf2-.Lf1)/2, (.Lf3-.Lf1)/2, (.Lf4-.Lf1)/2
.balign 2
.Lf2:
    add.w r0, r0, #1
    b.w .Lf5
.Lf3:
    add.w r0, r0, #2
    b.w .Lf5
.Lf4:
    add.w r0, r0, #3
.Lf5:
    str r0, [r11], #4
@ 1922: tbb
    ldr r1, [r10], #4
    mov.w r0, #0
    tbb [pc, r1]
.Lf6:
.byte (.Lf7-.Lf6)/2, (.Lf8-.Lf6)/2, (.Lf9-.Lf6)/2
.balign 2
.Lf7:
    add.w r0, r0, #1
    b.w .Lf10
.Lf8:
    add.w r0, r0, #2
    b.w .Lf10
.Lf9:
    add.w r0, r0, #3
.Lf10:
    str r0, [r11], #4
@ 1923: tbb
    ldr r1, [r10], #4
    mov.w r0, #0
    tbb [pc, r1]
.Lf11:
.byte (.Lf12-.Lf11)/2, (.Lf13-.Lf11)/2, (.Lf14-.Lf11)/2
.balign 2
.Lf12:
    add.w r0, r0, #1
    b.w .Lf15
.Lf13:
    add.w r0, r0, #2
    b.w .Lf15
.Lf14:
    add.w r0, r0, #3
.Lf15:
    str r0, [r11], #4
@ 1924: tbh
    ldr r1, [r10], #4
    mov.w r0, #0
    tbh [pc, r1, lsl #1]
.Lf16:
.hword (.Lf17-.Lf16)/2, (.Lf18-.Lf16)/2, (.Lf19-.Lf16)/2
.balign 2
.Lf17:
    add.w r0, r0, #1
    b.w .Lf20
.Lf18:
    add.w r0, r0, #2
    b.w .Lf20
.Lf19:
    add.w r0, r0, #3
.Lf20:
    str r0, [r11], #4
@ 1925: tbh
    ldr r1, [r10], #4
    mov.w r0, #0
    tbh [pc, r1, lsl #1]
.Lf21:
.hword (.Lf22-.Lf21)/2, (.Lf23-.Lf21)/2, (.Lf24-.Lf21)/2
.balign 2
.Lf22:
    add.w r0, r0, #1
    b.w .Lf25
.Lf23:
    add.w r0, r0, #2
    b.w .Lf25
.Lf24:
    add.w r0, r0, #3
.Lf25:
    str r0, [r11], #4
@ 1926: tbh
    ldr r1, [r10], #4
    mov.w r0, #0
    tbh [pc, r1, lsl #1]
.Lf26:
.hword (.Lf27-.Lf26)/2, (.Lf28-.Lf26)/2, (.Lf29-.Lf26)/2
.balign 2
.Lf27:
    add.w r0, r0, #1
    b.w .Lf30
.Lf28:
    add.w r0, r0, #2
    b.w .Lf30
.Lf29:
    add.w r0, r0, #3
.Lf30:
    str r0, [r11], #4
@ 1927: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1928: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1929: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1930: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1931: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1932: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1933: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1934: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1935: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1936: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1937: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1938: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1939: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1940: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1941: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1942: it.cond
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    it eq
    orreq r0, r0, #1
    it ne
    orrne r0, r0, #2
    it cs
    orrcs r0, r0, #4
    it cc
    orrcc r0, r0, #8
    it mi
    orrmi r0, r0, #16
    it pl
    orrpl r0, r0, #32
    it vs
    orrvs r0, r0, #64
    it vc
    orrvc r0, r0, #128
    it hi
    orrhi r0, r0, #256
    it ls
    orrls r0, r0, #512
    it ge
    orrge r0, r0, #1024
    it lt
    orrlt r0, r0, #2048
    it gt
    orrgt r0, r0, #4096
    it le
    orrle r0, r0, #8192
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1943: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf31
    orr.w r0, r0, #1
.Lf31:
    beq.w .Lf32
    orr.w r0, r0, #65536
.Lf32:
    bne.n .Lf33
    orr.w r0, r0, #2
.Lf33:
    bne.w .Lf34
    orr.w r0, r0, #131072
.Lf34:
    bcs.n .Lf35
    orr.w r0, r0, #4
.Lf35:
    bcs.w .Lf36
    orr.w r0, r0, #262144
.Lf36:
    bcc.n .Lf37
    orr.w r0, r0, #8
.Lf37:
    bcc.w .Lf38
    orr.w r0, r0, #524288
.Lf38:
    bmi.n .Lf39
    orr.w r0, r0, #16
.Lf39:
    bmi.w .Lf40
    orr.w r0, r0, #1048576
.Lf40:
    bpl.n .Lf41
    orr.w r0, r0, #32
.Lf41:
    bpl.w .Lf42
    orr.w r0, r0, #2097152
.Lf42:
    bvs.n .Lf43
    orr.w r0, r0, #64
.Lf43:
    bvs.w .Lf44
    orr.w r0, r0, #4194304
.Lf44:
    bvc.n .Lf45
    orr.w r0, r0, #128
.Lf45:
    bvc.w .Lf46
    orr.w r0, r0, #8388608
.Lf46:
    bhi.n .Lf47
    orr.w r0, r0, #256
.Lf47:
    bhi.w .Lf48
    orr.w r0, r0, #16777216
.Lf48:
    bls.n .Lf49
    orr.w r0, r0, #512
.Lf49:
    bls.w .Lf50
    orr.w r0, r0, #33554432
.Lf50:
    bge.n .Lf51
    orr.w r0, r0, #1024
.Lf51:
    bge.w .Lf52
    orr.w r0, r0, #67108864
.Lf52:
    blt.n .Lf53
    orr.w r0, r0, #2048
.Lf53:
    blt.w .Lf54
    orr.w r0, r0, #134217728
.Lf54:
    bgt.n .Lf55
    orr.w r0, r0, #4096
.Lf55:
    bgt.w .Lf56
    orr.w r0, r0, #268435456
.Lf56:
    ble.n .Lf57
    orr.w r0, r0, #8192
.Lf57:
    ble.w .Lf58
    orr.w r0, r0, #536870912
.Lf58:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1944: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf59
    orr.w r0, r0, #1
.Lf59:
    beq.w .Lf60
    orr.w r0, r0, #65536
.Lf60:
    bne.n .Lf61
    orr.w r0, r0, #2
.Lf61:
    bne.w .Lf62
    orr.w r0, r0, #131072
.Lf62:
    bcs.n .Lf63
    orr.w r0, r0, #4
.Lf63:
    bcs.w .Lf64
    orr.w r0, r0, #262144
.Lf64:
    bcc.n .Lf65
    orr.w r0, r0, #8
.Lf65:
    bcc.w .Lf66
    orr.w r0, r0, #524288
.Lf66:
    bmi.n .Lf67
    orr.w r0, r0, #16
.Lf67:
    bmi.w .Lf68
    orr.w r0, r0, #1048576
.Lf68:
    bpl.n .Lf69
    orr.w r0, r0, #32
.Lf69:
    bpl.w .Lf70
    orr.w r0, r0, #2097152
.Lf70:
    bvs.n .Lf71
    orr.w r0, r0, #64
.Lf71:
    bvs.w .Lf72
    orr.w r0, r0, #4194304
.Lf72:
    bvc.n .Lf73
    orr.w r0, r0, #128
.Lf73:
    bvc.w .Lf74
    orr.w r0, r0, #8388608
.Lf74:
    bhi.n .Lf75
    orr.w r0, r0, #256
.Lf75:
    bhi.w .Lf76
    orr.w r0, r0, #16777216
.Lf76:
    bls.n .Lf77
    orr.w r0, r0, #512
.Lf77:
    bls.w .Lf78
    orr.w r0, r0, #33554432
.Lf78:
    bge.n .Lf79
    orr.w r0, r0, #1024
.Lf79:
    bge.w .Lf80
    orr.w r0, r0, #67108864
.Lf80:
    blt.n .Lf81
    orr.w r0, r0, #2048
.Lf81:
    blt.w .Lf82
    orr.w r0, r0, #134217728
.Lf82:
    bgt.n .Lf83
    orr.w r0, r0, #4096
.Lf83:
    bgt.w .Lf84
    orr.w r0, r0, #268435456
.Lf84:
    ble.n .Lf85
    orr.w r0, r0, #8192
.Lf85:
    ble.w .Lf86
    orr.w r0, r0, #536870912
.Lf86:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1945: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf87
    orr.w r0, r0, #1
.Lf87:
    beq.w .Lf88
    orr.w r0, r0, #65536
.Lf88:
    bne.n .Lf89
    orr.w r0, r0, #2
.Lf89:
    bne.w .Lf90
    orr.w r0, r0, #131072
.Lf90:
    bcs.n .Lf91
    orr.w r0, r0, #4
.Lf91:
    bcs.w .Lf92
    orr.w r0, r0, #262144
.Lf92:
    bcc.n .Lf93
    orr.w r0, r0, #8
.Lf93:
    bcc.w .Lf94
    orr.w r0, r0, #524288
.Lf94:
    bmi.n .Lf95
    orr.w r0, r0, #16
.Lf95:
    bmi.w .Lf96
    orr.w r0, r0, #1048576
.Lf96:
    bpl.n .Lf97
    orr.w r0, r0, #32
.Lf97:
    bpl.w .Lf98
    orr.w r0, r0, #2097152
.Lf98:
    bvs.n .Lf99
    orr.w r0, r0, #64
.Lf99:
    bvs.w .Lf100
    orr.w r0, r0, #4194304
.Lf100:
    bvc.n .Lf101
    orr.w r0, r0, #128
.Lf101:
    bvc.w .Lf102
    orr.w r0, r0, #8388608
.Lf102:
    bhi.n .Lf103
    orr.w r0, r0, #256
.Lf103:
    bhi.w .Lf104
    orr.w r0, r0, #16777216
.Lf104:
    bls.n .Lf105
    orr.w r0, r0, #512
.Lf105:
    bls.w .Lf106
    orr.w r0, r0, #33554432
.Lf106:
    bge.n .Lf107
    orr.w r0, r0, #1024
.Lf107:
    bge.w .Lf108
    orr.w r0, r0, #67108864
.Lf108:
    blt.n .Lf109
    orr.w r0, r0, #2048
.Lf109:
    blt.w .Lf110
    orr.w r0, r0, #134217728
.Lf110:
    bgt.n .Lf111
    orr.w r0, r0, #4096
.Lf111:
    bgt.w .Lf112
    orr.w r0, r0, #268435456
.Lf112:
    ble.n .Lf113
    orr.w r0, r0, #8192
.Lf113:
    ble.w .Lf114
    orr.w r0, r0, #536870912
.Lf114:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1946: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf115
    orr.w r0, r0, #1
.Lf115:
    beq.w .Lf116
    orr.w r0, r0, #65536
.Lf116:
    bne.n .Lf117
    orr.w r0, r0, #2
.Lf117:
    bne.w .Lf118
    orr.w r0, r0, #131072
.Lf118:
    bcs.n .Lf119
    orr.w r0, r0, #4
.Lf119:
    bcs.w .Lf120
    orr.w r0, r0, #262144
.Lf120:
    bcc.n .Lf121
    orr.w r0, r0, #8
.Lf121:
    bcc.w .Lf122
    orr.w r0, r0, #524288
.Lf122:
    bmi.n .Lf123
    orr.w r0, r0, #16
.Lf123:
    bmi.w .Lf124
    orr.w r0, r0, #1048576
.Lf124:
    bpl.n .Lf125
    orr.w r0, r0, #32
.Lf125:
    bpl.w .Lf126
    orr.w r0, r0, #2097152
.Lf126:
    bvs.n .Lf127
    orr.w r0, r0, #64
.Lf127:
    bvs.w .Lf128
    orr.w r0, r0, #4194304
.Lf128:
    bvc.n .Lf129
    orr.w r0, r0, #128
.Lf129:
    bvc.w .Lf130
    orr.w r0, r0, #8388608
.Lf130:
    bhi.n .Lf131
    orr.w r0, r0, #256
.Lf131:
    bhi.w .Lf132
    orr.w r0, r0, #16777216
.Lf132:
    bls.n .Lf133
    orr.w r0, r0, #512
.Lf133:
    bls.w .Lf134
    orr.w r0, r0, #33554432
.Lf134:
    bge.n .Lf135
    orr.w r0, r0, #1024
.Lf135:
    bge.w .Lf136
    orr.w r0, r0, #67108864
.Lf136:
    blt.n .Lf137
    orr.w r0, r0, #2048
.Lf137:
    blt.w .Lf138
    orr.w r0, r0, #134217728
.Lf138:
    bgt.n .Lf139
    orr.w r0, r0, #4096
.Lf139:
    bgt.w .Lf140
    orr.w r0, r0, #268435456
.Lf140:
    ble.n .Lf141
    orr.w r0, r0, #8192
.Lf141:
    ble.w .Lf142
    orr.w r0, r0, #536870912
.Lf142:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1947: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf143
    orr.w r0, r0, #1
.Lf143:
    beq.w .Lf144
    orr.w r0, r0, #65536
.Lf144:
    bne.n .Lf145
    orr.w r0, r0, #2
.Lf145:
    bne.w .Lf146
    orr.w r0, r0, #131072
.Lf146:
    bcs.n .Lf147
    orr.w r0, r0, #4
.Lf147:
    bcs.w .Lf148
    orr.w r0, r0, #262144
.Lf148:
    bcc.n .Lf149
    orr.w r0, r0, #8
.Lf149:
    bcc.w .Lf150
    orr.w r0, r0, #524288
.Lf150:
    bmi.n .Lf151
    orr.w r0, r0, #16
.Lf151:
    bmi.w .Lf152
    orr.w r0, r0, #1048576
.Lf152:
    bpl.n .Lf153
    orr.w r0, r0, #32
.Lf153:
    bpl.w .Lf154
    orr.w r0, r0, #2097152
.Lf154:
    bvs.n .Lf155
    orr.w r0, r0, #64
.Lf155:
    bvs.w .Lf156
    orr.w r0, r0, #4194304
.Lf156:
    bvc.n .Lf157
    orr.w r0, r0, #128
.Lf157:
    bvc.w .Lf158
    orr.w r0, r0, #8388608
.Lf158:
    bhi.n .Lf159
    orr.w r0, r0, #256
.Lf159:
    bhi.w .Lf160
    orr.w r0, r0, #16777216
.Lf160:
    bls.n .Lf161
    orr.w r0, r0, #512
.Lf161:
    bls.w .Lf162
    orr.w r0, r0, #33554432
.Lf162:
    bge.n .Lf163
    orr.w r0, r0, #1024
.Lf163:
    bge.w .Lf164
    orr.w r0, r0, #67108864
.Lf164:
    blt.n .Lf165
    orr.w r0, r0, #2048
.Lf165:
    blt.w .Lf166
    orr.w r0, r0, #134217728
.Lf166:
    bgt.n .Lf167
    orr.w r0, r0, #4096
.Lf167:
    bgt.w .Lf168
    orr.w r0, r0, #268435456
.Lf168:
    ble.n .Lf169
    orr.w r0, r0, #8192
.Lf169:
    ble.w .Lf170
    orr.w r0, r0, #536870912
.Lf170:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1948: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf171
    orr.w r0, r0, #1
.Lf171:
    beq.w .Lf172
    orr.w r0, r0, #65536
.Lf172:
    bne.n .Lf173
    orr.w r0, r0, #2
.Lf173:
    bne.w .Lf174
    orr.w r0, r0, #131072
.Lf174:
    bcs.n .Lf175
    orr.w r0, r0, #4
.Lf175:
    bcs.w .Lf176
    orr.w r0, r0, #262144
.Lf176:
    bcc.n .Lf177
    orr.w r0, r0, #8
.Lf177:
    bcc.w .Lf178
    orr.w r0, r0, #524288
.Lf178:
    bmi.n .Lf179
    orr.w r0, r0, #16
.Lf179:
    bmi.w .Lf180
    orr.w r0, r0, #1048576
.Lf180:
    bpl.n .Lf181
    orr.w r0, r0, #32
.Lf181:
    bpl.w .Lf182
    orr.w r0, r0, #2097152
.Lf182:
    bvs.n .Lf183
    orr.w r0, r0, #64
.Lf183:
    bvs.w .Lf184
    orr.w r0, r0, #4194304
.Lf184:
    bvc.n .Lf185
    orr.w r0, r0, #128
.Lf185:
    bvc.w .Lf186
    orr.w r0, r0, #8388608
.Lf186:
    bhi.n .Lf187
    orr.w r0, r0, #256
.Lf187:
    bhi.w .Lf188
    orr.w r0, r0, #16777216
.Lf188:
    bls.n .Lf189
    orr.w r0, r0, #512
.Lf189:
    bls.w .Lf190
    orr.w r0, r0, #33554432
.Lf190:
    bge.n .Lf191
    orr.w r0, r0, #1024
.Lf191:
    bge.w .Lf192
    orr.w r0, r0, #67108864
.Lf192:
    blt.n .Lf193
    orr.w r0, r0, #2048
.Lf193:
    blt.w .Lf194
    orr.w r0, r0, #134217728
.Lf194:
    bgt.n .Lf195
    orr.w r0, r0, #4096
.Lf195:
    bgt.w .Lf196
    orr.w r0, r0, #268435456
.Lf196:
    ble.n .Lf197
    orr.w r0, r0, #8192
.Lf197:
    ble.w .Lf198
    orr.w r0, r0, #536870912
.Lf198:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1949: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf199
    orr.w r0, r0, #1
.Lf199:
    beq.w .Lf200
    orr.w r0, r0, #65536
.Lf200:
    bne.n .Lf201
    orr.w r0, r0, #2
.Lf201:
    bne.w .Lf202
    orr.w r0, r0, #131072
.Lf202:
    bcs.n .Lf203
    orr.w r0, r0, #4
.Lf203:
    bcs.w .Lf204
    orr.w r0, r0, #262144
.Lf204:
    bcc.n .Lf205
    orr.w r0, r0, #8
.Lf205:
    bcc.w .Lf206
    orr.w r0, r0, #524288
.Lf206:
    bmi.n .Lf207
    orr.w r0, r0, #16
.Lf207:
    bmi.w .Lf208
    orr.w r0, r0, #1048576
.Lf208:
    bpl.n .Lf209
    orr.w r0, r0, #32
.Lf209:
    bpl.w .Lf210
    orr.w r0, r0, #2097152
.Lf210:
    bvs.n .Lf211
    orr.w r0, r0, #64
.Lf211:
    bvs.w .Lf212
    orr.w r0, r0, #4194304
.Lf212:
    bvc.n .Lf213
    orr.w r0, r0, #128
.Lf213:
    bvc.w .Lf214
    orr.w r0, r0, #8388608
.Lf214:
    bhi.n .Lf215
    orr.w r0, r0, #256
.Lf215:
    bhi.w .Lf216
    orr.w r0, r0, #16777216
.Lf216:
    bls.n .Lf217
    orr.w r0, r0, #512
.Lf217:
    bls.w .Lf218
    orr.w r0, r0, #33554432
.Lf218:
    bge.n .Lf219
    orr.w r0, r0, #1024
.Lf219:
    bge.w .Lf220
    orr.w r0, r0, #67108864
.Lf220:
    blt.n .Lf221
    orr.w r0, r0, #2048
.Lf221:
    blt.w .Lf222
    orr.w r0, r0, #134217728
.Lf222:
    bgt.n .Lf223
    orr.w r0, r0, #4096
.Lf223:
    bgt.w .Lf224
    orr.w r0, r0, #268435456
.Lf224:
    ble.n .Lf225
    orr.w r0, r0, #8192
.Lf225:
    ble.w .Lf226
    orr.w r0, r0, #536870912
.Lf226:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1950: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf227
    orr.w r0, r0, #1
.Lf227:
    beq.w .Lf228
    orr.w r0, r0, #65536
.Lf228:
    bne.n .Lf229
    orr.w r0, r0, #2
.Lf229:
    bne.w .Lf230
    orr.w r0, r0, #131072
.Lf230:
    bcs.n .Lf231
    orr.w r0, r0, #4
.Lf231:
    bcs.w .Lf232
    orr.w r0, r0, #262144
.Lf232:
    bcc.n .Lf233
    orr.w r0, r0, #8
.Lf233:
    bcc.w .Lf234
    orr.w r0, r0, #524288
.Lf234:
    bmi.n .Lf235
    orr.w r0, r0, #16
.Lf235:
    bmi.w .Lf236
    orr.w r0, r0, #1048576
.Lf236:
    bpl.n .Lf237
    orr.w r0, r0, #32
.Lf237:
    bpl.w .Lf238
    orr.w r0, r0, #2097152
.Lf238:
    bvs.n .Lf239
    orr.w r0, r0, #64
.Lf239:
    bvs.w .Lf240
    orr.w r0, r0, #4194304
.Lf240:
    bvc.n .Lf241
    orr.w r0, r0, #128
.Lf241:
    bvc.w .Lf242
    orr.w r0, r0, #8388608
.Lf242:
    bhi.n .Lf243
    orr.w r0, r0, #256
.Lf243:
    bhi.w .Lf244
    orr.w r0, r0, #16777216
.Lf244:
    bls.n .Lf245
    orr.w r0, r0, #512
.Lf245:
    bls.w .Lf246
    orr.w r0, r0, #33554432
.Lf246:
    bge.n .Lf247
    orr.w r0, r0, #1024
.Lf247:
    bge.w .Lf248
    orr.w r0, r0, #67108864
.Lf248:
    blt.n .Lf249
    orr.w r0, r0, #2048
.Lf249:
    blt.w .Lf250
    orr.w r0, r0, #134217728
.Lf250:
    bgt.n .Lf251
    orr.w r0, r0, #4096
.Lf251:
    bgt.w .Lf252
    orr.w r0, r0, #268435456
.Lf252:
    ble.n .Lf253
    orr.w r0, r0, #8192
.Lf253:
    ble.w .Lf254
    orr.w r0, r0, #536870912
.Lf254:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1951: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf255
    orr.w r0, r0, #1
.Lf255:
    beq.w .Lf256
    orr.w r0, r0, #65536
.Lf256:
    bne.n .Lf257
    orr.w r0, r0, #2
.Lf257:
    bne.w .Lf258
    orr.w r0, r0, #131072
.Lf258:
    bcs.n .Lf259
    orr.w r0, r0, #4
.Lf259:
    bcs.w .Lf260
    orr.w r0, r0, #262144
.Lf260:
    bcc.n .Lf261
    orr.w r0, r0, #8
.Lf261:
    bcc.w .Lf262
    orr.w r0, r0, #524288
.Lf262:
    bmi.n .Lf263
    orr.w r0, r0, #16
.Lf263:
    bmi.w .Lf264
    orr.w r0, r0, #1048576
.Lf264:
    bpl.n .Lf265
    orr.w r0, r0, #32
.Lf265:
    bpl.w .Lf266
    orr.w r0, r0, #2097152
.Lf266:
    bvs.n .Lf267
    orr.w r0, r0, #64
.Lf267:
    bvs.w .Lf268
    orr.w r0, r0, #4194304
.Lf268:
    bvc.n .Lf269
    orr.w r0, r0, #128
.Lf269:
    bvc.w .Lf270
    orr.w r0, r0, #8388608
.Lf270:
    bhi.n .Lf271
    orr.w r0, r0, #256
.Lf271:
    bhi.w .Lf272
    orr.w r0, r0, #16777216
.Lf272:
    bls.n .Lf273
    orr.w r0, r0, #512
.Lf273:
    bls.w .Lf274
    orr.w r0, r0, #33554432
.Lf274:
    bge.n .Lf275
    orr.w r0, r0, #1024
.Lf275:
    bge.w .Lf276
    orr.w r0, r0, #67108864
.Lf276:
    blt.n .Lf277
    orr.w r0, r0, #2048
.Lf277:
    blt.w .Lf278
    orr.w r0, r0, #134217728
.Lf278:
    bgt.n .Lf279
    orr.w r0, r0, #4096
.Lf279:
    bgt.w .Lf280
    orr.w r0, r0, #268435456
.Lf280:
    ble.n .Lf281
    orr.w r0, r0, #8192
.Lf281:
    ble.w .Lf282
    orr.w r0, r0, #536870912
.Lf282:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1952: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf283
    orr.w r0, r0, #1
.Lf283:
    beq.w .Lf284
    orr.w r0, r0, #65536
.Lf284:
    bne.n .Lf285
    orr.w r0, r0, #2
.Lf285:
    bne.w .Lf286
    orr.w r0, r0, #131072
.Lf286:
    bcs.n .Lf287
    orr.w r0, r0, #4
.Lf287:
    bcs.w .Lf288
    orr.w r0, r0, #262144
.Lf288:
    bcc.n .Lf289
    orr.w r0, r0, #8
.Lf289:
    bcc.w .Lf290
    orr.w r0, r0, #524288
.Lf290:
    bmi.n .Lf291
    orr.w r0, r0, #16
.Lf291:
    bmi.w .Lf292
    orr.w r0, r0, #1048576
.Lf292:
    bpl.n .Lf293
    orr.w r0, r0, #32
.Lf293:
    bpl.w .Lf294
    orr.w r0, r0, #2097152
.Lf294:
    bvs.n .Lf295
    orr.w r0, r0, #64
.Lf295:
    bvs.w .Lf296
    orr.w r0, r0, #4194304
.Lf296:
    bvc.n .Lf297
    orr.w r0, r0, #128
.Lf297:
    bvc.w .Lf298
    orr.w r0, r0, #8388608
.Lf298:
    bhi.n .Lf299
    orr.w r0, r0, #256
.Lf299:
    bhi.w .Lf300
    orr.w r0, r0, #16777216
.Lf300:
    bls.n .Lf301
    orr.w r0, r0, #512
.Lf301:
    bls.w .Lf302
    orr.w r0, r0, #33554432
.Lf302:
    bge.n .Lf303
    orr.w r0, r0, #1024
.Lf303:
    bge.w .Lf304
    orr.w r0, r0, #67108864
.Lf304:
    blt.n .Lf305
    orr.w r0, r0, #2048
.Lf305:
    blt.w .Lf306
    orr.w r0, r0, #134217728
.Lf306:
    bgt.n .Lf307
    orr.w r0, r0, #4096
.Lf307:
    bgt.w .Lf308
    orr.w r0, r0, #268435456
.Lf308:
    ble.n .Lf309
    orr.w r0, r0, #8192
.Lf309:
    ble.w .Lf310
    orr.w r0, r0, #536870912
.Lf310:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1953: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf311
    orr.w r0, r0, #1
.Lf311:
    beq.w .Lf312
    orr.w r0, r0, #65536
.Lf312:
    bne.n .Lf313
    orr.w r0, r0, #2
.Lf313:
    bne.w .Lf314
    orr.w r0, r0, #131072
.Lf314:
    bcs.n .Lf315
    orr.w r0, r0, #4
.Lf315:
    bcs.w .Lf316
    orr.w r0, r0, #262144
.Lf316:
    bcc.n .Lf317
    orr.w r0, r0, #8
.Lf317:
    bcc.w .Lf318
    orr.w r0, r0, #524288
.Lf318:
    bmi.n .Lf319
    orr.w r0, r0, #16
.Lf319:
    bmi.w .Lf320
    orr.w r0, r0, #1048576
.Lf320:
    bpl.n .Lf321
    orr.w r0, r0, #32
.Lf321:
    bpl.w .Lf322
    orr.w r0, r0, #2097152
.Lf322:
    bvs.n .Lf323
    orr.w r0, r0, #64
.Lf323:
    bvs.w .Lf324
    orr.w r0, r0, #4194304
.Lf324:
    bvc.n .Lf325
    orr.w r0, r0, #128
.Lf325:
    bvc.w .Lf326
    orr.w r0, r0, #8388608
.Lf326:
    bhi.n .Lf327
    orr.w r0, r0, #256
.Lf327:
    bhi.w .Lf328
    orr.w r0, r0, #16777216
.Lf328:
    bls.n .Lf329
    orr.w r0, r0, #512
.Lf329:
    bls.w .Lf330
    orr.w r0, r0, #33554432
.Lf330:
    bge.n .Lf331
    orr.w r0, r0, #1024
.Lf331:
    bge.w .Lf332
    orr.w r0, r0, #67108864
.Lf332:
    blt.n .Lf333
    orr.w r0, r0, #2048
.Lf333:
    blt.w .Lf334
    orr.w r0, r0, #134217728
.Lf334:
    bgt.n .Lf335
    orr.w r0, r0, #4096
.Lf335:
    bgt.w .Lf336
    orr.w r0, r0, #268435456
.Lf336:
    ble.n .Lf337
    orr.w r0, r0, #8192
.Lf337:
    ble.w .Lf338
    orr.w r0, r0, #536870912
.Lf338:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1954: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf339
    orr.w r0, r0, #1
.Lf339:
    beq.w .Lf340
    orr.w r0, r0, #65536
.Lf340:
    bne.n .Lf341
    orr.w r0, r0, #2
.Lf341:
    bne.w .Lf342
    orr.w r0, r0, #131072
.Lf342:
    bcs.n .Lf343
    orr.w r0, r0, #4
.Lf343:
    bcs.w .Lf344
    orr.w r0, r0, #262144
.Lf344:
    bcc.n .Lf345
    orr.w r0, r0, #8
.Lf345:
    bcc.w .Lf346
    orr.w r0, r0, #524288
.Lf346:
    bmi.n .Lf347
    orr.w r0, r0, #16
.Lf347:
    bmi.w .Lf348
    orr.w r0, r0, #1048576
.Lf348:
    bpl.n .Lf349
    orr.w r0, r0, #32
.Lf349:
    bpl.w .Lf350
    orr.w r0, r0, #2097152
.Lf350:
    bvs.n .Lf351
    orr.w r0, r0, #64
.Lf351:
    bvs.w .Lf352
    orr.w r0, r0, #4194304
.Lf352:
    bvc.n .Lf353
    orr.w r0, r0, #128
.Lf353:
    bvc.w .Lf354
    orr.w r0, r0, #8388608
.Lf354:
    bhi.n .Lf355
    orr.w r0, r0, #256
.Lf355:
    bhi.w .Lf356
    orr.w r0, r0, #16777216
.Lf356:
    bls.n .Lf357
    orr.w r0, r0, #512
.Lf357:
    bls.w .Lf358
    orr.w r0, r0, #33554432
.Lf358:
    bge.n .Lf359
    orr.w r0, r0, #1024
.Lf359:
    bge.w .Lf360
    orr.w r0, r0, #67108864
.Lf360:
    blt.n .Lf361
    orr.w r0, r0, #2048
.Lf361:
    blt.w .Lf362
    orr.w r0, r0, #134217728
.Lf362:
    bgt.n .Lf363
    orr.w r0, r0, #4096
.Lf363:
    bgt.w .Lf364
    orr.w r0, r0, #268435456
.Lf364:
    ble.n .Lf365
    orr.w r0, r0, #8192
.Lf365:
    ble.w .Lf366
    orr.w r0, r0, #536870912
.Lf366:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1955: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf367
    orr.w r0, r0, #1
.Lf367:
    beq.w .Lf368
    orr.w r0, r0, #65536
.Lf368:
    bne.n .Lf369
    orr.w r0, r0, #2
.Lf369:
    bne.w .Lf370
    orr.w r0, r0, #131072
.Lf370:
    bcs.n .Lf371
    orr.w r0, r0, #4
.Lf371:
    bcs.w .Lf372
    orr.w r0, r0, #262144
.Lf372:
    bcc.n .Lf373
    orr.w r0, r0, #8
.Lf373:
    bcc.w .Lf374
    orr.w r0, r0, #524288
.Lf374:
    bmi.n .Lf375
    orr.w r0, r0, #16
.Lf375:
    bmi.w .Lf376
    orr.w r0, r0, #1048576
.Lf376:
    bpl.n .Lf377
    orr.w r0, r0, #32
.Lf377:
    bpl.w .Lf378
    orr.w r0, r0, #2097152
.Lf378:
    bvs.n .Lf379
    orr.w r0, r0, #64
.Lf379:
    bvs.w .Lf380
    orr.w r0, r0, #4194304
.Lf380:
    bvc.n .Lf381
    orr.w r0, r0, #128
.Lf381:
    bvc.w .Lf382
    orr.w r0, r0, #8388608
.Lf382:
    bhi.n .Lf383
    orr.w r0, r0, #256
.Lf383:
    bhi.w .Lf384
    orr.w r0, r0, #16777216
.Lf384:
    bls.n .Lf385
    orr.w r0, r0, #512
.Lf385:
    bls.w .Lf386
    orr.w r0, r0, #33554432
.Lf386:
    bge.n .Lf387
    orr.w r0, r0, #1024
.Lf387:
    bge.w .Lf388
    orr.w r0, r0, #67108864
.Lf388:
    blt.n .Lf389
    orr.w r0, r0, #2048
.Lf389:
    blt.w .Lf390
    orr.w r0, r0, #134217728
.Lf390:
    bgt.n .Lf391
    orr.w r0, r0, #4096
.Lf391:
    bgt.w .Lf392
    orr.w r0, r0, #268435456
.Lf392:
    ble.n .Lf393
    orr.w r0, r0, #8192
.Lf393:
    ble.w .Lf394
    orr.w r0, r0, #536870912
.Lf394:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1956: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf395
    orr.w r0, r0, #1
.Lf395:
    beq.w .Lf396
    orr.w r0, r0, #65536
.Lf396:
    bne.n .Lf397
    orr.w r0, r0, #2
.Lf397:
    bne.w .Lf398
    orr.w r0, r0, #131072
.Lf398:
    bcs.n .Lf399
    orr.w r0, r0, #4
.Lf399:
    bcs.w .Lf400
    orr.w r0, r0, #262144
.Lf400:
    bcc.n .Lf401
    orr.w r0, r0, #8
.Lf401:
    bcc.w .Lf402
    orr.w r0, r0, #524288
.Lf402:
    bmi.n .Lf403
    orr.w r0, r0, #16
.Lf403:
    bmi.w .Lf404
    orr.w r0, r0, #1048576
.Lf404:
    bpl.n .Lf405
    orr.w r0, r0, #32
.Lf405:
    bpl.w .Lf406
    orr.w r0, r0, #2097152
.Lf406:
    bvs.n .Lf407
    orr.w r0, r0, #64
.Lf407:
    bvs.w .Lf408
    orr.w r0, r0, #4194304
.Lf408:
    bvc.n .Lf409
    orr.w r0, r0, #128
.Lf409:
    bvc.w .Lf410
    orr.w r0, r0, #8388608
.Lf410:
    bhi.n .Lf411
    orr.w r0, r0, #256
.Lf411:
    bhi.w .Lf412
    orr.w r0, r0, #16777216
.Lf412:
    bls.n .Lf413
    orr.w r0, r0, #512
.Lf413:
    bls.w .Lf414
    orr.w r0, r0, #33554432
.Lf414:
    bge.n .Lf415
    orr.w r0, r0, #1024
.Lf415:
    bge.w .Lf416
    orr.w r0, r0, #67108864
.Lf416:
    blt.n .Lf417
    orr.w r0, r0, #2048
.Lf417:
    blt.w .Lf418
    orr.w r0, r0, #134217728
.Lf418:
    bgt.n .Lf419
    orr.w r0, r0, #4096
.Lf419:
    bgt.w .Lf420
    orr.w r0, r0, #268435456
.Lf420:
    ble.n .Lf421
    orr.w r0, r0, #8192
.Lf421:
    ble.w .Lf422
    orr.w r0, r0, #536870912
.Lf422:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1957: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf423
    orr.w r0, r0, #1
.Lf423:
    beq.w .Lf424
    orr.w r0, r0, #65536
.Lf424:
    bne.n .Lf425
    orr.w r0, r0, #2
.Lf425:
    bne.w .Lf426
    orr.w r0, r0, #131072
.Lf426:
    bcs.n .Lf427
    orr.w r0, r0, #4
.Lf427:
    bcs.w .Lf428
    orr.w r0, r0, #262144
.Lf428:
    bcc.n .Lf429
    orr.w r0, r0, #8
.Lf429:
    bcc.w .Lf430
    orr.w r0, r0, #524288
.Lf430:
    bmi.n .Lf431
    orr.w r0, r0, #16
.Lf431:
    bmi.w .Lf432
    orr.w r0, r0, #1048576
.Lf432:
    bpl.n .Lf433
    orr.w r0, r0, #32
.Lf433:
    bpl.w .Lf434
    orr.w r0, r0, #2097152
.Lf434:
    bvs.n .Lf435
    orr.w r0, r0, #64
.Lf435:
    bvs.w .Lf436
    orr.w r0, r0, #4194304
.Lf436:
    bvc.n .Lf437
    orr.w r0, r0, #128
.Lf437:
    bvc.w .Lf438
    orr.w r0, r0, #8388608
.Lf438:
    bhi.n .Lf439
    orr.w r0, r0, #256
.Lf439:
    bhi.w .Lf440
    orr.w r0, r0, #16777216
.Lf440:
    bls.n .Lf441
    orr.w r0, r0, #512
.Lf441:
    bls.w .Lf442
    orr.w r0, r0, #33554432
.Lf442:
    bge.n .Lf443
    orr.w r0, r0, #1024
.Lf443:
    bge.w .Lf444
    orr.w r0, r0, #67108864
.Lf444:
    blt.n .Lf445
    orr.w r0, r0, #2048
.Lf445:
    blt.w .Lf446
    orr.w r0, r0, #134217728
.Lf446:
    bgt.n .Lf447
    orr.w r0, r0, #4096
.Lf447:
    bgt.w .Lf448
    orr.w r0, r0, #268435456
.Lf448:
    ble.n .Lf449
    orr.w r0, r0, #8192
.Lf449:
    ble.w .Lf450
    orr.w r0, r0, #536870912
.Lf450:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1958: bcc
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    mov.w r0, #0
    beq.n .Lf451
    orr.w r0, r0, #1
.Lf451:
    beq.w .Lf452
    orr.w r0, r0, #65536
.Lf452:
    bne.n .Lf453
    orr.w r0, r0, #2
.Lf453:
    bne.w .Lf454
    orr.w r0, r0, #131072
.Lf454:
    bcs.n .Lf455
    orr.w r0, r0, #4
.Lf455:
    bcs.w .Lf456
    orr.w r0, r0, #262144
.Lf456:
    bcc.n .Lf457
    orr.w r0, r0, #8
.Lf457:
    bcc.w .Lf458
    orr.w r0, r0, #524288
.Lf458:
    bmi.n .Lf459
    orr.w r0, r0, #16
.Lf459:
    bmi.w .Lf460
    orr.w r0, r0, #1048576
.Lf460:
    bpl.n .Lf461
    orr.w r0, r0, #32
.Lf461:
    bpl.w .Lf462
    orr.w r0, r0, #2097152
.Lf462:
    bvs.n .Lf463
    orr.w r0, r0, #64
.Lf463:
    bvs.w .Lf464
    orr.w r0, r0, #4194304
.Lf464:
    bvc.n .Lf465
    orr.w r0, r0, #128
.Lf465:
    bvc.w .Lf466
    orr.w r0, r0, #8388608
.Lf466:
    bhi.n .Lf467
    orr.w r0, r0, #256
.Lf467:
    bhi.w .Lf468
    orr.w r0, r0, #16777216
.Lf468:
    bls.n .Lf469
    orr.w r0, r0, #512
.Lf469:
    bls.w .Lf470
    orr.w r0, r0, #33554432
.Lf470:
    bge.n .Lf471
    orr.w r0, r0, #1024
.Lf471:
    bge.w .Lf472
    orr.w r0, r0, #67108864
.Lf472:
    blt.n .Lf473
    orr.w r0, r0, #2048
.Lf473:
    blt.w .Lf474
    orr.w r0, r0, #134217728
.Lf474:
    bgt.n .Lf475
    orr.w r0, r0, #4096
.Lf475:
    bgt.w .Lf476
    orr.w r0, r0, #268435456
.Lf476:
    ble.n .Lf477
    orr.w r0, r0, #8192
.Lf477:
    ble.w .Lf478
    orr.w r0, r0, #536870912
.Lf478:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1959: it.block0
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    ittt eq
    moveq r0, #16
    cmpeq r1, r2
    addeq r0, r0, #32
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1960: it.block0
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    ittt eq
    moveq r0, #16
    cmpeq r1, r2
    addeq r0, r0, #32
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1961: it.block0
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    ittt eq
    moveq r0, #16
    cmpeq r1, r2
    addeq r0, r0, #32
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1962: it.block0
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    ittt eq
    moveq r0, #16
    cmpeq r1, r2
    addeq r0, r0, #32
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1963: it.block0
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    ittt eq
    moveq r0, #16
    cmpeq r1, r2
    addeq r0, r0, #32
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1964: it.block0
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    ittt eq
    moveq r0, #16
    cmpeq r1, r2
    addeq r0, r0, #32
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1965: it.block1
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itete ne
    addne r0, r0, #16
    addeq r0, r0, #32
    addne r0, r0, #64
    addeq r0, r0, #128
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1966: it.block1
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itete ne
    addne r0, r0, #16
    addeq r0, r0, #32
    addne r0, r0, #64
    addeq r0, r0, #128
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1967: it.block1
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itete ne
    addne r0, r0, #16
    addeq r0, r0, #32
    addne r0, r0, #64
    addeq r0, r0, #128
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1968: it.block1
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itete ne
    addne r0, r0, #16
    addeq r0, r0, #32
    addne r0, r0, #64
    addeq r0, r0, #128
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1969: it.block1
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itete ne
    addne r0, r0, #16
    addeq r0, r0, #32
    addne r0, r0, #64
    addeq r0, r0, #128
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1970: it.block1
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itete ne
    addne r0, r0, #16
    addeq r0, r0, #32
    addne r0, r0, #64
    addeq r0, r0, #128
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1971: it.block2
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itttt cs
    addcs r0, r0, #16
    subscs r3, r1, r2
    addcs r0, r0, #32
    addcs r0, r0, #64
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1972: it.block2
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itttt cs
    addcs r0, r0, #16
    subscs r3, r1, r2
    addcs r0, r0, #32
    addcs r0, r0, #64
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1973: it.block2
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itttt cs
    addcs r0, r0, #16
    subscs r3, r1, r2
    addcs r0, r0, #32
    addcs r0, r0, #64
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1974: it.block2
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itttt cs
    addcs r0, r0, #16
    subscs r3, r1, r2
    addcs r0, r0, #32
    addcs r0, r0, #64
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1975: it.block2
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itttt cs
    addcs r0, r0, #16
    subscs r3, r1, r2
    addcs r0, r0, #32
    addcs r0, r0, #64
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1976: it.block2
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itttt cs
    addcs r0, r0, #16
    subscs r3, r1, r2
    addcs r0, r0, #32
    addcs r0, r0, #64
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1977: it.block3
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    ite mi
    addsmi r0, r1, r2
    subpl r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1978: it.block3
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    ite mi
    addsmi r0, r1, r2
    subpl r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1979: it.block3
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    ite mi
    addsmi r0, r1, r2
    subpl r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1980: it.block3
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    ite mi
    addsmi r0, r1, r2
    subpl r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1981: it.block3
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    ite mi
    addsmi r0, r1, r2
    subpl r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1982: it.block3
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    ite mi
    addsmi r0, r1, r2
    subpl r0, r1, r2
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1983: it.block4
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itee gt
    movgt r0, #1
    movle r0, #2
    movle r0, #3
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1984: it.block4
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itee gt
    movgt r0, #1
    movle r0, #2
    movle r0, #3
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1985: it.block4
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itee gt
    movgt r0, #1
    movle r0, #2
    movle r0, #3
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1986: it.block4
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itee gt
    movgt r0, #1
    movle r0, #2
    movle r0, #3
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1987: it.block4
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itee gt
    movgt r0, #1
    movle r0, #2
    movle r0, #3
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1988: it.block4
    ldmia r10!, {r0, r1, r2, r3, r12}
    msr APSR_nzcvqg, r12
    itee gt
    movgt r0, #1
    movle r0, #2
    movle r0, #3
    mrs r12, APSR
    stmia r11!, {r0, r3, r12}
@ 1989: cbz
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.n r0, #0
    cbz r1, .Lf479
    movs.n r0, #1
.Lf479:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1990: cbz
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.n r0, #0
    cbz r1, .Lf480
    movs.n r0, #1
.Lf480:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1991: cbz
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.n r0, #0
    cbz r1, .Lf481
    movs.n r0, #1
.Lf481:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1992: cbnz
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.n r0, #0
    cbnz r1, .Lf482
    movs.n r0, #1
.Lf482:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1993: cbnz
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.n r0, #0
    cbnz r1, .Lf483
    movs.n r0, #1
.Lf483:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1994: cbnz
    ldmia r10!, {r1, r12}
    msr APSR_nzcvqg, r12
    movs.n r0, #0
    cbnz r1, .Lf484
    movs.n r0, #1
.Lf484:
    mrs r12, APSR
    stmia r11!, {r0, r12}
@ 1995: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 1996: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 1997: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 1998: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 1999: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2000: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2001: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2002: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2003: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2004: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2005: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2006: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2007: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2008: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2009: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2010: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2011: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2012: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2013: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2014: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2015: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2016: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2017: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2018: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2019: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2020: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2021: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2022: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2023: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2024: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2025: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2026: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2027: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2028: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2029: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2030: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2031: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2032: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2033: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2034: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2035: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2036: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2037: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2038: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2039: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2040: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2041: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2042: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2043: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2044: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2045: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2046: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2047: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2048: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2049: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2050: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2051: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2052: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2053: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2054: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2055: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2056: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2057: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2058: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2059: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2060: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2061: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2062: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2063: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2064: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2065: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2066: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2067: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2068: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2069: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2070: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2071: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2072: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2073: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2074: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2075: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2076: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2077: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2078: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2079: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2080: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2081: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2082: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2083: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2084: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2085: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2086: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2087: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2088: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2089: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2090: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2091: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2092: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2093: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2094: vnmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2095: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2096: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2097: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2098: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2099: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2100: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2101: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2102: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2103: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2104: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2105: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2106: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2107: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2108: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2109: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2110: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2111: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2112: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2113: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2114: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2115: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2116: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2117: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2118: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2119: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2120: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2121: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2122: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2123: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2124: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2125: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2126: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2127: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2128: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2129: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2130: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2131: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2132: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2133: vabs.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vabs.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2134: vabs.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vabs.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2135: vabs.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vabs.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2136: vabs.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vabs.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2137: vabs.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vabs.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2138: vabs.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vabs.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2139: vabs.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vabs.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2140: vneg.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vneg.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2141: vneg.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vneg.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2142: vneg.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vneg.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2143: vneg.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vneg.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2144: vneg.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vneg.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2145: vneg.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vneg.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2146: vneg.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vneg.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2147: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2148: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2149: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2150: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2151: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2152: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2153: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2154: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2155: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2156: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2157: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2158: vmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2159: vmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2160: vmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2161: vmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2162: vmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2163: vmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2164: vmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2165: vmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2166: vmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2167: vmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2168: vmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2169: vnmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2170: vnmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2171: vnmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2172: vnmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2173: vnmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2174: vnmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2175: vnmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2176: vnmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2177: vnmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2178: vnmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2179: vnmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2180: vnmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2181: vnmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2182: vnmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2183: vnmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2184: vnmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2185: vnmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2186: vnmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2187: vnmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2188: vnmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2189: vnmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2190: vnmls.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vnmls.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2191: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2192: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2193: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2194: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2195: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2196: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2197: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2198: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2199: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2200: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2201: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2202: vfms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2203: vfms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2204: vfms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2205: vfms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2206: vfms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2207: vfms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2208: vfms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2209: vfms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2210: vfms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2211: vfms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2212: vfms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2213: vfnma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2214: vfnma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2215: vfnma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2216: vfnma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2217: vfnma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2218: vfnma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2219: vfnma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2220: vfnma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2221: vfnma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2222: vfnma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2223: vfnma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2224: vfnms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2225: vfnms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2226: vfnms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2227: vfnms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2228: vfnms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2229: vfnms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2230: vfnms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2231: vfnms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2232: vfnms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2233: vfnms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2234: vfnms.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfnms.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2235: vcmp.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmp.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2236: vcmp.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmp.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2237: vcmp.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmp.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2238: vcmp.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmp.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2239: vcmp.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmp.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2240: vcmp.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmp.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2241: vcmp.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmp.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2242: vcmp.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmp.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2243: vcmp.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmp.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2244: vcmp.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmp.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2245: vcmp.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmp.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2246: vcmp.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmp.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2247: vcmp.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmp.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2248: vcmp.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmp.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2249: vcmp.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmp.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2250: vcmp.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmp.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2251: vcmp.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmp.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2252: vcmpe.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmpe.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2253: vcmpe.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmpe.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2254: vcmpe.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmpe.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2255: vcmpe.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmpe.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2256: vcmpe.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmpe.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2257: vcmpe.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmpe.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2258: vcmpe.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmpe.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2259: vcmpe.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmpe.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2260: vcmpe.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmpe.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2261: vcmpe.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcmpe.f32 s0, s1
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2262: vcmpe.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmpe.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2263: vcmpe.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmpe.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2264: vcmpe.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmpe.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2265: vcmpe.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmpe.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2266: vcmpe.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmpe.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2267: vcmpe.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmpe.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2268: vcmpe.f32.z
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcmpe.f32 s0, #0.0
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2269: vmrs.apsr
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    vcmp.f32 s0, s1
    vmrs APSR_nzcv, fpscr
    mrs r12, APSR
    str r12, [r11], #4
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2270: vmrs.apsr
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    vcmp.f32 s0, s1
    vmrs APSR_nzcv, fpscr
    mrs r12, APSR
    str r12, [r11], #4
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2271: vmrs.apsr
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    vcmp.f32 s0, s1
    vmrs APSR_nzcv, fpscr
    mrs r12, APSR
    str r12, [r11], #4
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2272: vmrs.apsr
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    ldr r12, [r10], #4
    msr APSR_nzcvqg, r12
    vcmp.f32 s0, s1
    vmrs APSR_nzcv, fpscr
    mrs r12, APSR
    str r12, [r11], #4
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2273: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2274: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2275: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2276: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2277: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2278: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2279: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2280: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2281: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2282: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2283: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2284: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2285: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2286: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2287: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2288: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2289: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2290: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2291: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2292: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2293: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2294: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2295: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2296: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2297: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2298: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2299: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2300: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2301: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2302: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2303: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2304: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2305: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2306: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2307: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2308: vcvt.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2309: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2310: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2311: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2312: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2313: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2314: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2315: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2316: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2317: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2318: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2319: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2320: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2321: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2322: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2323: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2324: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2325: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2326: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2327: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2328: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2329: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2330: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2331: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2332: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2333: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2334: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2335: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2336: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2337: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2338: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2339: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2340: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2341: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2342: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2343: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2344: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2345: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2346: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2347: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2348: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2349: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2350: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2351: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2352: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2353: vcvt.f32.u32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.u32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2354: vcvt.f32.u32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.u32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2355: vcvt.f32.u32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.u32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2356: vcvt.f32.u32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.u32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2357: vcvt.f32.u32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.u32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2358: vcvt.f32.u32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.u32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2359: vcvt.f32.u32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.u32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2360: vcvt.f32.u32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.u32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2361: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2362: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2363: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2364: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2365: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2366: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2367: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2368: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2369: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2370: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2371: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2372: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2373: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2374: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2375: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2376: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2377: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2378: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2379: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2380: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2381: vcvt.s16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2382: vcvt.f32.s16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s16 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2383: vcvt.f32.s16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s16 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2384: vcvt.f32.s16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s16 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2385: vcvt.f32.s16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s16 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2386: vcvt.f32.s16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s16 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2387: vcvt.f32.s16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s16 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2388: vcvt.f32.s16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s16 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2389: vcvt.f32.s16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s16 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2390: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2391: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2392: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2393: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2394: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2395: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2396: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2397: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2398: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2399: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2400: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2401: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2402: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2403: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #8
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2404: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2405: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2406: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2407: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2408: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2409: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2410: vcvt.u16.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u16.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2411: vcvt.f32.u16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u16 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2412: vcvt.f32.u16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u16 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2413: vcvt.f32.u16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u16 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2414: vcvt.f32.u16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u16 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2415: vcvt.f32.u16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u16 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2416: vcvt.f32.u16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u16 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2417: vcvt.f32.u16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u16 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2418: vcvt.f32.u16.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u16 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2419: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2420: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2421: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2422: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2423: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2424: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2425: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2426: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2427: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2428: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2429: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2430: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2431: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2432: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2433: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2434: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2435: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2436: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2437: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2438: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2439: vcvt.s32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.s32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2440: vcvt.f32.s32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2441: vcvt.f32.s32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2442: vcvt.f32.s32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2443: vcvt.f32.s32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2444: vcvt.f32.s32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2445: vcvt.f32.s32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2446: vcvt.f32.s32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2447: vcvt.f32.s32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.s32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2448: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2449: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2450: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2451: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2452: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2453: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2454: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2455: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2456: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2457: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2458: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2459: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2460: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2461: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #16
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2462: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2463: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2464: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2465: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2466: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2467: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2468: vcvt.u32.f32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.u32.f32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2469: vcvt.f32.u32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2470: vcvt.f32.u32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2471: vcvt.f32.u32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2472: vcvt.f32.u32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2473: vcvt.f32.u32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2474: vcvt.f32.u32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2475: vcvt.f32.u32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2476: vcvt.f32.u32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u32 s0, s0, #32
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2477: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2478: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2479: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2480: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2481: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2482: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2483: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2484: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2485: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2486: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2487: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2488: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2489: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2490: vcvtb.f32.f16
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2491: vcvtb.f32.f16
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2492: vcvtb.f32.f16
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2493: vcvtb.f32.f16
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2494: vcvtb.f32.f16
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2495: vcvtt.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2496: vcvtt.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2497: vcvtt.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2498: vcvtt.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2499: vcvtt.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2500: vcvtt.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2501: vcvtt.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2502: vcvtt.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2503: vcvtt.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2504: vcvtt.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2505: vcvtt.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2506: vcvtt.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2507: vcvtt.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2508: vcvtt.f32.f16
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2509: vcvtt.f32.f16
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2510: vcvtt.f32.f16
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2511: vcvtt.f32.f16
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2512: vcvtt.f32.f16
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtt.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2513: vmov.imm
    vldmia r10!, {s0}
    vmov.f32 s0, #1.0
    vstmia r11!, {s0}
@ 2514: vmov.imm
    vldmia r10!, {s0}
    vmov.f32 s0, #-2.0
    vstmia r11!, {s0}
@ 2515: vmov.imm
    vldmia r10!, {s0}
    vmov.f32 s0, #0.125
    vstmia r11!, {s0}
@ 2516: vmov.imm
    vldmia r10!, {s0}
    vmov.f32 s0, #31.0
    vstmia r11!, {s0}
@ 2517: vmov.imm
    vldmia r10!, {s0}
    vmov.f32 s0, #-1.9375
    vstmia r11!, {s0}
@ 2518: vmov.imm
    vldmia r10!, {s0}
    vmov.f32 s0, #0.1328125
    vstmia r11!, {s0}
@ 2519: vmov.rs
    vldmia r10!, {s0-s1}
    ldr r1, [r10], #4
    vmov s0, r1
    vmov r0, s1
    vstmia r11!, {s0}
    str r0, [r11], #4
@ 2520: vmov.rrss
    vldmia r10!, {s0-s3}
    ldmia r10!, {r1, r2}
    vmov s0, s1, r1, r2
    vmov r3, r4, s2, s3
    vstmia r11!, {s0}
    vstmia r11!, {s1}
    stmia r11!, {r3, r4}
@ 2521: vldr.vstr
    vldmia r10!, {s0-s1}
    vstr s1, [r9, #4]
    vldr s0, [r9, #8]
    ldr r0, [r9, #4]
    vstmia r11!, {s0}
    str r0, [r11], #4
@ 2522: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2523: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2524: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2525: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2526: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2527: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2528: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2529: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2530: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2531: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2532: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2533: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2534: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2535: vcvt.f32.u32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.u32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2536: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2537: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2538: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2539: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2540: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2541: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2542: vcvt.f32.u32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2543: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2544: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2545: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2546: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2547: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2548: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2549: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2550: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2551: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2552: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2553: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2554: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2555: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2556: vcvt.f32.u32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.u32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2557: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2558: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2559: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2560: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2561: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2562: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2563: vcvt.f32.u32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2564: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2565: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2566: vsub.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vsub.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2567: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2568: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2569: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2570: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2571: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2572: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2573: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2574: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2575: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2576: vcvt.f32.s32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.s32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2577: vcvt.f32.u32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.f32.u32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2578: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2579: vcvtr.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2580: vcvtr.u32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtr.u32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2581: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2582: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2583: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2584: vcvt.f32.u32.fix
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0}
    vcvt.f32.u32 s0, s0, #1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2585: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2586: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2587: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2588: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2589: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2590: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2591: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2592: vcmp.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vcmp.f32 s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2593: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2594: vabs.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vabs.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2595: vneg.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vneg.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2596: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2597: vcvtb.f32.f16
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2598: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2599: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2600: vdiv.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vdiv.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2601: vsqrt.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vsqrt.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2602: vfma.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vfma.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2603: vmla.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmla.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2604: vabs.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vabs.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2605: vcvtb.f16.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2606: vcvtb.f32.f16
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2607: vcvt.s32.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvt.s32.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2608: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2609: vmul.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vmul.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2610: vcvtb.f16.f32.ahp
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2611: vcvtb.f16.f32.ahp
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2612: vcvtb.f16.f32.ahp
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2613: vcvtb.f16.f32.ahp
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2614: vcvtb.f16.f32.ahp
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2615: vcvtb.f16.f32.ahp
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2616: vcvtb.f16.f32.ahp
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2617: vcvtb.f16.f32.ahp
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f16.f32 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2618: vcvtb.f32.f16.ahp
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2619: vcvtb.f32.f16.ahp
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2620: vcvtb.f32.f16.ahp
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s1}
    vcvtb.f32.f16 s0, s1
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ 2621: vadd.f32
    ldr r12, [r10], #4
    vmsr fpscr, r12
    vldmia r10!, {s0-s2}
    vadd.f32 s0, s1, s2
    vstmia r11!, {s0}
    vmrs r12, fpscr
    str r12, [r11], #4
@ koniec: liczba słów, FPSCR = 0
    ldr r1, [sp]
    sub r0, r11, r1
    lsrs r0, r0, #2
    movs r1, #0
    vmsr fpscr, r1
    add sp, sp, #8
    vpop {s16-s31}
    pop {r3-r11, pc}
.size g4_func_run, . - g4_func_run

.section .rodata.g4_func_tab, "a", %progbits
.balign 4
g4_func_tab:
    .word 0x00000000, 0x00000000, 0x00000000, 0x00000001, 0x00000001, 0xf80a0000, 0x7fffffff, 0x00000001
    .word 0x20050000, 0x80000000, 0xffffffff, 0x58030000, 0xffffffff, 0x00000001, 0x00000000, 0x80000000
    .word 0x80000000, 0xf80a0000, 0x7fffffff, 0x7fffffff, 0x20050000, 0x00000000, 0x00000001, 0x58030000
    .word 0x00000001, 0x00000000, 0x00000000, 0x12345678, 0xfedcba98, 0xf80a0000, 0x00008000, 0x00007fff
    .word 0x20050000, 0xffff8000, 0x80017fff, 0x58030000, 0x00ff00ff, 0xffffffff, 0x00000000, 0x3c9a51e7
    .word 0xa5f0961b, 0xf80a0000, 0x80000000, 0x00000001, 0x20050000, 0x7fffffff, 0xffffffff, 0x58030000
    .word 0x00000000, 0x00000000, 0x00000000, 0x00000001, 0x00000001, 0xf80a0000, 0x7fffffff, 0x00000001
    .word 0x20050000, 0x80000000, 0xffffffff, 0x58030000, 0xffffffff, 0x00000001, 0x00000000, 0x80000000
    .word 0x80000000, 0xf80a0000, 0x7fffffff, 0x7fffffff, 0x20050000, 0x00000000, 0x00000001, 0x58030000
    .word 0x00000001, 0x00000000, 0x00000000, 0x12345678, 0xfedcba98, 0xf80a0000, 0x00008000, 0x00007fff
    .word 0x20050000, 0xffff8000, 0x80017fff, 0x58030000, 0x00ff00ff, 0xffffffff, 0x00000000, 0x3c9a51e7
    .word 0xa5f0961b, 0xf80a0000, 0x80000000, 0x00000001, 0x20050000, 0x7fffffff, 0xffffffff, 0x58030000
    .word 0x00000000, 0x00000000, 0x00000000, 0x00000001, 0x00000001, 0xf80a0000, 0x7fffffff, 0x00000001
    .word 0x20050000, 0x80000000, 0xffffffff, 0x58030000, 0xffffffff, 0x00000001, 0x00000000, 0x80000000
    .word 0x80000000, 0xf80a0000, 0x7fffffff, 0x7fffffff, 0x20050000, 0x00000000, 0x00000001, 0x58030000
    .word 0x00000001, 0x00000000, 0x00000000, 0x12345678, 0xfedcba98, 0xf80a0000, 0x00008000, 0x00007fff
    .word 0x20050000, 0xffff8000, 0x80017fff, 0x58030000, 0x00ff00ff, 0xffffffff, 0x00000000, 0x3c9a51e7
    .word 0xa5f0961b, 0xf80a0000, 0x80000000, 0x00000001, 0x20050000, 0x7fffffff, 0xffffffff, 0x58030000
    .word 0x00000000, 0x00000000, 0x00000000, 0x00000000, 0x00000000, 0x20000000, 0x00000001, 0x00000001
    .word 0xd80a0000, 0x00000001, 0x00000001, 0xf80a0000, 0x7fffffff, 0x00000001, 0x00050000, 0x7fffffff
    .word 0x00000001, 0x20050000, 0x80000000, 0xffffffff, 0x58030000, 0x80000000, 0xffffffff, 0x78030000
    .word 0xffffffff, 0x00000001, 0x00000000, 0xffffffff, 0x00000001, 0x20000000, 0x80000000, 0x80000000
    .word 0xd80a0000, 0x80000000, 0x80000000, 0xf80a0000, 0x7fffffff, 0x7fffffff, 0x00050000, 0x7fffffff
    .word 0x7fffffff, 0x20050000, 0x00000000, 0x00000001, 0x58030000, 0x00000000, 0x00000001, 0x78030000
    .word 0x00000001, 0x00000000, 0x00000000, 0x00000001, 0x00000000, 0x20000000, 0x12345678, 0xfedcba98
    .word 0xd80a0000, 0x12345678, 0xfedcba98, 0xf80a0000, 0x00008000, 0x00007fff, 0x00050000, 0x00008000
    .word 0x00007fff, 0x20050000, 0xffff8000, 0x80017fff, 0x58030000, 0xffff8000, 0x80017fff, 0x78030000
    .word 0x00ff00ff, 0xffffffff, 0x00000000, 0x00ff00ff, 0xffffffff, 0x20000000, 0x3c9a51e7, 0xa5f0961b
    .word 0xd80a0000, 0x3c9a51e7, 0xa5f0961b, 0xf80a0000, 0x80000000, 0x00000001, 0x00050000, 0x80000000
    .word 0x00000001, 0x20050000, 0x7fffffff, 0xffffffff, 0x58030000, 0x7fffffff, 0xffffffff, 0x78030000
    .word 0x00000000, 0x00000000, 0x00000000, 0x00000000, 0x00000000, 0x20000000, 0x00000001, 0x00000001
    .word 0xd80a0000, 0x00000001, 0x00000001, 0xf80a0000, 0x7fffffff, 0x00000001, 0x00050000, 0x7fffffff
    .word 0x00000001, 0x20050000, 0x80000000, 0xffffffff, 0x58030000, 0x80000000, 0xffffffff, 0x78030000
    .word 0xffffffff, 0x00000001, 0x00000000, 0xffffffff, 0x00000001, 0x20000000, 0x80000000, 0x80000000
    .word 0xd80a0000, 0x80000000, 0x80000000, 0xf80a0000, 0x7fffffff, 0x7fffffff, 0x00050000, 0x7fffffff
    .word 0x7fffffff, 0x20050000, 0x00000000, 0x00000001, 0x58030000, 0x00000000, 0x00000001, 0x78030000
    .word 0x00000001, 0x00000000, 0x00000000, 0x00000001, 0x00000000, 0x20000000, 0x12345678, 0xfedcba98
    .word 0xd80a0000, 0x12345678, 0xfedcba98, 0xf80a0000, 0x00008000, 0x00007fff, 0x00050000, 0x00008000
    .word 0x00007fff, 0x20050000, 0xffff8000, 0x80017fff, 0x58030000, 0xffff8000, 0x80017fff, 0x78030000
    .word 0x00ff00ff, 0xffffffff, 0x00000000, 0x00ff00ff, 0xffffffff, 0x20000000, 0x3c9a51e7, 0xa5f0961b
    .word 0xd80a0000, 0x3c9a51e7, 0xa5f0961b, 0xf80a0000, 0x80000000, 0x00000001, 0x00050000, 0x80000000
    .word 0x00000001, 0x20050000, 0x7fffffff, 0xffffffff, 0x58030000, 0x7fffffff, 0xffffffff, 0x78030000
    .word 0x00000000, 0x00000000, 0x00000000, 0x00000001, 0x00000001, 0xf80a0000, 0x7fffffff, 0x00000001
    .word 0x20050000, 0x80000000, 0xffffffff, 0x58030000, 0xffffffff, 0x00000001, 0x00000000, 0x80000000
    .word 0x80000000, 0xf80a0000, 0x7fffffff, 0x7fffffff, 0x20050000, 0x00000000, 0x00000001, 0x58030000
    .word 0x00000001, 0x00000000, 0x00000000, 0x12345678, 0xfedcba98, 0xf80a0000, 0x00008000, 0x00007fff
    .word 0x20050000, 0xffff8000, 0x80017fff, 0x58030000, 0x00ff00ff, 0xffffffff, 0x00000000, 0x3c9a51e7
    .word 0xa5f0961b, 0xf80a0000, 0x80000000, 0x00000001, 0x20050000, 0x7fffffff, 0xffffffff, 0x58030000
    .word 0x00000000, 0x00000000, 0x00000000, 0x00000001, 0x00000001, 0xf80a0000, 0x7fffffff, 0x00000001
    .word 0x20050000, 0x80000000, 0xffffffff, 0x58030000, 0xffffffff, 0x00000001, 0x00000000, 0x80000000
    .word 0x80000000, 0xf80a0000, 0x7fffffff, 0x7fffffff, 0x20050000, 0x00000000, 0x00000001, 0x58030000
    .word 0x00000001, 0x00000000, 0x00000000, 0x12345678, 0xfedcba98, 0xf80a0000, 0x00008000, 0x00007fff
    .word 0x20050000, 0xffff8000, 0x80017fff, 0x58030000, 0x00ff00ff, 0xffffffff, 0x00000000, 0x3c9a51e7
    .word 0xa5f0961b, 0xf80a0000, 0x80000000, 0x00000001, 0x20050000, 0x7fffffff, 0xffffffff, 0x58030000
    .word 0x00000000, 0x00000000, 0xf80a0000, 0x00000001, 0x00000001, 0x20050000, 0x7fffffff, 0x00000001
    .word 0x58030000, 0x80000000, 0xffffffff, 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000, 0x80000000
    .word 0x80000000, 0x20050000, 0x7fffffff, 0x7fffffff, 0x58030000, 0x00000000, 0x00000001, 0x00000000
    .word 0x00000001, 0x00000000, 0xf80a0000, 0x12345678, 0xfedcba98, 0x20050000, 0x00000000, 0x00000000
    .word 0xf80a0000, 0x00000001, 0x00000001, 0x20050000, 0x7fffffff, 0x00000001, 0x58030000, 0x80000000
    .word 0xffffffff, 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000, 0x80000000, 0x80000000, 0x20050000
    .word 0x7fffffff, 0x7fffffff, 0x58030000, 0x00000000, 0x00000001, 0x00000000, 0x00000001, 0x00000000
    .word 0xf80a0000, 0x12345678, 0xfedcba98, 0x20050000, 0x00000000, 0x00000000, 0xf80a0000, 0x00000001
    .word 0x00000001, 0x20050000, 0x7fffffff, 0x00000001, 0x58030000, 0x80000000, 0xffffffff, 0x00000000
    .word 0xffffffff, 0x00000001, 0xf80a0000, 0x80000000, 0x80000000, 0x20050000, 0x7fffffff, 0x7fffffff
    .word 0x58030000, 0x00000000, 0x00000001, 0x00000000, 0x00000001, 0x00000000, 0xf80a0000, 0x12345678
    .word 0xfedcba98, 0x20050000, 0x00000000, 0x00000000, 0xf80a0000, 0x00000001, 0x00000001, 0x20050000
    .word 0x7fffffff, 0x00000001, 0x58030000, 0x80000000, 0xffffffff, 0x00000000, 0xffffffff, 0x00000001
    .word 0xf80a0000, 0x80000000, 0x80000000, 0x20050000, 0x7fffffff, 0x7fffffff, 0x58030000, 0x00000000
    .word 0x00000001, 0x00000000, 0x00000001, 0x00000000, 0xf80a0000, 0x12345678, 0xfedcba98, 0x20050000
    .word 0x00000000, 0x00000000, 0xf80a0000, 0x00000001, 0x00000001, 0x20050000, 0x7fffffff, 0x00000001
    .word 0x58030000, 0x80000000, 0xffffffff, 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000, 0x80000000
    .word 0x80000000, 0x20050000, 0x7fffffff, 0x7fffffff, 0x58030000, 0x00000000, 0x00000001, 0x00000000
    .word 0x00000001, 0x00000000, 0xf80a0000, 0x12345678, 0xfedcba98, 0x20050000, 0x00000000, 0xf80a0000
    .word 0x00000001, 0x20050000, 0x00000001, 0x58030000, 0xffffffff, 0x00000000, 0x00000001, 0xf80a0000
    .word 0x80000000, 0x20050000, 0x7fffffff, 0x58030000, 0x00000001, 0x00000000, 0x00000000, 0xf80a0000
    .word 0xfedcba98, 0x20050000, 0x00000000, 0x00000000, 0xf80a0000, 0x00000001, 0x00000001, 0x20050000
    .word 0x7fffffff, 0x00000001, 0x58030000, 0x80000000, 0xffffffff, 0x00000000, 0xffffffff, 0x00000001
    .word 0xf80a0000, 0x80000000, 0x80000000, 0x20050000, 0x7fffffff, 0x7fffffff, 0x58030000, 0x00000000
    .word 0x00000001, 0x00000000, 0x00000001, 0x00000000, 0xf80a0000, 0x12345678, 0xfedcba98, 0x20050000
    .word 0x00000000, 0x00000000, 0xf80a0000, 0x00000001, 0x00000001, 0x20050000, 0x7fffffff, 0x00000001
    .word 0x58030000, 0x80000000, 0xffffffff, 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000, 0x80000000
    .word 0x80000000, 0x20050000, 0x7fffffff, 0x7fffffff, 0x58030000, 0x00000000, 0x00000001, 0x00000000
    .word 0x00000001, 0x00000000, 0xf80a0000, 0x12345678, 0xfedcba98, 0x20050000, 0x7fffffff, 0x00000001
    .word 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000, 0x00000000, 0x00000000, 0x20050000, 0x80000000
    .word 0x80000000, 0x58030000, 0x7fffffff, 0x00000001, 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000
    .word 0x00000000, 0x00000000, 0x20050000, 0x80000000, 0x80000000, 0x58030000, 0x7fffffff, 0x00000001
    .word 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000, 0x00000000, 0x00000000, 0x20050000, 0x80000000
    .word 0x80000000, 0x58030000, 0x7fffffff, 0x00000001, 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000
    .word 0x00000000, 0x00000000, 0x20050000, 0x80000000, 0x80000000, 0x58030000, 0x7fffffff, 0x00000001
    .word 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000, 0x00000000, 0x00000000, 0x20050000, 0x80000000
    .word 0x80000000, 0x58030000, 0x7fffffff, 0x00000001, 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000
    .word 0x00000000, 0x00000000, 0x20050000, 0x80000000, 0x80000000, 0x58030000, 0x7fffffff, 0x00000001
    .word 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000, 0x00000000, 0x00000000, 0x20050000, 0x80000000
    .word 0x80000000, 0x58030000, 0x7fffffff, 0x00000001, 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000
    .word 0x00000000, 0x00000000, 0x20050000, 0x80000000, 0x80000000, 0x58030000, 0x7fffffff, 0x00000001
    .word 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000, 0x00000000, 0x00000000, 0x20050000, 0x80000000
    .word 0x80000000, 0x58030000, 0x7fffffff, 0x7fffffff, 0x00000001, 0x00000000, 0xffffffff, 0xffffffff
    .word 0x00000001, 0xf80a0000, 0x00000000, 0x00000000, 0x00000000, 0x20050000, 0x80000000, 0x80000000
    .word 0x80000000, 0x58030000, 0x7fffffff, 0x7fffffff, 0x00000001, 0x00000000, 0xffffffff, 0xffffffff
    .word 0x00000001, 0xf80a0000, 0x00000000, 0x00000000, 0x00000000, 0x20050000, 0x80000000, 0x80000000
    .word 0x80000000, 0x58030000, 0x7fffffff, 0x00000001, 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000
    .word 0x00000000, 0x00000000, 0x20050000, 0x80000000, 0x80000000, 0x58030000, 0x7fffffff, 0x00000001
    .word 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000, 0x00000000, 0x00000000, 0x20050000, 0x80000000
    .word 0x80000000, 0x58030000, 0x7fffffff, 0x7fffffff, 0x00000001, 0x00000000, 0xffffffff, 0xffffffff
    .word 0x00000001, 0xf80a0000, 0x00000000, 0x00000000, 0x00000000, 0x20050000, 0x80000000, 0x80000000
    .word 0x80000000, 0x58030000, 0x7fffffff, 0x00000001, 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000
    .word 0x00000000, 0x00000000, 0x20050000, 0x80000000, 0x80000000, 0x58030000, 0x7fffffff, 0x7fffffff
    .word 0x00000001, 0x00000000, 0xffffffff, 0xffffffff, 0x00000001, 0xf80a0000, 0x00000000, 0x00000000
    .word 0x00000000, 0x20050000, 0x80000000, 0x80000000, 0x80000000, 0x58030000, 0x80000001, 0x08090000
    .word 0x80000001, 0x28090000, 0x7ffffffe, 0x08090000, 0x7ffffffe, 0x28090000, 0x00000000, 0x08090000
    .word 0x00000000, 0x28090000, 0xfedcba98, 0x08090000, 0xfedcba98, 0x28090000, 0x80000001, 0x08090000
    .word 0x80000001, 0x28090000, 0x7ffffffe, 0x08090000, 0x7ffffffe, 0x28090000, 0x00000000, 0x08090000
    .word 0x00000000, 0x28090000, 0xfedcba98, 0x08090000, 0xfedcba98, 0x28090000, 0x80000001, 0x08090000
    .word 0x80000001, 0x28090000, 0x7ffffffe, 0x08090000, 0x7ffffffe, 0x28090000, 0x00000000, 0x08090000
    .word 0x00000000, 0x28090000, 0xfedcba98, 0x08090000, 0xfedcba98, 0x28090000, 0x80000001, 0x08090000
    .word 0x80000001, 0x28090000, 0x7ffffffe, 0x08090000, 0x7ffffffe, 0x28090000, 0x00000000, 0x08090000
    .word 0x00000000, 0x28090000, 0xfedcba98, 0x08090000, 0xfedcba98, 0x28090000, 0x80000001, 0x08090000
    .word 0x80000001, 0x28090000, 0x7ffffffe, 0x08090000, 0x7ffffffe, 0x28090000, 0x00000000, 0x08090000
    .word 0x00000000, 0x28090000, 0xfedcba98, 0x08090000, 0xfedcba98, 0x28090000, 0x80000001, 0x08090000
    .word 0x80000001, 0x28090000, 0x7ffffffe, 0x08090000, 0x7ffffffe, 0x28090000, 0x00000000, 0x08090000
    .word 0x00000000, 0x28090000, 0xfedcba98, 0x08090000, 0xfedcba98, 0x28090000, 0x80000001, 0x08090000
    .word 0x80000001, 0x28090000, 0x7ffffffe, 0x08090000, 0x7ffffffe, 0x28090000, 0x00000000, 0x08090000
    .word 0x00000000, 0x28090000, 0xfedcba98, 0x08090000, 0xfedcba98, 0x28090000, 0x80000001, 0x08090000
    .word 0x80000001, 0x28090000, 0x7ffffffe, 0x08090000, 0x7ffffffe, 0x28090000, 0x00000000, 0x08090000
    .word 0x00000000, 0x28090000, 0xfedcba98, 0x08090000, 0xfedcba98, 0x28090000, 0x80000001, 0x08090000
    .word 0x80000001, 0x28090000, 0x7ffffffe, 0x08090000, 0x7ffffffe, 0x28090000, 0x00000000, 0x08090000
    .word 0x00000000, 0x28090000, 0xfedcba98, 0x08090000, 0xfedcba98, 0x28090000, 0x80000001, 0x08090000
    .word 0x80000001, 0x28090000, 0x7ffffffe, 0x08090000, 0x7ffffffe, 0x28090000, 0x00000000, 0x08090000
    .word 0x00000000, 0x28090000, 0xfedcba98, 0x08090000, 0xfedcba98, 0x28090000, 0x80000001, 0x08090000
    .word 0x80000001, 0x28090000, 0x7ffffffe, 0x08090000, 0x7ffffffe, 0x28090000, 0x00000000, 0x08090000
    .word 0x00000000, 0x28090000, 0xfedcba98, 0x08090000, 0xfedcba98, 0x28090000, 0x80000001, 0x08090000
    .word 0x80000001, 0x28090000, 0x7ffffffe, 0x08090000, 0x7ffffffe, 0x28090000, 0x00000000, 0x08090000
    .word 0x00000000, 0x28090000, 0xfedcba98, 0x08090000, 0xfedcba98, 0x28090000, 0x80000001, 0x08090000
    .word 0x80000001, 0x28090000, 0x7ffffffe, 0x08090000, 0x7ffffffe, 0x28090000, 0x00000000, 0x08090000
    .word 0x00000000, 0x28090000, 0xfedcba98, 0x08090000, 0xfedcba98, 0x28090000, 0x80000001, 0x00000000
    .word 0x10000000, 0x80000001, 0x00000000, 0x30000000, 0x7ffffffe, 0x00000000, 0x10000000, 0x7ffffffe
    .word 0x00000000, 0x30000000, 0x80000001, 0x00000001, 0x10000000, 0x80000001, 0x00000001, 0x30000000
    .word 0x7ffffffe, 0x00000001, 0x10000000, 0x7ffffffe, 0x00000001, 0x30000000, 0x80000001, 0x0000001f
    .word 0x10000000, 0x80000001, 0x0000001f, 0x30000000, 0x7ffffffe, 0x0000001f, 0x10000000, 0x7ffffffe
    .word 0x0000001f, 0x30000000, 0x80000001, 0x00000020, 0x10000000, 0x80000001, 0x00000020, 0x30000000
    .word 0x7ffffffe, 0x00000020, 0x10000000, 0x7ffffffe, 0x00000020, 0x30000000, 0x80000001, 0x00000021
    .word 0x10000000, 0x80000001, 0x00000021, 0x30000000, 0x7ffffffe, 0x00000021, 0x10000000, 0x7ffffffe
    .word 0x00000021, 0x30000000, 0x80000001, 0x000000ff, 0x10000000, 0x80000001, 0x000000ff, 0x30000000
    .word 0x7ffffffe, 0x000000ff, 0x10000000, 0x7ffffffe, 0x000000ff, 0x30000000, 0x80000001, 0x00000100
    .word 0x10000000, 0x80000001, 0x00000100, 0x30000000, 0x7ffffffe, 0x00000100, 0x10000000, 0x7ffffffe
    .word 0x00000100, 0x30000000, 0x80000001, 0x00000101, 0x10000000, 0x80000001, 0x00000101, 0x30000000
    .word 0x7ffffffe, 0x00000101, 0x10000000, 0x7ffffffe, 0x00000101, 0x30000000, 0x80000001, 0x00000000
    .word 0x20060000, 0x80000001, 0x00000020, 0x20060000, 0x80000001, 0x00000021, 0x20060000, 0xc0000003
    .word 0x00000001, 0xf80a0000, 0xc0000003, 0x00000020, 0xf80a0000, 0x80000001, 0x00000000, 0x10000000
    .word 0x80000001, 0x00000000, 0x30000000, 0x7ffffffe, 0x00000000, 0x10000000, 0x7ffffffe, 0x00000000
    .word 0x30000000, 0x80000001, 0x00000001, 0x10000000, 0x80000001, 0x00000001, 0x30000000, 0x7ffffffe
    .word 0x00000001, 0x10000000, 0x7ffffffe, 0x00000001, 0x30000000, 0x80000001, 0x0000001f, 0x10000000
    .word 0x80000001, 0x0000001f, 0x30000000, 0x7ffffffe, 0x0000001f, 0x10000000, 0x7ffffffe, 0x0000001f
    .word 0x30000000, 0x80000001, 0x00000020, 0x10000000, 0x80000001, 0x00000020, 0x30000000, 0x7ffffffe
    .word 0x00000020, 0x10000000, 0x7ffffffe, 0x00000020, 0x30000000, 0x80000001, 0x00000021, 0x10000000
    .word 0x80000001, 0x00000021, 0x30000000, 0x7ffffffe, 0x00000021, 0x10000000, 0x7ffffffe, 0x00000021
    .word 0x30000000, 0x80000001, 0x000000ff, 0x10000000, 0x80000001, 0x000000ff, 0x30000000, 0x7ffffffe
    .word 0x000000ff, 0x10000000, 0x7ffffffe, 0x000000ff, 0x30000000, 0x80000001, 0x00000100, 0x10000000
    .word 0x80000001, 0x00000100, 0x30000000, 0x7ffffffe, 0x00000100, 0x10000000, 0x7ffffffe, 0x00000100
    .word 0x30000000, 0x80000001, 0x00000101, 0x10000000, 0x80000001, 0x00000101, 0x30000000, 0x7ffffffe
    .word 0x00000101, 0x10000000, 0x7ffffffe, 0x00000101, 0x30000000, 0x80000001, 0x00000000, 0x20060000
    .word 0x80000001, 0x00000020, 0x20060000, 0x80000001, 0x00000021, 0x20060000, 0xc0000003, 0x00000001
    .word 0xf80a0000, 0xc0000003, 0x00000020, 0xf80a0000, 0x80000001, 0x00000000, 0x10000000, 0x80000001
    .word 0x00000000, 0x30000000, 0x7ffffffe, 0x00000000, 0x10000000, 0x7ffffffe, 0x00000000, 0x30000000
    .word 0x80000001, 0x00000001, 0x10000000, 0x80000001, 0x00000001, 0x30000000, 0x7ffffffe, 0x00000001
    .word 0x10000000, 0x7ffffffe, 0x00000001, 0x30000000, 0x80000001, 0x0000001f, 0x10000000, 0x80000001
    .word 0x0000001f, 0x30000000, 0x7ffffffe, 0x0000001f, 0x10000000, 0x7ffffffe, 0x0000001f, 0x30000000
    .word 0x80000001, 0x00000020, 0x10000000, 0x80000001, 0x00000020, 0x30000000, 0x7ffffffe, 0x00000020
    .word 0x10000000, 0x7ffffffe, 0x00000020, 0x30000000, 0x80000001, 0x00000021, 0x10000000, 0x80000001
    .word 0x00000021, 0x30000000, 0x7ffffffe, 0x00000021, 0x10000000, 0x7ffffffe, 0x00000021, 0x30000000
    .word 0x80000001, 0x000000ff, 0x10000000, 0x80000001, 0x000000ff, 0x30000000, 0x7ffffffe, 0x000000ff
    .word 0x10000000, 0x7ffffffe, 0x000000ff, 0x30000000, 0x80000001, 0x00000100, 0x10000000, 0x80000001
    .word 0x00000100, 0x30000000, 0x7ffffffe, 0x00000100, 0x10000000, 0x7ffffffe, 0x00000100, 0x30000000
    .word 0x80000001, 0x00000101, 0x10000000, 0x80000001, 0x00000101, 0x30000000, 0x7ffffffe, 0x00000101
    .word 0x10000000, 0x7ffffffe, 0x00000101, 0x30000000, 0x80000001, 0x00000000, 0x20060000, 0x80000001
    .word 0x00000020, 0x20060000, 0x80000001, 0x00000021, 0x20060000, 0xc0000003, 0x00000001, 0xf80a0000
    .word 0xc0000003, 0x00000020, 0xf80a0000, 0x80000001, 0x00000000, 0x10000000, 0x80000001, 0x00000000
    .word 0x30000000, 0x7ffffffe, 0x00000000, 0x10000000, 0x7ffffffe, 0x00000000, 0x30000000, 0x80000001
    .word 0x00000001, 0x10000000, 0x80000001, 0x00000001, 0x30000000, 0x7ffffffe, 0x00000001, 0x10000000
    .word 0x7ffffffe, 0x00000001, 0x30000000, 0x80000001, 0x0000001f, 0x10000000, 0x80000001, 0x0000001f
    .word 0x30000000, 0x7ffffffe, 0x0000001f, 0x10000000, 0x7ffffffe, 0x0000001f, 0x30000000, 0x80000001
    .word 0x00000020, 0x10000000, 0x80000001, 0x00000020, 0x30000000, 0x7ffffffe, 0x00000020, 0x10000000
    .word 0x7ffffffe, 0x00000020, 0x30000000, 0x80000001, 0x00000021, 0x10000000, 0x80000001, 0x00000021
    .word 0x30000000, 0x7ffffffe, 0x00000021, 0x10000000, 0x7ffffffe, 0x00000021, 0x30000000, 0x80000001
    .word 0x000000ff, 0x10000000, 0x80000001, 0x000000ff, 0x30000000, 0x7ffffffe, 0x000000ff, 0x10000000
    .word 0x7ffffffe, 0x000000ff, 0x30000000, 0x80000001, 0x00000100, 0x10000000, 0x80000001, 0x00000100
    .word 0x30000000, 0x7ffffffe, 0x00000100, 0x10000000, 0x7ffffffe, 0x00000100, 0x30000000, 0x80000001
    .word 0x00000101, 0x10000000, 0x80000001, 0x00000101, 0x30000000, 0x7ffffffe, 0x00000101, 0x10000000
    .word 0x7ffffffe, 0x00000101, 0x30000000, 0x80000001, 0x00000000, 0x20060000, 0x80000001, 0x00000020
    .word 0x20060000, 0x80000001, 0x00000021, 0x20060000, 0xc0000003, 0x00000001, 0xf80a0000, 0xc0000003
    .word 0x00000020, 0xf80a0000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0x80000001, 0x90000000
    .word 0x80000001, 0x60000000, 0x80000001, 0x90000000, 0x80000001, 0x60000000, 0x80000001, 0x90000000
    .word 0x80000001, 0x60000000, 0x80000001, 0x90000000, 0x80000001, 0x60000000, 0x80000001, 0x90000000
    .word 0x80000001, 0x60000000, 0x80000001, 0x90000000, 0x80000001, 0x60000000, 0x80000001, 0x90000000
    .word 0x80000001, 0x60000000, 0x80000001, 0x90000000, 0x80000001, 0x60000000, 0x80000001, 0x90000000
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00
    .word 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000
    .word 0xf0f0ff00, 0x80000001, 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0xf0f0ff00, 0x80000001
    .word 0x90000000, 0xf0f0ff00, 0x80000001, 0x60000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x10000000, 0x80017fff, 0x30000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x10000000, 0x80017fff, 0x30000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x10000000, 0x80017fff, 0x30000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x10000000, 0x80017fff, 0x30000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x10000000, 0x80017fff, 0x30000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x10000000, 0x80017fff, 0x30000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x10000000, 0x80017fff, 0x30000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x10000000, 0x80017fff, 0x30000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x88000000, 0xa8000000, 0x10000000, 0x30000000, 0x88000000, 0xa8000000, 0x10000000, 0x30000000
    .word 0x88000000, 0xa8000000, 0x10000000, 0x30000000, 0x88000000, 0xa8000000, 0x10000000, 0x30000000
    .word 0x88000000, 0xa8000000, 0x88000000, 0xa8000000, 0x10000000, 0x30000000, 0x88000000, 0xa8000000
    .word 0x10000000, 0x30000000, 0x88000000, 0xa8000000, 0x10000000, 0x30000000, 0x88000000, 0xa8000000
    .word 0x10000000, 0x30000000, 0x88000000, 0xa8000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x10000000, 0x80017fff, 0x30000000, 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x10000000, 0x80017fff, 0x30000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x10000000, 0x80017fff, 0x30000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x10000000, 0x80017fff, 0x30000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x80017fff, 0x10000000, 0x80017fff, 0x30000000
    .word 0x80017fff, 0x88000000, 0x80017fff, 0xa8000000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x78030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x78030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x78030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x78030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x78030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x78030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x78030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x78030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0x00000000, 0x00000000, 0x7fffffff, 0xf80a0000
    .word 0x80000000, 0x20050000, 0xffffffff, 0x58030000, 0xfffff001, 0xf80a0000, 0xfffff001, 0xf80a0000
    .word 0xfffff001, 0x00000000, 0xfffff001, 0x00000000, 0xfffff001, 0x00000000, 0x7ffffffe, 0x00000000
    .word 0x00000fff, 0x20050000, 0x00000fff, 0x20050000, 0x00000fff, 0xf80a0000, 0x00000fff, 0xf80a0000
    .word 0x00000fff, 0xf80a0000, 0x80000000, 0xf80a0000, 0x00000000, 0xf80a0000, 0x80000000, 0xf80a0000
    .word 0xffffffff, 0xffffffff, 0x00000000, 0xffffffff, 0xffffffff, 0x00000000, 0xffffffff, 0xffffffff
    .word 0xffffffff, 0x00000000, 0xffffffff, 0xffffffff, 0xffffffff, 0x00000000, 0xffffffff, 0xffffffff
    .word 0x00000000, 0xffffffff, 0xffffffff, 0x00000000, 0xffffffff, 0xffffffff, 0xffffffff, 0xffffffff
    .word 0x00000000, 0xffffffff, 0xffffffff, 0xffffffff, 0xffffffff, 0x00000000, 0xffffffff, 0xffffffff
    .word 0xffffffff, 0xffffffff, 0x00000000, 0x80000000, 0x80000000, 0xf80a0000, 0x80000000, 0x80000000
    .word 0xf80a0000, 0x80000000, 0x80000000, 0x00000001, 0xf80a0000, 0x80000000, 0x80000000, 0x00000000
    .word 0xf80a0000, 0x80000000, 0x80000000, 0xf80a0000, 0x80000000, 0x80000000, 0xf80a0000, 0x00000001
    .word 0x00000000, 0x80000000, 0x80000000, 0xf80a0000, 0x00000001, 0x00000000, 0x80000000, 0x80000000
    .word 0xf80a0000, 0x00000001, 0x00000000, 0x80000000, 0x80000000, 0xf80a0000, 0x7fffffff, 0x7fffffff
    .word 0x20050000, 0x7fffffff, 0x7fffffff, 0x20050000, 0x7fffffff, 0x7fffffff, 0x80000000, 0x20050000
    .word 0x7fffffff, 0x7fffffff, 0x7fffffff, 0x20050000, 0x7fffffff, 0x7fffffff, 0x20050000, 0x7fffffff
    .word 0x7fffffff, 0x20050000, 0x80000000, 0x7fffffff, 0x7fffffff, 0x7fffffff, 0x20050000, 0x80000000
    .word 0x7fffffff, 0x7fffffff, 0x7fffffff, 0x20050000, 0x80000000, 0x7fffffff, 0x7fffffff, 0x7fffffff
    .word 0x20050000, 0x80000000, 0xffffffff, 0x58030000, 0xffffffff, 0x80000000, 0x58030000, 0x80000000
    .word 0xffffffff, 0x00000000, 0x58030000, 0x80000000, 0xffffffff, 0x80000000, 0x58030000, 0x80000000
    .word 0xffffffff, 0x58030000, 0x80000000, 0xffffffff, 0x58030000, 0x00000000, 0x80000000, 0x80000000
    .word 0xffffffff, 0x58030000, 0x00000000, 0x80000000, 0x80000000, 0xffffffff, 0x58030000, 0x00000000
    .word 0x80000000, 0x80000000, 0xffffffff, 0x58030000, 0x12345678, 0xfedcba98, 0x00000000, 0xfedcba98
    .word 0x12345678, 0x00000000, 0x12345678, 0xfedcba98, 0x12345678, 0x00000000, 0x12345678, 0xfedcba98
    .word 0x9abcdef0, 0x00000000, 0x12345678, 0xfedcba98, 0x00000000, 0x12345678, 0xfedcba98, 0x00000000
    .word 0x12345678, 0x9abcdef0, 0x12345678, 0xfedcba98, 0x00000000, 0x12345678, 0x9abcdef0, 0x12345678
    .word 0xfedcba98, 0x00000000, 0x12345678, 0x9abcdef0, 0x12345678, 0xfedcba98, 0x00000000, 0x00000000
    .word 0xffffffff, 0xf80a0000, 0xffffffff, 0x00000000, 0xf80a0000, 0x00000000, 0xffffffff, 0xffffffff
    .word 0xf80a0000, 0x00000000, 0xffffffff, 0xffffffff, 0xf80a0000, 0x00000000, 0xffffffff, 0xf80a0000
    .word 0x00000000, 0xffffffff, 0xf80a0000, 0xffffffff, 0xffffffff, 0x00000000, 0xffffffff, 0xf80a0000
    .word 0xffffffff, 0xffffffff, 0x00000000, 0xffffffff, 0xf80a0000, 0xffffffff, 0xffffffff, 0x00000000
    .word 0xffffffff, 0xf80a0000, 0x00010000, 0x00010000, 0x20050000, 0x00010000, 0x00010000, 0x20050000
    .word 0x00010000, 0x00010000, 0x00000001, 0x20050000, 0x00010000, 0x00010000, 0x00000000, 0x20050000
    .word 0x00010000, 0x00010000, 0x20050000, 0x00010000, 0x00010000, 0x20050000, 0x00000001, 0x00000000
    .word 0x00010000, 0x00010000, 0x20050000, 0x00000001, 0x00000000, 0x00010000, 0x00010000, 0x20050000
    .word 0x00000001, 0x00000000, 0x00010000, 0x00010000, 0x20050000, 0x3c9a51e7, 0xa5f0961b, 0x58030000
    .word 0xa5f0961b, 0x3c9a51e7, 0x58030000, 0x3c9a51e7, 0xa5f0961b, 0x80000000, 0x58030000, 0x3c9a51e7
    .word 0xa5f0961b, 0x7fffffff, 0x58030000, 0x3c9a51e7, 0xa5f0961b, 0x58030000, 0x3c9a51e7, 0xa5f0961b
    .word 0x58030000, 0x80000000, 0x7fffffff, 0x3c9a51e7, 0xa5f0961b, 0x58030000, 0x80000000, 0x7fffffff
    .word 0x3c9a51e7, 0xa5f0961b, 0x58030000, 0x80000000, 0x7fffffff, 0x3c9a51e7, 0xa5f0961b, 0x58030000
    .word 0x00000007, 0x00000002, 0x00000000, 0xfffffff9, 0x00000002, 0xf80a0000, 0x00000007, 0xfffffffe
    .word 0x20050000, 0xfffffff9, 0xfffffffe, 0x58030000, 0x80000000, 0xffffffff, 0x00000000, 0x80000000
    .word 0x00000001, 0xf80a0000, 0x12345678, 0x00000000, 0x20050000, 0x00000000, 0x00000000, 0x58030000
    .word 0xffffffff, 0xffffffff, 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000, 0x00000001, 0xffffffff
    .word 0x20050000, 0x12345678, 0x00001234, 0x58030000, 0x80000000, 0x00000002, 0x00000000, 0x00000007
    .word 0x00000002, 0x00000000, 0xfffffff9, 0x00000002, 0xf80a0000, 0x00000007, 0xfffffffe, 0x20050000
    .word 0xfffffff9, 0xfffffffe, 0x58030000, 0x80000000, 0xffffffff, 0x00000000, 0x80000000, 0x00000001
    .word 0xf80a0000, 0x12345678, 0x00000000, 0x20050000, 0x00000000, 0x00000000, 0x58030000, 0xffffffff
    .word 0xffffffff, 0x00000000, 0xffffffff, 0x00000001, 0xf80a0000, 0x00000001, 0xffffffff, 0x20050000
    .word 0x12345678, 0x00001234, 0x58030000, 0x80000000, 0x00000002, 0x00000000, 0x80008000, 0x80008000
    .word 0x00000000, 0x7fff7fff, 0x80018001, 0xf80a0000, 0x00017fff, 0xffff8000, 0x20050000, 0x12345678
    .word 0xfedcba98, 0x58030000, 0x7fff8000, 0x80007fff, 0x00000000, 0x3c9a51e7, 0xa5f0961b, 0xf80a0000
    .word 0x80008000, 0x80008000, 0x7fffffff, 0x00000000, 0x7fff7fff, 0x80018001, 0x80000000, 0xf00a0000
    .word 0x00017fff, 0xffff8000, 0x00000000, 0x08000000, 0x12345678, 0xfedcba98, 0xffffffff, 0x50030000
    .word 0x7fff8000, 0x80007fff, 0x40000000, 0x00000000, 0x3c9a51e7, 0xa5f0961b, 0x6b1d2c83, 0xf00a0000
    .word 0xffffffff, 0x7fffffff, 0x80008000, 0x80008000, 0x00000000, 0x80000000, 0x00000000, 0x7fff7fff
    .word 0x80018001, 0xf80a0000, 0x00000000, 0xffffffff, 0x00017fff, 0xffff8000, 0x20050000, 0xffffffff
    .word 0x40000000, 0x12345678, 0xfedcba98, 0x58030000, 0x80008000, 0x80008000, 0x00000000, 0x7fff7fff
    .word 0x80018001, 0xf80a0000, 0x00017fff, 0xffff8000, 0x20050000, 0x12345678, 0xfedcba98, 0x58030000
    .word 0x7fff8000, 0x80007fff, 0x00000000, 0x3c9a51e7, 0xa5f0961b, 0xf80a0000, 0x80008000, 0x80008000
    .word 0x7fffffff, 0x00000000, 0x7fff7fff, 0x80018001, 0x80000000, 0xf00a0000, 0x00017fff, 0xffff8000
    .word 0x00000000, 0x08000000, 0x12345678, 0xfedcba98, 0xffffffff, 0x50030000, 0x7fff8000, 0x80007fff
    .word 0x40000000, 0x00000000, 0x3c9a51e7, 0xa5f0961b, 0x6b1d2c83, 0xf00a0000, 0xffffffff, 0x7fffffff
    .word 0x80008000, 0x80008000, 0x00000000, 0x80000000, 0x00000000, 0x7fff7fff, 0x80018001, 0xf80a0000
    .word 0x00000000, 0xffffffff, 0x00017fff, 0xffff8000, 0x20050000, 0xffffffff, 0x40000000, 0x12345678
    .word 0xfedcba98, 0x58030000, 0x80008000, 0x80008000, 0x00000000, 0x7fff7fff, 0x80018001, 0xf80a0000
    .word 0x00017fff, 0xffff8000, 0x20050000, 0x12345678, 0xfedcba98, 0x58030000, 0x7fff8000, 0x80007fff
    .word 0x00000000, 0x3c9a51e7, 0xa5f0961b, 0xf80a0000, 0x80008000, 0x80008000, 0x7fffffff, 0x00000000
    .word 0x7fff7fff, 0x80018001, 0x80000000, 0xf00a0000, 0x00017fff, 0xffff8000, 0x00000000, 0x08000000
    .word 0x12345678, 0xfedcba98, 0xffffffff, 0x50030000, 0x7fff8000, 0x80007fff, 0x40000000, 0x00000000
    .word 0x3c9a51e7, 0xa5f0961b, 0x6b1d2c83, 0xf00a0000, 0xffffffff, 0x7fffffff, 0x80008000, 0x80008000
    .word 0x00000000, 0x80000000, 0x00000000, 0x7fff7fff, 0x80018001, 0xf80a0000, 0x00000000, 0xffffffff
    .word 0x00017fff, 0xffff8000, 0x20050000, 0xffffffff, 0x40000000, 0x12345678, 0xfedcba98, 0x58030000
    .word 0x80008000, 0x80008000, 0x00000000, 0x7fff7fff, 0x80018001, 0xf80a0000, 0x00017fff, 0xffff8000
    .word 0x20050000, 0x12345678, 0xfedcba98, 0x58030000, 0x7fff8000, 0x80007fff, 0x00000000, 0x3c9a51e7
    .word 0xa5f0961b, 0xf80a0000, 0x80008000, 0x80008000, 0x7fffffff, 0x00000000, 0x7fff7fff, 0x80018001
    .word 0x80000000, 0xf00a0000, 0x00017fff, 0xffff8000, 0x00000000, 0x08000000, 0x12345678, 0xfedcba98
    .word 0xffffffff, 0x50030000, 0x7fff8000, 0x80007fff, 0x40000000, 0x00000000, 0x3c9a51e7, 0xa5f0961b
    .word 0x6b1d2c83, 0xf00a0000, 0xffffffff, 0x7fffffff, 0x80008000, 0x80008000, 0x00000000, 0x80000000
    .word 0x00000000, 0x7fff7fff, 0x80018001, 0xf80a0000, 0x00000000, 0xffffffff, 0x00017fff, 0xffff8000
    .word 0x20050000, 0xffffffff, 0x40000000, 0x12345678, 0xfedcba98, 0x58030000, 0x7fffffff, 0x7fff7fff
    .word 0x00000000, 0x7fffffff, 0x7fff7fff, 0x7fffffff, 0x00000000, 0x80000000, 0x80008000, 0xf80a0000
    .word 0x80000000, 0x80008000, 0x80000000, 0xf00a0000, 0xffffffff, 0x00010001, 0x20050000, 0xffffffff
    .word 0x00010001, 0x00000000, 0x20050000, 0x12345678, 0xfedcba98, 0x58030000, 0x12345678, 0xfedcba98
    .word 0xffffffff, 0x08000000, 0x3c9a51e7, 0xa5f0961b, 0x00000000, 0x3c9a51e7, 0xa5f0961b, 0x40000000
    .word 0x00000000, 0x80000000, 0x7fff8000, 0xf80a0000, 0x80000000, 0x7fff8000, 0x6b1d2c83, 0xf00a0000
    .word 0x7fffffff, 0x7fff7fff, 0x00000000, 0x7fffffff, 0x7fff7fff, 0x7fffffff, 0x00000000, 0x80000000
    .word 0x80008000, 0xf80a0000, 0x80000000, 0x80008000, 0x80000000, 0xf00a0000, 0xffffffff, 0x00010001
    .word 0x20050000, 0xffffffff, 0x00010001, 0x00000000, 0x20050000, 0x12345678, 0xfedcba98, 0x58030000
    .word 0x12345678, 0xfedcba98, 0xffffffff, 0x08000000, 0x3c9a51e7, 0xa5f0961b, 0x00000000, 0x3c9a51e7
    .word 0xa5f0961b, 0x40000000, 0x00000000, 0x80000000, 0x7fff8000, 0xf80a0000, 0x80000000, 0x7fff8000
    .word 0x6b1d2c83, 0xf00a0000, 0x80008000, 0x80008000, 0x00000000, 0x7fff7fff, 0x80018001, 0xf00a0000
    .word 0x00017fff, 0xffff8000, 0x20050000, 0x12345678, 0xfedcba98, 0x08000000, 0x7fff8000, 0x80007fff
    .word 0x00000000, 0x3c9a51e7, 0xa5f0961b, 0xf00a0000, 0x80008000, 0x80008000, 0x00000000, 0x7fff7fff
    .word 0x80018001, 0xf00a0000, 0x00017fff, 0xffff8000, 0x20050000, 0x12345678, 0xfedcba98, 0x08000000
    .word 0x7fff8000, 0x80007fff, 0x00000000, 0x3c9a51e7, 0xa5f0961b, 0xf00a0000, 0x80008000, 0x80008000
    .word 0x00000000, 0x7fff7fff, 0x80018001, 0xf00a0000, 0x00017fff, 0xffff8000, 0x20050000, 0x12345678
    .word 0xfedcba98, 0x08000000, 0x7fff8000, 0x80007fff, 0x00000000, 0x3c9a51e7, 0xa5f0961b, 0xf00a0000
    .word 0x80008000, 0x80008000, 0x00000000, 0x7fff7fff, 0x80018001, 0xf00a0000, 0x00017fff, 0xffff8000
    .word 0x20050000, 0x12345678, 0xfedcba98, 0x08000000, 0x7fff8000, 0x80007fff, 0x00000000, 0x3c9a51e7
    .word 0xa5f0961b, 0xf00a0000, 0x80008000, 0x80008000, 0x80000000, 0x00000000, 0x7fff7fff, 0x80018001
    .word 0x00000000, 0xf00a0000, 0x00017fff, 0xffff8000, 0xffffffff, 0x20050000, 0x12345678, 0xfedcba98
    .word 0x40000000, 0x08000000, 0x7fff8000, 0x80007fff, 0x6b1d2c83, 0x00000000, 0x3c9a51e7, 0xa5f0961b
    .word 0x7fffffff, 0xf00a0000, 0x80008000, 0x80008000, 0x80000000, 0x00000000, 0x7fff7fff, 0x80018001
    .word 0x00000000, 0xf00a0000, 0x00017fff, 0xffff8000, 0xffffffff, 0x20050000, 0x12345678, 0xfedcba98
    .word 0x40000000, 0x08000000, 0x7fff8000, 0x80007fff, 0x6b1d2c83, 0x00000000, 0x3c9a51e7, 0xa5f0961b
    .word 0x7fffffff, 0xf00a0000, 0x80008000, 0x80008000, 0x80000000, 0x00000000, 0x7fff7fff, 0x80018001
    .word 0x00000000, 0xf00a0000, 0x00017fff, 0xffff8000, 0xffffffff, 0x20050000, 0x12345678, 0xfedcba98
    .word 0x40000000, 0x08000000, 0x7fff8000, 0x80007fff, 0x6b1d2c83, 0x00000000, 0x3c9a51e7, 0xa5f0961b
    .word 0x7fffffff, 0xf00a0000, 0x80008000, 0x80008000, 0x80000000, 0x00000000, 0x7fff7fff, 0x80018001
    .word 0x00000000, 0xf00a0000, 0x00017fff, 0xffff8000, 0xffffffff, 0x20050000, 0x12345678, 0xfedcba98
    .word 0x40000000, 0x08000000, 0x7fff8000, 0x80007fff, 0x6b1d2c83, 0x00000000, 0x3c9a51e7, 0xa5f0961b
    .word 0x7fffffff, 0xf00a0000, 0xffffffff, 0x7fffffff, 0x80008000, 0x80008000, 0x00000000, 0x80000000
    .word 0x7fffffff, 0x7fff7fff, 0x80018001, 0xf80a0000, 0x00000000, 0x80000000, 0x00017fff, 0xffff8000
    .word 0x20050000, 0xffffffff, 0x00000000, 0x12345678, 0xfedcba98, 0x58030000, 0x40000000, 0xffffffff
    .word 0x7fff8000, 0x80007fff, 0x00000000, 0xffffffff, 0x7fffffff, 0x80008000, 0x80008000, 0x00000000
    .word 0x80000000, 0x7fffffff, 0x7fff7fff, 0x80018001, 0xf80a0000, 0x00000000, 0x80000000, 0x00017fff
    .word 0xffff8000, 0x20050000, 0xffffffff, 0x00000000, 0x12345678, 0xfedcba98, 0x58030000, 0x40000000
    .word 0xffffffff, 0x7fff8000, 0x80007fff, 0x00000000, 0xffffffff, 0x7fffffff, 0x80008000, 0x80008000
    .word 0x00000000, 0x80000000, 0x7fffffff, 0x7fff7fff, 0x80018001, 0xf80a0000, 0x00000000, 0x80000000
    .word 0x00017fff, 0xffff8000, 0x20050000, 0xffffffff, 0x00000000, 0x12345678, 0xfedcba98, 0x58030000
    .word 0x40000000, 0xffffffff, 0x7fff8000, 0x80007fff, 0x00000000, 0xffffffff, 0x7fffffff, 0x80008000
    .word 0x80008000, 0x00000000, 0x80000000, 0x7fffffff, 0x7fff7fff, 0x80018001, 0xf80a0000, 0x00000000
    .word 0x80000000, 0x00017fff, 0xffff8000, 0x20050000, 0xffffffff, 0x00000000, 0x12345678, 0xfedcba98
    .word 0x58030000, 0x40000000, 0xffffffff, 0x7fff8000, 0x80007fff, 0x00000000, 0x80000000, 0x80000000
    .word 0x00000000, 0x7fffffff, 0x7fffffff, 0xf80a0000, 0xffffffff, 0x00000001, 0x20050000, 0x12345678
    .word 0xfedcba98, 0x58030000, 0x3c9a51e7, 0xa5f0961b, 0x00000000, 0x00010000, 0x00008000, 0xf80a0000
    .word 0x80000000, 0x80000000, 0x00000000, 0x7fffffff, 0x7fffffff, 0xf80a0000, 0xffffffff, 0x00000001
    .word 0x20050000, 0x12345678, 0xfedcba98, 0x58030000, 0x3c9a51e7, 0xa5f0961b, 0x00000000, 0x00010000
    .word 0x00008000, 0xf80a0000, 0x80000000, 0x80000000, 0x7fffffff, 0x00000000, 0x7fffffff, 0x7fffffff
    .word 0x80000000, 0xf80a0000, 0xffffffff, 0x00000001, 0x00000000, 0x20050000, 0x12345678, 0xfedcba98
    .word 0xffffffff, 0x58030000, 0x3c9a51e7, 0xa5f0961b, 0x40000000, 0x00000000, 0x00010000, 0x00008000
    .word 0x6b1d2c83, 0xf80a0000, 0x80000000, 0x80000000, 0x7fffffff, 0x00000000, 0x7fffffff, 0x7fffffff
    .word 0x80000000, 0xf80a0000, 0xffffffff, 0x00000001, 0x00000000, 0x20050000, 0x12345678, 0xfedcba98
    .word 0xffffffff, 0x58030000, 0x3c9a51e7, 0xa5f0961b, 0x40000000, 0x00000000, 0x00010000, 0x00008000
    .word 0x6b1d2c83, 0xf80a0000, 0x80000000, 0x80000000, 0x7fffffff, 0x00000000, 0x7fffffff, 0x7fffffff
    .word 0x80000000, 0xf80a0000, 0xffffffff, 0x00000001, 0x00000000, 0x20050000, 0x12345678, 0xfedcba98
    .word 0xffffffff, 0x58030000, 0x3c9a51e7, 0xa5f0961b, 0x40000000, 0x00000000, 0x00010000, 0x00008000
    .word 0x6b1d2c83, 0xf80a0000, 0x80000000, 0x80000000, 0x7fffffff, 0x00000000, 0x7fffffff, 0x7fffffff
    .word 0x80000000, 0xf80a0000, 0xffffffff, 0x00000001, 0x00000000, 0x20050000, 0x12345678, 0xfedcba98
    .word 0xffffffff, 0x58030000, 0x3c9a51e7, 0xa5f0961b, 0x40000000, 0x00000000, 0x00010000, 0x00008000
    .word 0x6b1d2c83, 0xf80a0000, 0x7fffffff, 0x00000001, 0x00000000, 0x80000000, 0xffffffff, 0xf00a0000
    .word 0x80000000, 0x00000001, 0x20050000, 0x40000000, 0x40000000, 0x50030000, 0xc0000000, 0xc0000000
    .word 0x00000000, 0x12345678, 0xfedcba98, 0xf80a0000, 0x00000000, 0x80000000, 0x20050000, 0x60000000
    .word 0x20000000, 0x50030000, 0x7fffffff, 0x00000001, 0x00000000, 0x80000000, 0xffffffff, 0xf00a0000
    .word 0x80000000, 0x00000001, 0x20050000, 0x40000000, 0x40000000, 0x50030000, 0xc0000000, 0xc0000000
    .word 0x00000000, 0x12345678, 0xfedcba98, 0xf80a0000, 0x00000000, 0x80000000, 0x20050000, 0x60000000
    .word 0x20000000, 0x50030000, 0x7fffffff, 0x00000001, 0x00000000, 0x80000000, 0xffffffff, 0xf00a0000
    .word 0x80000000, 0x00000001, 0x20050000, 0x40000000, 0x40000000, 0x50030000, 0xc0000000, 0xc0000000
    .word 0x00000000, 0x12345678, 0xfedcba98, 0xf80a0000, 0x00000000, 0x80000000, 0x20050000, 0x60000000
    .word 0x20000000, 0x50030000, 0x7fffffff, 0x00000001, 0x00000000, 0x80000000, 0xffffffff, 0xf00a0000
    .word 0x80000000, 0x00000001, 0x20050000, 0x40000000, 0x40000000, 0x50030000, 0xc0000000, 0xc0000000
    .word 0x00000000, 0x12345678, 0xfedcba98, 0xf80a0000, 0x00000000, 0x80000000, 0x20050000, 0x60000000
    .word 0x20000000, 0x50030000, 0x00000000, 0x08000000, 0x0000007f, 0xf00a0000, 0x00000080, 0x20050000
    .word 0xffffff80, 0x50030000, 0xffffff7f, 0x00000000, 0x7fffffff, 0xf00a0000, 0x80000000, 0x20050000
    .word 0x00008000, 0x50030000, 0xffff8000, 0x00000000, 0x12345678, 0xf00a0000, 0x00000000, 0x08000000
    .word 0x0000007f, 0xf00a0000, 0x00000080, 0x20050000, 0xffffff80, 0x50030000, 0xffffff7f, 0x00000000
    .word 0x7fffffff, 0xf00a0000, 0x80000000, 0x20050000, 0x00008000, 0x50030000, 0xffff8000, 0x00000000
    .word 0x12345678, 0xf00a0000, 0x00000000, 0x08000000, 0x0000007f, 0xf00a0000, 0x00000080, 0x20050000
    .word 0xffffff80, 0x50030000, 0xffffff7f, 0x00000000, 0x7fffffff, 0xf00a0000, 0x80000000, 0x20050000
    .word 0x00008000, 0x50030000, 0xffff8000, 0x00000000, 0x12345678, 0xf00a0000, 0x00000000, 0x08000000
    .word 0x0000007f, 0xf00a0000, 0x00000080, 0x20050000, 0xffffff80, 0x50030000, 0xffffff7f, 0x00000000
    .word 0x7fffffff, 0xf00a0000, 0x80000000, 0x20050000, 0x00008000, 0x50030000, 0xffff8000, 0x00000000
    .word 0x12345678, 0xf00a0000, 0x00000000, 0x08000000, 0x0000007f, 0xf00a0000, 0x00000080, 0x20050000
    .word 0xffffff80, 0x50030000, 0xffffff7f, 0x00000000, 0x7fffffff, 0xf00a0000, 0x80000000, 0x20050000
    .word 0x00008000, 0x50030000, 0xffff8000, 0x00000000, 0x12345678, 0xf00a0000, 0x00000000, 0x08000000
    .word 0x0000007f, 0xf00a0000, 0x00000080, 0x20050000, 0xffffff80, 0x50030000, 0xffffff7f, 0x00000000
    .word 0x7fffffff, 0xf00a0000, 0x80000000, 0x20050000, 0x00008000, 0x50030000, 0xffff8000, 0x00000000
    .word 0x12345678, 0xf00a0000, 0x00000000, 0x08000000, 0x0000007f, 0xf00a0000, 0x00000080, 0x20050000
    .word 0xffffff80, 0x50030000, 0xffffff7f, 0x00000000, 0x7fffffff, 0xf00a0000, 0x80000000, 0x20050000
    .word 0x00008000, 0x50030000, 0xffff8000, 0x00000000, 0x12345678, 0xf00a0000, 0x00000000, 0x08000000
    .word 0x0000007f, 0xf00a0000, 0x00000080, 0x20050000, 0xffffff80, 0x50030000, 0xffffff7f, 0x00000000
    .word 0x7fffffff, 0xf00a0000, 0x80000000, 0x20050000, 0x00008000, 0x50030000, 0xffff8000, 0x00000000
    .word 0x12345678, 0xf00a0000, 0x08000000, 0x00000000, 0x08000000, 0x00000000, 0xf7ffffff, 0x00000000
    .word 0xf7ffffff, 0x00000000, 0x7fffffff, 0x00000000, 0x7fffffff, 0x00000000, 0x08000000, 0x00000000
    .word 0x08000000, 0x00000000, 0xf7ffffff, 0x00000000, 0xf7ffffff, 0x00000000, 0x7fffffff, 0x00000000
    .word 0x7fffffff, 0x00000000, 0x08000000, 0x00000000, 0x08000000, 0x00000000, 0xf7ffffff, 0x00000000
    .word 0xf7ffffff, 0x00000000, 0x7fffffff, 0x00000000, 0x7fffffff, 0x00000000, 0x08000000, 0x00000000
    .word 0x08000000, 0x00000000, 0xf7ffffff, 0x00000000, 0xf7ffffff, 0x00000000, 0x7fffffff, 0x00000000
    .word 0x7fffffff, 0x00000000, 0x7fff8000, 0x00000000, 0x007fff80, 0xf00a0000, 0x0100feff, 0x20050000
    .word 0x12345678, 0x50030000, 0x00000000, 0x00000000, 0x80017fff, 0xf00a0000, 0x7fff8000, 0x00000000
    .word 0x007fff80, 0xf00a0000, 0x0100feff, 0x20050000, 0x12345678, 0x50030000, 0x00000000, 0x00000000
    .word 0x80017fff, 0xf00a0000, 0x7fff8000, 0x00000000, 0x007fff80, 0xf00a0000, 0x0100feff, 0x20050000
    .word 0x12345678, 0x50030000, 0x00000000, 0x00000000, 0x80017fff, 0xf00a0000, 0x7fff8000, 0x00000000
    .word 0x007fff80, 0xf00a0000, 0x0100feff, 0x20050000, 0x12345678, 0x50030000, 0x00000000, 0x00000000
    .word 0x80017fff, 0xf00a0000, 0x7fff8000, 0x00000000, 0x007fff80, 0xf00a0000, 0x0100feff, 0x20050000
    .word 0x12345678, 0x50030000, 0x00000000, 0x00000000, 0x80017fff, 0xf00a0000, 0x7fff8000, 0x00000000
    .word 0x007fff80, 0xf00a0000, 0x0100feff, 0x20050000, 0x12345678, 0x50030000, 0x00000000, 0x00000000
    .word 0x80017fff, 0xf00a0000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000
    .word 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98
    .word 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000
    .word 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000
    .word 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff
    .word 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff
    .word 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000
    .word 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b
    .word 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000
    .word 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000
    .word 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001
    .word 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff
    .word 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000
    .word 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff
    .word 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678
    .word 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000
    .word 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001
    .word 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff
    .word 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000
    .word 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01
    .word 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7
    .word 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000
    .word 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98
    .word 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000
    .word 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000
    .word 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff
    .word 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff
    .word 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000
    .word 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b
    .word 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000
    .word 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000
    .word 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001
    .word 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff
    .word 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000
    .word 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff
    .word 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678
    .word 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000
    .word 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001
    .word 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff
    .word 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000
    .word 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01
    .word 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7
    .word 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000
    .word 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98
    .word 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000
    .word 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000
    .word 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff
    .word 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff
    .word 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000
    .word 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b
    .word 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000
    .word 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000
    .word 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001
    .word 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff
    .word 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000
    .word 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff
    .word 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678
    .word 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000
    .word 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001
    .word 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff
    .word 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000
    .word 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01
    .word 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7
    .word 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000
    .word 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98
    .word 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000
    .word 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000
    .word 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff
    .word 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff
    .word 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000
    .word 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b
    .word 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000
    .word 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000
    .word 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001
    .word 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff
    .word 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000
    .word 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff
    .word 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678
    .word 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000
    .word 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001
    .word 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff
    .word 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000
    .word 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01
    .word 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7
    .word 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000
    .word 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98
    .word 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000
    .word 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000
    .word 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff
    .word 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff
    .word 0x0001ffff, 0xf80a0000, 0xffff0000, 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000
    .word 0x12345678, 0xfedcba98, 0x00050000, 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b
    .word 0x00050000, 0x7fff8000, 0x00010001, 0x00050000, 0x80007fff, 0x0001ffff, 0xf80a0000, 0xffff0000
    .word 0xffff0001, 0x00050000, 0x807f01ff, 0x7f80ff01, 0xf80a0000, 0x12345678, 0xfedcba98, 0x00050000
    .word 0x00ff00ff, 0x80017fff, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x00050000, 0x11223344, 0xaabbccdd
    .word 0x00000000, 0x11223344, 0xaabbccdd, 0x08010000, 0x11223344, 0xaabbccdd, 0x00020000, 0x11223344
    .word 0xaabbccdd, 0x08030000, 0x11223344, 0xaabbccdd, 0x00040000, 0x11223344, 0xaabbccdd, 0x08050000
    .word 0x11223344, 0xaabbccdd, 0x00060000, 0x11223344, 0xaabbccdd, 0x08070000, 0x11223344, 0xaabbccdd
    .word 0x00080000, 0x11223344, 0xaabbccdd, 0x08090000, 0x11223344, 0xaabbccdd, 0x000a0000, 0x11223344
    .word 0xaabbccdd, 0x080b0000, 0x11223344, 0xaabbccdd, 0x000c0000, 0x11223344, 0xaabbccdd, 0x080d0000
    .word 0x11223344, 0xaabbccdd, 0x000e0000, 0x11223344, 0xaabbccdd, 0x080f0000, 0x00ff00ff, 0xff00ff00
    .word 0x00000000, 0x00ff00ff, 0xff00ff00, 0xffffff00, 0x00000000, 0x12345678, 0xfedcba98, 0xf80a0000
    .word 0x12345678, 0xfedcba98, 0xffffff01, 0xf80a0000, 0x3c9a51e7, 0xa5f0961b, 0x20050000, 0x3c9a51e7
    .word 0xa5f0961b, 0xffffff02, 0x20050000, 0x00000000, 0x00000000, 0x58030000, 0x00000000, 0x00000000
    .word 0xffffff03, 0x58030000, 0x12345678, 0xfedcba98, 0xf80a0000, 0x80017fff, 0x7fff8000, 0xf80a0000
    .word 0x12345678, 0xfedcba98, 0xf80a0000, 0x80017fff, 0x7fff8000, 0xf80a0000, 0x12345678, 0xfedcba98
    .word 0xf80a0000, 0x80017fff, 0x7fff8000, 0xf80a0000, 0x12345678, 0xfedcba98, 0xf80a0000, 0x80017fff
    .word 0x7fff8000, 0xf80a0000, 0x12345678, 0xfedcba98, 0x20050000, 0x80017fff, 0x7fff8000, 0x20050000
    .word 0x12345678, 0xfedcba98, 0x20050000, 0x80017fff, 0x7fff8000, 0x20050000, 0x12345678, 0xfedcba98
    .word 0x20050000, 0x80017fff, 0x7fff8000, 0x20050000, 0x12345678, 0xfedcba98, 0x20050000, 0x80017fff
    .word 0x7fff8000, 0x20050000, 0x80ff7f01, 0x00000000, 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000
    .word 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000, 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000
    .word 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000, 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000
    .word 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000, 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000
    .word 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000, 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000
    .word 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000, 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000
    .word 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000, 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000
    .word 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000, 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000
    .word 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000, 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000
    .word 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000, 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000
    .word 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000, 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000
    .word 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000, 0x7f8001fe, 0x00000000, 0x80ff7f01, 0x00000000
    .word 0x7f8001fe, 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000
    .word 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01
    .word 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff
    .word 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000
    .word 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01
    .word 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff
    .word 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000
    .word 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01
    .word 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff, 0x80ff7f01, 0x00000000, 0x7fff80ff
    .word 0x80ff7f01, 0x00000000, 0x00000000, 0x00000000, 0x00000001, 0xf80a0000, 0x80000000, 0x20050000
    .word 0xffffffff, 0x58030000, 0x00010000, 0x00000000, 0x7fffffff, 0xf80a0000, 0x12345678, 0x00000000
    .word 0x80000001, 0xf80a0000, 0x0000ff80, 0x20050000, 0xfedc7fba, 0x58030000, 0x12345678, 0x00000000
    .word 0x80000001, 0xf80a0000, 0x0000ff80, 0x20050000, 0xfedc7fba, 0x58030000, 0x12345678, 0x00000000
    .word 0x80000001, 0xf80a0000, 0x0000ff80, 0x20050000, 0xfedc7fba, 0x58030000, 0x12345678, 0x00000000
    .word 0x80000001, 0xf80a0000, 0x0000ff80, 0x20050000, 0xfedc7fba, 0x58030000, 0xffffffff, 0xa5a5a5a5
    .word 0x00000000, 0x12345678, 0xa5a5a5a5, 0x00000000, 0xffffffff, 0xa5a5a5a5, 0x00000000, 0x12345678
    .word 0xa5a5a5a5, 0x00000000, 0xffffffff, 0xa5a5a5a5, 0x00000000, 0x12345678, 0xa5a5a5a5, 0x00000000
    .word 0xffffffff, 0xa5a5a5a5, 0x00000000, 0x12345678, 0xa5a5a5a5, 0x00000000, 0xffffffff, 0xa5a5a5a5
    .word 0x00000000, 0x12345678, 0xa5a5a5a5, 0x00000000, 0xffffffff, 0x00000000, 0xffffffff, 0x00000000
    .word 0xffffffff, 0x00000000, 0xffffffff, 0x00000000, 0x80017fff, 0x00000000, 0x80017fff, 0x00000000
    .word 0x80017fff, 0x00000000, 0x80017fff, 0x00000000, 0x80017fff, 0x00000000, 0x80017fff, 0x00000000
    .word 0x80017fff, 0x00000000, 0x80017fff, 0x00000000, 0x80017fff, 0x00000000, 0x80017fff, 0x00000000
    .word 0x80017fff, 0x00000000, 0x80017fff, 0x00000000, 0x12345678, 0xf80a0000, 0x12345678, 0xf80a0000
    .word 0x12345678, 0x20050000, 0xffffffff, 0x20050000, 0x8081ff7f, 0x12345678, 0xfedcba98, 0x7fff8000
    .word 0x00ff00ff, 0x80017fff, 0xdeadbeef, 0x01020304, 0x05060708, 0x090a0b0c, 0xf0e0d0c0, 0xb0a09080
    .word 0x11223344, 0x55667788, 0x99aabbcc, 0xddeeff00, 0x00000003, 0x00000003, 0x00000001, 0x00000001
    .word 0x8081ff7f, 0x12345678, 0xfedcba98, 0x7fff8000, 0x00ff00ff, 0x80017fff, 0xdeadbeef, 0x01020304
    .word 0x05060708, 0x090a0b0c, 0xf0e0d0c0, 0xb0a09080, 0x11223344, 0x55667788, 0x99aabbcc, 0xddeeff00
    .word 0xa1b2c3d4, 0x8081ff7f, 0x12345678, 0xfedcba98, 0x7fff8000, 0x00ff00ff, 0x80017fff, 0xdeadbeef
    .word 0x01020304, 0x05060708, 0x090a0b0c, 0xf0e0d0c0, 0xb0a09080, 0x11223344, 0x55667788, 0x99aabbcc
    .word 0xddeeff00, 0xa1b2c3d4, 0x8081ff7f, 0x12345678, 0xfedcba98, 0x7fff8000, 0x00ff00ff, 0x80017fff
    .word 0xdeadbeef, 0x01020304, 0x05060708, 0x090a0b0c, 0xf0e0d0c0, 0xb0a09080, 0x11223344, 0x55667788
    .word 0x99aabbcc, 0xddeeff00, 0xa1b2c3d4, 0x8081ff7f, 0x12345678, 0xfedcba98, 0x7fff8000, 0x00ff00ff
    .word 0x80017fff, 0xdeadbeef, 0x01020304, 0x05060708, 0x090a0b0c, 0xf0e0d0c0, 0xb0a09080, 0x11223344
    .word 0x55667788, 0x99aabbcc, 0xddeeff00, 0xa1b2c3d4, 0x8081ff7f, 0x12345678, 0xfedcba98, 0x7fff8000
    .word 0x00ff00ff, 0x80017fff, 0xdeadbeef, 0x01020304, 0x05060708, 0x090a0b0c, 0xf0e0d0c0, 0xb0a09080
    .word 0x11223344, 0x55667788, 0x99aabbcc, 0xddeeff00, 0xa1b2c3d4, 0x8081ff7f, 0x12345678, 0xfedcba98
    .word 0x7fff8000, 0x00ff00ff, 0x80017fff, 0xdeadbeef, 0x01020304, 0x05060708, 0x090a0b0c, 0xf0e0d0c0
    .word 0xb0a09080, 0x11223344, 0x55667788, 0x99aabbcc, 0xddeeff00, 0xa1b2c3d4, 0x55aa33cc, 0x8081ff7f
    .word 0x12345678, 0xfedcba98, 0x7fff8000, 0x00ff00ff, 0x80017fff, 0xdeadbeef, 0x01020304, 0x05060708
    .word 0x090a0b0c, 0xf0e0d0c0, 0xb0a09080, 0x11223344, 0x55667788, 0x99aabbcc, 0xddeeff00, 0xa1b2c3d4
    .word 0x8081ff7f, 0x12345678, 0xfedcba98, 0x7fff8000, 0x00ff00ff, 0x80017fff, 0xdeadbeef, 0x01020304
    .word 0x05060708, 0x090a0b0c, 0xf0e0d0c0, 0xb0a09080, 0x11223344, 0x55667788, 0x99aabbcc, 0xddeeff00
    .word 0xa1b2c3d4, 0x55aa33cc, 0x8081ff7f, 0x12345678, 0xfedcba98, 0x7fff8000, 0x00ff00ff, 0x80017fff
    .word 0xdeadbeef, 0x01020304, 0x05060708, 0x090a0b0c, 0xf0e0d0c0, 0xb0a09080, 0x11223344, 0x55667788
    .word 0x99aabbcc, 0xddeeff00, 0x00000001, 0x00000002, 0x00000003, 0x8081ff7f, 0x12345678, 0xfedcba98
    .word 0x7fff8000, 0x00ff00ff, 0x80017fff, 0xdeadbeef, 0x01020304, 0x05060708, 0x090a0b0c, 0xf0e0d0c0
    .word 0xb0a09080, 0x11223344, 0x55667788, 0x99aabbcc, 0xddeeff00, 0x00000001, 0x00000003, 0x8081ff7f
    .word 0x12345678, 0xfedcba98, 0x7fff8000, 0x00ff00ff, 0x80017fff, 0xdeadbeef, 0x01020304, 0x05060708
    .word 0x090a0b0c, 0xf0e0d0c0, 0xb0a09080, 0x11223344, 0x55667788, 0x99aabbcc, 0xddeeff00, 0xcafef00d
    .word 0xcafef00d, 0x13572468, 0xcafef0ab, 0xcafe89ab, 0x00000000, 0x00000001, 0x00000002, 0x00000000
    .word 0x00000001, 0x00000002, 0x00000000, 0x10000000, 0x20000000, 0x30000000, 0x40000000, 0x50000000
    .word 0x60000000, 0x70000000, 0x80000000, 0x90000000, 0xa0000000, 0xb0000000, 0xc0000000, 0xd0000000
    .word 0xe0000000, 0xf0000000, 0x00000000, 0x10000000, 0x20000000, 0x30000000, 0x40000000, 0x50000000
    .word 0x60000000, 0x70000000, 0x80000000, 0x90000000, 0xa0000000, 0xb0000000, 0xc0000000, 0xd0000000
    .word 0xe0000000, 0xf0000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x00000000, 0x00000100
    .word 0x00000005, 0x00000007, 0x00000055, 0x40000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055
    .word 0x20000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x90000000, 0x00000100, 0x00000005
    .word 0x00000007, 0x00000055, 0x60000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x80000000
    .word 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x00000000, 0x00000100, 0x00000005, 0x00000007
    .word 0x00000055, 0x40000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x20000000, 0x00000100
    .word 0x00000005, 0x00000007, 0x00000055, 0x90000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055
    .word 0x60000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x80000000, 0x00000100, 0x00000005
    .word 0x00000007, 0x00000055, 0x00000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x40000000
    .word 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x20000000, 0x00000100, 0x00000005, 0x00000007
    .word 0x00000055, 0x90000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x60000000, 0x00000100
    .word 0x00000005, 0x00000007, 0x00000055, 0x80000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055
    .word 0x00000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x40000000, 0x00000100, 0x00000005
    .word 0x00000007, 0x00000055, 0x20000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x90000000
    .word 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x60000000, 0x00000100, 0x00000005, 0x00000007
    .word 0x00000055, 0x80000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x00000000, 0x00000100
    .word 0x00000005, 0x00000007, 0x00000055, 0x40000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055
    .word 0x20000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x90000000, 0x00000100, 0x00000005
    .word 0x00000007, 0x00000055, 0x60000000, 0x00000100, 0x00000005, 0x00000007, 0x00000055, 0x80000000
    .word 0x00000000, 0xf80a0000, 0x00000001, 0xf80a0000, 0x80000000, 0xf80a0000, 0x00000000, 0xf80a0000
    .word 0x00000001, 0xf80a0000, 0x80000000, 0xf80a0000, 0x00000000, 0xdeadbeef, 0x3f800000, 0x3f800000
    .word 0x00000000, 0xdeadbeef, 0x3f800000, 0xbf800000, 0x00000000, 0xdeadbeef, 0x00000000, 0x80000000
    .word 0x00000000, 0xdeadbeef, 0x80000000, 0x80000000, 0x00000000, 0xdeadbeef, 0x40400000, 0x40e00000
    .word 0x00000000, 0xdeadbeef, 0x3f800001, 0x3f800001, 0x00000000, 0xdeadbeef, 0x3eaaaaab, 0x40400000
    .word 0x00000000, 0xdeadbeef, 0x7f7fffff, 0x7f7fffff, 0x00000000, 0xdeadbeef, 0x7f7fffff, 0xff7fffff
    .word 0x00000000, 0xdeadbeef, 0x00800000, 0x3f000000, 0x00000000, 0xdeadbeef, 0x00000001, 0x00000001
    .word 0x00000000, 0xdeadbeef, 0x007fffff, 0x00000001, 0x00000000, 0xdeadbeef, 0x00800000, 0x80800000
    .word 0x00000000, 0xdeadbeef, 0x7f800000, 0xff800000, 0x00000000, 0xdeadbeef, 0x7f800000, 0x00000000
    .word 0x00000000, 0xdeadbeef, 0x00000000, 0x00000000, 0x00000000, 0xdeadbeef, 0x3f800000, 0x00000000
    .word 0x00000000, 0xdeadbeef, 0x7fc12345, 0x3f800000, 0x00000000, 0xdeadbeef, 0x3f800000, 0x7f812345
    .word 0x00000000, 0xdeadbeef, 0x7fc12345, 0x7f812345, 0x00000000, 0xdeadbeef, 0xffc54321, 0x7fc12345
    .word 0x00000000, 0xdeadbeef, 0x40490fdb, 0xc2f6e979, 0x00000000, 0xdeadbeef, 0x0c000000, 0x0c000000
    .word 0x00000000, 0xdeadbeef, 0x40e00000, 0x3eaaaaab, 0x00000000, 0xdeadbeef, 0x7f000000, 0x40000000
    .word 0x00000000, 0xdeadbeef, 0x3f800000, 0x3f800000, 0x00000000, 0xdeadbeef, 0x3f800000, 0xbf800000
    .word 0x00000000, 0xdeadbeef, 0x00000000, 0x80000000, 0x00000000, 0xdeadbeef, 0x80000000, 0x80000000
    .word 0x00000000, 0xdeadbeef, 0x40400000, 0x40e00000, 0x00000000, 0xdeadbeef, 0x3f800001, 0x3f800001
    .word 0x00000000, 0xdeadbeef, 0x3eaaaaab, 0x40400000, 0x00000000, 0xdeadbeef, 0x7f7fffff, 0x7f7fffff
    .word 0x00000000, 0xdeadbeef, 0x7f7fffff, 0xff7fffff, 0x00000000, 0xdeadbeef, 0x00800000, 0x3f000000
    .word 0x00000000, 0xdeadbeef, 0x00000001, 0x00000001, 0x00000000, 0xdeadbeef, 0x007fffff, 0x00000001
    .word 0x00000000, 0xdeadbeef, 0x00800000, 0x80800000, 0x00000000, 0xdeadbeef, 0x7f800000, 0xff800000
    .word 0x00000000, 0xdeadbeef, 0x7f800000, 0x00000000, 0x00000000, 0xdeadbeef, 0x00000000, 0x00000000
    .word 0x00000000, 0xdeadbeef, 0x3f800000, 0x00000000, 0x00000000, 0xdeadbeef, 0x7fc12345, 0x3f800000
    .word 0x00000000, 0xdeadbeef, 0x3f800000, 0x7f812345, 0x00000000, 0xdeadbeef, 0x7fc12345, 0x7f812345
    .word 0x00000000, 0xdeadbeef, 0xffc54321, 0x7fc12345, 0x00000000, 0xdeadbeef, 0x40490fdb, 0xc2f6e979
    .word 0x00000000, 0xdeadbeef, 0x0c000000, 0x0c000000, 0x00000000, 0xdeadbeef, 0x40e00000, 0x3eaaaaab
    .word 0x00000000, 0xdeadbeef, 0x7f000000, 0x40000000, 0x00000000, 0xdeadbeef, 0x3f800000, 0x3f800000
    .word 0x00000000, 0xdeadbeef, 0x3f800000, 0xbf800000, 0x00000000, 0xdeadbeef, 0x00000000, 0x80000000
    .word 0x00000000, 0xdeadbeef, 0x80000000, 0x80000000, 0x00000000, 0xdeadbeef, 0x40400000, 0x40e00000
    .word 0x00000000, 0xdeadbeef, 0x3f800001, 0x3f800001, 0x00000000, 0xdeadbeef, 0x3eaaaaab, 0x40400000
    .word 0x00000000, 0xdeadbeef, 0x7f7fffff, 0x7f7fffff, 0x00000000, 0xdeadbeef, 0x7f7fffff, 0xff7fffff
    .word 0x00000000, 0xdeadbeef, 0x00800000, 0x3f000000, 0x00000000, 0xdeadbeef, 0x00000001, 0x00000001
    .word 0x00000000, 0xdeadbeef, 0x007fffff, 0x00000001, 0x00000000, 0xdeadbeef, 0x00800000, 0x80800000
    .word 0x00000000, 0xdeadbeef, 0x7f800000, 0xff800000, 0x00000000, 0xdeadbeef, 0x7f800000, 0x00000000
    .word 0x00000000, 0xdeadbeef, 0x00000000, 0x00000000, 0x00000000, 0xdeadbeef, 0x3f800000, 0x00000000
    .word 0x00000000, 0xdeadbeef, 0x7fc12345, 0x3f800000, 0x00000000, 0xdeadbeef, 0x3f800000, 0x7f812345
    .word 0x00000000, 0xdeadbeef, 0x7fc12345, 0x7f812345, 0x00000000, 0xdeadbeef, 0xffc54321, 0x7fc12345
    .word 0x00000000, 0xdeadbeef, 0x40490fdb, 0xc2f6e979, 0x00000000, 0xdeadbeef, 0x0c000000, 0x0c000000
    .word 0x00000000, 0xdeadbeef, 0x40e00000, 0x3eaaaaab, 0x00000000, 0xdeadbeef, 0x7f000000, 0x40000000
    .word 0x00000000, 0xdeadbeef, 0x3f800000, 0x3f800000, 0x00000000, 0xdeadbeef, 0x3f800000, 0xbf800000
    .word 0x00000000, 0xdeadbeef, 0x00000000, 0x80000000, 0x00000000, 0xdeadbeef, 0x80000000, 0x80000000
    .word 0x00000000, 0xdeadbeef, 0x40400000, 0x40e00000, 0x00000000, 0xdeadbeef, 0x3f800001, 0x3f800001
    .word 0x00000000, 0xdeadbeef, 0x3eaaaaab, 0x40400000, 0x00000000, 0xdeadbeef, 0x7f7fffff, 0x7f7fffff
    .word 0x00000000, 0xdeadbeef, 0x7f7fffff, 0xff7fffff, 0x00000000, 0xdeadbeef, 0x00800000, 0x3f000000
    .word 0x00000000, 0xdeadbeef, 0x00000001, 0x00000001, 0x00000000, 0xdeadbeef, 0x007fffff, 0x00000001
    .word 0x00000000, 0xdeadbeef, 0x00800000, 0x80800000, 0x00000000, 0xdeadbeef, 0x7f800000, 0xff800000
    .word 0x00000000, 0xdeadbeef, 0x7f800000, 0x00000000, 0x00000000, 0xdeadbeef, 0x00000000, 0x00000000
    .word 0x00000000, 0xdeadbeef, 0x3f800000, 0x00000000, 0x00000000, 0xdeadbeef, 0x7fc12345, 0x3f800000
    .word 0x00000000, 0xdeadbeef, 0x3f800000, 0x7f812345, 0x00000000, 0xdeadbeef, 0x7fc12345, 0x7f812345
    .word 0x00000000, 0xdeadbeef, 0xffc54321, 0x7fc12345, 0x00000000, 0xdeadbeef, 0x40490fdb, 0xc2f6e979
    .word 0x00000000, 0xdeadbeef, 0x0c000000, 0x0c000000, 0x00000000, 0xdeadbeef, 0x40e00000, 0x3eaaaaab
    .word 0x00000000, 0xdeadbeef, 0x7f000000, 0x40000000, 0x00000000, 0xdeadbeef, 0x3f800000, 0x3f800000
    .word 0x00000000, 0xdeadbeef, 0x3f800000, 0xbf800000, 0x00000000, 0xdeadbeef, 0x00000000, 0x80000000
    .word 0x00000000, 0xdeadbeef, 0x80000000, 0x80000000, 0x00000000, 0xdeadbeef, 0x40400000, 0x40e00000
    .word 0x00000000, 0xdeadbeef, 0x3f800001, 0x3f800001, 0x00000000, 0xdeadbeef, 0x3eaaaaab, 0x40400000
    .word 0x00000000, 0xdeadbeef, 0x7f7fffff, 0x7f7fffff, 0x00000000, 0xdeadbeef, 0x7f7fffff, 0xff7fffff
    .word 0x00000000, 0xdeadbeef, 0x00800000, 0x3f000000, 0x00000000, 0xdeadbeef, 0x00000001, 0x00000001
    .word 0x00000000, 0xdeadbeef, 0x007fffff, 0x00000001, 0x00000000, 0xdeadbeef, 0x00800000, 0x80800000
    .word 0x00000000, 0xdeadbeef, 0x7f800000, 0xff800000, 0x00000000, 0xdeadbeef, 0x7f800000, 0x00000000
    .word 0x00000000, 0xdeadbeef, 0x00000000, 0x00000000, 0x00000000, 0xdeadbeef, 0x3f800000, 0x00000000
    .word 0x00000000, 0xdeadbeef, 0x7fc12345, 0x3f800000, 0x00000000, 0xdeadbeef, 0x3f800000, 0x7f812345
    .word 0x00000000, 0xdeadbeef, 0x7fc12345, 0x7f812345, 0x00000000, 0xdeadbeef, 0xffc54321, 0x7fc12345
    .word 0x00000000, 0xdeadbeef, 0x40490fdb, 0xc2f6e979, 0x00000000, 0xdeadbeef, 0x0c000000, 0x0c000000
    .word 0x00000000, 0xdeadbeef, 0x40e00000, 0x3eaaaaab, 0x00000000, 0xdeadbeef, 0x7f000000, 0x40000000
    .word 0x00000000, 0xdeadbeef, 0x00000000, 0x00000000, 0xdeadbeef, 0x80000000, 0x00000000, 0xdeadbeef
    .word 0x3f800000, 0x00000000, 0xdeadbeef, 0xbf800000, 0x00000000, 0xdeadbeef, 0x40000000, 0x00000000
    .word 0xdeadbeef, 0x40400000, 0x00000000, 0xdeadbeef, 0x7f7fffff, 0x00000000, 0xdeadbeef, 0x00000001
    .word 0x00000000, 0xdeadbeef, 0x007fffff, 0x00000000, 0xdeadbeef, 0x7f800000, 0x00000000, 0xdeadbeef
    .word 0xff800000, 0x00000000, 0xdeadbeef, 0x7fc12345, 0x00000000, 0xdeadbeef, 0x7f812345, 0x00000000
    .word 0xdeadbeef, 0x80000000, 0x00000000, 0xdeadbeef, 0x3f800000, 0x00000000, 0xdeadbeef, 0xbf800000
    .word 0x00000000, 0xdeadbeef, 0x7f800000, 0x00000000, 0xdeadbeef, 0x7f812345, 0x00000000, 0xdeadbeef
    .word 0xffc54321, 0x00000000, 0xdeadbeef, 0x00000001, 0x00000000, 0xdeadbeef, 0x80000000, 0x00000000
    .word 0xdeadbeef, 0x3f800000, 0x00000000, 0xdeadbeef, 0xbf800000, 0x00000000, 0xdeadbeef, 0x7f800000
    .word 0x00000000, 0xdeadbeef, 0x7f812345, 0x00000000, 0xdeadbeef, 0xffc54321, 0x00000000, 0xdeadbeef
    .word 0x00000001, 0x00000000, 0x3f800000, 0x40400000, 0x40e00000, 0x00000000, 0xbf800002, 0x3f800001
    .word 0x3f800001, 0x00000000, 0x3f800000, 0x3eaaaaab, 0x40400000, 0x00000000, 0x7f800000, 0x00000000
    .word 0x7f800000, 0x00000000, 0x7fc12345, 0x00000000, 0x7f800000, 0x00000000, 0x7f812345, 0x3f800000
    .word 0x3f800000, 0x00000000, 0x3f800000, 0x7fc12345, 0x7f812345, 0x00000000, 0x7f7fffff, 0x7f7fffff
    .word 0x40000000, 0x00000000, 0x80000000, 0x00000000, 0x3f800000, 0x00000000, 0x00000000, 0x00800000
    .word 0x00800000, 0x00000000, 0x40490fdb, 0xc2f6e979, 0x3eaaaaab, 0x00000000, 0x3f800000, 0x40400000
    .word 0x40e00000, 0x00000000, 0xbf800002, 0x3f800001, 0x3f800001, 0x00000000, 0x3f800000, 0x3eaaaaab
    .word 0x40400000, 0x00000000, 0x7f800000, 0x00000000, 0x7f800000, 0x00000000, 0x7fc12345, 0x00000000
    .word 0x7f800000, 0x00000000, 0x7f812345, 0x3f800000, 0x3f800000, 0x00000000, 0x3f800000, 0x7fc12345
    .word 0x7f812345, 0x00000000, 0x7f7fffff, 0x7f7fffff, 0x40000000, 0x00000000, 0x80000000, 0x00000000
    .word 0x3f800000, 0x00000000, 0x00000000, 0x00800000, 0x00800000, 0x00000000, 0x40490fdb, 0xc2f6e979
    .word 0x3eaaaaab, 0x00000000, 0x3f800000, 0x40400000, 0x40e00000, 0x00000000, 0xbf800002, 0x3f800001
    .word 0x3f800001, 0x00000000, 0x3f800000, 0x3eaaaaab, 0x40400000, 0x00000000, 0x7f800000, 0x00000000
    .word 0x7f800000, 0x00000000, 0x7fc12345, 0x00000000, 0x7f800000, 0x00000000, 0x7f812345, 0x3f800000
    .word 0x3f800000, 0x00000000, 0x3f800000, 0x7fc12345, 0x7f812345, 0x00000000, 0x7f7fffff, 0x7f7fffff
    .word 0x40000000, 0x00000000, 0x80000000, 0x00000000, 0x3f800000, 0x00000000, 0x00000000, 0x00800000
    .word 0x00800000, 0x00000000, 0x40490fdb, 0xc2f6e979, 0x3eaaaaab, 0x00000000, 0x3f800000, 0x40400000
    .word 0x40e00000, 0x00000000, 0xbf800002, 0x3f800001, 0x3f800001, 0x00000000, 0x3f800000, 0x3eaaaaab
    .word 0x40400000, 0x00000000, 0x7f800000, 0x00000000, 0x7f800000, 0x00000000, 0x7fc12345, 0x00000000
    .word 0x7f800000, 0x00000000, 0x7f812345, 0x3f800000, 0x3f800000, 0x00000000, 0x3f800000, 0x7fc12345
    .word 0x7f812345, 0x00000000, 0x7f7fffff, 0x7f7fffff, 0x40000000, 0x00000000, 0x80000000, 0x00000000
    .word 0x3f800000, 0x00000000, 0x00000000, 0x00800000, 0x00800000, 0x00000000, 0x40490fdb, 0xc2f6e979
    .word 0x3eaaaaab, 0x00000000, 0x3f800000, 0x40400000, 0x40e00000, 0x00000000, 0xbf800002, 0x3f800001
    .word 0x3f800001, 0x00000000, 0x3f800000, 0x3eaaaaab, 0x40400000, 0x00000000, 0x7f800000, 0x00000000
    .word 0x7f800000, 0x00000000, 0x7fc12345, 0x00000000, 0x7f800000, 0x00000000, 0x7f812345, 0x3f800000
    .word 0x3f800000, 0x00000000, 0x3f800000, 0x7fc12345, 0x7f812345, 0x00000000, 0x7f7fffff, 0x7f7fffff
    .word 0x40000000, 0x00000000, 0x80000000, 0x00000000, 0x3f800000, 0x00000000, 0x00000000, 0x00800000
    .word 0x00800000, 0x00000000, 0x40490fdb, 0xc2f6e979, 0x3eaaaaab, 0x00000000, 0x3f800000, 0x40400000
    .word 0x40e00000, 0x00000000, 0xbf800002, 0x3f800001, 0x3f800001, 0x00000000, 0x3f800000, 0x3eaaaaab
    .word 0x40400000, 0x00000000, 0x7f800000, 0x00000000, 0x7f800000, 0x00000000, 0x7fc12345, 0x00000000
    .word 0x7f800000, 0x00000000, 0x7f812345, 0x3f800000, 0x3f800000, 0x00000000, 0x3f800000, 0x7fc12345
    .word 0x7f812345, 0x00000000, 0x7f7fffff, 0x7f7fffff, 0x40000000, 0x00000000, 0x80000000, 0x00000000
    .word 0x3f800000, 0x00000000, 0x00000000, 0x00800000, 0x00800000, 0x00000000, 0x40490fdb, 0xc2f6e979
    .word 0x3eaaaaab, 0x00000000, 0x3f800000, 0x40400000, 0x40e00000, 0x00000000, 0xbf800002, 0x3f800001
    .word 0x3f800001, 0x00000000, 0x3f800000, 0x3eaaaaab, 0x40400000, 0x00000000, 0x7f800000, 0x00000000
    .word 0x7f800000, 0x00000000, 0x7fc12345, 0x00000000, 0x7f800000, 0x00000000, 0x7f812345, 0x3f800000
    .word 0x3f800000, 0x00000000, 0x3f800000, 0x7fc12345, 0x7f812345, 0x00000000, 0x7f7fffff, 0x7f7fffff
    .word 0x40000000, 0x00000000, 0x80000000, 0x00000000, 0x3f800000, 0x00000000, 0x00000000, 0x00800000
    .word 0x00800000, 0x00000000, 0x40490fdb, 0xc2f6e979, 0x3eaaaaab, 0x00000000, 0x3f800000, 0x40400000
    .word 0x40e00000, 0x00000000, 0xbf800002, 0x3f800001, 0x3f800001, 0x00000000, 0x3f800000, 0x3eaaaaab
    .word 0x40400000, 0x00000000, 0x7f800000, 0x00000000, 0x7f800000, 0x00000000, 0x7fc12345, 0x00000000
    .word 0x7f800000, 0x00000000, 0x7f812345, 0x3f800000, 0x3f800000, 0x00000000, 0x3f800000, 0x7fc12345
    .word 0x7f812345, 0x00000000, 0x7f7fffff, 0x7f7fffff, 0x40000000, 0x00000000, 0x80000000, 0x00000000
    .word 0x3f800000, 0x00000000, 0x00000000, 0x00800000, 0x00800000, 0x00000000, 0x40490fdb, 0xc2f6e979
    .word 0x3eaaaaab, 0x00000000, 0x3f800000, 0x3f800000, 0x00000000, 0x3f800000, 0x40400000, 0x00000000
    .word 0x40400000, 0x3f800000, 0x00000000, 0x00000000, 0x80000000, 0x00000000, 0x7f800000, 0x7f7fffff
    .word 0x00000000, 0xff800000, 0xff800000, 0x00000000, 0x7fc12345, 0x3f800000, 0x00000000, 0x3f800000
    .word 0x7f812345, 0x00000000, 0x00000001, 0x00000000, 0x00000000, 0xffc54321, 0xffc54321, 0x00000000
    .word 0x00000000, 0x00000000, 0x80000000, 0x00000000, 0x00000001, 0x00000000, 0x80800000, 0x00000000
    .word 0x7fc12345, 0x00000000, 0x7f812345, 0x00000000, 0xff800000, 0x00000000, 0x3f800000, 0x3f800000
    .word 0x00000000, 0x3f800000, 0x40400000, 0x00000000, 0x40400000, 0x3f800000, 0x00000000, 0x00000000
    .word 0x80000000, 0x00000000, 0x7f800000, 0x7f7fffff, 0x00000000, 0xff800000, 0xff800000, 0x00000000
    .word 0x7fc12345, 0x3f800000, 0x00000000, 0x3f800000, 0x7f812345, 0x00000000, 0x00000001, 0x00000000
    .word 0x00000000, 0xffc54321, 0xffc54321, 0x00000000, 0x00000000, 0x00000000, 0x80000000, 0x00000000
    .word 0x00000001, 0x00000000, 0x80800000, 0x00000000, 0x7fc12345, 0x00000000, 0x7f812345, 0x00000000
    .word 0xff800000, 0x00000000, 0x3f800000, 0x40400000, 0x080c0000, 0x00000000, 0x7fc12345, 0x3f800000
    .word 0x080c0000, 0x00000000, 0x3f800000, 0x3f800000, 0x080c0000, 0x00000000, 0x40e00000, 0x40400000
    .word 0x080c0000, 0x00000000, 0xdeadbeef, 0x00000000, 0x00000000, 0xdeadbeef, 0x80000000, 0x00000000
    .word 0xdeadbeef, 0x3f000000, 0x00000000, 0xdeadbeef, 0xbf000000, 0x00000000, 0xdeadbeef, 0x3fc00000
    .word 0x00000000, 0xdeadbeef, 0xbfc00000, 0x00000000, 0xdeadbeef, 0x40200000, 0x00000000, 0xdeadbeef
    .word 0x4f000000, 0x00000000, 0xdeadbeef, 0xcf000000, 0x00000000, 0xdeadbeef, 0x4f800000, 0x00000000
    .word 0xdeadbeef, 0x4f7fffff, 0x00000000, 0xdeadbeef, 0xbf800000, 0x00000000, 0xdeadbeef, 0x7f800000
    .word 0x00000000, 0xdeadbeef, 0xff800000, 0x00000000, 0xdeadbeef, 0x7fc12345, 0x00000000, 0xdeadbeef
    .word 0x7f812345, 0x00000000, 0xdeadbeef, 0x7f7fffff, 0x00000000, 0xdeadbeef, 0x00000001, 0x00000000
    .word 0xdeadbeef, 0x00000000, 0x00000000, 0xdeadbeef, 0x80000000, 0x00000000, 0xdeadbeef, 0x3f000000
    .word 0x00000000, 0xdeadbeef, 0xbf000000, 0x00000000, 0xdeadbeef, 0x3fc00000, 0x00000000, 0xdeadbeef
    .word 0xbfc00000, 0x00000000, 0xdeadbeef, 0x40200000, 0x00000000, 0xdeadbeef, 0x4f000000, 0x00000000
    .word 0xdeadbeef, 0xcf000000, 0x00000000, 0xdeadbeef, 0x4f800000, 0x00000000, 0xdeadbeef, 0x4f7fffff
    .word 0x00000000, 0xdeadbeef, 0xbf800000, 0x00000000, 0xdeadbeef, 0x7f800000, 0x00000000, 0xdeadbeef
    .word 0xff800000, 0x00000000, 0xdeadbeef, 0x7fc12345, 0x00000000, 0xdeadbeef, 0x7f812345, 0x00000000
    .word 0xdeadbeef, 0x7f7fffff, 0x00000000, 0xdeadbeef, 0x00000001, 0x00000000, 0xdeadbeef, 0x00000000
    .word 0x00000000, 0xdeadbeef, 0x80000000, 0x00000000, 0xdeadbeef, 0x3f000000, 0x00000000, 0xdeadbeef
    .word 0xbf000000, 0x00000000, 0xdeadbeef, 0x3fc00000, 0x00000000, 0xdeadbeef, 0xbfc00000, 0x00000000
    .word 0xdeadbeef, 0x40200000, 0x00000000, 0xdeadbeef, 0x4f000000, 0x00000000, 0xdeadbeef, 0xcf000000
    .word 0x00000000, 0xdeadbeef, 0x4f800000, 0x00000000, 0xdeadbeef, 0x4f7fffff, 0x00000000, 0xdeadbeef
    .word 0xbf800000, 0x00000000, 0xdeadbeef, 0x7f800000, 0x00000000, 0xdeadbeef, 0xff800000, 0x00000000
    .word 0xdeadbeef, 0x7fc12345, 0x00000000, 0xdeadbeef, 0x7f812345, 0x00000000, 0xdeadbeef, 0x7f7fffff
    .word 0x00000000, 0xdeadbeef, 0x00000001, 0x00000000, 0xdeadbeef, 0x00000000, 0x00000000, 0xdeadbeef
    .word 0x80000000, 0x00000000, 0xdeadbeef, 0x3f000000, 0x00000000, 0xdeadbeef, 0xbf000000, 0x00000000
    .word 0xdeadbeef, 0x3fc00000, 0x00000000, 0xdeadbeef, 0xbfc00000, 0x00000000, 0xdeadbeef, 0x40200000
    .word 0x00000000, 0xdeadbeef, 0x4f000000, 0x00000000, 0xdeadbeef, 0xcf000000, 0x00000000, 0xdeadbeef
    .word 0x4f800000, 0x00000000, 0xdeadbeef, 0x4f7fffff, 0x00000000, 0xdeadbeef, 0xbf800000, 0x00000000
    .word 0xdeadbeef, 0x7f800000, 0x00000000, 0xdeadbeef, 0xff800000, 0x00000000, 0xdeadbeef, 0x7fc12345
    .word 0x00000000, 0xdeadbeef, 0x7f812345, 0x00000000, 0xdeadbeef, 0x7f7fffff, 0x00000000, 0xdeadbeef
    .word 0x00000001, 0x00000000, 0xdeadbeef, 0x00000000, 0x00000000, 0xdeadbeef, 0x00000001, 0x00000000
    .word 0xdeadbeef, 0x7fffffff, 0x00000000, 0xdeadbeef, 0x80000000, 0x00000000, 0xdeadbeef, 0xffffffff
    .word 0x00000000, 0xdeadbeef, 0x01000001, 0x00000000, 0xdeadbeef, 0x12345678, 0x00000000, 0xdeadbeef
    .word 0xffffff01, 0x00000000, 0xdeadbeef, 0x00000000, 0x00000000, 0xdeadbeef, 0x00000001, 0x00000000
    .word 0xdeadbeef, 0x7fffffff, 0x00000000, 0xdeadbeef, 0x80000000, 0x00000000, 0xdeadbeef, 0xffffffff
    .word 0x00000000, 0xdeadbeef, 0x01000001, 0x00000000, 0xdeadbeef, 0x12345678, 0x00000000, 0xdeadbeef
    .word 0xffffff01, 0x00000000, 0x3f800000, 0x00000000, 0xbf800000, 0x00000000, 0x46fffe00, 0x00000000
    .word 0x47000000, 0x00000000, 0xc7000000, 0x00000000, 0x7fc12345, 0x00000000, 0x3f7fffff, 0x00000000
    .word 0x3f800000, 0x00000000, 0xbf800000, 0x00000000, 0x46fffe00, 0x00000000, 0x47000000, 0x00000000
    .word 0xc7000000, 0x00000000, 0x7fc12345, 0x00000000, 0x3f7fffff, 0x00000000, 0x3f800000, 0x00000000
    .word 0xbf800000, 0x00000000, 0x46fffe00, 0x00000000, 0x47000000, 0x00000000, 0xc7000000, 0x00000000
    .word 0x7fc12345, 0x00000000, 0x3f7fffff, 0x00000000, 0x00007fff, 0x00000000, 0x00008000, 0x00000000
    .word 0xffff8001, 0x00000000, 0x7fffffff, 0x00000000, 0x00007fff, 0x00000000, 0x00008000, 0x00000000
    .word 0xffff8001, 0x00000000, 0x7fffffff, 0x00000000, 0x3f800000, 0x00000000, 0xbf800000, 0x00000000
    .word 0x46fffe00, 0x00000000, 0x47000000, 0x00000000, 0xc7000000, 0x00000000, 0x7fc12345, 0x00000000
    .word 0x3f7fffff, 0x00000000, 0x3f800000, 0x00000000, 0xbf800000, 0x00000000, 0x46fffe00, 0x00000000
    .word 0x47000000, 0x00000000, 0xc7000000, 0x00000000, 0x7fc12345, 0x00000000, 0x3f7fffff, 0x00000000
    .word 0x3f800000, 0x00000000, 0xbf800000, 0x00000000, 0x46fffe00, 0x00000000, 0x47000000, 0x00000000
    .word 0xc7000000, 0x00000000, 0x7fc12345, 0x00000000, 0x3f7fffff, 0x00000000, 0x00007fff, 0x00000000
    .word 0x00008000, 0x00000000, 0xffff8001, 0x00000000, 0x7fffffff, 0x00000000, 0x00007fff, 0x00000000
    .word 0x00008000, 0x00000000, 0xffff8001, 0x00000000, 0x7fffffff, 0x00000000, 0x3f800000, 0x00000000
    .word 0xbf800000, 0x00000000, 0x46fffe00, 0x00000000, 0x47000000, 0x00000000, 0xc7000000, 0x00000000
    .word 0x7fc12345, 0x00000000, 0x3f7fffff, 0x00000000, 0x3f800000, 0x00000000, 0xbf800000, 0x00000000
    .word 0x46fffe00, 0x00000000, 0x47000000, 0x00000000, 0xc7000000, 0x00000000, 0x7fc12345, 0x00000000
    .word 0x3f7fffff, 0x00000000, 0x3f800000, 0x00000000, 0xbf800000, 0x00000000, 0x46fffe00, 0x00000000
    .word 0x47000000, 0x00000000, 0xc7000000, 0x00000000, 0x7fc12345, 0x00000000, 0x3f7fffff, 0x00000000
    .word 0x00007fff, 0x00000000, 0x00008000, 0x00000000, 0xffff8001, 0x00000000, 0x7fffffff, 0x00000000
    .word 0x00007fff, 0x00000000, 0x00008000, 0x00000000, 0xffff8001, 0x00000000, 0x7fffffff, 0x00000000
    .word 0x3f800000, 0x00000000, 0xbf800000, 0x00000000, 0x46fffe00, 0x00000000, 0x47000000, 0x00000000
    .word 0xc7000000, 0x00000000, 0x7fc12345, 0x00000000, 0x3f7fffff, 0x00000000, 0x3f800000, 0x00000000
    .word 0xbf800000, 0x00000000, 0x46fffe00, 0x00000000, 0x47000000, 0x00000000, 0xc7000000, 0x00000000
    .word 0x7fc12345, 0x00000000, 0x3f7fffff, 0x00000000, 0x3f800000, 0x00000000, 0xbf800000, 0x00000000
    .word 0x46fffe00, 0x00000000, 0x47000000, 0x00000000, 0xc7000000, 0x00000000, 0x7fc12345, 0x00000000
    .word 0x3f7fffff, 0x00000000, 0x00007fff, 0x00000000, 0x00008000, 0x00000000, 0xffff8001, 0x00000000
    .word 0x7fffffff, 0x00000000, 0x00007fff, 0x00000000, 0x00008000, 0x00000000, 0xffff8001, 0x00000000
    .word 0x7fffffff, 0x00000000, 0xdeadbeef, 0x3f800000, 0x00000000, 0xdeadbeef, 0x477fe000, 0x00000000
    .word 0xdeadbeef, 0x477ff000, 0x00000000, 0xdeadbeef, 0x477fefff, 0x00000000, 0xdeadbeef, 0x00800000
    .word 0x00000000, 0xdeadbeef, 0x33800000, 0x00000000, 0xdeadbeef, 0x33000000, 0x00000000, 0xdeadbeef
    .word 0x33000001, 0x00000000, 0xdeadbeef, 0x7f800000, 0x00000000, 0xdeadbeef, 0x7fc12345, 0x00000000
    .word 0xdeadbeef, 0x7f812345, 0x00000000, 0xdeadbeef, 0x80000000, 0x00000000, 0xdeadbeef, 0x3eaaaaab
    .word 0x00000000, 0xdeadbeef, 0x7bff3c00, 0x00000000, 0xdeadbeef, 0x84000001, 0x00000000, 0xdeadbeef
    .word 0xfc007c00, 0x00000000, 0xdeadbeef, 0x7c017e01, 0x00000000, 0xdeadbeef, 0x35550000, 0x00000000
    .word 0xdeadbeef, 0x3f800000, 0x00000000, 0xdeadbeef, 0x477fe000, 0x00000000, 0xdeadbeef, 0x477ff000
    .word 0x00000000, 0xdeadbeef, 0x477fefff, 0x00000000, 0xdeadbeef, 0x00800000, 0x00000000, 0xdeadbeef
    .word 0x33800000, 0x00000000, 0xdeadbeef, 0x33000000, 0x00000000, 0xdeadbeef, 0x33000001, 0x00000000
    .word 0xdeadbeef, 0x7f800000, 0x00000000, 0xdeadbeef, 0x7fc12345, 0x00000000, 0xdeadbeef, 0x7f812345
    .word 0x00000000, 0xdeadbeef, 0x80000000, 0x00000000, 0xdeadbeef, 0x3eaaaaab, 0x00000000, 0xdeadbeef
    .word 0x7bff3c00, 0x00000000, 0xdeadbeef, 0x84000001, 0x00000000, 0xdeadbeef, 0xfc007c00, 0x00000000
    .word 0xdeadbeef, 0x7c017e01, 0x00000000, 0xdeadbeef, 0x35550000, 0xdeadbeef, 0xdeadbeef, 0xdeadbeef
    .word 0xdeadbeef, 0xdeadbeef, 0xdeadbeef, 0xdeadbeef, 0xffc54321, 0x7f812345, 0xdeadbeef, 0xdeadbeef
    .word 0x7fc12345, 0x00000001, 0x7f812345, 0x12345678, 0xdeadbeef, 0x7f812345, 0x00400000, 0xdeadbeef
    .word 0x3f800000, 0x33800000, 0x00400000, 0xdeadbeef, 0xbf800000, 0xb3000000, 0x00400000, 0xdeadbeef
    .word 0x3f800000, 0x00000001, 0x00400000, 0xdeadbeef, 0x3eaaaaab, 0x40400000, 0x00400000, 0xdeadbeef
    .word 0x7f7fffff, 0x40000000, 0x00400000, 0xdeadbeef, 0x00800000, 0xbf000001, 0x00400000, 0xdeadbeef
    .word 0x3f800000, 0x40400000, 0x00400000, 0xdeadbeef, 0xbf800000, 0x40400000, 0x00400000, 0xdeadbeef
    .word 0x40000000, 0x00400000, 0xbf800000, 0x3f800001, 0x3f800001, 0x00400000, 0x3f800000, 0x3eaaaaab
    .word 0x40400000, 0x00400000, 0xdeadbeef, 0x7fffffff, 0x00400000, 0xdeadbeef, 0xfeffffff, 0x00400000
    .word 0xdeadbeef, 0x01000001, 0x00400000, 0xdeadbeef, 0x40200000, 0x00400000, 0xdeadbeef, 0xc0200000
    .word 0x00400000, 0xdeadbeef, 0x3fc00000, 0x00400000, 0xdeadbeef, 0xbfc00000, 0x00400000, 0xdeadbeef
    .word 0x3eaaaaab, 0x00400000, 0xdeadbeef, 0x477ff000, 0x00400000, 0x7fffffff, 0x00800000, 0xdeadbeef
    .word 0x3f800000, 0x33800000, 0x00800000, 0xdeadbeef, 0xbf800000, 0xb3000000, 0x00800000, 0xdeadbeef
    .word 0x3f800000, 0x00000001, 0x00800000, 0xdeadbeef, 0x3eaaaaab, 0x40400000, 0x00800000, 0xdeadbeef
    .word 0x7f7fffff, 0x40000000, 0x00800000, 0xdeadbeef, 0x00800000, 0xbf000001, 0x00800000, 0xdeadbeef
    .word 0x3f800000, 0x40400000, 0x00800000, 0xdeadbeef, 0xbf800000, 0x40400000, 0x00800000, 0xdeadbeef
    .word 0x40000000, 0x00800000, 0xbf800000, 0x3f800001, 0x3f800001, 0x00800000, 0x3f800000, 0x3eaaaaab
    .word 0x40400000, 0x00800000, 0xdeadbeef, 0x7fffffff, 0x00800000, 0xdeadbeef, 0xfeffffff, 0x00800000
    .word 0xdeadbeef, 0x01000001, 0x00800000, 0xdeadbeef, 0x40200000, 0x00800000, 0xdeadbeef, 0xc0200000
    .word 0x00800000, 0xdeadbeef, 0x3fc00000, 0x00800000, 0xdeadbeef, 0xbfc00000, 0x00800000, 0xdeadbeef
    .word 0x3eaaaaab, 0x00800000, 0xdeadbeef, 0x477ff000, 0x00800000, 0x7fffffff, 0x00c00000, 0xdeadbeef
    .word 0x3f800000, 0x33800000, 0x00c00000, 0xdeadbeef, 0xbf800000, 0xb3000000, 0x00c00000, 0xdeadbeef
    .word 0x3f800000, 0x00000001, 0x00c00000, 0xdeadbeef, 0x3eaaaaab, 0x40400000, 0x00c00000, 0xdeadbeef
    .word 0x7f7fffff, 0x40000000, 0x00c00000, 0xdeadbeef, 0x00800000, 0xbf000001, 0x00c00000, 0xdeadbeef
    .word 0x3f800000, 0x40400000, 0x00c00000, 0xdeadbeef, 0xbf800000, 0x40400000, 0x00c00000, 0xdeadbeef
    .word 0x40000000, 0x00c00000, 0xbf800000, 0x3f800001, 0x3f800001, 0x00c00000, 0x3f800000, 0x3eaaaaab
    .word 0x40400000, 0x00c00000, 0xdeadbeef, 0x7fffffff, 0x00c00000, 0xdeadbeef, 0xfeffffff, 0x00c00000
    .word 0xdeadbeef, 0x01000001, 0x00c00000, 0xdeadbeef, 0x40200000, 0x00c00000, 0xdeadbeef, 0xc0200000
    .word 0x00c00000, 0xdeadbeef, 0x3fc00000, 0x00c00000, 0xdeadbeef, 0xbfc00000, 0x00c00000, 0xdeadbeef
    .word 0x3eaaaaab, 0x00c00000, 0xdeadbeef, 0x477ff000, 0x00c00000, 0x7fffffff, 0x01000000, 0xdeadbeef
    .word 0x00000001, 0x00000001, 0x01000000, 0xdeadbeef, 0x00000001, 0x3f800000, 0x01000000, 0xdeadbeef
    .word 0x007fffff, 0x00000001, 0x01000000, 0xdeadbeef, 0x00800000, 0x3f000000, 0x01000000, 0xdeadbeef
    .word 0x00800000, 0x40400000, 0x01000000, 0xdeadbeef, 0x007fffff, 0x01000000, 0x00000000, 0x00000001
    .word 0x3f800000, 0x01000000, 0xdeadbeef, 0x00000001, 0x00000000, 0x01000000, 0xdeadbeef, 0x80000001
    .word 0x01000000, 0xdeadbeef, 0x80000001, 0x01000000, 0xdeadbeef, 0x00000001, 0x01000000, 0xdeadbeef
    .word 0x33800000, 0x01000000, 0xdeadbeef, 0x00000001, 0x02000000, 0xdeadbeef, 0x7fc12345, 0x3f800000
    .word 0x02000000, 0xdeadbeef, 0x3f800000, 0x7f812345, 0x02000000, 0xdeadbeef, 0x00000000, 0x00000000
    .word 0x02000000, 0xdeadbeef, 0xffc54321, 0x02000000, 0xdeadbeef, 0x7fc12345, 0x3f800000, 0x02000000
    .word 0xdeadbeef, 0x3f800000, 0x7f812345, 0x02000000, 0xdeadbeef, 0xffc54321, 0x02000000, 0xdeadbeef
    .word 0x7fc12345, 0x02000000, 0xdeadbeef, 0x00007e01, 0x02000000, 0xdeadbeef, 0x7fc12345, 0x03c00000
    .word 0xdeadbeef, 0x00000001, 0x7f812345, 0x03c00000, 0xdeadbeef, 0x7f7fffff, 0x40400000, 0x04000000
    .word 0xdeadbeef, 0x477fe000, 0x04000000, 0xdeadbeef, 0x477ff000, 0x04000000, 0xdeadbeef, 0x47ffe000
    .word 0x04000000, 0xdeadbeef, 0x48000000, 0x04000000, 0xdeadbeef, 0x7f800000, 0x04000000, 0xdeadbeef
    .word 0x7fc12345, 0x04000000, 0xdeadbeef, 0x80000000, 0x04000000, 0xdeadbeef, 0xbf800000, 0x04000000
    .word 0xdeadbeef, 0x00007c00, 0x04000000, 0xdeadbeef, 0x00007fff, 0x04000000, 0xdeadbeef, 0x0000fc01
    .word 0x0000009f, 0xdeadbeef, 0x3f800000, 0x3f800000
.size g4_func_tab, . - g4_func_tab
