/* CortexLab: sterownik programu wzorca (tryb dokładności). Dołączany na końcu wygenerowanego cl_acc_host.c, który
 * definiuje CL_NIN, CL_NOUT i cl_call(in, out): wywołanie wzorca f0 dla jednej iteracji.
 *
 *   program info          → {"type": …, "mant": …, "cc": …}
 *   program run opis.txt  → statystyki błędu e = f1 − f0 dla iteracji [od, do)
 * Wynik (JSON) jest w wierszu zaczynającym się od @@CLACC@@, więc printf we wzorcu go nie psuje.
 *
 * Plik opisu (tekst): "od do", liczba grup wejść, ścieżka pliku wejść każdej grupy (CL_NIN liczb double na iterację),
 * liczba implementacji, dla każdej: ścieżka pliku wyników f1, wiersz "grupa bajty_wiersza", wiersz par "typ q" dla
 * każdego z CL_NOUT elementów; potem liczba histogramów i dla każdego wiersz "k e0 e1 lo hi przedziały" (elementy
 * [e0, e1) wspólnego wyjścia; k = −1: histogram każdej implementacji w tym samym zakresie, do nakładania;
 * k ≥ 0: tylko implementacja k, we własnym zakresie). Błąd liczony jest w cl_real; statystyki w long double. */
#ifndef CL_ACC_HOST_H
#define CL_ACC_HOST_H

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#if defined(_WIN32)
#  define cl_fseek _fseeki64
#else
#  define cl_fseek fseeko
#endif

/* liczba skończona w każdym typie zmiennoprzecinkowym (także __float128): inf − inf i NaN nie dają 0 */
#define CL_FINITE(x) ((x) == (x) && (x) - (x) == 0)

typedef struct {
  long long n, bad, imn, imx;
  long double mean, m2, mn, mx, sabs, se2, sr2;
} cl_st;

typedef struct {
  int k, e0, e1, bins;
  long double lo, hi;
} cl_hspec;

/* błąd e w przedziale histogramu p (c: liczności, potem pod zakresem i nad zakresem) */
static void cl_hadd(const cl_hspec *p, long long *c, long double e)
{
  if (e < p->lo) c[p->bins]++;
  else if (e > p->hi) c[p->bins + 1]++;
  else {
    long long b = (long long)((e - p->lo) / (p->hi - p->lo) * p->bins);
    if (b >= p->bins) b = p->bins - 1;
    if (b < 0) b = 0;
    c[b]++;
  }
}

static const int cl_tsize[10] = {4, 8, 1, 1, 2, 2, 4, 4, 8, 8};

static cl_real cl_conv(const unsigned char *p, int t, cl_real scale)
{
  switch (t) {
  case 0: { float v; memcpy(&v, p, 4); return (cl_real)v; }
  case 1: { double v; memcpy(&v, p, 8); return (cl_real)v; }
  case 2: return (cl_real)(int8_t)p[0] * scale;
  case 3: return (cl_real)p[0] * scale;
  case 4: { int16_t v; memcpy(&v, p, 2); return (cl_real)v * scale; }
  case 5: { uint16_t v; memcpy(&v, p, 2); return (cl_real)v * scale; }
  case 6: { int32_t v; memcpy(&v, p, 4); return (cl_real)v * scale; }
  case 7: { uint32_t v; memcpy(&v, p, 4); return (cl_real)v * scale; }
  case 8: { int64_t v; memcpy(&v, p, 8); return (cl_real)v * scale; }
  default: { uint64_t v; memcpy(&v, p, 8); return (cl_real)v * scale; }
  }
}

static int cl_fail(const char *msg, const char *arg)
{
  fprintf(stderr, "cl_acc: %s%s%s\n", msg, arg ? ": " : "", arg ? arg : "");
  return 2;
}

static char *cl_line(char *buf, int n, FILE *f)
{
  if (!fgets(buf, n, f)) return NULL;
  size_t k = strlen(buf);
  while (k && (buf[k - 1] == '\n' || buf[k - 1] == '\r')) buf[--k] = 0;
  return buf;
}

static void cl_num(long double v)
{
  if (v == v && v - v == 0) printf("%.21Lg", v);
  else printf("null");
}

