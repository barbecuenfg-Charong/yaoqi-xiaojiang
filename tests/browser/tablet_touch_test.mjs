/* 移动平板 / 手机触屏黑盒测试：只用真实 CDP 触摸事件（pointerType === 'touch'），页面脚本只读。
 * 覆盖：触屏自适应文案、0.5x 慢练传球不丢指令、瞄传拖拽一致与空地取消、触屏直塞模式、双手协同、
 *       触屏防守换人、专项训练触屏传球、竖屏横屏引导策略、手机横屏紧凑布局、多尺寸触控目标尺寸。
 * 运行：node tests/browser/tablet_touch_test.mjs
 */
import { launch, serve, sleep } from './cdp.mjs';
import { createTouch, tapText, findTappable } from './touch.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const notes = [], fails = [];
const check = (ok, msg) => { (ok ? notes : fails).push((ok ? '通过：' : '未通过：') + msg); console.log((ok ? '[PASS] ' : '[FAIL] ') + msg); };

async function tapEl(p, T, sel, text) {
  const c = await findTappable(p, sel, text || '');
  if (!c) return null;
  await T.tap(c.x, c.y);
  return c;
}

async function tapModalChoice(p, T) {
  const c = (await findTappable(p, '.modal .btn-primary'))
    || (await findTappable(p, '.modal .btn', '继续'))
    || (await findTappable(p, '.modal .btn', '确定'))
    || (await findTappable(p, '.modal .btn', '好了'))
    || (await findTappable(p, '.modal .btn', '知道了'))
    || (await findTappable(p, '.modal .opt', '2 分'))
    || (await findTappable(p, '.modal .opt'))
    || (await findTappable(p, '.modal .btn'));
  if (c) { await T.tap(c.x, c.y); await sleep(180); return true; }
  return false;
}

// 推进到「我方进攻、四分卫持球、未出手、t>=minT」；只点真实按钮，同一状态不重复点
async function toOffQB(p, T, opts = {}) {
  const minT = opts.minT == null ? 0.7 : opts.minT;
  const timeoutMs = opts.timeoutMs || 40000;
  const t0 = Date.now();
  const actedCard = new Set(), actedSnap = new Set(), actedDef = new Set();
  while (Date.now() - t0 < timeoutMs) {
    const st = await p.eval(() => {
      const m = YQ.App._match;
      if (!m || !m.g) return { screen: YQ.App.current.name };
      return { screen: 'match', phase: m.g.phase, off: m.g.off, playNo: m.playNo, t: m.sim ? m.sim.t : -1, ball: m.sim && m.sim.ball.status, carrier: m.sim && m.sim.carrierRef && m.sim.carrierRef.id, qb: m.sim && m.sim.qb && m.sim.qb.id, ctrlO: m.sim && m.sim.ctrl.O };
    });
    if (st.screen !== 'match') return null;
    if (await tapModalChoice(p, T)) continue;
    const b = (await tapEl(p, T, '.banner .btn')) || (await tapEl(p, T, '.coachbar .btn', '下一档'))
      || (await tapEl(p, T, '.coachbar .btn', '下一步')) || (await tapEl(p, T, '.coachbar .btn', '立即开球'));
    if (b) { await sleep(150); continue; }
    if (st.phase === 'preSnap') {
      if (st.off === 'A') {
        const ck = st.playNo + ':' + (opts.cardText || '');
        if (!actedCard.has(ck)) { actedCard.add(ck); await tapText(p, T, '.tray .playcard:not(.locked)', opts.cardText || '双外切'); await sleep(120); }
        const sk = st.playNo + ':' + st.off;
        if (!actedSnap.has(sk)) {
          const sb = await tapEl(p, T, '.tray .btn', '开球');
          if (sb) { actedSnap.add(sk); await sleep(200); continue; }
          const cb = await tapEl(p, T, '.coachbar .btn', '立即开球');
          if (cb) { actedSnap.add(sk); await sleep(200); continue; }
        }
      } else if (!actedDef.has(st.playNo)) {
        actedDef.add(st.playNo);
        await tapText(p, T, '.tray .playcard.def:not(.locked)', '盯人');
        await sleep(250); continue;
      }
    }
    if (st.phase === 'live' && st.off === 'A' && st.ball === 'held' && st.carrier === st.qb && st.ctrlO === st.qb && st.t >= minT) return st;
    await sleep(50);
  }
  return null;
}

