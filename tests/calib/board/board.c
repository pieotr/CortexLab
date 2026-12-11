/*
 * CortexLab — program kalibracyjny na płytkę STM32, bez CubeIDE i HAL-a. Opis: docs/calibration.md
 * („Szybki start na płytce”); budowanie: tests/calib/board/build.py, uruchomienie i odczyt: tests/calib/board.py.
 *
 * Przypadki pomiaru pochodzą z tests/calib/calib.c (dołączony niżej, ta sama lista co w emulatorze). Program:
 *  1. startuje z własnej tablicy wektorów (Reset_Handler: .data, .bss, FPU przez CPACR), zegara nie konfiguruje;
 *  2. czyta skrzynkę od hosta (calib_mbox, RAM 0x20000000, zapisaną przez board.py przed resetem): rodzina układu,
 *     adres FLASH_ACR i opcjonalnie dzielnik zegara — tak ustawia 0 wait-state'ów bez przebudowy programu;
 *  3. mierzy wszystkie przypadki w kilku przebiegach (ACTLR: zwykły, DISOOFP, DISFOLD — zależnie od rdzenia),
 *     każdy przebieg po rozgrzewce CB_NREPS razy;
 *  4. zapisuje wszystko w bloku wyników calib_result (RAM 0x20000040), który board.py czyta przez SWD.
 * HardFault (i każdy inny nieobsłużony wyjątek) zapisuje przyczynę w bloku i ustawia stan „błąd”.
 *
 * Układ bloku (słowa 32-bit, little endian; wersja CB_VERSION) musi zgadzać się z BLOCK_FIELDS w board.py.
 */
#include <stdint.h>
#define CAL_CASE_RUNS 2 /* każdy przypadek dwa razy z rzędu, zapisany drugi wynik (I-cache M7, akcelerator flash) */
#include "calib.c" /* przypadki i calib_run(): wspólne źródło z emulatorem (CAL_NCASES, CAL_FP, CAL_V6M) */

#ifndef CB_CORE_NAME
#  define CB_CORE_NAME "?"
#endif
#define CB_NREPS 5
#define REG32(a) (*(volatile uint32_t *)(a))
#define CB_MAXPASS 4

#define CB_MAGIC 0x42434C43u /* "CLCB" */
#define CB_VERSION 1u
#define MB_MAGIC 0x424D4C43u /* "CLMB" */
#define MB_VERSION 1u

/* stan */
#define CB_START 1u
#define CB_RUN 2u
#define CB_DONE 3u
#define CB_ERROR 4u
/* błąd */
#define CB_ERR_FAULT 1u /* HardFault albo inny wyjątek: szczegóły w fault[] */
#define CB_ERR_NOFPU 2u /* program z FPU, a CPACR nie przyjmuje CP10/CP11: układ bez FPU */
#define CB_ERR_TIMER 3u /* DWT->CYCCNT (albo SysTick) nie liczy */
/* features */
#define CB_F_FP (1u << 0)      /* program z FPU i FPU włączone */
#define CB_F_DSP (1u << 1)     /* program z instrukcjami DSP */
#define CB_F_CYCCNT (1u << 2)  /* licznik DWT->CYCCNT (bez tego: SysTick) */
#define CB_F_MBOX (1u << 3)    /* skrzynka od hosta przyjęta */
#define CB_F_ACR (1u << 4)     /* FLASH_ACR zmieniony (wait-state'y) */
#define CB_F_CLK (1u << 5)     /* zegar zmieniony (dzielnik) */
#define CB_F_ICACHE (1u << 6)  /* Cortex-M7: I-cache włączony */
#define CB_F_ACTLR (1u << 7)   /* rdzeń ma ACTLR (przebiegi DISOOFP / DISFOLD) */
/* stan skrzynki */
#define MB_NONE 0u
#define MB_OK 1u
#define MB_BAD 2u          /* zła wersja albo suma kontrolna: zignorowana */
#define MB_CLK_TIMEOUT 3u  /* dzielnik zegara nie potwierdzony: wait-state'y zostały bez zmian */
#define MB_ACR_VERIFY 4u   /* FLASH_ACR po zapisie ma inną wartość */
/* flagi skrzynki */
#define MB_F_ACR (1u << 0)     /* zapisz FLASH_ACR = (ACR & ~acr_clear) | acr_set */
#define MB_F_CLK (1u << 1)     /* najpierw zegar: REG = (REG & ~clk_clear) | clk_set, czekaj na (REG & mask) == val */
#define MB_F_ONEPASS (1u << 2) /* tylko przebieg zwykły (bez DISOOFP / DISFOLD) */
#define MB_F_NOCACHE (1u << 3) /* Cortex-M7: nie włączaj I-cache */

