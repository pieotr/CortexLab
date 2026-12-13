/* CortexLab — widoki zakładek */
(function (CL) {
  'use strict';
  const U = CL.U,
    S = CL.S,
    R = CL.Runner,
    H = CL.Harness,
    EX = CL.Examples,
    Ch = CL.Charts,
    P = CL.Pipeline,
    A = CL.App;
  const V = {};
  const esc = U.esc;
  // flagi w nagłówku („M7 -O3 -flto”): bez łamania wiersza za myślnikiem flagi; wejście jest już escapowane
  const nobr = (html) => String(html).replace(/(^|[\s(>])(-[\w.=+-]*\w)/g, '$1<span class="nw">$2</span>');
  const SER = Ch.SERIES;
  const vIndex = (id) =>
    Math.max(
      0,
      (S.results ? S.results.variants : S.variants).findIndex((v) => v.id === id),
    );
  let saveT = null;
  const save = () => {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      saveT = null;
      A.persist();
    }, 400);
  };
  /** Zapis odłożony przez save() od razu: przeładowanie albo zamknięcie karty w ciągu 400 ms od ostatniej zmiany
   *  (np. Ctrl+S, F5 zaraz po wpisaniu kodu) nie gubi ostatnich znaków. */
  const flushSave = () => {
    if (!saveT) return;
    clearTimeout(saveT);
    saveT = null;
    A.persist();
  };
  if (typeof window !== 'undefined' && window && typeof document !== 'undefined') {
    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushSave();
    });
  }

  /** Wyniki policzone dla innego kodu niż ten w edytorze: kod wariantów (pliki, rdzeń wariantu) albo testy zmienione
   *  po uruchomieniu kompilacji. Zwraca uwagę do pokazania nad wynikami albo ''. Nazwa wariantu nie zmienia wyników. */
  function staleNote() {
    const r = S.results;
    if (!r || S.running || !Array.isArray(r.variants)) return '';
    const sig = (v) =>
      (v.core || '') + '\u0001' + (v.files || []).map((f) => f.name + '\u0002' + f.code).join('\u0003');
    const code =
      r.variants.length !== S.variants.length ||
      r.variants.some((v, i) => v.id !== S.variants[i].id || sig(v) !== sig(S.variants[i]));
    const tests = typeof r.tests === 'string' && r.tests !== (S.tests || '');
    if (!code && !tests) return '';
    const what = code && tests ? 'Kod i testy zmieniły się' : code ? 'Kod zmienił się' : 'Testy zmieniły się';
    return `<div class="callout warn stale" role="status"><b>${what} po tej kompilacji</b>, więc wyniki poniżej dotyczą poprzedniej wersji. Kliknij <button class="lnk" data-runall>Kompiluj i porównaj</button> (Ctrl+Enter), żeby je odświeżyć.</div>`;
  }

  function M(key) {
    const r = S.results;
    if (!r) return null;
    const b = r.builds.get(key);
    if (!b) return null;
    let c = r.configs.find((x) => x.id === b.config) || { id: b.config, label: b.config };
    if (b.core && b.core !== c.core) {
      c = Object.assign({}, c, { core: b.core });
      c.label = EX.cfgLabel(c);
    }
    const v = r.variants.find((x) => x.id === b.variant) || { id: b.variant, name: b.variant };
    const run = b.run,
      bench = run && run.benches[S.benchIdx];
    const t = run ? run.tests : [];
    const core = CL.App.coreFor(c.core || 'm4');
    return {
      key,
      b,
      v,
      c,
      run,
      bench,
      core,
      mhz: core.clockMHz,
      ok: !!(run && !b.error),
      cyc: bench ? bench.cycles : null,
      ins: bench ? bench.ins : null,
      // przestoje jak w Analizie (I.bottlenecks): suma przyczyn, razem z wejściem i wyjściem z przerwań
      stall: bench ? stallOf(bench) : null,
      flash: b.size ? b.size.flash : null,
      ram: b.size ? b.size.ram : null,
      tPass: t.filter((x) => x.pass).length,
      tTot: t.length,
      label: `${v.id} · ${c.label}`,
    };
  }
  /** Kara P za wykonany skok w notce Potoku, z osobnymi wartościami dla BL, CBZ/CBNZ, BX Rm i POP {pc} rdzeni in-order
   *  (Armv6-M nie ma CBZ, TBB ani LDR do PC). */
  function branchPText(c) {
    if (c.dual) return `P=${c.branchP}, M7: kara tylko przy błędnej predykcji`;
    if (c.m55) return `P=${c.branchP}, M55: przewidziany skok wstecz i LE bez kary`;
    const v6 = c.id === 'm0' || c.id === 'm0p';
    const rows = [
      ['B (też warunkowy)', c.branchP],
      ['BL', c.blP != null ? c.blP : c.branchP],
      ...(v6 ? [] : [['CBZ/CBNZ', c.cbP || c.branchP]]),
      ['BX LR', c.branchP],
      ['BX Rm', c.bxP != null ? c.bxP : c.branchP],
      [v6 ? 'POP {pc}' : 'LDR PC, POP {pc}, TBB', c.popPcP != null ? c.popPcP : c.branchP],
    ];
    const byP = new Map();
    for (const [what, pv] of rows) byP.set(pv, (byP.get(pv) || []).concat(what));
    return [...byP].map(([pv, ws], i) => `${i ? '' : 'P='}${pv} dla ${ws.join(', ')}`).join('; ');
  }
  /** Cykle przestojów pomiaru: suma przyczyn (bez nich: przestoje + kary za skoki). */
  function stallOf(bench) {
    const rs = bench.reasons ? Object.values(bench.reasons).filter((v) => v > 0) : null;
    return rs ? rs.reduce((a, v) => a + v, 0) : bench.stall + bench.branch;
  }
  /** Buildy z pomiarem benchmarku. Okno z 0 cykli (kompilator usunął mierzony kod) to pusty pomiar: poza rankingiem
   *  i ilorazami, Przegląd ostrzega o nim osobno. */
  function keysOk() {
    return S.results
      ? S.results.order.filter((k) => {
          const m = M(k);
          return m && m.ok && m.cyc > 0;
        })
      : [];
  }
  /** Benchmarki do wyboru ze wszystkich wykonanych buildów (lista nie znika po wyborze, którego nie mają). */
  function benchNames() {
    return CL.Insights ? CL.Insights.benchNames() : [];
  }
  /** Długie objaśnienie pod jednym zdaniem wstępu: zwinięte „Jak to czytać”, żeby dane były od razu widoczne. */
  function howTo(html, label) {
    return `<details class="howto"><summary>${esc(label || 'Jak to czytać')}</summary><div class="howto-b">${html}</div></details>`;
  }
  /** Wspólny pusty stan zakładek z wynikami: tytuł, co się tu pojawi, główna akcja. */
  function emptyState(title, what) {
    return `<div class="band"><div class="emptybig"><h2>${esc(title)}</h2><p>${what}</p><p class="emptyact"><button class="btn pri" data-runall>${esc(A.runLabel())}</button><span class="muted">albo Ctrl+Enter w dowolnej zakładce</span></p></div></div>`;
  }
  function noResults(el, title, what) {
    el.innerHTML = emptyState(title, what || 'Wyniki pojawią się po kompilacji i uruchomieniu wszystkich buildów.');
  }
  function benchPicker() {
    const n = benchNames();
    if (n.length < 2) return '';
    return `<label class="fld">Benchmark <select id="benchSel">${n.map((x, i) => `<option value="${i}"${i === S.benchIdx ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
  }
  function bindBench(el) {
    const s = U.$('#benchSel', el);
    if (s)
      s.onchange = () => {
        S.benchIdx = +s.value;
        A.render();
      };
  }

  // =================================================================== KOD
  /** Skąd jest kod projektu: przykład (bez zmian albo zmieniony) albo własny kod. Nagłówek to zawsze nazwa projektu. */
  function provenance(ex, pristine, name) {
    const tags = ex
      ? name === ex.title
        ? `<span class="tag">przykład CortexLab</span>`
        : `<span class="tag">przykład: ${esc(ex.title)}</span>`
      : `<span class="tag">własny kod</span>`;
    return `<span class="prov">${tags}${ex && !pristine ? ' <span class="tag warn" tabindex="0" data-tip="Kod, testy albo „Co mierzymy” różnią się od przykładu. Projekt zapisuje się automatycznie.">zmieniony</span>' : ''}</span>`;
  }

  /** Początek opisu przykładu do nagłówka Kod: pierwsze zdania do ok. 200 znaków (reszta w „Więcej o przykładzie”). */
  function blurbHead(t) {
    t = String(t || '');
    if (t.length <= 220) return t;
    const ends = [...t.matchAll(/[.!?](?=\s+[A-ZĄĆĘŁŃÓŚŹŻ])/g)].map((m) => m.index + 1);
    const cut = ends.filter((i) => i <= 200).pop() || ends[0];
    return cut && cut < t.length ? t.slice(0, cut) : t;
  }
  V.kod = (el) => {
    const vv = S.variants[S.av] || S.variants[0];
    const ex = EX.byId(S.exId);
    const pristine = A.isPristine();
    const prjName = CL.Projects ? CL.Projects.name() : ex ? ex.title : 'Twój kod';
    el.innerHTML = `
  <section class="band ws">
    ${CL.Projects ? CL.Projects.barHtml() : ''}
    <div class="ws-head">
      <h1 class="vh">Kod projektu ${esc(prjName)}</h1>${provenance(ex, pristine, prjName)}
      <p class="lede">${ex && pristine ? esc(blurbHead(ex.blurb)) : 'Wklej funkcję albo kilka, zaimportuj pliki .c/.h (przycisk „importuj” albo przeciągnij je na edytor), dodaj warianty i uruchom porównanie konfiguracji kompilatora.'}</p>
      ${ex && pristine && blurbHead(ex.blurb) !== ex.blurb ? howTo(`<p>${esc(ex.blurb.slice(blurbHead(ex.blurb).length).trim())}</p>`, 'Więcej o przykładzie') : ''}
    </div>
    <label class="fld inl expick" data-tip="Niezmieniony przykład zastępuje się od razu. Zmieniony kod albo projekt z Twoją nazwą: zapytam, czy otworzyć przykład jako nowy projekt."><span class="vh">Przykład</span><select id="exSel"><option value="" selected>Otwórz przykład…</option>${EX.list.map((e) => `<option value="${e.id}">${esc(e.title)}${e.id === S.exId ? ' (otwarty)' : ''}</option>`).join('')}<option value="__empty">Pusty projekt: wklej własny kod</option></select></label>
    <div class="ws-grid">
      <div class="pane edpane">
        <div class="vtabs" role="group" aria-label="Warianty kodu">${S.variants.map((v, i) => `<span class="tabw${i === S.av ? ' on' : ''}"><button class="vt${i === S.av ? ' on' : ''}" aria-pressed="${i === S.av}" data-v="${i}" style="--c:${SER[i % 8]}"><i></i><b>${esc(v.id)}</b> <span class="vn" data-ren="${i}" title="Dwuklik: zmień nazwę">${esc(v.name)}</span>${v.core ? `<span class="tag core">${esc(CL.Timing.CORES[v.core].short)}</span>` : ''}</button>${i === S.av ? `<button class="tx ren" data-renb="${i}" aria-label="Zmień nazwę wariantu ${esc(v.id)}" data-tip="Zmień nazwę wariantu">✎</button>` : ''}${S.variants.length > 1 ? `<button class="tx" data-del="${i}" aria-label="Usuń wariant ${esc(v.id)}" data-tip="Usuń wariant ${esc(v.id)}">×</button>` : ''}</span>`).join('')}
          <button class="vt add" id="addVar" title="Nowy wariant (kopia aktywnego)">+ wariant</button>
          <label class="vcore" data-tip="Domyślnie wariant kompiluje się dla rdzeni z zaznaczonych konfiguracji. Możesz go przypiąć do jednego rdzenia, np. A na M4F, a B na M0 z tymi samymi flagami.">Rdzeń ${esc(vv.id)} <select id="vCore" aria-label="Rdzeń wariantu ${esc(vv.id)}"><option value="">wg konfiguracji</option>${CL.Timing.CORE_ORDER.map((id) => `<option value="${id}"${vv.core === id ? ' selected' : ''} title="${esc(CL.Timing.CORES[id].name)}">${esc(CL.Timing.CORES[id].short)}</option>`).join('')}</select></label></div>
        <div class="ftabs">${vv.files.map((f, i) => `<span class="tabw${S.fileMode === 'code' && i === S.af ? ' on' : ''}"><button class="ft${S.fileMode === 'code' && i === S.af ? ' on' : ''}" data-f="${i}" aria-pressed="${S.fileMode === 'code' && i === S.af}">${esc(f.name)}</button>${vv.files.length > 1 ? `<button class="tx" data-fdel="${i}" aria-label="Usuń plik ${esc(f.name)}" data-tip="Usuń plik ${esc(esc(f.name))}">×</button>` : ''}</span>`).join('')}
          <button class="ft add" id="addFile">+ plik</button><button class="ft add" id="impFile" data-tip="Pliki .c/.h z dysku. Możesz je też przeciągnąć na edytor.">importuj</button><button class="ft add" id="impDirB" data-tip="Wszystkie pliki .c/.h z folderu (bez Debug/, Release/, build/)">folder</button><span class="sp"></span>
          <input type="file" id="impIn" multiple accept=".c,.h,.cpp,.cc,.hpp,.hh,.inc,.json" hidden><input type="file" id="impDir" webkitdirectory multiple hidden>
          <button class="ft${S.fileMode === 'tests' ? ' on' : ''}" data-mode="tests">testy.c</button>
          <button class="ft${S.fileMode === 'harness' ? ' on' : ''}" data-mode="harness">harness</button></div>
        <div id="ed"></div>
        <div class="edfoot" id="edfoot"></div>
      </div>
      <div class="side">
        ${S.runError ? `<div class="panel failp" role="alert"><h3>Kompilacja przerwana</h3><pre class="log">${esc(S.runError)}</pre><p class="muted">Wyniki poniżej pochodzą z poprzedniego uruchomienia.</p></div>` : ''}
        ${S.results ? failPanel() : ''}
        <div class="panel cfgp" id="cfgPanel">${cfgHtml(vv)}</div>
        <div class="panel">
          <h3>Rdzenie</h3>
          <div class="chips corechips">${CL.Timing.CORE_ORDER.map((id) => {
            const T = CL.Timing.CORES[id];
            const on = S.cores.includes(id);
            return `<button class="chip${on ? ' on' : ''}" data-core="${id}" aria-pressed="${on}" data-tip="${esc(T.name + ' · ' + T.family + ' · ' + T.clockMHz + ' MHz')}">${esc(T.short)}</button>`;
          }).join('')}</div>
          <p class="note">Presety poniżej tworzą konfiguracje dla każdego zaznaczonego rdzenia (każdy kompilowany z własnym <code>-mcpu</code>/<code>-mfpu</code> i liczony własnym modelem czasowym).</p>
          <h3 class="mt">Konfiguracje kompilacji</h3>
          <p class="addcfg-h">Gotowy zestaw zastępuje listę poniżej. Kliknięcie konfiguracji włącza ją albo wyłącza, × usuwa.</p>
          <div class="chips presets">${Object.entries(EX.CONFIG_PRESETS)
            .map(
              ([k, p]) => `<button class="chip ghost" data-preset="${k}">${esc(EX.presetLabel(k, S.cores))}</button>`,
            )
            .join('')}</div>
          <div class="chips cfgs">${S.configs.map((c, i) => `<span class="chipw${c.on ? ' on' : ''}"><button class="chip${c.on ? ' on' : ''}" data-cfg="${i}" aria-pressed="${c.on}">${esc(c.label)}</button><button class="cx" data-cdel="${i}" aria-label="Usuń konfigurację ${esc(c.label)}" data-tip="Usuń konfigurację">×</button></span>`).join('')}</div>
          <p class="addcfg-h">Własna konfiguracja: optymalizacja, LTO, rdzeń, FPU i dodatkowe flagi</p>
          <div class="addcfg"><select id="cOpt" aria-label="Poziom optymalizacji">${['O0', 'O1', 'O2', 'O3', 'Os', 'Oz', 'Og', 'Ofast'].map((o) => `<option${o === 'O2' ? ' selected' : ''}>${o}</option>`).join('')}</select>
            <label class="ck"><input type="checkbox" id="cLto"> -flto</label>
            <select id="cCore" aria-label="Rdzeń">${CL.Timing.CORE_ORDER.map((id) => `<option value="${id}"${id === (S.cores[0] || 'm4') ? ' selected' : ''}>${esc(CL.Timing.CORES[id].short)}</option>`).join('')}</select>
            <select id="cFpu" aria-label="Liczby zmiennoprzecinkowe"><option value="hard">FPU (hard)</option><option value="soft">soft-float</option><option value="softfp">softfp</option></select>
            <input id="cFlags" placeholder="np. -funroll-loops" aria-label="Dodatkowe flagi">
            <button class="btn" id="cAdd">Dodaj</button></div>
        </div>
        <div class="runbar panel"><button class="btn pri run" id="runBtn">Kompiluj i porównaj</button><div class="prog"></div></div>
        ${S.results ? miniResults() : ''}
      </div>
    </div>
  </section>`;
    // editor
    const ed = new CL.Editor(U.$('#ed', el), {
      id: 'codeEditor',
      label: 'Edytor kodu',
      onChange: (val) => {
        if (S.fileMode === 'tests') S.tests = val;
        else if (S.fileMode === 'harness') S.manualMain = val;
        else vv.files[S.af].code = val;
        save();
        // „Co mierzymy” nadąża za kodem (typy, nowe funkcje, testy.c z funkcją referencyjną) bez kompilacji
        if (S.fileMode !== 'harness') refreshCfg(vv, 700);
      },
    });
    CL.App.editor = ed;
    if (S.fileMode === 'tests') ed.value = S.tests;
    else if (S.fileMode === 'harness')
      ed.value = S.manualMain || H.variantFiles(vv, S.bench, S.tests, null).files['cl_main.c'];
    else ed.value = (vv.files[S.af] || vv.files[0]).code;
    edNotes(ed, vv);
    renderEdFoot(vv);
    A.renderRunbar();
    // events
    // wybór przykładu w pasku projektu (za przyciskami projektu), nie w nagłówku
    const pb = U.$('.projbar', el),
      xp = U.$('.expick', el);
    if (pb && xp) {
      const sep = U.$('.sep', pb);
      pb.insertBefore(xp, sep);
      const s2 = document.createElement('span');
      s2.className = 'sep';
      pb.insertBefore(s2, xp);
    }
    U.$('#exSel', el).onchange = async (e) => {
      const id = e.target.value;
      if (!id) return;
      const title = id === '__empty' ? 'Pusty projekt' : EX.byId(id).title;
      const load = () => (id === '__empty' ? A.loadEmpty() : A.loadExample(id, true));
      // zmieniony kod nie znika: przykład otwiera się wtedy domyślnie w nowym projekcie
      if (!(await CL.Projects.replaceCode(title, load))) {
        e.target.value = '';
        return;
      }
      A.render();
      if (CL.DEMO && CL.DEMO.examples[id]) A.runAll({ demo: !R.helper.online });
    };
    if (CL.Projects) CL.Projects.bindBar(el);
    const impIn = U.$('#impIn', el),
      impDir = U.$('#impDir', el);
    U.$('#impFile', el).onclick = () => impIn.click();
    U.$('#impDirB', el).onclick = () => impDir.click();
    impIn.onchange = impDir.onchange = (e) => {
      const fs = e.target.files;
      if (fs && fs.length) CL.Projects.importFiles([...fs]);
      e.target.value = '';
    };
    const pane = U.$('.edpane', el);
    pane.ondragover = (e) => {
      if (![...(e.dataTransfer.types || [])].includes('Files')) return;
      e.preventDefault();
      pane.classList.add('drop');
    };
    pane.ondragleave = (e) => {
      if (!pane.contains(e.relatedTarget)) pane.classList.remove('drop');
    };
    pane.ondrop = (e) => {
      e.preventDefault();
      pane.classList.remove('drop');
      if (e.dataTransfer.files.length) CL.Projects.importFiles([...e.dataTransfer.files]);
    };
    U.$$('.vt[data-v]', el).forEach(
      (b) =>
        (b.onclick = (e) => {
          if (e.target.dataset.del) return;
          S.av = +b.dataset.v;
          S.af = 0;
          S.fileMode = 'code';
          A.render();
        }),
    );
    const renVar = async (i) => {
      // jedna linia bez tabulatorów, najwyżej 80 znaków (jak nazwa projektu)
      const n = String((await U.dialog('Nazwa wariantu', { input: S.variants[i].name })) || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
      if (n) {
        S.variants[i].name = n;
        save();
        A.render();
      }
    };
    // nazwa: przycisk ✎ przy aktywnym wariancie (też z klawiatury) albo dwuklik na nazwie
    U.$$('[data-ren]', el).forEach((s) => (s.ondblclick = () => renVar(+s.dataset.ren)));
    U.$$('[data-renb]', el).forEach((b) => (b.onclick = () => renVar(+b.dataset.renb)));
    U.$$('[data-del]', el).forEach(
      (s) =>
        (s.onclick = async (e) => {
          e.stopPropagation();
          const i = +s.dataset.del;
          if (!(await U.dialog('Usunąć wariant ' + S.variants[i].id + '?', { ok: 'Usuń', danger: true }))) return;
          S.variants.splice(i, 1);
          S.av = 0;
          save();
          A.render();
        }),
    );
    U.$('#vCore', el).onchange = (e) => {
      vv.core = e.target.value || undefined;
      save();
      A.render();
    };
    U.$('#addVar', el).onclick = () => {
      const src = S.variants[S.av];
      const id = nextVarId();
      const copy = { id, name: 'Kopia ' + src.id, files: JSON.parse(JSON.stringify(src.files)) };
      if (src.core) copy.core = src.core;
      S.variants.push(copy);
      S.av = S.variants.length - 1;
      save();
      A.render();
    };
    U.$$('.ft[data-f]', el).forEach(
      (b) =>
        (b.onclick = (e) => {
          if (e.target.dataset.fdel) return;
          S.af = +b.dataset.f;
          S.fileMode = 'code';
          A.render();
        }),
    );
    U.$$('[data-fdel]', el).forEach(
      (s) =>
        (s.onclick = async (e) => {
          e.stopPropagation();
          const i = +s.dataset.fdel;
          if (
            !(await U.dialog('Usunąć plik ' + vv.files[i].name + '?', {
              text: 'Plik zniknie tylko z tego wariantu.',
              ok: 'Usuń',
              danger: true,
            }))
          )
            return;
          vv.files.splice(i, 1);
          S.af = 0;
          save();
          A.render();
        }),
    );
    U.$('#addFile', el).onclick = async () => {
      const n = await U.dialog('Nowy plik', {
        input: 'dsp.c',
        text: 'Nazwa pliku .c albo .h. Plik zostanie dodany do każdego wariantu.',
        ok: 'Dodaj',
      });
      if (!n) return;
      if (!/\.(c|h)$/.test(n)) {
        U.toast('Nazwa musi kończyć się na .c albo .h', 'err');
        return;
      }
      // nazwa trafia do poleceń kompilatora i #include: bez spacji, polskich liter i znaków specjalnych
      if (!/^[A-Za-z0-9_][\w.-]*\.(c|h)$/.test(n)) {
        U.toast(
          `„${n}”: nazwa pliku może mieć tylko litery bez ogonków, cyfry, _ - i kropkę (bez spacji, nie zaczyna się od - ani kropki), np. moj_plik.c`,
          'err',
        );
        return;
      }
      if (H.RESERVED_RE.test(n)) {
        U.toast(`${n} to nazwa pliku, który CortexLab generuje sam: wybierz inną`, 'err');
        return;
      }
      S.variants.forEach((v) => {
        if (!v.files.some((f) => f.name === n)) v.files.push({ name: n, code: '/* ' + n + ' */\n' });
      });
      S.af = vv.files.findIndex((f) => f.name === n);
      save();
      A.render();
    };
    U.$$('.ft[data-mode]', el).forEach(
      (b) =>
        (b.onclick = () => {
          S.fileMode = b.dataset.mode;
          A.render();
        }),
    );
    bindCfg(U.$('#cfgPanel', el), vv);
    U.$$('[data-preset]', el).forEach(
      (b) =>
        (b.onclick = () => {
          S.configs = EX.presetConfigs(b.dataset.preset, S.cores);
          save();
          A.render();
        }),
    );
    U.$$('[data-core]', el).forEach(
      (b) =>
        (b.onclick = () => {
          const id = b.dataset.core,
            i = S.cores.indexOf(id);
          if (i >= 0) {
            if (S.cores.length === 1) return;
            S.cores.splice(i, 1);
          } else S.cores.push(id);
          S.cores.sort((a, c) => CL.Timing.CORE_ORDER.indexOf(a) - CL.Timing.CORE_ORDER.indexOf(c));
          const opts = [...new Set(S.configs.map((c) => JSON.stringify([c.opt, c.lto, c.fpu, c.flags])))].map((x) =>
            JSON.parse(x),
          );
          const old = S.configs;
          S.configs = [];
          for (const core of S.cores)
            for (const [opt, lto, fpu, flags] of opts) {
              const c = EX.mkCfg(opt, lto, fpu, flags, core);
              const prev = old.find((o) => o.id === c.id);
              if (prev) c.on = prev.on;
              if (!S.configs.some((x) => x.id === c.id)) S.configs.push(c);
            }
          S.coreId = S.cores.includes(S.coreId) ? S.coreId : S.cores[0];
          save();
          A.render();
        }),
    );
    U.$$('.chip[data-cfg]', el).forEach(
      (b) =>
        (b.onclick = (e) => {
          if (e.target.dataset.cdel) return;
          const c = S.configs[+b.dataset.cfg];
          c.on = !c.on;
          save();
          A.render();
        }),
    );
    U.$$('[data-cdel]', el).forEach(
      (s) =>
        (s.onclick = (e) => {
          e.stopPropagation();
          S.configs.splice(+s.dataset.cdel, 1);
          save();
          A.render();
        }),
    );
    U.$('#cAdd', el).onclick = () => {
      const c = EX.mkCfg(
        U.$('#cOpt').value,
        U.$('#cLto').checked,
        U.$('#cFpu').value,
        U.$('#cFlags').value.trim(),
        U.$('#cCore').value,
      );
      if (S.configs.some((x) => x.id === c.id)) {
        U.toast('Taka konfiguracja już jest');
        return;
      }
      S.configs.push(c);
      save();
      A.render();
    };
    U.$('#runBtn', el).onclick = () => A.runAll();
    U.$$('[data-pick]', el).forEach(
      (b) =>
        (b.onclick = () => {
          S.sel = b.dataset.pick;
          A.setTab('porownanie');
        }),
    );
    U.$$('[data-opipe]', el).forEach((b) => (b.onclick = () => openPipe(b.dataset.opipe)));
    U.$$('[data-oelf]', el).forEach((b) => (b.onclick = () => A.openElf && A.openElf(b.dataset.oelf)));
  };
  function nextVarId() {
    const used = new Set(S.variants.map((v) => v.id));
    for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (!used.has(c)) return c;
    return 'V' + S.variants.length;
  }
  // =================================================================== KOD: „Co mierzymy”
  // Konfigurator pomiaru: funkcja z kodu w edytorze, rozmiar danych, wejścia (zakresy), obserwowane wyjścia
  // (tolerancje), a w „Zaawansowanych” reszta. Błędy konfiguracji (H.checkSpec) są pokazywane przy polu, zanim
  // cokolwiek się skompiluje; generator i tak zawsze produkuje kod, który się kompiluje.
  const TIP = {
    fn: 'Funkcja, której czas mierzymy; lista bierze się z kodu w edytorze przy każdym otwarciu, bez kompilacji.',
    N: 'Rozmiar danych: długość buforów i wartość parametrów rozmiaru (n, len, count…); parametry liczby współczynników (taps) dostają 32.',
    sets: 'Ile razy wywołać funkcję z innymi danymi: zestaw 1 to Twoje ustawienia (ten czas jest mierzony), 2 losowe z zakresu, 3 wartości skrajne (min, max, 0), dalej losowe; wyniki każdego są porównywane.',
    reps: 'Ile razy zmierzyć wywołanie na tych samych, przywracanych danych: pierwszy pomiar to zimny start, wynikiem jest najszybszy z kolejnych.',
    seed: 'Liczba, od której zależą losowe dane; ta sama daje te same dane w każdym buildzie.',
    opq: 'Wartości argumentów są czytane ze zmiennych volatile tuż przed wywołaniem, więc kompilator (także z -flto) nie policzy wyniku z góry; wyłącz, żeby zobaczyć, ile zyskuje, gdy je zna.',
    measure:
      'Zestaw 1: czas na Twoich danych; każdy zestaw: mierzone są wszystkie wywołania, a wynikiem jest mediana (min, średnia i max w zakładce Testy).',
    ref: 'Twoja funkcja w C z tą samą sygnaturą (np. prosta wersja), liczona na tych samych danych; jej wyniki są porównywane z mierzoną funkcją w każdym buildzie.',
    expect:
      'Wynik zestawu 1, który powinien wyjść w każdym buildzie: jedna liczba dla wszystkich elementów albo lista po przecinku.',
    watch: 'Zaznaczone wyjście jest porównywane między buildami, wariantami i z funkcją referencyjną.',
    tol: 'O ile wynik może różnić się od referencji: dokładnie, względnie do największej wartości wyjścia, bezwzględnie albo w ULP (krokach float).',
    len: 'Liczba elementów: liczba, N albo wyrażenie z parametrów, np. n + taps - 1.',
    lenRec: 'Liczba struktur w tablicy: liczba, N albo wyrażenie z parametrów.',
    fill: 'Dane zestawu 1; kolejne zestawy są losowe z tego samego zakresu, a trzeci ma wartości skrajne.',
    range: 'Dane mieszczą się między „od” a „do”; puste pole = domyślny zakres typu.',
    vary: 'Zestaw 1 dostaje wartość z pola obok, kolejne: losową z zakresu, minimum, maksimum.',
    value: 'Liczba, N (rozmiar danych) albo nazwa stałej z kodu.',
    role: 'Wejście: funkcja tylko czyta; wyjście: tylko zapisuje (bufor zerowany przed wywołaniem); we/wy: dostaje dane i je zmienia.',
    fields:
      'Pola dostają typowe wartości (float od -1 do 1, liczby 0–15, enum jedną ze stałych, liczniki i indeksy 0); wpisz wartość, żeby ją ustalić.',
  };
  const ROLES = [
    ['in', 'wejście'],
    ['out', 'wyjście'],
    ['inout', 'we/wy'],
  ];
  const GEN_FILLS = new Set(['noise', 'sine', 'ramp', 'ones', 'impulse']);
  const isF = (t) => t === 'f32' || t === 'f64';
  const openFields = new Set();
  let cfgT = null;

  // ------------------------------------------------------------ zmiany nazw funkcji (wszystkie warianty)
  // Każdy wariant jest śledzony osobno (H.trackFuncs), niezależnie od panelu i od tego, co wybrano z listy. Nazwa
  // zmieniona we wszystkich wariantach, które ją miały, przechodzi na testy.c, harness ręczny i ustawienia pomiaru.
  // Zmieniona tylko w części wariantów czeka: panel i kompilacja proponują dokończenie (H.crossCheck).
  const trk = new WeakMap(); // wariant → stan śledzenia
  const renOf = new WeakMap(); // S.variants → Map(stara nazwa → nowa), zmiany z tej sesji, do podpowiedzi
  let renPartial = [];
  const renamedMap = () => {
    if (!renOf.has(S.variants)) renOf.set(S.variants, new Map());
    return renOf.get(S.variants);
  };
  /** Edytor pokazuje plik, który właśnie się zmienił: nowa treść bez przebudowy widoku. */
  function editorFollow() {
    const ed = CL.App.editor;
    if (!ed) return;
    const vv = S.variants[S.av];
    const want =
      S.fileMode === 'tests'
        ? S.tests
        : S.fileMode === 'harness'
          ? S.manualMain
          : vv && (vv.files[S.af] || vv.files[0]) && (vv.files[S.af] || vv.files[0]).code;
    if (want != null && ed.value !== want) ed.value = want;
  }
  /** Nazwa from → to w całym projekcie poza kodem wariantów: testy.c, harness ręczny, ustawienia pomiaru. */
  function takeRename(from, to) {
    let nT = 0,
      nM = 0,
      measured = false,
      ref = false,
      clash = false;
    if (S.tests && !H.fnIndex([{ name: 'testy.c', code: S.tests }]).has(from)) {
      const r = H.renameIdent(S.tests, from, to);
      if (r.n && !r.clash) {
        S.tests = r.code;
        nT = r.n;
      } else if (r.n) clash = true;
    }
    if (S.manualMain) {
      const r = H.renameIdent(S.manualMain, from, to);
      if (r.n && !r.clash) {
        S.manualMain = r.code;
        nM = r.n;
      }
    }
    for (const c of S.bench.calls || []) {
      if (c.func === from) {
        c.func = to;
        measured = true;
      }
      if (String(c.ref || '').trim() === from) {
        c.ref = to;
        ref = true;
      }
    }
    const m = renamedMap();
    for (const [k, v] of m) if (v === from) m.set(k, to);
    m.set(from, to);
    m.delete(to);
    if (nT || nM) editorFollow();
    if (!nT && !nM && !measured && !ref && !clash) return null;
    save();
    return (
      (measured ? `Mierzona funkcja: ${from} → ${to}, ustawienia pomiaru zostały.` : `Funkcja ${from} → ${to}.`) +
      (nT ? ` W testy.c zmienione użycia: ${nT}.` : '') +
      (nM ? ` W harnessie: ${nM}.` : '') +
      (ref ? ' Funkcja referencyjna też.' : '') +
      (clash ? ` testy.c używa nazwy ${to} do czegoś innego: popraw go ręcznie.` : '')
    );
  }
  /**
   * Śledzenie nazw we wszystkich wariantach; apply: zmiany kompletne przechodzą na resztę projektu (bez apply tylko
   * stan, np. gdy ktoś właśnie pisze w testy.c). Zwraca stan z H.renameState.
   */
  function syncRenames(apply) {
    const vs = S.variants || [];
    const trs = vs.map((v) => {
      const t = H.trackFuncs(trk.get(v) || null, v.files);
      trk.set(v, t);
      return t;
    });
    const st = H.renameState(vs, trs);
    renPartial = st.partial;
    if (apply !== false) {
      const msgs = [];
      for (const r of st.done) {
        const m = takeRename(r.from, r.to);
        H.acceptRename(trs, r.from);
        if (m) msgs.push(m);
      }
      if (msgs.length) U.toast(msgs.join(' '), 'ok');
    }
    return st;
  }
  /** Problemy między plikami (testy.c, warianty, mierzona funkcja), które zatrzymałyby kompilację części buildów. */
  function crossIssues() {
    try {
      return H.crossCheck(S.bench, S.variants, S.tests, {
        manualMain: S.manualMain,
        renamed: renamedMap(),
        partial: renPartial,
      });
    } catch (e) {
      console.error(e);
      return [];
    }
  }
  /** Poprawka z H.crossCheck: nazwa w wariantach (definicja i użycia), w testy.c albo mierzona funkcja. */
  function applyXFix(fx) {
    if (!fx) return;
    if (fx.key === 'rename') {
      let n = 0;
      for (const v of S.variants)
        if (fx.vids.includes(v.id))
          for (const f of v.files) {
            const r = H.renameIdent(f.code, fx.from, fx.to);
            if (r.n) {
              f.code = r.code;
              n += r.n;
            }
          }
      editorFollow();
      syncRenames(true);
      // śledzenie nie rozpoznało zmiany (kilka zmian naraz): starej nazwy nie ma już nigdzie, więc dokończ wprost
      if (!S.variants.some((v) => H.fnIndex(v.files).has(fx.from))) {
        const m = takeRename(fx.from, fx.to);
        H.acceptRename(
          S.variants.map((v) => trk.get(v)),
          fx.from,
        );
        if (m) U.toast(m, 'ok');
      }
      if (n)
        U.toast(
          `${fx.from} → ${fx.to} w ${fx.vids.length > 1 ? 'wariantach' : 'wariancie'} ${fx.vids.join(', ')}: zmienione miejsca: ${n}.`,
          'ok',
        );
    } else if (fx.key === 'tests') {
      const r = H.renameIdent(S.tests, fx.from, fx.to);
      S.tests = r.code;
      editorFollow();
      U.toast(`testy.c: ${fx.from} → ${fx.to}, zmienione użycia: ${r.n}.`, 'ok');
    } else if (fx.key === 'func') {
      const c = (S.bench.calls || [])[0];
      if (c && c.func === fx.from) c.func = fx.to;
    }
    save();
  }
  /** Ta sama funkcja pod inną nazwą (zmiana widziana w tej sesji albo jedyny odpowiednik w pozostałych wariantach). */
  function sameFunc(from, to) {
    if (!from || from === to) return false;
    if (renPartial.some((p) => p.from === from && p.to === to) || renamedMap().get(from) === to) return true;
    const c = H.counterpart(S.variants, from) || H.counterpart(S.variants, to);
    return !!c && (c.to === to || c.to === from);
  }
  CL.App.syncRenames = syncRenames;
  CL.App.crossIssues = crossIssues;
  CL.App.applyXFix = applyXFix;

  /** Mierzona funkcja pod nową nazwą: ustawienia zostają, wywołania w testy.c dostają nową nazwę. */
  function applyRename(r) {
    S.bench.calls[0] = r.call;
    if (r.n) {
      S.tests = r.tests;
      editorFollow();
    }
    save();
    U.toast(
      `Mierzona funkcja: ${r.from} → ${r.to}, ustawienia pomiaru zostały.${r.n ? ` W testy.c zmienione wywołania: ${r.n}.` : ''}`,
      'ok',
    );
  }
  function cfgState(vv) {
    const B = S.bench;
    // zmiany nazw w kodzie wariantów; testy.c otwarty w edytorze zostaje nietknięty, dopóki ktoś w nim pisze
    syncRenames(S.fileMode !== 'tests');
    // nazwa zmieniona, zanim było co śledzić (projekt otwarty po zmianie): starej nie ma w żadnym wariancie, jest
    // jedna nowa o tej samej sygnaturze
    if (B.calls && B.calls[0] && S.fileMode !== 'tests') {
      const r = H.renameCall(B, S.variants, S.tests, null);
      if (r) applyRename(r);
    }
    // typy parametrów z aktualnego kodu (typedef, enum, struktury); wybory użytkownika zostają
    if (B.calls && B.calls[0]) B.calls[0] = H.syncCall(B.calls[0], vv.files);
    const call = (B.calls || [])[0] || null;
    let issues = [];
    try {
      issues = H.checkSpec(B, vv.files, S.tests);
    } catch (e) {
      console.error(e);
    }
    // mierzonej funkcji nie ma tylko w tym wariancie (jest w innym): to nie „wybierz z listy”, tylko niedokończona
    // zmiana nazwy albo wariant bez tej funkcji, o czym mówi H.crossCheck poniżej
    if (call && S.variants.some((v) => v !== vv && H.fnIndex(v.files).has(call.func)))
      issues = issues.filter((x) => !(x.field === 'func' && x.ai == null && x.level === 'err' && x.ci === 0));
    // testy.c, harness i mierzona funkcja względem wszystkich wariantów (np. nazwa zmieniona tylko w części)
    issues.push(...crossIssues());
    // błędy z innych wariantów, które zatrzymają kompilację (panel pokazuje jeden wariant, kompilacja sprawdza każdy)
    if (call && !S.manualMain && S.variants.length > 1)
      try {
        const here = new Set(issues.map((x) => x.msg));
        for (const b of H.blockers(B, S.variants, S.tests))
          if (!b.variants.includes(vv.id) && !here.has(b.msg))
            issues.push(
              Object.assign({}, b, {
                msg: `${b.msg} (${b.variants.length > 1 ? 'warianty' : 'wariant'} ${b.variants.join(', ')})`,
              }),
            );
      } catch (e) {
        console.error(e);
      }
    let consts = {};
    try {
      consts = H.constsOf(H.typeEnv(vv.files));
    } catch (e) {
      consts = {};
    }
    return { call, issues, consts, funcs: H.funcList(vv.files) };
  }
  const issuesOf = (st, ai, fields) =>
    st.issues.filter(
      (x) => (x.ci === 0 || x.ci == null) && x.ai === ai && (!fields || [].concat(fields).includes(x.field)),
    );
  function fcls(st, ai, fields) {
    const l = issuesOf(st, ai, fields);
    return l.some((x) => x.level === 'err') ? ' bad' : l.length ? ' warnf' : '';
  }
  function msgsHtml(list, ai) {
    return list
      .map(
        (x) =>
          `<div class="cfg-msg ${x.level}"${x.level === 'err' ? ' role="alert"' : ''}><b aria-hidden="true">${x.level === 'err' ? '✗' : '!'}</b> ${esc(x.msg)}${x.hint ? ` <span class="hint">${esc(x.hint)}</span>` : ''}${x.fix ? ` <button class="lnk" data-fix="${ai == null ? 'call' : ai}" data-fk="${esc(x.fix.key)}" data-fv="${esc(JSON.stringify(x.fix.value === undefined ? null : x.fix.value))}">${esc(x.fix.label)}</button>` : ''}${x.xfix ? ` <button class="lnk" data-xfix="${esc(JSON.stringify(x.xfix))}">${esc(x.xfix.label)}</button>` : ''}</div>`,
      )
      .join('');
  }
  function fnOpts(funcs, call) {
    const o = funcs.map(
      (f) =>
        `<option value="${esc(f.name)}"${call && call.func === f.name ? ' selected' : ''}>${esc(f.name)}${f.file ? ` · ${esc(f.file)}` : ''}</option>`,
    );
    if (call && !funcs.some((f) => f.name === call.func)) {
      const elsewhere = S.variants.some((v) => H.fnIndex(v.files).has(call.func));
      o.unshift(
        `<option value="${esc(call.func)}" selected>${esc(call.func)} (${elsewhere ? 'nie ma w tym wariancie' : 'nie ma w kodzie'})</option>`,
      );
    }
    if (!funcs.length && !call) o.push('<option value="" selected disabled>brak funkcji w kodzie</option>');
    else if (!call) o.unshift('<option value="" selected disabled>wybierz funkcję</option>');
    return o.join('');
  }
  const fnSig = (funcs) => funcs.map((f) => f.name + '@' + f.file).join('|');
  function typeText(a) {
    const t = a._ctype || H.CTYPE[a.type] || '?';
    if (a.kind !== 'buf') return t;
    return a._inner ? `${t} (*)${a._inner}` : `${a._const ? 'const ' : ''}${t} *`;
  }
  const inp = (ai, k, v, cls, extra) =>
    `<input data-a="${ai}" data-k="${k}" value="${esc(v == null ? '' : String(v))}" class="${cls || ''}"${extra || ''}>`;
  function rangeCtl(a, ai, st) {
    const d = H.defRange(a);
    return `<span class="cfg-rng" data-tip="${esc(TIP.range)}">od ${inp(ai, 'min', a.min, 'xs' + fcls(st, ai, 'min'), ` placeholder="${d[0]}" aria-label="Minimum ${esc(a.name)}"`)} do ${inp(ai, 'max', a.max, 'xs' + fcls(st, ai, 'max'), ` placeholder="${d[1]}" aria-label="Maksimum ${esc(a.name)}"`)}</span>`;
  }
  function fieldsCtl(a, ai, st) {
    const vals = a.fieldVals || {};
    const n = (a._fields || []).length;
    const set = Object.keys(vals).filter((k) => String(vals[k]).trim()).length;
    const key = `${(S.bench.calls[0] || {}).func}/${a.name}`;
    return `<details class="cfg-fields" data-fkey="${esc(key)}"${openFields.has(key) || issuesOf(st, ai).some((x) => /^f:/.test(x.field)) ? ' open' : ''}><summary data-tip="${esc(TIP.fields)}">pola struktury: ${n}${set ? `, ustalone ${set}` : ', wszystkie automatycznie'}</summary>
      <table class="ptab"><tbody>${(a._fields || [])
        .map((e) => {
          const ph = e.zero
            ? '0'
            : e.consts
              ? e.consts.length
                ? 'losowa stała'
                : '0'
              : isF(e.type)
                ? '-1…1'
                : e.bool
                  ? '0/1'
                  : '0…15';
          const dl = e.consts && e.consts.length ? ` list="fl${ai}_${esc(e.path)}"` : '';
          return `<tr><td><code>${esc(e.path)}${e.dims ? '[…]' : ''}</code></td><td class="muted">${esc(e.ctype || H.CTYPE[e.type] || '')}</td><td>${inp(ai, 'f:' + e.path, vals[e.path], 'sm' + fcls(st, ai, 'f:' + e.path), ` placeholder="${esc(ph)}" aria-label="Pole ${esc(e.path)}"${dl}`)}${dl ? `<datalist id="fl${ai}_${esc(e.path)}">${e.consts.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>` : ''}</td></tr>`;
        })
        .join('')}</tbody></table></details>`;
  }
  function fillCtl(a, ai, st) {
    const bytes = a._rec || a.kind === 'obj';
    const fills = (bytes ? H.BYTE_FILLS : H.FILLS).slice();
    if (bytes && a._fields) fills.unshift(['fields', 'pola: typowe wartości']);
    if (!bytes && a._consts && a._consts.length) fills.unshift(['enum', 'stałe enuma (losowo)']);
    if (!fills.some(([v]) => v === a.fill)) fills.push([a.fill, a.fill]);
    let h = `<label class="fld inl xs" data-tip="${esc(TIP.fill)}">dane <select data-a="${ai}" data-k="fill" aria-label="Dane ${esc(a.name)}">${fills.map(([v, l]) => `<option value="${esc(v)}"${a.fill === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    if (!bytes && GEN_FILLS.has(a.fill)) h += rangeCtl(a, ai, st);
    if (a.fill === 'const')
      h += `<label class="fld inl xs">${bytes ? 'bajt' : 'wartość'} ${inp(ai, 'value', a.value, 'sm' + fcls(st, ai, 'const'), ` aria-label="Stała ${esc(a.name)}"`)}</label>`;
    if (a.fill === 'csv')
      h += `<textarea data-a="${ai}" data-k="csv" class="cfg-csv${fcls(st, ai, 'csv')}" rows="2" placeholder="${bytes ? '0, 0, 128, 63, …' : '0.1, 0.2, -0.5, …'}" aria-label="Dane CSV ${esc(a.name)}">${esc(a.csv || '')}</textarea>`;
    if (a.fill === 'fields') h += fieldsCtl(a, ai, st);
    return h;
  }
  /** Wiersz wejścia: nazwa, typ, długość, dane i zakres (bufor) albo wartość (skalar). */
  function inRow(call, a, ai, st) {
    const head = `<div class="cfg-name"><code>${esc(a.name || 'p' + ai)}</code> <span class="cfg-type">${esc(a.supported ? typeText(a) : a._ctype || '?')}</span></div>`;
    let ctl = '';
    if (!a.supported) ctl = '';
    else if (a.kind === 'val') {
      if (a._consts && a._consts.length) {
        const v = String(a.value);
        ctl = `<select data-a="${ai}" data-k="value" class="${fcls(st, ai, 'value')}" aria-label="Wartość ${esc(a.name)}" data-tip="Stała przekazywana do funkcji; „każda po kolei” = zestaw 1 dostaje pierwszą, zestaw 2 drugą…">${a._consts.map((c) => `<option${c === v ? ' selected' : ''}>${esc(c)}</option>`).join('')}<option value="*"${v === '*' ? ' selected' : ''}>każda stała po kolei</option>${v !== '*' && !a._consts.includes(v) ? `<option value="${esc(v)}" selected>${esc(v)}</option>` : ''}</select>`;
      } else {
        const fixed = H.fixedScalar(a, H.lenRefs(call));
        ctl = `<label class="fld inl xs" data-tip="${esc(TIP.value)}">wartość ${inp(ai, 'value', a.value, 'sm' + fcls(st, ai, 'value'), ` aria-label="Wartość ${esc(a.name)}"`)}</label>`;
        if (String(a.value).trim() === 'N') ctl += `<span class="muted">= ${S.bench.N} (rozmiar danych)</span>`;
        if (!fixed || a.vary)
          ctl += `<label class="ck" data-tip="${esc(TIP.vary)}"><input type="checkbox" data-a="${ai}" data-k="vary"${a.vary ? ' checked' : ''}> zmieniaj w zestawach</label>`;
        if (a.vary && !fixed) ctl += rangeCtl(a, ai, st);
      }
    } else {
      if (a.kind === 'buf')
        ctl += `<label class="fld inl xs" data-tip="${esc(a._rec ? TIP.lenRec : TIP.len)}">${a._rec ? 'sztuk' : 'długość'} ${inp(ai, 'len', a.len, 'sm' + fcls(st, ai, 'len'), ` aria-label="Długość ${esc(a.name)}"`)}</label>`;
      ctl += fillCtl(a, ai, st);
    }
    return `<div class="cfg-row${a.supported ? '' : ' unsup'}">${head}${ctl ? `<div class="cfg-ctl">${ctl}</div>` : ''}${msgsHtml(
      issuesOf(st, ai).filter((x) => x.field !== 'tol' && x.field !== 'expect'),
      ai,
    )}</div>`;
  }
  function tolCtl(ai, o, st) {
    const arg = ai === 'ret' ? null : S.bench.calls[0].args[ai];
    if (o.bytes && arg && arg._enum && !arg._rec)
      return '<span class="muted cfg-tol" data-tip="Wartości enuma porównujemy dokładnie, element po elemencie. Każdy kompilator wysyła je w swoim rozmiarze: GCC dla arm-none-eabi daje enumowi 1, 2 albo 4 bajty (najmniejszy rozmiar, który mieści wszystkie stałe), clang zawsze 4.">dokładnie</span>';
    if (o.bytes)
      return '<span class="muted cfg-tol" data-tip="Struktury i typy, których rozmiar zna tylko kompilator, porównujemy bajt po bajcie, bez wypełnienia między polami i bez wskaźników.">bajt po bajcie</span>';
    const kinds = H.TOL_KINDS.filter(([k]) => k !== 'ulp' || isF(o.type));
    const t = o.tol;
    const raw =
      ai === 'ret' ? (S.bench.calls[0].retTol || {}).value : ((S.bench.calls[0].args[ai] || {}).tol || {}).value;
    return `<span class="cfg-tol${fcls(st, ai === 'ret' ? -1 : ai, 'tol')}" data-tip="${esc(TIP.tol)}">tolerancja <select data-a="${ai}" data-k="tolK" aria-label="Tolerancja ${esc(o.label)}">${kinds.map(([k, l]) => `<option value="${k}"${k === t.kind ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>${t.kind !== 'exact' ? inp(ai, 'tolV', raw != null && raw !== '' ? raw : t.value, 'xs', ` aria-label="Próg tolerancji ${esc(o.label)}"`) + (t.kind === 'ulp' ? ' ULP' : '') : ''}</span>`;
  }
  /** Wyjścia: wynik i bufory, które funkcja może zmienić (obserwuj + tolerancja). */
  function outRows(call, st) {
    const rows = [];
    const obs = H.observed(call);
    const rk = call._retKind || (call.ret ? 'num' : 'void');
    if ((rk === 'num' && call.ret) || rk === 'rec') {
      const o = obs.find((x) => x.arg < 0);
      const on = !!o;
      const ty = rk === 'rec' ? call._retCt || call.retC : call.retC || H.CTYPE[call.ret];
      rows.push(
        `<div class="cfg-row"><div class="cfg-name"><label class="ck" data-tip="${esc(TIP.watch)}"><input type="checkbox" data-a="ret" data-k="watch"${on ? ' checked' : ''}> <code>wynik</code></label> <span class="cfg-type">${esc(ty || '')}</span></div>${on ? `<div class="cfg-ctl">${tolCtl('ret', o, st)}</div>` : ''}${msgsHtml(issuesOf(st, -1, ['tol']), 'ret')}</div>`,
      );
    } else if (rk === 'ptr' || rk === 'fnptr')
      rows.push(
        `<p class="note">Funkcja zwraca wskaźnik <code>${esc(call.retC || '')}</code>: adres zależy od buildu, więc nie jest porównywany.</p>`,
      );
    call.args.forEach((a, ai) => {
      if (a.kind !== 'buf' || !a.supported || a._const) return;
      const o = obs.find((x) => x.arg === ai);
      const on = !!o;
      let ctl = '';
      if (a.dir === 'out')
        ctl += `<label class="fld inl xs" data-tip="${esc(a._rec ? TIP.lenRec : TIP.len)}">${a._rec ? 'sztuk' : 'długość'} ${inp(ai, 'len', a.len, 'sm' + fcls(st, ai, 'len'), ` aria-label="Długość ${esc(a.name)}"`)}</label>`;
      if (on) ctl += tolCtl(ai, o, st);
      rows.push(
        `<div class="cfg-row"><div class="cfg-name"><label class="ck" data-tip="${esc(TIP.watch)}"><input type="checkbox" data-a="${ai}" data-k="watch"${on ? ' checked' : ''}> <code>${esc(a.name)}</code></label> <span class="cfg-type">${esc(typeText(a))}${a.dir === 'inout' ? ' · we/wy' : ''}</span></div>${ctl ? `<div class="cfg-ctl">${ctl}</div>` : ''}${msgsHtml(a.dir === 'out' ? issuesOf(st, ai).filter((x) => x.field !== 'expect') : issuesOf(st, ai, ['tol']), ai)}</div>`,
      );
    });
    return rows.join('');
  }
  function advHtml(call, st) {
    const B = S.bench;
    const bufs = call ? call.args.map((a, ai) => ({ a, ai })).filter(({ a }) => a.kind === 'buf' && a.supported) : [];
    const obs = call ? H.observed(call).filter((o) => !o.bytes) : [];
    const advBad = st.issues.some((x) => x.level === 'err' && (x.field === 'ref' || x.field === 'expect'));
    const refList = issuesOf(st, null, 'ref');
    return `<details class="cfg-adv"${S.cfgAdv || advBad ? ' open' : ''}><summary>Zaawansowane</summary>
      <div class="row">
        <label class="fld xs" data-tip="${esc(TIP.reps)}">Powtórzenia <input id="repIn" type="number" min="1" max="20" class="xs" value="${B.reps || 1}"></label>
        <label class="fld xs" data-tip="${esc(TIP.seed)}">Ziarno danych <input id="seedIn" type="number" min="1" class="sm" value="${B.seed || 1}"></label>
        <label class="fld" data-tip="${esc(TIP.measure)}">Mierz czas <select id="measIn"><option value=""${B.measure !== 'all' ? ' selected' : ''}>zestawu 1</option><option value="all"${B.measure === 'all' ? ' selected' : ''}>każdego zestawu</option></select></label>
      </div>
      <label class="ck opq" data-tip="${esc(TIP.opq)}"><input type="checkbox" id="opqIn"${B.opaque !== false ? ' checked' : ''}> Ukryj wartości argumentów przed kompilatorem</label>
      ${
        bufs.length
          ? `<h4 class="cfg-sub" data-tip="${esc(TIP.role)}">Rola buforów</h4><div class="cfg-roles">${bufs
              .map(
                ({ a, ai }) =>
                  `<label class="fld inl xs"><code>${esc(a.name)}</code> <select data-a="${ai}" data-k="dir"${a._const ? ' disabled title="const: funkcja nie może go zmienić"' : ''}>${ROLES.map(([v, l]) => `<option value="${v}"${a.dir === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`,
              )
              .join('')}</div>`
          : ''
      }
      ${
        call
          ? `<h4 class="cfg-sub" data-tip="${esc(TIP.ref)}">Funkcja referencyjna w C</h4>
      <div class="row tight"><input id="refIn" class="grow${fcls(st, null, 'ref')}" value="${esc(call.ref || '')}" placeholder="np. ${esc(call.func)}_ref" aria-label="Funkcja referencyjna"><button class="btn sm" id="refTpl" data-tip="Dopisuje do testy.c pustą funkcję z tą samą sygnaturą, którą uzupełniasz prostą wersją obliczeń.">szablon w testy.c</button></div>
      ${msgsHtml(refList, null)}`
          : ''
      }
      ${
        obs.length
          ? `<h4 class="cfg-sub" data-tip="${esc(TIP.expect)}">Oczekiwane wartości (zestaw 1)</h4>${obs
              .map((o) => {
                const ai = o.arg < 0 ? 'ret' : o.arg;
                const ix = o.arg < 0 ? -1 : o.arg;
                return `<label class="fld inl xs cfg-exp"><code>${esc(o.label)}</code> ${inp(ai, 'expect', o.expect, 'grow' + fcls(st, ix, 'expect'), ` placeholder="puste = bez sprawdzania" aria-label="Oczekiwana wartość ${esc(o.label)}"`)}</label>${msgsHtml(issuesOf(st, ix, 'expect'), ai)}`;
              })
              .join('')}`
          : ''
      }
      <p class="note">Własne testy (<code>TEST</code>, <code>EXPECT_*</code>) piszesz w <button class="lnk" data-mode2="tests">testy.c</button>. Cały program pomiarowy możesz też napisać sam: <button class="lnk" data-mode2="harness">harness</button> (wtedy ten panel nie jest używany).</p>
    </details>`;
  }
  /** Zawartość panelu „Co mierzymy”. */
  function cfgHtml(vv) {
    const st = cfgState(vv);
    const { call } = st;
    const B = S.bench;
    const errs = st.issues.filter((x) => x.level === 'err').length;
    const warns = st.issues.length - errs;
    const state = S.manualMain
      ? '<span class="cfg-st warn">harness ręczny</span>'
      : !call
        ? '<span class="cfg-st warn">wybierz funkcję</span>'
        : errs
          ? `<span class="cfg-st err">${U.pl(errs, 'błąd', 'błędy', 'błędów')} do poprawienia</span>`
          : `<span class="cfg-st ok" data-tip="Wygenerowany program pomiarowy skompiluje się z tymi ustawieniami.">✓ gotowe${warns ? ` · ${U.pl(warns, 'uwaga', 'uwagi', 'uwag')}` : ''}</span>`;
    const inputs = call
      ? call.args.map((a, ai) => ({ a, ai })).filter(({ a }) => a.kind !== 'buf' || a.dir !== 'out')
      : [];
    const sets = B.sets || 1;
    return `<div class="cfg-head"><h3>Co mierzymy</h3>${state}</div>
      ${S.manualMain ? '<div class="callout warn">Harness jest edytowany ręcznie, więc ustawienia poniżej nie są używane. <button class="lnk" id="genBack">Wróć do generatora</button></div>' : ''}
      <label class="fld${fcls(st, null, 'func')}" data-tip="${esc(TIP.fn)}">Funkcja <select id="fnSel" data-sig="${esc(fnSig(st.funcs))}">${fnOpts(st.funcs, call)}</select></label>
      ${call && call._proto ? `<div class="cfg-sig"><code>${esc(call._proto.replace(/\s+/g, ' '))}</code></div>` : ''}
      ${msgsHtml(issuesOf(st, null, 'func'), null)}
      ${
        call
          ? `<div class="row">
        <label class="fld xs${fcls(st, null, 'N')}" data-tip="${esc(TIP.N)}">Rozmiar danych N <input id="nIn" type="number" min="1" max="65536" class="sm" value="${B.N}"></label>
        <label class="fld xs" data-tip="${esc(TIP.sets)}">Zestawy danych <input id="setsIn" type="number" min="1" max="${H.MAX_SETS}" class="xs" value="${sets}"></label>
        <span class="muted cfg-sets">${sets === 1 ? 'Tylko Twoje dane.' : `Zestaw 1 to Twoje dane, 2 losowe${sets > 2 ? ', 3 skrajne' : ''}${sets > 3 ? ', kolejne znów losowe' : ''}.`}</span>
      </div>
      ${msgsHtml(issuesOf(st, null, 'N'), null)}
      <h4 class="cfg-sec">Wejścia <small>dane, które dostaje funkcja</small></h4>
      <div class="cfg-list">${inputs.length ? inputs.map(({ a, ai }) => inRow(call, a, ai, st)).join('') : '<p class="note">Funkcja nie ma argumentów.</p>'}</div>
      <h4 class="cfg-sec">Wyjścia <small>porównywane między buildami</small></h4>
      <div class="cfg-list">${outRows(call, st) || '<p class="note">Funkcja nic nie zwraca i nie dostaje bufora, który mogłaby zmienić.</p>'}${msgsHtml(issuesOf(st, null, 'watch'), null)}</div>`
          : `<p class="note">${st.funcs.length ? 'Wybierz funkcję z listy.' : 'W kodzie nie ma funkcji do pomiaru (innej niż main i nie static). Wklej funkcję albo napisz własny harness.'}</p>`
      }
      ${advHtml(call, st)}`;
  }
  /** Odświeża tylko panel (bez edytora); fokus wraca do tego samego pola. */
  function refreshCfg(vv, delay) {
    clearTimeout(cfgT);
    cfgT = setTimeout(() => {
      const p = U.$('#cfgPanel');
      if (!p) return;
      // w międzyczasie mógł się zmienić wariant (klik w kartę): panel zawsze dla tego, który widać
      vv = S.variants[S.av] || vv;
      const ae = document.activeElement;
      let key = null;
      if (ae && p.contains(ae))
        key = ae.id
          ? '#' + ae.id
          : ae.dataset && ae.dataset.a != null
            ? `[data-a="${ae.dataset.a}"][data-k="${ae.dataset.k}"]`
            : null;
      p.innerHTML = cfgHtml(vv);
      bindCfg(p, vv);
      const n = key && U.$(key, p);
      if (n) n.focus();
    }, delay || 0);
  }
  const DEF_TOLV = { rel: (t) => (t === 'f64' ? 1e-12 : 1e-5), abs: (t) => (isF(t) ? 1e-6 : 1), ulp: () => 16 };
  /** Zmiana jednego ustawienia wywołania (ai: numer parametru albo 'ret'). */
  function setField(call, ai, k, val) {
    const isRet = ai === 'ret';
    const a = isRet ? null : call.args[+ai];
    if (!isRet && !a) return;
    const type = isRet ? call.ret : a.type;
    const str = typeof val === 'string' ? val.trim() : val;
    if (k === 'watch') {
      if (isRet) {
        if (val) delete call.watchRet;
        else call.watchRet = false;
      } else a.watch = !!val;
    } else if (k === 'tolK' || k === 'tolV') {
      const cur = (isRet ? call.retTol : a.tol) || H.tolOf(null, type, false);
      let t;
      if (k === 'tolK')
        t =
          str === 'exact'
            ? { kind: 'exact' }
            : { kind: str, value: str === cur.kind ? cur.value : DEF_TOLV[str](type) };
      else {
        const v = String(str).replace(',', '.');
        t = { kind: cur.kind, value: v !== '' && Number.isFinite(Number(v)) ? Number(v) : str };
      }
      if (isRet) call.retTol = t;
      else a.tol = t;
    } else if (k === 'expect') {
      if (isRet) call.retExpect = str;
      else a.expect = str;
    } else if (k.startsWith('f:')) {
      a.fieldVals = Object.assign({}, a.fieldVals);
      if (str === '') delete a.fieldVals[k.slice(2)];
      else a.fieldVals[k.slice(2)] = str;
    } else if (k === 'vary') a.vary = !!val;
    else if (k === 'swap') {
      const m = a.min;
      a.min = a.max;
      a.max = m;
    } else if (k === 'dir') {
      a.dir = str;
      if (str === 'out') a.fill = 'zeros';
      else if (a.fill === 'zeros' && !a._rec) a.fill = isF(a.type) ? 'sine' : 'noise';
      delete a.watch;
    } else a[k] = str;
  }
  function bindCfg(p, vv) {
    if (!p) return;
    const call = (S.bench.calls || [])[0] || null;
    const done = () => {
      save();
      refreshCfg(vv);
    };
    const fs = U.$('#fnSel', p);
    // lista funkcji z kodu w edytorze w chwili otwarcia (bez kompilacji)
    const refreshList = () => {
      const funcs = H.funcList(vv.files);
      const sig = fnSig(funcs);
      if (fs.dataset.sig === sig) return;
      fs.dataset.sig = sig;
      fs.innerHTML = fnOpts(funcs, call);
    };
    fs.addEventListener('mousedown', refreshList);
    fs.addEventListener('focus', refreshList);
    fs.addEventListener('keydown', refreshList);
    fs.onchange = () => {
      const f = H.funcList(vv.files).find((x) => x.name === fs.value);
      if (!f) return;
      syncRenames(S.fileMode !== 'tests');
      const cur = (S.bench.calls || [])[0];
      const g = H.guessSpec(f.fn, vv.files);
      // ta sama funkcja pod nową nazwą (zmienioną tu albo w innym wariancie): ustawienia zostają; testy.c dostaje
      // nową nazwę, kiedy starej nie ma już w żadnym wariancie (do tego czasu panel proponuje dokończenie zmiany)
      if (cur && cur.func !== f.name && sameFunc(cur.func, f.name) && H.sigOf(g) === H.sigOf(cur)) {
        const from = cur.func;
        const c = JSON.parse(JSON.stringify(cur));
        c.func = f.name;
        S.bench.calls[0] = c;
        const left = S.variants.filter((v) => H.fnIndex(v.files).has(from)).map((v) => v.id);
        const m = left.length ? null : takeRename(from, f.name);
        U.toast(
          m ||
            `Mierzona funkcja: ${from} → ${f.name}, ustawienia pomiaru zostały.${left.length ? ` W ${left.length > 1 ? 'wariantach' : 'wariancie'} ${left.join(', ')} jest jeszcze ${from}.` : ''}`,
          'ok',
        );
      } else {
        const r = H.renameCall(S.bench, S.variants, S.tests, f.name);
        if (r) applyRename(r);
        else S.bench.calls = [g];
      }
      done();
    };
    U.$$('[data-a][data-k]', p).forEach(
      (el) =>
        (el.onchange = () => {
          if (!call) return;
          setField(call, el.dataset.a, el.dataset.k, el.type === 'checkbox' ? el.checked : el.value);
          done();
        }),
    );
    U.$$('[data-xfix]', p).forEach(
      (b) =>
        (b.onclick = () => {
          let fx = null;
          try {
            fx = JSON.parse(b.dataset.xfix);
          } catch (e) {
            return;
          }
          applyXFix(fx);
          // kod wariantów mógł się zmienić: cały widok (edytor, lista plików, panel)
          A.render();
        }),
    );
    U.$$('[data-fix]', p).forEach(
      (b) =>
        (b.onclick = () => {
          if (!call || b.dataset.fix === 'call') return;
          let v = null;
          try {
            v = JSON.parse(b.dataset.fv);
          } catch (e) {
            v = b.dataset.fv;
          }
          setField(call, b.dataset.fix, b.dataset.fk, v);
          done();
        }),
    );
    const num = (id, f) => {
      const n = U.$(id, p);
      if (n)
        n.onchange = () => {
          f(n.value);
          done();
        };
    };
    num('#nIn', (v) => (S.bench.N = Math.max(1, Math.min(65536, Math.round(+v) || 256))));
    num('#setsIn', (v) => (S.bench.sets = Math.max(1, Math.min(H.MAX_SETS, Math.round(+v) || 1))));
    num('#repIn', (v) => (S.bench.reps = Math.max(1, Math.min(20, Math.round(+v) || 1))));
    num('#seedIn', (v) => (S.bench.seed = Math.max(1, Math.min(2147483647, Math.round(+v) || 1))));
    num('#measIn', (v) => {
      if (v === 'all') S.bench.measure = 'all';
      else delete S.bench.measure;
    });
    const oq = U.$('#opqIn', p);
    if (oq)
      oq.onchange = () => {
        S.bench.opaque = oq.checked;
        done();
      };
    const ri = U.$('#refIn', p);
    if (ri)
      ri.onchange = () => {
        const v = ri.value.trim();
        if (v) call.ref = v;
        else delete call.ref;
        done();
      };
    const rt = U.$('#refTpl', p);
    if (rt)
      rt.onclick = () => {
        const name = (call.ref && call.ref.trim()) || call.func + '_ref';
        if (!/^[A-Za-z_]\w*$/.test(name) || !call._proto)
          return U.toast('Najpierw wpisz poprawną nazwę funkcji', 'err');
        const proto = H.refProto(call._proto, call.func, name).replace(/;\s*$/, '');
        const rk = call._retKind || (call.ret ? 'num' : 'void');
        const ret =
          rk === 'num' || rk === 'ptr'
            ? '    return 0;\n'
            : rk === 'rec'
              ? `    static ${call._retCt || call.retC} r;\n    return r;\n`
              : '';
        if (!new RegExp(`\\b${name}\\s*\\(`).test(S.tests))
          S.tests = `${S.tests.replace(/\s*$/, '\n\n')}/* Funkcja referencyjna: prosta wersja ${call.func}, liczona na tych samych danych */\n${proto}\n{\n    /* TODO: obliczenia */\n${ret}}\n`;
        call.ref = name;
        S.fileMode = 'tests';
        save();
        A.render();
      };
    U.$$('[data-mode2]', p).forEach(
      (b) =>
        (b.onclick = () => {
          S.fileMode = b.dataset.mode2;
          A.render();
        }),
    );
    const gb = U.$('#genBack', p);
    if (gb)
      gb.onclick = async () => {
        if (
          !(await U.dialog('Wrócić do generatora?', {
            text: 'Ręczne zmiany w harnessie zostaną utracone.',
            ok: 'Wróć',
          }))
        )
          return;
        S.manualMain = null;
        save();
        A.render();
      };
    const adv = U.$('.cfg-adv', p);
    if (adv) adv.ontoggle = () => (S.cfgAdv = adv.open);
    U.$$('.cfg-fields', p).forEach(
      (d) =>
        (d.ontoggle = () => {
          if (d.open) openFields.add(d.dataset.fkey);
          else openFields.delete(d.dataset.fkey);
        }),
    );
  }
  function renderEdFoot(vv) {
    const el = U.$('#edfoot');
    if (!el) return;
    const r = S.results;
    if (S.fileMode === 'harness') {
      el.innerHTML = `<label class="ck"><input type="checkbox" id="manMain"${S.manualMain ? ' checked' : ''}> edytuję harness ręcznie</label><span class="muted">Generowany z „Co mierzymy”. Ręczna edycja wyłącza generator.</span>`;
      U.$('#manMain').onchange = (e) => {
        S.manualMain = e.target.checked ? H.variantFiles(vv, S.bench, S.tests, null).files['cl_main.c'] : null;
        save();
        A.render();
      };
      return;
    }
    if (S.fileMode === 'tests') {
      el.innerHTML =
        '<span class="muted"><code>TEST(nazwa) { … }</code> + <code>EXPECT_EQ / EXPECT_NEAR / EXPECT_TRUE / EXPECT_ARRAY_NEAR</code>, a do tego <code>SIM_EXTERNAL_WRITE("zmienna", wartość)</code> do symulowania zapisu przez ISR/DMA/debugger.</span>';
      return;
    }
    if (!r) {
      el.innerHTML = '<span class="muted">Ctrl+Enter: kompiluj i porównaj</span>';
      return;
    }
    const cfgs = r.configs;
    const sk = S.sel && S.sel.split('|')[1];
    const on = S.lineCfg !== 'off';
    // legenda kolumny cykli w marginesie edytora: co znaczy liczba i kolor, skąd dane
    const legend = on
      ? `<span class="edleg"><span><i class="lgb"></i>liczba = cykle linii w pomiarze, pasek = udział względem najdroższej linii</span><span><i class="lgb hot"></i>≥ 25% czasu linii to przestoje potoku (szczegóły po najechaniu na numer)</span></span>`
      : '';
    el.innerHTML = `<label class="fld inl" data-tip="Cykle każdej linii w zakresie pomiaru wybranego benchmarku (wywołanie funkcji albo okno pomiaru), bez startu programu, testów i wypisywania wyjść. Model czasowy rdzenia wybranego buildu, dane z jego DWARF (linie C).">Cykle na linii (pomiar) z buildu <select id="lnCfg"><option value="">— wyłączone —</option>${cfgs.map((c) => `<option value="${c.id}"${on && c.id === (S.lineCfg || sk) ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>${legend}`;
    U.$('#lnCfg').onchange = (e) => {
      S.lineCfg = e.target.value || 'off';
      A.render();
    };
  }
  function edNotes(ed, vv) {
    if (S.fileMode !== 'code' || !S.results || S.lineCfg === 'off') return;
    const cfg = S.lineCfg || (S.sel && S.sel.split('|')[1]);
    const m = M(vv.id + '|' + cfg);
    if (!m || !m.run) return;
    // koszt linii z pomiaru wybranego benchmarku (zakres pomiaru, bez startu, testów i wyjść)
    const bs = m.bench && m.bench.stats;
    const lc = P.lineCycles(m.b.elf, bs || m.run.stats)[vv.files[S.af].name];
    if (!lc) return;
    const max = Math.max(1, ...Object.values(lc).map((x) => x.cyc));
    const notes = {},
      marks = {};
    for (const [ln, x] of Object.entries(lc)) {
      notes[ln] = { t: U.fmtCyc(x.cyc), w: ((100 * x.cyc) / max).toFixed(0) };
      const top = Object.entries(x.why).sort((a, b) => b[1] - a[1])[0];
      const hot = x.stall > 0.25 * x.cyc && x.cyc > 0.05 * max;
      marks[ln] = {
        cls: hot ? 'hot' : '',
        tip: `Linia ${ln}: ${U.fmt(x.cyc)} cykli w pomiarze (${U.fmt((100 * x.cyc) / max, 0)}% najdroższej linii)${x.stall > 0 ? `, w tym ${U.fmt(x.stall)} przestojów${top ? ' (głównie: ' + esc(P.REASON_PL[top[0]] || top[0]) + ')' : ''}` : ''} · build ${esc(m.label)}`,
      };
    }
    ed.setNotes(notes, marks);
  }
  function miniResults() {
    const ks = keysOk();
    if (!ks.length) return '';
    // kolejność z czasu jak w Przeglądzie i Porównaniu (różne rdzenie i zegary: mniej cykli to nie zawsze szybciej)
    const I = CL.Insights;
    const rk = I && I.ranking(ks.map(M));
    if (!rk) return '';
    const best = rk.byTime.map((m) => m.key);
    const mixed = rk.mixedCores;
    const val = (m) => (mixed ? I.time(m) : m.cyc);
    const top = best.slice(0, 6),
      max = Math.max(...top.map((k) => val(M(k))));
    const b0 = M(best[0]);
    const slow = rk.slowest;
    const ratio = val(slow) / val(b0);
    // odniesienie: build bazowy, jak w Porównaniu i Przeglądzie
    const bk = ks.includes(S.base) ? S.base : ks[0];
    const xb = val(M(bk)) / val(b0);
    const vs =
      best.length < 2
        ? 'Jeden build: nie ma z czym porównać.'
        : ratio <= 1.05
          ? 'Wszystkie buildy prawie tak samo szybkie (różnica do 5%).'
          : bk === best[0]
            ? 'To build bazowy.'
            : xb > 1.005
              ? `${I.fmtX(xb)}× szybciej niż bazowy ${esc(M(bk).label)}`
              : `Tyle samo co bazowy ${esc(M(bk).label)}.`;
    return `<div class="panel mini"><h3>Ostatni wynik ${S.results.demo ? '<span class="tag">demo</span>' : ''}</h3>
    <p class="big">${esc(b0.label)}<br><b>${U.fmt(b0.cyc)}</b> ${U.plw(b0.cyc, 'cykl', 'cykle', 'cykli')} <span class="muted">· ${U.fmtUs(b0.cyc, b0.mhz)} @ ${b0.mhz} MHz</span></p>
    <p class="muted">${vs}</p>
    ${outLine()}
    <div class="bars mini">${top
      .map((k) => {
        const m = M(k);
        return `<div class="br" data-pick="${esc(k)}"><div class="bl">${esc(m.label)}</div><div class="bt"><i style="width:${((100 * val(m)) / max).toFixed(1)}%;background:${SER[vIndex(m.v.id) % 8]}"></i></div><div class="bv">${mixed ? U.fmtUs(m.cyc, m.mhz) : U.fmtCyc(m.cyc)}</div></div>`;
      })
      .join('')}</div>
    <p class="mini-go"><button class="lnk" data-go="porownanie">Pełne porównanie: czas, rozmiar, przestoje</button><br>Najszybszy build: <button class="lnk" data-opipe="${esc(best[0])}" data-tip="Diagram potoku i koszt każdej instrukcji mierzonej funkcji">Potok</button> · <button class="lnk" data-oelf="${esc(best[0])}" data-tip="Kod C z kosztem linii, rozmiar funkcji i sugestie z kodu maszynowego">ELF</button></p></div>`;
  }
  /** Potok dla wybranego buildu (z Kod, Porównania i Testów). */
  function openPipe(key) {
    S.sel = key;
    S.pipe = { key, bench: S.benchIdx, start: 0, trace: null, func: null };
    A.setTab('potok');
  }
  A.openPipe = openPipe;

  function outLine() {
    const c = CL.Outputs && CL.Outputs.summary();
    if (!c) return '';
    const h = CL.Outputs.headline(c, keysOk().length);
    const ico = h.level === 2 ? '✗' : h.level === 1 ? '!' : '✓';
    // nagłówek zwykle zaczyna się od „Wyjścia …”: bez przedrostka, żeby nie było „Wyjścia: wyjścia zgodne”
    const txt = /^wyjści/i.test(h.text) ? h.text : 'Wyjścia: ' + h.text.charAt(0).toLowerCase() + h.text.slice(1);
    return `<p class="outline l${h.level}"><b aria-hidden="true">${ico}</b> ${esc(txt)}. <button class="lnk" data-go="wyjscia">Szczegóły w zakładce Wyjścia</button></p>`;
  }

  // tryby potoku: bez potoku / zimny / rozgrzany / ideał
  function pipeModesPanel(ms) {
    const sel = M(S.sel) || ms[0];
    if (!sel || !sel.bench || !sel.bench.pipe) return '';
    const p = sel.bench.pipe,
      bars = [
        [
          'bez potoku',
          p.nonPipe,
          'każda instrukcja przechodzi pobranie, dekodowanie i wykonanie, zanim ruszy następna (' +
            sel.core.stages +
            ' etap' +
            (sel.core.stages > 4 ? 'ów' : 'y') +
            ')',
        ],
        ['potok zimny', p.cold, 'pierwszy przebieg: pusty potok, zimny predyktor skoków i cache/ART'],
        [
          'potok rozgrzany',
          p.warm,
          p.warm != null
            ? 'najlepszy z kolejnych przebiegów'
            : 'ustaw „Powtórzenia” ≥ 2 (Kod → Co mierzymy → Zaawansowane)',
        ],
        [
          'ideał (bez przestojów)',
          p.ideal,
          sel.core.dual
            ? 'pełne parowanie dual-issue, zero przestojów i kar za skoki'
            : sel.core.m55
              ? 'pary instrukcji 16-bitowych i nakładanie taktów Helium, zero przestojów i kar za skoki'
              : 'każda instrukcja w swoim minimalnym czasie, zero przestojów i kar za skoki',
        ],
      ];
    const mx = Math.max(...bars.map((x) => x[1] || 0)) || 1;
    const rows = ms.filter((m) => m.bench && m.bench.pipe).slice(0, 40);
    // „rozgrzany” istnieje tylko przy powtórzeniach pomiaru: bez nich kolumna i pasek znikają, zostaje wskazówka
    const anyWarm = rows.some((m) => m.bench.pipe.warm != null);
    const warmHint =
      '<p class="note muted">Potok rozgrzany (drugi i kolejne przebiegi: pełny predyktor skoków, cache/ART) pokaże się po ustawieniu „Powtórzenia” ≥ 2 w zakładce <button class="lnk" data-go="kod">Kod</button> (Co mierzymy → Zaawansowane).</p>';
    const shown = bars.filter((b, i) => i !== 2 || p.warm != null);
    return `<div class="grid2"><div class="panel"><h2>Tryby potoku: ${esc(sel.label)}</h2><p class="sub">Ten sam kod liczony czterema sposobami. Różnica między „bez potoku” a „rozgrzanym” to zysk z potoku; między „rozgrzanym” a „ideałem” to zapas do odzyskania (przestoje, skoki, pamięć).</p>
    <div class="bars">${shown.map(([l, v, d]) => `<div class="br" title="${esc(d)}"><div class="bl">${esc(l)}</div><div class="bt"><i style="width:${v != null ? ((100 * v) / mx).toFixed(1) : 0}%;background:${{ 'bez potoku': 'var(--s8)', 'potok zimny': 'var(--s2)', 'potok rozgrzany': 'var(--s3)' }[l] || 'var(--s7)'}"></i></div><div class="bv">${v != null ? U.fmtCyc(v) : '—'}</div></div>`).join('')}</div>
    <div class="kpis sm"><div class="kpi"><span>Wykorzystanie potoku</span><b>${U.fmt(100 * p.util, 0)}%</b><small>ideał / rzeczywistość</small></div><div class="kpi"><span>CPI</span><b>${U.fmt(p.cpi, 2)}</b><small>cykli na instrukcję${sel.core.dual ? ' (M7: &lt;1 = dual-issue)' : sel.core.m55 ? ' (M55: &lt;1 = pary 16-bit)' : ''}</small></div><div class="kpi"><span>Zysk z potoku</span><b>×${U.fmt(p.speedup, 2)}</b><small>bez potoku / z potokiem</small></div></div></div>
    <div class="panel"><h2>Tryby potoku we wszystkich buildach</h2><div class="scroll"><table class="tbl"><thead><tr><th>build</th><th class="n">bez potoku</th><th class="n">zimny</th>${anyWarm ? '<th class="n">rozgrzany</th>' : ''}<th class="n">ideał</th><th class="n">wykorzyst.</th><th class="n">CPI</th></tr></thead><tbody>
    ${rows
      .map((m) => {
        const q = m.bench.pipe;
        return `<tr class="${m.key === S.sel ? 'sel' : ''}" data-row="${esc(m.key)}"><td>${esc(m.label)}</td><td class="n">${U.fmt(q.nonPipe)}</td><td class="n">${U.fmt(q.cold)}</td>${anyWarm ? `<td class="n">${q.warm != null ? U.fmt(q.warm) : '—'}</td>` : ''}<td class="n">${U.fmt(q.ideal)}</td><td class="n">${U.fmt(100 * q.util, 0)}%</td><td class="n">${U.fmt(q.cpi, 2)}</td></tr>`;
      })
      .join('')}
    </tbody></table></div>${anyWarm ? '' : warmHint}</div></div>`;
  }
  function coresPanel(ms) {
    const cores = [...new Set(ms.map((m) => m.core.id))];
    if (cores.length < 2) return '';
    const best = cores.map((id) => ms.filter((m) => m.core.id === id).sort((a, b) => a.cyc / a.mhz - b.cyc / b.mhz)[0]);
    const mx = Math.max(...best.map((m) => m.cyc / m.mhz));
    return `<div class="panel"><h2>Porównanie rdzeni (najlepszy build każdego rdzenia)</h2><p class="sub">Czas w µs przy typowym taktowaniu rodziny STM32 (zmienisz je w Ustawieniach). Cykle mówią o architekturze, µs o tym, co dostaniesz na płytce.</p>
    <div class="bars">${best.map((m) => `<div class="br" data-pick="${esc(m.key)}"><div class="bl">${esc(m.core.short)} · ${esc(m.c.label.replace(m.core.short + ' ', ''))}</div><div class="bt"><i style="width:${((100 * (m.cyc / m.mhz)) / mx).toFixed(1)}%;background:${SER[CL.Timing.CORE_ORDER.indexOf(m.core.id) % 8]}"></i></div><div class="bv">${U.fmtUs(m.cyc, m.mhz)} <small class="muted">${U.fmtCyc(m.cyc)} cyk.</small></div></div>`).join('')}</div></div>`;
  }

  /** -flto mocno zmienia czas: wyjaśnij, skąd to się bierze w harnessie (stałe argumenty po wstawieniu do main). */
  function ltoNote(ms) {
    const pairs = [];
    for (const m of ms.filter((x) => x.c.lto)) {
      const nl = ms.find(
        (x) =>
          x.v.id === m.v.id &&
          !x.c.lto &&
          x.c.opt === m.c.opt &&
          x.c.fpu === m.c.fpu &&
          (x.c.core || 'm4') === (m.c.core || 'm4') &&
          (x.c.flags || '') === (m.c.flags || ''),
      );
      if (!nl) continue;
      const fn = m.bench.name;
      const inlined = !m.b.size.funcs.some((f) => f.base === fn) && nl.b.size.funcs.some((f) => f.base === fn);
      pairs.push({ m, nl, r: nl.cyc / m.cyc, fn, inlined });
    }
    const big = pairs
      .filter((p) => p.r >= 1.3 || p.r <= 0.77)
      .sort((a, b) => Math.abs(Math.log(b.r)) - Math.abs(Math.log(a.r)));
    if (!big.length) return '';
    const p = big[0];
    const opq = S.results.opaque;
    const sp = p.r >= 1 ? `${U.fmt(p.r, 2)}× szybciej` : `${U.fmt(1 / p.r, 2)}× wolniej`;
    return `<div class="callout"><b>-flto: ${esc(sp)} (${esc(p.m.label)} vs bez LTO).</b> ${
      p.inlined
        ? `W buildzie z LTO funkcji <code>${esc(p.fn)}</code> nie ma jako osobnego symbolu: kompilator wstawił ją do <code>main</code> z harnessu. `
        : ''
    }${
      opq
        ? 'Harness przekazuje argumenty przez zmienne volatile, więc ta różnica nie wynika ze znajomości stałych argumentów, tylko z decyzji LTO o wstawianiu, rozwijaniu pętli i układzie kodu.'
        : `Harness woła funkcję ze stałymi argumentami i osobnymi tablicami globalnymi, a LTO widzi oba pliki naraz: zna np. długość pętli i wie, że tablice się nie nakładają, więc może rozwinąć albo zwektoryzować pętlę${p.r < 1 ? ' (albo podjąć gorszą decyzję o wstawianiu i rozwijaniu)' : ''}. W prawdziwym programie argumenty zwykle przychodzą w czasie działania i takiego zysku nie będzie. Zaznacz w zakładce <button class="lnk" data-go="kod">Kod</button> (Co mierzymy → Zaawansowane) „Ukryj wartości argumentów przed kompilatorem”, żeby zmierzyć wariant bez tej wiedzy.`
    } Wyjścia z LTO i bez są porównywane w zakładce <button class="lnk" data-go="wyjscia">Wyjścia</button>.</div>`;
  }

  // =================================================================== PORÓWNANIE
  /** Kompilator w opisie wyników: krótko (GCC 14.3.1), pełna linia --version w podpowiedzi. */
  function tcText(tc) {
    if (!tc) return '';
    if (!tc.version) return `, kompilator: ${esc(tc.banner || '?')}`;
    const name = (tc.kind === 'clang' ? 'clang ' : 'GCC ') + tc.version;
    return `, kompilator <span class="tcv" tabindex="0" data-tip="${esc(esc(tc.banner || name))}">${esc(name)}</span>`;
  }
  V.porownanie = (el) => {
    if (!S.results)
      return noResults(
        el,
        'Porównanie czasu i rozmiaru',
        'Tu pojawi się czas wykonania i rozmiar kodu każdego buildu.',
      );
    const I = CL.Insights;
    const ks = keysOk();
    const all = S.results.order;
    if (!ks.length) {
      // bez pomiaru: błędy kompilacji, błędy w emulatorze, przeciążenie przerwaniami albo brak okna benchmarku
      const w = I.whyEmpty();
      const fx =
        w.kind === 'nowin' || w.kind === 'empty'
          ? I.findings().find((f) => f.id === (w.kind === 'nowin' ? 'nobench' : 'empty'))
          : null;
      el.innerHTML = `<section class="band"><div class="head2"><div><h1>${nobr(esc(w.title))}</h1>${fx ? `<p class="lede">${fx.text}</p>` : ''}</div><div class="row">${benchPicker()}</div></div>${failPanel(w.panel)}</section>`;
      bindBench(el);
      return;
    }
    const ms = ks.map(M);
    // ranking i ilorazy z czasu jak w Przeglądzie: przy różnych rdzeniach i zegarach mniej cykli nie znaczy szybciej
    // (przy jednym rdzeniu czas i cykle dają tę samą kolejność); przy równym czasie wygrywa mniejszy flash
    const rk = I.ranking(ms);
    const mixed = rk.mixedCores;
    const tm = I.time;
    const best = rk.fastest;
    const small = rk.smallest || ms[0];
    const base = ks.includes(S.base) ? M(S.base) : ms[0];
    // pary różniące się tylko -flto albo soft-float: ten sam wariant, rdzeń, poziom optymalizacji i flagi (I.pairs)
    const pr = I.pairs(ms);
    const tp = ms.reduce((a, m) => a + m.tPass, 0),
      tt = ms.reduce((a, m) => a + m.tTot, 0),
      nAll = S.results.order.filter((k) => M(k)).length;
    const cykli = (n) => U.pl(n, 'cykl', 'cykle', 'cykli');
    const ratio = tm(base) / tm(best);
    const finding =
      best.key === base.key
        ? `Najszybszy jest build bazowy ${base.label}: ${cykli(best.cyc)}${mixed ? ` (${U.fmtUs(best.cyc, best.mhz)})` : ''}`
        : ratio < 1.005
          ? `Bazowy ${base.label} jest równie szybki jak najszybszy ${best.label}`
          : `${best.v.id} (${best.v.name}) z ${best.c.label}: ${U.fmt(ratio, 2)}× szybciej niż bazowy ${base.label}`;
    // w kafelku sama krotność („1,03×”), słowo „szybciej/wolniej” w podpisie: długie wartości się nie mieszczą
    const fx = (r) => U.fmt(r, r >= 10 ? 1 : 2);
    const lto = pr.lto
      ? Math.abs(pr.lto.geo - 1) < 0.005
        ? { b: '=', w: 'bez różnicy' }
        : pr.lto.geo > 1
          ? { b: fx(pr.lto.geo) + '×', w: 'szybciej' }
          : { b: fx(1 / pr.lto.geo) + '×', w: 'wolniej' }
      : { b: '–', w: '' };
    const sg = pr.soft ? pr.soft.geo : null;
    const soft =
      sg == null
        ? { b: '–', w: '' }
        : Math.abs(sg - 1) < 0.01
          ? { b: '=', w: 'bez różnicy' }
          : sg > 1
            ? { b: fx(sg) + '×', w: 'wolniej' }
            : { b: fx(1 / sg) + '×', w: 'szybciej' };
    el.innerHTML = `
  <section class="band">${staleNote()}
    <div class="head2"><div><h1>${nobr(esc(finding))}</h1><p class="lede">${U.pl(ms.length, 'build', 'buildy', 'buildów')}, benchmark „${esc(best.bench.name)}”, modele: ${esc([...new Set(ms.map((m) => m.core.short + ' @ ' + m.mhz + ' MHz'))].join(', '))}${S.results.demo ? ' · <span class="tag" title="Przykłady skompilowane wcześniej clangiem z uproszczoną biblioteką C i soft-float CortexLab (bez newlib i libgcc). Czasy programowych funkcji float/double różnią się od buildów GCC.">dane demo (clang)</span>' : ''}${tcText(S.results.toolchain)}</p><p class="jump"><button class="lnk" id="toAllT" data-tip="Tabela pod wykresami: każdy build z przejściem do Potoku, ELF, różnic względem bazowego i logu kompilacji.">Wszystkie buildy: tabela z przejściem do Potoku i ELF ↓</button></p></div>
      <div class="row">${benchPicker()}<label class="fld">Bazowy build <select id="baseSel">${ks.map((k) => `<option value="${esc(k)}"${k === S.base ? ' selected' : ''}>${esc(M(k).label)}</option>`).join('')}</select></label></div></div>
    ${failPanel()}
    <div class="kpis">
      <div class="kpi"><span>Najszybciej</span>${mixed ? `<b>${U.fmtUs(best.cyc, best.mhz)}</b><small>${cykli(best.cyc)} przy ${best.mhz} MHz · ${esc(best.label)}</small>` : `<b>${U.fmt(best.cyc)}</b><small>${U.plw(best.cyc, 'cykl', 'cykle', 'cykli')} · ${U.fmtUs(best.cyc, best.mhz)} · ${esc(best.label)}</small>`}</div>
      <div class="kpi"><span>Najmniejszy flash</span><b>${U.fmtB(small.flash)}</b><small>${esc(small.label)}</small></div>
      <div class="kpi"><span>-flto względem bez LTO</span><b>${lto.b}</b><small>${pr.lto ? `<span class="kw">${lto.w}</span>, średnio (geom.) z ${U.pl(pr.lto.n, 'pary', 'par', 'par')} o tym samym rdzeniu i flagach` : 'brak par do porównania'}</small></div>
      <div class="kpi"><span>soft-float względem FPU</span><b>${soft.b}</b><small>${sg == null ? 'dodaj konfigurację soft-float' : Math.abs(sg - 1) < 0.01 ? 'mierzony kod nie liczy na liczbach zmiennoprzecinkowych' : `<span class="kw">${soft.w}</span>, ${S.results.toolchain && S.results.toolchain.kind === 'clang' ? 'clang: uproszczony soft-float CortexLab, nie libgcc' : 'ten sam kod bez sprzętowego FPU'}`}</small></div>
      ${CL.Outputs ? CL.Outputs.kpiHtml() : ''}
      <div class="kpi${tp < tt ? ' bad' : ''}"><span>Testy</span><b>${tt ? tp + '/' + tt : '–'}</b><small>${!tt ? 'brak testów (wyjścia i tak są porównywane)' : tp < tt ? '<button class="lnk" data-go="testy">są błędy w niektórych buildach</button>' : ms.length < nAll ? `przechodzą w ${ms.length} z ${U.pl(nAll, 'buildu', 'buildów', 'buildów')}, reszta bez wyniku` : 'wszystkie przechodzą'}</small></div>
    </div>
    ${CL.Outputs ? CL.Outputs.alertHtml() : ''}
    ${ltoNote(ms)}
    <div class="grid2 hero">
      <div class="panel"><h2>Czas kontra rozmiar flash</h2><p class="sub">Każdy punkt to jeden build. Linia łączy buildy, których nie da się poprawić w jednym wymiarze bez straty w drugim (front Pareto). Kliknij punkt, żeby go wybrać.</p>
        <div class="fig" id="sc"></div>${Ch.legend(S.results.variants.map((v, i) => ({ color: SER[i % 8], label: v.id + ' — ' + v.name })))}</div>
      <div class="panel"><h2>${mixed ? 'Czas benchmarku' : 'Cykle benchmarku'}</h2><p class="sub">${mixed ? 'Buildy mają różne rdzenie i zegary, więc ranking porównuje czas, nie cykle. ' : ''}Od najszybszego. Kreska to build bazowy.</p><div id="rank"></div></div>
    </div>
    <div class="panel"><h2>Wszystkie buildy</h2><div class="scroll"><table class="tbl" id="allT"><thead><tr><th>wariant</th><th>konfiguracja</th><th class="n">cykle</th><th class="n">czas</th><th class="n"${mixed ? ' data-tip="Czas względem bazowego buildu: rdzenie i zegary są różne, więc nie cykle."' : ''}>vs baza</th><th class="n">instr.</th><th class="n">IPC</th><th class="n">przestoje</th><th class="n">flash</th><th class="n">RAM</th><th class="n">testy</th><th></th></tr></thead><tbody>
    ${all
      .map((k) => {
        const m = M(k);
        if (!m) return '';
        if (!m.ok) {
          const ov = A.irqOverload(m.b);
          return ov
            ? `<tr class="fail over"><td>${esc(m.v.id)}</td><td>${esc(m.c.label)}</td><td colspan="10">przeciążenie przerwaniami: ${esc(A.irqOverloadText(m.b))} <button class="lnk" data-irqsel="${esc(k)}">Przerwania</button></td></tr>`
            : `<tr class="fail"><td>${esc(m.v.id)}</td><td>${esc(m.c.label)}</td><td colspan="10">${esc(m.b.ok ? (m.b.unreadable ? m.b.error : `błąd w emulatorze: ${m.b.error || 'brak wyniku'}`) : m.b.error || 'błąd')} <button class="lnk" data-log="${esc(k)}">pokaż log</button></td></tr>`;
        }
        if (!(m.cyc > 0))
          // wykonany bez błędu, ale bez pomiaru: poza rankingiem; ELF pokaże, co zostało z mierzonego kodu
          return `<tr class="fail over"><td>${esc(m.v.id)}</td><td>${esc(m.c.label)}</td><td colspan="10">${m.cyc == null ? 'brak pomiaru: program nie przeszedł przez okno benchmarku' : 'pusty pomiar: 0 cykli w oknie benchmarku (kompilator usunął albo wyliczył mierzony kod)'} <button class="lnk" data-elf="${esc(k)}">ELF</button> <button class="lnk" data-log="${esc(k)}">log</button></td></tr>`;
        const d = tm(m) / tm(base);
        return `<tr class="${k === S.sel ? 'sel' : ''}" data-row="${esc(k)}"><td><i class="sw" style="background:${SER[vIndex(m.v.id) % 8]}"></i>${esc(m.v.id)}</td><td>${esc(m.c.label)}</td><td class="n">${U.fmt(m.cyc)}</td><td class="n">${U.fmtUs(m.cyc, m.mhz)}</td><td class="n ${d && d < 0.98 ? 'good' : d > 1.02 ? 'badt' : ''}">${!d ? '' : Math.abs(d - 1) < 0.005 ? '<span class="muted" data-tip="tyle samo co build bazowy">=</span>' : d < 1 ? CL.Insights.fmtX(1 / d) + '× ↑' : CL.Insights.fmtX(d) + '× ↓'}</td><td class="n">${U.fmt(m.ins)}</td><td class="n">${U.fmt(m.ins / m.cyc, 2)}</td><td class="n">${U.pct(m.stall, m.cyc)}</td><td class="n">${U.fmtB(m.flash)}</td><td class="n">${U.fmtB(m.ram)}</td><td class="n ${m.tPass < m.tTot ? 'badt' : ''}">${m.tPass}/${m.tTot}</td><td><button class="lnk" data-pipe="${esc(k)}">potok</button> <button class="lnk" data-elf="${esc(k)}" title="Analiza ELF: kod C z kosztem linii, gorące miejsca i sugestie">ELF</button>${base && k !== base.key && A.openElfDiff ? ` <button class="lnk" data-elfdiff="${esc(k)}" title="${esc(`Co się zmieniło w kodzie maszynowym względem bazowego buildu ${base.label}: pętle, wstawione funkcje, wywołania, rozmiar i cykle`)}">różnice</button>` : ''} <button class="lnk" data-log="${esc(k)}">log</button></td></tr>`;
      })
      .join('')}
    </tbody></table></div></div>
    <h2 class="sect">Szczegóły: rozmiar, przestoje, tryby potoku, rdzenie</h2>
    <div class="grid2">
      <div class="panel"><h2>Rozmiar programu</h2><p class="sub">Flash = .text + .rodata + .data (kopia). Obejmuje też harness i biblioteki, czyli część stałą.</p><div id="sizes"></div>
        ${Ch.legend([
          { color: 'var(--s1)', label: '.text' },
          { color: 'var(--s3)', label: '.rodata' },
          { color: 'var(--s4)', label: '.data' },
        ])}</div>
      <div class="panel"><h2>Na co idą cykle</h2><p class="sub">Wykonanie kontra przestoje potoku według przyczyny (model czasowy rdzenia danego buildu).</p><div id="stalls"></div>
        ${Ch.legend(
          [{ color: P.EXEC_COL, label: 'wykonanie' }].concat(
            P.STALL_GROUPS.filter((g) => ms.some((m) => P.stallGroups(m.bench.reasons).some((x) => x.id === g.id))).map(
              (g) => ({ color: g.color, label: g.label }),
            ),
          ),
        )}</div>
    </div>
    ${pipeModesPanel(ms)}
    ${coresPanel(ms)}
    <div class="panel"><h2>Rozmiar funkcji z kodu</h2><p class="sub">Bajty kodu funkcji w każdej konfiguracji. Klony (<code>.constprop</code>, <code>.isra</code>, <code>.part</code>) pokazują specjalizację. Puste pole: funkcja została wstawiona inline (np. przez LTO) albo usunięta.</p><div class="scroll" id="fsz"></div></div>
  </section>`;
    bindBench(el);
    U.$('#baseSel', el).onchange = (e) => {
      S.base = e.target.value;
      A.render();
    };
    U.$('#toAllT', el).onclick = () => U.$('#allT', el).closest('.panel').scrollIntoView({ block: 'start' });
    // scatter
    Ch.scatter(
      U.$('#sc', el),
      ms.map((m) => ({
        x: m.flash,
        // różne rdzenie: oś czasu (front Pareto z czasu, jak ranking), jeden rdzeń: cykle
        y: mixed ? tm(m) : m.cyc,
        key: m.key,
        series: vIndex(m.v.id),
        sel: m.key === S.sel,
        short: m.v.id + ' ' + m.c.label,
        label: m.label,
        tip: `<b>${esc(m.label)}</b><br>${cykli(m.cyc)} (${U.fmtUs(m.cyc, m.mhz)}${mixed ? ` przy ${m.mhz} MHz` : ''})<br>flash ${U.fmtB(m.flash)}, RAM ${U.fmtB(m.ram)}<br>przestoje ${U.pct(m.stall, m.cyc)}`,
      })),
      {
        xLabel: 'flash',
        yLabel: mixed ? 'czas' : 'cykle',
        yFmt: mixed ? (v) => U.fmtUs(v, 1) : null,
        yTip: mixed ? (v) => U.fmtUs(v, 1) : null,
        logY: true,
        onPick: (k) => {
          S.sel = k;
          A.render();
        },
      },
    );
    // ranking
    Ch.bars(
      U.$('#rank', el),
      rk.byTime.map((m) => ({
        key: m.key,
        label: m.v.id + ' ' + m.c.label,
        sel: m.key === S.sel,
        segs: [
          {
            v: mixed ? tm(m) : m.cyc,
            color: SER[vIndex(m.v.id) % 8],
            tip: `<b>${esc(m.label)}</b><br>${cykli(m.cyc)}${mixed ? ` = ${U.fmtUs(m.cyc, m.mhz)} przy ${m.mhz} MHz` : ''}`,
          },
        ],
        val: mixed ? U.fmtUs(m.cyc, m.mhz) : U.fmtCyc(m.cyc),
        mark: mixed ? tm(base) : base.cyc,
      })),
      {
        onPick: (k) => {
          S.sel = k;
          A.render();
        },
      },
    );
    Ch.bars(
      U.$('#sizes', el),
      ms.map((m) => {
        const c = m.b.size.cat;
        return {
          key: m.key,
          label: m.v.id + ' ' + m.c.label,
          sel: m.key === S.sel,
          segs: [
            { v: c.text, color: 'var(--s1)', tip: '.text ' + U.fmtB(c.text) },
            { v: c.rodata, color: 'var(--s3)', tip: '.rodata ' + U.fmtB(c.rodata) },
            { v: c.data, color: 'var(--s4)', tip: '.data ' + U.fmtB(c.data) },
          ],
          val: U.fmtB(m.flash),
        };
      }),
      {
        onPick: (k) => {
          S.sel = k;
          A.render();
        },
      },
    );
    Ch.bars(
      U.$('#stalls', el),
      ms.map((m) => {
        // jak w Analizie: wykonanie = cykle − suma przyczyn (przerwania są jedną z przyczyn, nie liczą się dwa razy)
        // rodzeństwo (np. skok i błędna predykcja) jako jeden odcinek, w stałej kolejności; szczegóły w podpowiedzi
        const bn = I.bottlenecks(m.bench, m.core);
        const segs = [{ v: bn.exec, color: P.EXEC_COL, tip: 'wykonanie ' + cykli(bn.exec) }].concat(
          P.stallGroups(m.bench.reasons).map((g) => ({
            v: g.cyc,
            color: g.color,
            tip:
              `<b>${esc(g.label)}</b>: ${cykli(g.cyc)}` +
              (g.parts.length > 1
                ? '<br>' + g.parts.map(([k, v]) => `${esc(P.REASON_PL[k] || k)}: ${cykli(v)}`).join('<br>')
                : ''),
          })),
        );
        return { key: m.key, label: m.v.id + ' ' + m.c.label, sel: m.key === S.sel, segs, val: U.pct(bn.stall, m.cyc) };
      }),
      {
        onPick: (k) => {
          S.sel = k;
          A.render();
        },
      },
    );
    // function sizes
    const userNames = new Set();
    S.results.variants.forEach((v) =>
      v.files.forEach((f) => {
        try {
          CL.C.scanTop(f.code).funcs.forEach((fn) => userNames.add(fn.name));
        } catch (e) {
          /* skip */
        }
      }),
    );
    const cols = ms;
    const rowsMap = new Map();
    cols.forEach((m) =>
      m.b.size.funcs.forEach((f) => {
        if (!userNames.has(f.base) && !f.aliases.some((a) => userNames.has(CL.ELF.baseName(a)))) return;
        const r = rowsMap.get(f.name) || {};
        r[m.key] = f.size;
        rowsMap.set(f.name, r);
      }),
    );
    U.$('#fsz', el).innerHTML = rowsMap.size
      ? `<table class="tbl"><thead><tr><th>funkcja</th>${cols.map((m) => `<th class="n" title="${esc(m.label)}">${esc(m.v.id)}<br><small>${esc(m.c.label)}</small></th>`).join('')}</tr></thead><tbody>${[
          ...rowsMap.entries(),
        ]
          .sort()
          .map(
            ([n, r]) =>
              `<tr><td><code>${esc(n)}</code>${/\.(constprop|isra|part|lto_priv|specialized)/.test(n) ? ' <span class="tag">klon</span>' : ''}</td>${cols.map((m) => `<td class="n">${r[m.key] != null ? U.fmt(r[m.key]) : '<span class="muted">—</span>'}</td>`).join('')}</tr>`,
          )
          .join('')}</tbody></table>`
      : '<p class="muted">Funkcje z kodu zostały wstawione inline we wszystkich buildach.</p>';
    U.$$('tr[data-row]', el).forEach(
      (tr) =>
        (tr.onclick = (e) => {
          if (e.target.closest('button')) return;
          S.sel = tr.dataset.row;
          A.render();
        }),
    );
    U.$$('.br[data-pick]', el).forEach(
      (b) =>
        (b.onclick = () => {
          S.sel = b.dataset.pick;
          A.render();
        }),
    );
    U.$$('[data-elf]', el).forEach((b) => (b.onclick = () => A.openElf(b.dataset.elf)));
    U.$$('[data-elfdiff]', el).forEach((b) => (b.onclick = () => A.openElfDiff(base.key, b.dataset.elfdiff)));
    U.$$('[data-pipe]', el).forEach((b) => (b.onclick = () => openPipe(b.dataset.pipe)));
  };
  /** First compiler/linker messages of a failed build; build-directory paths are cut to file names. */
  function errExcerpt(b, max) {
    const lines = String(b.log || '')
      .split('\n')
      .map((l) =>
        l
          .replace(/^\[[^\]]+\]\s*/, '')
          .replace(/(?:[A-Za-z]:)?(?:[\\/][^\s\\/:]+)+[\\/]([^\s\\/:]+)(?=:)/g, '$1')
          .trimEnd(),
      )
      .filter(Boolean);
    let hits = lines.filter((l) =>
      /\berror\b|undefined reference|multiple definition|overflowed|No such file|cannot find|not found/i.test(l),
    );
    if (hits.length > 1)
      hits = hits.filter((l) => !/ld returned \d+ exit status|command failed with exit code/.test(l));
    return (hits.length ? hits : lines.slice(-3)).slice(0, max || 5).join('\n');
  }
  CL.App.errExcerpt = errExcerpt;

  /** Builds starved by interrupts: the expected outcome of an overload experiment, shown apart from build errors. */
  function overPanel(list) {
    if (!list.length) return '';
    const groups = new Map();
    for (const m of list) {
      const ov = A.irqOverload(m.b);
      const id = m.v.id + '|' + ov.handler;
      if (!groups.has(id)) groups.set(id, { m, ov, ms: [] });
      groups.get(id).ms.push(m);
    }
    return `<div class="panel overp" role="status"><h3>Przeciążenie przerwaniami: ${U.ofBuilds(list.length, S.results.order.length)}</h3><p class="muted">Procedura obsługi trwa dłużej niż odstęp między przerwaniami: każdy powrót zastaje kolejne zgłoszenie (tail-chaining), część zgłoszeń przepada, a program główny nie dostaje ani jednego cyklu, więc nie ma pomiaru benchmarku. Zmniejsz częstotliwość przerwań albo skróć procedurę obsługi.</p>${[
      ...groups.values(),
    ]
      .map(
        (g) =>
          `<p><b>${esc(g.m.v.id)}</b> · ${g.ms.map((m) => `<button class="lnk" data-irqsel="${esc(m.key)}">${esc(m.c.label)}</button>`).join(', ')}: ${esc(A.irqOverloadText(g.m.b))}.</p>`,
      )
      .join('')}</div>`;
  }

  /** Failed builds of the last run, grouped by variant and message (one error usually repeats in every config). */
  function failPanel(title) {
    const bad = S.results.order.map(M).filter((m) => m && !m.ok);
    const over = bad.filter((m) => A.irqOverload(m.b));
    const fails = bad.filter((m) => !over.includes(m));
    if (!fails.length) return overPanel(over);
    const groups = new Map();
    for (const m of fails) {
      const msg = m.b.ok ? m.b.error || 'błąd' : errExcerpt(m.b) || m.b.error || 'błąd';
      const id = m.v.id + '\n' + msg;
      if (!groups.has(id)) groups.set(id, { m, msg, labels: [] });
      groups.get(id).labels.push(m.c.label);
    }
    const shown = [...groups.values()].slice(0, 6);
    const configsOf = (vid) => S.results.order.filter((k) => k.startsWith(vid + '|')).length;
    const where = (g) =>
      g.labels.length > 1 && g.labels.length === configsOf(g.m.v.id)
        ? `wszystkie konfiguracje (${g.labels.length})`
        : g.labels.length > 4
          ? `${g.labels.slice(0, 3).join(', ')} i ${g.labels.length - 3} innych`
          : g.labels.join(', ');
    // kompilacja (!ok) i emulacja (ok, ale błąd w czasie działania, np. HardFault) to różne problemy
    const nc = fails.filter((m) => !m.b.ok).length;
    const of = U.ofBuilds(fails.length, S.results.order.length);
    const head =
      title ||
      (nc === fails.length
        ? `Błąd kompilacji: ${of}`
        : !nc
          ? `Błąd w emulatorze: ${of}`
          : `Nieudane buildy: ${of} (kompilacja: ${nc}, emulacja: ${fails.length - nc})`);
    return `<div class="panel failp" role="alert"><h3>${esc(head)}</h3>${shown
      .map(
        (g) =>
          `<div class="failg"><p><b>${esc(g.m.v.id)}</b> · ${esc(where(g))}: ${esc(g.m.b.ok ? (g.m.b.unreadable ? 'nieczytelny plik ELF' : 'błąd w emulatorze') : g.m.b.error || 'błąd')} <button class="lnk" data-log="${esc(g.m.key)}">pełny log</button></p><pre class="log">${esc(g.msg)}</pre></div>`,
      )
      .join(
        '',
      )}${groups.size > shown.length ? `<p class="muted">Pozostałe błędy: tabela „Wszystkie buildy” w zakładce Porównanie.</p>` : ''}</div>${overPanel(over)}`;
  }

  function showLog(key) {
    const b = S.results && S.results.builds.get(key);
    if (!b) return;
    const und = b.undefined || [];
    const first = b.ok ? '' : errExcerpt(b, 8);
    // testy.c wywołuje funkcję, której nie ma (zwykle mierzona funkcja przed zmianą nazwy): GCC podpowiada nazwę,
    // clang nie, wtedy proponujemy mierzoną funkcję, jeśli jest w kodzie
    const call = (S.bench.calls || [])[0];
    const defined = new Set(S.variants.flatMap((v) => H.funcList(v.files).map((f) => f.name)));
    const fixes = new Map();
    for (const x of String(b.log || '').matchAll(
      /testy\.c:\d+:\d+: error: (?:implicit declaration of function|call to undeclared function) '(\w+)'(?:; did you mean '(\w+)')?/g,
    )) {
      const to = x[2] || (call && call.func);
      if (to && to !== x[1] && defined.has(to) && !defined.has(x[1])) fixes.set(x[1], to);
    }
    // niespójność między wariantami (np. nazwa zmieniona tylko w części): ta sama poprawka co w panelu
    const xs = b.ok
      ? []
      : crossIssues().filter((x) => x.level === 'err' && x.xfix && (x.all || (x.variants || []).includes(b.variant)));
    for (const x of xs) if (x.xfix.key === 'tests') fixes.delete(x.xfix.from);
    for (const x of xs) if (x.xfix.key === 'rename') fixes.delete(x.xfix.from);
    const fixHtml =
      xs
        .map(
          (x) =>
            `<p class="note">${esc(x.msg)} <button class="btn sm" data-xfix="${esc(JSON.stringify(x.xfix))}">${esc(x.xfix.label)}</button></p>`,
        )
        .join('') +
      [...fixes]
        .map(
          ([from, to]) =>
            `<p class="note">testy.c wywołuje <code>${esc(from)}</code>, której nie ma w kodzie. <button class="btn sm" data-tfix="${esc(from)}" data-tto="${esc(to)}">Zmień na ${esc(to)} w testy.c</button></p>`,
        )
        .join('');
    const m = U.$('#modal');
    m.innerHTML = `<div class="dlg wide" role="dialog" aria-modal="true" aria-labelledby="logT"><h2 id="logT">Log: ${esc(A.buildLabel ? A.buildLabel(key) : key)}</h2>${b.error ? `<p class="err">${esc(b.error)}</p>` : ''}${first ? `<h3>Pierwsze błędy</h3><pre class="log">${esc(first)}</pre>` : ''}${fixHtml}${und.length ? `<p>Niezdefiniowane symbole: <code>${esc(und.join(', '))}</code>. Kod je wywołuje, ale żaden plik ich nie definiuje: dodaj plik z definicją (+ plik) albo usuń wywołanie.</p>` : ''}<h3>Komunikaty kompilatora</h3><pre class="log">${esc(b.log || '(brak)')}</pre><details><summary>Polecenia kompilatora</summary><pre class="log">${esc((b.cmds || []).join('\n\n') || '(dane demo — brak poleceń)')}</pre></details>${b.run && b.run.periph ? `<p class="note">Kod odwołał się ${b.run.periph}× do peryferiów (0x4000_0000+). W emulatorze odczyty dają 0, a zapisy są ignorowane.</p>` : ''}<div class="row end"><button class="btn pri" data-close>Zamknij</button></div></div>`;
    U.$$('[data-xfix]', m).forEach(
      (btn) =>
        (btn.onclick = () => {
          let fx = null;
          try {
            fx = JSON.parse(btn.dataset.xfix);
          } catch (e) {
            return;
          }
          applyXFix(fx);
          m.classList.remove('show');
          A.render();
          U.toast(`Poprawione: ${fx.label}.`, 'ok', { label: 'Kompiluj i porównaj', run: () => A.runAll() });
        }),
    );
    U.$$('[data-tfix]', m).forEach(
      (btn) =>
        (btn.onclick = () => {
          const { tfix: from, tto: to } = btn.dataset;
          const r = H.renameCalls(S.tests, from, to);
          S.tests = r.code;
          if (S.fileMode === 'tests' && CL.App.editor) CL.App.editor.value = S.tests;
          save();
          m.classList.remove('show');
          U.toast(`testy.c: ${from} → ${to}, zmienione wywołania: ${r.n}.`, 'ok', {
            label: 'Kompiluj i porównaj',
            run: () => A.runAll(),
          });
        }),
    );
    m.classList.add('show');
    U.$('[data-close]', m).focus();
  }
  CL.App.showLog = showLog;

  // =================================================================== POTOK
  // Kolejność widoku: co analizuję → liczby pomiaru i wybranego kodu → diagram z kodem C → deasemblacja z kosztem →
  // profil i przyczyny przestojów. Ślad liczony jest na żądanie (R.traceSpan) dla jednego zakresu okna pomiaru.
  const PIPE_ROWS = 48;
  const ELF = CL.ELF;
  const HARN_SRC = /^(cl_main\.c|cl_startup\.c|cl_harness\.[ch]|cl_user\.h|testy\.c)$/;
  const srcTried = new Set();
  let potokRedraw = null; // rysuje diagram i tabelę kosztu ostatnio wyrenderowanego widoku (po wczytaniu źródła)
  let potokSrcT = null;
  // zmiana szerokości okna: oś czasu dopasowana do nowej szerokości
  let potokResizeT = null;
  if (typeof window !== 'undefined')
    window.addEventListener('resize', () => {
      clearTimeout(potokResizeT);
      potokResizeT = setTimeout(() => S.tab === 'potok' && potokRedraw && potokRedraw(), 150);
    });
  const baseF = (p) =>
    String(p || '')
      .split(/[\\/]/)
      .pop();
  const fmtC = (v) => U.fmt(v, v % 1 ? 1 : 0);
  /** „N wywołanie / wywołania / wywołań”. */
  const nCalls = (n) =>
    U.fmt(n) +
    (n === 1 ? ' wywołanie' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? ' wywołania' : ' wywołań');

  /** Stan zakładki z wartościami domyślnymi (inne miejsca ustawiają tylko key, bench, start, trace, func). */
  function pipeState() {
    const p = S.pipe;
    if (p.tgt === undefined) p.tgt = null; // null = domyślny zakres
    if (!p.nth) p.nth = 1;
    if (!p.skip) p.skip = 0;
    if (p.seek === undefined) p.seek = null;
    if (!p.exp) p.exp = new Set();
    if (!p.fold) p.fold = 'all';
    if (!p.cost) p.cost = 'bench';
    if (p.start == null) p.start = 0;
    return p;
  }
  /** Kategorie funkcji jak w zakładce ELF (user, dsp, lib, harness, hal…). */
  function fnCats(elf) {
    if (elf._pcat) return elf._pcat;
    const m = new Map();
    try {
      for (const f of CL.ElfAn.classify(elf)) m.set(f.name, f.cat);
    } catch (e) {
      /* bez kategorii */
    }
    Object.defineProperty(elf, '_pcat', { value: m, enumerable: false });
    return m;
  }
  function codeMem(elf) {
    if (elf._pmem) return elf._pmem;
    const mem = CL.Machine.buildMemory(elf).mem;
    CL.Machine.loadSegments(elf, mem, true);
    Object.defineProperty(elf, '_pmem', { value: mem, enumerable: false });
    return mem;
  }
  /** Zakresy linii funkcji użytkownika: {plik: [{name, l0, l1}]}. */
  function userRanges(vv) {
    const out = {};
    for (const f of (vv && vv.files) || []) {
      if (!/\.(c|cc|cpp)$/i.test(f.name)) continue;
      try {
        const s = CL.C.scanTop(f.code);
        out[f.name] = s.funcs.map((fn) => ({
          name: fn.name,
          l0: fn.line,
          l1: (s.T[fn.close] && s.T[fn.close].line) || fn.line,
        }));
      } catch (e) {
        /* plik nie do sparsowania */
      }
    }
    return out;
  }
  /** Rozmiar instrukcji pod adresem (zakresy adresów kodu wstawionego). */
  const insSize = (mem, a) => {
    try {
      return mem.r16(a) >>> 11 >= 0x1d ? 4 : 2;
    } catch (e) {
      return 2;
    }
  };

  /**
   * Co można analizować: funkcje wykonane w zakresie pomiaru (b.stats) oraz kod wstawiony przez LTO/inline, czyli
   * instrukcje, które DWARF przypisuje innemu plikowi niż plik ich funkcji: funkcje użytkownika (zakres linii z
   * parsera C) i pliki CMSIS-DSP. Wynik jest zapamiętywany przy wpisie benchmarku.
   */
  function pipeTargets(m, b, vv) {
    if (b._ptg) return b._ptg;
    const elf = m.b.elf,
      st = b.stats || new Map(),
      cats = fnCats(elf),
      mem = codeMem(elf),
      ur = userRanges(vv);
    const self = new Map((b.profile || []).map((p) => [p.name, p.self]));
    const fns = new Map(),
      home = new Map(),
      groups = new Map();
    for (const [a, s] of st) {
      const f = ELF.funcAt(elf, a);
      if (!f) continue;
      let x = fns.get(f.name);
      if (!x) fns.set(f.name, (x = { f, cyc: 0 }));
      x.cyc += s.cyc;
      const lf = ELF.lineFor(elf, a);
      if (!lf) continue;
      const bf = baseF(lf.file);
      if (HARN_SRC.test(bf) || bf.startsWith('<') || !/\.(c|cc|cpp)$/i.test(bf)) continue;
      let h = home.get(f.name);
      if (h === undefined) {
        const hl = ELF.lineFor(elf, f.addr);
        home.set(f.name, (h = hl ? baseF(hl.file) : ''));
      }
      if (bf === h) continue;
      let key, name, label, l0, l1;
      if (ur[bf]) {
        const u = ur[bf].find((r) => lf.line >= r.l0 && lf.line <= r.l1);
        if (!u) continue;
        key = 'u:' + bf + ':' + u.name;
        name = u.name;
        l0 = u.l0;
        l1 = u.l1;
        label = `${u.name} — wstawiona (${bf}:${u.l0}–${u.l1})`;
      } else if (/cmsis[-_]?dsp/i.test(lf.file) || /^arm_\w+\.c$/.test(bf)) {
        key = 'c:' + bf;
        name = bf.replace(/\.\w+$/, '');
        label = `kod z ${bf} — wstawiony`;
      } else continue;
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { key, name, label, file: bf, l0, l1, addrs: [], cyc: 0, hosts: new Map() }));
      g.addrs.push(a);
      g.cyc += s.cyc;
      g.hosts.set(f.name, (g.hosts.get(f.name) || 0) + s.cyc);
    }
    const execBase = new Set([...fns.keys()].map((n) => ELF.baseName(n)));
    const list = [{ id: '', kind: 'all' }];
    const byId = new Map([['', list[0]]]);
    const fl = [...fns.values()]
      .map((x) => ({
        id: 'f:' + x.f.name,
        kind: 'fn',
        name: x.f.name,
        f: x.f,
        cyc: self.get(x.f.name) || 0,
        calls: (st.get(x.f.addr) || {}).n || 0,
        cat: cats.get(x.f.name) || 'unk',
      }))
      .sort((p, q) => q.cyc - p.cyc);
    const gl = [...groups.values()]
      .filter((g) => !(g.key.startsWith('u:') && execBase.has(g.name)))
      .map((g) => {
        const as = g.addrs.sort((p, q) => p - q),
          ranges = [];
        for (const a of as) {
          const e = a + insSize(mem, a);
          const r = ranges[ranges.length - 1];
          if (r && a <= r[1]) r[1] = Math.max(r[1], e);
          else ranges.push([a, e]);
        }
        const hosts = [...g.hosts.entries()].sort((p, q) => q[1] - p[1]).map((h) => h[0]);
        return Object.assign(g, {
          id: 'g:' + g.key,
          kind: 'grp',
          ranges,
          hosts,
          cat: g.key.startsWith('u:') ? 'user' : 'dsp',
        });
      })
      .sort((p, q) => q.cyc - p.cyc);
    for (const t of [...fl, ...gl]) {
      list.push(t);
      byId.set(t.id, t);
    }
    const benchFn = fl.find((t) => ELF.baseName(t.name) === b.name);
    const benchGrp = gl.find((g) => g.key.startsWith('u:') && g.name === b.name);
    const out = { list, byId, fl, gl, benchFn, benchGrp, cats };
    Object.defineProperty(b, '_ptg', { value: out, enumerable: false, configurable: true });
    return out;
  }
  /** Test „adres należy do kodu wstawionego” (zakresy posortowane). */
  function inRanges(ranges) {
    return (a) => {
      let lo = 0,
        hi = ranges.length - 1;
      while (lo <= hi) {
        const k = (lo + hi) >> 1;
        if (ranges[k][1] <= a) lo = k + 1;
        else if (ranges[k][0] > a) hi = k - 1;
        else return true;
      }
      return false;
    };
  }

  V.potok = (el) => {
    if (!S.results)
      return noResults(
        el,
        'Potok i przestoje',
        'Tu pojawi się podział cykli na wykonanie i przestoje potoku, instrukcja po instrukcji.',
      );
    const ks = keysOk();
    if (!ks.length)
      return (el.innerHTML = `<section class="band"><h1>Żaden build nie dał wyników</h1><p class="lede">Wszystkie buildy skończyły się błędem kompilacji albo wykonania. Szczegóły w zakładce <button class="lnk" data-go="porownanie">Porównanie</button>.</p></section>`);
    if (!S.pipe.key || !ks.includes(S.pipe.key))
      S.pipe = { key: ks.includes(S.sel) ? S.sel : ks[0], bench: S.benchIdx, start: 0, trace: null, func: null };
    const ps = pipeState();
    const m = M(ps.key);
    const benches = m.run.benches;
    if (!benches[ps.bench]) ps.bench = 0;
    const b = benches[ps.bench];
    const elf = m.b.elf;
    const vv = S.results.variants.find((v) => v.id === m.v.id);
    const TG = pipeTargets(m, b, vv);
    if (ps.tgt === null || !TG.byId.has(ps.tgt)) ps.tgt = b.scope === 'window' && TG.benchGrp ? TG.benchGrp.id : '';
    const tg = TG.byId.get(ps.tgt);
    const cats = TG.cats;
    const fnName = (a) => {
      const f = ELF.funcAt(elf, a);
      return f ? f.name : '';
    };
    const inSet = tg.kind === 'grp' ? inRanges(tg.ranges) : null;

    // ---- źródła C: pliki wariantu, testy, harness; pozostałe (CMSIS-DSP) czyta helper z dysku. Ścieżka DWARF bywa
    // względna (clang z LTO: third_party/CMSIS-DSP/…): wtedy szukamy pliku w katalogu CMSIS-DSP z /api/status.
    const own = {};
    if (vv) vv.files.forEach((f) => (own[f.name] = f.code));
    own['testy.c'] = S.results.tests;
    try {
      own['cl_main.c'] = S.manualMain || H.variantFiles(vv, S.bench, S.results.tests, null).files['cl_main.c'];
    } catch (e) {
      /* bez harnessu */
    }
    S.elfSrc = S.elfSrc || new Map();
    const srcFor = (path) => {
      const bf = baseF(path);
      if (own[bf] != null) return own[bf];
      const g = CL.ElfAn.findSource(S.elfSrc, path);
      if (g && baseF(g.key) === bf) return g.text;
      // buildy demo: użyte linie CMSIS-DSP i runtime są w danych demo (ścieżki z komputera, na którym je zbudowano)
      if (S.results.demo || !R.helper.online) {
        const d = R.demoSrc(path);
        if (d != null) return d;
      }
      if (!R.helper.online) return null;
      let abs = CL.ElfAn.normPath(path);
      if (!/^(\/|[A-Za-z]:)/.test(abs)) {
        const cm = R.helper.status && R.helper.status.cmsis;
        const k = abs.search(/(^|\/)CMSIS-DSP\//i);
        if (!cm || !cm.dir || k < 0) return null;
        abs = CL.ElfAn.normPath(cm.dir).replace(/\/+$/, '') + abs.slice(k).replace(/^\/?CMSIS-DSP/i, '');
      }
      if (!srcTried.has(abs)) {
        srcTried.add(abs);
        R.api('/api/fs/read', { path: abs, probe: true })
          .then((r) => {
            if (r.text == null) return; // pliku nie ma na tym komputerze
            S.elfSrc.set(abs, r.text);
            clearTimeout(potokSrcT);
            potokSrcT = setTimeout(() => S.tab === 'potok' && potokRedraw && potokRedraw(), 60);
          })
          .catch(() => {});
      }
      return null;
    };

    // ---- ślad
    const spec = () => {
      const s = { bench: b.id, run: b.repIndex || 0, scope: b.scope, nth: ps.nth, skip: ps.skip, seek: ps.seek };
      if (tg.kind === 'fn') s.fn = { addr: tg.f.addr, size: tg.f.size };
      else if (tg.kind === 'grp') s.ranges = tg.ranges;
      return s;
    };
    const tkey = [m.key, S.results.stamp, b.id, b.repIndex || 0, ps.tgt, ps.nth, ps.skip, ps.seek].join('|');
    const haveTrace = !!ps.trace && ps.tkey === tkey && ps.trace.n !== undefined;
    const foldCall = (a) => {
      const c = cats.get(fnName(a));
      return ps.fold === 'all' && c !== 'user' && c !== 'dsp';
    };
    const analysis = () => {
      const akey = tkey + '|' + ps.fold;
      if (ps.an && ps.akey === akey) return ps.an;
      ps.an = P.analyze(ps.trace, { foldCall });
      ps.akey = akey;
      ps.exp = new Set();
      return ps.an;
    };
    const lay = () => P.layout(analysis(), ps.fold !== 'none', ps.exp);

    // ---- opis zakresu (jedno zdanie)
    const callN = tg.kind === 'fn' ? tg.calls : 0;
    let desc;
    if (tg.kind === 'all')
      desc =
        b.scope === 'call'
          ? `Ślad mierzonego wywołania <code>${esc(b.name)}()</code> od pierwszej instrukcji do powrotu, razem z funkcjami, które wywołuje; wiersze „h” (wyszarzone) to ramka harnessu w oknie pomiaru: argumenty, BL i zapis wyniku, poza wynikiem.`
          : `Całe okno pomiaru (od CL_BENCH_BEGIN do CL_BENCH_END): ${TG.benchGrp ? `LTO wstawiło <code>${esc(b.name)}</code> do kodu harnessu, więc wynik obejmuje też przygotowanie argumentów i zapis wyniku. Wybierz „${esc(TG.benchGrp.name)} — wstawiona”, żeby zobaczyć sam kod funkcji.` : 'mierzony fragment nie jest osobnym wywołaniem funkcji o nazwie benchmarku.'}`;
    else if (tg.kind === 'fn')
      desc = `Ślad ${ps.nth}. wywołania <code>${esc(tg.name)}</code>${callN > 1 ? ` (z ${U.fmt(callN)} w pomiarze)` : ''} od wejścia do powrotu, z funkcjami, które wywołuje${tg.cat === 'dsp' ? ' (kod CMSIS-DSP z liniami C dzięki -g)' : ''}.`;
    else
      desc =
        tg.cat === 'user'
          ? `LTO wstawiło <code>${esc(tg.name)}</code> do <code>${esc(tg.hosts.join(', '))}</code>: ślad zaczyna się przy ${ps.nth}. wejściu w instrukcje, które DWARF przypisuje liniom ${tg.l0}–${tg.l1} pliku ${esc(tg.file)}, i biegnie do końca okna pomiaru; inne instrukcje są wyszarzone.`
          : `Kod z <code>${esc(tg.file)}</code> wstawiony do <code>${esc(tg.hosts.join(', '))}</code>: ślad od ${ps.nth}. wejścia w instrukcje z linii tego pliku do końca okna pomiaru; inne instrukcje są wyszarzone.`;

    // ---- wybór zakresu
    const catLbl = {
      user: 'Twój kod',
      dsp: 'CMSIS-DSP',
      lib: 'Biblioteki i runtime',
      harness: 'Harness',
      hal: 'Startup i HAL',
    };
    const optOf = (t) => {
      if (t.kind === 'all')
        return `<option value=""${ps.tgt === '' ? ' selected' : ''}>Cały pomiar: ${esc(b.scope === 'call' ? 'wywołanie ' + b.name + '()' : 'okno ' + b.name)} — ${U.fmt(b.cycles)} cykli</option>`;
      const cyc = t.cyc;
      const lbl =
        t.kind === 'fn'
          ? `${t.name} — ${U.fmt(cyc)} cykli własnych (${U.pct(cyc, b.cycles)})${t.calls > 1 ? `, ${nCalls(t.calls)}` : ''}`
          : `${t.label} — ${U.fmt(cyc)} cykli (${U.pct(cyc, b.cycles)})`;
      return `<option value="${esc(t.id)}"${t.id === ps.tgt ? ' selected' : ''}>${esc(lbl)}</option>`;
    };
    const groupsHtml = () => {
      let h = optOf(TG.list[0]);
      if (TG.gl.length)
        h += `<optgroup label="Kod wstawiony (LTO/inline, wg linii DWARF)">${TG.gl.map(optOf).join('')}</optgroup>`;
      for (const c of ['user', 'dsp', 'lib', 'hal', 'harness', 'mw', 'unk']) {
        const xs = TG.fl.filter((t) => t.cat === c);
        if (xs.length) h += `<optgroup label="${esc(catLbl[c] || 'Inne')}">${xs.map(optOf).join('')}</optgroup>`;
      }
      return h;
    };

    el.innerHTML = `<section class="band potok">${staleNote()}
    <div class="head2"><div><h1>Potok: ${nobr(esc(m.label))}</h1><p class="lede">${m.core.dual ? 'Model Cortex-M7: 6 etapów, dual-issue (instrukcje w parze oznaczone ∥), predykcja skoków.' : m.core.m55 ? 'Model Cortex-M55: 4 etapy (FPU i Helium: 5), pary instrukcji 16-bitowych (∥), Helium w taktach po 64 bity (wektor 128-bit = 2 takty), nakładanie się instrukcji wektorowych z różnych potoków, pętle LE/LETP bez kary po pierwszej iteracji.' : 'Model in-order ' + esc(m.core.name) + ' (' + m.core.stages + ' etapy).'} Najedź na komórkę, żeby zobaczyć, czemu instrukcja czekała.</p></div>
    <div class="row"><label class="fld">Build <select id="pkSel">${ks.map((k) => `<option value="${esc(k)}"${k === ps.key ? ' selected' : ''}>${esc(M(k).label)}</option>`).join('')}</select></label>
    ${benches.length > 1 ? `<label class="fld">Benchmark <select id="pbSel">${benches.map((x, i) => `<option value="${i}"${i === ps.bench ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}</div></div>
    <div class="panel ptarget"><h2>Co analizuję</h2>
      <div class="row"><label class="fld grow">Zakres <select id="ptSel">${groupsHtml()}</select></label>
      ${tg.kind !== 'all' ? `<div class="fld" role="group" aria-labelledby="pnLbl" data-tip="${tg.kind === 'fn' ? `Które wywołanie funkcji w oknie pomiaru pokazać${callN > 1 ? ` (1–${U.fmt(callN)})` : ''}. Dalsze wywołania wymagają przeliczenia programu do tego miejsca.` : 'Które wykonanie wstawionego kodu (kolejne wejście w jego instrukcje z funkcji, do której go wstawiono) w oknie pomiaru pokazać.'}"><span id="pnLbl">${tg.kind === 'fn' ? 'Wywołanie nr' : 'Wykonanie nr'}</span> <span class="row nowrap"><button class="btn sm" id="pnPrev" aria-label="Poprzednie"${ps.nth <= 1 ? ' disabled' : ''}>‹</button><input id="pnIn" type="number" min="1" aria-labelledby="pnLbl"${callN ? ` max="${callN}"` : ''} value="${ps.nth}"><button class="btn sm" id="pnNext" aria-label="Następne"${callN && ps.nth >= callN ? ' disabled' : ''}>›</button></span></div>` : ''}</div>
      <p class="pdesc">${desc}</p></div>
    <div id="pKpi"></div>
    <div class="panel" id="pDiagP"><div class="row between"><h2>Diagram potoku</h2><div class="row">
      <label class="fld" data-tip="Dopasowana: szerokość cyklu dobrana tak, żeby cała strona (${PIPE_ROWS} wierszy) zmieściła się bez przewijania w poziomie; przy wąskich komórkach bez liter F/D/E (szczegóły w podpowiedzi). Szczegółowa: stałe 22 px na cykl z literami, dłuższe fragmenty przewijasz w poziomie.">Oś czasu <select id="pZoom"><option value="fit"${ps.zoom !== 'wide' ? ' selected' : ''}>dopasowana do szerokości</option><option value="wide"${ps.zoom === 'wide' ? ' selected' : ''}>szczegółowa (22 px na cykl)</option></select></label>
      <label class="fld" data-tip="Środkowe iteracje pętli (od ${P.FOLD_MIN} iteracji) i wywołania funkcji bibliotecznych (np. programowy float, memset) jako jeden wiersz z podsumowaniem; „rozwiń” pokazuje instrukcje.">Zwijanie <select id="pFold"><option value="all"${ps.fold === 'all' ? ' selected' : ''}>pętle i wywołania bibliotek</option><option value="loops"${ps.fold === 'loops' ? ' selected' : ''}>tylko pętle</option><option value="none"${ps.fold === 'none' ? ' selected' : ''}>bez zwijania</option></select></label></div></div>
      <div class="row ptool"><button class="btn" id="pPrev" aria-label="Wcześniejsze wiersze">‹ wcześniej</button><button class="btn" id="pNext" aria-label="Późniejsze wiersze">później ›</button><span class="sep"></span><button class="btn" id="pLoopP">◂ pętla</button><button class="btn" id="pLoopN">pętla ▸</button><button class="btn" id="pCallN" data-tip="Następne wykonane wywołanie funkcji (BL/BLX) w śladzie">wywołanie ▸</button><button class="btn" id="pHot" data-tip="Instrukcja z największą sumą cykli przestojów i opróżnień w śladzie">najdroższe miejsce</button></div>
      <div class="pinfo" id="pInfo"></div>
      <div class="scroll pdiag" id="pdiag"></div>${P.reasonLegend()}
      <p class="note">F: pobranie, D: dekodowanie, E: wykonanie (×n: n cykli). Kreskowanie to przestój, kolor oznacza przyczynę. Ciemne pole za skokiem to ponowne napełnianie potoku (rdzeń ${esc(m.core.short)}: ${branchPText(m.core)}). F i D są rysowane w uproszczeniu. Oś czasu: cykle od początku śladu; po zwiniętym fragmencie zaczyna się od nowa. Kolumna „kod C”: linia z informacji DWARF, pokazana przy zmianie linii. Kliknij wiersz, żeby zobaczyć instrukcję w tabeli kosztu.</p></div>
    <div class="grid2">
      <div class="panel" id="pHeatP"><div class="row between"><h2>Deasemblacja i koszt</h2><div class="row"><label class="fld">Funkcja <select id="pfSel"></select></label>
        <label class="fld">Koszt z <select id="pcSel"><option value="bench"${ps.cost === 'bench' ? ' selected' : ''}>pomiaru (wszystkie wykonania)</option><option value="trace"${ps.cost === 'trace' ? ' selected' : ''}>tego śladu</option><option value="all"${ps.cost === 'all' ? ' selected' : ''}>całego programu</option></select></label></div></div>
        <p class="sub" id="pHeatSub"></p><div class="scroll tall" id="pheat"></div></div>
      <div class="panel"><h2>Profil pomiaru</h2><p class="sub">Cykle własne funkcji w zakresie pomiaru (${b.scope === 'call' ? 'mierzone wywołanie' : 'całe okno'}).</p><div id="pprof"></div>
        <h2 class="mt" id="preasH">Przestoje według przyczyny</h2><div id="preas"></div></div>
    </div>
  </section>`;

    // ---- KPI: pomiar i wybrany kod
    function drawKpi() {
      const reasons = Object.entries(b.reasons || {}).sort((x, y) => y[1] - x[1]);
      const samples =
        b.kind === 'samples'
          ? `<div class="kpi"><span>Pomiary (${U.fmt(b.reps)})</span><b>${U.fmt(b.avg, 0)}</b><small>średnio · min ${U.fmt(b.min)} · maks. ${U.fmt(b.max)}; diagram: pomiar z medianą (nr ${b.repIndex + 1})</small></div>`
          : b.kind === 'repeat'
            ? `<div class="kpi"><span>Powtórzenia (${U.fmt(b.reps)})</span><b>${U.fmt(b.cold)} → ${U.fmt(b.warm)}</b><small>zimny → rozgrzany; diagram: przebieg ${b.repIndex + 1} (najszybszy)</small></div>`
            : '';
      const ov = b.overhead || { cycles: 0, ins: 0 },
        wn = b.window || { cycles: b.cycles, ins: b.ins };
      const tr = haveTrace ? ps.trace : null;
      const sub = tr && tr.n && tg.kind !== 'all' ? selTotals().tot : null;
      const part = !!(tr && (tr.pos0 > 0 || tr.truncated));
      const subName = tg.kind === 'fn' ? `wybrane wywołanie ${tg.name} (${ps.nth}.)` : `kod wstawiony ${tg.name}`;
      // wybrany kod obejmuje (prawie) cały pomiar, np. funkcja wstawiona przez LTO: jeden rząd zamiast dwóch prawie
      // takich samych
      const same =
        sub &&
        !part &&
        Math.abs(sub.cycles - b.cycles) <= 0.02 * b.cycles &&
        Math.abs(sub.ins - b.ins) <= 0.02 * Math.max(1, b.ins);
      let html = `<h3 class="kh">Pomiar: ${esc(b.name)}${same ? ` <small class="muted" data-tip="${esc(`Liczby ${subName} różnią się od pomiaru o ${U.fmt(Math.abs(b.cycles - sub.cycles))} cykli i ${U.fmt(Math.abs(b.ins - sub.ins))} instrukcji, więc pokazujemy jeden rząd.`)}">= ${esc(subName)} (${U.pct(sub.cycles, b.cycles)} pomiaru)</small>` : ''}</h3><div class="kpis">
      <div class="kpi"><span>Cykle</span><b>${U.fmt(b.cycles)}</b><small>${U.fmtUs(b.cycles, m.mhz)} @ ${m.mhz} MHz · ${esc(m.core.short)}</small></div>
      <div class="kpi"><span>Instrukcje</span><b>${U.fmt(b.ins)}</b><small>CPI ${U.fmt(b.cycles / Math.max(1, b.ins), 2)} · IPC ${U.fmt(b.ins / Math.max(1, b.cycles), 2)}</small></div>
      <div class="kpi" data-tip="Suma przestojów według przyczyny, razem z karami za skoki i wejściem/wyjściem z przerwań. Tak samo liczy Analiza."><span>Przestoje</span><b>${U.pct(stallOf(b), b.cycles)}</b><small>${
        reasons
          .filter(([, v]) => v > 0)
          .slice(0, 2)
          .map(([k, v]) => esc(P.REASON_PL[k] || k) + ' ' + U.fmt(v))
          .join(' · ') || 'brak'
      }</small></div>
      <div class="kpi" data-tip="${esc(b.scope === 'call' ? 'Liczby obejmują samo wywołanie funkcji (od pierwszej instrukcji do powrotu). Narzut: instrukcje harnessu w oknie pomiaru (argumenty, BL, zapis wyniku), których wynik nie zawiera.' : 'W oknie pomiaru nie ma wywołania funkcji o nazwie benchmarku (LTO wstawiło ją do kodu harnessu albo własny harness mierzy fragment), więc liczy się całe okno.')}"><span>Zakres pomiaru</span><b>${b.scope === 'call' ? 'wywołanie' : 'całe okno'}</b><small>${b.scope === 'call' ? `narzut wywołania ${U.fmt(ov.cycles)} cykli (okno: ${U.fmt(wn.cycles)})` : `${U.fmt(wn.cycles)} cykli z argumentami i zapisem wyniku`}</small></div>
      ${samples || `<div class="kpi"><span>FPU</span><b>${U.pct(b.fpIns, b.ins)}</b><small>instrukcji to operacje FPU (${U.fmt(b.fpCycles)} cykli EX)</small></div>`}
    </div>`;
      if (sub && !same) {
        const t = sub;
        const rs = Object.entries(t.reasons).sort((x, y) => y[1] - x[1]);
        html += `<h3 class="kh">${tg.kind === 'fn' ? `Wybrane wywołanie: ${esc(tg.name)} (${ps.nth}.)` : `Kod wstawiony: ${esc(tg.name)}`}${part ? ' — tylko wczytany fragment śladu' : ''}</h3><div class="kpis sm">
        <div class="kpi"><span>Cykle${tg.kind === 'fn' ? ' wywołania' : ''}</span><b>${fmtC(t.cycles)}</b><small>${U.pct(t.cycles, b.cycles)} pomiaru${tg.kind === 'fn' ? ', z wywoływanymi funkcjami' : ', tylko instrukcje tego kodu'}</small></div>
        <div class="kpi"><span>Instrukcje</span><b>${U.fmt(t.ins)}</b><small>CPI ${U.fmt(t.cycles / Math.max(1, t.ins), 2)}</small></div>
        <div class="kpi" data-tip="Suma przestojów według przyczyny, razem z karami za skoki i wejściem/wyjściem z przerwań. Tak samo liczy Analiza."><span>Przestoje</span><b>${U.pct(stallOf(t), t.cycles)}</b><small>${
          rs
            .filter(([, v]) => v > 0)
            .slice(0, 2)
            .map(([k, v]) => esc(P.REASON_PL[k] || k) + ' ' + fmtC(v))
            .join(' · ') || 'brak'
        }</small></div>
        ${tg.kind === 'grp' ? `<div class="kpi" data-tip="Instrukcje tego kodu i funkcje, które wywołuje (BL z jego instrukcji), we wczytanym śladzie."><span>Z wywołaniami</span><b>${fmtC(selIncl())}</b><small>${U.pct(selIncl(), b.cycles)} pomiaru</small></div>` : ''}
        ${tg.kind === 'fn' ? `<div class="kpi"><span>W całym pomiarze</span><b>${U.fmt(tg.cyc)}</b><small>cykli własnych ${esc(tg.name)} we wszystkich wywołaniach (${U.fmt(tg.calls)}×)</small></div>` : ''}
      </div>`;
      }
      U.$('#pKpi', el).innerHTML = html;
    }
    let selCache = null;
    function selTotals() {
      if (selCache) return selCache;
      const tr = ps.trace;
      if (!inSet) return (selCache = P.traceStats(tr));
      // kod wstawiony: tylko wiersze z jego adresami
      const out = { stats: new Map(), tot: { cycles: 0, ins: 0, stall: 0, branch: 0, irq: 0, reasons: {} } };
      const B = tr;
      let lo = -1;
      const flush = (hi) => {
        if (lo < 0) return;
        const s = P.traceStats(B, lo, hi);
        for (const [a, x] of s.stats) out.stats.set(a, mergeStat(out.stats.get(a), x));
        for (const k of ['cycles', 'ins', 'stall', 'branch', 'irq']) out.tot[k] += s.tot[k];
        for (const k in s.tot.reasons) out.tot.reasons[k] = (out.tot.reasons[k] || 0) + s.tot.reasons[k];
        lo = -1;
      };
      for (let i = 0; i < B.n; i++) {
        const ok = !(B.fl[i] & 4) && inSet(B.a[i]);
        if (ok && lo < 0) lo = i;
        else if (!ok) flush(i);
      }
      flush(B.n);
      return (selCache = out);
    }
    /** Cykle kodu wstawionego razem z funkcjami wywoływanymi z jego instrukcji. */
    function selIncl() {
      if (selCache && selCache.incl != null) return selCache.incl;
      const B = ps.trace,
        an = analysis();
      const callAt = new Map(an.callInfo.map((c) => [c.i, c]));
      let sum = 0;
      for (let i = 0; i < B.n; i++) {
        if (B.fl[i] & 4 || !inSet(B.a[i])) continue;
        sum += B.c[i];
        const c = callAt.get(i);
        if (c && c.end >= c.j) {
          sum += an.cyc[c.end + 1] - an.cyc[c.j];
          i = c.end;
        }
      }
      selTotals().incl = sum;
      return sum;
    }
    function mergeStat(a, x) {
      if (!a) return x;
      a.n += x.n;
      a.cyc += x.cyc;
      a.stall += x.stall;
      a.br += x.br;
      a.pair += x.pair;
      for (const k in x.why) a.why[k] = (a.why[k] || 0) + x.why[k];
      return a;
    }

    // ---- diagram
    function drawDiagram() {
      const host = U.$('#pdiag', el),
        info = U.$('#pInfo', el);
      const btns = ['#pPrev', '#pNext', '#pLoopP', '#pLoopN', '#pCallN', '#pHot'].map((s) => U.$(s, el));
      if (!haveTrace) {
        host.innerHTML = `<div class="empty pbusy" role="status"><div class="pbar busy"><i></i></div>Liczę ślad potoku w tle…<small>Dalsze wywołanie albo fragment wymaga przeliczenia programu do tego miejsca (do kilku sekund). Reszta strony działa w tym czasie.</small></div>`;
        info.textContent = '';
        btns.forEach((x) => (x.disabled = true));
        return;
      }
      const tr = ps.trace;
      if (!tr.n) {
        host.innerHTML = `<div class="empty">${tr.error ? 'Nie udało się policzyć śladu: ' + esc(tr.error) : tr.started ? 'Ślad jest pusty.' : `W oknie pomiaru nie ma ${ps.nth}. wejścia w wybrany kod.`}</div>`;
        info.textContent = '';
        btns.forEach((x) => (x.disabled = true));
        return;
      }
      const an = analysis(),
        L = lay();
      ps.start = Math.max(0, Math.min(ps.start, L.n - 1));
      // oś czasu dopasowana: cała strona wierszy bez przewijania w poziomie (kolumny opisu węższe na laptopie)
      const hw = host.clientWidth - 2;
      const narrow = typeof matchMedia === 'function' && matchMedia('(max-width: 720px)').matches;
      P.diagram(host, tr, {
        start: ps.start,
        rows: PIPE_ROWS,
        elf,
        layout: L,
        an,
        src: srcFor,
        fnAt: fnName,
        inSet,
        hl: ps.hl,
        cCol: true,
        labelW: narrow ? 220 : hw >= 1500 ? 660 : 540,
        fitW: ps.zoom === 'wide' ? 0 : hw,
      });
      ps.drawW = hw;
      const p1 = Math.min(L.n, ps.start + PIPE_ROWS);
      const i0 = L.at(ps.start);
      const frag =
        tr.pos0 > 0 || tr.truncated
          ? ` · fragment: instrukcje ${U.fmt(tr.pos0 + 1)}–${U.fmt(tr.pos0 + tr.n)}${tr.truncated ? ' (dalej jest więcej)' : ''}`
          : tr.complete
            ? ' (cały zakres)'
            : '';
      info.innerHTML = `Wiersze ${U.fmt(ps.start + 1)}–${U.fmt(p1)} z ${U.fmt(L.n)} · ślad: ${U.fmt(tr.n)} wierszy${frag}${an.folds.length && ps.fold !== 'none' ? ` · zwinięte pętle: ${U.fmt(an.folds.filter((f) => !f.call).length)}, wywołania: ${U.fmt(an.folds.filter((f) => f.call).length)}` : ''} · ${U.fmt(ps.ms || 0)} ms${
        tr.pos0 > 0 ? ` <button class="lnk" id="pFragP">‹ poprzedni fragment</button>` : ''
      }${tr.truncated ? ` <button class="lnk" id="pFragN">następny fragment ›</button>` : ''}`;
      const [bPrev, bNext, bLP, bLN, bCN, bHot] = btns;
      const loops = [...new Set(an.runs.map((x) => x.start))].sort((x, y) => x - y);
      // punkt odniesienia nawigacji: zaznaczony wiersz, jeśli jest na tej stronie, inaczej pierwszy wiersz strony
      const iEnd = L.at(p1 - 1);
      const ref = ps.hl != null && ps.hl >= i0 && ps.hl <= iEnd ? ps.hl : i0;
      bPrev.disabled = ps.start <= 0;
      bNext.disabled = p1 >= L.n;
      bLP.disabled = P.nextOf(loops, ref, -1, L) < 0;
      bLN.disabled = P.nextOf(loops, ref, +1, L) < 0;
      bCN.disabled = P.nextOf(an.calls, ref, +1, L) < 0;
      bHot.disabled = !an.hot;
      bPrev.onclick = () => go(Math.max(0, ps.start - PIPE_ROWS));
      bNext.onclick = () => go(ps.start + PIPE_ROWS);
      bLP.onclick = () => reveal(P.nextOf(loops, ref, -1, L), 1);
      bLN.onclick = () => reveal(P.nextOf(loops, ref, +1, L), 1);
      bCN.onclick = () => reveal(P.nextOf(an.calls, ref, +1, L), 1);
      bHot.onclick = () => an.hot && reveal(an.hot.i, 4);
      const fp = U.$('#pFragP', el),
        fn = U.$('#pFragN', el);
      if (fp) fp.onclick = () => fragment(Math.max(0, tr.pos0 - R.TRACE_LIMIT));
      if (fn) fn.onclick = () => fragment(tr.pos0 + tr.n);
    }
    function go(pos) {
      ps.start = pos;
      drawDiagram();
    }
    /** Pokazuje wiersz śladu i (rozwija zwinięcia, które go ukrywają) z `ctx` wierszami kontekstu nad nim. */
    function reveal(i, ctx) {
      if (i < 0) return;
      const an = analysis();
      for (const id of P.foldsHiding(an, i)) ps.exp.add(id);
      const L = lay();
      ps.start = Math.max(0, P.posOf(L, i).pos - (ctx || 0));
      ps.hl = i;
      drawDiagram();
    }
    function fragment(skip) {
      ps.skip = skip;
      ps.seek = null;
      ps.start = 0;
      ps.hl = null;
      A.render();
    }
    /** Dwuklik w tabeli kosztu: pierwsze wykonanie adresu w śladzie albo nowy ślad od tego adresu. */
    function goAddr(a) {
      ps.sel = a;
      const tr = haveTrace ? ps.trace : null;
      const i = tr ? P.firstAt(tr, a, 0) : -1;
      if (i >= 0) {
        reveal(i, 3);
        U.$('#pdiag', el).scrollIntoView({ block: 'nearest' });
        drawHeat();
        return;
      }
      ps.prevReq = { skip: ps.skip, seek: ps.seek };
      ps.skip = 0;
      ps.seek = a;
      ps.start = 0;
      ps.hl = 0;
      ps.focus = true;
      A.render();
    }

    // ---- deasemblacja i koszt
    const heatItems = TG.list.filter((t) => t.kind !== 'all');
    if (!ps.func || !heatItems.some((t) => t.id === ps.func)) {
      ps.func =
        tg.kind !== 'all'
          ? tg.id
          : (TG.benchFn && b.scope === 'call' && TG.benchFn.id) ||
            (TG.benchGrp && TG.benchGrp.id) ||
            (TG.fl.find((t) => t.cat === 'user') || TG.fl[0] || {}).id ||
            null;
    }
    function drawHeat() {
      const sel = U.$('#pfSel', el);
      sel.innerHTML = heatItems
        .map(
          (t) =>
            `<option value="${esc(t.id)}"${t.id === ps.func ? ' selected' : ''}>${esc(t.kind === 'fn' ? t.name : t.label)}</option>`,
        )
        .join('');
      const it = TG.byId.get(ps.func);
      let fn = null,
        only = null;
      if (it && it.kind === 'fn') fn = it.f;
      else if (it && it.kind === 'grp') {
        fn = elf.funcs.find((f) => f.name === it.hosts[0]);
        only = inRanges(it.ranges);
      }
      const tr = haveTrace ? ps.trace : null;
      let stats, sub;
      if (ps.cost === 'trace' && tr) {
        stats = (inSet ? selTotals() : P.traceStats(tr)).stats;
        sub = 'Koszt z wczytanego śladu (wybrane wywołanie / fragment).';
      } else if (ps.cost === 'all') {
        stats = m.run.stats;
        sub = 'Koszt w całym programie: start, kopiowanie danych, pomiary, testy i wypisywanie wyjść.';
      } else {
        stats = b.stats || m.run.stats;
        sub = `Koszt w zakresie pomiaru (${b.scope === 'call' ? 'mierzone wywołanie' : 'okno pomiaru'}), wszystkie wykonania.`;
      }
      U.$('#pHeatSub', el).textContent =
        sub +
        ' Kolorowa część paska to przestoje, ↺ — początek pętli. Dwuklik na wierszu pokazuje jego pierwsze wykonanie w diagramie.';
      P.heat(U.$('#pheat', el), elf, stats, fn, own, {
        mem: codeMem(elf),
        isa: CL.Thumb.isaOf(m.core),
        src: srcFor,
        only,
        sel: ps.sel,
        dbl: true,
      });
      if (ps.sel != null) {
        const row = U.$(`.hrow[data-a="${ps.sel >>> 0}"]`, el);
        const box = U.$('#pheat', el);
        if (row && box) box.scrollTop = Math.max(0, row.offsetTop - box.offsetTop - 80);
      }
    }

    // ---- profil i przyczyny
    function drawSide() {
      const prof = b.profile || [];
      const pmax = Math.max(1, ...prof.map((p) => p.self));
      Ch.bars(
        U.$('#pprof', el),
        prof.slice(0, 10).map((p) => ({
          label: p.name,
          segs: [
            {
              v: p.self,
              color:
                cats.get(p.name) === 'user' ? 'var(--rose)' : cats.get(p.name) === 'dsp' ? 'var(--s3)' : 'var(--dusk)',
              tip: esc(p.name) + ': ' + U.fmt(p.self) + ' cykli',
            },
          ],
          val: U.pct(p.self, b.cycles),
        })),
        { max: pmax },
      );
      const useSel = tg.kind !== 'all' && haveTrace && ps.trace.n;
      const rs = Object.entries(useSel ? selTotals().tot.reasons : b.reasons || {}).sort((x, y) => y[1] - x[1]);
      U.$('#preasH', el).textContent = useSel
        ? 'Przestoje według przyczyny: wybrany kod'
        : 'Przestoje według przyczyny: pomiar';
      Ch.bars(
        U.$('#preas', el),
        rs.map(([k, v]) => ({
          label: P.REASON_PL[k] || k,
          segs: [{ v, color: P.REASON_COL[k] || 'var(--s7)' }],
          val: fmtC(v),
        })),
        {},
      );
      if (!rs.length) U.$('#preas', el).innerHTML = '<p class="muted">Brak przestojów: potok płynie bez przerw.</p>';
    }

    drawKpi();
    drawDiagram();
    drawHeat();
    drawSide();
    potokRedraw = () => {
      if (!el.isConnected) return;
      drawDiagram();
      drawHeat();
    };

    // ---- zdarzenia
    U.$('#pkSel', el).onchange = (e) => {
      S.pipe = { key: e.target.value, bench: 0, start: 0, trace: null, func: null };
      S.sel = e.target.value;
      A.render();
    };
    if (U.$('#pbSel', el))
      U.$('#pbSel', el).onchange = (e) => {
        S.pipe = { key: ps.key, bench: +e.target.value, start: 0, trace: null, func: null };
        A.render();
      };
    const newSpan = () => {
      ps.skip = 0;
      ps.seek = null;
      ps.start = 0;
      ps.hl = null;
      ps.func = null;
      A.render();
    };
    U.$('#ptSel', el).onchange = (e) => {
      ps.tgt = e.target.value;
      ps.nth = 1;
      newSpan();
    };
    const setNth = (n) => {
      ps.nth = Math.max(1, callN ? Math.min(callN, n) : n);
      newSpan();
    };
    if (U.$('#pnIn', el)) {
      U.$('#pnIn', el).onchange = (e) => setNth(+e.target.value || 1);
      U.$('#pnPrev', el).onclick = () => setNth(ps.nth - 1);
      U.$('#pnNext', el).onclick = () => setNth(ps.nth + 1);
    }
    U.$('#pFold', el).onchange = (e) => {
      ps.fold = e.target.value;
      ps.start = 0;
      drawDiagram();
    };
    U.$('#pZoom', el).onchange = (e) => {
      ps.zoom = e.target.value;
      drawDiagram();
    };
    U.$('#pfSel', el).onchange = (e) => {
      ps.func = e.target.value;
      drawHeat();
    };
    U.$('#pcSel', el).onchange = (e) => {
      ps.cost = e.target.value;
      drawHeat();
    };
    const diag = U.$('#pdiag', el);
    diag.onclick = (e) => {
      const t = e.target.closest('[data-fold-t]');
      if (t) {
        const id = +t.dataset.foldT;
        if (ps.exp.has(id)) ps.exp.delete(id);
        else ps.exp.add(id);
        drawDiagram();
        return;
      }
      const row = e.target.closest('.pr[data-i]');
      if (!row || row.classList.contains('fold') || !haveTrace) return;
      const i = +row.dataset.i;
      const a = ps.trace.a[i];
      if (ps.trace.fl[i] & 4) return;
      ps.hl = i;
      ps.sel = a;
      const owner =
        heatItems.find((t) => t.kind === 'grp' && inRanges(t.ranges)(a) && t.id === ps.func) ||
        heatItems.find((t) => t.kind === 'fn' && a >= t.f.addr && a < t.f.addr + t.f.size);
      if (owner) ps.func = owner.id;
      U.$$('.pr.hl', diag).forEach((r) => r.classList.remove('hl'));
      row.classList.add('hl');
      drawHeat();
    };
    U.$('#pheat', el).ondblclick = (e) => {
      const row = e.target.closest('.hrow[data-a]');
      if (row) goAddr(+row.dataset.a);
    };

    // ---- ślad na żądanie: najpierw widok z „Liczę ślad…”, potem obliczenie w wątku roboczym (interfejs działa dalej)
    // i ponowny rysunek; wynik nieaktualnego żądania (zmiana zakresu w trakcie) jest pomijany
    if (!haveTrace && ps.busy !== tkey) {
      ps.busy = tkey;
      R.traceSpanAsync(elf, m.core, spec(), m.b.bytes, m.key + '|' + S.results.stamp).then((r) => {
        if (r.stale || ps.busy !== tkey) return;
        ps.busy = null;
        if (S.pipe !== ps) return;
        if (r.trace && !r.trace.n && ps.seek != null && ps.prevReq) {
          // adres nie wykonał się w wybranym zakresie: wracamy do poprzedniego śladu
          U.toast('Ten adres nie wykonuje się w wybranym zakresie śladu.', 'warn');
          Object.assign(ps, ps.prevReq, { prevReq: null, hl: null });
          if (S.tab === 'potok') A.render();
          return;
        }
        ps.prevReq = null;
        ps.trace = r.trace || { n: 0, error: r.error || null };
        ps.tkey = tkey;
        ps.ms = Math.round(r.ms);
        ps.an = null;
        if (S.tab !== 'potok') return;
        A.render();
        if (ps.focus) {
          ps.focus = false;
          const d = U.$('#pdiag');
          if (d) d.scrollIntoView({ block: 'nearest' });
        }
      });
    }
  };

  // =================================================================== TESTY
  V.testy = (el) => {
    if (!S.results)
      return noResults(
        el,
        'Testy i zgodność wyników',
        'Tu pojawi się wynik każdego testu w każdej konfiguracji kompilatora i rdzenia.',
      );
    const O = CL.Outputs;
    const keys = S.results.order.filter((k) => M(k));
    const okKeys = keys.filter((k) => M(k).ok);
    const names = [...new Set(okKeys.flatMap((k) => M(k).run.tests.map((t) => t.name)))];
    const failing = okKeys.filter((k) => M(k).tPass < M(k).tTot);
    const outSum = O && O.summary();
    const outHead = outSum && O.headline(outSum, okKeys.length);
    const outRows = outSum && !outSum.empty ? outSum.rows : [];
    const chk = outSum ? outSum.checks : { rows: [], cells: new Map() };
    const header = failing.length
      ? `${U.ofBuilds(failing.length, okKeys.length)} ${U.plw(failing.length, 'nie przechodzi', 'nie przechodzą', 'nie przechodzi')} wszystkich testów`
      : outHead && outHead.level
        ? outHead.text
        : names.length
          ? `Wszystkie testy przechodzą ${U.inAllBuilds(okKeys.length)}${outRows.length ? ', wyniki zgodne' : ''}`
          : outRows.length
            ? `Wyniki zgodne ${U.inAllBuilds(okKeys.length)}, bez pisania testów`
            : 'Brak testów i obserwowanych wyjść';
    const groups = S.results.variants.map((v) => ({ v, ks: keys.filter((k) => k.startsWith(v.id + '|')) }));
    const ncol = groups.reduce((n, g) => n + g.ks.length, 0);
    const cell = (k, name) => {
      const m = M(k);
      if (!m.ok) return '<td class="c na">—</td>';
      const t = m.run.tests.find((x) => x.name === name);
      if (!t) return '<td class="c na">·</td>';
      return `<td class="c ${t.pass ? 'pass' : 'fail'}" data-cell="${esc(k)}" data-t="${esc(name)}" data-tip="${esc((t.pass ? '✓ przechodzi' : '✗ nie przechodzi') + ' · ' + U.fmt(t.cycles) + ' cykli')}">${t.pass ? '✓' : '✗'}</td>`;
    };
    const outCell = (k, i) => {
      const m = M(k);
      if (!m.ok) return '<td class="c na">—</td>';
      const x = outSum.cells.get(k) && outSum.cells.get(k).row.get(i);
      if (!x) return '<td class="c na" data-tip="tego wyjścia nie ma w buildzie">·</td>';
      return `<td class="c ${O.cellCls(x)}" data-out="${esc(k)}" data-row="${i}" data-tip="${esc(O.cellTip(x, outSum.rows[i]) + '<br>kliknij: wartości w zakładce Wyjścia')}">${O.sym(x)}</td>`;
    };
    const totCell = (k) => {
      const m = M(k);
      if (!m.ok) return '<td class="c na">—</td>';
      const x = outSum && outSum.cells.get(k);
      if (!x || outSum.empty) return '<td class="c na" data-tip="brak wyjść do porównania">·</td>';
      if (k === outSum.ref) return '<td class="c na refc" data-tip="build referencyjny">ref</td>';
      const lv = O.OC[x.cls].level;
      return `<td class="c ${lv === 2 ? 'fail' : lv === 1 ? 'warn' : 'pass'}" data-out="${esc(k)}" data-tip="${esc(O.OC[x.cls].label + '<br>kliknij: wartości w zakładce Wyjścia')}">${O.OC[x.cls].sym}</td>`;
    };
    const LIM = 60;
    const sec = (t, sub) =>
      `<tr class="sec"><th class="tn" colspan="${ncol + 1}">${t}${sub ? ` <small>${sub}</small>` : ''}</th></tr>`;
    const chkRows = chk.rows.map((r, i) => ({ r, i })).sort((a, b) => a.r.order - b.r.order);
    el.innerHTML = `<section class="band">${staleNote()}
    <div class="head2"><div><h1>${esc(header)}</h1><p class="lede">Wyniki każdego buildu porównuję z buildem referencyjnym, a testy z pliku testy.c sprawdzam w każdym buildzie osobno.${outHead && outHead.level ? ` <button class="lnk" data-go="wyjscia">Szczegóły i podgląd wartości</button>` : ''}</p>
    ${howTo(`<p>Każdy build działa w emulatorze. Wyniki mierzonej funkcji w każdym zestawie danych są porównywane z buildem referencyjnym zawsze, bez pisania testów: liczby całkowite dokładnie, float z tolerancją ustawioną w „Co mierzymy” (pod nazwą wyjścia). Testy <code>TEST(…)</code> z pliku testy.c są dodatkiem.</p>
      <ul class="symkey"><li><b>=</b> identyczne bity</li><li><b>≈</b> różnica w tolerancji</li><li><b>≉</b> float poza tolerancją</li><li><b>≠</b> inne wartości</li><li><b>✗</b> brak wyjścia</li><li><b>—</b> build się nie skompilował albo nie wykonał</li></ul>`)}</div>
    <label class="fld" data-tip="Build, z którym porównujemy wszystkie pozostałe.">Referencja <select id="refSel">${okKeys.map((k) => `<option value="${esc(k)}"${outSum && k === outSum.ref ? ' selected' : ''}>${esc(M(k).label)}</option>`).join('')}</select></label></div>
    <div class="panel"><div class="scroll"><table class="tmx"><thead><tr><th rowspan="2">sprawdzenie</th>${groups.map((g, i) => `<th colspan="${g.ks.length}" class="vg" style="--c:${SER[i % 8]}">${esc(g.v.id)} · ${esc(g.v.name)}</th>`).join('')}</tr>
      <tr>${groups.map((g) => g.ks.map((k) => `<th class="cfg"><span>${esc(M(k).c.label)}</span></th>`).join('')).join('')}</tr></thead>
      <tbody>${names.length ? sec('Testy z testy.c') + names.map((n) => `<tr><th class="tn">${esc(n)}</th>${groups.map((g) => g.ks.map((k) => cell(k, n)).join('')).join('')}</tr>`).join('') : ''}
      ${
        outRows.length
          ? sec('Wyjścia vs referencja', 'każde wyjście w każdym zestawie danych; pod nazwą kryterium') +
            outRows
              .slice(0, LIM)
              .map(
                (r, i) =>
                  `<tr><th class="tn">${esc(O.rowLabel(r))}${r.kind === 'out' ? `<small class="crit">${esc(O.tolText(r.tol))}</small>` : ''}</th>${groups.map((g) => g.ks.map((k) => outCell(k, i)).join('')).join('')}</tr>`,
              )
              .join('') +
            (outRows.length > LIM
              ? `<tr><th class="tn muted" colspan="${ncol + 1}">… i ${outRows.length - LIM} kolejnych w zakładce Wyjścia</th></tr>`
              : '')
          : ''
      }
      ${chkRows.length ? sec('Oczekiwane wartości i funkcja referencyjna', 'w każdym buildzie osobno') + chkRows.map(({ r, i }) => `<tr><th class="tn">${esc(O.checkLabel(r))}</th>${groups.map((g) => g.ks.map((k) => (M(k).ok ? O.checkCell(outSum, k, i) : '<td class="c na">—</td>')).join('')).join('')}</tr>`).join('') : ''}
      <tr class="outs"><th class="tn">wszystkie wyjścia</th>${groups.map((g) => g.ks.map(totCell).join('')).join('')}</tr></tbody></table></div>
      <p class="note">Kliknij komórkę testu, żeby zobaczyć sprawdzenia i zapisy „z zewnątrz”, a komórkę wyjścia, żeby zobaczyć wartości.</p></div>
    ${names.length ? `<div class="panel" id="tdet"${S.tsel && M(S.tsel.k) ? '' : ' hidden'}>${testDetail()}</div>` : ''}
    ${benchKindPanel(okKeys)}
  </section>`;
    U.$('#refSel', el).onchange = (e) => {
      S.ref = e.target.value;
      A.render();
    };
    U.$$('[data-cell]', el).forEach(
      (td) =>
        (td.onclick = () => {
          S.tsel = { k: td.dataset.cell, t: td.dataset.t };
          // panel szczegółów pojawia się dopiero po wyborze komórki (wcześniej wskazówka jest pod tabelą)
          const d = U.$('#tdet');
          d.innerHTML = testDetail();
          d.hidden = false;
          d.scrollIntoView({ block: 'nearest' });
        }),
    );
    U.$$('[data-out]', el).forEach(
      (td) =>
        (td.onclick = () => {
          let row = td.dataset.row != null ? +td.dataset.row : null;
          if (row == null) {
            const x = outSum.cells.get(td.dataset.out);
            const bad = [...x.row].find(([, y]) => y.cls !== 'same' && y.cls !== 'skip');
            row = bad ? bad[0] : 0;
          }
          S.outSel = { key: td.dataset.out, row };
          A.setTab('wyjscia');
        }),
    );
  };
  /** Jak powstał wynik pomiaru w każdym buildzie: jeden pomiar, powtórzenia (zimny → rozgrzany) albo próbki. */
  function benchKindPanel(okKeys) {
    const ms = okKeys.map(M).filter((m) => m.bench);
    if (!ms.length) return '';
    const kinds = new Set(ms.map((m) => m.bench.kind || 'single'));
    const KIND = {
      single: ['1 pomiar', 'Jedno wywołanie zmierzone raz.'],
      repeat: [
        'powtórzenia',
        'To samo wywołanie na tych samych danych: pierwszy pomiar to zimny potok i cache, wynikiem jest najszybszy z kolejnych.',
      ],
      samples: [
        'różne dane',
        'Pomiary różnią się liczbą instrukcji (inne dane albo własna pętla w harnessie): wynikiem jest mediana, obok min, średnia i max.',
      ],
    };
    const many = kinds.has('repeat') || kinds.has('samples');
    // jeden pomiar w każdym buildzie: tabela powtórzyłaby tylko kolumnę cykli z Porównania, wystarczy zdanie
    if (!many)
      return `<div class="panel"><h2>Pomiar czasu</h2><p class="sub mb0">Każdy build mierzy benchmark „${esc(ms[0].bench.name)}” raz: jedno wywołanie, wynik w cyklach trafia do Porównania i Potoku. Zimny i rozgrzany potok albo medianę z zestawów danych ustawisz w <button class="lnk" data-go="kod">Kod</button> → Co mierzymy → Zaawansowane.</p></div>`;
    // kolumna „pomiar” tylko, gdy buildy mierzą różnie (przy jednym rodzaju mówi to opis nad tabelą)
    const mixed = kinds.size > 1;
    return `<div class="panel"><h2>Pomiar czasu w każdym buildzie</h2><p class="sub">Benchmark „${esc(ms[0].bench.name)}”. ${[...kinds].map((k) => `<b>${KIND[k][0]}</b>: ${esc(KIND[k][1])}`).join(' ')}${many ? '' : ' Kilka pomiarów (zimny i rozgrzany potok, mediana z zestawów danych) ustawisz w Kod → Co mierzymy → Zaawansowane.'}</p>
    <div class="scroll"><table class="tbl"><thead><tr><th>build</th>${mixed ? '<th>pomiar</th>' : ''}<th class="n" data-tip="Liczba, która trafia do porównań (Porównanie, Potok).">wynik [cykle]</th>${many ? '<th class="n" data-tip="Pierwszy pomiar: pusty potok, zimne cache i predyktor skoków.">pierwszy (zimny)</th><th class="n">min</th><th class="n">średnio</th><th class="n">max</th><th class="n">pomiarów</th>' : ''}</tr></thead><tbody>${ms
      .map((m) => {
        const b = m.bench,
          k = b.kind || 'single';
        return `<tr><td>${esc(m.label)}</td>${mixed ? `<td data-tip="${esc(KIND[k][1])}">${KIND[k][0]}${k === 'repeat' ? ' <span class="muted">najszybszy rozgrzany</span>' : k === 'samples' ? ' <span class="muted">mediana</span>' : ''}</td>` : ''}<td class="n"><b>${U.fmt(b.cycles)}</b></td>${many ? (k === 'single' ? '<td class="n">—</td><td class="n">—</td><td class="n">—</td><td class="n">—</td><td class="n">1</td>' : `<td class="n">${U.fmt(b.cold)}</td><td class="n">${U.fmt(b.min)}</td><td class="n">${U.fmt(b.avg, 0)}</td><td class="n">${U.fmt(b.max)}</td><td class="n">${b.reps}</td>`) : ''}</tr>`;
      })
      .join('')}</tbody></table></div></div>`;
  }
  function testDetail() {
    const ts = S.tsel;
    if (!ts || !M(ts.k))
      return '<p class="muted">Szczegóły testu: kliknij ✓ albo ✗ w tabeli powyżej, a zobaczysz tu sprawdzenia <code>EXPECT_*</code> tego testu w wybranym buildzie (linia, wartość, oczekiwana, tolerancja).</p>';
    const m = M(ts.k);
    const t = m.run.tests.find((x) => x.name === ts.t);
    if (!t) return '';
    const ext = m.run.ext;
    return `<h2>${t.pass ? '✓' : '✗'} ${esc(t.name)} — ${esc(m.label)}</h2><p class="muted">${U.fmt(t.cycles)} cykli (z narzutem raportowania)</p>
  ${ext.length ? `<div class="callout ${ext.some((e) => !e.ok) ? 'bad' : ''}">${ext.map((e) => (e.ok ? `SIM_EXTERNAL_WRITE: <code>${esc(e.name)}</code> = ${e.value} (zapisano pod 0x${(e.addr >>> 0).toString(16)})` : `<b>SIM_EXTERNAL_WRITE("${esc(e.name)}")</b>: ${esc(e.msg)}`)).join('<br>')}</div>` : ''}
  <div class="scroll"><table class="tbl"><thead><tr><th></th><th>linia</th><th>sprawdzenie</th><th class="n">wartość</th><th class="n">oczekiwana</th><th class="n">tolerancja</th></tr></thead><tbody>${t.checks.map((c) => `<tr class="${c.pass ? '' : 'fail'}"><td>${c.pass ? '✓' : '✗'}</td><td>${c.line}</td><td><code>${esc(c.expr)}</code></td><td class="n">${fmtVal(c.kind === 5 ? (c.pass ? 'wszystkie OK' : c.bad + ' złych, pierwszy #' + c.idx) : c.a)}</td><td class="n">${c.kind === 5 ? '' : fmtVal(c.b)}</td><td class="n">${c.tol != null ? fmtVal(c.tol) : ''}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function fmtVal(v) {
    if (typeof v === 'string') return esc(v);
    if (Number.isInteger(v)) return U.fmt(v);
    return esc(Number(v).toPrecision(8));
  }

  // =================================================================== klawiatura: klikalne wiersze i punkty
  /** Klikalne wiersze tabel (ranking, buildy, pliki ELF), wiersze wykresów słupkowych i punkty wykresu rozrzutu.
   *  Jedna grupa (rodzeństwo w DOM) to jedno miejsce w kolejności Tab (wybrany wiersz albo pierwszy); strzałki,
   *  Home i End przenoszą fokus w grupie, Enter i Spacja działają jak kliknięcie. */
  const KB_ROWS =
    'tr[data-row], tr[data-k], .br[data-key]:not([data-key=""]), .pt[data-key], td[data-cell], td[data-out]';
  function kbPrep(root) {
    const groups = new Map();
    for (const r of root.querySelectorAll(KB_ROWS)) {
      const g = groups.get(r.parentNode) || [];
      g.push(r);
      groups.set(r.parentNode, g);
    }
    for (const rows of groups.values()) {
      if (rows.some((r) => r.hasAttribute('tabindex'))) continue;
      const cur = rows.find((r) => r.classList.contains('sel')) || rows[0];
      for (const r of rows) {
        r.setAttribute('tabindex', r === cur ? '0' : '-1');
        if (r.tagName === 'g' && !r.hasAttribute('role')) r.setAttribute('role', 'button');
        if (r.tagName === 'g' && !r.hasAttribute('aria-label')) {
          const t = (r.getAttribute('data-tip') || r.getAttribute('data-key') || '').replace(/<[^>]+>/g, ' ');
          r.setAttribute('aria-label', t.replace(/\s+/g, ' ').trim());
        }
      }
    }
  }
  const kbKeyOf = (x) =>
    x.tagName +
    ['data-k', 'data-row', 'data-key', 'data-cell', 'data-t', 'data-out'].map((a) => x.getAttribute(a)).join('|');
  function kbKey(e) {
    const r = e.target;
    if (!r || !r.matches || !r.matches(KB_ROWS) || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      // kliknięcie zwykle rysuje zakładkę od nowa: fokus wraca na ten sam wiersz (te same klucze), jeśli zakładka
      // się nie zmieniła
      const key = kbKeyOf(r),
        tab = S.tab;
      if (typeof r.click === 'function') r.click();
      else r.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); // punkt wykresu (SVG)
      if (!r.isConnected)
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const view = document.getElementById('view');
            if (!view || S.tab !== tab) return;
            const to = [...view.querySelectorAll(KB_ROWS)].find((x) => kbKeyOf(x) === key);
            if (to) {
              kbPrep(view);
              to.focus();
            }
          }),
        );
      return;
    }
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, Home: -1e9, End: 1e9 }[e.key];
    if (!step) return;
    const rows = [...r.parentNode.children].filter((x) => x.matches(KB_ROWS));
    const i = rows.indexOf(r);
    const to = rows[Math.max(0, Math.min(rows.length - 1, i + step))];
    if (!to || to === r) return;
    e.preventDefault();
    r.setAttribute('tabindex', '-1');
    to.setAttribute('tabindex', '0');
    to.focus();
  }
  if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
    const view = document.getElementById('view');
    if (view) {
      let pend = false;
      new MutationObserver(() => {
        if (pend) return;
        pend = true;
        requestAnimationFrame(() => {
          pend = false;
          kbPrep(view);
        });
      }).observe(view, { childList: true, subtree: true });
      view.addEventListener('keydown', kbKey);
    }
  }

  CL.Views = V;
  CL.ViewsHelpers = { M, keysOk, save, esc, nobr, vIndex, errExcerpt, emptyState, howTo, kbPrep, KB_ROWS, staleNote };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