async function setSpeedUI(p, T, label) {
  const sb = await tapEl(p, T, '.spd-btn');
  if (!sb) return false;
  await sleep(250);
  const ok = await tapText(p, T, '.spd-opt', label, { scroll: false });
  await sleep(200);
  return !!ok;
}

async function getPlayThrows(p, playNo) {
  return p.eval((pn) => {
    const m = YQ.App._match, s = m && m.sim;
    if (!m || m.playNo !== pn || !s) return null;
    return s.events.filter((e) => e.type === 'throw').map((e) => ({ target: e.target, lead: !!e.lead }));
  }, playNo);
}

async function findTwoReceivers(p, minSepPx) {
  return p.eval((sep) => {
    const m = YQ.App._match, s = m && m.sim, r = YQ.App._renderer, rect = r.canvas.getBoundingClientRect();
    const list = s.eligible.filter((q) => !q.out && document.elementFromPoint(Math.round(rect.left + r.X(q.x)), Math.round(rect.top + r.Y(q.y))) === r.canvas)
      .map((q) => ({ id: q.id, num: q.num, x: Math.round(rect.left + r.X(q.x)), y: Math.round(rect.top + r.Y(q.y)) }));
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) >= sep) return { a, b };
    }
    return null;
  }, minSepPx);
}

// 找一块远离所有接球人（传球目标）的草地：用于滑到空地取消传球、或左手摇杆起点
async function findEmptyGrass(p, minSepPx = 80) {
  return p.eval((minSep) => {
    const m = YQ.App._match, s = m && m.sim, r = YQ.App._renderer, rect = r.canvas.getBoundingClientRect();
    const others = s ? s.eligible.map((q) => ({ x: rect.left + r.X(q.x), y: rect.top + r.Y(q.y) })) : [];
    let best = null, bestD = -1;
    for (let gx = 0.08; gx <= 0.92; gx += 0.06) {
      for (let gy = 0.1; gy <= 0.9; gy += 0.1) {
        const x = Math.round(rect.left + rect.width * gx), y = Math.round(rect.top + rect.height * gy);
        if (x < rect.left + 16 || x > rect.right - 16 || y < rect.top + 16 || y > rect.bottom - 16) continue;
        if (document.elementFromPoint(x, y) !== r.canvas) continue;
        let md = 9999;
        for (const q of others) md = Math.min(md, Math.hypot(q.x - x, q.y - y));
        if (md > bestD) { bestD = md; best = { x, y }; }
      }
    }
    return best && bestD >= minSep ? { x: best.x, y: best.y, sep: Math.round(bestD) } : null;
  }, minSepPx);
}

async function findRotateBackBtn(p) {
  return p.eval(() => {
    const e = document.querySelector('#rotate-hint .btn') || document.querySelector('#rotate-hint button');
    if (!e) return null;
    const r = e.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), txt: e.textContent.trim() };
  });
}

