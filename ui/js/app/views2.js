/* CortexLab — widoki: Sugestie, Projekt (CMake, CubeMX Makefile, CubeIDE), ELF, Ustawienia */
(function (CL) {
  'use strict';
  const U = CL.U,
    S = CL.S,
    R = CL.Runner,
    H = CL.Harness,
    EX = CL.Examples,
    Ch = CL.Charts,
    P = CL.Pipeline,
    A = CL.App,
    V = CL.Views;
  const { M, keysOk, save, esc } = CL.ViewsHelpers;
  const SER = Ch.SERIES;

  // =================================================================== SUGESTIE
  V.sugestie = (el) => {
    const vi = Math.min(S.sgVar || 0, S.variants.length - 1),
      vv = S.variants[vi];
    const profKeys = S.results ? keysOk().filter((k) => k.startsWith(vv.id + '|')) : [];
    const profKey = profKeys.includes(S.sgProf) ? S.sgProf : profKeys.find((k) => /\|O2$/.test(k)) || profKeys[0];
    const list = S.suggestions;
    el.innerHTML = `<section class="band">
    <div class="head2"><div><h1>Sugestie optymalizacji</h1><p class="lede">Reguły działają offline: szukają wzorców w kodzie (łańcuchy akumulacji, double zamiast float, dzielenie w pętli, aliasing, q15 MAC, zmienne „bez zapisu” przy LTO) i biorą pod uwagę profil z emulatora. Każda sugestia tworzy <b>nowy wariant</b>, więc oryginał zostaje do porównania.</p></div>
    <div class="row"><label class="fld">Wariant <select id="sgV">${S.variants.map((v, i) => `<option value="${i}"${i === vi ? ' selected' : ''}>${esc(v.id + ' · ' + v.name)}</option>`).join('')}</select></label>
    <label class="fld">Profil z buildu <select id="sgP"><option value="">bez profilu</option>${profKeys.map((k) => `<option value="${esc(k)}"${k === profKey ? ' selected' : ''}>${esc(M(k).c.label)}</option>`).join('')}</select></label>
    <button class="btn pri" id="sgRun">Analizuj kod</button></div></div>
    <div id="sgList">${list ? (list.length ? list.map((s, i) => card(s, i, vv)).join('') : '<div class="emptybig"><h2>Nie znalazłem wzorców do poprawy</h2><p>Kod wygląda czysto dla tych reguł. Sprawdź jeszcze zakładkę Potok: tam widać przestoje w gorących pętlach.</p></div>') : '<div class="emptybig"><h2>Kliknij „Analizuj kod”</h2><p>Analiza bierze aktywny wariant i, jeśli jest, profil z ostatniego uruchomienia.</p></div>'}</div>
  </section>`;
    U.$('#sgV', el).onchange = (e) => {
      S.sgVar = +e.target.value;
      S.suggestions = null;
      A.render();
    };
    U.$('#sgP', el).onchange = (e) => {
      S.sgProf = e.target.value;
    };
    U.$('#sgRun', el).onclick = () => {
      const pk = U.$('#sgP').value;
      const pm = pk ? M(pk) : null;
      S.suggestions = CL.Suggest.analyze(vv, { tests: S.tests, prof: pm ? { run: pm.run, label: pm.label } : null });
      S.sgFor = vv.id;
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
  function card(s, i, vv) {
    const src = (vv.files.find((f) => f.name === s.file) || {}).code || '';
    const cls = { błąd: 'sg-bad', duży: 'sg-hi', ostrzeżenie: 'sg-warn', średni: 'sg-mid' }[s.impact] || '';
    return `<article class="sg ${cls}"><header><span class="imp">${esc(s.impact === 'błąd' ? 'błąd w buildach -flto' : 'wpływ: ' + s.impact)}</span><h3>${esc(s.title)}</h3>${s.line ? `<span class="loc">${esc(s.file || '')}:${s.line}</span>` : ''}</header>
    <div class="why">${s.why}</div>
    ${s.code ? `<details${i < 2 ? ' open' : ''}><summary>Zmiana w kodzie</summary><div class="diff scroll">${U.diffHtml(src, s.code, 2)}</div></details>` : ''}
    <div class="row">${s.code ? `<button class="btn pri" data-mk="${i}">Utwórz wariant z tą zmianą</button>` : ''}${s.line ? `<button class="btn" data-show="${i}">Pokaż w kodzie</button>` : ''}</div></article>`;
  }

  // =================================================================== PROJEKT
  V.projekt = (el) => {
    const pj = S.project;
    const online = R.helper.online;
    const info = pj.info;
    el.innerHTML = `<section class="band">
    <div class="head2"><div><h1>Projekt na płytkę</h1><p class="lede">Wskaż folder projektu: CMake (CubeMX → CMake, VS Code, CLion; <code>compile_commands.json</code> + <code>build.ninja</code>/<code>link.txt</code>), STM32CubeIDE (folder <code>Debug</code>/<code>Release</code> z <code>makefile</code>, <code>subdir.mk</code> i <code>objects.list</code>) albo Makefile z CubeMX. Flagi, include'y, linker script i rdzeń (<code>-mcpu</code>) biorę z opisu budowania. Cały firmware zbuduję w każdej konfiguracji i porównam <b>rozmiary</b>. Do pomiaru <b>czasu</b> wybierasz pliki z algorytmami: powstaje z nich osobny build benchmarkowy bez HAL.</p></div></div>
    ${online ? '' : `<div class="callout">Ta zakładka wymaga lokalnego helpera (<code>python -m cortexlab</code>), bo korzysta z plików na dysku i z kompilatora. <button class="lnk" data-go="ustawienia">Jak uruchomić →</button></div>`}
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
      pj.path = U.$('#pjPath').value.trim();
      save();
      try {
        pj.info = await R.api('/api/project/scan', { path: pj.path });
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
        U.toast(e.message, 'err');
      }
    };
    U.$('#pjScan', el).onclick = scan;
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
      if (!pj.bench || !funcs.some((f) => f.name === pj.bench.calls[0].func))
        pj.bench = funcs.length ? { N: 256, seed: 1, calls: [H.guessSpec(funcs[0])] } : null;
      const call = pj.bench && pj.bench.calls[0];
      U.$('#pjFn').innerHTML = funcs.length
        ? `<label class="fld">Funkcja do pomiaru <select id="pjFnSel">${funcs.map((f) => `<option${call && f.name === call.func ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label><div class="note">${call ? call.args.map((a) => `<code>${esc(a.name)}</code>: ${a.kind === 'buf' ? esc((H.CTYPE[a.type] || '?') + '[' + a.len + '] ' + a.dir + ', ' + (a.fill || '')) : esc(a.value)}`).join(' · ') : ''}<br>Parametry zmienisz po przeniesieniu do zakładki Kod (przycisk niżej).</div><button class="lnk" id="pjToCode">Edytuj parametry i testy w zakładce Kod →</button>`
        : pj.files.length
          ? '<p class="muted">W wybranych plikach nie ma funkcji publicznych.</p>'
          : '';
      if (U.$('#pjFnSel'))
        U.$('#pjFnSel').onchange = (e) => {
          const f = funcs.find((x) => x.name === e.target.value);
          pj.bench = { N: 256, seed: 1, calls: [H.guessSpec(f)] };
          loadFuncs();
        };
      if (U.$('#pjToCode'))
        U.$('#pjToCode').onclick = () => {
          S.variants = [{ id: 'P', name: 'Projekt', files: out.map((f) => ({ name: f.name, code: f.code })) }];
          S.bench = pj.bench;
          S.exId = '__project';
          S.av = 0;
          S.af = 0;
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
    el.innerHTML = `<h2>Firmware: rozmiar w ${ok.length} konfiguracjach</h2>${fails.length ? `<div class="callout bad">${fails.length} buildów się nie powiodło: ${fails.map((b) => esc(lbl(b.config))).join(', ')}<pre class="log">${esc(fails[0].log.slice(0, 3000))}</pre></div>` : ''}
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
    const go = async (p) => {
      try {
        const r = await R.api('/api/fs/list', { path: p });
        m.innerHTML = `<div class="dlg wide" role="dialog" aria-modal="true"><h2>${esc(title || 'Wybierz folder projektu')}</h2><p class="muted"><code>${esc(r.path || 'dyski')}</code>${r.is_project ? ' <span class="tag">projekt CMake ze skompilowanym buildem</span>' : ''}</p><div class="flist tall">${r.parent && r.path ? `<button class="fitem" data-p="${esc(r.parent)}">⬑ ..</button>` : ''}${r.dirs.map((d) => `<button class="fitem" data-p="${esc(r.path ? r.path.replace(/[\\/]$/, '') + '/' + d : d)}">▸ ${esc(d)}</button>`).join('')}</div><div class="row end"><button class="btn" id="brC">Anuluj</button><button class="btn pri" id="brOk"${r.path ? '' : ' disabled'}>Wybierz ten folder</button></div></div>`;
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
    go(start || '');
  }

  // =================================================================== ELF
  V.elf = (el) => {
    const E = S.elfs;
    el.innerHTML = `<section class="band">
    <div class="head2"><div><h1>Pliki ELF: rozmiar, deasemblacja, szacunek pętli</h1><p class="lede">Przeciągnij ELF-y zbudowane samodzielnie, np. Debug i Release z CubeIDE albo te same źródła z różnymi flagami. Porównam sekcje i funkcje, pokażę kod i oszacuję cykle na iterację pętli statycznie, bez uruchamiania. ELF zbudowany z harnessem CortexLab mogę też uruchomić w emulatorze.</p></div></div>
    <label class="drop" id="drop"><input type="file" id="elfIn" multiple accept=".elf,.axf,.out,application/octet-stream"><b>Upuść pliki .elf</b> albo kliknij, żeby wybrać</label>
    ${
      E.length
        ? `<div class="panel"><h2>Rozmiary</h2><div class="scroll"><table class="tbl"><thead><tr><th>plik</th><th>rdzeń</th><th class="n">.text</th><th class="n">.rodata</th><th class="n">.data</th><th class="n">.bss</th><th class="n">flash</th><th class="n">RAM</th><th></th></tr></thead><tbody>${E.map((e, i) => `<tr><td><i class="sw" style="background:${SER[i % 8]}"></i>${esc(e.name)}</td><td>${esc((e.elf.attrs.cpu || '?') + (e.elf.attrs.vfpArgs === 1 ? ', hard-float' : ''))}</td><td class="n">${U.fmt(e.size.cat.text)}</td><td class="n">${U.fmt(e.size.cat.rodata)}</td><td class="n">${U.fmt(e.size.cat.data)}</td><td class="n">${U.fmt(e.size.cat.bss)}</td><td class="n">${U.fmtB(e.size.flash)}</td><td class="n">${U.fmtB(e.size.ram)}</td><td>${e.harness ? `<button class="lnk" data-runelf="${i}">uruchom</button> ` : ''}<button class="lnk" data-rm="${i}">usuń</button></td></tr>`).join('')}</tbody></table></div>
      <div id="elfBars"></div></div>
      <div class="grid2"><div class="panel"><h2>Funkcje: różnice rozmiaru</h2><div class="scroll tall" id="elfF"></div></div>
      <div class="panel"><div class="row between"><h2>Analiza statyczna pętli</h2></div>
        <div class="row"><label class="fld">ELF <select id="eaE">${E.map((e, i) => `<option value="${i}"${i === (S.ea || 0) ? ' selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
        <label class="fld grow">Funkcja <select id="eaF"></select></label></div><div id="eaOut"></div></div></div>`
        : ''
    }
  </section>`;
    const add = async (files) => {
      for (const f of files) {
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
        } catch (e) {
          U.toast(f.name + ': ' + e.message, 'err');
        }
      }
      A.render();
    };
    const drop = U.$('#drop', el);
    drop.addEventListener('dragover', (e) => {
      e.preventDefault();
      drop.classList.add('over');
    });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => {
      e.preventDefault();
      drop.classList.remove('over');
      add([...e.dataTransfer.files]);
    });
    U.$('#elfIn', el).onchange = (e) => add([...e.target.files]);
    if (!E.length) return;
    U.$$('[data-rm]', el).forEach(
      (b) =>
        (b.onclick = () => {
          S.elfs.splice(+b.dataset.rm, 1);
          A.render();
        }),
    );
    U.$$('[data-runelf]', el).forEach(
      (b) =>
        (b.onclick = async () => {
          const i = +b.dataset.runelf;
          const e = S.elfs[i];
          const cfg = { id: CL.U.hash(e.name).slice(0, 6), label: e.name, opt: '?', lto: false, fpu: 'hard', on: true };
          const prevV = S.variants;
          S.variants = [{ id: 'E', name: 'ELF', files: [] }];
          await A.analyzeBuilds(
            {
              builds: [{ variant: 'E', config: cfg.id, ok: true, bytes: e.bytes }],
              toolchain: { banner: 'ELF z dysku' },
            },
            [{ id: 'E' }],
            [cfg],
            'elf',
            false,
          );
          S.variants = prevV;
          A.setTab('porownanie');
        }),
    );
    Ch.bars(
      U.$('#elfBars', el),
      E.map((e, i) => ({
        label: e.name,
        segs: [
          { v: e.size.cat.text, color: 'var(--s1)', tip: '.text' },
          { v: e.size.cat.rodata, color: 'var(--s3)', tip: '.rodata' },
          { v: e.size.cat.data, color: 'var(--s4)', tip: '.data' },
        ],
        val: U.fmtB(e.size.flash),
      })),
    );
    const names = new Map();
    E.forEach((e, i) =>
      e.size.funcs.forEach((f) => {
        const r = names.get(f.name) || {};
        r[i] = f.size;
        names.set(f.name, r);
      }),
    );
    const rows = [...names.entries()]
      .map(([n, r]) => ({ n, r, d: Math.max(...E.map((_, i) => r[i] || 0)) - Math.min(...E.map((_, i) => r[i] || 0)) }))
      .sort((a, b) => b.d - a.d || a.n.localeCompare(b.n))
      .slice(0, 200);
    U.$('#elfF', el).innerHTML =
      `<table class="tbl"><thead><tr><th>funkcja</th>${E.map((e, i) => `<th class="n"><i class="sw" style="background:${SER[i % 8]}"></i>${i + 1}</th>`).join('')}</tr></thead><tbody>${rows.map((x) => `<tr><td><code>${esc(x.n)}</code></td>${E.map((_, i) => `<td class="n">${x.r[i] != null ? U.fmt(x.r[i]) : '<span class="muted">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    const ei = Math.min(S.ea || 0, E.length - 1),
      e = E[ei];
    const fsel = U.$('#eaF', el);
    const fl = e.elf.funcs.slice().sort((a, b) => b.size - a.size);
    fsel.innerHTML = fl.map((f) => `<option${f.name === S.eaFn ? ' selected' : ''}>${esc(f.name)}</option>`).join('');
    const doA = () => staticAnalysis(U.$('#eaOut'), e, fl.find((f) => f.name === fsel.value) || fl[0]);
    U.$('#eaE', el).onchange = (ev) => {
      S.ea = +ev.target.value;
      S.eaFn = null;
      A.render();
    };
    fsel.onchange = () => {
      S.eaFn = fsel.value;
      doA();
    };
    doA();
  };
  function staticAnalysis(host, e, fn) {
    if (!fn) {
      host.innerHTML = '';
      return;
    }
    const { mem } = CL.Machine.buildMemory(e.elf);
    CL.Machine.loadSegments(e.elf, mem, false);
    let list = [];
    for (const [s, en] of CL.ELF.codeRanges(e.elf, fn.addr, fn.addr + fn.size))
      list = list.concat(CL.Thumb.disasm(mem, s, en, null));
    const loops = list
      .filter((i) => i.cls === 'branch' && i.target >= fn.addr && i.target <= i.addr)
      .map((br) => ({ br, body: list.filter((i) => i.addr >= br.target && i.addr <= br.addr) }))
      .filter((l) => l.body.length > 1 && l.body.length < 400);
    const res = loops.map((l) => ({ l, r: CL.Timing.staticLoop(l.body, S.core, 4) }));
    host.innerHTML = `<p class="sub">${list.length} instrukcji, ${loops.length ? loops.length + ' pętl' + (loops.length === 1 ? 'a' : 'e') : 'brak pętli'}. Szacunek zakłada, że skok wstecz jest brany, a pozostałe skoki nie.</p>
    ${res
      .map(
        (x, i) =>
          `<div class="loopres"><b>Pętla @0x${(x.l.br.target >>> 0).toString(16)}</b>: ${x.l.body.length} instr., <b>${x.r.perIter} cykli/iterację</b> ${Object.entries(
            x.r.reasons,
          )
            .map(
              ([k, v]) =>
                `<span class="tag" style="--tc:${P.REASON_COL[k] || 'var(--s7)'}">${esc(P.REASON_PL[k] || k)} ${U.fmt(v / 4, 1)}/iter</span>`,
            )
            .join(' ')}<div class="scroll" id="ldg${i}"></div></div>`,
      )
      .join('')}
    <details${loops.length ? '' : ' open'}><summary>Deasemblacja (${list.length})</summary><pre class="asm">${list.map((i) => `${(i.addr >>> 0).toString(16)}  ${esc(CL.Thumb.insText(i))}`).join('\n')}</pre></details>`;
    res.forEach((x, i) => P.diagram(U.$('#ldg' + i, host), x.r.trace, { rows: 40, elf: e.elf }));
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
    const P2 = [
      ['clockMHz', 'Zegar [MHz]', 'do przeliczenia cykli na µs'],
      ['branchP', 'P: koszt wykonanego skoku', '1+P cykli'],
      ['ldCycles', 'LDR', 'cykle pojedynczego odczytu'],
      ['ldPipelined', 'LDR po LDR', 'kolejny niezależny odczyt'],
      ['stImmCycles', 'STR', 'zapis z przesunięciem stałym'],
      ['aguPenalty', 'kara AGU', 'adres z wyniku ALU tuż przed'],
      ['mlaCycles', 'MLA', 'mnożenie z akumulacją'],
      ['divMin', 'SDIV min', ''],
      ['divMax', 'SDIV max', ''],
      ['irqEntry', 'wejście w przerwanie', 'cykle'],
      ['irqExit', 'wyjście z przerwania', 'cykle'],
      ['irqTail', 'tail-chaining', 'cykle'],
    ];
    if (core.hasFPU)
      P2.push(
        ['fpAddLat', 'VADD/VSUB latencja', ''],
        ['fpMulLat', 'VMUL latencja', ''],
        ['fpMacOcc', 'VFMA/VMLA zajętość FPU', ''],
        ['fpMacLat', 'VFMA latencja', ''],
        ['fpMacAccLat', 'VFMA → VFMA przez akumulator', 'cykle'],
        ['fpDivOcc', 'VDIV/VSQRT zajętość', ''],
        ['irqLazyFp', 'odłożenie kontekstu FPU', 'cykle'],
      );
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
      <div class="panel"><h2>Kompilator GCC</h2>
      ${
        h.online
          ? `
        ${!hasGcc ? `<div class="callout"><b>Nie znaleziono arm-none-eabi-gcc.</b> Wskaż istniejący GCC (np. ze STM32CubeIDE albo CubeCLT) albo pobierz go jednym kliknięciem. Nic nie jest pobierane bez Twojej decyzji.</div>` : ''}
        ${tcs.length ? `<div class="tclist">${tcs.map((t) => `<label class="tc"><input type="radio" name="tc" value="${esc(t.id)}"${t.id === cur ? ' checked' : ''}><b>${esc(t.kind === 'gcc' ? 'GCC ' + t.version : 'clang ' + t.version)}</b><small>${esc(t.source)} · <code>${esc(t.path)}</code></small>${t.problem ? `<small class="err">Niekompletny: ${esc(t.problem)}</small>` : ''}</label>`).join('')}</div>` : ''}
        <h3 class="mt">Wskaż GCC</h3>
        <div class="row"><label class="fld grow">Ścieżka do arm-none-eabi-gcc albo folderu bin <input id="tcPath" placeholder="${st.platform === 'win32' ? 'C:\\ST\\STM32CubeIDE_1.16.0\\…\\tools\\bin' : '/opt/st/stm32cubeide/…/tools/bin'}"></label><button class="btn" id="tcBrowse">Przeglądaj…</button><button class="btn" id="tcAdd">Dodaj</button></div>
        <h3 class="mt">Pobierz GCC</h3>
        <p class="sub">xPack GNU Arm Embedded GCC 15.2.1 (GitHub, ${esc(st.xpack || 'brak paczki dla tego systemu')}), ok. 150–300 MB, do folderu <code>toolchains/</code> obok aplikacji. Suma SHA-256 jest sprawdzana przed rozpakowaniem. Gdy GitHub jest niedostępny, aplikacja próbuje oficjalnych paczek Arm.</p>
        <div class="row"><button class="btn pri" id="tcDl"${prov ? ' disabled' : ''}>${prov ? 'Pobieranie trwa…' : 'Pobierz GCC'}</button>${prov ? '<button class="btn" id="tcCancel">Przerwij</button>' : ''}<button class="btn" id="tcRef">Wykryj ponownie</button></div><div id="tcProg"></div>
        <h3 class="mt">Autotest kompilatora</h3>
        <p class="sub">Kompiluje program testowy dla każdego rdzenia (M0…M7, LTO, soft-float, -Ofast), uruchamia go w emulatorze i sprawdza wyniki. Pokazuje, czy kompilator, newlib-nano i libgcc działają z CortexLab.</p>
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
        <p class="sub">${esc(core.family)} · ${core.stages} etap${core.stages > 4 ? 'ów' : 'y'} potoku${core.dual ? ', dual-issue' : ''} · ${core.hasFPU ? (core.hasDP ? 'FPU SP+DP' : 'FPU SP') : 'bez FPU'} · ${core.hasDSP ? 'DSP' : 'bez DSP'} · <code>-mcpu=${esc(core.gcc.cpu)}${core.gcc.fpu ? ' -mfpu=' + esc(core.gcc.fpu) : ''}</code></p>
        <h3 class="mt">Pamięć programu</h3>
        <div class="row wrap"><label class="fld">Model <select id="memM"><option value="ideal"${mem.model === 'ideal' ? ' selected' : ''}>idealna (RAM, trafienia ART)</option><option value="flash"${mem.model === 'flash' ? ' selected' : ''}>flash + wait-state'y + ART</option><option value="cache"${mem.model === 'cache' ? ' selected' : ''}>cache I/D (M7)</option><option value="tcm"${mem.model === 'tcm' ? ' selected' : ''}>TCM (bez oczekiwania)</option></select></label>
        <label class="fld sm">wait-states <input id="memWs" type="number" min="0" max="15" value="${mem.ws}"></label><label class="ck"><input type="checkbox" id="memArt"${mem.art ? ' checked' : ''}> ART</label>
        <label class="fld sm">chybienie cache <input id="memMiss" type="number" min="0" max="100" value="${mem.miss}"> cyk.</label></div>
        <div class="scroll"><table class="tbl ptab"><tbody>${P2.map(([k, l, d]) => {
          const src = CL.Timing.provenance(core.id, k);
          return `<tr><td>${esc(l)} <span class="src src-${src.key}" title="źródło wartości domyślnej">${esc(src.label)}</span>${d ? `<br><small class="muted">${esc(d)}</small>` : ''}</td><td><input type="number" step="1" min="0" data-cp="${k}" value="${core[k]}" class="sm" aria-label="${esc(l)}"></td></tr>`;
        }).join('')}</tbody></table></div>
        <div class="row"><button class="btn" id="cpReset">Przywróć wartości domyślne</button><button class="btn pri" id="cpApply">Zastosuj i przelicz</button></div>
      </div>
    </div>
    <div class="panel"><h2>Skąd biorą się liczby</h2><p>Rdzenie M0, M0+, M3, M4 i M33 są modelowane jako potok in-order (scoreboard): instrukcja startuje, gdy wolny jest etap wykonania (i FPU, jeśli go używa), a jej argumenty są gotowe. Dla M0, M0+, M3 i M4 czasy instrukcji pochodzą z dokumentacji technicznej ARM (Technical Reference Manual), a latencje FPU M4 z modelu potoku w GCC (<code>gcc/config/arm/cortex-m4-fpu.md</code>). ARM nie publikuje czasów instrukcji dla M33, więc model używa wartości M4.</p>
      <p>Cortex-M7 wydaje do dwóch instrukcji na cykl. ARM nie publikuje dla niego tabel, więc reguły parowania i latencje pochodzą z niezależnych pomiarów na STM32H730, uzupełnionych modelem <code>gcc/config/arm/cortex-m7.md</code>. Kara za błędną predykcję skoku to założenie. Opóźnienie wejścia w przerwanie pochodzi z publikacji ARM; wyjście i koszt odkładania FPU to założenia.</p>
      <p>Przy każdym parametrze w tabeli obok widać źródło wartości domyślnej: <b>TRM</b>, <b>ARM</b> (inne publikacje ARM), <b>GCC</b> (model potoku), <b>pomiary</b>, <b>typowe</b> (taktowanie rodziny STM32) albo <b>założenie</b>. Trend i różnice między wariantami są wiarygodne; liczby bezwzględne sprawdzaj na płytce licznikiem <code>DWT-&gt;CYCCNT</code>. Pełna lista źródeł: <code>docs/SOURCES.md</code>.</p></div>
  </section>`;
    U.$('#coreSel', el).onchange = (e) => {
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
      U.$('#tcBrowse', el).onclick = () =>
        browse(
          U.$('#tcPath', el).value.trim(),
          (p) => {
            U.$('#tcPath', el).value = p;
          },
          'Folder z arm-none-eabi-gcc (bin)',
        );
      U.$('#tcRef', el).onclick = async () => {
        await fetch('/api/status?refresh=1');
        await R.probe();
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
    const readCore = () => {
      U.$$('[data-cp]', el).forEach((i) => {
        core[i.dataset.cp] = Number(i.value);
      });
      core.mem = Object.assign({}, core.mem, {
        model: U.$('#memM').value,
        ws: +U.$('#memWs').value,
        art: U.$('#memArt').checked,
        miss: +U.$('#memMiss').value,
      });
    };
    U.$('#cpApply', el).onclick = async () => {
      readCore();
      save();
      await A.reanalyze();
      A.render();
    };
    U.$('#cpReset', el).onclick = async () => {
      S.coreModels[S.coreId] = CL.App.freshModel(S.coreId);
      save();
      await A.reanalyze();
      A.render();
    };
  };
  function TMd() {
    return CL.Timing;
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
        `<tr><td>${esc(EX.cfgLabel(it.cfg))}</td><td class="${ok ? 'good' : 'badt'}">${ok ? 'OK' : 'BŁĄD'}</td><td class="n">${run && run.benches[0] ? U.fmt(run.benches[0].cycles) : '–'}</td><td class="n">${sz != null ? U.fmtB(sz) : ''}</td><td><small>${esc(msg)}</small>${details}</td></tr>`,
      );
    }
    const nOk = rows.filter((r) => r.includes('>OK<')).length;
    const problem = res.toolchain.problem
      ? `<p class="err">Ten kompilator jest niekompletny: ${esc(res.toolchain.problem)}</p>`
      : '';
    return `${problem}<p><b>${nOk}/${rows.length}</b> konfiguracji działa · ${esc(res.toolchain.banner)}</p><div class="scroll"><table class="tbl"><thead><tr><th>konfiguracja</th><th>wynik</th><th class="n">cykle</th><th class="n">flash</th><th>szczegóły</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
