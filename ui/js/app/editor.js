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
      this.ta.addEventListener('input', () => {
        this.render();
        if (this.opts.onChange) this.opts.onChange(this.ta.value);
      });
      this.ta.addEventListener('scroll', () => this.sync());
      this.ta.addEventListener('keydown', (e) => {
        if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          const s = this.ta.selectionStart,
            en = this.ta.selectionEnd;
          this.ta.setRangeText('    ', s, en, 'end');
          this.ta.dispatchEvent(new Event('input'));
        }
        if (e.key === 'Enter') {
          const s = this.ta.selectionStart;
          const ls = this.ta.value.lastIndexOf('\n', s - 1) + 1;
          const ind =
            (this.ta.value.slice(ls, s).match(/^\s*/) || [''])[0] +
            (/\{\s*$/.test(this.ta.value.slice(ls, s)) ? '    ' : '');
          e.preventDefault();
          this.ta.setRangeText('\n' + ind, s, this.ta.selectionEnd, 'end');
          this.ta.dispatchEvent(new Event('input'));
        }
      });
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
