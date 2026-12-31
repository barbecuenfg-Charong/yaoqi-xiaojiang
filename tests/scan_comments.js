/* 查“被行注释吞掉的代码”：一行里 // 后面还跟着 “; xxx = ” 或 “; xxx.yyy(” 这种像代码的东西。
 * 用法：node tests/scan_comments.js
 */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const hits = [];
function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) { walk(p); continue; }
    if (p.endsWith('.js')) checkJs(p);
    else if (p.endsWith('.css')) checkCss(p);
  }
}
function checkJs(p) {
  fs.readFileSync(p, 'utf8').split('\n').forEach((l, i) => {
    const k = l.indexOf('//');
    if (k < 0) return;
    const c = l.slice(k + 2);
    // 注释里出现 “; 标识符 = ” 或 “; 对象.成员 = ”，且后面没有中文——多半是被吞掉的代码
    const m = /;\s*[A-Za-z_$][\w.$]*\s*(=[^=]|\+=|-=|\()\s*/.exec(c);
    if (m && !/^[\u4e00-\u9fa5]/.test(c) && c.indexOf('http') < 0) hits.push(p + ':' + (i + 1) + ': ' + l.trim().slice(0, 200));
  });
}
function checkCss(p) {
  fs.readFileSync(p, 'utf8').split('\n').forEach((l, i) => {
    const k = l.indexOf('/*');
    if (k < 0) return;
    const c = l.slice(k + 2);
    if (c.indexOf('*/') >= 0 && /\{\s*$/.test(l) && c.indexOf('*/') < l.lastIndexOf('*/')) return;
    if (c.indexOf('*/') < 0 && /\{/.test(c)) hits.push(p + ':' + (i + 1) + ': ' + l.trim().slice(0, 200));
  });
}
walk(path.join(root, 'js')); walk(path.join(root, 'css'));
for (const h of hits) console.log(h);
console.log('可疑行：' + hits.length);
