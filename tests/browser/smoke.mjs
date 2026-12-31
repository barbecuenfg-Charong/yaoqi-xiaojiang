/* 浏览器冒烟测试（黑盒）：真实点击 / 拖动 / 按键走完玩家会走的路，截图留证，收集控制台报错。
 * 用法：node tests/browser/smoke.mjs [页面地址] [测试编号 ...] [--skip-tut] [--w=1024 --h=768 --scale=1]
 *   例：node tests/browser/smoke.mjs                 全部（自带静态服务器）
 *       node tests/browser/smoke.mjs -- T4 T5        只跑这两项
 *       node tests/browser/smoke.mjs file:///D:/.../index.html   按“双击 index.html 打开”的方式测
 * 页面内只做只读读取（坐标、状态），不注入、不改状态；每次运行都是一个全新的浏览器档案（等于第一次打开游戏的孩子）。
 * 结果：tests/browser/last-run.md（逐项结论 + 截图路径）、tests/browser/shots/*.png
 */
import { launch, sleep, SHOTS, serve } from './cdp.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

let server = null;
// 不给地址就自己起一个静态服务器（只听本机）
let BASE = process.argv[2] && /^https?:|^file:/.test(process.argv[2]) ? process.argv[2] : null;
if (!BASE) { server = await serve(join(import.meta.dirname, '..', '..')); BASE = server.url; }
const args = process.argv.slice(/^https?:|^file:/.test(process.argv[2] || '') ? 3 : 2);
const only = new Set(args.filter((a) => /^T\d+$/.test(a)));
const PREP_SKIP_TUT = args.includes('--skip-tut'); // 环境准备：跳过教学局（只影响跑单项时的起点）
const VIEW_W = +(args.find((a) => a.startsWith('--w=')) || '--w=1024').slice(4);
const VIEW_H = +(args.find((a) => a.startsWith('--h=')) || '--h=768').slice(4);
const SCALE = +(args.find((a) => a.startsWith('--scale=')) || '--scale=1').slice(8);

const b = await launch({ width: VIEW_W, height: VIEW_H, scale: SCALE });
const p = b.page;
const results = [];
const rnd = (n) => Math.floor(Math.random() * n);

