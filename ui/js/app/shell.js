/* CortexLab — powłoka interfejsu: panel nawigacji z grupami i ikonami, paleta poleceń (Ctrl+K), motyw jasny/ciemny,
   skróty klawiszowe i globalny przycisk uruchomienia w nagłówku. Widoki zakładek są w views*.js; ten plik nie rysuje
   treści zakładek, tylko ramę wokół nich. */
(function (CL) {
  'use strict';
  const U = CL.U;

  /** Wersja aplikacji pokazywana w nagłówku i stopce (ta sama co cortexlab/__init__.py i package.json). */
  CL.VERSION = '4.0.0';

  // Ikony 18×18, obrys 1.6 px (currentColor): rysowane tutaj, bez plików i bez sieci.
  const P = {
    kod: '<path d="M7 6 3 10l4 4M13 6l4 4-4 4M11 4 9 16"/>',
    przeglad:
      '<rect x="3" y="3" width="6" height="6" rx="1.2"/><rect x="11" y="3" width="6" height="4" rx="1.2"/><rect x="11" y="9" width="6" height="8" rx="1.2"/><rect x="3" y="11" width="6" height="6" rx="1.2"/>',
    porownanie: '<path d="M3 17V9M8 17V4M13 17v-6M18 17V7"/>',
    analiza: '<circle cx="9" cy="9" r="5.2"/><path d="m13 13 4.5 4.5M6.5 9.5l1.6-1.8 1.6 1.4 1.8-2.2"/>',
    wyjscia: '<path d="M3 15c2.5-6 4-9 6-9s2.5 7 4.5 7S16 9 17 7"/><path d="M3 17h14"/>',
    dokladnosc: '<path d="M2.5 16c3 0 3.6-10 7.5-10s4.5 10 7.5 10"/><path d="M10 3.5v13" stroke-dasharray="1.6 2"/>',
    potok:
      '<rect x="2.5" y="4" width="4" height="3" rx=".8"/><rect x="7.5" y="8.5" width="4" height="3" rx=".8"/><rect x="12.5" y="13" width="4" height="3" rx=".8"/>',
    przerwania: '<path d="M11 2 4 11h5l-1 7 7-9h-5z"/>',
    testy: '<path d="m4 10 4 4 8-9"/>',
    sugestie: '<path d="M10 3a5 5 0 0 0-3 9v2h6v-2a5 5 0 0 0-3-9zM8 17h4"/>',
    optymalizator:
      '<path d="M10 3v3M10 14v3M3 10h3M14 10h3M5 5l2 2M13 13l2 2M15 5l-2 2M7 13l-2 2"/><circle cx="10" cy="10" r="2"/>',
    projekt: '<path d="M3 6h5l1.5 2H17v8H3z"/>',
    elf: '<rect x="4" y="2.5" width="12" height="15" rx="1.5"/><path d="M7 7h6M7 10h6M7 13h4"/>',
    cmsis: '<path d="M3 13c1.5 0 1.5-6 3-6s1.5 6 3 6 1.5-6 3-6 1.5 6 3 6 1.5-3 2-3"/>',
    instrukcje: '<path d="M4 4h12v12H4zM7 8h6M7 12h3"/>',
    nauka: '<path d="M2.5 8 10 4l7.5 4L10 12zM5.5 9.6V14c1.5 1.4 3 2 4.5 2s3-.6 4.5-2V9.6"/>',
    ustawienia:
      '<circle cx="10" cy="10" r="2.6"/><path d="M10 2.5v2.2M10 15.3v2.2M2.5 10h2.2M15.3 10h2.2M4.7 4.7l1.6 1.6M13.7 13.7l1.6 1.6M15.3 4.7l-1.6 1.6M6.3 13.7l-1.6 1.6"/>',
    search: '<circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 4 4"/>',
    sun: '<circle cx="10" cy="10" r="3.4"/><path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M15.7 4.3l-1.4 1.4M5.7 14.3l-1.4 1.4"/>',
    moon: '<path d="M15.5 12.5A6.5 6.5 0 0 1 7.5 4.5a6.5 6.5 0 1 0 8 8z"/>',
    menu: '<path d="M3 5h14M3 10h14M3 15h14"/>',
    keys: '<rect x="2.5" y="5" width="15" height="10" rx="1.5"/><path d="M5.5 8h1M8.5 8h1M11.5 8h1M14.5 8h0M6 12h8"/>',
    play: '<path d="M6 4.5v11l9-5.5z"/>',
  };
  const icon = (k, cls) =>
    `<svg class="ico${cls ? ' ' + cls : ''}" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k] || ''}</svg>`;

  /** Grupy panelu nawigacji: kolejność pracy (kod → wyniki → optymalizacja → własny projekt → wiedza). */
  const GROUPS = [
    {
      label: 'Pomiar',
      tabs: ['kod', 'przeglad', 'porownanie', 'analiza', 'wyjscia', 'dokladnosc', 'potok', 'przerwania', 'testy'],
    },
    { label: 'Optymalizacja', tabs: ['sugestie', 'optymalizator'] },
    { label: 'Twój firmware', tabs: ['projekt', 'elf'] },
    { label: 'Wiedza', tabs: ['cmsis', 'instrukcje', 'nauka'] },
    { label: '', tabs: ['ustawienia'] },
  ];
  /** Krótki opis zakładki (podpowiedź w panelu i w palecie poleceń). */
  const HINT = {
    kod: 'edytor, warianty kodu, co mierzymy',
    przeglad: 'najważniejsze wyniki i wnioski w jednym miejscu',
    porownanie: 'czas, rozmiar i przestoje wszystkich buildów',
    analiza: 'wąskie gardła, mieszanka instrukcji, zegar i pamięć, wyrównanie, zmienność czasu',
    wyjscia: 'wyniki funkcji porównane między buildami',
    dokladnosc: 'rozrzut błędów względem wzorca w binary128',
    potok: 'diagram potoku instrukcja po instrukcji',
    przerwania: 'źródła IRQ, opóźnienia, obciążenie CPU',
    testy: 'testy jednostkowe TEST/EXPECT',
    sugestie: 'przepisania kodu z oceną zysku',
    optymalizator: 'automatyczne szukanie najszybszej wersji',
    projekt: 'import CMake, CubeIDE, Makefile',
    elf: 'analiza gotowego pliku .elf',
    cmsis: 'katalog funkcji CMSIS-DSP',
    instrukcje: 'opis instrukcji Thumb, DSP, FPU, Helium',
    nauka: 'lekcje i jak liczone są cykle',
    ustawienia: 'kompilator, modele rdzeni i pamięci',
  };
  const S = () => CL.App.S;
  const label = (id) => (CL.App.TABS.find((t) => t[0] === id) || [id, id])[1];

  // ------------------------------------------------------------------ panel nawigacji
  function navHtml() {
    const known = new Set(CL.App.TABS.map((t) => t[0]));
    return GROUPS.map((g) => {
      const items = g.tabs
        .filter((id) => known.has(id))
        .map(
          (id) =>
            `<button role="tab" id="tab-${id}" data-tab="${id}" aria-selected="false" aria-controls="view" tabindex="-1" title="${U.esc(label(id) + ' — ' + (HINT[id] || ''))}">${icon(id)}<span class="tl">${U.esc(label(id))}</span>${id === 'przeglad' ? '<i class="nbadge" aria-hidden="true"></i>' : ''}</button>`,
        )
        .join('');
      return `<div class="ngroup" role="presentation">${g.label ? `<div class="nglabel" aria-hidden="true">${U.esc(g.label)}</div>` : '<div class="ngsep" aria-hidden="true"></div>'}${items}</div>`;
    }).join('');
  }
  /** Znaczek przy Przeglądzie: liczba ostrzeżeń z ostatniego przeliczenia (CL.Insights). Tylko tam, bo Analiza
   *  pokazuje jeden wybrany build, a ostrzeżenie może dotyczyć innego. */
  function badges() {
    const n = CL.Insights && S().results ? CL.Insights.warnCount() : 0;
    U.$$('.tabs .nbadge').forEach((b) => {
      b.textContent = n ? String(n) : '';
      b.classList.toggle('on', !!n);
    });
  }
  /** Panel nawigacji zwinięty do ikon. Wybór użytkownika (przycisk, Ctrl+B, paleta) zostaje zapamiętany;
   *  bez wyboru panel zwija się sam, gdy okno ma mniej niż NAV_AUTO_MINI px (więcej miejsca na treść). */
  const NAV_AUTO_MINI = 1280;
  function setMini(on, auto) {
    document.body.classList.toggle('nav-mini', on);
    const b = U.$('#navToggle');
    if (b) {
      b.setAttribute('aria-expanded', on ? 'false' : 'true');
      b.setAttribute('aria-label', on ? 'Rozwiń panel nawigacji' : 'Zwiń panel nawigacji');
    }
    if (!auto) U.store.set('ui.navMini', on);
  }

  // ------------------------------------------------------------------ motyw
  function theme() {
    return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  }
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    U.store.set('ui.theme', t);
    const b = U.$('#themeBtn');
    if (b) {
      b.innerHTML = icon(t === 'light' ? 'moon' : 'sun');
      b.setAttribute('aria-label', t === 'light' ? 'Motyw ciemny' : 'Motyw jasny');
      b.dataset.tip = t === 'light' ? 'Motyw ciemny' : 'Motyw jasny';
    }
  }

  // ------------------------------------------------------------------ paleta poleceń
  /** Wszystkie pozycje palety: zakładki, polecenia, przykłady, buildy z ostatniego przeliczenia, instrukcje
   *  i funkcje CMSIS-DSP. kind: krótka etykieta grupy; run: co zrobić po wybraniu. */
  function items() {
    const A = CL.App,
      out = [];
    for (const g of GROUPS)
      for (const id of g.tabs)
        out.push({ kind: 'zakładka', t: label(id), d: HINT[id] || '', icon: id, run: () => A.setTab(id) });
    out.push(
      { kind: 'polecenie', t: 'Kompiluj i porównaj', d: 'Ctrl+Enter', icon: 'play', run: () => A.runAll() },
      {
        kind: 'polecenie',
        t: theme() === 'light' ? 'Motyw ciemny' : 'Motyw jasny',
        d: 'przełącz kolory',
        icon: 'sun',
        run: () => setTheme(theme() === 'light' ? 'dark' : 'light'),
      },
      { kind: 'polecenie', t: 'Skróty klawiszowe', d: '?', icon: 'keys', run: shortcuts },
      {
        kind: 'polecenie',
        t: document.body.classList.contains('nav-mini') ? 'Rozwiń panel nawigacji' : 'Zwiń panel nawigacji',
        d: 'Ctrl+B',
        icon: 'menu',
        run: () => setMini(!document.body.classList.contains('nav-mini')),
      },
    );
    if (CL.Examples && CL.Examples.list)
      for (const ex of CL.Examples.list)
        out.push({
          kind: 'przykład',
          t: ex.title,
          d: ex.desc
            ? String(ex.desc)
                .replace(/<[^>]+>/g, '')
                .slice(0, 90)
            : '',
          icon: 'kod',
          run: () => {
            const sel = document.querySelector('#exSel');
            A.setTab('kod');
            if (CL.App.openExample) CL.App.openExample(ex.id);
            else if (sel) {
              sel.value = ex.id;
              sel.dispatchEvent(new Event('change', { bubbles: true }));
            }
          },
        });
    const r = S().results;
    if (r && r.order)
      for (const k of r.order) {
        const m = CL.ViewsHelpers && CL.ViewsHelpers.M(k);
        if (!m || !m.ok) continue;
        out.push({
          kind: 'build',
          t: m.label,
          d: `${U.fmt(m.cyc)} cykli · ${U.fmtB(m.flash)}`,
          icon: 'potok',
          run: () => {
            S().sel = k;
            S().pipe.key = k;
            A.setTab('potok');
          },
        });
      }
    if (CL.ISA)
      for (const i of CL.ISA.list)
        out.push({
          kind: 'instrukcja',
          t: i.m,
          d: i.g + ' · ' + String(i.d || '').slice(0, 80),
          icon: 'instrukcje',
          run: () => {
            S().isaQ = i.m.toLowerCase();
            A.setTab('instrukcje');
            // opis wybranej instrukcji na górę ekranu (filtr pokazuje też instrukcje, które o niej wspominają)
            const card = document.getElementById('isa-' + i.m);
            if (card) card.scrollIntoView({ block: 'start' });
          },
        });
    if (CL.CMSIS_CATALOG)
      for (const f of CL.CMSIS_CATALOG.funcs)
        out.push({
          kind: 'CMSIS-DSP',
          t: f.n,
          d: f.b || '',
          icon: 'cmsis',
          run: () => {
            S().cmQ = f.n;
            A.setTab('cmsis');
          },
        });
    return out;
  }
  const norm = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/ł/g, 'l');
  /** Ocena dopasowania: początek tytułu > słowo w tytule > fragment tytułu > fragment opisu; 0 = brak. */
  function score(it, q) {
    if (!q) return it.kind === 'zakładka' || it.kind === 'polecenie' ? 1 : 0;
    const t = norm(it.t),
      d = norm(it.d);
    let s = 0;
    for (const w of q.split(/\s+/).filter(Boolean)) {
      if (t.startsWith(w)) s += 8;
      else if (new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(t)) s += 5;
      else if (t.includes(w)) s += 3;
      else if (d.includes(w) || norm(it.kind).includes(w)) s += 1;
      else return 0;
    }
    if (it.kind === 'zakładka') s += 2;
    else if (it.kind === 'polecenie') s += 1.5;
    return s;
  }
  CL.Shell = CL.Shell || {};
  CL.Shell.search = (list, q, max) =>
    list
      .map((it, i) => ({ it, s: score(it, norm(q).trim()), i }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .slice(0, max || 40)
      .map((x) => x.it);

  let pal = null;
  function palette() {
    const box = U.$('#cmdk');
    if (!box) return;
    const all = items();
    pal = { all, list: [], i: 0, ret: document.activeElement };
    box.hidden = false;
    box.innerHTML = `<div class="cmdk-back" data-cmdk-close></div><div class="cmdk-box"><div class="cmdk-in">${icon('search')}<input id="cmdkQ" type="search" autocomplete="off" spellcheck="false" placeholder="Zakładka, przykład, build, instrukcja (np. smlad), funkcja CMSIS (np. arm_fir_f32), polecenie…" aria-label="Szukaj" aria-controls="cmdkList" aria-activedescendant=""><kbd>Esc</kbd></div><ul id="cmdkList" role="listbox" aria-label="Wyniki" tabindex="-1"></ul><div class="cmdk-foot"><span><kbd>↑</kbd><kbd>↓</kbd> wybór</span><span><kbd>Enter</kbd> otwórz</span><span>${all.length} pozycji: zakładki, polecenia, przykłady, buildy, ${CL.ISA ? CL.ISA.list.length : 0} grup instrukcji, ${CL.CMSIS_CATALOG ? CL.CMSIS_CATALOG.funcs.length : 0} funkcji CMSIS-DSP</span></div></div>`;
    const q = U.$('#cmdkQ');
    const upd = () => {
      pal.list = CL.Shell.search(all, q.value, 40);
      pal.i = 0;
      drawList();
    };
    q.addEventListener('input', upd);
    q.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!pal.list.length) return;
        pal.i = (pal.i + (e.key === 'ArrowDown' ? 1 : pal.list.length - 1)) % pal.list.length;
        drawList();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        pick(pal.i);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        // tylko paleta: Esc nie idzie dalej do obsługi okien w main.js
        e.stopPropagation();
        closePalette();
      }
    });
    // paleta jest oknem modalnym: Tab i Shift+Tab zostają w polu wyszukiwania (wyniki wybiera się strzałkami)
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      e.preventDefault();
      q.focus();
    });
    box.addEventListener('click', (e) => {
      if (e.target.closest('[data-cmdk-close]')) closePalette();
      const li = e.target.closest('[data-i]');
      if (li) pick(+li.dataset.i);
    });
    upd();
    q.focus();
  }
  function drawList() {
    const ul = U.$('#cmdkList');
    if (!ul) return;
    ul.innerHTML = pal.list.length
      ? pal.list
          .map(
            (it, i) =>
              `<li role="option" id="cmdk-${i}" data-i="${i}" aria-selected="${i === pal.i}">${icon(it.icon)}<span class="ct">${U.esc(it.t)}</span><span class="cd">${U.esc(it.d)}</span><span class="ck">${U.esc(it.kind)}</span></li>`,
          )
          .join('')
      : '<li class="empty">Nic nie pasuje. Spróbuj krótszego słowa.</li>';
    const q = U.$('#cmdkQ');
    if (q) q.setAttribute('aria-activedescendant', pal.list.length ? 'cmdk-' + pal.i : '');
    const cur = ul.querySelector('[aria-selected="true"]');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
  }
  function pick(i) {
    const it = pal && pal.list[i];
    closePalette(true);
    if (it) it.run();
  }
  function closePalette(noFocus) {
    const box = U.$('#cmdk');
    if (!box || box.hidden) return;
    box.hidden = true;
    box.innerHTML = '';
    if (!noFocus && pal && pal.ret && pal.ret.focus) pal.ret.focus();
    pal = null;
  }

  // ------------------------------------------------------------------ skróty
  const KEYS = [
    ['Ctrl+K', 'paleta poleceń: zakładki, przykłady, buildy, instrukcje, funkcje CMSIS-DSP'],
    ['Ctrl+Enter', 'kompiluj i porównaj'],
    ['Alt+1 … Alt+9', 'pierwsze dziewięć zakładek panelu'],
    ['Ctrl+B', 'zwiń albo rozwiń panel nawigacji'],
    ['↑ ↓ / ← →', 'następna zakładka, gdy fokus jest w panelu'],
    [
      'Enter / Spacja',
      'wybierz wiersz rankingu, tabeli albo punkt wykresu z fokusem; strzałki przechodzą do następnego',
    ],
    [
      'Tab / Shift+Tab',
      'edytor kodu: wcięcie i cofnięcie wcięcia, także całego zaznaczonego bloku; Enter zachowuje wcięcie',
    ],
    ['Esc potem Tab', 'edytor kodu: wyjście z edytora do następnego elementu strony'],
    ['?', 'ta lista'],
    ['Esc', 'zamknij okno albo paletę'],
  ];
  function shortcuts() {
    const m = U.$('#modal');
    m.innerHTML = `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="keysT"><div class="row between"><h2 id="keysT">Skróty klawiszowe</h2><button class="btn" data-close>Zamknij</button></div><table class="tbl keys"><tbody>${KEYS.map(
      ([k, d]) =>
        `<tr><td>${k
          .split(' ')
          // klawisz zaczyna się wielką literą, cyfrą albo symbolem; słowa („potem”) i „…”, „/” zostają tekstem
          .map((x) => (/^[A-Z↑↓←→?+0-9]/.test(x) ? `<kbd>${U.esc(x)}</kbd>` : U.esc(x)))
          .join(' ')}</td><td>${U.esc(d)}</td></tr>`,
    ).join('')}</tbody></table></div>`;
    m.classList.add('show');
  }

  // ------------------------------------------------------------------ start
  function init() {
    const A = CL.App;
    const nav = U.$('.tabs');
    nav.innerHTML = navHtml();
    // ustawienia zapamiętane w przeglądarce
    setTheme(U.store.get('ui.theme', 'dark') === 'light' ? 'light' : 'dark');
    const navPref = U.store.get('ui.navMini', null);
    if (navPref === null && window.matchMedia) {
      const mq = window.matchMedia(`(max-width: ${NAV_AUTO_MINI - 1}px)`);
      setMini(mq.matches, true);
      mq.addEventListener('change', (e) => {
        if (U.store.get('ui.navMini', null) === null) setMini(e.matches, true);
      });
    } else setMini(!!navPref, true);
    U.$$('.ver-txt').forEach((e) => (e.textContent = CL.VERSION));
    const tb = U.$('#themeBtn');
    if (tb) tb.addEventListener('click', () => setTheme(theme() === 'light' ? 'dark' : 'light'));
    const nt = U.$('#navToggle');
    if (nt) {
      nt.innerHTML = icon('menu');
      nt.addEventListener('click', () => setMini(!document.body.classList.contains('nav-mini')));
    }
    const hb = U.$('#helpBtn');
    if (hb) {
      hb.innerHTML = icon('keys');
      hb.addEventListener('click', shortcuts);
    }
    const cb = U.$('#cmdkBtn');
    if (cb) {
      cb.innerHTML = `${icon('search')}<span class="lbl">Szukaj i polecenia</span><kbd>Ctrl K</kbd>`;
      cb.addEventListener('click', palette);
    }
    const hr = U.$('#hdrRun');
    if (hr) hr.addEventListener('click', () => A.runAll());
    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      const typing = /INPUT|TEXTAREA|SELECT/.test(tag) || (e.target && e.target.isContentEditable);
      // otwarte okno czeka na odpowiedź: skróty nie podmieniają go innym oknem ani nie zmieniają zakładki pod nim
      const md = U.$('#modal');
      const dlg = !!(md && md.classList.contains('show'));
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        if (pal) closePalette();
        else if (!dlg) palette();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B') && !typing) {
        e.preventDefault();
        setMini(!document.body.classList.contains('nav-mini'));
      } else if (e.altKey && !e.ctrlKey && /^[1-9]$/.test(e.key) && !dlg && !pal) {
        const bs = U.$$('.tabs button[data-tab]');
        const b = bs[+e.key - 1];
        if (b) {
          e.preventDefault();
          A.setTab(b.dataset.tab);
        }
      } else if (e.key === '?' && !typing && !e.ctrlKey && !e.metaKey && !dlg && !pal) {
        e.preventDefault();
        shortcuts();
      }
    });
  }
  Object.assign(CL.Shell, { init, icon, badges, palette, closePalette, setTheme, setMini, GROUPS, HINT, items });
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