static int cl_run(const char *desc)
{
  static char line[8192];
  FILE *d = fopen(desc, "r");
  if (!d) return cl_fail("nie mogę otworzyć opisu", desc);
  long long from = 0, to = 0;
  int ng = 0, ni = 0, nh = 0;
  if (!cl_line(line, sizeof line, d) || sscanf(line, "%lld %lld", &from, &to) != 2) return cl_fail("zły opis (od do)", 0);
  if (!cl_line(line, sizeof line, d) || sscanf(line, "%d", &ng) != 1 || ng < 1) return cl_fail("zły opis (grupy)", 0);
  FILE **gin = (FILE **)calloc((size_t)ng, sizeof(FILE *));
  cl_real **gout = (cl_real **)calloc((size_t)ng, sizeof(cl_real *));
  for (int g = 0; g < ng; g++) {
    if (!cl_line(line, sizeof line, d)) return cl_fail("zły opis (plik grupy)", 0);
    gin[g] = fopen(line, "rb");
    if (!gin[g]) return cl_fail("nie mogę otworzyć wejść", line);
    if (cl_fseek(gin[g], (long long)from * CL_NIN * 8, SEEK_SET)) return cl_fail("seek wejść", line);
    gout[g] = (cl_real *)calloc(CL_NOUT, sizeof(cl_real));
  }
  if (!cl_line(line, sizeof line, d) || sscanf(line, "%d", &ni) != 1 || ni < 1) return cl_fail("zły opis (implementacje)", 0);
  FILE **fin = (FILE **)calloc((size_t)ni, sizeof(FILE *));
  int *grp = (int *)calloc((size_t)ni, sizeof(int));
  long long *rowb = (long long *)calloc((size_t)ni, sizeof(long long));
  int *typ = (int *)calloc((size_t)ni * CL_NOUT, sizeof(int));
  long long *off = (long long *)calloc((size_t)ni * CL_NOUT, sizeof(long long));
  cl_real *scale = (cl_real *)calloc((size_t)ni * CL_NOUT, sizeof(cl_real));
  unsigned char **row = (unsigned char **)calloc((size_t)ni, sizeof(unsigned char *));
  for (int k = 0; k < ni; k++) {
    if (!cl_line(line, sizeof line, d)) return cl_fail("zły opis (plik wyników)", 0);
    fin[k] = fopen(line, "rb");
    if (!fin[k]) return cl_fail("nie mogę otworzyć wyników f1", line);
    if (fscanf(d, "%d %lld", &grp[k], &rowb[k]) != 2 || grp[k] < 0 || grp[k] >= ng || rowb[k] < 1)
      return cl_fail("zły opis (grupa, wiersz)", 0);
    long long o = 0;
    for (int j = 0; j < CL_NOUT; j++) {
      int t = 0, q = 0;
      if (fscanf(d, "%d %d", &t, &q) != 2 || t < 0 || t > 9 || q < 0 || q > 64) return cl_fail("zły opis (format)", 0);
      typ[k * CL_NOUT + j] = t;
      off[k * CL_NOUT + j] = o;
      o += cl_tsize[t];
      cl_real s = 1;
      for (int b = 0; b < q; b++) s /= 2;
      scale[k * CL_NOUT + j] = s;
    }
    if (o != rowb[k]) return cl_fail("wiersz wyników ma inną długość niż formaty wyjść", 0);
    row[k] = (unsigned char *)malloc((size_t)rowb[k]);
    if (cl_fseek(fin[k], (long long)from * rowb[k], SEEK_SET)) return cl_fail("seek wyników", 0);
    cl_line(line, sizeof line, d); /* koniec wiersza formatów */
  }
  if (cl_line(line, sizeof line, d)) sscanf(line, "%d", &nh);
  cl_hspec *hs = (cl_hspec *)calloc((size_t)(nh > 0 ? nh : 1), sizeof(cl_hspec));
  long long **hc = (long long **)calloc((size_t)(ni * (nh > 0 ? nh : 1)), sizeof(long long *));
  for (int h = 0; h < nh; h++) {
    if (!cl_line(line, sizeof line, d) ||
        sscanf(line, "%d %d %d %Lg %Lg %d", &hs[h].k, &hs[h].e0, &hs[h].e1, &hs[h].lo, &hs[h].hi, &hs[h].bins) != 6 ||
        hs[h].bins < 1 || hs[h].k < -1 || hs[h].k >= ni || hs[h].e0 < 0 || hs[h].e1 > CL_NOUT ||
        hs[h].e0 >= hs[h].e1 || !(hs[h].hi > hs[h].lo))
      return cl_fail("zły opis (histogram)", 0);
    for (int k = 0; k < ni; k++) hc[k * nh + h] = (long long *)calloc((size_t)hs[h].bins + 2, sizeof(long long));
  }
  fclose(d);
  /* histogramy elementu j: wspólny (hcom[j]) i własny implementacji k (hown[k·CL_NOUT + j]), −1: brak */
  int *hcom = (int *)malloc(sizeof(int) * CL_NOUT);
  int *hown = (int *)malloc(sizeof(int) * (size_t)(ni > 0 ? ni : 1) * CL_NOUT);
  for (int j = 0; j < CL_NOUT; j++) hcom[j] = -1;
  for (int j = 0; j < ni * CL_NOUT; j++) hown[j] = -1;
  for (int h = 0; h < nh; h++)
    for (int j = hs[h].e0; j < hs[h].e1; j++) {
      if (hs[h].k < 0) hcom[j] = h;
      else hown[hs[h].k * CL_NOUT + j] = h;
    }

  cl_st *st = (cl_st *)calloc((size_t)ni * CL_NOUT, sizeof(cl_st));
  static double in[CL_NIN];
  for (long long it = from; it < to; it++) {
    for (int g = 0; g < ng; g++) {
      if (fread(in, 8, CL_NIN, gin[g]) != CL_NIN) return cl_fail("za krótki plik wejść", 0);
      cl_call(in, gout[g]);
    }
    for (int k = 0; k < ni; k++) {
      if (fread(row[k], 1, (size_t)rowb[k], fin[k]) != (size_t)rowb[k]) return cl_fail("za krótki plik wyników f1", 0);
      const cl_real *ref = gout[grp[k]];
      for (int j = 0; j < CL_NOUT; j++) {
        const int kj = k * CL_NOUT + j;
        cl_st *s = &st[kj];
        cl_real v = cl_conv(row[k] + off[kj], typ[kj], scale[kj]);
        cl_real r = ref[j];
        if (!CL_FINITE(v) || !CL_FINITE(r)) {
          s->bad++;
          continue;
        }
        long double e = (long double)(v - r);
        long double rl = (long double)r;
        s->n++;
        long double dl = e - s->mean;
        s->mean += dl / (long double)s->n;
        s->m2 += dl * (e - s->mean);
        if (s->n == 1 || e < s->mn) { s->mn = e; s->imn = it; }
        if (s->n == 1 || e > s->mx) { s->mx = e; s->imx = it; }
        s->sabs += e < 0 ? -e : e;
        s->se2 += e * e;
        s->sr2 += rl * rl;
        if (hcom[j] >= 0) cl_hadd(&hs[hcom[j]], hc[k * nh + hcom[j]], e);
        if (hown[kj] >= 0) cl_hadd(&hs[hown[kj]], hc[k * nh + hown[kj]], e);
      }
    }
  }
  printf("\n@@CLACC@@{\"from\":%lld,\"to\":%lld,\"impls\":[", from, to);
  for (int k = 0; k < ni; k++) {
    printf("%s{\"el\":[", k ? "," : "");
    for (int j = 0; j < CL_NOUT; j++) {
      const cl_st *s = &st[k * CL_NOUT + j];
      printf("%s[%lld,%lld,", j ? "," : "", s->n, s->bad);
      cl_num(s->mean);
      putchar(',');
      cl_num(s->m2);
      putchar(',');
      cl_num(s->n ? s->mn : 0);
      printf(",%lld,", s->imn);
      cl_num(s->n ? s->mx : 0);
      printf(",%lld,", s->imx);
      cl_num(s->sabs);
      putchar(',');
      cl_num(s->se2);
      putchar(',');
      cl_num(s->sr2);
      putchar(']');
    }
    printf("],\"hist\":[");
    for (int h = 0; h < nh; h++) {
      printf("%s[", h ? "," : "");
      const long long *c = hc[k * nh + h];
      for (int b = 0; b < hs[h].bins + 2; b++) printf("%s%lld", b ? "," : "", c[b]);
      putchar(']');
    }
    printf("]}");
  }
  printf("]}\n");
  return 0;
}

int main(int argc, char **argv)
{
  if (argc >= 2 && !strcmp(argv[1], "info")) {
#ifdef __VERSION__
    const char *cc = __VERSION__;
#else
    const char *cc = "?";
#endif
    printf("\n@@CLACC@@{\"type\":\"%s\",\"mant\":%d,\"cc\":\"", CL_REAL_NAME, (int)CL_REAL_MANT);
    for (const char *p = cc; *p; p++)
      if (*p != '"' && *p != '\\' && (unsigned char)*p >= 32) putchar(*p);
    printf("\"}\n");
    return 0;
  }
  if (argc >= 3 && !strcmp(argv[1], "run")) return cl_run(argv[2]);
  return cl_fail("użycie: program info | program run opis.txt", 0);
}

#endif
