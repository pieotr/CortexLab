/* CortexLab — widok Dokładność: rozrzut błędów implementacji (f1: kod wariantu w emulatorze) względem wzorca
   (f0: funkcja w C liczona na komputerze w binary128). Iteracje f1 liczą wątki robocze (acc_worker.js), po jednej
   iteracji na raz w jednym wątku i wiele zakresów iteracji równolegle; wzorzec i statystykę liczy helper. */
(function (CL) {
  'use strict';
  const U = CL.U,
    S = CL.S,
    R = CL.Runner,
    H = CL.Harness,
    EX = CL.Examples,
    Ch = CL.Charts,
    A = CL.App,
    TM = CL.Timing,
    AC = CL.Acc;
  const V = (CL.Views = CL.Views || {});
  const esc = U.esc;
  const save = () => A.persist();

  /** Ustawienia trybu dokładności w projekcie. */
  function st() {
    if (!S.acc || !S.acc.ref) S.acc = AC.migrate(S.acc);
    return S.acc;
  }
  // przebieg (nie jest zapisywany w projekcie) i stan widoku wyników
  const RUN = { running: false, cancelled: false, phase: '', done: 0, total: 0, note: '', jobs: new Set(), stop: null };
  // hmode: skala histogramów ('common' nałożone, 'own' każda implementacja osobno, null: wybór automatyczny)
  const VIEW = { out: 0, metric: 'rms', worst: null, hmode: null };

  // ------------------------------------------------------------------ plan każdego wariantu
  let memo = null;
  /** Harness dokładności i plan argumentów każdego wariantu (z „Co mierzymy” i ustawień), zapamiętane do zmiany. */
  function plans() {
    const acc = st();
    const key = U.hash(JSON.stringify([S.variants, S.bench, S.tests, acc.args, acc.outs, acc.call]));
    if (memo && memo.key === key) {
      // ten sam kod w nowych obiektach wariantów (np. ten sam przykład otwarty ponownie): plany zostają, ale
      // wskazują bieżące warianty, bo implementacje szukają planu po wariancie (p.v === i.v)
      if (memo.list.some((p, k) => p.v !== S.variants[k]))
        memo.list = memo.list.map((p, k) => Object.assign({}, p, { v: S.variants[k] }));
      return memo.list;
    }
    const list = S.variants.map((v) => {
      try {
        const vf = H.variantFiles(v, S.bench, S.tests, null, { main: (rs) => AC.mainC(rs, acc, H) });
        return { v, vf, P: vf.gen.plan, layout: vf.gen.layout };
      } catch (e) {
        console.error(e);
        return { v, vf: null, P: null, layout: null, err: e.message };
      }
    });
    memo = { key, list };
    return list;
  }

  // ------------------------------------------------------------------ implementacje (wariant × konfiguracja)
  /** Wszystkie implementacje do wyboru: każdy wariant w każdej włączonej konfiguracji (wariant przypięty do
   *  rdzenia: po jednej na zestaw flag, jak w kompilacji porównania). */
  function implList() {
    const on = S.configs.filter((c) => c.on);
    const out = [];
    for (const v of S.variants) {
      const pinned = v.core && TM.CORES[v.core];
      const seen = new Set();
      for (const c of on) {
        if (pinned) {
          const k = [c.opt, c.lto, EX.hasFpu(v.core) ? c.fpu : 'x', c.flags || ''].join('|');
          if (seen.has(k)) continue;
          seen.add(k);
        }
        const core = pinned ? v.core : c.core;
        const cl = pinned ? EX.cfgLabel(Object.assign({}, c, { core })) : c.label;
        out.push({ key: v.id + '|' + c.id, v, c, core, cfgLabel: cl, label: v.id + ' · ' + cl });
      }
    }
    return out;
  }
  /** Wybrane implementacje; bez wyboru: pierwsza włączona konfiguracja każdego wariantu. */
  function selected(all) {
    const acc = st();
    const keys = new Set(acc.impls || []);
    const sel = all.filter((i) => keys.has(i.key));
    if (sel.length) return sel;
    const first = new Map();
    for (const i of all) if (!first.has(i.v.id)) first.set(i.v.id, i);
    return [...first.values()];
  }

  // ------------------------------------------------------------------ liczby
  /** Błąd do pokazania: 4 cyfry znaczące, notacja wykładnicza dla bardzo małych i dużych wartości. */
  function fe(v) {
    if (v == null || Number.isNaN(v)) return '–';
    if (v === 0) return '0';
    const a = Math.abs(v);
    if (a >= 1e6 || a < 1e-3) {
      const [m, ex] = v.toExponential(2).split('e');
      return m.replace('.', ',') + '·10' + sup(+ex);
    }
    return Number(v).toLocaleString('pl-PL', { maximumSignificantDigits: 4 });
  }
  /** Liczba całkowita jako indeks górny: 10⁻⁷, 2⁻¹⁵. */
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const sup = (n) => String(n).replace(/./g, (ch) => SUP[ch] || ch);
  const pow2 = (q) => '2' + sup(-q);
  /** Wspólna jednostka LSB wyjścia oi: najdrobniejszy format stałoprzecinkowy wśród implementacji (null: float). */
  function unitLsb(res, oi) {
    const ls = res.impls.map((im) => AC.lsb(im.outs[oi].type, im.outs[oi].q)).filter((x) => x != null);
    return ls.length ? Math.min(...ls) : null;
  }
  function unitOf(res, oi) {
    const l = unitLsb(res, oi);
    const lsbOn = st().units === 'lsb' && l != null;
    return { div: lsbOn ? l : 1, name: lsbOn ? 'LSB' : '', lsb: l, q: l != null ? Math.round(-Math.log2(l)) : null };
  }
  const withU = (v, u) => (v == null ? '–' : fe(v / u.div) + (u.name && v !== 0 ? ' ' + u.name : ''));

  // ------------------------------------------------------------------ widok
  V.dokladnosc = (el) => {
    const acc = st();
    const on = R.helper.online;
    const status = R.helper.status || {};
    const pl = plans();
    const all = implList();
    const sel = selected(all);
    const usedV = [...new Set(sel.map((i) => i.v.id))];
    const used = pl.filter((p) => usedV.includes(p.v.id));
    const base = used[0] && used[0].P;
    const calls = (S.bench && S.bench.calls) || [];
    if (acc.call >= calls.length) acc.call = 0;
    const res = S.accRes;
    const refList = AC.refFuncs(acc.ref.code);
    const expected = base && base.func ? AC.refName(base.func) : '';
    const func = refList.includes(acc.ref.func)
      ? acc.ref.func
      : refList.includes(expected)
        ? expected
        : refList[0] || '';
    const chk = S.accCheck && S.accCheck.code === acc.ref.code + '\n' + (base ? base.sig : '') ? S.accCheck : null;

    el.innerHTML = `<section class="band acc">
    <div class="head2"><div><h1>Dokładność: rozrzut błędów względem wzorca</h1>
      <p class="lede">Każda implementacja liczy tę samą funkcję na tysiącach losowych danych, a Twój wzorzec w C liczy to samo na komputerze w precyzji binary128. Dostajesz rozkład błędu f1 − f0 dla każdego wyjścia i najgorszy przypadek z danymi, które go wywołały.</p></div></div>
    ${!on ? `<div class="callout warn" role="note"><b>Ten tryb potrzebuje lokalnej aplikacji CortexLab.</b> Wzorzec kompiluje się kompilatorem C komputera, a implementacje kompilatorem ARM: uruchom <code>CortexLab.bat</code> (Windows), <code>./cortexlab.sh</code> (Linux/macOS) albo <code>python -m cortexlab</code>; aplikacja otworzy się w przeglądarce.</div>` : !status.host_cc ? `<div class="callout warn" role="note"><b>Brak kompilatora C dla tego komputera</b> (gcc, clang albo cc), a wzorzec liczy się na komputerze. Linux: <code>sudo apt install gcc</code>. Windows: MinGW-w64 (np. MSYS2) w PATH. macOS: <code>xcode-select --install</code>. Inną ścieżkę podasz w zmiennej <code>CORTEXLAB_HOST_CC</code>.</div>` : ''}
    <div class="acc-grid">
      <div class="panel acc-ref">
        <h2><span class="stepn" aria-hidden="true">1</span>Wzorzec</h2>
        <p class="sub">Funkcja w C, która daje dokładny wynik: może liczyć inaczej niż implementacja, ale w typie <code>cl_real</code> (binary128, 113 bitów mantysy). Dane dostaje jako wartości rzeczywiste, np. element Q15 = liczba / 2<sup>15</sup>.</p>
        ${base && base.func ? `<p class="acc-proto"><span class="muted">Oczekiwany prototyp</span><code>${esc(AC.f0Proto(base, func || expected))}</code></p>` : ''}
        <div id="accEd"></div>
        <div class="row wrap acc-refbar">
          ${refList.length > 1 ? `<label class="fld inl">Funkcja wzorca <select id="accFn">${refList.map((n) => `<option${n === func ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
          ${base && base.ok && !refList.includes(expected) ? `<button class="btn sm${acc.ref.code.trim() ? '' : ' pri'}" id="accTpl">${acc.ref.code.trim() ? `Dopisz szablon ${esc(expected)}` : 'Wstaw szablon'}</button>` : ''}
          <button class="btn sm" id="accChk"${on && status.host_cc && func && base && base.ok && !RUN.running ? '' : ' disabled'}>Sprawdź kompilację</button>
          <span class="acc-chk" id="accChkSt">${func || RUN.running ? checkText(chk) : '<span class="muted">Brak funkcji w kodzie wzorca: wstaw szablon.</span>'}</span>
        </div>
        ${chk && chk.err ? `<pre class="log acc-log" role="alert">${esc(chk.err)}</pre>` : ''}
      </div>
      <div class="acc-side">
        <div class="panel">
          <h2><span class="stepn" aria-hidden="true">2</span>Dane i formaty</h2>
          ${dataPanel(acc, calls, pl, base, used)}
        </div>
        <div class="panel">
          <h2><span class="stepn" aria-hidden="true">3</span>Uruchom</h2>
          ${runPanel(acc, all, sel, on && !!status.host_cc, base, used, func)}
        </div>
      </div>
    </div>
    <div id="accRes">${res ? results(res) : `<div class="panel acc-empty"><h2>Wyniki</h2><p class="muted">Tu pojawi się tabela błędów każdej implementacji, histogram rozkładu f1 − f0 (wspólna skala, więc rozrzuty da się porównać) i najgorszy przypadek z danymi wejściowymi, które go wywołały.</p></div>`}</div>
  </section>`;

    // edytor wzorca
    const ed = new CL.Editor(U.$('#accEd', el), {
      id: 'accRefEditor',
      label: 'Kod wzorca',
      onChange: (val) => {
        acc.ref.code = val;
        save();
        clearTimeout(V.dokladnosc._t);
        V.dokladnosc._t = setTimeout(() => {
          // lista funkcji i prototyp nadążają za kodem, bez utraty kursora (inne pola wiedzą o zmianie po render)
          const fns = AC.refFuncs(acc.ref.code);
          // inna lista funkcji wzorca (np. pierwsza funkcja wpisana do pustego edytora): od niej zależą przyciski
          // „Sprawdź kompilację” i „Policz rozrzut błędów”, prototyp i wybór funkcji, więc widok rysuje się od nowa,
          // a kursor i przewinięcie edytora zostają na miejscu
          if (fns.join('\n') !== refList.join('\n') && S.tab === 'dokladnosc' && !RUN.running) {
            const ta = U.$('#accRefEditor');
            const had = ta && document.activeElement === ta;
            const pos = ta ? [ta.selectionStart, ta.selectionEnd, ta.scrollTop] : null;
            A.render();
            const t2 = U.$('#accRefEditor');
            if (t2 && had) {
              t2.focus();
              t2.setSelectionRange(pos[0], pos[1]);
              t2.scrollTop = pos[2];
            }
            return;
          }
          const st0 = U.$('#accChkSt');
          if (st0 && S.tab === 'dokladnosc')
            st0.innerHTML = fns.length
              ? checkText(null)
              : '<span class="muted">Brak funkcji w kodzie wzorca: wstaw szablon.</span>';
        }, 400);
      },
    });
    ed.value = acc.ref.code;
    bind(el, acc, all, sel, pl, base, used, func);
    if (res) drawResults(el, res);
    if (RUN.running) progress();
  };

  function checkText(chk) {
    if (RUN.running) return '';
    if (!chk) return '<span class="muted">Kompilacja jest też częścią każdego uruchomienia.</span>';
    if (chk.busy) return '<span class="muted">Kompiluję…</span>';
    if (chk.err) return '<span class="badt">Nie kompiluje się (log poniżej)</span>';
    const i = chk.info || {};
    return `<span class="good">Kompiluje się</span> <span class="muted">${esc(realName(i))}</span>`;
  }

  /** Typ wzorca do pokazania: binary128 (113 bitów mantysy) albo long double, gdy kompilator nie ma __float128. */
  function realName(i) {
    if (!i || !i.type) return '';
    const t = i.type === '__float128' ? 'binary128' : i.type;
    return i.mant ? `${t}, ${i.mant} bitów mantysy` : t;
  }

  // ------------------------------------------------------------------ panel 2: dane
  function dataPanel(acc, calls, pl, base, used) {
    if (!S.bench || !calls.length)
      return '<p class="muted">Najpierw wybierz funkcję w zakładce Kod, w panelu „Co mierzymy”.</p>';
    const head =
      calls.length > 1
        ? `<label class="fld inl">Funkcja <select id="accCall">${calls.map((c, i) => `<option value="${i}"${i === acc.call ? ' selected' : ''}>${esc(c.func || '?')}</option>`).join('')}</select></label>`
        : `<p class="sub">Funkcja <code>${esc(calls[0].func || '?')}</code>, argumenty z panelu „Co mierzymy” (zakładka Kod).</p>`;
    if (!base) {
      const e = pl.find((p) => p.err);
      return head + `<div class="callout bad">${esc(e ? e.err : 'Brak wariantu do sprawdzenia.')}</div>`;
    }
    const probs = [];
    for (const p of used) {
      if (!p.P) continue;
      for (const pr of p.P.problems)
        probs.push({ level: pr.level, msg: (used.length > 1 ? p.v.id + ': ' : '') + pr.msg });
    }
    const uniq = [...new Map(probs.map((p) => [p.msg.replace(/^\w+: /, ''), p])).values()];
    const diff = used.filter((p) => p.P && p.P.sig !== base.sig);
    const ins = base.args.filter((x) => x.role !== 'out' && x.role !== 'bad');
    const qOpts = (x, q) => {
      // typ ze znakiem: najwyżej Q15 (Q31…), bez formatów bez bitu części całkowitej i znaku
      const b = AC.BITS[x.type] - (/^i/.test(x.type) ? 1 : 0);
      let s = '';
      for (let k = 0; k <= b; k++)
        s += `<option value="${k}"${k === q ? ' selected' : ''}>${esc(AC.fmtName(x.type, k))}</option>`;
      return s;
    };
    const inRows = ins
      .map((x) => {
        const shape = x.kind === 'buf' ? `${esc(x.ctype)}[${x.n}]` : esc(x.ctype);
        let role, fmt, range;
        if (x.role === 'len') {
          role = `<span class="muted">długość, stała ${U.fmt(x.fixed[0])}</span>`;
          fmt = '';
          range = '';
        } else {
          role = `<select data-amode="${esc(x.name)}" aria-label="Dane parametru ${esc(x.name)}"><option value="rand"${x.role === 'rand' ? ' selected' : ''}>losowe</option><option value="fixed"${x.role === 'fixed' ? ' selected' : ''}>stałe (zestaw 1)</option></select>`;
          fmt = AC.isF(x.type)
            ? `<span class="muted">${esc(AC.fmtName(x.type))}</span>`
            : `<select data-aq="${esc(x.name)}" aria-label="Format parametru ${esc(x.name)}">${qOpts(x, x.q)}</select>`;
          range =
            x.role === 'rand'
              ? `<span class="acc-rng"><input type="number" step="any" data-alo="${esc(x.name)}" value="${numVal(acc.args[x.name], 'lo')}" placeholder="${esc(inNum(x.lo))}" aria-label="Najmniejsza wartość ${esc(x.name)}"><span aria-hidden="true">…</span><input type="number" step="any" data-ahi="${esc(x.name)}" value="${numVal(acc.args[x.name], 'hi')}" placeholder="${esc(inNum(x.hi))}" aria-label="Największa wartość ${esc(x.name)}"></span>`
              : '<span class="muted">jak w zestawie 1</span>';
        }
        return `<tr><td><code>${esc(x.name)}</code> <small class="muted">${shape}</small></td><td>${role}</td><td>${fmt}</td><td>${range}</td></tr>`;
      })
      .join('');
    const outRows = base.outs
      .map((o) => {
        const x = o.key === AC.RET ? null : base.args.find((y) => y.name === o.key);
        const ct = o.key === AC.RET ? base.ret.ctype : x.ctype;
        const fmt = AC.isF(o.type)
          ? `<span class="muted">${esc(AC.fmtName(o.type))}</span>`
          : `<select data-oq="${esc(o.key)}" aria-label="Format wyjścia ${esc(o.label)}">${qOpts(o, o.q)}</select>`;
        return `<tr><td>${o.key === AC.RET ? 'wynik funkcji' : `<code>${esc(o.label)}</code>`} <small class="muted">${esc(ct)}${o.n > 1 ? `[${o.n}]` : ''}</small></td><td>${fmt}</td></tr>`;
      })
      .join('');
    return `${head}
      ${ins.length ? `<div class="scroll"><table class="tbl acc-io"><thead><tr><th>Wejście</th><th>Dane</th><th>Format</th><th>Zakres wartości</th></tr></thead><tbody>${inRows}</tbody></table></div>` : '<p class="muted">Funkcja nie ma wejść.</p>'}
      ${base.outs.length ? `<div class="scroll"><table class="tbl acc-io"><thead><tr><th>Wyjście</th><th>Format</th></tr></thead><tbody>${outRows}</tbody></table></div>` : ''}
      <fieldset class="acc-refin"><legend>Wejścia wzorca</legend>
        <label class="ck"><input type="radio" name="accRefIn" value="quant"${acc.refIn === 'quant' ? ' checked' : ''}> te same liczby co implementacja <small class="muted">błąd samych obliczeń</small></label>
        <label class="ck"><input type="radio" name="accRefIn" value="exact"${acc.refIn === 'exact' ? ' checked' : ''}> wartości przed zaokrągleniem do formatu <small class="muted">błąd obliczeń i kwantyzacji wejść</small></label>
      </fieldset>
      ${uniq.length ? `<div class="callout ${uniq.some((p) => p.level === 'err') ? 'bad' : 'warn'}">${uniq.map((p) => `<div>${esc(p.msg)}</div>`).join('')}</div>` : ''}
      ${diff.length ? `<div class="callout bad">Warianty ${esc(diff.map((p) => p.v.id).join(', '))} mają inne parametry niż ${esc(used[0].v.id)}, a wzorzec jest jeden. Wybierz w kroku 3 implementacje wariantów o tych samych parametrach.</div>` : ''}`;
  }
  /** Liczba do pola input type=number (kropka dziesiętna, 6 cyfr znaczących). */
  const inNum = (v) => String(+Number(v).toPrecision(6));
  const numVal = (set, k) =>
    set && set[k] != null && set[k] !== '' && Number.isFinite(+set[k]) ? String(+set[k]) : '';

  // ------------------------------------------------------------------ panel 3: uruchomienie
  function runPanel(acc, all, sel, ready, base, used, func) {
    const keys = new Set(sel.map((i) => i.key));
    const groups = S.variants
      .map((v) => {
        const its = all.filter((i) => i.v === v);
        if (!its.length) return '';
        return `<div class="acc-vrow"><span class="acc-vname" title="${esc(v.name)}">${esc(v.id)} <small class="muted">${esc(v.name)}</small></span><div class="chips">${its.map((i) => `<button class="chip${keys.has(i.key) ? ' on' : ''}" data-impl="${esc(i.key)}" aria-pressed="${keys.has(i.key)}">${esc(i.cfgLabel)}</button>`).join('')}</div></div>`;
      })
      .join('');
    const nW = workerCount();
    const cpus = (R.helper.status && R.helper.status.cpus) || 0;
    const why = !ready
      ? ''
      : !base || !base.ok
        ? 'Popraw dane w kroku 2.'
        : used.some((p) => !p.P || p.P.sig !== base.sig)
          ? 'Implementacje mają różne parametry (krok 2).'
          : !func
            ? 'Wstaw albo napisz wzorzec w kroku 1.'
            : '';
    const pres = [10000, 100000, 1000000];
    return `<p class="sub">Implementacje do porównania: wariant w konfiguracji kompilatora (konfiguracje włączasz w zakładce Kod).</p>
      <div class="acc-impls">${groups || '<p class="muted">Włącz przynajmniej jedną konfigurację w zakładce Kod.</p>'}</div>
      <div class="row wrap acc-iters"><label class="fld inl">Iteracje <input type="number" id="accN" min="1" max="${AC.MAX_ITERS}" step="1000" value="${acc.iters}"></label>
        <span class="chips">${pres.map((n) => `<button class="chip${acc.iters === n ? ' on' : ''}" data-iters="${n}">${n >= 1e6 ? U.fmt(n / 1e6) + ' mln' : U.fmt(n / 1000) + ' tys.'}</button>`).join('')}</span></div>
      <p class="note">Jedna iteracja to jedno wywołanie funkcji na nowych losowych danych. Emulator: ${U.pl(nW, 'wątek', 'wątki', 'wątków')} w przeglądarce, każdy liczy swoje iteracje od początku do końca${cpus ? `; wzorzec: ${U.pl(cpus, 'wątek', 'wątki', 'wątków')} na komputerze` : ''}.</p>
      <div class="row wrap">${RUN.running ? '<button class="btn" id="accStop">Przerwij</button>' : `<button class="btn pri" id="accRun"${ready && !why && sel.length ? '' : ' disabled'}>Policz rozrzut błędów</button>`}${why ? `<span class="muted">${esc(why)}</span>` : ''}</div>
      <div id="accProg" aria-live="polite"></div>`;
  }
  function workerCount() {
    const hc = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
    return Math.max(1, Math.min(16, hc - 1));
  }

  function bind(el, acc, all, sel, pl, base, used, func) {
    const rerender = () => {
      save();
      A.render();
    };
    const q = (s) => U.$(s, el);
    if (q('#accFn'))
      q('#accFn').onchange = (e) => {
        acc.ref.func = e.target.value;
        rerender();
      };
    if (q('#accCall'))
      q('#accCall').onchange = (e) => {
        acc.call = +e.target.value;
        rerender();
      };
    if (q('#accTpl'))
      q('#accTpl').onclick = () => {
        if (!base) return;
        const t = AC.template(base);
        const cur = acc.ref.code.trim();
        // dopisany szablon: sama funkcja (i #include "cl_ref.h", jeśli go brakuje: wzorzec.c kompiluje się osobno)
        const inc = /#\s*include\s*"cl_ref\.h"/.test(cur) ? '' : '#include "cl_ref.h"\n\n';
        acc.ref.code = cur ? inc + cur + '\n\n' + t.code.slice(t.code.indexOf(AC.f0Proto(base, t.name))) : t.code;
        acc.ref.func = t.name;
        rerender();
      };
    q('#accChk').onclick = () => checkRef(base, func);
    const arg = (name) => (acc.args[name] = acc.args[name] || {});
    U.$$('[data-amode]', el).forEach(
      (s) =>
        (s.onchange = () => {
          arg(s.dataset.amode).mode = s.value;
          rerender();
        }),
    );
    U.$$('[data-aq]', el).forEach(
      (s) =>
        (s.onchange = () => {
          const a = arg(s.dataset.aq);
          a.q = +s.value;
          // inny format: zakres domyślny tego formatu (wpisany zakres zostaje, jeśli mieści się w nowym)
          delete a.lo;
          delete a.hi;
          rerender();
        }),
    );
    for (const k of ['lo', 'hi'])
      U.$$(`[data-a${k}]`, el).forEach(
        (s) =>
          (s.onchange = () => {
            const a = arg(s.dataset['a' + k]);
            if (s.value === '' || !Number.isFinite(+s.value)) delete a[k];
            else a[k] = +s.value;
            rerender();
          }),
      );
    U.$$('[data-oq]', el).forEach(
      (s) =>
        (s.onchange = () => {
          acc.outs[s.dataset.oq] = { q: +s.value };
          rerender();
        }),
    );
    U.$$('[name=accRefIn]', el).forEach(
      (r) =>
        (r.onchange = () => {
          acc.refIn = r.value;
          rerender();
        }),
    );
    U.$$('[data-impl]', el).forEach(
      (b) =>
        (b.onclick = () => {
          const keys = new Set(sel.map((i) => i.key));
          if (keys.has(b.dataset.impl)) keys.delete(b.dataset.impl);
          else keys.add(b.dataset.impl);
          acc.impls = all.filter((i) => keys.has(i.key)).map((i) => i.key);
          if (!acc.impls.length) acc.impls = null;
          rerender();
        }),
    );
    q('#accN').onchange = (e) => {
      acc.iters = AC.clampIters(e.target.value);
      rerender();
    };
    U.$$('[data-iters]', el).forEach(
      (b) =>
        (b.onclick = () => {
          acc.iters = +b.dataset.iters;
          rerender();
        }),
    );
    if (q('#accRun')) q('#accRun').onclick = () => run(sel, used, base, func);
    // w czasie przebiegu ustawienia są zablokowane (przebieg wziął je w chwili startu)
    if (RUN.running)
      U.$$(
        '.acc-side select, .acc-side input, .acc-side button:not(#accStop), .acc-refbar select, .acc-refbar button',
        el,
      ).forEach((c) => (c.disabled = true));
    if (q('#accStop')) q('#accStop').onclick = () => cancel();
  }

  // ------------------------------------------------------------------ sprawdzenie wzorca
  /** Wzorzec z zaimportowanego pliku projektu uruchamia się poza emulatorem (już „Sprawdź kompilację” uruchamia
   *  program wzorca, a w nim np. konstruktory z kodu użytkownika): najpierw zgoda. false = użytkownik odmówił. */
  async function trustRef(acc) {
    if (!acc.refImported) return true;
    const ch = await U.choose(
      'Uruchomić wzorzec z zaimportowanego projektu?',
      'Wzorzec f0 to program w C, który kompiluje się i działa bezpośrednio na Twoim komputerze, z Twoimi ' +
        'uprawnieniami (implementacje f1 liczą w emulatorze). Ten wzorzec pochodzi z pliku projektu, a nie od Ciebie. ' +
        'Uruchom go tylko wtedy, gdy znasz źródło pliku albo przejrzałeś kod w kroku 1.',
      [{ id: 'go', label: 'Uruchom wzorzec' }],
    );
    if (ch !== 'go') {
      const ed = U.$('#accRefEditor');
      if (ed) ed.focus();
      return false;
    }
    acc.refImported = false;
    save();
    return true;
  }
  async function checkRef(base, func) {
    const acc = st();
    if (!(await trustRef(acc))) return;
    const code = acc.ref.code + '\n' + base.sig;
    S.accCheck = { code, busy: true };
    const s0 = U.$('#accChkSt');
    if (s0) s0.innerHTML = checkText(S.accCheck);
    try {
      const j = await R.api('/api/acc/check', {
        files: { 'wzorzec.c': acc.ref.code },
        host: AC.hostC(base, func),
        proto: AC.f0Proto(base, func),
      });
      const done = await R.waitJob(j.id);
      S.accCheck = { code, info: done.result.info, log: done.result.log };
    } catch (e) {
      S.accCheck = { code, err: e.message.replace(/^Wzorzec się nie kompiluje:\n/, '') };
    }
    if (S.tab === 'dokladnosc') A.render();
  }

  // ------------------------------------------------------------------ przebieg
  class Cancelled extends Error {}
  /** Błąd po stronie danych użytkownika (wzorzec, kod): tylko powiadomienie, bez wpisu w konsoli. */
  class UserError extends Error {}
  function progress() {
    const box = U.$('#accProg');
    if (!box) return;
    const ph = [
      ['build', 'Kompilacja wzorca i implementacji'],
      ['emu', 'Implementacje w emulatorze'],
      ['host', 'Wzorzec na komputerze i statystyka'],
    ];
    const cur = ph.findIndex((p) => p[0] === RUN.phase);
    const pct = RUN.total ? Math.min(100, (100 * RUN.done) / RUN.total) : 0;
    box.innerHTML = `<ol class="acc-phases">${ph
      .map((p, i) => {
        const cls = i < cur ? 'done' : i === cur ? 'cur' : '';
        return `<li class="${cls}"><span>${esc(p[1])}${i === cur && RUN.note ? `: <span class="muted">${esc(RUN.note)}</span>` : ''}</span>${i === cur ? `<div class="pbar"><i style="width:${pct.toFixed(1)}%"></i></div>` : ''}</li>`;
      })
      .join('')}</ol>`;
  }
  function setPhase(phase, done, total, note) {
    RUN.phase = phase;
    RUN.done = done;
    RUN.total = total;
    RUN.note = note || '';
    if (S.tab === 'dokladnosc') progress();
  }
  async function wait(id, onProg) {
    for (;;) {
      if (RUN.cancelled) throw new Cancelled();
      const j = await R.api('/api/jobs/' + id);
      if (onProg) onProg(j);
      if (j.state !== 'running') {
        if (j.state === 'error') throw new Error(j.error || 'Błąd zadania');
        return j;
      }
      await U.sleep(300);
    }
  }
  function cancel() {
    if (!RUN.running) return;
    RUN.cancelled = true;
    if (RUN.stop) RUN.stop();
    for (const id of RUN.jobs) R.api('/api/jobs/' + id + '/cancel', {}).catch(() => {});
    RUN.note = 'przerywam…';
    progress();
  }
  /** Wysłanie fragmentu pliku danych sesji (wyniki f1 albo wejścia wzorca) w miejsce offset. */
  async function put(sid, name, bytes, offset) {
    const CH = 8 << 20;
    for (let o = 0; o < bytes.length; o += CH) {
      if (RUN.cancelled) throw new Cancelled();
      const part = bytes.subarray(o, Math.min(bytes.length, o + CH));
      const r = await fetch(`${R.helper.base}/api/acc/blob?sid=${sid}&name=${name}&offset=${offset + o}`, {
        method: 'POST',
        headers: { 'X-CortexLab': '1', 'Content-Type': 'application/octet-stream' },
        body: part,
      });
      const j = await r.json().catch(() => ({ error: 'Niepoprawna odpowiedź helpera' }));
      if (!r.ok || j.error) throw new Error(j.error || 'HTTP ' + r.status);
    }
  }

  /** Pula wątków roboczych emulatora; bez wątków (np. zablokowane przez przeglądarkę) liczy okno. */
  function makePool(n) {
    const emu = typeof document !== 'undefined' && document.querySelector('script[src$="emu/machine.js"]');
    const ws = [];
    if (typeof Worker !== 'undefined' && emu && location.protocol !== 'file:') {
      try {
        const src = emu.getAttribute('src').replace(/emu\/machine\.js$/, 'app/acc_worker.js');
        for (let i = 0; i < n; i++) ws.push(new Worker(src));
      } catch (e) {
        ws.forEach((w) => w.terminate());
        ws.length = 0;
      }
    }
    let seq = 0;
    const pending = new Map();
    const fail = (msg) => {
      const ps = [...pending.values()];
      pending.clear();
      ps.forEach((p) => p.reject(new Error(msg)));
    };
    ws.forEach((w) => {
      w.onmessage = (e) => {
        const p = pending.get(e.data.id);
        pending.delete(e.data.id);
        if (!p) return;
        if (e.data.error) p.reject(new Error(e.data.error));
        else p.resolve(e.data);
      };
      w.onerror = (e) => {
        if (e && e.preventDefault) e.preventDefault();
        fail('Wątek emulatora przerwał pracę' + (e && e.message ? ': ' + e.message : ''));
      };
    });
    const post = (w, msg, transfer) =>
      new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        w.postMessage(Object.assign({ id }, msg), transfer || []);
      });
    // bez wątków: te same funkcje w oknie (z przerwami na odświeżenie strony)
    const local = new Map();
    return {
      size: ws.length || 1,
      threads: ws.length,
      async load(key, bytes, layout) {
        if (!ws.length) {
          const elf = CL.ELF.parseELF(bytes);
          local.set(key, { elf, syms: AC.bindSyms(elf, layout) });
          return;
        }
        await Promise.all(ws.map((w) => post(w, { type: 'elf', key, bytes: bytes.slice().buffer, layout })));
      },
      async run(slot, msg) {
        if (!ws.length) {
          await U.sleep(0);
          if (msg.type === 'ref') {
            const out = AC.refBlock(msg.task);
            return { out: new Uint8Array(out.buffer) };
          }
          const c = local.get(msg.key);
          const r = AC.runTask(c.elf, c.syms, msg.task);
          if (r.error) throw new Error(r.error);
          return r;
        }
        return post(ws[slot % ws.length], msg);
      },
      stop() {
        ws.forEach((w) => w.terminate());
        fail('Przerwano');
      },
    };
  }

  /** Czas do pokazania: „45 s”, „3 min 20 s”, „1 h 5 min”. */
  function dur(sec) {
    const s = Math.round(sec);
    if (s < 60) return `${s} s`;
    if (s < 3600) return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
    return `${Math.floor(s / 3600)} h${Math.round((s % 3600) / 60) ? ` ${Math.round((s % 3600) / 60)} min` : ''}`;
  }
  function resultSig(sel, used, func) {
    const acc = st();
    return U.hash(
      JSON.stringify([
        used.map((p) => p.vf && p.vf.files),
        S.bench && S.bench.seed,
        acc.args,
        acc.outs,
        acc.call,
        acc.refIn,
        acc.iters,
        acc.ref.code,
        func,
        sel.map((i) => i.key),
        sel.map((i) => i.core),
        sel.map((i) => S.configs.find((c) => c.id === i.c.id)),
        S.toolchain,
      ]),
    );
  }

  async function run(sel, used, base, func) {
    if (RUN.running) return;
    const acc = st();
    if (!(await trustRef(acc))) return;
    const iters = acc.iters;
    const nin = Math.max(1, base.nin);
    // pliki na dysku komputera: wejścia wzorca i wyniki każdej implementacji
    const rowMax = Math.max(nin * 8, ...used.map((p) => p.layout.outRow));
    if (iters * rowMax > AC.MAX_FILE) {
      const mx = Math.floor(AC.MAX_FILE / rowMax);
      U.toast(`Za dużo danych na jeden przebieg: przy tych wejściach najwyżej ${U.fmt(mx)} iteracji.`, 'err');
      return;
    }
    Object.assign(RUN, { running: true, cancelled: false, jobs: new Set(), stop: null });
    S.accRes = null;
    VIEW.worst = null;
    const sid = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    const sig = resultSig(sel, used, func);
    A.render();
    setPhase('build', 0, sel.length + 1, '');
    let pool = null;
    const t0 = performance.now();
    try {
      // 1. wzorzec (komputer) i implementacje (ARM) kompilują się równolegle
      const host = AC.hostC(base, func);
      const files = { 'wzorzec.c': acc.ref.code };
      const proto = AC.f0Proto(base, func);
      const chkP = R.api('/api/acc/check', { files, host, proto }).then((j) => {
        RUN.jobs.add(j.id);
        return wait(j.id);
      });
      chkP.catch(() => {});
      const cfgs = [...new Map(sel.map((i) => [i.c.id, i.c])).values()];
      const req = used.map((p) => {
        const r = {
          id: p.v.id,
          name: p.v.name,
          files: p.vf.files,
          only: sel.filter((i) => i.v === p.v).map((i) => i.c.id),
        };
        if (p.v.core && TM.CORES[p.v.core]) r.core = p.v.core;
        return r;
      });
      const bj = await R.api('/api/build/fragment', {
        variants: req,
        configs: cfgs.map((c) => ({
          id: c.id,
          label: c.label,
          opt: c.opt,
          lto: c.lto,
          fpu: c.fpu,
          flags: c.flags,
          core: c.core,
        })),
        toolchain: S.toolchain,
      });
      RUN.jobs.add(bj.id);
      const bres = (await wait(bj.id, (j) => setPhase('build', j.done || 0, (j.total || sel.length) + 1, ''))).result;
      try {
        const c = await chkP;
        S.accCheck = { code: acc.ref.code + '\n' + base.sig, info: c.result.info, log: c.result.log };
      } catch (e) {
        if (e instanceof Cancelled) throw e;
        S.accCheck = {
          code: acc.ref.code + '\n' + base.sig,
          err: e.message.replace(/^Wzorzec się nie kompiluje:\n/, ''),
        };
        throw new UserError('Wzorzec się nie kompiluje: log jest pod edytorem wzorca (krok 1).');
      }
      const impls = [];
      for (const i of sel) {
        const b = bres.builds.find((x) => x.variant === i.v.id && x.config === i.c.id);
        if (!b || !b.ok) {
          const first = String((b && b.log) || '')
            .split('\n')
            .find((l) => /error|błąd/i.test(l));
          throw new UserError(
            `${i.label} się nie kompiluje${first ? ': ' + first.trim() : ''}. Pełny log: zakładka Kod, „Kompiluj i porównaj”.`,
          );
        }
        const p = used.find((x) => x.v === i.v);
        impls.push({ i, P: p.P, layout: p.layout, bytes: await R.fetchBytes(b.elf) });
      }
      if (RUN.cancelled) throw new Cancelled();

      // 2. f1: zakresy iteracji w wątkach; wyniki i wejścia wzorca od razu na dysk komputera
      pool = makePool(workerCount());
      RUN.stop = () => pool.stop();
      for (const im of impls) await pool.load(im.i.key, im.bytes, im.layout);
      const groups = new Map(); // klucz grupy → {g, impl}
      impls.forEach((im) => {
        const gk = AC.groupKey(im.P, acc.refIn);
        if (!groups.has(gk)) groups.set(gk, { g: groups.size, impl: im.P });
        im.g = groups.get(gk).g;
      });
      const seed = S.bench.seed >>> 0;
      const chunk = Math.max(50, Math.min(20000, Math.ceil(iters / (pool.size * 4))));
      const refRows = Math.max(1, Math.min(chunk * 4, Math.floor((8 << 20) / (nin * 8))));
      const tasks = [];
      impls.forEach((im, k) => {
        for (let f = 0; f < iters; f += chunk)
          tasks.push({
            k,
            msg: {
              key: im.i.key,
              task: {
                base,
                impl: im.P,
                layout: im.layout,
                seed,
                from: f,
                count: Math.min(chunk, iters - f),
                core: im.i.core,
              },
            },
          });
      });
      for (const gr of groups.values())
        for (let f = 0; f < iters; f += refRows)
          tasks.push({
            g: gr.g,
            ref: true,
            rows: Math.min(refRows, iters - f),
            msg: {
              type: 'ref',
              task: { base, impl: gr.impl, refIn: acc.refIn, seed, from: f, count: Math.min(refRows, iters - f) },
            },
          });
      const totalIt = impls.length * iters;
      let doneIt = 0,
        ins = 0,
        next = 0;
      const tE = performance.now();
      const note = () => {
        // szacunek po kilku sekundach: tempo dotychczasowych iteracji
        const el = (performance.now() - tE) / 1000;
        const left = doneIt && el > 3 ? (el * (totalIt - doneIt)) / doneIt : null;
        return (
          `${U.fmt(doneIt)} z ${U.fmt(totalIt)} iteracji, ${pool.threads ? U.pl(pool.threads, 'wątek', 'wątki', 'wątków') : 'bez wątków (wolniej)'}` +
          (left != null && left >= 1 ? `, jeszcze ok. ${dur(left)}` : '')
        );
      };
      setPhase('emu', 0, totalIt, note());
      let uploads = Promise.resolve();
      const worker = async (slot) => {
        while (next < tasks.length) {
          if (RUN.cancelled) throw new Cancelled();
          const t = tasks[next++];
          const r = await pool.run(slot, t.msg);
          if (RUN.cancelled) throw new Cancelled();
          if (t.ref) {
            const off = t.msg.task.from * nin * 8;
            uploads = uploads.then(() => put(sid, `in_${t.g}.bin`, r.out, off));
            uploads.catch(() => {}); // błąd wysyłki wychodzi przy najbliższym await uploads
          } else {
            const im = impls[t.k];
            const off = t.msg.task.from * im.layout.outRow;
            uploads = uploads.then(() => put(sid, `f1_${t.k}.bin`, r.out, off));
            uploads.catch(() => {});
            doneIt += t.msg.task.count;
            ins += r.ins || 0;
            setPhase('emu', doneIt, totalIt, note());
          }
          // nie więcej niż kilka paczek w kolejce do wysłania (pamięć przy dużych wyjściach)
          if (next % (pool.size * 2) === 0) await uploads;
        }
      };
      await Promise.all(Array.from({ length: pool.size }, (_, s) => worker(s)));
      await uploads;
      const emuMs = performance.now() - tE;
      const emuThreads = pool.threads;
      pool.stop();
      pool = null;
      RUN.stop = null;

      // 3. wzorzec i statystyka na komputerze
      setPhase('host', 0, 1, 'kompilacja wzorca');
      const outs = base.outs.map((o, oi) => {
        const ls = impls.map((im) => AC.lsb(im.P.outs[oi].type, im.P.outs[oi].q)).filter((x) => x != null);
        return { key: o.key, e0: o.off, e1: o.off + o.n, lsb: ls.length ? Math.min(...ls) : null };
      });
      const rj = await R.api('/api/acc/run', {
        sid,
        iters,
        nin,
        nout: base.nout,
        groups: [...groups.values()].map((g) => `in_${g.g}.bin`),
        impls: impls.map((im, k) => ({
          id: im.i.key,
          file: `f1_${k}.bin`,
          group: im.g,
          row: im.layout.outRow,
          fmt: AC.outFormats(im.P),
        })),
        outs,
        files,
        host,
        proto,
      });
      RUN.jobs.add(rj.id);
      const rr = (
        await wait(rj.id, (j) =>
          setPhase(
            'host',
            j.done || 0,
            j.total || 1,
            j.total ? `${U.fmt(j.done)} z ${U.pl(j.total, 'części', 'części', 'części')}` : 'kompilacja wzorca',
          ),
        )
      ).result;
      S.accRes = {
        sig,
        at: Date.now(),
        iters,
        seed,
        refIn: acc.refIn,
        func: base.func,
        refFunc: func,
        info: rr.info,
        hostSec: rr.seconds,
        hostThreads: rr.threads,
        emu: { ms: emuMs, ins, threads: emuThreads },
        totalMs: performance.now() - t0,
        base,
        outs: base.outs.map((o) => ({ key: o.key, label: o.label, n: o.n })),
        impls: impls.map((im, k) => ({
          key: im.i.key,
          label: im.i.label,
          core: im.i.core,
          P: im.P,
          layout: im.layout,
          bytes: im.bytes,
          outs: im.P.outs.map((o, oi) => Object.assign({}, o, rr.impls[k].outs[oi])),
        })),
      };
      VIEW.out = Math.min(VIEW.out, base.outs.length - 1);
    } catch (e) {
      if (!(e instanceof Cancelled) && !RUN.cancelled) {
        if (!(e instanceof UserError)) console.error(e);
        U.toast(e.message, 'err');
      } else U.toast('Przerwano obliczenia dokładności.');
      R.api('/api/acc/drop', { sid }).catch(() => {});
    } finally {
      if (pool) pool.stop();
      Object.assign(RUN, { running: false, phase: '', stop: null });
      RUN.jobs.clear();
      if (S.tab === 'dokladnosc') A.render();
    }
  }

  // ------------------------------------------------------------------ wyniki
  function results(res) {
    const acc = st();
    const oi = Math.min(VIEW.out, res.outs.length - 1);
    const u = unitOf(res, oi);
    const out = res.outs[oi];
    const rows = res.impls.map((im, k) => ({ im, k, s: im.outs[oi].all }));
    const valid = rows.filter((r) => r.s && r.s.n);
    // najmniejszy RMS tylko wtedy, gdy jest jeden (remis nie wyróżnia nikogo)
    const minR = Math.min(...valid.map((r) => r.s.rms));
    const atMin = valid.filter((r) => r.s.rms <= minR * (1 + 1e-12));
    const best = valid.length > 1 && atMin.length === 1 ? atMin[0] : null;
    const anyBad = rows.some((r) => r.s && r.s.bad);
    const stale = res.sig !== currentSig();
    const sw = (k) => `<i class="sw" style="background:${Ch.SERIES[k % 8]}"></i>`;
    const table = `<table class="tbl acc-sum"><thead><tr><th>Implementacja</th>
      <th class="n" data-tip="Średni błąd f1 − f0: stałe przesunięcie (obciążenie), np. z obcinania zamiast zaokrąglania.">Średnia</th>
      <th class="n" data-tip="Odchylenie standardowe błędu: jego rozrzut wokół średniej.">σ</th>
      <th class="n" data-tip="Pierwiastek ze średniego kwadratu błędu: średnia i rozrzut razem.">RMS</th>
      <th class="n" data-tip="Największy błąd co do wartości bezwzględnej we wszystkich iteracjach.">Maks. |błąd|</th>
      <th class="n" data-tip="Najmniejszy i największy błąd.">Zakres</th>
      <th class="n" data-tip="Stosunek mocy wyniku wzorca do mocy błędu, w decybelach. Więcej = dokładniej; każdy bit to około 6 dB.">SNR</th>
      ${anyBad ? '<th class="n" data-tip="Wyniki, których nie dało się porównać: NaN albo nieskończoność w f1 lub f0.">Nieliczby</th>' : ''}</tr></thead><tbody>${rows
        .map(({ im, k, s }) => {
          if (!s || !s.n)
            return `<tr><td>${sw(k)}${esc(im.label)}</td><td colspan="${anyBad ? 7 : 6}" class="muted">brak porównywalnych wyników${s && s.bad ? ` (${U.pl(s.bad, 'nieliczba', 'nieliczby', 'nieliczb')})` : ''}</td></tr>`;
          return `<tr${best && best.k === k ? ' class="best"' : ''}><td>${sw(k)}${esc(im.label)}${best && best.k === k ? ' <span class="tag good-tag">najmniejszy RMS</span>' : ''}${s.exact ? ' <span class="tag good-tag">bez błędu</span>' : ''}</td>
            <td class="n">${withU(s.mean, u)}</td><td class="n">${withU(s.std, u)}</td><td class="n"><b>${withU(s.rms, u)}</b></td><td class="n">${withU(s.maxabs, u)}</td>
            <td class="n nw">${fe(s.min / u.div)} … ${fe(s.max / u.div)}</td><td class="n">${s.snr == null ? (s.exact ? '∞' : '–') : U.fmt(s.snr, 1) + ' dB'}</td>
            ${anyBad ? `<td class="n${s.bad ? ' badt' : ''}">${U.fmt(s.bad)}</td>` : ''}</tr>`;
        })
        .join('')}</tbody></table>`;
    const unitNote =
      u.lsb != null ? `1 LSB = ${pow2(u.q)} ≈ ${fe(u.lsb)}` : 'wyjście zmiennoprzecinkowe: błąd w jednostkach wartości';
    const hm = histMode(rows);
    const hk = hm === 'own' ? 'own' : 'hist';
    const hasUnder = rows.some((r) => r.im.outs[oi][hk] && (r.im.outs[oi][hk].under || r.im.outs[oi][hk].over));
    const worst = rows
      .filter((r) => r.s && r.s.n && !r.s.exact)
      .map(({ im, k, s }) => {
        const open = VIEW.worst && VIEW.worst.k === k && VIEW.worst.oi === oi;
        return `<li>${sw(k)}<b>${esc(im.label)}</b>: błąd ${withU(Math.abs(s.min) >= Math.abs(s.max) ? s.min : s.max, u)} w iteracji ${U.fmt(s.iworst)}${out.n > 1 ? `, element [${s.jworst}]` : ''}
          <button class="lnk" data-worst="${k}" aria-expanded="${open}">${open ? 'Ukryj dane' : 'Pokaż dane wejściowe'}</button>${open ? worstHtml(res, k, oi) : ''}</li>`;
      })
      .join('');
    const info = res.info || {};
    return `<div class="panel accres">
      <div class="acc-reshead"><h2>Rozrzut błędów f1 − f0</h2>
        <div class="row wrap">
          ${res.outs.length > 1 ? `<label class="fld inl">Wyjście <select id="accOut">${res.outs.map((o, i) => `<option value="${i}"${i === oi ? ' selected' : ''}>${esc(o.key === AC.RET ? 'wynik funkcji' : o.label)}${o.n > 1 ? ` [${o.n}]` : ''}</option>`).join('')}</select></label>` : ''}
          <div class="seg" role="group" aria-label="Jednostka błędu"><button data-units="lsb" class="${acc.units === 'lsb' && u.lsb != null ? 'on' : ''}"${u.lsb == null ? ' disabled' : ''} aria-pressed="${acc.units === 'lsb' && u.lsb != null}">LSB</button><button data-units="val" class="${acc.units !== 'lsb' || u.lsb == null ? 'on' : ''}" aria-pressed="${acc.units !== 'lsb' || u.lsb == null}">wartość</button></div>
          <button class="btn sm" id="accCsv">Pobierz CSV</button>
        </div></div>
      <p class="sub">${U.fmt(res.iters)} iteracji na implementację, ${unitNote}. Wzorzec: ${esc(realName(info) || '?')}, wejścia ${res.refIn === 'exact' ? 'przed zaokrągleniem do formatu' : 'te same co w implementacji'}. Czas: emulator ${U.fmt(res.emu.ms / 1000, 1)} s, wzorzec ${U.fmt(res.hostSec, 1)} s.</p>
      ${notes(rows, oi)}
      ${stale ? '<div class="callout warn">Kod, wzorzec albo ustawienia zmieniły się po tym pomiarze. Wyniki dotyczą poprzedniej wersji: policz ponownie w kroku 3.</div>' : ''}
      ${table}
      <div class="acc-elhead"><h3>Rozkład błędu</h3>${
        rows.length > 1
          ? `<div class="seg" role="group" aria-label="Skala histogramów">${[
              ['common', 'wspólna skala'],
              ['own', 'każda osobno'],
            ]
              .map(
                ([k, l]) =>
                  `<button data-hmode="${k}" class="${hm === k ? 'on' : ''}" aria-pressed="${hm === k}">${l}</button>`,
              )
              .join('')}</div>`
          : ''
      }</div>
      ${
        hm === 'own' && rows.length > 1
          ? `<p class="note mt0">Każdy histogram ma własną oś błędu: porównuj szerokość rozkładów po podpisach osi i po σ.</p><div class="acc-mult">${rows.map(({ im, k, s }) => `<div class="acc-mfig"><div class="acc-mhead">${sw(k)}<b>${esc(im.label)}</b> <span class="muted">σ = ${withU(s && s.std, u)}</span></div><div class="fig sm" data-hown="${k}"></div></div>`).join('')}</div>`
          : `<div class="fig acc-hist" id="accHist"></div>
      ${Ch.legend(rows.map(({ im, k }) => ({ label: im.label, color: Ch.SERIES[k % 8] })))}`
      }
      ${
        hasUnder
          ? `<p class="note">Poza zakresem wykresu (zakres ustalony z pierwszych iteracji): ${rows
              .filter((r) => r.im.outs[oi][hk] && (r.im.outs[oi][hk].under || r.im.outs[oi][hk].over))
              .map(
                (r) =>
                  `${esc(r.im.label)} ${U.fmt(r.im.outs[oi][hk].under)} poniżej, ${U.fmt(r.im.outs[oi][hk].over)} powyżej`,
              )
              .join('; ')}. Wartości skrajne są w tabeli.</p>`
          : ''
      }
      ${
        out.n > 1
          ? `<div class="acc-elhead"><h3>Błąd według elementu wyjścia</h3><div class="seg" role="group" aria-label="Miara błędu elementu">${[
              ['rms', 'RMS'],
              ['mean', 'średnia'],
              ['maxabs', 'maks. |błąd|'],
            ]
              .map(
                ([k, l]) =>
                  `<button data-metric="${k}" class="${VIEW.metric === k ? 'on' : ''}" aria-pressed="${VIEW.metric === k}">${l}</button>`,
              )
              .join('')}</div></div><div class="fig sm" id="accEl"></div>`
          : ''
      }
      ${worst ? `<h3>Najgorszy przypadek</h3><ul class="acc-worst">${worst}</ul>` : ''}
    </div>`;
  }
  /** Skala histogramów: wybór użytkownika, a bez niego osobno, gdy rozrzuty różnią się ponad 20× (wąski rozkład
   *  na wspólnej osi zmieściłby się w jednym przedziale). */
  function histMode(rows) {
    if (VIEW.hmode) return VIEW.hmode;
    const sd = rows.map((r) => (r.s && r.s.n ? r.s.std : 0)).filter((x) => x > 0);
    const some0 = rows.some((r) => r.s && r.s.n && !(r.s.std > 0)) && sd.length;
    return some0 || (sd.length > 1 && Math.max(...sd) > 20 * Math.min(...sd)) ? 'own' : 'common';
  }
  /** Lista po polsku: „A, B i C”. */
  const andList = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' i ' + xs[xs.length - 1]);
  /** Pełny zakres formatu stałoprzecinkowego wyjścia (wartość, przy której wynik się zawija) albo null. */
  function fullScale(o) {
    if (AC.isF(o.type)) return null;
    return 2 ** (AC.BITS[o.type] - (/^i/.test(o.type) ? 1 : 0) - (o.q || 0));
  }
  /** Uwagi do wyników: brak formatu wyniku, przepełnienie (błąd rzędu zakresu formatu) i implementacje o
   *  identycznych błędach. */
  function notes(rows, oi) {
    const out = [];
    // wynik całkowity bez formatu przy ułamkowych danych: błąd jest ogromny, ale to brak formatu, nie przepełnienie
    const q0 = rows.filter(({ im }) => {
      const o = im.outs[oi];
      return !AC.isF(o.type) && !o.q && im.P && im.P.args.some((y) => y.role === 'rand' && (y.q > 0 || AC.isF(y.type)));
    });
    if (q0.length)
      out.push(
        `<div class="callout warn"><b>Brak formatu wyniku:</b> ${esc(andList(q0.map((r) => r.im.label)))} ${q0.length > 1 ? 'zwracają' : 'zwraca'} liczbę całkowitą traktowaną jako Q0, a dane wejściowe są ułamkowe, więc wynik i wzorzec są w innych jednostkach. Ustaw format wyjścia w kroku 2 (np. Q30 dla sumy iloczynów Q15) i policz ponownie.</div>`,
      );
    const over = rows.filter(
      ({ im, s }) =>
        !q0.some((r) => r.im === im) && s && s.n && fullScale(im.outs[oi]) && s.maxabs >= fullScale(im.outs[oi]) / 2,
    );
    if (over.length) {
      const o = over[0].im.outs[oi];
      const full = fullScale(o);
      const rng = /^i/.test(o.type) ? `${fe(-full)} … ${fe(full)}` : `0 … ${fe(full)}`;
      out.push(
        `<div class="callout warn"><b>Przepełnienie:</b> błąd w ${esc(andList(over.map((r) => r.im.label)))} sięga zakresu formatu wyjścia (${esc(AC.fmtName(o.type, o.q))}: ${rng}), czyli wynik się zawinął, a nie zaokrąglił. Zawęź zakres danych w kroku 2 albo daj akumulatorowi zapas bitów.</div>`,
      );
    }
    const key = (s) => (s && s.n ? JSON.stringify([s.n, s.bad, s.mean, s.std, s.min, s.max, s.rms]) : null);
    const groups = new Map();
    for (const r of rows) {
      const k = key(r.s);
      if (!k) continue;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r.im.label);
    }
    const same = [...groups.values()].filter((g) => g.length > 1);
    if (same.length)
      out.push(
        `<p class="note">${same.map((g) => `${esc(andList(g))} ${g.length === rows.length ? 'dają' : 'dają między sobą'} identyczne błędy`).join('; ')}: ich linie na wykresach się pokrywają.</p>`,
      );
    return out.join('');
  }
  function currentSig() {
    const pl = plans();
    const all = implList();
    const sel = selected(all);
    const usedV = [...new Set(sel.map((i) => i.v.id))];
    const used = pl.filter((p) => usedV.includes(p.v.id));
    const base = used[0] && used[0].P;
    const acc = st();
    const refList = AC.refFuncs(acc.ref.code);
    const expected = base && base.func ? AC.refName(base.func) : '';
    const func = refList.includes(acc.ref.func)
      ? acc.ref.func
      : refList.includes(expected)
        ? expected
        : refList[0] || '';
    return resultSig(sel, used, func);
  }

  function drawResults(el, res) {
    const acc = st();
    const oi = Math.min(VIEW.out, res.outs.length - 1);
    const u = unitOf(res, oi);
    const hEl = U.$('#accHist', el);
    const h0 = res.impls[0].outs[oi].hist;
    const hopt = (h) => ({
      lo: h.lo / u.div,
      hi: h.hi / u.div,
      pct: true,
      fmt: (v) => fe(v),
      xLabel: u.name ? 'błąd [LSB]' : 'błąd',
    });
    U.$$('[data-hown]', el).forEach((f) => {
      const k = +f.dataset.hown;
      const h = res.impls[k].outs[oi].own || res.impls[k].outs[oi].hist;
      Ch.hist(
        f,
        [{ label: res.impls[k].label, color: Ch.SERIES[k % 8], counts: h.counts }],
        Object.assign(hopt(h), { aria: `Histogram błędu ${res.impls[k].label}` }),
      );
    });
    U.$$('[data-hmode]', el).forEach(
      (b) =>
        (b.onclick = () => {
          VIEW.hmode = b.dataset.hmode;
          A.render();
        }),
    );
    if (hEl && h0)
      Ch.hist(
        hEl,
        res.impls.map((im, k) => ({ label: im.label, color: Ch.SERIES[k % 8], counts: im.outs[oi].hist.counts })),
        {
          lo: h0.lo / u.div,
          hi: h0.hi / u.div,
          pct: true,
          fmt: (v) => fe(v),
          xLabel: u.name ? 'błąd [LSB]' : 'błąd',
          aria: 'Histogram błędu f1 − f0 każdej implementacji',
        },
      );
    const eEl = U.$('#accEl', el);
    if (eEl) {
      const m = VIEW.metric;
      const ser = res.impls.map((im, k) => ({
        label: im.label,
        color: Ch.SERIES[k % 8],
        values: im.outs[oi].el.map((s) => (s && s.n ? s[m] / u.div : NaN)),
      }));
      const pos = ser.flatMap((x) => x.values.filter((v) => v > 0));
      const logY = m !== 'mean' && pos.length > 0 && Math.max(...pos) > 30 * Math.min(...pos);
      Ch.line(eEl, ser, {
        zero: true,
        logY,
        xLabel: 'element wyjścia',
        yLabel: (m === 'rms' ? 'RMS' : m === 'mean' ? 'średni błąd' : 'maks. |błąd|') + (u.name ? ' [LSB]' : ''),
        fmt: fe,
        tipFmt: fe,
        aria: 'Błąd każdego elementu wyjścia',
      });
    }
    const sel = U.$('#accOut', el);
    if (sel)
      sel.onchange = () => {
        VIEW.out = +sel.value;
        VIEW.worst = null;
        A.render();
      };
    U.$$('[data-units]', el).forEach(
      (b) =>
        (b.onclick = () => {
          acc.units = b.dataset.units;
          save();
          A.render();
        }),
    );
    U.$$('[data-metric]', el).forEach(
      (b) =>
        (b.onclick = () => {
          VIEW.metric = b.dataset.metric;
          A.render();
        }),
    );
    U.$$('[data-worst]', el).forEach(
      (b) =>
        (b.onclick = () => {
          const k = +b.dataset.worst;
          VIEW.worst = VIEW.worst && VIEW.worst.k === k && VIEW.worst.oi === oi ? null : { k, oi, data: null };
          A.render();
        }),
    );
    U.$$('[data-copyc]', el).forEach((b) => (b.onclick = () => copyC(res, +b.dataset.copyc, oi)));
    U.$('#accCsv', el).onclick = () => csv(res);
  }

  // ------------------------------------------------------------------ najgorszy przypadek
  /** Dane iteracji z największym błędem: wejścia w formacie implementacji, f1 policzone jeszcze raz w emulatorze. */
  function worstData(res, k, oi) {
    if (VIEW.worst && VIEW.worst.data && VIEW.worst.k === k && VIEW.worst.oi === oi) return VIEW.worst.data;
    const im = res.impls[k];
    const o = im.outs[oi];
    const s = o.all;
    const i = s.iworst,
      j = s.jworst;
    const e = Math.abs(s.min) >= Math.abs(s.max) ? s.min : s.max;
    const x = AC.iterReals(res.base, res.seed, i);
    const ins = [];
    for (let a = 0; a < im.P.args.length; a++) {
      const p = im.P.args[a];
      if (p.role === 'out' || p.role === 'bad') continue;
      const b = res.base.args[a];
      const q = p.f0 === 'int' ? 0 : p.q;
      const raw = [];
      for (let t = 0; t < p.n; t++) raw.push(AC.quant(x[b.in0 + t], p.type, q));
      ins.push({ p, q, raw });
    }
    let f1 = null,
      err = null;
    try {
      const elf = CL.ELF.parseELF(im.bytes);
      const r = AC.runTask(elf, AC.bindSyms(elf, im.layout), {
        base: res.base,
        impl: im.P,
        layout: im.layout,
        seed: res.seed,
        from: i,
        count: 1,
        core: im.core,
      });
      if (r.error) throw new Error(r.error);
      let off = 0;
      for (let t = 0; t < oi; t++) off += im.P.outs[t].n * AC.ESZ[im.P.outs[t].type];
      off += j * AC.ESZ[o.type];
      const dv = new DataView(r.out.buffer, r.out.byteOffset);
      const rd = {
        f32: () => dv.getFloat32(off, true),
        f64: () => dv.getFloat64(off, true),
        i8: () => dv.getInt8(off),
        u8: () => dv.getUint8(off),
        i16: () => dv.getInt16(off, true),
        u16: () => dv.getUint16(off, true),
        i32: () => dv.getInt32(off, true),
        u32: () => dv.getUint32(off, true),
        i64: () => Number(dv.getBigInt64(off, true)),
        u64: () => Number(dv.getBigUint64(off, true)),
      }[o.type];
      f1 = AC.realOf(rd(), o.type, o.q);
    } catch (ex) {
      err = ex.message;
    }
    const data = { i, j, e, ins, f1, f0: f1 != null ? f1 - e : null, err };
    if (VIEW.worst && VIEW.worst.k === k) VIEW.worst.data = data;
    return data;
  }
  function worstHtml(res, k, oi) {
    const d = worstData(res, k, oi);
    const u = unitOf(res, oi);
    const show = (arr) => {
      const n = arr.length;
      const part = arr.slice(0, 12).map((v) => esc(String(v)));
      return (
        part.join(', ') +
        (n > 12 ? `, … <span class="muted">(${U.pl(n, 'element', 'elementy', 'elementów')})</span>` : '')
      );
    };
    const rows = d.ins
      .map(({ p, q, raw }) => {
        const shown = AC.isF(p.type) ? raw.map((v) => fnum(v, p.type)) : raw;
        const real = raw.map((v) => fe(AC.realOf(v, p.type, q)));
        const dual = !AC.isF(p.type) && q > 0;
        return `<tr><td><code>${esc(p.name)}</code> <small class="muted">${esc(AC.fmtName(p.type, q))}</small></td><td class="mono">${show(shown)}${dual ? `<div class="muted">= ${show(real)}</div>` : ''}</td></tr>`;
      })
      .join('');
    return `<div class="acc-wdet">
      ${d.err ? `<p class="err">Nie udało się powtórzyć iteracji: ${esc(d.err)}</p>` : `<p>f1 = <b>${esc(fe(d.f1))}</b>, wzorzec f0 ≈ ${esc(fe(d.f0))}, błąd ${withU(d.e, u)}.</p>`}
      <table class="tbl mini"><tbody>${rows}</tbody></table>
      <button class="btn sm" data-copyc="${k}">Kopiuj dane jako C</button> <span class="muted">np. do testu w testy.c, który odtworzy ten przypadek</span></div>`;
  }
  /** Liczba float/double z najmniejszą liczbą cyfr, która odtwarza ją dokładnie (9 cyfr float, 17 double). */
  function fnum(x, type) {
    if (type !== 'f32') return String(x);
    for (let d = 6; d < 9; d++) {
      const t = +x.toPrecision(d);
      if (Math.fround(t) === x) return String(t);
    }
    return String(+x.toPrecision(9));
  }
  async function copyC(res, k, oi) {
    const d = worstData(res, k, oi);
    const im = res.impls[k];
    const L = [
      `/* Najgorszy przypadek: ${im.label}, iteracja ${d.i}${res.outs[oi].n > 1 ? `, element [${d.j}]` : ''}, błąd f1 − f0 = ${fe(d.e)} */`,
    ];
    for (const { p, raw } of d.ins) {
      const t = p.kind === 'buf' ? p.decl || p.ctype : p.ctype;
      const v = raw.map((x) => (AC.isF(p.type) ? fnum(x, p.type) + (p.type === 'f32' ? 'f' : '') : String(x)));
      L.push(
        p.kind === 'buf'
          ? `static const ${t} ${p.name}[${p.n}] = { ${v.join(', ')} };`
          : `const ${t} ${p.name} = ${v[0]};`,
      );
    }
    const txt = L.join('\n') + '\n';
    try {
      await navigator.clipboard.writeText(txt);
      U.toast('Skopiowano dane najgorszego przypadku jako C.');
    } catch (e) {
      U.download(`najgorszy_${im.key.replace(/\W+/g, '_')}.c`, txt, 'text/x-c');
    }
  }

  function csv(res) {
    const head = [
      'implementacja',
      'wyjscie',
      'element',
      'lsb',
      'n',
      'nieliczby',
      'srednia',
      'sigma',
      'rms',
      'maks_abs',
      'min',
      'max',
      'snr_db',
      'iteracja_najgorsza',
    ];
    const L = [head.join(';')];
    const num = (v) => (v == null || Number.isNaN(v) ? '' : String(v));
    for (const im of res.impls)
      for (const o of im.outs) {
        const ls = AC.lsb(o.type, o.q);
        const rows = [['wszystkie', o.all], ...o.el.map((s, j) => [String(j), s])];
        for (const [j, s] of rows)
          L.push(
            [
              im.label,
              o.key === AC.RET ? 'wynik' : o.key,
              j,
              num(ls),
              num(s.n),
              num(s.bad),
              num(s.mean),
              num(s.std),
              num(s.rms),
              num(s.maxabs),
              num(s.min),
              num(s.max),
              num(s.snr),
              num(s.iworst),
            ].join(';'),
          );
      }
    U.download(`dokladnosc_${res.func}.csv`, L.join('\n') + '\n', 'text/csv');
  }

  CL.AccView = { plans, implList, selected, fe, cancel, isRunning: () => RUN.running, sig: currentSig };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
