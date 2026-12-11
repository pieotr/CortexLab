/*
 * CortexLab — program kalibracyjny dla NUCLEO-G474RE (STM32G474RET6: Cortex-M4F r0p1, FPv4-SP, DSP). Opis:
 * docs/calibration.md, sekcja „NUCLEO-G474RE”; budowanie: python3 tests/calib/board/build.py --board nucleo-g474re;
 * uruchomienie i analiza: python3 tests/calib/board.py (albo zapisany log terminala: board.py --uart-log PLIK).
 *
 * Jeden ELF mierzy wszystko, co CortexLab modeluje dla tego rdzenia. Fazy w kolejności wykonania:
 *   A    16 MHz (HSI16), LATENCY 0, ART jak po resecie: przypadki calib.c, przebiegi zwykły / DISOOFP / DISFOLD
 *   B    16 MHz, LATENCY 0, prefetch, I-cache i D-cache wyłączone (ma wyjść jak A)
 *   G    16 MHz: wejście i wyjście z przerwania, tail-chaining, wywłaszczanie, leniwe odkładanie FPU, SysTick
 *   H16  16 MHz (jak A): 12 kerneli w C i CMSIS-DSP (g474_kernels.c): cykle i suma kontrolna wyniku
 *   C    170 MHz (PLL z HSI16), LATENCY 4, ART włączony (prefetch + I-cache + D-cache)
 *   D    170 MHz, LATENCY 4, ART wyłączony
 *   E    170 MHz, kod przypadków z CCM SRAM (0x1000 0000: magistrale I-Code/D-Code), dane w SRAM1 (ma wyjść jak A)
 *   F    170 MHz, kod przypadków z SRAM1 (0x2000 C000: magistrala S): kara pobierania instrukcji przez magistralę S
 *   H170 170 MHz (jak C): kernele jak w H16
 * Wyniki: blok calib_result (RAM 0x2000 0040; wersja 2 = nagłówek wersji 1 + rozszerzenie g4_ext_t + opisy faz
 * g4_phase_t + dane) do odczytu przez SWD, a po pomiarze podsumowanie i zrzut bloku na wirtualnym porcie COM
 * ST-LINK (LPUART1, 115200 8N1): linie „CLCB2 …” z CRC32, które board.py --uart-log dekoduje z zapisanego logu.
 * Dioda LD2 miga wolno w trakcie pomiaru, świeci po zakończeniu, miga szybko po błędzie. Przycisk B1 (po
 * zakończeniu): ponowne wypisanie wyników. Przerwania są wyłączone (PRIMASK) poza sekwencjami fazy G.
 *
 * Na układzie innym niż STM32G4 kategorii 3 (DBGMCU_IDCODE.DEV_ID ≠ 0x469) program nie dotyka zegara ani peryferiów:
 * wykonuje zwykły pomiar board.c (blok wersji 1, jak calib_m4.elf), o ile układ ma M4F i ≥ 48 KB RAM.
 *
 * Źródła (każdy adres, bit i sekwencja poniżej):
 *   [RM]   RM0440 Rev 9 — STM32G4 reference manual
 *   [UM]   UM2505 Rev 7 — STM32G4 Nucleo-64 user manual (MB1367)
 *   [SVD]  STM32G474.svd z STM32CubeCLT 1.21.0 (adresy i pola rejestrów)
 *   [HAL]  STMicroelectronics/stm32g4xx_hal_driver: stm32g4xx_hal_rcc.c (HAL_RCC_ClockConfig),
 *          stm32g4xx_hal_pwr_ex.c (HAL_PWREx_ControlVoltageScaling)
 *   [LL]   STM32CubeG4 Projects/NUCLEO-G474RE/Examples_LL/UTILS/UTILS_ConfigureSystemClock (SystemClock_Config)
 *   [BSP]  STMicroelectronics/stm32g4xx-nucleo-bsp: stm32g4xx_nucleo.h / .c (LED2, przycisk, COM1)
 *   [PM]   PM0214 Rev 10 — STM32 Cortex-M4 programming manual: NVIC (4.3), SCB (4.4), SysTick (4.5), FPU (4.6),
 *          DSB/ISB/CPS (3.11); [CMSIS] third_party/CMSIS/Core/Include/core_cm4.h: adresy rejestrów rdzenia
 */
#include <stdint.h>
#include "g474.h"

#define CB_G474 1 /* board.c bez własnego Reset_Handler i tablicy wektorów */
#define G4_VERSION 2u
#define G4_BOARD 0x34373447u /* "G474" */
#define G4_DEV_ID 0x469u     /* [RM] 47.6.1: DEV_ID kategorii 3 (STM32G471/473/474/483/484) */
#define G4_NPHASES 9u
#define G4_NIRQ 17u
#define G4_EXT_WORDS 32u
#define G4_PH_WORDS 16u
#define G4_NONE 0xFFFFFFFFu /* wartość nieznana (zdarzenie nie nastąpiło) */
/* dane: A = 3 przebiegi, B–F po 1 przebiegu (× CB_NREPS × CAL_NCASES); G: CB_NREPS × G4_NIRQ; H16, H170: kernel ×
 * (CB_NREPS cykli + suma kontrolna). Makra rozwijane w board.c, gdzie CAL_NCASES i CB_HDR_WORDS są już znane. */
#define G4_DATA_WORDS (8u * CB_NREPS * CAL_NCASES + CB_NREPS * G4_NIRQ + 2u * G4_NKERN * (CB_NREPS + 1u))
#define CB_RESULT_WORDS (CB_HDR_WORDS + G4_EXT_WORDS + G4_NPHASES * G4_PH_WORDS + G4_DATA_WORDS)
static void g4_error_hook(uint32_t code);
#define CB_ERROR_HOOK(code) g4_error_hook(code)
#include "board.c" /* skrzynka, nagłówek bloku v1, calib.c (przypadki), obsługa wyjątków, pomiar ogólny */

/* ------------------------------------------------------------------ rejestry STM32G474 */
#define REG8(a) (*(volatile uint8_t *)(a))
#define DBGMCU_IDCODE 0xE0042000u /* [RM] 47.6.1: DEV_ID[11:0], REV_ID[31:16] (tylko odczyt 32-bit) */
/* FLASH [RM] 3.7.1 (kategoria 3; reset 0x0004 0601: LATENCY 1, ICEN, DCEN, DBG_SWEN) */
#define FLASH_ACR 0x40022000u
#define ACR_LATENCY 0xFu         /* bity 3:0 */
#define ACR_PRFTEN (1u << 8)
#define ACR_ICEN (1u << 9)
#define ACR_DCEN (1u << 10)
#define ACR_ICRST (1u << 11)     /* zapis tylko przy ICEN = 0 */
#define ACR_DCRST (1u << 12)     /* zapis tylko przy DCEN = 0 */
#define ACR_ART (ACR_PRFTEN | ACR_ICEN | ACR_DCEN)
#define FLASH_OPTR 0x40022020u   /* [RM] 3.7.8 / [SVD]: DBANK bit 22 (1 = dwa banki, odczyt 64-bit) */
/* RCC [RM] 7.4, baza 0x4002 1000 [SVD] */
#define RCC_CR 0x40021000u       /* 7.4.1: HSION 8, HSIRDY 10, PLLON 24, PLLRDY 25 */
#define RCC_CR_HSIRDY (1u << 10)
#define RCC_CR_PLLON (1u << 24)
#define RCC_CR_PLLRDY (1u << 25)
#define RCC_CFGR 0x40021008u     /* 7.4.3: SW 1:0, SWS 3:2 (01 HSI16, 11 PLL), HPRE 7:4 (0xxx /1, 1000 /2) */
#define CFGR_SW 0x3u
#define CFGR_SWS 0xCu
#define CFGR_HPRE 0xF0u
#define CFGR_PPRE 0x3F00u        /* PPRE1 10:8, PPRE2 13:11 (0xx: /1) */
#define RCC_PLLCFGR 0x4002100Cu  /* 7.4.4: PLLSRC 1:0 (10 HSI16), PLLM 7:4 (M-1), PLLN 14:8, PLLREN 24, PLLR 26:25 */
#define RCC_AHB2ENR 0x4002104Cu  /* 7.4.15: GPIOAEN 0, GPIOCEN 2 */
#define RCC_APB1ENR1 0x40021058u /* 7.4.17: PWREN 28 */
#define RCC_APB1ENR2 0x4002105Cu /* 7.4.18: LPUART1EN 0 */
#define RCC_CCIPR 0x40021088u    /* 7.4.26: LPUART1SEL 11:10 (10 = HSI16) */
/* PWR [RM] 6.4 */
#define PWR_CR1 0x40007000u      /* 6.4.1: VOS 10:9 (01 = zakres 1, wartość po resecie) */
#define PWR_CR5 0x40007080u      /* 6.4.22: R1MODE 8 (1 = zakres 1 normalny, 0 = boost) */
#define PWR_CR5_R1MODE (1u << 8)
/* GPIO [RM] 9.4: MODER 0x00, PUPDR 0x0C, IDR 0x10, BSRR 0x18, AFRL 0x20 */
#define GPIOA 0x48000000u
#define GPIOC 0x48000800u
#define GPIO_MODER 0x00u
#define GPIO_PUPDR 0x0Cu
#define GPIO_IDR 0x10u
#define GPIO_BSRR 0x18u
#define GPIO_AFRL 0x20u
/* LPUART1 [RM] 41.7, baza 0x4000 8000 [SVD] */
#define LPUART1 0x40008000u
#define UART_CR1 0x00u           /* 41.7.1: UE 0, RE 2, TE 3, M0 12, M1 28, FIFOEN 29 */
#define UART_CR2 0x04u           /* 41.7.3: STOP 13:12 (00 = 1 bit stopu) */
#define UART_CR3 0x08u
#define UART_BRR 0x0Cu           /* 41.7.5: zapis tylko przy UE = 0; ≥ 0x300 */
#define UART_ISR 0x1Cu           /* 41.7.7: TC 6, TXE 7, TEACK 21 */
#define UART_TDR 0x28u
#define UART_PRESC 0x2Cu
#define UART_ISR_TC (1u << 6)
#define UART_ISR_TXE (1u << 7)
#define UART_ISR_TEACK (1u << 21)
#define G4_BAUD 115200u
#define G4_UART_KCLK 16000000u   /* LPUART1SEL = HSI16: zegar UART nie zależy od SYSCLK */
/* rdzeń: [CMSIS] adresy (SCB 0xE000ED00, NVIC 0xE000E100, SysTick 0xE000E010, FPU 0xE000EF30); [PM] 4.4.4 VTOR,
 * 4.6.1 CPACR, 4.6.2 FPCCR (ASPEN 31: instrukcja FPU ustawia CONTROL.FPCA; LSPEN 30: leniwe odkładanie), 4.3 NVIC,
 * 4.5 SysTick */
