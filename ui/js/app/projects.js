/* CortexLab — projekty zapamiętywane między uruchomieniami i import plików źródłowych.
   Każdy projekt to osobny wpis w localStorage. Karta przeglądarki pamięta w sessionStorage, który projekt
   ma otwarty, więc kilka kart może pracować na różnych projektach bez nadpisywania się nawzajem. */
(function (CL) {
  'use strict';
  const U = CL.U,
    S = CL.S;
  const A = () => CL.App;
  const KEY = (id) => 'project:' + id;
  const FORMAT = 'cortexlab-project';
  const SRC_RE = /\.(c|h|cc|cpp|hpp|hh|inc)$/i;
  const SKIP_DIR = /(^|\/)(Debug|Release|build|cmake-build-[^/]*|\.git|\.settings|\.vscode|node_modules)\//i;
  const MAX_FILES = 64,
    MAX_SIZE = 512 * 1024;

  let cur = null,
    savedAt = 0,
    warnedFull = false;
  const P = {
    extChanged: false,
    sharedTab: false,
  };

  // ------------------------------------------------------------------ magazyn
  const list = () => U.store.get('projects', []) || [];
  const writeList = (l) => U.store.set('projects', l);
  const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  /** Najdłuższa nazwa projektu (lista projektów, nagłówek zakładki Kod, nazwa pliku eksportu). */
  const NAME_MAX = 80;
  /** Nazwa w jednej linii: tabulatory, \r\n i wielokrotne spacje → jedna spacja, najwyżej NAME_MAX znaków. */
  const cleanName = (name, max) =>
    String(name || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max || NAME_MAX)
      .trim();
  function uniqueName(name, except) {
    const names = new Set(
      list()
        .filter((p) => p.id !== except)
        .map((p) => p.name),
    );
    if (!names.has(name)) return name;
    for (let i = 2; ; i++) if (!names.has(`${name} (${i})`)) return `${name} (${i})`;
  }
  function exTitle(exId) {
    const ex = CL.Examples.byId(exId);
    return ex ? ex.title : exId === '__empty' ? 'Pusty projekt' : 'Mój projekt';
  }
  /** Nazwa nadana automatycznie (tytuł przykładu, z którego powstał projekt), a nie przez użytkownika: taka nazwa
   *  podąża za przykładem wczytanym do projektu. Wpisy sprzed pola `auto` rozpoznajemy po nazwie. */
  function autoNamed(e) {
    if (!e) return false;
    if (typeof e.auto === 'boolean') return e.auto;
    const t = exTitle(e.exId);
    return e.name === t || (e.name.startsWith(t + ' (') && /^ \(\d+\)$/.test(e.name.slice(t.length)));
  }

  /** Projekt dla tej karty: zapamiętany w karcie, ostatnio używany albo przeniesiony ze starego zapisu. */
  P.init = () => {
    cur = null;
    let l = list();
    if (!l.length) {
      const old = U.store.get('state', null);
      if (old && old.variants && old.variants.length) {
        const id = newId();
        U.store.set(KEY(id), old);
        l = [{ id, name: exTitle(old.exId), updated: Date.now(), exId: old.exId, auto: true }];
        writeList(l);
        U.store.remove('state');
      }
    }
    const want = U.tabStore.get('pid') || U.store.get('lastProject', null);
    const p = l.find((x) => x.id === want) || l.slice().sort((a, b) => b.updated - a.updated)[0];
    if (!p) return null;
    setCurrent(p.id);
    return p.id;
  };
  P.load = (id) => U.store.get(KEY(id), null);
  P.current = () => cur;
  P.list = list;
  P.savedAt = () => savedAt;
  function setCurrent(id) {
    cur = id;
    P.extChanged = false;
    P.sharedTab = false;
    U.tabStore.set('pid', id);
    U.store.set('lastProject', id);
    hello();
  }

  /** Zapis bieżącego stanu; tworzy pierwszy projekt, jeśli jeszcze nie ma żadnego. */
  P.save = (snap) => {
    if (!cur) {
      const id = newId();
      writeList(
        list().concat([{ id, name: uniqueName(exTitle(snap.exId)), updated: Date.now(), exId: snap.exId, auto: true }]),
      );
      setCurrent(id);
    }
    if (!U.store.set(KEY(cur), snap)) {
      if (!warnedFull)
        U.toast(
          'Nie udało się zapisać projektu: brak miejsca w pamięci przeglądarki. Usuń stare projekty albo wyeksportuj je do pliku.',
          'err',
        );
      warnedFull = true;
      return true;
    }
    warnedFull = false;
    savedAt = Date.now();
    const l = list();
    const e = l.find((x) => x.id === cur);
    if (e) {
      e.updated = savedAt;
      e.exId = snap.exId;
      writeList(l);
    } else
      writeList(
        l.concat([{ id: cur, name: uniqueName(exTitle(snap.exId)), updated: savedAt, exId: snap.exId, auto: true }]),
      );
    const st = typeof document !== 'undefined' && document.getElementById('prjSaved');
    if (st)
      st.textContent =
        'zapisano ' + new Date(savedAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
    return true;
  };

  /** Nowy projekt. fill: funkcja, która ustawia kod w S (przykład, pusty), albo null = kopia bieżącego stanu.
   *  auto: nazwa to tytuł przykładu (podąża za kolejnym przykładem wczytanym do projektu). */
  P.create = (name, fill, auto) => {
    A().persist();
    const id = newId();
    name = cleanName(name) || exTitle(S.exId);
    writeList(list().concat([{ id, name: uniqueName(name), updated: Date.now(), exId: S.exId, auto: !!auto }]));
    setCurrent(id);
    if (fill) {
      fill();
      clearResults();
    }
    A().persist();
    return id;
  };
  P.open = (id) => {
    if (id === cur) return;
    A().persist();
    const st = P.load(id);
    if (!st) {
      U.toast('Nie ma takiego projektu w pamięci przeglądarki', 'err');
      return;
    }
    setCurrent(id);
    A().applyState(st);
    clearResults();
    A().render();
  };
  function clearResults() {
    S.results = null;
    S.sel = S.ref = S.base = null;
    S.outSel = null;
    S.runError = null;
    S.suggestions = null;
    S.pipe = { key: null, bench: 0, start: 0, trace: null, func: null };
  }
  /** Zmiana nazwy; auto = nazwa nadana przez aplikację (tytuł przykładu), inaczej nazwa użytkownika zostaje na stałe. */
  P.rename = (id, name, auto) => {
    const l = list();
    const e = l.find((x) => x.id === id);
    name = cleanName(name);
    if (e && name) {
      e.name = name === e.name ? name : uniqueName(name, id);
      e.auto = !!auto;
      writeList(l);
    }
  };
  P.remove = (id) => {
    const l = list().filter((x) => x.id !== id);
    writeList(l);
    U.store.remove(KEY(id));
    if (id === cur) {
      cur = null;
      const next = l.slice().sort((a, b) => b.updated - a.updated)[0];
      if (next) {
        setCurrent(next.id);
        A().applyState(P.load(next.id));
      } else {
        A().loadExample('dot');
        A().persist();
      }
      clearResults();
    }
  };
  P.name = (id) => (list().find((x) => x.id === (id || cur)) || {}).name || 'Projekt';
  /** Nazwa kopii bieżącego projektu: długa nazwa jest skracana, żeby przyrostek „(kopia)” się zmieścił. */
  const copyName = () => cleanName(P.name(), NAME_MAX - 8) + ' (kopia)';
  /** Nazwa bieżącego projektu nadana automatycznie (tytuł przykładu), nie przez użytkownika. */
  P.autoNamed = (id) => autoNamed(list().find((x) => x.id === (id || cur)));

  /** Nowy kod (przykład, lekcja, kod z projektu na płytkę) wczytany jawnie i bez utraty zmian.
   *  Projekt jest jeden: nazwa w pasku i w nagłówku zakładki Kod to zawsze nazwa projektu, a przykład, z którego
   *  pochodzi kod, widać pod nią. Niezmieniony przykład o nazwie nadanej automatycznie zastępujemy bez pytania
   *  (nic się nie traci, a nazwa projektu przechodzi na nowy przykład). Gdy kod jest zmieniony albo projekt ma
   *  nazwę nadaną przez użytkownika, pytamy: nowy projekt nazwany od przykładu (domyślnie) albo wczytanie kodu do
   *  tego projektu (nazwa użytkownika zostaje). false = anulowano. */
  P.replaceCode = async (title, fill) => {
    const pristine = A().isPristine();
    const auto = !cur || P.autoNamed();
    if (!pristine || !auto) {
      const ch = await U.choose(
        'Otworzyć „' + title + '”?',
        (pristine
          ? 'Projekt „' + P.name() + '” ma Twoją nazwę. '
          : 'Kod w projekcie „' + P.name() + '” różni się od przykładu, z którego powstał. ') +
          'Możesz otworzyć „' +
          title +
          '” jako nowy projekt (obecny zostaje zapisany bez zmian) albo wczytać go do projektu „' +
          P.name() +
          '”' +
          (pristine ? '.' : ' w miejsce obecnego kodu.'),
        [
          { id: 'replace', label: 'Wczytaj do „' + P.name() + '”' },
          { id: 'new', label: 'Nowy projekt „' + title + '”', pri: true },
        ],
      );
      if (!ch) return false;
      if (ch === 'new') {
        P.create(title, fill, true);
        return true;
      }
    }
    fill();
    clearResults();
    // nazwa nadana automatycznie podąża za przykładem; nazwa użytkownika zostaje
    if (cur && auto && P.name() !== title) P.rename(cur, uniqueName(title, cur), true);
    A().persist();
    return true;
  };

  // ------------------------------------------------------------------ eksport / import projektu
  P.exportJson = () => {
    A().persist();
    const name = P.name();
    return {
      // litery z ogonkami zostają (nazwy plików w UTF-8), znaki niedozwolone w nazwach plików i spacje → _
      name: (name.replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/^[._]+|_+$/g, '') || 'projekt') + '.cortexlab.json',
      text: JSON.stringify(
        { format: FORMAT, version: 1, name, exported: new Date().toISOString(), state: A().snapshot() },
        null,
        1,
      ),
    };
  };
  P.importJson = (text) => {
    let o;
    try {
      o = JSON.parse(text);
    } catch (e) {
      throw new Error('To nie jest plik JSON: ' + e.message);
    }
    const st = A().cleanState(o && o.format === FORMAT ? o.state : o && o.variants ? o : null);
    if (!st) throw new Error('Plik nie zawiera projektu CortexLab');
    // wzorzec Dokładności z pliku: program w C uruchamiany na komputerze (nie w emulatorze), więc przed pierwszym
    // uruchomieniem zakładka pyta o zgodę; gotowy wzorzec przykładu tego nie potrzebuje
    if (st.acc && st.acc.ref && typeof st.acc.ref.code === 'string' && st.acc.ref.code.trim()) {
      const ex = CL.Examples.byId(st.exId);
      const exRef = (ex && ex.acc && ex.acc.ref && ex.acc.ref.code) || '';
      st.acc = Object.assign({}, st.acc, { refImported: st.acc.ref.code !== exRef });
    }
    const nm = typeof o.name === 'string' ? cleanName(o.name) : '';
    A().persist();
    const id = newId();
    U.store.set(KEY(id), st);
    writeList(
      list().concat([{ id, name: uniqueName(nm || exTitle(st.exId)), updated: Date.now(), exId: st.exId, auto: !nm }]),
    );
    setCurrent(id);
    A().applyState(st);
    // plik bez ustawień pomiaru: funkcja zgadnięta jak przy imporcie plików .c
    if (!(S.bench.calls || []).length && A().autoBench()) A().persist();
    clearResults();
    return id;
  };
  /** Dodatkowe flagi kompilatora w konfiguracjach projektu (do ostrzeżenia po imporcie cudzego pliku). */
  P.customFlags = () => [...new Set((S.configs || []).map((c) => (c.flags || '').trim()).filter(Boolean))];
  /** Zaimportowany wzorzec Dokładności, którego użytkownik jeszcze nie zatwierdził do uruchomienia. */
  P.foreignRef = () => !!(S.acc && S.acc.refImported);

  // ------------------------------------------------------------------ kilka kart
  let bc = null;
  try {
    bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('cortexlab') : null;
  } catch (e) {
    bc = null;
  }
  const tabId = Math.random().toString(36).slice(2);
  function hello() {
    if (bc && cur) bc.postMessage({ t: 'hello', pid: cur, tab: tabId });
  }
  if (bc)
    bc.onmessage = (e) => {
      const m = e.data || {};
      if (m.tab === tabId || m.pid !== cur) return;
      if (m.t === 'hello') bc.postMessage({ t: 'here', pid: cur, tab: tabId });
      if (m.t === 'hello' || m.t === 'here') {
        P.sharedTab = true;
        showBanner();
      }
    };
  if (typeof window !== 'undefined')
    window.addEventListener('storage', (e) => {
      if (!cur || !e.key) return;
      if (e.key === 'cortexlab:' + KEY(cur) && e.newValue) {
        P.extChanged = true;
        showBanner();
      } else if (e.key === 'cortexlab:projects') {
        const sel = document.getElementById('prjSel');
        if (sel && document.activeElement !== sel) sel.innerHTML = optionsHtml();
      }
    });
  function showBanner() {
    const b = document.getElementById('prjBanner');
    if (!b) return;
    b.outerHTML = bannerHtml();
    bindBanner(document);
  }
  function bannerHtml() {
    if (P.extChanged)
      return `<div class="callout warn" id="prjBanner" role="alert"><b>Ten projekt zmieniono w innej karcie przeglądarki.</b> Twoje zmiany z tej karty nadpiszą tamte przy najbliższym zapisie. <button class="btn sm" id="prjReload">Wczytaj wersję z innej karty</button> <button class="btn sm" id="prjFork">Zapisz moją jako kopię</button> <button class="btn sm" id="prjKeep">Zostaw moją</button></div>`;
    if (P.sharedTab)
      return `<div class="callout" id="prjBanner"><b>Ten projekt jest otwarty też w innej karcie.</b> Obie karty zapisują do tego samego projektu. Żeby pracować niezależnie, zrób kopię. <button class="btn sm" id="prjFork">Pracuj na kopii</button> <button class="btn sm" id="prjKeep">OK</button></div>`;
    return '<div id="prjBanner" hidden></div>';
  }
  function bindBanner(el) {
    const r = U.$('#prjReload', el),
      f = U.$('#prjFork', el),
      k = U.$('#prjKeep', el);
    if (r)
      r.onclick = () => {
        A().applyState(P.load(cur));
        P.extChanged = false;
        clearResults();
        A().render();
      };
    if (f)
      f.onclick = () => {
        // stan tej karty jako nowy projekt; tamten zostaje bez zmian
        const snap = A().snapshot();
        const id = newId();
        U.store.set(KEY(id), snap);
        writeList(
          list().concat([{ id, name: uniqueName(copyName()), updated: Date.now(), exId: snap.exId, auto: false }]),
        );
        setCurrent(id);
        A().render();
        U.toast('Pracujesz teraz na kopii: ' + P.name(), 'ok');
      };
    if (k)
      k.onclick = () => {
        if (P.extChanged) A().persist();
        P.extChanged = false;
        P.sharedTab = false;
        showBanner();
      };
  }

  // ------------------------------------------------------------------ pasek projektu (zakładka Kod)
  function optionsHtml() {
    return (
      list()
        .slice()
        .sort((a, b) => String(a.name).localeCompare(String(b.name), 'pl'))
        .map((p) => `<option value="${U.esc(p.id)}"${p.id === cur ? ' selected' : ''}>${U.esc(p.name)}</option>`)
        .join('') + '<option value="__new">+ nowy projekt…</option>'
    );
  }
  P.barHtml = () => `<div class="projbar">
    <label class="fld inl" data-tip="Projekty zapisują się w tej przeglądarce automatycznie. Każda karta może mieć otwarty inny projekt.">Projekt <select id="prjSel">${optionsHtml()}</select></label>
    <button class="btn sm" id="prjRen">Zmień nazwę</button><button class="btn sm" id="prjDup">Kopia</button><button class="btn sm" id="prjDel">Usuń</button>
    <span class="sep"></span>
    <button class="btn sm" id="prjExp" data-tip="Cały projekt (kod, testy, konfiguracje, model rdzenia) w jednym pliku .json">Eksportuj</button><button class="btn sm" id="prjImp" data-tip="Wczytaj projekt z pliku .json">Importuj projekt</button>
    <span class="muted" id="prjSaved">${savedAt ? 'zapisano ' + new Date(savedAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : 'zapis automatyczny'}</span>
    <input type="file" id="prjFile" accept=".json,application/json" hidden>
  </div>${bannerHtml()}`;

  P.bindBar = (el) => {
    const sel = U.$('#prjSel', el);
    if (!sel) return;
    sel.onchange = async () => {
      if (sel.value === '__new') {
        sel.value = cur;
        const n = await U.dialog('Nowy projekt', {
          input: uniqueName('Mój projekt'),
          text: 'Pusty projekt z jedną funkcją do podmiany. Bieżący projekt zostaje zapisany.',
          ok: 'Utwórz',
        });
        if (!n) return;
        P.create(n, () => A().loadEmpty());
        A().render();
        return;
      }
      P.open(sel.value);
    };
    U.$('#prjRen', el).onclick = async () => {
      const n = await U.dialog('Nazwa projektu', { input: P.name() });
      if (n) {
        P.rename(cur, n);
        A().render();
      }
    };
    U.$('#prjDup', el).onclick = () => {
      P.create(copyName(), null);
      A().render();
      U.toast('Utworzono kopię: ' + P.name(), 'ok');
    };
    U.$('#prjDel', el).onclick = async () => {
      if (
        !(await U.dialog('Usunąć projekt „' + P.name() + '”?', {
          text: 'Kod, testy i konfiguracje tego projektu znikną z przeglądarki. Jeśli chcesz je zachować, najpierw je wyeksportuj.',
          ok: 'Usuń',
          danger: true,
        }))
      )
        return;
      P.remove(cur);
      A().render();
    };
    U.$('#prjExp', el).onclick = () => {
      const f = P.exportJson();
      U.download(f.name, f.text, 'application/json');
    };
    const inp = U.$('#prjFile', el);
    U.$('#prjImp', el).onclick = () => inp.click();
    inp.onchange = async () => {
      const f = inp.files[0];
      inp.value = '';
      if (f) await importProjectFile(f);
    };
    bindBanner(el);
  };
  async function importProjectFile(f) {
    try {
      P.importJson(await f.text());
      A().render();
      const fl = P.customFlags();
      const what = [
        fl.length ? 'własne flagi kompilatora: ' + fl.join(' · ') + ' (zakładka Kod, konfiguracje)' : '',
        P.foreignRef()
          ? 'wzorzec w C dla zakładki Dokładność, który działa na Twoim komputerze (przed pierwszym uruchomieniem padnie pytanie)'
          : '',
      ].filter(Boolean);
      if (what.length)
        U.toast(
          'Wczytano projekt „' +
            P.name() +
            '”. Ma ' +
            what.join(' oraz ') +
            '. Jeśli plik pochodzi z nieznanego źródła, przejrzyj je przed kompilacją.',
          'warn',
        );
      else U.toast('Wczytano projekt „' + P.name() + '”', 'ok');
    } catch (e) {
      U.toast(e.message, 'err');
    }
  }

  // ------------------------------------------------------------------ import plików źródłowych
  /** Pliki .c/.h (z dysku, folderu albo przeciągnięte) do wariantów. Plik .json = projekt. */
  P.importFiles = async (fileList) => {
    const files = [...fileList];
    const json = files.filter((f) => /\.json$/i.test(f.name));
    if (json.length && json.length === files.length) {
      for (const f of json) await importProjectFile(f);
      return;
    }
    const ok = [],
      skipped = [];
    for (const f of files) {
      const rel = f.webkitRelativePath || f.name;
      if (SKIP_DIR.test(rel) || !SRC_RE.test(f.name)) {
        if (!SKIP_DIR.test(rel)) skipped.push(f.name);
        continue;
      }
      if (f.size > MAX_SIZE) {
        skipped.push(f.name + ' (za duży)');
        continue;
      }
      const name = f.name.replace(/[^\w.-]+/g, '_');
      if (ok.some((x) => x.name === name)) {
        skipped.push(rel + ' (powtórzona nazwa)');
        continue;
      }
      if (ok.length >= MAX_FILES) {
        skipped.push(f.name);
        continue;
      }
      ok.push({ name, code: (await f.text()).replace(/\r\n?/g, '\n') });
    }
    // nazwy plików, które CortexLab generuje sam (testy.c, cl_main.c…): import pod inną nazwą, z poprawionymi #include
    const renamedFiles = [];
    for (const f of ok)
      if (CL.Harness.RESERVED_RE.test(f.name)) {
        let n = 'user_' + f.name;
        while (ok.some((x) => x.name === n)) n = 'user_' + n;
        renamedFiles.push([f.name, n]);
        f.name = n;
      }
    for (const [from, to] of renamedFiles)
      for (const f of ok)
        f.code = f.code.replace(
          new RegExp(`(#\\s*include\\s*")((?:[^"]*/)?)${from.replace(/\./g, '\\.')}"`, 'g'),
          (m, a, dir) => `${a}${dir}${to}"`,
        );
    if (renamedFiles.length)
      U.toast(
        `Nazwy zajęte przez pliki generowane: ${renamedFiles.map(([a, b]) => `${a} → ${b}`).join(', ')}.`,
        'warn',
      );
    if (!ok.length) {
      U.toast(
        skipped.length
          ? 'Nie zaimportowano nic: CortexLab przyjmuje pliki .c, .h, .cpp i .hpp'
          : 'Brak plików do importu',
        'err',
      );
      return;
    }
    const vv = S.variants[S.av] || S.variants[0];
    let where = 'all';
    if (S.variants.length > 1) {
      where = await U.choose(
        `Importować ${U.pl(ok.length, 'plik', 'pliki', 'plików')}?`,
        'Wspólne pliki (nagłówki, dane, pomocnicze funkcje) dodaj do wszystkich wariantów. Inną wersję algorytmu dodaj tylko do jednego, żeby porównać ją z resztą.',
        [
          { id: 'one', label: 'Tylko do wariantu ' + vv.id },
          { id: 'all', label: 'Do wszystkich wariantów', pri: true },
        ],
      );
      if (!where) return;
    }
    const targets = where === 'all' ? S.variants : [vv];
    // szablon pustego projektu ustępuje importowanemu kodowi
    for (const v of targets) v.files = v.files.filter((x) => !(x.name === 'kod.c' && x.code === A().EMPTY_CODE));
    if (S.tests === A().EMPTY_TESTS) S.tests = '';
    const clash = ok.filter((f) => targets.some((v) => v.files.some((x) => x.name === f.name && x.code !== f.code)));
    if (
      clash.length &&
      !(await U.dialog(
        `Zastąpić ${clash.length === 1 ? 'plik ' + clash[0].name : U.pl(clash.length, 'plik', 'pliki', 'plików')}?`,
        {
          text: `${clash.map((f) => f.name).join(', ')} ${clash.length === 1 ? 'już jest' : 'już są'} w projekcie z innym kodem. Importowana wersja zastąpi obecną${where === 'all' ? ' we wszystkich wariantach' : ''}.`,
          ok: 'Zastąp',
        },
      ))
    )
      return;
    for (const v of targets)
      for (const f of ok) {
        const i = v.files.findIndex((x) => x.name === f.name);
        if (i >= 0) v.files[i].code = f.code;
        else v.files.push({ name: f.name, code: f.code });
      }
    for (const v of S.variants) if (!v.files.length) v.files.push({ name: ok[0].name, code: ok[0].code });
    const benchOk = benchFuncPresent();
    const guessed = !benchOk && A().autoBench();
    const first = ok.find((f) => !/\.(h|hh|hpp|inc)$/i.test(f.name)) || ok[0];
    S.af = Math.max(
      0,
      vv.files.findIndex((x) => x.name === first.name),
    );
    S.fileMode = 'code';
    S.suggestions = null;
    A().persist();
    A().render();
    U.toast(
      `Zaimportowano ${U.pl(ok.length, 'plik', 'pliki', 'plików')}${guessed ? `, mierzona funkcja: ${S.bench.calls[0].func}` : ''}${skipped.length ? `. Pominięto: ${skipped.slice(0, 4).join(', ')}${skipped.length > 4 ? '…' : ''}` : ''}`,
      'ok',
    );
  };
  function benchFuncPresent() {
    const call = (S.bench.calls || [])[0];
    if (!call) return false;
    return S.variants.every((v) =>
      v.files.some((f) => {
        try {
          return CL.C.scanTop(f.code).funcs.some((fn) => fn.name === call.func);
        } catch (e) {
          return false;
        }
      }),
    );
  }

  CL.Projects = P;
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
