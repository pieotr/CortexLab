/* CortexLab — ślad potoku i emulacja buildów w tle (Web Worker).
   Ten sam emulator i model czasowy co w oknie: wątek dostaje bajty ELF-u, opcje przebiegu z R.analyze (rdzeń, przerwania)
   i zakres śladu, a odsyła TraceBuf w tablicach (TraceBuf.pack). Ślad daleko w oknie pomiaru (miliony instrukcji do
   przeliczenia) nie blokuje wtedy interfejsu. Odpowiednik synchroniczny: CL.Runner.traceSpan.
   Wiadomość z run: true to cały przebieg CL.Machine.run (pula CL.Runner.analyzeAsync): odpowiedź {ok, run} albo
   {error} (wyjątek emulatora, jak w R.analyze) albo {nofit} (wyniku nie da się skopiować: okno liczy sam). */
'use strict';
// moduły emulatora zapisują się do window.CL albo global.CL; w wątku roboczym nie ma window
self.global = self;
self.importScripts(
  '../emu/thumb.js',
  '../emu/mve_tab.js',
  '../emu/mve.js',
  '../emu/elf.js',
  '../emu/timing.js',
  '../emu/nvic.js',
  '../emu/machine.js',
);

let cache = { key: null, elf: null };

function runMsg({ id, bytes, opts }) {
  let run;
  try {
    run = self.CL.Machine.run(self.CL.ELF.parseELF(new Uint8Array(bytes)), opts);
  } catch (err) {
    self.postMessage({ id, error: String(err.message || err) });
    return;
  }
  try {
    self.postMessage({ id, ok: true, run });
  } catch (err) {
    self.postMessage({ id, nofit: true });
  }
}

self.onmessage = (e) => {
  if (e.data.run) {
    runMsg(e.data);
    return;
  }
  const { id, key, bytes, opts, spec } = e.data;
  try {
    if (cache.key !== key || !cache.elf) cache = { key, elf: self.CL.ELF.parseELF(new Uint8Array(bytes)) };
    const t0 = performance.now();
    const run = self.CL.Machine.run(cache.elf, Object.assign({}, opts, { trace: spec }));
    const ms = performance.now() - t0;
    if (!run.trace) {
      self.postMessage({ id, ms, trace: null, halted: run.halted });
      return;
    }
    const { o, transfer } = run.trace.pack();
    self.postMessage({ id, ms, trace: o, halted: run.halted }, transfer);
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