/* ---------- 只读视图：一次把页面上要用的信息读出来 ---------- */
const VIEW = () => {
  const App = YQ.App, m = App._match, g = m && m.g, s = m && m.sim, R = App._renderer, D = App._drill, B = App._board;
  const all = (sel) => Array.from(document.querySelectorAll(sel));
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const txt = (e) => e.textContent.replace(/\s+/g, ' ').trim();
  const ctr = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), t: txt(e).slice(0, 60) }; };
  // 一块画布上可以直接按住的地方（没被按钮、教练条挡住）
  const stickPoint = (cv) => {
    const cr = cv.getBoundingClientRect();
    for (const [fx, fy] of [[0.5, 0.2], [0.3, 0.3], [0.7, 0.3], [0.5, 0.42], [0.2, 0.55], [0.8, 0.55], [0.5, 0.62]]) {
      const x = Math.round(cr.left + cr.width * fx), y = Math.round(cr.top + cr.height * fy);
      if (document.elementFromPoint(x, y) === cv) return { x, y };
    }
    return null;
  };
  // 场上的实时信息（比赛和专项训练共用）
  const liveOf = (sim, ren) => {
    const c = sim.carrierRef, cb = ren.canvas.getBoundingClientRect(), P = (q) => ({ id: q.id, role: q.role, x: +q.x.toFixed(2), y: +q.y.toFixed(2), sx: Math.round(cb.left + ren.X(q.x)), sy: Math.round(cb.top + ren.Y(q.y)) });
    const at = (id) => sim.players.find((q) => q.id === id);
    return {
      t: +sim.t.toFixed(2), humanO: !!(sim.human && sim.human.O), humanD: !!(sim.human && sim.human.D), held: sim.ball.status === 'held', released: !!sim.released,
      carrier: c ? Object.assign(P(c), { isQB: c === sim.qb, out: !!c.out }) : null,
      elig: sim.eligible.filter((q) => !q.out).map(P), defs: sim.defenders().map(P),
      me: at(sim.ctrl.D) ? P(at(sim.ctrl.D)) : (sim.defenders()[0] ? P(sim.defenders()[0]) : null),
      meO: at(sim.ctrl.O) ? P(at(sim.ctrl.O)) : null,
      run: sim.card && sim.card.type === 'run', los: sim.los,
    };
  };
  const o = { screen: App.current ? App.current.name : null, errors: all('body > div').filter((d) => (d.textContent || '').startsWith('出错了')).map(txt) };
  const md = document.querySelector('.modal');
  if (md) o.modal = { text: txt(md).slice(0, 200), btns: all('.modal .btn').filter((x) => !x.disabled && seen(x)).map(ctr), opts: all('.modal .opt').filter((x) => !x.disabled && seen(x)).map(ctr), scrollable: md.scrollHeight > md.clientHeight + 4 };
  const toasts = all('#toast-root .toast').filter(seen).map(txt);
  if (toasts.length) o.toasts = toasts;
  if (D) o.drill = { id: D.cfgId, round: D.round };
  if (B && B.renderer) {
    const bb = B.renderer.canvas.getBoundingClientRect();
    o.board = { s: B.renderer.cam.s, mirror: !!B.edit.mirror, routes: JSON.stringify(B.edit.routes), slots: JSON.stringify(B.edit.slots),
      players: B.view().players.filter((q) => q.side === 'O').map((q) => ({ role: q.role, x: Math.round(bb.left + B.renderer.X(q.x)), y: Math.round(bb.top + B.renderer.Y(q.y)) })) };
  }
  if (!g) {
    if (D && D.sim && D.sim.phase === 'live') { o.live = liveOf(D.sim, D.renderer); o.stickPt = stickPoint(D.renderer.canvas); }
    return o;
  }
  Object.assign(o, { phase: g.phase, down: g.down, toGo: Math.round(g.toGo), yard: Math.round(g.yardline), score: [g.scores.A, g.scores.B], half: g.half, clock: Math.round(g.clock), off: g.off, isTry: g.isTry, ot: !!g.ot, playNo: m.playNo, ctl: [m.ctl.A, m.ctl.B] });
  const ban = document.querySelector('.banner'); if (ban && seen(ban)) { o.banner = { text: txt(ban).slice(0, 140) }; const go = ban.querySelector('.btn'); if (go) o.banner.go = ctr(go); }
  const bar = document.querySelector('.coachbar'); if (bar && seen(bar)) o.coach = { text: txt(bar).slice(0, 200), btns: all('.coachbar .btn').filter(seen).map(ctr) };
  o.cards = all('.tray .playcard').filter(seen).map((c) => Object.assign(ctr(c), { id: c.dataset.id, locked: c.classList.contains('locked'), sel: c.classList.contains('sel'), def: c.classList.contains('def') }));
  o.trayBtns = all('.tray .btn').filter((x) => seen(x) && !x.disabled && !x.classList.contains('playcard')).map(ctr);
  o.status = txt(document.querySelector('.statusbar') || document.body).slice(0, 120);
  o.stickPt = R ? stickPoint(R.canvas) : null;
  if (g.phase === 'live' && s && R) o.live = liveOf(s, R);
  return o;
};
const view = () => p.eval(VIEW);
const curScreen = async () => { try { return await p.eval(() => (window.YQ && YQ.App && YQ.App.current ? YQ.App.current.name : null)); } catch (e) { return null; } };
const has = (v, re) => !!v.modal && re.test(v.modal.text);

/* ---------- 小工具 ---------- */
async function clickText(sel, text, waitMs = 6000) {
  const c = await p.clickEl(sel, text, waitMs);
  if (!c) throw new Error('没找到可点的「' + text + '」(' + sel + ')');
  return c;
}
// 元素不在视口里就用滚轮滚一下再点（真实滚动，不注入）
async function clickVisible(sel, text, waitMs = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < waitMs) {
    const c = await p.center(sel, text);
    if (!c) { await sleep(100); continue; }
    const W = p.vp.width, H = p.vp.height;
    if (c.w > 0 && c.h > 0 && c.x > 2 && c.x < W - 2 && c.y > 62 && c.y < H - 4) { await p.click(c.x, c.y); return c; }
    await p.wheel(W / 2, H / 2, c.y >= H - 4 ? 300 : -300);
    await sleep(160);
  }
  return false;
}
async function waitView(fn, timeout, what) {
  const ok = await p.until(fn, timeout);
  if (!ok) { const v = await view().catch(() => ({})); throw new Error('等待超时：' + what + '；当前 ' + JSON.stringify(v).slice(0, 400)); }
  return view();
}
const onMatch = () => { const m = YQ.App._match; return !!(m && m.g); };
// 用鼠标滚轮滚到底，返回是否到底
async function scrollBottom() {
  let last = -1;
  for (let i = 0; i < 14; i++) {
    await p.wheel(500, 500, 640);
    const st = await p.eval(() => ({ top: Math.round(document.scrollingElement.scrollTop), h: document.documentElement.scrollHeight, vh: innerHeight, host: (() => { const el = document.querySelector('.home'); return el ? el.scrollHeight - el.clientHeight : -1; })() }));
    const y = st.top + (st.host >= 0 ? 0 : 0);
    if (y === last) return st.top + st.vh >= st.h - 2;
    last = y;
  }
  return false;
}
// 生成一个“在页面里跑”的判断函数（教练条上写着 …）
const coachHas = (re) => new Function('const b = document.querySelector(".coachbar"); return !!b && new RegExp(' + JSON.stringify(re.source) + ').test(b.textContent);');
const coachIs = (v, re) => !!v.coach && re.test(v.coach.text);

