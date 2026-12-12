'use strict';
// Wydajność bez zmiany wyników (4.0): parametry modelu czasu jako zwykły obiekt (szybki dostęp), bardzo wiele pomiarów
// jednego benchmarku, profil funkcji po skrócie w pętli instrukcji, błędy sieci przy rozmowie z helperem.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync, spawnSync } = require('child_process');
const { CL, load } = require('./helpers.js');

load(['app/util.js', 'app/runner.js', 'demo_data.js']);
const R = CL.Runner,
  TM = CL.Timing;
const HAVE_LLD = ['llvm-mc', 'ld.lld'].every((c) => spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0);

/** ELF z kodu asemblera Thumb (tablica wektorów: domyślnie tylko SP i _start). */
function linkElf(asm, vec) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-v4perf-'));
  const file = (n) => path.join(dir, n);
  try {
    fs.writeFileSync(
      file('a.s'),
      `.syntax unified\n.thumb\n.section .isr_vector,"a"\n${vec || '.word 0x20001000\n.word _start'}\n.text\n${asm}\n`,
    );
    fs.writeFileSync(
      file('a.ld'),
      'SECTIONS { . = 0x08000000; .isr_vector : { KEEP(*(.isr_vector)) } .text : { *(.text*) } .rodata : { *(.rodata*) } . = 0x20000000; .bss (NOLOAD) : { *(.bss*) } }',
    );
    execFileSync('llvm-mc', ['-triple=thumbv7em-none-eabi', '-filetype=obj', '-o', file('a.o'), file('a.s')]);
    execFileSync('ld.lld', ['-T', file('a.ld'), '-e', '_start', '-o', file('a.elf'), file('a.o')]);
    return new Uint8Array(fs.readFileSync(file('a.elf')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('Timer: the core parameters are a plain copy (same values, the core table untouched)', () => {
  for (const id of Object.keys(TM.CORES)) {
    const own = Object.assign({}, TM.CORES[id], { clockMHz: 99, mem: { ws: 7 } });
    const t = new TM.Timer(own);
    const want = Object.assign({}, TM.CORES[id], own);
    want.mem = Object.assign({}, TM.CORES[id].mem, own.mem);
    assert.deepEqual(t.p, want, id);
    assert.notEqual(t.p, own);
    assert.notEqual(t.p.mem, TM.CORES[id].mem);
    assert.equal(TM.CORES[id].mem.ws === 7, false, 'CORES unchanged');
    // dwa timery tego samego rdzenia nie dzielą obiektu parametrów
    const u = new TM.Timer(TM.CORES[id]);
    u.p.clockMHz = 1;
    assert.notEqual(new TM.Timer(TM.CORES[id]).p.clockMHz, 1);
  }
});

test('groupBenches: 200 000 measurements of one benchmark (no argument limit of Math.min)', () => {
  const benches = [];
  for (let i = 0; i < 200000; i++)
    benches.push({ id: 0, name: 'f', cycles: 100 + (i % 7), ins: 50, irqIns: 0, nonPipe: 300, ideal: 50, reasons: {} });
  const run = R.groupBenches({ benches });
  const b = run.benches[0];
  assert.equal(b.kind, 'repeat');
  assert.equal(b.reps, 200000);
  assert.deepEqual([b.min, b.max], [100, 106]);
  let total = 0;
  for (const x of benches) total += x.cycles;
  assert.equal(b.total, total);
  assert.equal(b.avg, total / 200000);
});

// pętla z oknem pomiaru wokół wywołania f (BL), dwa poziomy wywołań, wyjście f64 i wywołanie warunkowe w bloku IT
const WIN_ASM = (n) => `
.global _start
.type _start,%function
_start:
  ldr r4, =${n}
1:
  movs r0, #1
  ldr r1, =name
  bkpt #0x10
  movs r0, #3
  bl f
  movs r0, #1
  bkpt #0x11
  cmp r4, #2
  it eq
  bleq g
  subs r4, r4, #1
  bne 1b
  ldr r0, =oname
  ldr r1, =vals
  movs r2, #3
  movs r3, #4
  bkpt #0x50
  movs r0, #0
  bkpt #0
  .ltorg
.size _start, .-_start
.global f
.type f,%function
f:
  push {lr}
  adds r0, r0, #1
  bl g
  pop {pc}
.size f, .-f
.global g
.type g,%function
g:
  muls r0, r0, r0
  bx lr
.size g, .-g
.section .rodata
name: .asciz "f"
oname: .asciz "y"
.balign 8
vals: .double 1.5, -0.1, 6.02e23
`;

test(
  'Machine.run: profile, calls and many benchmark windows; f64 outputs',
  { skip: !HAVE_LLD && 'llvm-mc or ld.lld not available' },
  () => {
    const n = 300;
    const res = R.analyze(linkElf(WIN_ASM(n)), TM.CORES.m4, null);
    assert.equal(res.error, null);
    const run = res.run;
    assert.equal(run.benchRuns.length, n);
    const b = run.benches[0];
    assert.equal(b.kind, 'repeat');
    assert.equal(b.scope, 'call');
    assert.equal(b.calls, 1);
    // zakres wywołania: f (push, adds, bl, pop) i g (muls, bx lr)
    assert.equal(b.ins, 6);
    assert.deepEqual(b.profile.map((x) => x.name).sort(), ['f', 'g']);
    const self = b.profile.reduce((s, x) => s + x.self, 0);
    assert.equal(self + (b.irq || 0) + (b.idle || 0), b.cycles);
    const fn = (name) => run.funcs.find((x) => x.name === name);
    assert.equal(fn('f').calls, n);
    assert.equal(fn('g').calls, n + 1, 'n calls from f and one BLEQ in the IT block');
    assert.ok(fn('f').incl > fn('f').self && fn('f').incl >= fn('g').incl - fn('g').self);
    assert.deepEqual(run.outputs, [{ name: 'y', type: 'f64', values: [1.5, -0.1, 6.02e23] }]);
  },
);

// tablica wektorów jak w runtime/cl_startup.c: wyjątki bez procedury idą do Default_Handler (BK.FAULT z kodem 1),
// HardFault_Handler zgłasza kod 3; IRQ2 (wyjątek 18) ma własną procedurę
const IRQ_VEC = `
.word 0x20001000
.word _start
.word Default_Handler
.word HardFault_Handler
.word Default_Handler, Default_Handler, Default_Handler, 0, 0, 0, 0
.word Default_Handler, Default_Handler, 0, Default_Handler, Default_Handler
.word Default_Handler, Default_Handler, TIM2_IRQHandler, Default_Handler`;
const IRQ_ASM = (body) => `
.global _start
.type _start,%function
_start:
  movs r0, #1
  ldr r1, =name
  bkpt #0x10
${body}
  ldr r4, =2000
1:
  subs r4, r4, #1
  bne 1b
  movs r0, #1
  bkpt #0x11
  movs r0, #0
  bkpt #0
  .ltorg
.size _start, .-_start
.global Default_Handler
.type Default_Handler,%function
Default_Handler:
  movs r0, #1
  bkpt #1
  b .
.size Default_Handler, .-Default_Handler
.global HardFault_Handler
.type HardFault_Handler,%function
HardFault_Handler:
  movs r0, #3
  bkpt #1
  b .
.size HardFault_Handler, .-HardFault_Handler
.global TIM2_IRQHandler
.type TIM2_IRQHandler,%function
TIM2_IRQHandler:
  bx lr
.size TIM2_IRQHandler, .-TIM2_IRQHandler
.section .rodata
name: .asciz "f"
`;

test(
  'interrupt without a handler: the exception is named (IPSR), HardFault only for a real fault',
  { skip: !HAVE_LLD && 'llvm-mc or ld.lld not available' },
  () => {
    const elf = linkElf(IRQ_ASM(''), IRQ_VEC);
    const an = (sources) => R.analyze(elf, TM.CORES.m4, sources ? { irq: { sources } } : null);
    // źródło dodane w zakładce Przerwania, programu bez SysTick_Handler
    let r = an([{ num: 15, handler: 'SysTick_Handler', period: 300 }]);
    assert.equal(r.run.halted.kind, 'fault');
    assert.equal(r.run.halted.exc, 15);
    assert.equal(
      r.error,
      'Przerwanie bez procedury obsługi (Default_Handler): SysTick_Handler. Dodaj tę procedurę w kodzie albo usuń źródło w zakładce Przerwania.',
    );
    assert.doesNotMatch(r.error, /HardFault/);
    // przerwanie zewnętrzne bez nazwy procedury: numer IRQ i wyjątku
    r = an([{ num: 19, period: 300 }]);
    assert.equal(r.run.halted.exc, 19);
    assert.match(r.error, /: IRQn 3 \(wyjątek 19\)\. Dodaj tę procedurę w kodzie albo nie włączaj tego przerwania\.$/);
    // procedura jest: program kończy się normalnie
    r = an([{ num: 18, handler: 'TIM2_IRQHandler', period: 300 }]);
    assert.equal(r.error, null);
    assert.ok(r.run.benches[0].irq > 0);
    // prawdziwy HardFault (kod 3) i Default_Handler wywołany poza przerwaniem
    r = R.analyze(linkElf(IRQ_ASM('  movs r0, #3\n  bkpt #1'), IRQ_VEC), TM.CORES.m4, null);
    assert.equal(r.error, 'HardFault (kod 3)');
    assert.equal(r.run.halted.exc, undefined);
    r = R.analyze(linkElf(IRQ_ASM('  movs r0, #1\n  bkpt #1'), IRQ_VEC), TM.CORES.m4, null);
    assert.match(r.error, /poza przerwaniem/);
  },
);

test(
  'a program that needs more memory than the emulator holds: a Polish message, not a RangeError',
  { skip: !HAVE_LLD && 'llvm-mc or ld.lld not available' },
  () => {
    // 300 MiB w .bss: elf.js przepuszcza (do 512 MB na obszar), buildMemory zatrzymuje przed alokacją
    const asm =
      '.global _start\n.type _start,%function\n_start:\n  movs r0, #0\n  bkpt #0\n.section .bss\n.space 0x12C00000';
    const r = R.analyze(linkElf(asm), TM.CORES.m4, null);
    assert.equal(r.run, null);
    assert.match(r.error, /^Program potrzebuje 30\d MiB pamięci .* najwyżej 256 MiB\. Zmniejsz bufory statyczne/);
  },
);

test('pipeline trace of the analysed run: the same rows in the worker form (pack/unpack)', () => {
  const bytes = new Uint8Array(zlib.gunzipSync(Buffer.from(CL.DEMO.examples.fir.builds['A|O2'], 'base64')));
  const a = R.analyze(bytes, TM.CORES.m4, null);
  const b = a.run.benches[0];
  const t = R.traceSpan(a.elf, TM.CORES.m4, { bench: b.id, run: b.repIndex, scope: b.scope, limit: 5000 }).trace;
  assert.ok(t && t.n > 0);
  const p = t.pack();
  const u = CL.Machine.TraceBuf.unpack(globalThis.structuredClone(p.o, { transfer: p.transfer }));
  assert.equal(u.n, t.n);
  for (let i = 0; i < t.n; i += 97) {
    const x = t.get(i),
      y = u.get(i);
    assert.deepEqual([y.a, y.s, y.st, y.ex, y.bp, y.c, y.why, y.d], [x.a, x.s, x.st, x.ex, x.bp, x.c, x.why, x.d]);
    assert.equal(y.ins.mn, x.ins.mn);
  }
});

// ---- helper: błędy sieci
function withFetch(fake, fn) {
  const old = globalThis.fetch,
    sleep = CL.U.sleep;
  globalThis.fetch = fake;
  CL.U.sleep = () => Promise.resolve();
  return fn().finally(() => {
    globalThis.fetch = old;
    CL.U.sleep = sleep;
  });
}
const json = (o, status) => ({ ok: !status || status < 400, status: status || 200, json: async () => o });
const netDown = () => Promise.reject(new TypeError('Failed to fetch'));

test('helper: a network error says how to fix it, a lost poll of a running job is retried', async () => {
  await withFetch(netDown, async () => {
    await assert.rejects(R.api('/api/status'), (e) => e.net === true && e.message === R.NET_ERROR);
  });
  // dwa chwilowe błędy w trakcie zadania: czekanie trwa dalej
  let n = 0;
  const states = [];
  await withFetch(
    () => {
      n++;
      if (n === 2 || n === 3) return netDown();
      return Promise.resolve(json(n < 5 ? { state: 'running', done: n } : { state: 'done', result: 7 }));
    },
    async () => {
      const j = await R.waitJob('x', (s) => states.push(s.state));
      assert.equal(j.result, 7);
    },
  );
  assert.deepEqual(states, ['running', 'running', 'done']);
  // helper nie wraca: po R.JOB_RETRIES próbach błąd z poradą
  n = 0;
  await withFetch(
    () => {
      n++;
      return n === 1 ? Promise.resolve(json({ state: 'running' })) : netDown();
    },
    async () => {
      await assert.rejects(R.waitJob('x'), (e) => e.message === R.NET_ERROR);
    },
  );
  assert.equal(n, 2 + R.JOB_RETRIES);
  // błąd zgłoszony przez helper (np. nieznane zadanie) nie jest powtarzany
  n = 0;
  await withFetch(
    () => {
      n++;
      return Promise.resolve(json({ error: 'Nieznane zadanie' }, 404));
    },
    async () => {
      await assert.rejects(R.waitJob('x'), /Nieznane zadanie/);
    },
  );
  assert.equal(n, 1);
  // odpowiedź, która nie jest JSON-em
  await withFetch(
    () =>
      Promise.resolve({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError('x');
        },
      }),
    async () => {
      await assert.rejects(R.api('/api/status'), /Niepoprawna odpowiedź helpera \(HTTP 502\)/);
    },
  );
});

test('helper: ELF files of a build are fetched together and keep their builds', async () => {
  const urls = [];
  await withFetch(
    (url) => {
      urls.push(url);
      if (url.endsWith('/api/build/fragment')) return Promise.resolve(json({ id: 'j1' }));
      if (url.endsWith('/api/jobs/j1'))
        return Promise.resolve(
          json({
            state: 'done',
            result: {
              toolchain: { kind: 'gcc' },
              builds: [
                { variant: 'A', config: 'O2', ok: true, elf: '/api/files/j1/a.elf' },
                { variant: 'A', config: 'O0', ok: false, log: 'błąd' },
                { variant: 'B', config: 'O2', ok: true, elf: '/api/files/j1/b.elf' },
              ],
            },
          }),
        );
      const tag = url.endsWith('a.elf') ? 1 : 2;
      return Promise.resolve({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array([tag]).buffer });
    },
    async () => {
      const r = await R.buildFragment([{ id: 'A' }], [{ id: 'O2' }], 'gcc:x');
      assert.deepEqual(
        r.builds.map((b) => (b.bytes ? b.bytes[0] : null)),
        [1, null, 2],
      );
    },
  );
  assert.equal(urls.filter((u) => u.includes('/api/files/')).length, 2);
});

test('helper: a helper that never answers /api/status does not block the start (offline after R.PROBE_MS)', async () => {
  const hadLoc = Object.prototype.hasOwnProperty.call(globalThis, 'location');
  const oldLoc = globalThis.location,
    oldMs = R.PROBE_MS;
  Object.defineProperty(globalThis, 'location', { configurable: true, writable: true, value: { protocol: 'http:' } });
  R.PROBE_MS = 30;
  try {
    const t0 = Date.now();
    await withFetch(
      (url, init) =>
        new Promise((resolve, reject) => {
          init.signal.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          );
        }),
      async () => {
        const h = await R.probe();
        assert.equal(h.online, false);
        assert.equal(h.status, null);
      },
    );
    assert.ok(Date.now() - t0 < 5000);
    // helper, który odpowiada: online
    await withFetch(
      () => Promise.resolve(json({ ok: true, version: 'x' })),
      async () => {
        assert.equal((await R.probe()).online, true);
      },
    );
  } finally {
    R.PROBE_MS = oldMs;
    if (hadLoc) globalThis.location = oldLoc;
    else delete globalThis.location;
  }
});

// ---- R.analyzeAsync: pula wątków z prawdziwym skryptem wątku (js/app/trace_worker.js) w atrapie Worker
const vm = require('vm');
const { setTimeout } = require('timers');
const { performance } = require('perf_hooks');
const demoElf = (ex, key) => new Uint8Array(zlib.gunzipSync(Buffer.from(CL.DEMO.examples[ex].builds[key], 'base64')));
const IRQ_OPTS = {
  irq: {
    window: 'bench',
    lazyFp: true,
    sources: [
      { handler: 'TIM2_IRQHandler', period: 840, prio: 1 },
      { handler: 'SysTick_Handler', period: 168000, prio: 15 },
    ],
  },
};
/** Wynik bez czasu przebiegu (wallMs), z Map jako tablicą: porównanie razem z kolejnością kluczy. */
function plain(r) {
  return JSON.stringify(r, (k, v) => (k === 'wallMs' ? undefined : v instanceof Map ? [...v] : v));
}
function sameResult(a, b) {
  for (const r of [a, b]) {
    if (r.run) r.run.wallMs = 0;
    // podręczne dane emulatora w ELF-ie (np. _fidx, indeks funkcji z domknięciem) nie są częścią wyniku
    r.elf = Object.fromEntries(Object.entries(r.elf).filter(([k]) => !k.startsWith('_')));
  }
  assert.deepStrictEqual(b, a); // także prototypy: wynik z wątku to zwykłe dane
  assert.equal(plain(b), plain(a));
}
const FW = { made: 0, active: 0, max: 0, fail: false };
class FakeWorker {
  constructor(url) {
    assert.match(url, /app\/trace_worker\.js$/);
    FW.made++;
    const self = {
      CL,
      importScripts() {},
      postMessage: (d) => {
        const data = globalThis.structuredClone(d);
        setTimeout(() => {
          FW.active--;
          if (!this.dead) this.onmessage({ data });
        }, 0);
      },
    };
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'ui', 'js', 'app', 'trace_worker.js'), 'utf8');
    vm.runInNewContext(src, { self, performance, Uint8Array, String });
    this.self = self;
  }
  postMessage(msg) {
    const data = globalThis.structuredClone(msg);
    if (FW.fail) {
      setTimeout(() => !this.dead && this.onerror({ preventDefault() {} }), 0);
      return;
    }
    FW.max = Math.max(FW.max, ++FW.active);
    setTimeout(() => !this.dead && this.self.onmessage({ data }), 0);
  }
  terminate() {
    this.dead = true;
  }
}
async function withWorkers(fn) {
  const saved = ['document', 'location', 'Worker'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const def = (k, value) => Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
  def('document', {
    querySelector: (s) => (/emu\/machine\.js/.test(s) ? { getAttribute: () => 'js/emu/machine.js' } : null),
  });
  def('location', { protocol: 'http:' });
  def('Worker', FakeWorker);
  const oldMax = R.POOL_MAX;
  try {
    await fn();
  } finally {
    R.analyzeStop();
    R.POOL_MAX = oldMax;
    for (const [k, d] of saved) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete globalThis[k];
    }
  }
}