#define SCB_VTOR 0xE000ED08u
#define SCB_CPACR 0xE000ED88u
#define FPCCR 0xE000EF34u
#define FPCCR_ASPEN (1u << 31)
#define FPCCR_LSPEN (1u << 30)
#define NVIC_ISER1 0xE000E104u
#define NVIC_ICER1 0xE000E184u
#define NVIC_ICPR1 0xE000E284u
#define NVIC_IPR 0xE000E400u     /* bajt na przerwanie; STM32G4: 4 bity priorytetu [RM] 14.1 */
#define SYST_CSR 0xE000E010u
#define DWT_CYCCNT 0xE0001004u
/* przerwania fazy G: [RM] 14.3 tabela 100 — 54 TIM6_DACUNDER, 55 TIM7_DACUNDER (peryferia wyłączone, wyzwalane
 * tylko programowo przez NVIC_STIR) */
#define G4_IRQ_A 54u
#define G4_IRQ_B 55u
#define G4_NVECT (16u + 102u) /* [RM] 14.3: przerwania 0…101 */

/* ------------------------------------------------------------------ blok wersji 2 */
/* rozszerzenie nagłówka (po 176 bajtach nagłówka wersji 1); board.py: G4_EXT_FIELDS */
typedef struct {
  uint32_t board, ext_size, nphases, phase_size;                      /* 176 */
  uint32_t block_words, idcode, flash_optr, flash_hash;               /* 192 */
  uint32_t hash_addr, hash_size, mb_flags, phase_mask;                /* 208 */
  uint32_t clk_status, rcc_cr, rcc_cfgr, rcc_pllcfgr;                 /* 224 */
  uint32_t pwr_cr5, uart_brr, uart_kclk, fpccr_reset;                 /* 240 */
  uint32_t kern_names_addr, kern_names_size, irq_names_addr, irq_names_size; /* 256 */
  uint32_t nkern, nirq, ccm_code, sram_code;                          /* 272 */
  uint32_t systick_load, uart_status, reserved[2];                    /* 288 */
} g4_ext_t;
/* opis fazy; board.py: G4_PHASE_FIELDS */
typedef struct {
  uint32_t id, kind, status, hclk;      /* id: nazwa, do 4 znaków ASCII ("A", "H170") */
  uint32_t acr, code, npasses, nreps;   /* code: adres mierzonego kodu (calib_leaf kopii, kernel 0, handler) */
  uint32_t nitems, offset, words, cycles; /* offset: słowa od początku bloku; cycles: CYCCNT całej fazy */
  uint32_t actlr[3];
  uint32_t aux;                         /* G: SysTick LOAD */
} g4_phase_t;
_Static_assert(sizeof(g4_ext_t) == G4_EXT_WORDS * 4, "rozszerzenie: 128 bajtów");
_Static_assert(sizeof(g4_phase_t) == G4_PH_WORDS * 4, "opis fazy: 64 bajty");
#define G4EXT ((volatile g4_ext_t *)(calib_result + CB_HDR_WORDS))
#define G4PH ((volatile g4_phase_t *)(calib_result + CB_HDR_WORDS + G4_EXT_WORDS))

/* rodzaj fazy */
#define G4_K_CALIB 1u
#define G4_K_IRQ 2u
#define G4_K_KERN 3u
/* stan fazy */
#define G4_S_NONE 0u   /* jeszcze nie wykonana */
#define G4_S_OK 1u
#define G4_S_SKIP 2u   /* pominięta (maska faz od hosta) */
#define G4_S_NOCLK 3u  /* 170 MHz nie osiągnięte: faza pominięta */
#define G4_S_ACR 4u    /* FLASH_ACR po zapisie ma inną wartość: faza pominięta */
/* stan przełączenia na 170 MHz (clk_status) */
#define G4_CLK_NONE 0u
#define G4_CLK_OK 1u
#define G4_CLK_HSI 2u   /* HSI16 nie gotowy albo SYSCLK nie z HSI16 */
#define G4_CLK_VOS 3u   /* regulator nie w zakresie 1 */
#define G4_CLK_LAT 4u   /* LATENCY 4 nie przyjęte */
#define G4_CLK_PLL 5u   /* PLL nie zsynchronizował się */
#define G4_CLK_SWS 6u   /* SYSCLK nie przełączył się na PLL */
#define G4_CLK_HPRE 7u  /* preskaler AHB nie przyjęty */
/* flagi skrzynki (reserved[0] = maska faz); board.py: MB_F_PHASES, MB_F_NOUART */
#define MB_F_PHASES (1u << 4)
#define MB_F_NOUART (1u << 5)

enum { PH_A, PH_B, PH_G, PH_H16, PH_C, PH_D, PH_E, PH_F, PH_H170 };
#define G4_ALL ((1u << G4_NPHASES) - 1u)
#define G4_CODE_FLASH 0u
#define G4_CODE_CCM 1u
#define G4_CODE_SRAM 2u
typedef struct {
  char id[5];
  uint8_t kind, fast, code, passes;
  uint32_t art;
} g4_plan_t;
static const g4_plan_t g4_plan[G4_NPHASES] = {
    {"A", G4_K_CALIB, 0, G4_CODE_FLASH, CB_NPASS, ACR_ICEN | ACR_DCEN}, /* ART jak po resecie (bez PRFTEN) */
    {"B", G4_K_CALIB, 0, G4_CODE_FLASH, 1, 0},
    {"G", G4_K_IRQ, 0, G4_CODE_FLASH, 1, ACR_ICEN | ACR_DCEN},
    {"H16", G4_K_KERN, 0, G4_CODE_FLASH, 1, ACR_ICEN | ACR_DCEN},
    {"C", G4_K_CALIB, 1, G4_CODE_FLASH, 1, ACR_ART},
    {"D", G4_K_CALIB, 1, G4_CODE_FLASH, 1, 0},
    {"E", G4_K_CALIB, 1, G4_CODE_CCM, 1, ACR_ART},
    {"F", G4_K_CALIB, 1, G4_CODE_SRAM, 1, ACR_ART},
    {"H170", G4_K_KERN, 1, G4_CODE_FLASH, 1, ACR_ART},
};

/* kopie kodu przypadków (calib.c skompilowany z -Dcalib_run=calib_run_ccm itd.; link_g474.ld) */
extern int calib_run_ccm(void), calib_run_sram(void);
extern volatile uint32_t calib_cycles_ccm[], calib_cycles_sram[];
extern void calib_leaf_ccm(void), calib_leaf_sram(void);
extern uint32_t _siccm, _sccm, _eccm, _sisram, _ssram, _esram, __hash_start, __hash_end;

/* nazwy pozycji fazy G i odjęty narzut (indeks pozycji bazowej; 0xFE: SysTick LOAD + 1; 0xFF: bez) */
__attribute__((used)) const char g4_irq_names[] =
    "cpsie_base\0ret_base\0entry\0exit\0tail\0tail_exit\0preempt\0preempt_exit\0fp_entry_lazy\0fp_exit_lazy\0"
    "fp_lazy_save\0fp_use_nolazy\0fp_exit_saved\0fp_entry_full\0fp_exit_full\0fp_entry_aspen0\0systick\0";
static const uint8_t g4_irq_base[G4_NIRQ] = {0xFF, 0xFF, 0, 1, 1, 1, 0, 1, 0, 1, 11, 0xFF, 1, 0, 1, 0, 0xFE};
#define G4_ST_LOAD 199u /* SysTick: przerwanie LOAD + 1 = 200 cykli po włączeniu */

/* ------------------------------------------------------------------ stan programu */
static volatile uint32_t g4_is_g474;  /* 1: DEV_ID 0x469 (wolno używać peryferiów płytki) */
static uint32_t g4_hclk = 16000000u;  /* bieżący HCLK (Hz) */
static uint32_t g4_fast;              /* 1: SYSCLK = PLL 170 MHz */
static uint32_t g4_io_ready, g4_uart_ok, g4_quiet;
static uint32_t g4_led_t, g4_led_on;
static uint32_t g4_npass_a = CB_NPASS;
static volatile uint32_t g4_slots[16]; /* czasy CYCCNT zapisywane przez sekwencje i procedury fazy G */

static inline uint32_t g4_now(void) { return REG32(DWT_CYCCNT); }
static void g4_wait_cycles(uint32_t n)
{
  const uint32_t t0 = g4_now();
  while (g4_now() - t0 < n) {
  }
}

/* ------------------------------------------------------------------ LED, przycisk, UART */
/* LD2 = PA5, stan wysoki = świeci ([UM] 7.6.1 „LD2 USER”, [BSP] LED2_PIN GPIO_PIN_5 / GPIOA, wyjście push-pull bez
 * podciągania); B1 = PC13, wciśnięty = 1 ([UM] 7.6.2 „B1 USER”, [BSP] USER_BUTTON_PIN, GPIO_PULLDOWN, BUTTON_PRESSED 1);
 * VCP = LPUART1 TX PA2 / RX PA3, AF12 ([UM] 7.6.5 tabela 11: SB17/SB23 ON domyślnie, [BSP] COM1_TX_AF =
 * GPIO_AF12_LPUART1). PA13/PA14 (SWD) zostają nietknięte: zmieniane są tylko pola pinów 2, 3, 5 i 13. */
static void g4_field(uint32_t addr, uint32_t pin, uint32_t width, uint32_t val)
{
  const uint32_t sh = pin * width, m = ((1u << width) - 1u) << sh;
  REG32(addr) = (REG32(addr) & ~m) | ((val << sh) & m);
}

static void g4_led(uint32_t on)
{
  if (!g4_io_ready) return;
  REG32(GPIOA + GPIO_BSRR) = on ? (1u << 5) : (1u << (5 + 16));
  g4_led_on = on;
}