// 点最空的接球人（真实点击）
async function throwToOpen(v) {
  const L = v.live; if (!L || !L.elig.length) return false;
  let best = null, bs = -1;
  for (const r of L.elig) { let dmin = 99; for (const d of L.defs) dmin = Math.min(dmin, Math.hypot(d.x - r.x, d.y - r.y)); const sc = dmin + r.x * 0.04; if (sc > bs) { bs = sc; best = r; } }
  if (!best) return false;
  await p.click(best.sx, best.sy);
  return true;
}
const norm = (x, y) => { const n = Math.hypot(x, y) || 1; return { x: x / n, y: y / n }; };
const runDir = (c, defs) => { let vy = (12.5 - c.y) * 0.5; for (const d of defs) { const dx = d.x - c.x, dy = d.y - c.y; if (dx > -0.5 && dx < 4.5 && Math.abs(dy) < 2.4) vy += dy > 0 ? -4 : 4; } return norm(50 - c.x, vy); };
const chaseDir = (me, c) => norm(c.x - me.x, c.y - me.y);

/* ---------- 通用自动驾驶：处理弹层、结果卡、选战术、开球、场上的拖动和传球 ---------- */
// opts: { maxMs, until(v, log), on(v, log), shots: {半场:'名', 裁判:'名', 报告:'名', 首次进攻:'名', ...}, ref: 'right'|'wrong', tryPts, forceCard, banner: 'wait' }
async function drive(r, opts = {}) {
  const maxMs = opts.maxMs || 300000, t0 = Date.now(), log = [];
  let stick = null, thrown = new Set(), delay = 1, lastPhase = '', lastPlay = -1, pickN = 0, snapAt = 0, liveShot = false, defShot = false;
  const take = async (key) => { if (opts.shots && opts.shots[key] && !opts.shots['_' + key]) { opts.shots['_' + key] = true; r.shots.push(await p.shot(opts.shots[key])); } };
  const endStick = async () => { if (stick) { await p.mouseUp(stick.x, stick.y); stick = null; } };
  while (Date.now() - t0 < maxMs) {
    const v = await view();
    if (v.errors && v.errors.length) throw new Error('页面报错：' + v.errors.join(' | '));
    const inMatch = !!v.phase;
    if (inMatch && (v.phase !== lastPhase || v.playNo !== lastPlay)) { log.push(((Date.now() - t0) / 1000).toFixed(1) + 's ' + v.phase + ' #' + v.playNo + ' D' + v.down + ' ' + v.toGo + '@' + v.yard + ' ' + v.score.join(':') + ' H' + v.half + ' ' + v.clock + 's'); lastPhase = v.phase; lastPlay = v.playNo; }
    if (opts.on) { let go; try { go = opts.on(v, log, r); } catch (e) { await endStick(); throw e; } if (go === 'stop') { await endStick(); return log; } }
    if (opts.until && opts.until(v, log)) { await endStick(); return log; }
    if (!inMatch) { await endStick(); await sleep(150); continue; }
    if (v.modal) {
      await endStick();
      const M = v.modal, btn = (re) => M.btns.find((x) => re.test(x.t)), opt = (re) => M.opts.find((x) => re.test(x.t));
      let c = null, kind = null;
      if (/裁判时刻/.test(M.text)) {
        if (/继续比赛/.test(M.text) && btn(/继续比赛/)) { await take('裁判答完'); c = btn(/继续比赛/); kind = 'refgo'; }
        else if (M.opts.length) {
          await take('裁判');
          const ids = await p.eval(() => Array.from(document.querySelectorAll('.modal .opt')).map((x) => x._id));
          const right = await p.eval(() => { const m = YQ.App._match; return m && m.lastSim && m.lastSim.fouls && m.lastSim.fouls[0] ? m.lastSim.fouls[0].id : null; });
          let i = M.opts.findIndex((x, k) => ids[k] === right);
          if (opts.ref !== 'right' && i >= 0) i = (i + 1) % M.opts.length; else if (i < 0) i = 0;
          c = M.opts[i]; kind = 'ref';
        }
      } else if (/附加分/.test(M.text) && M.opts.length) { await take('附加分'); c = opt(new RegExp('^' + (opts.tryPts || 1) + ' 分')) || M.opts[0]; kind = 'try'; }
      else if (btn(/下半场/)) { await take('半场'); c = btn(/下半场/); kind = 'half'; }
      else if (/加时/.test(M.text) && M.opts.length) { await take('加时'); c = M.opts[0]; kind = 'ot'; }
      else if (btn(/握手/)) { await take('握手'); c = btn(/握手/); kind = 'shake'; }
      else if (btn(/好了，开始选|轮到我进攻了/)) { await take('交接'); c = btn(/好了，开始选|轮到我进攻了/); kind = 'pass'; } // 同屏双人：交换设备
      else if (btn(/^开始$/) && /情景/.test(M.text)) { await take('情景说明'); c = btn(/^开始$/); kind = 'start'; }
      else if (opts.modal) { c = opts.modal(M, r); kind = c ? 'custom' : null; }
      if (c) { log.push('modal→' + kind + '「' + c.t + '」'); await p.click(c.x, c.y); await sleep(250); continue; }
      if (/胜利|平局|惜败|战胜|输了|打平/.test(M.text)) { await endStick(); return log; } // 战报：交给调用方处理
      log.push('未处理的弹层：' + M.text.slice(0, 100) + ' 按钮=' + M.btns.map((x) => x.t).join('/'));
      if (!opts.allowUnknownModal) throw new Error('未处理的弹层：' + M.text.slice(0, 160) + ' 按钮=' + M.btns.map((x) => x.t).join('/'));
      await sleep(300); continue;
    }
    if (v.banner) {
      await endStick();
      if (opts.banner === 'wait') { await sleep(250); if (!v.banner.go) { await sleep(600); } else if (v.banner.go) { /* 结果卡会自己走 */ await sleep(500); } if (v.banner.go && opts.tapBanner) await p.click(v.banner.go.x, v.banner.go.y); continue; }
      if (v.banner.go) { await p.click(v.banner.go.x, v.banner.go.y); await sleep(200); } else await sleep(200);
      continue;
    }
    if (v.phase === 'preSnap') {
      await endStick();
      let c;
      // 同屏双人：进攻方选好 → 交给防守方；防守方选好 → 交回进攻方
      const toDef = v.trayBtns.find((x) => /交给防守方/.test(x.t)), toOff = v.trayBtns.find((x) => /交回进攻方/.test(x.t));
      if (toDef) { await take('交给防守方'); await p.click(toDef.x, toDef.y); await sleep(250); continue; }
      if (toOff && v.cards.some((x) => x.def && x.sel)) { await take('交回进攻方'); await p.click(toOff.x, toOff.y); await sleep(250); continue; }
      const off = v.cards.filter((c) => !c.def), def = v.cards.filter((c) => c.def);
      const snap = v.trayBtns.find((x) => /开球/.test(x.t));
      if (def.length && !off.length) { await take('防守选卡'); c = def.filter((x) => !x.locked)[opts.forceDef ? def.findIndex((x) => x.id === opts.forceDef) : pickN++ % def.filter((x) => !x.locked).length]; if (c) { await p.click(c.x, c.y); } await sleep(250); continue; }
      if (off.length) {
        let free = off.filter((x) => !x.locked);
        if (!off.some((x) => x.sel)) { await take('进攻选卡'); const want = opts.forceCard && free.some((x) => x.id === opts.forceCard) ? opts.forceCard : free[rnd(free.length)].id; c = free.find((x) => x.id === want); await p.click(c.x, c.y); snapAt = Date.now(); await sleep(200); continue; }
        if (snap && Date.now() - snapAt > 500) { await p.click(snap.x, snap.y); await sleep(150); }
      }
      await sleep(150); continue;
    }
    if (v.phase === 'live' && v.live) {
      const L = v.live;
      if (opts.onLive) { const go = await opts.onLive(v, log, r, { endStick }); if (go === 'stop') { await endStick(); return log; } if (go === 'handled') continue; }
      if (L.humanO && L.carrier && !L.carrier.out) {
        if (L.carrier.isQB && L.held) {
          if (!thrown.has(v.playNo) && L.t > delay) {
            thrown.add(v.playNo);
            const roll = Math.random();
            if (L.run && roll < 0.25) await p.key(' '); // 递球给跑锋
            else if (roll < 0.33 && !opts.alwaysThrow) { /* 这一档故意不出手：看 7 秒违例 */ }
            else if (!(await throwToOpen(v))) await p.key(String(1 + rnd(4)));
            await sleep(120);
          }
        } else if (v.stickPt) {
          const d = runDir(L.carrier, L.defs), to = { x: v.stickPt.x + d.x * 54, y: v.stickPt.y + d.y * 54 };
          if (!stick) { await p.mouseDown(v.stickPt.x, v.stickPt.y); stick = to; } else if (Math.abs(to.x - stick.x) + Math.abs(to.y - stick.y) > 6) { await p.mouseMove(to.x, to.y); stick = to; }
          await sleep(90); continue;
        }
      } else if (L.humanD && L.carrier && !L.carrier.out && v.stickPt) {
        const me = L.me || L.defs[0]; if (me) {
          const d = chaseDir(me, L.carrier), to = { x: v.stickPt.x + d.x * 54, y: v.stickPt.y + d.y * 54 };
          if (!stick) { await p.mouseDown(v.stickPt.x, v.stickPt.y); stick = to; } else if (Math.abs(to.x - stick.x) + Math.abs(to.y - stick.y) > 6) { await p.mouseMove(to.x, to.y); stick = to; }
          await sleep(90); continue;
        }
      }
      if (!liveShot && opts.shots && opts.shots.场上 && L.t > 1.1) { liveShot = true; r.shots.push(await p.shot(opts.shots.场上)); }
      await sleep(120); continue;
    }
    await endStick();
    if (v.phase === 'set' || v.phase === 'dead' || v.phase === 'refMoment') { await sleep(150); continue; }
    await sleep(150);
  }
  await endStick();
  throw new Error('drive 超时(' + Math.round(maxMs / 1000) + 's)。过程：' + log.slice(-12).join(' | '));
}

