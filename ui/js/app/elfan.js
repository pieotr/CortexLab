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
      // stand-ins for compiler-rt and the C library in CortexLab's clang builds (clang ships neither): the program
      // needs them as a GCC build needs libgcc and newlib, so they are library code, not the test harness
      re: /(^|\/)cl_(libc_min|softfloat_min)\.c$/,
      cat: 'lib',
      sub: 'rt',
      why: 'runtime CortexLab dla clang (zamiast compiler-rt i biblioteki C)',
    },
    {
      re: /(^|\/)runtime\/(clang\/)?cl_[^/]*$|(^|\/)cl_(harness|startup|main)\.c$/,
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
      // Zephyr: the kernel and its subsystems, not an application inside the tree (zephyr/samples/…/src/main.c)
      re: /middlewares?\/|freertos|threadx|azure_rtos|\/lwip|fatfs|usb_device|usb_host|stm32_usb|tinyusb|mbedtls|littlefs|\/rtos\/|cmsis_os|zephyr\/(kernel|arch|drivers|subsys|lib|soc|boards|include|modules)\//,
      cat: 'mw',
      why: 'RTOS albo middleware',
    },
    {
      // pico-sdk runtime: soft float/double, division, 64-bit and memory helpers in place of libgcc and newlib
      re: /pico-sdk\/(sdk\/[^/]+\/)?src\/rp2_common\/pico_(float|double|divider|int64_ops|mem_ops|bit_ops)\//,
      cat: 'lib',
      sub: 'rt',
      why: 'runtime pico-sdk (zamiast libgcc)',
    },
    {
      // C start-up code of the toolchain (crt0, crti/crtn, crtstuff: __do_global_dtors_aux, frame_dummy)
      re: /(^|\/)(crtstuff\.c|crt0\.c|crt[01in]\.s|crt(begin|end)\w*\.o|crt[01in]\.o)$/,
      cat: 'lib',
      sub: 'rt',
      why: 'kod startowy biblioteki C (crt0, crtstuff)',
    },
    {
      re: /(^|\/)(syscalls|sysmem)\.c$|\/drivers\/|_hal_driver|stm32\w*_(hal|ll)(_\w+)?\.[ch]$|\/cmsis\/|(^|\/)system_\w+\.c$|(^|\/)startup_[\w.-]+\.[sc]$|(^|\/)(core_cm\w*|cmsis_(gcc|armclang|compiler|version))\.h$|(^|\/)(fsl_|nrfx_|nrf_|em_|sl_)\w*\.c$/,
      cat: 'hal',
      why: 'sterowniki producenta, CMSIS albo pliki startowe',
    },
    {
      // SDKs and frameworks: pico-sdk (also ~/.pico-sdk/sdk/<wersja>), PlatformIO packages (not the toolchain),
      // the Arduino core
      re: /pico-sdk\/(sdk\/[^/]+\/)?(src|lib)\/|\.platformio\/packages\/(?!toolchain-)|(^|\/)cores\/arduino\//,
      cat: 'hal',
      why: 'SDK producenta albo framework (pico-sdk, PlatformIO, rdzeń Arduino)',
    },
    {
      re: /libgcc|compiler-rt|\/gcc\/config\/|lib1funcs|ieee754-[sd]f\.s$|bpabi/,
      cat: 'lib',
      sub: 'rt',
      why: 'runtime kompilatora (libgcc)',
    },
    {
      // folders of the library sources (newlib-cygwin/newlib/libc/…); a user file such as t_newlib.c is not one
      re: /newlib[^/]*\/|picolibc[^/]*\/|(^|\/)newlib_lock_glue\.c$|\/libc\/|\/libm\/|\/musl\//,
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
      '|__assert(_func)?|_fwalk\\w*|__cvt|__exponent|__multadd|sbrk_aligned|cleanup_stdio|_?mbtowc|_?wctomb|_(sbrk|write|read|close|lseek|fstat|getpid|kill|open|times|unlink|gettimeofday|isatty|link|stat|wait|fork|execve)|isatty|sbrk|_mprec_log10|_init_signal\\w*|__sigtramp\\w*|_?sysconf|__register_exitproc)$',
  );
  const NAME_RULES = [
    { re: /^_?arm_\w+/, cat: 'dsp', why: 'nazwa funkcji CMSIS-DSP (arm_…)' },
    { re: /^(stage|merge)_rfft_f(16|32|64)$/, cat: 'dsp', why: 'funkcja pomocnicza CMSIS-DSP (rfft)' },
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
    {
      re: /^(__do_global_(c|d)tors_aux|frame_dummy|(de)?register_tm_clones|_mainCRTStartup|_stack_init)$/,
      cat: 'lib',
      sub: 'rt',
      why: 'kod startowy biblioteki C (crt0, crtstuff)',
    },
    { re: LIBC_RE, cat: 'lib', sub: 'libc', why: 'nazwa funkcji biblioteki C' },
  ];

  /** Path with forward slashes and without "./" segments: the demo ELFs hide the build folder behind "./././." of
   *  the same length, which the lists would show as "./app.c" ("./././/x" is the relative path "x"). */
  function normPath(p) {
    return String(p || '')
      .replace(/\\/g, '/')
      .replace(/^(?:\.\/)+\/*/, '')
      .replace(/\/(?:\.\/)+/g, '/');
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

  /** Source line of a function's own entry. Several rows of the line table can share the entry address when the
   *  compiler scheduled inlined code (with -O2 and LTO: code of another file, e.g. main() inlined into Reset_Handler)
   *  into the first instruction; the first of them is the function's own opening line. */
  function entryLine(elf, addr) {
    const L = ELF.lineRows(elf);
    if (!L || !L.length) return null;
    const A = L.addr;
    let lo = 0,
      hi = L.length - 1,
      at = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (A[m] >= addr) {
        if (A[m] === addr) at = m;
        hi = m - 1;
      } else lo = m + 1;
    }
    if (at < 0) return ELF.lineFor(elf, addr);
    // rows that still belong to the previous function: its unit's sequence ends here, or GCC repeats its last line
    // at the end address (with LTO the next function follows in the same sequence)
    const rows = [];
    for (let k = at; k < L.length && A[k] === addr; k++) rows.push(L.row(k));
    const ended = new Set(rows.filter((r) => r[1] < 0).map((r) => r[3]));
    const prev = at > 0 ? L.row(at - 1) : null;
    const tail = (x) => ended.has(x[3]) || (prev && x[1] === prev[1] && x[2] === prev[2] && x[3] === prev[3]);
    const r = rows.find((x) => x[1] >= 0 && !tail(x)) || rows.find((x) => x[1] >= 0);
    if (!r) return ELF.lineFor(elf, addr);
    return { file: elf.lineFiles[r[1]] || '?', line: r[2], unit: r[3] };
  }

  /** Index of the first row at or above addr (L.length when there is none). */
  function lineFrom(L, addr) {
    let lo = 0,
      hi = L.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (L.addr[m] < addr) lo = m + 1;
      else hi = m;
    }
    return lo;
  }
  /** A function is defined in the own source of its compile unit or in a header. A row of another .c file at its entry
   *  is code inlined across units (LTO; clang keeps one unit per source), so the first row of the function in the
   *  unit's own source names its file. */
  function ownRow(elf, fn, lf) {
    const SRC = /\.(c|cc|cpp|cxx)$/i;
    const src = ELF.unitSource(elf, lf.unit);
    if (!src || !SRC.test(src) || !SRC.test(lf.file) || baseFile(src) === baseFile(lf.file)) return lf;
    const own = baseFile(src);
    // the first row of the function (rows are in address order) in that file
    const L = ELF.lineRows(elf);
    let r = null;
    if (L)
      for (let k = Math.max(0, lineFrom(L, fn.addr)); k < L.length && L.addr[k] < fn.addr + fn.size; k++)
        if (
          L.addr[k] >= fn.addr &&
          L.file[k] >= 0 &&
          L.unit[k] === lf.unit &&
          baseFile(elf.lineFiles[L.file[k]] || '') === own
        ) {
          r = L.row(k);
          break;
        }
    return r ? { file: elf.lineFiles[r[1]], line: r[2], unit: r[3] } : { file: src, line: 0, unit: lf.unit };
  }

  /** Category, source and build options of every function. overrides: {path or 'fn:name' → category id} */
  function classify(elf, overrides) {
    overrides = overrides || {};
    const harness = elf.symbols.some((s) => s.name === 'cl_exit' || s.name === 'cl_run_tests');
    const hasDebug = !!(elf.lines && elf.lines.length);
    // names and the two neighbouring files are kept beside the records: a property removed with delete would turn
    // every record into a slow dictionary object (~1.5 kB each)
    const allNames = elf.funcs.map((fn) => [fn.name].concat(fn.aliases || []));
    const between = new Map();
    const out = elf.funcs.map((fn, i) => {
      const e = entryLine(elf, fn.addr);
      const lf = e ? ownRow(elf, fn, e) : null;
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
      return info;
    });
    // FreeRTOS kernel files have generic names (tasks.c, list.c, port.c): trust them only in an ELF with FreeRTOS
    const rtos = elf.symbols.some((s) => s.name === 'vTaskStartScheduler' || s.name === 'xTaskCreateStatic');
    const fileCat = (f) =>
      classifyPath(f) ||
      (rtos && FREERTOS_FILE.test(f.toLowerCase()) ? { cat: 'mw', sub: '', why: 'plik jądra FreeRTOS' } : null);
    const userFile = (f) => !!f && /\.(c|cc|cpp|cxx)$/i.test(f) && !fileCat(f);
    inferFiles(out, userFile, allNames, between);
    for (const info of out) {
      const { path, fn } = info;
      const names = allNames[info.i],
        userBetween = between.get(info);
      const ownFile = userFile(info.objFile) || !!userBetween;
      const from = userBetween
        ? `bez informacji debug; leży między funkcjami z Twoich plików ${userBetween.join(' i ')}`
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
  function inferFiles(out, userFile, names, between) {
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
          between.delete(f);
        } else if (guesses) return;
        else if (a && names[f.i].some((n) => matches(n, a))) {
          f.objFile = a;
          f.objGuess = 'name';
        } else if (b && names[f.i].some((n) => matches(n, b))) {
          f.objFile = b;
          f.objGuess = 'name';
        } else if (userFile(a) && userFile(b)) between.set(f, [a, b]);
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
  /** What the analyses of one ELF share: its memory image and the decoded instructions (cache: address →
   *  instruction; pool: texts and register lists shared by the instructions, ops: parsed operands by text). */
  function context(elf) {
    if (elf._an) return elf._an;
    const { mem } = CL.Machine.buildMemory(elf);
    // also at the run address of sections copied to RAM at start-up: functions in .data (.RamFunc) or ITCM
    CL.Machine.loadSegments(elf, mem, true);
    return (elf._an = { elf, mem, cache: new Map(), pool: T.sharePool(), ops: new Map() });
  }
  function disasmFn(ctx, fn) {
    let list = [];
    for (const [s, e] of ELF.codeRanges(ctx.elf, fn.addr, fn.addr + fn.size)) {
      try {
        list = list.concat(T.disasm(ctx.mem, s, e, ctx.cache, undefined, ctx.pool));
      } catch (err) {
        /* data or unsupported encoding: skip the range */
      }
    }
    // a BL to a place inside the same function is a long jump (Armv6-M code beyond the reach of B), not a call
    const lo = fn.addr >>> 0,
      hi = (fn.addr + fn.size) >>> 0;
    return list.map((ins) =>
      ins.br === 'bl' && ins.target >>> 0 > lo && ins.target >>> 0 < hi
        ? Object.assign({}, ins, { br: 'b', far: 1 })
        : ins,
    );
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

  /** Targets of a jump table of 32-bit addresses: gcc -O0 on Armv7-M (adr rB, table; ldr pc, [rB, rI, lsl #2]) and
   *  Armv6-M code (ldr rT, [rB, rI]; mov pc, rT, the table address from adr, a literal or a register copy). The
   *  table ends at the first word that is not an address inside the function or where the first target begins. */
  function ldrTableTargets(ctx, list, i, lo, hi) {
    const ins = list[i];
    const rn = (t) => (/^r\d+$/.test(t) ? +t.slice(1) : -1);
    let want = -1,
      j = i - 1;
    const m = /^pc, \[(r\d+), r\d+(, lsl #2)?\]$/.exec(ins.ops || '');
    const ad = /^add$/.test(ins.mn) && /^pc, (r\d+)$/.exec(ins.ops || '');
    if (ad) return relTableTargets(ctx, list, i, ad[1], lo, hi);
    let alt = -1; // the other operand of adds rA, rI, rB (either one may hold the table address)
    if (m) want = rn(m[1]);
    else {
      // mov pc, rT / add pc, rT: rT loaded from [rB, rI] just before, or (GCC -O0 on Armv6-M) from [rA] with
      // adds rA, rI, rB in front of it
      const t = /^pc, (r\d+)$/.exec(ins.ops || '');
      if (!t) return [];
      for (; j >= Math.max(0, i - 3); j--) {
        const l = new RegExp('^' + t[1] + ', \\[(r\\d+)(, r\\d+|, #0)?\\]$').exec(list[j].ops || '');
        if (!/^ldr(\.w)?$/.test(list[j].mn) || !l) continue;
        if (l[2] && l[2] !== ', #0') want = rn(l[1]);
        else {
          const a = j >= 1 && new RegExp(`^${l[1]}, (r\\d+), (r\\d+)$`).exec(list[j - 1].ops || '');
          if (!a || !/^adds?$/.test(list[j - 1].mn)) break;
          [want, alt] = [rn(a[1]), rn(a[2])];
          j--;
        }
        j--;
        break;
      }
      if (want < 0) return [];
    }
    // where the table address comes from: adr, a literal, or a copy of another register
    const baseOf = (want, j) => {
      for (let k = 0; j >= 0 && k < 64; j--, k++) {
        const x = list[j];
        if (!(x.wi || []).includes(want)) continue;
        const ops = (x.ops || '').split(', ');
        if (rn(ops[0]) !== want) break;
        if (/^adr/.test(x.mn) && /^0x[0-9a-f]+$/.test(ops[1] || '')) return parseInt(ops[1]);
        if (/^ldr(\.w)?$/.test(x.mn) && x.lit >= 0)
          try {
            return ctx.mem.r32(x.lit) >>> 0;
          } catch (e) {
            /* literal outside the image */
          }
        else if (/^movs?$/.test(x.mn) && rn(ops[1]) >= 0) {
          want = rn(ops[1]);
          continue;
        }
        break;
      }
      return -1;
    };
    let base = baseOf(want, j);
    if (base < 0 && alt >= 0) base = baseOf(alt, j);
    const out = [];
    if (base < 0) return out;
    let minT = hi;
    for (let k = 0; k < 256; k++) {
      const pos = base + 4 * k;
      if (pos >= lo && pos < hi && pos >= minT) break;
      let v;
      try {
        v = ctx.mem.r32(pos) >>> 0;
      } catch (e) {
        break;
      }
      const t = (v & ~1) >>> 0;
      // ldr pc needs the Thumb bit; mov pc ignores it
      if ((m && !(v & 1)) || t < lo || t >= hi) break;
      out.push(t);
      minT = Math.min(minT, t);
    }
    return out;
  }

  /** Targets of a table of offsets added to pc (clang on Armv6-M): add rT, pc; ldrb/ldrh rT, [rT, #k];
   *  lsls rT, rT, #1; add pc, rT. The table lies inside the function and ends where the first target begins. */
  function relTableTargets(ctx, list, i, r, lo, hi) {
    const at = (j, re) => j >= 0 && re.test(list[j].mn + ' ' + (list[j].ops || ''));
    if (!at(i - 1, new RegExp(`^lsls ${r}, ${r}, #1$`))) return [];
    const ld =
      i >= 2 && new RegExp(`^ldr(b|h) ${r}, \\[${r}, #(\\d+)\\]$`).exec(list[i - 2].mn + ' ' + (list[i - 2].ops || ''));
    if (!ld) return [];
    let j = i - 3;
    while (j >= i - 5 && !at(j, new RegExp(`^add ${r}, pc$`))) j--;
    if (j < i - 5 || j < 0) return [];
    const base = (list[j].addr + 4 + +ld[2]) >>> 0,
      half = ld[1] === 'h',
      from = (ins) => (ins.addr + 4) >>> 0;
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
      const t = (from(list[i]) + 2 * v) >>> 0;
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
      else if ((ins.br === 'ldrpc' || ins.br === 'bx') && !isCond(ins)) ts = ldrTableTargets(ctx, list, i, lo, hi);
      else if ((ins.br === 'b' || ins.br === 'cb') && ins.target >= lo && ins.target < hi) ts = [ins.target];
      if (ins.br === 'tb' || ((ins.br === 'ldrpc' || ins.br === 'bx') && ts.length)) tbl.set(i, ts);
      for (const t of ts) if (idx.has(t)) lead[idx.get(t)] = 1;
    });
    const blocks = [];
    const blockOf = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      if (lead[i] || !blocks.length)
        blocks.push({ id: blocks.length, s: i, e: i + 1, succ: [], pred: [], exit: false });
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
      else if (L.br === 'tb' || tbl.has(b.e - 1)) (tbl.get(b.e - 1) || []).forEach((t) => add(bAt(t)));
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
    // loops: back edges (target dominates source). The edge may point forward: a loop entered with a jump into the
    // middle of its body (the condition placed after the first statements) closes with a fall-through into its head.
    // A retreating edge into a block that does not dominate it is a loop only if the target can reach the source
    // again within one iteration of the enclosing loops (irreducible flow): a jump back to a shared epilogue, or from
    // a block that -Os moved to the end of the function back into the middle of the loop body, is not.
    const back = new Set();
    for (const b of blocks) for (const h of b.succ) if (dominates(h, b.id)) back.add(b.id + '>' + h);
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
        if (!back.has(b.id + '>' + h) && h > b.id) continue;
        const body = new Set([h]);
        if (back.has(b.id + '>' + h)) {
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
      // a loop entered with a jump to its condition placed after the body (GCC -O0) has that condition as its head,
      // which runs once more than the body: an iteration starts at the block the condition jumps back to, so that
      // block marks the loop and counts its iterations
      let top = L.head;
      const hs = blocks[L.head].succ;
      if (L.latches.some((b) => b < L.head) && hs.some((s) => !L.body.has(s))) {
        const inside = hs.filter((s) => L.body.has(s));
        if (inside.length === 1) top = inside[0];
      }
      L.addr = list[blocks[top].s].addr;
      // a conditional branch whose both successors stay in the loop is an if/else inside the body
      const ifb = L.blocks.filter((k) => {
        const s = blocks[k].succ;
        return s.length === 2 && s.every((t) => L.body.has(t)) && !L.latches.includes(k);
      });
      L.ifs = ifb.length;
      L.ifBranches = ifb.map((k) => list[blocks[k].e - 1]);
      L.ins = L.ins.slice();
    }
    // arrays filled by push keep spare room (~70 B each): exact copies, the graph stays with the analysis
    for (const b of blocks) {
      b.succ = b.succ.slice();
      b.pred = b.pred.slice();
    }
    return { blocks, blockOf, loops, depth, idom, rpo, pos };
  }

  // ================================================================ szacunek statyczny jednego wywołania
  // Without running the program:
  //  1. values of registers and stack slots as expression trees over the unknown inputs, one forward pass in reverse
  //     postorder; at a loop entry everything the loop writes becomes "value at the start of the iteration";
  //  2. trip count of each loop from its exit test: the induction variable (step per iteration), its value at the
  //     loop entry and the bound, evaluated with every unknown size (argument, value loaded before the loop) equal to
  //     N and pointers pointing to separate buffers. An unrolled or vectorised loop then runs N/4 or N/8 times, the
  //     remainder loop N mod 4 times, a loop with constant bounds its constant number of times. Of several exit tests
  //     the one that fires first counts. When no exit test can be followed (data-dependent exit, unknown
  //     instruction), the loop is counted as one pass through its body and marked 'unknown';
  //  3. expected executions of every block: a branch whose condition is known for this N goes one way, a condition on
  //     the loop counter by the share of iterations where it holds, other branches 50/50;
  //  4. cycles per instruction: code outside loops with a fresh pipeline, loops in the steady state (three simulated
  //     iterations along the most likely path); the extra cost of the first iteration (LE, a cold branch predictor,
  //     pipeline fill) is added once per loop entry.
  const RNAME = { sp: 13, lr: 14, pc: 15 };
  const regOf = (t) => {
    const m = /^r(\d{1,2})$/.exec(t);
    return m ? +m[1] : t in RNAME ? RNAME[t] : -1;
  };
  const immOf = (t) => {
    const m = /^#(-?(?:0x[0-9a-f]+|\d+))$/i.exec(t);
    return m ? parseInt(m[1]) | 0 : null;
  };
  function splitOps(s) {
    const out = [];
    let depth = 0,
      cur = '';
    for (const ch of s) {
      if (ch === '[' || ch === '{') depth++;
      else if (ch === ']' || ch === '}') depth--;
      if (ch === ',' && depth === 0) {
        out.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  function regList(t) {
    const out = [];
    for (const p of t.replace(/[{}]/g, '').split(',')) {
      const m = /^([rsdq])(\d+)(?:-[rsdq](\d+))?$/.exec(p.trim());
      if (m) for (let i = +m[2]; i <= +(m[3] || m[2]); i++) out.push(m[1] === 'r' ? i : m[1]);
      else if (regOf(p.trim()) >= 0) out.push(regOf(p.trim()));
    }
    return out;
  }
  /** Operands of an instruction from its text (cached on the decoded instruction; with pool, a Map text → operands,
   *  instructions with the same text share one frozen copy: a large program repeats most operand texts). */
  function parseOps(ins, pool) {
    if (ins._sx) return ins._sx;
    if (!pool) return (ins._sx = opsOf(ins.ops || ''));
    let out = pool.get(ins.ops);
    if (!out) {
      out = opsOf(ins.ops || '');
      for (const o of out) {
        if (o.list) Object.freeze(o.list);
        Object.freeze(o);
      }
      pool.set(ins.ops, Object.freeze(out));
    }
    return (ins._sx = out);
  }
  function opsOf(text) {
    const out = [];
    for (const t of splitOps(text)) {
      const sh = /^(lsl|lsr|asr|ror) #(\d+)$/.exec(t);
      if ((sh || t === 'rrx') && out.length) {
        out[out.length - 1].sh = sh ? sh[1] : 'ror';
        out[out.length - 1].sa = sh ? +sh[2] : 1;
        continue;
      }
      if (t[0] === '[') {
        const inner = t.replace(/^\[|\]!?$/g, '').split(',');
        const m = { mem: true, base: regOf(inner[0].trim()), imm: 0, idx: -1, ish: 0, pre: /\]!$/.test(t) };
        for (const p of inner.slice(1).map((x) => x.trim())) {
          const iv = immOf(p);
          const s = /^lsl #(\d+)$/.exec(p);
          if (iv !== null) m.imm = iv;
          else if (regOf(p) >= 0) m.idx = regOf(p);
          else if (s) m.ish = +s[1];
          else m.bad = true;
        }
        out.push(m);
      } else if (t[0] === '{') out.push({ list: regList(t) });
      else if (regOf(t.replace(/!$/, '')) >= 0) out.push({ reg: regOf(t.replace(/!$/, '')), wb: /!$/.test(t) });
      else if (immOf(t) !== null) out.push({ imm: immOf(t) });
      else out.push({ other: t });
    }
    return out;
  }

  // expression trees: {o:'c', v} constant, {o:'s', s} symbol, {o: op, a, b}; null = unknown
  const BIN = {
    add: (a, b) => a + b,
    sub: (a, b) => a - b,
    mul: (a, b) => Math.imul(a, b),
    and: (a, b) => a & b,
    orr: (a, b) => a | b,
    eor: (a, b) => a ^ b,
    bic: (a, b) => a & ~b,
    lsl: (a, b) => ((b & 255) >= 32 ? 0 : a << (b & 255)),
    lsr: (a, b) => ((b & 255) >= 32 ? 0 : a >>> (b & 255)),
    asr: (a, b) => a >> Math.min(b & 255, 31),
    udiv: (a, b) => (b >>> 0 ? Math.floor((a >>> 0) / (b >>> 0)) : 0),
    sdiv: (a, b) => (b | 0 ? Math.trunc((a | 0) / (b | 0)) : 0),
  };
  const K = (v) => ({ o: 'c', n: 1, v: v | 0 });
  function tn(o, a, b) {
    if (!a || !b) return null;
    if (a.o === 'c' && b.o === 'c') return K(BIN[o](a.v, b.v));
    if (b.o === 'c' && b.v === 0 && /^(add|sub|lsl|lsr|asr|orr|eor|bic)$/.test(o)) return a;
    if (a.o === 'c' && a.v === 0 && (o === 'add' || o === 'orr' || o === 'eor')) return b;
    if ((o === 'add' || o === 'sub') && b.o === 'c' && (a.o === 'add' || a.o === 'sub') && a.b.o === 'c')
      return tn('add', a.a, K((a.o === 'add' ? a.b.v : -a.b.v) + (o === 'add' ? b.v : -b.v)));
    const n = a.n + b.n + 1;
    if (n > 48) return null;
    const t = { o, a, b, n };
    if ((o === 'add' || o === 'sub') && b.o !== 'c') {
      // (p + 64) - p: the symbols cancel
      const l = lin(t);
      if (l && !l.t.size) return K(l.c);
    }
    return t;
  }
  function tkey(t) {
    if (!t) return '?';
    if (t.k === undefined)
      t.k =
        t.o === 'c'
          ? '#' + t.v
          : t.o === 's'
            ? '$' + t.s.id
            : t.o === 'sel'
              ? `(sel ${t.cc} ${t.F.o} ${tkey(t.F.a)} ${tkey(t.F.b)} ${tkey(t.a)} ${tkey(t.b)})`
              : '(' + t.o + ' ' + tkey(t.a) + ' ' + tkey(t.b) + ')';
    return t.k;
  }
  /** Linear form {c, t: Map(symbol → coefficient)} of a tree, or null. */
  function lin(t) {
    if (!t) return null;
    if (t.o === 'c') return { c: t.v, t: new Map() };
    if (t.o === 's') return { c: 0, t: new Map([[t.s, 1]]) };
    if (t.o === 'add' || t.o === 'sub') {
      const a = lin(t.a),
        b = lin(t.b);
      if (!a || !b) return null;
      const sg = t.o === 'add' ? 1 : -1;
      const m = new Map(a.t);
      for (const [s, k] of b.t) m.set(s, (m.get(s) || 0) + sg * k);
      for (const [s, k] of m) if (!k) m.delete(s);
      return { c: a.c + sg * b.c, t: m };
    }
    if ((t.o === 'mul' || t.o === 'lsl') && t.b.o === 'c') {
      const a = lin(t.a);
      if (!a) return null;
      const f = t.o === 'mul' ? t.b.v : 2 ** (t.b.v & 31);
      const m = new Map();
      for (const [s, k] of a.t) m.set(s, k * f);
      return { c: a.c * f, t: m };
    }
    return null;
  }
  /** Numeric value (int32) of a tree; env(symbol) gives a number or undefined (then NaN). */
  function tval(t, env) {
    if (!t) return NaN;
    if (t.o === 'c') return t.v;
    if (t.o === 'sel') {
      // conditionally executed write: the new value when the condition holds, the old one otherwise
      const h = condHolds(t.cc, flagsOf(t.F, env));
      if (h !== null) return tval(h ? t.a : t.b, env);
      const a = tval(t.a, env);
      return a === tval(t.b, env) ? a : NaN;
    }
    if (t.o === 's') {
      const v = env(t.s);
      return v === undefined || Number.isNaN(v) ? NaN : v | 0;
    }
    const a = tval(t.a, env);
    if (Number.isNaN(a)) return NaN;
    const b = tval(t.b, env);
    if (t.o === 'phi') return a === b ? a : NaN; // paths that meet: known only when they agree
    return Number.isNaN(b) ? NaN : BIN[t.o](a, b) | 0;
  }
  /** Does a tree hold a merge of paths (outside conditional writes)? Kept in the node. */
  function hasPhi(t) {
    if (!t || t.o === 'c' || t.o === 's' || t.o === 'sel') return false;
    if (t.hp === undefined) t.hp = t.o === 'phi' || hasPhi(t.a) || hasPhi(t.b);
    return t.hp;
  }
  /** tval, with paths that meet with values at most 64 apart taken as the largest of them. */
  function tvalNear(t, env) {
    if (!t || t.o !== 'phi') {
      if (!t || t.o === 'c' || t.o === 's' || t.o === 'sel') return tval(t, env);
      const a = tvalNear(t.a, env),
        b = Number.isNaN(a) ? NaN : tvalNear(t.b, env);
      return Number.isNaN(b) ? NaN : BIN[t.o](a, b) | 0;
    }
    const a = tvalNear(t.a, env),
      b = tvalNear(t.b, env);
    return Number.isNaN(a) || Number.isNaN(b) || Math.abs(a - b) > 64 ? NaN : Math.max(a, b);
  }
  /** Value of a register written by an instruction in an IT block: new value a if condition cc holds for flags F. */
  const sel = (F, cc, a, b) =>
    F && a && b && a.n + b.n < 40
      ? { o: 'sel', F, cc, a, b, n: a.n + b.n + 1, k: undefined }
      : a && b && tkey(a) === tkey(b)
        ? a
        : null;
  /** Value where two paths meet with different values: kept as a pair, so the inputs behind it stay visible. */
  const phi = (a, b) => (a && b && a.n + b.n < 48 ? { o: 'phi', a, b, n: a.n + b.n + 1 } : null);
  /** A callee's value in terms of its arguments r0-r3, with the caller's values of those registers put in. */
  function subst(t, regs, depth) {
    if (!t || (depth || 0) > 16) return null;
    if (t.o === 'c') return t;
    if (t.o === 's') return t.s.kind === 'in' && t.s.reg !== undefined && t.s.reg < 4 ? regs[t.s.reg] || null : null;
    if (t.o === 'sel' || t.o === 'phi') return null;
    return tn(t.o, subst(t.a, regs, (depth || 0) + 1), subst(t.b, regs, (depth || 0) + 1));
  }
  function flagsOf(F, env) {
    if (F.o === 'selF') {
      // flags set by an instruction in an IT block: its flags when the condition holds, the old ones otherwise
      const h = condHolds(F.cc, flagsOf(F.b, env));
      return h === null ? null : h ? (F.a ? flagsOf(F.a, env) : null) : flagsOf(F.b, env);
    }
    const a = tval(F.a, env);
    if (Number.isNaN(a)) return null;
    if (F.o === 'res') return { N: a < 0, Z: a === 0, C: null, V: null };
    const b = tval(F.b, env);
    if (Number.isNaN(b)) return null;
    const r = (F.o === 'sub' ? a - b : a + b) | 0;
    return {
      N: r < 0,
      Z: r === 0,
      C: F.o === 'sub' ? a >>> 0 >= b >>> 0 : (a >>> 0) + (b >>> 0) > 0xffffffff,
      V: F.o === 'sub' ? ((a ^ b) & (a ^ r)) < 0 : (~(a ^ b) & (a ^ r)) < 0,
    };
  }
  /** Condition code cc for flags F; null when it needs a flag that is not known. */
  function condHolds(cc, F) {
    if (!F) return null;
    const { N, Z, C, V } = F;
    const needC = cc === 2 || cc === 3 || cc === 8 || cc === 9;
    const needV = cc === 6 || cc === 7 || cc >= 10;
    if ((needC && C === null) || (needV && cc < 14 && V === null)) return null;
    return [Z, !Z, C, !C, N, !N, V, !V, C && !Z, !C || Z, N === V, N !== V, !Z && N === V, Z || N !== V][cc] ?? true;
  }
  /** Is the branch taken for these values? null: unknown. */
  function recHolds(rec, env) {
    if (rec.o === 'f') return rec.f ? condHolds(rec.cc, flagsOf(rec.f, env)) : null;
    const v = tval(rec.a, env);
    if (Number.isNaN(v)) return null;
    if (rec.o === 'z') return rec.nz ? v !== 0 : v === 0; // CBZ/CBNZ, WLS (skips the loop when zero)
    const st = tval(rec.step, env); // LE/LETP: back to the start while LR > 1 (LE) or LR > elements per vector
    return Number.isNaN(st) ? null : v >>> 0 > st >>> 0;
  }
  /** Value whose zero decides an eq/ne branch, for solving the exit iteration directly (NaN otherwise). */
  function recZero(rec, env) {
    if (rec.o === 'f') {
      if (!rec.f || rec.f.o === 'selF' || (rec.cc !== 0 && rec.cc !== 1)) return NaN;
      const a = tval(rec.f.a, env);
      if (rec.f.o === 'res') return a;
      const b = tval(rec.f.b, env);
      return (rec.f.o === 'sub' ? a - b : a + b) | 0;
    }
    return rec.o === 'z' ? tval(rec.a, env) : NaN;
  }

  function newState(mk) {
    const r = [];
    for (let i = 0; i < 16; i++) r.push(mk ? mk(i) : null);
    return { r, m: new Map(), f: null, ls: null };
  }
  const cloneSt = (s) => ({ r: s.r.slice(), m: new Map(s.m), f: s.f, ls: s.ls });
  const sameF = (a, b) =>
    !!a && !!b && a.o === b.o && a.cc === b.cc && tkey(a.a) === tkey(b.a) && tkey(a.b) === tkey(b.b);
  function mergeSt(sts) {
    const s = cloneSt(sts[0]);
    for (const o of sts.slice(1)) {
      for (let i = 0; i < 16; i++) if (s.r[i] && tkey(s.r[i]) !== tkey(o.r[i])) s.r[i] = phi(s.r[i], o.r[i]);
      for (const [k, v] of s.m) if (v && (!o.m.has(k) || tkey(v) !== tkey(o.m.get(k)))) s.m.set(k, phi(v, o.m.get(k)));
      for (const k of o.m.keys()) if (!s.m.has(k)) s.m.set(k, null);
      if (s.f && !sameF(s.f, o.f)) s.f = null;
      if (s.ls && tkey(s.ls) !== tkey(o.ls)) s.ls = null;
    }
    return s;
  }

  const ALU = {
    add: 'add',
    adds: 'add',
    addw: 'add',
    sub: 'sub',
    subs: 'sub',
    subw: 'sub',
    rsb: 'rsb',
    rsbs: 'rsb',
    and: 'and',
    ands: 'and',
    orr: 'orr',
    orrs: 'orr',
    eor: 'eor',
    eors: 'eor',
    bic: 'bic',
    bics: 'bic',
    lsl: 'lsl',
    lsls: 'lsl',
    lsr: 'lsr',
    lsrs: 'lsr',
    asr: 'asr',
    asrs: 'asr',
    mul: 'mul',
    muls: 'mul',
    udiv: 'udiv',
    sdiv: 'sdiv',
  };
  const MEMCLS = /^(load|store|loadd|stored|loadm|storem|fpload|fpstore|fploadd|fpstored|fploadm|fpstorem|vld|vst)$/;
  const isCall = (ins) => ins.br === 'bl' || ins.br === 'blxr';
  const CC_NAMES = ['eq', 'ne', 'hs', 'lo', 'mi', 'pl', 'vs', 'vc', 'hi', 'ls', 'ge', 'lt', 'gt', 'le'];
  const AAPCS_CLOBBER = [0, 1, 2, 3, 12, 14];
  const callClobber = (clobber, ins) => (ins.br === 'bl' && clobber && clobber.get(ins.target >>> 0)) || AAPCS_CLOBBER;

  /** Caller-saved registers (r0-r3, r12, lr) each function may change, with the functions it calls; the full AAPCS
   *  set for indirect calls, unknown callees and code the decoder does not know. lists: Map(function → its code). */
  function* clobberSets(ctx, fns, lists) {
    const byAddr = new Map(fns.map((f) => [f.addr >>> 0, f]));
    const own = new Map(),
      callees = new Map();
    let k = 0;
    for (const f of fns) {
      if (!(++k & 255)) yield;
      const set = new Set([14]),
        cs = [];
      const list = lists.get(f) || [];
      if (!list.length) AAPCS_CLOBBER.forEach((r) => set.add(r));
      for (const ins of list) {
        for (const r of ins.wi || []) if (AAPCS_CLOBBER.includes(r)) set.add(r);
        const out = ins.target >= 0 && (ins.target < f.addr || ins.target >= f.addr + f.size);
        if (ins.cls === 'undef' || ins.br === 'blxr' || (ins.br === 'bx' && !/^lr\b/.test(ins.ops || '')))
          AAPCS_CLOBBER.forEach((r) => set.add(r));
        else if (ins.br === 'bl' || (ins.br === 'b' && out)) {
          const t = byAddr.get(ins.target >>> 0);
          if (t) cs.push(t);
          else AAPCS_CLOBBER.forEach((r) => set.add(r));
        }
      }
      own.set(f, set);
      callees.set(f, cs);
    }
    for (let changed = true; changed; ) {
      changed = false;
      for (const f of fns) {
        const set = own.get(f);
        for (const t of callees.get(f))
          for (const r of own.get(t))
            if (!set.has(r)) {
              set.add(r);
              changed = true;
            }
      }
    }
    return new Map(fns.map((f) => [f.addr >>> 0, AAPCS_CLOBBER.filter((r) => own.get(f).has(r))]));
  }

  /** Data in the image: section of an address that is neither code nor outside the ELF (writable or read-only). */
  function dataSection(elf, a) {
    for (const s of elf.sections)
      if (s.flags & 2 && !(s.flags & 4) && s.size && a >= s.addr >>> 0 && a < (s.addr + s.size) >>> 0) return s;
    return null;
  }
  /**
   * Global variables that no code writes: one pass over the code with the registers that hold a constant address
   * (a literal, movw/movt, adr; plus/minus a constant, copies). A store through such a register writes the address;
   * any other use of the address (passed to a call, stored to memory, returned, added to a variable) may write the
   * whole object (symbol from the ELF, else 64 bytes). Registers keep their value in code order across branches, so a
   * pointer kept in a register for a whole loop is seen; values from other paths may be missed (then a variable that
   * is written in an unusual way may look constant). Returns (address, bytes) → true when some code may write there.
   */
  function* globalWrites(ctx, fns, lists) {
    const elf = ctx.elf;
    const objs = (elf.objects || []).filter((o) => o.size > 0).sort((a, b) => a.addr - b.addr);
    const wr = []; // written ranges [lo, hi)
    const objOf = (a) => {
      let lo = 0,
        hi = objs.length - 1;
      while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (objs[m].addr > a) hi = m - 1;
        else if (objs[m].addr + objs[m].size <= a) lo = m + 1;
        else return [objs[m].addr, objs[m].addr + objs[m].size];
      }
      return [a, a + 64];
    };
    const isData = (a) => !!dataSection(elf, a >>> 0);
    // the startup code fills .data and .bss between their bounds (end - 1 for the last word; that is where the
    // initial values come from)
    const bounds = new Set();
    for (const s of elf.sections)
      if (s.flags & 2 && !(s.flags & 4) && s.size) bounds.add(s.addr >>> 0).add((s.addr + s.size) >>> 0);
    let k = 0;
    for (const f of fns) {
      if (!(++k & 255)) yield;
      const R = new Map(); // register → constant address
      const startup = f.name === 'Reset_Handler';
      const esc = (r) => {
        if (R.has(r) && !(startup && [...bounds].some((b) => Math.abs(R.get(r) - b) <= 4))) wr.push(objOf(R.get(r)));
      };
      for (const ins of lists.get(f) || []) {
        const reads = R.size ? (ins.ri || []).filter((r) => R.has(r)) : [];
        // most instructions neither use a tracked address nor make one: only what they overwrite matters
        if (
          !reads.length &&
          !(ins.lit >= 0 && ins.cls === 'load') &&
          !/^(adr|movw|movt)/.test(ins.mn) &&
          !(R.size && (isCall(ins) || ins.br))
        ) {
          if (R.size) for (const r of ins.wi || []) R.delete(r);
          continue;
        }
        const ops = parseOps(ins, ctx.ops);
        const stem = ins.mn.replace(/\.(w|n)$/, '').replace(/\.\w+$/, '');
        const d0 = ops[0] && ops[0].reg !== undefined ? ops[0].reg : -1;
        const set = new Map(); // registers this instruction sets to a constant address
        if (isCall(ins) || ins.br === 'ret' || (ins.br === 'bx' && /^lr\b/.test(ins.ops || '')) || ins.br === 'ldrpc') {
          for (const r of [0, 1, 2, 3]) esc(r);
        } else if (MEMCLS.test(ins.cls)) {
          const isLoad = /^(load|loadd|loadm|fpload|fploadd|fploadm|vld)$/.test(ins.cls);
          const mi = ops.findIndex((o) => o.mem);
          const lst = ops.find((o) => o.list);
          const base = mi >= 0 ? ops[mi].base : lst && ops[0] && ops[0].reg !== undefined ? ops[0].reg : -1;
          for (const r of reads) {
            if (r === base && isLoad) continue;
            if (r === base && mi >= 0 && ops[mi].idx < 0 && !ops[mi].bad) {
              // store at a known offset; strd/stm and vector stores write more than a word
              const a = (R.get(r) + (ops[mi + 1] && ops[mi + 1].imm !== undefined ? 0 : ops[mi].imm)) >>> 0;
              const n = /stored|fpstored/.test(ins.cls) ? 8 : ins.cls === 'vst' ? 16 : 4;
              wr.push([a, a + n]);
            } else esc(r); // stored as a value, indexed or block store: the object may change
          }
          if (ins.lit >= 0 && ins.cls === 'load' && ins.mem === 'w' && d0 >= 0)
            try {
              const v = ctx.mem.r32(ins.lit) >>> 0;
              if (isData(v)) set.set(d0, v);
            } catch (e) {
              /* literal outside the image */
            }
        } else if (stem === 'adr' && d0 >= 0 && ops[1] && ops[1].other) {
          const v = parseInt(ops[1].other) >>> 0;
          if (isData(v)) set.set(d0, v);
        } else if (stem === 'movw' && d0 >= 0 && ops[1] && ops[1].imm !== undefined) set.set(d0, ops[1].imm & 0xffff);
        else if (stem === 'movt' && d0 >= 0 && ops[1] && ops[1].imm !== undefined && R.has(d0)) {
          const v = ((R.get(d0) & 0xffff) | (ops[1].imm << 16)) >>> 0;
          if (isData(v)) set.set(d0, v);
        } else if (/^(mov|movs)$/.test(stem) && d0 >= 0 && ops[1] && R.has(ops[1].reg) && !ops[1].sh)
          set.set(d0, R.get(ops[1].reg));
        else if (/^(add|adds|addw|sub|subs|subw)$/.test(stem) && d0 >= 0 && reads.length === 1) {
          const imm = ops.length >= 3 ? ops[2].imm : ops[1].imm;
          const src = ops.length >= 3 ? ops[1].reg : d0;
          if (imm !== undefined && src === reads[0]) set.set(d0, (R.get(src) + (stem[0] === 's' ? -imm : imm)) >>> 0);
          else esc(reads[0]);
        } else if (!/^(cmp|cmn|tst|teq)$/.test(stem)) for (const r of reads) esc(r);
        if (isCall(ins)) for (const r of AAPCS_CLOBBER) R.delete(r);
        for (const r of ins.wi || []) R.delete(r);
        for (const [r, v] of set) R.set(r, v); // (movw keeps its low half for the movt that follows)
      }
    }
    wr.sort((a, b) => a[0] - b[0]);
    return (a, n) => {
      for (const [lo, hi] of wr) {
        if (lo >= a + n) break;
        if (hi > a) return true;
      }
      return false;
    };
  }

  /** Initial value of a global variable that no code writes (see globalWrites); undefined otherwise. */
  function globalVal(ctx, a, size, signed) {
    a >>>= 0;
    const s = dataSection(ctx.elf, a);
    if (!s || !ctx.gw || ctx.gw(a, size)) return undefined;
    let v;
    try {
      if (s.type === 8)
        v = 0; // .bss: zero
      else {
        const at = s.flags & 1 && s.lma !== undefined && s.lma !== s.addr ? (s.lma + (a - s.addr)) >>> 0 : a;
        v = size === 1 ? ctx.mem.r8(at) : size === 2 ? ctx.mem.r16(at) : ctx.mem.r32(at);
      }
    } catch (e) {
      return undefined;
    }
    if (signed && size < 4) v = (v << (32 - 8 * size)) >> (32 - 8 * size);
    return v | 0;
  }

  const MEMFN = /^(memset|memcpy|memmove|__aeabi_mem(cpy|move|set|clr)[48]?)$/;
  // functions that run rarely: error handling, special cases of libm (Payne–Hanek argument reduction, errno)
  const COLD_RE =
    /^(abort|_?exit|_Exit|__assert(_func|_fail)?|__stack_chk_fail|__errno|__math_\w+|Error_Handler|_Error_Handler|panic|__kernel_rem_pio2f?|__rem_pio2f?_large|raise|_kill(_r)?|__libc_fatal|__cxa_\w+|__aeabi_unwind\w*)$/;
  /** Functions whose call marks a rarely taken path: by name, or never returning (every path ends in an endless
   *  loop or in a call of such a function). gs: Map(function → its CFG or null). */
  function coldFns(fns, lists, gs) {
    const cold = new Set(fns.filter((f) => COLD_RE.test(f.base || f.name)).map((f) => f.addr >>> 0));
    for (let changed = true, guard = 0; changed && guard < 8; guard++) {
      changed = false;
      for (const f of fns) {
        const g = gs.get(f),
          list = lists.get(f);
        if (!g || !g.blocks.length || cold.has(f.addr >>> 0)) continue;
        // a function returns when some block leaves it: a return, a tail call, the end of the code (not after a
        // call of a cold function)
        const returns = g.blocks.some((B) => {
          if (B.succ.length && !B.exit) return false;
          const L = list[B.e - 1];
          return !(L.br === 'bl' && cold.has(L.target >>> 0));
        });
        if (!returns) {
          cold.add(f.addr >>> 0);
          changed = true;
        }
      }
    }
    return cold;
  }

  /** Addresses of the functions on a cycle of direct calls (recursion, also through other functions). */
  function recursiveFns(fns, lists) {
    const byAddr = new Map(fns.map((f) => [f.addr >>> 0, f]));
    const succ = new Map(
      fns.map((f) => [
        f,
        (lists.get(f) || [])
          .filter((ins) => ins.br === 'bl' || ins.br === 'b')
          .map((ins) => byAddr.get(ins.target >>> 0))
          .filter((t) => t),
      ]),
    );
    // Tarjan's strongly connected components, iterative
    const idx = new Map(),
      low = new Map(),
      on = new Set(),
      st = [],
      out = new Set();
    let n = 0;
    for (const root of fns) {
      if (idx.has(root)) continue;
      const work = [[root, 0]];
      idx.set(root, n);
      low.set(root, n++);
      st.push(root);
      on.add(root);
      while (work.length) {
        const top = work[work.length - 1],
          [v] = top,
          cs = succ.get(v);
        if (top[1] < cs.length) {
          const w = cs[top[1]++];
          if (w === v) out.add(v.addr >>> 0);
          else if (!idx.has(w)) {
            idx.set(w, n);
            low.set(w, n++);
            st.push(w);
            on.add(w);
            work.push([w, 0]);
          } else if (on.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
          continue;
        }
        work.pop();
        if (work.length) {
          const u = work[work.length - 1][0];
          low.set(u, Math.min(low.get(u), low.get(v)));
        }
        if (low.get(v) === idx.get(v)) {
          const comp = [];
          let w;
          do {
            w = st.pop();
            on.delete(w);
            comp.push(w);
          } while (w !== v);
          if (comp.length > 1) for (const x of comp) out.add(x.addr >>> 0);
        }
      }
    }
    return out;
  }

  /** Functions in an order where callees come before their callers (cycles broken anywhere). */
  function bottomUp(fns, lists) {
    const byAddr = new Map(fns.map((f) => [f.addr >>> 0, f]));
    const out = [],
      state = new Map();
    for (const root of fns) {
      if (state.has(root)) continue;
      const stack = [[root, 0, null]];
      state.set(root, 1);
      while (stack.length) {
        const top = stack[stack.length - 1];
        if (!top[2]) {
          const cs = [];
          for (const ins of lists.get(top[0]) || []) {
            if (ins.br !== 'bl' && ins.br !== 'b') continue;
            const t = byAddr.get(ins.target >>> 0);
            if (t && t !== top[0]) cs.push(t);
          }
          top[2] = cs;
        }
        if (top[1] < top[2].length) {
          const t = top[2][top[1]++];
          if (!state.has(t)) {
            state.set(t, 1);
            stack.push([t, 0, null]);
          }
        } else {
          out.push(top[0]);
          stack.pop();
        }
      }
    }
    return out;
  }

  /**
   * Effect of one instruction on the abstract state; returns what decides it when it is a conditional branch.
   * X: per-function context { mem, sym(kind, extra), slot(address) → stack slot key or null, base(address), inLoop }.
   */
  function absExec(ins, st, X) {
    const sm = ins.mn.replace(/\.(w|n)$/, '');
    const stem = sm.replace(/\.\w+$/, '');
    const ops = parseOps(ins, X.ctx && X.ctx.ops);
    const W = new Map(); // register → new value
    const cond = ins.itc !== undefined && ins.itc >= 0 && !ins.isIT && ins.cond < 0;
    const F0 = st.f; // flags before the instruction (they decide an instruction in an IT block)
    const rd = (o) => {
      if (!o) return null;
      if (o.imm !== undefined) return K(o.imm);
      if (o.reg === undefined || o.reg === 15) return null;
      const v = st.r[o.reg];
      if (!o.sh) return v;
      return o.sh === 'ror' ? null : tn(o.sh, v, K(o.sa === 0 && o.sh !== 'lsl' ? 32 : o.sa));
    };
    let F; // new flags; undefined: unchanged
    let rec = null;
    const alu = ALU[stem];
    const d0 = ops[0] && ops[0].reg !== undefined ? ops[0].reg : -1;
    if (isCall(ins)) {
      // arguments (r0-r3 and the first words on the stack), for an estimate of the callee with them; for an
      // argument that points to a stack variable (a structure the caller filled), the words there
      const pre = st.r.slice(0, 4);
      if (X.callArgs) {
        const sp = X.slot(st.r[13]);
        const a = { r: pre, s: [], m: [] };
        if (sp !== null) for (let j = 0; j < 4; j++) a.s.push(st.m.get('S' + (+sp.slice(1) + 4 * j)));
        for (let r = 0; r < 4; r++) {
          const k = X.slot(pre[r]);
          if (k === null) continue;
          for (const [key, v] of st.m) {
            const o = +key.slice(1) - +k.slice(1);
            if (v && o >= 0 && o < 64) a.m.push(['r' + r + '+' + o, v]);
          }
        }
        X.callArgs.set(ins.addr, a);
      }
      if (X.calls) X.calls.push({ ins, r: pre, b: X.cur });
      // registers the callee really changes (gcc keeps values in r0-r3 across a call it knows leaves them alone)
      const cl = callClobber(X.clobber, ins);
      if (cl.includes(0)) W.set(0, ins.br === 'bl' ? X.sym('ret', { at: ins.addr, inLoop: X.inLoop }) : null);
      for (const r of cl) if (r !== 0) W.set(r, null);
      // a callee given the address of a stack variable may change it
      X.callMem(ins, st, pre);
      F = null;
    } else if (/^(adc|adcs|sbc|sbcs)$/.test(stem) && ops.length >= 2 && d0 >= 0 && ops[0].reg !== 13) {
      // with the carry: adc adds 1 when it is set, sbc subtracts 1 when it is clear (gcc's x != 0 ? -1 : 0)
      const a = ops.length >= 3 ? rd(ops[1]) : st.r[d0];
      const b = rd(ops.length >= 3 ? ops[2] : ops[1]);
      const v0 = tn(stem[0] === 'a' ? 'add' : 'sub', a, b);
      const v = stem[0] === 'a' ? sel(F0, 2, tn('add', v0, K(1)), v0) : sel(F0, 2, v0, tn('sub', v0, K(1)));
      W.set(d0, v);
      if (ins.wf) F = { o: 'res', a: v, b: null };
    } else if (alu && ops.length >= 2 && d0 >= 0) {
      const a = ops.length >= 3 ? rd(ops[1]) : st.r[d0];
      const b = rd(ops.length >= 3 ? ops[2] : ops[1]);
      const v = alu === 'rsb' ? tn('sub', b, a) : tn(alu, a, b);
      W.set(d0, v);
      if (ins.wf)
        F =
          alu === 'add'
            ? { o: 'add', a, b }
            : alu === 'sub'
              ? { o: 'sub', a, b }
              : alu === 'rsb'
                ? { o: 'sub', a: b, b: a }
                : { o: 'res', a: v, b: null };
    } else if (/^(cmp|cmn|tst|teq)$/.test(stem)) {
      const a = rd(ops[0]),
        b = rd(ops[1]);
      F =
        stem === 'cmp'
          ? { o: 'sub', a, b }
          : stem === 'cmn'
            ? { o: 'add', a, b }
            : { o: 'res', a: tn(stem === 'tst' ? 'and' : 'eor', a, b), b: null };
    } else if (/^(mov|movs|mvn|mvns)$/.test(stem) && d0 >= 0) {
      let v = rd(ops[1]);
      if (stem[1] === 'v') v = tn('eor', v, K(-1));
      W.set(d0, v);
      if (ins.wf) F = { o: 'res', a: v, b: null };
    } else if (/^(csel|csinc|csinv|csneg|cset|csetm|cinc|cinv|cneg)$/.test(stem) && d0 >= 0) {
      // Armv8.1-M conditional select: rd = cond ? first : second
      const cc = CC_NAMES.indexOf((ops[ops.length - 1].other || '').toLowerCase());
      const src = (o) => (o && o.other === 'zr' ? K(0) : rd(o));
      let yes = null,
        no = null;
      if (stem === 'cset' || stem === 'csetm') [yes, no] = [K(stem === 'cset' ? 1 : -1), K(0)];
      else if (/^c(inc|inv|neg)$/.test(stem)) {
        const x = src(ops[1]);
        [yes, no] = [
          stem === 'cinc' ? tn('add', x, K(1)) : stem === 'cinv' ? tn('eor', x, K(-1)) : tn('sub', K(0), x),
          x,
        ];
      } else {
        const a = src(ops[1]),
          b = src(ops[2]);
        yes = a;
        no =
          stem === 'csel'
            ? b
            : stem === 'csinc'
              ? tn('add', b, K(1))
              : stem === 'csinv'
                ? tn('eor', b, K(-1))
                : tn('sub', K(0), b);
      }
      W.set(d0, cc >= 0 && cc < 14 ? sel(st.f, cc, yes, no) : null);
    } else if (stem === 'movw' && d0 >= 0 && ops[1] && ops[1].imm !== undefined) W.set(d0, K(ops[1].imm & 0xffff));
    else if (stem === 'movt' && d0 >= 0 && ops[1] && ops[1].imm !== undefined)
      W.set(d0, tn('orr', tn('and', st.r[d0], K(0xffff)), K(ops[1].imm << 16)));
    else if (stem === 'adr' && d0 >= 0 && ops[1] && ops[1].other) W.set(d0, K(parseInt(ops[1].other)));
    else if (/^(uxtb|uxth|sxtb|sxth)$/.test(stem) && d0 >= 0 && !ops[2]) {
      const x = rd(ops[1]);
      const bits = stem[3] === 'b' ? 24 : 16;
      W.set(d0, stem[0] === 'u' ? tn('and', x, K(2 ** (32 - bits) - 1)) : tn('asr', tn('lsl', x, K(bits)), K(bits)));
    } else if (stem === 'ubfx' && d0 >= 0 && ops[3])
      W.set(d0, tn('and', tn('lsr', rd(ops[1]), K(ops[2].imm)), K(2 ** ops[3].imm - 1)));
    else if ((stem === 'mla' || stem === 'mls') && d0 >= 0) {
      const p = tn('mul', rd(ops[1]), rd(ops[2]));
      W.set(d0, stem === 'mla' ? tn('add', p, rd(ops[3])) : tn('sub', rd(ops[3]), p));
    } else if (/^(dls|dlstp|wls|wlstp)$/.test(stem)) {
      const n = rd(ops[1]);
      W.set(14, n);
      if (/tp$/.test(stem)) {
        const sz = +(sm.split('.')[1] || 0);
        st.ls = sz ? K(128 / sz) : null;
      }
      if (stem[0] === 'w') rec = { o: 'z', a: n };
    } else if ((stem === 'le' || stem === 'letp') && d0 === 14) {
      // LE: while LR > 1, LR -= 1; LETP: while LR > elements per vector, LR -= elements
      const step = stem === 'le' ? K(1) : st.ls;
      rec = { o: 'le', a: st.r[14], step };
      W.set(14, tn('sub', st.r[14], step));
    } else if ((stem === 'cbz' || stem === 'cbnz') && d0 >= 0) rec = { o: 'z', a: st.r[d0], nz: stem === 'cbnz' };
    else if (ins.lit >= 0 && ins.cls === 'load' && d0 >= 0) {
      let v = null;
      try {
        v = ins.mem === 'w' ? K(X.mem.r32(ins.lit)) : null;
      } catch (e) {
        /* literal outside the image */
      }
      W.set(d0, v);
    } else if (MEMCLS.test(ins.cls)) memExec(ins, stem, ops, st, W, X);
    // conditional branches and conditional returns: what decides them
    if (ins.br && !rec && (ins.cond >= 0 || cond)) rec = { o: 'f', f: st.f, cc: ins.cond >= 0 ? ins.cond : ins.itc };
    for (const r of ins.wi || []) if (!W.has(r)) W.set(r, null);
    for (const [r, v] of W) if (r !== 15) st.r[r] = cond ? sel(F0, ins.itc, v, st.r[r]) : v;
    if (F !== undefined || ins.wf)
      st.f = cond ? (F0 ? { o: 'selF', cc: ins.itc, a: F || null, b: F0 } : null) : F || null;
    return rec;
  }
  function memExec(ins, stem, ops, st, W, X) {
    const isLoad = /^(load|loadd|loadm|fpload|fploadd|fploadm|vld)$/.test(ins.cls);
    const intRegs = /^(load|loadd|loadm|store|stored|storem)$/.test(ins.cls);
    const size = ins.mem === 'b' || ins.mem === 'sb' ? 1 : ins.mem === 'h' || ins.mem === 'sh' ? 2 : 4;
    const fix = (v) =>
      !v || size === 4
        ? v
        : ins.mem[0] === 's'
          ? tn('asr', tn('lsl', v, K(32 - 8 * size)), K(32 - 8 * size))
          : tn('and', v, K(2 ** (8 * size) - 1));
    const load = (addr, j) => {
      const k = X.slot(addr);
      if (k !== null) {
        if (!st.m.has(k)) st.m.set(k, X.sym('in', { slot: k }));
        return fix(st.m.get(k));
      }
      X.base(addr);
      const l = lin(addr);
      // a global variable that no code writes: its initial value
      if (l && !l.t.size) {
        const v = globalVal(X.ctx, l.c, size, ins.mem[0] === 's');
        if (v !== undefined) return K(v);
      }
      // a field of the structure an argument points to: the caller may know it ('r0+4')
      let akey;
      if (l && l.t.size === 1) {
        const [[z, c]] = l.t;
        if (c === 1 && z.kind === 'in' && z.reg !== undefined && z.reg < 4) akey = 'r' + z.reg + '+' + l.c;
      }
      return X.sym('ld', { at: ins.addr, j, inLoop: X.inLoop, akey });
    };
    const store = (addr, v) => {
      const k = X.slot(addr);
      if (k !== null) st.m.set(k, intRegs ? fix(v) : null);
      else {
        X.base(addr);
        if (X.stores) X.stores.push({ addr, v: intRegs ? fix(v) : null, size, b: X.cur });
      }
    };
    // block transfers: push/pop, ldm/stm, vpush/vpop, vldm/vstm
    const listOp = ops.find((o) => o.list);
    if (listOp) {
      const regs = listOp.list;
      const width = (r) => (r === 'd' ? 8 : r === 'q' ? 16 : 4);
      const bytes = regs.reduce((a, r) => a + width(r), 0);
      const pp = /^v?(push|pop)$/.test(stem);
      const bReg = pp ? 13 : ops[0] ? ops[0].reg : undefined;
      if (bReg === undefined || bReg < 0) return;
      const base = st.r[bReg];
      const down = /^v?push$|db$/.test(stem);
      const start = down ? tn('sub', base, K(bytes)) : base;
      let off = 0;
      for (const r of regs) {
        const addr = tn('add', start, K(off));
        if (typeof r === 'number') {
          if (isLoad) W.set(r, load(addr, r));
          else store(addr, st.r[r]);
        } else if (!isLoad) store(addr, null);
        off += width(r);
      }
      if (pp || ops[0].wb) W.set(bReg, down ? start : tn('add', base, K(bytes)));
      return;
    }
    const mi = ops.findIndex((o) => o.mem);
    if (mi < 0) return;
    const m = ops[mi];
    if (m.base < 0 || m.base === 15 || m.bad) {
      if (m.base >= 0 && m.base !== 15 && (m.pre || ins.wb)) W.set(m.base, null);
      return;
    }
    const base = st.r[m.base];
    const post = ops[mi + 1] && ops[mi + 1].imm !== undefined ? ops[mi + 1].imm : null;
    let addr = base;
    if (m.idx >= 0) addr = tn('add', base, tn('lsl', st.r[m.idx], K(m.ish)));
    else if (post === null) addr = tn('add', base, K(m.imm));
    const dst = ops.slice(0, mi).filter((o) => o.reg !== undefined);
    if (intRegs)
      dst.forEach((o, j) => {
        const a = tn('add', addr, K(4 * j));
        if (isLoad) W.set(o.reg, load(a, j));
        else store(a, st.r[o.reg]);
      });
    else if (isLoad) X.base(addr);
    else
      for (let d = 0; d < (ins.cls === 'fpstored' ? 8 : ins.cls === 'vst' ? 16 : 4); d += 4)
        store(tn('add', addr, K(d)), null);
    if (post !== null) W.set(m.base, tn('add', base, K(post)));
    else if (m.pre)
      W.set(
        m.base,
        m.imm
          ? tn('add', base, K(m.imm))
          : /^v(ld|st)4/.test(stem)
            ? tn('add', base, K(64))
            : /^v(ld|st)2/.test(stem)
              ? tn('add', base, K(32))
              : null,
      );
  }

  /**
   * Static estimate of one call of a function. N: assumed value of every unknown size (argument, value loaded
   * before the loop) that decides a loop's trip count.
   * Returns { freq: expected executions of each block, cost: cycles of one execution of each instruction,
   *   extra: cycles per call added at an instruction (first iteration of a loop, loop-exit mispredictions),
   *   loops: per g.loops entry { trips: executions of the body per entry ('unknown': 1, counted once),
   *   kind: 'const' | 'n' | 'unknown', entry: entries per call, steady: cycles of one iteration, cold: extra cycles
   *   of the first one },
   *   site: Map(call address → executions per call) }.
   */
  function staticEstimate(ctx, f, list, g, core, N, args) {
    const blocks = g.blocks,
      nb = blocks.length;
    // soft-float helpers (__aeabi_fmul, __adddf3, …) work on ordinary numbers: their special cases (zero, infinity,
    // NaN, subnormals) are rare in data, so operands the caller does not know are typical values (1.5 and 2.5)
    const own = args;
    const typ = softTypical(f);
    if (typ) {
      args = new Map(args || []);
      typ.forEach((v, i) => {
        if (!args.has('r' + i) || Number.isNaN(args.get('r' + i))) args.set('r' + i, v);
      });
    }
    const res = {
      freq: new Float64Array(nb),
      cost: new Float64Array(list.length),
      extra: new Float64Array(list.length),
      loops: g.loops.map(() => ({ trips: 1, kind: 'unknown', entry: 0, steady: 0, cold: 0 })),
      callArgs: new Map(),
      callArgsIter: new Map(), // call in a loop → its arguments in each iteration (they follow the loop's counters)
      inputs: new Set(),
    };
    if (!nb || !g.rpo) return res;
    const pos = g.pos,
      rpo = g.rpo;
    const idxOf = new Map(list.map((x, i) => [x.addr, i]));
    const tgtBlock = (i) => {
      const k = list[i].target >= 0 ? idxOf.get(list[i].target) : undefined;
      return k === undefined ? -1 : g.blockOf[k];
    };
    // ---- loops: entry block (first in reverse postorder) and nesting
    const LP = g.loops.map((L, j) => {
      let H = -1;
      for (const x of L.body) if (pos[x] >= 0 && (H < 0 || pos[x] < pos[H])) H = x;
      return { j, body: L.body, H, out: res.loops[j], parent: null, E: null, X: new Map(), step: new Map() };
    });
    const bySize = LP.slice().sort((a, b) => b.body.size - a.body.size);
    const byH = new Map();
    for (const lp of bySize) {
      if (lp.H < 0) continue;
      if (byH.has(lp.H)) lp.dup = true;
      else byH.set(lp.H, lp);
      // the enclosing loop holds the whole body: two loops that only share some blocks (GCC lays out a remainder
      // loop shared by two variants of a loop, which makes one of them irreducible) are not nested
      lp.parent =
        LP.filter(
          (M) => M !== lp && !M.dup && M.body.size > lp.body.size && [...lp.body].every((x) => M.body.has(x)),
        ).sort((a, b) => a.body.size - b.body.size)[0] || null;
    }
    const live = LP.filter((lp) => lp.H >= 0 && !lp.dup);
    const inner = new Array(nb).fill(null); // innermost loop of each block
    for (const lp of bySize) if (lp.H >= 0 && !lp.dup) for (const x of lp.body) inner[x] = lp;
    const encloses = (M, lp) => {
      for (let x = lp; x; x = x.parent) if (x === M) return true;
      return false;
    };
    /** Instruction i of block b runs only together with the conditional return that ends the block
     *  (itt eq; addeq sp, #8; popeq {r4, pc}). */
    const onReturn = (b, i) => {
      const B = blocks[b],
        last = list[B.e - 1];
      if (!B.exit || !B.succ.length || !(last.itc >= 0) || last.cond >= 0) return false;
      return list[i].itc === last.itc && !list[i].isIT;
    };
    // ---- pass 1: abstract values
    const ptr = new Set(); // symbols used as addresses
    const xBase = new Set(); // iteration-start symbols used as addresses
    const SP0 = { o: 's', n: 1, s: { id: 'sp', kind: 'sp' } };
    const syms = new Map();
    // calls given the address of a stack variable: call address → { keys: stack slots the callee writes,
    // ranges: [from, to) of slots it may write anywhere in }
    const escape = new Map();
    const sums = ctx.sums || new Map();
    const X = {
      ctx,
      mem: ctx.mem,
      clobber: ctx.clobber,
      escape,
      callArgs: new Map(),
      inLoop: false,
      cur: 0,
      stores: null, // stores outside the frame and calls, recorded in the last round for the summary
      calls: null,
      /** The callee's writes through pointer arguments that point to stack variables of this function: the slots
       *  it sets (with their new values when they follow from the arguments), or a range it may write anywhere. */
      callMem: (ins, st, pre) => {
        const cs = ins.br === 'bl' ? sums.get(ins.target >>> 0) : null;
        let e = null;
        for (let r = 0; r < 4; r++) {
          const k = X.slot(pre[r]);
          if (k === null) continue;
          const w = cs ? cs.w[r] : null;
          if (cs && !w) continue; // the callee never writes through this argument
          const base = +k.slice(1);
          e = e || escape.get(ins.addr) || { keys: new Set(), ranges: [] };
          if (w && !w.any)
            for (const [o, x] of w.ex) {
              const key = 'S' + (base + o);
              st.m.set(key, x.val ? subst(x.val, pre) : null);
              e.keys.add(key);
            }
          else {
            // memset/memcpy with a constant length write exactly that many bytes; others: the object behind the
            // address, assumed to be at most 64 bytes
            const n = !cs
              ? NaN
              : cs.len !== undefined
                ? tval(pre[cs.len], () => undefined)
                : !w.unb && w.lens.length
                  ? Math.max(...w.lens.map((t) => tval(subst(t, pre), () => undefined)))
                  : NaN;
            const hi = base + (Number.isNaN(n) || n <= 0 ? 64 : Math.min(n, 4096));
            for (const key of st.m.keys()) {
              const o = +key.slice(1);
              if (o >= base && o < hi) st.m.set(key, null);
            }
            if (!e.ranges.some(([a, b]) => a === base && b === hi)) e.ranges.push([base, hi]);
          }
        }
        if (e) escape.set(ins.addr, e);
      },
      // the same input, load, call result or iteration start gives the same symbol in both rounds
      sym: (kind, extra) => {
        const k = [kind, extra.reg, extra.slot, extra.at, extra.j, extra.lp ? extra.lp.j : '', extra.loc].join('|');
        if (!syms.has(k))
          syms.set(k, { o: 's', n: 1, s: Object.assign({ id: f.addr + ':' + syms.size, kind }, extra) });
        const t = syms.get(k);
        // a field read through a register first seen as a loop value (round 0), the argument itself in round 1
        if (extra.akey && !t.s.akey) t.s.akey = extra.akey;
        return t;
      },
      slot: (a) => {
        const l = lin(a);
        return l && l.t.size === 1 && l.t.get(SP0.s) === 1 ? 'S' + l.c : null;
      },
      base: (a) => {
        const l = lin(a);
        if (!l) return;
        const ones = [...l.t].filter(([, k]) => k === 1);
        if (ones.length !== 1) return;
        if (ones[0][0].kind === 'X') xBase.add(ones[0][0]);
        else ptr.add(ones[0][0]);
      },
    };
    const entry = newState((i) => (i === 13 ? SP0 : i === 15 ? null : X.sym('in', { reg: i })));
    // a soft-float helper with known operands: constants from the start, so its long chains of conditional
    // instructions fold to one path (as symbols they grow past the size the analysis keeps)
    if (typ)
      for (let i = 0; i < typ.length; i++) {
        const v = args.get('r' + i);
        if (v === undefined || Number.isNaN(v)) continue;
        entry.r[i] = K(v | 0);
        res.inputs.add('r' + i);
      }
    const valAt = (s, loc) => (loc[0] === 'r' ? s.r[+loc.slice(1)] : s.m.get(loc));
    let outSt, recs, takenP;
    let prob = null; // block → successor (or 'ret') → probability, from the previous round
    // ---- assumed inputs: unknown sizes = N, pointers to separate buffers (alt: other places, to see dependence)
    let NN = N;
    const ptrIdx = new Map();
    const boundSyms = new Set(); // inputs that decide some loop's trip count
    // a field of a structure an argument points to, read again in every iteration (-O0, a->rows in the loop
    // condition): the same value as before the loop when this function never writes through that argument
    const own0 = sums.get(f.addr >>> 0);
    const fixedField = (z) => {
      const m = z.kind === 'ld' && z.akey ? /^r(\d)\+/.exec(z.akey) : null;
      return !!m && !!own0 && !own0.w[+m[1]];
    };
    const inputVal = (s, alt, guard) => {
      if (s.kind === 'sp') return 0x2002_0000 + (alt ? 0x1000 : 0);
      if (s.inLoop && !fixedField(s)) {
        if (s.kind === 'ld' && s.akey) res.inputs.add(s.akey); // known from a caller, it may be fixed
        return undefined;
      }
      // an argument, a word on the stack or a field of a structure an argument points to: the caller's value
      // when it is known; NaN from the caller: it depends on data (not a size), unknown unless used as a pointer
      const key = s.kind === 'in' ? (s.reg !== undefined ? 'r' + s.reg : s.slot) : s.kind === 'ld' ? s.akey : null;
      if (key) {
        res.inputs.add(key);
        if (args && args.has(key)) {
          const v = args.get(key);
          if (!Number.isNaN(v)) return v;
          if (!ptr.has(s)) return undefined;
        }
      }
      if (ptr.has(s)) {
        if (!ptrIdx.has(s)) ptrIdx.set(s, ptrIdx.size + 1);
        const k = ptrIdx.get(s);
        return 0x2000_0000 + k * 0x0040_0000 + (alt ? k * 0x0001_0000 : 0);
      }
      if (guard && !boundSyms.has(s)) return undefined;
      // a function for rare cases (an error path, the large-argument reduction of sinf) does not work on the
      // program's data size: its unknown counts are data, each loop counted once
      if (coldFn) return undefined;
      if (!guard) boundSyms.add(s);
      usedN = true;
      return NN;
    };
    const coldFn = !!(ctx.rare && ctx.rare.has(f.addr >>> 0));
    let usedN = false; // set when an assumed size N went into a value
    /** Inputs of a loop's exit test (its bound and the counter's start) are sizes, even when the test fails. */
    const noteBound = (lp, t, depth) => {
      if (!t || depth > 3) return;
      if (t.o === 's') {
        const z = t.s;
        if (z.kind === 'X') {
          if (z.lp.E) noteBound(z.lp, valAt(z.lp.E, z.loc), depth + 1);
        } else if (z.kind !== 'sp' && !z.inLoop && !ptr.has(z)) boundSyms.add(z);
      } else if (t.o !== 'c') {
        if (t.o === 'sel') [t.F.a, t.F.b].forEach((u) => noteBound(lp, u, depth + 1));
        noteBound(lp, t.a, depth);
        noteBound(lp, t.b, depth);
      }
    };
    // A data-dependent branch: a path that always ends in a call of a cold function (error handler, abort, errno,
    // the Payne–Hanek reduction of libm) or in an endless loop is taken once in a hundred times; a path that returns
    // at once is the unlikely one (special cases: NaN, zero, error), and so is equality with a constant (Ball and
    // Larus, Wu and Larus); otherwise 50/50.
    const guessed = new Uint8Array(nb);
    let coldPD = null; // block → every path from it passes a cold call or never returns
    const coldAt = (s) => {
      if (s === 'ret' || s === undefined || s < 0) return false;
      if (!coldPD) {
        const c0 = blocks.map((B) => {
          for (let i = B.s; i < B.e; i++)
            if (list[i].br === 'bl' && ctx.cold && ctx.cold.has(list[i].target >>> 0)) return 1;
          return 0;
        });
        coldPD = new Uint8Array(nb).fill(1);
        for (let changed = true, guard = 0; changed && guard < nb + 2; guard++) {
          changed = false;
          for (let k = rpo.length - 1; k >= 0; k--) {
            const b = rpo[k],
              B = blocks[b];
            const v = c0[b] || (!B.exit && B.succ.length > 0 && B.succ.every((x) => coldPD[x])) ? 1 : 0;
            if (v !== coldPD[b]) {
              coldPD[b] = v;
              changed = true;
            }
          }
        }
      }
      return !!coldPD[s];
    };
    const quickReturn = (s) => {
      if (s === 'ret') return true;
      for (let x = s, d = 0; x >= 0 && d < 3; d++) {
        const X = blocks[x];
        for (let i = X.s; i < X.e; i++) if (isCall(list[i])) return false;
        const last = list[X.e - 1];
        if (!X.succ.length)
          return last.br === 'ret' || last.br === 'ldrpc' || (last.br === 'bx' && /^lr\b/.test(last.ops));
        if (X.succ.length !== 1) return false;
        x = X.succ[0];
      }
      return false;
    };
    const guessP = (b, takenS, fallS) => {
      guessed[b] = 1;
      const ct = coldAt(takenS),
        cf = coldAt(fallS);
      if (ct !== cf) return ct ? 0.01 : 0.99;
      const rt = quickReturn(takenS),
        rf = fallS !== undefined && quickReturn(fallS);
      if (rt !== rf) return rt ? 0.2 : 0.8;
      const rec = recs[b];
      if (rec && rec.o === 'f' && rec.f && rec.f.o === 'sub' && rec.f.b && rec.f.b.o === 'c' && rec.cc <= 1)
        return rec.cc === 0 ? 0.2 : 0.8;
      return 0.5;
    };
    /** The state on edge p → b. When the edge leaves loops after an equality test (cmp r0, r5; bne back), the tested
     *  counter equals the other side there: the values after the loop follow from it (and from the steps of the
     *  loop's other counters, known from the previous round), instead of staying iteration-start symbols. Then the
     *  enclosing loop sees e.g. a pointer the inner loop moved to the end of a row as its own induction variable. */
    const edgeSt = (p, b) => {
      const s = outSt[p],
        rec = recs[p],
        B = blocks[p];
      if (!inner[p] || inner[p].body.has(b) || !rec) return s;
      const ins = list[B.e - 1];
      const tb = tgtBlock(B.e - 1),
        fall = p + 1 < nb && B.succ.includes(p + 1) ? p + 1 : -1;
      if (!(ins.br === 'b' || ins.br === 'cb') || !isCond(ins) || tb < 0 || tb === fall || (b !== tb && b !== fall))
        return s;
      const taken = b === tb;
      let D = null; // linear form equal to zero on this edge
      if (rec.o === 'f' && rec.f && (rec.cc === 0 ? taken : rec.cc === 1 && !taken)) {
        const la = lin(rec.f.a),
          lb = rec.f.o === 'res' ? { c: 0, t: new Map() } : lin(rec.f.b);
        if (la && lb && (rec.f.o === 'sub' || rec.f.o === 'add' || rec.f.o === 'res')) {
          const sg = rec.f.o === 'sub' ? -1 : 1;
          D = { c: la.c + sg * lb.c, t: new Map(la.t) };
          for (const [z, k] of lb.t) D.t.set(z, (D.t.get(z) || 0) + sg * k);
        }
      } else if (rec.o === 'z' && taken === !rec.nz) D = lin(rec.a);
      if (!D) return s;
      const left = live.filter((M) => M.body.has(p) && !M.body.has(b));
      const isOut = (z) => z.kind === 'X' && left.includes(z.lp);
      // the pivot: the one counter of a left loop in the test, with coefficient ±1
      const piv = [...D.t].filter(([z, k]) => k && isOut(z));
      if (piv.length !== 1 || Math.abs(piv[0][1]) !== 1) return s;
      const [s0, c0] = piv[0];
      const M = s0.lp;
      // s0 = -c0 · (D without s0)
      let v0 = K(-c0 * D.c);
      for (const [z, k] of D.t) if (z !== s0 && k) v0 = tn('add', v0, tn('mul', { o: 's', s: z, n: 1 }, K(-c0 * k)));
      if (!v0) return s;
      const e0 = M.E && valAt(M.E, s0.loc),
        d0 = M.step.get(s0);
      const after = (z) => {
        if (z === s0) return v0;
        // another counter of the same loop: its start plus (d / d0) times the distance s0 went
        const d = M.step.get(z),
          e = M.E && valAt(M.E, z.loc);
        if (z.lp !== M || !d0 || d === undefined || d % d0 || !e || !e0) return null;
        return tn('add', e, tn('mul', tn('sub', v0, e0), K(d / d0)));
      };
      const fix = (t) => {
        const l = lin(t);
        if (!l || ![...l.t.keys()].some(isOut)) return t;
        let r = K(l.c);
        for (const [z, k] of l.t) {
          const u = isOut(z) ? after(z) : { o: 's', s: z, n: 1 };
          r = tn('add', r, k === 1 ? u : tn('mul', u, K(k)));
          if (!r) return t;
        }
        return r;
      };
      const o = cloneSt(s);
      for (let i = 0; i < 15; i++) o.r[i] = fix(o.r[i]);
      for (const [k, v] of o.m) o.m.set(k, fix(v));
      return o;
    };
    // Two rounds: the second one ignores the paths that the first one found never taken for this N (e.g. the
    // remainder of an unrolled loop when N is a multiple of the unroll factor), so values merge only from live paths.
    let envLast = null, // envFor and varies of the last round, for the arguments of calls
      variesLast = null;
    for (let round = 0; round < 2; round++) {
      outSt = new Array(nb).fill(null);
      recs = new Array(nb).fill(null);
      X.stores = round === 1 ? [] : null;
      X.calls = round === 1 ? [] : null;
      const dead = new Uint8Array(nb); // no live path reaches the block
      const live1 = (p, b) => !prob || (prob[p].get(b) || 0) > 0;
      for (const b of rpo) {
        const preds = blocks[b].pred.filter((p) => pos[p] >= 0 && pos[p] < pos[b] && outSt[p] && live1(p, b));
        const st = b === 0 ? cloneSt(entry) : preds.length ? mergeSt(preds.map((p) => edgeSt(p, b))) : newState(null);
        dead[b] =
          b !== 0 && !preds.length && (round > 0 || !blocks[b].pred.some((p) => pos[p] >= 0 && pos[p] < pos[b]));
        const lp = byH.get(b);
        if (lp) {
          lp.E = cloneSt(st);
          // what the loop writes: registers, flags, stack slots addressed through registers it does not change
          const regs = new Set(),
            slots = new Set();
          for (const x of lp.body)
            for (let i = blocks[x].s; i < blocks[x].e; i++) {
              const ins = list[i];
              if (onReturn(x, i)) continue;
              for (const r of ins.wi || []) regs.add(r);
              if (isCall(ins)) callClobber(ctx.clobber, ins).forEach((r) => regs.add(r));
              // a call that got the address of a stack variable (seen in the first round) may change it
              const e = escape.get(ins.addr);
              if (e) {
                for (const k of e.keys) slots.add(k);
                for (const k of st.m.keys())
                  if (e.ranges.some(([a, b]) => +k.slice(1) >= a && +k.slice(1) < b)) slots.add(k);
              }
            }
          for (const x of lp.body)
            for (let i = blocks[x].s; i < blocks[x].e; i++) {
              const ins = list[i];
              if (!/^(store|stored|storem|fpstore|fpstored|fpstorem|vst)$/.test(ins.cls)) continue;
              const ops = parseOps(ins, ctx.ops);
              const m = ops.find((o) => o.mem);
              if (m && m.base >= 0 && !regs.has(m.base) && m.idx < 0) {
                const k = X.slot(tn('add', st.r[m.base], K(m.imm)));
                const wide = ins.cls === 'stored' || ins.cls === 'fpstored' ? 8 : ins.cls === 'vst' ? 16 : 4;
                if (k !== null) for (let d = 0; d < wide; d += 4) slots.add('S' + (+k.slice(1) + d));
              } else if (ops.some((o) => o.list) && /push/.test(ins.mn)) regs.add(13);
            }
          regs.delete(15);
          // a location the first round found unchanged by every iteration keeps its entry value
          lp.X = new Map();
          for (const r of regs) {
            if (lp.inv && lp.inv.has('r' + r)) continue;
            const s = X.sym('X', { lp, loc: 'r' + r });
            lp.X.set('r' + r, s);
            st.r[r] = s;
          }
          for (const k of slots) {
            if (lp.inv && lp.inv.has(k)) continue;
            const s = X.sym('X', { lp, loc: k });
            lp.X.set(k, s);
            st.m.set(k, s);
          }
          st.f = null;
        }
        X.inLoop = !!inner[b];
        X.cur = b;
        for (let i = blocks[b].s; i < blocks[b].e; i++) {
          if (onReturn(b, i)) {
            // the state goes on only where the conditional return is not taken
            if (i === blocks[b].e - 1) recs[b] = { o: 'f', f: st.f, cc: list[i].itc };
            continue;
          }
          const r = absExec(list[i], st, X);
          if (r && i === blocks[b].e - 1) recs[b] = r;
        }
        outSt[b] = st;
      }
      // ---- induction variables: value at the end of the iteration, the same on every edge back to the entry block
      // the entry value, or unchanged on some paths (a merge of the iteration-start value and the entry value); the
      // entry value may be an enclosing loop's iteration-start value of a location that loop keeps, too (a count
      // spilled before both loops and reloaded inside the inner one): the pair goes to deps
      const keeps = (t, e, x, deps, d = 0) => {
        if (!t) return false;
        if (tkey(t) === tkey(x)) return true;
        // a nested loop's iteration-start value of a location it keeps: its entry value
        const z = t.o === 's' && t.s.kind === 'X' && t.s.lp !== x.s.lp && encloses(x.s.lp, t.s.lp) ? t.s : null;
        if (z && z.lp.E && d < 8) {
          deps.push([z.lp, z.loc]);
          return keeps(valAt(z.lp.E, z.loc), e, x, deps, d + 1);
        }
        for (let y = e, n = 0; y && n < 4; n++) {
          if (tkey(t) === tkey(y)) return true;
          if (y.o !== 's' || y.s.kind !== 'X' || !y.s.lp.E) break;
          deps.push([y.s.lp, y.s.loc]);
          y = valAt(y.s.lp.E, y.s.loc);
        }
        return t.o === 'phi' && d < 8 && keeps(t.a, e, x, deps, d + 1) && keeps(t.b, e, x, deps, d + 1);
      };
      const kept = []; // [loop, location, symbol, deps]: reloaded every iteration with its entry value
      // a value computed from the location itself and from values fixed for the loop (no other location the loop
      // changes, nothing loaded or returned inside it): one that has the location at all
      const selfOnly = (t, z, lp, d) => {
        if (!t || d > 12 || t.o === 'phi') return false;
        if (t.o === 'c') return true;
        if (t.o === 's')
          return t.s === z || (!t.s.inLoop && !(t.s.kind === 'X' && encloses(lp, t.s.lp))) ? true : false;
        if (t.o === 'sel') return false;
        return selfOnly(t.a, z, lp, d + 1) && selfOnly(t.b, z, lp, d + 1) && (d > 0 ? true : hasSym(t, z, 0));
      };
      const hasSym = (t, z, d) =>
        !!t && d < 14 && (t.o === 's' ? t.s === z : t.o !== 'c' && (hasSym(t.a, z, d + 1) || hasSym(t.b, z, d + 1)));
      for (const lp of live) {
        lp.step.clear();
        lp.stepL = new Map(); // steps that depend on values fixed for the loop (a row stride read from a structure)
        lp.cst = new Map(); // locations set to the same constant at the end of every iteration
        lp.recur = new Map(); // value at the end of an iteration from the value at its start (n >>= 3): followed
        lp.recSeq = new Map(); // its values in successive iterations, as far as asked
        lp.keep = new Set(); // iteration-start symbols equal to the entry value in every iteration
        lp.T = undefined;
        if (!lp.E) continue;
        // back edges from blocks a live path reaches (the first round found the others never taken)
        const backs = [...lp.body].filter(
          (p) => blocks[p].succ.includes(lp.H) && outSt[p] && !dead[p] && pos[p] >= pos[lp.H],
        );
        if (!backs.length) continue;
        for (const [loc, s] of lp.X) {
          let step = null,
            stepL = null;
          for (const p of backs) {
            const l = lin(valAt(outSt[p], loc));
            const d = l && l.t.size === 1 && l.t.get(s.s) === 1 ? l.c : null;
            if (d === null && l && l.t.get(s.s) === 1 && backs.length === 1) {
              const rest = new Map(l.t);
              rest.delete(s.s);
              if (![...rest.keys()].some((z) => z.inLoop || (z.kind === 'X' && encloses(lp, z.lp))))
                stepL = { c: l.c, t: rest };
            }
            if (d === null || (step !== null && d !== step)) {
              step = null;
              break;
            }
            step = d;
          }
          if (step !== null) lp.step.set(s.s, step);
          else if (stepL) lp.stepL.set(s.s, stepL);
          else {
            const v = backs.map((p) => valAt(outSt[p], loc));
            const e = valAt(lp.E, loc);
            const deps = [];
            if (v.every((t) => t && t.o === 'c' && t.v === v[0].v)) lp.cst.set(s.s, v[0].v);
            else if (e && v.every((t) => keeps(t, e, s, deps))) kept.push([lp, loc, s, deps]);
            else if (v[0] && v.every((t) => t && tkey(t) === tkey(v[0])) && selfOnly(v[0], s.s, lp, 0))
              lp.recur.set(s.s, v[0]);
          }
        }
      }
      // a location kept only because an enclosing loop keeps another one: both must hold
      for (let changed = true; changed; ) {
        changed = false;
        const ok = new Set(kept.map(([lp, loc]) => lp.j + '|' + loc));
        for (let i = kept.length - 1; i >= 0; i--)
          if (!kept[i][3].every(([M, loc]) => ok.has(M.j + '|' + loc) || (M.inv && M.inv.has(loc)))) {
            kept.splice(i, 1);
            changed = true;
          }
      }
      for (const [lp, , s] of kept) lp.keep.add(s.s);
      if (round === 0)
        for (const lp of live)
          lp.inv = new Set(
            [...(lp.X || [])].filter(([, s]) => lp.step.get(s.s) === 0 || lp.keep.has(s.s)).map(([loc]) => loc),
          );
      // pointer induction variables: the entry value of an iteration-start symbol used as an address is a pointer
      for (const xs of xBase) {
        const l = lin(xs.lp.E && valAt(xs.lp.E, xs.loc));
        if (!l) continue;
        const ones = [...l.t].filter(([, k]) => k === 1);
        if (ones.length === 1 && ones[0][0].kind !== 'X') ptr.add(ones[0][0]);
      }
      /** Environment: inputs; enclosing loops at their middle iteration, earlier loops at their last one, lp at k. */
      const envFor = (lp, k, alt, guard) => {
        const vals = new Map(),
          outs = new Map(); // enclosing loop → its values in its middle iteration
        return (s) => {
          if (vals.has(s)) return vals.get(s);
          let v;
          if (s.kind !== 'X') v = inputVal(s, alt, guard);
          else {
            const M = s.lp;
            const kk = M === lp ? k : encloses(M, lp) ? M.kmid : M.T !== undefined ? M.T - 1 : undefined;
            const outer = () => {
              let e = outs.get(M.parent);
              if (!e) outs.set(M.parent, (e = envFor(M.parent, M.parent ? M.parent.kmid : 0, alt, guard)));
              return e;
            };
            let d = kk === 0 || (M.keep && M.keep.has(s)) ? 0 : M.step.get(s); // in the first iteration: the entry value
            if (d === undefined && kk !== undefined && M.stepL && M.stepL.has(s)) {
              const L = M.stepL.get(s),
                env = outer();
              d = L.c;
              for (const [z, c] of L.t) d += c * tval({ o: 's', s: z }, env);
              if (Number.isNaN(d)) d = undefined;
            }
            if (d !== undefined && kk !== undefined && M.E) {
              const t0 = valAt(M.E, s.loc),
                env = outer();
              let e = tval(t0, env);
              // paths that enter with nearby values (iterations peeled off in front of an unrolled loop): the
              // largest of them, the count is off by a few iterations at most
              if (Number.isNaN(e) && t0 && t0.n < 40 && hasPhi(t0)) e = tvalNear(t0, env);
              v = Number.isNaN(e) ? undefined : (e + kk * d) | 0;
            } else if (kk > 0 && M.cst && M.cst.has(s)) v = M.cst.get(s);
            else if (kk !== undefined && kk <= 4096 && M.recur && M.recur.has(s) && M.E) {
              // follow the recurrence from the entry value, kk iterations (the values kept for the next question);
              // only from a value that does not stand for an unknown size: m <<= 1 until normalized starting from
              // N is not a size, it depends on data
              const key = (alt ? 'a' : '') + (guard ? 'g' : '') + NN;
              let memo = M.recSeq.get(s);
              if (!memo) M.recSeq.set(s, (memo = new Map()));
              let q = memo.get(key);
              const u0 = usedN;
              usedN = false;
              if (!q) {
                const v0 = tval(valAt(M.E, s.loc), outer());
                q = { vals: [v0], fromN: usedN, N: usedN };
                memo.set(key, q);
              }
              if (!q.fromN && q.vals.length <= kk) {
                const env = outer(),
                  t = M.recur.get(s);
                let cur = q.vals[q.vals.length - 1];
                const env2 = (z) => (z === s ? cur : env(z));
                while (q.vals.length <= kk && !Number.isNaN(cur)) q.vals.push((cur = tval(t, env2)));
                q.N = q.N || usedN;
              }
              usedN = u0 || q.N;
              const cur = q.vals[Math.min(kk, q.vals.length - 1)];
              v = q.fromN || q.vals.length <= kk || Number.isNaN(cur) ? undefined : cur;
            }
          }
          vals.set(s, v);
          return v;
        };
      };
      // ---- trip counts, in reverse postorder of the loop entries (outer and earlier loops first)
      const exitDir = (lp, x) => {
        // true: the loop is left when the branch is taken, false: when it is not taken, null: not an exit test
        const B = blocks[x];
        const ins = list[B.e - 1];
        const fall = x + 1 < nb && B.succ.includes(x + 1) ? x + 1 : -1;
        if (ins.br === 'b' || ins.br === 'cb') {
          const tb = tgtBlock(B.e - 1);
          if (tb < 0 || !isCond(ins) || fall < 0 || tb === fall) return null;
          const inT = lp.body.has(tb),
            inF = lp.body.has(fall);
          return inT === inF ? null : !inT;
        }
        return B.exit && fall >= 0 && lp.body.has(fall) ? true : null; // conditional return inside the loop
      };
      // does a value change from one iteration of lp to the next (its own or a nested loop's counters, values
      // loaded or returned inside a loop)?
      const varies = (t, lp, depth) => {
        if (!t || t.o === 'c' || depth > 12) return false;
        if (t.o === 's') return t.s.kind === 'X' ? encloses(lp, t.s.lp) : !!t.s.inLoop;
        if (t.o === 'sel' && (varies(t.F.a, lp, depth + 1) || varies(t.F.b, lp, depth + 1))) return true;
        return varies(t.a, lp, depth + 1) || varies(t.b, lp, depth + 1);
      };
      envLast = envFor;
      variesLast = varies;
      /** The exit test of a loop compares two values that change by a constant step each iteration (a counter
       *  and its bound): the iteration where it fires follows from the steps, checked by two exact tests. Only
       *  when neither value wraps around or changes sign on the way (every comparison then turns once at most);
       *  undefined: not such a test, the iterations are followed one by one. */
      const linearExit = (lp, rec, exitAt, envAt) => {
        let A, B;
        if (rec.o === 'f') {
          if (!rec.f || (rec.f.o !== 'sub' && rec.f.o !== 'res')) return undefined;
          [A, B] = [rec.f.a, rec.f.o === 'sub' ? rec.f.b : null];
        } else if (rec.o === 'z') [A, B] = [rec.a, null];
        else [A, B] = [rec.a, rec.step];
        const e0 = exitAt(0);
        if (e0 === null) return null;
        if (e0) return 1;
        const a = [],
          b = [];
        for (let k = 0; k < 3; k++) {
          const env = envAt(k);
          a.push(tval(A, env));
          b.push(B ? tval(B, env) : 0);
        }
        if (a.some(Number.isNaN) || b.some(Number.isNaN)) return undefined;
        const da = a[1] - a[0],
          db = b[1] - b[0];
        if (a[2] - a[1] !== da || b[2] - b[1] !== db) return undefined;
        const dd = da - db,
          d0 = a[0] - b[0];
        const fits = (v0, dv, K) => {
          const v = v0 + dv * K;
          return v >= -(2 ** 31) && v < 2 ** 31 && v < 0 === v0 < 0;
        };
        if (dd === 0) return undefined;
        // an equality test on a difference that steps past zero (a pointer compared with an end that is not a whole
        // number of steps away): with 32-bit wrap-around the difference is zero in some iteration only when the
        // power of two in the step divides the start; it did not hold in the first iteration, so it never does
        if ((rec.o === 'z' || (rec.o === 'f' && (rec.cc === 0 || rec.cc === 1))) && d0 % (dd & -dd)) return Infinity;
        const kz = Math.floor(-d0 / dd);
        for (let K = Math.max(1, kz - 1); K <= Math.max(1, kz + 2); K++) {
          if (K >= 2 ** 24 || !fits(a[0], da, K) || !fits(b[0], db, K)) return undefined;
          // the values there are the ones the steps give (no mask, no other loop's count in between)
          const env = envAt(K);
          if (tval(A, env) !== ((a[0] + da * K) | 0) || (B ? tval(B, env) : 0) !== ((b[0] + db * K) | 0))
            return undefined;
          const e = exitAt(K);
          if (e === null) return null;
          if (e) return exitAt(K - 1) === false ? K + 1 : undefined;
        }
        return undefined;
      };
      /** Executions of the entry block until the exit test in block x fires; null: cannot be followed;
       *  Infinity: it never fires. A test that is the same in every iteration (a loop the compiler duplicated
       *  for both outcomes of a condition) fires in the first one or never; when it cannot be decided, never. */
      const tripsAt = (lp, x, alt) => {
        const rec = recs[x];
        const dir = exitDir(lp, x);
        const envs = new Map(); // iteration → its values (asked for again by the tests below)
        const envAt = (k) => {
          let e = envs.get(k);
          if (!e) envs.set(k, (e = envFor(lp, k, alt, false)));
          return e;
        };
        const exitAt = (k) => {
          const h = recHolds(rec, envAt(k));
          return h === null ? null : h === dir;
        };
        const parts = rec.o === 'f' ? (rec.f ? [rec.f.a, rec.f.b] : []) : [rec.a, rec.step];
        if (parts.length && !parts.some((t) => varies(t, lp, 0))) return exitAt(0) ? 1 : Infinity;
        const quick = linearExit(lp, rec, exitAt, envAt);
        if (quick !== undefined) return quick;
        return tripsSlow(lp, exitAt, rec, envAt);
      };
      const tripsSlow = (lp, exitAt, rec, envAt) => {
        for (let k = 0; k < 64; k++) {
          const e = exitAt(k);
          if (e === null) return null;
          if (e) return k + 1;
        }
        // eq/ne test: solve for the iteration where the tested value reaches zero
        const z0 = recZero(rec, envAt(0)),
          sl = (recZero(rec, envAt(1)) - z0) | 0;
        if (!Number.isNaN(z0) && sl) {
          const k = -z0 / sl;
          if (Number.isInteger(k) && k >= 64 && k < 2 ** 30 && exitAt(k) === true && exitAt(k - 1) === false)
            return k + 1;
        }
        // ordered test: the exit condition becomes true and stays true
        let lo = 63,
          hi = 128;
        for (; hi < 2 ** 30; hi *= 2) {
          const e = exitAt(hi);
          if (e === null) return null;
          if (e) break;
          lo = hi;
        }
        if (hi >= 2 ** 30) return Infinity;
        while (hi - lo > 1) {
          const mid = Math.floor((lo + hi) / 2);
          if (exitAt(mid)) hi = mid;
          else lo = mid;
        }
        return exitAt(hi) && exitAt(hi - 1) === false ? hi + 1 : null;
      };
      const exitsOf = (lp) =>
        [...lp.body]
          .filter((x) => recs[x] && !dead[x] && exitDir(lp, x) !== null)
          .sort(
            (a, b) =>
              +blocks[b].succ.includes(lp.H) - +blocks[a].succ.includes(lp.H) || +(b === lp.H) - +(a === lp.H) || a - b,
          );
      for (const lp of live)
        for (const x of exitsOf(lp)) {
          const r = recs[x];
          if (r.o === 'f' && r.f) [r.f.a, r.f.b].forEach((t) => noteBound(lp, t, 0));
          else if (r.o !== 'f') [r.a, r.step].forEach((t) => noteBound(lp, t, 0));
        }
      // the loop ends at the first exit test that fires; tests that cannot be followed (data-dependent) are skipped
      const firstExit = (lp, exits) => {
        let best = null,
          data = 0;
        for (const x of exits) {
          const t1 = tripsAt(lp, x, false);
          if (t1 === null || tripsAt(lp, x, true) !== t1) {
            data++;
            continue;
          }
          if (t1 !== Infinity && (!best || t1 < best.T)) best = { T: t1, x };
        }
        if (best) best.data = data;
        return best;
      };
      for (const lp of live.slice().sort((a, b) => pos[a.H] - pos[b.H])) {
        const exits = exitsOf(lp);
        let best = firstExit(lp, exits);
        // a loop that a data test may also leave (a search, a string): counted once, its counter bound kept as max
        lp.out.max = best && best.data ? best.T : 0;
        if (best && best.data) best = null;
        if (!best) {
          // trip count unknown: one pass through the body (the entry block twice when the loop tests at the top)
          lp.exitB = exits.length
            ? exits[0]
            : ([...lp.body].find((x) => blocks[x].succ.some((s) => !lp.body.has(s))) ?? -1);
          lp.T = lp.exitB === lp.H && lp.body.size > 1 ? 2 : 1;
          lp.out.kind = 'unknown';
        } else {
          lp.T = best.T;
          lp.exitB = best.x;
          // constant or a function of N: evaluate again for another N
          NN = 2 * N + 3;
          const b2 = firstExit(lp, exits);
          NN = N;
          lp.out.kind = b2 && b2.T === lp.T ? 'const' : 'n';
        }
        // a third loop inside two others whose counts all come from the assumed size: N³ and more says little
        // about a real program (sizes of nested loops are seldom all large), so it is counted once, marked capped
        let nOut = 0;
        for (let M = lp.parent; M; M = M.parent) if (M.out.kind === 'n' || M.out.capped) nOut++;
        lp.out.capped = 0;
        if (lp.out.kind === 'n' && nOut >= 2) {
          lp.out.capped = lp.exitB === lp.H && lp.body.size > 1 ? lp.T - 1 : lp.T;
          lp.T = lp.exitB === lp.H && lp.body.size > 1 ? 2 : 1;
          lp.out.kind = 'unknown';
        }
        // iterations: executions of the body (a loop tested at the top runs its test once more)
        lp.out.trips = lp.exitB === lp.H && lp.body.size > 1 ? lp.T - 1 : lp.T;
        lp.kmid = Math.max(0, Math.floor((lp.T - 1) / 2));
      }
      // ---- branch probabilities (taken = the branch record holds)
      takenP = new Float64Array(nb).fill(NaN);
      guessed.fill(0);
      for (const b of rpo) {
        const rec = recs[b];
        if (!rec) continue;
        const lp = inner[b];
        const ks = [];
        if (lp && lp.T > 1) {
          const n = Math.min(lp.T, 33);
          for (let j = 0; j < n; j++) ks.push(Math.round((j * (lp.T - 1)) / (n - 1)));
        } else ks.push(0);
        let yes = 0,
          ok = true;
        for (const k of ks) {
          const h1 = recHolds(rec, envFor(lp, k, false, true)),
            h2 = recHolds(rec, envFor(lp, k, true, true));
          if (h1 === null || h1 !== h2) {
            ok = false;
            break;
          }
          if (h1) yes++;
        }
        if (ok) takenP[b] = yes / ks.length;
      }
      // ---- pass 2: expected executions per call
      prob = blocks.map(() => new Map());
      res.freq.fill(0);
      const flow = new Float64Array(nb);
      flow[0] = 1;
      for (const b of rpo) {
        const B = blocks[b];
        let fl = flow[b];
        const lp = byH.get(b);
        if (lp) {
          lp.out.entry = fl;
          fl *= lp.T;
        }
        res.freq[b] = fl;
        if (!fl) continue;
        const ins = list[B.e - 1];
        const succ = B.succ.slice();
        if (B.exit && succ.length) succ.push('ret');
        const p = prob[b];
        // leaving loops: the main exit of a loop carries its entry flow out, other exits nothing
        let rest = 1;
        const stay = [];
        for (const s of succ) {
          const left = [];
          for (let M = inner[b]; M; M = M.parent) if (s === 'ret' || !M.body.has(s)) left.push(M);
          const M = left.find((x) => x.exitB === b);
          // leaving loops whose trip count is unknown: an ordinary branch (which exit fires is not known, and the
          // code behind every exit stays live for the next round)
          if (!left.length || (!M && left.every((x) => x.out.kind === 'unknown'))) {
            stay.push(s);
            continue;
          }
          const pe = M ? Math.min(1, M.out.entry / fl) : 0;
          p.set(s, pe);
          rest -= pe;
        }
        rest = Math.max(0, rest);
        if (stay.length === 1) p.set(stay[0], rest);
        else if (stay.length === 2 && isCond(ins) && ins.br !== 'tb') {
          const takenS = B.exit ? 'ret' : tgtBlock(B.e - 1);
          if (Number.isNaN(takenP[b]))
            takenP[b] = guessP(
              b,
              takenS,
              stay.find((s) => s !== takenS),
            );
          const tk = takenP[b];
          for (const s of stay) p.set(s, rest * (s === takenS ? tk : 1 - tk));
        } else for (const s of stay) p.set(s, rest / stay.length);
        for (const [s, q] of p) if (s !== 'ret' && pos[s] > pos[b]) flow[s] += fl * q;
      }
    }
    // arguments of each call: constants (also from this function's own known arguments: f(n - 1) with n = 12), and
    // values that depend on data rather than on a size (NaN): a value loaded or returned inside a loop, the value
    // after a loop whose trip count is unknown, an argument that depends on data in the caller, a value the
    // analysis cannot follow (floating point, unsupported instructions)
    const keyOf = (z) =>
      z.kind === 'in' ? (z.reg !== undefined ? 'r' + z.reg : z.slot) : z.kind === 'ld' ? z.akey : null;
    const known = (z) => {
      if (z.inLoop && !fixedField(z)) return undefined;
      const k = keyOf(z);
      const v = k && args ? args.get(k) : undefined;
      return v === undefined || Number.isNaN(v) ? undefined : v;
    };
    const dataDep = (t, d) => {
      if (!t) return true;
      if (t.o === 'c' || d > 12) return false;
      if (t.o === 's') {
        const z = t.s,
          k = keyOf(z);
        return (
          (z.inLoop && (z.kind === 'ld' || z.kind === 'ret') && !fixedField(z)) ||
          (z.kind === 'X' && z.lp.out.kind === 'unknown') ||
          (!!k && !!args && Number.isNaN(args.get(k)))
        );
      }
      if (t.o === 'sel' && (dataDep(t.F.a, d + 1) || (t.F.b && dataDep(t.F.b, d + 1)))) return true;
      // one of a few constants picked by a test (a flag turned into a count: nx = x != 0 ? 3 : 2): not a size
      if ((t.o === 'sel' || t.o === 'phi') && fewConsts(t, 0)) return true;
      return dataDep(t.a, d + 1) || dataDep(t.b, d + 1);
    };
    const fewConsts = (t, d) => {
      if (!t || d > 4) return false;
      if (t.o === 'sel' || t.o === 'phi') return fewConsts(t.a, d + 1) && fewConsts(t.b, d + 1);
      const l = lin(t);
      return !!l && l.t.size === 0;
    };
    const argVal = (t) => {
      if (t === undefined) return undefined;
      const v = tval(t, known);
      if (!Number.isNaN(v)) return v;
      return dataDep(t, 0) ? NaN : undefined;
    };
    for (const [at, a] of X.callArgs) {
      const m = new Map();
      const put = (key, t) => {
        const v = argVal(t);
        if (v !== undefined) m.set(key, v);
      };
      a.r.forEach((t, i) => put('r' + i, t));
      a.s.forEach((t, j) => put('S' + 4 * j, t));
      for (const [key, t] of a.m) put(key, t);
      if (m.size) res.callArgs.set(at, m);
      // a call in a loop with a known count whose arguments change with its counters (the recursive call in
      // for (; k > 1; k -= 2) acc += fib(k - 1)): the arguments of every iteration, the enclosing loops in the middle
      const b = g.blockOf[idxOf.get(at)];
      const lp = b >= 0 ? inner[b] : null;
      const trips = lp ? lp.out.trips : 0;
      const all = [...a.r.map((t, i) => ['r' + i, t]), ...a.s.map((t, j) => ['S' + 4 * j, t]), ...a.m];
      if (!lp || !envLast || lp.out.kind === 'unknown' || trips < 1 || trips > 64) continue;
      // only a recursive call uses them (the others: the arguments of the middle iteration)
      const cin = list[idxOf.get(at)];
      if (!ctx.recur || !cin || !ctx.recur.has(cin.target >>> 0)) continue;
      if (!all.some(([, t]) => t && variesLast(t, lp, 0))) continue;
      const per = [];
      for (let k = 0; k < trips; k++) {
        const mk = new Map();
        for (const [key, t] of all) {
          if (t === undefined) continue;
          // the loop's values from this function's known arguments only, not from an assumed size N
          const E = envLast(lp, k, false, false);
          usedN = false;
          const v = tval(t, (z) => (z.kind === 'X' ? E(z) : known(z)));
          if (!Number.isNaN(v) && !usedN) mk.set(key, v);
          else if (dataDep(t, 0)) mk.set(key, NaN);
        }
        per.push(mk);
      }
      res.callArgsIter.set(at, per);
    }
    // ---- what a call of this function writes through its pointer arguments r0-r3 (for its callers): the fields it
    // always sets, with their values in terms of the arguments (an _init function filling a structure), or 'any'
    // (an array, a loop, a callee that writes through it). Writes through pointers read from memory or returned by
    // calls go elsewhere (not into the caller's stack variables).
    if (!own) {
      const sum = { w: [null, null, null, null] };
      // lens: for 'any', how far from the argument it writes (bytes, in terms of the arguments); unb: no bound known
      const W = (r) => (sum.w[r] = sum.w[r] || { any: false, ex: new Map(), lens: [], unb: false });
      const baseOf = (t, d) => {
        const l = lin(t);
        if (!l || d > 4) return null;
        if (l.t.get(SP0.s)) return null; // own frame
        const ones = [...l.t].filter(([, k]) => k === 1);
        if (ones.length !== 1) return null;
        const z = ones[0][0];
        if (z.kind === 'in' && z.reg !== undefined && z.reg < 4) return { r: z.reg, off: l.t.size === 1 ? l.c : null };
        if (z.kind === 'X' && z.lp.E) {
          const b = baseOf(valAt(z.lp.E, z.loc), d + 1);
          return b && { r: b.r, off: null };
        }
        return null;
      };
      const onlyArgs = (t, d) =>
        !!t &&
        d < 16 &&
        (t.o === 'c' ||
          (t.o === 's'
            ? t.s.kind === 'in' && t.s.reg !== undefined && t.s.reg < 4
            : t.o !== 'sel' && t.o !== 'phi' && onlyArgs(t.a, d + 1) && onlyArgs(t.b, d + 1)));
      const once = (b) => !inner[b] && Math.abs(res.freq[b] - 1) < 1e-6;
      for (const s of X.stores || []) {
        const b = baseOf(s.addr, 0);
        if (!b) continue;
        const w = W(b.r);
        if (b.off === null) w.any = w.unb = true;
        else {
          const val = once(s.b) && onlyArgs(s.v, 0) && !w.ex.has(b.off) ? s.v : null;
          w.ex.set(b.off, { size: s.size, val });
        }
      }
      for (const c of X.calls || []) {
        const cs = c.ins.br === 'bl' ? sums.get(c.ins.target >>> 0) : null;
        for (let j = 0; j < 4; j++) {
          const b = baseOf(c.r[j], 0);
          if (!b || (cs && !cs.w[j])) continue;
          const w = W(b.r);
          if (!cs || cs.w[j].any || b.off === null) {
            w.any = true;
            // a memset/memcpy or a callee with a bounded write, its length from this function's arguments
            const n =
              b.off === null || !cs
                ? null
                : cs.len !== undefined
                  ? c.r[cs.len]
                  : !cs.w[j].unb && cs.w[j].lens.length === 1
                    ? subst(cs.w[j].lens[0], c.r)
                    : null;
            if (n && onlyArgs(n, 0) && w.lens.length < 4) w.lens.push(tn('add', n, K(b.off)));
            else w.unb = true;
          } else for (const [o, x] of cs.w[j].ex) w.ex.set(b.off + o, { size: x.size, val: null });
        }
      }
      res.sum = sum;
    }
    // ---- pass 3: cycles per instruction
    const ctxT = { inIT: false, taken: false, ea: 0x20000000, divA: 1 << 16, divB: 1 << 8 };
    // one timer per ELF and core, reset for each function: a new timer per function stays reachable from the decoded
    // instructions (Timer.stat keeps its record in ins._st, ins._stT), ~200 MB on 20 000 functions
    if (!ctx.tm || ctx.tm.core !== core) ctx.tm = { core, t: new TM.Timer(core) };
    const tm = ctx.tm.t;
    tm.reset();
    const run = (b, next, out) => {
      const B = blocks[b];
      let sum = 0;
      for (let i = B.s; i < B.e; i++) {
        const ins = list[i];
        ctxT.inIT = ins.itc !== undefined && ins.itc >= 0;
        if (i < B.e - 1 || !ENDS[ins.br]) ctxT.taken = isCall(ins);
        else if (!isCond(ins) || ins.br === 'tb') ctxT.taken = true;
        else if (ins.br === 'b' || ins.br === 'cb') ctxT.taken = next === tgtBlock(i) && next !== b + 1;
        else ctxT.taken = next === 'ret';
        const before = tm.now();
        let c = 1;
        try {
          tm.account(ins, true, ctxT);
          c = tm.now() - before;
        } catch (e) {
          /* the model cannot time it: one cycle */
        }
        if (out) out[i] = c;
        sum += c;
      }
      return sum;
    };
    const likely = (b) => {
      let best = -1,
        bp = -1;
      for (const [s, q] of prob[b]) if (q > bp + 1e-9 || (Math.abs(q - bp) <= 1e-9 && s === b + 1)) [best, bp] = [s, q];
      return best;
    };
    const done = new Uint8Array(nb);
    const nextOn = new Map(); // block → successor used for its cost
    const tmp = new Float64Array(list.length);
    // loops, innermost first: the most likely path through the body, three iterations in a row
    for (const lp of live.slice().sort((a, b) => a.body.size - b.body.size)) {
      const path = [lp.H];
      const seen = new Set(path);
      for (let cur = lp.H; ; ) {
        let nx = -1,
          np = -1;
        for (const [s, q] of prob[cur])
          if (
            s !== 'ret' &&
            lp.body.has(s) &&
            !seen.has(s) &&
            (q > np + 1e-9 || (Math.abs(q - np) <= 1e-9 && s === cur + 1))
          )
            [nx, np] = [s, q];
        if (nx < 0) break;
        path.push(nx);
        seen.add(nx);
        cur = nx;
      }
      tm.reset();
      const per = [];
      for (let it = 0; it < 3; it++) {
        let sum = 0;
        path.forEach((b, j) => (sum += run(b, j + 1 < path.length ? path[j + 1] : lp.H, it === 2 ? tmp : null)));
        per.push(sum);
      }
      path.forEach((b, j) => {
        if (done[b]) return;
        done[b] = 1;
        nextOn.set(b, j + 1 < path.length ? path[j + 1] : lp.H);
        for (let i = blocks[b].s; i < blocks[b].e; i++) res.cost[i] = tmp[i];
      });
      lp.out.steady = per[2];
      lp.out.cold = Math.max(0, per[0] - per[2]);
      res.extra[blocks[lp.H].s] += lp.out.entry * lp.out.cold;
    }
    // other blocks: once with a fresh pipeline (outside loops) or after a warm-up pass (inside loops)
    const blockCost = (b, next) => {
      tm.reset();
      if (inner[b]) run(b, next, null);
      run(b, next, tmp);
    };
    for (let b = 0; b < nb; b++) {
      if (done[b]) continue;
      const nx = likely(b);
      nextOn.set(b, nx);
      blockCost(b, nx);
      for (let i = blocks[b].s; i < blocks[b].e; i++) res.cost[i] = tmp[i];
    }
    // the other direction of a conditional branch costs differently (a taken branch refills the pipeline); M7
    // mispredicts the exit of a loop once per entry and a data-dependent branch about every other time
    for (let b = 0; b < nb; b++) {
      if (!res.freq[b] || prob[b].size < 2) continue;
      const i = blocks[b].e - 1;
      const ins = list[i];
      if (!isCond(ins) || ins.br === 'tb') continue;
      const used = nextOn.get(b);
      blockCost(b, used);
      const base = tmp[i];
      for (const [s, q] of prob[b]) {
        if (s === used || !q) continue;
        blockCost(b, s);
        res.cost[i] += q * (tmp[i] - base);
      }
      const lp = inner[b];
      if (core.bpMispredict && lp) {
        if (lp.exitB === b) res.extra[i] += lp.out.entry * core.bpMispredict;
        else if (guessed[b]) res.cost[i] += Math.min(takenP[b], 1 - takenP[b]) * core.bpMispredict;
      }
    }
    return res;
  }

  /** Source line of a loop: the line of its loop condition (for/while/do-while). That is the conditional backward
   *  jump, or, when the loop jumps back unconditionally, the conditional jump that leaves it; else the first
   *  instruction, else any instruction with a line. The first instruction alone often belongs to the first
   *  statement of the body that the compiler moved to the top. */
  function loopLine(elf, L, g, list) {
    const ok = (lf) => lf && lf.line > 0;
    const inLoop = new Set(L.ins.map((i) => i.addr));
    const headAddr = list[g.blocks[L.head].s].addr;
    const lastOf = (b) => list[g.blocks[b].e - 1];
    // the test that closes an iteration: a jump back to the head, a conditional exit whose fall-through is the head,
    // or, when the latch only falls through into the head (the first statement of the body placed in front of it),
    // the conditional jump into that latch
    const tests = [];
    // a conditional return (it eq; popeq {…, pc}) tests in the comparison in front of it
    const cmpOf = (blk) => {
      for (let i = g.blocks[blk].e - 1; i >= g.blocks[blk].s; i--)
        if (/^(cmp|cmn|tst|teq)/.test(list[i].mn)) return { addr: list[i].addr, cond: 0 };
      return null;
    };
    const exitTest = (blk) => {
      const t = lastOf(blk);
      if (!isCond(t)) return null;
      if (t.br === 'b' || t.br === 'cb') return t.target >= 0 && !inLoop.has(t.target) ? t : null;
      return ENDS[t.br] ? cmpOf(blk) : null;
    };
    for (const b of L.latches) {
      const t = lastOf(b);
      if (t.br === 'b' || t.br === 'cb') {
        if (isCond(t)) tests.push(t);
        else if (t.target === headAddr) {
          tests.push(t);
          // jump back after a conditional exit: the exit is the loop's test
          if (g.blocks[b].s === g.blocks[b].e - 1)
            for (const p of g.blocks[b].pred) {
              const x = L.body.has(p) && p + 1 === b ? exitTest(p) : null;
              if (x) tests.push(x);
            }
        }
      } else if (ENDS[t.br]) {
        const x = isCond(t) ? cmpOf(b) : null;
        if (x) tests.push(x);
      } else
        for (const p of g.blocks[b].pred) {
          const pt = lastOf(p);
          if (L.body.has(p) && isCond(pt) && pt.target === list[g.blocks[b].s].addr) tests.push(pt);
        }
    }
    const latch = tests.sort((a, b) => isCond(b) - isCond(a) || b.addr - a.addr)[0];
    // a loop entered at its condition tests it in the head block; other exits are breaks
    const hb = g.blocks[L.head];
    const exits = L.ins
      .filter((i) => (i.br === 'b' || i.br === 'cb') && isCond(i) && i.target >= 0 && !inLoop.has(i.target))
      .sort((a, b) => b.addr - a.addr);
    const exit = exits.find((i) => i.addr >= list[hb.s].addr && i.addr <= list[hb.e - 1].addr) || exits[0];
    const order = latch && isCond(latch) ? [latch, exit] : [exit, latch];
    for (const ins of order.concat(
      L.ins.find((i) => i.addr === L.addr),
      L.ins,
    )) {
      const lf = ins ? ELF.lineFor(elf, ins.addr) : null;
      if (ok(lf)) return lf;
    }
    return ELF.lineFor(elf, L.addr);
  }

  // ================================================================ sugestie: wzorce
  // floating-point helpers of the run-time ABI (RTABI32, "The floating-point helper functions"), incl. the compares
  // that return flags (__aeabi_cdcmple, __aeabi_cfcmpeq…), and their libgcc/compiler-rt names
  const SOFT_D =
    /^__aeabi_(d(add|sub|rsub|mul|div|cmp\w*|2\w+)|cdr?cmp(eq|le)|[iul]2d|ui2d|ul2d|f2d)$|^__(add|sub|mul|div|neg|cmp|eq|ne|lt|le|gt|ge|unord)df[23]$|^__(fix|fixuns)df\w+$|^__float\w*df$|^__extendsfdf2$|^__truncdfsf2$/;
  const SOFT_F =
    /^__aeabi_(f(add|sub|rsub|mul|div|cmp\w*|2(iz|uiz|lz|ulz))|cfr?cmp(eq|le)|[iul]2f|ui2f|ul2f)$|^__(add|sub|mul|div|neg|cmp|eq|ne|lt|le|gt|ge|unord)sf[23]$|^__(fix|fixuns)sf\w+$|^__float\w*sf$/;
  const SOFT_DIV = /^__aeabi_(u?idiv(mod)?|u?ldivmod)$|^__(u?divsi3|u?modsi3|u?divdi3|u?moddi3|udivmoddi4)$/;
  // conversions between 64-bit integers and float/double are calls also with an FPU: VCVT converts only 32-bit
  // integers (Armv7-M ARM DDI 0403E A7.7.225, Armv8-M ARM DDI 0553 "VCVT (between floating-point and integer)");
  // GCC 14 and clang 23 call __aeabi_l2f, __aeabi_d2lz… on M4, M7 (FPv5-D16) and M55 alike
  const SOFT_CVT64 = /^__aeabi_(u?l2[fd]|[fd]2u?lz)$|^__float(un)?di[sd]f$|^__fix(uns)?[sd]fdi$/;
  /** Typical operands of a soft-float helper, from r0 (1.5 and 2.5, an integer 1000 for conversions), or null. */
  function softTypical(f) {
    const names = [f.base || f.name, f.name].concat(f.aliases || []);
    const d = names.some((n) => SOFT_D.test(n)),
      s = names.some((n) => SOFT_F.test(n));
    if (!d && !s) return null;
    const is = (re) => names.some((n) => re.test(n));
    if (is(/^__aeabi_u?l2[fd]$|^__floatu?di[sd]f$/)) return [1000, 0];
    if (is(/[iul]2[fd]$|^__float\w*[sd]f$/)) return [1000];
    if (is(/f2d$|^__extendsfdf2$/)) return [0x3fc00000];
    // one operand: conversions to an integer or to float, negation
    if (is(/^__aeabi_d2\w+$|^__(fix|fixuns)df\w+$|^__truncdfsf2$|^__negdf2$/)) return [0, 0x3ff80000];
    if (is(/^__aeabi_f2\w+$|^__(fix|fixuns)sf\w+$|^__negsf2$/)) return [0x3fc00000];
    return d ? [0, 0x3ff80000, 0, 0x40040000] : [0x3fc00000, 0x40200000];
  }
  const DOUBLE_LIBM = new RegExp(`^(${LIBM})$`);

  function nameOf(ctx, addr) {
    const f = ELF.funcAt(ctx.elf, addr);
    return f ? f.name : '';
  }

  /** The timing model keeps its per-instruction record in the instruction (Timer.stat: ins._st, ins._stT); a
   *  record left there keeps the timer and its statistics alive (~200 MB on 20 000 functions), and the analysis
   *  never reads it. */
  function unstat(list) {
    for (const ins of list)
      if (ins._stT) {
        ins._st = null;
        ins._stT = null;
      }
  }
  /** TM.staticLoop without the timer left in the instructions of the loop. */
  function loopTiming(ins, core, iters) {
    try {
      return TM.staticLoop(ins, core, iters);
    } finally {
      unstat(ins);
    }
  }

  // ================================================================ analiza całego ELF
  /** Phases of the analysis with their share of the time (a large ELF), for a progress bar. */
  const PHASES = [
    ['dis', 'dekodowanie instrukcji', 8],
    ['cfg', 'graf przepływu', 6],
    ['est', 'szacunek cykli', 60],
    ['fn', 'koszt linii i pętli', 18],
    ['incl', 'koszt z wywołanymi funkcjami', 4],
    ['sug', 'sugestie', 4],
  ];
  /** Progress of an analysis from the value analyzeSteps yields (phase index + fraction done): { pct, label }. */
  function progressOf(v) {
    const k = Math.min(PHASES.length - 1, Math.floor(v));
    let pct = 0;
    for (let i = 0; i < k; i++) pct += PHASES[i][2];
    pct += PHASES[k][2] * Math.min(1, v - k);
    return { pct: Math.min(100, pct), label: PHASES[k][1] };
  }
  /**
   * opts: { core: timing model, iters: assumed loop trips, stats: Map addr→{n,cyc,stall,br,why} (emulator run),
   *         overrides: categories set by hand }
   */
  function analyze(elf, opts) {
    const it = analyzeSteps(elf, opts);
    for (;;) {
      const r = it.next();
      if (r.done) return r.value;
    }
  }
  /** Runs a helper generator inside analyzeSteps, reporting progress v at each of its pauses; returns its result. */
  function* steps(it, v) {
    for (;;) {
      const r = it.next();
      if (r.done) return r.value;
      yield v;
    }
  }
  /**
   * analyze() in steps: a generator that yields between functions (the value: phase index + fraction done, see
   * progressOf) and returns the analysis. A large ELF (tens of thousands of functions) takes seconds; run in slices
   * it does not block the page. The state of one analysis is its own (ctx below): analyses of the same ELF may run
   * interleaved and share only the memory image and the decoded instructions.
   */
  function* analyzeSteps(elf, opts) {
    opts = opts || {};
    const core = opts.core || TM.CORES.m4;
    const N = opts.iters || 16;
    const stats = opts.stats || null;
    const ctx = Object.create(context(elf));
    const fns = classify(elf, opts.overrides);
    const nf = fns.length || 1;
    const byAddr = new Map(fns.map((f) => [f.addr, f]));
    const lines = new Map();
    const loops = [];
    let totDyn = 0;
    const lists = new Map();
    for (let i = 0; i < fns.length; i++) {
      lists.set(fns[i], disasmFn(ctx, fns[i].fn));
      yield (i + 1) / nf;
    }
    ctx.clobber = yield* steps(clobberSets(ctx, fns, lists), 1);
    ctx.gw = yield* steps(globalWrites(ctx, fns, lists), 1);
    const gs = new Map();
    for (let i = 0; i < fns.length; i++) {
      const f = fns[i];
      try {
        gs.set(f, cfg(ctx, f.fn, lists.get(f)));
      } catch (e) {
        gs.set(f, null);
      }
      yield 1 + (i + 1) / nf;
    }
    ctx.cold = coldFns(fns, lists, gs);
    // rare by name (not merely never returning: main and a task loop never return either)
    ctx.rare = new Set(fns.filter((f) => COLD_RE.test(f.base || f.name)).map((f) => f.addr >>> 0));
    ctx.recur = recursiveFns(fns, lists);
    yield 2;
    // callees first: what each one writes through its pointer arguments is known when its callers are estimated
    ctx.sums = new Map();
    const ses = new Map();
    let k = 0;
    for (const f of bottomUp(fns, lists)) {
      const g = gs.get(f);
      yield 2 + k++ / nf;
      if (!g) continue;
      try {
        const se = staticEstimate(ctx, f, lists.get(f), g, core, N);
        ses.set(f, se);
        if (se.sum) {
          // memset/memcpy: the length argument bounds what they write
          const m = MEMFN.exec(f.base || f.name);
          if (m) se.sum.len = /^__aeabi_mem(set|clr)/.test(m[0]) ? 1 : 2;
          ctx.sums.set(f.addr >>> 0, se.sum);
        }
      } catch (e) {
        /* code the estimate cannot follow: no estimate (below) */
      } finally {
        unstat(lists.get(f));
      }
    }
    k = 0;
    for (const f of fns) {
      yield 3 + k++ / nf;
      const list = lists.get(f);
      f.nIns = list.length;
      let g = gs.get(f),
        se = ses.get(f) || null;
      ses.delete(f);
      if (!g || !se) {
        g = g || { blocks: [], blockOf: new Int32Array(list.length), loops: [], depth: new Uint8Array(0) };
        se = null;
      }
      const cost = se ? se.cost : new Float64Array(list.length).fill(1);
      f.est = 0;
      f.site = new Map(); // call address → executions per call (static estimate)
      f.siteArgs = se ? se.callArgs : new Map(); // call address → constant arguments
      f.siteIncl = new Map(); // call address → cycles of one execution of the call, with the callee's calls
      f.inputs = se ? se.inputs : new Set(); // arguments the estimate depends on
      f.indirect = 0;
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
      // static cycles of each instruction per call: cost of one execution × expected executions, plus the first
      // iteration of a loop that starts here
      const w = new Float64Array(list.length);
      list.forEach((ins, i) => {
        const fr = se ? se.freq[g.blockOf[i]] : 1;
        w[i] = cost[i] * fr + (se ? se.extra[i] : 0);
        f.est += w[i];
        if (
          isCall(ins) ||
          (ins.br === 'b' && ins.target >= 0 && (ins.target < f.addr || ins.target >= f.addr + f.size))
        )
          f.site.set(ins.addr, fr);
        if (ins.br === 'blxr') f.indirect++;
        const st = stats ? stats.get(ins.addr) : null;
        if (st) f.dyn += st.cyc;
        if (
          (ins.br === 'bl' || (ins.br === 'b' && (ins.target < f.addr || ins.target >= f.addr + f.size))) &&
          ins.target >= 0
        )
          f.calls.push({ addr: ins.addr, i, target: ins.target, name: nameOf(ctx, ins.target), tail: ins.br === 'b' });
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
      f.loops = g.loops.map((L, j) => {
        const sl = se ? se.loops[j] : null;
        const lp = {
          fn: f,
          addr: L.addr,
          depth: L.depth,
          inner: L.inner,
          ifs: L.ifs,
          ifBranches: L.ifBranches,
          ins: L.ins,
          line: loopLine(elf, L, g, list),
          est: L.ins.reduce((a, ins) => a + w[at.get(ins)], 0),
          dyn: stats ? L.ins.reduce((a, ins) => a + ((stats.get(ins.addr) || {}).cyc || 0), 0) : 0,
          iters: stats ? (stats.get(L.addr) || {}).n || 0 : 0,
          // static: iterations per entry ('const' from the code, 'n' from the assumed size N, 'unknown': N assumed),
          // entries per call of the function, cycles of one iteration in the steady state
          trips: sl
            ? {
                n: sl.trips,
                kind: sl.kind,
                max: sl.max,
                capped: sl.capped || 0,
                entry: sl.entry,
                steady: sl.steady,
                cold: sl.cold,
              }
            : null,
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
            const r = loopTiming(L.ins, core, 4);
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
    }
    // static estimate with the functions it calls: each call site × its executions per call; a recursive call counts
    // the callee once (its own calls are not followed again). A callee given constant arguments that its estimate
    // reads (a size, a buffer address) is estimated again with them (memset(buf, 0, 64) runs 64 bytes, not N).
    const incl = new Map();
    const stack = [];
    const spec = new Map();
    const busy = new Set(); // estimates being made: a recursion that comes back with the same arguments
    let budget = 2 * fns.length + 64,
      recBudget = 512;
    const callCost = (t, args, depth) => {
      // a recursive call with known arguments (fib(k - 1) with k = 12) is followed down to its end: each argument
      // set once (memoized), at most 64 levels deep and 512 estimates in all
      const rec = stack.includes(t);
      // a rarely run function (the large-argument reduction of sinf) and what it calls: not estimated again for
      // each argument set, its share of the time is small
      const cold = ctx.rare.has(t.addr >>> 0) || stack.some((x) => ctx.rare.has(x.addr >>> 0));
      const key =
        args && !cold && (depth <= 3 || (rec && depth <= 64)) && t.inputs
          ? [...args].filter(([k]) => t.inputs.has(k))
          : [];
      if (!key.length || !t.g || !t.g.rpo) return inclOf(t);
      const id = t.addr + '|' + key.join(';');
      if (spec.has(id)) return spec.get(id);
      if (busy.has(id) || budget <= 0 || (rec && recBudget <= 0)) {
        if (rec) t.recCut = true;
        return inclOf(t);
      }
      if (rec) {
        recBudget--;
        t.recFollowed = true;
      } else budget--;
      let s = 0;
      stack.push(t);
      busy.add(id);
      try {
        const se = staticEstimate(ctx, t, t.list, t.g, core, N, new Map(key));
        t.list.forEach((ins, i) => (s += se.cost[i] * se.freq[t.g.blockOf[i]] + se.extra[i]));
        for (const c of t.calls) {
          const u = byAddr.get(c.target),
            n = se.freq[t.g.blockOf[c.i]];
          const per = se.callArgsIter.get(c.addr);
          if (u && n && per && (u === t || stack.includes(u)))
            s += (n / per.length) * per.reduce((a, m) => a + callCost(u, m, depth + 1), 0);
          else if (u && n) s += n * callCost(u, se.callArgs.get(c.addr), depth + 1);
        }
      } catch (e) {
        s = NaN;
      } finally {
        stack.pop();
        busy.delete(id);
        unstat(t.list);
      }
      if (Number.isNaN(s)) s = inclOf(t);
      spec.set(id, s);
      return s;
    };
    const inclOf = (f) => {
      if (incl.has(f)) return incl.get(f);
      const k = stack.indexOf(f);
      if (k >= 0) {
        for (const x of stack.slice(k)) x.recursive = true;
        return f.est;
      }
      stack.push(f);
      let s = f.est,
        unknown = f.loops.some((L) => L.trips && L.trips.kind === 'unknown' && !L.trips.capped),
        capped = f.loops.some((L) => L.trips && L.trips.capped),
        indirect = f.indirect > 0;
      for (const c of f.calls) {
        const t = byAddr.get(c.target),
          n = f.site.get(c.addr) || 0;
        if (t === f) f.recursive = true; // calls itself: counted once, like any recursion
        if (!t || !n || t === f) continue;
        const one = callCost(t, f.siteArgs.get(c.addr), 1);
        f.siteIncl.set(c.addr, one);
        s += n * one;
        unknown = unknown || t.inclUnknown;
        capped = capped || t.inclCapped;
        indirect = indirect || t.inclIndirect;
      }
      stack.pop();
      f.inclUnknown = unknown;
      f.inclCapped = capped;
      f.inclIndirect = indirect;
      incl.set(f, s);
      return s;
    };
    for (let i = 0; i < fns.length; i++) {
      fns[i].estIncl = inclOf(fns[i]);
      yield 4 + (i + 1) / nf;
    }
    for (const L of loops) {
      L.estIncl = L.est;
      for (const ins of L.ins) {
        const t = isCall(ins) && ins.target >= 0 ? byAddr.get(ins.target) : null;
        if (t && t !== L.fn) L.estIncl += (L.fn.site.get(ins.addr) || 0) * (L.fn.siteIncl.get(ins.addr) ?? t.estIncl);
      }
      if (!stats) L.incl = L.estIncl;
    }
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
      stats,
      overrides: opts.overrides || null,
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
    res.suggestions = yield* suggest(res, ctx);
    return res;
  }

  // ================================================================ stos: ramka funkcji, sloty i zmienne z DWARF
  const MEM_CLS = /^(load|store|loadd|stored|loadm|storem|fpload|fpstore|fploadd|fpstored|fploadm|fpstorem|vld|vst)$/;
  const isRead = (ins) => /load|^vld/.test(ins.cls);
  const num = (s) => (s === undefined ? 0 : Number(s));

  /** SP relative to the CFA (SP at function entry, so ≤ 0) before every instruction, and r7 relative to the CFA once a
   *  frame pointer is set up from SP. Followed along the control flow from the entry; null where it is unknown
   *  (alloca, SP copied from a register). */
  function frameOf(f) {
    if (f._frame !== undefined) return f._frame;
    const list = f.list,
      g = f.g;
    if (!g || !g.blocks || !g.blocks.length) return (f._frame = null);
    const sp = new Array(list.length).fill(null);
    let fp = null;
    const inB = new Array(g.blocks.length).fill(undefined);
    inB[0] = 0;
    const work = [0],
      done = new Uint8Array(g.blocks.length);
    while (work.length) {
      const b = work.pop();
      if (done[b]) continue;
      done[b] = 1;
      let s = inB[b];
      for (let i = g.blocks[b].s; i < g.blocks[b].e; i++) {
        sp[i] = s;
        const ins = list[i];
        if (ins.wi && ins.wi.includes(7) && s !== null && fp === null) {
          const m = /^(mov|add)s?(\.w)?$/.test(ins.mn) && (ins.ops || '').match(/^r7, sp(?:, #(\d+))?$/);
          if (m) fp = s + num(m[1]);
        }
        s = spStep(ins, s, fp);
      }
      for (const t of g.blocks[b].succ)
        if (inB[t] === undefined) {
          inB[t] = s;
          work.push(t);
        }
    }
    return (f._frame = { sp, fp, idx: addrIndex(list) });
  }
  /** Position of an instruction in list by its address (get(addr), like a Map): a binary search when the list is in
   *  address order, which it is unless code ranges overlap (a Map for every function of a large program: ~20 MB). */
  function addrIndex(list) {
    for (let i = 1; i < list.length; i++)
      if (!(list[i].addr > list[i - 1].addr)) return new Map(list.map((x, i) => [x.addr, i]));
    return {
      get(a) {
        let lo = 0,
          hi = list.length - 1;
        while (lo <= hi) {
          const m = (lo + hi) >> 1,
            v = list[m].addr;
          if (v === a) return m;
          if (v < a) lo = m + 1;
          else hi = m - 1;
        }
        return undefined;
      },
    };
  }
  function spStep(ins, s, fp) {
    if (s === null || !ins.wi || !ins.wi.includes(13)) return s;
    const ops = ins.ops || '',
      mn = ins.mn.replace(/\.w$/, '');
    if (ins.ar && ins.ar[0] === 13 && ins.wb && /m$/.test(ins.cls))
      return /store/.test(ins.cls) ? s - 4 * ins.n : s + 4 * ins.n;
    let m = ops.match(/^sp, (?:sp, )?#(0x[0-9a-f]+|\d+)$/);
    if (m && /^(add|sub)w?$/.test(mn)) return mn.startsWith('add') ? s + Number(m[1]) : s - Number(m[1]);
    if (ins.ar && ins.ar[0] === 13 && ins.wb) {
      m = ops.match(/\[sp(?:, #(-?\d+))?\](!?)(?:, #(-?\d+))?$/);
      if (m) return s + (m[2] ? num(m[1]) : num(m[3]));
    }
    if (mn === 'mov' && ops === 'sp, r7') return fp;
    return null;
  }

  /** Base, offset and size of a memory operand addressed from SP or r7; null for other bases. */
  function stackOperand(ins, fp7) {
    if (!MEM_CLS.test(ins.cls) || !ins.ar || !ins.ar.length) return null;
    const base = ins.ar[0];
    if (base !== 13 && !(fp7 && base === 7)) return null;
    const ops = ins.ops || '';
    const rn = base === 13 ? 'sp' : 'r7';
    const multi = /m$/.test(ins.cls);
    const size = multi
      ? 4 * ins.n
      : ins.cls === 'loadd' || ins.cls === 'stored' || ins.dp
        ? 8
        : { w: 4, h: 2, sh: 2, b: 1, sb: 1, v: 16 }[ins.mem] || 4;
    const res = { base, size, off: 0, multi, regoff: !!ins.regoff, wb: !!ins.wb, text: '' };
    if (multi) {
      res.data = (ops.match(/\{[^}]*\}/) || [''])[0];
      res.text = ins.wb ? 'push/pop' : '[' + rn + ']';
      return res;
    }
    const m = ops.match(new RegExp('\\[' + rn + '(?:, #(-?(?:0x[0-9a-f]+|\\d+)))?\\]'));
    if (!m && !res.regoff) return null;
    res.off = m ? Number(m[1] || 0) : 0;
    res.text = m ? m[0] : '';
    res.data = ops.split(', [')[0];
    return res;
  }

  // ---- DWARF: names of the variables that live in stack slots (DW_AT_location: DW_OP_fbreg/DW_OP_bregN)
  function secBytes(elf, name) {
    return ELF.sectionBytes(elf, name); // unpacked when compressed (SHF_COMPRESSED zlib, .zdebug_*)
  }
  class Rd {
    constructor(b, p) {
      this.b = b;
      this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
      this.p = p || 0;
    }
    u8() {
      return this.b[this.p++];
    }
    u16() {
      this.p += 2;
      return this.dv.getUint16(this.p - 2, true);
    }
    u32() {
      this.p += 4;
      return this.dv.getUint32(this.p - 4, true);
    }
    addr(sz) {
      const v = sz >= 4 ? this.dv.getUint32(this.p, true) : sz === 2 ? this.dv.getUint16(this.p, true) : this.b[this.p];
      this.p += sz;
      return v;
    }
    uleb() {
      let r = 0,
        s = 0,
        x;
      do {
        x = this.b[this.p++];
        r += (x & 0x7f) * 2 ** s;
        s += 7;
      } while (x & 0x80 && this.p < this.b.length);
      return r;
    }
    sleb() {
      let r = 0,
        s = 0,
        x;
      do {
        x = this.b[this.p++];
        r += (x & 0x7f) * 2 ** s;
        s += 7;
      } while (x & 0x80 && this.p < this.b.length);
      if (x & 0x40) r -= 2 ** s;
      return r;
    }
  }
  function dwarf(elf) {
    if (elf._dw !== undefined) return elf._dw;
    const info = secBytes(elf, '.debug_info'),
      abbrev = secBytes(elf, '.debug_abbrev');
    if (!info || !abbrev) return (elf._dw = null);
    const dw = {
      info,
      abbrev,
      str: secBytes(elf, '.debug_str'),
      lstr: secBytes(elf, '.debug_line_str'),
      soff: secBytes(elf, '.debug_str_offsets'),
      addr: secBytes(elf, '.debug_addr'),
      loc: secBytes(elf, '.debug_loc'),
      loclists: secBytes(elf, '.debug_loclists'),
      ranges: secBytes(elf, '.debug_ranges'),
      rnglists: secBytes(elf, '.debug_rnglists'),
      cus: [],
      abbr: new Map(),
      dies: new Map(),
    };
    const r = new Rd(info);
    while (r.p + 11 <= info.length) {
      const off = r.p,
        len = r.u32();
      if (!len || len >= 0xfffffff0) break; // 64-bit DWARF is not used on Cortex-M
      const end = Math.min(info.length, r.p + len),
        ver = r.u16();
      let ut = 1,
        asz,
        abOff;
      if (ver >= 5) {
        ut = r.u8();
        asz = r.u8();
        abOff = r.u32();
        if (ut === 4 || ut === 5) r.p += 8;
        else if (ut === 2 || ut === 6) r.p += 12;
      } else {
        abOff = r.u32();
        asz = r.u8();
      }
      dw.cus.push({ off, end, ver, ut, asz, abOff, first: r.p, top: null, all: null });
      r.p = end;
    }
    return (elf._dw = dw);
  }
  function abbrevs(dw, off) {
    let m = dw.abbr.get(off);
    if (m) return m;
    m = new Map();
    const r = new Rd(dw.abbrev, off);
    while (r.p < dw.abbrev.length) {
      const code = r.uleb();
      if (!code) break;
      const tag = r.uleb(),
        kids = r.u8(),
        attrs = [];
      for (;;) {
        const at = r.uleb(),
          form = r.uleb();
        if (!at && !form) break;
        attrs.push([at, form, form === 0x21 ? r.sleb() : 0]);
      }
      m.set(code, { tag, kids, attrs });
    }
    dw.abbr.set(off, m);
    return m;
  }
  // attributes kept: location, name, byte_size, low_pc, high_pc, upper_bound, abstract_origin, count, frame_base,
  // specification, type, ranges, str_offsets_base, addr_base, rnglists_base, loclists_base
  const KEEP = new Set([
    0x02, 0x03, 0x0b, 0x11, 0x12, 0x2f, 0x31, 0x37, 0x40, 0x47, 0x49, 0x55, 0x72, 0x73, 0x74, 0x8c,
  ]);
  const NONE = Object.freeze([]);
  /** Attribute n of a DIE (undefined when absent). The attributes are a flat list [n, value, n, value, …]: an object
   *  with numeric keys up to 0x8c would keep room for every index (~500 B for each DIE). */
  function av(d, n) {
    const a = d.at;
    for (let i = 0; i < a.length; i += 2) if (a[i] === n) return a[i + 1];
    return undefined;
  }

  function readForm(dw, cu, r, form, ic) {
    const blk = (n) => {
      r.p += n;
      return r.b.subarray(r.p - n, r.p);
    };
    switch (form) {
      case 0x01:
        return r.addr(cu.asz);
      case 0x03:
        return blk(r.u16());
      case 0x04:
        return blk(r.u32());
      case 0x05:
        return r.u16();
      case 0x06:
        return r.u32();
      case 0x07: {
        const v = r.u32();
        r.p += 4;
        return v;
      }
      case 0x08: {
        let e = r.p;
        while (e < r.b.length && r.b[e]) e++;
        const s = new TextDecoder().decode(r.b.subarray(r.p, e));
        r.p = e + 1;
        return s;
      }
      case 0x09:
      case 0x18:
        return blk(r.uleb());
      case 0x0a:
        return blk(r.u8());
      case 0x0b:
      case 0x0c:
        return r.u8();
      case 0x0d:
        return r.sleb();
      case 0x0e:
        return { str: r.u32() };
      case 0x0f:
        return r.uleb();
      case 0x10:
        return { ref: cu.ver <= 2 ? r.addr(cu.asz) : r.u32() };
      case 0x11:
        return { ref: cu.off + r.u8() };
      case 0x12:
        return { ref: cu.off + r.u16() };
      case 0x13:
        return { ref: cu.off + r.u32() };
      case 0x14: {
        const v = r.u32();
        r.p += 4;
        return { ref: cu.off + v };
      }
      case 0x15:
        return { ref: cu.off + r.uleb() };
      case 0x16:
        return readForm(dw, cu, r, r.uleb(), ic);
      case 0x17:
        return r.u32();
      case 0x19:
        return 1;
      case 0x1a:
      case 0x1f02:
        return { strx: r.uleb() };
      case 0x1b:
      case 0x1f01:
        return { addrx: r.uleb() };
      case 0x1c:
      case 0x1d:
      case 0x1f20:
      case 0x1f21:
        r.p += 4;
        return 0;
      case 0x1e:
        r.p += 16;
        return 0;
      case 0x1f:
        return { lstr: r.u32() };
      case 0x20:
      case 0x24:
        r.p += 8;
        return 0;
      case 0x21:
        return ic;
      case 0x22:
        return { loclistx: r.uleb() };
      case 0x23:
        return { rnglistx: r.uleb() };
      case 0x25:
        return { strx: r.u8() };
      case 0x26:
        return { strx: r.u16() };
      case 0x27:
        r.p += 3;
        return { strx: r.b[r.p - 3] | (r.b[r.p - 2] << 8) | (r.b[r.p - 1] << 16) };
      case 0x28:
        return { strx: r.u32() };
      case 0x29:
        return { addrx: r.u8() };
      case 0x2a:
        return { addrx: r.u16() };
      case 0x2b:
        r.p += 3;
        return { addrx: r.b[r.p - 3] | (r.b[r.p - 2] << 8) | (r.b[r.p - 1] << 16) };
      case 0x2c:
        return { addrx: r.u32() };
      default:
        throw new Error('DW_FORM 0x' + form.toString(16));
    }
  }
  /** DIEs of one compile unit (only the top one with onlyTop). */
  function cuDies(dw, cu, onlyTop) {
    if (cu.all || (onlyTop && cu.top)) return cu.all;
    const ab = abbrevs(dw, cu.abOff),
      r = new Rd(dw.info, cu.first),
      list = [],
      stack = [],
      at = [];
    while (r.p < cu.end) {
      const off = r.p,
        code = r.uleb();
      if (!code) {
        stack.pop();
        continue;
      }
      const a = ab.get(code);
      if (!a) break;
      const d = { off, tag: a.tag, parent: stack[stack.length - 1] || null, at: NONE, hiForm: 0, kids: [], cu };
      for (const [n, form, ic] of a.attrs) {
        const v = readForm(dw, cu, r, form, ic);
        if (KEEP.has(n)) {
          // the last value of an attribute that repeats, like a property set twice
          let k = 0;
          while (k < at.length && at[k] !== n) k += 2;
          if (k < at.length) at[k + 1] = v;
          else at.push(n, v);
        }
        if (n === 0x12) d.hiForm = form;
      }
      if (at.length) {
        d.at = at.slice();
        at.length = 0;
      }
      if (d.parent) d.parent.kids.push(d);
      list.push(d);
      if (!cu.top) {
        cu.top = d;
        cu.strBase = typeof av(d, 0x72) === 'number' ? av(d, 0x72) : 8;
        cu.addrBase = typeof av(d, 0x73) === 'number' ? av(d, 0x73) : 8;
        cu.locBase = typeof av(d, 0x8c) === 'number' ? av(d, 0x8c) : 12;
        cu.rngBase = typeof av(d, 0x74) === 'number' ? av(d, 0x74) : 12;
        cu.base = 0;
        cu.base = addrVal(dw, cu, av(d, 0x11));
        if (onlyTop) return null;
      }
      if (a.kids) stack.push(d);
      if (!stack.length) break;
    }
    for (const d of list) {
      // push leaves spare room in an array: exact copies (a program with -g3 has hundreds of thousands of DIEs)
      d.kids = d.kids.length ? d.kids.slice() : NONE;
      dw.dies.set(d.off, d);
    }
    cu.all = list;
    return list;
  }
  function dieAt(dw, off) {
    if (dw.dies.has(off)) return dw.dies.get(off);
    const cu = dw.cus.find((c) => off >= c.first && off < c.end);
    if (!cu || cu.all) return null;
    cuDies(dw, cu);
    return dw.dies.get(off) || null;
  }
  function addrVal(dw, cu, v) {
    if (typeof v === 'number') return v;
    if (v && v.addrx !== undefined && dw.addr) {
      const o = cu.addrBase + v.addrx * cu.asz;
      return o + 4 <= dw.addr.length ? new Rd(dw.addr, o).u32() : 0;
    }
    return 0;
  }
  function strVal(dw, cu, v) {
    if (typeof v === 'string') return v;
    if (!v) return '';
    const cstr = (b, o) => {
      if (!b || o >= b.length) return '';
      let e = o;
      while (e < b.length && b[e]) e++;
      return new TextDecoder().decode(b.subarray(o, e));
    };
    if (v.str !== undefined) return cstr(dw.str, v.str);
    if (v.lstr !== undefined) return cstr(dw.lstr, v.lstr);
    if (v.strx !== undefined && dw.soff) {
      const o = cu.strBase + 4 * v.strx;
      return o + 4 <= dw.soff.length ? cstr(dw.str, new Rd(dw.soff, o).u32()) : '';
    }
    return '';
  }
  /** Address ranges of a DIE: low_pc/high_pc or DW_AT_ranges (.debug_ranges, .debug_rnglists). */
  function rangesOf(dw, cu, d) {
    const lo = av(d, 0x11),
      hi = av(d, 0x12);
    if (lo !== undefined && hi !== undefined) {
      const a = addrVal(dw, cu, lo);
      const isAddr =
        d.hiForm === 0x01 || d.hiForm === 0x1b || d.hiForm === 0x1f01 || (d.hiForm >= 0x29 && d.hiForm <= 0x2c);
      return [[a, isAddr ? addrVal(dw, cu, hi) : a + hi]];
    }
    const rg = av(d, 0x55);
    if (rg === undefined) return [];
    const out = [];
    if (cu.ver >= 5) {
      const b = dw.rnglists;
      if (!b) return out;
      let off = rg;
      if (rg && rg.rnglistx !== undefined) {
        const p = cu.rngBase + 4 * rg.rnglistx;
        if (p + 4 > b.length) return out;
        off = cu.rngBase + new Rd(b, p).u32();
      }
      if (typeof off !== 'number') return out;
      const r = new Rd(b, off);
      let base = cu.base;
      while (r.p < b.length) {
        const k = r.u8();
        if (k === 0) break;
        if (k === 1) base = addrVal(dw, cu, { addrx: r.uleb() });
        else if (k === 2) out.push([addrVal(dw, cu, { addrx: r.uleb() }), addrVal(dw, cu, { addrx: r.uleb() })]);
        else if (k === 3) {
          const a = addrVal(dw, cu, { addrx: r.uleb() });
          out.push([a, a + r.uleb()]);
        } else if (k === 4) out.push([base + r.uleb(), base + r.uleb()]);
        else if (k === 5) base = r.addr(cu.asz);
        else if (k === 6) out.push([r.addr(cu.asz), r.addr(cu.asz)]);
        else if (k === 7) {
          const a = r.addr(cu.asz);
          out.push([a, a + r.uleb()]);
        } else break;
      }
    } else if (dw.ranges && typeof rg === 'number') {
      const r = new Rd(dw.ranges, rg);
      let base = cu.base;
      while (r.p + 2 * cu.asz <= dw.ranges.length) {
        const a = r.addr(cu.asz),
          b2 = r.addr(cu.asz);
        if (!a && !b2) break;
        if (a === 0xffffffff) base = b2;
        else out.push([base + a, base + b2]);
      }
    }
    return out.filter(([a, b]) => b > a);
  }
  /** Location list of a DW_AT_location value: [{lo, hi, e}]; lo null = the whole scope (a single expression). */
  function locList(dw, cu, v) {
    if (v instanceof Uint8Array) return [{ lo: null, hi: null, e: v }];
    const out = [];
    if (cu.ver >= 5) {
      const b = dw.loclists;
      if (!b) return out;
      let off = v;
      if (v && v.loclistx !== undefined) {
        const p = cu.locBase + 4 * v.loclistx;
        if (p + 4 > b.length) return out;
        off = cu.locBase + new Rd(b, p).u32();
      }
      if (typeof off !== 'number') return out;
      const r = new Rd(b, off);
      let base = cu.base;
      const push = (lo, hi) => {
        const n = r.uleb();
        out.push({ lo, hi, e: b.subarray(r.p, r.p + n) });
        r.p += n;
      };
      while (r.p < b.length && out.length < 4096) {
        const k = r.u8();
        if (k === 0) break;
        if (k === 1) base = addrVal(dw, cu, { addrx: r.uleb() });
        else if (k === 2) push(addrVal(dw, cu, { addrx: r.uleb() }), addrVal(dw, cu, { addrx: r.uleb() }));
        else if (k === 3) {
          const a = addrVal(dw, cu, { addrx: r.uleb() });
          push(a, a + r.uleb());
        } else if (k === 4) push(base + r.uleb(), base + r.uleb());
        else if (k === 5) push(null, null);
        else if (k === 6) base = r.addr(cu.asz);
        else if (k === 7) push(r.addr(cu.asz), r.addr(cu.asz));
        else if (k === 8) {
          const a = r.addr(cu.asz);
          push(a, a + r.uleb());
        } else break;
      }
    } else if (dw.loc && typeof v === 'number') {
      const r = new Rd(dw.loc, v);
      let base = cu.base;
      while (r.p + 2 * cu.asz <= dw.loc.length && out.length < 4096) {
        const a = r.addr(cu.asz),
          b2 = r.addr(cu.asz);
        if (!a && !b2) break;
        if (a === 0xffffffff) {
          base = b2;
          continue;
        }
        const n = r.u16();
        out.push({ lo: base + a, hi: base + b2, e: dw.loc.subarray(r.p, r.p + n) });
        r.p += n;
      }
    }
    return out;
  }
  /** A memory location relative to SP, r7 or the CFA: DW_OP_fbreg / DW_OP_bregN, optionally one DW_OP_piece. */
  function memLoc(e, fb) {
    if (!e || !e.length) return null;
    const r = new Rd(e);
    const op = r.u8();
    let base, off;
    if (op === 0x91) {
      if (!fb) return null;
      base = fb.reg;
      off = fb.off + r.sleb();
    } else if (op === 0x7d || op === 0x77) {
      base = op - 0x70;
      off = r.sleb();
    } else return null;
    let piece = 0;
    if (r.p < e.length) {
      if (r.u8() !== 0x93) return null; // DW_OP_stack_value, deref…: the value is not the slot itself
      piece = r.uleb();
    }
    return { base, off, piece };
  }
  function frameBase(d) {
    const e = av(d, 0x40);
    if (!(e instanceof Uint8Array) || !e.length) return null;
    if (e[0] === 0x9c) return { reg: 'cfa', off: 0 };
    if (e[0] === 0x5d) return { reg: 13, off: 0 };
    if (e[0] === 0x57) return { reg: 7, off: 0 };
    if (e[0] === 0x7d || e[0] === 0x77) return { reg: e[0] - 0x70, off: new Rd(e, 1).sleb() };
    return null;
  }
  function originOf(dw, d) {
    for (let x = d, g = 0; x && g < 6; g++) {
      const ref = av(x, 0x31) || av(x, 0x47);
      if (!ref || ref.ref === undefined) return x;
      const y = dieAt(dw, ref.ref);
      if (!y) return x;
      if (av(y, 0x03) !== undefined) return y;
      x = y;
    }
    return d;
  }
  const nameOfDie = (dw, d) => {
    const o = av(d, 0x03) !== undefined ? d : originOf(dw, d);
    return strVal(dw, o.cu, av(o, 0x03));
  };
  /** Byte size of a type and whether it is an array, a struct or a union. */
  function typeInfo(dw, ref, depth) {
    const t = ref && ref.ref !== undefined ? dieAt(dw, ref.ref) : null;
    if (!t || (depth || 0) > 8) return { size: 0, agg: false };
    if ([0x16, 0x26, 0x35, 0x37, 0x47].includes(t.tag)) return typeInfo(dw, av(t, 0x49), (depth || 0) + 1);
    if (t.tag === 0x01) {
      const el = typeInfo(dw, av(t, 0x49), (depth || 0) + 1);
      let n = 1;
      for (const k of t.kids)
        if (k.tag === 0x21)
          n *= typeof av(k, 0x37) === 'number' ? av(k, 0x37) : typeof av(k, 0x2f) === 'number' ? av(k, 0x2f) + 1 : 0;
      return { size: el.size * n, agg: true };
    }
    const size = typeof av(t, 0x0b) === 'number' ? av(t, 0x0b) : t.tag === 0x0f ? t.cu.asz : 0;
    return { size, agg: t.tag === 0x13 || t.tag === 0x17 };
  }
  /** Index of address intervals [a, b, order, payload]: sorted by start, with the running maximum of the ends. */
  function ivIndex(list) {
    list.sort((x, y) => x[0] - y[0]);
    const mx = new Float64Array(list.length);
    for (let i = 0, m = -Infinity; i < list.length; i++) mx[i] = m = Math.max(m, list[i][1]);
    return { list, mx };
  }
  /** Payloads of the intervals that contain addr, in their order (binary search, then back while one may reach). */
  function ivAt(ix, addr) {
    const L = ix.list;
    let lo = 0,
      hi = L.length - 1,
      j = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (L[m][0] <= addr) {
        j = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    const hits = [];
    for (; j >= 0 && ix.mx[j] > addr; j--) if (L[j][1] > addr) hits.push(L[j]);
    return hits.sort((x, y) => x[2] - y[2]).map((x) => x[3]);
  }
  /** Compile units whose ranges contain addr, in .debug_info order (the ranges of every unit are read once). */
  function cusAt(dw, addr) {
    if (!dw.cuIx) {
      const L = [];
      dw.cus.forEach((cu, k) => {
        if (cu.ut !== 1 && cu.ut !== 3) return;
        try {
          cuDies(dw, cu, true);
          if (cu.top) for (const [a, b] of rangesOf(dw, cu, cu.top)) L.push([a, b, k, cu]);
        } catch (e) {
          /* a unit this reader does not follow */
        }
      });
      dw.cuIx = ivIndex(L);
    }
    return ivAt(dw.cuIx, addr);
  }
  /** First subprogram DIE (in DIE order) of the unit whose ranges contain addr, or undefined. */
  function subprogramAt(dw, cu, addr) {
    if (!cu.spIx) {
      const L = [];
      try {
        cuDies(dw, cu).forEach((d, k) => {
          if (d.tag === 0x2e) for (const [a, b] of rangesOf(dw, cu, d)) L.push([a, b, k, d]);
        });
      } catch (e) {
        L.length = 0;
      }
      cu.spIx = ivIndex(L);
    }
    return ivAt(cu.spIx, addr)[0];
  }
  /** Variables and parameters of the function at addr whose location is a stack slot (for any address range). */
  function stackVars(elf, f) {
    if (f._vars !== undefined) return f._vars;
    f._vars = null;
    const dw = dwarf(elf);
    if (!dw) return null;
    try {
      for (const cu of cusAt(dw, f.addr)) {
        const sp = subprogramAt(dw, cu, f.addr);
        if (!sp) continue;
        const fb = frameBase(sp);
        const vars = [];
        let lists = 0,
          all = 0;
        const walk = (d, scope, inl) => {
          for (const k of d.kids) {
            const lv = av(k, 0x02);
            // static locals (DW_OP_addr, DW_OP_addrx) live in RAM at any optimisation level
            const stat = lv instanceof Uint8Array && (lv[0] === 0x03 || lv[0] === 0xa1);
            if ((k.tag === 0x05 || k.tag === 0x34) && lv !== undefined && !stat) {
              all++;
              const o = av(k, 0x49) !== undefined ? k : originOf(dw, k);
              const ti = typeInfo(dw, av(o, 0x49));
              const ll = locList(dw, cu, av(k, 0x02));
              if (ll.length && ll[0].lo !== null) lists++;
              const locs = [];
              for (const l of ll) {
                const m = memLoc(l.e, fb);
                if (m) locs.push(Object.assign(m, { ranges: l.lo === null ? scope : [[l.lo, l.hi]] }));
              }
              if (locs.length)
                vars.push({ name: nameOfDie(dw, k), inl, param: k.tag === 0x05, size: ti.size, agg: ti.agg, locs });
            } else if (k.tag === 0x0b || k.tag === 0x1d) {
              const rs = rangesOf(dw, cu, k);
              walk(k, rs.length ? rs : scope, k.tag === 0x1d ? nameOfDie(dw, k) || inl : inl);
            }
          }
        };
        walk(sp, rangesOf(dw, cu, sp), '');
        // -O0: every variable has one location in memory for the whole function, no location lists
        f._vars = { fb, vars, unopt: all >= 2 && !lists && vars.length === all };
        return f._vars;
      }
    } catch (e) {
      /* debug info this reader does not follow: slots stay unnamed */
    }
    return f._vars;
  }

  /**
   * Stack accesses inside a loop, grouped into 4-byte slots (LDRD/STRD and LDM touch several). Kinds of a slot:
   *   spill    – read in the loop: a value the compiler keeps in memory instead of a register (written too: a variable
   *              changed in every iteration; read only: a value reloaded in every iteration)
   *   init     – written here and read only by a nested loop
   *   arg      – written and never read in a loop with calls: arguments passed on the stack
   *   array    – a local array or struct (DWARF), or an indexed access [sp, rX]
   *   save     – PUSH/POP and other accesses that move SP
   *   store    – written and not read in the loop
   */
  function stackSlots(elf, f, L, calls, readInNested) {
    const fr = frameOf(f),
      sv = stackVars(elf, f);
    const lo = Math.min(...L.ins.map((i) => i.addr)),
      hi = Math.max(...L.ins.map((i) => i.addr + i.size));
    const acc = [];
    for (const ins of L.ins) {
      const op = stackOperand(ins, f.fp7);
      if (!op) continue;
      const i = fr ? fr.idx.get(ins.addr) : undefined;
      const sp = fr && i !== undefined ? fr.sp[i] : null;
      const cfa = op.base === 13 ? (sp === null ? null : sp + op.off) : fr && fr.fp !== null ? fr.fp + op.off : null;
      const a = { ins, op, cfa, read: isRead(ins), words: [] };
      if (op.multi || op.regoff) a.words.push({ key: 'x' + ins.addr, cfa: null, off: op.off });
      else {
        const at = cfa !== null ? cfa : op.off,
          pre = cfa !== null ? 'c' : op.base + ':';
        const w0 = Math.floor(at / 4) * 4;
        for (let w = w0; w < at + op.size; w += 4)
          a.words.push({ key: pre + w, cfa: cfa !== null ? w : null, off: op.off + Math.max(0, w - at) });
      }
      acc.push(a);
    }
    const cfaAt = (base, addr) => {
      if (base === 'cfa') return 0;
      if (!fr) return null;
      if (base === 7) return fr.fp;
      let i = fr.idx.get(addr);
      if (i === undefined) {
        const k = f.list.findIndex((x) => x.addr <= addr && addr < x.addr + x.size);
        i = k >= 0 ? k : undefined;
      }
      return i === undefined ? null : fr.sp[i];
    };
    /** Variables whose location covers the word: the ones valid at the access win over the ones valid elsewhere. */
    const varsFor = (a, w) => {
      if (!sv || w.cfa === null) return [];
      let best = 0,
        out = [];
      for (const v of sv.vars)
        for (const l of v.locs)
          for (const [rlo, rhi] of l.ranges) {
            const inside = a.ins.addr >= rlo && a.ins.addr < rhi;
            const c0 = cfaAt(l.base, inside ? a.ins.addr : rlo);
            if (c0 === null) continue;
            const c = c0 + l.off,
              size = v.agg ? v.size : l.piece || v.size || 4;
            if (!(w.cfa < c + Math.max(1, size) && c < w.cfa + 4)) continue;
            const score = inside ? 3 : rlo < hi && rhi > lo ? 2 : 1;
            if (score > best) {
              best = score;
              out = [];
            }
            if (score === best && !out.includes(v)) out.push(v);
          }
      return out;
    };
    const slots = new Map();
    for (const a of acc)
      for (const w of a.words) {
        let s = slots.get(w.key);
        if (!s)
          slots.set(
            w.key,
            (s = {
              key: w.key,
              acc: [],
              vars: [],
              cfa: w.cfa,
              op: a.op,
              text: '[' + (a.op.base === 13 ? 'sp' : 'r7') + (w.off ? ', #' + w.off : '') + ']',
            }),
          );
        if (!s.acc.includes(a)) s.acc.push(a);
        for (const v of varsFor(a, w)) if (!s.vars.includes(v)) s.vars.push(v);
      }
    for (const s of slots.values()) {
      const reads = s.acc.filter((a) => a.read).length;
      if (s.op.multi && s.op.wb) s.kind = 'save';
      else if (s.op.regoff || s.op.multi || (s.vars.length && s.vars.every((v) => v.agg))) s.kind = 'array';
      else if (reads) s.kind = 'spill';
      else if (readInNested && readInNested(s.key)) s.kind = 'init';
      else s.kind = calls.length ? 'arg' : 'store';
      s.reads = reads;
      s.writes = s.acc.length - reads;
    }
    for (const a of acc) {
      const own = a.words.map((w) => slots.get(w.key));
      a.slot = own.find((x) => x.kind === 'spill') || own[0];
    }
    return { acc, slots: [...slots.values()], named: !!(sv && sv.vars.length), unopt: !!(sv && sv.unopt) };
  }

  // ================================================================ reguły sugestii
  /** How the build uses the FPU: from the ELF's build attributes (Tag_FP_arch, Tag_ABI_HardFP_use 1 = single
   *  precision only), else from the timing model. fpu: float on the FPU; dp: double on the FPU; soft: the ELF has
   *  no FP instructions (-mfloat-abi=soft) although the core model has an FPU. */
  function fpUse(elf, core) {
    const at = elf.attrs || {};
    if (at.arch) {
      const fpu = at.fp > 0;
      return { fpu, dp: fpu && at.fpUse !== 1, soft: !fpu && !!(core && core.hasFPU) };
    }
    return { fpu: !!(core && core.hasFPU), dp: !!(core && core.hasDP), soft: false };
  }
  function arch(elf) {
    return (elf.attrs && elf.attrs.arch) || '';
  }
  /** DSP instructions (SMLAD, QADD16…): part of Armv7E-M; in Armv8-M Mainline and Armv8.1-M an option that the build
   *  records in Tag_DSP_extension (GCC and clang leave it out for -mcpu=cortex-m33+nodsp). */
  function dspCore(elf, core) {
    const at = elf.attrs || {};
    if (at.arch) return at.arch === 'v7E-M' || (/^v8(\.1)?-M\.main$/.test(at.arch) && at.dsp === 1);
    return !!(core && core.hasDSP);
  }
  const KB = (b) => (b >= 1024 ? (b / 1024).toFixed(b >= 10240 ? 0 : 1).replace('.', ',') + ' KiB' : b + ' B');

  function* suggest(A, ctx) {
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
    const F = fpUse(elf, A.core);
    const fpu = F.fpu || F.soft; // the core has an FPU (maybe unused by this build)
    // code without optimisation: -O0 recorded by GCC; clang records no options, so DWARF decides (every variable
    // lives in memory for the whole function, no location lists), and without DWARF the share of stack accesses
    let k = 0;
    for (const f of A.fns) {
      yield 5 + (0.3 * k++) / (A.fns.length || 1);
      const sv = userish(f) && f.opt !== 'O0' ? stackVars(elf, f) : null;
      f.o0dwarf = !f.opt && !!(sv && sv.unopt);
      f.o0like =
        f.opt === 'O0' ||
        f.o0dwarf ||
        (!f.opt && !(sv && sv.vars.length) && f.memOps >= 8 && f.spOps / f.memOps >= 0.5);
    }

    const plural = (n, one, few, many) =>
      n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many;
    /** Values kept on the stack instead of registers in one loop (its own instructions, without nested loops). */
    const stackRule = (L, f, calls, loopTxt, pct, at, asmRow, insCyc, v6base) => {
      // the soft-float/division rules are about loops that call those helpers; spills there are a side effect
      if (calls.some((c) => SOFT_D.test(c.name) || SOFT_F.test(c.name) || SOFT_DIV.test(c.name))) return null;
      const nested = new Set();
      for (const M of f.loops)
        if (M !== L && M.ins.length < L.ins.length && L.ins.some((i) => i.addr === M.addr))
          for (const i of M.ins) nested.add(i.addr);
      const own = Object.assign({}, L, { ins: L.ins.filter((i) => !nested.has(i.addr)) });
      if (own.ins.length < 2) return null;
      const full = nested.size ? stackSlots(elf, f, L, calls) : null;
      const nestedReads = new Set(
        full ? full.acc.filter((a) => a.read && nested.has(a.ins.addr)).flatMap((a) => a.words.map((w) => w.key)) : [],
      );
      const S = stackSlots(elf, f, own, calls, (k) => nestedReads.has(k));
      const spill = S.slots.filter((s) => s.kind === 'spill');
      const spAcc = S.acc.filter((a) => a.slot.kind === 'spill');
      if (spAcc.length < 2) return null;
      const reads = spAcc.filter((a) => a.read).length,
        writes = spAcc.length - reads;
      const vname = (s) =>
        uniq(s.vars.map((v) => v.name).filter(Boolean))
          .slice(0, 2)
          .join('/');
      const names = uniq(spill.map(vname).filter(Boolean));
      const regs = uniq(spAcc.filter((a) => a.read).flatMap((a) => (a.op.data || '').split(/,\s*/)))
        .filter(Boolean)
        .slice(0, 4);
      const slotTxt = (s) => {
        const nm = vname(s);
        const arg = s.cfa !== null && s.cfa >= 0 ? ', argument przekazany na stosie' : '';
        return `${nm ? `<code>${esc(nm)}</code> w ` : ''}<code>${esc(s.text)}</code>${arg ? ` (${arg.slice(2)})` : ''}`;
      };
      const carried = spill.filter((s) => s.writes),
        reloaded = spill.filter((s) => !s.writes);
      const listTxt = (L) => L.slice(0, 4).map(slotTxt).join(', ') + (L.length > 4 ? ' i inne' : '');
      const groups = [];
      if (carried.length)
        groups.push(
          `${carried.length === 1 ? 'zmieniana w pętli, więc czytana i zapisywana' : 'zmieniane w pętli, więc czytane i zapisywane'} w każdej iteracji: ${listTxt(carried)}`,
        );
      if (reloaded.length)
        groups.push(
          `${reloaded.length === 1 ? 'stała' : 'stałe'} w pętli, ale ${reloaded.length === 1 ? 'wczytywana' : 'wczytywane'} od nowa: ${listTxt(reloaded)}`,
        );
      const countTxt = `${reads} ${plural(reads, 'odczyt', 'odczyty', 'odczytów')}${writes ? ` i ${writes} ${plural(writes, 'zapis', 'zapisy', 'zapisów')}` : ''} stosu`;
      const title =
        names.length && names.length === spill.length
          ? names.length === 1
            ? `Zmienna „${names[0]}” trzymana na stosie zamiast w rejestrze`
            : `Zmienne ${names
                .slice(0, 3)
                .map((n) => `„${n}”`)
                .join(', ')}${names.length > 3 ? ' i inne' : ''} trzymane na stosie zamiast w rejestrach`
          : 'Wartości pętli trzymane na stosie zamiast w rejestrach';
      const cyc = insCyc(
        f,
        spAcc.map((a) => a.ins),
      );
      const execs = spAcc.reduce((a, x) => a + execN(x.ins), 0);
      const dynTxt =
        A.dynamic && execs
          ? ` W przebiegu te instrukcje wykonały się ${execs.toLocaleString('pl-PL')} razy (${Math.round(cyc).toLocaleString('pl-PL')} cykli${total ? ', ' + pctS(cyc / total) + ' przebiegu' : ''}).`
          : '';
      const callNames = uniq(calls.map((c) => c.name).filter(Boolean)).slice(0, 3);
      const cause = calls.length
        ? `Pętla wywołuje ${callNames.length ? `<code>${esc(callNames.join(', '))}</code>` : 'inne funkcje'}: wywołanie niszczy rejestry r0–r3, r12 i lr, więc wartości potrzebne po powrocie kompilator trzyma w r4–r11, a gdy tych brakuje, na stosie. Pomaga wstawienie funkcji (<code>static inline</code>, <code>-flto</code>) albo mniej wartości potrzebnych po wywołaniu.`
        : `Kompilator robi tak, gdy w pętli jest jednocześnie potrzebnych więcej wartości, niż ma wolnych rejestrów${v6base ? ' (na Cortex-M0/M0+ i M23 większość instrukcji widzi tylko r0–r7)' : ''}. Pomaga mniej jednocześnie żywych wartości: jeden indeks zamiast kilku wskaźników i liczników, krótsze ciało pętli (podział na dwie pętle) albo mniejsze rozwinięcie (mniej akumulatorów, <code>#pragma GCC unroll 2</code>).`;
      const OTHER = {
        arg: 'przekazywanie argumentów na stosie',
        array: 'lokalna tablica albo struktura',
        save: 'odkładanie rejestrów (PUSH/POP)',
        store: 'zapis bez odczytu w tej pętli',
        init: 'zapis wartości, którą czyta pętla wewnętrzna',
      };
      const others = S.slots.filter((s) => s.kind !== 'spill');
      const otherTxt = others.length
        ? ` Pozostałe dostępy do stosu w tej pętli to ${uniq(others.map((s) => OTHER[s.kind])).join(', ')}: nie są tu liczone.`
        : '';
      const kindNote = {
        arg: 'argument wywołania',
        array: 'tablica lokalna',
        save: 'PUSH/POP',
        store: 'zapis bez odczytu',
        init: 'zapis dla pętli wewnętrznej',
      };
      const rows = S.acc
        .slice()
        .sort((a, b) => a.ins.addr - b.ins.addr)
        .map((a) => {
          const s = a.slot;
          const sp = s.kind === 'spill';
          const nm = sp
            ? uniq(
                a.words
                  .map((w) => S.slots.find((x) => x.key === w.key))
                  .map(vname)
                  .filter(Boolean),
              ).join(', ')
            : '';
          return asmRow(
            a.ins,
            sp ? `${nm ? nm + ': ' : ''}${a.read ? 'odczyt ze stosu' : 'zapis na stos'}` : kindNote[s.kind],
            sp,
          );
        });
      return {
        rule: 'loop-stack',
        kind: 'cykle',
        impact: impactOf(A.dynamic && total ? cyc / total : 0, 'średni'),
        title,
        why:
          `${loopTxt}${pct} trzyma ${spill.length} ${plural(spill.length, 'wartość', 'wartości', 'wartości')} na stosie zamiast w rejestrze${names.length ? ' (nazwy z informacji debug)' : ''}: ${groups.join('; ')}. W ciele pętli to ${countTxt}.${dynTxt} ` +
          (spill.length === 1
            ? `Taka wartość nie ma w pętli stałego rejestru: przy każdym użyciu kompilator wczytuje ją do chwilowo wolnego rejestru${regs.length ? ` (tu ${esc(regs.join(', '))})` : ''} i, jeśli ją zmienia, zapisuje z powrotem.`
            : `Takie wartości nie mają w pętli stałych rejestrów: przy każdym użyciu kompilator wczytuje je do chwilowo wolnych rejestrów${regs.length ? ` (tu ${esc(regs.join(', '))})` : ''} i, jeśli je zmienia, zapisuje z powrotem.`) +
          ` Dlatego w asemblerze pętli wartość pojawia się w rejestrze tymczasowym, który w innych miejscach funkcji służy czemuś innemu. ${cause}${otherTxt}`,
        ...at,
        asm: rows,
        cost: cyc,
      };
    };
    // ---- pętle w Twoim kodzie. O kategorii pętli decyduje plik, z którego pochodzi jej kod: z -flto pętla z Twojego
    //      pliku bywa wstawiona do funkcji harnessu (main, Reset_Handler), a kod startowy harnessu do Twojej funkcji.
    const loopCat = (L) => {
      const p = L.line && L.line.file ? normPath(L.line.file) : '';
      if (!p || p === L.fn.path) return L.fn.cat;
      // a header inlined into library code (arm_mve.h intrinsics, CMSIS helpers) belongs to that library
      if (/\.(h|hpp)$/i.test(p) && !userish(L.fn)) return L.fn.cat;
      if (A.overrides && CAT[A.overrides[p]]) return A.overrides[p];
      const c = classifyPath(p);
      return c ? c.cat : 'user';
    };
    const atLoop = (L) => ({
      fn: L.fn.name,
      addr: L.addr,
      path: L.line ? normPath(L.line.file) : L.fn.path,
      line: L.line ? L.line.line : L.fn.line,
    });
    const execN = (ins) => (A.stats ? (A.stats.get(ins.addr) || {}).n || 0 : 0);
    const insCyc = (f, list) =>
      list.reduce(
        (a, ins) => a + (A.dynamic ? (A.stats.get(ins.addr) || {}).cyc || 0 : f.w[f.list.indexOf(ins)] || 0),
        0,
      );
    /** Instructions shown under a suggestion: address, text, source line, note; hl = the ones the text is about. */
    const asmRow = (ins, note, hl) => {
      const lf = ELF.lineFor(elf, ins.addr);
      return {
        addr: ins.addr,
        text: T.insText(ins),
        src: lf && lf.line ? baseFile(lf.file) + ':' + lf.line : '',
        note: note || '',
        hl: hl !== false,
        n: execN(ins),
      };
    };
    // loop size on each loop card, to keep the innermost of nested loops that report the same instructions
    let tagFrom = out.length,
      tagL = null;
    const tag = () => {
      if (tagL) for (let k = tagFrom; k < out.length; k++) out[k].loopN = tagL.ins.length;
      tagFrom = out.length;
    };
    const v6m = arch(elf) === 'v6-M' || arch(elf) === 'v6S-M' || (!arch(elf) && A.core && A.core.arch === 'v6m');
    // Armv8-M Baseline (Cortex-M23) has hardware division, but like Armv6-M no IT, SSAT/USAT, LDRD and mostly
    // r0-r7 (DDI 0553: these instructions belong to the Main Extension)
    const v6base = v6m || arch(elf) === 'v8-M.base';
    const dpFpu = F.dp;
    const m7like = (A.core && A.core.id === 'm7') || /M(7|85)$/.test(detectCore(elf).name);
    k = 0;
    for (const L of A.loops) {
      yield 5.3 + (0.7 * k++) / (A.loops.length || 1);
      const f = L.fn;
      tag();
      tagL = L;
      if (!userish({ cat: loopCat(L) })) continue;
      if (A.dynamic && !L.incl) continue;
      const sh = share(L);
      const calls = L.ins
        .filter((i) => i.br === 'bl' || i.br === 'blxr')
        .map((i) => ({ i, name: i.target >= 0 ? nameOf(ctx, i.target) : '' }));
      const at = atLoop(L);
      const own = !L.line || normPath(L.line.file) === f.path;
      const loopTxt = own
        ? `pętla w <code>${esc(f.name)}</code>`
        : `pętla z <code>${esc(baseFile(L.line.file))}:${L.line.line}</code> wstawiona przez kompilator do <code>${esc(f.name)}</code>`;
      const pct = sh ? ` (${(100 * sh).toFixed(sh < 0.1 ? 1 : 0).replace('.', ',')}% cykli przebiegu)` : '';
      const soft = (re) => calls.filter((c) => re.test(c.name));
      const callRows = (cs) => cs.map((c) => asmRow(c.i, c.name ? '→ ' + c.name : ''));
      const sdLib = calls.filter((c) => DOUBLE_LIBM.test(c.name));
      // with an FPU in use, int64 <-> float/double conversions get their own rule (they are calls on every core)
      const cv = F.fpu ? soft(SOFT_CVT64) : [];
      const sd = soft(SOFT_D)
        .filter((c) => !cv.includes(c))
        .concat(dpFpu ? [] : sdLib);
      if (sd.length)
        out.push({
          rule: 'loop-soft-double',
          kind: 'cykle',
          impact: impactOf(sh, 'duży'),
          title: 'Arytmetyka double liczona programowo w pętli',
          why: `${loopTxt}${pct} wywołuje <code>${esc(uniq(sd.map((c) => c.name)).join(', '))}</code>. ${F.fpu ? 'FPU w tym buildzie liczy tylko float, więc' : F.soft ? 'Build nie używa FPU (<code>-mfloat-abi=soft</code>), więc' : 'Rdzeń nie ma FPU, więc'} każda operacja na double to wywołanie funkcji (kilkadziesiąt cykli). Dopisz <code>f</code> do stałych (<code>0.5f</code>), użyj <code>sqrtf</code>/<code>sinf</code> zamiast <code>sqrt</code>/<code>sin</code> i zmiennych <code>float</code>.`,
          ...at,
          asm: callRows(sd),
          cost: loopCost(L),
        });
      else if (dpFpu && sdLib.length)
        out.push({
          rule: 'loop-double-libm',
          kind: 'cykle',
          impact: impactOf(sh, 'mały'),
          title: 'Funkcje matematyczne double w pętli',
          why: `${loopTxt}${pct} wywołuje <code>${esc(uniq(sdLib.map((c) => c.name)).join(', '))}</code>. FPU tego rdzenia liczy double sprzętowo, ale wersje double tych funkcji robią więcej kroków niż float. Jeśli wystarczy pojedyncza precyzja, użyj <code>sinf</code>/<code>sqrtf</code> i stałych z <code>f</code>.`,
          ...at,
          asm: callRows(sdLib),
          cost: loopCost(L),
        });
      const sf = soft(SOFT_F).filter((c) => !cv.includes(c));
      if (cv.length)
        out.push({
          rule: 'loop-cvt64',
          kind: 'cykle',
          impact: impactOf(sh, 'średni'),
          title: 'Konwersja long long ↔ float/double w pętli',
          why: `${loopTxt}${pct} wywołuje <code>${esc(uniq(cv.map((c) => c.name)).join(', '))}</code>. FPU zamienia na float i double tylko liczby 32-bitowe (<code>VCVT</code>), więc konwersja z <code>int64_t</code>/<code>uint64_t</code> albo do nich to wywołanie funkcji, także na rdzeniu z FPU. Jeśli zakres wartości na to pozwala, konwertuj liczbę 32-bitową (<code>int32_t</code>).`,
          ...at,
          asm: callRows(cv),
          cost: loopCost(L),
        });
      if (sf.length)
        out.push({
          rule: 'loop-soft-float',
          kind: 'cykle',
          impact: impactOf(sh, 'duży'),
          title: 'Float liczony programowo w pętli',
          why: `${loopTxt}${pct} wywołuje <code>${esc(uniq(sf.map((c) => c.name)).join(', '))}</code>. ${fpu || /m(4|7|33|35p|52|55|85)$/.test(detectCore(elf).name.toLowerCase()) ? `Rdzeń ${fpu ? 'ma FPU' : 'zwykle ma FPU (w M4, M7, M33 i M55 jest opcjonalne: sprawdź w dokumentacji układu)'}, ale build używa <code>-mfloat-abi=soft</code>: zbuduj z <code>-mfloat-abi=hard -mfpu=…</code> (cały projekt i biblioteki).` : 'Rdzeń nie ma FPU: rozważ arytmetykę stałoprzecinkową (q15/q31, funkcje CMSIS-DSP <code>arm_*_q15</code>).'}`,
          ...at,
          asm: callRows(sf),
          cost: loopCost(L),
        });
      const hwDiv = L.ins.filter((i) => i.cls === 'div' || (i.cls === 'fpdiv' && /^vdiv/.test(i.mn)));
      const swDiv = soft(SOFT_DIV);
      if (hwDiv.length || swDiv.length) {
        const fdiv = hwDiv.some((i) => i.cls === 'fpdiv');
        const idiv = hwDiv.some((i) => i.cls === 'div');
        const what = [];
        if (fdiv)
          what.push(
            `<code>VDIV</code> (${A.core && A.core.hasFPU ? `${A.core.fpDivOcc ?? 14} cykli na ${esc(A.core.short)}` : '14 cykli na M4'}, blokuje FPU)`,
          );
        if (idiv) what.push('<code>SDIV/UDIV</code> (czas zależy od wartości, na M3/M4 2–12 cykli)');
        out.push({
          rule: 'loop-div',
          kind: 'cykle',
          impact: swDiv.length
            ? impactOf(sh, 'duży')
            : impactOf(A.dynamic && total ? insCyc(f, hwDiv) / total : 0, 'średni'),
          title: swDiv.length ? 'Dzielenie programowe w pętli' : 'Dzielenie w pętli',
          why: `${loopTxt}${pct} ${swDiv.length ? `wywołuje <code>${esc(uniq(swDiv.map((c) => c.name)).join(', '))}</code>: ${v6m ? 'Cortex-M0/M0+ nie ma sprzętowego dzielenia' : 'dzielenie 64-bitowe nie ma instrukcji'}, jedno wywołanie to kilkadziesiąt cykli.` : `ma ${what.join(' i ')}.`} Jeśli dzielnik się nie zmienia, policz odwrotność raz przed pętlą i mnóż${fdiv && !idiv && !swDiv.length ? '' : ', a przy potędze dwójki użyj przesunięcia'}.`,
          ...where(f, (hwDiv[0] || (swDiv[0] || {}).i || {}).addr || L.addr),
          asm: hwDiv.map((i) => asmRow(i, '')).concat(callRows(swDiv)),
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
          why: `${loopTxt}${pct} wywołuje <code>${esc(uniq(small.map((c) => c.name)).join(', '))}</code> (${uniq(small.map((c) => A.byAddr.get(c.i.target).size)).join(', ')} B kodu). Samo wywołanie z powrotem kosztuje kilka cykli na iterację i blokuje optymalizacje pętli. Oznacz funkcję <code>static inline</code>, przenieś ją do nagłówka albo włącz <code>-flto</code>.`,
          ...where(f, small[0].i.addr),
          asm: callRows(small),
          cost: loopCost(L),
        });
      // without optimisation the build rule comes first; register and pipeline advice would only be noise
      if (f.o0like) continue;
      // with a profile, a loop under 1% of the run is not worth register or pipeline tuning
      if (A.dynamic && sh < 0.01) continue;
      const st = stackRule(L, f, calls, loopTxt, pct, at, asmRow, insCyc, v6base);
      if (st) out.push(st);
      if (!L.inner || !L.perIter) continue;
      // stall shares: from the emulator run when the loop ran, else from 4 simulated iterations
      const dynL = A.dynamic && L.dyn > 0 && L.why;
      const rs = dynL ? L.why : L.reasons || {};
      const per = dynL ? L.dyn : L.perIter * 4;
      const iterTxt =
        dynL && L.iters
          ? `${fmt1(L.dyn / L.iters)} cykli/iterację w przebiegu`
          : `model: ${fmt1(L.perIter)} cykli/iterację, bez przestojów ${fmt1(L.ideal || 0)}`;
      const fpS = ((rs.fpu || 0) + (rs['fpu-busy'] || 0)) / per;
      const chain = L.ins.filter(
        (i) => (i.cls === 'fpmac' || i.cls === 'fpadd') && i.ws && i.rs && i.ws.some((r) => i.rs.includes(r)),
      );
      if (fpS >= 0.25 && chain.length)
        out.push({
          rule: 'loop-fp-chain',
          kind: 'cykle',
          impact: impactOf(sh * fpS, 'średni'),
          title: 'Łańcuch zależności przez akumulator FPU',
          why: `${loopTxt}${pct}: ${Math.round(100 * fpS)}% czasu iteracji to czekanie na wynik poprzedniej operacji FPU (${iterTxt}). Rozbij sumę na 2–4 niezależne akumulatory i dodaj je po pętli (dla float zmieni to kolejność dodawania, więc ostatnie bity wyniku mogą się różnić).`,
          ...at,
          asm: chain.map((i) => asmRow(i, 'czyta i zapisuje ten sam rejestr')),
          cost: loopCost(L),
        });
      const ldS = ((rs.load || 0) + (rs.agu || 0)) / per;
      if (ldS >= 0.25)
        out.push({
          rule: 'loop-load-use',
          kind: 'cykle',
          impact: impactOf(sh * ldS, 'średni'),
          title: 'Pętla czeka na dane z pamięci',
          why: `${loopTxt}${pct}: ${Math.round(100 * ldS)}% czasu iteracji to przestoje „dane z pamięci” i „adres z poprzedniej instrukcji” (${iterTxt}). Ładuj dane wcześniej (rozwinięcie pętli ×2–4, kilka loadów obok siebie), używaj postinkrementacji wskaźnika (<code>*p++</code>)${v6base ? ' albo <code>LDM</code>' : ' albo <code>LDRD</code>/<code>LDM</code>'}.`,
          ...at,
          cost: loopCost(L),
        });
      const brS = (rs.branch || 0) / per;
      const hwLoop = L.ins.some((i) => /^le(tp)?$/.test(i.mn)); // LE: skok wstecz nic nie kosztuje od 2. iteracji
      if (brS >= 0.25 && L.ins.length <= 8 && !calls.length && !hwLoop)
        out.push({
          rule: 'loop-unroll',
          kind: 'cykle',
          impact: impactOf(sh * brS, 'mały'),
          title: 'Krótka pętla: skok wstecz to duża część iteracji',
          why: `${loopTxt}${pct} ma ${L.ins.length} ${plural(L.ins.length, 'instrukcję', 'instrukcje', 'instrukcji')} (${iterTxt}), z czego ${Math.round(100 * brS)}% czasu to opróżnienie potoku po skoku. Rozwiń ją: <code>#pragma GCC unroll 4</code> przed pętlą albo <code>-funroll-loops</code>.`,
          ...at,
          cost: loopCost(L),
        });
      const ldsh = L.ins.filter((i) => i.cls === 'load' && i.mem === 'sh');
      const macs = L.ins.filter((i) => i.cls === 'mac' || i.cls === 'mul');
      if (dspCore(elf, A.core) && ldsh.length >= 2 && macs.length && !L.ins.some((i) => /^sml[as]l?d/.test(i.mn)))
        out.push({
          rule: 'loop-q15',
          kind: 'cykle',
          impact: impactOf(sh, 'średni'),
          title: 'Mnożenie 16-bitowe po jednej próbce',
          why: `${loopTxt}${pct} ładuje próbki 16-bitowe pojedynczo (<code>LDRSH</code>) i mnoży je po jednej. Rdzeń ma instrukcje DSP: <code>__SMLAD</code> mnoży i sumuje dwie pary naraz z jednego 32-bitowego odczytu. Gotowe funkcje: <code>arm_dot_prod_q15</code>, <code>arm_fir_q15</code>.${
            A.core && A.core.mve
              ? ' Na tym rdzeniu więcej da Helium: clang z <code>-O2</code> wektoryzuje taką pętlę sam (<code>VMLAVA</code>, 8 mnożeń naraz), a CMSIS-DSP ma wersje MVE tych funkcji. Ręczne __SMLAD może tę wektoryzację zablokować.'
              : ''
          }`,
          ...at,
          asm: ldsh
            .concat(macs)
            .sort((a, b) => a.addr - b.addr)
            .map((i) => asmRow(i, '')),
          cost: loopCost(L),
        });
      const bytes = L.ins.filter((i) => (i.cls === 'load' || i.cls === 'store') && (i.mem === 'b' || i.mem === 'sb'));
      if (bytes.length >= 1 && L.ins.length <= 10 && !calls.length && !L.ins.some((i) => i.fp))
        out.push({
          rule: 'loop-bytes',
          kind: 'cykle',
          impact: impactOf(sh, 'mały'),
          title: 'Pętla przetwarza dane bajt po bajcie',
          why: `${loopTxt}${pct} czyta albo zapisuje po jednym bajcie (<code>LDRB</code>/<code>STRB</code>). Jeśli idzie kolejno po wyrównanym buforze, przetwarzaj po 4 bajty jednym <code>LDR</code>${dspCore(elf, A.core) ? ' (sumy bajtów: <code>__USADA8</code>, <code>__UADD8</code>)' : ''}, a do kopiowania użyj <code>memcpy</code>.`,
          ...where(f, bytes[0].addr),
          asm: bytes.map((i) => asmRow(i, '')),
          cost: loopCost(L),
        });
      const ifs = L.ifBranches || [];
      if (ifs.length && L.ins.length <= 40 && !m7like)
        out.push({
          rule: 'loop-branchy',
          kind: 'cykle',
          impact: impactOf(sh * (brS || 0), 'mały'),
          title: 'Rozgałęzienie wewnątrz pętli',
          why: `${loopTxt}${pct} zawiera warunek (<code>if</code>) sprawdzany w każdej iteracji. Każdy wykonany skok opróżnia potok. ${v6base ? 'Armv6-M (Cortex-M0/M0+) i Armv8-M Baseline (M23) nie mają instrukcji warunkowych (<code>IT</code>) ani nasycania, więc pomaga raczej wyciągnięcie warunku przed pętlę (dwie osobne pętle) albo arytmetyka bez warunku (maski, <code>min</code>/<code>max</code> z przesunięć).' : 'Spróbuj wersji bez skoków: wyrażenie warunkowe, które kompilator zamieni na <code>IT</code>, <code>MIN</code>/<code>MAX</code>, nasycanie <code>__SSAT</code>/<code>__USAT</code>, albo wyciągnij warunek przed pętlę.'}`,
          ...at,
          asm: ifs.map((i) => asmRow(i, '')),
          cost: loopCost(L),
        });
    }
    tag();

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
        title: `${files.length} ${plural(files.length, 'plik skompilowany', 'pliki skompilowane', 'plików skompilowanych')} bez optymalizacji (-O0)`,
        why: `Kompilator zapisał w informacjach debug opcję <code>-O0</code> dla ${esc(files.slice(0, 6).join(', '))}${files.length > 6 ? ' i innych' : ''} (${KB(sz)} kodu). Kod z <code>-O0</code> jest zwykle 2–5× wolniejszy i 1,5–2,5× większy niż z <code>-Os</code>. To typowe dla konfiguracji Debug w CubeIDE: do pomiarów używaj Release (<code>-O2</code>/<code>-Os</code>), a do debugowania <code>-Og</code>.`,
        fn: o0[0].name,
        addr: o0[0].addr,
        path: o0[0].path,
        line: o0[0].line,
        cost: sz,
      });
    } else {
      const sus = A.fns.filter((f) => userish(f) && !f.opt && f.o0like);
      const byDwarf = sus.filter((f) => f.o0dwarf);
      if (sus.length >= 2 || byDwarf.length)
        out.push({
          rule: 'build-O0-guess',
          kind: 'cykle i rozmiar',
          impact: 'średni',
          title: 'Kod wygląda na skompilowany bez optymalizacji',
          why: `${
            byDwarf.length
              ? `W ${byDwarf.length} ${plural(byDwarf.length, 'funkcji', 'funkcjach', 'funkcjach')} Twojego kodu (np. <code>${esc(byDwarf[0].name)}</code>) każda zmienna i każdy parametr leżą przez całą funkcję w pamięci (tak opisują je informacje debug), więc każde użycie to odczyt albo zapis stosu.`
              : `W ${sus.length} funkcjach Twojego kodu (np. <code>${esc(sus[0].name)}</code>) ponad połowa dostępów do pamięci trafia na stos.`
          } Tak wygląda kod z <code>-O0</code>. Kompilator nie zapisał opcji w ELF (clang tego nie robi), więc sprawdź flagi konfiguracji: do pomiarów <code>-O2</code> albo <code>-Os</code>, do debugowania <code>-Og</code>.`,
          fn: (byDwarf[0] || sus[0]).name,
          addr: (byDwarf[0] || sus[0]).addr,
          path: (byDwarf[0] || sus[0]).path,
          line: (byDwarf[0] || sus[0]).line,
          cost: 0,
        });
    }

    // ---- gorące funkcje biblioteczne (tylko z profilem). Liczą się funkcje wywoływane wprost z Twojego kodu, razem
    //      z funkcjami, które same wywołują (np. __aeabi_fmul → __aeabi_lmul, sinf → __kernel_sinf): pomocnicza funkcja
    //      biblioteki to nie miejsce, które możesz zmienić, a kod harnessu (start, testy) nie jest Twój.
    const loopFp = out.some((s) => /^loop-(soft-double|soft-float|cvt64)$/.test(s.rule));
    if (A.dynamic && total) {
      const lib = (f) => !userish(f) && f.cat !== 'harness';
      const entries = new Map(); // library function called from user code → its share of the time of each helper
      for (const f of A.fns)
        if (userish(f))
          for (const c of f.calls) {
            const t = A.byAddr.get(c.target);
            if (t && lib(t)) entries.set(t, t.dyn);
          }
      // helpers reached only through library code: their time goes to the entries that reach them
      const reach = new Map();
      for (const e of entries.keys()) {
        const seen = new Set([e]),
          work = [e];
        while (work.length) {
          const x = work.pop();
          for (const c of x.calls) {
            const t = A.byAddr.get(c.target);
            if (t && lib(t) && !entries.has(t) && !seen.has(t)) {
              seen.add(t);
              work.push(t);
            }
          }
        }
        for (const t of seen) if (t !== e) reach.set(t, (reach.get(t) || []).concat(e));
      }
      for (const [t, es] of reach) for (const e of es) entries.set(e, entries.get(e) + t.dyn / es.length);
      // the calls from user code: the suggestion points at the busiest one (the library itself is not yours to change)
      const callSites = (f) => {
        const sites = [];
        for (const u of A.fns)
          if (userish(u))
            for (const c of u.calls)
              if (c.target === f.addr) sites.push({ u, c, ins: u.list.find((i) => i.addr === c.addr) });
        return sites.filter((x) => x.ins).sort((a, b) => execN(b.c) - execN(a.c) || a.c.addr - b.c.addr);
      };
      // a call that comes from an inlined helper of a header (cl_harness.h, CMSIS) gets the nearest line of the
      // user's own file
      const userPath = (p) => {
        const c = p ? classifyPath(p) : null;
        return !c || c.cat === 'user';
      };
      const whereUser = (u, addr) => {
        const w = where(u, addr);
        if (userPath(w.path)) return w;
        const L = (u.loops || [])
          .filter((x) => x.line && x.line.line > 0 && x.ins.some((y) => y.addr === addr))
          .sort((a, b) => a.ins.length - b.ins.length)[0];
        if (L && userPath(normPath(L.line.file)))
          return { fn: u.name, addr, path: normPath(L.line.file), line: L.line.line };
        const i = u.list.findIndex((x) => x.addr === addr);
        for (let d = 1; i >= 0 && d < u.list.length; d++)
          for (const x of [u.list[i - d], u.list[i + d]]) {
            const lf = x ? ELF.lineFor(elf, x.addr) : null;
            if (lf && lf.line > 0 && userPath(normPath(lf.file)))
              return { fn: u.name, addr, path: normPath(lf.file), line: lf.line };
          }
        return w;
      };
      const atCalls = (f) => {
        const sites = callSites(f);
        return sites.length
          ? {
              ...whereUser(sites[0].u, sites[0].c.addr),
              asm: sites.slice(0, 8).map((x) => asmRow(x.ins, (x.c.tail ? 'skok do ' : 'wywołanie ') + f.name)),
            }
          : { fn: f.name, addr: f.addr, path: f.path, line: f.line };
      };
      for (const [f, incl] of entries) {
        if (incl / total < 0.08) continue;
        const withKids = incl > f.dyn + 0.5;
        const sharePct = pctS(incl / total) + (withKids ? ' (z funkcjami, które wywołuje)' : '');
        if (SOFT_D.test(f.name) || SOFT_F.test(f.name) || f.aliases.some((a) => SOFT_D.test(a) || SOFT_F.test(a))) {
          if (loopFp) continue; // the loop that calls it is already reported
          const cvt64 = F.fpu && [f.name, ...f.aliases].some((n) => SOFT_CVT64.test(n));
          out.push({
            rule: 'hot-soft-fp',
            kind: 'cykle',
            impact: impactOf(incl / total, 'duży'),
            title: `${pctS(incl / total)} czasu w programowej arytmetyce: ${f.name}`,
            why: cvt64
              ? `Funkcja <code>${esc(f.name)}</code> zamienia liczbę 64-bitową na float/double albo odwrotnie: ${sharePct} cykli przebiegu. FPU (<code>VCVT</code>) zamienia tylko liczby 32-bitowe; jeśli zakres wartości na to pozwala, konwertuj <code>int32_t</code>.`
              : `Funkcja <code>${esc(f.name)}</code> liczy zmiennoprzecinkowo bez FPU: ${sharePct} cykli przebiegu. Szukaj stałych bez <code>f</code>, <code>double</code> i funkcji <code>sqrt</code>/<code>sin</code> zamiast <code>sqrtf</code>/<code>sinf</code>${fpu ? '' : ', albo przejdź na q15/q31'}.`,
            ...atCalls(f),
            cost: incl,
          });
          continue;
        }
        const nCalls = callSites(f).reduce((a, x) => a + execN(x.c), 0);
        const tip = /^mem(cpy|set|move)$/.test(f.base)
          ? nCalls && incl / nCalls < 200
            ? `Wywołań jest dużo i każde kopiuje kilka bajtów (średnio ${Math.round(incl / nCalls)} ${plural(Math.round(incl / nCalls), 'cykl', 'cykle', 'cykli')} na wywołanie), np. odczyt spod niewyrównanego adresu${v6m ? ' (Cortex-M0/M0+ nie ma dostępu niewyrównanego, więc kompilator woła memcpy)' : ''}: wyrównaj dane do 4 bajtów i czytaj je wprost.`
            : nCalls >= 16
              ? `Wywołań jest ${nCalls.toLocaleString('pl-PL')}, średnio ${Math.round(incl / nCalls)} ${plural(Math.round(incl / nCalls), 'cykl', 'cykle', 'cykli')} na wywołanie. Kompilator sam zamienia pętle kopiujące i zerujące na <code>${esc(f.base)}</code>, np. przesuwanie linii opóźniającej filtra w każdej próbce: bufor kołowy (indeks zamiast przesuwania) usuwa to kopiowanie.`
              : 'Duże kopiowanie albo zerowanie: rozważ DMA, wyrównanie buforów do 4 bajtów albo uniknięcie kopii (wskaźnik zamiast kopii).'
          : /printf|_dtoa_r|_svfprintf/.test(f.name)
            ? 'Formatowanie tekstu w mierzonym kodzie: przenieś printf poza gorącą ścieżkę.'
            : DOUBLE_LIBM.test(f.base || f.name)
              ? `To wersja double: <code>${esc((f.base || f.name) + 'f')}()</code> liczy we float${fpu && !dpFpu ? ', na FPU tego rdzenia' : ''}${(f.base || f.name) === 'sqrt' && fpu ? ' (sqrtf to VSQRT.F32; bez <code>-fno-math-errno</code> dochodzą VCMP, VMRS i skok do wersji ustawiającej errno)' : ''}.`
              : /^(sin|cos)f$/.test(f.base || f.name)
                ? `Funkcje libm liczą z pełną dokładnością float. Jeśli wystarczy mniejsza, CMSIS-DSP ma szybsze <code>arm_sin_f32</code>/<code>arm_cos_f32</code> (tablica i interpolacja)${fpu ? '' : ', a bez FPU <code>arm_sin_q15</code>/<code>arm_cos_q15</code>'}.`
                : f.cat === 'hal'
                  ? 'Funkcje HAL sprawdzają parametry i stan przy każdym wywołaniu: w gorącej ścieżce użyj LL albo bezpośredniego dostępu do rejestrów.'
                  : f.cat === 'dsp'
                    ? `Kod CMSIS-DSP jest już dopasowany do rdzenia: zysk da raczej mniej wywołań na większych blokach danych${fpu || !/_f(32|64)$/.test(f.base || f.name) ? '' : ' albo wersja q15/q31 zamiast f32 (ten rdzeń nie ma FPU, więc f32 liczy się programowo)'}.`
                    : 'Sprawdź, w której pętli ją wywołujesz i czy wynik można policzyć raz.';
        out.push({
          rule: 'hot-lib',
          kind: 'cykle',
          impact: impactOf(incl / total, 'średni'),
          title: `${pctS(incl / total)} czasu w funkcji bibliotecznej ${f.name}`,
          why: `${esc(CAT[f.cat].label)}: ${sharePct} cykli przebiegu, wywoływana z Twojego kodu (<code>${esc(
            uniq(A.fns.filter((u) => userish(u) && u.calls.some((c) => c.target === f.addr)).map((u) => u.name))
              .slice(0, 3)
              .join(', '),
          )}</code>). ${tip}`,
          ...atCalls(f),
          cost: incl,
        });
      }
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
        why: `Do programu trafiło formatowanie liczb zmiennoprzecinkowych (<code>_printf_float</code>, <code>_dtoa_r</code> i funkcje dużych liczb, ${KB(pfSize)}, ${pctS(pfSize / A.text)} kodu). Jeśli nie potrzebujesz <code>%f</code>, usuń <code>-u _printf_float</code> z flag linkera i linkuj z <code>--specs=nano.specs</code> (pełny newlib dołącza <code>_dtoa_r</code> także bez <code>%f</code>). Jeśli potrzebujesz, wypisuj liczby jako stałoprzecinkowe (np. <code>printf("%d.%03d", x / 1000, x % 1000)</code> dla x ≥ 0; dla ujemnych osobno znak i <code>abs(x)</code>): wtedy cała ta część znika.`,
        fn: pf[0].name,
        addr: pf[0].addr,
        path: pf[0].path,
        line: pf[0].line,
        cost: pfSize,
      });
    // with double on the FPU only the int64 conversions remain as calls: they are not "a double library"
    const sd = A.fns.filter(
      (f) =>
        f.cat === 'lib' &&
        [f.name, ...f.aliases].some((a) => SOFT_D.test(a)) &&
        !(dpFpu && [f.name, ...f.aliases].some((a) => SOFT_CVT64.test(a))),
    );
    const sdSize = sd.reduce((a, f) => a + f.size, 0);
    const sdCallers = A.fns.filter((f) => !sd.includes(f) && f.calls.some((c) => sd.some((d) => d.addr === c.target)));
    const users = sdCallers.filter(userish),
      libCallers = sdCallers.filter((f) => !userish(f) && f.cat !== 'harness');
    // FPU with double: nobody calls them, they came with the int64 → double conversion (__aeabi_l2d), which libgcc
    // keeps in one object file with the double addition (GCC for Cortex-M55: sinf/cosf of newlib call it)
    const cvt =
      dpFpu && !sdCallers.length
        ? A.fns.filter(
            (f) => f.cat === 'lib' && [f.name, ...f.aliases].some((a) => /^__aeabi_u?l2d$|^__float(un)?didf$/.test(a)),
          )
        : [];
    const cvtCallers = A.fns.filter(
      (f) => !cvt.includes(f) && f.calls.some((c) => cvt.some((d) => d.addr === c.target)),
    );
    // pulled in only by the harness (tests, start-up): not part of the user's firmware
    if (sdSize >= 1024 && (users.length || libCallers.length || !sdCallers.length)) {
      const names = (L) =>
        esc(
          uniq(L.map((f) => f.name))
            .slice(0, 5)
            .join(', '),
        );
      out.push({
        rule: 'size-soft-double',
        kind: 'rozmiar',
        impact: users.length ? 'średni' : 'mały',
        title: `Biblioteka double: ${KB(sdSize)} flash`,
        why: `Program zawiera ${sd.length} ${plural(sd.length, 'funkcję', 'funkcje', 'funkcji')} arytmetyki double liczonej programowo (${esc(
          sd
            .slice(0, 4)
            .map((f) => f.name)
            .join(', '),
        )}…).${
          users.length
            ? ` Wywołuje je Twój kod: <code>${names(users)}</code>. Stałe z <code>f</code> i funkcje <code>…f()</code> zwykle usuwają ją w całości.`
            : libCallers.length
              ? ` Twój kod ich nie wywołuje: dołączyły je funkcje biblioteczne <code>${names(libCallers)}</code>, więc zmiana stałych w Twoim kodzie ich nie usunie.`
              : cvtCallers.length
                ? ` FPU tego rdzenia liczy double sprzętowo i nikt ich nie wywołuje: trafiły do programu razem z konwersją liczby 64-bitowej na double (<code>${esc(
                    uniq(
                      cvt
                        .filter((d) => cvtCallers.some((f) => f.calls.some((c) => c.target === d.addr)))
                        .map((d) => [d.name, ...d.aliases].find((a) => /^__aeabi_/.test(a)) || d.name),
                    ).join(', '),
                  )}</code>), którą wywołuje <code>${names(cvtCallers)}</code>, bo biblioteka libgcc trzyma je w jednym pliku obiektowym. Stałe z <code>f</code> ich nie usuną.`
                : ' Nie widać, kto je wywołuje (wywołania przez wskaźnik albo kod bez symboli). Typowe źródła: printf z <code>%f</code>, funkcje matematyczne bez sufiksu <code>f</code>, stałe bez <code>f</code>.'
        }`,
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
    // one card per rule and place: loops nested in each other report the same instructions (calls, divisions);
    // the innermost loop is the precise place
    const best = new Map();
    for (const s of out) {
      const hl = s.asm ? s.asm.filter((r) => r.hl).map((r) => r.addr) : [];
      const k = s.rule + '|' + s.fn + '|' + (hl.length ? hl.join(',') : s.line);
      const o = best.get(k);
      if (!o || (s.loopN || 0) < (o.loopN || 0)) best.set(k, s);
    }
    const rank = { duży: 0, średni: 1, mały: 2, info: 3 };
    return [...best.values()]
      .sort((a, b) => rank[a.impact] - rank[b.impact] || b.cost - a.cost)
      .map((s) => {
        delete s.loopN;
        return s;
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
  /** Timing models that fit an architecture recorded without a core name. */
  const ARCH_CORES = { 'v6-M': ['m0', 'm0p'], 'v6S-M': ['m0', 'm0p'], 'v7E-M': ['m4', 'm7'] };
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
    // Tag_CPU_arch v7 is shared by Armv7-A, -R and -M: the profile tells them apart
    const notM = !!at.profile && at.profile !== 'M';
    if (notM && at.arch === 'v7') feats.push({ A: 'Armv7-A', R: 'Armv7-R' }[at.profile] || 'Armv7 (A albo R)');
    else if (ARCH_LABEL[at.arch]) feats.push(ARCH_LABEL[at.arch]);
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
    } else if (notM) {
      // GCC records only the architecture ("7-A"): name it like the feature list does
      res.name = raw && !/^\d/.test(raw) ? raw : (at.arch === 'v7' && feats[0]) || 'rdzeń profilu ' + at.profile;
      res.model = fallback || 'm4';
      res.exact = false;
      res.why =
        'to nie jest Cortex-M (profil ' + at.profile + '): ani model cykli, ani emulator nie obsługują tego rdzenia';
    } else if (at.arch === 'v7E-M' && at.fp >= 7) {
      // GCC 14 records only the architecture ("7E-M"); FPv5 (Tag_FP_arch 7/8) on Armv7E-M is the Cortex-M7 FPU,
      // the Cortex-M4 FPU is FPv4-SP (Cortex-M4 TRM 100166, ch. 7; Cortex-M7 TRM DDI 0489, FPU chapter)
      res.name = 'Cortex-M7';
      res.model = 'm7';
      res.exact = true;
      res.why = 'ELF podaje architekturę Armv7E-M i FPU FPv5: taki zestaw ma Cortex-M7';
    } else if (ARCH_FALLBACK[at.arch]) {
      const [m, which] = ARCH_FALLBACK[at.arch];
      // the core chosen in the settings, when the architecture fits it (M4 or M7 for Armv7E-M without FPv5…)
      const fits =
        fallback &&
        fallback !== m &&
        (ARCH_CORES[at.arch] || []).includes(fallback) &&
        !(fallback === 'm7' && at.fp > 0 && at.fp < 7);
      res.name = raw && !/^\d/.test(raw) ? raw : which;
      res.model = fits ? fallback : m;
      res.exact = false;
      res.why =
        'ELF podaje tylko architekturę ' +
        which +
        ', bez nazwy rdzenia' +
        (fits ? '; liczę na rdzeniu z ustawień' : '');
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
    stackVars,
    stackSlots,
    frameOf,
    CATS,
    CAT,
    classify,
    classifyPath,
    classifyName,
    producerInfo,
    analyze,
    analyzeSteps,
    progressOf,
    loopTiming,
    cfg,
    disasmFn,
    context,
    coreIdFor,
    detectCore,
    findSource,
    normPath,
    baseFile,
    overrideKey,
    SOFT: { D: SOFT_D, F: SOFT_F, DIV: SOFT_DIV, CVT64: SOFT_CVT64 },
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
