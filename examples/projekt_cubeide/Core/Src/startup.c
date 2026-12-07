#include <stdint.h>
extern uint32_t _estack; int main(void);
void Reset_Handler(void) { main(); for (;;); }
__attribute__((section(".isr_vector"), used)) void (* const vt[2])(void) = { (void (*)(void))&_estack, Reset_Handler };
