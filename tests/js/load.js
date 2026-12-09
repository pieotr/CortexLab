'use strict';
// Loads browser modules of CortexLab into Node (they attach themselves to the global `CL`).
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const UI_JS = path.join(__dirname, '..', '..', 'ui', 'js');
const EMULATOR = [
  'emu/thumb.js',
  'emu/mve_tab.js',
  'emu/mve.js',
  'emu/elf.js',
  'emu/timing.js',
  'emu/nvic.js',
  'emu/machine.js',
];

global.window = undefined;

function load(files) {
  for (const file of files) {
    vm.runInThisContext(fs.readFileSync(path.join(UI_JS, file), 'utf8'), { filename: file });
  }
  return global.CL;
}

load(EMULATOR);

module.exports = { CL: global.CL, load, UI_JS };