/* ================= A. iPad 横屏 ================= */
async function partIPadOffense(srv) {
  const b = await launch({ width: 1024, height: 768, scale: 2, mobile: true });
  const p = b.page, T = createTouch(p);
  try {
    await p.goto(srv.url); await sleep(700);
    check(await p.eval(() => matchMedia('(pointer: coarse)').matches), '平板模拟环境识别为粗指针触屏');
    await tapText(p, T, '.tile', '只打进攻');
    await sleep(250);
    await tapText(p, T, '.modal .seg button', '入门', { scroll: false });
    await tapText(p, T, '.modal .seg button', '我方', { scroll: false });
    await tapText(p, T, '.modal .btn-primary', '开始', { scroll: false });
    await sleep(800);
    check((await p.eval(() => YQ.App.current.name)) === 'match', '全程触屏点入比赛');

    await tapEl(p, T, '.topbar .guide-btn');
    await sleep(300);
    const man = await p.eval(() => {
      const m = document.querySelector('.modal'), s = document.querySelector('.modal > .stack');
      return m ? { text: m.textContent, fit: s ? s.scrollHeight <= s.clientHeight + 2 : false } : null;
    });
    check(!!man && /触屏操作/.test(man.text) && man.fit, '触屏打开「怎么玩」手册显示触屏操作说明且一屏完整不裁切');
    await p.shot('tab_01_manual_touch');
    await tapText(p, T, '.modal .btn', '知道了，开练', { scroll: false });
    await sleep(250);

    const pre = await toOffQB(p, T, { minT: 1.0 });
    check(!!pre, '触屏选卡+开球进入进攻活球');
    await sleep(200);
    const gTxt = await p.eval(() => { const g = document.querySelector('.guide-bar'); return g ? g.textContent : ''; });
    check(gTxt.length > 0 && !/鼠标|左键|右键|WASD/.test(gTxt) && /直塞/.test(gTxt), '触屏实机的分步引导条用触屏话术（不教鼠标键位、写明直塞）：' + gTxt.slice(0, 90));
    await tapEl(p, T, '.guide-bar .btn', '跳过');
    await sleep(200);

    check(await setSpeedUI(p, T, '0.5x'), '触屏点「速度」按钮打开调速面板切到 0.5x');
    await sleep(300);
    let delivered = 0; const slowLog = [];
    for (let i = 0; i < 4; i++) {
      const st = await toOffQB(p, T, { minT: 0.8 });
      if (!st) { slowLog.push('noQB'); break; }
      const pn = st.playNo;
      const tgt = await p.eval(() => {
        const m = YQ.App._match, s = m.sim, r = YQ.App._renderer, rect = r.canvas.getBoundingClientRect();
        let best = null, bestSc = -1;
        for (const q of s.eligible) {
          if (q.out) continue;
          let sep = 999; for (const o of s.eligible) if (o !== q) sep = Math.min(sep, Math.hypot(o.x - q.x, o.y - q.y) * r.cam.s);
          if (sep > bestSc) { bestSc = sep; best = q; }
        }
        return { id: best.id, x: Math.round(rect.left + r.X(best.x)), y: Math.round(rect.top + r.Y(best.y)) };
      });
      await T.tap(tgt.x, tgt.y, 50);
      await sleep(260);
      const th = await getPlayThrows(p, pn);
      if (th && th.length > 0) { delivered++; slowLog.push('throw:' + th[0].target); }
      else slowLog.push('dropped:' + JSON.stringify(th));
      await p.until((oldPn) => { const m = YQ.App._match; return m.playNo !== oldPn || m.g.phase !== 'live'; }, 6000, pn);
    }
    check(delivered === 4, '0.5x 慢练速度下 4 次触屏点传全部送达引擎（实际 ' + delivered + '/4：' + slowLog.join(', ') + '）');

    await setSpeedUI(p, T, '1x');
    await toOffQB(p, T, { minT: 0.6 });
    await p.until(() => document.querySelectorAll('.fp-pill').length >= 4, 3000);
    const pillInfo = await p.eval(() => { const l = Array.from(document.querySelectorAll('.fp-pill')).map((e) => Math.round(e.getBoundingClientRect().height)); return { n: l.length, min: l.length ? Math.min.apply(null, l) : 0 }; });
    check(pillInfo.n >= 4 && pillInfo.min >= 44, '触屏下右下快捷传球/直塞按钮高度 ≥44px（' + pillInfo.min + 'px，共 ' + pillInfo.n + ' 个）');

    const sDrag = await toOffQB(p, T, { minT: 0.6 });
    const pair = sDrag && await findTwoReceivers(p, 90);
    if (pair) {
      // 真人拖人传球会盯着跑动中的目标：按住 A 后，手指逐步跟踪 B 的实时位置再松手
      await T.down(1, pair.a.x, pair.a.y); await sleep(50);
      for (let k = 1; k <= 8; k++) {
        const bp = await p.eval((bid) => {
          const m = YQ.App._match, s = m && m.sim, r = YQ.App._renderer, rect = r.canvas.getBoundingClientRect();
          const q = s && s.byId[bid]; if (!q) return null;
          return { x: Math.round(rect.left + r.X(q.x)), y: Math.round(rect.top + r.Y(q.y)), out: !!q.out };
        }, pair.b.id);
        if (!bp) break;
        await T.move(1, bp.x, bp.y); await sleep(25);
      }
      await sleep(40);
      const endPos = await p.eval((fid) => {
        const m = YQ.App._match, s = m && m.sim, r = YQ.App._renderer, rect = r.canvas.getBoundingClientRect();
        const q = s && s.byId[fid];
        return q ? { fx: q.x, fy: q.y, tx: Math.round(rect.left + r.X(q.x)), ty: Math.round(rect.top + r.Y(q.y)) } : null;
      }, pair.b.id);
      await T.up(1);
      await sleep(240);
      const th = await getPlayThrows(p, sDrag.playNo);
      check(!!th && th.some((t) => t.target === pair.b.id), '按住接球人 ' + pair.a.num + ' 拖到跑动中的队友 ' + pair.b.num + ' 身上松手，传给后者（实际 throws=' + JSON.stringify(th) + '）');
    } else check(false, '未找到足够分离的两个接球人来做拖拽传球测试');

    const sCancel = await toOffQB(p, T, { minT: 0.6 });
    const one = sCancel && await findTwoReceivers(p, 0);
    const grass = await findEmptyGrass(p, 70);
    if (one && grass) {
      const A = one.a;
      await T.down(2, A.x, A.y); await sleep(60);
      await T.slide(2, A.x, A.y, grass.x, grass.y, 240); await sleep(40); await T.up(2);
      await sleep(250);
      const th = await getPlayThrows(p, sCancel.playNo);
      check(!!th && th.length === 0, '按住接球人后拖到空地松手取消传球（不误扔；实际 throws=' + JSON.stringify(th) + '）');
    } else check(false, '未找到合适空地测取消传球');

    const sLead = await toOffQB(p, T, { minT: 0.6 });
    const modeBtn = sLead && (await findTappable(p, '.fp-mode'));
    check(!!modeBtn, '右下有「传球/直塞模式」切换按钮（平板没右键也能指定人直塞）');
    if (modeBtn) {
      await T.tap(modeBtn.x, modeBtn.y); await sleep(150);
      const active = await p.eval(() => { const b = document.querySelector('.fp-mode'); return !!(b && (b.getAttribute('aria-pressed') === 'true' || b.classList.contains('on'))); });
      check(active, '点一下切到直塞模式，按钮高亮态可见');
      const pairL = await findTwoReceivers(p, 0);
      await T.tap(pairL.a.x, pairL.a.y, 50);
      await sleep(260);
      const th = await getPlayThrows(p, sLead.playNo);
      const afterMode = await p.eval(() => { const b = document.querySelector('.fp-mode'); return b ? (b.getAttribute('aria-pressed') === 'true' || b.classList.contains('on')) : false; });
      check(!!th && th.some((t) => t.target === pairL.a.id && t.lead), '直塞模式下点接球人 ' + pairL.a.num + '，对他身前提前量直塞（lead=true）：' + JSON.stringify(th));
      check(!afterMode, '直塞出手后自动切回普通传球模式（不会下一把误直塞）');
      await p.shot('tab_02_lead_mode');
    }

    await setSpeedUI(p, T, '0.5x');
    const sDual = await toOffQB(p, T, { minT: 0.8 });
    const grass2 = sDual && await findEmptyGrass(p, 80);
    if (sDual && grass2) {
      await T.down(1, grass2.x, grass2.y);
      await T.slide(1, grass2.x, grass2.y, grass2.x + 40, grass2.y, 180);
      await sleep(80);
      const tgt2 = await p.eval(() => {
        const m = YQ.App._match, s = m.sim, r = YQ.App._renderer, rect = r.canvas.getBoundingClientRect();
        const q = s.eligible.filter((x) => !x.out)[0];
        return { id: q.id, x: Math.round(rect.left + r.X(q.x)), y: Math.round(rect.top + r.Y(q.y)) };
      });
      await T.tap(tgt2.x, tgt2.y, 45);
      await sleep(220);
      const during = await p.eval(() => {
        const m = YQ.App._match, s = m.sim;
        return { stickOn: !!(document.querySelector('.stick') && document.querySelector('.stick').classList.contains('show')), throws: s ? s.events.filter((e) => e.type === 'throw').map((e) => e.target) : [], ballTgt: s && s.ball.target };
      });
      await T.up(1);
      await sleep(80);
      const afterUp = await p.eval(() => !!(document.querySelector('.stick') && document.querySelector('.stick').classList.contains('show')));
      check(during.stickOn && (during.throws.includes(tgt2.id) || during.ballTgt === tgt2.id) && !afterUp, '双手协同：左手推摇杆时右手点人传球成功送达，右手抬起后左手摇杆不中断、松左手才停（' + JSON.stringify(during) + '）');
    } else check(false, '未找到双手协同测试位置');
    check(p.errors.filter((e) => e.kind !== 'console.warning').length === 0, 'iPad 进攻部分控制台 0 报错');
  } catch (e) {
    check(false, 'iPad 进攻部分异常中断：' + (e && e.message));
    try { await p.shot('tab_error_ipad'); } catch (err) { /* ignore */ }
  } finally { await T.cancelAll(); await b.close(); }
}

