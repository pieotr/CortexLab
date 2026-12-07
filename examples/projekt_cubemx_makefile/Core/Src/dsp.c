#include "dsp.h"
#include "hal.h"
float dsp_energy(const float *x, int n) { float e = 0.0f; for (int i = 0; i < n; i++) e += x[i] * x[i]; return e; }
void dsp_gain(const float *x, float *y, int n, float g) { for (int i = 0; i < n; i++) y[i] = x[i] / g; HAL_GPIO_TogglePin(); }