/* wolne miganie w trakcie pomiaru: wywoływane często (między powtórzeniami, przy każdym znaku na UART) */
static void g4_tick(void)
{
  const uint32_t t = g4_now();
  if (t - g4_led_t >= g4_hclk / 4u) { /* 250 ms */
    g4_led_t = t;
    g4_led(!g4_led_on);
  }
}

/* BRR = round(256 × fCK / baud) bez arytmetyki 64-bit (256 × 16 MHz mieści się w 32 bitach, ale nie dla każdego fCK) */
static uint32_t g4_brr(uint32_t kclk)
{
  return kclk / G4_BAUD * 256u + ((kclk % G4_BAUD) * 256u + G4_BAUD / 2u) / G4_BAUD;
}

/* Baud po zmianie zegara. LPUART1 bierze zegar z HSI16 (RCC_CCIPR.LPUART1SEL = 10, [RM] 7.4.26), więc BRR nie
 * zależy od SYSCLK: przeliczenie daje tę samą wartość i rejestr zostaje. Gdyby się różnił: UE = 0, BRR, UE = 1
 * ([RM] 41.7.5: BRR tylko przy UE = 0). BRR = 256 × fCK / baud ([RM] 41.4.7), fCK w [3, 4096] × baud. */
static void g4_uart_baud(void)
{
  if (!g4_uart_ok) return;
  const uint32_t want = g4_brr(G4_UART_KCLK);
  if (REG32(LPUART1 + UART_BRR) != want) {
    const uint32_t cr1 = REG32(LPUART1 + UART_CR1);
    REG32(LPUART1 + UART_CR1) = cr1 & ~1u;
    REG32(LPUART1 + UART_BRR) = want;
    REG32(LPUART1 + UART_CR1) = cr1;
  }
  G4EXT->uart_brr = REG32(LPUART1 + UART_BRR);
}

static void g4_io_init(void)
{
  if (g4_io_ready || !g4_is_g474) return;
  REG32(RCC_AHB2ENR) |= (1u << 0) | (1u << 2); /* GPIOAEN, GPIOCEN */
  (void)REG32(RCC_AHB2ENR);                    /* odczyt po włączeniu zegara (jak __HAL_RCC_GPIOA_CLK_ENABLE) */
  g4_field(GPIOA + GPIO_MODER, 5, 2, 1u);      /* PA5: wyjście */
  REG32(GPIOA + GPIO_BSRR) = 1u << (5 + 16);
  g4_field(GPIOC + GPIO_MODER, 13, 2, 0u);     /* PC13: wejście */
  g4_field(GPIOC + GPIO_PUPDR, 13, 2, 2u);     /* pull-down (jak BSP) */
  g4_io_ready = 1;
  /* LPUART1: zegar z HSI16, TX PA2 / RX PA3 AF12, 8N1 */
  REG32(RCC_CCIPR) = (REG32(RCC_CCIPR) & ~(3u << 10)) | (2u << 10);
  REG32(RCC_APB1ENR2) |= 1u << 0; /* LPUART1EN */
  (void)REG32(RCC_APB1ENR2);
  g4_field(GPIOA + GPIO_AFRL, 2, 4, 12u);
  g4_field(GPIOA + GPIO_AFRL, 3, 4, 12u);
  g4_field(GPIOA + GPIO_PUPDR, 2, 2, 1u); /* pull-up na TX i RX jak [BSP] COM1 (GPIO_PULLUP) */
  g4_field(GPIOA + GPIO_PUPDR, 3, 2, 1u);
  g4_field(GPIOA + GPIO_MODER, 2, 2, 2u);
  g4_field(GPIOA + GPIO_MODER, 3, 2, 2u);
  REG32(LPUART1 + UART_CR1) = 0; /* UE = 0: konfiguracja; M = 00 (8 bitów), bez parzystości, bez FIFO */
  REG32(LPUART1 + UART_CR2) = 0; /* 1 bit stopu */
  REG32(LPUART1 + UART_CR3) = 0;
  REG32(LPUART1 + UART_PRESC) = 0;
  REG32(LPUART1 + UART_BRR) = g4_brr(G4_UART_KCLK); /* 35556 = 0x8AE4: 115198,6 bodów */
  REG32(LPUART1 + UART_CR1) = (1u << 3) | (1u << 0);  /* TE, UE */
  const uint32_t t0 = g4_now();
  while (!(REG32(LPUART1 + UART_ISR) & UART_ISR_TEACK)) /* [RM] 41.7.7: TEACK po włączeniu nadajnika */
    if (g4_now() - t0 > g4_hclk / 100u) {                 /* 10 ms */
      G4EXT->uart_status = 2;
      return;
    }
  g4_uart_ok = 1;
  G4EXT->uart_status = 1;
  G4EXT->uart_kclk = G4_UART_KCLK;
  G4EXT->uart_brr = REG32(LPUART1 + UART_BRR);
}

static void g4_putc(char c)
{
  if (!g4_uart_ok || g4_quiet) return;
  const uint32_t t0 = g4_now();
  while (!(REG32(LPUART1 + UART_ISR) & UART_ISR_TXE)) {
    if (g4_now() - t0 > g4_hclk / 50u) { /* 20 ms (znak trwa 87 µs): nadajnik nie działa, dalej bez UART */
      g4_uart_ok = 0;
      G4EXT->uart_status = 3;
      return;
    }
  }
  REG32(LPUART1 + UART_TDR) = (uint8_t)c;
  g4_tick();
}

/* czeka, aż ostatni znak wyjdzie z rejestru przesuwnego (TC) — przed każdą zmianą zegara */
static void g4_flush(void)
{
  if (!g4_uart_ok) return;
  const uint32_t t0 = g4_now();
  while (!(REG32(LPUART1 + UART_ISR) & UART_ISR_TC))
    if (g4_now() - t0 > g4_hclk / 50u) return;
}

static void g4_puts(const char *s)
{
  while (*s) g4_putc(*s++);
}
static void g4_nl(void) { g4_puts("\r\n"); }
static void g4_hex(uint32_t v, int digits)
{
  for (int i = digits - 1; i >= 0; i--) g4_putc("0123456789ABCDEF"[(v >> (4 * i)) & 0xFu]);
}
static void g4_dec(uint32_t v, int width)
{
  char b[11];
  int n = 0;
  do {
    b[n++] = (char)('0' + v % 10u);
    v /= 10u;
  } while (v && n < 10);
  for (int i = n; i < width; i++) g4_putc(' ');
  while (n) g4_putc(b[--n]);
}
static void g4_sdec(int32_t v, int width)
{
  if (v < 0) {
    uint32_t u = (uint32_t)(-(v + 1)) + 1u;
    int n = 1;
    for (uint32_t x = u; x >= 10u; x /= 10u) n++;
    for (int i = n + 1; i < width; i++) g4_putc(' ');
    g4_putc('-');
    g4_dec(u, 0);
  } else
    g4_dec((uint32_t)v, width);
}
static void g4_pad(const char *s, int width)
{
  int n = 0;
  while (s[n]) n++;
  g4_puts(s);
  for (; n < width; n++) g4_putc(' ');
}
static void g4_id(uint32_t id)
{
  for (int i = 0; i < 4 && ((id >> (8 * i)) & 0xFFu); i++) g4_putc((char)(id >> (8 * i)));
}
static const char *g4_name(const char *blob, uint32_t i)
{
  while (i--)
    while (*blob++) {
    }
  return blob;
}

/* ------------------------------------------------------------------ CRC32, mediana */
/* CRC-32 IEEE 802.3 (odbity wielomian 0xEDB88320, start 0xFFFFFFFF, negacja na końcu) = zlib.crc32 */
static uint32_t g4_crc(uint32_t crc, const volatile uint32_t *w, uint32_t n)
{
  crc = ~crc;
  for (uint32_t i = 0; i < n; i++) {
    const uint32_t x = w[i];
    for (int b = 0; b < 4; b++) {
      crc ^= (x >> (8 * b)) & 0xFFu;
      for (int k = 0; k < 8; k++) crc = (crc >> 1) ^ (0xEDB88320u & (0u - (crc & 1u)));
    }
  }
  return ~crc;
}

static uint32_t g4_median(const volatile uint32_t *v, uint32_t n, uint32_t stride)
{
  uint32_t t[CB_NREPS];
  if (n > CB_NREPS) n = CB_NREPS;
  for (uint32_t i = 0; i < n; i++) {
    uint32_t x = v[i * stride], j = i;
    for (; j > 0 && t[j - 1] > x; j--) t[j] = t[j - 1];
    t[j] = x;
  }
  return n ? t[n / 2] : 0;
}

/* ------------------------------------------------------------------ flash: wait-state'y i ART */
/* [RM] 3.3.4 i 3.7.1: ICRST/DCRST wolno zapisać tylko przy wyłączonym cache, więc: wyłącz prefetch i oba cache,
 * zresetuj cache (1, potem 0 — jak __HAL_FLASH_INSTRUCTION_CACHE_RESET), na końcu LATENCY i nowe bity ART. Bity
 * zarezerwowane i DBG_SWEN (bit 18) zostają. LATENCY < 4 przy 170 MHz jest odrzucane ([RM] 3.3.3, tabela 9). */
static int g4_set_acr(uint32_t lat, uint32_t art)
{
  if (g4_fast && lat < 4u) return 0;
  const uint32_t v = REG32(FLASH_ACR);
  const uint32_t keep = v & ~(ACR_LATENCY | ACR_ART | ACR_ICRST | ACR_DCRST);
  const uint32_t cur = v & ACR_LATENCY;
  REG32(FLASH_ACR) = keep | cur;
  REG32(FLASH_ACR) = keep | cur | ACR_ICRST | ACR_DCRST;
  REG32(FLASH_ACR) = keep | cur;
  REG32(FLASH_ACR) = keep | lat | art;
  cb_sync();
  if ((REG32(FLASH_ACR) & (ACR_LATENCY | ACR_ART)) != (lat | art)) return 0;
  HDR->features |= CB_F_ACR;
  return 1;
}