/* ================= B. iPad 防守触屏换人 ================= */
async function partIPadDefense(srv) {
  const b = await launch({ width: 1024, height: 768, scale: 2, mobile: true });
  const p = b.page, T = createTouch(p);
  try {
    await p.goto(srv.url); await sleep(650);
    await tapText(p, T, '.tile', '只打防守');
    await sleep(250);
    await tapText(p, T, '.modal .seg button', '入门', { scroll: false });
    await tapText(p, T, '.modal .seg button', '对方', { scroll: false });
    await tapText(p, T, '.modal .btn-primary', '开始', { scroll: false });
    await sleep(700);
    await tapEl(p, T, '.guide-bar .btn', '跳过');
    await sleep(200);
    await tapText(p, T, '.tray .playcard.def:not(.locked)', '盯人');
    const okLive = await p.until(() => { const m = YQ.App._match; return m && m.g.phase === 'live' && m.sim && m.g.off === 'B' && m.sim.t > 0.4; }, 10000);
    check(okLive, '触屏进入「只打防守」活球');
    const switchPill = await p.eval(() => {
      const e = document.querySelector('.fp-switch'); if (!e) return null;
      return { text: e.textContent.replace(/\s+/g, ''), h: Math.round(e.getBoundingClientRect().height) };
    });
    check(!!switchPill && !/Q|Tab/.test(switchPill.text) && switchPill.h >= 44, '触屏下防守切人按钮不写键盘字母且高度 ≥44px：' + JSON.stringify(switchPill));

    const target = await p.eval(() => {
      const m = YQ.App._match, s = m.sim, r = YQ.App._renderer, rect = r.canvas.getBoundingClientRect();
      const cur = s.byId[s.ctrl.D];
      for (const d of s.defenders()) {
        if (d.id === s.ctrl.D || d.out) continue;
        const x = Math.round(rect.left + r.X(d.x)), y = Math.round(rect.top + r.Y(d.y));
        if (document.elementFromPoint(x, y) !== r.canvas) continue;
        const sep = Math.hypot(x - (rect.left + r.X(cur.x)), y - (rect.top + r.Y(cur.y)));
        if (sep > 60) return { id: d.id, num: d.num, x, y };
      }
      return null;
    });
    if (target) {
      await T.down(1, target.x, target.y); await sleep(70);
      const stickDuring = await p.eval(() => !!(document.querySelector('.stick') && document.querySelector('.stick').classList.contains('show')));
      await T.move(1, target.x + 10, target.y + 4); await sleep(30);
      await T.up(1);
      await sleep(120);
      const after = await p.eval(() => YQ.App._match.sim.ctrl.D);
      check(!stickDuring && after === target.id, '触屏点另一名防守人立即换人（按下不弹摇杆、滑 10px 不丢）：stickOnPress=' + stickDuring + ' ctrl=' + after + ' 期望 ' + target.id);
    } else check(false, '没找到可点的非受控防守人');
    check(p.errors.filter((e) => e.kind !== 'console.warning').length === 0, 'iPad 防守部分控制台 0 报错');
  } catch (e) {
    check(false, 'iPad 防守部分异常：' + (e && e.message));
  } finally { await T.cancelAll(); await b.close(); }
}

