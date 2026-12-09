/* CortexLab — generator harnessu: z sygnatury funkcji robi main() z danymi, pomiarem i wyjściami */
(function (CL) {
  'use strict';
  const C = CL.C;
  const OUTT = { f32: 0, i32: 1, i16: 2, u32: 3, f64: 4, i8: 5, u16: 6, u8: 7 };
  const CTYPE = {
    f32: 'float',
    f64: 'double',
    i32: 'int32_t',
    u32: 'uint32_t',
    i16: 'int16_t',
    u16: 'uint16_t',
    i8: 'int8_t',
    u8: 'uint8_t',
  };
  const FILLS = [
    ['sine', 'sinus (2 tony)'],
    ['noise', 'szum'],
    ['ramp', 'rampa'],
    ['ones', 'jedynki'],
    ['zeros', 'zera'],
    ['impulse', 'impuls'],
    ['const', 'stała'],
    ['csv', 'własne dane (CSV)'],
  ];

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s ^= s << 13;
      s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5;
      s >>>= 0;
      return s / 4294967296;
    };
  }
  function genData(fill, len, type, seed, value, csv) {
    const r = rng(seed),
      out = new Array(len);
    for (let i = 0; i < len; i++) {
      let v;
      switch (fill) {
        case 'sine':
          v =
            0.6 * Math.sin((2 * Math.PI * 5 * i) / Math.max(len, 1)) +
            0.3 * Math.sin((2 * Math.PI * 23 * i) / Math.max(len, 1));
          break;
        case 'noise':
          v = r() * 2 - 1;
          break;
        case 'ramp':
          v = len > 1 ? (i / (len - 1)) * 2 - 1 : 0;
          break;
        case 'ones':
          v = 1;
          break;
        case 'impulse':
          v = i === 0 ? 1 : 0;
          break;
        case 'const':
          v = Number(value) || 0;
          break;
        case 'csv': {
          const a = String(csv || '')
            .split(/[\s,;]+/)
            .filter(Boolean)
            .map(Number);
          v = a.length ? a[i % a.length] : 0;
          break;
        }
        default:
          v = 0;
      }
      if (type === 'f32' || type === 'f64') out[i] = Math.fround(v);
      else if (fill === 'csv' || fill === 'const') out[i] = Math.round(v);
      else if (type === 'i16') out[i] = Math.round(v * 16383);
      else if (type === 'u16') out[i] = Math.round((v + 1) * 16383);
      else if (type === 'i8') out[i] = Math.round(v * 63);
      else if (type === 'u8') out[i] = Math.round((v + 1) * 63);
      else if (type === 'u32') out[i] = Math.round((v + 1) * 50000);
      else out[i] = Math.round(v * 100000);
    }
    return out;
  }
  function lit(v, type) {
    if (type === 'f32') {
      if (!Number.isFinite(v)) return '0.0f';
      let s = Math.fround(v).toPrecision(9);
      s = String(Number(s));
      if (!/[.eE]/.test(s)) s += '.0';
      return s + 'f';
    }
    if (type === 'f64') {
      let s = String(v);
      if (!/[.eE]/.test(s)) s += '.0';
      return s;
    }
    if (type === 'u32') return (v >>> 0) + 'u';
    return String(v | 0);
  }

  // parametry rozmiaru: n, len, blockSize, n_len, x_len, numSamples… → N
  const SIZE_NAMES = new RegExp(
    '^(n|len|length|size|count|cnt|num|block|blocksize|block_size|samples|nsamples|liczba|dlugosc|rozmiar' +
      '|(n|x|in|input|src|data|sig|signal|buf|block|sample|samples|frame)_?(len|length|size|count|cnt|num|n)' +
      '|(len|num|n)_?(x|in|src|data|samples|elems|elements|points|items))$',
    'i',
  );
  // liczba współczynników filtru: taps, numTaps, order, c_len, h_len, coef_len, numCoeffs… → 32
  const TAP_NAMES = new RegExp(
    '^(taps|numtaps|ntaps|order|m|k' +
      '|(c|h|w|k|coef|coefs|coeff|coeffs|filt|filter|kernel|tap|wsp)_?(len|length|size|count|cnt|num|n)' +
      '|(num|n)_?(coef|coefs|coeff|coeffs|taps))$',
    'i',
  );
  function guessSpec(func) {
    const args = func.params.map((p) => {
      const et = C.elemType(p.base);
      if (p.ptr > 0) {
        const out = !p.isConst && /out|dst|y$|^y|res|wyj/i.test(p.name);
        return {
          name: p.name,
          kind: 'buf',
          type: et || 'u8',
          supported: !!et && p.ptr === 1,
          len: 'N',
          fill: out ? 'zeros' : et === 'f32' || et === 'f64' ? 'sine' : 'noise',
          dir: p.isConst ? 'in' : out ? 'out' : 'inout',
          value: 0,
          csv: '',
        };
      }
      let val = 1;
      if (SIZE_NAMES.test(p.name)) val = 'N';
      else if (TAP_NAMES.test(p.name)) val = 32;
      return { name: p.name, kind: 'val', type: et || 'i32', supported: !!et, value: val };
    });
    // nazwy z rozmiarem: bufory długości "N", chyba że są parametry taps → wejście n + taps - 1
    const tapArg = args.find((a) => a.kind === 'val' && TAP_NAMES.test(a.name));
    const nArg = args.find((a) => a.kind === 'val' && a.value === 'N');
    for (const a of args)
      if (a.kind === 'buf') {
        if (tapArg && nArg && a.dir === 'in' && /^(x|in|src|input|pSrc)/i.test(a.name))
          a.len = nArg.name + ' + ' + tapArg.name + ' - 1';
        else if (tapArg && /^(h|c|coef|coeffs|pCoeffs|wsp)/i.test(a.name)) {
          a.len = tapArg.name;
          a.fill = 'noise';
        }
      }
    const ret = func.ret.replace(/\b(const|static|inline)\b/g, '').trim();
    return { func: func.name, args, ret: ret === 'void' ? null : C.elemType(ret) || 'i32', retC: ret };
  }

  /** Value of an arithmetic expression with + - * / % and parentheses (no eval); NaN when invalid. */
  function arith(text) {
    const tok = text.match(/\d+(?:\.\d+)?|[-+*/%()]/g) || [];
    if (tok.join('') !== text.replace(/\s+/g, '')) return NaN;
    let i = 0;
    const fail = () => {
      throw new Error('expr');
    };
    const primary = () => {
      const t = tok[i++];
      if (t === '(') {
        const v = sum();
        if (tok[i++] !== ')') fail();
        return v;
      }
      if (t === '-') return -primary();
      if (t === '+') return primary();
      return t !== undefined && /^\d/.test(t) ? Number(t) : fail();
    };
    const product = () => {
      let v = primary();
      while (tok[i] === '*' || tok[i] === '/' || tok[i] === '%') {
        const op = tok[i++];
        const r = primary();
        v = op === '*' ? v * r : op === '/' ? v / r : v % r;
      }
      return v;
    };
    const sum = () => {
      let v = product();
      while (tok[i] === '+' || tok[i] === '-') {
        const op = tok[i++];
        const r = product();
        v = op === '+' ? v + r : v - r;
      }
      return v;
    };
    try {
      const v = sum();
      return i === tok.length ? v : NaN;
    } catch (e) {
      return NaN;
    }
  }

  /** Buffer length from an expression such as "n + taps - 1" (N = benchmark size). */
  function evalLen(expr, scalars, N) {
    const text = String(expr)
      .trim()
      .replace(/\b[A-Za-z_]\w*\b/g, (m) => (m === 'N' ? String(N) : m in scalars ? String(scalars[m]) : '?'));
    const v = arith(text);
    return Number.isFinite(v) ? Math.max(0, Math.floor(v)) : NaN;
  }

  /** Builds cl_user.h text for given variant sources (array of {name, code}). */
  function userHeader(files) {
    const lines = [
      '/* CortexLab: wygenerowane prototypy z kodu wariantu */',
      '#pragma once',
      '#include <stdint.h>',
      '#include <stddef.h>',
    ];
    const allCode = files.map((f) => f.code).join('\n');
    const used = new Set(allCode.match(/\b(q7_t|q15_t|q31_t|q63_t|float32_t|float64_t)\b/g) || []);
    const defined = new Set(
      (allCode.match(/typedef[^;]*\b(q7_t|q15_t|q31_t|q63_t|float32_t|float64_t)\s*;/g) || []).map(
        (s) => s.match(/(\w+)\s*;$/)[1],
      ),
    );
    const td = {
      q7_t: 'int8_t',
      q15_t: 'int16_t',
      q31_t: 'int32_t',
      q63_t: 'int64_t',
      float32_t: 'float',
      float64_t: 'double',
    };
    if ([...used].some((u) => !defined.has(u))) {
      lines.push('#if !defined(ARM_MATH_H) && !defined(_ARM_MATH_H) && !defined(CL_HAVE_CMSIS_TYPES)');
      for (const u of used) if (!defined.has(u)) lines.push(`typedef ${td[u]} ${u};`);
      lines.push('#endif');
    }
    for (const f of files) {
      if (!/\.(c|cpp|cc)$/.test(f.name)) continue;
      const scan = C.scanTop(f.code);
      for (const fn of scan.funcs)
        if (!fn.isStatic && fn.name !== 'main')
          lines.push(
            fn.sigText
              .replace(/\b(inline|__inline|CL_NOINLINE|CL_KEEP)\b/g, '')
              .replace(/\s+/g, ' ')
              .trim() + ';',
          );
      for (const g of scan.globals) {
        if (g.isStatic || g.isExtern) continue;
        const t = g.text
          .replace(/=[\s\S]*$/, '')
          .replace(/\[[^\]]*\]/g, '[]')
          .replace(/\bCL_KEEP\b/g, '')
          .trim();
        lines.push('extern ' + t + ';');
      }
    }
    return lines.join('\n') + '\n';
  }

  function testNames(code) {
    const s = String(code)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    const out = [];
    const re = /\bTEST\s*\(\s*([A-Za-z_]\w*)\s*\)/g;
    let m;
    while ((m = re.exec(s))) out.push(m[1]);
    return out;
  }

  // numery IRQ jak w STM32F4 (dla czytelnych nazw); pozostałe procedury dostają kolejne wolne numery od 82
  const STM32_IRQ = {
    WWDG: 0,
    PVD: 1,
    TAMP_STAMP: 2,
    RTC_WKUP: 3,
    FLASH: 4,
    RCC: 5,
    EXTI0: 6,
    EXTI1: 7,
    EXTI2: 8,
    EXTI3: 9,
    EXTI4: 10,
    DMA1_Stream0: 11,
    DMA1_Stream1: 12,
    DMA1_Stream2: 13,
    DMA1_Stream3: 14,
    DMA1_Stream4: 15,
    DMA1_Stream5: 16,
    DMA1_Stream6: 17,
    ADC: 18,
    CAN1_TX: 19,
    CAN1_RX0: 20,
    CAN1_RX1: 21,
    CAN1_SCE: 22,
    EXTI9_5: 23,
    TIM1_BRK_TIM9: 24,
    TIM1_UP_TIM10: 25,
    TIM1_TRG_COM_TIM11: 26,
    TIM1_CC: 27,
    TIM2: 28,
    TIM3: 29,
    TIM4: 30,
    I2C1_EV: 31,
    I2C1_ER: 32,
    I2C2_EV: 33,
    I2C2_ER: 34,
    SPI1: 35,
    SPI2: 36,
    USART1: 37,
    USART2: 38,
    USART3: 39,
    EXTI15_10: 40,
    RTC_Alarm: 41,
    TIM8_BRK_TIM12: 43,
    TIM8_UP_TIM13: 44,
    TIM8_TRG_COM_TIM14: 45,
    TIM8_CC: 46,
    DMA1_Stream7: 47,
    TIM5: 50,
    SPI3: 51,
    UART4: 52,
    UART5: 53,
    TIM6_DAC: 54,
    TIM7: 55,
    DMA2_Stream0: 56,
    DMA2_Stream1: 57,
    DMA2_Stream2: 58,
    DMA2_Stream3: 59,
    DMA2_Stream4: 60,
    DMA2_Stream5: 68,
    DMA2_Stream6: 69,
    DMA2_Stream7: 70,
    USART6: 71,
    FPU: 81,
  };
  const SYS_HANDLERS = new Set([
    'NMI_Handler',
    'HardFault_Handler',
    'MemManage_Handler',
    'BusFault_Handler',
    'UsageFault_Handler',
    'SVC_Handler',
    'DebugMon_Handler',
    'PendSV_Handler',
    'SysTick_Handler',
  ]);
  function irqTable(handlers) {
    const used = new Set(),
      out = [];
    let next = 82;
    for (const h of handlers) {
      if (SYS_HANDLERS.has(h)) continue;
      const base = h.replace(/_IRQHandler$/, '');
      let n = STM32_IRQ[base];
      if (n === undefined || used.has(n)) {
        while (used.has(next) || Object.values(STM32_IRQ).includes(next)) next++;
        n = next++;
      }
      used.add(n);
      out.push({ name: h, irq: n });
    }
    return out;
  }
  function findHandlers(files) {
    const names = [];
    for (const f of files) {
      if (!/\.(c|cpp|cc)$/.test(f.name)) continue;
      const src = String(f.code)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      const re = /\bvoid\s+([A-Za-z_]\w*_(?:IRQHandler|Handler))\s*\(\s*(?:void)?\s*\)\s*\{/g;
      let m;
      while ((m = re.exec(src))) if (!names.includes(m[1])) names.push(m[1]);
    }
    return names;
  }

  /** Generates cl_main.c from bench spec. spec: {calls:[guessSpec+edits], N, seed, reps} */
  function mainC(spec, tests, handlers) {
    const N = spec.N || 256,
      seed = spec.seed || 1,
      reps = Math.max(1, Math.min(20, spec.reps | 0 || 1));
    const L = [
      '/* CortexLab: wygenerowany harness (dane wejściowe, pomiar, wyjścia, testy) */',
      '#include "cl_harness.h"',
      '#include "cl_user.h"',
      '',
    ];
    const body = [];
    const problems = [];
    const restore = [];
    // spec.opaque: argumenty przez zmienne volatile, jak wywołanie z innego modułu (LTO nie zna stałych ani adresów)
    const opaque = !!spec.opaque;
    (spec.calls || []).forEach((call, ci) => {
      if (!call || !call.func) return;
      const scal = {};
      call.args.forEach((a) => {
        if (a.kind === 'val') scal[a.name] = a.value === 'N' ? N : Number(a.value);
      });
      const argExpr = [];
      call.args.forEach((a, ai) => {
        if (!a.supported)
          problems.push(
            `${call.func}: parametr „${a.name}” ma typ, którego generator nie obsługuje — napisz main ręcznie.`,
          );
        if (a.kind === 'buf') {
          const len = evalLen(a.len, scal, N);
          if (!(len >= 0)) problems.push(`${call.func}: długość bufora „${a.name}” (${a.len}) nie da się policzyć`);
          const n = Math.max(1, len || 1),
            ct = CTYPE[a.type] || 'uint8_t',
            vname = `cl_${ci}_${a.name || 'p' + ai}`;
          if (a.dir === 'out') L.push(`CL_KEEP ${ct} ${vname}[${n}];`);
          else {
            const data = genData(a.fill, n, a.type, seed + ai * 7919 + ci * 104729, a.value, a.csv);
            const rows = [];
            for (let i = 0; i < data.length; i += 8)
              rows.push(
                '  ' +
                  data
                    .slice(i, i + 8)
                    .map((v) => lit(v, a.type))
                    .join(', '),
              );
            if (reps > 1) {
              // kopia wzorcowa: dane wejściowe przywracane przed każdym powtórzeniem
              L.push(
                `static const ${ct} ${vname}_init[${n}] = {\n${rows.join(',\n')}\n};`,
                `CL_KEEP ${ct} ${vname}[${n}];`,
              );
              restore.push(`__builtin_memcpy(${vname}, ${vname}_init, sizeof ${vname});`);
            } else L.push(`CL_KEEP ${ct} ${vname}[${n}] = {\n${rows.join(',\n')}\n};`);
          }
          if (opaque) {
            L.push(`${ct} *volatile ${vname}_vp = ${vname};`);
            body.push(`  ${ct} *${vname}_p = ${vname}_vp;`);
            argExpr.push(`${vname}_p`);
          } else argExpr.push(vname);
          a._v = vname;
          a._n = n;
        } else {
          const v = a.value === 'N' ? N : Number(a.value);
          const val = lit(Number.isFinite(v) ? v : 0, a.type);
          if (opaque) {
            const ct = CTYPE[a.type] || 'int32_t',
              vname = `cl_${ci}_${a.name || 'p' + ai}`;
            L.push(`volatile ${ct} ${vname}_v = ${val};`);
            body.push(`  ${ct} ${vname} = ${vname}_v;`);
            argExpr.push(vname);
          } else argExpr.push(val);
        }
      });
      const callStr = `${call.func}(${argExpr.join(', ')})`;
      const nm = JSON.stringify(call.func);
      const loopOpen =
        reps > 1
          ? [
              `  for (int cl_rep = 0; cl_rep < ${reps}; cl_rep++) {  /* 1. przebieg: zimny potok/cache; kolejne: rozgrzane */`,
              ...restore.map((r) => '    ' + r),
            ]
          : [];
      const ind = reps > 1 ? '  ' : '';
      if (call.ret) {
        const rt = call.ret,
          ct = CTYPE[rt] || 'int32_t';
        body.push(
          `  { volatile ${ct} cl_ret = 0;   /* volatile: wynik musi powstać przed CL_BENCH_END */`,
          ...loopOpen,
          `  ${ind}  CL_BENCH_BEGIN(${ci}, ${nm});`,
          `  ${ind}  cl_ret = ${callStr};`,
          `  ${ind}  CL_BENCH_END(${ci});`,
          ...(reps > 1 ? ['    }'] : []),
          `    ${ct} cl_out = cl_ret; CL_OUTPUT(${JSON.stringify(call.func + ' → wynik')}, &cl_out, 1, ${OUTT[rt] != null ? OUTT[rt] : 1}); }`,
        );
      } else {
        body.push(
          ...loopOpen,
          `${ind}  CL_BENCH_BEGIN(${ci}, ${nm});`,
          `${ind}  ${callStr};`,
          `${ind}  CL_BENCH_END(${ci});`,
          ...(reps > 1 ? ['  }'] : []),
        );
      }
      restore.length = 0;
      call.args.forEach((a) => {
        if (a.kind === 'buf' && a.dir !== 'in' && a._v)
          body.push(
            `  CL_OUTPUT(${JSON.stringify(call.func + ' → ' + a.name)}, ${a._v}, ${a._n}, ${OUTT[a.type] != null ? OUTT[a.type] : 7});`,
          );
      });
    });
    L.push('');
    const irqs = irqTable(handlers || []);
    if (irqs.length) {
      const maxN = Math.max(...irqs.map((x) => x.irq));
      L.push('/* tablica przerwań zewnętrznych (za 16 wyjątkami systemowymi z cl_startup.c) */');
      for (const x of irqs) L.push(`void ${x.name}(void);`);
      L.push(
        `__attribute__((section(".isr_vector.irq"), used)) void (* const cl_irq_table[${maxN + 1}])(void) = {`,
        irqs.map((x) => `  [${x.irq}] = ${x.name}`).join(',\n'),
        '};',
        '',
      );
    }
    for (const t of tests) L.push(`void cl_test_${t}(void);`);
    L.push(
      tests.length
        ? `static const cl_test_t cl_tests[] = {\n${tests.map((t) => `  { ${JSON.stringify(t)}, cl_test_${t} }`).join(',\n')}\n};`
        : '',
    );
    L.push('', 'int main(void)', '{');
    L.push(...body);
    if (tests.length) L.push(`  cl_run_tests(cl_tests, ${tests.length});`);
    L.push('  return 0;', '}');
    return { code: L.join('\n') + '\n', problems };
  }

  function prefixed(name, code) {
    const cmsis = /#\s*include\s*[<"](arm_math|cmsis_|core_cm|stm32)/.test(code);
    return `${cmsis ? '#define CL_NO_INTRINSICS 1\n' : ''}#include "cl_harness.h"\n#line 1 "${name}"\n${code}`;
  }

  /** Files for one variant to send to helper */
  function variantFiles(variant, spec, testsCode, manualMain) {
    const files = {};
    for (const f of variant.files) files[f.name] = /\.(c|cpp|cc)$/.test(f.name) ? prefixed(f.name, f.code) : f.code;
    files['cl_user.h'] = userHeader(variant.files);
    const tests = testNames(testsCode);
    files['testy.c'] =
      `#include "cl_harness.h"\n#include <math.h>\n#include <string.h>\n#include "cl_user.h"\n#line 1 "testy.c"\n${testsCode}\n`;
    const handlers = findHandlers(variant.files);
    const gm = mainC(spec, tests, handlers);
    files['cl_main.c'] = manualMain || gm.code;
    return { files, problems: gm.problems, tests, handlers, irqs: irqTable(handlers) };
  }

  CL.Harness = {
    guessSpec,
    mainC,
    userHeader,
    variantFiles,
    testNames,
    genData,
    FILLS,
    CTYPE,
    evalLen,
    findHandlers,
    irqTable,
    STM32_IRQ,
  };
})(typeof window !== 'undefined' ? (window.CL = window.CL || {}) : (global.CL = global.CL || {}));