/* ------------------------------------------------------------------ 170 MHz */
/* HSI16 → PLL: M = 4, N = 85, R = 2 → VCO 340 MHz, SYSCLK 170 MHz ([LL] SystemClock_Config: PLLM_DIV_4, 85,
 * PLLR_DIV_2; [RM] 7.4.4). Kolejność według [RM] 6.1.5 „Range1 normal mode → Range1 boost mode”:
 *   1. preskaler AHB /2 przed przejściem na wyższą częstotliwość,
 *   2. R1MODE = 0 (zakres 1 boost; [HAL] HAL_PWREx_ControlVoltageScaling w zakresie 1 tylko czyści R1MODE),
 *   3. LATENCY = 4 i odczyt kontrolny ([RM] 3.3.3, tabela 9: 4 WS do 170 MHz w zakresie 1 boost),
 *   4. PLL: konfiguracja, PLLON, czekanie na PLLRDY; SW = PLL, czekanie na SWS ([HAL] HAL_RCC_ClockConfig),
 *   5. co najmniej 1 µs, potem AHB /1 ([RM] 6.1.5 krok 5; [LL] pętla „1us transition state”).
 * Każde oczekiwanie ma limit; po błędzie zegar wraca na HSI16 (LATENCY zostaje 4 — bezpieczne przy 16 MHz). */
static uint32_t g4_wait_bits(uint32_t addr, uint32_t mask, uint32_t val, uint32_t cycles)
{
  const uint32_t t0 = g4_now();
  while ((REG32(addr) & mask) != val)
    if (g4_now() - t0 > cycles) return 0;
  return 1;
}

static void g4_clock_back(void)
{
  REG32(RCC_CFGR) = (REG32(RCC_CFGR) & ~CFGR_SW) | 1u; /* SYSCLK = HSI16 */
  (void)g4_wait_bits(RCC_CFGR, CFGR_SWS, 1u << 2, 1000000u);
  REG32(RCC_CR) &= ~RCC_CR_PLLON;
  REG32(RCC_CFGR) &= ~CFGR_HPRE;
  REG32(PWR_CR5) |= PWR_CR5_R1MODE;
  g4_hclk = 16000000u;
}

static uint32_t g4_clock_170(void)
{
  const uint32_t tmo = 2000000u; /* cykle HCLK (8–16 MHz w trakcie): 125–250 ms */
  if ((REG32(RCC_CFGR) & CFGR_SWS) != (1u << 2) || !(REG32(RCC_CR) & RCC_CR_HSIRDY)) return G4_CLK_HSI;
  REG32(RCC_APB1ENR1) |= 1u << 28; /* PWREN */
  (void)REG32(RCC_APB1ENR1);
  if (((REG32(PWR_CR1) >> 9) & 3u) != 1u) return G4_CLK_VOS; /* zakres 2: inna sekwencja — tu nie obsługiwana */
  g4_flush();
  /* 1. AHB /2 (HPRE = 1000) */
  REG32(RCC_CFGR) = (REG32(RCC_CFGR) & ~CFGR_HPRE) | (8u << 4);
  if (!g4_wait_bits(RCC_CFGR, CFGR_HPRE, 8u << 4, tmo)) return G4_CLK_HPRE;
  g4_hclk = 8000000u;
  /* 2. zakres 1 boost */
  REG32(PWR_CR5) &= ~PWR_CR5_R1MODE;
  (void)REG32(PWR_CR5);
  /* 3. LATENCY = 4 (bity ART bez zmian) */
  REG32(FLASH_ACR) = (REG32(FLASH_ACR) & ~ACR_LATENCY) | 4u;
  if ((REG32(FLASH_ACR) & ACR_LATENCY) != 4u) {
    g4_clock_back();
    return G4_CLK_LAT;
  }
  /* 4. PLL (wyłączony po resecie; na wszelki wypadek wyłącz i poczekaj na PLLRDY = 0) */
  REG32(RCC_CR) &= ~RCC_CR_PLLON;
  if (!g4_wait_bits(RCC_CR, RCC_CR_PLLRDY, 0, tmo)) {
    g4_clock_back();
    return G4_CLK_PLL;
  }
  REG32(RCC_PLLCFGR) = (2u << 0)      /* PLLSRC = HSI16 */
                       | (3u << 4)    /* PLLM = 4 */
                       | (85u << 8)   /* PLLN = 85 */
                       | (0u << 25)   /* PLLR = 2 */
                       | (1u << 24);  /* PLLREN: wyjście R (SYSCLK) */
  REG32(RCC_CR) |= RCC_CR_PLLON;
  if (!g4_wait_bits(RCC_CR, RCC_CR_PLLRDY, RCC_CR_PLLRDY, tmo)) {
    g4_clock_back();
    return G4_CLK_PLL;
  }
  REG32(RCC_CFGR) = (REG32(RCC_CFGR) & ~CFGR_SW) | 3u; /* SW = PLL */
  if (!g4_wait_bits(RCC_CFGR, CFGR_SWS, 3u << 2, tmo)) {
    g4_clock_back();
    return G4_CLK_SWS;
  }
  g4_hclk = 85000000u;
  /* 5. ≥ 1 µs przy HCLK 85 MHz (1000 cykli = 11,8 µs), potem AHB /1; APB1/APB2 zostają /1 (reset) */
  g4_wait_cycles(1000u);
  REG32(RCC_CFGR) &= ~(CFGR_HPRE | CFGR_PPRE);
  if (!g4_wait_bits(RCC_CFGR, CFGR_HPRE, 0, tmo)) {
    g4_clock_back();
    return G4_CLK_HPRE;
  }
  g4_hclk = 170000000u;
  g4_fast = 1;
  HDR->features |= CB_F_CLK;
  g4_uart_baud();
  return G4_CLK_OK;
}

/* ------------------------------------------------------------------ faza G: sekwencje w asemblerze */
/* Konwencja: r1 = &DWT->CYCCNT, r12 = g4_slots — wejście do wyjątku nie zmienia r0–r3 ani r12 (zapisuje je tylko na
 * stos), więc procedury obsługi czytają licznik przez r1 i zapisują czasy przez r12 bez żadnego przygotowania:
 * pierwsza instrukcja procedury to odczyt CYCCNT. Indeksy g4_slots (słowa): */
#define S_T0 0   /* wątek: tuż przed CPSIE i (albo przed włączeniem SysTick) */
#define S_T1 1   /* procedura A (albo SysTick): pierwsza instrukcja */
#define S_T2 2   /* procedura A: przed BX LR (albo zwykła funkcja g4_ret_base) */
#define S_T3 3   /* wątek: pierwsza instrukcja po powrocie */
#define S_TF0 4  /* procedura A: przed pierwszą instrukcją FPU */
#define S_TF1 5  /* procedura A: po niej (z leniwym odkładaniem, jeśli wątek miał FPCA = 1) */
#define S_TP0 6  /* procedura A: przed CPSIE i (B oczekuje, wyższy priorytet) */
#define S_TP3 7  /* procedura A: po powrocie z B */
#define S_MODE 8
#define S_TB1 9  /* procedura B: pierwsza instrukcja */
#define S_TB2 10 /* procedura B: przed BX LR */
#define S_FLAG 11
/* tryb (r0 sekwencji, S_MODE dla procedur) */
#define M_PENDA 1u    /* wątek ustawia oczekiwanie przerwania A (NVIC_STIR) przy PRIMASK = 1 */
#define M_PENDB 2u    /* … i przerwania B */
#define M_FPCA 4u     /* wątek wykonuje instrukcję FPU (FPCA = 1 przy ASPEN = 1) */
#define M_FPAFTER 8u  /* wątek zeruje CONTROL.FPCA, potem instrukcja FPU (przy ASPEN = 0 FPCA zostaje 0) */
#define M_RETBASE 16u /* bez przerwań: zwykłe wywołanie i powrót (narzut pomiaru wyjścia) */
#define H_FPUSE 32u   /* procedura A używa FPU */
#define H_PREEMPT 64u /* procedura A ustawia oczekiwanie B (wyższy priorytet) i włącza przerwania */

/* zwykła funkcja: to samo co koniec procedury A (odczyt t2, BX LR), bez wyjątku */
__attribute__((naked, noinline, used)) void g4_ret_base(void)
{
  __asm volatile(".syntax unified\n\t"
                 "ldr.w r0, [r1]\n\t"
                 "str r0, [r12, #8]\n\t"
                 "bx lr\n");
}

/* Sekwencja wątku: r0 = tryb, r1 = g4_slots. Przy PRIMASK = 1 ustawia oczekujące przerwania (NVIC_STIR, potem DSB i
 * ISB: [PM] 3.11.4, 3.11.5 — zapis do NVIC zakończony przed kolejnymi instrukcjami), odczytuje t0 i włącza przerwania (CPSIE i);
 * przerwanie wchodzi zaraz po CPSIE, a pierwsza instrukcja wątku po powrocie odczytuje t3. Bez przerwania (tryb 0)
 * t3 − t0 to narzut samego pomiaru (pozycja cpsie_base). */
__attribute__((naked, noinline, used)) void g4_irq_seq(__attribute__((unused)) uint32_t mode, __attribute__((unused)) volatile uint32_t *slots)
{
  __asm volatile(".syntax unified\n\t"
                 "push {r4, lr}\n\t"
                 "mov r12, r1\n\t"
                 "str r0, [r12, #32]\n\t" /* S_MODE */
                 "movw r1, #0x1004\n\t"
                 "movt r1, #0xE000\n\t"   /* r1 = DWT_CYCCNT */
                 "tst r0, #4\n\t"         /* M_FPCA */
                 "beq 1f\n\t"
                 "vmov.f32 s0, #1.0\n\t"
                 "b 2f\n"
                 "1:\n\t"
                 "mrs r2, control\n\t"
                 "bic r2, r2, #4\n\t"     /* CONTROL.FPCA = 0 */
                 "msr control, r2\n\t"
                 "isb\n\t"
                 "tst r0, #8\n\t"         /* M_FPAFTER */
                 "beq 2f\n\t"
                 "vmov.f32 s0, #1.0\n"
                 "2:\n\t"
                 "cpsid i\n\t"
                 "movw r2, #0xEF00\n\t"
                 "movt r2, #0xE000\n\t"   /* r2 = NVIC_STIR */
                 "tst r0, #1\n\t"
                 "beq 3f\n\t"
                 "movs r3, #54\n\t"
                 "str r3, [r2]\n"
                 "3:\n\t"
                 "tst r0, #2\n\t"
                 "beq 4f\n\t"
                 "movs r3, #55\n\t"
                 "str r3, [r2]\n"
                 "4:\n\t"
                 "dsb\n\t"
                 "isb\n\t"
                 "tst r0, #16\n\t"        /* M_RETBASE */
                 "bne 5f\n\t"
                 "ldr.w r0, [r1]\n\t"     /* t0 */
                 "str r0, [r12, #0]\n\t"
                 "cpsie i\n\t"
                 "ldr.w r0, [r1]\n\t"     /* t3 */
                 "str r0, [r12, #12]\n\t"
                 "cpsid i\n\t"
                 "pop {r4, pc}\n"
                 "5:\n\t"
                 "bl g4_ret_base\n\t"
                 "ldr.w r0, [r1]\n\t"     /* t3 */
                 "str r0, [r12, #12]\n\t"
                 "pop {r4, pc}\n");
}