/* ================= C. 专项训练触屏传球与摇杆 ================= */
async function partDrillTouch(srv) {
  const b = await launch({ width: 1024, height: 768, scale: 2, mobile: true });
  const p = b.page, T = createTouch(p);
  try {
    await p.goto(srv.url); await sleep(650);
    await tapText(p, T, '.tile', '专项训练');
    await sleep(350);
    await tapText(p, T, '.page-body .item', '');
    await sleep(500);
    const d0 = await p.eval(() => ({ cfgId: YQ.App._drill && YQ.App._drill.cfgId, hasStick: document.querySelectorAll('.page-body .stick').length > 0 }));
    check(d0.hasStick, '专项训练页具备可见触屏摇杆 DOM（.stick）');
    check(d0.cfgId === 'qb_read', '进入第一项四分卫专项（qb_read）');
    await p.until(() => { const d = YQ.App._drill; return d && d.sim && d.sim.phase === 'live' && d.sim.carrierRef === d.sim.qb && d.sim.ball.status === 'held' && d.sim.t > 0.4; }, 15000);
    const info = await p.eval(() => {
      const d = YQ.App._drill, s = d.sim, r = d.renderer, rect = r.canvas.getBoundingClientRect();
      const q = s.eligible.filter((x) => !x.out)[0];
      return { round: d.round, tx: Math.round(rect.left + r.X(q.x)), ty: Math.round(rect.top + r.Y(q.y)), id: q.id };
    });
    await T.down(1, info.tx, info.ty);
    await T.slide(1, info.tx, info.ty, info.tx + 28, info.ty + 5, 160);
    await T.up(1);
    await sleep(500);
    const th = await p.eval((r0) => { const d = YQ.App._drill, s = d.sim; return d.round === r0 ? s.events.filter((e) => e.type === 'throw').map((e) => e.target) : []; }, info.round);
    check(th.includes(info.id), '专项训练里点接球人并微滑 28px 仍传出球给他（旧版位移 >20px 会把传球吞成划屏）：' + JSON.stringify(th));

    const grass = await p.eval(() => {
      const c = document.querySelector('.page-body canvas'), rect = c.getBoundingClientRect();
      for (const [fx, fy] of [[0.5, 0.82], [0.3, 0.8], [0.7, 0.8], [0.5, 0.2]]) {
        const x = Math.round(rect.left + rect.width * fx), y = Math.round(rect.top + rect.height * fy);
        if (document.elementFromPoint(x, y) === c) return { x, y };
      }
      return { x: Math.round(rect.left + rect.width * 0.5), y: Math.round(rect.top + rect.height * 0.8) };
    });
    await T.down(1, grass.x, grass.y); await sleep(50);
    await T.move(1, grass.x + 35, grass.y - 10); await sleep(80);
    const stShow = await p.eval(() => Array.from(document.querySelectorAll('.stick')).some((e) => getComputedStyle(e).display !== 'none' && e.classList.contains('show')));
    await T.up(1);
    check(stShow, '专项训练触屏拖动摇杆时有可见摇杆反馈');
    check(p.errors.filter((e) => e.kind !== 'console.warning').length === 0, '专项训练触屏部分控制台 0 报错');
  } catch (e) {
    check(false, '专项训练触屏部分异常：' + (e && e.message));
  } finally { await T.cancelAll(); await b.close(); }
}