/* ---------- 测试框架 ---------- */
async function test(id, name, fn) {
  if (only.size && !only.has(id)) return;
  p.label = id; p.clearErrors();
  const r = { id, name, status: 'PASS', notes: [], shots: [], log: [] };
  results.push(r);
  const t0 = Date.now();
  try { await fn(r); } catch (e) {
    r.status = 'FAIL'; r.notes.push('异常：' + (e && e.message));
    try { r.shots.push(await p.shot(id + '_fail')); } catch (err) { /* 截不了就算了 */ }
    try { r.notes.push('上一档：' + JSON.stringify(await p.eval(() => { const m = YQ.App._match; if (!m || !m.lastSim) return null; const s = m.lastSim; return { result: s.result, fouls: s.fouls.map((f) => f.id), events: s.events.map((x) => x.type + '@' + (x.t || 0).toFixed(1)) }; }))); } catch (err) { /* 不在比赛里 */ }
  }
  r.errors = p.newErrors();
  if (r.errors.length && r.status === 'PASS') r.status = 'ERRORS';
  // 页面上出现 undefined / NaN 一定是有地方坏了
  try {
    const bad = await p.eval(() => { const m = (document.body.innerText || '').match(/\bundefined\b|\bNaN\b/g); return m ? Array.from(new Set(m)) : []; });
    if (bad.length) { r.status = 'FAIL'; r.notes.push('页面上出现了不该出现的字样：' + bad.join('、')); }
  } catch (err) { /* 页面正在切换 */ }
  r.ms = Date.now() - t0;
  console.log('[' + r.status + '] ' + id + ' ' + name + ' (' + (r.ms / 1000).toFixed(1) + 's)');
  for (const n of r.notes) console.log('    - ' + n);
  const uniq = Array.from(new Set(r.errors.map((e) => e.kind + ': ' + e.text)));
  console.log('    ! 控制台报错 ' + r.errors.length + ' 条（去重后 ' + uniq.length + ' 条），最多列 4 条：');
  for (const u of uniq.slice(0, 4)) console.log('    ! ' + u.split('\n')[0].slice(0, 300));
}
const shot = async (r, name) => { const f = await p.shot(name); r.shots.push(f); return f; };
const check = (r, cond, msg) => { if (!cond) { if (r.status === 'PASS') r.status = 'FAIL'; r.notes.push('未通过：' + msg); } else r.notes.push('通过：' + msg); };