/* procedura przerwania A (IRQ 54) */
__attribute__((naked, noinline, used)) void g4_irq_a(void)
{
  __asm volatile(".syntax unified\n\t"
                 "ldr.w r0, [r1]\n\t"     /* t1 */
                 "str r0, [r12, #4]\n\t"
                 "ldr r0, [r12, #32]\n\t" /* tryb */
                 "tst r0, #32\n\t"        /* H_FPUSE */
                 "beq 1f\n\t"
                 "ldr.w r2, [r1]\n\t"     /* tf0 */
                 "vadd.f32 s0, s0, s0\n\t"
                 "ldr.w r3, [r1]\n\t"     /* tf1 */
                 "str r2, [r12, #16]\n\t"
                 "str r3, [r12, #20]\n"
                 "1:\n\t"
                 "tst r0, #64\n\t"        /* H_PREEMPT */
                 "beq 2f\n\t"
                 "cpsid i\n\t"
                 "movw r2, #0xEF00\n\t"
                 "movt r2, #0xE000\n\t"
                 "movs r3, #55\n\t"
                 "str r3, [r2]\n\t"
                 "dsb\n\t"
                 "isb\n\t"
                 "ldr.w r0, [r1]\n\t"     /* tp0 */
                 "str r0, [r12, #24]\n\t"
                 "cpsie i\n\t"            /* B (wyższy priorytet) wywłaszcza tutaj */
                 "ldr.w r0, [r1]\n\t"     /* tp3 */
                 "str r0, [r12, #28]\n"
                 "2:\n\t"
                 "ldr.w r0, [r1]\n\t"     /* t2 */
                 "str r0, [r12, #8]\n\t"
                 "bx lr\n");
}

/* procedura przerwania B (IRQ 55) */
__attribute__((naked, noinline, used)) void g4_irq_b(void)
{
  __asm volatile(".syntax unified\n\t"
                 "ldr.w r0, [r1]\n\t"     /* tB1 */
                 "str r0, [r12, #36]\n\t"
                 "ldr.w r0, [r1]\n\t"     /* tB2 */
                 "str r0, [r12, #40]\n\t"
                 "bx lr\n");
}

/* SysTick: r0 = LOAD, r1 = g4_slots. t0 tuż przed zapisem SYST_CSR = ENABLE | TICKINT | CLKSOURCE (zegar
 * procesora); przerwanie przychodzi po LOAD + 1 taktach ([PM] 4.5.1, 4.5.2), procedura zapisuje t1, zatrzymuje SysTick
 * i ustawia flagę. Wątek czeka w pętli z limitem 2^20 obiegów. */
__attribute__((naked, noinline, used)) void g4_systick_seq(__attribute__((unused)) uint32_t load, __attribute__((unused)) volatile uint32_t *slots)
{
  __asm volatile(".syntax unified\n\t"
                 "push {r4, lr}\n\t"
                 "mov r12, r1\n\t"
                 "movw r2, #0xE010\n\t"
                 "movt r2, #0xE000\n\t"   /* r2 = SYST_CSR */
                 "movs r3, #0\n\t"
                 "str r3, [r2]\n\t"       /* stop */
                 "str r0, [r2, #4]\n\t"   /* SYST_RVR = LOAD */
                 "str r3, [r2, #8]\n\t"   /* SYST_CVR = 0 */
                 "str r3, [r12, #44]\n\t" /* flaga */
                 "movw r1, #0x1004\n\t"
                 "movt r1, #0xE000\n\t"
                 "movs r0, #7\n\t"
                 "movs r4, #0\n\t"
                 "movt r4, #0x10\n\t"     /* limit obiegów */
                 "dsb\n\t"
                 "isb\n\t"
                 "cpsie i\n\t"
                 "ldr.w r3, [r1]\n\t"     /* t0 */
                 "str r0, [r2]\n\t"       /* start */
                 "str r3, [r12, #0]\n"
                 "1:\n\t"
                 "ldr r0, [r12, #44]\n\t"
                 "cbnz r0, 2f\n\t"
                 "subs r4, r4, #1\n\t"
                 "bne 1b\n"
                 "2:\n\t"
                 "cpsid i\n\t"
                 "movs r0, #0\n\t"
                 "str r0, [r2]\n\t"
                 "pop {r4, pc}\n");
}

__attribute__((naked, noinline, used)) void g4_systick(void)
{
  __asm volatile(".syntax unified\n\t"
                 "ldr.w r0, [r1]\n\t"     /* t1 */
                 "str r0, [r12, #4]\n\t"
                 "movs r0, #0\n\t"
                 "str r0, [r2]\n\t"       /* r2 = SYST_CSR (z wątku): stop */
                 "movs r0, #1\n\t"
                 "str r0, [r12, #44]\n\t"
                 "bx lr\n");
}

static uint32_t g4_d(uint32_t a, uint32_t b)
{
  const uint32_t x = g4_slots[a], y = g4_slots[b];
  return (x && y) ? y - x : G4_NONE;
}

static void g4_prio(uint32_t a, uint32_t b)
{
  REG8(NVIC_IPR + G4_IRQ_A) = (uint8_t)a;
  REG8(NVIC_IPR + G4_IRQ_B) = (uint8_t)b;
  cb_sync();
}

static void g4_scenario(uint32_t mode, uint32_t fpccr)
{
  for (int i = 0; i < 16; i++) g4_slots[i] = 0;
  REG32(FPCCR) = fpccr;
  cb_sync();
  g4_irq_seq(mode, g4_slots);
  REG32(FPCCR) = FPCCR_ASPEN | FPCCR_LSPEN;
  REG32(NVIC_ICPR1) = (1u << (G4_IRQ_A - 32u)) | (1u << (G4_IRQ_B - 32u));
  cb_sync();
}

/* Jedno powtórzenie wszystkich scenariuszy fazy G: v[pozycja] = surowa różnica CYCCNT (g4_irq_names). Priorytety:
 * A 0x80, B 0x80 (równe: przy dwóch oczekujących najpierw niższy numer, A, potem tail-chaining do B), w scenariuszu
 * wywłaszczania B 0x40 (wyższy). FPCCR: ASPEN | LSPEN (stan po resecie), LSPEN = 0 (od razu pełna ramka FPU),
 * 0 (ASPEN = 0: instrukcja FPU nie ustawia FPCA). */
static void g4_irq_round(volatile uint32_t *v)
{
  const uint32_t lazy = FPCCR_ASPEN | FPCCR_LSPEN;
  g4_prio(0x80, 0x80);
  g4_scenario(0, lazy);
  v[0] = g4_d(S_T0, S_T3);
  g4_scenario(M_RETBASE, lazy);
  v[1] = g4_d(S_T2, S_T3);
  g4_scenario(M_PENDA, lazy);
  v[2] = g4_d(S_T0, S_T1);
  v[3] = g4_d(S_T2, S_T3);
  g4_scenario(M_PENDA | M_PENDB, lazy);
  v[4] = g4_d(S_T2, S_TB1);
  v[5] = g4_d(S_TB2, S_T3);
  g4_prio(0x80, 0x40);
  g4_scenario(M_PENDA | H_PREEMPT, lazy);
  v[6] = g4_d(S_TP0, S_TB1);
  v[7] = g4_d(S_TB2, S_TP3);
  g4_prio(0x80, 0x80);
  g4_scenario(M_PENDA | M_FPCA, lazy);
  v[8] = g4_d(S_T0, S_T1);
  v[9] = g4_d(S_T2, S_T3);
  g4_scenario(M_PENDA | M_FPCA | H_FPUSE, lazy);
  v[10] = g4_d(S_TF0, S_TF1);
  v[12] = g4_d(S_T2, S_T3);
  g4_scenario(M_PENDA | H_FPUSE, lazy);
  v[11] = g4_d(S_TF0, S_TF1);
  g4_scenario(M_PENDA | M_FPCA, FPCCR_ASPEN);
  v[13] = g4_d(S_T0, S_T1);
  v[14] = g4_d(S_T2, S_T3);
  g4_scenario(M_PENDA | M_FPAFTER, 0);
  v[15] = g4_d(S_T0, S_T1);
  for (int i = 0; i < 16; i++) g4_slots[i] = 0;
  g4_systick_seq(G4_ST_LOAD, g4_slots);
  v[16] = g4_d(S_T0, S_T1);
}

static void g4_phase_irq(volatile g4_phase_t *ph, volatile uint32_t *vals)
{
  REG32(SYST_CSR) = 0;
  REG32(NVIC_ICER1) = (1u << (G4_IRQ_A - 32u)) | (1u << (G4_IRQ_B - 32u));
  REG32(NVIC_ICPR1) = (1u << (G4_IRQ_A - 32u)) | (1u << (G4_IRQ_B - 32u));
  REG32(NVIC_ISER1) = (1u << (G4_IRQ_A - 32u)) | (1u << (G4_IRQ_B - 32u));
  cb_sync();
  uint32_t scratch[G4_NIRQ];
  g4_irq_round(scratch); /* rozgrzewka */
  for (uint32_t r = 0; r < CB_NREPS; r++) {
    HDR->progress = (PH_G << 16) | (r + 1u);
    g4_irq_round(vals + r * G4_NIRQ);
    g4_tick();
  }
  REG32(NVIC_ICER1) = (1u << (G4_IRQ_A - 32u)) | (1u << (G4_IRQ_B - 32u));
  REG32(NVIC_ICPR1) = (1u << (G4_IRQ_A - 32u)) | (1u << (G4_IRQ_B - 32u));
  REG32(SYST_CSR) = 0;
  REG32(FPCCR) = FPCCR_ASPEN | FPCCR_LSPEN;
  __asm volatile("cpsid i\n\tvmsr fpscr, %0" ::"r"(0u) : "memory");
  cb_sync();
  ph->code = (uint32_t)(uintptr_t)&g4_irq_a;
  ph->aux = G4_ST_LOAD;
  G4EXT->systick_load = G4_ST_LOAD;
}

