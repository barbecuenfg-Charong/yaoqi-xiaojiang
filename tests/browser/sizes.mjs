/* 不同屏幕尺寸、不同打开方式下的黑盒检查（真实点击 / 触摸）：
 *   node tests/browser/sizes.mjs                          平板 1024×768
 *   node tests/browser/sizes.mjs --w=1280 --h=800 --scale=1.5   大平板，高清截图
 *   node tests/browser/sizes.mjs --w=844 --h=390 --touch        手机横屏（触摸）
 *   node tests/browser/sizes.mjs file:///D:/.../index.html     按“双击 index.html 打开”的方式
 * 每种都走一遍：首页 → 教学局 → 选战术 → 开球 → 传球 → 带球跑，截图存到 tests/browser/shots/<尺寸>_*.png
 */
import { launch, serve, sleep, SHOTS } from './cdp.mjs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const num = (k, d) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? +a.split('=')[1] : d; };
const W = num('w', 1024), H = num('h', 768), SC = num('scale', 1), touch = args.includes('--touch');
const url = args.find((a) => /^https?:|^file:/.test(a)) || null;
const tag = W + 'x' + H + (touch ? 'touch' : '') + (url && url.startsWith('file:') ? '_file' : '');
let server = null, BASE = url;
if (!BASE) { server = await serve(join(import.meta.dirname, '..', '..')); BASE = server.url; }

const b = await launch({ width: W, height: H, scale: SC, mobile: touch });
const p = b.page;
const notes = [], problems = [];
const note = (ok, text) => (ok ? notes : problems).push((ok ? '通过：' : '未通过：') + text);
const shot = async (name) => p.shot(tag + '_' + name);
const tap = async (c) => (touch ? p.tap(c.x, c.y) : p.click(c.x, c.y));
const drag = async (x1, y1, x2, y2, ms) => (touch ? p.touchDrag(x1, y1, x2, y2, ms) : p.drag(x1, y1, x2, y2, ms));
const find = (sel, text, i = 0) => p.eval((s, t, k) => {
  const tt = (e) => e.textContent.replace(/\s+/g, '');
  const l = Array.from(document.querySelectorAll(s)).filter((e) => !e.disabled && (!t || tt(e).includes(t.replace(/\s+/g, ''))));
  const e = l[k]; if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height), inView: r.top >= 0 && r.bottom <= innerHeight && r.width > 0 };
}, sel, text || '', i);
const wait = async (fn, ms, what) => { const ok = await p.until(fn, ms); if (!ok) throw new Error('等待超时：' + what); };

