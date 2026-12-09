/* CortexLab — zakładka Wyjścia: automatyczna zgodność wyników wszystkich buildów i wariantów (bez testów)
   oraz podgląd wartości, plików i tekstu wypisanego przez program. */
(function (CL) {
  'use strict';
  const U = CL.U,
    S = CL.S,
    R = CL.Runner,
    H = CL.Harness,
    Ch = CL.Charts,
    A = CL.App,
    V = CL.Views;
  const { M, esc } = CL.ViewsHelpers;
  const SER = Ch.SERIES;
  const OC = R.OUT_CLASS;

  // ------------------------------------------------------------------ obliczenia (z pamięcią podręczną)
  let cache = { sig: null, val: null };
  function tol() {
    return S.outTol > 0 ? S.outTol : R.OUT_TOL;
  }
  function okKeys() {
    return S.results ? S.results.order.filter((k) => M(k) && M(k).ok) : [];
  }
  /** Spójność wyjść bieżących wyników względem S.ref (null bez wyników). */
  function summary() {
    if (!S.results) return null;
    const keys = okKeys();
    if (!keys.length) return null;
    const sig = S.results.stamp + '|' + S.ref + '|' + tol() + '|' + keys.length;
    if (cache.sig === sig) return cache.val;
    const builds = keys.map((k) => {
      const m = M(k);
      return { key: k, variant: m.v.id, outputs: m.run.outputs || [], files: m.run.files || [] };
    });
    const val = R.outputConsistency(builds, keys.includes(S.ref) ? S.ref : keys[0], tol());
    cache = { sig, val };
    return val;
  }
  const level = (cls) => OC[cls].level;
  const badKeys = (c, lv) => [...c.cells].filter(([, x]) => level(x.cls) >= lv).map(([k]) => k);
  const fmtUlp = (u) => (u < 10 ? U.fmt(u, 1) : U.fmt(u));

  /** Jedno zdanie o zgodności (nagłówek, KPI, Kod). */
  function headline(c, n) {
    if (!c) return { text: 'Brak udanych buildów', level: 2 };
    if (c.empty)
      return {
        text: 'Program nie zwraca żadnych wyjść do porównania',
        level: 1,
        short: 'brak',
        note: 'funkcja nic nie zwraca',
      };
    const err = badKeys(c, 2),
      warn = badKeys(c, 1).filter((k) => !err.includes(k));
    if (err.length)
      return {
        text: `${err.length} z ${n} buildów daje inne wyniki niż referencja ${M(c.ref).label}`,
        level: 2,
        short: `${err.length}/${n}`,
        note: 'buildów z innym wynikiem',
      };
    if (warn.length)
      return {
        text: `${warn.length} z ${n} buildów: float różni się bardziej niż zaokrąglenia`,
        level: 1,
        short: `${warn.length}/${n}`,
        note: 'float poza tolerancją',
      };
    if (!c.count.round)
      return {
        text: `Wszystkie ${n} buildy dają identyczne wyjścia, bit w bit`,
        level: 0,
        short: 'identyczne',
        note: 'bit w bit',
      };
    return {
      text: `Wyjścia zgodne we wszystkich ${n} buildach: liczby całkowite identyczne, float różni się tylko zaokrągleniami`,
      level: 0,
      short: 'zgodne',
      note: `float ≤ ${fmtUlp(c.maxUlp)} ULP`,
    };
  }

  /** KPI do Porównania i Testów. */
  function kpiHtml() {
    const c = summary();
    if (!c) return '';
    const h = headline(c, okKeys().length);
    return `<div class="kpi${h.level === 2 ? ' bad' : ''}"><span>Wyjścia między buildami</span><b>${esc(h.short || '–')}</b><small>${esc(h.note || '')} · <button class="lnk" data-go="wyjscia">${h.level ? 'szczegóły →' : 'bez testów →'}</button></small></div>`;
  }
  /** Ostrzeżenie nad wynikami, gdy wyniki się rozjeżdżają (Porównanie, Kod). */
  function alertHtml() {
    const c = summary();
    if (!c || c.empty) return '';
    const h = headline(c, okKeys().length);
    if (!h.level) return '';
    return `<div class="callout ${h.level === 2 ? 'bad' : 'warn'}" role="${h.level === 2 ? 'alert' : 'status'}"><b>${esc(h.text)}.</b> ${h.level === 2 ? 'Czas takiego buildu nic nie znaczy, dopóki wynik jest inny.' : 'Sprawdź, czy to zamierzone (np. przybliżenie zamiast dokładnej funkcji).'} <button class="lnk" data-go="wyjscia">Szczegóły w zakładce Wyjścia →</button></div>`;
  }

  // ------------------------------------------------------------------ widok
  V.wyjscia = (el) => {
    if (!S.results)
      return (el.innerHTML = `<div class="band"><div class="emptybig"><h2>Zgodność wyjść wszystkich buildów</h2><p>Najpierw uruchom porównanie w zakładce <button class="lnk" data-go="kod">Kod</button> (Ctrl+Enter). Wyniki każdego buildu są porównywane automatycznie, bez pisania testów.</p></div></div>`);
    const keys = okKeys();
    const c = summary();
    if (!c) {
      el.innerHTML = `<section class="band"><h1>Żaden build nie dał wyników</h1><p class="lede">Wszystkie buildy skończyły się błędem kompilacji albo wykonania. Szczegóły w zakładce <button class="lnk" data-go="porownanie">Porównanie</button>.</p></section>`;
      return;
    }
    const h = headline(c, keys.length);
    const refM = M(c.ref);
    const groups = S.results.variants
      .map((v, i) => ({ v, i, ks: keys.filter((k) => k.startsWith(v.id + '|')) }))
      .filter((g) => g.ks.length);
    el.innerHTML = `<section class="band">
    <div class="head2"><div><h1>${esc(h.text)}</h1><p class="lede">Każdy build i każdy wariant powinien liczyć to samo. CortexLab porównuje wyjścia zawsze, także bez testów: <b>liczby całkowite muszą się zgadzać bit w bit</b>, a float może różnić się o zaokrąglenia (VFMA zamiast VMUL + VADD, inna kolejność dodawania, soft-float zamiast FPU). Wyjścia to wynik i bufory „wyjście” mierzonej funkcji, <code>CL_OUTPUT</code> z własnego harnessu oraz tekst z <code>printf</code> i pliki z <code>fopen</code>.</p></div>
      <div class="row"><label class="fld">Referencja <select id="oRef">${keys.map((k) => `<option value="${esc(k)}"${k === c.ref ? ' selected' : ''}>${esc(M(k).label)}</option>`).join('')}</select></label>
      <label class="fld sm" data-tip="Różnica float do tylu kroków ULP przy największej wartości wyjścia liczy się jako zwykłe zaokrąglenie. Domyślnie ${R.OUT_TOL}.">Tolerancja float (ULP) <input id="oTol" type="number" min="0" max="100000" value="${tol()}"></label></div></div>
    ${c.empty ? emptyHelp() : ''}
    ${!c.empty && h.level ? causesHtml(c) : ''}
    ${!c.empty ? variantsPanel(c, groups) : ''}
    ${!c.empty ? matrixPanel(c, groups) : ''}
    <div class="panel" id="oprev">${previewHtml(c)}</div>
    ${sourcesPanel(refM)}
  </section>`;
    U.$('#oRef', el).onchange = (e) => {
      S.ref = e.target.value;
      A.render();
    };
    U.$('#oTol', el).onchange = (e) => {
      S.outTol = Math.max(0, +e.target.value || 0) || R.OUT_TOL;
      CL.ViewsHelpers.save();
      A.render();
    };
    U.$$('[data-ocell]', el).forEach(
      (td) =>
        (td.onclick = () => {
          S.outSel = { key: td.dataset.ocell, row: +td.dataset.row };
          A.render();
        }),
    );
    bindPreview(el, c);
  };

  function emptyHelp() {
    return `<div class="callout warn"><b>Żaden build nie wysłał wyjść.</b> Tak jest, gdy mierzona funkcja nic nie zwraca i nie ma bufora oznaczonego jako „wyjście”, albo gdy własny harness nie woła <code>CL_OUTPUT</code>. Co zrobić:
    <ol><li>W zakładce <button class="lnk" data-go="kod">Kod</button>, w panelu „Co mierzymy”, ustaw kierunek bufora wynikowego na <b>wyjście</b> albo <b>we/wy</b>.</li>
    <li>W ręcznym harnessie dodaj np. <code>CL_OUTPUT_F32("wynik", y, n);</code> po <code>CL_BENCH_END</code>.</li>
    <li>Albo wypisz wyniki: <code>printf("%d\\n", x);</code> lub zapisz plik przez <code>fopen("wyniki.csv", "w")</code>. Tekst i pliki też są porównywane.</li></ol></div>`;
  }

  function causesHtml(c) {
    const kinds = new Set();
    for (const [, x] of c.cells) for (const y of x.row.values()) kinds.add(y.cls);
    const items = [];
    if (kinds.has('int') || kinds.has('text'))
      items.push(
        '<b>Liczby całkowite różnią się</b> tylko wtedy, gdy kod zależy od czegoś, czego standard C nie ustala: przepełnienie <code>int</code> ze znakiem, przesunięcie o ≥ 32 bity albo o liczbę ujemną, odczyt poza tablicą, niezainicjalizowana zmienna, aliasing przez wskaźniki różnych typów. Druga częsta przyczyna to zmienna zmieniana „z zewnątrz” (przerwanie, DMA) bez <code>volatile</code>: przy -O2 i <code>-flto</code> kompilator uznaje ją za stałą (przykład „Pułapka -flto”).',
      );
    if (kinds.has('shape'))
      items.push(
        '<b>Brak wyjścia albo inna długość</b>: warianty mają różne parametry (inna długość bufora wyjściowego) albo program zakończył się wcześniej.',
      );
    if (kinds.has('float'))
      items.push(
        '<b>Float różni się bardziej niż zaokrąglenia</b>: inny algorytm (np. <code>arm_sin_f32</code> z tablicy zamiast <code>sinf</code>, q15 zamiast float), <code>-Ofast</code>/<code>-ffast-math</code> (odwrotność zamiast dzielenia, zerowanie liczb subnormalnych) albo float zamiast double. Jeśli to zamierzone, podnieś tolerancję.',
      );
    const lv = Math.max(...[...kinds].map(level));
    return `<div class="callout ${lv === 2 ? 'bad' : 'warn'}"><b>Skąd mogą się brać różnice</b><ol>${items.map((x) => `<li>${x}</li>`).join('')}</ol></div>`;
  }

  function clsName(cls) {
    return OC[cls].label;
  }
  function variantsPanel(c, groups) {
    const ref = M(c.ref);
    return `<div class="panel"><h2>Warianty</h2><p class="sub">Najpierw konfiguracje jednego wariantu między sobą (ten sam kod, inne flagi i rdzenie), potem wariant względem referencji (inny kod, ten sam wynik?).</p>
    <div class="scroll"><table class="tbl"><thead><tr><th>wariant</th><th class="n">buildów</th><th>konfiguracje między sobą</th><th>względem ${esc(ref.label)}</th></tr></thead><tbody>${c.variants
      .map((v) => {
        const g = groups.find((x) => x.v.id === v.id);
        return `<tr><td><i class="sw" style="background:${SER[(g ? g.i : 0) % 8]}"></i>${esc(v.id)} · ${esc(g ? g.v.name : '')}</td><td class="n">${v.n}</td><td>${statusHtml(v.inner)}${v.innerBad.length ? ` <span class="muted">(${v.innerBad.map((k) => esc(M(k).c.label)).join(', ')} vs ${esc(M(v.ref).c.label)})</span>` : ''}</td><td>${v.ref === c.ref ? '<span class="muted">referencja</span>' : statusHtml(v.vsRef)}</td></tr>`;
      })
      .join('')}</tbody></table></div></div>`;
  }
  function statusHtml(cls) {
    const lv = level(cls);
    return `<span class="ost l${lv}"><b aria-hidden="true">${OC[cls].sym}</b> ${esc(clsName(cls))}</span>`;
  }

  function rowLabel(r) {
    return r.kind === 'file'
      ? r.name === 'stdout' || r.name === 'stderr'
        ? r.name + ' (printf)'
        : '📄 ' + r.name
      : r.name;
  }
  function cellTip(x) {
    if (!x) return 'tego wyjścia nie ma w buildzie';
    if (x.ref) return 'referencja';
    let t = clsName(x.cls);
    if (x.why) t += ': ' + x.why;
    if (x.kind === 'out' && x.diff)
      t += `<br>${U.fmt(x.diff)} z ${U.fmt(x.n)} elementów różnych, pierwszy [${x.first}]${x.type === 'f32' || x.type === 'f64' ? `<br>${fmtUlp(x.scaleUlp)} ULP skali, |Δ| ${x.maxAbs.toExponential(2)}` : `, |Δ| do ${U.fmt(x.maxAbs)}`}`;
    if (x.kind === 'file' && x.cls !== 'same') t += `<br>pierwsza różnica w linii ${x.line}`;
    if (x.how === 'arg') t += '<br>dopasowane po nazwie parametru';
    if (x.how === 'pos') t += '<br>dopasowane po kolejności';
    return t;
  }
  function matrixPanel(c, groups) {
    const sel = S.outSel || {};
    const cell = (k, i) => {
      const x = c.cells.get(k).row.get(i);
      if (!x) return '<td class="c na" data-tip="brak tego wyjścia">·</td>';
      const lv = x.ref ? 0 : level(x.cls);
      const sym = x.ref
        ? 'ref'
        : (x.cls === 'round' || x.cls === 'float') && x.scaleUlp && Number.isFinite(x.scaleUlp)
          ? OC[x.cls].sym + fmtUlp(x.scaleUlp)
          : OC[x.cls].sym;
      const cls = x.ref ? 'na refc' : lv === 2 ? 'fail' : lv === 1 ? 'warn' : x.cls === 'skip' ? 'na' : 'pass';
      return `<td class="c ${cls}${sel.key === k && sel.row === i ? ' on' : ''}" data-ocell="${esc(k)}" data-row="${i}" data-tip="${esc(cellTip(x))}">${sym}</td>`;
    };
    return `<div class="panel"><h2>Każde wyjście w każdym buildzie</h2><p class="sub">= identyczne bity · ≈n różnica float o n ULP skali wyjścia (zaokrąglenia) · ≉ float poza tolerancją · ≠ inne liczby całkowite lub tekst · ✗ brak wyjścia. Kliknij komórkę, żeby zobaczyć wartości.</p>
    <div class="scroll"><table class="tmx"><thead><tr><th rowspan="2">wyjście</th>${groups.map((g) => `<th colspan="${g.ks.length}" class="vg" style="--c:${SER[g.i % 8]}">${esc(g.v.id)} · ${esc(g.v.name)}</th>`).join('')}</tr>
    <tr>${groups.map((g) => g.ks.map((k) => `<th class="cfg"><span>${esc(M(k).c.label)}</span></th>`).join('')).join('')}</tr></thead>
    <tbody>${c.rows.map((r, i) => `<tr><th class="tn">${esc(rowLabel(r))}${r.type && r.kind === 'out' ? ` <small class="muted">${esc(r.type)}</small>` : ''}</th>${groups.map((g) => g.ks.map((k) => cell(k, i)).join('')).join('')}</tr>`).join('')}
    <tr class="outs"><th class="tn">cały build</th>${groups
      .map((g) =>
        g.ks
          .map((k) => {
            const x = c.cells.get(k);
            const lv = k === c.ref ? 0 : level(x.cls);
            return `<td class="c ${k === c.ref ? 'na refc' : lv === 2 ? 'fail' : lv === 1 ? 'warn' : 'pass'}" data-tip="${esc(k === c.ref ? 'referencja' : clsName(x.cls))}">${k === c.ref ? 'ref' : OC[x.cls].sym}</td>`;
          })
          .join(''),
      )
      .join('')}</tr></tbody></table></div></div>`;
  }

  // ------------------------------------------------------------------ podgląd wartości
  function pickSel(c) {
    const keys = okKeys();
    let sel = S.outSel;
    if (!sel || !keys.includes(sel.key) || !c.rows[sel.row]) {
      // domyślnie: najpoważniejsza różnica (najpierw całkowite), potem zaokrąglenia, na końcu identyczne
      let found = null;
      for (const cls of ['int', 'shape', 'text', 'float', 'round', 'same'])
        for (const [k, x] of c.cells)
          if (!found && k !== c.ref)
            for (const [i, y] of x.row) if (!found && y.cls === cls) found = { key: k, row: i };
      sel = found || { key: keys.find((k) => k !== c.ref) || c.ref, row: 0 };
      S.outSel = sel;
    }
    return sel;
  }
  function findOut(m, r, refName) {
    if (!m) return null;
    if (r.kind === 'file') return (m.run.files || []).find((f) => f.name === r.name) || null;
    const outs = m.run.outputs || [];
    return outs.find((o) => o.name === r.name) || outs.find((o) => o.name === refName) || null;
  }
  function previewHtml(c) {
    if (c.empty) return '<h2>Podgląd wyjść</h2><p class="muted">Brak wyjść do pokazania.</p>' + logsHtml(M(S.sel));
    const sel = pickSel(c);
    const r = c.rows[sel.row];
    const m = M(sel.key),
      ref = M(c.ref);
    const x = c.cells.get(sel.key).row.get(sel.row);
    const cur = x && x.name ? findOut(m, Object.assign({}, r, { name: x.name }), r.name) : findOut(m, r);
    const base = findOut(ref, r);
    const head = `<div class="head2"><h2>Podgląd: ${esc(rowLabel(r))}</h2><div class="row">
      <label class="fld">Wyjście <select id="oRow">${c.rows.map((q, i) => `<option value="${i}"${i === sel.row ? ' selected' : ''}>${esc(rowLabel(q))}</option>`).join('')}</select></label>
      <label class="fld">Build <select id="oKey">${okKeys()
        .map(
          (k) =>
            `<option value="${esc(k)}"${k === sel.key ? ' selected' : ''}>${esc(M(k).label)}${k === c.ref ? ' (referencja)' : ''}</option>`,
        )
        .join('')}</select></label>
      ${cur || base ? '<button class="btn" id="oCsv">Pobierz CSV</button>' : ''}</div></div>`;
    let body;
    if (r.kind === 'file') body = fileHtml(base, cur, m, ref, sel.key === c.ref);
    else if (!cur && !base) body = '<p class="muted">Ten build nie wysłał tego wyjścia.</p>';
    else body = valuesHtml(base, cur, m, ref, x, sel.key === c.ref);
    return (
      head +
      (x && !x.ref ? `<p>${statusHtml(x.cls)}${x.why ? ` <span class="muted">${esc(x.why)}</span>` : ''}</p>` : '') +
      body +
      logsHtml(m)
    );
  }
  function valuesHtml(base, cur, m, ref, x, isRef) {
    const a = base ? base.values : [],
      b = cur ? cur.values : [];
    const n = Math.max(a.length, b.length);
    const fl = /^f/.test((cur || base).type);
    const show = (v) => (v == null ? '—' : fl ? fmtNum(v) : U.fmt(v));
    if (n === 1) {
      const d = b[0] - a[0];
      return `<div class="kpis sm"><div class="kpi"><span>Referencja · ${esc(ref.label)}</span><b>${esc(show(a[0]))}</b></div>${isRef ? '' : `<div class="kpi"><span>${esc(m.label)}</span><b>${esc(show(b[0]))}</b></div><div class="kpi"><span>Różnica</span><b>${d === 0 ? '0' : Number.isFinite(d) ? esc(fl ? d.toExponential(3) : U.fmt(d)) : '—'}</b>${x && x.type === 'f32' && x.maxUlp ? `<small>${U.fmt(x.maxUlp)} ULP</small>` : ''}</div>`}</div>`;
    }
    const vi = CL.ViewsHelpers.vIndex ? CL.ViewsHelpers.vIndex(m.v.id) : 0;
    const diffIdx = [];
    for (let i = 0; i < n && diffIdx.length < 2000; i++)
      if (a[i] !== b[i] && !(Number.isNaN(a[i]) && Number.isNaN(b[i]))) diffIdx.push(i);
    const lim = 200;
    const rows = [];
    const showIdx = isRef
      ? [...Array(Math.min(n, lim)).keys()]
      : diffIdx.length
        ? diffIdx.slice(0, lim)
        : [...Array(Math.min(n, lim)).keys()];
    for (const i of showIdx) {
      const d = b[i] - a[i];
      rows.push(
        `<tr${!isRef && a[i] !== b[i] ? ' class="diffrow"' : ''}><td class="n">${i}</td><td class="n">${esc(show(a[i]))}</td>${isRef ? '' : `<td class="n">${esc(show(b[i]))}</td><td class="n">${a[i] === b[i] || !Number.isFinite(d) ? (a[i] === b[i] ? '0' : '—') : esc(fl ? d.toExponential(2) : U.fmt(d))}</td>${fl ? `<td class="n">${a[i] === b[i] ? '0' : U.fmt(ulpDist(a[i], b[i], cur.type))}</td>` : ''}`}</tr>`,
      );
    }
    return `<div class="grid2"><div><h3>Wartości</h3><div class="fig sm" id="oChart"></div>${
      isRef
        ? ''
        : Ch.legend([
            { color: 'var(--faint)', label: 'referencja · ' + ref.label },
            { color: SER[vi % 8], label: m.label },
          ])
    }</div>
      ${isRef ? '' : `<div><h3>Różnica: build − referencja</h3><div class="fig sm" id="oDelta"></div></div>`}</div>
      <h3 class="mt">${isRef ? `Pierwsze ${Math.min(n, lim)} z ${U.fmt(n)} wartości` : diffIdx.length ? `${diffIdx.length >= 2000 ? 'Ponad 2000' : U.fmt(diffIdx.length)} z ${U.fmt(n)} elementów różnych${diffIdx.length > lim ? ` (pokazuję pierwsze ${lim})` : ''}` : `Wszystkie ${U.fmt(n)} elementów identyczne (pierwsze ${Math.min(n, lim)})`}</h3>
      <div class="scroll tall"><table class="tbl"><thead><tr><th class="n">#</th><th class="n">referencja</th>${isRef ? '' : `<th class="n">ten build</th><th class="n">Δ</th>${fl ? '<th class="n">ULP</th>' : ''}`}</tr></thead><tbody>${rows.join('')}</tbody></table></div>
      ${fl && !isRef ? '<p class="note">ULP to odstęp między sąsiednimi liczbami float; rośnie razem z wartością. <b>ULP skali</b> (≈n w macierzy powyżej) to max |Δ| podzielone przez ten odstęp przy największej wartości wyjścia: 1–4 to zwykle inna kolejność działań albo VFMA zamiast VMUL + VADD, setki i więcej wskazują inny algorytm (np. przybliżenie z tablicy) albo błąd. Kolumna ULP liczy kroki dla każdej liczby osobno, więc przy wartościach bliskich zera bywa duża, choć różnica jest pomijalna.</p>' : ''}`;
  }
  function ulpDist(a, b, type) {
    if (type === 'f32') {
      const t = CL.Thumb.f32bits;
      const ia = t(a) | 0,
        ib = t(b) | 0;
      const oa = ia < 0 ? -2147483648 - ia : ia,
        ob = ib < 0 ? -2147483648 - ib : ib;
      return Math.abs(oa - ob);
    }
    return Math.round(Math.abs(a - b) / R.ulpAt64(Math.max(Math.abs(a), Math.abs(b)))) || 0;
  }
  function fmtNum(v) {
    if (!Number.isFinite(v)) return String(v);
    if (v === 0) return Object.is(v, -0) ? '-0' : '0';
    const a = Math.abs(v);
    return a >= 1e6 || a < 1e-4 ? v.toExponential(6) : String(+v.toPrecision(9));
  }
  function fileHtml(base, cur, m, ref, isRef) {
    if (!cur && !base) return '<p class="muted">Ten build nie utworzył tego pliku.</p>';
    const meta = (f) => (f ? `${U.fmtB(f.size)}${f.truncated ? ', obcięty do 1 MiB' : ''}` : 'brak');
    if (isRef || !base || !cur || base.text === cur.text)
      return `<p class="muted">${esc((cur || base).name)}: ${meta(cur || base)}${!isRef && base && cur ? ', identyczny z referencją' : ''}</p><pre class="log ofile">${esc((cur || base).text.slice(0, 200000))}</pre>`;
    return `<p class="muted">Referencja ${meta(base)} · ten build ${meta(cur)}. Poniżej różnice (− referencja, + ten build).</p><div class="diff ofile">${U.diffHtml(base.text.slice(0, 200000), cur.text.slice(0, 200000), 2)}</div>`;
  }
  function logsHtml(m) {
    if (!m || !m.run || !m.run.logs || !m.run.logs.length) return '';
    return `<h3 class="mt">CL_LOG w ${esc(m.label)}</h3><pre class="log">${esc(m.run.logs.slice(0, 200).join('\n'))}</pre>`;
  }
  function bindPreview(el, c) {
    const r = U.$('#oRow', el),
      k = U.$('#oKey', el);
    if (r)
      r.onchange = () => {
        S.outSel = { key: S.outSel.key, row: +r.value };
        A.render();
      };
    if (k)
      k.onchange = () => {
        S.outSel = { key: k.value, row: S.outSel.row };
        A.render();
      };
    if (c.empty) return;
    const sel = S.outSel,
      row = c.rows[sel.row],
      m = M(sel.key),
      ref = M(c.ref);
    const x = c.cells.get(sel.key).row.get(sel.row);
    const cur = x && x.name ? findOut(m, Object.assign({}, row, { name: x.name }), row.name) : findOut(m, row);
    const base = findOut(ref, row);
    const csv = U.$('#oCsv', el);
    if (csv)
      csv.onclick = () => {
        if (row.kind === 'file') {
          const f = cur || base;
          U.download(f.name.replace(/[^\w.-]+/g, '_'), f.text);
          return;
        }
        const a = base ? base.values : [],
          b = cur ? cur.values : [];
        const lines = ['indeks;referencja;build;roznica'];
        for (let i = 0; i < Math.max(a.length, b.length); i++)
          lines.push([i, a[i] ?? '', b[i] ?? '', a[i] != null && b[i] != null ? b[i] - a[i] : ''].join(';'));
        U.download((row.name + '_' + sel.key).replace(/[^\w.-]+/g, '_') + '.csv', lines.join('\n') + '\n', 'text/csv');
      };
    if (row.kind !== 'out' || !(cur || base)) return;
    const a = base ? base.values : [],
      b = cur ? cur.values : [];
    if (Math.max(a.length, b.length) < 2) return;
    const isRef = sel.key === c.ref;
    const vi = CL.ViewsHelpers.vIndex ? CL.ViewsHelpers.vIndex(m.v.id) : 0;
    const fmtTip = (v) => (/^f/.test((cur || base).type) ? fmtNum(v) : U.fmt(v));
    const series = isRef
      ? [{ label: 'referencja', color: SER[vi % 8], values: a }]
      : [
          { label: 'referencja', color: 'var(--faint)', values: a, dash: true },
          { label: m.label, color: SER[vi % 8], values: b },
        ];
    Ch.line(U.$('#oChart', el), series, { yLabel: 'wartość', tipFmt: fmtTip, fmt: axisFmt(a.concat(b)) });
    if (!isRef) {
      const d = b.map((v, i) => v - a[i]);
      Ch.line(U.$('#oDelta', el), [{ label: 'Δ', color: SER[vi % 8], values: d }], {
        yLabel: 'Δ',
        zero: true,
        tipFmt: (v) => (/^f/.test((cur || base).type) ? v.toExponential(3) : U.fmt(v)),
        fmt: axisFmt(d),
      });
    }
  }
  function axisFmt(vals) {
    const mx = Math.max(0, ...vals.filter(Number.isFinite).map(Math.abs));
    return (v) => (mx && (mx < 1e-3 || mx >= 1e6) ? v.toExponential(1) : U.fmt(v, mx < 10 ? 3 : mx < 1000 ? 1 : 0));
  }

  // ------------------------------------------------------------------ skąd są wyjścia
  function sourcesPanel(refM) {
    let lines = [];
    try {
      const v = S.variants.find((x) => x.id === refM.v.id) || S.variants[0];
      const main = S.manualMain || H.variantFiles(v, S.bench, S.tests, null).files['cl_main.c'];
      lines = main.split('\n').filter((l) => /CL_OUTPUT|printf|fopen|fwrite|fputs/.test(l));
    } catch (e) {
      /* bez listy */
    }
    return `<div class="panel"><h2>Skąd biorą się wyjścia</h2><p class="sub">Każdy build to prawdziwy kod ARM z kompilatora, wykonany instrukcja po instrukcji w emulatorze Cortex-M w przeglądarce. Nic nie jest kompilowane na PC. Program główny (harness <code>cl_main.c</code>, generowany z panelu „Co mierzymy” albo pisany ręcznie) wysyła wyniki do emulatora tymi liniami:</p>
    ${lines.length ? `<pre class="log">${esc(lines.map((l) => l.trim()).join('\n'))}</pre>` : '<p class="muted">Harness nie ma linii z <code>CL_OUTPUT</code>, <code>printf</code> ani <code>fopen</code>.</p>'}
    <p class="note">W ręcznym harnessie możesz dodać własne: <code>CL_OUTPUT_F32/I32/Q15/F64("nazwa", wsk, n)</code>, <code>printf</code> (stdout) i <code>fopen("plik.csv", "w")</code> + <code>fprintf</code>. GCC z newlib-nano: przy <code>%f</code> CortexLab sam dodaje <code>-u _printf_float</code>. Ostatnia linia bez <code>\\n</code> pojawi się dopiero po <code>fflush(stdout)</code>. Buildy demo (clang bez newlib) nie mają <code>printf</code>.</p></div>`;
  }

  CL.Outputs = { summary, headline, kpiHtml, alertHtml };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
