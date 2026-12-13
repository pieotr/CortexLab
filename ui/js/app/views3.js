/* CortexLab — widoki: Instrukcje (opis ISA), Przerwania (NVIC, koszt ISR), CMSIS-DSP, Optymalizator */
(function (CL) {
  'use strict';
  const U = CL.U,
    S = CL.S,
    R = CL.Runner,
    H = CL.Harness,
    EX = CL.Examples,
    Ch = CL.Charts,
    A = CL.App,
    TM = CL.Timing;
  const V = (CL.Views = CL.Views || {});
  const esc = U.esc;
  const SER = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];
  const save = () => A.persist();
  const coreChips = (ids) => ids.map((id) => `<span class="tag core">${esc(TM.CORES[id].short)}</span>`).join(' ');

  // =================================================================== INSTRUKCJE
  V.instrukcje = (el) => {
    const I = CL.ISA;
    S.isaQ = S.isaQ || '';
    S.isaG = S.isaG || '';
    S.isaCore = S.isaCore || '';
    el.innerHTML = `<section class="band">
    <div class="head2"><div><h1>Instrukcje ARM Thumb/Thumb-2: co robią</h1><p class="lede">Opis każdej instrukcji prostym językiem, odpowiednik w C, przykład i orientacyjny czas na rdzeniach (Arm nie publikuje czasów M33, więc dla M33 podane są czasy M4). Te same opisy pojawiają się po najechaniu na instrukcję w deasemblacji (Potok, ELF, Nauka).</p></div></div>
    <div class="panel"><div class="row wrap">
      <label class="fld grow">Szukaj <input id="isaQ" type="search" placeholder="np. smlad, mnożenie, nasycenie, skok, float" value="${esc(S.isaQ)}" autocomplete="off"></label>
      <label class="fld">Grupa <select id="isaG"><option value="">wszystkie</option>${I.GROUP_ORDER.map((g) => `<option${g === S.isaG ? ' selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
      <label class="fld">Dostępne na <select id="isaC"><option value="">dowolny rdzeń</option>${TM.CORE_ORDER.map((id) => `<option value="${id}"${id === S.isaCore ? ' selected' : ''}>${esc(TM.CORES[id].name)}</option>`).join('')}</select></label>
    </div><div id="isaL" class="isalist"></div></div></section>`;
    const draw = () => {
      const q = S.isaQ.trim().toLowerCase();
      const hit = I.list.filter(
        (e) =>
          (!S.isaG || e.g === S.isaG) &&
          (!S.isaCore || I.cores(e).includes(S.isaCore)) &&
          (!q ||
            (e.m + ' ' + e.syn.join(' ') + ' ' + e.d + ' ' + e.c + ' ' + e.g).toLowerCase().includes(q) ||
            I.lookup(q) === e),
      );
      const groups = I.GROUP_ORDER.filter((g) => hit.some((e) => e.g === g));
      U.$('#isaL', el).innerHTML = hit.length
        ? groups
            .map(
              (g) =>
                `<h2 class="mt">${esc(g)}</h2>` +
                hit
                  .filter((e) => e.g === g)
                  .map(
                    (e) => `
      <article class="isa" id="isa-${esc(e.m)}"><div class="isah"><h3><code>${esc(e.m)}</code></h3><span class="muted">${esc(I.ISA_LABEL[e.isa])}</span></div>
        <p>${esc(e.d)}</p>
        <div class="isag"><div><b>Składnia</b>${e.syn.map((x) => `<code class="blk">${esc(x)}</code>`).join('')}</div>
          <div><b>W C</b><code class="blk">${esc(e.c)}</code><b>Przykład</b><pre class="asm">${esc(e.ex)}</pre></div>
          <div><b>Cykle</b><table class="tbl mini"><tbody>${Object.entries(e.cy)
            .map(
              ([k, v]) =>
                `<tr><td>${esc({ m0: 'M0/M0+', m3: 'M3', m4: 'M4', m7: 'M7', m33: 'M33', m55: 'M55' }[k] || k)}</td><td>${esc(v)}</td></tr>`,
            )
            .join('')}</tbody></table>
          ${e.f ? `<b>Flagi</b><span>${esc(e.f)}</span>` : ''}</div></div>
        ${e.n ? `<p class="note">${esc(e.n)}</p>` : ''}</article>`,
                  )
                  .join(''),
            )
            .join('')
        : '<p class="muted">Brak instrukcji pasujących do filtrów.</p>';
    };
    draw();
    U.$('#isaQ', el).oninput = (e) => {
      S.isaQ = e.target.value;
      draw();
    };
    U.$('#isaG', el).onchange = (e) => {
      S.isaG = e.target.value;
      draw();
    };
    U.$('#isaC', el).onchange = (e) => {
      S.isaCore = e.target.value;
      draw();
    };
    if (S.isaJump) {
      const t = document.getElementById('isa-' + S.isaJump);
      S.isaJump = null;
      if (t) t.scrollIntoView({ block: 'start' });
    }
  };
  // podpowiedź po najechaniu na instrukcję w deasemblacji (delegacja zdarzeń w całej aplikacji). Dostaje całą
  // linię, bo dopiero argumenty (q0…) odróżniają Helium od skalarnego FPU.
  function isaTip(line) {
    const e = CL.ISA && CL.ISA.lookup(line);
    if (!e) return null;
    return `<b>${esc(e.m)}</b> · ${esc(e.g)}<br>${esc(e.d)}<br><code>${esc(e.c)}</code>`;
  }
  CL.isaTip = isaTip;
  if (typeof document !== 'undefined')
    document.addEventListener('mouseover', (ev) => {
      // .pi: diagram potoku, .hi: mapa cieplna (Potok, ELF), .lasm: lekcje
      const t = ev.target.closest && ev.target.closest('.pi, .hi, .lasm');
      if (!t || t.dataset.tip) return;
      const line = (t.textContent || '')
        .replace(/∥/g, '')
        .replace(/\s→.*$/, '')
        .trim();
      const tip = isaTip(line);
      if (!tip) return;
      // wiersz mapy cieplnej ma już własną podpowiedź (wykonania, cykle): opis instrukcji dochodzi pod nią
      const row = t.parentElement && t.parentElement.closest('[data-tip]');
      t.dataset.tip = row ? row.getAttribute('data-tip') + '<hr>' + tip : tip;
    });

  // =================================================================== PRZERWANIA
  function irqHandlersInCode() {
    const set = new Set();
    for (const v of S.variants) for (const h of H.findHandlers(v.files)) set.add(h);
    return [...set];
  }
  function M(k) {
    const b = S.results && S.results.builds.get(k);
    if (!b) return null;
    const c = S.results.configs.find((x) => x.id === b.config) || {};
    const core = A.coreFor(b.core || c.core || 'm4');
    const v = S.results.variants.find((x) => x.id === b.variant) || {};
    return { k, b, c, v, core, label: v.id + ' · ' + EX.cfgLabel(Object.assign({}, c, { core: core.id })) };
  }

  V.przerwania = (el) => {
    const handlers = irqHandlersInCode();
    const I = S.irq;
    const ks = S.results
      ? S.results.order.filter((k) => {
          const b = S.results.builds.get(k);
          return b && b.run;
        })
      : [];
    if (S.irqSel && !ks.includes(S.irqSel)) S.irqSel = null;
    const sel = M(S.irqSel || (ks.includes(S.sel) ? S.sel : ks[0]));
    const q = sel && sel.b.run && sel.b.run.irq;
    const core = sel ? sel.core : S.core;
    // najpierw procedury z kodu; SysTick_Handler na liście zawsze (zwykle pierwsza procedura, którą się dopisuje)
    const opts = [...handlers, ...(handlers.includes('SysTick_Handler') ? [] : ['SysTick_Handler'])];
    // warianty bez procedury danego źródła: tam źródło nie wygeneruje przerwań
    const perVar = S.variants.map((v) => ({ id: v.id, h: new Set(H.findHandlers(v.files)) }));
    const missingIn = (h) => perVar.filter((x) => !x.h.has(h)).map((x) => x.id);
    el.innerHTML = `<section class="band">${CL.ViewsHelpers.staleNote()}
    <div class="head2"><div><h1>Przerwania: ile kosztuje obsługa i co zabiera programowi</h1>
      <p class="lede">Model NVIC: wejście do wyjątku (odłożenie 8 rejestrów na stos), priorytety i wywłaszczanie, tail-chaining, leniwe odkładanie FPU, WFI. Źródła przerwań symulujesz poniżej (jak timer albo przetwornik ADC), a procedury obsługi to funkcje <code>*_IRQHandler</code> / <code>SysTick_Handler</code> z Twojego kodu.</p></div></div>
    <div class="grid2">
      <div class="panel"><h2>Źródła przerwań</h2>
        <div class="row memrow"><label class="ck"><input type="checkbox" id="irqOn"${I.on ? ' checked' : ''}> symuluj przerwania</label>
          <label class="fld">Kiedy <select id="irqWin"><option value="bench"${I.window === 'bench' ? ' selected' : ''}>tylko w trakcie benchmarku</option><option value="all"${I.window === 'all' ? ' selected' : ''}>cały program</option></select></label>
          <label class="ck" data-tip="Lazy stacking: rejestry FPU (S0–S15, FPSCR) są odkładane dopiero, gdy ISR użyje FPU. Wyłączenie = zawsze przy wejściu, jeśli przerwany kod używał FPU."><input type="checkbox" id="irqLazy"${I.lazyFp !== false ? ' checked' : ''}> leniwe odkładanie FPU</label>
          <label class="ck"><input type="checkbox" id="irqCmp"${I.compare !== false ? ' checked' : ''}> porównaj z przebiegiem bez przerwań</label></div>
        <table class="tbl irqsrc"><thead><tr><th>procedura</th><th data-tip="Ile zgłoszeń na sekundę przy zegarze rdzenia z Ustawień.">częstotliwość</th><th data-tip="Priorytet NVIC 0–15: 0 = najwyższy; przerwanie o niższej liczbie wywłaszcza procedurę o wyższej. M0 i M0+ mają 2 bity priorytetu (0–3): większa liczba zawija się tak jak w NVIC_SetPriority z CMSIS (np. 4 = 0).">priorytet</th><th data-tip="Ile zgłoszeń wygenerować; 0 = bez limitu (przez całe okno).">liczba</th><th data-tip="Losowe przesunięcie każdego zgłoszenia o ± tyle procent okresu (0 = równe odstępy).">jitter %</th><th></th></tr></thead><tbody>
        ${I.sources
          .map(
            (s, i) => `<tr><td><select data-ih="${i}">${[...new Set([s.handler, ...opts])]
              .filter(Boolean)
              .map((h) => `<option${h === s.handler ? ' selected' : ''}>${esc(h)}</option>`)
              .join('')}</select></td>
          <td><input type="number" min="1" data-ihz="${i}" value="${s.hz || ''}" class="sm"> Hz</td><td><input type="number" min="0" max="15" data-ip="${i}" value="${s.prio != null ? s.prio : 8}" class="xs"></td>
          <td><input type="number" min="0" data-ic="${i}" value="${s.count || 0}" class="xs" title="0 = bez limitu"></td><td><input type="number" min="0" max="50" data-ij="${i}" value="${s.jitter || 0}" class="xs"></td>
          <td><button class="lnk" data-idel="${i}">usuń</button></td></tr>${missHtml(s.handler, i, missingIn(s.handler), perVar.length)}`,
          )
          .join('')}</tbody></table>
        <div class="row"><button class="btn" id="irqAdd">+ źródło</button>${S.results ? '<button class="btn pri" id="irqRe">Przelicz z przerwaniami</button>' : '<button class="btn pri" data-runall>' + esc(A.runLabel()) + '</button><span class="muted">Źródła możesz ustawić już teraz; wyniki pojawią się po kompilacji.</span>'}</div>
        <p class="note">${handlers.length ? 'W kodzie: ' + handlers.map((h) => '<code>' + esc(h) + '</code>').join(', ') + '. Tablica wektorów jest generowana przy kompilacji, więc po dodaniu nowej procedury skompiluj ponownie.' : 'W kodzie nie ma funkcji <code>*_IRQHandler</code>. Dodaj np. <code>void TIM2_IRQHandler(void) { … }</code> albo otwórz przykład <button class="lnk" data-ex="irq">Przerwania</button>.'} Priorytet: 0 = najwyższy. Numery IRQ jak w STM32F4 (TIM2 = 28, ADC = 18…).</p>
      </div>
      <div class="panel"><h2>Koszty stałe rdzenia ${esc(core.short)}</h2>
        <table class="tbl"><tbody>
          <tr><td>Wejście do przerwania (odłożenie R0–R3, R12, LR, PC, xPSR, pobranie wektora). Źródło: ARM${core.id === 'm7' ? ', typowo 12, najgorzej 14' : ''}</td><td class="n">${U.pl(core.irqEntry, 'cykl', 'cykle', 'cykli')}</td></tr>
          <tr><td>Powrót z przerwania (zdjęcie ramki). ${['m3', 'm4'].includes(core.id) ? 'Źródło: TRM ' + esc(core.short) + ', rozdz. 3.9.2' : 'Szacunek: ARM nie podaje tej liczby dla tego rdzenia'}</td><td class="n">${U.pl(core.irqExit, 'cykl', 'cykle', 'cykli')}</td></tr>
          <tr><td>Tail-chaining (kolejne przerwanie bez zdejmowania i odkładania ramki). Źródło: TRM M3/M4${['m3', 'm4'].includes(core.id) ? '' : ', dla tego rdzenia przyjęte tak samo'}</td><td class="n">${U.pl(core.irqTail, 'cykl', 'cykle', 'cykli')}</td></tr>
          ${core.hasFPU ? `<tr><td>Odłożenie / odtworzenie kontekstu FPU (S0–S15, FPSCR${core.id === 'm55' ? ', VPR' : ''}). ${core.id === 'm4' ? 'Źródło: TRM M4, rozdz. 3.9.2 (wejście 29 zamiast 12, powrót 27 zamiast 10)' : core.id === 'm55' ? 'Szacunek: TRM M4 (17 cykli) i jedno słowo więcej na rejestr VPR (Helium)' : 'Szacunek: jak w TRM M4 (17 cykli)'}</td><td class="n">${U.pl(core.irqLazyFp, 'cykl', 'cykle', 'cykli')}</td></tr>` : ''}
          ${core.hasFPU && core.irqLazySave !== undefined ? `<tr><td>Leniwe odłożenie kontekstu FPU przy pierwszej instrukcji FPU w procedurze. ${core.id === 'm4' ? 'Źródło: pomiar na NUCLEO-G474RE (TRM podaje tylko koszt przy wejściu)' : 'Szacunek: jak w pomiarze M4'}</td><td class="n">${U.pl(core.irqLazySave, 'cykl', 'cykle', 'cykli')}</td></tr>` : ''}
          <tr><td>Poziomy priorytetu</td><td class="n">${1 << core.prioBits}</td></tr></tbody></table>
        <p class="note">Opóźnienie wejścia według ARM dla pamięci bez wait-state'ów: M0 16, M0+ 15, M3, M4 i M33 12 cykli, M7 typowo 12 (najgorzej 14). Wait-state'y flash i zajęta magistrala wydłużają wejście. Wartości opisane jako szacunek możesz zmienić w Ustawieniach.</p>
        <h3 class="mt">Kalkulator obciążenia</h3>
        <div class="row wrap"><label class="fld sm">czas ISR <input type="number" id="calcD" value="${S.irqCalcD || 50}" min="0"> cykli</label><label class="fld sm">częstotliwość <input type="number" id="calcF" value="${S.irqCalcF || 10000}" min="1"> Hz</label><label class="fld sm">zegar <input type="number" id="calcM" value="${core.clockMHz}" min="1"> MHz</label></div>
        <p id="calcR" class="big"></p></div>
    </div>
    ${overList(ks, sel)}
    ${q ? irqResults(sel, q, ks) : `<div class="panel"><p class="muted">${S.results ? (I.on ? 'Brak danych o przerwaniach dla tego buildu. Skompiluj ponownie (tablica wektorów powstaje przy kompilacji) albo sprawdź, czy procedura jest w kodzie.' : 'Włącz „symuluj przerwania” i kliknij „Przelicz z przerwaniami”.') : 'Brak wyników.'}</p></div>`}
  </section>`;
    // zdarzenia
    const rd = () => {
      I.on = U.$('#irqOn', el).checked;
      I.window = U.$('#irqWin', el).value;
      I.lazyFp = U.$('#irqLazy', el).checked;
      I.compare = U.$('#irqCmp', el).checked;
      // wartości spoza zakresu pól: poprawione i pokazane (ujemna częstotliwość dawała przerwanie co cykl,
      // priorytet 99 zawijał się w NVIC do 3)
      const fixed = [];
      const num = (sel, lo, hi, def, what) => {
        const x = U.$(sel, el);
        const raw = String(x.value).trim();
        let v = Number(raw);
        if (raw === '' || !Number.isFinite(v)) v = def;
        const c = Math.min(hi, Math.max(lo, Math.round(v)));
        if (raw !== '' && c !== v) fixed.push(`${what}: ${c}`);
        return c;
      };
      I.sources.forEach((s, i) => {
        s.handler = U.$(`[data-ih="${i}"]`, el).value;
        s.hz = num(`[data-ihz="${i}"]`, 1, 1e9, s.hz > 0 ? s.hz : 1000, 'częstotliwość (Hz, 1 lub więcej)');
        s.unit = 'hz';
        s.prio = num(`[data-ip="${i}"]`, 0, 15, s.prio != null ? s.prio : 8, 'priorytet (0–15)');
        s.count = num(`[data-ic="${i}"]`, 0, 1e9, 0, 'liczba zgłoszeń (0 = bez limitu)');
        s.jitter = num(`[data-ij="${i}"]`, 0, 50, 0, 'jitter (0–50 %)');
        s.on = true;
      });
      save();
      if (fixed.length) {
        U.toast('Poprawiono wartości spoza zakresu: ' + [...new Set(fixed)].join(', ') + '.', 'warn');
        A.render();
      }
    };
    U.$$('input,select', U.$('.irqsrc', el)).forEach((x) => (x.onchange = rd));
    ['#irqOn', '#irqWin', '#irqLazy', '#irqCmp'].forEach((s) => (U.$(s, el).onchange = rd));
    U.$('#irqAdd', el).onclick = () => {
      rd();
      // procedura z kodu, której nie ma jeszcze żadne źródło; bez procedur w kodzie SysTick_Handler z ostrzeżeniem
      I.sources.push({
        handler: handlers.find((h) => !I.sources.some((s) => s.handler === h)) || handlers[0] || 'SysTick_Handler',
        unit: 'hz',
        hz: 10000,
        prio: 8,
        count: 0,
        jitter: 0,
        on: true,
      });
      save();
      A.render();
    };
    U.$$('[data-itpl]', el).forEach(
      (b) =>
        (b.onclick = () => {
          rd();
          const h = I.sources[+b.dataset.itpl].handler;
          const done = [];
          for (const v of S.variants) {
            if (H.findHandlers(v.files).includes(h)) continue;
            const f = v.files.find((x) => /[.](c|cpp|cc)$/i.test(x.name));
            if (!f) continue;
            const cpp = /[.](cpp|cc)$/i.test(f.name);
            const body = `${cpp ? 'extern "C" ' : ''}void ${h}(void)\n{\n    /* obsługa przerwania */\n}\n`;
            f.code = f.code.trimEnd() + '\n\n' + body;
            done.push(v.id + '/' + f.name);
          }
          A.persist();
          if (done.length) U.toast(`Dodano procedurę ${h} do ${done.join(', ')}`, 'ok');
          else U.toast(`Nie ma pliku .c, do którego można dodać ${h}. Dodaj plik w zakładce Kod.`, 'err');
          A.render();
        }),
    );
    U.$$('[data-idel]', el).forEach(
      (b) =>
        (b.onclick = () => {
          rd();
          I.sources.splice(+b.dataset.idel, 1);
          save();
          A.render();
        }),
    );
    const re = U.$('#irqRe', el);
    if (re)
      re.onclick = async () => {
        rd();
        I.on = true;
        save();
        re.disabled = true;
        re.textContent = 'Liczę…';
        await U.sleep(10);
        await A.reanalyze();
        A.render();
      };
    U.$$('[data-ex]', el).forEach(
      (b) =>
        (b.onclick = async () => {
          const ex = EX.byId(b.dataset.ex);
          if (!(await CL.Projects.replaceCode(ex.title, () => A.loadExample(b.dataset.ex, true)))) return;
          A.setTab('kod');
        }),
    );
    const calc = () => {
      const val = (sel) => {
        const raw = String(U.$(sel, el).value).trim();
        return raw === '' ? NaN : Number(raw);
      };
      const d = val('#calcD'),
        f = val('#calcF'),
        mhz = val('#calcM');
      const out = U.$('#calcR', el);
      if (!(d >= 0 && f > 0 && mhz > 0 && Number.isFinite(d + f + mhz))) {
        out.innerHTML =
          '<span class="muted">Wpisz czas ISR w cyklach (0 lub więcej), częstotliwość w Hz i zegar w MHz (większe od 0).</span>';
        return;
      }
      S.irqCalcD = d;
      S.irqCalcF = f;
      const per = d + core.irqEntry + core.irqExit,
        load = (per * f) / (mhz * 1e6),
        maxHz = (mhz * 1e6) / per;
      const loadTxt =
        load > 1
          ? `<b class="badt">ponad 100% (${U.fmt(load, load < 10 ? 1 : 0)}× za dużo)</b>: procedura z narzutem trwa dłużej niż odstęp między przerwaniami, więc program główny nie dostanie czasu procesora`
          : `<b class="${load > 0.7 ? 'badt' : ''}">${U.fmt(100 * load, 1)}%</b>`;
      out.innerHTML = `Na jedno przerwanie: ${U.pl(per, 'cykl', 'cykle', 'cykli')} (${U.fmtUs(per, mhz)}). Obciążenie CPU: ${loadTxt}. Maksymalna częstotliwość (100% CPU): ${maxHz >= 1 ? U.fmtHz(maxHz) : U.fmt(maxHz, 3) + ' Hz'}.`;
    };
    ['#calcD', '#calcF', '#calcM'].forEach((s) => (U.$(s, el).oninput = calc));
    calc();
    const ss = U.$('#irqBuild', el);
    if (ss)
      ss.onchange = (e) => {
        S.irqSel = e.target.value;
        A.render();
      };
    const tl = U.$('#irqTL', el);
    if (tl && q) drawTimeline(tl, q, sel.core);
  };

  /** Ostrzeżenie pod źródłem przerwań, którego procedury nie ma w kodzie (wszystkich albo części wariantów). Emulator
   *  pomija takie źródło (machine.js: „Nie znaleziono … w tablicy wektorów”), więc wynik byłby bez przerwań. */
  function missHtml(h, i, miss, nVar) {
    if (!h || !miss.length) return '';
    const where =
      miss.length === nVar
        ? 'W kodzie nie ma procedury'
        : `W ${miss.length > 1 ? 'wariantach' : 'wariancie'} ${miss.map(esc).join(', ')} nie ma procedury`;
    return `<tr class="irqmiss"><td colspan="6"><div class="callout warn">${where} <code>${esc(h)}</code>, więc to źródło nie wygeneruje przerwań (emulator je pominie z ostrzeżeniem „Nie znaleziono … w tablicy wektorów”). Dodaj ją, np. <code>void ${esc(h)}(void) { … }</code>, albo wybierz procedurę z listy. <button class="btn sm" data-itpl="${i}">Wstaw szablon procedury</button></div></td></tr>`;
  }
  /** Przeciążone buildy (program główny bez ani jednego cyklu) z przejściem do każdego z nich. */
  function overList(ks, sel) {
    const over = ks.filter((k) => A.irqOverload(S.results.builds.get(k)));
    if (!over.length) return '';
    return `<div class="callout overlist"><b>Przeciążenie przerwaniami: ${U.ofBuilds(over.length, ks.length)}:</b> ${over
      .map((k) =>
        k === (sel && sel.k)
          ? `<b>${esc(M(k).label)}</b>`
          : `<button class="lnk" data-irqsel="${esc(k)}">${esc(M(k).label)}</button>`,
      )
      .join(
        ', ',
      )}. Procedura obsługi trwa dłużej niż odstęp między przerwaniami, więc program główny nie dostaje czasu procesora.</div>`;
  }
  function irqResults(sel, q, ks) {
    const mhz = sel.core.clockMHz;
    const run = sel.b.run,
      bench = run.benches[0],
      nb = sel.b.noIrq && sel.b.noIrq.benches[0];
    const impact = bench && nb ? bench.cycles / nb.cycles : null;
    const ov = q.overhead;
    return `<div class="panel"><div class="row between"><h2>Wynik: ${esc(sel.label)}</h2><label class="fld">Build <select id="irqBuild">${ks.map((k) => `<option value="${esc(k)}"${k === sel.k ? ' selected' : ''}>${esc(M(k).label)}${A.irqOverload(S.results.builds.get(k)) ? ' — przeciążenie' : ''}</option>`).join('')}</select></label></div>
    ${q.overload ? `<div class="err">Przeciążenie: ${esc(A.irqOverloadText(sel.b))}. Każdy powrót z przerwania zastaje następne zgłoszenie (tail-chaining), więc program główny nie dokończył pracy, a benchmark nie ma pomiaru. Zmniejsz częstotliwość albo skróć procedurę obsługi.</div>` : ''}
    ${(q.warn || []).map((w) => `<div class="err">${esc(w)}</div>`).join('')}
    <div class="kpis">
      <div class="kpi${q.load > 0.7 ? ' bad' : ''}"><span>Obciążenie CPU przez przerwania</span><b>${U.fmt(100 * q.load, 1)}%</b><small>ciała ISR ${U.fmt(q.body)} + narzut ${U.pl(ov.total, 'cykl', 'cykle', 'cykli')} w oknie ${U.fmt(q.window)}</small></div>
      <div class="kpi"><span>Narzut wejść i wyjść</span><b>${U.fmt(ov.total)}</b><small>wejścia ${U.fmt(ov.entry)} · wyjścia ${U.fmt(ov.exit)} · tail-chain ${U.fmt(ov.tail)} (${ov.tails}×) · FPU ${U.fmt(ov.lazy)}</small></div>
      <div class="kpi${q.overload ? ' bad' : ''}"><span>Benchmark z przerwaniami</span><b>${bench ? U.fmt(bench.cycles) : q.overload ? 'nie skończył się' : '–'}</b><small>${nb ? `bez przerwań ${U.fmt(nb.cycles)}${impact ? ' → +' + U.fmt(100 * (impact - 1), 1) + '%' : ''}` : 'włącz porównanie bez przerwań'}</small></div>
      <div class="kpi"><span>Wywłaszczenia</span><b>${U.fmt(ov.preempt)}</b><small>przerwanie o wyższym priorytecie przerwało inne</small></div>
    </div>
    <div class="scroll"><table class="tbl"><thead><tr><th>procedura</th><th class="n">prio</th><th class="n">wywołań</th><th class="n">opóźnienie min / śr / max</th><th class="n">czas ISR min / śr / max</th><th class="n">na wywołanie z narzutem</th><th class="n" data-tip="Cykle samej procedury w oknie pomiaru, bez narzutu wejścia i wyjścia (ten jest w kafelku Narzut wejść i wyjść).">obciążenie ciałem ISR</th><th class="n">max częstotl.</th><th class="n">zgubione</th><th class="n">tail-chain</th></tr></thead><tbody>
    ${q.list
      .map(
        (s) => `<tr><td><code>${esc(s.name)}</code></td><td class="n">${s.prio}</td><td class="n">${U.fmt(s.n)}</td>
      <td class="n">${U.fmt(s.latMin)} / ${U.fmt(s.latAvg, 1)} / ${U.fmt(s.latMax)} <small class="muted">(${U.fmtUs(s.latMax, mhz)})</small></td>
      <td class="n">${U.fmt(s.durMin)} / ${U.fmt(s.durAvg, 1)} / ${U.fmt(s.durMax)} <small class="muted">(${U.fmtUs(s.durAvg, mhz)})</small></td>
      <td class="n">${U.fmt(s.perCall, 0)} cyk.</td><td class="n">${U.fmt(100 * s.load, 1)}%</td><td class="n">${U.fmtHz(s.maxRateHz)}</td>
      <td class="n ${s.lost ? 'badt' : ''}">${U.fmt(s.lost)}</td><td class="n">${U.fmt(s.tail)}</td></tr>`,
      )
      .join('')}
    </tbody></table></div>
    <p class="note">Opóźnienie: od zgłoszenia przerwania do pierwszej instrukcji procedury (min = sam koszt wejścia; więcej, gdy trwa przerwanie o wyższym priorytecie albo są zablokowane). Czas ISR: cykle samej procedury bez przerwań zagnieżdżonych. Obciążenie ciałem ISR: te cykle w oknie pomiaru, bez narzutu wejścia i wyjścia, więc suma wierszy jest mniejsza niż obciążenie w kafelku. Zgubione: zgłoszenie przyszło, gdy poprzednie jeszcze czekało (NVIC pamięta tylko jedno).</p>
    <h3 class="mt">Oś czasu (początek okna)</h3><div id="irqTL" class="scroll"></div>
    <div class="legend"><span><i class="lg" style="background:var(--dusk)"></i>program główny</span><span><i class="lg" style="background:var(--rose)"></i>wejście / wyjście</span><span><i class="lg" style="background:var(--s3)"></i>ciało ISR</span><span><i class="lg" style="background:var(--s4)"></i>tail-chaining</span><span><i class="lg" style="background:var(--s5)"></i>odkładanie FPU</span></div></div>`;
  }
  function drawTimeline(host, q, core) {
    const ev = q.timeline;
    if (!ev.length) {
      host.innerHTML = '<p class="muted">Brak zdarzeń.</p>';
      return;
    }
    const t0 = ev[0][0],
      span = Math.min(ev[ev.length - 1][1] - t0, Math.max(400, 40 * (core.irqEntry + core.irqExit)) * 4);
    const nums = [...new Set(ev.map((e) => e[2]).filter((n) => n > 0))].sort((a, b) => a - b);
    const W = 1100,
      rowH = 22,
      x = (t) => 120 + ((t - t0) / span) * (W - 130);
    const name = (n) => (q.list.find((s) => s.num === n) || {}).name || 'wyjątek ' + n;
    const col = { entry: 'var(--rose)', exit: 'var(--rose)', tail: 'var(--s4)', lazy: 'var(--s5)', body: 'var(--s3)' };
    let svg = `<svg viewBox="0 0 ${W} ${(nums.length + 2) * rowH + 20}" width="${W}" role="img" aria-label="Oś czasu przerwań">`;
    svg += `<text x="4" y="${rowH - 6}" class="tl">program główny</text><rect x="120" y="${rowH - 16}" width="${W - 130}" height="12" fill="var(--dusk)" opacity=".35"/>`;
    nums.forEach((n, i) => {
      svg += `<text x="4" y="${(i + 2) * rowH - 6}" class="tl">${esc(name(n).replace(/_IRQHandler|_Handler/, ''))}</text>`;
    });
    for (const [a, b, n, k] of ev) {
      if (a - t0 > span) break;
      const row = n > 0 ? nums.indexOf(n) + 2 : 1;
      const w = Math.max(1, x(Math.min(b, t0 + span)) - x(a));
      svg += `<rect x="${x(a).toFixed(1)}" y="${row * rowH - 16}" width="${w.toFixed(1)}" height="12" fill="${col[k] || 'var(--s7)'}"><title>${esc(name(n))}: ${esc(k)} ${U.pl(b - a, 'cykl', 'cykle', 'cykli')} (od ${U.fmt(a - t0)})</title></rect>`;
      if (k === 'body' || k === 'entry')
        svg += `<rect x="${x(a).toFixed(1)}" y="${rowH - 16}" width="${w.toFixed(1)}" height="12" fill="var(--bg)" opacity=".85"/>`;
    }
    const raw = span / 10,
      mag = Math.pow(10, Math.floor(Math.log10(Math.max(1, raw)))),
      step = [1, 2, 5, 10].map((k) => k * mag).find((k) => k >= raw) || mag * 10;
    for (let t = 0; t <= span; t += step)
      svg += `<line x1="${x(t0 + t)}" x2="${x(t0 + t)}" y1="${(nums.length + 1) * rowH + 4}" y2="${(nums.length + 1) * rowH + 8}" stroke="var(--faint)"/><text x="${x(t0 + t) + 2}" y="${(nums.length + 2) * rowH + 4}" class="tl"${x(t0 + t) > W - 60 ? ' text-anchor="end"' : ''}>${U.fmt(t)}</text>`;
    host.innerHTML =
      svg +
      '</svg><p class="note">Oś w cyklach od pierwszego zdarzenia. Przy wywłaszczeniu wiersz programu głównego jest pusty, a procedury nakładają się w czasie.</p>';
  }

  // =================================================================== CMSIS-DSP
  const CMSIS_TOPICS = [
    {
      ex: 'cm_dot',
      t: 'Matematyka wektorowa',
      d: 'Funkcje <code>arm_add/sub/mult/scale/dot_prod/abs_*</code> dla f32, q31, q15, q7. W f32 rozwijają pętlę ×4 (przy <code>ARM_MATH_LOOPUNROLL</code>, jak w domyślnej kompilacji biblioteki); iloczyn skalarny ma przy tym jeden akumulator, więc wynik jest taki jak w zwykłej pętli (poza wersją Helium na M55, która sumuje w czterech torach wektora). W q15/q7 na rdzeniach z DSP używają SIMD (dwie albo cztery próbki w rejestrze).',
    },
    {
      ex: 'cm_fir',
      t: 'Filtry FIR, decymacja, interpolacja',
      d: '<code>arm_fir_f32</code> trzyma stan w buforze (blockSize + numTaps − 1 próbek; wersja Helium na M55: numTaps + 2·blockSize − 1, a tablica współczynników dopełniona zerami do wielokrotności 4), współczynniki w odwrotnej kolejności. <code>arm_fir_decimate_*</code> liczy tylko co M-te wyjście, <code>arm_fir_interpolate_*</code> rozbija filtr na fazy. Wersje <code>_fast_q15/q31</code> są szybsze kosztem mniejszej precyzji akumulatora.',
    },
    {
      ex: 'cm_biquad',
      t: 'Filtry IIR (biquad)',
      d: '<code>arm_biquad_cascade_df1_*</code> (postać bezpośrednia I, dobra dla q15/q31, 4 stany na sekcję) i <code>arm_biquad_cascade_df2T_f32/f64</code> (transponowana II, 2 stany, zalecana dla float). Współczynniki: b0, b1, b2, a1, a2, z a1/a2 ze zmienionym znakiem względem MATLAB-a.',
    },
    {
      ex: 'cm_fft',
      t: 'FFT i widmo',
      d: '<code>arm_cfft_f32</code> (zespolone), <code>arm_rfft_fast_f32</code> (rzeczywiste, długości 32…4096), <code>arm_cmplx_mag_f32</code> (moduł), <code>arm_rfft_q15/q31</code>. Tablice twiddle są w <code>arm_common_tables.c</code>. Ogólne funkcje inicjujące (<code>arm_rfft_fast_init_f32</code>, <code>arm_cfft_init_f32</code>) odwołują się do tablic wszystkich długości. Bez LTO zostają wtedy w programie wszystkie (dla rfft_fast ok. 79 KB). Z <code>-flto</code> albo z funkcją dla jednej długości (np. <code>arm_rfft_fast_init_256_f32</code>) zostaje tylko potrzebna tablica. Stary przełącznik <code>ARM_DSP_CONFIG_TABLES</code> nie jest już obsługiwany.',
    },
    {
      ex: 'cm_sin',
      t: 'Szybka matematyka',
      d: '<code>arm_sin_f32</code>, <code>arm_cos_f32</code> (tablica 512 punktów + interpolacja liniowa, maks. błąd ok. 2·10⁻⁵), <code>arm_sin_cos_f32</code>, <code>arm_sqrt_f32/q31/q15</code>, <code>arm_vexp_f32</code>, <code>arm_vlog_f32</code>, <code>arm_atan2_f32</code>, <code>arm_divide_q15</code>. Taka dokładność zwykle wystarcza w sterowaniu i audio. Ile to daje w czasie na danym rdzeniu, pokazuje przykład.',
    },
    {
      ex: 'cm_q15',
      t: 'Arytmetyka stałoprzecinkowa (Q)',
      d: 'q15 = liczba w [−1, 1) zapisana jako int16 (×32768), q31 jako int32. Mnożenie q15×q15 daje q30, więc wynik przesuwa się o 15. CMSIS nasyca zamiast przepełniać. Konwersje: <code>arm_float_to_q15</code>, <code>arm_q15_to_float</code>, <code>arm_shift_q15</code>.',
    },
    {
      ex: 'cm_stats',
      t: 'Statystyka',
      d: '<code>arm_mean</code>, <code>arm_rms</code>, <code>arm_var</code>, <code>arm_std</code>, <code>arm_max/min</code> (z indeksem), <code>arm_absmax</code>, <code>arm_power</code> (suma kwadratów), <code>arm_entropy</code>, <code>arm_kullback_leibler</code>.',
    },
    {
      ex: 'cm_mat',
      t: 'Macierze',
      d: '<code>arm_matrix_instance_f32</code> trzyma wymiary i wskaźnik. Dostępne: <code>arm_mat_mult</code>, <code>add</code>, <code>trans</code>, <code>inverse</code>, <code>cholesky</code>, <code>ldlt</code>, <code>solve_lower/upper_triangular</code>, <code>mat_vec_mult</code>. Przydatne w filtrach Kalmana i estymacji stanu.',
    },
    {
      ex: 'cm_pid',
      t: 'Sterowanie silnikiem',
      d: '<code>arm_pid_f32/q31/q15</code> (PID przyrostowy), <code>arm_clarke_f32</code> i <code>arm_inv_clarke_f32</code> (prądy dwóch faz Ia, Ib ↔ α/β; trzeci wynika z Ia + Ib + Ic = 0), <code>arm_park_f32</code> i <code>arm_inv_park_f32</code> (α/β ↔ d/q), <code>arm_sin_cos_f32</code> (kąt w stopniach). PID, Clarke i Park to funkcje inline bez pętli: liczą jedną próbkę.',
    },
  ];
  V.cmsis = (el) => {
    const cat = CL.CMSIS_CATALOG || { groups: {}, funcs: [] };
    const st = R.helper.status && R.helper.status.cmsis;
    S.cmQ = S.cmQ || '';
    S.cmG = S.cmG || '';
    S.cmT = S.cmT || '';
    // sekcje zwijane: przewodnik otwarty, katalog zwinięty (otwiera się sam przy wyszukiwaniu); stan na czas sesji
    S.cmOpen = S.cmOpen || { guide: true, cat: false };
    const catOpen = S.cmOpen.cat || !!(S.cmQ || S.cmG || S.cmT);
    el.innerHTML = `<section class="band">
    <div class="head2"><div><h1>CMSIS-DSP: biblioteka DSP od ARM</h1><p class="lede">Zoptymalizowane funkcje dla Cortex-M: wektory, filtry, FFT, statystyka, macierze, sterowanie. Każdy przykład niżej to para „zwykłe C kontra CMSIS” z testami. Uruchom go na kilku rdzeniach naraz (zakładka Kod → Rdzenie), żeby zobaczyć, gdzie zysk daje FPU, gdzie SIMD, a gdzie samo rozwinięcie pętli.</p></div>
      <div class="kpis sm"><div class="kpi"><span>Biblioteka</span><b>${st && st.available ? 'dołączona' : R.helper.online ? 'brak' : 'offline'}</b><small>${st && st.available ? esc(st.version) : 'CMSIS-DSP 1.18.0 + CMSIS-Core 6.4 (Apache-2.0)'}</small></div><div class="kpi"><span>Funkcji w katalogu</span><b>${cat.funcs.length}</b><small>f32, f64, q31, q15, q7</small></div></div></div>
    <p class="note">Jak to działa: gdy kod zawiera <code>#include "arm_math.h"</code> albo wywołuje <code>arm_*</code>, aplikacja kompiluje tylko potrzebne pliki CMSIS-DSP (zależności po symbolach) tymi samymi flagami i dla tego samego rdzenia co Twój kod, i trzyma je w pamięci podręcznej. Dzięki temu -flto, -O3 czy soft-float dotyczą też biblioteki.</p>
    <nav class="toc" aria-label="Na tej stronie"><span class="muted">Na tej stronie:</span> <button class="lnk" data-toc="cmGuide">Przewodnik: ${CMSIS_TOPICS.length} tematów z przykładami</button> · <button class="lnk" data-toc="cmCat">Katalog funkcji (${cat.funcs.length})</button></nav>
    <details class="sect" id="cmGuide" data-sec="guide"${S.cmOpen.guide ? ' open' : ''}><summary><h2>Przewodnik: najciekawsze funkcje</h2><span class="muted">${CMSIS_TOPICS.map((t) => esc(t.t)).join(' · ')}</span></summary>
    <div class="cards">${CMSIS_TOPICS.map((t) => {
      const ex = EX.byId(t.ex);
      return `<article class="card"><h3>${esc(t.t)}</h3><p>${t.d}</p>${ex ? `<button class="btn" data-ex="${t.ex}">Otwórz: ${esc(ex.title.replace(/^CMSIS: /, ''))}</button>` : ''}</article>`;
    }).join('')}</div></details>
    <details class="sect panel" id="cmCat" data-sec="cat"${catOpen ? ' open' : ''}><summary><h2>Katalog funkcji</h2><span class="muted">wyszukiwanie po nazwie i opisie, sygnatury, parametry, szkic wywołania</span></summary><div class="row wrap">
      <label class="fld grow">Szukaj <input id="cmQ" type="search" value="${esc(S.cmQ)}" placeholder="np. fir, rfft, biquad, mean, q15" autocomplete="off"></label>
      <label class="fld">Grupa <select id="cmG"><option value="">wszystkie</option>${Object.entries(cat.groups)
        .map(([k, v]) => `<option value="${k}"${k === S.cmG ? ' selected' : ''}>${esc(v)}</option>`)
        .join('')}</select></label>
      <label class="fld">Typ <select id="cmT"><option value="">dowolny</option>${['f32', 'f64', 'q31', 'q15', 'q7'].map((t) => `<option${t === S.cmT ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <p class="note">Opisy pochodzą z dokumentacji CMSIS-DSP (po angielsku).</p><div id="cmL"></div></details></section>`;
    const draw = () => {
      const q = S.cmQ.trim().toLowerCase();
      const hit = cat.funcs.filter(
        (f) =>
          (!S.cmG || f.g === S.cmG) && (!S.cmT || f.t === S.cmT) && (!q || (f.n + ' ' + f.b).toLowerCase().includes(q)),
      );
      // lista w porcjach po 40: krótsza strona, reszta pod „Pokaż kolejne”
      const lim = Math.min(hit.length, S.cmMore || 40);
      U.$('#cmL', el).innerHTML =
        `<p class="muted">${U.pl(hit.length, 'funkcja', 'funkcje', 'funkcji')}${hit.length > lim ? `, pokazuję ${lim}` : ''}</p>` +
        hit
          .slice(0, lim)
          .map(
            (
              f,
            ) => `<details class="cmf"><summary><code>${esc(f.n)}</code> <span class="muted">${esc(f.b || '')}</span></summary>
      <code class="blk">${esc(f.s)}</code>${f.p && f.p.length ? `<table class="tbl mini"><tbody>${f.p.map((p) => `<tr><td><code>${esc(p.name)}</code></td><td class="muted">${esc(p.dir)}</td><td>${esc(p.desc)}</td></tr>`).join('')}</tbody></table>` : ''}${f.r ? `<p class="muted">Zwraca: ${esc(f.r)}</p>` : ''}
      <button class="btn sm" data-ins="${esc(f.n)}">Wstaw szkic wywołania do aktywnego wariantu</button></details>`,
          )
          .join('') +
        (hit.length > lim
          ? `<p><button class="btn sm" id="cmMore">Pokaż kolejne (${Math.min(40, hit.length - lim)} z ${hit.length - lim})</button></p>`
          : '');
      const more = U.$('#cmMore', el);
      if (more)
        more.onclick = () => {
          S.cmMore = lim + 40;
          draw();
        };
      U.$$('[data-ins]', el).forEach(
        (b) => (b.onclick = () => insertCall(cat.funcs.find((f) => f.n === b.dataset.ins))),
      );
    };
    draw();
    U.$('#cmQ', el).oninput = (e) => {
      S.cmQ = e.target.value;
      S.cmMore = 0;
      draw();
    };
    U.$('#cmG', el).onchange = (e) => {
      S.cmG = e.target.value;
      S.cmMore = 0;
      draw();
    };
    U.$('#cmT', el).onchange = (e) => {
      S.cmT = e.target.value;
      S.cmMore = 0;
      draw();
    };
    U.$$('details.sect', el).forEach((d) => d.addEventListener('toggle', () => (S.cmOpen[d.dataset.sec] = d.open)));
    U.$$('[data-toc]', el).forEach(
      (b) =>
        (b.onclick = () => {
          const d = U.$('#' + b.dataset.toc, el);
          d.open = true;
          d.scrollIntoView({ block: 'start' });
        }),
    );
    U.$$('[data-ex]', el).forEach(
      (b) =>
        (b.onclick = async () => {
          const ex = EX.byId(b.dataset.ex);
          if (!(await CL.Projects.replaceCode(ex.title, () => A.loadExample(b.dataset.ex, true)))) return;
          if (!S.cores.includes('m4')) S.cores.push('m4');
          A.persist();
          A.setTab('kod');
          if (CL.DEMO && CL.DEMO.examples[b.dataset.ex]) A.runAll({ demo: !R.helper.online });
        }),
    );
  };
  function insertCall(f) {
    if (!f) return;
    const v = S.variants[S.av] || S.variants[0];
    const file = v.files[0];
    if (!/#\s*include\s*["<]arm_math\.h[">]/.test(file.code)) file.code = '#include "arm_math.h"\n' + file.code;
    file.code += `\n/* ${f.b || f.n}\n   ${f.s} */\n`;
    A.persist();
    U.toast('Dodano #include i sygnaturę ' + f.n + ' do ' + v.id + '/' + file.name, 'ok');
  }

  // =================================================================== OPTYMALIZATOR
  V.optymalizator = (el) => {
    const st = (S.opt = S.opt || {
      level: 'full',
      goal: 'time',
      tol: 0.0001,
      maxFlash: 0,
      cmsis: true,
      variant: 0,
      res: null,
      log: [],
    });
    const on = R.helper.online;
    const res = st.res;
    el.innerHTML = `<section class="band">
    <div class="head2"><div><h1>Optymalizator</h1><p class="lede">Sam szuka najszybszej (albo najmniejszej) wersji kodu: przeszukuje flagi kompilatora, stosuje transformacje źródła (akumulatory, rozwijanie pętli, SMLAD, odwrotność zamiast dzielenia, restrict…) i ich kombinacje, podmienia proste pętle na funkcje CMSIS-DSP. Każdego kandydata kompiluje, symuluje na wybranych rdzeniach i <b>weryfikuje</b>: wyniki muszą zgadzać się z referencją w zadanej tolerancji, a testy przechodzić.</p></div></div>
    <div class="grid2"><div class="panel"><h2>Ustawienia</h2>
      <div class="row wrap"><label class="fld">Wariant startowy <select id="oV">${S.variants.map((v, i) => `<option value="${i}"${i === st.variant ? ' selected' : ''}>${esc(v.id + ' · ' + v.name)}</option>`).join('')}</select></label>
        <label class="fld">Zakres <select id="oL"><option value="quick"${st.level === 'quick' ? ' selected' : ''}>szybki (do 30 buildów)</option><option value="full"${st.level === 'full' ? ' selected' : ''}>pełny (do 90)</option><option value="deep"${st.level === 'deep' ? ' selected' : ''}>głęboki (do 220)</option></select></label>
        <label class="fld">Cel <select id="oG"><option value="time"${st.goal === 'time' ? ' selected' : ''}>najkrótszy czas</option><option value="size"${st.goal === 'size' ? ' selected' : ''}>najmniejszy flash</option><option value="balance"${st.goal === 'balance' ? ' selected' : ''}>kompromis</option></select></label></div>
      <div class="row memrow"><label class="fld sm" data-tip="Maksymalna różnica wyników względem referencji (-O2), względem największej wartości wyjścia. 0 = bit w bit (wyklucza -ffast-math).">Tolerancja <input id="oT" type="number" step="0.00001" min="0" value="${st.tol}"></label>
        <label class="fld sm" data-tip="Kandydaci z większym flashem są odrzucani; puste pole = bez limitu.">Limit flash [KB] <input id="oF" type="number" min="0" value="${st.maxFlash || ''}" placeholder="bez"></label>
        <label class="ck" data-tip="Podmienia proste pętle (iloczyn skalarny, suma, operacje na wektorach, sinf/cosf) na funkcje arm_* z CMSIS-DSP."><input type="checkbox" id="oC"${st.cmsis ? ' checked' : ''}> próbuj CMSIS-DSP</label></div>
      <p class="note">Rdzenie: ${coreChips(S.cores)} (zmienisz w zakładce Kod). Kompilator: ${on && R.helper.status.toolchains.length ? esc((R.helper.status.toolchains.find((t) => t.id === (S.toolchain || R.helper.status.default_toolchain)) || R.helper.status.toolchains[0]).banner) : '—'}.</p>
      <div class="row"><button class="btn pri" id="oRun"${on && !st.running ? '' : ' disabled'}>${st.running ? 'Szukam…' : 'Uruchom optymalizator'}</button>${!on ? '<span class="muted">Wymaga lokalnej aplikacji z kompilatorem (Ustawienia).</span>' : ''}</div>
      <div class="olog">${(st.log || [])
        .slice(-8)
        .map((l) => `<div>${esc(l)}</div>`)
        .join('')}</div></div>
      <div class="panel"><h2>Co jest sprawdzane</h2><ol class="steps">
        <li><b>Referencja</b>: wariant startowy z -O2 na każdym rdzeniu. Jego wyjścia są wzorcem.</li>
        <li><b>Flagi</b>: -O3, -Os, -Ofast i LTO; w zakresie pełnym także -funroll-loops i scalanie FMA (<code>-ffp-contract=fast</code>), w głębokim jeszcze GCC: -fvariable-expansion-in-unroller, -fipa-pta, -fsched-pressure, clang: wymuszone rozwinięcie ×8.</li>
        <li><b>Transformacje źródła</b>: reguły z zakładki Sugestie, każda osobno (w zakresie szybkim 3 pierwsze, w pozostałych do 8), z dwoma najlepszymi zestawami flag.</li>
        <li><b>CMSIS-DSP</b>: pętle typu iloczyn skalarny, suma, operacje na wektorach, sinf/cosf → odpowiednie funkcje <code>arm_*</code>.</li>
        <li><b>Kombinacje</b> (poza zakresem szybkim): najlepszy wariant + kolejna reguła (zachłannie, do 2 kroków).</li>
        <li><b>Weryfikacja i ranking</b>: odrzucone są buildy z różnicą ponad tolerancję, błędem testu albo awarią. Ranking i front Pareto (najlepsze kompromisy czas/rozmiar) liczone są osobno dla każdego rdzenia, względem jego -O2.</li></ol></div></div>
    ${res ? optResults(res) : ''}</section>`;
    const rd = () => {
      st.variant = +U.$('#oV', el).value;
      st.level = U.$('#oL', el).value;
      st.goal = U.$('#oG', el).value;
      st.tol = Math.max(0, +U.$('#oT', el).value || 0);
      st.maxFlash = +U.$('#oF', el).value || 0;
      st.cmsis = U.$('#oC', el).checked;
    };
    ['#oV', '#oL', '#oG', '#oT', '#oF', '#oC'].forEach((s) => (U.$(s, el).onchange = rd));
    U.$('#oRun', el).onclick = async () => {
      rd();
      st.running = true;
      st.log = [];
      st.res = null;
      A.render();
      try {
        st.res = await CL.Optimizer.run(
          {
            variant: st.variant,
            level: st.level,
            goal: st.goal,
            tol: st.tol,
            maxFlash: st.maxFlash,
            cmsis: st.cmsis,
            cores: S.cores,
          },
          (p) => {
            if (p.log) st.log.push(p.log);
            const lg = U.$('.olog');
            if (lg && S.tab === 'optymalizator')
              lg.innerHTML =
                st.log
                  .slice(-8)
                  .map((l) => `<div>${esc(l)}</div>`)
                  .join('') +
                (p.progress
                  ? `<div class="muted">kompilacja ${p.progress.done}/${p.progress.total} · razem ${p.builds}/${p.budget}</div>`
                  : '');
          },
        );
      } catch (e) {
        st.log.push('Błąd: ' + e.message);
        U.toast(e.message, 'err');
      }
      st.running = false;
      A.render();
    };
    if (res) {
      const pts = res.cand.filter((e) => e.ver && e.ver.ok && e.cyc < Infinity);
      const sc = U.$('#oSc', el);
      if (sc && pts.length)
        Ch.scatter(
          sc,
          pts.map((e, i) => ({
            x: e.flash,
            y: e.cyc,
            key: String(i),
            series: TM.CORE_ORDER.indexOf(e.c.core) % 8,
            sel: !!e.pareto,
            short: e.v.id + ' ' + e.c.fk,
            label: e.v.name + ' · ' + e.c.label,
            tip: `<b>${esc(e.v.desc || e.v.name)}</b><br>${esc(e.c.label)}<br>${U.pl(e.cyc, 'cykl', 'cykle', 'cykli')}, flash ${U.fmtB(e.flash)}`,
          })),
          { xLabel: 'flash', yLabel: 'cykle', logY: true },
        );
      U.$$('[data-apply]', el).forEach((b) => (b.onclick = () => applyCand(res.ranking[+b.dataset.apply])));
    }
  };
  function optResults(res) {
    const top = res.ranking.slice(0, 25),
      rej = res.cand.filter((e) => !(e.ver && e.ver.ok));
    const best = res.ranking[0];
    // poprawni kandydaci odcięci limitem flash nie są ani w rankingu, ani wśród odrzuconych
    const overFlash = res.cand.filter((e) => e.ver && e.ver.ok && e.cyc < Infinity).length - res.ranking.length;
    // błąd względny 1e-7 z U.fmt(…, 6) wyglądałby jak 0
    const relTxt = (x) => (!x ? '0' : x < 1e-3 ? x.toExponential(1).replace('.', ',') : U.fmt(x, 4));
    // przyspieszenie poniżej 1 (wolniej niż -O2, np. przy celu „najmniejszy flash”) nie jest zielone
    const spCls = (x) => (x > 1.005 ? 'good' : x < 0.995 ? 'badt' : '');
    return `<div class="panel"><h2>${best ? `Najlepiej: ${esc(best.v.desc || best.v.name)} z ${esc(best.c.label)}: ${U.fmt(best.speedup || 1, 2)}× względem -O2` : 'Brak poprawnych kandydatów'}</h2>
    <p class="sub">${U.pl(res.builds, 'build', 'buildy', 'buildów')}: ${U.pl(res.ranking.length, 'poprawny', 'poprawne', 'poprawnych')}${overFlash ? `, ${U.pl(overFlash, 'poprawny', 'poprawne', 'poprawnych')} ponad limit flash` : ''}, ${U.pl(rej.length, 'odrzucony', 'odrzucone', 'odrzuconych')}. Kompilator: ${esc(res.toolchain ? res.toolchain.banner : '')}.</p>
    <div class="grid2"><div><div class="fig" id="oSc"></div>${Ch.legend(res.cores.map((id) => ({ color: SER[TM.CORE_ORDER.indexOf(id) % 8], label: TM.CORES[id].short })))}<p class="note">Wyróżnione punkty to front Pareto, osobno dla każdego rdzenia (nie da się poprawić czasu bez straty rozmiaru).</p></div>
    <div class="scroll tall"><table class="tbl"><thead><tr><th>#</th><th>kod</th><th>konfiguracja</th><th class="n">cykle</th><th class="n">vs -O2</th><th class="n">flash</th><th class="n">błąd wzgl.</th><th></th></tr></thead><tbody>
    ${top.map((e, i) => `<tr${e.pareto ? ' class="sel"' : ''}><td>${i + 1}</td><td>${esc(e.v.desc || e.v.name)}</td><td>${esc(e.c.label)}</td><td class="n">${U.fmt(e.cyc)}</td><td class="n ${spCls(e.speedup || 1)}">${U.fmt(e.speedup || 1, 2)}×</td><td class="n">${U.fmtB(e.flash)}</td><td class="n">${relTxt(e.ver.maxRel)}</td><td><button class="lnk" data-apply="${i}">zastosuj</button></td></tr>`).join('')}
    </tbody></table></div></div>
    ${
      rej.length
        ? `<details class="mt"><summary>Odrzucone (${rej.length})</summary><table class="tbl"><tbody>${rej
            .slice(0, 60)
            .map(
              (e) =>
                `<tr><td>${esc(e.v.desc || e.v.name)}</td><td>${esc(e.c.label)}</td><td class="badt">${esc(e.ver ? e.ver.why : e.error || 'błąd kompilacji')}</td></tr>`,
            )
            .join('')}</tbody></table></details>`
        : ''
    }</div>`;
  }
  function applyCand(e) {
    if (!e) return;
    const id = (() => {
      const used = new Set(S.variants.map((v) => v.id));
      for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (!used.has(c)) return c;
      return 'Z' + S.variants.length;
    })();
    S.variants.push({
      id,
      name: ('Auto: ' + (e.v.desc || e.v.name)).slice(0, 70),
      files: JSON.parse(JSON.stringify(e.v.files)),
    });
    const c = EX.mkCfg(e.c.opt, e.c.lto, e.c.fpu, e.c.flags, e.c.core);
    const had = S.configs.find((x) => x.id === c.id);
    if (!had) S.configs.push(c);
    else had.on = true;
    A.persist();
    U.toast(`Dodano wariant ${id} i ${had ? 'włączono' : 'dodano'} konfigurację ${c.label}`, 'ok');
    A.setTab('kod');
  }
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