/* ================= T1 首页 ================= */
async function T1(r) {
  await p.goto(BASE);
  await sleep(700);
  await shot(r, 't1_home_top');
  const v = await view();
  check(r, v.screen === 'home', '进入首页（当前 ' + v.screen + '）');
  const cta = await p.center('.cta');
  check(r, cta && cta.text.indexOf('教学局') >= 0, '第一次打开的主按钮是「教学局」（实际「' + (cta && cta.text) + '」）');
  check(r, (await p.center('.home .tile')) !== null, '功能磁贴已渲染');
  // 往下滚，看每一屏
  await p.wheel(500, 500, 600); await sleep(300); await shot(r, 't1_home_mid');
  const bottom = await scrollBottom(); await sleep(300); await shot(r, 't1_home_bottom');
  const foot = await p.eval(() => { const f = document.querySelector('.home .foot'); const r = f.getBoundingClientRect(); return { y: Math.round(r.top), h: Math.round(r.height), vh: innerHeight }; });
  check(r, bottom && foot.y >= 0 && foot.y + foot.h <= foot.vh + 2, '滚到底后页脚完整可见（到底=' + bottom + '）');
  // 点「规则课」磁贴 → 进入学习页 → 返回
  await p.wheel(500, 300, -4000); await sleep(300);
  await clickText('.tile', '规则课'); await sleep(600);
  check(r, (await view()).screen === 'learn', '点磁贴能进入「学规则」页');
  await shot(r, 't1_learn_entry');
  await clickText('.page-top .btn', '', 3000); await sleep(400);
  check(r, (await view()).screen === 'home', '返回首页');
}

