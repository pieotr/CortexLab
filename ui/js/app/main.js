/* CortexLab — stan aplikacji, nawigacja, uruchamianie porównań */
(function (CL) {
  'use strict';
  const U = CL.U,
    R = CL.Runner,
    EX = CL.Examples,
    H = CL.Harness;

  const TABS = [
    ['kod', 'Kod'],
    ['przeglad', 'Przegląd'],
    ['porownanie', 'Porównanie'],
    ['analiza', 'Analiza'],
    ['wyjscia', 'Wyjścia'],
    ['dokladnosc', 'Dokładność'],
    ['potok', 'Potok'],
    ['przerwania', 'Przerwania'],
    ['testy', 'Testy'],
    ['sugestie', 'Sugestie'],
    ['optymalizator', 'Optymalizator'],
    ['cmsis', 'CMSIS-DSP'],
    ['projekt', 'Firmware'],
    ['elf', 'ELF'],
    ['instrukcje', 'Instrukcje'],
    ['nauka', 'Nauka'],
    ['ustawienia', 'Ustawienia'],
  ];
  const MODEL_VER = 4; // 3: P skoków M3/M4/M33 (bxP, popPcP, alignP), fpOoo; 4: poprawki z TRM (irqExit M4 itd.)
  const TM = CL.Timing;
  function freshModel(id) {
    return JSON.parse(JSON.stringify(TM.CORES[id] || TM.CORES.m4));
  }
  const S = (CL.S = {
    tab: 'kod',
    exId: 'dot',
    variants: [],
    av: 0,
    af: 0,
    fileMode: 'code',
    tests: '',
    bench: null,
    configs: [],
    manualMain: null,
    runError: null,
    coreId: 'm4',
    cores: ['m4'],
    coreModels: {},
    toolchain: null,
    irq: { on: false, sources: [], window: 'bench', lazyFp: true, compare: true },
    results: null,
    sel: null,
    ref: null,
    base: null,
    benchIdx: 0,
    running: false,
    progress: null,
    pipe: { key: null, bench: 0, start: 0, trace: null, func: null },
    suggestions: null,
    project: { path: '', info: null, fw: null, files: [], func: null, bench: null },
    elfs: [],
    dirty: false,
    acc: null, // tryb dokładności: ustawienia i wzorzec (zapisywane w projekcie)
    accRes: null, // jego ostatnie wyniki (tylko w tej sesji)
    accCheck: null,
  });
  /** Numer kodu w S: rośnie przy każdym wczytaniu innego kodu (przykład, pusty projekt, inny projekt). Kompilacja
   *  rozpoczęta dla starego kodu nie wpisuje swoich wyników do nowego projektu. */
  let codeGen = 0;
  /** Tryb dokładności od zera (inny projekt): ustawienia, wyniki i przerwanie trwającego przebiegu. */
  function resetAcc(acc) {
    codeGen++;
    if (CL.AccView) CL.AccView.cancel();
    S.acc = CL.Acc ? CL.Acc.migrate(acc) : null;
    S.accRes = null;
    S.accCheck = null;
  }

  function loadExample(id, keepConfigs) {
    U.toastClear();
    const ex = EX.byId(id) || EX.list[0];
    S.exId = ex.id;
    S.variants = JSON.parse(JSON.stringify(ex.variants));
    S.tests = ex.tests;
    S.bench = H.migrateSpec(ex.bench);
    S.manualMain = null;
    S.av = 0;
    S.af = 0;
    S.fileMode = 'code';
    S.suggestions = null;
    S.benchIdx = 0; // inny projekt: wybór benchmarku z poprzedniego nie ma znaczenia
    if (ex.preset) {
      S.configs = EX.presetConfigs(ex.preset);
      S.cores = [...new Set(S.configs.map((c) => c.core))];
    } else if (!keepConfigs || !S.configs.length || S.configs.some((c) => !S.cores.includes(c.core)))
      S.configs = EX.presetConfigs('standard', S.cores);
    if (ex.irq) S.irq = JSON.parse(JSON.stringify(ex.irq));
    else if (S.irq && S.irq.fromExample) S.irq.on = false;
    if (S.irq) S.irq.fromExample = !!ex.irq;
    // przykład może mieć gotowe ustawienia zakładki Dokładność (wzorzec, implementacje, zakresy)
    resetAcc(ex.acc ? JSON.parse(JSON.stringify(ex.acc)) : null);
  }
  const EMPTY_CODE =
    '#include <stdint.h>\n\n/* Wklej tutaj swoją funkcję */\nfloat suma(const float *x, int n)\n{\n    float s = 0.0f;\n    for (int i = 0; i < n; i++) s += x[i];\n    return s;\n}\n';
  // przykładowy test w komentarzu: wklejony kod bez funkcji suma() nadal się kompiluje (wyniki i tak są porównywane)
  const EMPTY_TESTS =
    '/* Testy są opcjonalne: wyniki każdego buildu i tak są porównywane automatycznie (zakładki Testy i Wyjścia).\n' +
    '   Własny test to TEST(nazwa) { … } ze sprawdzeniami EXPECT_*, np. dla funkcji suma() z szablonu:\n\n' +
    'TEST(przyklad)\n{\n    float x[3] = { 1, 2, 3 };\n    EXPECT_NEAR(suma(x, 3), 6.0f, 1e-6f);\n}\n*/\n';
  /** Pusty projekt: jedna funkcja do wklejenia i przykładowy test (w komentarzu). */
  function loadEmpty() {
    U.toastClear();
    S.variants = [{ id: 'A', name: 'Mój kod', files: [{ name: 'kod.c', code: EMPTY_CODE }] }];
    S.tests = EMPTY_TESTS;
    S.exId = '__empty';
    S.bench = H.newSpec(null);
    S.manualMain = null;
    S.av = 0;
    S.af = 0;
    S.fileMode = 'code';
    S.suggestions = null;
    resetAcc(null);
    // przerwania włączone przez przykład (np. „irq”) nie przechodzą na pusty projekt
    if (S.irq && S.irq.fromExample) {
      S.irq.on = false;
      S.irq.fromExample = false;
    }
    autoBench();
  }
  /** Funkcja do pomiaru zgadnięta z pierwszego pliku z funkcją (nie static, nie main). */
  function autoBench() {
    // ta sama lista co w „Co mierzymy” (bez main, static, gałęzi #if, które się nie kompilują); najpierw pliki .c
    for (const v of S.variants) {
      const list = H.funcList(v.files);
      const f = list.find((x) => /\.(c|cc|cpp)$/i.test(x.file)) || list[0];
      if (f) {
        // nowa funkcja: ustawienia od zera (format 2), typy parametrów z plików wariantu
        S.bench = Object.assign(H.newSpec(f.fn, v.files), { N: (S.bench && S.bench.N) || 256 });
        return true;
      }
    }
    return false;
  }
  /** Kod, testy i harness są dokładnie takie jak w wybranym przykładzie (nic do stracenia przy zmianie). */
  function isPristine() {
    if (S.manualMain) return false;
    // własny wzorzec w zakładce Dokładność to też praca użytkownika
    const ex0 = EX.byId(S.exId);
    const accRef = (ex0 && ex0.acc && ex0.acc.ref && ex0.acc.ref.code) || '';
    if (S.acc && S.acc.ref && (S.acc.ref.code || '') !== accRef) return false;
    const strip = (vs) =>
      JSON.stringify(vs.map((v) => ({ id: v.id, name: v.name, core: v.core || '', files: v.files })));
    if (S.exId === '__empty')
      return (
        S.variants.length === 1 &&
        S.variants[0].files.length === 1 &&
        S.variants[0].files[0].code === EMPTY_CODE &&
        S.tests === EMPTY_TESTS
      );
    const ex = EX.byId(S.exId);
    if (!ex) return false;
    // pola z „_” dopisuje generator harnessu (nazwy buforów), nie użytkownik
    const bench = (b) => JSON.stringify(H.migrateSpec(b), (k, v) => (k.charAt(0) === '_' ? undefined : v));
    return strip(ex.variants) === strip(S.variants) && ex.tests === S.tests && bench(ex.bench) === bench(S.bench);
  }
  /** Stan projektu do zapisu (kod, konfiguracje, model rdzenia, przerwania). */
  function snapshot() {
    return {
      v: MODEL_VER,
      exId: S.exId,
      variants: S.variants,
      tests: S.tests,
      bench: S.bench,
      configs: S.configs,
      coreId: S.coreId,
      cores: S.cores,
      coreModels: S.coreModels,
      irq: S.irq,
      toolchain: S.toolchain,
      manualMain: S.manualMain,
      acc: S.acc,
    };
  }
  function persist() {
    if (CL.Projects && CL.Projects.save(snapshot())) return;
    U.store.set('state', snapshot());
  }
  function restore() {
    const id = CL.Projects && CL.Projects.init();
    return applyState(id ? CL.Projects.load(id) : U.store.get('state', null));
  }
  /** Zapisany albo importowany stan z plikiem w rozsądnym kształcie: tylko pola projektu (nie stan sesji),
   *  warianty z plikami {name, code} jako tekst. null = nie da się z niego zrobić projektu. */
  function cleanState(st) {
    if (!st || typeof st !== 'object' || !Array.isArray(st.variants)) return null;
    const str = (x, d) => (typeof x === 'string' ? x : d);
    const variants = st.variants
      .filter((v) => v && typeof v === 'object' && Array.isArray(v.files))
      .map((v, i) => {
        const o = {
          id: str(v.id, String.fromCharCode(65 + (i % 26))).slice(0, 8) || String.fromCharCode(65 + (i % 26)),
          name: str(v.name, '').slice(0, 120),
          files: v.files
            .filter((f) => f && typeof f.name === 'string' && f.name && typeof f.code === 'string')
            .map((f) => ({ name: f.name.slice(0, 120), code: f.code })),
        };
        if (typeof v.core === 'string' && TM.CORES[v.core]) o.core = v.core;
        return o;
      })
      .filter((v) => v.files.length);
    if (!variants.length) return null;
    const out = { variants, exId: str(st.exId, '__import'), tests: str(st.tests, '') };
    out.bench = st.bench && typeof st.bench === 'object' ? st.bench : null;
    out.configs = (Array.isArray(st.configs) ? st.configs : [])
      .filter((c) => c && typeof c === 'object' && typeof c.opt === 'string' && /^O[0-3sgz]$|^Ofast$/.test(c.opt))
      .map((c) => {
        const core = TM.CORES[c.core] ? c.core : 'm4';
        // id i etykieta liczone od nowa z pól, dodatkowe pola (np. z Optymalizatora) zostają
        const k = EX.mkCfg(c.opt, !!c.lto, str(c.fpu, ''), str(c.flags, '').slice(0, 400), core);
        return Object.assign({}, c, k, { on: c.on !== false });
      })
      .filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i);
    out.cores = (Array.isArray(st.cores) ? st.cores : []).filter((c) => typeof c === 'string' && TM.CORES[c]);
    if (typeof st.coreId === 'string') out.coreId = st.coreId;
    if (st.coreModels && typeof st.coreModels === 'object') out.coreModels = st.coreModels;
    if (st.irq && typeof st.irq === 'object') out.irq = st.irq;
    if (typeof st.toolchain === 'string') out.toolchain = st.toolchain;
    if (typeof st.manualMain === 'string') out.manualMain = st.manualMain;
    if (st.acc && typeof st.acc === 'object') out.acc = st.acc;
    if ('v' in st) out.v = st.v;
    if ('outTol' in st) out.outTol = st.outTol;
    return out;
  }
  /** Wczytanie zapisanego stanu do S; false, gdy stan jest pusty albo uszkodzony. */
  function applyState(st) {
    U.toastClear();
    st = cleanState(st);
    if (st) {
      const { core, coreModels, v, outTol, ...rest } = st;
      S.manualMain = null;
      S.outTol = null;
      S.toolchain = null;
      Object.assign(S, rest);
      S.av = 0;
      S.af = 0;
      S.fileMode = 'code';
      S.suggestions = null;
      S.benchIdx = 0;
      S.coreModels = {};
      if (v === MODEL_VER && coreModels)
        for (const id in coreModels)
          if (TM.CORES[id])
            S.coreModels[id] = Object.assign(freshModel(id), coreModels[id], {
              mem: Object.assign({}, TM.CORES[id].mem, (coreModels[id] || {}).mem || {}),
            });
      if (!S.cores || !S.cores.length) S.cores = ['m4'];
      if (!TM.CORES[S.coreId]) S.coreId = 'm4';
      S.irq = Object.assign({ on: false, sources: [], window: 'bench', lazyFp: true, compare: true }, st.irq || {});
      S.configs = (S.configs || []).map((c) => Object.assign({ core: 'm4' }, c));
      // zapis sprzed formatu 2: jeden zestaw danych, dawna globalna tolerancja float jako tolerancja wyjść
      S.bench = H.migrateSpec(S.bench, st.outTol);
      S.outTol = null;
      resetAcc(st.acc);
      return true;
    }
    return false;
  }
  Object.defineProperty(S, 'core', {
    get() {
      return coreFor(S.coreId);
    },
    set(v) {
      S.coreModels[S.coreId] = v;
    },
  });
  function coreFor(id) {
    id = TM.CORES[id] ? id : 'm4';
    if (!S.coreModels[id]) S.coreModels[id] = freshModel(id);
    return S.coreModels[id];
  }
  CL.App = {
    S,
    TABS,
    loadExample,
    loadEmpty,
    EMPTY_CODE,
    EMPTY_TESTS,
    autoBench,
    isPristine,
    snapshot,
    cleanState,
    applyState,
    persist,
    coreFor,
    freshModel,
  };

  // ------------------------------------------------------------------ navigation
  function setTab(t) {
    S.tab = t;
    U.$$('.tabs button').forEach((b) => {
      const on = b.dataset.tab === t;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      // wąskie okno: aktywna zakładka zawsze widoczna na przewijanym pasku
      if (on && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    const v = U.$('#view');
    if (v) v.setAttribute('aria-labelledby', 'tab-' + t);
    if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t);
    render();
    window.scrollTo(0, 0);
  }
  /** Cień na krawędzi paska zakładek, gdy część zakładek jest poza ekranem (przewijanie w poziomie). */
  function tabsOverflow() {
    const nav = U.$('.tabs');
    if (!nav) return;
    nav.classList.toggle('ovf-l', nav.scrollLeft > 2);
    nav.classList.toggle('ovf-r', nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2);
  }
  function render() {
    const v = U.$('#view');
    const fn = CL.Views[S.tab] || CL.Views.kod;
    try {
      fn(v);
    } catch (e) {
      console.error(e);
      v.innerHTML = `<div class="band"><div class="err">Błąd widoku: ${U.esc(e.message)}</div></div>`;
    }
    U.toastPos(); // inna zakładka: pasek uruchomienia pojawił się albo zniknął
    if (CL.Shell && CL.Shell.badges) CL.Shell.badges();
  }
  CL.App.setTab = setTab;
  CL.App.render = render;

  function renderStatus() {
    const el = U.$('#status');
    const h = R.helper;
    if (h.online) {
      const tc = R.pickToolchain(h.status.toolchains || [], S.toolchain, h.status.default_toolchain);
      el.innerHTML = tc
        ? `<span class="dot ${tc.problem ? 'warn' : 'ok'}"></span>${U.esc(tc.kind === 'gcc' ? 'GCC ' : 'clang ')}${U.esc(tc.version)}<small>${tc.problem ? '<button class="lnk" data-go="ustawienia">niekompletny</button>' : U.esc(tc.source)}</small>`
        : `<span class="dot warn"></span>helper działa, brak kompilatora <button class="lnk" data-go="ustawienia">pobierz GCC</button>`;
    } else
      el.innerHTML = `<span class="dot off"></span><button class="lnk plain" data-go="ustawienia" data-tip="Strona działa bez helpera: wyniki pochodzą z gotowych danych demo (przykłady bez zmian). Kliknij, żeby zobaczyć, jak kompilować własny kod.">tryb offline</button><small>dane demo · <button class="lnk" data-go="ustawienia">jak kompilować?</button></small>`;
    // tryb offline: dopisek „dane demo · jak kompilować?” chowa się przy węższym oknie, żeby zmieściły się zakładki
    el.classList.toggle('off', !h.online);
  }
  CL.App.renderStatus = renderStatus;

  // ------------------------------------------------------------------ run
  function cfgById(id) {
    return S.configs.find((c) => c.id === id) || (S.results && S.results.configs.find((c) => c.id === id));
  }
  function variantById(id) {
    return S.variants.find((v) => v.id === id) || (S.results && S.results.variants.find((v) => v.id === id));
  }
  CL.App.cfgById = cfgById;
  CL.App.variantById = variantById;

  function requestVariants() {
    const problems = [];
    const on = S.configs.filter((c) => c.on);
    const vs = S.variants.map((v) => {
      const vf = H.variantFiles(v, S.bench, S.tests, S.manualMain);
      problems.push(...vf.problems);
      const r = { id: v.id, name: v.name, files: vf.files };
      if (v.core && CL.Timing.CORES[v.core]) {
        // wariant przypięty do rdzenia: po jednym buildzie na zestaw flag
        r.core = v.core;
        const seen = new Set();
        r.only = on
          .filter((c) => {
            const k = [c.opt, c.lto, CL.Examples.hasFpu(v.core) ? c.fpu : 'x', c.flags || ''].join('|');
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          })
          .map((c) => c.id);
      }
      return r;
    });
    return { vs, problems: [...new Set(problems)] };
  }

  let runGen = null, // codeGen kodu, który kompiluje bieżący przebieg
    queuedRun = null, // opcje przebiegu dla kodu wczytanego w trakcie (ruszy po bieżącym)
    reanalyzeAfterRun = false; // „Zastosuj” w Ustawieniach w trakcie kompilacji: przeliczenie po niej
  /** Koniec przebiegu: przeliczenie modelem zmienionym w trakcie kompilacji, potem przebieg z kolejki (ten i tak
   *  użyje nowego modelu, więc wtedy przeliczenia nie ma). */
  function afterRun() {
    if (reanalyzeAfterRun) {
      reanalyzeAfterRun = false;
      if (!queuedRun) reanalyze().then((ok) => ok && render());
    }
    runQueued();
  }
  function runQueued() {
    if (!queuedRun) return;
    const o = queuedRun;
    queuedRun = null;
    setTimeout(() => runAll(o), 0);
  }
  async function runAll(opts) {
    opts = opts || {};
    if (S.running) {
      // w trakcie wczytano inny kod (przykład, projekt): bieżący przebieg zostanie odrzucony, ten ruszy zaraz po nim
      if (runGen !== codeGen) queuedRun = opts;
      return;
    }
    U.toastClear(true); // także „Gotowe…” poprzedniego przebiegu: obok nowego wyniku tylko myli
    const gen = codeGen;
    const cfgs = S.configs.filter((c) => c.on);
    if (!cfgs.length) {
      U.toast('Zaznacz przynajmniej jedną konfigurację', 'err');
      return;
    }
    // zmiany nazw funkcji z ostatnich sekund (panel odświeża się z opóźnieniem): przed kompilacją, nie po niej
    if (CL.App.syncRenames) CL.App.syncRenames(true);
    // testy.c, harness albo mierzona funkcja niespójne między wariantami (np. nazwa zmieniona tylko w części z nich):
    // te buildy by się nie skompilowały, więc najpierw pytanie, z poprawką jednym kliknięciem
    const xs = (CL.App.crossIssues ? CL.App.crossIssues() : []).filter((x) => x.level === 'err');
    if (xs.length) {
      const fx = xs.find((x) => x.xfix);
      const all = xs.some((x) => x.all);
      const ch = await U.choose(
        all ? 'Kod się nie skompiluje' : 'Nie wszystkie warianty się skompilują',
        xs.map((x) => x.msg + (x.hint ? ' ' + x.hint : '')).join(' '),
        [
          ...(fx ? [{ id: 'fix', label: fx.xfix.label, pri: true }] : []),
          // zawsze: ocena „nie skompiluje się” bywa błędna (np. funkcja z biblioteki spoza znanych nazw)
          { id: 'go', label: 'Kompiluj mimo to', pri: !fx },
        ],
      );
      if (ch === 'fix') {
        CL.App.applyXFix(fx.xfix);
        render();
        return runAll(opts);
      }
      if (ch !== 'go') {
        if (S.tab !== 'kod') setTab('kod');
        else render();
        return;
      }
    }
    // błędy w „Co mierzymy” (wartość spoza typu, zła długość, CSV…): najpierw poprawka, potem kompilacja
    if (!S.manualMain) {
      const bl = H.blockers(S.bench, S.variants, S.tests);
      if (bl.length) {
        // błąd tylko w części wariantów: nazwa wariantu w komunikacie i ten wariant w edytorze
        const b0 = bl[0];
        const part = b0.variants && b0.variants.length < S.variants.length;
        U.toast(
          `Popraw „Co mierzymy”${part ? ` (wariant ${b0.variants.join(', ')})` : ''}: ${b0.msg}${bl.length > 1 ? ` (i ${bl.length - 1} więcej)` : ''}`,
          'err',
        );
        if (part) {
          const i = S.variants.findIndex((v) => v.id === b0.variants[0]);
          if (i >= 0 && i !== S.av) {
            S.av = i;
            S.af = 0;
            S.fileMode = 'code';
          }
        }
        if (S.tab !== 'kod') setTab('kod');
        else render();
        return;
      }
    }
    const { vs, problems } = requestVariants();
    if (problems.length && !S.manualMain) {
      U.toast(problems[0], 'err');
    }
    const hash = U.hash(JSON.stringify(vs));
    // kod z chwili uruchomienia: edycje w trakcie kompilacji nie trafiają do opisu wyników (są „nieaktualne”)
    const made = {
      variants: S.variants.map((v) => ({
        id: v.id,
        name: v.name,
        core: v.core || '',
        files: v.files.map((f) => Object.assign({}, f)),
      })),
      exId: S.exId,
      tests: S.tests,
      opaque: !!S.bench.opaque,
    };
    S.running = true;
    runGen = gen;
    S.runError = null;
    S.progress = { phase: 'build', done: 0, total: vs.length * cfgs.length, log: [] };
    renderRunbar();
    try {
      let res = null;
      if (R.helper.online && !opts.demo) {
        res = await R.buildFragment(vs, cfgs, S.toolchain, (j) => {
          // zanim helper policzy buildy, zadanie ma total 0: zostaje liczba z chwili uruchomienia (bez „0/0”)
          S.progress = { phase: 'build', done: j.done, total: j.total || S.progress.total, log: j.log };
          renderRunbar();
        });
      } else {
        res = await R.demoBuilds(S.exId, hash, cfgs);
        if (!res) {
          S.running = false;
          S.progress = null;
          renderRunbar();
          showOffline();
          afterRun();
          return;
        }
      }
      const kept = await analyzeBuilds(res, vs, cfgs, hash, !R.helper.online || !!opts.demo, made, gen);
      if (kept === false)
        U.toast('Wyniki kompilacji odrzucone: w trakcie wczytano inny kod (projekt albo przykład).', 'warn');
      else runToast();
      // GNU as 2.39–2.42 mis-encodes some Helium instructions: the results are wrong on the hardware too
      const mveBad = res.toolchain && res.toolchain.mve_problem;
      const coreOf = (b) =>
        (vs.find((v) => v.id === b.variant) || {}).core || (cfgs.find((c) => c.id === b.config) || {}).core;
      if (kept !== false && mveBad && (res.builds || []).some((b) => coreOf(b) === 'm55'))
        U.toast('Cortex-M55: ' + mveBad, 'warn');
    } catch (e) {
      console.error(e);
      S.runError = e.message;
      U.toast('Błąd: ' + e.message, 'err');
      // helper przestał odpowiadać: nagłówek i przyciski według nowego sprawdzenia, a nie zielona kropka sprzed chwili
      if (e && e.net)
        R.probe().then(() => {
          renderStatus();
          renderRunbar();
        });
    }
    S.running = false;
    S.progress = null;
    renderRunbar();
    render();
    afterRun();
  }
  CL.App.runAll = runAll;
  CL.App.runLabel = runLabel;

  /** Podsumowanie przebiegu: przeciążenie przerwaniami (wynik eksperymentu, nie błąd) osobno od błędów buildów. */
  function runToast() {
    const r = S.results,
      total = r.order.length;
    const over = r.order.filter((k) => irqOverload(r.builds.get(k)));
    const bad = r.order.filter((k) => r.builds.get(k).error && !over.includes(k));
    const failed = bad.length;
    // błąd kompilacji (!ok), nieczytelny plik ELF i błąd w emulatorze (skompilowany program przerwał pracę, np.
    // HardFault) to różne problemy
    const isElf = (k) => r.builds.get(k).ok && r.builds.get(k).unreadable;
    const nComp = bad.filter((k) => !r.builds.get(k).ok).length,
      nElf = bad.filter(isElf).length,
      nEmu = failed - nComp - nElf;
    const emuErr = nEmu ? r.builds.get(bad.find((k) => r.builds.get(k).ok && !isElf(k))).error : '';
    const elfErr = nElf ? r.builds.get(bad.find(isElf)).error : '';
    const overMsg = over.length
      ? `Przeciążenie przerwaniami w ${over.length === 1 ? 'buildzie' : `${over.length} buildach`} ${over.map(buildLabel).join(', ')} — program główny nie kończy pracy (przyczyna w zakładce Przerwania).`
      : '';
    // wykonane bez błędu, ale bez pomiaru: brak okna CL_BENCH_BEGIN/END albo okno z 0 cykli
    const noMeas = r.order.filter((k) => {
      const b = r.builds.get(k);
      const x = b.run && !b.error ? b.run.benches[S.benchIdx] : null;
      return b.run && !b.error && !(x && x.cycles > 0);
    }).length;
    const measMsg = noMeas ? ` Bez pomiaru benchmarku: ${noMeas} (szczegóły w zakładce Przegląd).` : '';
    // program zakończony kodem ≠ 0 (exit, abort, assert): wyniki są, ale program zgłosił porażkę
    const warned = r.order.filter((k) => r.builds.get(k).warn && !r.builds.get(k).error);
    const exitMsg = warned.length
      ? ` ${warned.length === 1 ? buildLabel(warned[0]) : `${warned.length} buildów, np. ${buildLabel(warned[0])}`}: ${r.builds.get(warned[0]).warn}`
      : '';
    const builds = (n) => U.pl(n, 'build', 'buildy', 'buildów');
    const toOverview = S.tab !== 'przeglad' ? { label: 'Wnioski', run: () => setTab('przeglad') } : null;
    // pierwszy błąd kompilatora w powiadomieniu i przycisk, który przewija do panelu błędów (zakładka Kod)
    const firstComp = bad.find((k) => !r.builds.get(k).ok);
    const errLine =
      firstComp && CL.ViewsHelpers && CL.ViewsHelpers.errExcerpt
        ? CL.ViewsHelpers.errExcerpt(r.builds.get(firstComp), 1)
        : '';
    const where = firstComp ? ` Pierwszy błąd (${buildLabel(firstComp)}): ${errLine.slice(0, 160)}` : '';
    const showErr = nComp
      ? {
          label: 'Pokaż błąd',
          run: () => {
            if (S.tab !== 'kod') setTab('kod');
            const p = U.$('.failp');
            if (p) p.scrollIntoView({ block: 'start', behavior: 'smooth' });
          },
        }
      : toOverview;
    if (!failed && !over.length && !noMeas && !exitMsg) U.toast(`Gotowe: ${builds(total)}`, 'ok', toOverview);
    else if (!failed)
      U.toast(`Gotowe: ${builds(total)}.${overMsg ? ' ' + overMsg : ''}${measMsg}${exitMsg}`, 'warn', toOverview);
    else if (failed === total)
      U.toast(
        nComp === total
          ? `${total === 1 ? 'Build' : `Żaden z ${total} buildów`} się nie skompilował.${where}`
          : nEmu === total
            ? `${total === 1 ? 'Build' : `Żaden z ${total} buildów`} nie dał wyniku: program przerwał pracę w emulatorze (${emuErr}). Szczegóły w zakładce Porównanie.`
            : nElf === total
              ? `${total === 1 ? 'Build' : `Żaden z ${total} buildów`} nie dał wyniku: ${elfErr}. Skompiluj jeszcze raz.`
              : `Żaden z ${total} buildów się nie udał: ${[nComp ? `błąd kompilacji ${nComp}` : '', nElf ? `nieczytelny plik ELF ${nElf}` : '', nEmu ? `błąd w emulatorze ${nEmu}` : ''].filter(Boolean).join(', ')} (zakładka Porównanie).${where}`,
        'err',
        showErr,
      );
    else {
      const parts = [];
      if (nComp) parts.push(`${nComp} z błędem kompilacji`);
      if (nElf) parts.push(`${nElf} z nieczytelnym plikiem ELF`);
      if (nEmu) parts.push(`${nEmu} z błędem w emulatorze (zakładka Porównanie)`);
      U.toast(
        `Gotowe: ${total - failed} z ${total} buildów. ${parts.join(', ')}.${where}${overMsg ? ' ' + overMsg : ''}${measMsg}${exitMsg}`,
        'err',
        showErr,
      );
    }
  }
  /** Etykieta buildu jak w tabelach: „A · M0 -O2”. */
  function buildLabel(k) {
    const b = S.results.builds.get(k);
    const c = S.results.configs.find((x) => x.id === b.config) || { id: b.config, label: b.config };
    return (
      b.variant + ' · ' + (b.core && b.core !== c.core ? EX.cfgLabel(Object.assign({}, c, { core: b.core })) : c.label)
    );
  }
  /** Przeciążenie przerwaniami w buildzie: procedura o największym obciążeniu, jej czas i okres źródła (w cyklach),
   *  albo null. */
  function irqOverload(b) {
    const q = b && b.run && b.run.irq;
    if (!q || !q.overload) return null;
    const top = q.list.slice().sort((x, y) => y.busy - x.busy)[0];
    const src = top && b.irqOpts && b.irqOpts.sources.find((x) => x.handler === top.name);
    return { handler: top ? top.name : '', dur: top ? top.durAvg : 0, period: src ? src.period : 0, mhz: q.clockMHz };
  }
  /** Przyczyna przeciążenia jednym zdaniem: „TIM2_IRQHandler trwa 469 cykli, a przerwanie przychodzi co 240 cykli”. */
  function irqOverloadText(b) {
    const ov = irqOverload(b);
    if (!ov) return '';
    const cyk = (n) => U.plw(n, 'cykl', 'cykle', 'cykli');
    const dur = Math.round(ov.dur);
    return ov.period
      ? `${ov.handler} trwa ${U.fmt(dur)} ${cyk(dur)}, a przerwanie przychodzi co ${U.fmt(ov.period)} ${cyk(ov.period)} (${U.fmtUs(ov.period, ov.mhz)})`
      : `${ov.handler} zajmuje cały czas procesora`;
  }
  CL.App.runToast = runToast;
  CL.App.irqOverload = irqOverload;
  CL.App.irqOverloadText = irqOverloadText;
  CL.App.buildLabel = buildLabel;

  /** Wyniki buildów do S.results. gen: numer kodu z chwili uruchomienia; false = w międzyczasie wczytano inny kod,
   *  wyniki odrzucone. */
  async function analyzeBuilds(res, vs, cfgs, hash, demo, extra, gen) {
    const builds = new Map();
    const order = [];
    S.progress = { phase: 'sim', done: 0, total: res.builds.length, log: [] };
    renderRunbar();
    const gone = () => gen != null && gen !== codeGen;
    // emulacja buildów równolegle w puli wątków (R.analyzeAsync; bez wątków: po kolei, ten sam wynik); wpisy
    // w kolejności buildów z helpera, niezależnie od tego, który skończy się pierwszy
    const entries = res.builds.map((b) => {
      const entry = {
        key: b.variant + '|' + b.config,
        variant: b.variant,
        config: b.config,
        ok: b.ok,
        log: b.log || '',
        cmds: b.cmds || [],
        bytes: b.bytes || null,
        stage: b.stage,
        undefined: b.undefined || [],
      };
      const v = vs.find((x) => x.id === b.variant) || {};
      if (v.core) entry.core = v.core;
      return { b, entry, v };
    });
    try {
      await Promise.all(
        entries.map(async ({ b, entry, v }) => {
          if (b.ok && b.bytes) {
            const cfg = Object.assign({}, cfgs.find((c) => c.id === b.config) || {}, v.core ? { core: v.core } : {});
            try {
              Object.assign(entry, await analyzeOneAsync(b.bytes, cfg));
            } catch (e) {
              if (e && e.cancelled) throw e;
              // np. obcięty plik: błąd tego buildu, reszta przebiegu zostaje; bez bajtów zakładka ELF go nie otwiera
              entry.error = unreadable(e);
              entry.unreadable = true;
              entry.bytes = null;
            }
          } else entry.error = b.stage === 'link' ? 'Błąd linkowania' : 'Błąd kompilacji';
          S.progress.done++;
          renderRunbar();
          if (gone()) R.analyzeStop(); // inny kod w S: reszta przebiegów nie jest już potrzebna
        }),
      );
    } catch (e) {
      if (e && e.cancelled) return false;
      throw e;
    }
    if (gone()) return false;
    for (const { entry } of entries) {
      builds.set(entry.key, entry);
      order.push(entry.key);
    }
    // nazwa benchmarku wybranego w poprzednich wynikach (do odnalezienia go w nowych)
    let prevBench = null;
    if (S.results)
      for (const e of S.results.builds.values()) {
        const x = e.run && !e.error && e.run.benches[S.benchIdx];
        if (x) {
          prevBench = x.name;
          break;
        }
      }
    const vorder = vs.map((v) => v.id);
    order.sort(
      (a, b) =>
        vorder.indexOf(a.split('|')[0]) - vorder.indexOf(b.split('|')[0]) ||
        cfgs.findIndex((c) => c.id === a.split('|')[1]) - cfgs.findIndex((c) => c.id === b.split('|')[1]),
    );
    S.results = Object.assign(
      {
        stamp: Date.now(),
        toolchain: res.toolchain,
        builds,
        order,
        demo,
        hash,
        configs: cfgs.map((c) => Object.assign({}, c)),
        variants: S.variants.map((v) => ({
          id: v.id,
          name: v.name,
          core: v.core || '',
          files: v.files.map((f) => Object.assign({}, f)),
        })),
        exId: S.exId,
        tests: S.tests,
        opaque: !!S.bench.opaque,
      },
      extra || {},
    );
    const okKeys = order.filter((k) => builds.get(k).run && !builds.get(k).error);
    // wybrany benchmark: ten sam po nazwie, inaczej indeks w zakresie nowych wyników (stary mógł nie istnieć,
    // a wtedy żaden build nie miałby pomiaru i wszystkie zakładki byłyby puste)
    let names = [];
    for (const k of okKeys) if (builds.get(k).run.benches.length > names.length) names = builds.get(k).run.benches;
    names = names.map((x) => x.name);
    const byName = prevBench != null ? names.indexOf(prevBench) : -1;
    S.benchIdx = byName >= 0 ? byName : Math.min(Math.max(0, S.benchIdx | 0), Math.max(0, names.length - 1));
    // domyślny wybór: najkrótszy czas (różne rdzenie mają różne zegary), pusty pomiar na końcu
    const cyc = (k) => {
      const e = builds.get(k);
      const b = e.run && e.run.benches[S.benchIdx];
      return b && b.cycles > 0
        ? b.cycles / coreFor(e.core || (cfgs.find((c) => c.id === e.config) || {}).core).clockMHz
        : Infinity;
    };
    S.sel = okKeys.slice().sort((a, b) => cyc(a) - cyc(b))[0] || order[0];
    S.ref = okKeys.find((k) => k.endsWith('|O0')) || okKeys[0] || order[0];
    S.base = okKeys.find((k) => k.startsWith(vs[0].id + '|O2')) || S.ref;
    S.pipe = { key: S.sel, bench: S.benchIdx, start: 0, trace: null, func: null };
    S.suggestions = null;
    return true;
  }
  CL.App.analyzeBuilds = analyzeBuilds;

  function irqOpts() {
    if (!S.irq.on || !S.irq.sources.length) return null;
    return {
      sources: S.irq.sources
        .filter((x) => x.on !== false && x.handler)
        .map((x) => ({
          handler: x.handler,
          period: Math.max(1, Math.round(x.unit === 'hz' ? 0 : x.period)),
          hz: x.hz,
          count: x.count | 0,
          prio: x.prio,
          jitter: (x.jitter || 0) / 100,
          first: x.first,
        })),
      window: S.irq.window,
      lazyFp: S.irq.lazyFp,
    };
  }
  /** Kopia modelu rdzenia na jeden przebieg: Ustawienia zmieniają S.coreModels w miejscu, a buildy jednego przebiegu
   *  liczą się jednym modelem (zadania w kolejce puli dostają model z chwili uruchomienia, nie z chwili wysłania). */
  function modelNow(id) {
    return JSON.parse(JSON.stringify(coreFor(id)));
  }
  function analyzeOne(bytes, cfg) {
    const core = modelNow(cfg.core || 'm4');
    const io = irqOpts();
    if (io)
      io.sources.forEach((x) => {
        if (x.hz) x.period = Math.max(1, Math.round((core.clockMHz * 1e6) / x.hz));
      });
    const r = R.analyze(bytes, core, io ? { irq: io } : null);
    r.core = core.id;
    r.irqOpts = io; // okresy źródeł w cyklach tego rdzenia (opis przeciążenia)
    if (io && S.irq.compare && r.run) {
      // ten sam build bez przerwań: wpływ przerwań na benchmark
      try {
        const base = R.withoutIrq(r.elf, core); // zgrupowane jak r.run.benches (ten sam przebieg reprezentatywny)
        r.noIrq = {
          benches: base.benches.map((b) => ({ id: b.id, name: b.name, cycles: b.cycles })),
          cycles: base.cycles,
        };
      } catch (e) {
        /* bez porównania */
      }
    }
    return r;
  }
  /** Komunikat dla pliku ELF, którego nie da się odczytać (wyjątek parsera; komunikaty elf.js mówią już, co jest nie tak). */
  function unreadable(e) {
    const msg = String((e && e.message) || e);
    return /ELF/.test(msg) ? msg : 'Nie da się odczytać pliku ELF: ' + msg;
  }
  /** analyzeOne w puli wątków (R.analyzeAsync): ten sam wynik, bez blokowania strony na czas emulacji. */
  async function analyzeOneAsync(bytes, cfg) {
    if (!R.analyzeAsync) return analyzeOne(bytes, cfg);
    const core = modelNow(cfg.core || 'm4');
    const io = irqOpts();
    if (io)
      io.sources.forEach((x) => {
        if (x.hz) x.period = Math.max(1, Math.round((core.clockMHz * 1e6) / x.hz));
      });
    const r = await R.analyzeAsync(bytes, core, io ? { irq: io } : null);
    r.core = core.id;
    r.irqOpts = io;
    if (io && S.irq.compare && r.run) {
      try {
        const base = await R.withoutIrqAsync(r.elf, core, bytes);
        r.noIrq = {
          benches: base.benches.map((b) => ({ id: b.id, name: b.name, cycles: b.cycles })),
          cycles: base.cycles,
        };
      } catch (e) {
        if (e && e.cancelled) throw e; // przerwane: cały przebieg się kończy
        /* bez porównania */
      }
    }
    return r;
  }
  CL.App.analyzeOne = analyzeOne;
  CL.App.analyzeOneAsync = analyzeOneAsync;
  CL.App.irqOpts = irqOpts;

  /** Ponowna emulacja wszystkich buildów (zmiana modelu rdzenia, pamięci, przerwań). false = przerwana, bo w trakcie
   *  wczytano inne wyniki albo inny kod (przykład, projekt): stare wyniki nie są wtedy już nic warte. */
  let reGen = 0; // numer ostatniego przeliczenia
  async function reanalyze() {
    if (S.running) {
      // kompilacja trwa: jej buildy liczą się modelem z chwili uruchomienia, nowym przeliczę je zaraz po niej
      reanalyzeAfterRun = true;
      U.toast('Przeliczę wyniki nowym modelem rdzenia po zakończeniu kompilacji', 'ok');
      return false;
    }
    const res = S.results;
    if (!res) return false;
    const gen = codeGen,
      my = ++reGen; // kolejne „Zastosuj” przed końcem tego przeliczenia: wygrywa nowsze
    const gone = () => S.results !== res || gen !== codeGen;
    const fresh = new Map();
    try {
      await Promise.all(
        res.order.map(async (k) => {
          const b = res.builds.get(k);
          if (!b.bytes) return;
          const cfg = Object.assign(
            {},
            res.configs.find((c) => c.id === b.config) || {},
            b.core ? { core: b.core } : {},
          );
          try {
            fresh.set(k, await analyzeOneAsync(b.bytes, cfg));
          } catch (e) {
            if (e && e.cancelled) throw e;
            fresh.set(k, { run: null, error: unreadable(e), unreadable: true, bytes: null });
          }
          if (gone()) R.analyzeStop();
        }),
      );
    } catch (e) {
      if (e && e.cancelled) return false;
      throw e;
    }
    if (gone() || my !== reGen) return false;
    // wszystkie buildy naraz: widok nie pokazuje mieszanki starych i nowych wyników
    for (const [k, r] of fresh) Object.assign(res.builds.get(k), r);
    // nowy przebieg emulatora: pamięci wniosków, wyjść i wpisów zakładki ELF są związane ze stamp
    res.stamp = Math.max(Date.now(), res.stamp + 1);
    S.pipe.trace = null;
    U.toast('Przeliczono z nowym modelem rdzenia', 'ok');
    return true;
  }
  CL.App.reanalyze = reanalyze;

  /** Etykieta każdego przycisku uruchamiającego porównanie (pasek, nagłówek, puste stany, Przegląd). */
  function runLabel() {
    const p = S.progress;
    return S.running
      ? p && p.phase === 'sim'
        ? 'Symuluję…'
        : 'Kompiluję…'
      : R.helper.online
        ? 'Kompiluj i porównaj'
        : 'Pokaż wyniki demo';
  }
  function renderRunbar() {
    U.$$('[data-runall]').forEach((b) => {
      b.disabled = S.running;
      b.textContent = runLabel();
    });
    U.$$('.runbar').forEach((el) => {
      const p = S.progress;
      const btn = el.querySelector('button.run');
      if (btn) {
        btn.disabled = S.running;
        btn.textContent = runLabel();
      }
      const pr = el.querySelector('.prog');
      if (pr) {
        if (!p) {
          pr.innerHTML = runHint();
          return;
        }
        const pct = p.total ? Math.round((100 * p.done) / p.total) : 0;
        pr.innerHTML = `<div class="pbar"><i style="width:${pct}%"></i></div><span>${p.phase === 'sim' ? 'Emulacja' : 'Kompilacja'} ${p.done}/${p.total}</span>`;
      }
    });
  }
  function runHint() {
    const nc = S.configs.filter((c) => c.on).length,
      nv = S.variants.length;
    return `<span class="muted">${U.pl(nv, 'wariant', 'warianty', 'wariantów')} × ${U.pl(nc, 'konfiguracja', 'konfiguracje', 'konfiguracji')} = ${U.pl(nc * nv, 'build', 'buildy', 'buildów')}</span>`;
  }
  CL.App.renderRunbar = renderRunbar;

  function showOffline() {
    const m = U.$('#modal');
    m.innerHTML = `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="offt"><h2 id="offt">Do kompilacji potrzebny jest helper</h2>
  <p>Ta strona działa sama w przeglądarce, więc nie ma dostępu do kompilatora. Gotowe wyniki (skompilowane wcześniej clangiem z uproszczoną biblioteką C i soft-float CortexLab zamiast newlib i libgcc) są tylko dla przykładów bez zmian. Żeby kompilować własny kod prawdziwym GCC:</p>
  <ol><li>Pobierz repozytorium CortexLab (zip ze źródłami) i rozpakuj.</li><li>Uruchom <code>CortexLab.bat</code> (Windows), <code>./cortexlab.sh</code> (Linux/macOS) albo <code>python -m cortexlab</code> (Python 3.10+, bez instalowania pakietów).</li><li>Aplikacja otworzy się w przeglądarce i wykryje GCC: z PATH, ze STM32CubeIDE albo CubeCLT. Na Twoje żądanie może też pobrać GCC (przycisk „Pobierz GCC” w Ustawieniach).</li></ol>
  <p>Bez helpera możesz też w zakładce <b>ELF</b> przeciągnąć pliki .elf zbudowane samodzielnie.</p>
  <div class="row end"><button class="btn" id="offDemo">Przywróć przykład</button><button class="btn pri" id="offClose">Zamknij</button></div></div>`;
    m.classList.add('show');
    U.$('#offClose').onclick = () => m.classList.remove('show');
    U.$('#offDemo').onclick = async () => {
      m.classList.remove('show');
      const ex = EX.byId(S.exId) || EX.list[0];
      if (!(await CL.Projects.replaceCode(ex.title, () => loadExample(ex.id, true)))) return;
      render();
      runAll({ demo: true });
    };
  }
  CL.App.showOffline = showOffline;
  /** Otwiera przykład jak lista „Otwórz przykład” w zakładce Kod (paleta poleceń, Przegląd). */
  async function openExample(id) {
    const ex = EX.byId(id);
    if (!ex) return;
    if (!(await CL.Projects.replaceCode(ex.title, () => loadExample(id, true)))) return;
    if (S.tab !== 'kod') setTab('kod');
    else render();
    if (CL.DEMO && CL.DEMO.examples[id]) runAll({ demo: !R.helper.online });
  }
  CL.App.openExample = openExample;

  // ------------------------------------------------------------------ init
  async function init() {
    U.initTips();
    U.initModalFocus();
    const nav = U.$('.tabs');
    // panel nawigacji z grupami i ikonami, paleta poleceń, motyw, skróty (shell.js)
    CL.Shell.init();
    U.$('#view').setAttribute('role', 'tabpanel');
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tab]');
      if (b) setTab(b.dataset.tab);
    });
    // klawiatura: strzałki, Home i End przechodzą między zakładkami (wzorzec WAI-ARIA „tabs”)
    nav.addEventListener('keydown', (e) => {
      const bs = [...nav.querySelectorAll('button[data-tab]')];
      const i = bs.indexOf(document.activeElement);
      const keys = {
        ArrowRight: i + 1,
        ArrowDown: i + 1,
        ArrowLeft: i - 1 + bs.length,
        ArrowUp: i - 1 + bs.length,
        Home: 0,
        End: bs.length - 1,
      };
      if (i < 0 || !(e.key in keys)) return;
      e.preventDefault();
      const b = bs[keys[e.key] % bs.length];
      setTab(b.dataset.tab);
      b.focus();
    });
    nav.addEventListener('scroll', tabsOverflow, { passive: true });
    window.addEventListener('resize', tabsOverflow);
    document.addEventListener('click', (e) => {
      const g = e.target.closest('[data-go]');
      if (g) {
        e.preventDefault();
        setTab(g.dataset.go);
      }
      if (e.target.closest('[data-runall]')) {
        e.preventDefault();
        runAll();
      }
      const lg = e.target.closest('[data-log]');
      if (lg) {
        e.preventDefault();
        CL.App.showLog(lg.dataset.log);
      }
      // build przeciążony przerwaniami: zakładka Przerwania z tym buildem
      const iq = e.target.closest('[data-irqsel]');
      if (iq) {
        e.preventDefault();
        S.irqSel = iq.dataset.irqsel;
        setTab('przerwania');
      }
      if (e.target.closest('[data-close]')) U.$('#modal').classList.remove('show');
    });
    document.addEventListener('keydown', (e) => {
      // Ctrl+Enter pod otwartym dialogiem nie uruchamia kompilacji w tle (dialog czeka na odpowiedź)
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !U.$('#modal').classList.contains('show')) {
        e.preventDefault();
        runAll();
      }
      if (e.key === 'Escape') U.$('#modal').classList.remove('show');
    });
    // adres z #zakładką wpisany ręcznie albo z zakładki przeglądarki: przejście do tej zakładki
    window.addEventListener('hashchange', () => {
      const t = (location.hash || '').slice(1);
      if (t !== S.tab && TABS.some((x) => x[0] === t)) setTab(t);
    });
    if (!restore()) {
      loadExample('dot');
      persist();
    }
    await R.probe();
    renderStatus();
    const h = (location.hash || '').slice(1);
    S.tab = TABS.some((t) => t[0] === h) ? h : 'kod';
    setTab(S.tab);
    tabsOverflow();
    // otwórz z wynikami: demo dla niezmienionego przykładu
    const { vs } = requestVariants();
    const d = CL.DEMO && CL.DEMO.examples[S.exId];
    if (d && d.hash === U.hash(JSON.stringify(vs))) runAll({ demo: true });
  }
  CL.App.init = init;
  if (typeof window !== 'undefined') window.addEventListener('DOMContentLoaded', init);
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
