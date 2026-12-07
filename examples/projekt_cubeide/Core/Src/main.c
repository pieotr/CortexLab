#include "dsp.h"
#include "hal.h"
float buf[64], out[64];
int main(void) { HAL_Init(); for (int i = 0; i < 64; i++) buf[i] = i * 0.1f; for (;;) { dsp_gain(buf, out, 64, 2.0f); if (dsp_energy(out, 64) > 1e9f) break; } return 0; }
