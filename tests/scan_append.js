/* 查“把另一个调用的返回值当子节点塞进 append”的错误：x.append(a, y.append(b)) —— y.append 返回 undefined，
 * 结果子节点没挂上去，页面上还多出一个 "undefined"。用法：node tests/scan_append.js
 * 同时查：往 append / push 里传了 undefined 字面量、把 .map 的结果当 spread 用却忘了写 ...
 */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const SUSPECT = /^(append|push|toggle|add|remove|removeChild|appendChild|setAttribute|focus|blur|close|scrollIntoView|sort|reverse|splice|forEach|map|filter)$/;
const hits = [];
function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.js')) check(p);
  }
}
function check(p) {
  const s = fs.readFileSync(p, 'utf8');
  let i = 0;
  while ((i = s.indexOf('.append(', i)) >= 0) {
    let j = i + 8, depth = 1, q = null;
    while (j < s.length && depth > 0) {
      const c = s[j];
      if (q) { if (c === '\\') { j += 2; continue; } if (c === q) q = null; }
      else if (c === '"' || c === "'" || c === '`') q = c;
      else if (c === '(') depth++;
      else if (c === ')') depth--;
      j++;
    }
    const args = s.slice(i + 8, j - 1);
    // 按顶层逗号切开
    const parts = []; let last = 0; depth = 0; q = null;
    for (let k = 0; k < args.length; k++) {
      const c = args[k];
      if (q) { if (c === '\\') { k++; continue; } if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === '`') q = c;
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) depth--;
      else if (c === ',' && depth === 0) { parts.push(args.slice(last, k)); last = k + 1; }
    }
    parts.push(args.slice(last));
    for (const a of parts) {
      const t = a.trim();
      if (t.startsWith('...')) continue;
      const m = /^[\w$.]+\.(\w+)\(/.exec(t);
      if (m && SUSPECT.test(m[1]) && !/=>/.test(t.slice(0, m[0].length + 1))) {
        hits.push(p + ':' + s.slice(0, i).split('\n').length + ': append 的参数里有 .' + m[1] + '(...)  →  ' + t.replace(/\s+/g, ' ').slice(0, 90));
      }
      if (/^undefined$/.test(t)) hits.push(p + ':' + s.slice(0, i).split('\n').length + ': append 了 undefined');
    }
    i = j;
  }
}
walk(path.join(root, 'js'));
for (const h of hits) console.log(h);
console.log('可疑处：' + hits.length);
