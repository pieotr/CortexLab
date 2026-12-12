/* CortexLab — tryb dokładności w tle (Web Worker, zakładka Dokładność).
   Wątek dostaje bajty ELF-u harnessu dokładności i zakresy iteracji. Dane iteracji generuje sam (CL.Acc, z ziarna
   i numeru iteracji: te same liczby co w oknie i na komputerze), uruchamia pętlę w emulatorze bez modelu czasu
   (CL.Machine.loop) i odsyła surowe wyniki f1, a na zlecenie 'ref' także wejścia wzorca (liczby double).
   Odpowiednik bez wątku: CL.Acc.runTask i CL.Acc.refBlock w oknie. */
'use strict';
self.global = self;
self.importScripts(
  '../emu/thumb.js',
  '../emu/mve_tab.js',
  '../emu/mve.js',
  '../emu/elf.js',
  '../emu/timing.js',
  '../emu/nvic.js',
  '../emu/machine.js',
  'accuracy.js',
);

const elfs = new Map(); // klucz buildu → { elf, syms }

self.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === 'elf') {
      const elf = self.CL.ELF.parseELF(new Uint8Array(m.bytes));
      elfs.set(m.key, { elf, syms: self.CL.Acc.bindSyms(elf, m.layout) });
      self.postMessage({ id: m.id, ok: true });
      return;
    }
    if (m.type === 'ref') {
      const out = self.CL.Acc.refBlock(m.task);
      self.postMessage({ id: m.id, out: new Uint8Array(out.buffer) }, [out.buffer]);
      return;
    }
    const c = elfs.get(m.key);
    if (!c) throw new Error('Wątek nie ma programu ' + m.key);
    const t0 = performance.now();
    const r = self.CL.Acc.runTask(c.elf, c.syms, m.task);
    self.postMessage({ id: m.id, out: r.out, ins: r.ins, iters: r.iters, error: r.error, ms: performance.now() - t0 }, [
      r.out.buffer,
    ]);
  } catch (err) {
    self.postMessage({ id: m.id, error: String((err && err.message) || err) });
  }
};