/* ================= T2 教学局全程 ================= */
async function T2(r) {
  if (await curScreen() !== 'home') { await p.goto(BASE); await sleep(600); }
  await clickText('.cta');
  await waitView(() => { const b = document.querySelector('.coachbar'); return !!b && /欢迎/.test(b.textContent); }, 6000, '教练欢迎条');
  await sleep(500); await shot(r, 't2_01_welcome');
  let v = await view();
  check(r, v.phase === 'preSnap' && v.cards.filter((c) => c.locked).length === v.cards.length - 1, '还没点开始时只解锁一张战术卡');
  await clickText('.coachbar .btn', '开始');
  v = await waitView(coachHas(/双外切/), 4000, '提示选「双外切」');
  await sleep(400); await shot(r, 't2_02_pick');
  const free = v.cards.filter((c) => !c.locked);
  check(r, free.length === 1 && free[0].id === 'quick_out', '只有「双外切」可选');
  // 故意点锁着的卡：应当被拦下并说明原因
  const locked = v.cards.find((c) => c.locked);
  await p.click(locked.x, locked.y); await sleep(180);
  await shot(r, 't2_03_locked_toast');
  v = await view();
  check(r, v.toasts && v.toasts.some((t) => /教学局/.test(t)), '点锁着的卡会提示「先按教练说的选」');
  check(r, (await view()).phase === 'preSnap', '没有开球');
  await clickText('.playcard', '双外切');
  v = await waitView(coachHas(/开球/), 4000, '提示开球');
  await sleep(300); await shot(r, 't2_04_snap');
  await clickText('.tray .btn', '开球');
  v = await waitView(() => { const m = YQ.App._match; return m && m.g.phase === 'live' && m.sim.t > 1.3 && /点一下接球人/.test(document.querySelector('.coachbar') && document.querySelector('.coachbar').textContent); }, 6000, '开球后提示传球');
  await shot(r, 't2_05_throw');
  check(r, v.live && v.live.humanO && v.live.carrier && v.live.carrier.isQB, '开球后我控制四分卫');
  await throwToOpen(v);
  try {
    v = await waitView(coachHas(/接住了/), 6000, '接到球后的提示');
  } catch (e) {
    // 第一传没接住（被脱手）不算失败：教练会在下一档重新教传球。用 drive 打到接住为止（真实点击/拖动）
    check(r, true, '第一传未接住，教程转入下一档重教（不直接判失败）');
    await drive(r, { maxMs: 150000, alwaysThrow: true, until: (x) => coachIs(x, /接住了/) });
    v = await view();
  }
  await sleep(250); await shot(r, 't2_06_run');
  // 拖着球往右跑
  const L = v.live, pt = v.stickPt;
  check(r, !!pt, '球场上有一块可以直接按住的地方');
  if (pt && L && L.carrier && !L.carrier.isQB) {
    await p.mouseDown(pt.x, pt.y);
    for (let i = 0; i < 40; i++) { const d = runDir(L.carrier, L.defs); await p.mouseMove(pt.x + d.x * 54, pt.y + d.y * 54); await sleep(70); const now = await view(); if (now.phase !== 'live') break; if (now.live && now.live.carrier) L.carrier = now.live.carrier; }
    await p.mouseUp(pt.x + 54, pt.y);
  }
  v = await waitView(() => { const m = YQ.App._match; return m && (m.g.phase === 'dead' || m.g.phase === 'preSnap' || !!document.querySelector('.modal')); }, 12000, '这一档结束');
  await sleep(300); v = await view(); await shot(r, 't2_07_after_play');
  check(r, !!v.coach && /这一档打完了|小提示|换你防守/.test(v.coach.text), '教练接着讲「这一档打完了 / 小提示 / 换你防守」（实际：' + (v.coach && v.coach.text) + '）');
  // 一直打到换我防守
  await drive(r, { maxMs: 200000, alwaysThrow: true, until: (x) => coachIs(x, /换你防守了/) });
  await sleep(400); v = await view(); await shot(r, 't2_08_defpick');
  check(r, v.cards.length && v.cards.every((c) => c.def) && v.cards.filter((c) => !c.locked).length === 1 && v.cards.find((c) => !c.locked).id === 'man', '防守步只解锁「盯人·不冲」');
  await clickText('.playcard.def', '盯人');
  v = await waitView(coachHas(/控制防守队员/), 4000, '提示拖动防守');
  await sleep(200);
  await drive(r, { maxMs: 60000, alwaysThrow: true, onLive: async (x, log, rr) => { if (x.live && x.live.t > 1.2 && x.live.humanD) { await rr.shots.push(await p.shot('t2_09_deflive')); return 'stop'; } } });
  await drive(r, { maxMs: 90000, alwaysThrow: true, until: (x) => coachIs(x, /干得好|教学局完成/) });
  v = await view(); await shot(r, 't2_10_defdone');
  check(r, !!v.coach && /干得好|教学局完成/.test(v.coach.text), '防守一档打完，教练收尾');
  await waitView(() => !document.querySelector('.coachbar'), 15000, '教练条收起');
  const done = await p.eval(() => ({ tut: !!YQ.App.store.get().tutorialDone, badge: !!YQ.App.store.get().badges.b_tutor }));
  await shot(r, 't2_11_done');
  check(r, done.tut && done.badge, '教学局记为完成并拿到「初上场」徽章');
  // 退出这一场
  await clickText('.topbar .btn-icon', '', 3000); await sleep(300);
  await shot(r, 't2_12_exit_confirm');
  await clickText('.modal .btn', '确定'); await sleep(500);
  v = await view();
  check(r, v.screen === 'home', '确认后回到首页');
  const cta = await p.center('.cta');
  check(r, cta && cta.text.indexOf('快速比赛') >= 0, '首页主按钮变成「快速比赛」');
  await shot(r, 't2_13_home_after');
}

