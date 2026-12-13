/* CortexLab — przykłady startowe (każdy z wariantami, testami i specyfikacją benchmarku) */
(function (CL) {
  'use strict';
  const EX = [];

  EX.push({
    id: 'dot',
    title: 'Iloczyn skalarny f32: łańcuch akumulacji',
    blurb:
      'Jedna zmienna akumulująca tworzy łańcuch zależności. Każde dodawanie czeka na poprzednie. Wariant B rozwija pętlę ×4 i liczy w 4 niezależnych akumulatorach.',
    variants: [
      {
        id: 'A',
        name: 'Oryginał',
        files: [
          {
            name: 'kod.c',
            code: `float dot_f32(const float *a, const float *b, int n)
{
    float acc = 0.0f;
    for (int i = 0; i < n; i++) {
        acc += a[i] * b[i];
    }
    return acc;
}
`,
          },
        ],
      },
      {
        id: 'B',
        name: 'Rozwinięcie ×4, 4 akumulatory',
        files: [
          {
            name: 'kod.c',
            code: `float dot_f32(const float *a, const float *b, int n)
{
    float acc0 = 0.0f, acc1 = 0.0f, acc2 = 0.0f, acc3 = 0.0f;
    int i = 0;
    for (; i + 3 < n; i += 4) {          /* 4 niezależne łańcuchy */
        acc0 += a[i]     * b[i];
        acc1 += a[i + 1] * b[i + 1];
        acc2 += a[i + 2] * b[i + 2];
        acc3 += a[i + 3] * b[i + 3];
    }
    for (; i < n; i++) acc0 += a[i] * b[i];   /* ogon */
    return (acc0 + acc1) + (acc2 + acc3);
}
`,
          },
        ],
      },
    ],
    tests: `TEST(jedynki)
{
    float a[8] = { 1, 1, 1, 1, 1, 1, 1, 1 };
    EXPECT_NEAR(dot_f32(a, a, 8), 8.0f, 1e-6f);
}

TEST(dlugosc_nieparzysta)
{
    float a[7] = { 1, 2, 3, 4, 5, 6, 7 }, b[7] = { 1, 1, 1, 1, 1, 1, 1 };
    EXPECT_NEAR(dot_f32(a, b, 7), 28.0f, 1e-5f);
}

TEST(pusty_wektor)
{
    float a[1] = { 3 };
    EXPECT_NEAR(dot_f32(a, a, 0), 0.0f, 0.0f);
}
`,
    bench: {
      v: 2,
      N: 256,
      seed: 1,
      calls: [
        {
          func: 'dot_f32',
          ret: 'f32',
          retC: 'float',
          args: [
            { name: 'a', kind: 'buf', type: 'f32', supported: true, len: 'N', fill: 'sine', dir: 'in' },
            { name: 'b', kind: 'buf', type: 'f32', supported: true, len: 'N', fill: 'noise', dir: 'in' },
            { name: 'n', kind: 'val', type: 'i32', supported: true, value: 'N' },
          ],
        },
      ],
    },
  });

  EX.push({
    id: 'fir',
    title: 'FIR f32: 4 wyjścia naraz (styl CMSIS)',
    blurb:
      'Filtr FIR, 32 współczynniki. Wariant B liczy 4 próbki wyjściowe jednocześnie: każdy współczynnik wczytuje raz i używa w 4 niezależnych akumulatorach. Tak samo działa arm_fir_f32 z CMSIS-DSP, tylko liczy 8 wyjść naraz (przykład „CMSIS: filtr FIR”).',
    variants: [
      {
        id: 'A',
        name: 'Oryginał',
        files: [
          {
            name: 'fir.c',
            code: `/* y[i] = suma h[k] * x[i + taps - 1 - k];  x ma n + taps - 1 próbek (historia + nowe) */
void fir_f32(const float *x, const float *h, float *y, int n, int taps)
{
    for (int i = 0; i < n; i++) {
        float acc = 0.0f;
        for (int k = 0; k < taps; k++) {
            acc += h[k] * x[i + taps - 1 - k];
        }
        y[i] = acc;
    }
}
`,
          },
        ],
      },
      {
        id: 'B',
        name: '4 wyjścia naraz',
        files: [
          {
            name: 'fir.c',
            code: `void fir_f32(const float *x, const float *h, float *y, int n, int taps)
{
    int i = 0;
    for (; i + 3 < n; i += 4) {
        float acc0 = 0.0f, acc1 = 0.0f, acc2 = 0.0f, acc3 = 0.0f;
        const float *px = x + i + taps - 1;
        for (int k = 0; k < taps; k++) {
            float c = h[k];                 /* jeden odczyt współczynnika ... */
            acc0 += c * px[0 - k];          /* ... cztery niezależne MAC */
            acc1 += c * px[1 - k];
            acc2 += c * px[2 - k];
            acc3 += c * px[3 - k];
        }
        y[i] = acc0; y[i + 1] = acc1; y[i + 2] = acc2; y[i + 3] = acc3;
    }
    for (; i < n; i++) {
        float acc = 0.0f;
        for (int k = 0; k < taps; k++) acc += h[k] * x[i + taps - 1 - k];
        y[i] = acc;
    }
}
`,
          },
        ],
      },
    ],
    tests: `TEST(tozsamosc)
{
    float x[10] = { 0, 0, 1, 2, 3, 4, 5, 6, 7, 8 };
    float h[3] = { 1, 0, 0 }, y[8];
    fir_f32(x, h, y, 8, 3);
    EXPECT_NEAR(y[0], 1.0f, 1e-6f);
    EXPECT_NEAR(y[7], 8.0f, 1e-6f);
}

TEST(srednia_ruchoma)
{
    float x[9] = { 1, 1, 1, 1, 1, 1, 1, 1, 1 };
    float h[3] = { 1.0f / 3, 1.0f / 3, 1.0f / 3 }, y[7];
    fir_f32(x, h, y, 7, 3);
    for (int i = 0; i < 7; i++) EXPECT_NEAR(y[i], 1.0f, 1e-6f);
}
`,
    bench: {
      v: 2,
      N: 128,
      seed: 3,
      calls: [
        {
          func: 'fir_f32',
          ret: null,
          args: [
            { name: 'x', kind: 'buf', type: 'f32', supported: true, len: 'n + taps - 1', fill: 'noise', dir: 'in' },
            { name: 'h', kind: 'buf', type: 'f32', supported: true, len: 'taps', fill: 'sine', dir: 'in' },
            { name: 'y', kind: 'buf', type: 'f32', supported: true, len: 'n', fill: 'zeros', dir: 'out' },
            { name: 'n', kind: 'val', type: 'i32', supported: true, value: 'N' },
            { name: 'taps', kind: 'val', type: 'i32', supported: true, value: 32 },
          ],
        },
      ],
    },
  });

  EX.push({
    id: 'q15',
    title: 'q15: zwykłe C kontra SMLAD (SIMD)',
    blurb:
      'Iloczyn skalarny na liczbach stałoprzecinkowych q15. SMLAD robi dwa mnożenia 16×16 i dwa dodawania w jednej instrukcji. Jeden LDR wczytuje od razu dwie próbki. M0 i M3 nie mają SMLAD (to instrukcja rozszerzenia DSP): __SMLAD to wtedy zwykły kod w C. Na M0 z GCC wariant B wychodzi kilka razy wolniejszy: M0 nie czyta słowa spod adresu niepodzielnego przez 4, więc każdy odczyt dwóch próbek to wywołanie memcpy, które kopiuje bajt po bajcie. Clang czyta wtedy dwie połówki (LDRH) i oba warianty mają podobny czas.',
    variants: [
      {
        id: 'A',
        name: 'Zwykłe C',
        files: [
          {
            name: 'q15.c',
            code: `#include <stdint.h>

int32_t dot_q15(const int16_t *a, const int16_t *b, int n)
{
    int32_t acc = 0;
    for (int i = 0; i < n; i++) {
        acc += (int32_t)a[i] * b[i];
    }
    return acc;
}
`,
          },
        ],
      },
      {
        id: 'B',
        name: 'SMLAD ×2',
        files: [
          {
            name: 'q15.c',
            code: `#include <stdint.h>

int32_t dot_q15(const int16_t *a, const int16_t *b, int n)
{
    uint32_t acc = 0;
    int i = 0;
    for (; i + 3 < n; i += 4) {            /* 2× SMLAD = 4 MAC */
        acc = __SMLAD(cl_read_q15x2(a + i),     cl_read_q15x2(b + i),     acc);
        acc = __SMLAD(cl_read_q15x2(a + i + 2), cl_read_q15x2(b + i + 2), acc);
    }
    for (; i < n; i++) acc += (int32_t)a[i] * b[i];
    return (int32_t)acc;
}
`,
          },
        ],
      },
    ],
    tests: `TEST(male_wartosci)
{
    int16_t a[6] = { 1, 2, 3, -4, 5, 6 }, b[6] = { 7, 8, 9, 10, -11, 12 };
    EXPECT_EQ(dot_q15(a, b, 6), 7 + 16 + 27 - 40 - 55 + 72);
}

TEST(wartosci_skrajne)
{
    int16_t a[4] = { 32767, -32768, 32767, -32768 }, b[4] = { 2, 2, -1, -1 };
    EXPECT_EQ(dot_q15(a, b, 4), 32767 * 2 - 32768 * 2 - 32767 + 32768);
}
`,
    bench: {
      v: 2,
      N: 256,
      seed: 5,
      calls: [
        {
          func: 'dot_q15',
          ret: 'i32',
          retC: 'int32_t',
          args: [
            { name: 'a', kind: 'buf', type: 'i16', supported: true, len: 'N', fill: 'sine', dir: 'in' },
            { name: 'b', kind: 'buf', type: 'i16', supported: true, len: 'N', fill: 'noise', dir: 'in' },
            { name: 'n', kind: 'val', type: 'i32', supported: true, value: 'N' },
          ],
        },
      ],
    },
  });

  EX.push({
    id: 'qfloat',
    preset: 'trzy',
    title: 'q31 i q15 kontra float: ten sam filtr FIR',
    blurb:
      'Ten sam filtr FIR 8-tapowy w trzech formatach: float, q31 (akumulator 64-bitowy) i q15 (akumulator 32-bitowy). Wejście i wyjście są typu float, a zamiana na format stałoprzecinkowy jest w funkcji, więc wyniki da się porównać. Porównanie pokazuje koszt na M0 bez FPU, M4F i M7. Zakładka Dokładność ma gotowy wzorzec: pokazuje rozrzut błędów każdego formatu względem dokładnego filtra.',
    variants: [
      {
        id: 'A',
        name: 'float',
        files: [
          {
            name: 'fir.c',
            code: `#include <stdint.h>

#define TAPS 8
static const float h[TAPS] = { 0.02f, 0.06f, 0.14f, 0.275f, 0.275f, 0.14f, 0.06f, 0.02f };

void fir8(const float *x, float *y, int n)
{
    float d[TAPS] = { 0 };                       /* linia opóźniająca */
    for (int i = 0; i < n; i++) {
        for (int k = TAPS - 1; k > 0; k--) d[k] = d[k - 1];
        d[0] = x[i];
        float acc = 0.0f;
        for (int k = 0; k < TAPS; k++) acc += h[k] * d[k];
        y[i] = acc;
    }
}
`,
          },
        ],
      },
      {
        id: 'B',
        name: 'q31',
        files: [
          {
            name: 'fir.c',
            code: `#include <stdint.h>

#define TAPS 8
/* te same współczynniki w Q31: round(h * 2^31) */
static const int32_t h[TAPS] = { 42949673, 128849019, 300647711, 590558003,
                                 590558003, 300647711, 128849019, 42949673 };

static int32_t to_q31(float v)                   /* z nasyceniem do [-1, 1) */
{
    if (v >= 1.0f) return INT32_MAX;
    if (v < -1.0f) return INT32_MIN;
    return (int32_t)(v * 2147483648.0f);
}

void fir8(const float *x, float *y, int n)
{
    int32_t d[TAPS] = { 0 };
    for (int i = 0; i < n; i++) {
        for (int k = TAPS - 1; k > 0; k--) d[k] = d[k - 1];
        d[0] = to_q31(x[i]);
        int64_t acc = 0;                         /* Q62, 64 bity (GCC: SMLAL; M0: __aeabi_lmul) */
        for (int k = 0; k < TAPS; k++) acc += (int64_t)h[k] * d[k];
        y[i] = (float)(int32_t)(acc >> 31) * (1.0f / 2147483648.0f);   /* Q31 */
    }
}
`,
          },
        ],
      },
      {
        id: 'C',
        name: 'q15',
        files: [
          {
            name: 'fir.c',
            code: `#include <stdint.h>

#define TAPS 8
/* te same współczynniki w Q15: round(h * 2^15) */
static const int16_t h[TAPS] = { 655, 1966, 4588, 9011, 9011, 4588, 1966, 655 };

static int16_t to_q15(float v)                   /* z nasyceniem do [-1, 1) */
{
    if (v >= 1.0f) return INT16_MAX;
    if (v < -1.0f) return INT16_MIN;
    return (int16_t)(v * 32768.0f);
}

void fir8(const float *x, float *y, int n)
{
    int16_t d[TAPS] = { 0 };
    for (int i = 0; i < n; i++) {
        for (int k = TAPS - 1; k > 0; k--) d[k] = d[k - 1];
        d[0] = to_q15(x[i]);
        int32_t acc = 0;                         /* Q30, 32 bity */
        for (int k = 0; k < TAPS; k++) acc += (int32_t)h[k] * d[k];
        int32_t q = acc >> 15;                   /* Q15: obcięcie, nie zaokrąglenie */
        if (q > INT16_MAX) q = INT16_MAX;
        if (q < INT16_MIN) q = INT16_MIN;
        y[i] = (float)q * (1.0f / 32768.0f);
    }
}
`,
          },
        ],
      },
    ],
    tests: `TEST(impuls)
{
    float x[8] = { 0.5f }, y[8];
    fir8(x, y, 8);
    EXPECT_NEAR(y[0], 0.5f * 0.02f, 2e-4f);
    EXPECT_NEAR(y[3], 0.5f * 0.275f, 2e-4f);
    EXPECT_NEAR(y[7], 0.5f * 0.02f, 2e-4f);
}

TEST(stala_ujemna)
{
    float x[16], y[16];
    for (int i = 0; i < 16; i++) x[i] = -0.5f;
    fir8(x, y, 16);
    EXPECT_NEAR(y[15], -0.5f * 0.99f, 2e-4f);
}
`,
    bench: {
      v: 2,
      N: 256,
      seed: 7,
      calls: [
        {
          func: 'fir8',
          ret: null,
          args: [
            { name: 'x', kind: 'buf', type: 'f32', supported: true, len: 'N', fill: 'sine', dir: 'in' },
            {
              name: 'y',
              kind: 'buf',
              type: 'f32',
              supported: true,
              len: 'N',
              fill: 'zeros',
              dir: 'out',
              tol: { kind: 'abs', value: 5e-4 },
            },
            { name: 'n', kind: 'val', type: 'i32', supported: true, value: 'N' },
          ],
        },
      ],
    },
    // Dokładność: gotowy wzorzec (dokładne współczynniki, binary128) i trzy implementacje na M4F
    acc: {
      impls: ['A|O2', 'B|O2', 'C|O2'],
      iters: 20000,
      args: { x: { lo: -0.95, hi: 0.95 } },
      ref: {
        func: 'fir8_wzorzec',
        code: `/* Wzorzec: ten sam filtr z dokładnymi współczynnikami, w binary128. */
#include "cl_ref.h"

static const cl_real h[8] = { CL_R(0.02), CL_R(0.06), CL_R(0.14), CL_R(0.275),
                              CL_R(0.275), CL_R(0.14), CL_R(0.06), CL_R(0.02) };

void fir8_wzorzec(const cl_real *x, cl_real *y, int32_t n)
{
    for (int i = 0; i < n; i++) {
        cl_real acc = 0;
        for (int k = 0; k < 8 && k <= i; k++) acc += h[k] * x[i - k];
        y[i] = acc;
    }
}
`,
      },
    },
  });

  EX.push({
    id: 'lto',
    title: 'Pułapka -flto: wycięta gałąź',
    blurb:
      'Zmienną filter_mode zmienia coś, czego kompilator nie widzi (np. debugger albo DMA), a w samym kodzie C nic jej nie zapisuje. Z -flto kompilator widzi cały program i uznaje ją za stałą 0. Usuwa gałąź, a zwykle i samą zmienną. Zapis w procedurze przerwania napisanej w C tej pułapki nie wywołuje, bo kompilator go widzi, ale volatile i tak jest wtedy potrzebne: bez niego pętla czyta zmienną tylko raz. Wariant B: volatile. Ciekawostka: z GCC przy -O2 -flto wariant A bywa wolniejszy niż bez LTO, bo pętla bez gałęzi staje się wywołaniem memcpy, a memcpy z newlib-nano (biblioteki zoptymalizowanej pod rozmiar) kopiuje bajt po bajcie.',
    variants: [
      {
        id: 'A',
        name: 'Bez volatile',
        files: [
          {
            name: 'filtr.c',
            code: `/* Tryb ustawiany "z zewnątrz": debugger / DMA.
   W kodzie C nikt go nie zapisuje... */
int filter_mode = 0;

float filter_step(float x)
{
    if (filter_mode == 2) {
        return 0.5f * x;        /* tryb tłumienia */
    }
    return x;                   /* tryb bez zmian */
}

void filter_block(const float *in, float *out, int n)
{
    for (int i = 0; i < n; i++) {
        out[i] = filter_step(in[i]);
    }
}
`,
          },
        ],
      },
      {
        id: 'B',
        name: 'volatile',
        files: [
          {
            name: 'filtr.c',
            code: `/* volatile: "ta zmienna może się zmienić bez wiedzy kompilatora" */
volatile int filter_mode = 0;

float filter_step(float x)
{
    if (filter_mode == 2) {
        return 0.5f * x;
    }
    return x;
}

void filter_block(const float *in, float *out, int n)
{
    for (int i = 0; i < n; i++) {
        out[i] = filter_step(in[i]);
    }
}
`,
          },
        ],
      },
    ],
    tests: `TEST(tryb_domyslny)
{
    float x = 2.0f, y = 0.0f;
    filter_block(&x, &y, 1);
    EXPECT_NEAR(y, 2.0f, 0.0f);
}

TEST(tryb_ustawiony_z_zewnatrz)
{
    SIM_EXTERNAL_WRITE("filter_mode", 2);   /* np. debugger albo DMA */
    float x = 2.0f, y = 0.0f;
    filter_block(&x, &y, 1);
    EXPECT_NEAR(y, 1.0f, 0.0f);
}
`,
    bench: {
      v: 2,
      // harness ze stałymi argumentami, jak przed „Ukryj wartości argumentów”: ta pułapka dotyczy zmiennej globalnej
      opaque: false,
      N: 256,
      seed: 7,
      calls: [
        {
          func: 'filter_block',
          ret: null,
          args: [
            { name: 'in', kind: 'buf', type: 'f32', supported: true, len: 'N', fill: 'sine', dir: 'in' },
            { name: 'out', kind: 'buf', type: 'f32', supported: true, len: 'N', fill: 'zeros', dir: 'out' },
            { name: 'n', kind: 'val', type: 'i32', supported: true, value: 'N' },
          ],
        },
      ],
    },
  });

  EX.push({
    id: 'double',
    title: 'FPU kontra CPU: 0.5 zamiast 0.5f',
    blurb:
      'FPU w M4 liczy tylko float. Stała 0.5 bez sufiksu f i funkcja sqrt() przenoszą obliczenia na double, które M4 liczy programowo (wywołania funkcji biblioteki, np. __aeabi_dmul i __aeabi_dadd, w buildach GCC widoczna jako __adddf3). Sprawdź też konfigurację „soft-float”.',
    variants: [
      {
        id: 'A',
        name: 'double (pułapka)',
        files: [
          {
            name: 'rms.c',
            code: `#include <math.h>

/* RMS sygnału — stałe bez 'f' i sqrt() wciągają double */
float rms(const float *x, int n)
{
    float acc = 0;
    for (int i = 0; i < n; i++) {
        acc += x[i] * x[i] * 0.5;
    }
    return sqrt(acc / n * 2.0);
}
`,
          },
        ],
      },
      {
        id: 'B',
        name: 'float',
        files: [
          {
            name: 'rms.c',
            code: `#include <math.h>

float rms(const float *x, int n)
{
    float acc = 0.0f;
    for (int i = 0; i < n; i++) {
        acc += x[i] * x[i];
    }
    return sqrtf(acc / (float)n);
}
`,
          },
        ],
      },
    ],
    tests: `TEST(jedynki)
{
    float x[4] = { 1, -1, 1, -1 };
    EXPECT_NEAR(rms(x, 4), 1.0f, 1e-6f);
}

TEST(sinus)
{
    float x[4] = { 0, 1, 0, -1 };
    EXPECT_NEAR(rms(x, 4), 0.70710678f, 1e-6f);
}
`,
    bench: {
      v: 2,
      N: 256,
      seed: 9,
      calls: [
        {
          func: 'rms',
          ret: 'f32',
          retC: 'float',
          args: [
            { name: 'x', kind: 'buf', type: 'f32', supported: true, len: 'N', fill: 'sine', dir: 'in' },
            { name: 'n', kind: 'val', type: 'i32', supported: true, value: 'N' },
          ],
        },
      ],
    },
  });

  EX.push({
    id: 'clone',
    title: 'LTO: stały argument przez granicę plików',
    blurb:
      'Dwa pliki, typowy podział projektu na app.c i dsp.c. Bez LTO app.c wywołuje licz_dsp() z dsp.c jak zwykłą funkcję. Z -flto kompilator widzi oba pliki naraz: może wstawić licz_dsp w miejsce wywołań (albo zrobić jej kopię dla stałego „tryb”), wyciąć niepotrzebne gałęzie i wstawić stałe. Zwykle wychodzi szybciej. Flash może zmaleć albo urosnąć (z GCC 14 maleje, z clangiem 23 i -O3 rośnie): sprawdź w tabeli rozmiarów funkcji.',
    variants: [
      {
        id: 'A',
        name: 'dsp.c + app.c',
        files: [
          {
            name: 'dsp.c',
            code: `/* "Biblioteka" DSP: jedna funkcja, tryb wybierany parametrem */
void licz_dsp(const float *x, const float *c, float *y, int n, int tryb)
{
    for (int i = 0; i < n; i++) {
        float v = x[i];
        if (tryb == 1)      v = v * c[0] + c[1];
        else if (tryb == 2) v = v * v * c[2];
        else if (tryb == 3) v = (v > c[3]) ? c[3] : v;
        else                v = 0.0f;
        y[i] = v;
    }
}
`,
          },
          {
            name: 'app.c',
            code: `void licz_dsp(const float *x, const float *c, float *y, int n, int tryb);

static const float wsp[4] = { 0.5f, 0.1f, 2.0f, 0.8f };

/* wywołania ze stałym parametrem "tryb" */
void przetworz(const float *x, float *y, int n)
{
    licz_dsp(x, wsp, y, n, 1);
    licz_dsp(y, wsp, y, n, 2);
    licz_dsp(y, wsp, y, n, 3);
}
`,
          },
        ],
      },
    ],
    tests: `TEST(lancuch_trybow)
{
    float x[2] = { 1.0f, -1.0f }, y[2];
    przetworz(x, y, 2);
    EXPECT_NEAR(y[0], 0.72f, 1e-6f);   /* 1*0.5+0.1=0.6 -> 0.6*0.6*2=0.72 -> min(0.72,0.8) */
    EXPECT_NEAR(y[1], 0.32f, 1e-6f);   /* -0.4 -> 0.32 */
}
`,
    bench: {
      v: 2,
      N: 256,
      seed: 11,
      calls: [
        {
          func: 'przetworz',
          ret: null,
          args: [
            { name: 'x', kind: 'buf', type: 'f32', supported: true, len: 'N', fill: 'sine', dir: 'in' },
            { name: 'y', kind: 'buf', type: 'f32', supported: true, len: 'N', fill: 'zeros', dir: 'out' },
            { name: 'n', kind: 'val', type: 'i32', supported: true, value: 'N' },
          ],
        },
      ],
    },
  });

  // ======================================================================== CMSIS-DSP i przerwania
  const buf = (name, type, len, fill, dir) => ({
    name,
    kind: 'buf',
    type,
    supported: true,
    len,
    fill,
    dir: dir || 'in',
  });
  const val = (name, type, value) => ({ name, kind: 'val', type, supported: true, value });
  function cm(id, title, blurb, a, b, tests, call, extra) {
    const { benchOpts, ...rest } = extra || {};
    EX.push(
      Object.assign(
        {
          id,
          group: 'cmsis',
          preset: 'trzy',
          title,
          blurb,
          variants: [
            { id: 'A', name: 'Zwykłe C', files: [{ name: 'kod.c', code: a }] },
            { id: 'B', name: 'CMSIS-DSP', files: [{ name: 'kod.c', code: b }] },
          ],
          tests,
          bench: Object.assign({ v: 2, N: 256, seed: 1 }, benchOpts, { calls: [call] }),
        },
        rest,
      ),
    );
  }
  cm(
    'cm_dot',
    'CMSIS: iloczyn skalarny f32 (arm_dot_prod_f32)',
    'arm_dot_prod_f32 rozwija pętlę ×4, ale zostawia jeden akumulator, więc kolejność działań i wynik są takie jak w zwykłej pętli (zysk to mniej skoków i mniej obsługi licznika pętli). Wyjątek: na M55 z Helium (MVE-F) biblioteka sumuje w czterech torach wektora i dodaje je na końcu, więc wynik może się różnić w ostatnich bitach. Wersja q15 (arm_dot_prod_q15, nie ma jej w tym przykładzie) używa SMLALD: dwa mnożenia 16×16 i suma 64-bitowa w jednej instrukcji. Porównaj rdzenie: na M4F i M7 zysk wynosi od kilku do ok. 30 % (zależnie od kompilatora i opcji), na M0 (float liczony programowo) prawie żaden, a na M55 z Helium wersja wektorowa jest 3–4 razy szybsza.',
    `#include <stdint.h>
float dot(const float *a, const float *b, int n)
{
    float s = 0.0f;
    for (int i = 0; i < n; i++) s += a[i] * b[i];
    return s;
}
`,
    `#include "arm_math.h"
float dot(const float *a, const float *b, int n)
{
    float32_t r;
    arm_dot_prod_f32(a, b, (uint32_t)n, &r);   /* unroll ×4, jeden akumulator */
    return r;
}
`,
    `TEST(jedynki) { float a[9] = { 1, 1, 1, 1, 1, 1, 1, 1, 1 }; EXPECT_NEAR(dot(a, a, 9), 9.0f, 1e-5f); }
TEST(znaki) { float a[4] = { 1, -2, 3, -4 }, b[4] = { 1, 1, 1, 1 }; EXPECT_NEAR(dot(a, b, 4), -2.0f, 1e-6f); }
`,
    {
      func: 'dot',
      ret: 'f32',
      retC: 'float',
      args: [buf('a', 'f32', 'N', 'sine'), buf('b', 'f32', 'N', 'noise'), val('n', 'i32', 'N')],
    },
  );

  cm(
    'cm_fir',
    'CMSIS: filtr FIR (arm_fir_f32)',
    'Filtr FIR 32-tapowy na bloku próbek. CMSIS trzyma stan w buforze (blockSize + numTaps − 1, w wersji Helium dla M55: 2·blockSize + numTaps − 1) i liczy po 8 wyjść naraz (wersja Helium: wektor 4 wyjść), żeby każdy współczynnik wczytać raz na kilka iloczynów. W wersji Helium liczba współczynników musi być wielokrotnością 4 (dopełnienie zerami); tu jest ich 32.',
    `#include <stdint.h>
#define TAPS 32
static const float h[TAPS] = { 0.0011f,0.0019f,0.0034f,0.0057f,0.0089f,0.0130f,0.0179f,0.0234f,0.0291f,0.0347f,0.0398f,0.0441f,0.0472f,0.0490f,0.0494f,0.0484f,
                               0.0461f,0.0426f,0.0382f,0.0331f,0.0277f,0.0222f,0.0170f,0.0124f,0.0085f,0.0054f,0.0031f,0.0016f,0.0007f,0.0002f,0.0000f,0.0000f };
void fir(const float *x, float *y, int n)
{
    for (int i = 0; i < n; i++) {
        float acc = 0.0f;
        for (int k = 0; k < TAPS; k++) if (i - k >= 0) acc += h[k] * x[i - k];
        y[i] = acc;
    }
}
`,
    `#include "arm_math.h"
#define TAPS 32
#define BLOCK 256
static const float h[TAPS] = { 0.0011f,0.0019f,0.0034f,0.0057f,0.0089f,0.0130f,0.0179f,0.0234f,0.0291f,0.0347f,0.0398f,0.0441f,0.0472f,0.0490f,0.0494f,0.0484f,
                               0.0461f,0.0426f,0.0382f,0.0331f,0.0277f,0.0222f,0.0170f,0.0124f,0.0085f,0.0054f,0.0031f,0.0016f,0.0007f,0.0002f,0.0000f,0.0000f };
static float state[2 * BLOCK + TAPS - 1];          /* BLOCK + TAPS - 1 wystarcza skalarnie; wersja Helium (M55) potrzebuje 2·BLOCK + TAPS - 1 */
void fir(const float *x, float *y, int n)
{
    static float hrev[TAPS];                       /* CMSIS oczekuje współczynników w odwrotnej kolejności */
    for (int k = 0; k < TAPS; k++) hrev[k] = h[TAPS - 1 - k];
    arm_fir_instance_f32 S;
    arm_fir_init_f32(&S, TAPS, hrev, state, (uint32_t)n);
    arm_fir_f32(&S, x, y, (uint32_t)n);
}
`,
    `TEST(impuls) { float x[64] = { 1 }, y[64]; fir(x, y, 64); EXPECT_NEAR(y[0], 0.0011f, 1e-6f); EXPECT_NEAR(y[14], 0.0494f, 1e-6f); }
`,
    {
      func: 'fir',
      ret: null,
      args: [buf('x', 'f32', 'N', 'noise'), buf('y', 'f32', 'N', 'zeros', 'out'), val('n', 'i32', 'N')],
    },
  );

  cm(
    'cm_biquad',
    'CMSIS: filtr IIR biquad (DF2T)',
    'Dwie sekcje biquad (filtr dolnoprzepustowy 4. rzędu). Postać transponowana II (DF2T) trzyma tylko 2 stany na sekcję (postać I: 4). CMSIS ma ją tylko dla float, bo stany potrzebują dużego zakresu. W ścieżce dla Cortex-M CMSIS liczy sekcje po kolei: każda przechodzi cały blok (pętla po próbkach rozwinięta ×16) i zapisuje wynik do bufora, z którego czyta następna. Wersja w C liczy obie sekcje dla każdej próbki w rejestrach, więc na M0, M3 i M4F jest szybsza, a na M7 wygrywa CMSIS.',
    `#include <stdint.h>
static const float c[2][5] = { { 0.0675f, 0.1349f, 0.0675f, 1.1430f, -0.4128f }, { 0.0675f, 0.1349f, 0.0675f, 1.1430f, -0.4128f } };
void iir(const float *x, float *y, int n)
{
    float s[2][2] = { { 0 } };
    for (int i = 0; i < n; i++) {
        float v = x[i];
        for (int k = 0; k < 2; k++) {               /* DF2T: y = b0 x + d1; d1 = b1 x + a1 y + d2; d2 = b2 x + a2 y */
            float o = c[k][0] * v + s[k][0];
            s[k][0] = c[k][1] * v + c[k][3] * o + s[k][1];
            s[k][1] = c[k][2] * v + c[k][4] * o;
            v = o;
        }
        y[i] = v;
    }
}
`,
    `#include "arm_math.h"
static const float coeffs[10] = { 0.0675f, 0.1349f, 0.0675f, 1.1430f, -0.4128f, 0.0675f, 0.1349f, 0.0675f, 1.1430f, -0.4128f };
void iir(const float *x, float *y, int n)
{
    float state[4] = { 0 };
    arm_biquad_cascade_df2T_instance_f32 S;
    arm_biquad_cascade_df2T_init_f32(&S, 2, coeffs, state);
    arm_biquad_cascade_df2T_f32(&S, x, y, (uint32_t)n);
}
`,
    `TEST(dc) { float x[200], y[200]; for (int i = 0; i < 200; i++) x[i] = 1.0f; iir(x, y, 200); EXPECT_NEAR(y[199], 1.0f, 0.02f); }
`,
    {
      func: 'iir',
      ret: null,
      args: [buf('x', 'f32', 'N', 'noise'), buf('y', 'f32', 'N', 'zeros', 'out'), val('n', 'i32', 'N')],
    },
  );

  cm(
    'cm_fft',
    'CMSIS: FFT 256 próbek rzeczywistych (arm_rfft_fast_f32)',
    'Widmo amplitudowe 256 próbek. Wersja C to prosta DFT O(N²) z tablicą cos/sin liczoną raz, CMSIS to FFT radix-8/4/2 z tablicami twiddle. Zwróć uwagę na rozmiar flash: ogólna arm_rfft_fast_init_f32 bez LTO dociąga tablice wszystkich długości (ok. 77 KiB), a z -flto albo z arm_rfft_fast_init_256_f32 zostają tylko potrzebne (ok. 2,4 KiB; tak samo z GCC 14 i clangiem 23). Uwaga: arm_rfft_fast_f32 nadpisuje bufor wejściowy.',
    `#include <stdint.h>
#include <math.h>
#define NFFT 256
static float cos_t[NFFT], sin_t[NFFT];
void spectrum(const float *x, float *mag, int n)
{
    static int ready;
    (void)n;
    if (!ready) {                                   /* tablica cos/sin liczona raz */
        for (int i = 0; i < NFFT; i++) {
            cos_t[i] = cosf(6.2831853f * (float)i / NFFT);
            sin_t[i] = -sinf(6.2831853f * (float)i / NFFT);
        }
        ready = 1;
    }
    for (int k = 0; k < NFFT / 2; k++) {           /* prosta DFT: N²/2 iloczynów zespolonych */
        float re = 0, im = 0;
        for (int t = 0; t < NFFT; t++) { int i = (k * t) % NFFT; re += x[t] * cos_t[i]; im += x[t] * sin_t[i]; }
        mag[k] = sqrtf(re * re + im * im);
    }
}
`,
    `#include "arm_math.h"
#define NFFT 256
void spectrum(const float *x, float *mag, int n)
{
    (void)n;
    static float tmp[NFFT], out[NFFT];
    arm_rfft_fast_instance_f32 S;
    arm_rfft_fast_init_f32(&S, NFFT);
    for (int i = 0; i < NFFT; i++) tmp[i] = x[i];      /* RFFT nadpisuje wejście */
    arm_rfft_fast_f32(&S, tmp, out, 0);
    out[1] = 0.0f;                                      /* out[1] = część rzeczywista prążka N/2 */
    arm_cmplx_mag_f32(out, mag, NFFT / 2);
}
`,
    `TEST(sinus_10) { static float x[256], m[128]; for (int i = 0; i < 256; i++) x[i] = sinf(6.2831853f * 10.0f * (float)i / 256.0f); spectrum(x, m, 256); EXPECT_NEAR(m[10], 128.0f, 0.5f); EXPECT_NEAR(m[20], 0.0f, 0.5f); }
`,
    {
      func: 'spectrum',
      ret: null,
      args: [buf('x', 'f32', 256, 'sine'), buf('mag', 'f32', 128, 'zeros', 'out'), val('n', 'i32', 256)],
    },
    // DFT O(N²) na M0 z soft-float to miliony instrukcji: jeden zestaw danych, żeby emulator zmieścił się w limicie
    { benchOpts: { sets: 1 } },
  );

  cm(
    'cm_sin',
    'CMSIS: szybki sinus (arm_sin_f32)',
    'arm_sin_f32 to tablica 512 punktów i interpolacja liniowa. Maksymalny błąd wynosi ok. 2·10⁻⁵ (zakładka Testy pokazuje różnicę względem sinf(); tolerancja wyjścia to 5·10⁻⁵). Porównaj czas z sinf() z biblioteki na kilku rdzeniach.',
    `#include <math.h>
void gen(const float *ph, float *y, int n)
{
    for (int i = 0; i < n; i++) y[i] = sinf(ph[i]);
}
`,
    `#include "arm_math.h"
void gen(const float *ph, float *y, int n)
{
    for (int i = 0; i < n; i++) y[i] = arm_sin_f32(ph[i]);
}
`,
    `TEST(punkty) { float p[3] = { 0.0f, 1.5707963f, 3.1415926f }, y[3]; gen(p, y, 3); EXPECT_NEAR(y[0], 0.0f, 2e-4f); EXPECT_NEAR(y[1], 1.0f, 2e-4f); EXPECT_NEAR(y[2], 0.0f, 2e-4f); }
`,
    {
      func: 'gen',
      ret: null,
      args: [
        buf('ph', 'f32', 'N', 'ramp'),
        Object.assign(buf('y', 'f32', 'N', 'zeros', 'out'), { tol: { kind: 'abs', value: 5e-5 } }),
        val('n', 'i32', 'N'),
      ],
    },
  );

  cm(
    'cm_q15',
    'CMSIS: q15 z nasyceniem (SIMD)',
    'Skalowanie i dodawanie wektorów q15 z nasyceniem. arm_scale_q15 czyta dwie próbki jednym odczytem 32-bitowym, nasyca (SSAT) i pakuje wynik (PKHBT), a arm_add_q15 dodaje dwie próbki naraz instrukcją QADD16. Na M0 i M3 (bez DSP) te same funkcje liczą każdą próbkę osobno.',
    `#include <stdint.h>
static int16_t sat16(int32_t v) { return v > 32767 ? 32767 : (v < -32768 ? -32768 : (int16_t)v); }
void mix(const int16_t *a, const int16_t *b, int16_t *y, int n)
{
    for (int i = 0; i < n; i++) {
        int32_t s = ((int32_t)a[i] * 24576) >> 15;            /* a * 0.75 */
        y[i] = sat16(s + b[i]);
    }
}
`,
    `#include "arm_math.h"
void mix(const int16_t *a, const int16_t *b, int16_t *y, int n)
{
    arm_scale_q15(a, 24576, 0, y, (uint32_t)n);              /* 0.75 w q15 */
    arm_add_q15(y, b, y, (uint32_t)n);                       /* QADD16: 2 próbki naraz */
}
`,
    `TEST(nasycenie) { int16_t a[2] = { 32767, -32768 }, b[2] = { 32767, -32768 }, y[2]; mix(a, b, y, 2); EXPECT_EQ(y[0], 32767); EXPECT_EQ(y[1], -32768); }
`,
    {
      func: 'mix',
      ret: null,
      args: [
        buf('a', 'i16', 'N', 'sine'),
        buf('b', 'i16', 'N', 'noise'),
        buf('y', 'i16', 'N', 'zeros', 'out'),
        val('n', 'i32', 'N'),
      ],
    },
  );

  cm(
    'cm_stats',
    'CMSIS: statystyka (średnia, RMS, maksimum)',
    'Wersja w C liczy średnią, RMS i maksimum w jednym przejściu po buforze. CMSIS robi trzy osobne przejścia (każda funkcja rozwija pętlę ×4, arm_max_f32 zwraca też indeks maksimum). Sprawdź, co wygrywa na którym rdzeniu: biblioteka nie zawsze jest szybsza od dobrze napisanej pętli. Na M55 z Helium arm_max_f32 przy kilku równych maksimach może zwrócić indeks innego wystąpienia niż pierwsze.',
    `#include <math.h>
void stats(const float *x, float *out, int n)
{
    float s = 0, q = 0, mx = x[0]; int imx = 0;
    for (int i = 0; i < n; i++) { s += x[i]; q += x[i] * x[i]; if (x[i] > mx) { mx = x[i]; imx = i; } }
    out[0] = s / n; out[1] = sqrtf(q / n); out[2] = mx; out[3] = (float)imx;
}
`,
    `#include "arm_math.h"
void stats(const float *x, float *out, int n)
{
    uint32_t imx;
    arm_mean_f32(x, (uint32_t)n, &out[0]);
    arm_rms_f32(x, (uint32_t)n, &out[1]);
    arm_max_f32(x, (uint32_t)n, &out[2], &imx);
    out[3] = (float)imx;
}
`,
    `TEST(proste) { float x[4] = { 1, 3, 2, 2 }, o[4]; stats(x, o, 4); EXPECT_NEAR(o[0], 2.0f, 1e-6f); EXPECT_NEAR(o[2], 3.0f, 0.0f); EXPECT_NEAR(o[3], 1.0f, 0.0f); }
`,
    {
      func: 'stats',
      ret: null,
      args: [buf('x', 'f32', 'N', 'noise'), buf('out', 'f32', 4, 'zeros', 'out'), val('n', 'i32', 'N')],
    },
  );

  cm(
    'cm_mat',
    'CMSIS: mnożenie macierzy 16×16',
    'Potrójna pętla w C kontra arm_mat_mult_f32. W ścieżce dla Cortex-M CMSIS rozwija pętlę iloczynu ×4 z jednym akumulatorem. Macierze w CMSIS to struktury z wymiarami (arm_matrix_instance_f32); funkcja sprawdza zgodność wymiarów tylko przy -DARM_MATH_MATRIX_CHECK.',
    `void matmul(const float *a, const float *b, float *c, int n)
{
    (void)n;
    for (int i = 0; i < 16; i++)
        for (int j = 0; j < 16; j++) {
            float s = 0;
            for (int k = 0; k < 16; k++) s += a[i * 16 + k] * b[k * 16 + j];
            c[i * 16 + j] = s;
        }
}
`,
    `#include "arm_math.h"
void matmul(const float *a, const float *b, float *c, int n)
{
    (void)n;
    arm_matrix_instance_f32 A, B, C;
    arm_mat_init_f32(&A, 16, 16, (float32_t *)a);
    arm_mat_init_f32(&B, 16, 16, (float32_t *)b);
    arm_mat_init_f32(&C, 16, 16, c);
    arm_mat_mult_f32(&A, &B, &C);
}
`,
    `TEST(jednostkowa) { static float a[256], e[256], c[256]; for (int i = 0; i < 256; i++) { a[i] = (float)i; e[i] = (i % 17 == 0) ? 1.0f : 0.0f; } matmul(a, e, c, 16); EXPECT_ARRAY_NEAR(c, a, 256, 1e-5f); }
`,
    {
      func: 'matmul',
      ret: null,
      args: [
        buf('a', 'f32', 256, 'noise'),
        buf('b', 'f32', 256, 'sine'),
        buf('c', 'f32', 256, 'zeros', 'out'),
        val('n', 'i32', 16),
      ],
    },
  );

  cm(
    'cm_pid',
    'CMSIS: PID oraz transformacje Clarke i Parka',
    'Pętla sterowania silnikiem (FOC) na jednej próbce: transformacja Clarke (prądy Ia, Ib → α/β), transformacja Parka (α/β → d/q) i regulator PID. arm_pid_f32 trzyma stan w strukturze i liczy w postaci przyrostowej (3 współczynniki A0, A1, A2).',
    `#include <math.h>
static float i1, i2, y1p;
float foc(const float *ia_ib, float theta, int n)
{
    (void)n;
    float ia = ia_ib[0], ib = ia_ib[1];
    float al = ia, be = 0.57735027f * ia + 1.15470054f * ib;         /* Clarke */
    float s = sinf(theta), c = cosf(theta);
    float q = -al * s + be * c;                                       /* Park: składowa q */
    float e = 1.0f - q;                                              /* PID przyrostowy */
    float y = y1p + (0.5f + 0.01f + 0.1f) * e - (0.5f + 2 * 0.1f) * i1 + 0.1f * i2;
    i2 = i1; i1 = e; y1p = y;
    return y;
}
`,
    `#include "arm_math.h"
static arm_pid_instance_f32 pid = { .Kp = 0.5f, .Ki = 0.01f, .Kd = 0.1f };
static int ready;
float foc(const float *ia_ib, float theta, int n)
{
    (void)n;
    if (!ready) { arm_pid_init_f32(&pid, 1); ready = 1; }
    float32_t al, be, d, q, s, c;
    arm_clarke_f32(ia_ib[0], ia_ib[1], &al, &be);
    arm_sin_cos_f32(theta * 57.29578f, &s, &c);                      /* kąt w stopniach */
    arm_park_f32(al, be, &d, &q, s, c);
    return arm_pid_f32(&pid, 1.0f - q);
}
`,
    `TEST(skonczony) { float x[2] = { 0.5f, -0.25f }; float y = foc(x, 0.3f, 1); EXPECT_TRUE(y == y); }
`,
    {
      func: 'foc',
      ret: 'f32',
      retC: 'float',
      args: [buf('ia_ib', 'f32', 2, 'sine'), val('theta', 'f32', '0.3'), val('n', 'i32', 1)],
    },
  );

  EX.push({
    id: 'irq',
    group: 'irq',
    preset: 'trzy',
    title: 'Przerwania: koszt ISR i wpływ na program główny',
    irq: {
      on: true,
      window: 'bench',
      lazyFp: true,
      compare: true,
      sources: [
        { handler: 'TIM2_IRQHandler', unit: 'hz', hz: 200000, period: 0, prio: 1, count: 0, jitter: 0, on: true },
        { handler: 'SysTick_Handler', unit: 'hz', hz: 1000, period: 0, prio: 15, count: 0, jitter: 0, on: true },
      ],
    },
    blurb:
      'Timer generuje przerwanie co 5 µs (200 kHz), a w tym czasie program główny liczy sumę kwadratów bufora. Wariant A filtruje próbkę w ISR na float (FPU w przerwaniu = leniwe odkładanie rejestrów S0–S15 i FPSCR). Wariant B w ISR tylko zapisuje próbkę do bufora, bez FPU (filtr musiałaby wtedy liczyć pętla główna; tu jej praca się nie zmienia). Zakładka Przerwania pokazuje opóźnienie, czas ISR, narzut wejścia/wyjścia i obciążenie CPU. Na M0 (48 MHz, float liczony programowo) procedura z wariantu A nie mieści się w 5 µs i aplikacja pokaże przeciążenie.',
    variants: [
      {
        id: 'A',
        name: 'Obliczenia w ISR (float)',
        files: [
          {
            name: 'kod.c',
            code: `#include <stdint.h>
volatile float last, acc;
volatile uint32_t ticks;
static float z1, z2;

void TIM2_IRQHandler(void)                 /* 200 kHz: biquad na każdej próbce */
{
    float x = last;
    float y = 0.2f * x + z1;
    z1 = 0.4f * x + 0.6f * y + z2;
    z2 = 0.2f * x - 0.2f * y;
    acc = y;
}
void SysTick_Handler(void) { ticks++; }

float praca(const float *x, int n)          /* program główny */
{
    float s = 0;
    for (int i = 0; i < n; i++) s += x[i] * x[i];
    return s;
}
`,
          },
        ],
      },
      {
        id: 'B',
        name: 'ISR tylko zbiera próbki',
        files: [
          {
            name: 'kod.c',
            code: `#include <stdint.h>
volatile float last, acc;
volatile uint32_t ticks, head;
static int32_t fifo[64];

void TIM2_IRQHandler(void)                 /* tylko zapis próbki do bufora, bez FPU (12345 zamiast odczytu z ADC) */
{
    fifo[head & 63] = 12345;
    head++;
}
void SysTick_Handler(void) { ticks++; }

float praca(const float *x, int n)
{
    float s = 0;
    for (int i = 0; i < n; i++) s += x[i] * x[i];
    return s;
}
`,
          },
        ],
      },
    ],
    tests: `TEST(praca) { float x[3] = { 1, 2, 3 }; EXPECT_NEAR(praca(x, 3), 14.0f, 1e-5f); }
`,
    bench: {
      v: 2,
      N: 1024,
      seed: 1,
      calls: [{ func: 'praca', ret: 'f32', retC: 'float', args: [buf('x', 'f32', 'N', 'sine'), val('n', 'i32', 'N')] }],
    },
  });

  const CONFIG_PRESETS = {
    standard: {
      name: 'Standard',
      list: [
        ['O0', false, 'hard'],
        ['O1', false, 'hard'],
        ['O2', false, 'hard'],
        ['Os', false, 'hard'],
        ['O3', false, 'hard'],
        ['Ofast', false, 'hard'],
        ['O2', true, 'hard'],
        ['Os', true, 'hard'],
        ['O3', true, 'hard'],
        ['Ofast', true, 'hard'],
        ['O2', false, 'soft'],
      ],
    },
    quick: {
      name: 'Szybkie',
      list: [
        ['O0', false, 'hard'],
        ['O2', false, 'hard'],
        ['O3', true, 'hard'],
        ['Ofast', true, 'hard'],
      ],
    },
    lto: {
      name: 'LTO tak/nie',
      list: [
        ['O2', false, 'hard'],
        ['O2', true, 'hard'],
        ['O3', false, 'hard'],
        ['O3', true, 'hard'],
        ['Os', false, 'hard'],
        ['Os', true, 'hard'],
      ],
    },
    fpu: {
      name: 'FPU kontra CPU',
      list: [
        ['O2', false, 'hard'],
        ['O2', false, 'soft'],
        ['Ofast', false, 'hard'],
        ['Ofast', false, 'soft'],
      ],
    },
    rdzenie: {
      name: 'Wszystkie rdzenie',
      cores: ['m0', 'm0p', 'm3', 'm4', 'm33', 'm7', 'm55'],
      list: [
        ['O2', false, 'hard'],
        ['O3', true, 'hard'],
      ],
    },
    trzy: {
      name: 'M0, M4F, M7',
      cores: ['m0', 'm4', 'm7'],
      list: [
        ['O2', false, 'hard'],
        ['O3', true, 'hard'],
      ],
    },
  };
  function hasFpu(core) {
    const T = CL.Timing.CORES[core || 'm4'];
    return !!(T && T.hasFPU);
  }
  function cfgId(opt, lto, fpu, flags, core) {
    core = core || 'm4';
    const f = hasFpu(core) ? (fpu === 'soft' ? '_soft' : fpu === 'softfp' ? '_softfp' : '') : '';
    return (
      (core !== 'm4' ? core + '_' : '') +
      opt +
      (lto ? '_lto' : '') +
      f +
      (flags ? '_' + CL.U.hash(flags).slice(0, 4) : '')
    );
  }
  function cfgLabel(c) {
    const T = CL.Timing.CORES[c.core || 'm4'] || CL.Timing.CORES.m4;
    const f = T.hasFPU ? (c.fpu === 'soft' ? ' soft-float' : c.fpu === 'softfp' ? ' softfp' : '') : '';
    return T.short + ' -' + c.opt + (c.lto ? ' -flto' : '') + f + (c.flags ? ' ' + c.flags : '');
  }
  function mkCfg(opt, lto, fpu, flags, core) {
    const c = { opt, lto, fpu, flags: flags || '', core: core || 'm4', on: true };
    c.id = cfgId(opt, lto, fpu, c.flags, c.core);
    c.label = cfgLabel(c);
    return c;
  }
  function presetConfigs(key, cores) {
    const P = CONFIG_PRESETS[key] || CONFIG_PRESETS.standard;
    const list = P.cores ? P.cores : cores && cores.length ? cores : ['m4'];
    const out = [],
      seen = new Set();
    for (const core of list)
      for (const [opt, lto, fpu] of P.list) {
        if (fpu === 'soft' && !hasFpu(core)) continue;
        const c = mkCfg(opt, lto, fpu, '', core);
        if (!seen.has(c.id)) {
          seen.add(c.id);
          out.push(c);
        }
      }
    return out;
  }

  /** Nazwa zestawu z liczbą konfiguracji, jaką naprawdę da dla wybranych rdzeni (M0 nie ma wersji soft-float,
   *  więc „Standard” to tam 10, a nie 11). */
  function presetLabel(key, cores) {
    const P = CONFIG_PRESETS[key] || CONFIG_PRESETS.standard;
    return `${P.name} (${presetConfigs(key, cores).length})`;
  }

  CL.Examples = {
    list: EX,
    presetLabel,
    byId: (id) => EX.find((e) => e.id === id),
    CONFIG_PRESETS,
    presetConfigs,
    cfgId,
    cfgLabel,
    mkCfg,
    hasFpu,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
