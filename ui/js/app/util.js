/* CortexLab — narzędzia UI */
(function (CL) {
  'use strict';
  const U = {};
  U.$ = (s, r) => (r || document).querySelector(s);
  U.$$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  U.esc = (s) =>
    String(s == null ? '' : s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  U.h = (tag, attrs, html) => {
    const e = document.createElement(tag);
    if (attrs)
      for (const k in attrs) {
        if (k === 'class') e.className = attrs[k];
        else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
        else e.setAttribute(k, attrs[k]);
      }
    if (html != null) e.innerHTML = html;
    return e;
  };
  U.fmt = (n, d) => {
    if (n == null || Number.isNaN(n)) return '–';
    d = d == null ? 0 : d;
    return Number(n).toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  U.fmtB = (n) => (n == null ? '–' : n >= 10240 ? U.fmt(n / 1024, 1) + ' KiB' : U.fmt(n) + ' B');
  // Jednostkę wybiera liczba po zaokrągleniu do pokazanych miejsc: 9,996 µs to „10,0 µs”, a 999,96 µs to „1,00 ms”
  // (nie „10,00 µs” ani „1000,0 µs”). toFixed zaokrągla tak samo jak U.fmt (połówki w górę).
  const atLeast = (x, d, lim) => +x.toFixed(d) >= lim;
  U.fmtCyc = (n) => {
    if (n == null) return '–';
    if (atLeast(n / 1e3, 1, 1000)) return U.fmt(n / 1e6, 2) + ' M';
    return atLeast(n, 0, 1e4) ? U.fmt(n / 1e3, 1) + ' k' : U.fmt(n);
  };
  U.fmtUs = (cyc, mhz) => {
    if (cyc == null) return '–';
    const us = cyc / mhz;
    if (atLeast(us, 1, 1000)) return U.fmt(us / 1000, 2) + ' ms';
    return U.fmt(us, atLeast(us, 2, 10) ? 1 : 2) + ' µs';
  };
  /** Częstotliwość: Hz, kHz albo MHz (13,7 MHz zamiast 13 714,3 kHz). */
  U.fmtHz = (hz) => {
    if (atLeast(hz / 1e3, 1, 1000)) return U.fmt(hz / 1e6, 1) + ' MHz';
    return atLeast(hz, 0, 1e3) ? U.fmt(hz / 1e3, 1) + ' kHz' : U.fmt(hz, 0) + ' Hz';
  };
  U.pct = (a, b) => (b ? U.fmt((100 * a) / b, 1) + '%' : '–');
  /** Odmiana po liczebniku: 1 → one, 2–4 (bez 12–14, 112–114…) → few, reszta → many. Samo słowo, bez liczby.
   *  Liczba niecałkowita jak w U.fmt(n) bez miejsc po przecinku: słowo pasuje do pokazanej, zaokrąglonej (2,5 → „3 cykle”). */
  U.plw = (n, one, few, many) => {
    const a = Math.round(Math.abs(n));
    if (a === 1) return one;
    return a % 10 >= 2 && a % 10 <= 4 && (a % 100 < 12 || a % 100 > 14) ? few : many;
  };
  /** Liczba z odmienionym słowem: U.pl(1, 'build', 'buildy', 'buildów') → „1 build”, 5 → „5 buildów”, 22 → „22 buildy”. */
  U.pl = (n, one, few, many) => U.fmt(n) + ' ' + U.plw(n, one, few, many);
  /** „2 z 5 buildów”; po „z 1” dopełniacz liczby pojedynczej: „1 z 1 buildu”. */
  U.ofBuilds = (k, n) => `${U.fmt(k)} z ${U.fmt(n)} ${n === 1 ? 'buildu' : 'buildów'}`;
  /** „we wszystkich 5 buildach”; przy jednym buildzie „w jedynym buildzie”. */
  U.inAllBuilds = (n) => (n === 1 ? 'w jedynym buildzie' : `we wszystkich ${U.fmt(n)} buildach`);
  U.hash = (s) => {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h.toString(16);
  };
  U.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  U.store = {
    get(k, d) {
      try {
        const v = localStorage.getItem('cortexlab:' + k);
        return v ? JSON.parse(v) : d;
      } catch (e) {
        return d;
      }
    },
    /** false, gdy zapis się nie udał (brak miejsca albo zablokowany localStorage). */
    set(k, v) {
      try {
        localStorage.setItem('cortexlab:' + k, JSON.stringify(v));
        return true;
      } catch (e) {
        return false;
      }
    },
    remove(k) {
      try {
        localStorage.removeItem('cortexlab:' + k);
      } catch (e) {
        /* storage unavailable */
      }
    },
  };
  /** Pamięć jednej karty przeglądarki (sessionStorage): każda karta może mieć otwarty inny projekt. */
  U.tabStore = {
    get(k) {
      try {
        return sessionStorage.getItem('cortexlab:' + k);
      } catch (e) {
        return null;
      }
    },
    set(k, v) {
      try {
        sessionStorage.setItem('cortexlab:' + k, v);
      } catch (e) {
        /* storage unavailable */
      }
    },
  };
  U.b64ToBytes = (b64) => {
    const bin = atob(b64);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  };
  // Powiadomienia: stos w prawym dolnym rogu (nie zasłania środka tabel ani nagłówka strony); na zakładce Kod stos
  // stoi nad przyklejonym paskiem „Kompiluj i porównaj”. Błędy i ostrzeżenia zostają dłużej, każde powiadomienie ma
  // przycisk zamknięcia, najechanie myszą wstrzymuje znikanie, ten sam komunikat nie dubluje się, najwyżej 4 naraz.
  const TOAST_MS = { err: 12000, warn: 10000 };
  const toastClose = (t) => {
    clearTimeout(t._tm);
    t._closing = true;
    t.classList.remove('show');
    setTimeout(() => t.remove(), 250);
  };
  const toastArm = (t) => {
    clearTimeout(t._tm);
    t._tm = setTimeout(() => toastClose(t), t._ms);
  };
  /** Stos powiadomień nad widocznym paskiem uruchomienia (zakładka Kod), gdy najszersze powiadomienie zasłoniłoby
   *  pasek. Liczone przy każdym powiadomieniu, rysowaniu zakładki, przewijaniu i zmianie rozmiaru okna. */
  U.toastPos = () => {
    const box = U.$('#toasts');
    if (!box || !box.children.length) return;
    const rb = document.querySelector('.side .runbar');
    const r = rb && rb.getBoundingClientRect();
    const left = Math.min(...[...box.children].map((t) => t.getBoundingClientRect().left));
    const H = window.innerHeight,
      h = box.offsetHeight;
    // pasek tam, gdzie stoi stos (prawy dół, 16 px od brzegu), i nad paskiem jest miejsce pod nagłówkiem strony
    const under = r && r.height && r.right > left - 12 && r.top < H - 16 && r.bottom > H - 16 - h;
    box.style.bottom = under && r.top - 10 - h > 64 ? Math.round(H - r.top + 10) + 'px' : '';
  };
  let toastRaf = 0;
  const toastPosSoon = () => {
    if (!toastRaf)
      toastRaf = requestAnimationFrame(() => {
        toastRaf = 0;
        U.toastPos();
      });
  };
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('scroll', toastPosSoon, { passive: true });
    window.addEventListener('resize', toastPosSoon);
  }
  /** Zamyka powiadomienia o błędach i ostrzeżenia: nieaktualne po nowym uruchomieniu albo zmianie projektu.
   *  all: także zwykłe (np. „Gotowe…” poprzedniego przebiegu przed nowym). */
  U.toastClear = (all) => {
    const box = typeof document !== 'undefined' && U.$('#toasts');
    if (!box) return;
    for (const t of [...box.children]) if (!t._closing && (all || /\b(err|warn)\b/.test(t.className))) toastClose(t);
  };
  /** Zamyka powiadomienia, których tekst zaczyna się od prefix (np. nieaktualna prośba o poprawienie pola). */
  U.toastDrop = (prefix) => {
    const box = typeof document !== 'undefined' && U.$('#toasts');
    if (!box) return;
    for (const t of [...box.children]) if (!t._closing && String(t._msg).startsWith(prefix)) toastClose(t);
  };
  /** Powiadomienie; act: {label, run} dodaje przycisk akcji (np. przejście do zakładki), który też je zamyka. */
  U.toast = (msg, kind, act) => {
    const box = U.$('#toasts');
    if (!box) return;
    let t = [...box.children].find((x) => x._msg === msg && !x._closing);
    if (!t) {
      t = document.createElement('div');
      t._msg = msg;
      t.className = 'toast ' + (kind || '');
      const txt = document.createElement('span');
      txt.textContent = msg;
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'tx';
      x.setAttribute('aria-label', 'Zamknij powiadomienie');
      x.textContent = '×';
      x.onclick = () => toastClose(t);
      t.append(txt);
      if (act) {
        const a = document.createElement('button');
        a.type = 'button';
        a.className = 'lnk tact';
        a.textContent = act.label;
        a.onclick = () => {
          toastClose(t);
          act.run();
        };
        t.append(a);
      }
      t.append(x);
      t.onmouseenter = () => clearTimeout(t._tm);
      t.onmouseleave = () => toastArm(t);
      box.append(t);
      while (box.children.length > 4) box.firstElementChild.remove();
      requestAnimationFrame(() => t.classList.add('show'));
    }
    t._ms = TOAST_MS[kind] || 4000;
    toastArm(t);
    U.toastPos();
  };
  // Podpowiedzi [data-tip] to HTML z formatowaniem (<b>, <br>, <code>…). Nazwy z kodu, flagi i nazwy wariantów
  // trafiają do nich z kodu użytkownika albo z importowanego projektu, więc treść przechodzi przez listę dozwolonych
  // znaczników: bez atrybutów innych niż class, bez skryptów, obrazków i odnośników (nic się nie wykona ani nie wczyta).
  const TIP_TAGS = new Set(
    'B,BR,I,EM,STRONG,CODE,SMALL,SPAN,SUB,SUP,KBD,HR,DIV,P,UL,OL,LI,TABLE,THEAD,TBODY,TR,TD,TH,U,S,MARK'.split(','),
  );
  const TIP_VOID = new Set(['BR', 'HR']);
  const TIP_STYLE =
    /^\s*(background|color|--[\w-]+)\s*:\s*(var\(--[\w-]+\)|#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\)|hsla?\([\d.,\s%deg]+\)|[a-z]+)\s*;?\s*$/i;
  U.safeTip = (html) => {
    if (typeof document === 'undefined') return U.esc(html);
    const t = document.createElement('template'); // zawartość szablonu jest bezczynna: nie ładuje i nie uruchamia
    t.innerHTML = String(html == null ? '' : html);
    const walk = (n) => {
      let out = '';
      for (const c of n.childNodes) {
        if (c.nodeType === 3) out += U.esc(c.nodeValue);
        else if (c.nodeType === 1) {
          const tag = c.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE') continue;
          if (!TIP_TAGS.has(tag)) {
            out += walk(c); // nieznany znacznik: sam tekst
            continue;
          }
          const cls = c.getAttribute('class');
          // kolor próbki serii (style="background:var(--s1)") tak, inne style nie
          const st = c.getAttribute('style');
          const okSt = st && TIP_STYLE.test(st) ? st : '';
          const open =
            '<' +
            tag.toLowerCase() +
            (cls ? ' class="' + U.esc(cls) + '"' : '') +
            (okSt ? ' style="' + U.esc(okSt) + '"' : '') +
            '>';
          out += TIP_VOID.has(tag) ? open : open + walk(c) + '</' + tag.toLowerCase() + '>';
        }
      }
      return out;
    };
    return walk(t.content);
  };
  let tipSrc = null,
    tipVal = null;
  const showTip = (tip, el) => {
    const v = el.getAttribute('data-tip');
    if (el !== tipSrc || v !== tipVal) {
      tipSrc = el;
      tipVal = v;
      tip.innerHTML = U.safeTip(v);
    }
    tip.style.display = 'block';
  };
  // shared tooltip for [data-tip] elements
  U.initTips = () => {
    const tip = U.$('#tip');
    document.addEventListener('mousemove', (e) => {
      const el = e.target.closest && e.target.closest('[data-tip]');
      if (!el) {
        tip.style.display = 'none';
        return;
      }
      showTip(tip, el);
      const w = tip.offsetWidth,
        h = tip.offsetHeight;
      let x = e.clientX + 14,
        y = e.clientY + 14;
      if (x + w > window.innerWidth - 8) x = e.clientX - w - 14;
      if (y + h > window.innerHeight - 8) y = e.clientY - h - 14;
      tip.style.left = Math.max(4, x) + 'px';
      tip.style.top = Math.max(4, y) + 'px';
    });
    document.addEventListener('mouseleave', () => {
      tip.style.display = 'none';
    });
    // klawiatura: podpowiedź elementu z fokusem (Tab), pod nim albo nad nim; znika po opuszczeniu albo Esc
    document.addEventListener('focusin', (e) => {
      const el = e.target.closest && e.target.closest('[data-tip]');
      if (!el || !el.matches(':focus-visible')) return;
      showTip(tip, el);
      const r = el.getBoundingClientRect(),
        w = tip.offsetWidth,
        h = tip.offsetHeight;
      let y = r.bottom + 8;
      if (y + h > window.innerHeight - 8) y = r.top - h - 8;
      tip.style.left = Math.max(4, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
      tip.style.top = Math.max(4, y) + 'px';
    });
    document.addEventListener('focusout', () => {
      tip.style.display = 'none';
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') tip.style.display = 'none';
    });
  };
  // observe size and redraw (charts drawn at real pixel size)
  U.mount = (el, draw) => {
    if (!el) return;
    if (el._ro) el._ro.disconnect();
    let last = '';
    const run = () => {
      const W = el.clientWidth,
        H = el.clientHeight;
      const k = W + 'x' + H;
      if (k === last || W === 0) return;
      last = k;
      try {
        draw(W, H);
      } catch (e) {
        console.error(e);
        el.textContent = 'Błąd wykresu: ' + e.message;
      }
    };
    const ro = new ResizeObserver(run);
    ro.observe(el);
    el._ro = ro;
    run();
  };
  // simple line diff (LCS) -> [{t:'=',a},{t:'-',a},{t:'+',b}]
  U.diffLines = (a, b) => {
    const A = a.split('\n'),
      B = b.split('\n'),
      n = A.length,
      m = B.length;
    if (n * m > 4e6)
      return [
        { t: '-', s: a },
        { t: '+', s: b },
      ];
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = [];
    let i = 0,
      j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j]) {
        out.push({ t: '=', s: A[i], ln: i + 1 });
        i++;
        j++;
      } else if (L[i + 1][j] >= L[i][j + 1]) {
        out.push({ t: '-', s: A[i], ln: i + 1 });
        i++;
      } else {
        out.push({ t: '+', s: B[j] });
        j++;
      }
    }
    while (i < n) out.push({ t: '-', s: A[i], ln: ++i });
    while (j < m) out.push({ t: '+', s: B[j++] });
    return out;
  };
  U.diffHtml = (a, b, ctx) => {
    ctx = ctx == null ? 3 : ctx;
    const d = U.diffLines(a, b);
    const keep = new Array(d.length).fill(false);
    d.forEach((x, i) => {
      if (x.t !== '=') for (let k = Math.max(0, i - ctx); k <= Math.min(d.length - 1, i + ctx); k++) keep[k] = true;
    });
    let html = '',
      skipped = false;
    d.forEach((x, i) => {
      if (!keep[i]) {
        if (!skipped) {
          html += '<div class="dl skip">⋯</div>';
          skipped = true;
        }
        return;
      }
      skipped = false;
      html += `<div class="dl ${x.t === '+' ? 'add' : x.t === '-' ? 'del' : ''}"><span class="dm">${x.t === '=' ? ' ' : x.t}</span>${U.esc(x.s) || ' '}</div>`;
    });
    return html;
  };
  /** Pobranie pliku wygenerowanego w przeglądarce. */
  U.download = (name, data, mime) => {
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: mime || 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  /** Dialog w stronie (prompt/confirm są blokowane w ramkach sandbox). opts: text, ok (napis przycisku), input
   *  (pole z tą wartością; wynik: tekst albo null), danger (nieodwracalne „Usuń”: fokus na „Anuluj”, więc Enter
   *  od razu nic nie usuwa). Bez pola wynik to true/false. */
  U.dialog = (title, opts) =>
    new Promise((res) => {
      opts = opts || {};
      const m = document.getElementById('modal');
      m.innerHTML = `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgT"><h2 id="dlgT">${U.esc(title)}</h2>${opts.text ? `<p class="muted">${U.esc(opts.text)}</p>` : ''}${opts.input != null ? `<input id="dlgIn" value="${U.esc(opts.input)}" style="width:100%" aria-label="${U.esc(title)}">` : ''}<div class="row end"><button class="btn" id="dlgNo">Anuluj</button><button class="btn pri" id="dlgOk">${U.esc(opts.ok || 'OK')}</button></div></div>`;
      m.classList.add('show');
      const inp = document.getElementById('dlgIn');
      const done = (v) => {
        obs.disconnect();
        m.classList.remove('show');
        res(v);
      };
      // zamknięcie modala z zewnątrz (Esc) = Anuluj
      const obs = new MutationObserver(() => {
        if (!m.classList.contains('show')) done(inp ? null : false);
      });
      obs.observe(m, { attributes: true, attributeFilter: ['class'] });
      document.getElementById('dlgOk').onclick = () => done(inp ? inp.value.trim() : true);
      document.getElementById('dlgNo').onclick = () => done(inp ? null : false);
      if (inp) {
        inp.focus();
        inp.select();
        inp.onkeydown = (e) => {
          if (e.key !== 'Enter') return;
          // bez preventDefault fokus wraca na przycisk, który otworzył okno, a Enter klika go od nowa (okno otwiera
          // się drugi raz); bez stopPropagation Ctrl+Enter po zamknięciu okna uruchamia jeszcze kompilację
          e.preventDefault();
          e.stopPropagation();
          done(inp.value.trim());
        };
      } else document.getElementById(opts.danger ? 'dlgNo' : 'dlgOk').focus();
    });
  /** Wybór jednej z kilku opcji. choices: [{id, label, pri}]; zwraca id albo null (Anuluj / Esc). */
  U.choose = (title, text, choices) =>
    new Promise((res) => {
      const m = document.getElementById('modal');
      m.innerHTML = `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgT"><h2 id="dlgT">${U.esc(title)}</h2>${text ? `<p class="muted">${U.esc(text)}</p>` : ''}<div class="row end"><button class="btn" data-ch="">Anuluj</button>${choices.map((c, i) => `<button class="btn${c.pri ? ' pri' : ''}" data-ch="${i + 1}">${U.esc(c.label)}</button>`).join('')}</div></div>`;
      m.classList.add('show');
      const done = (v) => {
        m.classList.remove('show');
        obs.disconnect();
        res(v);
      };
      // zamknięcie modala z zewnątrz (Esc) = Anuluj
      const obs = new MutationObserver(() => {
        if (!m.classList.contains('show')) done(null);
      });
      obs.observe(m, { attributes: true, attributeFilter: ['class'] });
      m.querySelectorAll('[data-ch]').forEach(
        (b) => (b.onclick = () => done(b.dataset.ch ? choices[+b.dataset.ch - 1].id : null)),
      );
      const pri = m.querySelector('.btn.pri');
      if (pri) pri.focus();
    });
  /** Wspólna obsługa fokusu dla #modal (każdy dialog): przy otwarciu fokus do środka, Tab krąży w dialogu,
   *  po zamknięciu fokus wraca tam, skąd dialog otwarto. */
  U.initModalFocus = () => {
    const m = document.getElementById('modal');
    if (!m) return;
    const focusables = () =>
      [...m.querySelectorAll('input, select, textarea, button, [href], [tabindex]:not([tabindex="-1"])')].filter(
        (x) => !x.disabled && x.offsetParent !== null,
      );
    const sameIn = (el) => {
      const css = globalThis.CSS;
      if (!el || !el.tagName || !css) return null;
      if (el.id) return document.getElementById(el.id);
      const data = [...el.attributes].filter((a) => a.name.startsWith('data-'));
      if (!data.length) return null;
      return document.querySelector(
        el.tagName.toLowerCase() + data.map((a) => `[${a.name}="${css.escape(a.value)}"]`).join(''),
      );
    };
    // dialog często sam ustawia fokus zaraz po otwarciu (przed obserwatorem), więc pamiętamy ostatni fokus poza nim
    let outside = null,
      before = null;
    document.addEventListener('focusin', (e) => {
      if (!m.contains(e.target)) outside = e.target;
    });
    new MutationObserver(() => {
      const open = m.classList.contains('show');
      if (open && !before) {
        before = (!m.contains(document.activeElement) && document.activeElement) || outside || document.body;
        requestAnimationFrame(() => {
          if (m.classList.contains('show') && !m.contains(document.activeElement)) {
            const f = focusables()[0];
            if (f) f.focus();
          }
        });
      } else if (!open && before) {
        const b = before;
        before = null;
        // okno, po którym widok się przerysował (np. zmiana nazwy): ten sam przycisk w nowym DOM, po id albo
        // atrybutach data-*; inaczej fokus zostałby na body
        const again = b.isConnected ? b : sameIn(b);
        if (again && !m.contains(again) && again.focus) again.focus();
      }
    }).observe(m, { attributes: true, attributeFilter: ['class'] });
    m.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || !m.classList.contains('show')) return;
      const fs = focusables();
      if (!fs.length) return;
      const first = fs[0],
        last = fs[fs.length - 1];
      if (e.shiftKey && (document.activeElement === first || !m.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
  };
  CL.U = U;
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