/* ================= T3 快速比赛整场 ================= */
async function T3(r) {
  await p.goto(BASE); await sleep(600); // 一律从新页面开始：上一个测试可能留着弹层
  if (!(await p.eval(() => !!YQ.App.store.get().tutorialDone))) throw new Error('教学局没完成，主按钮还不是快速比赛');
  await clickText('.cta'); await sleep(400);
  await shot(r, 't3_01_setup');
  const games0 = await p.eval(() => YQ.App.store.get().stats.games); // 同一个浏览器里前面可能已经打过
  await clickText('.modal .btn', '开始');
  await sleep(500); // 入场动画
  await waitView(() => { const m = YQ.App._match; return !!m && m.g.phase === 'preSnap'; }, 6000, '进入比赛');
  const log = await drive(r, {
    maxMs: 540000, ref: 'wrong', tryPts: 2,
    shots: { 进攻选卡: 't3_02_offense_pick', 场上: 't3_03_live', 防守选卡: 't3_04_defense_pick', 半场: 't3_05_halftime', 裁判: 't3_06_referee', 裁判答完: 't3_07_referee_answered', 握手: 't3_08_handshake', 附加分: 't3_09_try' },
    on: async (v, lg, rr) => {
      if (v.phase === 'live' && v.live && v.live.humanD && v.live.t > 1.0 && !rr._defShot) { rr._defShot = true; await sleep(500); rr.shots.push(await p.shot('t3_03b_live_defense')); }
      if (v.banner && v.banner.go && !rr._banShot) { rr._banShot = true; rr.shots.push(await p.shot('t3_03c_result_banner')); rr.notes.push('结果卡文案：' + v.banner.text); }
    },
  });
  r.log.push(...log.slice(0, 400));
  const v = await view();
  check(r, has(v, /胜利|平局|惜败|战胜|输了|打平/), '打完整场并弹出战报');
  await sleep(400); await shot(r, 't3_10_report');
  const stats = await p.eval(() => YQ.App.store.get().stats);
  check(r, stats.games === games0 + 1, '战绩记了一场（' + games0 + ' → ' + stats.games + '）');
  const home1 = await p.center('.modal .btn', '返回首页');
  check(r, !!home1 && home1.y > 0 && home1.y < p.vp.height, '战报的按钮不用滚动就能看到');
  // 复盘：重播、换个战术
  if (await clickVisible('.modal .btn', '复盘关键档')) {
    await sleep(700); await shot(r, 't3_11_review');
    if (await clickVisible('.modal .btn', '重播')) {
      await sleep(1800); await shot(r, 't3_12_replay');
      await clickVisible('.modal-bg:last-of-type .btn', '关闭');
      await sleep(300);
    }
    if (await clickVisible('.modal .btn', '换个战术')) {
      await sleep(400);
      await shot(r, 't3_13a_whatif_pick');
      if (await clickVisible('.modal .grid .btn', '')) {
        await sleep(500); await shot(r, 't3_13_whatif');
        if (await clickVisible('.modal .btn', '看重播')) { await sleep(1600); await shot(r, 't3_13b_whatif_replay'); await clickVisible('.modal-bg:last-of-type .btn', '关闭'); await sleep(300); }
      }
      check(r, await p.eval(() => document.querySelectorAll('.modal-bg').length === 2), '重播关掉后回到“换个战术”（复盘 + 换个战术两层）');
      await clickVisible('.modal .btn', '关闭'); await sleep(300);
      check(r, await p.eval(() => document.querySelectorAll('.modal-bg').length === 1), '“换个战术”关掉后回到复盘');
    }
    await clickVisible('.modal .btn', '返回战报'); await sleep(300); // 复盘是在战报上面打开的，先回战报
  }
  await clickVisible('.modal .btn', '返回首页');
  await sleep(400);
  check(r, (await view()).screen === 'home', '回到首页');
  await shot(r, 't3_14_home_after');
}

