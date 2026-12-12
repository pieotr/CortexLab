/* CortexLab — edytor kodu C: textarea + podświetlanie składni + numery linii + adnotacje (cykle na linię) */
(function (CL) {
  'use strict';
  const U = CL.U;
  const KW =
    /\b(auto|break|case|const|continue|default|do|else|enum|extern|for|goto|if|inline|register|restrict|return|sizeof|static|struct|switch|typedef|union|volatile|while)\b/;
  const TY =
    /\b(void|char|short|int|long|float|double|signed|unsigned|_Bool|bool|u?int(8|16|32|64)_t|size_t|q7_t|q15_t|q31_t|float32_t|float64_t)\b/;

  function highlight(src) {
    const out = [];
    let i = 0;
    const n = src.length;
    const push = (cls, s) => out.push(cls ? `<span class="${cls}">${U.esc(s)}</span>` : U.esc(s));
    while (i < n) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') {
        let e = src.indexOf('\n', i);
        if (e < 0) e = n;
        push('c-com', src.slice(i, e));
        i = e;
        continue;
      }
      if (c === '/' && src[i + 1] === '*') {
        let e = src.indexOf('*/', i + 2);
        e = e < 0 ? n : e + 2;
        push('c-com', src.slice(i, e));
        i = e;
        continue;
      }
      if (c === '#' && (i === 0 || /\n\s*$/.test(src.slice(Math.max(0, i - 40), i)))) {
        let e = src.indexOf('\n', i);
        // makro w kilku liniach: linia zakończona „\” ciągnie się dalej
        while (e > 0 && e < n && /\\\s*$/.test(src.slice(Math.max(i, e - 4), e))) {
          const nx = src.indexOf('\n', e + 1);
          e = nx < 0 ? n : nx;
        }
        if (e < 0) e = n;
        push('c-pp', src.slice(i, e));
        i = e;
        continue;
      }
      if (c === '"' || c === "'") {
        let e = i + 1;
        while (e < n && src[e] !== c && src[e] !== '\n') {
          if (src[e] === '\\') e++;
          e++;
        }
        e++;
        push('c-str', src.slice(i, e));
        i = e;
        continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        let e = i;
        while (e < n && /\w/.test(src[e])) e++;
        const w = src.slice(i, e);
        push(
          KW.test(w) && w.match(KW)[0] === w
            ? 'c-kw'
            : TY.test(w) && w.match(TY)[0] === w
              ? 'c-ty'
              : /^(TEST|EXPECT_\w+|SIM_\w+|CL_\w+|__[A-Z]\w+)$/.test(w)
                ? 'c-mac'
                : src[e] === '('
                  ? 'c-fn'
                  : null,
          w,
        );
        i = e;
        continue;
      }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1]))) {
        let e = i;
        while (e < n && /[0-9a-fA-FxX.uUlLfFeE]/.test(src[e])) {
          if (/[eE]/.test(src[e]) && /[+-]/.test(src[e + 1])) e++;
          e++;
        }
        push('c-num', src.slice(i, e));
        i = e;
        continue;
      }
      let e = i;
      while (e < n && !/[A-Za-z_0-9"'/#.]/.test(src[e])) e++;
      if (e === i) e = i + 1;
      push(null, src.slice(i, e));
      i = e;
    }
    return out.join('');
  }

  class Editor {
    constructor(host, opts) {
      this.host = host;
      this.opts = opts || {};
      host.classList.add('ed');
      host.innerHTML =
        '<div class="ed-gut" aria-hidden="true"></div><div class="ed-main"><pre class="ed-hl" aria-hidden="true"></pre><textarea spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off"></textarea></div>';
      this.gut = host.querySelector('.ed-gut');
      this.hl = host.querySelector('.ed-hl');
      this.ta = host.querySelector('textarea');
      if (this.opts.id) this.ta.id = this.opts.id;
      if (this.opts.label) this.ta.setAttribute('aria-label', this.opts.label);
      this.notes = {};
      this.marks = {};
      this.ta.setAttribute(
        'aria-description',
        'Tab wstawia wcięcie, Shift+Tab je zmniejsza. Żeby wyjść z edytora klawiszem Tab, najpierw naciśnij Esc.',
      );
      this.leave = false; // po Esc następny Tab przenosi fokus dalej, zamiast wstawiać wcięcie
      this.raf = 0;
      this.ta.addEventListener('input', () => {
        // podświetlanie i numery linii raz na klatkę (duży plik, szybkie pisanie), zmiana w stanie od razu
        if (!this.raf && typeof requestAnimationFrame === 'function')
          this.raf = requestAnimationFrame(() => {
            this.raf = 0;
            this.render();
          });
        else if (typeof requestAnimationFrame !== 'function') this.render();
        if (this.opts.onChange) this.opts.onChange(this.ta.value);
      });
      this.ta.addEventListener('scroll', () => this.sync());
      this.ta.addEventListener('blur', () => (this.leave = false));
      this.ta.addEventListener('keydown', (e) => this.key(e));
    }
    /** Wstawienie tekstu w miejsce zaznaczenia z zachowaniem historii Ctrl+Z (execCommand), inaczej setRangeText. */
    insert(text, s, en) {
      const ta = this.ta;
      ta.setSelectionRange(s, en);
      let done = false;
      try {
        done =
          typeof document !== 'undefined' && document.execCommand && document.execCommand('insertText', false, text);
      } catch (err) {
        done = false;
      }
      if (!done) {
        ta.setRangeText(text, s, en, 'end');
        ta.dispatchEvent(new Event('input'));
      }
    }
    key(e) {
      const ta = this.ta;
      if (e.isComposing || e.keyCode === 229) return; // IME: Enter i Tab należą do okna kompozycji
      if (e.key === 'Escape') {
        this.leave = true;
        return;
      }
      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (this.leave) {
          this.leave = false;
          return; // zwykłe przejście do następnego (Shift: poprzedniego) elementu
        }
        e.preventDefault();
        const v = ta.value,
          s = ta.selectionStart,
          en = ta.selectionEnd;
        const ls = v.lastIndexOf('\n', s - 1) + 1;
        const multi = v.slice(s, en).includes('\n');
        if (!e.shiftKey && !multi) {
          this.insert('    ', s, en);
          return;
        }
        // kilka linii albo Shift+Tab: wcięcie całych linii zaznaczenia
        let le = en > s && v[en - 1] === '\n' ? en - 1 : en;
        le = v.indexOf('\n', le);
        if (le < 0) le = v.length;
        const lines = v.slice(ls, le).split('\n');
        const out = lines.map((l) => (e.shiftKey ? l.replace(/^( {1,4}|\t)/, '') : l.length ? '    ' + l : l));
        const first = out[0].length - lines[0].length;
        const text = out.join('\n');
        if (text === v.slice(ls, le)) return;
        this.insert(text, ls, le);
        // zaznaczenie obejmuje te same linie co przed zmianą
        const ns = Math.max(ls, s + first);
        ta.setSelectionRange(multi ? ls : ns, multi ? ls + text.length : Math.max(ns, en + first));
        return;
      }
      this.leave = false;
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        const s = ta.selectionStart;
        const ls = ta.value.lastIndexOf('\n', s - 1) + 1;
        const before = ta.value.slice(ls, s);
        const ind = (before.match(/^[ \t]*/) || [''])[0] + (/\{\s*$/.test(before) ? '    ' : '');
        e.preventDefault();
        this.insert('\n' + ind, s, ta.selectionEnd);
      }
    }
    get value() {
      return this.ta.value;
    }
    set value(v) {
      this.ta.value = v;
      this.render();
    }
    setNotes(notes, marks) {
      this.notes = notes || {};
      this.marks = marks || {};
      this.render();
    }
    render() {
      if (this.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.raf);
      this.raf = 0;
      const v = this.ta.value;
      this.hl.innerHTML = highlight(v) + '\n';
      const lines = v.split('\n').length;
      let g = '';
      for (let i = 1; i <= lines; i++) {
        const note = this.notes[i],
          mk = this.marks[i];
        g += `<div class="ln${mk && mk.cls ? ' ' + mk.cls : ''}"${mk && mk.tip ? ` data-tip="${U.esc(mk.tip)}"` : ''}>${note ? `<span class="nt" style="--w:${note.w || 0}">${U.esc(note.t)}</span>` : ''}<span class="no">${i}</span></div>`;
      }
      this.gut.innerHTML = g;
      this.host.classList.toggle('has-notes', Object.keys(this.notes).length > 0);
      this.sync();
    }
    sync() {
      this.hl.scrollTop = this.ta.scrollTop;
      this.hl.scrollLeft = this.ta.scrollLeft;
      this.gut.scrollTop = this.ta.scrollTop;
    }
    goto(line) {
      const lines = this.ta.value.split('\n');
      let off = 0;
      for (let i = 0; i < line - 1 && i < lines.length; i++) off += lines[i].length + 1;
      this.ta.focus();
      this.ta.setSelectionRange(off, off + (lines[line - 1] || '').length);
      const lh = parseFloat(getComputedStyle(this.ta).lineHeight) || 20;
      this.ta.scrollTop = Math.max(0, (line - 5) * lh);
      this.sync();
    }
  }
  CL.Editor = Editor;
  CL.highlightC = highlight;
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
