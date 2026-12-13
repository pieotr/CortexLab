'use strict';
// Formaty liczb w UI. Odmiana po liczebniku zgadza się z liczbą, którą widzi użytkownik: U.fmt bez miejsc po przecinku
// zaokrągla (2,5 → „3”), więc i słowo jest dla 3 („3 cykle”, nie „3 cykli”). Reguła: 1 → cykl; 2–4 bez 12–14 → cykle;
// reszta → cykli. Jednostka (µs/ms, k/M, Hz/kHz/MHz) wynika z liczby po zaokrągleniu do pokazanych miejsc:
// 9,996 µs to „10,0 µs”, nie „10,00 µs”, a 999,96 µs to „1,00 ms”, nie „1000,0 µs”.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, load } = require('./helpers.js');

load(['app/util.js']);
const { U } = CL;
const cyk = (n) => U.pl(n, 'cykl', 'cykle', 'cykli');

test('integers: 1 cykl, 2–4 cykle (also 22–24, 102), 5–21 and 12–14, 112–114 cykli, 0 cykli', () => {
  const want = { 0: 'cykli', 1: 'cykl', 2: 'cykle', 4: 'cykle', 5: 'cykli', 11: 'cykli', 12: 'cykli', 14: 'cykli' };
  Object.assign(want, { 21: 'cykli', 22: 'cykle', 24: 'cykle', 25: 'cykli', 102: 'cykle', 112: 'cykli', 114: 'cykli' });
  for (const [n, w] of Object.entries(want)) assert.equal(U.plw(+n, 'cykl', 'cykle', 'cykli'), w, `n = ${n}`);
  assert.equal(U.plw(-3, 'cykl', 'cykle', 'cykli'), 'cykle');
});

test('fractional numbers take the word of the rounded number shown by U.fmt', () => {
  assert.equal(cyk(2.5), '3 cykle');
  assert.equal(cyk(1.4), '1 cykl');
  assert.equal(cyk(4.6), '5 cykli');
  assert.equal(cyk(21.7), '22 cykle');
  assert.equal(cyk(12.4), '12 cykli');
  assert.equal(cyk(1001.6), '1002 cykle'.replace('1002', U.fmt(1002)));
  // U.plw alone next to U.fmt(n): the same rounding
  for (const n of [0.6, 1.5, 3.49, 13.5, 22.2]) {
    const shown = Number(U.fmt(n).replace(/\s/g, ''));
    assert.equal(U.plw(n, 'cykl', 'cykle', 'cykli'), U.plw(shown, 'cykl', 'cykle', 'cykli'), `n = ${n}`);
  }
});

const sp = (s) => s.replace(/ | /g, ' ');

test('fmtUs: two decimals below 10 µs, one decimal up to 1 ms, ms above; the unit follows the rounded value', () => {
  const us = (cyc, mhz) => sp(U.fmtUs(cyc, mhz));
  assert.equal(us(null, 170), '–');
  assert.equal(us(5, 1), '5,00 µs');
  assert.equal(us(9994, 1000), '9,99 µs');
  assert.equal(us(9996, 1000), '10,0 µs');
  assert.equal(us(12345, 1000), '12,3 µs');
  assert.equal(us(999940, 1000), '999,9 µs');
  assert.equal(us(999960, 1000), '1,00 ms');
  assert.equal(us(1000, 1), '1,00 ms');
  assert.equal(us(2500000, 1000), '2,50 ms');
});

test('fmtCyc: plain below 10 000, k with one decimal, M with two; the unit follows the rounded value', () => {
  const c = (n) => sp(U.fmtCyc(n));
  assert.equal(c(null), '–');
  assert.equal(c(9999), '9999');
  assert.equal(c(9999.6), '10,0 k');
  assert.equal(c(10000), '10,0 k');
  assert.equal(c(999940), '999,9 k');
  assert.equal(c(999960), '1,00 M');
  assert.equal(c(56000000), '56,00 M');
});

test('fmtHz: Hz, kHz and MHz with the unit of the rounded value', () => {
  const h = (n) => sp(U.fmtHz(n));
  assert.equal(h(500), '500 Hz');
  assert.equal(h(999.4), '999 Hz');
  assert.equal(h(999.7), '1,0 kHz');
  assert.equal(h(13714.3), '13,7 kHz');
  assert.equal(h(999940), '999,9 kHz');
  assert.equal(h(999960), '1,0 MHz');
  assert.equal(h(13.7e6), '13,7 MHz');
});