/* ================= 环境准备（跳过教学局） ================= */
if (PREP_SKIP_TUT && !only.has('T2')) {
  await p.goto(BASE);
  await p.eval(() => { YQ.App.store.update((x) => { x.tutorialDone = true; }); YQ.App.go('home'); });
  await sleep(300);
}

// 第二批测试（学习页、训练、情景、教练工具、赛季、同屏双人、各模式、每日挑战、档案、图鉴）在 more.mjs，共用上面的工具
await (await import('./more.mjs')).register({ p, b, view, drive, test, shot, check, clickText, clickVisible, waitView, throwToOpen, runDir, chaseDir, norm, rnd, sleep, BASE, curScreen });

await test('T1', '首页加载与入口', T1);
await test('T2', '教学局全程', T2);
await test('T3', '快速比赛整场 + 战报复盘', T3);

/* ---------- 汇总 ---------- */
{
  mkdirSync(SHOTS, { recursive: true });
  const ok = results.filter((x) => x.status === 'PASS').length;
  const md = ['# 浏览器冒烟测试记录', '', '- 页面：' + BASE, '- 视口：' + VIEW_W + '×' + VIEW_H + (SCALE !== 1 ? ' @' + SCALE + 'x' : ''), '- 时间：' + new Date().toLocaleString('zh-CN', { hour12: false }),
    '- 结果：通过 ' + ok + ' / ' + results.length + (ok === results.length ? '' : '，未通过 ' + results.filter((x) => x.status !== 'PASS').map((x) => x.id + '(' + x.status + ')').join('、')),
    '- 环境准备：全新浏览器档案（等同于第一次打开）' + (PREP_SKIP_TUT ? '；预置“教学局已完成”' : ''), ''];
  for (const r of results) {
    md.push('## ' + r.id + ' ' + r.name + ' — ' + (r.status === 'PASS' ? '✅ 通过' : r.status === 'FAIL' ? '❌ 未通过' : '⚠ 有报错') + '（' + (r.ms / 1000).toFixed(1) + 's）', '');
    for (const n of r.notes) md.push('- ' + n);
    for (const e of r.errors) md.push('- 控制台 ' + e.kind + '：' + e.text);
    for (const s of r.shots) md.push('- 截图：' + s);
    md.push('');
  }
  writeFileSync(join(SHOTS, '..', 'last-run.md'), md.join('\n'));
  writeFileSync(join(SHOTS, '..', 'last-run.json'), JSON.stringify(results, null, 1));
}
await b.close();
if (server) await server.close();
process.exit(results.some((x) => x.status !== 'PASS') ? 1 : 0);