try {
  const t0 = Date.now();
  await p.goto(BASE);
  await sleep(700);
  note((await p.eval(() => YQ.App.current.name)) === 'home', '打开后进入首页（' + (Date.now() - t0) + ' 毫秒）');
  note(await p.eval(() => document.documentElement.scrollWidth <= innerWidth + 1), '首页没有横向溢出');
  await shot('1_home');
  for (let i = 0; i < 12; i++) { await p.wheel(W / 2, H / 2, 500); await sleep(90); }
  await sleep(250); await shot('2_home_bottom');
  note(await p.eval(() => Math.round(document.scrollingElement.scrollTop + innerHeight) >= document.documentElement.scrollHeight - 2), '首页能滚到底');
  for (let i = 0; i < 12; i++) { await p.wheel(W / 2, H / 2, -500); await sleep(60); }
  await sleep(250);

  const cta = await find('.cta');
  note(!!cta && cta.h >= 44, '主按钮够大好点（高 ' + (cta && cta.h) + ' 像素）');
  await tap(cta); await sleep(900);
  await wait(() => { const c = document.querySelector('.coachbar'); return !!c && /欢迎/.test(c.textContent); }, 6000, '教练欢迎条');
  await sleep(300); await shot('3_tutorial_welcome');
  const cb = await find('.coachbar .btn', '开始');
  note(!!cb && cb.inView, '教练条上的「开始」不用滚就能看到');
  await tap(cb); await sleep(400);
  const card = await find('.tray .playcard:not(.locked)');
  note(!!card && card.inView, '要选的战术卡露在外面');
  const snapBtn = await find('.tray .btn', '开球');
  note(!!snapBtn && snapBtn.inView && snapBtn.h >= 44, '「开球」按钮露在外面且够大（高 ' + (snapBtn && snapBtn.h) + '）');
  await shot('4_tutorial_pick');
  await tap(card); await sleep(400);
  await tap(snapBtn);
  await wait(() => { const m = YQ.App._match; return !!m && m.g.phase === 'live' && m.sim.t > 1.4; }, 7000, '开球');
  await shot('5_live');
  // 点最空的接球人
  const tgt = await p.eval(() => {
    const m = YQ.App._match, s = m.sim, R = YQ.App._renderer, cb = R.canvas.getBoundingClientRect();
    let best = null, bs = -1;
    for (const r of s.eligible) { if (r.out) continue; let d = 99; for (const q of s.defenders()) d = Math.min(d, Math.hypot(q.x - r.x, q.y - r.y)); const sc = d + r.x * 0.04; if (sc > bs) { bs = sc; best = r; } }
    if (!best) return null;
    const cv = document.querySelector('canvas.field').getBoundingClientRect();
    const pt = (() => { for (const [fx, fy] of [[0.5, 0.2], [0.3, 0.3], [0.7, 0.3], [0.5, 0.42], [0.2, 0.55], [0.8, 0.55]]) { const x = Math.round(cv.left + cv.width * fx), y = Math.round(cv.top + cv.height * fy); if (document.elementFromPoint(x, y) === R.canvas) return { x, y }; } return null; })();
    return { x: Math.round(cb.left + R.X(best.x)), y: Math.round(cb.top + R.Y(best.y)), pt };
  });
  if (tgt) await tap(tgt);
  await sleep(250);
  const afterTap = await p.eval(() => { const m = YQ.App._match; return { t: m.sim ? +m.sim.t.toFixed(2) : null, phase: m.g.phase, ev: m.sim ? m.sim.events.map((e) => e.type).join(',') : '', toast: Array.from(document.querySelectorAll('#toast-root .toast')).map((x) => x.textContent).join('|'), dpr: devicePixelRatio, cw: YQ.App._renderer ? YQ.App._renderer.canvas.width : null, cs: YQ.App._renderer ? YQ.App._renderer.cam.s : null }; });
  console.log('  （点接球人之后：' + JSON.stringify(tgt) + ' → ' + JSON.stringify(afterTap) + '）');
  await sleep(450); await shot('6_after_pass');
  if (tgt && tgt.pt) await drag(tgt.pt.x, tgt.pt.y, tgt.pt.x + 60, tgt.pt.y, 1500);
  await sleep(900); await shot('7_running');
  const st = await p.eval(() => { const m = YQ.App._match; return { plays: m.playNo, events: m.lastSim ? m.lastSim.events.map((e) => e.type).join(',') : (m.sim ? m.sim.events.map((e) => e.type).join(',') : '') }; });
  note(st.plays >= 1 && /throw/.test(st.events), '开球后能传球（这一档：' + st.events.slice(0, 60) + '）');
  note(await p.eval(() => document.documentElement.scrollWidth <= innerWidth + 1), '比赛页没有横向溢出');
  const save = await p.eval(() => { try { localStorage.setItem('__yq_probe', '1'); const v = localStorage.getItem('__yq_probe'); localStorage.removeItem('__yq_probe'); return v === '1'; } catch (e) { return false; } });
  note(save, '成绩能存在本机（localStorage 可用）');
} catch (e) {
  problems.push('异常：' + (e && e.message));
  try { await shot('fail'); } catch (err) { /* 截不了就算了 */ }
}
for (const e of p.errors.slice(0, 6)) problems.push('控制台 ' + e.kind + '：' + String(e.text).split('\n')[0]);
console.log('[' + tag + '] ' + (problems.length ? '有问题' : '全部通过'));
for (const n of notes) console.log('  ' + n);
for (const n of problems) console.log('  X ' + n);
console.log('  截图：' + join(SHOTS, tag + '_*.png'));
await b.close();
if (server) await server.close();
process.exit(problems.length ? 1 : 0);