/* ------------------------------------------------------------------ fazy z przypadkami i kernelami */
static void g4_phase_calib(uint32_t p, volatile g4_phase_t *ph, volatile uint32_t *vals)
{
  int (*run)(void) = calib_run;
  volatile uint32_t *cyc = calib_cycles;
  uint32_t code = (uint32_t)(uintptr_t)&calib_leaf;
  if (g4_plan[p].code == G4_CODE_CCM) {
    run = calib_run_ccm;
    cyc = calib_cycles_ccm;
    code = (uint32_t)(uintptr_t)&calib_leaf_ccm;
  } else if (g4_plan[p].code == G4_CODE_SRAM) {
    run = calib_run_sram;
    cyc = calib_cycles_sram;
    code = (uint32_t)(uintptr_t)&calib_leaf_sram;
  }
  ph->code = code;
  const uint32_t npass = g4_plan[p].passes > 1u ? g4_npass_a : 1u;
  ph->npasses = npass;
  const uint32_t actlr0 = REG32(0xE000E008u);
  for (uint32_t ps = 0; ps < npass; ps++) {
    REG32(0xE000E008u) = (actlr0 & ~(ACTLR_DISOOFP | ACTLR_DISFOLD)) | (g4_plan[p].passes > 1u ? cb_pass_req[ps] : 0u);
    cb_sync();
    ph->actlr[ps] = REG32(0xE000E008u);
    if (p == PH_A) {
      HDR->pass_actlr[ps] = ph->actlr[ps];
      HDR->progress = (p << 16) | (ps << 8);
    }
    (void)run(); /* rozgrzewka: akcelerator flash, bufory pobierania */
    for (uint32_t r = 0; r < CB_NREPS; r++) {
      HDR->progress = (p << 16) | (ps << 8) | (r + 1u);
      (void)run();
      for (uint32_t i = 0; i < CAL_NCASES; i++) vals[(ps * CB_NREPS + r) * CAL_NCASES + i] = cyc[i];
      g4_tick();
    }
  }
  REG32(0xE000E008u) = actlr0;
  cb_sync();
}

static void g4_phase_kern(uint32_t p, volatile g4_phase_t *ph, volatile uint32_t *vals)
{
  ph->code = (uint32_t)(uintptr_t)g4_kern_run[0];
  for (uint32_t k = 0; k < G4_NKERN; k++) {
    HDR->progress = (p << 16) | (k << 8);
    g4_kern_prepare(k);
    g4_kern_run[k](); /* rozgrzewka */
    for (uint32_t r = 0; r < CB_NREPS; r++) {
      g4_kern_prepare(k);
      g4_kern_fn fn = g4_kern_run[k];
      __asm volatile("" : "+r"(fn)::"memory"); /* wskaźnik w rejestrze przed pierwszym odczytem licznika */
      const uint32_t t0 = g4_now();
      fn();
      const uint32_t t1 = g4_now();
      vals[k * (CB_NREPS + 1u) + r] = t1 - t0;
    }
    vals[k * (CB_NREPS + 1u) + CB_NREPS] = g4_kern_checksum(k);
    g4_tick();
  }
}

/* ------------------------------------------------------------------ wypisywanie */
static const char *const g4_status_txt[] = {"nie wykonana", "OK", "pominieta (maska)", "pominieta: brak 170 MHz",
                                            "pominieta: FLASH_ACR"};
static const char *const g4_clk_txt[] = {"",
                                         "OK",
                                         "HSI16 nie gotowy",
                                         "regulator nie w zakresie 1",
                                         "LATENCY 4 nie przyjete",
                                         "PLL nie zsynchronizowany",
                                         "SYSCLK nie przelaczony na PLL",
                                         "preskaler AHB nie przyjety"};

static void g4_print_phase_line(uint32_t p)
{
  volatile g4_phase_t *ph = &G4PH[p];
  g4_puts("Faza ");
  g4_id(ph->id);
  g4_puts(": ");
  g4_puts(g4_status_txt[ph->status < 5u ? ph->status : 0u]);
  if (ph->status == G4_S_OK) {
    g4_puts(", ");
    g4_dec(ph->hclk / 1000000u, 0);
    g4_puts(" MHz, FLASH_ACR 0x");
    g4_hex(ph->acr, 8);
    g4_puts(", kod 0x");
    g4_hex(ph->code, 8);
    g4_puts(", ");
    g4_dec(ph->cycles / (ph->hclk / 1000u ? ph->hclk / 1000u : 1u), 0);
    g4_puts(" ms");
  }
  g4_nl();
}

static void g4_print_calib(uint32_t p)
{
  volatile g4_phase_t *ph = &G4PH[p];
  if (ph->status != G4_S_OK) return;
  const volatile uint32_t *v = calib_result + ph->offset;
  if (p == PH_A) {
    g4_puts("  przypadek          zwykly DISOOFP DISFOLD   (mediana cykli na 16 kopii)");
    g4_nl();
    for (uint32_t i = 0; i < CAL_NCASES; i++) {
      g4_puts("  ");
      g4_pad(g4_name(calib_name_blob, i), 18);
      for (uint32_t ps = 0; ps < ph->npasses; ps++) g4_dec(g4_median(v + ps * CB_NREPS * CAL_NCASES + i, CB_NREPS, CAL_NCASES), 8);
      g4_nl();
    }
    return;
  }
  volatile g4_phase_t *pa = &G4PH[PH_A];
  if (pa->status != G4_S_OK) return;
  const volatile uint32_t *a = calib_result + pa->offset;
  uint32_t same = 0, shown = 0;
  for (uint32_t i = 0; i < CAL_NCASES; i++) {
    const uint32_t x = g4_median(a + i, CB_NREPS, CAL_NCASES), y = g4_median(v + i, CB_NREPS, CAL_NCASES);
    if (x == y) {
      same++;
      continue;
    }
    if (shown++ < 40u) {
      g4_puts("  ");
      g4_pad(g4_name(calib_name_blob, i), 18);
      g4_dec(x, 8);
      g4_puts(" ->");
      g4_dec(y, 7);
      g4_nl();
    }
  }
  if (shown > 40u) {
    g4_puts("  ... i ");
    g4_dec(shown - 40u, 0);
    g4_puts(" innych");
    g4_nl();
  }
  g4_puts("  rowne fazie A: ");
  g4_dec(same, 0);
  g4_puts(" z ");
  g4_dec(CAL_NCASES, 0);
  g4_nl();
}

static void g4_print_irq(void)
{
  volatile g4_phase_t *ph = &G4PH[PH_G];
  if (ph->status != G4_S_OK) return;
  const volatile uint32_t *v = calib_result + ph->offset;
  uint32_t med[G4_NIRQ];
  for (uint32_t i = 0; i < G4_NIRQ; i++) med[i] = g4_median(v + i, CB_NREPS, G4_NIRQ);
  g4_puts("  pozycja            surowo   netto  (mediana cykli; netto = surowo - narzut pomiaru)");
  g4_nl();
  for (uint32_t i = 0; i < G4_NIRQ; i++) {
    g4_puts("  ");
    g4_pad(g4_name(g4_irq_names, i), 18);
    g4_dec(med[i], 6);
    const uint32_t b = g4_irq_base[i];
    if (med[i] != G4_NONE && b != 0xFFu) {
      const uint32_t base = b == 0xFEu ? G4_ST_LOAD + 1u : med[b];
      g4_sdec((int32_t)(med[i] - base), 8);
    }
    g4_nl();
  }
}

static void g4_print_kern(void)
{
  volatile g4_phase_t *p16 = &G4PH[PH_H16], *p170 = &G4PH[PH_H170];
  if (p16->status != G4_S_OK && p170->status != G4_S_OK) return;
  g4_puts("  kernel                 16 MHz  170 MHz  suma 16 MHz  suma 170 MHz");
  g4_nl();
  const volatile uint32_t *a = calib_result + p16->offset, *b = calib_result + p170->offset;
  for (uint32_t k = 0; k < G4_NKERN; k++) {
    const uint32_t w = k * (CB_NREPS + 1u);
    g4_puts("  ");
    g4_pad(g4_name(g4_kern_names, k), 20);
    if (p16->status == G4_S_OK)
      g4_dec(g4_median(a + w, CB_NREPS, 1), 8);
    else
      g4_puts("       -");
    if (p170->status == G4_S_OK)
      g4_dec(g4_median(b + w, CB_NREPS, 1), 9);
    else
      g4_puts("        -");
    g4_puts("   ");
    if (p16->status == G4_S_OK) {
      g4_puts("0x");
      g4_hex(a[w + CB_NREPS], 8);
    } else
      g4_puts("         -");
    g4_puts("   ");
    if (p170->status == G4_S_OK) {
      g4_puts("0x");
      g4_hex(b[w + CB_NREPS], 8);
      if (p16->status == G4_S_OK) g4_puts(a[w + CB_NREPS] == b[w + CB_NREPS] ? " =" : " ROZNE");
    }
    g4_nl();
  }
}

/* Zrzut maszynowy (board.py: parse_uart_log). Regiony pamięci: blok, nazwy przypadków, kerneli i pozycji fazy G.
 *   CLCB2 BEGIN 1 <liczba regionów>
 *   CLCB2 R <adres> <słowa>
 *   CLCB2 D <adres> <słowo> … (do 8) <CRC32 adresu i słów linii>
 *   CLCB2 E <adres> <CRC32 całego regionu>
 *   CLCB2 END
 * Słowa i CRC szesnastkowo (8 cyfr), CRC32 jak zlib.crc32 po bajtach little endian. */
