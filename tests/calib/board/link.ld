/* CortexLab — skrypt linkera programu kalibracyjnego na płytkę STM32 (tests/calib/board, build.py).
 * Flash pod 0x08000000, RAM pod 0x20000000. Rozmiary podaje build.py (--defsym __cl_flash, __cl_ram, __cl_stack):
 * najmniejsze typowe układy z danym rdzeniem, więc ten sam ELF działa na każdej płytce z tym rdzeniem.
 * Stałe adresy dla hosta (board.py): skrzynka calib_mbox = 0x20000000 (64 B), blok wyników calib_result = 0x20000040.
 */
ENTRY(Reset_Handler)

MEMORY
{
  FLASH (rx)  : ORIGIN = 0x08000000, LENGTH = DEFINED(__cl_flash) ? __cl_flash : 16K
  RAM   (rwx) : ORIGIN = 0x20000000, LENGTH = DEFINED(__cl_ram) ? __cl_ram : 2K
}

_estack = ORIGIN(RAM) + LENGTH(RAM);
__cl_stack_size = DEFINED(__cl_stack) ? __cl_stack : 0x400;

SECTIONS
{
  .isr_vector : { KEEP(*(.isr_vector)) . = ALIGN(4); } > FLASH

  .text :
  {
    . = ALIGN(4);
    *(.text .text.*)
    *(.rodata .rodata.*)
    . = ALIGN(4);
    _etext = .;
  } > FLASH

  .ARM.exidx : { *(.ARM.exidx* .gnu.linkonce.armexidx.*) } > FLASH

  /* bez inicjalizacji: skrzynkę zapisuje host przed resetem, blok wyników zeruje program */
  .calib_mbox (NOLOAD) : { KEEP(*(.calib_mbox)) . = ALIGN(64); } > RAM
  .calib_result (NOLOAD) : { KEEP(*(.calib_result)) . = ALIGN(8); } > RAM

  _sidata = LOADADDR(.data);
  .data :
  {
    . = ALIGN(4);
    _sdata = .;
    *(.data .data.*)
    . = ALIGN(4);
    _edata = .;
  } > RAM AT > FLASH

  .bss (NOLOAD) :
  {
    . = ALIGN(4);
    _sbss = .;
    *(.bss .bss.* COMMON)
    . = ALIGN(4);
    _ebss = .;
  } > RAM

  /* miejsce na stos (rośnie w dół od _estack): linker sprawdza, że RAM wystarczy */
  ._stack (NOLOAD) : { . = ALIGN(8); . = . + __cl_stack_size; } > RAM
}

ASSERT(ADDR(.calib_mbox) == ORIGIN(RAM), "calib_mbox musi być pod 0x20000000")
ASSERT(ADDR(.calib_result) == ORIGIN(RAM) + 64, "calib_result musi być pod 0x20000040")