/* ================= D. 竖屏策略（手机与 iPad） ================= */
async function partPortrait(srv) {
  {
    const b = await launch({ width: 390, height: 844, scale: 2, mobile: true });
    const p = b.page, T = createTouch(p);
    try {
      await p.goto(srv.url); await sleep(600);
      check((await p.eval(() => getComputedStyle(document.getElementById('rotate-hint')).display)) === 'none', '手机竖屏在首页不弹横屏遮挡层');
      await tapText(p, T, '.tile', '规则课');
      await sleep(500);
      const onLessons = await p.eval(() => ({ screen: YQ.App.current.name, rot: getComputedStyle(document.getElementById('rotate-hint')).display }));
      check(onLessons.screen === 'learn' && onLessons.rot === 'none', '手机竖屏能点进规则课且不被横屏提示挡住：' + JSON.stringify(onLessons));
      await p.goto(srv.url); await sleep(500);
      await tapEl(p, T, '.cta');
      await sleep(700);
      const mRot = await p.eval(() => getComputedStyle(document.getElementById('rotate-hint')).display);
      check(mRot === 'flex', '进入比赛后手机竖屏弹出横屏提示');
      const rb = await findRotateBackBtn(p);
      if (rb) { await T.tap(rb.x, rb.y); await sleep(400); }
      const back = await p.eval(() => ({ screen: YQ.App.current.name, rot: getComputedStyle(document.getElementById('rotate-hint')).display }));
      check(!!rb && back.screen === 'home' && back.rot === 'none', '横屏提示上有可点的「返回首页」按钮，点完回首页且提示消失：' + JSON.stringify(back));
    } catch (e) { check(false, '手机竖屏部分异常：' + e.message); }
    finally { await T.cancelAll(); await b.close(); }
  }
  {
    const b = await launch({ width: 768, height: 1024, scale: 2, mobile: true });
    const p = b.page, T = createTouch(p);
    try {
      await p.goto(srv.url); await sleep(600);
      check((await p.eval(() => getComputedStyle(document.getElementById('rotate-hint')).display)) === 'none', 'iPad 竖屏首页正常可用不弹横屏遮罩');
      await tapEl(p, T, '.cta'); await sleep(700);
      check((await p.eval(() => getComputedStyle(document.getElementById('rotate-hint')).display)) === 'flex', 'iPad 竖屏进入比赛弹出横屏提示');
      await p.shot('tab_ipad_portrait_rot');
      const rb = await findRotateBackBtn(p);
      if (rb) { await T.tap(rb.x, rb.y); await sleep(400); }
      check(!!rb && (await p.eval(() => YQ.App.current.name)) === 'home', 'iPad 竖屏横屏提示点「返回首页」可退出比赛');
    } catch (e) { check(false, 'iPad 竖屏部分异常：' + e.message); }
    finally { await T.cancelAll(); await b.close(); }
  }
}

