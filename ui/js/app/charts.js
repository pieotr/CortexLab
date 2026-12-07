/* CortexLab — wykresy: punktowy czas×rozmiar (SVG, rysowany w rzeczywistych pikselach) i paski (HTML) */
(function (CL) {
  'use strict';
  const U = CL.U;
  const SERIES = [
    'var(--s1)',
    'var(--s2)',
    'var(--s3)',
    'var(--s4)',
    'var(--s5)',
    'var(--s6)',
    'var(--s7)',
    'var(--s8)',
  ];

  function niceTicks(lo, hi, n) {
    if (!(hi > lo)) {
      hi = lo + 1;
    }
    const span = hi - lo,
      step0 = span / Math.max(1, n),
      mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || 10 * mag;
    const t = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) t.push(+v.toFixed(10));
    return t;
  }
  function logTicks(lo, hi) {
    const t = [];
    for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++)
      for (const m of [1, 2, 5]) {
        const v = m * 10 ** e;
        if (v >= lo * 0.999 && v <= hi * 1.001) t.push(v);
      }
    return t;
  }

  /** points: [{x,y,label,series,key,sel,tip,pareto}] */
  function scatter(el, pointsAll, o) {
    o = o || {};
    U.mount(el, (W, H) => {
      let points = pointsAll;
      if (!points.length) {
        el.innerHTML = '<div class="empty">Brak danych — uruchom porównanie.</div>';
        return;
      }
      const m = { l: 64, r: 18, t: 30, b: 44 };
      const med = (a) => {
        const b = a.slice().sort((x, y) => x - y);
        return b[Math.floor(b.length / 2)];
      };
      const mx = med(points.map((p) => p.x)),
        my = med(points.map((p) => p.y));
      const inl = points.filter((p) => p.x <= 2.2 * mx && p.y <= 12 * my);
      const out = points.filter((p) => !inl.includes(p));
      if (inl.length) points = inl;
      const xs = points.map((p) => p.x),
        ys = points.map((p) => p.y);
      let x0 = Math.min(...xs),
        x1 = Math.max(...xs);
      const pad = (x1 - x0) * 0.08 || x1 * 0.05 || 1;
      x0 = Math.max(0, x0 - pad);
      x1 += pad;
      const logY = o.logY && Math.max(...ys) / Math.max(1, Math.min(...ys)) > 12;
      let y0 = Math.min(...ys),
        y1 = Math.max(...ys);
      let sy;
      if (logY) {
        y0 = Math.max(1, y0 / 1.4);
        y1 *= 1.25;
        sy = (v) =>
          m.t +
          (H - m.t - m.b) * (1 - (Math.log10(Math.max(v, y0)) - Math.log10(y0)) / (Math.log10(y1) - Math.log10(y0)));
      } else {
        const pd = (y1 - y0) * 0.1 || y1 * 0.1 || 1;
        y0 = Math.max(0, y0 - pd);
        y1 += pd;
        sy = (v) => m.t + (H - m.t - m.b) * (1 - (v - y0) / (y1 - y0));
      }
      const sx = (v) => m.l + ((W - m.l - m.r) * (v - x0)) / (x1 - x0);
      const yt = logY ? logTicks(y0, y1) : niceTicks(y0, y1, Math.max(3, Math.floor(H / 70)));
      const xt = niceTicks(x0, x1, Math.max(3, Math.floor(W / 110)));
      let s = `<svg width="${W}" height="${H}" role="img" aria-label="${U.esc(o.aria || 'Wykres punktowy')}">`;
      for (const v of yt) {
        const y = sy(v);
        s += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}"/><text class="tick" x="${m.l - 8}" y="${y + 4}" text-anchor="end">${U.esc(U.fmtCyc(v))}</text>`;
      }
      xt.forEach((v, i) => {
        if (W < 520 && i % 2) return;
        const x = sx(v);
        s += `<line class="grid" x1="${x}" x2="${x}" y1="${m.t}" y2="${H - m.b}"/><text class="tick" x="${x}" y="${H - m.b + 18}" text-anchor="middle">${U.esc(U.fmtB(v))}</text>`;
      });
      s += `<text class="axis" x="${W - m.r}" y="${H - 6}" text-anchor="end">${U.esc(o.xLabel || 'rozmiar')} →</text>`;
      s += `<text class="axis" x="${m.l - 52}" y="${m.t - 14}" text-anchor="start">↑ ${U.esc(o.yLabel || 'cykle')}</text>`;
      // pareto front: sort by x, keep points with y lower than all previous
      const sorted = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
      const front = [];
      let best = Infinity;
      for (const p of sorted)
        if (p.y < best) {
          front.push(p);
          best = p.y;
        }
      front.forEach((p) => {
        p.pareto = true;
      });
      if (front.length > 1) {
        let d = `M${sx(front[0].x)},${sy(front[0].y)}`;
        for (let i = 1; i < front.length; i++) d += ` H${sx(front[i].x)} V${sy(front[i].y)}`;
        s += `<path class="front" d="${d}"/>`;
      }
      if (out.length) {
        const full =
          'poza skalą: ' +
          out
            .map((p) => (p.short || p.label) + ' (' + U.fmtCyc(p.y) + ')')
            .slice(0, 3)
            .join('; ');
        const txt =
          full.length * 6.4 < W - m.l - 40
            ? full
            : `${out.length} ${out.length === 1 ? 'build' : 'buildy'} poza skalą (najedź)`;
        s += `<text class="tick" x="${W - m.r}" y="${m.t - 14}" text-anchor="end" data-tip="${U.esc(out.map((p) => p.label + ': ' + U.fmt(p.y) + ' cykli, ' + U.fmtB(p.x)).join('<br>'))}">${U.esc(txt)}</text>`;
      }
      const placed = [];
      const order = points.slice().sort((a, b) => (a.sel ? 1 : 0) - (b.sel ? 1 : 0));
      for (const p of order) {
        const x = sx(p.x),
          y = sy(p.y),
          col = SERIES[(p.series || 0) % 8];
        s += `<g class="pt${p.sel ? ' sel' : ''}" data-key="${U.esc(p.key)}" data-tip="${U.esc(p.tip || p.label)}"><circle cx="${x}" cy="${y}" r="16" class="hit"/><circle cx="${x}" cy="${y}" r="${p.sel ? 7 : 5.5}" fill="${col}"${p.pareto ? ' class="pf"' : ''}/></g>`;
      }
      // labels: pareto points + selected, avoid overlaps
      for (const p of points.filter((p) => p.pareto || p.sel).sort((a, b) => a.x - b.x)) {
        const x = sx(p.x),
          y = sy(p.y);
        const lab = p.short || p.label;
        const w = lab.length * 6.6 + 6;
        let lx = x + 10,
          ly = y - 9;
        if (lx + w > W - m.r) lx = x - 10 - w;
        let tries = 0;
        while (
          placed.some((r) => !(lx + w < r[0] || lx > r[0] + r[2] || ly < r[1] - 14 || ly - 14 > r[1])) &&
          tries < 6
        ) {
          ly += 16;
          tries++;
        }
        if (ly > H - m.b - 4) continue;
        placed.push([lx, ly, w]);
        s += `<text class="plab${p.sel ? ' sel' : ''}" x="${lx}" y="${ly}">${U.esc(lab)}</text>`;
      }
      s += '</svg>';
      el.innerHTML = s;
      if (o.onPick)
        el.querySelectorAll('.pt').forEach((g) =>
          g.addEventListener('click', () => o.onPick(g.getAttribute('data-key'))),
        );
    });
  }

  /** rows: [{label, sub, segs:[{v, cls|color, tip}], val, key, sel, mark}] */
  function bars(el, rows, o) {
    o = o || {};
    const tots = rows.map((r) => r.segs.reduce((a, s) => a + s.v, 0));
    let max = o.max || Math.max(1, ...tots);
    if (!o.max && tots.length > 3) {
      const srt = tots.slice().sort((a, b) => a - b);
      const q3 = srt[Math.floor(srt.length * 0.75)];
      if (max > 6 * q3 && q3 > 0) max = 2.2 * q3;
    }
    el.classList.add('bars');
    el.innerHTML = rows
      .map((r) => {
        let left = max,
          segs = '';
        for (const s of r.segs) {
          const v = Math.max(0, Math.min(s.v, left));
          left -= v;
          segs += `<i style="width:${((100 * v) / max).toFixed(3)}%;${s.color ? 'background:' + s.color : ''}" class="${s.cls || ''}" data-tip="${U.esc(s.tip || '')}"></i>`;
        }
        if (r.segs.reduce((a, s) => a + s.v, 0) > max * 1.001) segs += '<b class="ov" title="poza skalą"></b>';
        return `<div class="br${r.sel ? ' sel' : ''}${r.dim ? ' dim' : ''}" data-key="${U.esc(r.key || '')}"><div class="bl">${U.esc(r.label)}${r.sub ? `<small>${U.esc(r.sub)}</small>` : ''}</div><div class="bt">${segs}${r.mark != null ? `<b class="mk" style="left:${((100 * r.mark) / max).toFixed(2)}%"></b>` : ''}</div><div class="bv">${r.val}</div></div>`;
      })
      .join('');
    if (o.onPick)
      U.$$('.br', el).forEach((d) => d.addEventListener('click', () => o.onPick(d.getAttribute('data-key'))));
  }

  function legend(items) {
    return (
      '<div class="legend">' +
      items.map((i) => `<span><i style="background:${i.color}"></i>${U.esc(i.label)}</span>`).join('') +
      '</div>'
    );
  }

  CL.Charts = { scatter, bars, legend, SERIES, niceTicks };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