#define ACTLR_DISFOLD (1u << 2)
#define ACTLR_DISOOFP (1u << 9)

#if defined(CAL_V6M) || defined(CB_M7)
/* M0/M0+: brak ACTLR; M7: ACTLR ma inne bity (bit 9 zarezerwowany, DISFOLD = bez dual issue — nie mierzymy) */
#  define CB_NPASS 1
static const uint32_t cb_pass_req[CB_NPASS] = {0u};
#elif defined(CAL_FP)
/* M4F i M33: TRM M4 r0p1 4.3.1, TRM M33 r0p4 B2.2 — DISOOFP (bit 9), DISFOLD (bit 2: M4 bez składania IT,
 * M33 bez dual issue) */
#  define CB_NPASS 3
static const uint32_t cb_pass_req[CB_NPASS] = {0u, ACTLR_DISOOFP, ACTLR_DISFOLD};
#else
/* M3 i M4 bez FPU: DISFOLD */
#  define CB_NPASS 2
static const uint32_t cb_pass_req[CB_NPASS] = {0u, ACTLR_DISFOLD};
#endif

/* skrzynka od hosta: 16 słów, sekcja bez inicjalizacji (przetrwa reset systemowy) */
typedef struct {
  uint32_t magic, version, family, flags;                    /* 0 */
  uint32_t acr_addr, acr_clear, acr_set, clk_addr;           /* 16 */
  uint32_t clk_clear, clk_set, clk_wait_mask, clk_wait_val;  /* 32 */
  uint32_t reserved[3];                                      /* 48 */
  uint32_t check;                                            /* 60: ~(suma słów 0..14) */
} cb_mbox_t;

/* blok wyników: nagłówek (CB_HDR_WORDS słów), potem vals[przebieg][powtórzenie][przypadek] */
typedef struct {
  uint32_t magic, version, header_size, state;               /* 0 */
  uint32_t error, progress, cpuid, features;                 /* 16 */
  char core[8];                                              /* 32 */
  uint32_t ncases, nreps, npasses, copies;                   /* 40 */
  uint32_t names_addr, names_size, family, mbox_status;      /* 56 */
  uint32_t acr_addr, acr_reset, acr_run, clk_addr;           /* 72 */
  uint32_t clk_reset, clk_run, actlr_reset, timer_check;     /* 88 */
  uint32_t pass_req[CB_MAXPASS];                             /* 104 */
  uint32_t pass_actlr[CB_MAXPASS];                           /* 120 */
  uint32_t fault[8]; /* 136: IPSR, CFSR, HFSR, MMFAR, BFAR, PC, LR, xPSR z ramki wyjątku */
  uint32_t reserved[2];                                      /* 168 */
} cb_header_t;
#define CB_HDR_WORDS (sizeof(cb_header_t) / 4)
_Static_assert(sizeof(cb_mbox_t) == 64, "skrzynka: 64 bajty");
_Static_assert(sizeof(cb_header_t) == 176, "nagłówek bloku: 176 bajtów (board.py: BLOCK_FIELDS)");
_Static_assert(CB_NPASS <= CB_MAXPASS, "za dużo przebiegów");

__attribute__((section(".calib_mbox"), used)) volatile cb_mbox_t calib_mbox;
/* program NUCLEO-G474RE (g474.c dołącza ten plik) potrzebuje większego bloku: CB_RESULT_WORDS */
#ifndef CB_RESULT_WORDS
#  define CB_RESULT_WORDS (CB_HDR_WORDS + CB_NPASS * CB_NREPS * CAL_NCASES)
#endif
__attribute__((section(".calib_result"), used, aligned(8))) volatile uint32_t calib_result[CB_RESULT_WORDS];
#define HDR ((volatile cb_header_t *)calib_result)

