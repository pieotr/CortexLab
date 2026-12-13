/* CortexLab — zakładka ELF: skład kodu (Twój kod, HAL, biblioteki), ranking rozmiaru i cykli, gorące linie C i pętle,
   sugestie z analizy kodu maszynowego, widok funkcji w C z kosztem każdej linii. */
(function (CL) {
  'use strict';
  const U = CL.U,
    S = CL.S,
    R = CL.Runner,
    Ch = CL.Charts,
    P = CL.Pipeline,
    A = CL.App,
    V = CL.Views,
    EA = CL.ElfAn;
  const { M, esc } = CL.ViewsHelpers;
  const SER = Ch.SERIES;
  const SRC_EXT = /\.(c|cc|cpp|cxx|h|hh|hpp|hxx|inc|s|S|asm)$/;
  const MAX_SRC = 2 * 1024 * 1024;

  S.elfSrc = S.elfSrc || new Map();
  S.elfOpt = S.elfOpt || { iters: 16, hide: [], mode: 'c', core: '', overrides: {}, fnCat: '', fnQ: '' };
  const TOP = 15;
  const tried = new Set();

  // =================================================================== dane
  function entryCore(e) {
    return S.elfOpt.core || e.coreId || EA.coreIdFor(e.elf, S.coreId);
  }
  /** Settings of the analysis of e and their key (a changed key means a new analysis). */
  function wanted(e) {
    const core = A.coreFor(entryCore(e));
    const key = [core.id, JSON.stringify(core), S.elfOpt.iters, JSON.stringify(S.elfOpt.overrides), e.run ? 1 : 0].join(
      '|',
    );
    const opts = { core, iters: S.elfOpt.iters, stats: e.run ? e.run.stats : null, overrides: S.elfOpt.overrides };
    return { key, opts };
  }
  /** Analysis of e (computed now when it is not ready); throws when it fails. */
  function analysisOf(e) {
    const { key, opts } = wanted(e);
    if (e._A && e._key === key) return e._A;
    // a failed analysis is not repeated on every redraw with the same settings and run: the error is kept for the
    // file list
    if (e._fail && e._fail.key === key && e._fail.run === e.run) throw e._fail.err;
    // an analysis of these settings already running in the background is finished, not started again
    const j = bgJob(e, 'A', key, null, Infinity);
    if (j) return settle(e, key, j);
    let A0, err;
    try {
      A0 = EA.analyze(e.elf, opts);
    } catch (x) {
      err = x;
    }
    return settle(e, key, { A: A0, err });
  }
  /** Analysis of e when it is ready or gets ready within ms of work now; else null, while it goes on in the background
   *  (the tab is drawn again when it ends). Throws when it fails. */
  function analysisSoon(e, ms) {
    const { key, opts } = wanted(e);
    if (e._A && e._key === key) return e._A;
    if (e._fail && e._fail.key === key && e._fail.run === e.run) throw e._fail.err;
    const j = bgJob(e, 'A', key, opts, ms);
    return j ? settle(e, key, j) : null;
  }
  function settle(e, key, r) {
    if (r.err) {
      console.error(r.err);
      e._fail = { key, run: e.run, err: r.err };
      throw r.err;
    }
    e._A = r.A;
    e._key = key;
    e._fail = null;
    return e._A;
  }
  /** Analysis of e, or null when it fails (the file list then shows the error, the other files stay usable). */
  function analysisOrNull(e) {
    try {
      return analysisOf(e);
    } catch (err) {
      return null;
    }
  }

  // ---- analysis in slices: a large ELF (tens of thousands of functions) takes seconds. It runs in slices of ~40 ms
  // with the page responsive in between and its progress in the tab. The first slice runs at once, so a small file
  // (all examples) is ready before the tab is drawn. A Web Worker would need the result copied back (instructions,
  // graphs, maps) and does not run in the single-file version of the page.
  const slice = { first: 120, ms: 40 }; // ms of work: at once when the tab is drawn, then in each slice
  const bg = { queue: [], timer: 0 };
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const sameKey = (a, b) =>
    a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]));
  /**
   * Analysis job of entry e in slot ('A': the tab's analysis, 'W': a benchmark window in elfdiff.js) for key
   * (a string or an array compared item by item) and the emulator run of e. Works on it for up to ms now; returns
   * { A } or { err } when it is done, else null (it goes on in the background). opts null: only an existing job is
   * continued (null when there is none).
   */
  function bgJob(e, slot, key, opts, ms) {
    const jobs = e._jobs || (e._jobs = {});
    let j = jobs[slot];
    if (j && (!sameKey(j.key, key) || j.run !== e.run)) j = jobs[slot] = null;
    if (!j) {
      if (!opts) return null;
      j = jobs[slot] = { e, slot, key, run: e.run, it: EA.analyzeSteps(e.elf, opts), v: 0, done: false };
    }
    if (!j.done && ms > 0) advance(j, ms);
    if (j.done) {
      jobs[slot] = null;
      return j;
    }
    if (!bg.queue.includes(j)) bg.queue.push(j);
    schedule();
    return null;
  }
  function advance(j, ms) {
    const end = now() + ms;
    try {
      for (;;) {
        const r = j.it.next();
        if (r.done) {
          j.done = true;
          j.A = r.value;
          return;
        }
        j.v = r.value;
        if (now() >= end) return;
      }
    } catch (err) {
      j.done = true;
      j.err = err;
    }
  }
  function schedule() {
    if (!bg.timer) bg.timer = setTimeout(pump, 0);
  }
  /** One slice of the first job in the queue; the tab is drawn again when a job ends. Jobs nobody waits for any more
   *  (file removed, settings changed) are dropped. */
  function pump() {
    bg.timer = 0;
    bg.queue = bg.queue.filter((j) => !j.done && S.elfs.includes(j.e) && j.e._jobs && j.e._jobs[j.slot] === j);
    const j = bg.queue[0];
    if (!j) return;
    advance(j, slice.ms);
    if (j.done) {
      bg.queue.shift();
      if (S.tab === 'elf') A.render();
    } else showProgress();
    if (bg.queue.length) schedule();
  }
  /** Progress of the running analyses, as HTML ('' when nothing runs). */
  function progressHtml() {
    const js = bg.queue.filter((j) => !j.done);
    if (!js.length) return '';
    return js
      .map((j) => {
        const p = EA.progressOf(j.v);
        const what = j.slot === 'W' ? 'pomiar benchmarku w pliku' : 'plik';
        return `<div class="prog"><span>Analiza: ${what} <b>${esc(j.e.name)}</b></span><div class="pbar"><i style="width:${p.pct.toFixed(1)}%"></i></div><span>${esc(p.label)} · ${Math.floor(p.pct)}%</span></div>`;
      })
      .join('');
  }
  function showProgress() {
    if (typeof document === 'undefined') return;
    const box = document.getElementById('elfBusy');
    if (box) box.innerHTML = progressHtml();
  }
  /** Panel shown while the analyses the tab needs run in the background. */
  function busyPanel() {
    return `<div class="panel"><h2>Analizuję kod maszynowy</h2><p class="sub">Duży plik: dekoduję instrukcje, buduję graf przepływu i szacuję cykle każdej funkcji. Strona działa w tym czasie normalnie, wyniki pojawią się same.</p><div id="elfBusy">${progressHtml()}</div></div>`;
  }
  const costOf = (Aa, x) => (Aa.dynamic ? x.dyn : x.est);
  /** Iterations of a loop in the static estimate: from the code, for the assumed size N, or unknown (counted once). */
  const tripsTxt = (L) => {
    const t = L.trips;
    if (!t) return '';
    if (t.kind === 'unknown') {
      if (t.capped)
        return `trzecia zagnieżdżona pętla zależna od rozmiaru: w szacunku 1 (dla rozmiaru ${S.elfOpt.iters} byłoby ${U.fmt(t.capped)} na każde wejście, razem z pętlami wyżej to tylko górna granica)`;
      return t.max
        ? `zależne od danych, górna granica ${U.fmt(t.max)}; w szacunku 1`
        : 'zależne od danych, w szacunku 1';
    }
    return `${U.fmt(t.n)} iteracji ${t.kind === 'const' ? 'z kodu' : `dla rozmiaru ${S.elfOpt.iters}`} (szacunek)`;
  };
  /** What the static estimate of a function could not count exactly: the tooltip text and short tags. */
  const estNotes = (f) => {
    const txt = [],
      tags = [];
    if (f.recursive) {
      txt.push(
        f.recFollowed
          ? 'rekurencja: w tym szacunku wywołanie rekurencyjne liczone raz; tam, gdzie argumenty są znane (np. stała z wywołującego), wywołania są śledzone do końca' +
              (f.recCut ? ', najwyżej 64 poziomy, dalej liczone raz' : '')
          : 'rekurencja: wywołanie rekurencyjne liczone raz (liczba wywołań zależy od argumentów)',
      );
      tags.push([
        'rekurencja',
        'Funkcja wywołuje samą siebie (wprost albo przez inne funkcje). ' + txt[txt.length - 1] + '.',
      ]);
    }
    const loops = f.loops || [];
    const data = loops.filter((L) => L.trips && L.trips.kind === 'unknown' && !L.trips.capped).length;
    const capped = loops.filter((L) => L.trips && L.trips.capped).length;
    const upper = loops.filter((L) => L.trips && L.trips.max).length;
    if (data || f.inclUnknown) {
      txt.push(
        data
          ? 'pętle zależne od danych liczone raz' +
              (upper ? ` (${upper === 1 ? 'jedna ma' : 'niektóre mają'} górną granicę z licznika)` : '')
          : 'w wołanych funkcjach pętle zależne od danych liczone raz',
      );
      tags.push([
        'zależne od danych',
        'Liczba iteracji niektórych pętli zależy od wartości danych (szukanie, warunek na wyniku obliczeń, argument wyliczony w pętli wywołującego). W szacunku każda taka pętla przechodzi raz: rzeczywisty koszt może być wyższy.',
      ]);
    }
    if (capped || f.inclCapped) {
      txt.push(
        (capped ? '' : 'w wołanych funkcjach ') +
          'pętle zagnieżdżone w dwóch innych zależnych od rozmiaru liczone raz (górna granica N³ byłaby nierealna)',
      );
      tags.push([
        'górna granica',
        `Trzy (lub więcej) zagnieżdżone pętle, których liczby iteracji wynikają z nieznanych rozmiarów: rozmiar ${S.elfOpt.iters} dla każdej dałby ${S.elfOpt.iters}³ przebiegów i więcej. Szacunek liczy dwie zewnętrzne, a głębsze raz.`,
      ]);
    }
    if (f.inclIndirect) txt.push('bez wywołań przez wskaźnik');
    return { txt, tags };
  };
  const catOf = (id) => EA.CAT[id] || EA.CAT.unk;
  const catTag = (id) => `<span class="ctag" style="--cc:${catOf(id).color}">${esc(catOf(id).label)}</span>`;
  const short = (p) => (p ? EA.normPath(p).split('/').slice(-2).join('/') : '');
  const fmtK = (v) => U.fmtCyc(Math.round(v));

  function srcText(e, path) {
    if (!path) return null;
    const own = e.src ? EA.findSource(e.src, path) : null;
    if (own) return own.text;
    const g = EA.findSource(S.elfSrc, path);
    return g ? g.text : null;
  }
  /** Reads a missing source through the local helper (absolute DWARF paths of builds made on this computer). */
  async function fetchSrc(path, done) {
    if (!path || tried.has(path) || !R.helper.online || !/^(\/|[A-Za-z]:)/.test(path)) return;
    tried.add(path);
    try {
      const r = await R.api('/api/fs/read', { path, probe: true });
      if (r.text == null) return; // pliku nie ma na tym komputerze
      S.elfSrc.set(EA.normPath(path), r.text);
      done();
    } catch (err) {
      /* file not on this computer */
    }
  }
  async function addSources(files) {
    let n = 0;
    for (const f of files) {
      if (!SRC_EXT.test(f.name) || f.size > MAX_SRC) continue;
      S.elfSrc.set(EA.normPath(f.webkitRelativePath || f.name), await f.text());
      n++;
    }
    return n;
  }

  // =================================================================== widok
  /** Wyniki (stamp), dla których zakładka sama otworzyła bieżący build; po „usuń” nie wraca. */
  let autoElfFor = null;
  V.elf = (el) => {
    syncEntries();
    // podgląd z poprzedniego porównania (np. innego przykładu) nie zostaje jako plik: zakładka pokaże bieżący build
    if (S.results && S.elfs.some((e) => e.auto && e.autoFor !== S.results.stamp)) {
      const was = S.elfs[S.ea];
      S.elfs = S.elfs.filter((e) => !(e.auto && e.autoFor !== S.results.stamp));
      S.ea = Math.max(0, S.elfs.indexOf(was));
    }
    // pusta zakładka po porównaniu: od razu bieżący build (wybrany w Przeglądzie/Analizie, inaczej najszybszy)
    if (!S.elfs.length && S.results && autoElfFor !== S.results.stamp) {
      autoElfFor = S.results.stamp;
      const ks = elfKeys();
      const okKs = ks.filter((k) => {
        const m = M(k);
        return m && m.ok && m.cyc > 0;
      });
      const rk = okKs.length && CL.Insights ? CL.Insights.ranking(okKs.map(M)) : null;
      const key = ks.includes(S.sel) ? S.sel : rk && rk.fastest ? rk.fastest.key : okKs[0] || ks[0];
      const i = key ? entryFor(key) : -1;
      if (i >= 0) {
        // podgląd: inny build otwarty z porównania (lista, przycisk „ELF”) zastępuje go, zamiast dokładać plik
        S.elfs[i].auto = true;
        S.elfs[i].autoFor = S.results.stamp;
        S.ea = i;
        S.eaFn = null;
      }
    }
    const E = S.elfs;
    const ei = Math.min(S.ea || 0, Math.max(0, E.length - 1));
    S.ea = ei;
    const ED = E.length > 1 ? CL.ElfDiff : null; // porównanie dwóch plików (elfdiff.js)
    const diffOn = !!(ED && ED.active());
    // buildy ostatniego porównania: otwarcie bez szukania linku „ELF” w tabeli Porównania
    const resKeys = elfKeys();
    const cur = E[ei] && E[ei].stamp === (S.results && S.results.stamp) ? E[ei].fromKey : '';
    const resPick = resKeys.length
      ? `<div class="row"><label class="fld" data-tip="Build z ostatniego uruchomienia „Kompiluj i porównaj”: cykle z emulatora, źródła z edytora.">Build z porównania <select id="elfRes"><option value="">— wybierz —</option>${resKeys.map((k) => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(M(k).label)}</option>`).join('')}</select></label></div>`
      : '';
    // analyses of the files shown below, before the file list: a file whose analysis fails is marked there and
    // skipped in the table of differences, and the rest of the tab (removing the file too) keeps working. A large
    // file is analysed in the background: the tab shows the progress until it is done.
    let busy = false;
    if (E.length) {
      const until = now() + slice.first,
        left = () => Math.max(0, until - now());
      if (diffOn) busy = ED.pending(left);
      else
        for (const e of E.length > 1 ? E : [E[ei]])
          try {
            if (!analysisSoon(e, left())) busy = true;
          } catch (err) {
            /* marked in the file list */
          }
    }
    el.innerHTML = `<section class="band">
    <div class="head2"><div><h1>Analiza ELF: kod, rozmiar i cykle</h1><p class="lede">${resKeys.length ? 'Build z porównania wybierzesz z listy „Build z porównania”, a własne pliki .elf przeciągniesz poniżej.' : 'Przeciągnij pliki .elf razem ze źródłami albo otwórz build z zakładki Porównanie przyciskiem „ELF”.'}</p>
    ${CL.ViewsHelpers.howTo(`<p>Pliki .elf (np. Debug i Release z CubeIDE) przeciągnij razem ze źródłami albo wskaż folder projektu. Rozdzielę funkcje na Twój kod, HAL i biblioteki, pokażę, co zajmuje najwięcej miejsca i cykli, które linie C kosztują najwięcej, i co można poprawić.</p><p>Build z porównania ma cykle z emulatora. Własny plik ma cykle z szacunku, a plik zbudowany z harnessem CortexLab uruchomisz w emulatorze przyciskiem „profiluj”.</p>`)}</div>${resPick}</div>
    <div class="row elfin"><label class="drop grow" id="drop" tabindex="0" role="button"><input type="file" id="elfIn" multiple><b>Upuść pliki .elf i źródła .c/.h</b> albo kliknij, żeby wybrać</label>
      <div class="srcbox"><button class="btn" id="srcDirB" type="button">Wskaż folder ze źródłami</button><input type="file" id="srcDir" webkitdirectory multiple hidden>
      <small class="muted">${S.elfSrc.size ? `${U.pl(S.elfSrc.size, 'plik źródłowy', 'pliki źródłowe', 'plików źródłowych')}` : 'Źródła są potrzebne tylko do widoku C'}${R.helper.online ? '. Helper doczyta pliki z dysku sam.' : '.'}</small></div></div>
    ${E.length ? filesPanel(E, ei) : ''}
    ${ED ? ED.bar(E, ei) : ''}
    <div id="elfMain">${busy ? busyPanel() : ''}</div>
    ${E.length > 1 && !diffOn && !busy ? `<div class="panel"><h2>Funkcje: różnice rozmiaru między plikami</h2><p class="sub">Najpierw funkcje, które zmieniły się najbardziej.</p><div class="scroll tall" id="elfF"></div></div>` : ''}
  </section>`;
    bindInput(el);
    const rs = U.$('#elfRes', el);
    if (rs) rs.onchange = () => rs.value && A.openElf(rs.value);
    if (!E.length) return;
    bindFiles(el, E);
    if (ED) ED.bind(el, E, ei);
    if (busy) return;
    if (diffOn) return ED.render(U.$('#elfMain', el));
    if (E.length > 1) diffTable(U.$('#elfF', el), E);
    renderMain(U.$('#elfMain', el), E[ei]);
  };

  function filesPanel(E, ei) {
    return `<div class="panel"><h2>Pliki</h2><div class="scroll"><table class="tbl elffiles"><thead><tr><th>plik</th><th>rdzeń</th><th class="n">.text</th><th class="n">.rodata</th><th class="n">.data</th><th class="n">.bss</th><th class="n">flash</th><th class="n">RAM</th><th>cykle</th><th></th></tr></thead><tbody>${E.map(
      (e, i) =>
        `<tr class="${i === ei ? 'sel' : ''}" data-row="${i}"><td><i class="sw" style="background:${SER[i % 8]}"></i>${esc(e.name)}${fileNotes(e)}</td><td>${coreCell(e)}</td><td class="n">${U.fmt(e.size.cat.text)}</td><td class="n">${U.fmt(e.size.cat.rodata)}</td><td class="n">${U.fmt(e.size.cat.data)}</td><td class="n">${U.fmt(e.size.cat.bss)}</td><td class="n">${U.fmtB(e.size.flash)}</td><td class="n">${U.fmtB(e.size.ram)}</td><td>${e.run ? '<span class="tag" style="--tc:var(--good)">z emulatora</span>' : '<span class="muted">szacunek</span>'}</td><td>${e.harness && !e.run ? `<button class="lnk" data-prof="${i}">profiluj</button> ` : ''}${e.harness && !e.fromKey ? `<button class="lnk" data-runelf="${i}" data-tip="Uruchamia plik w emulatorze i pokazuje go w Porównaniu, Analizie i Potoku jako build E.">do porównania</button> ` : ''}<button class="lnk" data-rm="${i}">usuń</button></td></tr>`,
    ).join('')}</tbody></table></div><div id="elfBars"></div></div>`;
  }

  /** Tags after the file name: the analysis failed (the file is left out), warnings of the ELF reader. The tooltip
   *  is HTML, so the texts are escaped twice. */
  function fileNotes(e) {
    const w = e.elf.warnings || [];
    const msg = e._fail ? String(e._fail.err && e._fail.err.message ? e._fail.err.message : e._fail.err) : '';
    return (
      (e._fail
        ? ` <span class="tag" style="--tc:var(--bad)" data-tip="${esc(`Analiza nie powiodła się: ${esc(msg)}. Plik pomijam w tabelach; usuniesz go przyciskiem „usuń”.`)}">błąd analizy</span>`
        : '') +
      (w.length
        ? ` <span class="tag" style="--tc:var(--warn)" data-tip="${esc(w.map((x) => esc(x.charAt(0).toUpperCase() + x.slice(1))).join('.<br>') + '.')}">uwaga</span>`
        : '')
    );
  }

  function coreCell(e) {
    const d = EA.detectCore(e.elf, S.coreId);
    const M = CL.Timing.CORES[d.model];
    return `${esc(d.name || '?')}${d.exact === false && M ? ` <span class="tag" style="--tc:var(--warn)" data-tip="${esc(`Brak modelu ${d.name}: liczę na ${M.name}`)}">≈ ${esc(M.short)}</span>` : ''}${e.elf.attrs.vfpArgs === 1 ? ' <span class="muted">hard-float</span>' : ''}`;
  }

  function bindInput(el) {
    const add = async (files) => {
      let nSrc = 0;
      for (const f of files) {
        if (SRC_EXT.test(f.name)) {
          nSrc += await addSources([f]);
          continue;
        }
        try {
          const bytes = new Uint8Array(await f.arrayBuffer());
          const elf = CL.ELF.parseELF(bytes);
          S.elfs.push({
            name: f.name,
            bytes,
            elf,
            size: CL.ELF.sizeStats(elf),
            harness: elf.symbols.some((s) => s.name === 'cl_run_tests' || s.name === 'cl_exit'),
          });
          S.ea = S.elfs.length - 1;
          S.eaFn = null;
          for (const w of elf.warnings || []) U.toast(f.name + ': ' + w, 'warn');
        } catch (err) {
          U.toast(f.name + ': ' + err.message, 'err');
        }
      }
      if (nSrc) U.toast(`Dodano ${U.pl(nSrc, 'plik źródłowy', 'pliki źródłowe', 'plików źródłowych')}`, 'ok');
      A.render();
    };
    const drop = U.$('#drop', el);
    drop.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      drop.classList.add('over');
    });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (ev) => {
      ev.preventDefault();
      drop.classList.remove('over');
      add([...ev.dataTransfer.files]);
    });
    // pole wyboru plików i przycisk folderu z klawiatury (Tab, potem Enter albo Spacja), nie tylko myszą
    drop.addEventListener('keydown', (ev) => {
      if (ev.target !== drop || (ev.key !== 'Enter' && ev.key !== ' ')) return;
      ev.preventDefault();
      U.$('#elfIn', el).click();
    });
    U.$('#srcDirB', el).onclick = () => U.$('#srcDir', el).click();
    U.$('#elfIn', el).onchange = (ev) => add([...ev.target.files]);
    U.$('#srcDir', el).onchange = async (ev) => {
      const n = await addSources([...ev.target.files]);
      U.toast(
        n
          ? `Wczytano ${U.pl(n, 'plik źródłowy', 'pliki źródłowe', 'plików źródłowych')}`
          : 'W folderze nie ma plików .c/.h',
        n ? 'ok' : 'err',
      );
      A.render();
    };
  }

  function bindFiles(el, E) {
    U.$$('tr[data-row]', el).forEach(
      (tr) =>
        (tr.onclick = (ev) => {
          if (ev.target.closest('button')) return;
          S.ea = +tr.dataset.row;
          S.eaFn = null;
          A.render();
        }),
    );
    U.$$('[data-rm]', el).forEach(
      (b) =>
        (b.onclick = () => {
          S.elfs.splice(+b.dataset.rm, 1);
          S.ea = 0;
          S.eaFn = null;
          A.render();
        }),
    );
    U.$$('[data-prof]', el).forEach(
      (b) =>
        (b.onclick = () => {
          const e = E[+b.dataset.prof];
          try {
            const run = CL.Machine.run(e.elf, { core: A.coreFor(entryCore(e)), maxIns: 40e6 });
            if (!run.ok) U.toast('Program nie zakończył się poprawnie: ' + (run.halted.msg || run.halted.kind), 'err');
            e.run = run;
          } catch (err) {
            U.toast(err.message, 'err');
          }
          A.render();
        }),
    );
    U.$$('[data-runelf]', el).forEach(
      (b) =>
        (b.onclick = async () => {
          const e = E[+b.dataset.runelf];
          if (!e) return;
          // własny plik zastępuje wyniki porównania (nie da się go dołożyć do siatki wariant × konfiguracja):
          // przy istniejących wynikach najpierw pytanie
          const n = S.results ? S.results.order.length : 0;
          if (n) {
            const ch = await U.choose(
              'Zastąpić wyniki porównania?',
              `Porównanie pokaże tylko plik ${e.name}. Obecne wyniki (${U.pl(n, 'build', 'buildy', 'buildów')}) znikną; wrócisz do nich przyciskiem „Kompiluj i porównaj”.`,
              [{ id: 'replace', label: 'Zastąp wyniki', pri: true }],
            );
            if (ch !== 'replace' || !S.elfs.includes(e)) return;
          }
          // rdzeń pliku (wykryty albo wybrany w zakładce): ten sam model co w analizie ELF, etykieta to nazwa pliku
          const core = entryCore(e);
          const cfg = {
            id: U.hash(e.name).slice(0, 6),
            label: e.name,
            opt: '?',
            lto: false,
            fpu: 'hard',
            core,
            on: true,
          };
          const prevV = S.variants;
          S.variants = [{ id: 'E', name: 'ELF', core, files: [] }];
          try {
            await A.analyzeBuilds(
              {
                builds: [{ variant: 'E', config: cfg.id, ok: true, bytes: e.bytes }],
                toolchain: { banner: 'ELF z dysku' },
              },
              [{ id: 'E', core }],
              [cfg],
              'elf',
              false,
            );
          } finally {
            S.variants = prevV;
          }
          // komunikat poprzedniego „Kompiluj i porównaj” („Gotowe: 22 buildy”) nie dotyczy już tych wyników
          document.querySelectorAll('#toasts .toast').forEach((t) => t.remove());
          U.toast(`W porównaniu jest teraz plik ${e.name} (build E).`, 'ok');
          A.setTab('porownanie');
        }),
    );
    Ch.bars(
      U.$('#elfBars', el),
      E.map((e, i) => ({
        label: e.name,
        segs: [
          { v: e.size.cat.text, color: 'var(--s1)', tip: '.text ' + U.fmtB(e.size.cat.text) },
          { v: e.size.cat.rodata, color: 'var(--s3)', tip: '.rodata ' + U.fmtB(e.size.cat.rodata) },
          { v: e.size.cat.data, color: 'var(--s4)', tip: '.data ' + U.fmtB(e.size.cat.data) },
        ],
        val: U.fmtB(e.size.flash),
        sel: i === S.ea,
      })),
    );
  }

  function diffTable(host, E) {
    const names = new Map();
    E.forEach((e, i) => {
      const Aa = analysisOrNull(e); // a file whose analysis fails is skipped (marked in the file list)
      if (!Aa) return;
      for (const f of Aa.fns) {
        const r = names.get(f.name) || { cat: f.cat };
        r[i] = f.size;
        names.set(f.name, r);
      }
    });
    const rows = [...names.entries()]
      .map(([n, r]) => ({ n, r, d: Math.max(...E.map((_, i) => r[i] || 0)) - Math.min(...E.map((_, i) => r[i] || 0)) }))
      .sort((a, b) => b.d - a.d || a.n.localeCompare(b.n))
      .slice(0, 200);
    host.innerHTML = `<table class="tbl"><thead><tr><th>funkcja</th><th>kategoria</th>${E.map((e, i) => `<th class="n"><i class="sw" style="background:${SER[i % 8]}"></i>${i + 1}</th>`).join('')}</tr></thead><tbody>${rows.map((x) => `<tr><td><code>${esc(x.n)}</code></td><td>${catTag(x.r.cat)}</td>${E.map((_, i) => `<td class="n">${x.r[i] != null ? U.fmt(x.r[i]) : '<span class="muted">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }

  // =================================================================== analiza wybranego pliku
  function renderMain(host, e) {
    let Aa;
    try {
      Aa = analysisOf(e);
    } catch (err) {
      host.innerHTML = `<div class="callout bad">Analiza pliku ${esc(e.name)} nie powiodła się: ${esc(err.message || String(err))}. Wybierz inny plik z listy albo usuń ten przyciskiem „usuń”.</div>`;
      return;
    }
    const hide = new Set(S.elfOpt.hide);
    const vis = Aa.fns.filter((f) => !hide.has(f.cat));
    const det = EA.detectCore(e.elf, S.coreId);
    const auto = e.coreId || det.model;
    const coreOpts = CL.Timing.CORE_ORDER.map(
      (id) =>
        `<option value="${id}"${S.elfOpt.core === id ? ' selected' : ''}>${esc(CL.Timing.CORES[id].name)}</option>`,
    ).join('');
    const user = Aa.cats.user;
    const nSug = Aa.suggestions.length;
    const cyc = Aa.dynamic
      ? `<div class="kpi"><span>Cykle (emulator)</span><b>${fmtK(Aa.totDyn)}</b><small>cały przebieg: benchmarki, testy i start</small></div>`
      : `<div class="kpi"><span>Cykle</span><b>szacunek</b><small>bez uruchamiania: 1 wywołanie funkcji; iteracje z kodu, rozmiar danych ${S.elfOpt.iters}</small></div>`;
    host.innerHTML = `<div class="panel">
      <div class="row between"><h2>${esc(e.name)}</h2>
      <div class="row"><label class="fld">Model rdzenia <select id="eaCore"><option value="">auto: ${esc(CL.Timing.CORES[auto].name)}</option>${coreOpts}</select></label>
      ${Aa.dynamic ? '' : `<label class="fld" data-tip="Szacunek statyczny: rozmiar danych (argument, wartość wczytana przed pętlą), od którego zależy liczba iteracji pętli. Pętle o stałej liczbie iteracji liczę z kodu, a pętle zależne od samych danych (wyszukiwanie, normalizacja) raz.">Rozmiar danych <select id="eaIt">${[4, 16, 64, 256].map((n) => `<option${n === S.elfOpt.iters ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`}</div></div>
      ${coreNote(e, det, Aa)}
      <div class="kpis">
        <div class="kpi"><span>Twój kod</span><b>${U.fmtB(user.size)}</b><small>${U.pct(user.size, Aa.text)} kodu funkcji · ${user.n} funkcji</small></div>
        <div class="kpi"><span>Flash / RAM</span><b>${U.fmtB(e.size.flash)}</b><small>RAM ${U.fmtB(e.size.ram)} · kod funkcji ${U.fmtB(Aa.text)}</small></div>
        ${cyc}
        <div class="kpi${nSug ? '' : ''}"><span>Sugestie</span><b>${nSug}</b><small>${nSug ? Aa.suggestions.filter((s) => s.impact === 'duży').length + ' o dużym wpływie' : 'nic do poprawy w regułach'}</small></div>
      </div>
      ${linesNote(Aa)}
      <h3 class="mt">Skład kodu</h3><p class="sub">Kategorię wyznacza ścieżka źródła z informacji debug, a bez niej nazwa funkcji. Kliknij kategorię, żeby ukryć ją w rankingach. Kategorię pliku zmienisz w szczegółach funkcji.</p>
      ${composition(Aa, hide)}
    </div>
    <div class="grid2">
      <div class="panel"><h2>Największe funkcje</h2><p class="sub">Bajty kodu. Kolor to kategoria.</p><div id="eaBig"></div><div class="more" id="eaBigMore"></div></div>
      <div class="panel"><h2>${Aa.dynamic ? 'Najwięcej cykli' : 'Najdroższe funkcje (szacunek)'}</h2><p class="sub">${Aa.dynamic ? 'Cykle własne funkcji w całym przebiegu w emulatorze.' : `Szacunek statyczny jednego wywołania: cykle własne funkcji, bez wołanych; iteracje pętli z kodu, a zależne od rozmiaru danych dla rozmiaru ${S.elfOpt.iters}. Ranking orientacyjny: bez uruchomienia nie wiadomo, jak często funkcja jest wywoływana.`}</p>${Aa.dynamic ? '' : `<label class="ck"><input type="checkbox" id="eaAll"${S.elfOpt.staticAll ? ' checked' : ''}> także biblioteki, HAL i RTOS (tu i w gorących miejscach)</label>`}<div id="eaCyc"></div><div class="more" id="eaCycMore"></div></div>
    </div>
    <div class="panel"><h2>Gorące miejsca</h2><p class="sub">${Aa.dynamic ? 'Linie C: cykle własne linii. Pętle: razem z funkcjami, które wywołują (np. programowym double).' : 'Linie C i pętle o największym szacowanym koszcie. Pętle zagnieżdżone ważą więcej.'} Kliknij, żeby zobaczyć kod.</p>
      <div class="grid2 flat"><div><h3>Linie C</h3><div id="eaLines"></div></div><div><h3>Pętle</h3><div id="eaLoops"></div></div></div></div>
    <div class="panel"><h2>Sugestie optymalizacji</h2><p class="sub">Reguły czytają kod maszynowy: pętle, wywołania, dzielenia, operacje na stosie, przestoje w modelu potoku i opcje kompilacji zapisane w ELF. ${Aa.dynamic ? 'Wpływ liczony z udziału w cyklach przebiegu.' : 'Bez profilu wpływ jest oceniany po rodzaju problemu.'}</p><div id="eaSug"></div></div>
    <div class="panel" id="eaFnPanel"></div>`;
    U.$('#eaCore', host).onchange = (ev) => {
      S.elfOpt.core = ev.target.value;
      A.render();
    };
    if (U.$('#eaAll', host))
      U.$('#eaAll', host).onchange = (ev) => {
        S.elfOpt.staticAll = ev.target.checked;
        A.render();
      };
    if (U.$('#eaIt', host))
      U.$('#eaIt', host).onchange = (ev) => {
        S.elfOpt.iters = +ev.target.value;
        A.render();
      };
    U.$$('[data-hidecat]', host).forEach(
      (b) =>
        (b.onclick = () => {
          const id = b.dataset.hidecat;
          S.elfOpt.hide = hide.has(id) ? S.elfOpt.hide.filter((x) => x !== id) : S.elfOpt.hide.concat(id);
          A.render();
        }),
    );
    const pick = (name, line, hl) => {
      S.eaFn = name;
      S.eaLine = line || 0;
      S.eaHl = hl && hl.length ? new Set(hl) : null;
      renderFn(U.$('#eaFnPanel', host), e, Aa);
      U.$('#eaFnPanel', host).scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const bigAll = vis.slice().sort((a, b) => b.size - a.size);
    const big = bigAll.slice(0, TOP);
    const tot = Aa.dynamic ? Aa.totDyn : 0;
    const hotAll = vis
      .filter(ranked(Aa))
      .filter((f) => costOf(Aa, f) > 0)
      .sort((a, b) => costOf(Aa, b) - costOf(Aa, a));
    const barRow = (f, v, val, unit) => ({
      key: f.name,
      label: f.name,
      sub: short(f.path || f.objFile),
      segs: [
        {
          v,
          color: catOf(f.cat).color,
          tip: `<b>${esc(f.name)}</b><br>${esc(catOf(f.cat).label)}<br>${unit === 'cykli' ? U.pl(v, 'cykl', 'cykle', 'cykli') : U.fmt(v) + ' ' + unit}${unit === 'cykli' && tot ? ' (' + U.pct(f.dyn, tot) + ')' : ''}`,
        },
      ],
      val,
      sel: f.name === S.eaFn,
    });
    /** Top 15 with a button under the list that shows all (in a scrolled box) and folds them back. */
    const ranking = (id, flag, all, row) => {
      const box = U.$('#' + id, host),
        more = U.$('#' + id + 'More', host);
      const draw = () => {
        const open = !!S.elfOpt[flag];
        const rows = open ? all : all.slice(0, TOP);
        box.classList.toggle('barsall', open && all.length > TOP);
        Ch.bars(box, rows.map(row), { onPick: (k) => pick(k) });
        if (!rows.length) box.innerHTML = '<p class="muted">Brak danych.</p>';
        more.innerHTML =
          all.length > TOP
            ? `<button class="lnk">${open ? `Zwiń do ${TOP}` : `Pokaż wszystkie (${U.fmt(all.length)})`}</button>`
            : '';
        const b = U.$('button', more);
        if (b)
          b.onclick = () => {
            S.elfOpt[flag] = !open;
            draw();
            if (open) box.scrollIntoView({ block: 'nearest' });
          };
      };
      draw();
    };
    ranking('eaBig', 'bigAll', bigAll, (f) => barRow(f, f.size, U.fmtB(f.size), 'B'));
    ranking('eaCyc', 'cycAll', hotAll, (f) => barRow(f, costOf(Aa, f), tot ? U.pct(f.dyn, tot) : fmtK(f.est), 'cykli'));
    hotSpots(host, Aa, hide, pick);
    sugList(U.$('#eaSug', host), Aa, pick);
    if (!S.eaFn || !Aa.fns.some((f) => f.name === S.eaFn)) {
      const first =
        Aa.fns.filter((f) => f.cat === 'user').sort((a, b) => costOf(Aa, b) - costOf(Aa, a))[0] || big[0] || Aa.fns[0];
      S.eaFn = first ? first.name : null;
      S.eaLine = 0;
      S.eaHl = null;
    }
    renderFn(U.$('#eaFnPanel', host), e, Aa);
  }

  /** One bar per measure (size, cycles): category segments with a 2px gap; the legend doubles as the filter. */
  function composition(Aa, hide) {
    const bar = (field, total, title) => {
      if (!total) return '';
      const segs = EA.CATS.filter((c) => Aa.cats[c.id][field] > 0)
        .map((c) => {
          const v = Aa.cats[c.id][field];
          return `<i style="flex:${v} 1 0;background:${c.color}" data-tip="<b>${esc(c.label)}</b><br>${field === 'size' ? U.fmtB(v) : U.pl(v, 'cykl', 'cykle', 'cykli')} · ${U.pct(v, total)}"></i>`;
        })
        .join('');
      return `<div class="comp"><span class="cl">${title}</span><div class="cb">${segs}</div></div>`;
    };
    const rows = EA.CATS.filter((c) => Aa.cats[c.id].n)
      .map((c) => {
        const x = Aa.cats[c.id];
        return `<button class="catchip${hide.has(c.id) ? ' off' : ''}" data-hidecat="${c.id}" aria-pressed="${!hide.has(c.id)}"><i style="background:${c.color}"></i><b>${esc(c.label)}</b><span>${U.fmtB(x.size)} · ${U.pct(x.size, Aa.text)}${Aa.dynamic ? ' · cykle ' + U.pct(x.dyn, Aa.totDyn) : ''} · ${x.n} f.</span></button>`;
      })
      .join('');
    return `${bar('size', Aa.text, 'rozmiar')}${Aa.dynamic ? bar('dyn', Aa.totDyn, 'cykle') : ''}<div class="catchips">${rows}</div>`;
  }

  /** Without a profile, cycle rankings show only the user's code unless asked: a static estimate of library code
   *  (e.g. printf internals with nested loops) says nothing about whether it ever runs. */
  function ranked(Aa) {
    return (f) => Aa.dynamic || S.elfOpt.staticAll || f.cat === 'user' || f.cat === 'unk';
  }

  /** Which CPU the ELF was built for and which timing model stands in for it; a core without its own model says so. */
  function coreNote(e, det, Aa) {
    const used = Aa.core;
    const feats = det.feats.length ? ` (${det.feats.map(esc).join(', ')})` : '';
    const head = det.name ? `Rdzeń z ELF: <b>${esc(det.name)}</b>${feats}.` : esc(det.why) + '.';
    const lim = det.limits.slice();
    const U2 = Aa.unsup;
    const names = (fs) =>
      fs
        .slice(0, 3)
        .map((f) => `<code>${esc(f.name)}</code>`)
        .join(', ') + (fs.length > 3 ? ' i inne' : '');
    if (U2.vec)
      lim.push(
        `${U.fmt(U2.vec)} instrukcji Helium (MVE) w ${U2.fns.filter((f) => f.vec).length} funkcjach (${names(U2.fns.filter((f) => f.vec))}) liczę po 1 cyklu`,
      );
    if (U2.unknown)
      lim.push(
        `${U.fmt(U2.unknown)} instrukcji, których dekoder nie zna (${names(U2.fns.filter((f) => f.unknown))}), liczę po 1 cyklu`,
      );
    const limTxt = lim.length ? ` Przybliżenia: ${lim.join('; ')}.` : '';
    if (S.elfOpt.core)
      return `<p class="sub">${head} Model cykli wybrany ręcznie: <b>${esc(used.name)}</b>.${limTxt}</p>`;
    if (e.coreId || det.exact)
      return `<p class="sub">${head} Model cykli: <b>${esc(used.name)}</b>, dokładnie ten rdzeń.${limTxt}</p>`;
    if (det.exact === null)
      return `<div class="callout warn">${head} Liczę na modelu <b>${esc(used.name)}</b>: jeśli firmware jest na inny rdzeń, wybierz go w polu „Model rdzenia”.${limTxt}</div>`;
    return `<div class="callout warn"><b>Rdzeń ${esc(det.name)} nie ma jeszcze własnego modelu w CortexLab.</b> ${head} Cykle liczę na najbliższym modelu: <b>${esc(used.name)}</b>${det.why ? ` (${esc(det.why)})` : ''}.${limTxt} Kolejne rdzenie będą dodawane; do tego czasu traktuj cykle jako przybliżenie, a rozmiary i kategorie jako dokładne.</div>`;
  }

  /** Compression of the debug sections that the ELF reader cannot unpack (zstd), '' otherwise. */
  const packed = (Aa) => (Aa && Aa.elf && Aa.elf.debugCompressed) || '';
  /** How to get line info into the ELF: -g changes neither the machine code nor the size of the firmware image.
   *  When the debug sections are there but compressed in a format the reader cannot unpack: how to unpack them. */
  function gHelp(Aa) {
    if (packed(Aa))
      return `Rozpakuj je poleceniem <code>arm-none-eabi-objcopy --decompress-debug-sections plik.elf</code> (albo <code>llvm-objcopy</code>) i wczytaj plik jeszcze raz: kod maszynowy się nie zmieni.`;
    return `Dodaj <code>-g</code>: nie zmienia kodu maszynowego ani rozmiaru firmware (.bin/.hex), dopisuje tylko sekcje <code>.debug_*</code> do pliku .elf. CubeIDE: Properties → C/C++ Build → Settings → MCU/MPU GCC Compiler → Debugging → Debug level <code>-g3</code>. CMake z CubeMX: w <code>gcc-arm-none-eabi.cmake</code> zmień <code>set(CMAKE_C_FLAGS_RELEASE "-Os -g0")</code> na <code>"-Os -g3"</code>.`;
  }
  /** Why there are no line rows at all, as a sentence. */
  const noLinesWhy = (Aa) =>
    packed(Aa)
      ? `Sekcje debug w tym ELF są skompresowane (${esc(packed(Aa))}), a tego formatu nie umiem rozpakować.`
      : 'ELF nie ma informacji o liniach C.';
  function noLines(Aa) {
    const mine = Aa.fns.filter((f) => f.cat === 'user');
    const bare = mine.filter((f) => !f.dbg);
    const files = uniq(bare.map((f) => f.objFile).filter(Boolean));
    return { mine, bare, files, none: !Aa.lines.length };
  }
  function linesNote(Aa) {
    const n = noLines(Aa);
    if (!n.mine.length || n.bare.length * 2 < n.mine.length) return '';
    const list = n.files.length
      ? ` (${n.files
          .slice(0, 6)
          .map((f) => `<code>${esc(f)}</code>`)
          .join(', ')}${n.files.length > 6 ? ` i ${n.files.length - 6} innych` : ''})`
      : '';
    return `<div class="callout warn"><b>${n.none ? noLinesWhy(Aa) : `Twój kod nie ma informacji o liniach C: ${n.bare.length} z ${n.mine.length} funkcji${list}.`}</b> ${n.none ? '' : 'Linie mają tylko biblioteki dołączone z toolchaina. '}Bez nich nie pokażę kodu C, gorących linii ani numerów linii w sugestiach: zostaje asembler, rozmiary i szacunek cykli funkcji. ${gHelp(Aa)}</div>`;
  }

  function hotSpots(host, Aa, hide, pick) {
    const lines = Aa.lines
      .filter((l) => [...l.fns].some((f) => !hide.has(f.cat) && ranked(Aa)(f)))
      .map((l) => ({ l, c: Aa.dynamic ? l.dyn : l.est }))
      .filter((x) => x.c > 0)
      .sort((a, b) => b.c - a.c)
      .slice(0, 12);
    const tot = Aa.dynamic ? Aa.totDyn : lines.reduce((a, x) => a + x.c, 0) || 1;
    const maxL = Math.max(1, ...lines.map((x) => x.c));
    const e = S.elfs[S.ea];
    U.$('#eaLines', host).innerHTML = lines.length
      ? `<div class="hotl">${lines
          .map(({ l, c }) => {
            const f = [...l.fns][0];
            const txt = (srcText(e, l.path) || '').split('\n')[l.line - 1];
            const whys = Object.entries(l.why).sort((a, b) => b[1] - a[1]);
            return `<button class="hl" data-fn="${esc(f.name)}" data-line="${l.line}" data-tip="${esc(`<b>${esc(l.path)}:${l.line}</b><br>${U.pl(c, 'cykl', 'cykle', 'cykli')} · ${l.bytes} B kodu${whys.length ? '<br>przestoje: ' + whys.map(([k, v]) => esc(P.REASON_PL[k] || k) + ' ' + U.fmt(v)).join(', ') : ''}`)}"><span class="hp">${esc(EA.baseFile(l.path))}:${l.line}</span><span class="hcode">${txt ? CL.highlightC(txt.trim()) : `<span class="muted">${esc(f.name)}</span>`}</span><span class="hbar"><i style="width:${((100 * c) / maxL).toFixed(1)}%;background:${catOf(f.cat).color}"></i></span><span class="hv">${Aa.dynamic ? U.pct(c, tot) : fmtK(c)}</span></button>`;
          })
          .join('')}</div>`
      : noLines(Aa).none
        ? packed(Aa)
          ? `<div class="callout warn">${noLinesWhy(Aa)} ${gHelp(Aa)}</div>`
          : '<div class="callout warn">ELF nie ma informacji o liniach C (zbudowany bez <code>-g</code>).</div>'
        : `<div class="callout warn">${Aa.dynamic || S.elfOpt.staticAll ? 'Funkcje z tej listy nie mają informacji o liniach C.' : 'Twój kod nie ma informacji o liniach C (zbudowany bez <code>-g</code>). Linie mają tylko biblioteki: zaznacz „także biblioteki…” wyżej, żeby je zobaczyć.'}</div>`;
    const loops = Aa.loops
      .filter((L) => !hide.has(L.fn.cat) && ranked(Aa)(L.fn) && L.ins.length > 1)
      .map((L) => ({ L, c: Aa.dynamic ? L.incl : L.est }))
      .filter((x) => x.c > 0)
      .sort((a, b) => b.c - a.c)
      .slice(0, 10);
    U.$('#eaLoops', host).innerHTML = loops.length
      ? `<div class="hotl">${loops
          .map(({ L, c }) => {
            const rs = Object.entries((Aa.dynamic && L.why) || L.reasons || {}).sort((a, b) => b[1] - a[1]);
            return `<button class="hl" data-fn="${esc(L.fn.name)}" data-line="${L.line ? L.line.line : 0}" data-tip="${esc(`<b>${esc(L.fn.name)}</b> @0x${(L.addr >>> 0).toString(16)}<br>${L.ins.length} instrukcji${L.perIter ? ', ' + U.fmt(L.perIter, 1) + ' cykli/iterację (model)' : ''}${L.iters ? '<br>' + U.fmt(L.iters) + ' iteracji w przebiegu' : !Aa.dynamic && L.trips ? '<br>' + tripsTxt(L) : ''}${Aa.dynamic && L.incl > L.dyn + 0.5 ? '<br>z wywołanymi funkcjami: ' + U.fmt(L.incl) + ' cykli' : ''}`)}"><span class="hp">↺ ${esc(L.line ? EA.baseFile(L.line.file) + ':' + L.line.line : '0x' + (L.addr >>> 0).toString(16))}</span><span class="hcode"><code>${esc(L.fn.name)}</code> ${L.perIter ? `<small>${U.fmt(L.perIter, 1)} cyk./iter.</small>` : ''} ${rs
              .slice(0, 2)
              .map(
                ([k]) =>
                  `<span class="tag" style="--tc:${P.REASON_COL[k] || 'var(--s7)'}">${esc(P.REASON_PL[k] || k)}</span>`,
              )
              .join(
                ' ',
              )}</span><span class="hbar"><i style="width:${((100 * c) / Math.max(1, loops[0].c)).toFixed(1)}%;background:${catOf(L.fn.cat).color}"></i></span><span class="hv">${Aa.dynamic ? U.pct(c, Aa.totDyn) : fmtK(c)}</span></button>`;
          })
          .join('')}</div>`
      : '<p class="muted">Nie znalazłem pętli.</p>';
    U.$$('.hl[data-fn]', host).forEach((b) => (b.onclick = () => pick(b.dataset.fn, +b.dataset.line)));
  }

  function sugList(host, Aa, pick) {
    const L = Aa.suggestions;
    if (!L.length) {
      host.innerHTML = '<p class="muted">Reguły nie znalazły nic do poprawy.</p>';
      return;
    }
    const cls = { duży: 'sg-hi', średni: 'sg-mid' };
    const e = S.elfs[S.ea];
    host.innerHTML = L.map((s, i) => {
      const txt = s.path && s.line ? (srcText(e, s.path) || '').split('\n')[s.line - 1] : '';
      const loc = s.path && s.line ? EA.baseFile(s.path) + ':' + s.line : s.fn;
      return `<article class="sg ${cls[s.impact] || ''}"><header><span class="imp">wpływ: ${esc(s.impact)} · ${esc(s.kind)}</span><h3>${esc(s.title)}</h3>${s.fn ? `<button class="lnk loc" data-sg="${i}" title="Pokaż w funkcji ${esc(s.fn)}">${esc(loc)}</button>` : ''}</header><div class="why">${s.why}</div>${txt ? `<pre class="sgsrc">${CL.highlightC(txt.trim())}</pre>` : ''}${sugAsm(s, i)}</article>`;
    }).join('');
    U.$$('[data-sg]', host).forEach(
      (b) =>
        (b.onclick = () => {
          const s = L[+b.dataset.sg];
          pick(
            s.fn,
            s.line,
            (s.asm || []).filter((r) => r.hl).map((r) => r.addr),
          );
        }),
    );
  }
  /** Instructions a suggestion is about: address, text with the stack operand marked, C line, note, executions. */
  function sugAsm(s, i) {
    if (!s.asm || !s.asm.length) return '';
    const MAX = 12;
    const rows = s.asm.slice(0, MAX).map((r) => {
      let t = esc(r.text);
      if (r.hl && s.rule === 'loop-stack') t = t.replace(/\[(sp|r7)(, #-?\w+)?\]/, (m) => `<mark>${m}</mark>`);
      return `<div class="sgi${r.hl ? ' hl' : ''}"><span class="ha">${(r.addr >>> 0).toString(16)}</span><span class="hi">${t}</span><span class="hs">${esc(r.src)}</span><span class="hnote">${esc(r.note)}${r.n ? ` · ${U.fmt(r.n)}×` : ''}</span></div>`;
    });
    const more = s.asm.length > MAX ? `<div class="sgi more">… i ${s.asm.length - MAX} więcej</div>` : '';
    return `<details class="sgasm"${i < 3 ? ' open' : ''}><summary>Instrukcje (${s.asm.length})</summary><div class="sgrows">${rows.join('')}${more}</div></details>`;
  }

  // =================================================================== funkcja: C, C + asm, asm
  function renderFn(host, e, Aa) {
    const f = Aa.fns.find((x) => x.name === S.eaFn);
    if (!f) {
      host.innerHTML = '<p class="muted">Wybierz funkcję.</p>';
      return;
    }
    const stats = e.run ? e.run.stats : null;
    const mode = S.elfOpt.mode;
    const byLine = new Map(); // path:line → {path, line, ins:[], cost, bytes, why}
    let fileBytes = new Map();
    f.list.forEach((ins, i) => {
      const lf = CL.ELF.lineFor(e.elf, ins.addr);
      const path = lf ? EA.normPath(lf.file) : '';
      const k = path + ':' + (lf ? lf.line : 0);
      let r = byLine.get(k);
      if (!r) byLine.set(k, (r = { path, line: lf ? lf.line : 0, ins: [], cost: 0, bytes: 0, why: {}, n: 0 }));
      const st = stats ? stats.get(ins.addr) : null;
      r.ins.push({ ins, i, st });
      r.cost += Aa.dynamic ? (st ? st.cyc : 0) : f.w[i];
      r.bytes += ins.size;
      if (st) {
        r.n = Math.max(r.n, st.n);
        for (const w in st.why) r.why[w] = (r.why[w] || 0) + st.why[w];
        if (st.br) r.why.branch = (r.why.branch || 0) + st.br;
      }
      if (path) fileBytes.set(path, (fileBytes.get(path) || 0) + ins.size);
    });
    fileBytes = [...fileBytes.entries()].sort((a, b) => b[1] - a[1]);
    const main = fileBytes.length ? fileBytes[0][0] : '';
    const text = srcText(e, main);
    if (!text && main) fetchSrc(main, () => renderFn(host, e, Aa));
    const fnCost = costOf(Aa, f);
    const maxC = Math.max(1, ...[...byLine.values()].map((r) => r.cost));
    const loopAt = new Set(f.loops.map((L) => L.addr));
    const fcat = Aa.cats[S.elfOpt.fnCat] && Aa.cats[S.elfOpt.fnCat].n ? S.elfOpt.fnCat : '';
    const catF = `<option value="">wszystkie (${U.fmt(Aa.fns.length)})</option>${EA.CATS.filter((c) => Aa.cats[c.id].n)
      .map(
        (c) =>
          `<option value="${c.id}"${c.id === fcat ? ' selected' : ''}>${esc(c.label)} (${U.fmt(Aa.cats[c.id].n)})</option>`,
      )
      .join('')}`;
    const catSel = EA.CATS.map(
      (c) => `<option value="${c.id}"${c.id === f.cat ? ' selected' : ''}>${esc(c.label)}</option>`,
    ).join('');
    const scope = f.path ? 'plik ' + EA.baseFile(f.path) : f.objFile ? 'plik ' + f.objFile : 'funkcję';
    const tot = Aa.dynamic ? Aa.totDyn : 0;
    const notes = estNotes(f);
    const lineless = !byLine.size || [...byLine.values()].every((r) => !r.path);
    host.innerHTML = `<div class="row between"><h2>Funkcja <code>${esc(f.name)}</code></h2>
      <div class="row fnpick"><label class="fld">Kategoria <select id="fnCatF">${catF}</select></label>
      <label class="fld">Szukaj <input id="fnQ" type="search" placeholder="nazwa funkcji" autocomplete="off" value="${esc(S.elfOpt.fnQ || '')}"></label>
      <label class="fld">Funkcja <select id="fnSel"></select></label>
      <div class="seg" role="group" aria-label="Widok">${[
        ['c', 'C'],
        ['mix', 'C + asm'],
        ['asm', 'asm'],
      ]
        .map(
          ([k, l]) =>
            `<button class="${mode === k ? 'on' : ''}" data-mode="${k}" aria-pressed="${mode === k}">${l}</button>`,
        )
        .join('')}</div></div></div>
      <div class="fnmeta">${catTag(f.cat)} <span class="muted" data-tip="${esc(f.why)}">dlaczego?</span>
        <details class="catfix"><summary>zmień</summary><label class="fld inl">Przenieś ${esc(scope)} do <select id="fnCat">${catSel}</select></label></details>
        <span>${f.path ? `<code>${esc(short(f.path))}:${f.line}</code>` : f.objFile ? `<code>${esc(f.objFile)}</code>${f.objGuess ? ' <span class="muted" data-tip="Funkcja globalna bez informacji debug: plik ustalony z położenia w pamięci (linker układa funkcje plikami).">(z położenia)</span>' : ''}` : '<span class="muted">bez informacji debug</span>'}</span>
        <span>${U.fmt(f.size)} B · ${f.nIns} instrukcji</span>
        <span>${Aa.dynamic ? `${U.fmt(f.dyn)} cykli w całym programie${tot ? ' (' + U.pct(f.dyn, tot) + ')' : ''}` : `<span data-tip="${esc(`Szacunek statyczny jednego wywołania, bez uruchamiania. Z wołanymi funkcjami: ${fmtK(f.estIncl != null ? f.estIncl : f.est)} cykli${notes.txt.length ? '; ' + notes.txt.join('; ') : ''}.`)}">szacunek ${fmtK(f.est)} cykli na wywołanie${f.estIncl > f.est + 0.5 ? `, z wołanymi ${fmtK(f.estIncl)}` : ''}</span>`}</span>${Aa.dynamic ? '' : notes.tags.map(([t, tip]) => `<span class="tag" style="--tc:var(--warn)" data-tip="${esc(tip)}">${esc(t)}</span>`).join('')}
        ${f.opt ? `<span class="tag"${f.opt === 'O0' ? ' style="--tc:var(--bad)"' : ''}>-${esc(f.opt)}</span>` : ''}${f.comp ? `<span class="muted">${esc(f.comp)}</span>` : ''}
        ${f.vec ? `<span class="tag" style="--tc:var(--warn)" data-tip="Instrukcje wektorowe Helium (MVE): model rdzenia ich nie zna i liczy po 1 cyklu.">Helium: ${f.vec} instr. poza modelem</span>` : ''}${f.unknown ? `<span class="tag" style="--tc:var(--warn)" data-tip="Instrukcje, których dekoder nie zna: w asemblerze jako .inst, w szacunku po 1 cyklu.">${f.unknown} nieznanych instr.</span>` : ''}</div>
      ${
        f.calls.length
          ? `<p class="sub">Wywołuje: ${uniq(f.calls.map((c) => c.name).filter(Boolean))
              .slice(0, 12)
              .map((n) => `<button class="lnk" data-go-fn="${esc(n)}">${esc(n)}</button>`)
              .join(', ')}</p>`
          : ''
      }
      ${lineless && mode !== 'asm' ? `<div class="callout warn nolines"><b>Brak kodu C dla <code>${esc(f.name)}</code>:</b> ${noLines(Aa).none && packed(Aa) ? `sekcje debug są skompresowane (${esc(packed(Aa))}), a tego formatu nie umiem rozpakować` : `${noLines(Aa).none ? 'ELF nie ma informacji o liniach' : `${f.objFile ? `plik <code>${esc(f.objFile)}</code> skompilowano` : 'tę funkcję skompilowano'} bez informacji o liniach`} (<code>-g</code>)`}, więc nie wiadomo, z której linii pochodzi każda instrukcja. Poniżej asembler z kosztem instrukcji. ${gHelp(Aa)}</div>` : ''}
      ${!lineless && !text && main && mode !== 'asm' ? `<div class="callout">Brak źródła <code>${esc(main)}</code>. ${R.helper.online ? 'Helper nie znalazł tego pliku na dysku. ' : ''}Wskaż folder ze źródłami albo upuść plik .c, żeby zobaczyć kod C. Poniżej linie z numerami i asemblerem.</div>` : ''}
      <div class="scroll tall" id="fnBody">${
        mode === 'asm' || lineless
          ? asmRows(
              f.list.map((ins, i) => ({ ins, i, st: stats ? stats.get(ins.addr) : null })),
              f,
              Aa,
              loopAt,
            )
          : cRows(e, f, Aa, byLine, main, text, maxC, fnCost, loopAt, mode === 'mix' || !text)
      }</div>
      ${loopsHtml(f, Aa)}`;
    // function list: category filter and name search; the current function stays listed even when filtered out
    const sel = U.$('#fnSel', host),
      qIn = U.$('#fnQ', host);
    const matching = () => {
      const q = (S.elfOpt.fnQ || '').trim().toLowerCase();
      return Aa.fns
        .filter((x) => (!fcat || x.cat === fcat) && (!q || x.name.toLowerCase().includes(q)))
        .sort((a, b) => a.name.localeCompare(b.name));
    };
    const fill = () => {
      const L = matching();
      const shown = L.slice(0, 2000);
      const opt = (x) =>
        `<option value="${esc(x.name)}"${x === f ? ' selected' : ''}>${esc(x.name)} · ${U.fmtB(x.size)}</option>`;
      sel.innerHTML =
        (shown.includes(f)
          ? ''
          : opt(f) + `<option disabled>── ${L.length ? `pasuje: ${U.fmt(L.length)}` : 'brak wyników'} ──</option>`) +
        shown.map(opt).join('') +
        (L.length > shown.length
          ? `<option disabled>… i ${U.fmt(L.length - shown.length)} więcej: zawęź wyszukiwanie</option>`
          : '');
    };
    fill();
    const open = (name) => {
      S.eaFn = name;
      S.eaLine = 0;
      S.eaHl = null;
      renderFn(host, e, Aa);
    };
    sel.onchange = (ev) => open(ev.target.value);
    U.$('#fnCatF', host).onchange = (ev) => {
      S.elfOpt.fnCat = ev.target.value;
      const L = matching();
      // switching category opens its most expensive function, unless the current one belongs to it
      if (L.length && !L.includes(f))
        open(L.slice().sort((a, b) => costOf(Aa, b) - costOf(Aa, a) || b.size - a.size)[0].name);
      else fill();
    };
    qIn.oninput = () => {
      S.elfOpt.fnQ = qIn.value;
      fill();
    };
    qIn.onkeydown = (ev) => {
      if (ev.key !== 'Enter') return;
      const L = matching();
      if (!L.length) return;
      const exact = L.find((x) => x.name.toLowerCase() === qIn.value.trim().toLowerCase());
      open((exact || L[0]).name);
      const again = U.$('#fnQ', host);
      if (again) {
        again.focus();
        again.setSelectionRange(again.value.length, again.value.length);
      }
    };
    U.$$('[data-mode]', host).forEach(
      (b) =>
        (b.onclick = () => {
          S.elfOpt.mode = b.dataset.mode;
          renderFn(host, e, Aa);
        }),
    );
    U.$$('[data-go-fn]', host).forEach(
      (b) =>
        (b.onclick = () => {
          if (!Aa.fns.some((x) => x.name === b.dataset.goFn)) return;
          S.eaFn = b.dataset.goFn;
          S.eaLine = 0;
          S.eaHl = null;
          renderFn(host, e, Aa);
        }),
    );
    U.$('#fnCat', host).onchange = (ev) => {
      S.elfOpt.overrides = Object.assign({}, S.elfOpt.overrides, { [f.key]: ev.target.value });
      A.render();
    };
    U.$$('.srow[data-toggle]', host).forEach(
      (r) =>
        (r.onclick = () => {
          const nx = r.nextElementSibling;
          if (nx && nx.classList.contains('sasm')) nx.hidden = !nx.hidden;
        }),
    );
    f.loops.forEach((L, i) => {
      const d = U.$('#lpd' + i, host);
      if (d)
        d.parentElement.addEventListener(
          'toggle',
          () => {
            if (d.dataset.done) return;
            d.dataset.done = 1;
            const r = EA.loopTiming(L.ins, Aa.core, 4);
            P.diagram(d, r.trace, { rows: 40, elf: e.elf });
          },
          { once: true },
        );
    });
    if (S.eaLine) {
      const row = U.$(`.srow[data-line="${S.eaLine}"]`, host);
      if (row) row.classList.add('focus');
      // from a suggestion: scroll to its first instruction, else to the line
      const to = U.$('.hrow.sghl', host) || row;
      if (to) {
        const box = U.$('#fnBody', host);
        box.scrollTop = Math.max(
          0,
          box.scrollTop + to.getBoundingClientRect().top - box.getBoundingClientRect().top - 60,
        );
      }
    }
  }

  function costCell(c, maxC, fnCost, Aa, why) {
    const whys = Object.entries(why || {}).sort((a, b) => b[1] - a[1]);
    const col = whys.length ? P.REASON_COL[whys[0][0]] || 'var(--s8)' : 'var(--dusk)';
    return `<span class="sb"><i style="width:${((100 * c) / maxC).toFixed(1)}%;background:${c ? 'var(--rose)' : 'transparent'}"></i>${
      whys.length
        ? `<i class="hs" style="width:${(
            (100 *
              Math.min(
                c,
                whys.reduce((a, x) => a + x[1], 0),
              )) /
            maxC
          ).toFixed(1)}%;background:${col}"></i>`
        : ''
    }</span><span class="sc">${c ? (Aa.dynamic ? U.fmt(c) : fmtK(c)) : ''}</span><span class="sp">${c && fnCost ? U.pct(c, fnCost) : ''}</span>`;
  }

  function cRows(e, f, Aa, byLine, main, text, maxC, fnCost, loopAt, withAsm) {
    const src = text ? text.split('\n') : null;
    const mine = [...byLine.values()].filter((r) => r.path === main && r.line > 0);
    const other = [...byLine.values()].filter((r) => r.path !== main || !r.line);
    let html = `<div class="srcv"><div class="srow head"><span class="sn">linia</span><span class="st">kod</span><span class="sbt">bajty</span><span class="sb">${Aa.dynamic ? 'cykle' : 'szacunek'}</span><span class="sc"></span><span class="sp">%</span></div>`;
    if (mine.length) {
      const lines = mine.map((r) => r.line);
      let lo = Math.min(...lines),
        hi = Math.max(...lines);
      // include the signature above the first line with code
      if (src) {
        for (let k = lo - 1, g = 0; k >= 1 && g < 6; k--, g++) {
          if (/^\s*($|}|\/\/|\/\*|\*|#)/.test(src[k - 1])) break;
          lo = k;
        }
        while (hi < src.length && hi - Math.max(...lines) < 2 && /^\s*}\s*$/.test(src[hi] || '')) hi++;
      }
      const byNo = new Map(mine.map((r) => [r.line, r]));
      const dense = hi - lo > 400 || !src;
      for (let ln = lo; ln <= hi; ln++) {
        const r = byNo.get(ln);
        if (dense && !r) continue;
        html += srcRow(ln, src ? src[ln - 1] || '' : '', r, maxC, fnCost, Aa, loopAt, withAsm, f);
      }
    }
    if (other.length) {
      html += `<div class="srow sep"><span class="sn"></span><span class="st">Kod wstawiony z innych plików (inline) albo bez numeru linii</span></div>`;
      for (const r of other.sort((a, b) => b.cost - a.cost)) {
        const t = srcText(e, r.path);
        const line = t && r.line ? t.split('\n')[r.line - 1] || '' : '';
        html += srcRow(
          r.line,
          line,
          r,
          maxC,
          fnCost,
          Aa,
          loopAt,
          withAsm,
          f,
          r.path ? EA.baseFile(r.path) + ':' + r.line : '?',
        );
      }
    }
    return html + '</div>';
  }

  function srcRow(ln, code, r, maxC, fnCost, Aa, loopAt, withAsm, f, label) {
    const has = r && r.ins.length;
    const loop = has && r.ins.some((x) => loopAt.has(x.ins.addr));
    const asm = has ? asmRows(r.ins, f, Aa, loopAt, true) : '';
    // instructions picked from a suggestion stay visible even when the asm of the line is folded
    const open = withAsm || (has && S.eaHl && r.ins.some((x) => S.eaHl.has(x.ins.addr)));
    return `<div class="srow${has ? '' : ' cold'}${loop ? ' loop' : ''}"${has ? ` data-toggle="1" title="Kliknij, żeby ${open ? 'zwinąć' : 'rozwinąć'} asembler"` : ''} data-line="${ln}"><span class="sn">${esc(label || String(ln))}</span><span class="st">${code ? CL.highlightC(code) : ''}</span><span class="sbt">${has ? r.bytes : ''}</span>${has ? costCell(r.cost, maxC, fnCost, Aa, r.why) : '<span class="sb"></span><span class="sc"></span><span class="sp"></span>'}</div>${has ? `<div class="sasm"${open ? '' : ' hidden'}>${asm}</div>` : ''}`;
  }

  function asmRows(items, f, Aa, loopAt, nested) {
    const max = Math.max(1, ...items.map((x) => (Aa.dynamic ? (x.st ? x.st.cyc : 0) : f.w[x.i])));
    return `<div class="heat${nested ? ' nested' : ''}">${items
      .map(({ ins, i, st }) => {
        const c = Aa.dynamic ? (st ? st.cyc : 0) : f.w[i];
        const whys = st ? Object.entries(st.why).sort((a, b) => b[1] - a[1]) : [];
        const tip = `<b>${esc(CL.Thumb.insText(ins))}</b><br>${Aa.dynamic ? `wykonań: ${U.fmt(st ? st.n : 0)}, cykli: ${U.fmt(c)}${whys.length ? '<br>przestoje: ' + whys.map(([k, v]) => esc(P.REASON_PL[k] || k) + ' ' + U.fmt(v)).join(', ') : ''}` : `${U.fmt(f.cost[i], 1)} cykli na wykonanie, waga w szacunku ${fmtK(c)}`}`;
        const call = (ins.br === 'bl' || ins.br === 'b') && ins.target >= 0 && Aa.byAddr.get(ins.target);
        return `<div class="hrow${Aa.dynamic && !(st && st.n) ? ' cold' : ''}${loopAt.has(ins.addr) ? ' loop' : ''}${S.eaHl && S.eaHl.has(ins.addr) ? ' sghl' : ''}" data-addr="${(ins.addr >>> 0).toString(16)}" data-tip="${esc(tip)}"><span class="ha">${(ins.addr >>> 0).toString(16)}</span><span class="hi">${esc(CL.Thumb.insText(ins))}${call ? ` <span class="muted">→ ${esc(call.name)}</span>` : ''}</span><span class="hn">${Aa.dynamic && st && st.n ? U.fmt(st.n) + '×' : ''}</span><span class="hb"><i style="width:${((100 * c) / max).toFixed(1)}%"></i>${whys.length ? `<i class="hs" style="width:${((100 * (st.stall + st.br)) / max).toFixed(1)}%;background:${P.REASON_COL[whys[0][0]] || 'var(--s8)'}"></i>` : ''}</span><span class="hc">${c ? (Aa.dynamic ? U.fmt(c) : U.fmt(c, c < 10 ? 1 : 0)) : ''}</span></div>`;
      })
      .join('')}</div>`;
  }

  function loopsHtml(f, Aa) {
    if (!f.loops.length) return '';
    return `<h3 class="mt">Pętle w funkcji (${f.loops.length})</h3><p class="sub">Model potoku dla 4 kolejnych iteracji: skok wstecz wykonany, pozostałe skoki nie. Rozwiń, żeby zobaczyć diagram.</p>${f.loops
      .map((L, i) => {
        const rs = Object.entries(L.reasons || {});
        return `<details class="loopres"><summary><b>Pętla @0x${(L.addr >>> 0).toString(16)}</b>${L.line ? ` · ${esc(EA.baseFile(L.line.file))}:${L.line.line}` : ''}: ${L.ins.length} instr.${L.perIter ? `, <b>${U.fmt(L.perIter, 1)} cykli/iterację</b>` : ''}${L.iters ? `, ${U.fmt(L.iters)} iteracji w przebiegu` : !Aa.dynamic && L.trips ? `, ${tripsTxt(L)}` : ''}${L.depth > 1 ? `, zagnieżdżenie ${L.depth}` : ''} ${rs
          .map(
            ([k, v]) =>
              `<span class="tag" style="--tc:${P.REASON_COL[k] || 'var(--s7)'}">${esc(P.REASON_PL[k] || k)} ${U.fmt(v / 4, 1)}/iter</span>`,
          )
          .join(' ')}</summary><div class="scroll" id="lpd${i}"></div></details>`;
      })
      .join('')}`;
  }

  function uniq(a) {
    return [...new Set(a)];
  }

  // =================================================================== z zakładki Porównanie
  /** Builds of the last comparison that have an ELF, in the comparison's order. Also those without a benchmark
   *  measurement (0 cycles in the window, an interrupt overload, no window at all): the ELF tab needs only the file. */
  function elfKeys() {
    if (!S.results) return [];
    return S.results.order.filter((k) => {
      const m = M(k);
      return !!(m && m.b.bytes);
    });
  }
  /** Opens a build from the comparison in the ELF tab, with the emulator profile and the variant's sources. */
  A.openElf = (key) => {
    const auto = S.elfs.filter((e) => e.auto && e.fromKey !== key);
    if (auto.length) S.elfs = S.elfs.filter((e) => !auto.includes(e));
    const i = entryFor(key);
    if (i >= 0) S.elfs[i].auto = false;
    if (i < 0) return;
    S.ea = i;
    S.eaFn = null;
    A.setTab('elf');
  };
  /** Index of the ELF tab entry for a build of the last comparison (added when missing), -1 without the ELF. */
  function entryFor(key) {
    const m = M(key);
    if (!m || !m.b.bytes) return -1;
    const name = `${m.v.id} · ${m.c.label}`;
    syncEntries();
    let i = S.elfs.findIndex((e) => e.fromKey === key && e.stamp === S.results.stamp);
    if (i < 0) {
      const src = new Map();
      for (const f of m.v.files || []) src.set(f.name, f.code);
      if (S.results.tests) src.set('testy.c', S.results.tests);
      const elf = m.b.elf || CL.ELF.parseELF(m.b.bytes);
      S.elfs.push({
        name,
        bytes: m.b.bytes,
        elf,
        size: m.b.size || CL.ELF.sizeStats(elf),
        harness: true,
        run: m.run,
        coreId: m.core.id,
        src,
        fromKey: key,
        stamp: S.results.stamp,
        variant: m.v.id,
        cfg: m.c.label,
      });
      i = S.elfs.length - 1;
    }
    return i;
  }
  /** Wpisy z porównania po „Przelicz” (Ustawienia → model rdzenia): ten sam ELF dostaje nowy przebieg emulatora,
   *  zamiast zostać przy starym (zmiana S.results.stamp bez nowej kompilacji). */
  function syncEntries() {
    const r = S.results;
    if (!r) return;
    for (const e of S.elfs) {
      if (!e.fromKey || e.stamp === r.stamp) continue;
      const b = r.builds.get(e.fromKey);
      if (!b || b.bytes !== e.bytes || !b.run) continue;
      const m = M(e.fromKey);
      e.run = b.run;
      e.coreId = m ? m.core.id : e.coreId;
      e.stamp = r.stamp;
      e._A = null; // analiza z nowymi statystykami przebiegu (także okno benchmarku w elfdiff.js)
      e._W = null;
    }
  }
  // dla porównania dwóch plików (elfdiff.js)
  CL.ElfView = {
    analysisOf,
    analysisSoon,
    bgJob,
    slice,
    srcText,
    fetchSrc,
    entryCore,
    entryFor,
    syncEntries,
    elfKeys,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
