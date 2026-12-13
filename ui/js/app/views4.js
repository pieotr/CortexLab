/* CortexLab 3.0 — zakładki Przegląd (pulpit wniosków ze wszystkich buildów) i Analiza (jeden build w głąb:
   przestoje, rodzaje instrukcji, funkcje, pętle, wyrównanie skoków, zegar i flash, zmienność, pewność modelu). */
(function (CL) {
  'use strict';
  const U = CL.U,
    S = CL.S,
    A = CL.App,
    I = CL.Insights;
  const V = CL.Views;
  const esc = U.esc;
  const { M, keysOk, nobr } = CL.ViewsHelpers;

  const LEVEL = {
    2: ['bad', 'Błąd', '✕'],
    1: ['warn', 'Uwaga', '!'],
    0: ['info', 'Wskazówka', 'i'],
    '-1': ['good', 'Wynik', '✓'],
  };
  /** Wyniki eksperymentów (zegar/flash, wyrównanie) dla build + benchmark z bieżącego przebiegu. */
  const exp = new Map();
  const expKey = (m, what) => `${S.results.stamp}|${m.key}|${m.bench.id}|${what}|${hashCore(m.core)}`;
  function hashCore(c) {
    const s = JSON.stringify(c);
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return h;
  }

  // ------------------------------------------------------------------ wspólne
  function benchSel() {
    // z każdego wykonanego buildu, nie tylko z tych z pomiarem: inaczej po złym wyborze lista by znikła
    const names = I.benchNames();
    if (names.length < 2) return '';
    return `<label class="fld">Benchmark <select id="v4Bench">${names.map((x, i) => `<option value="${i}"${i === S.benchIdx ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
  }
  function bindCommon(el) {
    const s = U.$('#v4Bench', el);
    if (s)
      s.onchange = () => {
        S.benchIdx = +s.value;
        A.render();
      };
    U.$$('[data-fgo]', el).forEach((b) =>
      b.addEventListener('click', () => {
        if (b.dataset.fkey) S.sel = b.dataset.fkey;
        A.setTab(b.dataset.fgo);
      }),
    );
  }
  /** Poziomy pasek z segmentów (2 px przerwy między segmentami), podpowiedź na każdym. */
  function stack(segs, total, o) {
    o = o || {};
    const tot = total || segs.reduce((a, s) => a + s.v, 0) || 1;
    return `<div class="stackbar${o.tall ? ' tall' : ''}" role="img" aria-label="${esc(o.aria || '')}">${segs
      .filter((s) => s.v > 0)
      .map(
        (s) =>
          `<i style="flex-grow:${((1000 * s.v) / tot).toFixed(2)};background:${s.color}" data-tip="<b>${esc(s.label)}</b><br>${cyc(s.v)} (${U.fmt((100 * s.v) / tot, 1)} %)"></i>`,
      )
      .join('')}</div>`;
  }
  function legend(segs, total) {
    const tot = total || segs.reduce((a, s) => a + s.v, 0) || 1;
    return `<div class="legend">${segs
      .filter((s) => s.v > 0)
      .map(
        (s) =>
          `<span><i style="background:${s.color}"></i>${esc(s.label)} <b>${(100 * s.v) / tot < 0.05 ? '&lt;' + U.fmt(0.1, 1) : U.fmt((100 * s.v) / tot, s.v / tot < 0.1 ? 1 : 0)} %</b></span>`,
      )
      .join('')}</div>`;
  }
  /** Odcinki paska „Gdzie idą cykle”: wykonanie (zawsze var(--line2)) i grupy przestojów w stałej kolejności
   *  (rodzeństwo, np. skok i błędna predykcja, to jeden odcinek; tabela pod paskiem ma przyczyny osobno). */
  function stallSegs(bn, bench, pre) {
    const P = CL.Pipeline;
    return [{ v: bn.exec, color: P.EXEC_COL, label: 'wykonanie bez przestojów' }].concat(
      P.stallGroups(bench.reasons).map((g) => ({ v: g.cyc, color: g.color, label: pre + g.label })),
    );
  }
  /** Pasek wartości w komórce tabeli. */
  const cellBar = (v, max, color) =>
    `<span class="cbar"><i style="width:${Math.max(0.5, (100 * v) / (max || 1)).toFixed(1)}%${color ? ';background:' + color : ''}"></i></span>`;
  const hex = (a) => '0x' + (a >>> 0).toString(16);
  /** Liczba z odmianą słowa „cykl” (1 cykl, 2 cykle, 5 cykli). */
  const cyc = (n) => U.pl(n, 'cykl', 'cykle', 'cykli');
  function pickBuild() {
    const ks = keysOk();
    if (!ks.length) return null;
    if (ks.includes(S.sel)) return M(S.sel);
    const rk = I.ranking(ks.map(M));
    return rk ? rk.fastest : M(ks[0]);
  }

  // ================================================================== PRZEGLĄD
  function welcome(el) {
    const ex = (CL.Examples && CL.Examples.list) || [];
    const pick = ['dot', 'fir', 'q15', 'cm_fir', 'irq', 'double']
      .map((id) => ex.find((e) => e.id === id))
      .filter(Boolean);
    el.innerHTML = `<section class="band">
      <div class="hero3"><div><p class="eyebrow">CortexLab ${esc(CL.VERSION || '')}</p><h1>Ile cykli naprawdę zajmuje Twój kod na Cortex-M?</h1>
      <p class="lede">Kompiluje kilka wariantów kodu w kilku konfiguracjach, uruchamia je w emulatorze z modelem czasu rdzenia i pokazuje, co jest szybsze, dlaczego i co z tym zrobić. Model Cortex-M4 sprawdzono instrukcja po instrukcji na płytce NUCLEO-G474RE.</p></div></div>
      <div class="steps">
        <div class="step"><b>1</b><h3>Kod</h3><p>Weź przykład albo wklej własną funkcję i zaznacz, co mierzyć.</p><button class="btn" data-go="kod">Otwórz Kod</button></div>
        <div class="step"><b>2</b><h3>Uruchom</h3><p>Wszystkie warianty × konfiguracje, emulacja i testy. Skrót: <kbd>Ctrl</kbd>+<kbd>Enter</kbd>.</p><button class="btn pri" data-runall>${esc(A.runLabel())}</button></div>
        <div class="step"><b>3</b><h3>Wnioski</h3><p>Tutaj pojawi się ranking, wąskie gardła i konkretne poprawki. Szczegóły w zakładce Analiza.</p><button class="btn" data-go="analiza">Co analizuje?</button></div>
      </div>
      ${pick.length ? `<div class="panel"><h2>Przykłady na start</h2><p class="sub">Każdy ma dwa warianty kodu i gotowe wyniki demo, więc działa także bez kompilatora.</p><div class="excards">${pick.map((e) => `<button class="excard" data-ex="${esc(e.id)}"><b>${esc(e.title)}</b><small>${esc((e.blurb || '').split('. ')[0])}.</small></button>`).join('')}</div></div>` : ''}
      <p class="note">Wszystko jest też pod <kbd>Ctrl</kbd>+<kbd>K</kbd>: zakładki, przykłady, instrukcje ISA i funkcje CMSIS. Lista skrótów: <kbd>?</kbd>.</p>
    </section>`;
    U.$$('[data-ex]', el).forEach((b) => (b.onclick = () => A.openExample && A.openExample(b.dataset.ex)));
  }

  function findingHtml(f) {
    const [cls, word, ico] = LEVEL[f.level];
    return `<li class="fnd ${cls}"><span class="fi" aria-hidden="true">${ico}</span><div><b><span class="vh">${word}: </span>${esc(f.title)}</b><p>${f.text}</p>${f.tab ? `<button class="lnk" data-fgo="${esc(f.tab)}"${f.key ? ` data-fkey="${esc(f.key)}"` : ''}>${esc(tabName(f.tab))}</button>` : ''}</div></li>`;
  }
  const tabName = (t) => (A.TABS.find((x) => x[0] === t) || [t, t])[1];

  V.przeglad = (el) => {
    if (!S.results) return welcome(el);
    const list = I.builds();
    const fnd = I.findings();
    if (!list.length) {
      // błędy, przeciążenie przerwaniami albo program bez okna pomiaru: wyjaśnienie we wnioskach, wybór benchmarku
      // zostaje (bez niego po złym wyborze nie byłoby jak wrócić)
      const w = I.whyEmpty();
      el.innerHTML = `<section class="band"><div class="head2"><div><p class="eyebrow">Przegląd</p><h1>${nobr(esc(w ? w.title : 'Żaden build nie dał wyniku'))}</h1></div><div class="row">${benchSel()}</div></div><ul class="fnds">${fnd.map(findingHtml).join('')}</ul></section>`;
      bindCommon(el);
      return;
    }
    const rk = I.ranking(list);
    const f = rk.fastest;
    const useUs = rk.mixedCores;
    const sel = pickBuild();
    const nBad = fnd.filter((x) => x.level >= 1).length;
    const tp = list.reduce((a, m) => a + m.tPass, 0),
      tt = list.reduce((a, m) => a + m.tTot, 0);
    // różnica do 5 % to remis: „najszybszy” i „1,0× szybciej” nic by nie mówiły
    const spread = I.time(rk.slowest) / I.time(f);
    // odniesieniem jest build bazowy (jak w Porównaniu), nie najwolniejszy: -O0 albo M0 dawałyby setki razy
    const b = list.find((m) => m.key === S.base) || list[0];
    const xb = I.time(b) / I.time(f);
    const h1 =
      list.length === 1
        ? `${esc(f.label)}: ${cyc(f.cyc)}`
        : spread > 1.05
          ? f.key === b.key
            ? `${esc(f.label)}, build bazowy, jest najszybszy`
            : xb > 1.005
              ? `${esc(f.label)} jest najszybszy: ${I.fmtX(xb)}× szybciej niż bazowy ${esc(b.label)}`
              : `${esc(f.label)} jest najszybszy, a bazowy ${esc(b.label)} jest równie szybki`
          : spread > 1.0005
            ? `Bez wyraźnego zwycięzcy: czasy buildów różnią się najwyżej o ${U.fmt(100 * (spread - 1), 1)} %`
            : 'Bez wyraźnego zwycięzcy: wszystkie buildy mają ten sam czas';
    const vals = rk.byTime.slice(0, 16).map((m) => (useUs ? I.time(m) : m.cyc));
    const maxV = Math.max(...vals),
      minV = Math.min(...vals);
    // przy rozrzucie ponad ×20 (np. M0 obok M7) skala logarytmiczna, żeby szybkie buildy nie miały pustych pasków
    const logBar = minV > 0 && maxV / minV > 20;
    const barOf = (v) => (logBar ? cellBar(1 + Math.log(v / minV), 1 + Math.log(maxV / minV)) : cellBar(v, maxV));
    const pareto = new Set(rk.pareto.map((m) => m.key));
    const rows = rk.byTime
      .slice(0, 16)
      .map((m) => {
        const v = useUs ? I.time(m) : m.cyc;
        return `<tr class="${m.key === sel.key ? 'sel' : ''}" data-k="${esc(m.key)}"><td class="nw">${esc(m.label)}${pareto.has(m.key) ? ' <span class="tag pareto" data-tip="Front Pareto: żaden inny build nie jest jednocześnie szybszy i mniejszy.">Pareto</span>' : ''}</td><td class="n">${useUs ? U.fmtUs(m.cyc, m.mhz) : U.fmt(m.cyc)}</td><td class="wbar">${barOf(v)}</td><td class="n">${I.fmtX(useUs ? I.time(m) / I.time(f) : m.cyc / f.cyc)}×</td><td class="n">${U.fmtB(m.flash)}</td><td class="n">${m.tTot ? (m.tPass === m.tTot ? '<span class="ok">✓</span>' : `<span class="err">${m.tPass}/${m.tTot}</span>`) : '–'}</td></tr>`;
      })
      .join('');
    const bn = I.bottlenecks(sel.bench, sel.core);
    const mx = I.mix(sel.bench);
    const bnSegs = bn ? stallSegs(bn, sel.bench, 'przestój: ') : [];
    const mxSegs = mx.map((r) => ({ v: r.cyc, color: r.color, label: r.label }));
    el.innerHTML = `<section class="band">${CL.ViewsHelpers.staleNote()}
      <div class="head2"><div><p class="eyebrow">Przegląd</p><h1>${nobr(h1)}</h1><p class="lede">${U.pl(list.length, 'build', 'buildy', 'buildów')}${spread > 1.05 ? ` (czasy od ${useUs ? U.fmtUs(f.cyc, f.mhz) : cyc(f.cyc)} do ${useUs ? U.fmtUs(rk.slowest.cyc, rk.slowest.mhz) : cyc(rk.slowest.cyc)})` : ''}, benchmark „${esc(f.bench.name)}”, ${esc([...new Set(list.map((m) => m.core.short + ' @ ' + m.mhz + ' MHz'))].join(', '))}${S.results.demo ? ' · <span class="tag">dane demo</span>' : ''}</p></div>
      <div class="row">${benchSel()}</div></div>
      <div class="kpis">
        <div class="kpi"><span>Najszybciej</span><b>${U.fmt(f.cyc)}</b><small>${U.plw(f.cyc, 'cykl', 'cykle', 'cykli')} · ${U.fmtUs(f.cyc, f.mhz)} przy ${f.mhz} MHz</small></div>
        <div class="kpi"><span>Najmniejszy flash</span><b>${rk.smallest ? U.fmtB(rk.smallest.flash) : '–'}</b><small>${rk.smallest ? esc(rk.smallest.label) : ''}</small></div>
        <div class="kpi${tp < tt ? ' bad' : ''}"><span>Testy</span><b>${tt ? tp + '/' + tt : '–'}</b><small>${tt ? (tp < tt ? 'są błędy' : 'wszystkie przechodzą') : 'brak testów'}${tt && list.length < S.results.order.length ? ` w ${list.length} z ${U.pl(S.results.order.length, 'buildu', 'buildów', 'buildów')}` : ''}</small></div>
        ${CL.Outputs ? CL.Outputs.kpiHtml() : ''}
        <div class="kpi${nBad ? ' warnk' : ''}"><span>Do sprawdzenia</span><b>${nBad}</b><small>${nBad ? 'błędy i ostrzeżenia poniżej' : 'nic pilnego'}</small></div>
      </div>
      <div class="grid2 ov">
        <div>
          <div class="panel"><h2>Wnioski</h2><p class="sub">Od najważniejszych. Analizy pojedynczego buildu dotyczą: <b>${esc(sel.label)}</b> (zmienisz w Analizie albo klikając wiersz rankingu).</p>
            <ul class="fnds">${fnd.map(findingHtml).join('') || '<li class="fnd good"><span class="fi">✓</span><div><b>Bez uwag</b><p>Testy przechodzą, wyjścia się zgadzają, brak dużych przestojów.</p></div></li>'}</ul></div>
          <div class="panel"><div class="row between"><h2>${esc(sel.label)} w skrócie</h2><button class="lnk" data-fgo="analiza" data-fkey="${esc(sel.key)}">pełna analiza</button></div>
            <h3 class="mt0">Gdzie idą cykle</h3>${stack(bnSegs, sel.bench.cycles, { aria: 'Podział cykli' })}${legend(bnSegs, sel.bench.cycles)}
            <h3 class="mt">Rodzaje instrukcji</h3>${stack(mxSegs, null, { aria: 'Rodzaje instrukcji' })}${legend(mxSegs)}</div>
        </div>
        <div class="panel"><h2>Ranking${useUs ? ' (czas, różne rdzenie)' : ''}</h2><p class="sub">${useUs ? 'Buildy mają różne rdzenie i zegary, więc porównuję czas, nie cykle.' : 'Cykle benchmarku; × to krotność najszybszego.'} Kliknij wiersz, żeby go przeanalizować. <span class="tag pareto">Pareto</span>: żaden inny build nie jest jednocześnie szybszy i mniejszy.</p>
          <div class="scroll"><table class="tbl tight rank"><thead><tr><th>build</th><th class="n">${useUs ? 'czas' : 'cykle'}</th><th${logBar ? ' class="muted" data-tip="Skala logarytmiczna: czasy różnią się ponad ×20."' : ''}>${logBar ? 'log' : ''}</th><th class="n">×</th><th class="n">flash</th><th class="n">testy</th></tr></thead><tbody>${rows}</tbody></table></div>
          ${list.length > 16 ? `<p class="note">Pokazano 16 z ${list.length}. Wszystkie: <button class="lnk" data-go="porownanie">Porównanie</button></p>` : ''}</div>
      </div>
    </section>`;
    bindCommon(el);
    U.$$('tr[data-k]', el).forEach(
      (tr) =>
        (tr.onclick = () => {
          S.sel = tr.dataset.k;
          A.render();
        }),
    );
  };

  // ================================================================== ANALIZA
  function noRes(el) {
    // jest wynik, ale bez pomiaru benchmarku (błędy, przeciążenie, brak okna CL_BENCH): powód nad opisem zakładki
    const w = S.results ? I.whyEmpty() : null;
    el.innerHTML = `<section class="band"><p class="eyebrow">Analiza</p><h1>Analiza jednego buildu w głąb</h1>
      ${w ? `<div class="callout warn" role="status"><b>${esc(w.title)}.</b> Szczegóły w zakładce <button class="lnk" data-go="przeglad">Przegląd</button>. ${benchSel()}</div>` : ''}
      <p class="lede">Po uruchomieniu porównania znajdziesz tu dla wybranego buildu:</p>
      <ul class="feat">
        <li><b>Gdzie idą cykle</b>: wykonanie i przestoje wg przyczyny, z poradą, co z nimi zrobić.</li>
        <li><b>Rodzaje instrukcji</b>: ALU, pamięć, skoki, FPU, mnożenia.</li>
        <li><b>Najdroższe funkcje i pętle</b>: cykle na iterację, udział w czasie.</li>
        <li><b>Wyrównanie skoków</b>: 32-bitowe cele skoków pod adresem 4n+2, każdy skok tam o cykl dłuższy (zmierzone na M4).</li>
        <li><b>Co jeśli: zegar i flash</b>: ten sam program przy 16…170 MHz z wait-states STM32G4, z ART i bez.</li>
        <li><b>Zmienność</b>: zimny i rozgrzany potok, rozrzut między zestawami danych.</li>
        <li><b>Pewność modelu</b>: co sprawdzono na płytce, a co pochodzi z dokumentacji.</li>
      </ul>
      <div class="row"><button class="btn pri" data-runall>${esc(A.runLabel())}</button><button class="btn" data-go="kod">Kod</button></div></section>`;
    if (w) bindCommon(el);
  }

  V.analiza = (el) => {
    if (!S.results || !keysOk().length) return noRes(el);
    const m = pickBuild();
    const b = m.bench;
    const bn = I.bottlenecks(b, m.core);
    const mx = I.mix(b);
    const hot = I.hot(m, 12);
    const lp = I.loops(m).slice(0, 12);
    const mis = I.misaligned(m);
    const f4 = I.fetch42(m);
    const lp42 = f4 ? I.loops(m).filter((l) => l.n42 > l.n40 && (l.n42 - l.n40) * f4.rate >= 0.005 * b.cycles) : [];
    const vr = I.variability(b);
    const sf = I.softFloat(m);
    const conf = I.confidence(m.core.id);
    const ks = keysOk();
    const bnSegs = stallSegs(bn, b, '');
    const misCost = mis.reduce((a, x) => a + x.cost, 0);
    const ac = exp.get(expKey(m, 'align'));
    const sw = exp.get(expKey(m, 'sweep'));
    const hotMax = hot.list.length ? hot.list[0].cyc : 1;
    const lpMax = lp.length ? Math.max(...lp.map((l) => l.cyc)) : 1;
    const prov = conf.prov;
    const provTot = Object.values(prov).reduce((a, x) => a + x, 0) || 1;

    el.innerHTML = `<section class="band">${CL.ViewsHelpers.staleNote()}
      <div class="head2"><div><p class="eyebrow">Analiza</p><h1>${nobr(esc(m.label))}</h1><p class="lede">${esc(m.core.name)} przy ${m.mhz} MHz, benchmark „${esc(b.name)}”, wariant ${esc(m.v.id)}${m.v.name && m.v.name !== m.v.id ? `: ${esc(m.v.name)}` : ''}.</p></div>
        <div class="row"><label class="fld">Build <select id="v4Key">${ks.map((k) => `<option value="${esc(k)}"${k === m.key ? ' selected' : ''}>${esc(M(k).label)}</option>`).join('')}</select></label>${benchSel()}</div></div>
      <div class="kpis">
        <div class="kpi"><span>Cykle</span><b>${U.fmt(b.cycles)}</b><small>${U.fmtUs(b.cycles, m.mhz)} przy ${m.mhz} MHz</small></div>
        <div class="kpi"><span>Instrukcje</span><b>${U.fmt(b.ins)}</b><small>${U.fmt(bn.ipc, 2)} instrukcji na cykl</small></div>
        <div class="kpi"><span>Przestoje</span><b>${U.fmt((100 * bn.stall) / (b.cycles || 1), 1)} %</b><small>${cyc(bn.stall)}</small></div>
        <div class="kpi"><span>Flash / RAM</span><b>${U.fmtB(m.flash)}</b><small>RAM ${U.fmtB(m.ram)}</small></div>
        <div class="kpi wd conf-${conf.cls}"><span>Model rdzenia</span><b>${esc(conf.level)}</b><small><button class="lnk" data-jump="v4Conf">skąd te liczby? ↓</button></small></div>
      </div>

      <div class="grid2 even">
        <div class="panel"><h2>Gdzie idą cykle</h2><p class="sub">Wykonanie instrukcji i przestoje potoku wg przyczyny. Przestój to cykl, w którym instrukcja czeka (na dane, wynik, pobranie kodu).</p>
          ${stack(bnSegs, b.cycles, { tall: true, aria: 'Podział cykli' })}${legend(bnSegs, b.cycles)}
          ${bn.list.length ? `<div class="scroll"><table class="tbl tight mt"><thead><tr><th>przestój</th><th class="n">cykle</th><th class="n">%</th><th>co zrobić</th></tr></thead><tbody>${bn.list.map((r) => `<tr><td><i class="sw" style="background:${r.color}"></i>${esc(r.label)}</td><td class="n">${U.fmt(r.cyc)}</td><td class="n">${U.fmt(r.pct, 1)}</td><td class="adv">${r.advice}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">Brak przestojów: każda instrukcja zaczyna się zaraz po poprzedniej.</p>'}</div>
        <div class="panel"><h2>Rodzaje instrukcji</h2><p class="sub">Cykle wykonania (bez przestojów) wg rodzaju instrukcji${m.core.dual ? '; rdzeń wykonuje do dwóch instrukcji w cyklu, więc suma bywa większa niż czas' : ''}.</p>
          ${stack(
            mx.map((r) => ({ v: r.cyc, color: r.color, label: r.label })),
            null,
            { tall: true, aria: 'Rodzaje instrukcji' },
          )}
          <table class="tbl tight mt"><thead><tr><th>rodzaj</th><th class="n">cykle</th><th class="n">%</th></tr></thead><tbody>${mx.map((r) => `<tr><td><i class="sw" style="background:${r.color}"></i>${esc(r.label)}</td><td class="n">${U.fmt(r.cyc)}</td><td class="n">${U.fmt(r.pct, 1)}</td></tr>`).join('')}</tbody></table>
          ${
            sf
              ? `<div class="callout ${sf.pct >= 15 ? 'warn' : ''} mt"><b>${U.fmt(sf.pct, 0)} % czasu w programowej arytmetyce ${sf.doubleOnly ? 'double' : 'float'}</b>: ${sf.fns
                  .slice(0, 5)
                  .map((x) => `<code>${esc(x.name)}</code> ${U.fmt(x.pct, 1)} %`)
                  .join(', ')}.</div>`
              : ''
          }</div>
      </div>

      <div class="grid2 even">
        <div class="panel"><h2>Najdroższe funkcje</h2><p class="sub">Cykle własne funkcji (bez wywołanych). Kolor: kategoria jak w zakładce ELF.</p>
          <div class="scroll"><table class="tbl tight"><thead><tr><th>funkcja</th><th>kategoria</th><th class="n">cykle</th><th class="n">%</th><th></th></tr></thead><tbody>${hot.list.map((h) => `<tr><td><code>${esc(h.name)}</code></td><td><i class="sw" style="background:${h.color}"></i>${esc(h.catLabel)}</td><td class="n">${U.fmt(h.cyc)}</td><td class="n">${U.fmt(h.pct, 1)}</td><td class="wbar">${cellBar(h.cyc, hotMax, h.color)}</td></tr>`).join('')}</tbody></table></div>
          ${
            hot.byCat.length > 1
              ? `<h3 class="mt">Czas wg kategorii</h3>${stack(
                  hot.byCat.map((c) => ({ v: c.cyc, color: c.color, label: c.label })),
                  b.cycles,
                )}${legend(
                  hot.byCat.map((c) => ({ v: c.cyc, color: c.color, label: c.label })),
                  b.cycles,
                )}`
              : ''
          }
          ${hot.list.length && hot.list[0].cat === 'harness' && hot.list[0].pct > 50 ? `<p class="note">Kod benchmarku jest wstawiony do <code>${esc(hot.list[0].name)}</code> z harnessu (LTO albo inline), więc nie ma osobnego symbolu i jego czas liczy się tutaj jako harness. Potok pokazuje te instrukcje z liniami Twojego pliku.</p>` : ''}
          <p class="mini-go"><button class="lnk" data-pipe="1">Deasemblacja z kosztem każdej instrukcji: Potok</button></p></div>
        <div class="panel"><h2>Pętle</h2><p class="sub">Skoki wstecz w najdroższych funkcjach. Iteracje to wykonania skoku zamykającego pętlę.</p>
          ${lp.length ? `<div class="scroll"><table class="tbl tight"><thead><tr><th>funkcja</th><th>początek</th><th class="n">instr.</th><th class="n">iteracje</th><th class="n">cykli / iter.</th><th class="n">% czasu</th><th></th></tr></thead><tbody>${lp.map((l) => `<tr><td><code>${esc(l.fn)}</code></td><td><code>${hex(l.head)}</code>${l.misaligned ? ` <span class="tag warnt" data-tip="Pierwsza instrukcja pętli jest 32-bitowa i leży pod adresem 4n+2: każdy skok na początek pętli trwa o cykl dłużej${l.cost ? ` (tu ${cyc(l.cost)})` : ''}.">4n+2</span>` : ''}</td><td class="n">${l.nIns}</td><td class="n">${U.fmt(l.iters)}</td><td class="n">${l.iters ? U.fmt(l.perIter, 1) : '–'}</td><td class="n">${U.fmt(l.pct, 1)}</td><td class="wbar">${cellBar(l.cyc, lpMax)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">Brak pętli w najdroższych funkcjach (kod liniowy albo w pełni rozwinięty).</p>'}</div>
      </div>

      <div class="grid2 even">
        <div class="panel" id="v4Align"><h2>Wyrównanie celów skoków</h2>
          ${
            !(m.core.alignP > 0)
              ? `<p class="sub">${esc(m.core.short)}: model nie dolicza kary za skok do instrukcji pod adresem 4n+2.</p>`
              : `<p class="sub">Skok do 32-bitowej instrukcji pod adresem 4n+2 trwa o cykl dłużej: potok musi pobrać drugie słowo, zanim zdekoduje instrukcję (TRM Cortex-M4, tab. 3-1: kara za skok wynosi od 1 do 3 cykli zależnie od wyrównania i szerokości instrukcji docelowej; na NUCLEO-G474RE zmierzone także dla POP {pc}).</p>
          ${
            mis.length
              ? `<p><b>${cyc(misCost)}</b> (${U.fmt((100 * misCost) / (b.cycles || 1), 2)} %) w ${mis.length} ${mis.length === 1 ? 'miejscu' : 'miejscach'}:</p><div class="scroll"><table class="tbl tight"><thead><tr><th>adres</th><th>instrukcja</th><th>funkcja</th><th>rodzaj</th><th class="n">wykonań</th><th class="n">cykli</th></tr></thead><tbody>${mis
                  .slice(0, 10)
                  .map(
                    (x) =>
                      `<tr><td><code>${hex(x.addr)}</code></td><td><code>${esc(x.text)}</code></td><td><code>${esc(x.fn)}</code></td><td data-tip="${esc(I.MIS_KIND[x.kind][1])}">${esc(I.MIS_KIND[x.kind][0])}</td><td class="n">${U.fmt(x.n)}</td><td class="n">${U.fmt(x.cost)}</td></tr>`,
                  )
                  .join('')}</tbody></table></div>
              <p class="note">Jak poprawić: GCC <code>-falign-loops=4</code> wyrównuje początki pętli przy <code>-O1</code>…<code>-O3</code> (przy <code>-O0</code>, <code>-Os</code> i <code>-Oz</code> pomija tę opcję; przy <code>-Os</code> działa <code>-falign-labels=4</code> albo <code>__attribute__((aligned(4)))</code>). Clang wyrównuje pętle sam, poza <code>-Oz</code>. Powroty z wywołań poprawia tylko inna kolejność kodu albo wstawienie funkcji (inline).</p>`
              : '<p class="note">Żaden skok w tym pomiarze nie trafia na 32-bitową instrukcję pod adresem 4n+2.</p>'
          }
          ${
            f4
              ? `<details class="sect aside"${!f4.noArt && f4.n42 && f4.hiPct >= 1 ? ' open' : ''}><summary><h3>Poza modelem: instrukcje pamięci i FPU pod 4n+2</h3><span class="muted">${f4.noArt ? 'Nie dotyczy tego modelu pamięci.' : f4.n42 ? `Na płytce do ok. +${U.fmt(f4.hiPct, 1)} % czasu.` : 'Nie dotyczy tego pomiaru.'}</span></summary><p class="sub">Na NUCLEO-G474RE ciągi 32-bitowych odczytów, zapisów i VMUL (LDR.W, STR.W, VLDR, VSTR) leżące pod adresem 4n+2 trwały dłużej niż pod 4n; ADD.W i VFMA nie. Model tego nie liczy: kara zależy od dokładnego czasu pobierania kodu i nie daje się opisać prostą regułą. W kernelach zmierzonych na płytce wynosiła od 0 (np. <code>matmul</code> z gcc) do 0,26 cyklu na wykonanie takiej instrukcji (<code>matmul</code> z clangiem, +2,7 %); analiza przyjmuje górną granicę 0,3 cyklu.</p>${
                  f4.noArt
                    ? '<p class="note">Model pamięci: flash z wait-state&#39;ami bez ART. Pobieranie kodu i tak czeka na flash, a na płytce (bez ART) tej kary nie było.</p>'
                    : f4.n42
                      ? `<p>W tym pomiarze: <b>${U.fmt(f4.n42)}</b> wykonań takich instrukcji pod 4n+2 (pod 4n: ${U.fmt(f4.n40)}), czyli na płytce od 0 do ok. <b>+${cyc(f4.hi)}</b> (${U.fmt(f4.hiPct, 1)} %) więcej. Najwięcej: ${f4.fns
                          .slice(0, 3)
                          .map((x) => `<code>${esc(x.fn)}</code> (${U.fmt(x.n42)})`)
                          .join(', ')}.</p>${
                          lp42.length
                            ? `<table class="tbl tight"><thead><tr><th>pętla</th><th>funkcja</th><th class="n">pod 4n+2 / iter.</th><th class="n">po przesunięciu o 2 B</th></tr></thead><tbody>${lp42
                                .slice(0, 6)
                                .map(
                                  (l) =>
                                    `<tr><td><code>${hex(l.head)}</code></td><td><code>${esc(l.fn)}</code></td><td class="n">${U.fmt(l.n42 / (l.iters || 1), 1)}</td><td class="n">${U.fmt(l.n40 / (l.iters || 1), 1)}</td></tr>`,
                                )
                                .join(
                                  '',
                                )}</tbody></table><p class="note">Przesunięcie całej pętli o 2 bajty zamienia wyrównanie każdej jej instrukcji. Jeśli pętla zaczyna się pod 4n+2, zrobi to GCC <code>-falign-loops=4</code> (przy <code>-Os</code> tylko <code>-falign-labels=4</code> albo <code>__attribute__((aligned(4)))</code>); w innym wypadku pomoże inna kolejność kodu przed pętlą. Zysk sprawdź na płytce.</p>`
                            : '<p class="note">Żadna z najdroższych pętli nie zyska wyraźnie na przesunięciu o 2 bajty.</p>'
                        }`
                      : '<p class="note">W tym pomiarze żadna 32-bitowa instrukcja pamięci ani FPU nie leży pod adresem 4n+2.</p>'
                }</details>`
              : ''
          }
          <div class="row"><button class="btn" id="v4AlignRun">Sprawdź eksperymentem</button>${ac ? (ac.error ? `<span class="err">${esc(ac.error)}</span>` : `<span>Ten sam program z wyrównanymi celami: <b>${U.fmt(ac.aligned)}</b> zamiast ${U.fmt(ac.base)} cykli (zysk ${U.fmt(ac.gain)}).</span>`) : '<span class="muted">Przelicza program z modelem bez kary za wyrównanie.</span>'}</div>`
          }</div>
        <div class="panel" id="v4Sweep"><h2>Co jeśli: zegar i pamięć flash</h2>${
          I.sweepFor(m)
            ? `<p class="sub">Ten sam program przy kilku częstotliwościach z wait-states flash jak w STM32G4 (RM0440, zakres 1 boost: 0 WS do 34 MHz, potem +1 co 34 MHz), z akceleratorem ART, bez niego i z kodem w CCM SRAM. Pokazuje, kiedy wyższe taktowanie przestaje się opłacać.</p>
          ${sw ? sweepHtml(sw, m) : '<div class="row"><button class="btn pri" id="v4SweepRun">Przelicz 8 ustawień zegara i pamięci</button><span class="muted">Kilka przebiegów emulacji; dla dużych programów może to potrwać.</span></div>'}
          <p class="note">Pamięć flash liczy model STM32G4 (odczyt 64 bity, ART z I-cache 1 KB, bufor pobrań rdzenia), dopasowany do pomiarów na NUCLEO-G474RE. Na płytce przy 170 MHz z ART zmiennoprzecinkowe funkcje CMSIS-DSP były o 1,8–4,1 % wolniejsze niż ten model (fir od +1,8 do +4,1 % zależnie od liczby współczynników, biquad +2,7 %, cfft +4,1 %), kernele w C o 1–13 cykli.</p>`
            : `<p class="sub">Eksperyment liczy zegar do 170 MHz i wait-states flash STM32G4, więc pasuje do rdzeni z potokiem M4 (M4 i M33, którego model przyjmuje wartości M4). ${esc(m.core.short)} (${esc(m.core.family || m.core.name)}) ma inną pamięć i inne zegary: ten build liczy ${esc(memText(m.core))} przy ${m.mhz} MHz. Zegar i model pamięci zmienisz w <button class="lnk" data-go="ustawienia">Ustawieniach</button>; wybór modelu pamięci STM32G4 włączy też ten eksperyment.</p>`
        }</div>
      </div>

      <div class="grid2 even">
        <div class="panel"><h2>Zmienność i budżet czasu</h2>${varHtml(vr)}
          <h3 class="mt">Budżet czasu</h3><p class="sub">Ile procesora zajmie ta funkcja, gdy wołasz ją regularnie (np. w przerwaniu próbkowania).</p>
          <div class="row wrap"><label class="fld">Wywołań na sekundę <input id="v4Rate" type="number" min="1" step="1" inputmode="numeric" value="${S.anRate || 1000}"></label><output id="v4Load" for="v4Rate" class="loadout"></output></div></div>
        <div class="panel" id="v4Conf"><h2>Pewność modelu: ${esc(m.core.short)}</h2><p><span class="tag conf-${conf.cls}">${esc(conf.level)}</span> ${esc(conf.text)}</p>
          <div class="stackbar" role="img" aria-label="Źródła parametrów modelu">${conf.legend
            .filter(([k]) => prov[k])
            .map(([k, l, c]) => `<i style="flex-grow:${prov[k]};background:${c}" data-tip="${l}: ${prov[k]}"></i>`)
            .join('')}</div>
          <div class="legend">${conf.legend
            .filter(([k]) => prov[k])
            .map(([k, l, c]) => `<span><i style="background:${c}"></i>${l} <b>${prov[k]}</b></span>`)
            .join('')}</div>
          <p class="note">${provTot} parametrów z opisem źródła. Każdy z nich zobaczysz i zmienisz w <button class="lnk" data-go="ustawienia">Ustawieniach</button>; lekcja „Co pokazała płytka” w <button class="lnk" data-go="nauka">Nauce</button> opowiada, gdzie pomiar różni się od dokumentacji.</p></div>
      </div>
    </section>`;
    bindCommon(el);
    U.$('#v4Key', el).onchange = (e) => {
      S.sel = e.target.value;
      A.render();
    };
    U.$$('[data-jump]', el).forEach(
      (x) => (x.onclick = () => U.$('#' + x.dataset.jump, el).scrollIntoView({ behavior: 'smooth', block: 'start' })),
    );
    const rate = U.$('#v4Rate', el);
    const showLoad = () => {
      const hz = Math.max(0, +rate.value || 0);
      S.anRate = hz || 1000;
      const worst = vr.kind === 'single' ? b.cycles : Math.max(vr.max, vr.cold || 0);
      const load = (100 * b.cycles * hz) / (m.mhz * 1e6),
        loadW = (100 * worst * hz) / (m.mhz * 1e6);
      const maxHz = (m.mhz * 1e6) / worst;
      U.$('#v4Load', el).innerHTML =
        `<span class="${loadW > 100 ? 'err' : loadW > 50 ? 'warnt' : ''}"><b>${U.fmt(load, load < 1 ? 2 : 1)} %</b> CPU przy ${m.mhz} MHz${worst !== b.cycles ? `, w najgorszym przypadku ${U.fmt(loadW, loadW < 1 ? 2 : 1)} %` : ''}</span><small>najwyżej ${U.fmt(maxHz, 0)} wywołań/s, zanim zabraknie czasu na cokolwiek innego (bez narzutu przerwań)</small>`;
    };
    rate.addEventListener('input', showLoad);
    showLoad();
    const pp = U.$('[data-pipe]', el);
    if (pp) pp.onclick = () => A.openPipe(m.key);
    const ar = U.$('#v4AlignRun', el);
    if (ar)
      ar.onclick = async () => {
        ar.disabled = true;
        ar.textContent = 'Przeliczam…';
        await U.sleep(20);
        try {
          exp.set(expKey(m, 'align'), I.alignCost(m));
        } catch (e) {
          exp.set(expKey(m, 'align'), { error: String(e.message || e) });
        }
        A.render();
      };
    const sr = U.$('#v4SweepRun', el);
    if (sr)
      sr.onclick = async () => {
        sr.disabled = true;
        const pts = await I.sweep(m, (i, n) => {
          sr.textContent = `Przeliczam ${i + 1}/${n}…`;
        });
        exp.set(expKey(m, 'sweep'), pts);
        A.render();
      };
  };

  /** Model pamięci rdzenia słowami: „pamięć bez opóźnień”, „flash, 4 WS z ART”, „pamięć TCM”, „cache”. */
  function memText(core) {
    const mm = (core && core.mem) || {};
    if (mm.model === 'flash') return `flash, ${mm.ws} WS${mm.art ? ' z ART' : ' bez ART'}`;
    return mm.model === 'tcm' ? 'pamięć TCM' : mm.model === 'cache' ? 'pamięć z cache' : 'pamięć bez opóźnień';
  }
  function sweepHtml(pts, m) {
    const ok = pts.filter((p) => !p.error);
    if (!ok.length) return `<p class="err">${esc(pts[0].error || 'błąd')}</p>`;
    const best = ok.reduce((a, p) => (p.us < a.us ? p : a));
    const maxUs = Math.max(...ok.map((p) => p.us));
    const desc = (p) =>
      p.model === 'ideal' ? 'kod w CCM SRAM (bez wait-states)' : `flash ${p.ws} WS${p.art ? ', ART' : ', bez ART'}`;
    return `<div class="scroll"><table class="tbl tight"><thead><tr><th class="n">zegar</th><th>pamięć kodu</th><th class="n">cykle</th><th class="n">czas</th><th></th><th class="n">przestoje pobrania</th></tr></thead><tbody>${pts
      .map((p) =>
        p.error
          ? `<tr><td class="n">${p.f} MHz</td><td>${esc(desc(p))}</td><td colspan="4" class="err">${esc(p.error)}</td></tr>`
          : `<tr class="${p === best ? 'sel' : ''}"><td class="n">${p.f} MHz</td><td>${esc(desc(p))}</td><td class="n">${U.fmt(p.cyc)}</td><td class="n">${U.fmtUs(p.cyc, p.f)}</td><td class="wbar">${cellBar(p.us, maxUs)}</td><td class="n">${U.fmt(p.fetch)}</td></tr>`,
      )
      .join(
        '',
      )}</tbody></table></div><p class="note">Bieżący model buildu: ${esc(memText(m.core))} przy ${m.mhz} MHz. Model pamięci zmienisz w Ustawieniach.</p>`;
  }

  function varHtml(vr) {
    if (vr.kind === 'single')
      return '<p class="sub">Benchmark zmierzono raz. Żeby zobaczyć zimny i rozgrzany potok albo rozrzut między danymi, ustaw kilka pomiarów w Kod → Co mierzymy → Zaawansowane.</p>';
    const max = Math.max(...vr.runs.map((r) => r.cycles));
    const runs = vr.runs
      .slice(0, 40)
      .map(
        (r, i) =>
          `<i style="height:${Math.max(4, (100 * r.cycles) / max).toFixed(1)}%" data-tip="pomiar ${i + 1}: ${cyc(r.cycles)}, ${U.pl(r.ins, 'instrukcja', 'instrukcje', 'instrukcji')}"></i>`,
      )
      .join('');
    return `<p class="sub">${vr.kind === 'repeat' ? 'To samo wywołanie powtórzone na tych samych danych: pierwszy pomiar ma zimny potok i cache.' : 'Pomiary na różnych danych: liczba instrukcji się zmienia, czas zależy od danych.'}</p>
      <div class="kpis small"><div class="kpi"><span>min</span><b>${U.fmt(vr.min)}</b></div><div class="kpi"><span>średnio</span><b>${U.fmt(vr.avg, 0)}</b></div><div class="kpi"><span>max</span><b>${U.fmt(vr.max)}</b></div>${vr.kind === 'repeat' ? `<div class="kpi"><span>pierwszy (zimny)</span><b>${U.fmt(vr.cold)}</b><small>+${U.fmt(vr.coldPct, 1)} %</small></div>` : `<div class="kpi"><span>rozrzut</span><b>${U.fmt(vr.spread, 1)} %</b></div>`}</div>
      <div class="runs" role="img" aria-label="Czas kolejnych pomiarów">${runs}</div><p class="note">${U.pl(vr.reps, 'pomiar', 'pomiary', 'pomiarów')}; słupek to czas jednego pomiaru.</p>`;
  }
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