/* gdb (board.py --gdb) stawia tu pułapkę sprzętową: wywoływana po zakończeniu i po błędzie */
__attribute__((noinline, used)) void calib_board_done(void) { __asm volatile("" ::: "memory"); }

static void cb_sync(void) { __asm volatile("dsb\n\tisb" ::: "memory"); }

static void cb_header_init(void)
{
  volatile uint32_t *w = calib_result;
  for (unsigned i = 0; i < sizeof calib_result / 4; i++) w[i] = 0;
  HDR->version = CB_VERSION;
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
  HDR->state = CB_START;
  HDR->magic = CB_MAGIC; /* na końcu: host widzi blok dopiero, gdy nagłówek jest wypełniony */
}

/* skrzynka od hosta: najpierw zegar (obniżenie częstotliwości), potem wait-state'y (RM: przy zmniejszaniu
 * częstotliwości najpierw zegar, potem LATENCY), na końcu odczyt kontrolny */
/* skrzynka poprawna (magic, wersja, suma kontrolna)? Zapisuje stan skrzynki i rodzinę w nagłówku. */
static int cb_mbox_check(void)
{
  volatile cb_mbox_t *m = &calib_mbox;
  if (m->magic != MB_MAGIC) return 0; /* MB_NONE: uruchomiony bez hosta (np. z debuggera) */
  const volatile uint32_t *w = (const volatile uint32_t *)m;
  uint32_t sum = 0;
  for (int i = 0; i < 15; i++) sum += w[i];
  if (m->version != MB_VERSION || m->check != ~sum) {
    HDR->mbox_status = MB_BAD;
    return 0;
  }
  HDR->mbox_status = MB_OK;
  HDR->features |= CB_F_MBOX;
  HDR->family = m->family;
  return 1;
}

static void cb_apply_mbox(void)
{
  volatile cb_mbox_t *m = &calib_mbox;
  if (!cb_mbox_check()) return;
  int clk_ok = 1;
  if (m->clk_addr) {
    volatile uint32_t *clk = (volatile uint32_t *)(uintptr_t)m->clk_addr;
    HDR->clk_addr = m->clk_addr;
    HDR->clk_reset = *clk;
    if (m->flags & MB_F_CLK) {
      *clk = (*clk & ~m->clk_clear) | m->clk_set;
      cb_sync();
      for (volatile int i = 0; i < 32; i++) {
      } /* flaga „gotowe” (np. HSIDIVF) gaśnie po zapisie, zanim zapali się znowu */
      uint32_t n = 0;
      while ((*clk & m->clk_wait_mask) != m->clk_wait_val && ++n < 1000000u) {
      }
      if (n >= 1000000u) {
        clk_ok = 0;
        HDR->mbox_status = MB_CLK_TIMEOUT;
      } else
        HDR->features |= CB_F_CLK;
    }
    HDR->clk_run = *clk;
  }
  if (m->acr_addr) {
    volatile uint32_t *acr = (volatile uint32_t *)(uintptr_t)m->acr_addr;
    HDR->acr_addr = m->acr_addr;
    HDR->acr_reset = *acr;
    if ((m->flags & MB_F_ACR) && clk_ok) {
      const uint32_t want = (*acr & ~m->acr_clear) | m->acr_set;
      *acr = want;
      cb_sync();
      if ((*acr & (m->acr_clear | m->acr_set)) != (want & (m->acr_clear | m->acr_set)))
        HDR->mbox_status = MB_ACR_VERIFY;
      else
        HDR->features |= CB_F_ACR;
    }
    HDR->acr_run = *acr;
  }
}

/* sprawdzenie licznika: 64 NOP-y muszą zająć niezerową liczbę cykli. noinline: kompilator nie zna długości
 * wstawki z .rept, więc po wstawieniu w calib_board_main mógłby źle policzyć zasięg skoków warunkowych (Thumb-1). */
