/* CortexLab — wykresy: punktowy czas×rozmiar i liniowy wartości (SVG, rysowane w rzeczywistych pikselach) oraz paski (HTML) */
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
  /** Etykiety punktów bez nachodzenia (w kolejności items = priorytet): dla każdej pierwsze wolne z kilku miejsc wokół
   *  punktu — w granicach box {l, r, t, b}, bez zajętej już etykiety i bez innego punktu z dots [{x, y}].
   *  Zwraca prostokąty {x, y, w, h} (y = góra) albo null, gdy nie ma miejsca: etykieta zostaje wtedy w podpowiedzi. */
  function placeLabels(items, box, dots) {
    const h = 14,
      R = 7;
    const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const placed = [];
    return items.map((it) => {
      const w = it.w;
      const spots = [
        [10, -17],
        [10, 3],
        [-10 - w, -17],
        [-10 - w, 3],
        [-w / 2, -24],
        [-w / 2, 10],
        [12, -7],
        [-12 - w, -7],
      ];
      for (const [dx, dy] of spots) {
        // nad i pod punktem etykieta może się przesunąć w poziomie, żeby zmieścić się w wykresie (punkt przy osi)
        const x = dx === -w / 2 ? Math.max(box.l, Math.min(box.r - w, it.x + dx)) : it.x + dx;
        const r = { x, y: it.y + dy, w, h };
        if (r.x < box.l || r.x + w > box.r || r.y < box.t || r.y + h > box.b) continue;
        if (placed.some((p) => hit(p, r))) continue;
        if (dots.some((d) => (d.x !== it.x || d.y !== it.y) && hit(r, { x: d.x - R, y: d.y - R, w: 2 * R, h: 2 * R })))
          continue;
        placed.push(r);
        return r;
      }
      return null;
    });
  }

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
      // oś Y: cykle (domyślnie) albo inna wielkość z o.yFmt (np. czas w µs, także poniżej 1)
      const yFmt = o.yFmt || U.fmtCyc,
        yTip = o.yTip || ((v) => U.fmt(v) + ' cykli');
      const yMin = Math.min(...ys);
      const logY = o.logY && Math.max(...ys) / (o.yFmt ? yMin : Math.max(1, yMin)) > 12 && (!o.yFmt || yMin > 0);
      let y0 = yMin,
        y1 = Math.max(...ys);
      let sy;
      if (logY) {
        y0 = o.yFmt ? y0 / 1.4 : Math.max(1, y0 / 1.4);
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
        s += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}"/><text class="tick" x="${m.l - 8}" y="${y + 4}" text-anchor="end">${U.esc(yFmt(v))}</text>`;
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
            .map((p) => (p.short || p.label) + ' (' + yFmt(p.y) + ')')
            .slice(0, 3)
            .join('; ');
        const txt =
          full.length * 6.4 < W - m.l - 40
            ? full
            : `${U.pl(out.length, 'build', 'buildy', 'buildów')} poza skalą (najedź)`;
        s += `<text class="tick" x="${W - m.r}" y="${m.t - 14}" text-anchor="end" data-tip="${U.esc(out.map((p) => p.label + ': ' + yTip(p.y) + ', ' + U.fmtB(p.x)).join('<br>'))}">${U.esc(txt)}</text>`;
      }
      // etykiety: wybrany punkt, potem front Pareto od lewej; bez nachodzenia na siebie i na inne punkty,
      // a bez miejsca — tylko w podpowiedzi, punkt dostaje obwódkę „etykieta po najechaniu”
      const labelled = points
        .filter((p) => p.pareto || p.sel)
        .sort((a, b) => (b.sel ? 1 : 0) - (a.sel ? 1 : 0) || a.x - b.x);
      const spots = placeLabels(
        labelled.map((p) => ({ x: sx(p.x), y: sy(p.y), w: (p.short || p.label).length * 6.6 + 6 })),
        { l: m.l + 2, r: W - m.r, t: m.t - 8, b: H - m.b },
        points.map((p) => ({ x: sx(p.x), y: sy(p.y) })),
      );
      const hidden = new Set(labelled.filter((p, i) => !spots[i]));
      const order = points.slice().sort((a, b) => (a.sel ? 1 : 0) - (b.sel ? 1 : 0));
      for (const p of order) {
        const x = sx(p.x),
          y = sy(p.y),
          col = SERIES[(p.series || 0) % 8];
        s += `<g class="pt${p.sel ? ' sel' : ''}" data-key="${U.esc(p.key)}" data-tip="${U.esc(p.tip || p.label)}"><circle cx="${x}" cy="${y}" r="16" class="hit"/>${hidden.has(p) ? `<circle cx="${x}" cy="${y}" r="10" class="nolab"/>` : ''}<circle cx="${x}" cy="${y}" r="${p.sel ? 7 : 5.5}" fill="${col}"${p.pareto ? ' class="pf"' : ''}/></g>`;
      }
      labelled.forEach((p, i) => {
        const r = spots[i];
        if (r)
          s += `<text class="plab${p.sel ? ' sel' : ''}" x="${r.x + 3}" y="${r.y + 11}">${U.esc(p.short || p.label)}</text>`;
      });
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

  /** Wykres liniowy wartości po indeksie. series: [{label, color, values, dash}]; o: {yLabel, xLabel, fmt, zero}.
   *  Najechanie pokazuje pionowy kursor i wartości wszystkich serii w tym punkcie. */
  function line(el, series, o) {
    o = o || {};
    const fmt = o.fmt || ((v) => U.fmt(v, 4));
    U.mount(el, (W, H) => {
      const n = Math.max(0, ...series.map((s) => s.values.length));
      if (!n) {
        el.innerHTML = '<div class="empty">Brak wartości.</div>';
        return;
      }
      const m = { l: 70, r: 16, t: 22, b: 36 };
      const all = series.flatMap((s) => s.values.filter(Number.isFinite));
      let y0 = Math.min(...all, o.zero ? 0 : Infinity),
        y1 = Math.max(...all, o.zero ? 0 : -Infinity);
      if (!Number.isFinite(y0)) y0 = y1 = 0;
      const pad = (y1 - y0) * 0.08 || Math.abs(y1) * 0.1 || 1;
      y0 -= pad;
      y1 += pad;
      const sx = (i) => m.l + ((W - m.l - m.r) * i) / Math.max(1, n - 1);
      const sy = (v) => m.t + (H - m.t - m.b) * (1 - (v - y0) / (y1 - y0));
      let s = `<svg width="${W}" height="${H}" role="img" aria-label="${U.esc(o.aria || 'Wykres wartości')}">`;
      for (const v of niceTicks(y0, y1, Math.max(4, Math.floor(H / 45)))) {
        const y = sy(v);
        s += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}"/><text class="tick" x="${m.l - 8}" y="${y + 4}" text-anchor="end">${U.esc(fmt(v))}</text>`;
      }
      if (o.zero && y0 < 0 && y1 > 0)
        s += `<line class="zero" x1="${m.l}" x2="${W - m.r}" y1="${sy(0)}" y2="${sy(0)}"/>`;
      niceTicks(0, n - 1, Math.max(2, Math.floor(W / 90)))
        .filter((v) => Number.isInteger(v))
        .forEach((v) => {
          s += `<text class="tick" x="${sx(v)}" y="${H - m.b + 18}" text-anchor="middle">${v}</text>`;
        });
      s += `<text class="axis" x="${W - m.r}" y="${H - 4}" text-anchor="end">${U.esc(o.xLabel || 'indeks')} →</text>`;
      if (o.yLabel)
        s += `<text class="axis" x="${m.l - 62}" y="${m.t - 8}" text-anchor="start">↑ ${U.esc(o.yLabel)}</text>`;
      // linie: przy wielu punktach min/max na piksel, żeby nie gubić szpilek
      const step = Math.max(1, Math.floor(n / (W - m.l - m.r)));
      for (const sr of series) {
        let d = '';
        const v = sr.values;
        for (let i = 0; i < v.length; i += step) {
          let lo = v[i],
            hi = v[i];
          for (let k = i + 1; k < Math.min(v.length, i + step); k++) {
            if (v[k] < lo) lo = v[k];
            if (v[k] > hi) hi = v[k];
          }
          if (!Number.isFinite(lo) || !Number.isFinite(hi)) continue;
          d += `${d ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(lo).toFixed(1)}`;
          if (hi !== lo) d += `L${sx(i).toFixed(1)},${sy(hi).toFixed(1)}`;
        }
        s += `<path class="ln${sr.dash ? ' dash' : ''}" d="${d}" style="stroke:${sr.color}"/>`;
        if (n <= 48)
          v.forEach((x, i) => {
            if (Number.isFinite(x))
              s += `<circle class="mk" cx="${sx(i)}" cy="${sy(x)}" r="4" style="fill:${sr.color}"/>`;
          });
      }
      // kursor: pasy po kilka indeksów, każdy z podpowiedzią
      const cols = Math.min(n, Math.floor((W - m.l - m.r) / 3) || 1);
      const per = n / cols;
      for (let c = 0; c < cols; c++) {
        const i = Math.min(n - 1, Math.round(c * per));
        const x0 = c === 0 ? m.l : (sx(Math.round((c - 0.5) * per)) + sx(i)) / 2;
        const x1 = c === cols - 1 ? W - m.r : (sx(i) + sx(Math.min(n - 1, Math.round((c + 1) * per)))) / 2;
        const tip =
          `<b>[${i}]</b>` +
          series
            .map(
              (sr) =>
                `<br><i class="sw" style="background:${sr.color}"></i>${U.esc(sr.label)}: ${sr.values[i] != null ? U.esc(o.tipFmt ? o.tipFmt(sr.values[i]) : String(sr.values[i])) : '—'}`,
            )
            .join('');
        s += `<g class="xh" data-tip="${U.esc(tip)}"><rect x="${x0}" y="${m.t}" width="${Math.max(1, x1 - x0)}" height="${H - m.t - m.b}"/><line x1="${sx(i)}" x2="${sx(i)}" y1="${m.t}" y2="${H - m.b}"/></g>`;
      }
      el.innerHTML = s + '</svg>';
    });
  }

  function legend(items) {
    return (
      '<div class="legend">' +
      items.map((i) => `<span><i style="background:${i.color}"></i>${U.esc(i.label)}</span>`).join('') +
      '</div>'
    );
  }

  CL.Charts = { scatter, bars, line, legend, SERIES, niceTicks, placeLabels };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
