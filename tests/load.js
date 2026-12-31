/* 测试用加载器：把浏览器端的经典脚本依次跑进 Node 的全局作用域 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const FILES = [
  'js/core/util.js',
  'js/core/rules.js',
  'js/data/plays.js',
  'js/data/learn.js',
  'js/data/season.js',
  'js/sim/sim.js',
  'js/sim/ai.js',
  'js/sim/clips.js',
  'js/sim/match.js',
];

function load(extra) {
  const files = FILES.filter((f) => fs.existsSync(path.join(ROOT, f))).concat(extra || []);
  for (const f of files) {
    vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });
  }
  return globalThis.YQ;
}

module.exports = { load, ROOT, FILES };