static void g4_dump_region(const volatile uint32_t *w, uint32_t n)
{
  const uint32_t base = (uint32_t)(uintptr_t)w;
  g4_puts("CLCB2 R ");
  g4_hex(base, 8);
  g4_putc(' ');
  g4_hex(n, 8);
  g4_nl();
  for (uint32_t i = 0; i < n; i += 8u) {
    const uint32_t m = n - i < 8u ? n - i : 8u, addr = base + 4u * i;
    g4_puts("CLCB2 D ");
    g4_hex(addr, 8);
    for (uint32_t j = 0; j < m; j++) {
      g4_putc(' ');
      g4_hex(w[i + j], 8);
    }
    g4_putc(' ');
    g4_hex(g4_crc(g4_crc(0, &addr, 1), w + i, m), 8);
    g4_nl();
  }
  g4_puts("CLCB2 E ");
  g4_hex(base, 8);
  g4_putc(' ');
  g4_hex(g4_crc(0, w, n), 8);
  g4_nl();
}

static void g4_dump(void)
{
  g4_puts("CLCB2 BEGIN 1 4");
  g4_nl();
  g4_dump_region(calib_result, G4EXT->block_words);
  g4_dump_region((const volatile uint32_t *)(uintptr_t)calib_name_blob, (sizeof calib_name_blob + 3u) / 4u);
  g4_dump_region((const volatile uint32_t *)(uintptr_t)g4_kern_names, (g4_kern_names_size + 3u) / 4u);
  g4_dump_region((const volatile uint32_t *)(uintptr_t)g4_irq_names, (sizeof g4_irq_names + 3u) / 4u);
  g4_puts("CLCB2 END");
  g4_nl();
}

static void g4_print_head(void)
{
  g4_nl();
  g4_puts("== CortexLab: kalibracja NUCLEO-G474RE (blok wersji 2) ==");
  g4_nl();
  g4_puts("IDCODE 0x");
  g4_hex(G4EXT->idcode, 8);
  g4_puts(", CPUID 0x");
  g4_hex(HDR->cpuid, 8);
  g4_puts(", FLASH_OPTR 0x");
  g4_hex(G4EXT->flash_optr, 8);
  g4_puts(", skrot ELF 0x");
  g4_hex(G4EXT->flash_hash, 8);
  g4_nl();
}

static void g4_print_all(void)
{
  g4_print_head();
  g4_puts("Stan: ");
  g4_puts(HDR->state == CB_DONE ? "gotowe" : HDR->state == CB_ERROR ? "BLAD" : "w toku");
  g4_puts(", skrzynka od hosta: ");
  g4_puts(HDR->mbox_status == MB_OK ? "przyjeta" : HDR->mbox_status == MB_BAD ? "odrzucona" : "brak");
  g4_puts(", 170 MHz: ");
  g4_puts(G4EXT->clk_status ? g4_clk_txt[G4EXT->clk_status < 8u ? G4EXT->clk_status : 0u] : "nie probowano");
  g4_nl();
  for (uint32_t p = 0; p < G4_NPHASES; p++) {
    g4_print_phase_line(p);
    if (g4_plan[p].kind == G4_K_CALIB) g4_print_calib(p);
    if (p == PH_G) g4_print_irq();
  }
  g4_puts("Kernele (faza H16 i H170, mediana cykli wywolania, suma kontrolna wyniku):");
  g4_nl();
  g4_print_kern();
  g4_puts("Zrzut dla tests/calib/board.py --uart-log (zapisz caly log terminala):");
  g4_nl();
  g4_dump();
}

/* ------------------------------------------------------------------ błąd */
/* wywoływane z cb_error (board.c): po HardFault i innych wyjątkach, przy braku FPU albo licznika */
static void g4_error_hook(uint32_t code)
{
  __asm volatile("cpsid i" ::: "memory");
  if (!g4_is_g474) return; /* inny układ: bez dotykania peryferiów (board.c czeka w pętli) */
  REG32(0xE000EDFCu) |= 1u << 24; /* licznik cykli do opóźnień (gdyby błąd był przed jego włączeniem) */
  REG32(0xE0001000u) |= 1u;
  g4_quiet = 0;
  g4_io_init();
  g4_nl();
  g4_puts("BLAD: kod ");
  g4_dec(code, 0);
  g4_puts(code == CB_ERR_FAULT ? " (wyjatek procesora)" : code == CB_ERR_NOFPU ? " (brak FPU)" : " (licznik cykli)");
  g4_nl();
  if (code == CB_ERR_FAULT) {
    static const char *const fn[8] = {"IPSR", "CFSR", "HFSR", "MMFAR", "BFAR", "PC", "LR", "xPSR"};
    for (int i = 0; i < 8; i++) {
      g4_puts("  ");
      g4_pad(fn[i], 6);
      g4_puts("0x");
      g4_hex(HDR->fault[i], 8);
      g4_nl();
    }
    g4_puts("  faza (progress) 0x");
    g4_hex(HDR->progress, 8);
    g4_nl();
  }
  if (HDR->magic == CB_MAGIC && G4EXT->board == G4_BOARD) g4_dump();
  g4_flush();
  for (;;) { /* szybkie miganie: 10 Hz */
    g4_led(!g4_led_on);
    for (volatile uint32_t i = 0; i < g4_hclk / 80u; i++) {
    }
  }
}

/* ------------------------------------------------------------------ program */
static uint32_t g4_hash(void)
{
  uint32_t h = 2166136261u; /* FNV-1a 32 po słowach obszaru .text (board.py: flash_hash) */
  for (const volatile uint32_t *w = &__hash_start; w < &__hash_end; w++) {
    h ^= *w;
    h *= 16777619u;
  }
  return h;
}

static void g4_header_init(void)
{
  volatile uint32_t *w = calib_result;
  for (unsigned i = 0; i < CB_RESULT_WORDS; i++) w[i] = 0;
  HDR->version = G4_VERSION;
  HDR->header_size = sizeof(cb_header_t);
  const char *name = CB_CORE_NAME;
  for (int i = 0; i < 7 && name[i]; i++) HDR->core[i] = name[i];
  HDR->ncases = CAL_NCASES;
  HDR->nreps = CB_NREPS;
  HDR->npasses = CB_NPASS;
  HDR->copies = CALIB_N2 - CALIB_N1;
  HDR->names_addr = (uint32_t)(uintptr_t)calib_name_blob;
  HDR->names_size = sizeof calib_name_blob;
  HDR->cpuid = REG32(0xE000ED00u);
  for (int i = 0; i < CB_NPASS; i++) HDR->pass_req[i] = cb_pass_req[i];
  HDR->acr_addr = FLASH_ACR;
  HDR->acr_reset = REG32(FLASH_ACR);
  HDR->clk_addr = RCC_CFGR;
  HDR->clk_reset = REG32(RCC_CFGR);
  HDR->actlr_reset = REG32(0xE000E008u);
  HDR->features |= CB_F_ACTLR;
  volatile g4_ext_t *e = G4EXT;
  e->board = G4_BOARD;
  e->ext_size = sizeof(g4_ext_t);
  e->nphases = G4_NPHASES;
  e->phase_size = sizeof(g4_phase_t);
  e->block_words = CB_RESULT_WORDS;
  e->idcode = REG32(DBGMCU_IDCODE);
  e->flash_optr = REG32(FLASH_OPTR);
  e->hash_addr = (uint32_t)(uintptr_t)&__hash_start;
  e->hash_size = (uint32_t)((uintptr_t)&__hash_end - (uintptr_t)&__hash_start);
  e->fpccr_reset = REG32(FPCCR);
  e->kern_names_addr = (uint32_t)(uintptr_t)g4_kern_names;
  e->kern_names_size = g4_kern_names_size;
  e->irq_names_addr = (uint32_t)(uintptr_t)g4_irq_names;
  e->irq_names_size = sizeof g4_irq_names;
  e->nkern = G4_NKERN;
  e->nirq = G4_NIRQ;
  e->ccm_code = (uint32_t)(uintptr_t)&calib_leaf_ccm;
  e->sram_code = (uint32_t)(uintptr_t)&calib_leaf_sram;
  uint32_t off = CB_HDR_WORDS + G4_EXT_WORDS + G4_NPHASES * G4_PH_WORDS;
  for (uint32_t p = 0; p < G4_NPHASES; p++) {
    volatile g4_phase_t *ph = &G4PH[p];
    const g4_plan_t *pl = &g4_plan[p];
    ph->id = (uint32_t)(uint8_t)pl->id[0] | (uint32_t)(uint8_t)pl->id[1] << 8 | (uint32_t)(uint8_t)pl->id[2] << 16 |
             (uint32_t)(uint8_t)pl->id[3] << 24;
    ph->kind = pl->kind;
    ph->nreps = CB_NREPS;
    ph->npasses = pl->kind == G4_K_CALIB ? pl->passes : 1u;
    ph->nitems = pl->kind == G4_K_CALIB ? CAL_NCASES : pl->kind == G4_K_IRQ ? G4_NIRQ : G4_NKERN;
    ph->words = pl->kind == G4_K_CALIB ? pl->passes * CB_NREPS * CAL_NCASES
                : pl->kind == G4_K_IRQ ? CB_NREPS * G4_NIRQ
                                        : G4_NKERN * (CB_NREPS + 1u);
    ph->offset = off;
    off += ph->words;
  }
}

__attribute__((noreturn)) static void g4_finish(void);

