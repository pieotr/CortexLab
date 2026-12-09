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
  const SER = Ch.SERIES;
  const vIndex = (id) =>
    Math.max(
      0,
      (S.results ? S.results.variants : S.variants).findIndex((v) => v.id === id),
    );
  let saveT = null;
  const save = () => {
    clearTimeout(saveT);
    saveT = setTimeout(A.persist, 400);
  };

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
      stall: bench ? bench.stall + bench.branch : null,
      flash: b.size ? b.size.flash : null,
      ram: b.size ? b.size.ram : null,
      tPass: t.filter((x) => x.pass).length,
      tTot: t.length,
      label: `${v.id} · ${c.label}`,
    };
  }
  function keysOk() {
    return S.results
      ? S.results.order.filter((k) => {
          const m = M(k);
          return m && m.ok && m.cyc != null;
        })
      : [];
  }
  function benchNames() {
    const k = keysOk()[0];
    const m = k && M(k);
    return m ? m.run.benches.map((b) => b.name) : [];
  }
  function noResults(el, what) {
    el.innerHTML = `<div class="band"><div class="emptybig"><h2>${esc(what)}</h2><p>Najpierw uruchom porównanie w zakładce <button class="lnk" data-go="kod">Kod</button> (Ctrl+Enter).</p></div></div>`;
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
  V.kod = (el) => {
    const vv = S.variants[S.av] || S.variants[0];
    const ex = EX.byId(S.exId);
    const scan = (() => {
      try {
        return vv.files.map((f) => ({ f, s: CL.C.scanTop(f.code) }));
      } catch (e) {
        return [];
      }
    })();
    const funcs = scan.flatMap((x) => x.s.funcs.filter((fn) => !fn.isStatic && fn.name !== 'main'));
    const call = (S.bench.calls || [])[0] || null;
    const pristine = A.isPristine();
    el.innerHTML = `
  <section class="band ws">
    ${CL.Projects ? CL.Projects.barHtml() : ''}
    <div class="ws-head">
      <div><h1>${esc(ex && pristine ? ex.title : CL.Projects ? CL.Projects.name() : 'Twój kod')}</h1>
      <p class="lede">${ex && pristine ? esc(ex.blurb) : `${ex ? `Na bazie przykładu „${esc(ex.title)}”. ` : ''}Wklej funkcję albo kilka, zaimportuj pliki .c/.h (przycisk „importuj” albo przeciągnij je na edytor), dodaj warianty i uruchom porównanie konfiguracji kompilatora.`}</p></div>
      <label class="fld expick">Przykład <select id="exSel">${EX.list.map((e) => `<option value="${e.id}"${e.id === S.exId ? ' selected' : ''}>${esc(e.title)}</option>`).join('')}<option value="__empty">Pusty — wklej własny kod</option></select></label>
    </div>
    <div class="ws-grid">
      <div class="pane edpane">
        <div class="vtabs" role="tablist">${S.variants.map((v, i) => `<button class="vt${i === S.av ? ' on' : ''}" data-v="${i}" style="--c:${SER[i % 8]}"><i></i><b>${esc(v.id)}</b> <span class="vn" data-ren="${i}" title="Dwuklik: zmień nazwę">${esc(v.name)}</span>${v.core ? `<span class="tag core">${esc(CL.Timing.CORES[v.core].short)}</span>` : ''}${S.variants.length > 1 ? `<span class="x" data-del="${i}" title="Usuń wariant" aria-label="Usuń wariant">×</span>` : ''}</button>`).join('')}
          <button class="vt add" id="addVar" title="Nowy wariant (kopia aktywnego)">+ wariant</button>
          <label class="vcore" data-tip="Domyślnie wariant kompiluje się dla rdzeni z zaznaczonych konfiguracji. Możesz go przypiąć do jednego rdzenia, np. A na M4F, a B na M0 z tymi samymi flagami.">Rdzeń wariantu ${esc(vv.id)} <select id="vCore"><option value="">wg konfiguracji</option>${CL.Timing.CORE_ORDER.map((id) => `<option value="${id}"${vv.core === id ? ' selected' : ''}>${esc(CL.Timing.CORES[id].name)}</option>`).join('')}</select></label></div>
        <div class="ftabs">${vv.files.map((f, i) => `<button class="ft${S.fileMode === 'code' && i === S.af ? ' on' : ''}" data-f="${i}">${esc(f.name)}${vv.files.length > 1 ? `<span class="x" data-fdel="${i}" aria-label="Usuń plik">×</span>` : ''}</button>`).join('')}
          <button class="ft add" id="addFile">+ plik</button><button class="ft add" id="impFile" data-tip="Pliki .c/.h z dysku. Możesz je też przeciągnąć na edytor.">importuj</button><button class="ft add" id="impDirB" data-tip="Wszystkie pliki .c/.h z folderu (bez Debug/, Release/, build/)">folder</button><span class="sp"></span>
          <input type="file" id="impIn" multiple accept=".c,.h,.cpp,.cc,.hpp,.hh,.inc,.json" hidden><input type="file" id="impDir" webkitdirectory multiple hidden>
          <button class="ft${S.fileMode === 'tests' ? ' on' : ''}" data-mode="tests">testy.c</button>
          <button class="ft${S.fileMode === 'harness' ? ' on' : ''}" data-mode="harness">harness</button></div>
        <div id="ed"></div>
        <div class="edfoot" id="edfoot"></div>
      </div>
      <div class="side">
        <div class="panel">
          <h3>Co mierzymy</h3>
          <div class="row"><label class="fld grow">Funkcja <select id="fnSel">${funcs.map((f) => `<option${call && call.func === f.name ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}${call && !funcs.some((f) => f.name === call.func) ? `<option selected>${esc(call.func)}</option>` : ''}</select></label>
          <label class="fld sm">N <input id="nIn" type="number" min="1" max="65536" value="${S.bench.N}"></label>
          <label class="fld sm" data-tip="1 = jeden pomiar. Więcej: pierwszy przebieg mierzy zimny potok i cache, kolejne rozgrzane. Dane wejściowe są przywracane przed każdym przebiegiem.">Powtórzenia <input id="repIn" type="number" min="1" max="20" value="${S.bench.reps || 1}"></label></div>
          <div id="params">${paramsHtml(call)}</div>
          ${call ? `<label class="ck opq" data-tip="Domyślnie harness woła funkcję ze stałymi (np. n = ${S.bench.N}) i osobnymi tablicami globalnymi. Z -flto kompilator wstawia wtedy funkcję do main i optymalizuje ją pod te stałe, czego w prawdziwym programie zwykle nie zrobi. Zaznaczone: argumenty przechodzą przez zmienne volatile, jak wywołanie z innego modułu w czasie działania."><input type="checkbox" id="opqIn"${S.bench.opaque ? ' checked' : ''}> argumenty nieznane kompilatorowi (jak wywołanie z innego modułu)</label>` : ''}
          <p class="note">Dane wejściowe są generowane deterministycznie i takie same dla każdego wariantu i konfiguracji. Wyjścia (zwracana wartość i bufory out) są porównywane między wszystkimi buildami w zakładce Wyjścia, także bez testów.</p>
        </div>
        <div class="panel">
          <h3>Rdzenie</h3>
          <div class="chips corechips">${CL.Timing.CORE_ORDER.map((id) => {
            const T = CL.Timing.CORES[id];
            const on = S.cores.includes(id);
            return `<button class="chip${on ? ' on' : ''}" data-core="${id}" aria-pressed="${on}" data-tip="${esc(T.name + ' · ' + T.family + ' · ' + T.clockMHz + ' MHz')}">${esc(T.short)}</button>`;
          }).join('')}</div>
          <p class="note">Presety poniżej tworzą konfiguracje dla każdego zaznaczonego rdzenia (każdy kompilowany z własnym <code>-mcpu</code>/<code>-mfpu</code> i liczony własnym modelem czasowym).</p>
          <h3 class="mt">Konfiguracje kompilacji</h3>
          <div class="chips presets">${Object.entries(EX.CONFIG_PRESETS)
            .map(([k, p]) => `<button class="chip ghost" data-preset="${k}">${esc(p.name)}</button>`)
            .join('')}</div>
          <div class="chips cfgs">${S.configs.map((c, i) => `<button class="chip${c.on ? ' on' : ''}" data-cfg="${i}" aria-pressed="${c.on}">${esc(c.label)}<span class="x" data-cdel="${i}" aria-label="Usuń">×</span></button>`).join('')}</div>
          <div class="addcfg"><select id="cOpt">${['O0', 'O1', 'O2', 'O3', 'Os', 'Oz', 'Og', 'Ofast'].map((o) => `<option${o === 'O2' ? ' selected' : ''}>${o}</option>`).join('')}</select>
            <label class="ck"><input type="checkbox" id="cLto"> -flto</label>
            <select id="cCore" aria-label="Rdzeń">${CL.Timing.CORE_ORDER.map((id) => `<option value="${id}"${id === (S.cores[0] || 'm4') ? ' selected' : ''}>${esc(CL.Timing.CORES[id].short)}</option>`).join('')}</select>
            <select id="cFpu"><option value="hard">FPU (hard)</option><option value="soft">soft-float</option><option value="softfp">softfp</option></select>
            <input id="cFlags" placeholder="np. -funroll-loops" aria-label="Dodatkowe flagi">
            <button class="btn" id="cAdd">Dodaj</button></div>
        </div>
        <div class="runbar panel"><button class="btn pri run" id="runBtn">Kompiluj i porównaj</button><div class="prog"></div></div>
        ${S.runError ? `<div class="panel failp" role="alert"><h3>Kompilacja przerwana</h3><pre class="log">${esc(S.runError)}</pre><p class="muted">Wyniki poniżej pochodzą z poprzedniego uruchomienia.</p></div>` : ''}
        ${S.results ? failPanel() + miniResults() : ''}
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
    U.$('#exSel', el).onchange = async (e) => {
      const id = e.target.value;
      const title = id === '__empty' ? 'Pusty projekt' : EX.byId(id).title;
      const load = () => (id === '__empty' ? A.loadEmpty() : A.loadExample(id, true));
      // zmieniony kod nie znika: przykład otwiera się wtedy domyślnie w nowym projekcie
      if (!(await CL.Projects.replaceCode(title, load))) {
        e.target.value = S.exId;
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
    U.$$('[data-ren]', el).forEach(
      (s) =>
        (s.ondblclick = async () => {
          const i = +s.dataset.ren;
          const n = await U.dialog('Nazwa wariantu', { input: S.variants[i].name });
          if (n) {
            S.variants[i].name = n;
            save();
            A.render();
          }
        }),
    );
    U.$$('[data-del]', el).forEach(
      (s) =>
        (s.onclick = async (e) => {
          e.stopPropagation();
          const i = +s.dataset.del;
          if (!(await U.dialog('Usunąć wariant ' + S.variants[i].id + '?', { ok: 'Usuń' }))) return;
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
      S.variants.push({ id, name: 'Kopia ' + src.id, files: JSON.parse(JSON.stringify(src.files)) });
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
      if (!/^[\w.-]+\.(c|h)$/.test(n)) {
        U.toast('Nazwa musi kończyć się na .c albo .h', 'err');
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
    U.$('#fnSel', el).onchange = (e) => {
      const f = funcs.find((x) => x.name === e.target.value);
      if (f) {
        S.bench.calls = [H.guessSpec(f)];
        save();
        A.render();
      }
    };
    if (U.$('#opqIn', el))
      U.$('#opqIn', el).onchange = (e) => {
        if (e.target.checked) S.bench.opaque = true;
        else delete S.bench.opaque;
        save();
        A.render();
      };
    U.$('#nIn', el).onchange = (e) => {
      S.bench.N = Math.max(1, Math.min(65536, +e.target.value || 256));
      save();
    };
    bindParams(el, call);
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
    U.$('#repIn', el).onchange = (e) => {
      S.bench.reps = Math.max(1, Math.min(20, +e.target.value || 1));
      save();
    };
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
  };
  function nextVarId() {
    const used = new Set(S.variants.map((v) => v.id));
    for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (!used.has(c)) return c;
    return 'V' + S.variants.length;
  }
  function paramsHtml(call) {
    if (!call)
      return '<p class="note">Nie znalazłem funkcji do pomiaru. Dodaj funkcję (nie static) albo napisz własny harness.</p>';
    return `<table class="ptab"><thead><tr><th>parametr</th><th>typ</th><th>wartość / dane</th></tr></thead><tbody>${call.args
      .map(
        (a, i) =>
          `<tr${a.supported ? '' : ' class="warnrow"'}><td><code>${esc(a.name)}</code></td><td>${esc(a.kind === 'buf' ? (H.CTYPE[a.type] || '?') + ' *' : H.CTYPE[a.type] || '?')}</td><td>${
            a.kind === 'buf'
              ? `<div class="pin"><input data-p="${i}" data-k="len" value="${esc(a.len)}" aria-label="Długość ${esc(a.name)}" title="Długość: liczba lub wyrażenie z parametrów (np. n + taps - 1)"><select data-p="${i}" data-k="dir" aria-label="Kierunek">${[
                  ['in', 'wejście'],
                  ['out', 'wyjście'],
                  ['inout', 'we/wy'],
                ]
                  .map(([v, l]) => `<option value="${v}"${a.dir === v ? ' selected' : ''}>${l}</option>`)
                  .join(
                    '',
                  )}</select>${a.dir !== 'out' ? `<select data-p="${i}" data-k="fill" aria-label="Dane">${H.FILLS.map(([v, l]) => `<option value="${v}"${a.fill === v ? ' selected' : ''}>${l}</option>`).join('')}</select>` : ''}${a.fill === 'const' && a.dir !== 'out' ? `<input data-p="${i}" data-k="value" value="${esc(a.value)}" class="sm" aria-label="Wartość">` : ''}${a.fill === 'csv' && a.dir !== 'out' ? `<input data-p="${i}" data-k="csv" value="${esc(a.csv || '')}" placeholder="0.1, 0.2, …" aria-label="Dane CSV">` : ''}</div>`
              : `<input data-p="${i}" data-k="value" value="${esc(a.value)}" class="sm" aria-label="Wartość ${esc(a.name)}" title="Liczba albo N">`
          }</td></tr>`,
      )
      .join(
        '',
      )}</tbody></table>${call.ret ? `<p class="note">Zwraca <code>${esc(call.retC || call.ret)}</code>, porównywane między buildami.</p>` : ''}`;
  }
  function bindParams(el, call) {
    U.$$('[data-p]', el).forEach(
      (inp) =>
        (inp.onchange = () => {
          const a = call.args[+inp.dataset.p];
          a[inp.dataset.k] = inp.value;
          save();
          if (inp.dataset.k === 'fill' || inp.dataset.k === 'dir') A.render();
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
    el.innerHTML = `<label class="fld inl">Cykle na linii z buildu <select id="lnCfg"><option value="">— wyłączone —</option>${cfgs.map((c) => `<option value="${c.id}"${c.id === (S.lineCfg || sk) ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>`;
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
    const lc = P.lineCycles(m.b.elf, m.run.stats)[vv.files[S.af].name];
    if (!lc) return;
    const max = Math.max(1, ...Object.values(lc).map((x) => x.cyc));
    const notes = {},
      marks = {};
    for (const [ln, x] of Object.entries(lc)) {
      notes[ln] = { t: U.fmtCyc(x.cyc), w: ((100 * x.cyc) / max).toFixed(0) };
      const top = Object.entries(x.why).sort((a, b) => b[1] - a[1])[0];
      if (x.stall > 0.25 * x.cyc && x.cyc > 0.05 * max)
        marks[ln] = {
          cls: 'hot',
          tip: `${U.fmt(x.cyc)} cykli, w tym ${U.fmt(x.stall)} przestojów${top ? ' (głównie: ' + esc(P.REASON_PL[top[0]] || top[0]) + ')' : ''}`,
        };
    }
    ed.setNotes(notes, marks);
  }
  function miniResults() {
    const ks = keysOk();
    if (!ks.length) return '';
    const best = ks.slice().sort((a, b) => M(a).cyc - M(b).cyc);
    const top = best.slice(0, 6),
      max = Math.max(...top.map((k) => M(k).cyc));
    const slow = M(best[best.length - 1]);
    return `<div class="panel mini"><h3>Ostatni wynik ${S.results.demo ? '<span class="tag">demo</span>' : ''}</h3>
    <p class="big">${esc(M(best[0]).label)}<br><b>${U.fmt(M(best[0]).cyc)}</b> cykli <span class="muted">· ${U.fmtUs(M(best[0]).cyc, M(best[0]).mhz)} @ ${M(best[0]).mhz} MHz</span></p>
    <p class="muted">${U.fmt(slow.cyc / M(best[0]).cyc, 1)}× szybciej niż najwolniejszy (${esc(slow.label)})</p>
    ${outLine()}
    <div class="bars mini">${top
      .map((k) => {
        const m = M(k);
        return `<div class="br" data-pick="${esc(k)}"><div class="bl">${esc(m.label)}</div><div class="bt"><i style="width:${((100 * m.cyc) / max).toFixed(1)}%;background:${SER[vIndex(m.v.id) % 8]}"></i></div><div class="bv">${U.fmtCyc(m.cyc)}</div></div>`;
      })
      .join('')}</div>
    <button class="lnk" data-go="porownanie">Pełne porównanie: czas, rozmiar, przestoje →</button></div>`;
  }

  function outLine() {
    const c = CL.Outputs && CL.Outputs.summary();
    if (!c) return '';
    const h = CL.Outputs.headline(c, keysOk().length);
    const ico = h.level === 2 ? '✗' : h.level === 1 ? '!' : '✓';
    return `<p class="outline l${h.level}"><b aria-hidden="true">${ico}</b> Wyjścia: ${esc(h.text.charAt(0).toLowerCase() + h.text.slice(1))}. <button class="lnk" data-go="wyjscia">Wyjścia →</button></p>`;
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
          p.warm != null ? 'najlepszy z kolejnych przebiegów' : 'ustaw „Powtórzenia” ≥ 2 w zakładce Kod',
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
    return `<div class="grid2"><div class="panel"><h2>Tryby potoku: ${esc(sel.label)}</h2><p class="sub">Ten sam kod liczony czterema sposobami. Różnica między „bez potoku” a „rozgrzanym” to zysk z potoku; między „rozgrzanym” a „ideałem” to zapas do odzyskania (przestoje, skoki, pamięć).</p>
    <div class="bars">${bars.map(([l, v, d], i) => `<div class="br" title="${esc(d)}"><div class="bl">${esc(l)}</div><div class="bt"><i style="width:${v != null ? ((100 * v) / mx).toFixed(1) : 0}%;background:${['var(--s8)', 'var(--s2)', 'var(--s3)', 'var(--s7)'][i]}"></i></div><div class="bv">${v != null ? U.fmtCyc(v) : '—'}</div></div>`).join('')}</div>
    <div class="kpis sm"><div class="kpi"><span>Wykorzystanie potoku</span><b>${U.fmt(100 * p.util, 0)}%</b><small>ideał / rzeczywistość</small></div><div class="kpi"><span>CPI</span><b>${U.fmt(p.cpi, 2)}</b><small>cykli na instrukcję${sel.core.dual ? ' (M7: &lt;1 = dual-issue)' : sel.core.m55 ? ' (M55: &lt;1 = pary 16-bit)' : ''}</small></div><div class="kpi"><span>Zysk z potoku</span><b>×${U.fmt(p.speedup, 2)}</b><small>bez potoku / z potokiem</small></div></div></div>
    <div class="panel"><h2>Tryby potoku we wszystkich buildach</h2><div class="scroll"><table class="tbl"><thead><tr><th>build</th><th class="n">bez potoku</th><th class="n">zimny</th><th class="n">rozgrzany</th><th class="n">ideał</th><th class="n">wykorzyst.</th><th class="n">CPI</th></tr></thead><tbody>
    ${rows
      .map((m) => {
        const q = m.bench.pipe;
        return `<tr class="${m.key === S.sel ? 'sel' : ''}" data-row="${esc(m.key)}"><td>${esc(m.label)}</td><td class="n">${U.fmt(q.nonPipe)}</td><td class="n">${U.fmt(q.cold)}</td><td class="n">${q.warm != null ? U.fmt(q.warm) : '—'}</td><td class="n">${U.fmt(q.ideal)}</td><td class="n">${U.fmt(100 * q.util, 0)}%</td><td class="n">${U.fmt(q.cpi, 2)}</td></tr>`;
      })
      .join('')}
    </tbody></table></div></div></div>`;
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
    const sp = p.r >= 1 ? `×${U.fmt(p.r, 2)} szybciej` : `${U.fmt(1 / p.r, 2)}× wolniej`;
    return `<div class="callout"><b>-flto: ${esc(sp)} (${esc(p.m.label)} vs bez LTO).</b> ${
      p.inlined
        ? `W buildzie z LTO funkcji <code>${esc(p.fn)}</code> nie ma jako osobnego symbolu: kompilator wstawił ją do <code>main</code> z harnessu. `
        : ''
    }${
      opq
        ? 'Harness przekazuje argumenty przez zmienne volatile, więc ta różnica nie wynika ze znajomości stałych argumentów, tylko z decyzji LTO o wstawianiu, rozwijaniu pętli i układzie kodu.'
        : `Harness woła funkcję ze stałymi argumentami i osobnymi tablicami globalnymi, a LTO widzi oba pliki naraz: zna np. długość pętli i wie, że tablice się nie nakładają, więc może rozwinąć albo zwektoryzować pętlę${p.r < 1 ? ' (albo podjąć gorszą decyzję o wstawianiu i rozwijaniu)' : ''}. W prawdziwym programie argumenty zwykle przychodzą w czasie działania i takiego zysku nie będzie. Zaznacz w zakładce <button class="lnk" data-go="kod">Kod</button> „argumenty nieznane kompilatorowi”, żeby zmierzyć wariant bez tej wiedzy.`
    } Wyjścia z LTO i bez są porównywane w zakładce <button class="lnk" data-go="wyjscia">Wyjścia</button>.</div>`;
  }

  // =================================================================== PORÓWNANIE
  V.porownanie = (el) => {
    if (!S.results) return noResults(el, 'Porównanie czasu i rozmiaru');
    const ks = keysOk();
    const all = S.results.order;
    if (!ks.length) {
      el.innerHTML = `<section class="band"><h1>Wszystkie buildy się nie powiodły</h1>${failPanel('Błędy kompilatora')}</section>`;
      return;
    }
    const ms = ks.map(M);
    const best = ms.slice().sort((a, b) => a.cyc - b.cyc)[0];
    const small = ms.slice().sort((a, b) => a.flash - b.flash)[0];
    const base = M(S.base) || ms[0];
    const ltoPairs = ms
      .filter((m) => m.c.lto)
      .map((m) => {
        const nl = ms.find(
          (x) =>
            x.v.id === m.v.id &&
            x.c.opt === m.c.opt &&
            !x.c.lto &&
            x.c.fpu === m.c.fpu &&
            (x.c.flags || '') === (m.c.flags || ''),
        );
        return nl ? nl.cyc / m.cyc : null;
      })
      .filter(Boolean);
    const softPairs = ms
      .filter((m) => m.c.fpu === 'soft')
      .map((m) => {
        const hd = ms.find(
          (x) => x.v.id === m.v.id && x.c.opt === m.c.opt && x.c.lto === m.c.lto && x.c.fpu === 'hard',
        );
        return hd ? m.cyc / hd.cyc : null;
      })
      .filter(Boolean);
    const tp = ms.reduce((a, m) => a + m.tPass, 0),
      tt = ms.reduce((a, m) => a + m.tTot, 0);
    const finding =
      best.key === base.key
        ? `Najszybszy jest build bazowy ${base.label}: ${U.fmt(best.cyc)} cykli`
        : `${best.v.id} (${best.v.name}) z ${best.c.label}: ${U.fmt(base.cyc / best.cyc, 2)}× szybciej niż bazowy ${base.label}`;
    el.innerHTML = `
  <section class="band">
    <div class="head2"><div><h1>${esc(finding)}</h1><p class="lede">${ms.length} buildów, benchmark „${esc(best.bench.name)}”, modele: ${esc([...new Set(ms.map((m) => m.core.short + ' @ ' + m.mhz + ' MHz'))].join(', '))}${S.results.demo ? ' · <span class="tag" title="Przykłady skompilowane wcześniej clangiem z uproszczoną biblioteką C i soft-float CortexLab (bez newlib i libgcc). Czasy programowych funkcji float/double różnią się od buildów GCC.">dane demo (clang)</span>' : ''} · toolchain: ${esc(S.results.toolchain ? S.results.toolchain.banner : '?')}</p></div>
      <div class="row">${benchPicker()}<label class="fld">Bazowy build <select id="baseSel">${ks.map((k) => `<option value="${esc(k)}"${k === S.base ? ' selected' : ''}>${esc(M(k).label)}</option>`).join('')}</select></label></div></div>
    ${failPanel()}
    <div class="kpis">
      <div class="kpi"><span>Najszybciej</span><b>${U.fmt(best.cyc)}</b><small>cykli · ${U.fmtUs(best.cyc, best.mhz)} · ${esc(best.label)}</small></div>
      <div class="kpi"><span>Najmniejszy flash</span><b>${U.fmtB(small.flash)}</b><small>${esc(small.label)}</small></div>
      <div class="kpi"><span>-flto vs bez LTO</span><b>${ltoPairs.length ? '×' + U.fmt(geo(ltoPairs), 2) : '–'}</b><small>${ltoPairs.length ? 'średnie przyspieszenie (geom.)' : 'brak par do porównania'}</small></div>
      <div class="kpi"><span>soft-float vs FPU</span><b>${softPairs.length ? U.fmt(geo(softPairs), 1) + '× wolniej' : '–'}</b><small>${softPairs.length ? (S.results.toolchain && S.results.toolchain.kind === 'clang' ? 'clang: uproszczony soft-float CortexLab, nie libgcc' : 'ten sam kod bez sprzętowego FPU') : 'dodaj konfigurację soft-float'}</small></div>
      ${CL.Outputs ? CL.Outputs.kpiHtml() : ''}
      <div class="kpi${tp < tt ? ' bad' : ''}"><span>Testy</span><b>${tt ? tp + '/' + tt : '–'}</b><small>${!tt ? 'brak testów (wyjścia i tak są porównywane)' : tp < tt ? '<button class="lnk" data-go="testy">są błędy w niektórych buildach →</button>' : 'wszystkie przechodzą'}</small></div>
    </div>
    ${CL.Outputs ? CL.Outputs.alertHtml() : ''}
    ${ltoNote(ms)}
    <div class="grid2 hero">
      <div class="panel"><h2>Czas kontra rozmiar flash</h2><p class="sub">Każdy punkt to jeden build. Linia łączy buildy, których nie da się poprawić w jednym wymiarze bez straty w drugim (front Pareto). Kliknij punkt, żeby go wybrać.</p>
        <div class="fig" id="sc"></div>${Ch.legend(S.results.variants.map((v, i) => ({ color: SER[i % 8], label: v.id + ' — ' + v.name })))}</div>
      <div class="panel"><h2>Cykle benchmarku</h2><p class="sub">Od najszybszego. Kreska to build bazowy.</p><div id="rank"></div></div>
    </div>
    <div class="grid2">
      <div class="panel"><h2>Rozmiar programu</h2><p class="sub">Flash = .text + .rodata + .data (kopia). Obejmuje też harness i biblioteki, czyli część stałą.</p><div id="sizes"></div>
        ${Ch.legend([
          { color: 'var(--s1)', label: '.text' },
          { color: 'var(--s3)', label: '.rodata' },
          { color: 'var(--s4)', label: '.data' },
        ])}</div>
      <div class="panel"><h2>Na co idą cykle</h2><p class="sub">Wykonanie kontra przestoje potoku według przyczyny (model czasowy rdzenia danego buildu).</p><div id="stalls"></div>
        ${Ch.legend(
          [{ color: 'var(--dusk)', label: 'wykonanie' }].concat(
            Object.entries(P.REASON_COL)
              .filter(([k]) => ['load', 'agu', 'fpu', 'fpu-busy', 'div', 'branch', 'fetch'].includes(k))
              .map(([k, c]) => ({ color: c, label: P.REASON_PL[k] })),
          ),
        )}</div>
    </div>
    ${pipeModesPanel(ms)}
    ${coresPanel(ms)}
    <div class="panel"><h2>Wszystkie buildy</h2><div class="scroll"><table class="tbl" id="allT"><thead><tr><th>wariant</th><th>konfiguracja</th><th class="n">cykle</th><th class="n">czas</th><th class="n">vs baza</th><th class="n">instr.</th><th class="n">IPC</th><th class="n">przestoje</th><th class="n">flash</th><th class="n">RAM</th><th class="n">testy</th><th></th></tr></thead><tbody>
    ${all
      .map((k) => {
        const m = M(k);
        if (!m) return '';
        if (!m.ok)
          return `<tr class="fail"><td>${esc(m.v.id)}</td><td>${esc(m.c.label)}</td><td colspan="10">${esc(m.b.error || 'błąd')} <button class="lnk" data-log="${esc(k)}">pokaż log</button></td></tr>`;
        const d = base && base.cyc ? m.cyc / base.cyc : null;
        return `<tr class="${k === S.sel ? 'sel' : ''}" data-row="${esc(k)}"><td><i class="sw" style="background:${SER[vIndex(m.v.id) % 8]}"></i>${esc(m.v.id)}</td><td>${esc(m.c.label)}</td><td class="n">${U.fmt(m.cyc)}</td><td class="n">${U.fmtUs(m.cyc, m.mhz)}</td><td class="n ${d && d < 0.98 ? 'good' : d > 1.02 ? 'badt' : ''}">${d ? (d < 1 ? '×' + U.fmt(1 / d, 2) + ' ↑' : U.fmt(d, 2) + '× ↓') : ''}</td><td class="n">${U.fmt(m.ins)}</td><td class="n">${U.fmt(m.ins / m.cyc, 2)}</td><td class="n">${U.pct(m.stall, m.cyc)}</td><td class="n">${U.fmtB(m.flash)}</td><td class="n">${U.fmtB(m.ram)}</td><td class="n ${m.tPass < m.tTot ? 'badt' : ''}">${m.tPass}/${m.tTot}</td><td><button class="lnk" data-pipe="${esc(k)}">potok</button> <button class="lnk" data-elf="${esc(k)}" title="Analiza ELF: kod C z kosztem linii, gorące miejsca i sugestie">ELF</button> <button class="lnk" data-log="${esc(k)}">log</button></td></tr>`;
      })
      .join('')}
    </tbody></table></div></div>
    <div class="panel"><h2>Rozmiar funkcji z kodu</h2><p class="sub">Bajty kodu funkcji w każdej konfiguracji. Klony (<code>.constprop</code>, <code>.isra</code>, <code>.part</code>) pokazują specjalizację. Puste pole: funkcja została wstawiona inline (np. przez LTO) albo usunięta.</p><div class="scroll" id="fsz"></div></div>
  </section>`;
    bindBench(el);
    U.$('#baseSel', el).onchange = (e) => {
      S.base = e.target.value;
      A.render();
    };
    // scatter
    Ch.scatter(
      U.$('#sc', el),
      ms.map((m) => ({
        x: m.flash,
        y: m.cyc,
        key: m.key,
        series: vIndex(m.v.id),
        sel: m.key === S.sel,
        short: m.v.id + ' ' + m.c.label,
        label: m.label,
        tip: `<b>${esc(m.label)}</b><br>${U.fmt(m.cyc)} cykli (${U.fmtUs(m.cyc, m.mhz)})<br>flash ${U.fmtB(m.flash)}, RAM ${U.fmtB(m.ram)}<br>przestoje ${U.pct(m.stall, m.cyc)}`,
      })),
      {
        xLabel: 'flash',
        yLabel: 'cykle',
        logY: true,
        onPick: (k) => {
          S.sel = k;
          A.render();
        },
      },
    );
    // ranking
    const sorted = ms.slice().sort((a, b) => a.cyc - b.cyc);
    Ch.bars(
      U.$('#rank', el),
      sorted.map((m) => ({
        key: m.key,
        label: m.v.id + ' ' + m.c.label,
        sel: m.key === S.sel,
        segs: [{ v: m.cyc, color: SER[vIndex(m.v.id) % 8], tip: `<b>${esc(m.label)}</b><br>${U.fmt(m.cyc)} cykli` }],
        val: U.fmtCyc(m.cyc),
        mark: base ? base.cyc : null,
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
        const b = m.bench;
        const segs = [
          {
            v: Math.max(0, b.cycles - b.stall - b.branch),
            color: 'var(--dusk)',
            tip: 'wykonanie ' + U.fmt(b.cycles - b.stall - b.branch),
          },
        ];
        for (const [k, v] of Object.entries(b.reasons))
          segs.push({
            v,
            color: P.REASON_COL[k] || 'var(--s7)',
            tip: esc(P.REASON_PL[k] || k) + ': ' + U.fmt(v) + ' cykli',
          });
        return { key: m.key, label: m.v.id + ' ' + m.c.label, sel: m.key === S.sel, segs, val: U.pct(m.stall, m.cyc) };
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
    U.$$('[data-pipe]', el).forEach(
      (b) =>
        (b.onclick = () => {
          S.sel = b.dataset.pipe;
          S.pipe = { key: S.sel, bench: S.benchIdx, start: 0, trace: null, func: null };
          A.setTab('potok');
        }),
    );
  };
  /** ULP do wyświetlenia: ułamki jako „<1”, resztę zaokrąglamy. */
  function fmtUlp(n) {
    return n > 0 && n < 1 ? '<1' : U.fmt(Math.round(n || 0));
  }
  function geo(a) {
    return Math.exp(a.reduce((s, x) => s + Math.log(x), 0) / a.length);
  }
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

  /** Failed builds of the last run, grouped by variant and message (one error usually repeats in every config). */
  function failPanel(title) {
    const fails = S.results.order.map(M).filter((m) => m && !m.ok);
    if (!fails.length) return '';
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
    return `<div class="panel failp" role="alert"><h3>${esc(title || `${fails.length} z ${S.results.order.length} buildów nie powiodło się`)}</h3>${shown
      .map(
        (g) =>
          `<div class="failg"><p><b>${esc(g.m.v.id)}</b> · ${esc(where(g))}: ${esc(g.m.b.error || 'błąd')} <button class="lnk" data-log="${esc(g.m.key)}">pełny log</button></p><pre class="log">${esc(g.msg)}</pre></div>`,
      )
      .join(
        '',
      )}${groups.size > shown.length ? `<p class="muted">Pozostałe błędy: tabela „Wszystkie buildy” w zakładce Porównanie.</p>` : ''}</div>`;
  }

  function showLog(key) {
    const b = S.results && S.results.builds.get(key);
    if (!b) return;
    const und = b.undefined || [];
    const first = b.ok ? '' : errExcerpt(b, 8);
    const m = U.$('#modal');
    m.innerHTML = `<div class="dlg wide" role="dialog" aria-modal="true" aria-labelledby="logT"><h2 id="logT">Log: ${esc(key)}</h2>${b.error ? `<p class="err">${esc(b.error)}</p>` : ''}${first ? `<h3>Pierwsze błędy</h3><pre class="log">${esc(first)}</pre>` : ''}${und.length ? `<p>Niezdefiniowane symbole: <code>${esc(und.join(', '))}</code>. Kod je wywołuje, ale żaden plik ich nie definiuje: dodaj plik z definicją (+ plik) albo usuń wywołanie.</p>` : ''}<h3>Komunikaty kompilatora</h3><pre class="log">${esc(b.log || '(brak)')}</pre><details><summary>Polecenia kompilatora</summary><pre class="log">${esc((b.cmds || []).join('\n\n') || '(dane demo — brak poleceń)')}</pre></details>${b.run && b.run.periph ? `<p class="note">Kod odwołał się ${b.run.periph}× do peryferiów (0x4000_0000+). W emulatorze odczyty dają 0, a zapisy są ignorowane.</p>` : ''}<div class="row end"><button class="btn pri" data-close>Zamknij</button></div></div>`;
    m.classList.add('show');
    U.$('[data-close]', m).focus();
  }
  CL.App.showLog = showLog;

  // =================================================================== POTOK
  V.potok = (el) => {
    if (!S.results) return noResults(el, 'Potok i przestoje');
    const ks = keysOk();
    if (!ks.length) return noResults(el, 'Brak udanych buildów');
    if (!S.pipe.key || !ks.includes(S.pipe.key))
      S.pipe = { key: ks.includes(S.sel) ? S.sel : ks[0], bench: S.benchIdx, start: 0, trace: null, func: null };
    const m = M(S.pipe.key);
    const benches = m.run.benches;
    if (!S.pipe.trace) {
      const t = R.trace(m.b.elf, m.core, benches[S.pipe.bench] ? benches[S.pipe.bench].id : 0, 4000);
      const bb = t.benches.find((x) => x.id === (benches[S.pipe.bench] || {}).id) || t.benches[0];
      S.pipe.trace = bb ? bb.trace : null;
      S.pipe.loopStarts = loopStarts(S.pipe.trace);
      if (S.pipe.loopStarts.length > 1) S.pipe.start = S.pipe.loopStarts[1];
      else if (S.pipe.loopStarts.length) S.pipe.start = S.pipe.loopStarts[0];
    }
    const b = benches[S.pipe.bench] || benches[0];
    const prof = b ? b.profile : [];
    const userFns = new Set();
    S.results.variants.forEach((v) =>
      v.files.forEach((f) => {
        try {
          CL.C.scanTop(f.code).funcs.forEach((fn) => userFns.add(fn.name));
        } catch (e) {
          /* skip */
        }
      }),
    );
    const fnList = m.b.elf.funcs.filter(
      (f) =>
        m.run.stats && [...Array(Math.min(f.size >>> 1, 4096)).keys()].some((i) => m.run.stats.has(f.addr + 2 * i)),
    );
    if (!S.pipe.func || !fnList.some((f) => f.name === S.pipe.func))
      S.pipe.func =
        (prof.find((p) => userFns.has(CL.ELF.baseName(p.name))) || prof[0] || {}).name || (fnList[0] || {}).name;
    const fn = m.b.elf.funcs.find((f) => f.name === S.pipe.func);
    const tr = S.pipe.trace || [];
    const reasons = b ? Object.entries(b.reasons).sort((x, y) => y[1] - x[1]) : [];
    const sources = {};
    const vv = S.results.variants.find((v) => v.id === m.v.id);
    if (vv)
      vv.files.forEach((f) => {
        sources[f.name] = f.code;
      });
    sources['testy.c'] = S.results.tests;
    el.innerHTML = `<section class="band">
    <div class="head2"><div><h1>Potok: ${esc(m.label)}</h1><p class="lede">${m.core.dual ? 'Model Cortex-M7: 6 etapów, dual-issue (instrukcje w parze oznaczone ∥), predykcja skoków.' : m.core.m55 ? 'Model Cortex-M55: 4 etapy, pary instrukcji 16-bitowych (∥), Helium w taktach po 64 bity (wektor 128-bit = 2 takty), nakładanie się instrukcji wektorowych z różnych potoków, pętle LE/LETP bez kary po pierwszej iteracji.' : 'Model in-order ' + esc(m.core.name) + ' (' + m.core.stages + ' etapy).'} Najedź na komórkę, żeby zobaczyć, czemu instrukcja czekała.</p></div>
    <div class="row"><label class="fld">Build <select id="pkSel">${ks.map((k) => `<option value="${esc(k)}"${k === S.pipe.key ? ' selected' : ''}>${esc(M(k).label)}</option>`).join('')}</select></label>
    ${benches.length > 1 ? `<label class="fld">Benchmark <select id="pbSel">${benches.map((x, i) => `<option value="${i}"${i === S.pipe.bench ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}</div></div>
    <div class="kpis">
      <div class="kpi"><span>Cykle</span><b>${U.fmt(b.cycles)}</b><small>${U.fmtUs(b.cycles, m.mhz)} @ ${m.mhz} MHz · ${esc(m.core.short)}</small></div>
      <div class="kpi"><span>Instrukcje</span><b>${U.fmt(b.ins)}</b><small>CPI ${U.fmt(b.cycles / Math.max(1, b.ins), 2)} · IPC ${U.fmt(b.ins / Math.max(1, b.cycles), 2)}</small></div>
      <div class="kpi"><span>Przestoje + skoki</span><b>${U.pct(b.stall + b.branch, b.cycles)}</b><small>${
        reasons
          .slice(0, 2)
          .map(([k, v]) => esc(P.REASON_PL[k] || k) + ' ' + U.fmt(v))
          .join(' · ') || 'brak'
      }</small></div>
      <div class="kpi"><span>FPU</span><b>${U.pct(b.fpIns, b.ins)}</b><small>instrukcji to operacje FPU (${U.fmt(b.fpCycles)} cykli EX)</small></div>
    </div>
    <div class="panel"><div class="row between"><h2>Diagram potoku: instrukcje ${S.pipe.start + 1}–${Math.min(tr.length, S.pipe.start + 40)} z ${tr.length}${tr.length >= 4000 ? '+' : ''}</h2>
      <div class="row"><button class="btn" id="pPrev" aria-label="Poprzednie">‹ wcześniej</button><button class="btn" id="pNext" aria-label="Następne">później ›</button>${S.pipe.loopStarts && S.pipe.loopStarts.length ? `<button class="btn" id="pLoop">skocz do gorącej pętli</button>` : ''}</div></div>
      <div class="scroll" id="pdiag"></div>${P.reasonLegend()}
      <p class="note">F: pobranie, D: dekodowanie, E: wykonanie (×n: n cykli). Kreskowanie to przestój, kolor oznacza przyczynę. Ciemne pole za skokiem to ponowne napełnianie potoku (rdzeń ${esc(m.core.short)}: P=${m.core.branchP}${m.core.dual ? ', M7: kara tylko przy błędnej predykcji' : m.core.m55 ? ', M55: przewidziany skok wstecz i LE bez kary' : ''}). F i D są rysowane w uproszczeniu.</p></div>
    <div class="grid2">
      <div class="panel"><div class="row between"><h2>Deasemblacja i koszt</h2><label class="fld">Funkcja <select id="pfSel">${fnList.map((f) => `<option${f.name === S.pipe.func ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label></div>
        <p class="sub">Pasek pokazuje cykle instrukcji w całym przebiegu, kolorowa część to przestoje. Wiersze z ↺ to początki pętli.</p><div class="scroll tall" id="pheat"></div></div>
      <div class="panel"><h2>Profil benchmarku</h2><p class="sub">Cykle własne funkcji w mierzonym fragmencie.</p><div id="pprof"></div>
        <h2 class="mt">Przestoje według przyczyny</h2><div id="preas"></div></div>
    </div>
  </section>`;
    P.diagram(U.$('#pdiag', el), tr, { start: S.pipe.start, rows: 40, elf: m.b.elf });
    const mem = CL.Machine.buildMemory(m.b.elf).mem;
    CL.Machine.loadSegments(m.b.elf, mem, false);
    P.heat(U.$('#pheat', el), m.b.elf, m.run.stats, fn, sources, { mem });
    const pmax = Math.max(1, ...prof.map((p) => p.self));
    Ch.bars(
      U.$('#pprof', el),
      prof.slice(0, 10).map((p) => ({
        label: p.name,
        segs: [
          {
            v: p.self,
            color: userFns.has(CL.ELF.baseName(p.name)) ? 'var(--rose)' : 'var(--dusk)',
            tip: esc(p.name) + ': ' + U.fmt(p.self) + ' cykli',
          },
        ],
        val: U.pct(p.self, b.cycles),
      })),
      { max: pmax },
    );
    Ch.bars(
      U.$('#preas', el),
      reasons.map(([k, v]) => ({
        label: P.REASON_PL[k] || k,
        segs: [{ v, color: P.REASON_COL[k] || 'var(--s7)' }],
        val: U.fmt(v),
      })),
      {},
    );
    if (!reasons.length) U.$('#preas', el).innerHTML = '<p class="muted">Brak przestojów: potok płynie bez przerw.</p>';
    U.$('#pkSel', el).onchange = (e) => {
      S.pipe = { key: e.target.value, bench: 0, start: 0, trace: null, func: null };
      S.sel = e.target.value;
      A.render();
    };
    if (U.$('#pbSel', el))
      U.$('#pbSel', el).onchange = (e) => {
        S.pipe.bench = +e.target.value;
        S.pipe.trace = null;
        S.pipe.start = 0;
        A.render();
      };
    U.$('#pfSel', el).onchange = (e) => {
      S.pipe.func = e.target.value;
      A.render();
    };
    U.$('#pPrev', el).onclick = () => {
      S.pipe.start = Math.max(0, S.pipe.start - 40);
      A.render();
    };
    U.$('#pNext', el).onclick = () => {
      S.pipe.start = Math.min(Math.max(0, tr.length - 40), S.pipe.start + 40);
      A.render();
    };
    if (U.$('#pLoop', el))
      U.$('#pLoop', el).onclick = () => {
        const ls = S.pipe.loopStarts;
        const nxt = ls.find((i) => i > S.pipe.start) ?? ls[0];
        S.pipe.start = nxt;
        A.render();
      };
  };
  function loopStarts(tr) {
    if (!tr) return [];
    const out = [];
    for (let i = 1; i < tr.length; i++) {
      const p = tr[i - 1];
      if (p.bp && p.ins.target >= 0 && p.ins.target <= p.a) {
        out.push(i);
        if (out.length > 6) break;
      }
    }
    return out;
  }

  // =================================================================== TESTY
  V.testy = (el) => {
    if (!S.results) return noResults(el, 'Testy jednostkowe we wszystkich konfiguracjach');
    const keys = S.results.order.filter((k) => M(k));
    const okKeys = keys.filter((k) => M(k).ok);
    const names = [...new Set(okKeys.flatMap((k) => M(k).run.tests.map((t) => t.name)))];
    const failing = okKeys.filter((k) => M(k).tPass < M(k).tTot);
    const header = !names.length
      ? 'Brak testów jednostkowych: porównywane są tylko wyjścia'
      : failing.length
        ? `${failing.length} z ${okKeys.length} buildów nie przechodzi wszystkich testów`
        : `Wszystkie testy przechodzą we wszystkich ${okKeys.length} buildach`;
    const outSum = CL.Outputs && CL.Outputs.summary();
    const outHead = outSum && CL.Outputs.headline(outSum, okKeys.length);
    const groups = S.results.variants.map((v) => ({ v, ks: keys.filter((k) => k.startsWith(v.id + '|')) }));
    const cell = (k, name) => {
      const m = M(k);
      if (!m.ok) return '<td class="c na">—</td>';
      const t = m.run.tests.find((x) => x.name === name);
      if (!t) return '<td class="c na">·</td>';
      return `<td class="c ${t.pass ? 'pass' : 'fail'}" data-cell="${esc(k)}" data-t="${esc(name)}" data-tip="${esc((t.pass ? '✓ przechodzi' : '✗ nie przechodzi') + ' · ' + U.fmt(t.cycles) + ' cykli')}">${t.pass ? '✓' : '✗'}</td>`;
    };
    const outCell = (k) => {
      const m = M(k);
      if (!m.ok) return '<td class="c na">—</td>';
      const x = outSum && !outSum.empty && outSum.cells.get(k);
      if (!x) return '<td class="c na" data-tip="brak wyjść do porównania">·</td>';
      if (k === outSum.ref) return '<td class="c na" data-tip="build referencyjny">ref</td>';
      const cs = [...x.row.values()];
      const lv = R.OUT_CLASS[x.cls].level;
      const scaleUlp = Math.max(0, ...cs.map((y) => (y.cls === 'round' || y.cls === 'float' ? y.scaleUlp || 0 : 0)));
      const maxUlp = Math.max(0, ...cs.map((y) => y.maxUlp || 0));
      const tip =
        R.OUT_CLASS[x.cls].label +
        (scaleUlp ? `<br>${fmtUlp(scaleUlp)} ULP skali wyjścia, ${U.fmt(maxUlp)} ULP najgorszego elementu` : '') +
        '<br>kliknij: wartości w zakładce Wyjścia';
      const sym = x.cls === 'round' && scaleUlp ? '≈' + fmtUlp(scaleUlp) : R.OUT_CLASS[x.cls].sym;
      return `<td class="c ${lv === 2 ? 'fail' : lv === 1 ? 'warn' : x.cls === 'same' ? 'pass' : 'warn'}" data-out="${esc(k)}" data-tip="${esc(tip)}">${sym}</td>`;
    };
    el.innerHTML = `<section class="band">
    <div class="head2"><div><h1>${esc(header)}</h1><p class="lede">${names.length ? 'Każdy test uruchamiany w emulatorze dla każdego wariantu i konfiguracji. ' : 'Plik testy.c nie ma żadnego <code>TEST(…)</code>, więc w tabeli jest tylko wiersz wyjść. Testy są dodatkiem: zgodność wyników między buildami CortexLab sprawdza zawsze. '}Wiersz „wyjścia” porównuje wyniki benchmarku z buildem referencyjnym: = to identyczne bity, ≈n to różnica o n ULP skali wyjścia (np. inna kolejność dodawania przy -Ofast).${outHead ? ` <b>${esc(outHead.text)}.</b> <button class="lnk" data-go="wyjscia">Szczegóły i podgląd wartości →</button>` : ''}</p></div>
    <label class="fld">Referencja <select id="refSel">${okKeys.map((k) => `<option value="${esc(k)}"${k === S.ref ? ' selected' : ''}>${esc(M(k).label)}</option>`).join('')}</select></label></div>
    <div class="panel"><div class="scroll"><table class="tmx"><thead><tr><th rowspan="2">test</th>${groups.map((g, i) => `<th colspan="${g.ks.length}" class="vg" style="--c:${SER[i % 8]}">${esc(g.v.id)} · ${esc(g.v.name)}</th>`).join('')}</tr>
      <tr>${groups.map((g) => g.ks.map((k) => `<th class="cfg"><span>${esc(M(k).c.label)}</span></th>`).join('')).join('')}</tr></thead>
      <tbody>${names.map((n) => `<tr><th class="tn">${esc(n)}</th>${groups.map((g) => g.ks.map((k) => cell(k, n)).join('')).join('')}</tr>`).join('')}
      <tr class="outs"><th class="tn">wyjścia vs referencja</th>${groups.map((g) => g.ks.map(outCell).join('')).join('')}</tr></tbody></table></div>
      <p class="note">Kliknij komórkę, żeby zobaczyć sprawdzenia, wartości i zapisy „z zewnątrz”.</p></div>
    <div class="panel" id="tdet">${testDetail()}</div>
  </section>`;
    U.$('#refSel', el).onchange = (e) => {
      S.ref = e.target.value;
      A.render();
    };
    U.$$('[data-cell]', el).forEach(
      (td) =>
        (td.onclick = () => {
          S.tsel = { k: td.dataset.cell, t: td.dataset.t };
          U.$('#tdet').innerHTML = testDetail();
        }),
    );
    U.$$('[data-out]', el).forEach(
      (td) =>
        (td.onclick = () => {
          const x = outSum.cells.get(td.dataset.out);
          const bad = [...x.row].find(([, y]) => y.cls !== 'same' && y.cls !== 'skip');
          S.outSel = { key: td.dataset.out, row: bad ? bad[0] : 0 };
          A.setTab('wyjscia');
        }),
    );
  };
  function testDetail() {
    const ts = S.tsel;
    if (!ts || !M(ts.k)) return '<p class="muted">Wybierz komórkę tabeli.</p>';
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

  CL.Views = V;
  CL.ViewsHelpers = { M, keysOk, save, esc, vIndex };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
