'use strict';
// Liczby i porównania z opisów przykładów (ui/js/app/examples.js) sprawdzone na gotowych buildach z demo_data.js
// (clang, te same konfiguracje co przykład). Oczekiwanie pochodzi z tekstu przykładu, wynik z emulatora: jeśli po
// regeneracji demo albo zmianie opisu przestaną się zgadzać, któryś z nich jest nieprawdziwy.
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/examples.js', 'demo_data.js']);

const EX = (id) => CL.Examples.byId(id);
const elfOf = (ex, key) => CL.ELF.parseELF(zlib.gunzipSync(Buffer.from(CL.DEMO.examples[ex].builds[key], 'base64')));
const coreOf = (key) => (key.split('|')[1].match(/^(m0p|m0|m33|m3|m4|m55|m7)(?=_|$)/) || [])[1] || 'm4';
const cache = new Map();
function run(ex, key, extra) {
  const id = ex + ' ' + key;
  if (!extra && cache.has(id)) return cache.get(id);
  const r = CL.Machine.run(elfOf(ex, key), Object.assign({ maxIns: 40e6, core: CL.Timing.CORES[coreOf(key)] }, extra));
  if (!extra) cache.set(id, r);
  return r;
}
const cycles = (ex, key) => {
  const r = run(ex, key);
  assert.ok(r.ok, `${ex} ${key}: ${JSON.stringify(r.halted)}`);
  return r.benches[0].cycles;
};
/** Klucze buildów przykładu w demo dla wariantu v i rdzenia core ('m4' = bez prefiksu). */
const keysFor = (ex, v, core) =>
  Object.keys(CL.DEMO.examples[ex].builds).filter((k) => k.startsWith(v + '|') && coreOf(k) === core);

test('cm_biquad: wersja w C szybsza na M0 i M4F, na M7 wygrywa CMSIS (jak w opisie)', () => {
  const ex = 'cm_biquad';
  assert.match(EX(ex).blurb, /na M0, M3 i M4F jest szybsza, a na M7 wygrywa CMSIS/);
  for (const core of ['m0', 'm3', 'm4', 'm7']) {
    const keys = keysFor(ex, 'A', core);
    if (core !== 'm3') assert.ok(keys.length, `${ex}: brak buildów ${core} w demo`);
    for (const ka of keys) {
      const kb = 'B|' + ka.split('|')[1];
      const a = cycles(ex, ka),
        b = cycles(ex, kb);
      if (core === 'm7') assert.ok(b < a, `${ex} ${ka}: CMSIS ${b} cykli, C ${a}`);
      else assert.ok(a < b, `${ex} ${ka}: C ${a} cykli, CMSIS ${b}`);
    }
  }
});

test('cm_dot: zysk CMSIS na M4F i M7 od kilku do ok. 30 %, na M0 prawie żaden, wynik jak w zwykłej pętli', () => {
  const ex = 'cm_dot';
  const t = EX(ex).blurb;
  assert.match(t, /na M4F i M7 zysk wynosi od kilku do ok\. 30 %/);
  assert.match(t, /na M0 \(float liczony programowo\) prawie żaden/);
  assert.match(t, /kolejność działań i wynik są takie jak w zwykłej pętli/);
  for (const core of ['m0', 'm4', 'm7']) {
    const keys = keysFor(ex, 'A', core);
    assert.ok(keys.length, `${ex}: brak buildów ${core} w demo`);
    for (const ka of keys) {
      const kb = 'B|' + ka.split('|')[1];
      const gain = cycles(ex, ka) / cycles(ex, kb) - 1;
      if (core === 'm0') assert.ok(Math.abs(gain) < 0.05, `${ex} ${ka}: zysk ${(100 * gain).toFixed(1)} %`);
      else assert.ok(gain >= 0.02 && gain <= 0.35, `${ex} ${ka}: zysk ${(100 * gain).toFixed(1)} %`);
      // ta sama kolejność działań: te same bity wyniku (wyjątek z opisu dotyczy tylko M55 z Helium)
      assert.deepEqual(run(ex, kb).outputs, run(ex, ka).outputs, `${ex} ${ka}: wynik CMSIS inny niż pętli`);
    }
  }
});