static __attribute__((noinline)) uint32_t cb_timer_check(void)
{
  uint32_t t0, t1;
#ifdef CAL_V6M
  REG32(0xE000E010u) = 0;
  REG32(0xE000E014u) = 0xFFFFFFu;
  REG32(0xE000E018u) = 0;
  REG32(0xE000E010u) = 5u;
  t0 = REG32(CAL_TIMER);
  __asm volatile(".rept 64\n\tnop\n\t.endr" ::: "memory");
  t1 = REG32(CAL_TIMER);
  REG32(0xE000E010u) = 0;
  return CAL_ELAPSED(t0, t1);
#else
  REG32(0xE000EDFCu) |= 1u << 24;
  REG32(0xE0001FB0u) = 0xC5ACCE55u;
  REG32(0xE0001000u) |= 1u;
  t0 = REG32(CAL_TIMER);
  __asm volatile(".rept 64\n\tnop\n\t.endr" ::: "memory");
  t1 = REG32(CAL_TIMER);
  return CAL_ELAPSED(t0, t1);
#endif
}

/* g474.c: wypisanie błędu na UART i szybkie miganie diodą (bez powrotu) */
#ifndef CB_ERROR_HOOK
#  define CB_ERROR_HOOK(code) ((void)(code))
#endif

static void cb_error(uint32_t code)
{
  HDR->error = code;
  HDR->state = CB_ERROR;
  calib_board_done();
  CB_ERROR_HOOK(code);
  for (;;) {
  }
}

__attribute__((noreturn)) void calib_board_main(void)
{
  cb_header_init();
#ifdef CAL_FP
  if (((REG32(0xE000ED88u) >> 20) & 0xFu) != 0xFu) cb_error(CB_ERR_NOFPU); /* Reset_Handler włączył CP10/CP11 */
  HDR->features |= CB_F_FP;
#endif
#ifdef CAL_DSP
  HDR->features |= CB_F_DSP;
#endif
#ifndef CAL_V6M
  HDR->features |= CB_F_CYCCNT;
#endif
  cb_apply_mbox();
#ifdef CB_M7
  /* Cortex-M7: kod z flasha przez AXI; z I-cache (po rozgrzewce) pobieranie nie czeka na flash. Dane (calib_buf,
   * stos) są w DTCM pod 0x20000000, więc D-cache nie jest potrzebny. */
  if (!(calib_mbox.magic == MB_MAGIC && (calib_mbox.flags & MB_F_NOCACHE))) {
    cb_sync();
    REG32(0xE000EF50u) = 0; /* ICIALLU */
    cb_sync();
    REG32(0xE000ED14u) |= 1u << 17; /* CCR.IC */
    cb_sync();
    HDR->features |= CB_F_ICACHE;
  }
#endif
  HDR->timer_check = cb_timer_check();
  if (!HDR->timer_check) cb_error(CB_ERR_TIMER);

  uint32_t npass = CB_NPASS;
  if (calib_mbox.magic == MB_MAGIC && (calib_mbox.flags & MB_F_ONEPASS)) npass = 1;
  HDR->npasses = npass;
#if CB_NPASS > 1
  const uint32_t actlr0 = REG32(0xE000E008u);
  HDR->actlr_reset = actlr0;
  HDR->features |= CB_F_ACTLR;
#endif
  HDR->state = CB_RUN;
  volatile uint32_t *vals = calib_result + CB_HDR_WORDS;
  for (uint32_t p = 0; p < npass; p++) {
#if CB_NPASS > 1
    REG32(0xE000E008u) = (actlr0 & ~(ACTLR_DISOOFP | ACTLR_DISFOLD)) | cb_pass_req[p];
    cb_sync();
    HDR->pass_actlr[p] = REG32(0xE000E008u);
#endif
    HDR->progress = p << 8;
    (void)calib_run(); /* rozgrzewka: akcelerator flash, bufor pobierania, I-cache, BTAC */
    for (uint32_t r = 0; r < CB_NREPS; r++) {
      HDR->progress = (p << 8) | (r + 1);
      (void)calib_run();
      for (uint32_t i = 0; i < CAL_NCASES; i++) vals[(p * CB_NREPS + r) * CAL_NCASES + i] = calib_cycles[i];
    }
  }
#if CB_NPASS > 1
  REG32(0xE000E008u) = actlr0;
  cb_sync();
#endif
  HDR->state = CB_DONE;
  calib_board_done();
  for (;;) {
  } /* koniec: board.py czyta blok bez zatrzymywania rdzenia (hot-plug) */
}

