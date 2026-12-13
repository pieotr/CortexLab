/* CortexLab — widoki: Sugestie, Projekt (CMake, CubeMX Makefile, CubeIDE), Ustawienia (zakładka ELF: elfview.js) */
(function (CL) {
  'use strict';
  const U = CL.U,
    S = CL.S,
    R = CL.Runner,
    H = CL.Harness,
    EX = CL.Examples,
    Ch = CL.Charts,
    A = CL.App,
    V = CL.Views;
  const { M, keysOk, save, esc } = CL.ViewsHelpers;

  // =================================================================== SUGESTIE
  V.sugestie = (el) => {
    const vi = Math.min(S.sgVar || 0, S.variants.length - 1),
      vv = S.variants[vi];
    const profKeys = S.results ? keysOk().filter((k) => k.startsWith(vv.id + '|')) : [];
    const profKey =
      S.sgProf === ''
        ? ''
        : profKeys.includes(S.sgProf)
          ? S.sgProf
          : profKeys.find((k) => /\|O2$/.test(k)) || profKeys[0];
    // są wyniki: analiza rusza sama (także po nowym porównaniu albo zmianie wariantu), bez klikania „Analizuj”
    if (S.results && (!S.suggestions || sgResFor !== S.results || S.sgFor !== vv.id)) {
      analyzeNow(vv, profKey);
      sgResFor = S.results;
    }
    const list = S.suggestions;
    el.innerHTML = `<section class="band">
    <div class="head2"><div><h1>Sugestie optymalizacji</h1><p class="lede">Każda sugestia tworzy <b>nowy wariant</b> kodu, więc oryginał zostaje do porównania.</p>
    ${CL.ViewsHelpers.howTo('<p>Reguły działają offline: szukają w kodzie wzorców, które spowalniają program (łańcuchy akumulacji, double zamiast float, dzielenie w pętli, aliasing, q15 MAC, zmienne „bez zapisu” przy LTO), i biorą pod uwagę profil z emulatora: przestoje i gorące pętle wybranego buildu. Bez profilu porady i liczby cykli dotyczą rdzenia z Ustawień.</p>')}</div>
    <div class="row"><label class="fld">Wariant <select id="sgV">${S.variants.map((v, i) => `<option value="${i}"${i === vi ? ' selected' : ''}>${esc(v.id + ' · ' + v.name)}</option>`).join('')}</select></label>
    <label class="fld">Profil z buildu <select id="sgP"><option value="">bez profilu</option>${profKeys.map((k) => `<option value="${esc(k)}"${k === profKey ? ' selected' : ''}>${esc(M(k).c.label)}</option>`).join('')}</select></label>
    <button class="btn${list || S.results ? '' : ' pri'}" id="sgRun">${list || S.results ? 'Analizuj ponownie' : 'Analizuj kod'}</button></div></div>
    <div id="sgList">${list && S.sgCore ? `<p class="note">Porady i liczby cykli dla rdzenia ${esc(S.sgCore)}.</p>` : ''}${list ? (list.length ? list.map((s, i) => card(s, i, vv)).join('') : '<div class="emptybig"><h2>Nie znalazłem wzorców do poprawy</h2><p>Kod wygląda czysto dla tych reguł. Sprawdź jeszcze zakładkę Potok: tam widać przestoje w gorących pętlach.</p></div>') : '<div class="emptybig"><h2>Kliknij „Analizuj kod”</h2><p>Analiza bierze wybrany wariant. Po porównaniu ruszy sama i weźmie pod uwagę profil z emulatora.</p></div>'}</div>
  </section>`;
    U.$('#sgV', el).onchange = (e) => {
      S.sgVar = +e.target.value;
      S.suggestions = null;
      A.render();
    };
    U.$('#sgP', el).onchange = (e) => {
      S.sgProf = e.target.value;
      analyzeNow(vv, S.sgProf);
      A.render();
    };
    U.$('#sgRun', el).onclick = () => {
      analyzeNow(vv, U.$('#sgP').value);
      A.render();
    };
    U.$$('[data-mk]', el).forEach(
      (b) =>
        (b.onclick = () => {
          const s = S.suggestions[+b.dataset.mk];
          const src = S.variants.find((v) => v.id === S.sgFor) || vv;
          const used = new Set(S.variants.map((v) => v.id));
          const id = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((c) => !used.has(c)) || 'V' + S.variants.length;
          const files = src.files.map((f) =>
            f.name === s.file ? { name: f.name, code: s.code } : Object.assign({}, f),
          );
          const short =
            {
              acc: '4 akumulatory',
              unroll: 'unroll ×4',
              double: 'float zamiast double',
              recip: 'mnożenie przez 1/x',
              restrict: 'restrict',
              volatile: 'volatile',
              smlad: 'SMLAD',
              unswitch: 'warunek przed pętlą',
            }[s.rule] || s.rule;
          S.variants.push({ id, name: src.id + ' + ' + short, files });
          save();
          U.$('#sgList').insertAdjacentHTML(
            'afterbegin',
            `<div class="callout good">Dodano wariant <b>${esc(id)}</b> (${esc(src.id + ' + ' + short)}). <button class="btn pri" id="sgGo">Porównaj teraz</button> <button class="lnk" data-go="kod">otwórz w edytorze</button></div>`,
          );
          U.$('#sgGo').onclick = () => {
            A.setTab('porownanie');
            A.runAll();
          };
          b.disabled = true;
          b.textContent = 'Dodano jako ' + id;
        }),
    );
    U.$$('[data-show]', el).forEach(
      (b) =>
        (b.onclick = () => {
          const s = S.suggestions[+b.dataset.show];
          S.av = S.variants.findIndex((v) => v.id === S.sgFor);
          S.af = Math.max(
            0,
            S.variants[S.av].files.findIndex((f) => f.name === s.file),
          );
          S.fileMode = 'code';
          A.setTab('kod');
          setTimeout(() => CL.App.editor && CL.App.editor.goto(s.line), 30);
        }),
    );
  };
  /** Wyniki, dla których sugestie policzono ostatnio sam (nowe porównanie liczy je od nowa). */
  let sgResFor = null;
  function analyzeNow(vv, pk) {
    const pm = pk ? M(pk) : null;
    // porady i liczby dla rdzenia buildu z profilem, bez profilu dla rdzenia z Ustawień; profil z wybranego benchmarku
    const core = pm ? pm.core : A.coreFor(S.coreId);
    S.suggestions = CL.Suggest.analyze(vv, {
      tests: S.tests,
      core,
      prof: pm ? { run: pm.run, label: pm.label, bench: S.benchIdx } : null,
    });
    S.sgFor = vv.id;
    S.sgCore = core.name;
  }
  function card(s, i, vv) {
    const src = (vv.files.find((f) => f.name === s.file) || {}).code || '';
    const cls = { błąd: 'sg-bad', duży: 'sg-hi', ostrzeżenie: 'sg-warn', średni: 'sg-mid' }[s.impact] || '';
    return `<article class="sg ${cls}"><header><span class="imp">${esc(s.impact === 'błąd' ? 'błąd w buildach -flto' : 'wpływ: ' + s.impact)}</span><h3>${esc(s.title)}</h3>${s.line ? `<span class="loc">${esc(s.file || '')}:${s.line}</span>` : ''}</header>
    <div class="why">${s.why}</div>
    ${s.code ? `<details${i < 2 ? ' open' : ''}><summary>Zmiana w kodzie</summary><div class="diff scroll">${U.diffHtml(src, s.code, 2)}</div></details>` : ''}
    <div class="row">${s.code ? `<button class="btn pri" data-mk="${i}">Utwórz wariant z tą zmianą</button>` : ''}${s.line ? `<button class="btn" data-show="${i}">Pokaż w kodzie</button>` : ''}</div></article>`;
  }

  // =================================================================== PROJEKT
  let scanErr = null; // komunikat ostatniego nieudanego skanowania projektu (toast do zamknięcia przy następnym)
  V.projekt = (el) => {
    const pj = S.project;
    const online = R.helper.online;
    const info = pj.info;
    el.innerHTML = `<section class="band">
    <div class="head2"><div><h1>Firmware z płytki: rozmiar i czas</h1><p class="lede">Wskaż zbudowany projekt STM32: porównam <b>rozmiar</b> całego firmware'u w każdej konfiguracji i <b>czas</b> wybranych plików z algorytmami.</p>
    ${CL.ViewsHelpers.howTo(`<p>Obsługiwane projekty: CMake (CubeMX → CMake, VS Code, CLion; <code>compile_commands.json</code> + <code>build.ninja</code>/<code>link.txt</code>), STM32CubeIDE (folder <code>Debug</code>/<code>Release</code> z <code>makefile</code>, <code>subdir.mk</code> i <code>objects.list</code>) albo Makefile z CubeMX.</p><p>Flagi, include'y, linker script i rdzeń (<code>-mcpu</code>) biorę z opisu budowania. Cały firmware buduję w każdej konfiguracji z zakładki Kod. Do pomiaru czasu wybierasz pliki z algorytmami: powstaje z nich osobny build benchmarkowy bez HAL, a brakujące symbole dostają puste stuby.</p>`, 'Jakie projekty i jak to działa')}</div></div>
    ${online ? '' : `<div class="callout">Ta zakładka wymaga lokalnego helpera (<code>python -m cortexlab</code>), bo korzysta z plików na dysku i z kompilatora. <button class="lnk" data-go="ustawienia">Jak uruchomić helpera</button></div>`}
    <div class="panel"><div class="row"><label class="fld grow">Folder projektu <input id="pjPath" value="${esc(pj.path)}" placeholder="${navigator.platform.startsWith('Win') ? 'C:\\\\STM32\\\\moj_projekt' : '/home/ja/stm32/moj_projekt'}"></label>
      <button class="btn" id="pjBrowse"${online ? '' : ' disabled'}>Przeglądaj…</button><button class="btn pri" id="pjScan"${online ? '' : ' disabled'}>Skanuj</button></div>
      <div id="pjInfo">${info ? infoHtml(info) : '<p class="note">Projekt trzeba raz zbudować w swoim środowisku (CubeIDE: Project → Build; CMake: konfiguracja z <code>CMAKE_EXPORT_COMPILE_COMMANDS</code>, którą szablon CubeMX włącza sam). Przykłady do wypróbowania są w folderze <code>examples/</code> paczki.</p>'}</div></div>
    ${
      info
        ? `<div class="grid2">
      <div class="panel"><h2>1. Rozmiar całego firmware'u</h2><p class="sub">Konfiguracje z zakładki Kod (${S.configs.filter((c) => c.on).length} zaznaczonych). Domyślnie FPU zostaje jak w projekcie.</p>
        <label class="ck"><input type="checkbox" id="pjKeepFpu"${pj.keepFpu !== false ? ' checked' : ''}> zachowaj flagi FPU projektu</label>
        <div class="row"><button class="btn pri" id="pjBuild">Zbuduj firmware we wszystkich konfiguracjach</button></div><div id="pjProg"></div><div id="pjFw">${pj.fw ? '' : ''}</div></div>
      <div class="panel"><h2>2. Benchmark wybranych plików</h2><p class="sub">Zaznacz pliki z algorytmem (bez zależności od HAL). Brakujące symbole dostaną puste stuby.</p>
        <input id="pjFilter" placeholder="filtruj pliki…" aria-label="Filtruj pliki"><div class="flist" id="pjFiles"></div>
        <div id="pjFn"></div><div class="row"><button class="btn pri" id="pjBench">Uruchom benchmark</button></div></div></div>`
        : ''
    }
    ${pj.fw ? '<div class="panel" id="pjFwRes"></div>' : ''}
  </section>`;
    const scan = async () => {
      const path = U.$('#pjPath').value.trim();
      if (scanErr) U.toastDrop(scanErr); // błąd poprzedniego skanowania nie zostaje obok nowego wyniku
      scanErr = null;
      if (!path) {
        scanErr = 'Wpisz ścieżkę folderu projektu albo wybierz go przyciskiem „Przeglądaj…”.';
        U.toast(scanErr, 'err');
        U.$('#pjPath').focus();
        return;
      }
      try {
        // ścieżka i opis projektu zmieniają się razem: po nieudanym skanowaniu zostaje poprzedni projekt z jego ścieżką
        pj.info = await R.api('/api/project/scan', { path });
        pj.path = path;
        save();
        pj.files = [];
        pj.fw = null;
        if (pj.info.core && CL.Timing.CORES[pj.info.core]) {
          S.coreId = pj.info.core;
          if (!S.cores.includes(pj.info.core)) S.cores = [pj.info.core];
          S.configs = EX.presetConfigs('standard', S.cores);
          save();
        }
        A.render();
      } catch (e) {
        scanErr = e.message;
        U.toast(e.message, 'err');
      }
    };
    U.$('#pjScan', el).onclick = scan;
    // Enter w polu ścieżki = Skanuj (jak w formularzu)
    U.$('#pjPath', el).onkeydown = (e) => {
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && R.helper.online) {
        e.preventDefault();
        scan();
      }
    };
    U.$('#pjBrowse', el).onclick = () =>
      browse(U.$('#pjPath').value.trim(), (p) => {
        U.$('#pjPath').value = p;
        scan();
      });
    if (!info) return;
    const kf = U.$('#pjKeepFpu', el);
    kf.onchange = () => {
      pj.keepFpu = kf.checked;
    };
    const drawFiles = () => {
      const q = (U.$('#pjFilter').value || '').toLowerCase();
      const list = info.sources
        .filter((s) => !q || s.rel.toLowerCase().includes(q))
        .filter((s) => /\.(c|cpp|cc)$/i.test(s.file));
      U.$('#pjFiles').innerHTML =
        list
          .slice(0, 300)
          .map(
            (s) =>
              `<label class="ck"><input type="checkbox" data-src="${esc(s.file)}"${pj.files.includes(s.file) ? ' checked' : ''}> ${esc(s.rel)}</label>`,
          )
          .join('') || '<p class="muted">brak plików</p>';
      U.$$('[data-src]').forEach(
        (c) =>
          (c.onchange = async () => {
            const f = c.dataset.src;
            pj.files = c.checked ? pj.files.concat([f]) : pj.files.filter((x) => x !== f);
            await loadFuncs();
          }),
      );
    };
    const loadFuncs = async () => {
      const out = [];
      for (const f of pj.files) {
        try {
          const r = await R.api('/api/fs/read', { path: f });
          out.push({ name: f.split(/[\\/]/).pop(), code: r.text, path: f });
        } catch (e) {
          U.toast(e.message, 'err');
        }
      }
      pj.srcs = out;
      const funcs = out.flatMap((f) => CL.C.scanTop(f.code).funcs.filter((fn) => !fn.isStatic));
      // typy parametrów z plików projektu (typedef, enum, struktury); zapis sprzed formatu 2 przechodzi migrację
      if (pj.bench) pj.bench = H.migrateSpec(pj.bench);
      if (!pj.bench || !pj.bench.calls[0] || !funcs.some((f) => f.name === pj.bench.calls[0].func))
        pj.bench = funcs.length ? H.newSpec(funcs[0], out) : null;
      const call = pj.bench && pj.bench.calls[0];
      U.$('#pjFn').innerHTML = funcs.length
        ? `<label class="fld">Funkcja do pomiaru <select id="pjFnSel">${funcs.map((f) => `<option${call && f.name === call.func ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label><div class="note">${call ? call.args.map((a) => `<code>${esc(a.name)}</code>: ${a.kind === 'buf' ? esc((H.CTYPE[a.type] || '?') + '[' + a.len + '] ' + a.dir + ', ' + (a.fill || '')) : esc(a.value)}`).join(' · ') : ''}<br>Parametry zmienisz po przeniesieniu do zakładki Kod (przycisk niżej).</div><button class="lnk" id="pjToCode">Edytuj parametry i testy w zakładce Kod</button>`
        : pj.files.length
          ? '<p class="muted">W wybranych plikach nie ma funkcji publicznych.</p>'
          : '';
      if (U.$('#pjFnSel'))
        U.$('#pjFnSel').onchange = (e) => {
          const f = funcs.find((x) => x.name === e.target.value);
          pj.bench = H.newSpec(f, out);
          loadFuncs();
        };
      if (U.$('#pjToCode'))
        U.$('#pjToCode').onclick = async () => {
          const fill = () => {
            S.variants = [{ id: 'P', name: 'Projekt', files: out.map((f) => ({ name: f.name, code: f.code })) }];
            S.bench = pj.bench;
            S.exId = '__project';
            S.manualMain = null;
            S.av = 0;
            S.af = 0;
          };
          const name = 'Z projektu ' + (pj.path.split(/[\\/]/).filter(Boolean).pop() || '');
          if (!(await CL.Projects.replaceCode(name, fill))) return;
          save();
          U.toast(
            'Kod z projektu skopiowany do zakładki Kod (do edycji i wariantów). Benchmark projektu nadal kompiluje oryginalne pliki z flagami projektu.',
          );
          A.setTab('kod');
        };
    };
    U.$('#pjFilter', el).oninput = drawFiles;
    drawFiles();
    if (pj.files.length) loadFuncs();
    U.$('#pjBuild', el).onclick = async () => {
      const cfgs = S.configs
        .filter((c) => c.on)
        .map((c) =>
          Object.assign({}, c, {
            fpu: pj.keepFpu !== false ? 'project' : c.fpu,
            id: c.id + (pj.keepFpu !== false ? '' : ''),
          }),
        );
      try {
        const job = await R.api('/api/project/build', { path: pj.path, configs: cfgs, toolchain: S.toolchain });
        const res = await R.waitJob(job.id, (j) => {
          U.$('#pjProg').innerHTML =
            `<div class="pbar"><i style="width:${j.total ? (100 * j.done) / j.total : 0}%"></i></div><span class="muted">${j.done}/${j.total} · ${esc((j.log || []).slice(-1)[0] || '')}</span>`;
        });
        for (const b of res.result.builds)
          if (b.ok) {
            b.bytes = await R.fetchBytes(b.elf);
            b.elfP = CL.ELF.parseELF(b.bytes);
            b.size = CL.ELF.sizeStats(b.elfP);
          }
        pj.fw = { builds: res.result.builds, cfgs };
        A.render();
      } catch (e) {
        U.toast(e.message, 'err');
      }
    };
    U.$('#pjBench', el).onclick = async () => {
      if (!pj.files.length || !pj.bench) {
        U.toast('Zaznacz plik z funkcją do pomiaru', 'err');
        return;
      }
      const cfgs = S.configs.filter((c) => c.on);
      const fake = { id: 'P', name: 'Projekt', files: pj.srcs.map((f) => ({ name: f.name, code: f.code })) };
      const vf = H.variantFiles(fake, pj.bench, S.exId === '__project' ? S.tests : '', null);
      const shared = {
        'cl_main.c': vf.files['cl_main.c'],
        'cl_user.h': vf.files['cl_user.h'],
        'testy.c': vf.files['testy.c'],
      };
      try {
        const job = await R.api('/api/project/bench', {
          path: pj.path,
          sources: pj.files,
          shared,
          configs: cfgs.map((c) => ({ id: c.id, label: c.label, opt: c.opt, lto: c.lto, fpu: c.fpu, flags: c.flags })),
          toolchain: S.toolchain,
        });
        const res = await R.waitJob(job.id, (j) => {
          U.$('#pjProg') && (U.$('#pjProg').innerHTML = `<span class="muted">benchmark ${j.done}/${j.total}</span>`);
        });
        for (const b of res.result.builds) {
          b.variant = 'P';
          if (b.ok) b.bytes = await R.fetchBytes(b.elf);
        }
        const stubs = res.result.builds.find((b) => b.stubs);
        const prevVariants = S.variants;
        S.variants = [fake];
        await A.analyzeBuilds(
          { builds: res.result.builds, toolchain: res.result.toolchain },
          [{ id: 'P' }],
          cfgs,
          'project',
          false,
        );
        S.variants = prevVariants;
        if (stubs) U.toast('Dodano puste stuby dla brakujących symboli (np. HAL). Szczegóły w logu buildu.');
        A.setTab('porownanie');
      } catch (e) {
        U.toast(e.message, 'err');
      }
    };
    if (pj.fw) fwResults(U.$('#pjFwRes', el));
  };
  function infoHtml(i) {
    return `<dl class="kv"><dt>typ projektu</dt><dd>${esc(i.kind || 'CMake')}</dd><dt>rdzeń</dt><dd>${i.core ? esc(CL.Timing.CORES[i.core].name) + ' (model czasowy ustawiony automatycznie)' : '<span class="muted">nie rozpoznano, używam ' + esc(S.core.name) + '</span>'}</dd>${i.compile_commands ? `<dt>compile_commands</dt><dd><code>${esc(i.compile_commands)}</code></dd>` : ''}<dt>plików źródłowych</dt><dd>${i.sources.length}</dd><dt>linker</dt><dd>${i.link ? esc(i.link.source) + ' → <code>' + esc(i.link.target) + '</code>' : '<span class="badt">nie znaleziono</span>'}</dd><dt>linker script</dt><dd><code>${esc(i.ldscript || '—')}</code></dd><dt>MCU</dt><dd>${esc(
      Object.entries(i.mcu)
        .map(([k, v]) => k + '=' + v)
        .join(', ') || '—',
    )}</dd></dl>${(i.warnings || []).map((w) => `<div class="callout">${esc(w)}</div>`).join('')}`;
  }
  function fwResults(el) {
    const fw = S.project.fw;
    const ok = fw.builds.filter((b) => b.ok);
    const lbl = (id) => (fw.cfgs.find((c) => c.id === id) || {}).label || id;
    const fails = fw.builds.filter((b) => !b.ok);
    const all = new Map();
    ok.forEach((b) =>
      b.size.funcs.forEach((f) => {
        const r = all.get(f.name) || {};
        r[b.config] = f.size;
        all.set(f.name, r);
      }),
    );
    const top = [...all.entries()]
      .map(([n, r]) => ({
        n,
        r,
        mx: Math.max(...Object.values(r)),
        spread: Math.max(...Object.values(r)) - Math.min(...ok.map((b) => r[b.config] || 0)),
      }))
      .sort((a, b) => b.spread - a.spread)
      .slice(0, 25);
    el.innerHTML = `<h2>Firmware: rozmiar w ${ok.length === 1 ? 'jednej konfiguracji' : `${ok.length} konfiguracjach`}</h2>${fails.length ? `<div class="callout bad">${fails.length === 1 ? 'Jeden build się nie powiódł' : `${U.pl(fails.length, 'build', 'buildy', 'buildów')} ${U.plw(fails.length, '', 'się nie powiodły', 'się nie powiodło')}`}: ${fails.map((b) => esc(lbl(b.config))).join(', ')}<pre class="log">${esc(fails[0].log.slice(0, 3000))}</pre></div>` : ''}
    <div class="grid2"><div><h3>Flash</h3><div id="fwF"></div></div><div><h3>RAM (.data + .bss)</h3><div id="fwR"></div></div></div>
    <h3>Funkcje, które najbardziej zmieniają rozmiar</h3><div class="scroll"><table class="tbl"><thead><tr><th>funkcja</th>${ok.map((b) => `<th class="n">${esc(lbl(b.config))}</th>`).join('')}</tr></thead><tbody>${top.map((t) => `<tr><td><code>${esc(t.n)}</code></td>${ok.map((b) => `<td class="n">${t.r[b.config] != null ? U.fmt(t.r[b.config]) : '<span class="muted">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    Ch.bars(
      U.$('#fwF', el),
      ok.map((b) => ({
        label: lbl(b.config),
        segs: [
          { v: b.size.cat.text, color: 'var(--s1)', tip: '.text ' + U.fmtB(b.size.cat.text) },
          { v: b.size.cat.rodata, color: 'var(--s3)', tip: '.rodata ' + U.fmtB(b.size.cat.rodata) },
          { v: b.size.cat.data, color: 'var(--s4)', tip: '.data ' + U.fmtB(b.size.cat.data) },
        ],
        val: U.fmtB(b.size.flash),
      })),
    );
    Ch.bars(
      U.$('#fwR', el),
      ok.map((b) => ({
        label: lbl(b.config),
        segs: [
          { v: b.size.cat.data, color: 'var(--s4)' },
          { v: b.size.cat.bss, color: 'var(--s7)' },
        ],
        val: U.fmtB(b.size.ram),
      })),
    );
  }
  async function browse(start, pick, title) {
    const m = U.$('#modal');
    // first: pierwsze otwarcie okna; ścieżka z pola, która nie istnieje (literówka, usunięty folder), otwiera
    // najbliższy istniejący folder nadrzędny, a w ostateczności folder domowy, zamiast samego komunikatu o błędzie
    const go = async (p, first) => {
      try {
        let r = null;
        for (let q = p; ; ) {
          try {
            r = await R.api('/api/fs/list', { path: q });
            break;
          } catch (e) {
            const up = q.replace(/[\\/]+$/, '').replace(/[\\/][^\\/]*$/, '');
            if (!first || e.net || !q) throw e;
            q = up && up !== q ? up : '';
          }
        }
        m.innerHTML = `<div class="dlg wide" role="dialog" aria-modal="true" aria-labelledby="fsT"><h2 id="fsT">${esc(title || 'Wybierz folder projektu')}</h2><p class="muted"><code>${esc(r.path || 'dyski')}</code>${r.is_project ? ' <span class="tag">projekt CMake ze skompilowanym buildem</span>' : ''}</p><div class="flist tall">${r.parent && r.path ? `<button class="fitem" data-p="${esc(r.parent)}">⬑ ..</button>` : ''}${r.dirs.map((d) => `<button class="fitem" data-p="${esc(r.path ? r.path.replace(/[\\/]$/, '') + '/' + d : d)}">▸ ${esc(d)}</button>`).join('')}</div><div class="row end"><button class="btn" id="brC">Anuluj</button><button class="btn pri" id="brOk"${r.path ? '' : ' disabled'}>Wybierz ten folder</button></div></div>`;
        m.classList.add('show');
        U.$$('.fitem', m).forEach((b) => (b.onclick = () => go(b.dataset.p)));
        U.$('#brC').onclick = () => m.classList.remove('show');
        U.$('#brOk').onclick = () => {
          m.classList.remove('show');
          pick(r.path);
        };
      } catch (e) {
        U.toast(e.message, 'err');
      }
    };
    go(start || '', true);
  }

  // =================================================================== USTAWIENIA
  V.ustawienia = (el) => {
    const h = R.helper;
    const st = h.status || {};
    const tcs = h.online ? st.toolchains || [] : [];
    const cur = (R.pickToolchain(tcs, S.toolchain, st.default_toolchain) || {}).id;
    const core = S.core,
      mem = core.mem || {};
    const hasGcc = tcs.some((t) => t.kind === 'gcc');
    const prov = st.provision && st.provision.state === 'running' ? st.provision : null;
    // instruction costs that cannot be 0 cycles (a 0 makes e.g. every pipelined LDR free)
    const MIN1 = new Set([
      'clockMHz',
      'ldCycles',
      'ldPipelined',
      'stImmCycles',
      'stRegCycles',
      'ldrdCycles',
      'fpLdCycles',
      'mulCycles',
      'mlaCycles',
      'divMin',
      'divMax',
    ]);
    // górne granice pól modelu: zegar w MHz, fpOoo to przełącznik 0/1, reszta to cykle
    const cpMax = (k) => (k === 'clockMHz' ? 2000 : k === 'fpOoo' ? 1 : 200);
    const P2 = core.m55
      ? m55Params()
      : [
          ['clockMHz', 'Zegar [MHz]', 'do przeliczenia cykli na µs'],
          ['branchP', 'P: koszt wykonanego skoku', '1+P cykli (B, B<war>, BX LR)'],
          ['blP', 'P: BL', '1+P cykli'],
          ['cbP', 'P: CBZ/CBNZ wykonany', '1+P cykli; 0 = jak skok B'],
          ['ldCycles', 'LDR', 'cykle pojedynczego odczytu'],
          ['ldPipelined', 'LDR po LDR', 'kolejny niezależny odczyt'],
          ['stImmCycles', 'STR', 'zapis z przesunięciem stałym'],
          ['aguPenalty', 'kara AGU', 'adres z wyniku ALU tuż przed'],
          ['mlaCycles', 'MLA', 'mnożenie z akumulacją'],
          ['divMin', 'UDIV/SDIV min', ''],
          ['divMax', 'UDIV/SDIV max', ''],
          ['irqEntry', 'wejście w przerwanie', 'cykle'],
          ['irqExit', 'wyjście z przerwania', 'cykle'],
          ['irqTail', 'tail-chaining', 'cykle'],
        ];
    if (!core.m55 && !core.dual)
      P2.splice(
        2,
        0,
        ['bxP', 'P: skok z rejestru', 'BX Rm, BLX Rm, MOV PC, ISB'],
        ['popPcP', 'P: POP {pc} / LDM z PC', '1+N+P'],
        ['alignP', 'cel skoku: 32-bit pod adresem 4n+2', '+ cykle'],
      );
    if (core.hasFPU && !core.m55)
      P2.push(
        ['fpAddLat', 'VADD/VSUB latencja', ''],
        ['fpMulLat', 'VMUL latencja', ''],
        ['fpMacOcc', 'VFMA/VMLA zajętość FPU', ''],
        ['fpMacLat', 'VFMA latencja', ''],
        ['fpMacAccLat', 'VFMA → VFMA przez akumulator', 'cykle'],
        ['fpDivOcc', 'VDIV/VSQRT zajętość', ''],
        ['irqLazyFp', 'odłożenie kontekstu FPU', 'cykle'],
      );
    if (core.hasFPU && !core.m55 && !core.dual)
      P2.push(
        ['fpOoo', 'liczby całkowite w cieniu VFMA/VDIV', '1 = tak (ACTLR.DISOOFP = 0), 0 = nie'],
        ['fpStCycles', 'VSTR', 'cykle (pomiar na M4 i GCC: 1, tabela TRM: 2)'],
      );
    if (core.irqLazySave !== undefined && !core.m55)
      P2.push(['irqLazySave', 'leniwe odłożenie FPU w ISR', 'cykle, przy pierwszej instrukcji FPU procedury']);
    if (core.dual)
      P2.push(
        ['bpMispredict', 'błędna predykcja skoku', 'cykle'],
        ['bpFirst', 'pierwszy skok (zimny BTAC)', ''],
        ['ldLat', 'latencja odczytu', ''],
        ['ldAguPenalty', 'wynik odczytu jako adres', '+ cykle'],
        ['shiftLat', 'przesunięcie wyniku poprzedniej instrukcji', '+ cykle'],
        ['mulLat', 'latencja MUL', ''],
        ['fpMlaLat', 'VMLA latencja', ''],
        ['dpAddLat', 'VADD.F64 latencja', ''],
        ['dpMulLat', 'VMUL.F64 latencja', ''],
        ['dpDivLat', 'VDIV.F64 latencja', ''],
      );
    el.innerHTML = `<section class="band">
    <div class="head2"><div><h1>Ustawienia</h1><p class="lede">Kompilator, modele rdzeni i pamięci. Zmiana modelu przelicza wyniki bez ponownej kompilacji.</p></div></div>
    <div class="grid2">
      <div class="panel"><h2>Kompilator</h2>
      ${
        h.online
          ? `
        ${!hasGcc ? `<div class="callout"><b>Nie znaleziono arm-none-eabi-gcc.</b> Wskaż istniejący GCC (np. ze STM32CubeIDE albo CubeCLT) albo pobierz go jednym kliknięciem. Nic nie jest pobierane bez Twojej decyzji.</div>` : ''}
        ${tcs.length ? `<div class="tclist">${tcs.map((t) => `<label class="tc"><input type="radio" name="tc" value="${esc(t.id)}"${t.id === cur ? ' checked' : ''}><b>${esc(t.kind === 'gcc' ? 'GCC ' + t.version : 'clang ' + t.version)}</b><small>${esc(t.source)} · <code>${esc(t.path)}</code></small>${t.problem ? `<small class="err">Niekompletny: ${esc(t.problem)}</small>` : ''}${t.mve_problem ? `<small class="warn">Cortex-M55: ${esc(t.mve_problem)}</small>` : ''}</label>`).join('')}</div>` : ''}
        ${(st.custom_toolchains || []).length ? `<h3 class="mt">Dodane ręcznie</h3><div class="tclist">${st.custom_toolchains.map((p, i) => `<div class="tc row"><code class="grow">${esc(p)}</code><button class="btn sm" data-tcrm="${i}" aria-label="Usuń ścieżkę ${esc(p)}">Usuń</button></div>`).join('')}</div>` : ''}
        <h3 class="mt">Wskaż GCC</h3>
        <div class="row"><label class="fld grow">Ścieżka do arm-none-eabi-gcc albo folderu bin <input id="tcPath" placeholder="${st.platform === 'win32' ? 'C:\\ST\\STM32CubeIDE_1.16.0\\…\\tools\\bin' : '/opt/st/stm32cubeide/…/tools/bin'}"></label><button class="btn" id="tcBrowse">Przeglądaj…</button><button class="btn" id="tcAdd">Dodaj</button></div>
        <h3 class="mt">Pobierz GCC</h3>
        <p class="sub">xPack GNU Arm Embedded GCC 15.2.1 (GitHub, ${esc(st.xpack || 'brak paczki dla tego systemu')}), ok. 150–300 MB, do folderu <code>toolchains/</code> obok aplikacji. Suma SHA-256 jest sprawdzana przed rozpakowaniem. Gdy GitHub jest niedostępny, aplikacja próbuje oficjalnych paczek Arm; ich sumę sprawdza, jeśli Arm ją publikuje (plik <code>.sha256asc</code>), a w przeciwnym razie tylko zapisuje to w logu.</p>
        <div class="row"><button class="btn pri" id="tcDl"${prov ? ' disabled' : ''}>${prov ? 'Pobieranie trwa…' : 'Pobierz GCC'}</button>${prov ? '<button class="btn" id="tcCancel">Przerwij</button>' : ''}<button class="btn" id="tcRef">Wykryj ponownie</button></div><div id="tcProg"></div>
        <h3 class="mt">Autotest kompilatora</h3>
        <p class="sub">Kompiluje program testowy dla każdego rdzenia (M0…M55, LTO, soft-float, -Ofast), uruchamia go w emulatorze i sprawdza wyniki. Pokazuje, czy kompilator, newlib-nano i libgcc działają z CortexLab.</p>
        <div class="row"><button class="btn" id="tcTest"${tcs.length ? '' : ' disabled'}>Uruchom autotest</button></div><div id="tcTestRes"></div>
        <p class="note">Wykrywanie sprawdza: PATH, STM32CubeIDE (plugin gnu-tools-for-stm32), STM32CubeCLT, katalogi ARM GNU Toolchain i folder <code>toolchains/</code>. Można mieć kilka kompilatorów i przełączać je tutaj.</p>`
          : `<div class="callout"><b>Tryb offline (strona w przeglądarce).</b> Strona nie może sama uruchomić kompilatora, więc działają tylko gotowe przykłady. Żeby kompilować własny kod prawdziwym GCC:<ol><li>Rozpakuj paczkę CortexLab.</li><li>Uruchom <code>CortexLab.bat</code> (Windows) albo <code>./cortexlab.sh</code> (Linux/macOS), ewentualnie <code>python -m cortexlab</code>. Wymagany Python 3.10+, bez dodatkowych pakietów.</li><li>W Ustawieniach wskaż GCC albo kliknij „Pobierz GCC”.</li></ol>Bez kompilatora możesz też w zakładce <b>ELF</b> przeciągnąć pliki .elf zbudowane samodzielnie.</div>`
      }
      </div>
      <div class="panel"><div class="row between"><h2>Model rdzenia</h2><label class="fld"><select id="coreSel">${TMd()
        .CORE_ORDER.map(
          (id) => `<option value="${id}"${id === S.coreId ? ' selected' : ''}>${esc(TMd().CORES[id].name)}</option>`,
        )
        .join('')}</select></label></div>
        <p class="sub">${esc(core.family)} · ${core.stages} etap${core.stages > 4 ? 'ów' : 'y'} potoku${core.dual ? ', dual-issue' : core.m55 ? ', pary 16-bit, Helium (MVE)' : ''} · ${core.hasFPU ? (core.hasDP ? (core.m55 ? 'FPU SP+DP+FP16' : 'FPU SP+DP') : 'FPU SP') : 'bez FPU'} · ${core.hasDSP ? 'DSP' : 'bez DSP'} · <code class="nw">-mcpu=${esc(core.gcc.cpu)}</code>${core.gcc.fpu ? ` <code class="nw">-mfpu=${esc(core.gcc.fpu)}</code>` : ''}</p>
        <h3 class="mt">Pamięć programu</h3>
        <div class="row memrow"><label class="fld">Model <select id="memM"><option value="ideal"${mem.model === 'ideal' ? ' selected' : ''}>idealna (RAM, trafienia ART)</option><option value="flash"${mem.model === 'flash' ? ' selected' : ''}>flash + wait-state'y + ART</option><option value="cache"${mem.model === 'cache' ? ' selected' : ''}>cache I/D (M7, M55)</option><option value="tcm"${mem.model === 'tcm' ? ' selected' : ''}>TCM (bez oczekiwania)</option></select></label>
        <label class="fld sm" data-tip="Model „flash”: cykle oczekiwania na odczyt z flash przy danym zegarze (np. STM32F4 przy 168 MHz: 5).">wait-states <input id="memWs" type="number" min="0" max="15" step="1" value="${mem.ws}" aria-label="wait-states flash"></label><label class="ck" data-tip="Model „flash”: akcelerator ART (bufor prefetch i cache instrukcji STM32) ukrywa większość wait-state'ów."><input type="checkbox" id="memArt"${mem.art ? ' checked' : ''}> ART</label>
        <label class="fld sm" data-tip="Model „cache I/D” (M7, M55): koszt chybienia w cyklach.">chybienie cache [cykle] <input id="memMiss" type="number" min="0" max="100" step="1" value="${mem.miss}" aria-label="chybienie cache w cyklach"></label>${
          core.id === 'm4' && TMd().MEM_G4
            ? `<button class="btn sm" id="memG4" data-tip="Flash STM32G4 z ART i modelem jednostki pobierania, dopasowany do pomiarów na NUCLEO-G474RE; wait-state'y według zegara modelu (RM0440, zakres 1 boost).">STM32G4 (NUCLEO-G474RE)</button>`
            : ''
        }</div>
        ${
          TMd().MEM_META
            ? `<details class="memadv mt"><summary>Zaawansowane: jednostka pobierania i magistrale (model „flash”)</summary><p class="sub">Parametry dopasowane do pomiarów na NUCLEO-G474RE. „bufor pobrań” 0 wyłącza model jednostki pobierania (prostszy model linii 128-bit). Wartość STM32G4 w nawiasie.</p><table class="tbl ptab"><tbody>${TMd()
                .MEM_META.filter((x) => x.key !== 'ws')
                .map((x) => {
                  const sk = x.src || 'model';
                  return `<tr><td>${esc(x.label)} <span class="src src-${sk}" title="źródło wartości STM32G4">${esc(TMd().SRC_LABEL[sk] || sk)}</span><br><small class="muted">${esc(x.ref || '')}${x.note ? ' · ' + esc(x.note) : ''}</small></td><td class="nw"><input type="number" class="sm" data-mp="${x.key}" min="${x.min}" max="${x.max}" step="${x.step || 1}" value="${mem[x.key] != null ? mem[x.key] : 0}" aria-label="${esc(x.label)}"> <small class="muted">(${x.g4})</small></td></tr>`;
                })
                .join('')}</tbody></table></details>`
            : ''
        }
        <div class="scroll"><table class="tbl ptab">${paramGroups(P2)
          .map(
            (g) =>
              `<tbody><tr class="pgrp"><th colspan="2" scope="rowgroup">${esc(g.name)}</th></tr>${g.rows
                .map(([k, l, d]) => {
                  const src = CL.Timing.provenance(core.id, k);
                  return `<tr><td>${esc(l)} <span class="src src-${src.key}" title="źródło wartości domyślnej">${esc(src.label)}</span>${d ? `<br><small class="muted">${esc(d)}</small>` : ''}</td><td><input type="number" step="1" min="${MIN1.has(k) ? 1 : 0}" max="${cpMax(k)}" data-cp="${k}" value="${core[k]}" class="sm" aria-label="${esc(l)}"></td></tr>`;
                })
                .join('')}</tbody>`,
          )
          .join('')}</table></div>
        <p class="err" id="cpErr" role="alert" hidden></p>
        <div class="row"><button class="btn" id="cpReset">Przywróć wartości domyślne</button><button class="btn pri" id="cpApply">Zastosuj i przelicz</button></div>
      </div>
    </div>
    <div class="panel"><h2>Skąd biorą się liczby</h2><p>Rdzenie M0, M0+, M3, M4 i M33 są modelowane jako potok in-order (scoreboard): instrukcja startuje, gdy wolny jest etap wykonania (i FPU, jeśli go używa), a jej argumenty są gotowe. Dla M0, M0+, M3 i M4 czasy instrukcji pochodzą z dokumentacji technicznej ARM (Technical Reference Manual), a latencje FPU M4 z TRM (tab. 7-1) i modelu potoku w GCC (<code>gcc/config/arm/cortex-m4-fpu.md</code>). Model M4 sprawdzono na płytce NUCLEO-G474RE (STM32G474RE, Cortex-M4F r0p1): tam, gdzie płytka różni się od TRM (np. VSTR i VMOV między rejestrem rdzenia a FPU: 1 cykl zamiast 2, POP {pc} do 32-bitowej instrukcji pod 4n+2: P = 4), model idzie za pomiarem, a parametr ma źródło <b>pomiary</b>. ARM nie publikuje czasów instrukcji dla M33, więc model używa wartości M4, także tych zmierzonych. Co płytka pokazała i czego model jeszcze nie liczy: lekcja „Co pokazała płytka NUCLEO-G474RE” (Nauka, rdzeń M4) i panel „Pewność modelu” w zakładce Analiza.</p>
      <p>Cortex-M7 wydaje do dwóch instrukcji na cykl. ARM nie publikuje dla niego tabel, więc reguły parowania i latencje pochodzą z niezależnych pomiarów na STM32H730, uzupełnionych modelem <code>gcc/config/arm/cortex-m7.md</code>. Kara za błędną predykcję skoku to założenie. Opóźnienie wejścia w przerwanie pochodzi z publikacji ARM; wyjście i koszt odkładania FPU to założenia.</p>
      <p>Przy każdym parametrze w tabeli obok widać źródło wartości domyślnej: <b>TRM</b>, <b>ARM</b> (inne publikacje ARM), <b>GCC</b> (model potoku), <b>pomiary</b>, <b>typowe</b> (taktowanie rodziny STM32) albo <b>założenie</b>. Trend i różnice między wariantami są wiarygodne; liczby bezwzględne sprawdzaj na płytce licznikiem <code>DWT-&gt;CYCCNT</code>. Pełna lista źródeł: <code>docs/SOURCES.md</code>.</p></div>
  </section>`;
    U.$('#coreSel', el).onchange = (e) => {
      U.toastDrop('Popraw pol'); // prośba dotyczyła pól poprzedniego rdzenia
      S.coreId = e.target.value;
      save();
      A.render();
    };
    if (h.online) {
      U.$$('input[name=tc]', el).forEach(
        (r) =>
          (r.onchange = async () => {
            S.toolchain = r.value;
            save();
            await R.api('/api/toolchains/default', { id: r.value }).catch(() => {});
            A.renderStatus();
          }),
      );
      U.$('#tcAdd', el).onclick = async () => {
        try {
          const p = U.$('#tcPath').value.trim();
          if (!p) {
            U.toast('Wpisz ścieżkę albo użyj „Przeglądaj…”', 'err');
            return;
          }
          const r = await R.api('/api/toolchains/add', { path: p });
          await R.probe();
          A.renderStatus();
          A.render();
          if (!(r.toolchains || []).some((t) => t.kind === 'gcc'))
            U.toast('Pod tą ścieżką nie znalazłem działającego arm-none-eabi-gcc', 'err');
        } catch (e) {
          U.toast(e.message, 'err');
        }
      };
      // własna ścieżka (także taka, która już nie działa): usunięcie z listy i z ustawień helpera
      U.$$('[data-tcrm]', el).forEach(
        (b) =>
          (b.onclick = async () => {
            const p = (st.custom_toolchains || [])[+b.dataset.tcrm];
            if (p == null || !(await U.dialog('Usunąć ścieżkę?', { text: p, ok: 'Usuń', danger: true }))) return;
            try {
              await R.api('/api/toolchains/remove', { path: p });
              await R.probe();
              A.renderStatus();
              A.render();
            } catch (e) {
              U.toast(e.message, 'err');
            }
          }),
      );
      U.$('#tcBrowse', el).onclick = () =>
        browse(
          U.$('#tcPath', el).value.trim(),
          (p) => {
            U.$('#tcPath', el).value = p;
          },
          'Folder z arm-none-eabi-gcc (bin)',
        );
      U.$('#tcRef', el).onclick = async (ev) => {
        const b = ev.currentTarget;
        b.disabled = true;
        b.textContent = 'Szukam…';
        await R.probe(true);
        if (!R.helper.online) U.toast(R.NET_ERROR, 'err');
        A.renderStatus();
        A.render();
      };
      const watch = async (id) => {
        try {
          await R.waitJob(id, (j) => {
            const pg = U.$('#tcProg');
            if (pg)
              pg.innerHTML = `<div class="pbar"><i style="width:${j.total > 1 ? ((100 * j.done) / j.total).toFixed(1) : 3}%"></i></div><span class="muted">${U.fmt(j.done / 1048576, 0)} / ${j.total > 1 ? U.fmt(j.total / 1048576, 0) : '?'} MB · ${esc((j.log || []).slice(-1)[0] || '')}</span>`;
          });
          U.toast('GCC zainstalowany', 'ok');
        } catch (e) {
          U.toast(e.message, 'err');
        }
        await R.probe();
        A.renderStatus();
        A.render();
      };
      if (prov) watch(prov.id);
      U.$('#tcDl', el).onclick = async () => {
        if (
          !(await U.dialog('Pobrać GCC?', {
            text: 'xPack GNU Arm Embedded GCC 15.2.1 (ok. 150–300 MB) zostanie pobrany z GitHub do folderu toolchains/ obok CortexLab, sprawdzony sumą SHA-256 i ustawiony jako domyślny kompilator.',
            ok: 'Pobierz',
          }))
        )
          return;
        try {
          const job = await R.api('/api/toolchains/download', {});
          A.render();
          watch(job.id);
        } catch (e) {
          U.toast(e.message, 'err');
        }
      };
      const cancel = U.$('#tcCancel', el);
      if (cancel)
        cancel.onclick = async () => {
          await R.api('/api/jobs/' + prov.id + '/cancel', {});
          U.toast('Przerywam pobieranie…');
        };
      U.$('#tcTest', el).onclick = async () => {
        const out = U.$('#tcTestRes', el);
        out.innerHTML = '<p class="muted">Kompiluję…</p>';
        const checked = U.$('input[name=tc]:checked', el);
        try {
          out.innerHTML = await selftest(checked ? checked.value : S.toolchain || cur);
        } catch (e) {
          out.innerHTML = `<div class="err">${esc(e.message)}</div>`;
        }
      };
    }
    // pola modelu: liczby całkowite w zakresie pola (min/max/step); zła wartość nie trafia do modelu
    const readCore = () => {
      const bad = [];
      const val = (i, label) => {
        const min = Number(i.min),
          max = Number(i.max),
          step = Number(i.step) || 1;
        const raw = String(i.value).trim().replace(',', '.');
        const v = raw === '' ? NaN : Number(raw);
        const ok = Number.isInteger(v) && v >= min && v <= max && (v - min) % step === 0;
        if (ok) i.removeAttribute('aria-invalid');
        else i.setAttribute('aria-invalid', 'true');
        if (!ok) {
          bad.push({ i, label, min, max, step });
          return null;
        }
        return v;
      };
      const cp = {};
      U.$$('[data-cp]', el).forEach((i) => (cp[i.dataset.cp] = val(i, i.getAttribute('aria-label'))));
      const mp = {};
      U.$$('[data-mp]', el).forEach((i) => (mp[i.dataset.mp] = val(i, i.getAttribute('aria-label'))));
      const ws = val(U.$('#memWs', el), "wait-state'y flash");
      const miss = val(U.$('#memMiss', el), 'chybienie cache');
      const msg = U.$('#cpErr', el);
      if (bad.length) {
        const what = bad
          .slice(0, 4)
          .map(
            (b) =>
              `${b.label}: ${b.step > 1 ? `wielokrotność ${b.step}` : 'liczba całkowita'} od ${U.fmt(b.min)} do ${U.fmt(b.max)}`,
          )
          .join('; ');
        const text = `Popraw ${bad.length === 1 ? 'pole' : U.pl(bad.length, 'pole', 'pola', 'pól')} (${what}${bad.length > 4 ? '; …' : ''}). Model się nie zmienił.`;
        if (msg) {
          msg.textContent = text;
          msg.hidden = false;
        }
        U.toast(text, 'err');
        const first = bad[0].i;
        const det = first.closest && first.closest('details');
        if (det) det.open = true;
        if (first.focus) first.focus();
        return false;
      }
      if (msg) msg.hidden = true;
      U.toastDrop('Popraw pol');
      Object.assign(core, cp);
      core.mem = Object.assign({}, core.mem, mp, {
        model: U.$('#memM', el).value,
        ws,
        art: U.$('#memArt', el).checked,
        miss,
      });
      return true;
    };
    const g4b = U.$('#memG4', el);
    if (g4b)
      g4b.onclick = async () => {
        if (!readCore()) return;
        const f = core.clockMHz;
        core.mem = Object.assign({}, core.mem, TMd().MEM_G4, {
          ws: f <= 34 ? 0 : f <= 68 ? 1 : f <= 102 ? 2 : f <= 136 ? 3 : 4,
        });
        save();
        await A.reanalyze();
        A.render();
        U.toast(`Pamięć: STM32G4, ${core.mem.ws} WS przy ${f} MHz, ART`, 'ok');
      };
    U.$('#cpApply', el).onclick = async () => {
      if (!readCore()) return;
      save();
      await A.reanalyze();
      A.render();
    };
    U.$('#cpReset', el).onclick = async () => {
      U.toastDrop('Popraw pol');
      S.coreModels[S.coreId] = CL.App.freshModel(S.coreId);
      save();
      await A.reanalyze();
      A.render();
    };
  };
  function TMd() {
    return CL.Timing;
  }
  // grupy parametrów modelu w Ustawieniach; identyfikatory (zapisane ustawienia, tests/calib/run.py --set) bez zmian
  const PARAM_GROUPS = [
    ['Zegar', ['clockMHz']],
    [
      'Skoki',
      [
        'branchP',
        'bxP',
        'popPcP',
        'alignP',
        'blP',
        'retP',
        'cbP',
        'ldPcP',
        'leFirst',
        'wlsSkip',
        'bpMispredict',
        'bpFirst',
      ],
    ],
    [
      'Pamięć i magistrala',
      ['ldCycles', 'ldPipelined', 'stImmCycles', 'aguPenalty', 'ldLat', 'ldAguPenalty', 'tcmBank'],
    ],
    ['Mnożenie, dzielenie i ALU', ['mlaCycles', 'mulLat', 'divMin', 'divMax', 'shiftLat', 'cxLat']],
    [
      'FPU',
      [
        'fpAddLat',
        'fpMulLat',
        'fpMacOcc',
        'fpMacLat',
        'fpMacAccLat',
        'fpMlaLat',
        'fpDivOcc',
        'fpDivLat',
        'fpOoo',
        'fpStCycles',
        'dpAddLat',
        'dpMulLat',
        'dpDivLat',
      ],
    ],
    ['Helium (MVE)', ['mveIntLat', 'mveMulLat', 'mveLdLat', 'mveRedLat', 'mveRedAccLat', 'gatherFwd']],
    ['Przerwania', ['irqEntry', 'irqExit', 'irqTail', 'irqLazyFp', 'irqLazySave']],
  ];
  /** Wiersze parametrów [id, etykieta, opis] w grupach z PARAM_GROUPS (kolejność grup i wierszy z tabeli grup);
   *  parametr spoza grup trafia do „Inne”. Puste grupy znikają. */
  function paramGroups(rows) {
    const byId = new Map(rows.map((r) => [r[0], r]));
    const used = new Set();
    const out = PARAM_GROUPS.map(([name, ids]) => ({
      name,
      rows: ids.filter((id) => byId.has(id) && !used.has(id) && used.add(id)).map((id) => byId.get(id)),
    }));
    out.push({ name: 'Inne', rows: rows.filter((r) => !used.has(r[0])) });
    return out.filter((g) => g.rows.length);
  }
  /** Editable Cortex-M55 parameters (Arm Cortex-M55 Software Optimization Guide). */
  function m55Params() {
    return [
      ['clockMHz', 'Zegar [MHz]', 'do przeliczenia cykli na µs (STM32N6: 800 MHz)'],
      ['branchP', 'B wykonany: kara', '1+P; 0 po przewidzianym skoku wstecz'],
      ['blP', 'BL: kara', ''],
      ['retP', 'BX LR: kara', ''],
      ['bxP', 'BX/BLX rejestr: kara', ''],
      ['cbP', 'CBZ/CBNZ wykonany: kara', ''],
      ['ldPcP', 'LDR PC / POP {PC} / TBB: kara', 'założenie modelu'],
      ['leFirst', 'LE: pierwsza iteracja', 'kolejne iteracje bez kary'],
      ['wlsSkip', 'WLS: pominięcie pętli', 'cykle'],
      ['ldLat', 'latencja LDR', ''],
      ['mulLat', 'latencja MUL/MLA', ''],
      ['cxLat', 'latencja CSEL/CSINC…', ''],
      ['fpAddLat', 'VADD.F32 latencja', ''],
      ['fpMulLat', 'VMUL.F32 latencja', ''],
      ['fpMacLat', 'VFMA.F32 latencja', ''],
      ['fpMlaLat', 'VMLA.F32 latencja', 'niefuzowane: mnożenie + dodawanie'],
      ['fpDivLat', 'VDIV/VSQRT.F32 latencja', ''],
      ['dpAddLat', 'VADD.F64 latencja', 'podwójna precyzja jest iteracyjna'],
      ['dpMulLat', 'VMUL.F64 latencja', ''],
      ['dpDivLat', 'VDIV.F64 latencja', ''],
      ['mveIntLat', 'Helium: operacja całkowita', 'latencja ponad 2 takty'],
      ['mveMulLat', 'Helium: mnożenie', ''],
      ['mveLdLat', 'Helium: VLDR → użycie', ''],
      ['mveRedLat', 'Helium: redukcja (VADDV, VMLADAV…)', ''],
      ['mveRedAccLat', 'Helium: łańcuch akumulatora', 'VMLADAVA → VMLADAVA'],
      ['gatherFwd', 'gather bajtowy: offsety', '+ cykle oczekiwania'],
      ['tcmBank', 'konflikt banku TCM', '+ cykle'],
      ['irqEntry', 'wejście w przerwanie', 'cykle'],
      ['irqExit', 'wyjście z przerwania', 'cykle'],
      ['irqTail', 'tail-chaining', 'cykle'],
      ['irqLazyFp', 'odłożenie kontekstu FPU', 'cykle'],
    ];
  }
  async function selftest(tcId) {
    const job = await R.api('/api/toolchains/selftest', { toolchain: tcId });
    const done = await R.waitJob(job.id);
    const res = done.result;
    // oczekiwane wyniki (te same wzory co w programie testowym)
    let r0 = Math.fround(0);
    for (let i = 0; i < 32; i++) r0 = Math.fround(r0 + Math.fround(Math.fround(i * 0.5) * Math.fround(1 / (i + 1))));
    const exp = [
      r0,
      142861,
      Number((123456789n * 1000n + 123456789n / 1001n) % 1000003n),
      4,
      Math.fround(Math.sqrt(r0)),
      9,
    ];
    const rows = [];
    for (const it of res.results) {
      let run = null,
        ok = false,
        msg = '',
        sz = null;
      if (it.ok) {
        try {
          const bytes = await R.fetchBytes(`/api/files/${job.id}/${encodeURIComponent(it.file)}`);
          const a = CL.App.analyzeOne(bytes, it.cfg);
          run = a.run;
          sz = a.size ? a.size.flash : null;
          const o = run && run.outputs.find((x) => x.name === 'r');
          if (!run || !run.ok) msg = a.error || 'zatrzymanie';
          else if (!o) msg = 'brak wyników';
          else {
            const bad = exp
              .map((e, i) => (Math.abs(o.values[i] - e) <= 1e-4 * Math.max(1, Math.abs(e)) ? null : i))
              .filter((x) => x !== null);
            ok = !bad.length;
            msg = ok
              ? 'wyniki poprawne'
              : 'różne wyniki: ' + bad.map((i) => `r[${i}]=${o.values[i]} (oczekiwano ${exp[i]})`).join(', ');
          }
        } catch (e) {
          msg = e.message;
        }
      } else msg = (it.stage === 'link' ? 'błąd linkowania: ' : 'błąd kompilacji: ') + CL.App.errExcerpt(it, 2);
      const details = it.ok
        ? ''
        : `<details><summary>pełny log i polecenia</summary><pre class="log">${esc([it.log || '', ...(it.cmds || [])].join('\n\n'))}</pre></details>`;
      rows.push(
        `<tr><td>${esc(EX.cfgLabel(it.cfg))}</td><td class="${ok ? 'good' : 'badt'}">${ok ? 'OK' : 'błąd'}</td><td class="n">${run && run.benches[0] ? U.fmt(run.benches[0].cycles) : '–'}</td><td class="n">${sz != null ? U.fmtB(sz) : ''}</td><td><small>${esc(msg)}</small>${details}</td></tr>`,
      );
    }
    const nOk = rows.filter((r) => r.includes('>OK<')).length;
    const problem = res.toolchain.problem
      ? `<p class="err">Ten kompilator jest niekompletny: ${esc(res.toolchain.problem)}</p>`
      : '';
    return `${problem}<p>Działa <b>${nOk} z ${rows.length}</b> konfiguracji. <span class="muted">${esc(res.toolchain.banner)}</span></p><div class="scroll"><table class="tbl"><thead><tr><th>konfiguracja</th><th>wynik</th><th class="n">cykle</th><th class="n">flash</th><th>szczegóły</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
