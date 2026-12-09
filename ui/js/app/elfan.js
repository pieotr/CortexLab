/* CortexLab — analiza ELF: kategorie funkcji (Twój kod, HAL, biblioteki), graf przepływu i pętle, szacunek cykli,
   koszt linii C oraz reguły sugestii działające na kodzie maszynowym (bez źródeł). */
(function (CL) {
  'use strict';
  const ELF = CL.ELF,
    T = CL.Thumb,
    TM = CL.Timing;

  // ================================================================ kategorie
  /** Fixed order: colors follow the category, never its rank (palette checked for colour-vision deficiency). */
  const CATS = [
    { id: 'user', label: 'Twój kod', color: 'var(--s5)' },
    { id: 'hal', label: 'HAL, CMSIS i startup', color: 'var(--s1)' },
    { id: 'mw', label: 'RTOS i middleware', color: 'var(--s4)' },
    { id: 'dsp', label: 'CMSIS-DSP', color: 'var(--s3)' },
    { id: 'lib', label: 'Biblioteki C i kompilatora', color: 'var(--s7)' },
    { id: 'harness', label: 'Harness CortexLab', color: 'var(--s2)' },
    { id: 'unk', label: 'Nieznane', color: 'var(--faint)' },
  ];
  const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]));

  // Paths are matched lower-case with forward slashes. Order matters: the first rule that matches wins.
  const PATH_RULES = [
    {
      re: /(^|\/)runtime\/(clang\/)?cl_[^/]*$|(^|\/)cl_(harness|startup|main|libc_min|softfloat_min)\.c$/,
      cat: 'harness',
      why: 'plik harnessu CortexLab',
    },
    {
      re: /(^|\/)testy\.c$/,
      cat: 'harness',
      why: 'testy jednostkowe (uruchamiane przez harness, nie są częścią firmware)',
    },
    {
      // CubeMX generates these into Core/Src for the user to fill in (MSP init, interrupt handlers, syscalls)
      re: /^(?!.*\/drivers\/).*(_hal_msp|_hal_timebase_[a-z_]+|_it)\.c$/,
      cat: 'user',
      why: 'plik wygenerowany przez CubeMX do uzupełnienia (Core/Src)',
    },
    { re: /cmsis[-_]?dsp|cmsis\/dsp\/|cmsis[-_]?nn|cmsis\/nn\//, cat: 'dsp', why: 'źródła CMSIS-DSP' },
    {
      // ST Edge AI NPU runtime (LL_ATON) and the external memory manager, also when only the object name is known
      re: /(^|\/)(ll_aton\w*|ll_sw_\w+|npu_cache|mcu_cache|stm32_(extmem|sfdp|sal)\w*)\.c$/,
      cat: 'mw',
      why: 'middleware ST (runtime NPU LL_ATON albo ExtMem Manager)',
    },
    {
      re: /middlewares?\/|freertos|threadx|azure_rtos|\/lwip|fatfs|usb_device|usb_host|stm32_usb|tinyusb|mbedtls|littlefs|\/rtos\/|cmsis_os|\/zephyr\//,
      cat: 'mw',
      why: 'RTOS albo middleware',
    },
    {
      re: /(^|\/)(syscalls|sysmem)\.c$|\/drivers\/|_hal_driver|stm32\w*_(hal|ll)(_\w+)?\.[ch]$|\/cmsis\/|(^|\/)system_\w+\.c$|(^|\/)startup_[\w.-]+\.[sc]$|(^|\/)(core_cm\w*|cmsis_(gcc|armclang|compiler|version))\.h$|(^|\/)(fsl_|nrfx_|nrf_|em_|sl_)\w*\.c$/,
      cat: 'hal',
      why: 'sterowniki producenta, CMSIS albo pliki startowe',
    },
    {
      re: /libgcc|compiler-rt|\/gcc\/config\/|lib1funcs|ieee754-[sd]f\.s$|bpabi/,
      cat: 'lib',
      sub: 'rt',
      why: 'runtime kompilatora (libgcc)',
    },
    {
      re: /newlib|picolibc|\/libc\/|\/libm\/|\/musl\//,
      cat: 'lib',
      sub: 'libc',
      why: 'biblioteka C (newlib, picolibc)',
    },
    {
      // member names of newlib/libgcc archives as recorded in STT_FILE, e.g. libc_a-findfp.o
      re: /(^|\/)lib(c|m|g|nosys|rdimon|semihost|c_nano|g_nano|gcc|stdc\+\+|supc\+\+)(_nano)?_a-[\w.-]+$/,
      cat: 'lib',
      sub: 'libc',
      why: 'plik z archiwum biblioteki C',
    },
  ];

  const RT_RE =
    /^__(aeabi_\w+|gnu_\w+|sync_\w+|atomic_\w+|[a-z]+[sdt][fi][234]|(fix|fixuns|float|floatun|extend|trunc)\w+|(clz|ctz|popcount|bswap|ffs|parity)\w*|clear_cache)$|^_?_?(u?divsi3|u?modsi3)$/;
  const LIBM =
    'a?(sin|cos|tan)h?|atan2|exp(2|m1)?|log(2|10|1p|b)?|pow|sqrt|cbrt|hypot|fmod|floor|ceil|l?l?round|trunc|fabs|fmin|fmax|fma|remainder|remquo|l?l?rint|nearbyint|erfc?|[lt]gamma|frexp|ldexp|modf|scalbl?n|copysign|nan|nextafter|ilogb';
  const LIBC_RE = new RegExp(
    `^((${LIBM})f?|__ieee754_\\w+|__kernel_\\w+|__math_\\w+|__rem_pio2\\w*|__(sin|cos|tan)f?|__fpclassify\\w*|__signbit\\w*` +
      '|mem(cpy|move|set|cmp|chr)|str(len|n?cpy|n?cmp|r?chr|str|n?cat|tok|to[dfl]|toul|nlen|dup|casecmp|spn|cspn|pbrk|error)' +
      '|ato[ifl]|l?l?abs|l?div|s?rand|qsort|bsearch|v?[sfa]?n?i?printf|v?[sf]?i?scanf|f?puts|f?putc|putchar|fwrite|fread|fflush|f(open|close|seek|tell)|getc(har)?' +
      '|malloc|free|calloc|realloc|memalign|exit|_?_?exit|abort|atexit|signal|raise|setlocale|localeconv|time|clock|__errno|_?_?libc_\\w+|_init|_fini|__call_exitprocs' +
      '|_printf_(i|float|common)|_scanf_\\w+|_dtoa_r|quorem|_B(alloc|free)|_[a-z0-9_]+_r|__[a-z0-9_]+_r|cleanup_glue|std|stdio_exit_handler|global_stdio_init\\w*' +
      '|__(multiply|lshift|b2d|d2b|ratio|hi0bits|lo0bits|i2b|pow5mult|mcmp|mdiff|ulp|s2b|copybits|any_on|gethex|hexnan|mprec\\w*|match|sccl|sread|swrite|sseek|sclose|sinit|sfp\\w*|sfmoreglue|fp_(un)?lock\\w*|retarget_lock_\\w+|malloc_(un)?lock|locale_\\w+|global_locale|ascii_\\w+|env_(un)?lock|tz_(un)?lock|ctype_ptr__)' +
      '|__assert(_func)?|_fwalk\\w*|__cvt|__exponent|__multadd|sbrk_aligned|cleanup_stdio|_?mbtowc|_?wctomb|_(sbrk|write|read|close|lseek|fstat|getpid|kill|open|times|unlink|gettimeofday|isatty|link|stat|wait|fork|execve)|isatty|sbrk)$',
  );
  const NAME_RULES = [
    { re: /^arm_\w+/, cat: 'dsp', why: 'nazwa funkcji CMSIS-DSP (arm_…)' },
    {
      // before HAL: LL_ATON_* is the NPU runtime, not an STM32 LL driver
      re: /^_*(LL_ATON|ll_aton|LL_LIB|ll_lib|ll_sw_|ll_transp|EpochBlock_|LL_(Switch|Arithacc|Convacc|Activacc|Buffer|EpochCtrl|Streng|Dmacomp|Decun)_)\w*/,
      cat: 'mw',
      why: 'nazwa funkcji runtime NPU ST (LL_ATON)',
    },
    {
      re: /^(main|MX_\w+|SystemClock_Config|PeriphCommonClock_Config|Error_Handler)$/,
      cat: 'user',
      why: 'funkcja projektu (main albo kod z CubeMX w Core/Src)',
    },
    {
      re: /^(HAL_|LL_|BSP_|__HAL_|__NVIC_|NVIC_|ITM_)\w*|^(SystemInit|(SECURE_)?SystemCoreClockUpdate|SysTick_Config|Reset_Handler|Default_Handler)$/,
      cat: 'hal',
      why: 'nazwa funkcji HAL/LL/CMSIS',
    },
    {
      re: /^(x|v|pv|ux|ul|uc|pc|px|prv|e)(Task|Queue|Port|Timer|EventGroup|StreamBuffer|MessageBuffer|Semaphore|List|Co[A-Z])\w*|^prv[A-Z]\w*|^vApplication\w+|^os[A-Z]\w+|^_?tx_\w+|^lwip_\w+|^(USBD|USBH)_\w+|^tu[dh]_\w+|^mbedtls_\w+|^lfs_\w+|^f_(open|close|read|write|mount|lseek|sync|opendir|readdir|stat|unlink|mkdir)$/,
      cat: 'mw',
      why: 'nazwa funkcji RTOS albo middleware',
    },
    { re: RT_RE, cat: 'lib', sub: 'rt', why: 'nazwa funkcji runtime kompilatora (libgcc)' },
    { re: LIBC_RE, cat: 'lib', sub: 'libc', why: 'nazwa funkcji biblioteki C' },
  ];

  function normPath(p) {
    return String(p || '').replace(/\\/g, '/');
  }
  function baseFile(p) {
    return normPath(p).split('/').pop();
  }
  function classifyPath(path) {
    const p = normPath(path).toLowerCase();
    for (const r of PATH_RULES) if (r.re.test(p)) return { cat: r.cat, sub: r.sub || '', why: r.why };
    return null;
  }
  function classifyName(names, harness) {
    for (const n of names) {
      if (harness && /^cl_/.test(n)) return { cat: 'harness', sub: '', why: 'funkcja harnessu CortexLab (cl_…)' };
      for (const r of NAME_RULES) if (r.re.test(n)) return { cat: r.cat, sub: r.sub || '', why: r.why };
    }
    return null;
  }

  /** Optimisation level recorded by GCC in DW_AT_producer (GCC records options by default; clang does not). */
  function producerInfo(unit) {
    if (!unit || !unit.producer) return null;
    const p = unit.producer;
    const gnu = /^GNU /.test(p);
    const ms = [...p.matchAll(/(?:^|\s)-O(\d|s|z|g|fast)?(?=\s|$)/g)];
    let opt = ms.length ? 'O' + (ms[ms.length - 1][1] === undefined ? '1' : ms[ms.length - 1][1]) : gnu ? 'O0' : '';
    if (!gnu && !ms.length) opt = '';
    const abi = (p.match(/-mfloat-abi=(\w+)/) || [])[1] || '';
    const comp = (p.match(/^(GNU \w+\S* [\d.]+|clang version [\d.]+|[^ ]+ clang version [\d.]+)/) || [])[0] || '';
    return { opt, abi, comp: comp || p.split(' ').slice(0, 3).join(' ') };
  }

  /** Category, source and build options of every function. overrides: {path or 'fn:name' → category id} */
  function classify(elf, overrides) {
    overrides = overrides || {};
    const harness = elf.symbols.some((s) => s.name === 'cl_exit' || s.name === 'cl_run_tests');
    const hasDebug = !!(elf.lines && elf.lines.length);
    const out = elf.funcs.map((fn, i) => {
      const names = [fn.name].concat(fn.aliases || []);
      const lf = ELF.lineFor(elf, fn.addr);
      const unit = lf ? ELF.unitAt(elf, fn.addr) : null;
      const path = lf ? normPath(lf.file) : '';
      const pinfo = producerInfo(unit);
      const info = {
        i,
        fn,
        name: fn.name,
        base: ELF.baseName(fn.name),
        aliases: fn.aliases || [],
        addr: fn.addr,
        size: fn.size,
        path,
        line: lf ? lf.line : 0,
        objFile: fn.file || '',
        dbg: !!lf,
        unit,
        opt: pinfo ? pinfo.opt : '',
        abi: pinfo ? pinfo.abi : '',
        comp: pinfo ? pinfo.comp : '',
      };
      return Object.assign(info, { names });
    });
    // FreeRTOS kernel files have generic names (tasks.c, list.c, port.c): trust them only in an ELF with FreeRTOS
    const rtos = elf.symbols.some((s) => s.name === 'vTaskStartScheduler' || s.name === 'xTaskCreateStatic');
    const fileCat = (f) =>
      classifyPath(f) ||
      (rtos && FREERTOS_FILE.test(f.toLowerCase()) ? { cat: 'mw', sub: '', why: 'plik jądra FreeRTOS' } : null);
    const userFile = (f) => !!f && /\.(c|cc|cpp|cxx)$/i.test(f) && !fileCat(f);
    inferFiles(out, userFile);
    for (const info of out) {
      const { path, names, fn } = info;
      const ownFile = userFile(info.objFile) || !!info.userBetween;
      const from = info.userBetween
        ? `bez informacji debug; leży między funkcjami z Twoich plików ${info.userBetween.join(' i ')}`
        : info.objGuess
          ? `bez informacji debug; ${info.objGuess === 'name' ? 'nazwa pasuje do pliku' : 'leży wśród funkcji z pliku'} ${info.objFile} (linker układa funkcje plikami)`
          : 'symbol lokalny z pliku ' + info.objFile;
      let c = null;
      if (path) c = classifyPath(path) || { cat: 'user', sub: '', why: 'źródło poza znanymi bibliotekami: ' + path };
      if (!c && info.objFile) c = fileCat(info.objFile);
      if (!c) {
        c = classifyName(names, harness);
        // HAL callbacks, MSP init, interrupt handlers and RTOS hooks are written by the user: inside the user's
        // object files they are user code
        if (c && c.cat !== 'user' && ownFile && names.some((n) => HOOK_RE.test(n)))
          c = { cat: 'user', sub: '', why: from + '; callback, hook albo przerwanie pisane przez użytkownika' };
      }
      if (!c && names.length >= 2 && names.every((n) => /_(IRQ)?Handler$/.test(n)))
        c = {
          cat: 'hal',
          sub: '',
          why: 'domyślna procedura przerwania ze startupu (wspólna dla nieobsłużonych przerwań)',
        };
      if (!c && ownFile) c = { cat: 'user', sub: '', why: from };
      if (!c)
        c = hasDebug
          ? { cat: 'unk', sub: '', why: 'brak informacji debug dla tej funkcji, nazwa nie pasuje do znanych bibliotek' }
          : { cat: 'user', sub: '', why: 'ELF bez informacji debug: nazwa nie pasuje do znanych bibliotek' };
      const key = overrideKey(info);
      const manual = !!(overrides[key] && CAT[overrides[key]]);
      if (manual)
        c = {
          cat: overrides[key],
          sub: '',
          why: 'kategoria ustawiona ręcznie (' + (path ? baseFile(path) : info.objFile || fn.name) + ')',
        };
      delete info.names;
      delete info.userBetween;
      Object.assign(info, c, { key, manual });
    }
    fillByNeighbours(out);
    return out;
  }

  const FREERTOS_FILE =
    /(^|\/)(tasks|queue|list|timers|event_groups|stream_buffer|croutine|port|portasm|mpu_wrappers\w*|heap_[1-5]|cmsis_os2?)\.c$/;
  const HOOK_RE =
    /^HAL_\w*(Callback|Msp\w*Init|MspDeInit)$|^vApplication\w+$|\w_IRQHandler$|^(NMI|HardFault|MemManage|BusFault|UsageFault|SecureFault|DebugMon|SVC|PendSV|SysTick)_Handler$/;
  /** Global symbols carry no STT_FILE, but the linker keeps the sections of one object file together. A function
   *  without debug info and without a file takes the file of its neighbours when both sides agree, or of the side
   *  whose file name matches its name prefix (Servo_Init next to servo.c). Between two different files of the user
   *  it is the user's code without a known file. A second pass also uses the guessed files as neighbours. */
  function inferFiles(out, userFile) {
    const stem = (f) =>
      f
        .replace(/\.\w+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
    const prefix = (n) => (n.replace(/^_+/, '').split('_')[0] || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const matches = (name, file) => {
      const p = prefix(name),
        s = stem(file);
      return p.length >= 3 && s.length >= 3 && (s.startsWith(p) || p.startsWith(s));
    };
    const side = (k, d, guesses) => {
      for (let j = k + d; j >= 0 && j < out.length; j += d) {
        const g = out[j];
        if (g.objFile && (guesses || !g.objGuess)) return g.objFile;
      }
      return '';
    };
    for (const guesses of [false, true])
      out.forEach((f, k) => {
        if (f.path || f.objFile) return;
        const a = side(k, -1, guesses),
          b = side(k, 1, guesses);
        if (a && a === b) {
          f.objFile = a;
          f.objGuess = 'between';
          delete f.userBetween;
        } else if (guesses) return;
        else if (a && f.names.some((n) => matches(n, a))) {
          f.objFile = a;
          f.objGuess = 'name';
        } else if (b && f.names.some((n) => matches(n, b))) {
          f.objFile = b;
          f.objGuess = 'name';
        } else if (userFile(a) && userFile(b)) f.userBetween = [a, b];
      });
  }
  /** Functions without debug info and without a known name, placed between two functions of one category
   *  (the linker keeps archive members together), take that category. */
  function fillByNeighbours(fns) {
    const known = (k, d) => {
      for (let j = k + d; j >= 0 && j < fns.length; j += d) if (fns[j].cat !== 'unk') return fns[j];
      return null;
    };
    for (let k = 0; k < fns.length; k++) {
      const f = fns[k];
      if (f.cat !== 'unk' || f.manual) continue;
      const a = known(k, -1),
        b = known(k, 1);
      if (a && b && a.cat === b.cat && a.cat !== 'user') {
        f.cat = a.cat;
        f.sub = a.sub === b.sub ? a.sub : '';
        f.why = 'bez informacji debug; leży między funkcjami kategorii „' + CAT[a.cat].label + '”';
      }
    }
  }
  function overrideKey(info) {
    return info.path ? info.path : info.objFile ? 'obj:' + info.objFile : 'fn:' + info.name;
  }

  // ================================================================ kod maszynowy funkcji
  function context(elf) {
    if (elf._an) return elf._an;
    const { mem } = CL.Machine.buildMemory(elf);
    CL.Machine.loadSegments(elf, mem, false);
    return (elf._an = { elf, mem, cache: new Map() });
  }
  function disasmFn(ctx, fn) {
    let list = [];
    for (const [s, e] of ELF.codeRanges(ctx.elf, fn.addr, fn.addr + fn.size)) {
      try {
        list = list.concat(T.disasm(ctx.mem, s, e, ctx.cache));
      } catch (err) {
        /* data or unsupported encoding: skip the range */
      }
    }
    return list;
  }

  const ENDS = { b: 1, cb: 1, ret: 1, bx: 1, ldrpc: 1, tb: 1 };
  const isCond = (ins) => ins.cond >= 0 || (ins.itc !== undefined && ins.itc >= 0) || ins.br === 'cb';

  /** TBB/TBH targets: the table follows the instruction and ends where the first target begins. */
  function tableTargets(ctx, ins, lo, hi) {
    const half = /^tbh/.test(ins.mn);
    const base = (ins.addr + 4) >>> 0;
    const out = [];
    let minT = hi;
    for (let k = 0; k < 256; k++) {
      const pos = base + k * (half ? 2 : 1);
      if (pos >= minT) break;
      let v;
      try {
        v = half ? ctx.mem.r16(pos) : ctx.mem.r8(pos);
      } catch (e) {
        break;
      }
      const t = (base + 2 * v) >>> 0;
      if (t < lo || t >= hi) break;
      out.push(t);
      minT = Math.min(minT, t);
    }
    return out;
  }

  /** Basic blocks, edges, dominators and natural loops of one function. */
  function cfg(ctx, fn, list) {
    const n = list.length;
    const idx = new Map(list.map((x, i) => [x.addr, i]));
    const lo = fn.addr,
      hi = fn.addr + fn.size;
    const lead = new Uint8Array(n + 1);
    lead[0] = 1;
    const tbl = new Map();
    list.forEach((ins, i) => {
      if (!ENDS[ins.br]) return;
      lead[i + 1] = 1;
      let ts = [];
      if (ins.br === 'tb') ts = tableTargets(ctx, ins, lo, hi);
      else if ((ins.br === 'b' || ins.br === 'cb') && ins.target >= lo && ins.target < hi) ts = [ins.target];
      if (ins.br === 'tb') tbl.set(i, ts);
      for (const t of ts) if (idx.has(t)) lead[idx.get(t)] = 1;
    });
    const blocks = [];
    const blockOf = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      if (lead[i] || !blocks.length) blocks.push({ id: blocks.length, s: i, e: i + 1, succ: [], pred: [] });
      else blocks[blocks.length - 1].e = i + 1;
      blockOf[i] = blocks.length - 1;
    }
    const bAt = (addr) => (idx.has(addr) ? blockOf[idx.get(addr)] : -1);
    for (const b of blocks) {
      const L = list[b.e - 1];
      const next = b.id + 1 < blocks.length ? b.id + 1 : -1;
      const add = (t) => {
        if (t >= 0 && !b.succ.includes(t)) b.succ.push(t);
      };
      if (!ENDS[L.br]) add(next);
      else if (L.br === 'tb') (tbl.get(b.e - 1) || []).forEach((t) => add(bAt(t)));
      else if (L.br === 'b' || L.br === 'cb') {
        add(L.target >= lo && L.target < hi ? bAt(L.target) : -1);
        if (isCond(L)) add(next);
      } else if (isCond(L)) add(next);
      b.exit = !b.succ.length || ((L.br === 'ret' || L.br === 'bx' || L.br === 'ldrpc') && isCond(L));
    }
    for (const b of blocks) for (const s of b.succ) blocks[s].pred.push(b.id);
    // dominators (Cooper, Harvey, Kennedy) over reverse postorder
    const order = [],
      seen = new Uint8Array(blocks.length);
    const stack = [[0, 0]];
    seen[0] = 1;
    while (stack.length) {
      const top = stack[stack.length - 1];
      const b = blocks[top[0]];
      if (top[1] < b.succ.length) {
        const s = b.succ[top[1]++];
        if (!seen[s]) {
          seen[s] = 1;
          stack.push([s, 0]);
        }
      } else {
        order.push(top[0]);
        stack.pop();
      }
    }
    const rpo = order.reverse();
    const pos = new Int32Array(blocks.length).fill(-1);
    rpo.forEach((b, i) => (pos[b] = i));
    const idom = new Int32Array(blocks.length).fill(-1);
    idom[0] = 0;
    for (let changed = true, guard = 0; changed && guard < 50; guard++) {
      changed = false;
      for (const b of rpo) {
        if (b === 0) continue;
        let nd = -1;
        for (const p of blocks[b].pred) {
          if (idom[p] < 0) continue;
          if (nd < 0) nd = p;
          else {
            let x = p,
              y = nd;
            while (x !== y) {
              while (pos[x] > pos[y]) x = idom[x];
              while (pos[y] > pos[x]) y = idom[y];
            }
            nd = x;
          }
        }
        if (nd >= 0 && idom[b] !== nd) {
          idom[b] = nd;
          changed = true;
        }
      }
    }
    const dominates = (a, b) => {
      for (let x = b, g = 0; x >= 0 && g < blocks.length + 1; g++) {
        if (x === a) return true;
        if (x === 0) return false;
        x = idom[x];
      }
      return false;
    };
    // loops: back edges (target dominates source). A retreating edge into a block that does not dominate it is a loop
    // only if the target can reach the source again within one iteration of the enclosing loops (irreducible flow):
    // a jump back to a shared epilogue, or from a block that -Os moved to the end of the function back into the
    // middle of the loop body, is not.
    const back = new Set();
    for (const b of blocks) for (const h of b.succ) if (h <= b.id && dominates(h, b.id)) back.add(b.id + '>' + h);
    const reach = (from, dir) => {
      const seenR = new Set([from]),
        work = [from];
      while (work.length) {
        const x = work.pop();
        for (const y of dir === 1 ? blocks[x].succ : blocks[x].pred)
          if (!seenR.has(y) && !back.has(dir === 1 ? x + '>' + y : y + '>' + x)) {
            seenR.add(y);
            work.push(y);
          }
      }
      return seenR;
    };
    const byHead = new Map();
    for (const b of blocks)
      for (const h of b.succ) {
        if (h > b.id) continue;
        const body = new Set([h]);
        if (dominates(h, b.id)) {
          const work = [b.id];
          while (work.length) {
            const x = work.pop();
            if (body.has(x)) continue;
            body.add(x);
            for (const p of blocks[x].pred) if (!body.has(p)) work.push(p);
          }
        } else {
          const fwd = reach(h, 1);
          if (!fwd.has(b.id)) continue;
          const bwd = reach(b.id, -1);
          for (const x of fwd) if (bwd.has(x)) body.add(x);
        }
        const L = byHead.get(h);
        if (L) {
          for (const x of body) L.body.add(x);
          L.latches.push(b.id);
        } else byHead.set(h, { head: h, body, latches: [b.id] });
      }
    const loops = [...byHead.values()].sort((a, b) => b.body.size - a.body.size);
    const depth = new Uint8Array(blocks.length);
    for (const L of loops) for (const x of L.body) depth[x]++;
    for (const L of loops) {
      L.depth = depth[L.head];
      L.inner = !loops.some((M) => M !== L && M.body.size < L.body.size && L.body.has(M.head));
      L.blocks = [...L.body].sort((a, b) => a - b);
      L.ins = [];
      for (const k of L.blocks) for (let i = blocks[k].s; i < blocks[k].e; i++) L.ins.push(list[i]);
      L.ins.sort((a, b) => a.addr - b.addr);
      L.addr = list[blocks[L.head].s].addr;
      // a conditional branch whose both successors stay in the loop is an if/else inside the body
      L.ifs = L.blocks.filter((k) => {
        const s = blocks[k].succ;
        return s.length === 2 && s.every((t) => L.body.has(t)) && !L.latches.includes(k);
      }).length;
    }
    return { blocks, blockOf, loops, depth, idom };
  }

  /** Per-instruction static cost of straight-line execution of each block (fresh pipeline per block). */
  function blockCosts(list, g, core) {
    const cost = new Float64Array(list.length);
    const ctxT = { inIT: false, taken: false, ea: 0x20000000, divA: 1 << 16, divB: 1 << 8 };
    const t = new TM.Timer(core);
    for (const b of g.blocks) {
      t.reset();
      for (let i = b.s; i < b.e; i++) {
        const ins = list[i];
        const last = i === b.e - 1;
        const back =
          last && ins.target >= 0 && b.succ.some((s) => s <= b.id && list[g.blocks[s].s].addr === ins.target);
        ctxT.inIT = ins.itc !== undefined && ins.itc >= 0;
        ctxT.taken =
          ins.br === 'bl' || ins.br === 'blxr' || (last && ENDS[ins.br] && (!isCond(ins) || back || ins.br === 'tb'));
        const before = t.now();
        try {
          t.account(ins, true, ctxT);
          cost[i] = t.now() - before;
        } catch (e) {
          cost[i] = 1;
        }
      }
    }
    return cost;
  }

  // ================================================================ sugestie: wzorce
  const SOFT_D =
    /^__aeabi_(d(add|sub|rsub|mul|div|cmp\w*|2\w+)|[iul]2d|ui2d|ul2d|f2d)$|^__(add|sub|mul|div|neg|cmp|eq|ne|lt|le|gt|ge|unord)df[23]$|^__(fix|fixuns)df\w+$|^__float\w*df$|^__extendsfdf2$|^__truncdfsf2$/;
  const SOFT_F =
    /^__aeabi_(f(add|sub|rsub|mul|div|cmp\w*|2(iz|uiz|lz|ulz))|[iul]2f|ui2f|ul2f)$|^__(add|sub|mul|div|neg|cmp|eq|ne|lt|le|gt|ge|unord)sf[23]$|^__(fix|fixuns)sf\w+$|^__float\w*sf$/;
  const SOFT_DIV = /^__aeabi_(u?idiv(mod)?|u?ldivmod)$|^__(u?divsi3|u?modsi3|u?divdi3|u?moddi3|udivmoddi4)$/;
  const DOUBLE_LIBM = new RegExp(`^(${LIBM})$`);

  function nameOf(ctx, addr) {
    const f = ELF.funcAt(ctx.elf, addr);
    return f ? f.name : '';
  }

  // ================================================================ analiza całego ELF
  /**
   * opts: { core: timing model, iters: assumed loop trips, stats: Map addr→{n,cyc,stall,br,why} (emulator run),
   *         overrides: categories set by hand }
   */
  function analyze(elf, opts) {
    opts = opts || {};
    const core = opts.core || TM.CORES.m4;
    const N = opts.iters || 16;
    const stats = opts.stats || null;
    const ctx = context(elf);
    const fns = classify(elf, opts.overrides);
    const byAddr = new Map(fns.map((f) => [f.addr, f]));
    const lines = new Map();
    const loops = [];
    let totDyn = 0;
    for (const f of fns) {
      const list = disasmFn(ctx, f.fn);
      f.nIns = list.length;
      let g = null,
        cost = null;
      try {
        g = cfg(ctx, f.fn, list);
        cost = blockCosts(list, g, core);
      } catch (e) {
        g = { blocks: [], blockOf: new Int32Array(list.length), loops: [], depth: new Uint8Array(0) };
        cost = new Float64Array(list.length).fill(1);
      }
      f.est = 0;
      f.dyn = 0;
      f.calls = [];
      f.spOps = 0;
      f.memOps = 0;
      f.lits = 0;
      // instructions the decoder and the timing model do not know (Helium/MVE on Cortex-M55/M85, others)
      f.vec = 0;
      f.unknown = 0;
      for (const ins of list) {
        if (ins.cls !== 'undef' || ins.size !== 4) continue;
        const hw1 = ins.raw >>> 16;
        if ((hw1 & 0xfff0) === 0xf7f0 && (ins.raw & 0xf000) === 0xa000) continue; // udf.w: a deliberate trap
        if ((hw1 & 0xec00) === 0xec00 && elf.attrs && elf.attrs.mve) f.vec++;
        else f.unknown++;
      }
      // -O0 code addresses locals through the frame pointer r7 (set up from sp in the prologue)
      f.fp7 = list.slice(0, 8).some((i) => /^(mov|add)s?(\.w)?$/.test(i.mn) && /^r7, sp\b/.test(i.ops || ''));
      const w = new Float64Array(list.length);
      list.forEach((ins, i) => {
        const d = g.blocks.length ? Math.min(2, g.depth[g.blockOf[i]] || 0) : 0;
        w[i] = cost[i] * N ** d;
        f.est += w[i];
        const st = stats ? stats.get(ins.addr) : null;
        if (st) f.dyn += st.cyc;
        if (
          (ins.br === 'bl' || (ins.br === 'b' && (ins.target < f.addr || ins.target >= f.addr + f.size))) &&
          ins.target >= 0
        )
          f.calls.push({ addr: ins.addr, target: ins.target, name: nameOf(ctx, ins.target), tail: ins.br === 'b' });
        if (/^(load|store)$/.test(ins.cls)) {
          f.memOps++;
          if (ins.ar && (ins.ar[0] === 13 || (f.fp7 && ins.ar[0] === 7))) f.spOps++;
          if (ins.lit >= 0) f.lits++;
        }
        const lf = ELF.lineFor(elf, ins.addr);
        if (!lf) return;
        const key = normPath(lf.file) + ':' + lf.line;
        let L = lines.get(key);
        if (!L)
          lines.set(
            key,
            (L = {
              key,
              path: normPath(lf.file),
              line: lf.line,
              bytes: 0,
              ins: 0,
              est: 0,
              dyn: 0,
              stall: 0,
              why: {},
              fns: new Set(),
            }),
          );
        L.bytes += ins.size;
        L.ins++;
        L.est += w[i];
        L.fns.add(f);
        if (st) {
          L.dyn += st.cyc;
          L.stall += st.stall + st.br;
          for (const k in st.why) L.why[k] = (L.why[k] || 0) + st.why[k];
          if (st.br) L.why.branch = (L.why.branch || 0) + st.br;
        }
      });
      totDyn += f.dyn;
      f.list = list;
      f.cost = cost;
      f.w = w;
      f.g = g;
      const at = new Map(list.map((x, i) => [x, i]));
      f.loops = g.loops.map((L) => {
        const lp = {
          fn: f,
          addr: L.addr,
          depth: L.depth,
          inner: L.inner,
          ifs: L.ifs,
          ins: L.ins,
          line: ELF.lineFor(elf, L.addr),
          est: L.ins.reduce((a, ins) => a + w[at.get(ins)], 0),
          dyn: stats ? L.ins.reduce((a, ins) => a + ((stats.get(ins.addr) || {}).cyc || 0), 0) : 0,
          iters: stats ? (stats.get(L.addr) || {}).n || 0 : 0,
        };
        if (stats) {
          lp.why = {};
          for (const ins of L.ins) {
            const st = stats.get(ins.addr);
            if (!st) continue;
            for (const k in st.why) lp.why[k] = (lp.why[k] || 0) + st.why[k];
            if (st.br) lp.why.branch = (lp.why.branch || 0) + st.br;
          }
        }
        if (L.ins.length > 1 && L.ins.length < 400) {
          try {
            const r = TM.staticLoop(L.ins, core, 4);
            lp.perIter = r.perIter;
            lp.reasons = r.reasons;
            lp.nonPipe = r.nonPipe;
            lp.ideal = r.ideal;
          } catch (e) {
            /* loop body the model cannot follow */
          }
        }
        loops.push(lp);
        return lp;
      });
    }
    // loop cost including callees (one level): each callee's cycles are shared among its call sites by execution count
    if (stats) {
      const calls = new Map();
      for (const f of fns)
        for (const c of f.calls) {
          const n = (stats.get(c.addr) || {}).n || 0;
          if (n) calls.set(c.target, (calls.get(c.target) || 0) + n);
        }
      for (const L of loops) {
        L.incl = L.dyn;
        for (const ins of L.ins) {
          if (ins.br !== 'bl' || ins.target < 0) continue;
          const callee = byAddr.get(ins.target),
            n = (stats.get(ins.addr) || {}).n || 0,
            tot = calls.get(ins.target) || 0;
          if (callee && callee !== L.fn && n && tot) L.incl += (callee.dyn * n) / tot;
        }
      }
    } else for (const L of loops) L.incl = L.est;
    // totals per category
    const cats = Object.fromEntries(CATS.map((c) => [c.id, { id: c.id, size: 0, n: 0, dyn: 0, est: 0 }]));
    for (const f of fns) {
      const c = cats[f.cat];
      c.size += f.size;
      c.n++;
      c.dyn += f.dyn;
      c.est += f.est;
    }
    const text = fns.reduce((a, f) => a + f.size, 0);
    const odd = fns.filter((f) => f.vec || f.unknown).sort((a, b) => b.vec + b.unknown - a.vec - a.unknown);
    const unsup = {
      vec: odd.reduce((a, f) => a + f.vec, 0),
      unknown: odd.reduce((a, f) => a + f.unknown, 0),
      fns: odd,
    };
    const res = {
      unsup,
      elf,
      core,
      iters: N,
      dynamic: !!stats && totDyn > 0,
      totDyn,
      text,
      fns,
      byAddr,
      cats,
      lines: [...lines.values()],
      loops,
    };
    res.suggestions = suggest(res, ctx);
    return res;
  }

  // ================================================================ reguły sugestii
  function hasFPU(elf, core) {
    return (elf.attrs && elf.attrs.fp > 0) || !!(core && core.hasFPU);
  }
  function arch(elf) {
    return (elf.attrs && elf.attrs.arch) || '';
  }
  function dspCore(elf, core) {
    const a = arch(elf);
    if (a) return /7E-M|8-M\.main|8\.1-M/.test(a);
    return !!(core && core.arch && core.arch !== 'v6m' && core.id !== 'm3');
  }
  const KB = (b) => (b >= 1024 ? (b / 1024).toFixed(b >= 10240 ? 0 : 1).replace('.', ',') + ' KiB' : b + ' B');

  function suggest(A, ctx) {
    const out = [];
    const elf = A.elf;
    const userish = (f) => f.cat === 'user' || f.cat === 'unk';
    const total = A.dynamic ? A.totDyn : 0;
    const impactOf = (share, base) => {
      if (!A.dynamic) return base;
      if (share >= 0.15) return 'duży';
      if (share >= 0.04) return 'średni';
      return 'mały';
    };
    const where = (f, addr) => {
      const lf = ELF.lineFor(elf, addr);
      return { fn: f.name, addr, path: lf ? normPath(lf.file) : f.path, line: lf ? lf.line : f.line };
    };
    const loopCost = (L) => (A.dynamic ? L.incl : L.est);
    const share = (L) => (A.dynamic && total ? L.incl / total : 0);
    const fpu = hasFPU(elf, A.core);

    // ---- pętle w Twoim kodzie
    for (const L of A.loops) {
      const f = L.fn;
      if (!userish(f) && !(A.dynamic && share(L) > 0.1 && f.cat !== 'harness')) continue;
      if (A.dynamic && !L.incl) continue;
      const sh = share(L);
      const calls = L.ins
        .filter((i) => i.br === 'bl' || i.br === 'blxr')
        .map((i) => ({ i, name: i.target >= 0 ? nameOf(ctx, i.target) : '' }));
      const at = where(f, L.addr);
      const loopTxt = `pętla w <code>${esc(f.name)}</code>`;
      const pct = sh ? ` (${(100 * sh).toFixed(sh < 0.1 ? 1 : 0).replace('.', ',')}% cykli przebiegu)` : '';
      const soft = (re) => calls.filter((c) => re.test(c.name));
      const sd = soft(SOFT_D).concat(calls.filter((c) => DOUBLE_LIBM.test(c.name)));
      if (sd.length)
        out.push({
          rule: 'loop-soft-double',
          kind: 'cykle',
          impact: impactOf(sh, 'duży'),
          title: 'Arytmetyka double liczona programowo w pętli',
          why: `${loopTxt}${pct} wywołuje <code>${esc(uniq(sd.map((c) => c.name)).join(', '))}</code>. ${fpu ? 'FPU tego rdzenia liczy tylko float, więc' : 'Rdzeń nie ma FPU, więc'} każda operacja na double to wywołanie funkcji (kilkadziesiąt cykli). Dopisz <code>f</code> do stałych (<code>0.5f</code>), użyj <code>sqrtf</code>/<code>sinf</code> zamiast <code>sqrt</code>/<code>sin</code> i zmiennych <code>float</code>.`,
          ...at,
          cost: loopCost(L),
        });
      const sf = soft(SOFT_F);
      if (sf.length)
        out.push({
          rule: 'loop-soft-float',
          kind: 'cykle',
          impact: impactOf(sh, 'duży'),
          title: 'Float liczony programowo w pętli',
          why: `${loopTxt}${pct} wywołuje <code>${esc(uniq(sf.map((c) => c.name)).join(', '))}</code>. ${fpu || /m(4|7|33|35p|52|55|85)$/.test(detectCore(elf).name.toLowerCase()) ? 'Rdzeń ma FPU, ale build używa <code>-mfloat-abi=soft</code>: zbuduj z <code>-mfloat-abi=hard -mfpu=…</code> (cały projekt i biblioteki).' : 'Rdzeń nie ma FPU: rozważ arytmetykę stałoprzecinkową (q15/q31, funkcje CMSIS-DSP <code>arm_*_q15</code>).'}`,
          ...at,
          cost: loopCost(L),
        });
      const hwDiv = L.ins.filter((i) => i.cls === 'div' || (i.cls === 'fpdiv' && /^vdiv/.test(i.mn)));
      const swDiv = soft(SOFT_DIV);
      if (hwDiv.length || swDiv.length) {
        const fdiv = hwDiv.some((i) => i.cls === 'fpdiv');
        out.push({
          rule: 'loop-div',
          kind: 'cykle',
          impact: impactOf(sh, swDiv.length ? 'duży' : 'średni'),
          title: swDiv.length ? 'Dzielenie programowe w pętli' : 'Dzielenie w pętli',
          why: `${loopTxt}${pct} ${swDiv.length ? `wywołuje <code>${esc(uniq(swDiv.map((c) => c.name)).join(', '))}</code>: ${arch(elf) === 'v6-M' ? 'Cortex-M0/M0+ nie ma sprzętowego dzielenia' : 'dzielenie 64-bitowe nie ma instrukcji'}, jedno wywołanie to kilkadziesiąt cykli.` : `ma ${fdiv ? `<code>VDIV</code> (${A.core && A.core.hasFPU ? `${A.core.fpDivOcc ?? 14} cykli na ${esc(A.core.short)}` : '14 cykli na M4'}, blokuje FPU)` : '<code>SDIV/UDIV</code> (2–12 cykli, nie nakłada się w potoku)'}.`} Jeśli dzielnik się nie zmienia, policz odwrotność raz przed pętlą i mnóż${fdiv ? '' : ', a przy potędze dwójki użyj przesunięcia'}.`,
          ...where(f, (hwDiv[0] || (swDiv[0] || {}).i || {}).addr || L.addr),
          cost: loopCost(L),
        });
      }
      const small = calls.filter((c) => {
        const t = A.byAddr.get(c.i.target);
        return t && userish(t) && t.size <= 48 && t !== f;
      });
      if (small.length)
        out.push({
          rule: 'loop-call',
          kind: 'cykle',
          impact: impactOf(sh, 'średni'),
          title: 'Wywołanie małej funkcji w pętli',
          why: `${loopTxt}${pct} wywołuje <code>${esc(uniq(small.map((c) => c.name)).join(', '))}</code> (${small.map((c) => A.byAddr.get(c.i.target).size).join(', ')} B kodu). Samo wywołanie z powrotem kosztuje kilka cykli na iterację i blokuje optymalizacje pętli. Oznacz funkcję <code>static inline</code>, przenieś ją do nagłówka albo włącz <code>-flto</code>.`,
          ...where(f, small[0].i.addr),
          cost: loopCost(L),
        });
      // without optimisation the build rule comes first; pipeline-level advice would only be noise
      if (!L.inner || !L.perIter || f.opt === 'O0') continue;
      // stall shares: from the emulator run when the loop ran, else from 4 simulated iterations
      const dynL = A.dynamic && L.dyn > 0 && L.why;
      const rs = dynL ? L.why : L.reasons || {};
      const per = dynL ? L.dyn : L.perIter * 4;
      const fpS = ((rs.fpu || 0) + (rs['fpu-busy'] || 0)) / per;
      const accChain = L.ins.some(
        (i) => (i.cls === 'fpmac' || i.cls === 'fpadd') && i.ws && i.rs && i.ws.some((r) => i.rs.includes(r)),
      );
      if (fpS >= 0.25 && accChain)
        out.push({
          rule: 'loop-fp-chain',
          kind: 'cykle',
          impact: impactOf(sh, 'średni'),
          title: 'Łańcuch zależności przez akumulator FPU',
          why: `${loopTxt}${pct}: ${Math.round(100 * fpS)}% czasu iteracji to czekanie na wynik poprzedniej operacji FPU (${fmt1(L.perIter)} cykli/iterację, bez przestojów ${fmt1(L.ideal || 0)}). Rozbij sumę na 2–4 niezależne akumulatory i dodaj je po pętli.`,
          ...where(f, L.addr),
          cost: loopCost(L),
        });
      const ldS = ((rs.load || 0) + (rs.agu || 0)) / per;
      if (ldS >= 0.25)
        out.push({
          rule: 'loop-load-use',
          kind: 'cykle',
          impact: impactOf(sh, 'średni'),
          title: 'Pętla czeka na dane z pamięci',
          why: `${loopTxt}${pct}: ${Math.round(100 * ldS)}% czasu iteracji to przestoje „dane z pamięci” i „adres z poprzedniej instrukcji”. Ładuj dane wcześniej (rozwinięcie pętli ×2–4, kilka loadów obok siebie), używaj postinkrementacji wskaźnika (<code>*p++</code>) albo <code>LDRD</code>/<code>LDM</code>.`,
          ...where(f, L.addr),
          cost: loopCost(L),
        });
      const brS = (rs.branch || 0) / per;
      const hwLoop = L.ins.some((i) => /^le(tp)?$/.test(i.mn)); // LE: skok wstecz nic nie kosztuje od 2. iteracji
      if (brS >= 0.25 && L.ins.length <= 8 && !calls.length && !hwLoop)
        out.push({
          rule: 'loop-unroll',
          kind: 'cykle',
          impact: impactOf(sh, 'mały'),
          title: 'Krótka pętla: skok wstecz to duża część iteracji',
          why: `${loopTxt}${pct} ma ${L.ins.length} instrukcji i ${fmt1(L.perIter)} cykli/iterację, z czego ${Math.round(100 * brS)}% to opróżnienie potoku po skoku. Rozwiń ją: <code>#pragma GCC unroll 4</code> przed pętlą albo <code>-funroll-loops</code>.`,
          ...where(f, L.addr),
          cost: loopCost(L),
        });
      const ldsh = L.ins.filter((i) => i.cls === 'load' && i.mem === 'sh').length;
      const macs = L.ins.filter((i) => i.cls === 'mac' || i.cls === 'mul').length;
      if (dspCore(elf, A.core) && ldsh >= 2 && macs && !L.ins.some((i) => /^sml[as]l?d/.test(i.mn)))
        out.push({
          rule: 'loop-q15',
          kind: 'cykle',
          impact: impactOf(sh, 'średni'),
          title: 'Mnożenie 16-bitowe po jednej próbce',
          why: `${loopTxt}${pct} ładuje próbki 16-bitowe pojedynczo (<code>LDRSH</code>) i mnoży je po jednej. Rdzeń ma instrukcje DSP: <code>__SMLAD</code> mnoży i sumuje dwie pary naraz z jednego 32-bitowego odczytu. Gotowe funkcje: <code>arm_dot_prod_q15</code>, <code>arm_fir_q15</code>.`,
          ...where(f, L.addr),
          cost: loopCost(L),
        });
      const bytes = L.ins.filter((i) => (i.cls === 'load' || i.cls === 'store') && (i.mem === 'b' || i.mem === 'sb'));
      if (bytes.length >= 1 && L.ins.length <= 10 && !calls.length && !L.ins.some((i) => i.fp))
        out.push({
          rule: 'loop-bytes',
          kind: 'cykle',
          impact: impactOf(sh, 'mały'),
          title: 'Pętla przetwarza dane bajt po bajcie',
          why: `${loopTxt}${pct} czyta albo zapisuje po jednym bajcie (<code>LDRB</code>/<code>STRB</code>). Jeśli dane są wyrównane, przetwarzaj po 4 bajty jednym <code>LDR</code>${dspCore(elf, A.core) ? ' (sumy bajtów: <code>__USADA8</code>, <code>__UADD8</code>)' : ''}, a do kopiowania użyj <code>memcpy</code>.`,
          ...where(f, bytes[0].addr),
          cost: loopCost(L),
        });
      const lits = L.ins.filter((i) => i.cls === 'load' && i.lit >= 0);
      const sp = L.ins.filter(
        (i) => (i.cls === 'load' || i.cls === 'store') && i.ar && (i.ar[0] === 13 || (f.fp7 && i.ar[0] === 7)),
      );
      if (sp.length >= 2 && !calls.length)
        out.push({
          rule: 'loop-stack',
          kind: 'cykle',
          impact: impactOf(sh, f.fp7 ? 'duży' : 'średni'),
          title: 'Zmienne pętli trzymane na stosie',
          why: `${loopTxt}${pct} ma ${sp.length} odczytów/zapisów stosu na iterację${lits.length ? ` i ${lits.length} odczyt${lits.length === 1 ? '' : 'y'} stałych z pamięci` : ''}. ${f.fp7 ? 'Funkcja używa wskaźnika ramki (r7), tak jak kod z <code>-O0</code>: każda zmienna trafia do pamięci. Do pomiarów buduj z <code>-O2</code>, do debugowania z <code>-Og</code>.' : 'Kompilatorowi brakuje rejestrów: uprość ciało pętli, podziel ją na dwie albo zmniejsz liczbę żywych zmiennych.'}`,
          ...where(f, sp[0].addr),
          cost: loopCost(L),
        });
      if (L.ifs && L.ins.length <= 40 && !/M(7|85)$/.test(detectCore(elf).name))
        out.push({
          rule: 'loop-branchy',
          kind: 'cykle',
          impact: impactOf(sh, 'mały'),
          title: 'Rozgałęzienie wewnątrz pętli',
          why: `${loopTxt}${pct} zawiera warunek (<code>if</code>) wykonywany w każdej iteracji. Każdy wykonany skok opróżnia potok. Spróbuj wersji bez skoków: wyrażenie warunkowe zamienione na <code>IT</code>, <code>MIN</code>/<code>MAX</code>, nasycanie <code>__SSAT</code>/<code>__USAT</code>, albo wyciągnij warunek przed pętlę.`,
          ...where(f, L.addr),
          cost: loopCost(L),
        });
    }

    // ---- optymalizacja w buildzie (DW_AT_producer z GCC)
    const o0 = A.fns.filter(
      (f) => f.opt === 'O0' && (f.cat === 'user' || f.cat === 'hal' || f.cat === 'mw' || f.cat === 'dsp'),
    );
    if (o0.length) {
      const files = uniq(o0.map((f) => baseFile(f.path)));
      const sz = o0.reduce((a, f) => a + f.size, 0);
      out.push({
        rule: 'build-O0',
        kind: 'cykle i rozmiar',
        impact: 'duży',
        title: `${files.length} ${files.length === 1 ? 'plik skompilowany' : files.length < 5 ? 'pliki skompilowane' : 'plików skompilowanych'} bez optymalizacji (-O0)`,
        why: `Kompilator zapisał w informacjach debug opcję <code>-O0</code> dla ${esc(files.slice(0, 6).join(', '))}${files.length > 6 ? ' i innych' : ''} (${KB(sz)} kodu). Kod z <code>-O0</code> jest zwykle 2–5× wolniejszy i o 30–60% większy. To typowe dla konfiguracji Debug w CubeIDE: do pomiarów używaj Release (<code>-O2</code>/<code>-Os</code>), a do debugowania <code>-Og</code>.`,
        fn: o0[0].name,
        addr: o0[0].addr,
        path: o0[0].path,
        line: o0[0].line,
        cost: sz,
      });
    } else {
      const sus = A.fns.filter((f) => userish(f) && !f.opt && f.memOps >= 8 && f.spOps / f.memOps >= 0.5);
      if (sus.length >= 2)
        out.push({
          rule: 'build-O0-guess',
          kind: 'cykle i rozmiar',
          impact: 'średni',
          title: 'Kod wygląda na skompilowany bez optymalizacji',
          why: `W ${sus.length} funkcjach Twojego kodu (np. <code>${esc(sus[0].name)}</code>) ponad połowa dostępów do pamięci trafia na stos. Tak wygląda kod z <code>-O0</code>. Sprawdź flagi konfiguracji (Release, <code>-O2</code> albo <code>-Os</code>).`,
          fn: sus[0].name,
          addr: sus[0].addr,
          path: sus[0].path,
          line: sus[0].line,
          cost: 0,
        });
    }

    // ---- gorące funkcje biblioteczne (tylko z profilem)
    const loopFp = out.some((s) => s.rule === 'loop-soft-double' || s.rule === 'loop-soft-float');
    if (A.dynamic)
      for (const f of A.fns) {
        if (userish(f) || f.cat === 'harness' || !total || f.dyn / total < 0.08) continue;
        if (SOFT_D.test(f.name) || SOFT_F.test(f.name) || f.aliases.some((a) => SOFT_D.test(a) || SOFT_F.test(a))) {
          if (loopFp) continue; // the loop that calls it is already reported
          out.push({
            rule: 'hot-soft-fp',
            kind: 'cykle',
            impact: impactOf(f.dyn / total, 'duży'),
            title: `${pctS(f.dyn / total)} czasu w programowej arytmetyce: ${f.name}`,
            why: `Funkcja <code>${esc(f.name)}</code> liczy zmiennoprzecinkowo bez FPU. Szukaj stałych bez <code>f</code>, <code>double</code> i funkcji <code>sqrt</code>/<code>sin</code> zamiast <code>sqrtf</code>/<code>sinf</code>${fpu ? '' : ', albo przejdź na q15/q31'}.`,
            fn: f.name,
            addr: f.addr,
            path: f.path,
            line: f.line,
            cost: f.dyn,
          });
          continue;
        }
        const tip = /^mem(cpy|set|move)$/.test(f.base)
          ? 'Duże kopiowanie: rozważ DMA, wyrównanie buforów do 4 bajtów albo uniknięcie kopii (wskaźnik zamiast kopii).'
          : /printf|_dtoa_r|_svfprintf/.test(f.name)
            ? 'Formatowanie tekstu w mierzonym kodzie: przenieś printf poza gorącą ścieżkę.'
            : f.cat === 'hal'
              ? 'Funkcje HAL sprawdzają parametry i stan przy każdym wywołaniu: w gorącej ścieżce użyj LL albo bezpośredniego dostępu do rejestrów.'
              : 'Sprawdź, kto ją wywołuje w gorącej pętli i czy wynik można policzyć raz.';
        out.push({
          rule: 'hot-lib',
          kind: 'cykle',
          impact: impactOf(f.dyn / total, 'średni'),
          title: `${pctS(f.dyn / total)} czasu w funkcji bibliotecznej ${f.name}`,
          why: `${esc(CAT[f.cat].label)}. ${tip}`,
          fn: f.name,
          addr: f.addr,
          path: f.path,
          line: f.line,
          cost: f.dyn,
        });
      }

    // ---- rozmiar
    const has = (re) => A.fns.filter((f) => re.test(f.name) || f.aliases.some((a) => re.test(a)));
    const pf = has(
      /^_printf_float$|^_dtoa_r$|^_svfprintf_r$|^_vfprintf_r$|^__(multiply|lshift|b2d|d2b|pow5mult|mdiff|ulp|i2b)$|^_B(alloc|free)$|^quorem$/,
    );
    const pfSize = pf.reduce((a, f) => a + f.size, 0);
    if (pf.some((f) => /^_printf_float$|^_dtoa_r$/.test(f.name)) && pfSize >= 1024)
      out.push({
        rule: 'size-printf-float',
        kind: 'rozmiar',
        impact: pfSize > 0.1 * A.text ? 'duży' : 'średni',
        title: `printf z obsługą float: ${KB(pfSize)} flash`,
        why: `Do programu trafiło formatowanie liczb zmiennoprzecinkowych (<code>_printf_float</code>, <code>_dtoa_r</code> i funkcje dużych liczb, ${KB(pfSize)}, ${pctS(pfSize / A.text)} kodu). Jeśli nie potrzebujesz <code>%f</code>, usuń <code>-u _printf_float</code> z flag linkera. Jeśli potrzebujesz, wypisuj liczby jako stałoprzecinkowe (np. <code>printf("%d.%03d", x / 1000, x % 1000)</code>): wtedy cała ta część znika.`,
        fn: pf[0].name,
        addr: pf[0].addr,
        path: pf[0].path,
        line: pf[0].line,
        cost: pfSize,
      });
    const sd = A.fns.filter((f) => f.cat === 'lib' && (SOFT_D.test(f.name) || f.aliases.some((a) => SOFT_D.test(a))));
    const sdSize = sd.reduce((a, f) => a + f.size, 0);
    if (sdSize >= 1024) {
      const users = A.fns.filter((f) => userish(f) && f.calls.some((c) => sd.some((d) => d.addr === c.target)));
      out.push({
        rule: 'size-soft-double',
        kind: 'rozmiar',
        impact: 'średni',
        title: `Biblioteka double: ${KB(sdSize)} flash`,
        why: `Program zawiera ${sd.length} funkcji arytmetyki double liczonej programowo (${esc(
          sd
            .slice(0, 4)
            .map((f) => f.name)
            .join(', '),
        )}…).${
          users.length
            ? ` Wywołuje je Twój kod: <code>${esc(
                users
                  .slice(0, 5)
                  .map((f) => f.name)
                  .join(', '),
              )}</code>.`
            : ' Wywołuje je np. printf z %f albo funkcje matematyczne bez sufiksu f.'
        } Stałe z <code>f</code> i funkcje <code>…f()</code> zwykle usuwają ją w całości.`,
        // point at the first call from user code, not at the function's opening brace
        ...(users.length
          ? where(users[0], users[0].calls.find((c) => sd.some((d) => d.addr === c.target)).addr)
          : { fn: sd[0].name, addr: sd[0].addr, path: sd[0].path, line: sd[0].line }),
        cost: sdSize,
      });
    }
    const ramTabs = elf.objects
      .filter(
        (o) =>
          o.size >= 128 &&
          !/^_/.test(o.name) &&
          !(o.file && classifyPath(o.file) && classifyPath(o.file).cat !== 'user') &&
          elf.byName[o.section] &&
          elf.byName[o.section].type !== 8 &&
          elf.byName[o.section].flags & ELF.SHF_WRITE,
      )
      .sort((a, b) => b.size - a.size);
    const harnessElf = A.fns.some((f) => f.cat === 'harness');
    if (ramTabs.length && !harnessElf) {
      const tot = ramTabs.reduce((a, o) => a + o.size, 0);
      out.push({
        rule: 'size-ram-tables',
        kind: 'RAM',
        impact: tot >= 1024 ? 'średni' : 'mały',
        title: `Zainicjalizowane tablice w RAM: ${KB(tot)}`,
        why: `${ramTabs
          .slice(0, 5)
          .map((o) => `<code>${esc(o.name)}</code> (${KB(o.size)})`)
          .join(
            ', ',
          )}${ramTabs.length > 5 ? ' i inne' : ''} leżą w <code>.data</code>: zajmują RAM i drugi raz flash (kopia wartości startowych, kopiowana przy starcie). Jeśli program ich nie zmienia, dodaj <code>const</code>: zostaną tylko we flashu.`,
        fn: '',
        addr: ramTabs[0].addr,
        path: '',
        line: 0,
        cost: tot,
      });
    }
    const hal = A.cats.hal;
    if (hal.size >= 8192 && hal.size >= 0.4 * A.text) {
      const big = A.fns.filter((f) => f.cat === 'hal').sort((a, b) => b.size - a.size);
      out.push({
        rule: 'size-hal',
        kind: 'rozmiar',
        impact: 'mały',
        title: `HAL to ${pctS(hal.size / A.text)} kodu (${KB(hal.size)})`,
        why: `Największe: ${big
          .slice(0, 4)
          .map((f) => `<code>${esc(f.name)}</code> ${KB(f.size)}`)
          .join(
            ', ',
          )}. Wyłącz nieużywane moduły w <code>stm32xx_hal_conf.h</code> (<code>HAL_…_MODULE_ENABLED</code>), kompiluj sterowniki z <code>-Os</code>, a w prostych peryferiach rozważ LL.`,
        fn: big[0].name,
        addr: big[0].addr,
        path: big[0].path,
        line: big[0].line,
        cost: hal.size,
      });
    }
    const rank = { duży: 0, średni: 1, mały: 2, info: 3 };
    out.sort((a, b) => rank[a.impact] - rank[b.impact] || b.cost - a.cost);
    // one card per rule and place: loops nested in each other report the same instruction
    const seen = new Set();
    return out.filter((s) => {
      const k = s.rule + '|' + s.fn + '|' + s.line;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  function uniq(a) {
    return [...new Set(a)];
  }
  function esc(s) {
    return String(s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  }
  function fmt1(x) {
    return (Math.round(x * 10) / 10).toString().replace('.', ',');
  }
  function pctS(x) {
    return (100 * x).toFixed(x < 0.1 ? 1 : 0).replace('.', ',') + '%';
  }

  // ================================================================ rdzeń z ELF
  // [Tag_CPU_name, name, timing model, exact, why the model is the nearest one]. Cores without their own model map to
  // the closest one and say so; models for more cores will come later.
  const CPUS = [
    [/^cortex-m0(\+|plus)$/, 'Cortex-M0+', 'm0p', true],
    [/^cortex-m0$/, 'Cortex-M0', 'm0', true],
    [/^cortex-m1$/, 'Cortex-M1', 'm0', false, 'ten sam zestaw instrukcji (Armv6-M), M1 to rdzeń do układów FPGA'],
    [/^cortex-m3$/, 'Cortex-M3', 'm3', true],
    [/^cortex-m4$/, 'Cortex-M4', 'm4', true],
    [/^cortex-m7$/, 'Cortex-M7', 'm7', true],
    [
      /^cortex-m23$/,
      'Cortex-M23',
      'm0p',
      false,
      'Armv8-M Baseline z krótkim potokiem jak w M0+; model M0+ nie zna sprzętowego dzielenia M23',
    ],
    [/^cortex-m33$/, 'Cortex-M33', 'm33', true],
    [
      /^cortex-m35p$/,
      'Cortex-M35P',
      'm33',
      false,
      'M35P to M33 z ochroną przed atakami fizycznymi i tym samym potokiem',
    ],
    [/^star-mc1$/, 'STAR-MC1', 'm33', false, 'Armv8-M Mainline z potokiem podobnym do M33'],
    [
      /^cortex-m52$/,
      'Cortex-M52',
      'm55',
      false,
      'mały rdzeń Armv8.1-M z Helium i pętlami LE jak M55, ale z węższą ścieżką danych: instrukcje wektorowe mogą trwać dłużej niż w modelu',
    ],
    [/^cortex-m55$/, 'Cortex-M55', 'm55', true],
    [
      /^cortex-m85$/,
      'Cortex-M85',
      'm7',
      false,
      'następca M7: wydaje do dwóch instrukcji na cykl i przewiduje skoki, więc w kodzie skalarnym najbliższy jest model M7',
    ],
  ];
  const ARCH_FALLBACK = {
    'v6-M': ['m0', 'Armv6-M (M0, M0+ albo M1)'],
    'v6S-M': ['m0', 'Armv6-M (M0, M0+ albo M1)'],
    v7: ['m3', 'Armv7-M (Cortex-M3)'],
    'v7E-M': ['m4', 'Armv7E-M (M4 albo M7)'],
    'v8-M.base': ['m0p', 'Armv8-M Baseline (Cortex-M23)'],
    'v8-M.main': ['m33', 'Armv8-M Mainline (M33, M35P)'],
    'v8.1-M.main': ['m55', 'Armv8.1-M Mainline (M52, M55, M85)'],
  };
  const ARCH_LABEL = {
    'v6-M': 'Armv6-M',
    'v6S-M': 'Armv6S-M',
    v7: 'Armv7-M',
    'v7E-M': 'Armv7E-M',
    'v8-M.base': 'Armv8-M Baseline',
    'v8-M.main': 'Armv8-M Mainline',
    'v8.1-M.main': 'Armv8.1-M Mainline',
  };

  /** The CPU the ELF was built for (from .ARM.attributes) and the timing model that stands in for it.
   *  exact: the model is this core; false: the nearest model (with why); null: the ELF does not say. */
  function detectCore(elf, fallback) {
    const at = (elf && elf.attrs) || {};
    const raw = String(at.cpu || '');
    const cpu = raw.toLowerCase().replace(/\.(no_?fp|fp|dp|sp|no_?dsp|mve)\b.*$/, '');
    const feats = [];
    if (ARCH_LABEL[at.arch]) feats.push(ARCH_LABEL[at.arch]);
    if (at.fp >= 7) feats.push(at.fpUse === 1 ? 'FPU FPv5, tylko float' : 'FPU FPv5 z double');
    else if (at.fp >= 5) feats.push(at.fpUse === 1 ? 'FPU FPv4-SP' : 'FPU VFPv4');
    else if (at.fp > 0) feats.push('FPU VFP');
    else if (at.arch) feats.push('bez FPU');
    if (at.fp > 0 && at.vfpArgs !== 1) feats.push('ABI softfp');
    if (at.dsp || at.arch === 'v7E-M') feats.push('DSP');
    if (at.mve) feats.push(at.mve === 2 ? 'Helium (MVE, liczby całkowite i float)' : 'Helium (MVE, liczby całkowite)');
    const res = {
      raw,
      name: '',
      arch: at.arch || '',
      feats,
      model: '',
      exact: null,
      why: '',
      limits: [],
      mve: at.mve || 0,
    };
    const hit = CPUS.find((c) => c[0].test(cpu));
    if (hit) {
      res.name = hit[1];
      res.model = hit[2];
      res.exact = hit[3];
      res.why = hit[4] || '';
    } else if (at.profile && at.profile !== 'M') {
      res.name = raw || 'rdzeń profilu ' + at.profile;
      res.model = fallback || 'm4';
      res.exact = false;
      res.why =
        'to nie jest Cortex-M (profil ' + at.profile + '): ani model cykli, ani emulator nie obsługują tego rdzenia';
    } else if (ARCH_FALLBACK[at.arch]) {
      const [m, which] = ARCH_FALLBACK[at.arch];
      res.name = raw && !/^\d/.test(raw) ? raw : which;
      res.model = m;
      res.exact = false;
      res.why = 'ELF podaje tylko architekturę ' + which + ', bez nazwy rdzenia';
    } else {
      res.model = fallback || 'm4';
      res.why = 'ELF nie zapisał rdzenia (brak sekcji .ARM.attributes)';
    }
    const M = TM.CORES[res.model];
    if (at.arch === 'v8.1-M.main' && !(M && M.m55)) {
      res.limits.push('pętle sprzętowe (DLS/WLS/LE) liczę jak zwykłe skoki');
      if (at.mve) res.limits.push('instrukcje Helium (MVE) liczę w przybliżeniu: ten model nie ma potoku wektorowego');
    }
    if (M && at.fp >= 7 && at.fpUse !== 1 && !M.hasDP) res.limits.push('działania double na FPU liczę jak float');
    return res;
  }
  /** Timing model id for the ELF's CPU; see detectCore. */
  function coreIdFor(elf, fallback) {
    return detectCore(elf, fallback).model;
  }

  // ================================================================ źródła
  /** Best source text for a DWARF path: exact path, else the longest matching path suffix (at least the file name). */
  function findSource(pool, path) {
    if (!pool || !path) return null;
    const p = normPath(path);
    if (pool.has(p)) return { key: p, text: pool.get(p) };
    const parts = p.split('/').filter(Boolean);
    let best = null,
      score = 0;
    for (const [k, text] of pool) {
      const kp = normPath(k).split('/').filter(Boolean);
      let s = 0;
      while (s < kp.length && s < parts.length && kp[kp.length - 1 - s] === parts[parts.length - 1 - s]) s++;
      if (s > score) {
        score = s;
        best = { key: k, text };
      }
    }
    return best;
  }

  CL.ElfAn = {
    CATS,
    CAT,
    classify,
    classifyPath,
    classifyName,
    producerInfo,
    analyze,
    cfg,
    disasmFn,
    context,
    coreIdFor,
    detectCore,
    findSource,
    normPath,
    baseFile,
    overrideKey,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