__attribute__((noreturn)) static void g4_main(void)
{
  g4_header_init();
  if (((REG32(SCB_CPACR) >> 20) & 0xFu) != 0xFu) cb_error(CB_ERR_NOFPU);
  HDR->features |= CB_F_FP | CB_F_DSP | CB_F_CYCCNT;
  HDR->timer_check = cb_timer_check(); /* włącza też DWT->CYCCNT */
  g4_led_t = g4_now();
  uint32_t mask = G4_ALL;
  if (cb_mbox_check()) {
    const uint32_t f = calib_mbox.flags;
    G4EXT->mb_flags = f;
    if (f & MB_F_ONEPASS) g4_npass_a = 1;
    if (f & MB_F_PHASES) mask = calib_mbox.reserved[0] & G4_ALL;
    if (f & MB_F_NOUART) g4_quiet = 1;
    calib_mbox.magic = 0; /* skrzynka jednorazowa: ręczny reset uruchamia pełny pomiar */
  }
  G4EXT->phase_mask = mask;
  HDR->npasses = g4_npass_a;
  G4EXT->flash_hash = g4_hash();
  HDR->state = CB_START;
  HDR->magic = CB_MAGIC; /* na końcu: host widzi blok dopiero, gdy nagłówek jest wypełniony */
  g4_io_init();
  if (!HDR->timer_check) cb_error(CB_ERR_TIMER);
  g4_print_head();
  HDR->state = CB_RUN;
  for (uint32_t p = 0; p < G4_NPHASES; p++) {
    volatile g4_phase_t *ph = &G4PH[p];
    const g4_plan_t *pl = &g4_plan[p];
    if (!(mask & (1u << p))) {
      ph->status = G4_S_SKIP;
      continue;
    }
    if (pl->fast && !g4_fast) {
      if (!G4EXT->clk_status) {
        g4_flush();
        G4EXT->clk_status = g4_clock_170();
        G4EXT->rcc_cr = REG32(RCC_CR);
        G4EXT->rcc_cfgr = REG32(RCC_CFGR);
        G4EXT->rcc_pllcfgr = REG32(RCC_PLLCFGR);
        G4EXT->pwr_cr5 = REG32(PWR_CR5);
        HDR->clk_run = REG32(RCC_CFGR);
        g4_puts("Zegar 170 MHz: ");
        g4_puts(g4_clk_txt[G4EXT->clk_status < 8u ? G4EXT->clk_status : 0u]);
        g4_nl();
      }
      if (!g4_fast) {
        ph->status = G4_S_NOCLK;
        g4_print_phase_line(p);
        continue;
      }
    }
    g4_flush();
    if (!g4_set_acr(pl->fast ? 4u : 0u, pl->art)) {
      ph->status = G4_S_ACR;
      ph->acr = REG32(FLASH_ACR);
      g4_print_phase_line(p);
      continue;
    }
    ph->acr = REG32(FLASH_ACR);
    ph->hclk = g4_hclk;
    if (p == PH_A) HDR->acr_run = ph->acr;
    volatile uint32_t *vals = calib_result + ph->offset;
    const uint32_t t0 = g4_now();
    if (pl->kind == G4_K_CALIB)
      g4_phase_calib(p, ph, vals);
    else if (pl->kind == G4_K_IRQ)
      g4_phase_irq(ph, vals);
    else
      g4_phase_kern(p, ph, vals);
    ph->cycles = g4_now() - t0;
    ph->status = G4_S_OK;
    g4_print_phase_line(p);
  }
  g4_finish();
}

__attribute__((noreturn)) static void g4_finish(void)
{
  HDR->state = CB_DONE;
  calib_board_done();
  g4_led(1);
  g4_print_all();
  g4_flush();
  g4_led(1);
  for (;;) { /* koniec: dioda świeci; B1 wypisuje wyniki jeszcze raz */
    if (!g4_io_ready || !(REG32(GPIOC + GPIO_IDR) & (1u << 13))) continue;
    g4_wait_cycles(g4_hclk / 50u); /* 20 ms: drgania styków */
    if (!(REG32(GPIOC + GPIO_IDR) & (1u << 13))) continue;
    g4_quiet = 0;
    g4_print_all();
    g4_flush();
    g4_led(1);
    const uint32_t t0 = g4_now();
    while ((REG32(GPIOC + GPIO_IDR) & (1u << 13)) && g4_now() - t0 < g4_hclk) {
    }
  }
}

extern uint32_t _estack, _sidata, _sdata, _edata, _sbss, _ebss;
extern void (*const g4_vectors[G4_NVECT])(void);
__attribute__((noreturn, used)) void Reset_Handler(void)
{
  __asm volatile("cpsid i" ::: "memory");
  REG32(SCB_CPACR) |= 0xFu << 20; /* CP10, CP11: pełny dostęp (układ bez FPU zostawia 0) */
  cb_sync();
  uint32_t *src = &_sidata, *dst = &_sdata;
  while (dst < &_edata) *dst++ = *src++;
  for (dst = &_sbss; dst < &_ebss;) *dst++ = 0;
  REG32(SCB_VTOR) = (uint32_t)(uintptr_t)g4_vectors; /* [PM] 4.4.4: tablica na początku flasha */
  cb_sync();
  if (((REG32(SCB_CPACR) >> 20) & 0xFu) == 0xFu) __asm volatile("vmsr fpscr, %0" ::"r"(0u)); /* FPSCR = 0 */
  if ((REG32(DBGMCU_IDCODE) & 0xFFFu) != G4_DEV_ID) calib_board_main(); /* inny układ: zwykły pomiar, blok v1 */
  g4_is_g474 = 1;
  for (src = &_siccm, dst = &_sccm; dst < &_eccm;) *(volatile uint32_t *)dst++ = *src++;
  for (src = &_sisram, dst = &_ssram; dst < &_esram;) *(volatile uint32_t *)dst++ = *src++;
  cb_sync(); /* DSB + ISB: kopie kodu widoczne dla pobierania instrukcji */
  g4_main();
}

/* Tablica wektorów: 16 wyjątków systemowych i 102 przerwania ([RM] 14.3, tabela 100). Na początku flasha
 * (0x0800 0000, wyrównanie ≥ 512 B dla VTOR). SysTick i przerwania 54/55: procedury fazy G; reszta: cb_fault_entry
 * (board.c) — zapis przyczyny i rejestrów w bloku, komunikat na UART, szybkie miganie diodą. */
__attribute__((section(".isr_vector"), used)) void (*const g4_vectors[G4_NVECT])(void) = {
    [0] = (void (*)(void))(&_estack),
    [1] = Reset_Handler,
    [2 ... 14] = cb_fault_entry,
    [15] = g4_systick,
    [16 ... 16 + G4_IRQ_A - 1] = cb_fault_entry,
    [16 + G4_IRQ_A] = g4_irq_a,
    [16 + G4_IRQ_B] = g4_irq_b,
    [16 + G4_IRQ_B + 1 ... G4_NVECT - 1] = cb_fault_entry,
};

/* ------------------------------------------------------------------ biblioteka C (bez libc)
 * Kernele i CMSIS-DSP są kompilowane jak w aplikacji (z wbudowanymi memcpy/memset): kompilator może wołać memset,
 * memcpy, memmove, a clang także funkcje pomocnicze ABI __aeabi_memcpy*, __aeabi_memset*, __aeabi_memclr*,
 * __aeabi_memmove* ([AEABI] RTABI 4.3.4; uwaga: __aeabi_memset ma argumenty (dest, n, c)). Ten plik jest kompilowany
 * z -ffreestanding -fno-builtin (i w gcc -fno-tree-loop-distribute-patterns), więc pętle poniżej nie zamieniają się
 * z powrotem w wywołania memcpy. Słowa, gdy adresy i długość są wyrównane do 4, inaczej bajty. */
typedef __SIZE_TYPE__ g4_size_t;
void *memset(void *d, int c, g4_size_t n);
void *memcpy(void *d, const void *s, g4_size_t n);
void *memmove(void *d, const void *s, g4_size_t n);
void __aeabi_memcpy(void *d, const void *s, g4_size_t n);
void __aeabi_memcpy4(void *d, const void *s, g4_size_t n);
void __aeabi_memcpy8(void *d, const void *s, g4_size_t n);
void __aeabi_memmove(void *d, const void *s, g4_size_t n);
void __aeabi_memmove4(void *d, const void *s, g4_size_t n);
void __aeabi_memmove8(void *d, const void *s, g4_size_t n);
void __aeabi_memset(void *d, g4_size_t n, int c);
void __aeabi_memset4(void *d, g4_size_t n, int c);
void __aeabi_memset8(void *d, g4_size_t n, int c);
void __aeabi_memclr(void *d, g4_size_t n);
void __aeabi_memclr4(void *d, g4_size_t n);
void __aeabi_memclr8(void *d, g4_size_t n);

static int g4_aligned(const void *a, const void *b, g4_size_t n)
{
  return (((uintptr_t)a | (uintptr_t)b | n) & 3u) == 0;
}
void *memset(void *d, int c, g4_size_t n)
{
  if (g4_aligned(d, d, n)) {
    const uint32_t v = (uint8_t)c * 0x01010101u;
    uint32_t *p = d;
    for (g4_size_t i = 0; i < n / 4u; i++) p[i] = v;
  } else {
    uint8_t *p = d;
    for (g4_size_t i = 0; i < n; i++) p[i] = (uint8_t)c;
  }
  return d;
}
void *memcpy(void *d, const void *s, g4_size_t n)
{
  if (g4_aligned(d, s, n)) {
    uint32_t *p = d;
    const uint32_t *q = s;
    for (g4_size_t i = 0; i < n / 4u; i++) p[i] = q[i];
  } else {
    uint8_t *p = d;
    const uint8_t *q = s;
    for (g4_size_t i = 0; i < n; i++) p[i] = q[i];
  }
  return d;
}
void *memmove(void *d, const void *s, g4_size_t n)
{
  if ((uintptr_t)d <= (uintptr_t)s || (uintptr_t)d >= (uintptr_t)s + n) return memcpy(d, s, n); /* kopia w przód */
  uint8_t *p = d;
  const uint8_t *q = s;
  while (n--) p[n] = q[n];
  return d;
}
void __aeabi_memcpy(void *d, const void *s, g4_size_t n) { (void)memcpy(d, s, n); }
void __aeabi_memcpy4(void *d, const void *s, g4_size_t n) { (void)memcpy(d, s, n); }
void __aeabi_memcpy8(void *d, const void *s, g4_size_t n) { (void)memcpy(d, s, n); }
void __aeabi_memmove(void *d, const void *s, g4_size_t n) { (void)memmove(d, s, n); }
void __aeabi_memmove4(void *d, const void *s, g4_size_t n) { (void)memmove(d, s, n); }
void __aeabi_memmove8(void *d, const void *s, g4_size_t n) { (void)memmove(d, s, n); }
void __aeabi_memset(void *d, g4_size_t n, int c) { (void)memset(d, c, n); }
void __aeabi_memset4(void *d, g4_size_t n, int c) { (void)memset(d, c, n); }
void __aeabi_memset8(void *d, g4_size_t n, int c) { (void)memset(d, c, n); }
void __aeabi_memclr(void *d, g4_size_t n) { (void)memset(d, 0, n); }
void __aeabi_memclr4(void *d, g4_size_t n) { (void)memset(d, 0, n); }
void __aeabi_memclr8(void *d, g4_size_t n) { (void)memset(d, 0, n); }
