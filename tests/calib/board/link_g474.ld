/* CortexLab — skrypt linkera programu NUCLEO-G474RE (g474.c; build.py --board nucleo-g474re).
 * STM32G474RE ([RM0440 Rev 9] 2.2.2 mapa pamięci, 2.4 SRAM, 3.3.1 flash): flash 512 KB pod 0x0800 0000, SRAM1 80 KB
 * pod 0x2000 0000 (SRAM2 16 KB zaraz za nim, 0x2001 4000), CCM SRAM 32 KB pod 0x1000 0000.
 * Stałe adresy dla hosta (board.py): skrzynka calib_mbox = 0x2000 0000 (64 B), blok wyników calib_result =
 * 0x2000 0040. Dane, blok i stos: pierwsze 48 KB SRAM1 (ten sam ELF na innym układzie z M4F i ≥ 48 KB RAM wykonuje
 * zwykły pomiar board.c). Kopie kodu przypadków: CCM SRAM (faza E) i SRAM1 od 0x2000 C000 (faza F); Reset_Handler
 * kopiuje je z flasha tylko na STM32G474.
 */
ENTRY(Reset_Handler)

MEMORY
{
  FLASH (rx)  : ORIGIN = 0x08000000, LENGTH = 512K
  RAM   (rwx) : ORIGIN = 0x20000000, LENGTH = 48K
  SRAMX (rwx) : ORIGIN = 0x2000C000, LENGTH = 32K
  CCM   (rwx) : ORIGIN = 0x10000000, LENGTH = 32K
}

_estack = ORIGIN(RAM) + LENGTH(RAM);
/* stos: 2 KB (w emulatorze cały program, z fazą G i kernelami, schodzi najgłębiej 792 B poniżej _estack;
 * 2026-12-10); reszta RAM to blok wyników */
__cl_stack_size = 0x800;

SECTIONS
{
  .isr_vector : { KEEP(*(.isr_vector)) . = ALIGN(4); } > FLASH

  /* Kopie calib.c (g474_calib_ccm.o, g474_calib_sram.o; build.py): przed .text, bo sekcja wejściowa trafia do
   * pierwszej pasującej sekcji wyjściowej. Adres wykonania w CCM / SRAM1, ładowania we flashu. */
  .ccm_text :
  {
    . = ALIGN(8);
    _sccm = .;
    *g474_calib_ccm.o(.text .text.*)
    . = ALIGN(8);
    _eccm = .;
  } > CCM AT > FLASH
  _siccm = LOADADDR(.ccm_text);

  .sram_text :
  {
    . = ALIGN(8);
    _ssram = .;
    *g474_calib_sram.o(.text .text.*)
    . = ALIGN(8);
    _esram = .;
  } > SRAMX AT > FLASH
  _sisram = LOADADDR(.sram_text);

  /* __hash_start … __hash_end: obszar skrótu FNV-1a (g474.c g4_hash, board.py) — kod i stałe programu */
  .text :
  {
    . = ALIGN(4);
    __hash_start = .;
    *(.text .text.*)
    *(.rodata .rodata.*)
    . = ALIGN(4);
    _etext = .;
    __hash_end = .;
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
ASSERT(ADDR(.isr_vector) == ORIGIN(FLASH), "tablica wektorów musi być na początku flasha")