/* ------------------------------------------------------------------ wyjątki */
__attribute__((used, noreturn)) void cb_fault(const uint32_t *frame, uint32_t exc_return)
{
  uint32_t ipsr;
  __asm volatile("mrs %0, ipsr" : "=r"(ipsr));
  (void)exc_return;
  if (HDR->magic != CB_MAGIC) { /* wyjątek przed inicjalizacją bloku */
    HDR->version = CB_VERSION;
    HDR->header_size = sizeof(cb_header_t);
    HDR->cpuid = REG32(0xE000ED00u);
    HDR->magic = CB_MAGIC;
  }
  HDR->fault[0] = ipsr & 0x1FFu;
#ifndef CAL_V6M
  HDR->fault[1] = REG32(0xE000ED28u); /* CFSR */
  HDR->fault[2] = REG32(0xE000ED2Cu); /* HFSR */
  HDR->fault[3] = REG32(0xE000ED34u); /* MMFAR */
  HDR->fault[4] = REG32(0xE000ED38u); /* BFAR */
#endif
  HDR->fault[5] = frame[6]; /* PC */
  HDR->fault[6] = frame[5]; /* LR */
  HDR->fault[7] = frame[7]; /* xPSR */
  cb_error(CB_ERR_FAULT);
  for (;;) {
  }
}

/* wspólne wejście wszystkich wyjątków poza resetem: ramka z MSP albo PSP (EXC_RETURN bit 2) */
__attribute__((naked, used)) void cb_fault_entry(void)
{
  __asm volatile(".syntax unified\n\t"
                 "movs r0, #4\n\t"
                 "mov r1, lr\n\t"
                 "tst r0, r1\n\t"
                 "beq 1f\n\t"
                 "mrs r0, psp\n\t"
                 "b 2f\n"
                 "1:\n\t"
                 "mrs r0, msp\n"
                 "2:\n\t"
                 "ldr r2, =cb_fault\n\t"
                 "bx r2\n\t"
                 ".ltorg");
}

#ifndef CB_G474 /* g474.c ma własny Reset_Handler i pełną tablicę wektorów (przerwania fazy G) */
extern uint32_t _estack, _sidata, _sdata, _edata, _sbss, _ebss;
__attribute__((noreturn, used)) void Reset_Handler(void)
{
#ifdef CAL_FP
  REG32(0xE000ED88u) |= 0xFu << 20; /* CPACR: CP10 i CP11 — pełny dostęp (na układzie bez FPU zostaje 0) */
  cb_sync();
#endif
  uint32_t *src = &_sidata, *dst = &_sdata;
  while (dst < &_edata) *dst++ = *src++;
  for (dst = &_sbss; dst < &_ebss;) *dst++ = 0;
  calib_board_main();
}

/* 16 wyjątków systemowych (przerwania zewnętrzne nie są używane ani włączane) */
__attribute__((section(".isr_vector"), used)) void (*const cb_vectors[16])(void) = {
    (void (*)(void))(&_estack),
    Reset_Handler,
    cb_fault_entry, /* NMI */
    cb_fault_entry, /* HardFault */
    cb_fault_entry, /* MemManage */
    cb_fault_entry, /* BusFault */
    cb_fault_entry, /* UsageFault */
    cb_fault_entry, /* SecureFault (ARMv8-M) */
    0,
    0,
    0,
    cb_fault_entry, /* SVCall */
    cb_fault_entry, /* DebugMonitor */
    0,
    cb_fault_entry, /* PendSV */
    cb_fault_entry, /* SysTick */
};
#endif /* CB_G474 */
