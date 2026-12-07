/* CortexLab — widok potoku: diagram F/D/E (jak analizator stanów logicznych) i deasemblacja z mapą cykli */
(function (CL) {
  'use strict';
  const U = CL.U,
    T = CL.Thumb,
    ELF = CL.ELF;
  const REASON_COL = {
    load: 'var(--s1)',
    agu: 'var(--s7)',
    fpu: 'var(--s2)',
    'fpu-busy': 'var(--s5)',
    mul: 'var(--s3)',
    div: 'var(--s4)',
    flags: 'var(--s6)',
    branch: 'var(--s8)',
    fetch: 'var(--s4)',
    dfetch: 'var(--s4)',
    alu: 'var(--s7)',
    mispredict: 'var(--s8)',
    irq: 'var(--rose)',
    pair: 'var(--dusk)',
  };
  const REASON_PL = {
    load: 'dane z pamięci',
    agu: 'adres z poprzedniej instr.',
    fpu: 'latencja FPU',
    'fpu-busy': 'FPU zajęte',
    mul: 'mnożenie',
    div: 'dzielenie',
    flags: 'flagi',
    branch: 'skok: opróżnienie potoku',
    fetch: 'pobieranie (flash/cache)',
    dfetch: 'dane (flash/cache)',
    alu: 'wynik ALU',
    mispredict: 'błędna predykcja skoku',
    irq: 'przerwanie (wejście/wyjście)',
    pair: 'brak pary (dual-issue)',
  };

  function insLabel(ins) {
    return T.insText(ins);
  }

  /** trace: [{a, ins, s, st, ex, bp, why}] */
  function diagram(host, trace, o) {
    o = o || {};
    if (!trace || !trace.length) {
      host.innerHTML = '<div class="empty">Brak śladu. Wybierz build z wynikiem i benchmark.</div>';
      return;
    }
    const per = o.rows || 40,
      total = trace.length;
    const w0 = Math.max(0, Math.min(o.start || 0, total - 1));
    const win = trace.slice(w0, w0 + per);
    const c0 = Math.max(0, Math.min(...win.map((r) => r.s - r.st - 2))),
      c1 = Math.max(...win.map((r) => r.s + Math.max(1, r.ex) + r.bp));
    const cw = o.cell || 22,
      ncol = c1 - c0;
    const elf = o.elf;
    let lastLine = null;
    let rowsHtml = '';
    win.forEach((r, i) => {
      const lf = elf ? ELF.lineFor(elf, r.a) : null;
      const lineTxt = lf ? lf.file.split(/[\\/]/).pop() + ':' + lf.line : '';
      const newLine = lineTxt && lineTxt !== lastLine;
      lastLine = lineTxt || lastLine;
      const F = r.s - r.st - 2,
        D = r.s - r.st - 1;
      let cells = '';
      const cell = (c, cls, txt, tip, len) => {
        cells += `<span class="pc ${cls}" style="left:${(c - c0) * cw}px;width:${(len || 1) * cw - 2}px"${tip ? ` data-tip="${U.esc(tip)}"` : ''}>${txt || ''}</span>`;
      };
      if (F >= c0) cell(F, 'f', 'F');
      if (D >= c0) cell(D, 'd', 'D');
      if (r.st > 0)
        cell(
          r.s - r.st,
          'stall',
          '',
          `<b>Przestój ${r.st} cyk.</b><br>${U.esc(REASON_PL[r.why] || r.why || '')}`,
          r.st,
        );
      if (r.exc) {
        cell(
          r.s,
          'exc',
          r.exc === 'entry' ? 'WEJŚCIE' : r.exc === 'exit' ? 'WYJŚCIE' : r.exc === 'tail' ? 'TAIL' : 'FPU',
          `<b>${U.esc(r.ins.mn)}</b><br>${r.ex} cykli`,
          r.ex,
        );
        rowsHtml += `<div class="pr exc"><div class="pl"><span class="pa">IRQ</span><span class="pi">${U.esc(r.ins.mn)}</span></div><div class="pg" style="width:${ncol * cw}px">${cells}</div></div>`;
        return;
      }
      if (r.ex > 0)
        cell(
          r.s,
          'e' + (r.ins.cls.startsWith('fp') ? ' fp' : ''),
          r.ex > 1 ? 'E×' + r.ex : 'E',
          `<b>${U.esc(insLabel(r.ins))}</b><br>start: cykl ${r.s}, wykonanie ${r.ex} cyk.${r.st ? '<br>przestój ' + r.st + ': ' + U.esc(REASON_PL[r.why] || r.why) : ''}`,
          r.ex,
        );
      else cell(r.s, 'e0', '·', 'Instrukcja złożona (0 cykli), np. IT po 16-bitowej');
      if (r.bp > 0)
        cell(
          r.s + Math.max(1, r.ex),
          'flush',
          '',
          `<b>Skok wykonany</b><br>${r.bp} cykle na ponowne napełnienie potoku`,
          r.bp,
        );
      const stallStyle = r.st > 0 ? ` style="--rc:${REASON_COL[r.why] || 'var(--s7)'}"` : '';
      rowsHtml += `<div class="pr${r.st ? ' has-stall' : ''}${newLine ? ' nl' : ''}${r.exc ? ' exc' : ''}"${stallStyle}><div class="pl" title="${U.esc(lineTxt)}"><span class="pa">${r.a < 0 ? 'IRQ' : (r.a >>> 0).toString(16)}</span><span class="pi">${r.pair ? '<b class="pair" title="wydana w parze z poprzednią (dual-issue)">∥</b> ' : ''}${U.esc(insLabel(r.ins))}</span>${newLine ? `<span class="psrc">${U.esc(lineTxt)}</span>` : ''}</div><div class="pg" style="width:${ncol * cw}px">${cells}</div></div>`;
    });
    let ruler = '';
    for (let c = c0; c < c1; c++) if ((c - c0) % 5 === 0) ruler += `<span style="left:${(c - c0) * cw}px">${c}</span>`;
    host.innerHTML = `<div class="pipe" style="--cw:${cw}px"><div class="pr ruler"><div class="pl">cykl →</div><div class="pg" style="width:${ncol * cw}px">${ruler}</div></div>${rowsHtml}</div>`;
  }

  function reasonLegend() {
    const items = [
      ['e', 'E — wykonanie'],
      ['fp', 'E — FPU'],
      ['f', 'F — pobranie'],
      ['d', 'D — dekodowanie'],
      ['flush', 'opróżnienie po skoku'],
    ];
    return (
      '<div class="legend">' +
      items.map(([c, l]) => `<span><i class="lg ${c}"></i>${l}</span>`).join('') +
      Object.entries({ load: 1, agu: 1, fpu: 1, 'fpu-busy': 1, div: 1 })
        .map(([k]) => `<span><i class="lg stall" style="--rc:${REASON_COL[k]}"></i>przestój: ${REASON_PL[k]}</span>`)
        .join('') +
      '</div>'
    );
  }

  /** Per-source-line cycles from per-PC stats. */
  function lineCycles(elf, stats) {
    const out = {};
    if (!elf || !stats) return out;
    for (const [a, s] of stats) {
      const lf = ELF.lineFor(elf, a);
      if (!lf) continue;
      const f = lf.file.split(/[\\/]/).pop();
      const m = out[f] || (out[f] = {});
      const e = m[lf.line] || (m[lf.line] = { cyc: 0, stall: 0, n: 0, why: {} });
      e.cyc += s.cyc;
      e.stall += s.stall + s.br;
      e.n += s.n;
      for (const k in s.why) e.why[k] = (e.why[k] || 0) + s.why[k];
      if (s.br) e.why.branch = (e.why.branch || 0) + s.br;
    }
    return out;
  }

  /** Disassembly of a function with per-instruction cost heat. sources: {filename: code} */
  function heat(host, elf, stats, fn, sources, o) {
    o = o || {};
    if (!fn) {
      host.innerHTML = '<div class="empty">Wybierz funkcję.</div>';
      return;
    }
    const mem = o.mem;
    const ranges = ELF.codeRanges(elf, fn.addr, fn.addr + fn.size);
    let list = [];
    for (const [s, e] of ranges) list = list.concat(T.disasm(mem, s, e, null));
    const tot = list.reduce((a, ins) => a + ((stats.get(ins.addr) || {}).cyc || 0), 0) || 1;
    const maxc = Math.max(1, ...list.map((ins) => (stats.get(ins.addr) || {}).cyc || 0));
    let last = null,
      html = '';
    const loops = new Set();
    list.forEach((ins) => {
      if (ins.target >= 0 && ins.target <= ins.addr && ins.target >= fn.addr) loops.add(ins.target);
    });
    for (const ins of list) {
      const lf = ELF.lineFor(elf, ins.addr);
      const key = lf ? lf.file + ':' + lf.line : null;
      if (key && key !== last) {
        const fname = lf.file.split(/[\\/]/).pop();
        const code = sources && sources[fname];
        const txt = code ? (code.split('\n')[lf.line - 1] || '').trim() : '';
        html += `<div class="hsrc"><span>${U.esc(fname)}:${lf.line}</span> ${txt ? CL.highlightC(txt) : ''}</div>`;
        last = key;
      }
      const s = stats.get(ins.addr) || { n: 0, cyc: 0, stall: 0, br: 0, why: {} };
      const pct = (100 * s.cyc) / tot,
        w = (100 * s.cyc) / maxc;
      const whys = Object.entries(s.why).sort((a, b) => b[1] - a[1]);
      const tip =
        `<b>${U.esc(T.insText(ins))}</b><br>wykonań: ${U.fmt(s.n)}, cykli: ${U.fmt(s.cyc)} (${U.fmt(pct, 1)}%)` +
        (s.stall
          ? `<br>przestoje: ${U.fmt(s.stall)} — ${whys.map(([k, v]) => U.esc(REASON_PL[k] || k) + ' ' + U.fmt(v)).join(', ')}`
          : '') +
        (s.br ? `<br>skoki (opróżnienie): ${U.fmt(s.br)}` : '');
      html += `<div class="hrow${s.n ? '' : ' cold'}${loops.has(ins.addr) ? ' loop' : ''}" data-tip="${U.esc(tip)}"><span class="ha">${(ins.addr >>> 0).toString(16)}</span><span class="hi">${U.esc(T.insText(ins))}</span><span class="hn">${s.n ? U.fmt(s.n) + '×' : ''}</span><span class="hb"><i style="width:${w.toFixed(1)}%"></i>${s.stall ? `<i class="hs" style="width:${((100 * (s.stall + s.br)) / maxc).toFixed(1)}%;background:${REASON_COL[whys[0] ? whys[0][0] : 'branch'] || 'var(--s8)'}"></i>` : s.br ? `<i class="hs" style="width:${((100 * s.br) / maxc).toFixed(1)}%;background:${REASON_COL.branch}"></i>` : ''}</span><span class="hc">${s.cyc ? U.fmt(s.cyc) : ''}</span></div>`;
    }
    host.innerHTML = `<div class="heat">${html}</div>`;
  }

  CL.Pipeline = { diagram, heat, lineCycles, reasonLegend, REASON_COL, REASON_PL };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