test('q15: z clangiem na M0 oba warianty mają podobny czas i odczyt dwóch próbek to dwa LDRH, bez memcpy', () => {
  const ex = 'q15';
  const t = EX(ex).blurb;
  assert.match(t, /Na M0 z GCC wariant B wychodzi kilka razy wolniejszy/);
  assert.match(t, /Clang czyta wtedy dwie połówki \(LDRH\) i oba warianty mają podobny czas/);
  const keys = keysFor(ex, 'A', 'm0');
  assert.ok(keys.length, `${ex}: brak buildów M0 w demo`);
  for (const ka of keys) {
    const kb = 'B|' + ka.split('|')[1];
    const r = cycles(ex, kb) / cycles(ex, ka);
    assert.ok(r > 0.75 && r < 1.33, `${ex} ${kb}: ${r.toFixed(2)}× czasu wariantu A`);
    const prof = run(ex, kb).benches[0].profile;
    assert.ok(
      prof.some((p) => p.name === 'dot_q15'),
      `${ex} ${kb}: brak dot_q15 w profilu`,
    );
    assert.ok(!prof.some((p) => p.name === 'memcpy'), `${ex} ${kb}: mierzona funkcja woła memcpy`);
  }
});

test('cm_fft: tablice FFT bez LTO ok. 77 KiB, z -flto ok. 2,4 KiB (M0, M4F, M7)', () => {
  const ex = 'cm_fft';
  const t = EX(ex).blurb;
  const big = Number(t.match(/wszystkich długości \(ok\. (\d+) KiB\)/)[1]);
  const small = Number(t.match(/tylko potrzebne \(ok\. (\d+,\d) KiB/)[1].replace(',', '.'));
  const tables = (key) =>
    elfOf(ex, key)
      .symbols.filter((s) => s.type === 1 && /^(twiddleCoef|armBitRevIndexTable)/.test(s.name))
      .reduce((n, s) => n + s.size, 0) / 1024;
  for (const core of ['m0', 'm4', 'm7']) {
    const keys = keysFor(ex, 'B', core);
    assert.ok(keys.length, `${ex}: brak buildów ${core} w demo`);
    for (const key of keys) {
      const kib = tables(key);
      const want = /lto/.test(key) ? small : big;
      assert.ok(Math.abs(kib - want) <= 0.05 * want, `${ex} ${key}: tablice ${kib.toFixed(2)} KiB, opis ${want} KiB`);
    }
  }
});

test('cm_sin: największa różnica arm_sin_f32 względem sinf() ok. 2·10⁻⁵, w tolerancji wyjścia', () => {
  const ex = 'cm_sin';
  const t = EX(ex).blurb;
  assert.match(t, /tablica 512 punktów i interpolacja liniowa\. Maksymalny błąd wynosi ok\. 2·10⁻⁵/);
  // interpolacja liniowa co h = 2π/512: błąd ≤ h²/8 · max|sin''| = 1,88e-5 (plus zaokrąglenia float)
  const h = (2 * Math.PI) / 512;
  assert.ok(Math.abs((h * h) / 8 - 2e-5) < 0.25e-5);
  const a = run(ex, 'A|O2').outputs,
    b = run(ex, 'B|O2').outputs;
  let worst = 0;
  for (const o of b) {
    const r = a.find((x) => x.name === o.name);
    o.values.forEach((v, i) => (worst = Math.max(worst, Math.abs(v - r.values[i]))));
  }
  assert.ok(worst > 1e-5 && worst < 2.5e-5, `największa różnica ${worst}`);
});

test('irq: na M0 przy 48 MHz procedura z wariantu A nie mieści się w 5 µs (przeciążenie), wariant B tak', () => {
  const ex = 'irq';
  const e = EX(ex);
  assert.match(e.blurb, /co 5 µs \(200 kHz\)/);
  assert.match(e.blurb, /Na M0 \(48 MHz, float liczony programowo\) procedura z wariantu A nie mieści się w 5 µs/);
  const tim = e.irq.sources.find((s) => s.handler === 'TIM2_IRQHandler');
  assert.equal(tim.hz, 200000);
  const core = CL.Timing.CORES.m0;
  assert.equal(core.clockMHz, 48);
  const irq = {
    sources: e.irq.sources.map((s) => ({
      handler: s.handler,
      period: Math.round((core.clockMHz * 1e6) / s.hz),
      prio: s.prio,
    })),
    window: e.irq.window,
    lazyFp: e.irq.lazyFp,
  };
  for (const key of keysFor(ex, 'A', 'm0')) {
    const r = run(ex, key, { irq });
    assert.ok(!r.ok && r.irq && r.irq.overload, `${key}: oczekiwane przeciążenie`);
  }
  for (const key of keysFor(ex, 'B', 'm0')) {
    const r = run(ex, key, { irq });
    assert.ok(r.ok && !r.irq.overload, `${key}: ISR wariantu B powinna się mieścić`);
  }
});

test('double: wariant A woła programowe __aeabi_dmul i __aeabi_dadd (opis przykładu)', () => {
  const ex = 'double';
  assert.match(EX(ex).blurb, /np\. __aeabi_dmul i __aeabi_dadd/);
  for (const key of ['A|O2', 'A|O3_lto']) {
    const names = new Set(elfOf(ex, key).symbols.map((s) => s.name));
    for (const n of ['__aeabi_dmul', '__aeabi_dadd']) assert.ok(names.has(n), `${key}: brak ${n}`);
  }
  const names = new Set(elfOf(ex, 'B|O2').symbols.map((s) => s.name));
  assert.ok(!names.has('__aeabi_dmul'), 'B|O2: float bez double');
});

test('lto: z -flto zmienna filter_mode znika, a test z zapisem z zewnątrz nie przechodzi', () => {
  const ex = 'lto';
  assert.match(EX(ex).blurb, /Usuwa gałąź, a zwykle i samą zmienną/);
  const lto = Object.keys(CL.DEMO.examples[ex].builds).filter((k) => k.startsWith('A|') && /lto/.test(k));
  assert.ok(lto.length);
  for (const key of lto) {
    assert.ok(!elfOf(ex, key).symbols.some((s) => s.name === 'filter_mode'), `${key}: filter_mode została`);
    const r = run(ex, key);
    assert.ok(
      r.tests.some((t) => t.name === 'tryb_ustawiony_z_zewnatrz' && !t.pass),
      key,
    );
  }
  assert.ok(
    elfOf(ex, 'A|O2').symbols.some((s) => s.name === 'filter_mode'),
    'bez LTO zmienna zostaje',
  );
});

test('clone: z clangiem i -O3 flash z -flto rośnie, a czas maleje', () => {
  const ex = 'clone';
  assert.match(EX(ex).blurb, /z clangiem 23 i -O3 rośnie/);
  const flash = (key) =>
    elfOf(ex, key)
      .symbols.filter((s) => s.type === 2 && s.size > 0)
      .reduce((n, s) => n + s.size, 0);
  assert.ok(flash('A|O3_lto') > flash('A|O3'), 'kod funkcji z -O3 -flto większy niż z -O3');
  for (const [a, b] of [
    ['A|O2', 'A|O2_lto'],
    ['A|O3', 'A|O3_lto'],
    ['A|Os', 'A|Os_lto'],
  ])
    assert.ok(cycles(ex, b) < cycles(ex, a), `${b} szybciej niż ${a}`);
});
