#include "hal.h"
volatile uint32_t ticks;
void HAL_Init(void) { ticks = 0; }
uint32_t HAL_GetTick(void) { return ticks; }
void HAL_GPIO_TogglePin(void) { *(volatile uint32_t *)0x40020014 ^= 1u; }