test('analyzeAsync without workers (Node): the same result as R.analyze, the caller is not blocked', async () => {
  const bytes = demoElf('fir', 'A|O2');
  let sync = true;
  const p = R.analyzeAsync(bytes, TM.CORES.m4, null);
  sync = false;
  const a = await p;
  assert.equal(sync, false);
  sameResult(R.analyze(bytes, TM.CORES.m4, null), a);
});

test('analyzeAsync in the worker pool: identical results (interrupts, no-IRQ run, faults), at most POOL_MAX threads', async () => {
  await withWorkers(async () => {
    R.POOL_MAX = 2;
    FW.made = FW.max = 0;
    const jobs = [
      ['irq', 'A|O2', TM.CORES.m4, IRQ_OPTS],
      ['irq', 'B|m7_O2', TM.CORES.m7, IRQ_OPTS],
      ['fir', 'A|O2', TM.CORES.m4, null],
      ['q15', 'B|O2', TM.CORES.m4, { maxIns: 5000 }], // limit instrukcji: błąd z emulatora
    ];
    const got = await Promise.all(jobs.map(([ex, k, core, o]) => R.analyzeAsync(demoElf(ex, k), core, o)));
    assert.equal(FW.made, 2);
    assert.ok(FW.max <= 2);
    jobs.forEach(([ex, k, core, o], i) => sameResult(R.analyze(demoElf(ex, k), core, o), got[i]));
    assert.ok(got[0].run.irq.list[0].n > 0);
    assert.ok(got[3].error);
    // ten sam build bez przerwań: jak R.withoutIrq na r.elf
    const noIrq = await R.withoutIrqAsync(got[0].elf, TM.CORES.m4, demoElf('irq', 'A|O2'));
    const ref = R.withoutIrq(got[0].elf, TM.CORES.m4);
    noIrq.wallMs = ref.wallMs = 0;
    assert.deepStrictEqual(noIrq, ref);
    // przerwanie: obietnice kończą się błędem cancelled, następne zadanie startuje nowe wątki
    const stopped = R.analyzeAsync(demoElf('fir', 'A|O2'), TM.CORES.m4, null);
    R.analyzeStop();
    await assert.rejects(stopped, (e) => e.cancelled === true);
    const again = await R.analyzeAsync(demoElf('fir', 'A|O2'), TM.CORES.m4, null);
    sameResult(R.analyze(demoElf('fir', 'A|O2'), TM.CORES.m4, null), again);
    // wątek pada (onerror): zadania liczą się synchronicznie, wynik ten sam
    FW.fail = true;
    const fb = await R.analyzeAsync(demoElf('irq', 'A|O2'), TM.CORES.m4, IRQ_OPTS);
    sameResult(R.analyze(demoElf('irq', 'A|O2'), TM.CORES.m4, IRQ_OPTS), fb);
  });
});

test(
  'Machine.run: an output longer than 100 000 values is cut and says how long it was',
  { skip: !HAVE_LLD && 'llvm-mc or ld.lld not available' },
  () => {
    const asm = `
.global _start
.type _start,%function
_start:
  ldr r0, =oname
  ldr r1, =buf
  ldr r2, =150000
  movs r3, #7
  bkpt #0x50
  ldr r0, =oname2
  ldr r1, =buf
  movs r2, #5
  movs r3, #7
  bkpt #0x50
  movs r0, #0
  bkpt #0
  .ltorg
.size _start, .-_start
.section .rodata
oname: .asciz "big"
oname2: .asciz "small"
.section .bss
buf: .space 160000
`;
    const res = R.analyze(linkElf(asm), TM.CORES.m4, null);
    assert.equal(res.error, null);
    const [big, small] = res.run.outputs;
    assert.equal(big.values.length, 100000);
    assert.equal(big.total, 150000);
    assert.equal(small.values.length, 5);
    assert.equal('total' in small, false, 'a whole output has no total');
  },
);