/* ================= E. 手机横屏紧凑布局 + 平板多尺寸目标尺寸 ================= */
async function partLandscapeCompact(srv) {
  const b = await launch({ width: 844, height: 390, scale: 3, mobile: true });
  const p = b.page, T = createTouch(p);
  try {
    await p.goto(srv.url); await sleep(650);
    await tapEl(p, T, '.cta'); await sleep(800);
    const w = await p.eval(() => {
      const f = document.querySelector('canvas.field').getBoundingClientRect(), cb = document.querySelector('.coachbar');
      return { fieldH: Math.round(f.height), coachH: cb ? Math.round(cb.getBoundingClientRect().height) : 0, btnH: cb ? Math.min.apply(null, Array.from(cb.querySelectorAll('.btn')).map((x) => Math.round(x.getBoundingClientRect().height))) : 0 };
    });
    check(w.fieldH >= 170, '手机横屏 844×390 教学选卡页球场高度 ≥170px（实测 ' + w.fieldH + 'px，旧版仅 98px）');
    check(w.btnH >= 36, '手机横屏教学按钮在紧凑布局下仍可点（高度 ' + w.btnH + 'px）');
    await p.shot('tab_phone_844x390_welcome');
    await tapText(p, T, '.coachbar .btn', '开始', { scroll: false }); await sleep(300);
    await tapText(p, T, '.tray .playcard', '双外切', { scroll: false }); await sleep(200);
    await tapText(p, T, '.tray .btn', '开球', { scroll: false });
    const okLive = await p.until(() => { const m = YQ.App._match; return m && m.g.phase === 'live' && m.sim && m.sim.t > 1.2; }, 9000);
    const lw = await p.eval(() => {
      const f = document.querySelector('canvas.field').getBoundingClientRect(), cb = document.querySelector('.coachbar');
      const cr = cb && cb.getBoundingClientRect();
      return { fieldH: Math.round(f.height), coachText: cb ? cb.textContent : '', coachBottom: cr ? Math.round(cr.bottom) : 0, ih: innerHeight };
    });
    check(okLive && lw.coachText.includes('点一下接球人') && !/鼠标|WASD/.test(lw.coachText), '手机横屏触屏教学传球文案不提鼠标与 WASD：' + lw.coachText.slice(0, 80));
    check(lw.coachBottom <= lw.ih + 1, '手机横屏教练条完整在屏幕内不超出底边：' + JSON.stringify(lw));
    await p.shot('tab_phone_844x390_live');

    const sizes = [[1024, 768, 2], [1194, 834, 2], [1280, 800, 1.5]];
    for (const [sw, sh, sc] of sizes) {
      await p.viewport(sw, sh, sc, true);
      await p.goto(srv.url); await sleep(700);
      await tapText(p, T, '.tile', '只打进攻');
      await p.until(() => !!document.querySelector('.modal .btn-primary'), 5000);
      await sleep(150);
      await tapText(p, T, '.modal .seg button', '我方', { scroll: false });
      await tapText(p, T, '.modal .btn-primary', '开始', { scroll: false });
      await p.until(() => { const m = YQ.App._match; return !!(m && m.g && m.g.off === 'A' && Array.from(document.querySelectorAll('.tray .btn')).some((b) => b.textContent.includes('开球') && b.getBoundingClientRect().width > 0)); }, 8000);
      await sleep(350);
      const m = await p.eval(() => {
        const icons = Array.from(document.querySelectorAll('.topbar .btn-icon')).map((e) => Math.round(e.getBoundingClientRect().height));
        const snap = Array.from(document.querySelectorAll('.tray .btn')).find((x) => x.textContent.includes('开球'));
        const sr = snap && snap.getBoundingClientRect();
        return { scrollW: document.documentElement.scrollWidth, iw: innerWidth, iconH: icons.length ? Math.min.apply(null, icons) : 0, snapH: sr ? Math.round(sr.height) : 0, snapBottom: sr ? Math.round(sr.bottom) : 0, ih: innerHeight };
      });
      check(m.scrollW <= m.iw + 1 && m.iconH >= 44 && m.snapH >= 44 && m.snapBottom <= m.ih + 1, '平板尺寸 ' + sw + '×' + sh + ' 顶栏按钮 ≥44px、开球按钮完整 ≥44px、无横向溢出：' + JSON.stringify(m));
      await p.shot('tab_matrix_' + sw + 'x' + sh + '_pick');
    }
    check(p.errors.filter((e) => e.kind !== 'console.warning').length === 0, '横屏矩阵流程控制台 0 报错');
  } catch (e) { check(false, '横屏紧凑/矩阵部分异常：' + (e && e.message)); }
  finally { await T.cancelAll(); await b.close(); }
}

const srv = await serve(ROOT);
try {
  await partIPadOffense(srv);
  await partIPadDefense(srv);
  await partDrillTouch(srv);
  await partPortrait(srv);
  await partLandscapeCompact(srv);
} finally { await srv.close(); }
console.log(`\n合计：通过 ${notes.length}，失败 ${fails.length}`);
process.exit(fails.length ? 1 : 0);
