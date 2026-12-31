/* 力量感/操作感视觉实拍：用真实鼠标与触摸事件打完若干档，抓关键瞬间并检查控制台 0 报错。
 * 运行：node tests/browser/power_shots.mjs
 * 产物：tests/browser/shots/pow_*.png，控制台打印 PASS/FAIL 汇总。
 */
import { launch, serve, sleep } from './cdp.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

async function clickEl(p, sel, reText) {
  const find = () => p.eval((s, txt) => Array.from(document.querySelectorAll(s)).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && e.textContent.replace(/\s+/g, '').includes(txt); }).map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height), t: e.textContent.replace(/\s+/g, '') }; }), sel, reText.replace(/\s+/g, ''));
  for (let i = 0; i < 12; i++) {
    const list = await find();
    const hit = list[0];
    if (!hit) { await sleep(150); continue; }
    if (hit.y > 70 && hit.y < p.vp.height - 20) { await p.click(hit.x, hit.y); await sleep(150); return hit; }
    await p.wheel(640, Math.min(p.vp.height - 60, Math.max(120, Math.round(p.vp.height / 2))), hit.y >= p.vp.height - 20 ? 460 : -360);
    await sleep(200);
  }
  const all = await p.eval((s) => Array.from(document.querySelectorAll(s)).map((e) => e.textContent.replace(/\s+/g, '')).join('|'), sel);
  throw new Error('找不到可见按钮 ' + sel + ' 「' + reText + '」，现有：' + all);
}

// 只读：拿比赛快照 + 最空的进攻队友屏幕坐标
function snap() {
  const m = YQ.App._match, r = YQ.App._renderer;
  if (!m || !m.g) return null;
  const cv = document.querySelector('canvas.field');
  const rect = cv ? cv.getBoundingClientRect() : { left: 0, top: 0 };
  const g = m.g, sim = m.sim;
  const out = { phase: g.phase, playNo: m.playNo, off: g.off, scores: [g.scores.A, g.scores.B], shotScreen: document.querySelector('.screen') ? document.querySelector('.screen').textContent.slice(0, 20) : '' };
  if (sim) {
    out.t = sim.t; out.ballStatus = sim.ball.status; out.released = sim.released;
    out.events = sim.events.map((e) => e.type);
    out.passClock = sim.passClock || 0;
    out.defNear = sim.carrierRef ? Math.min(...sim.players.filter((q) => q.side !== sim.carrierRef.side).map((d) => Math.hypot(d.x - sim.carrierRef.x, d.y - sim.carrierRef.y))) : 99;
    if (sim.carrierRef) out.carrier = { id: sim.carrierRef.id, side: sim.carrierRef.side, isQB: sim.carrierRef === sim.qb, x: sim.carrierRef.x, y: sim.carrierRef.y, speed: sim.carrierRef.speed };
    if (r) {
      const el = sim.eligible.map((p) => {
        let nd = 99;
        for (const d of sim.defenders()) nd = Math.min(nd, Math.hypot(d.x - p.x, d.y - p.y));
        return { id: p.id, role: p.role, x: p.x, y: p.y, nd, depth: p.x - sim.los, score: nd + (p.x - sim.los) * 0.25, sx: rect.left + r.X(p.x), sy: rect.top + r.Y(p.y) };
      }).filter((e) => e.sx > 30 && e.sx < rect.width - 30 && e.sy > 60 && e.sy < rect.height + rect.top - 40);
      el.sort((a, b) => b.score - a.score);
      out.bestOpen = el[0] || null;
      if (sim.carrierRef) out.carrierScreen = { x: rect.left + r.X(sim.carrierRef.x), y: rect.top + r.Y(sim.carrierRef.y) };
      out.stickOrigin = { x: Math.round(rect.left + rect.width * 0.42), y: Math.round(rect.top + rect.height * 0.62) };
    }
  }
  const btnInfo = (b) => { if (!b) return null; const r = b.getBoundingClientRect(); return r.width > 0 ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), t: b.textContent.replace(/\s+/g, '') } : null; };
  const banner = document.querySelector('.banner');
  out.banner = banner ? banner.textContent.replace(/\s+/g, '') : '';
  out.bannerBtn = btnInfo(banner && banner.querySelector('.btn'));
  out.bannerBig = banner && banner.querySelector('.big') ? banner.querySelector('.big').textContent : '';
  out.bigMsg = (document.querySelector('.big-msg span') || {}).textContent || '';
  out.modalBtn = (() => {
    const m = document.querySelector('.modal'); if (!m) return null;
    const btns = Array.from(m.querySelectorAll('.btn')).map(btnInfo).filter(Boolean);
    const opts = Array.from(m.querySelectorAll('.opt')).map(btnInfo).filter(Boolean);
    const optsRaw = Array.from(m.querySelectorAll('.opt'));
    if (opts.length) {
      let idx = 0;
      if (m.textContent.includes('裁判时刻')) { const fid = (window.YQ.App._match.lastSim && window.YQ.App._match.lastSim.fouls[0] && window.YQ.App._match.lastSim.fouls[0].id); const k = optsRaw.findIndex((b) => b._id === fid); if (k >= 0) idx = k; }
      if (m.textContent.includes('附加分')) { const k = opts.findIndex((o) => /2 分/.test(o.t)); if (k >= 0) return opts[k]; }
      return opts[idx];
    }
    return btns.find((x) => /继续比赛|下半场|好了，开始选|轮到我进攻|握手/.test(x.t)) || btns.find((x) => /确定|继续|好了|再试一次/.test(x.t)) || null;
  })();
  out.trayCards = Array.from(document.querySelectorAll('.playcard:not(.def)')).map((el) => { const b = btnInfo(el); return b ? Object.assign({}, b, { id: el.dataset.id || '' }) : null; }).filter(Boolean);
  out.traySnap = btnInfo(Array.from(document.querySelectorAll('.tray .btn')).find((x) => x.textContent.includes('开球')));
  // 跑动避让向量（在页面内一次算好，省 IPC 延迟）
  if (m.sim && m.sim.carrierRef) {
    const c = m.sim.carrierRef;
    let vy = (12.5 - c.y) * 0.22;
    for (const d of m.sim.players) {
      if (d.side === c.side) continue;
      const dx = (c.side === 'O' ? d.x - c.x : c.x - d.x), dy = d.y - c.y;
      if (dx > -1 && dx < 6 && Math.abs(dy) < 3.2) vy += (dy > 0 ? -1 : 1) * 3.5;
    }
    const fx = (c.side === 'O' ? 50 - c.x : c.x) || 1, L = Math.hypot(fx, vy) || 1;
    out.runDir = { vx: fx / L, vy: vy / L };
  }
  return out;
}

// 场上主动推进（传球或摇杆跑动）直到某条件成立
async function playUntil(p, cond, opts = {}) {
  const t0 = Date.now(), maxMs = opts.maxMs || 60000;
  let stick = null, playThrown = -1, pickedPlay = -1;
  const up = async () => { if (stick) { await p.mouseUp(stick.x, stick.y); stick = null; } };
  while (Date.now() - t0 < maxMs) {
    const v = await p.eval(snap);
    if (cond(v)) { await up(); return v; }
    if (!v) { await up(); await sleep(120); continue; }
    if (v.modalBtn) { await up(); await p.click(v.modalBtn.x, v.modalBtn.y); await sleep(180); continue; }
    if (v.banner && v.bannerBtn) {
      await up();
      await p.click(v.bannerBtn.x, v.bannerBtn.y);
      await sleep(220); continue;
    }
    if (v.phase === 'preSnap' && v.off === 'A') {
      await up();
      if (pickedPlay !== v.playNo) {
        pickedPlay = v.playNo;
        const want = opts.cardText || '纵深';
        const c = (v.trayCards || []).find((x) => x.t.includes(want)) || (v.trayCards || [])[0];
        if (c) await p.click(c.x, c.y);
        await sleep(120);
      }
      if (v.traySnap) await p.click(v.traySnap.x, v.traySnap.y);
      await sleep(180); continue;
    }
    // 只有轮到我方进攻（v.off==='A'）且我持球时才传球/摇杆
    if (v.phase === 'live' && v.off === 'A' && v.carrier && v.carrier.side === 'O') {
      if (v.carrier.isQB && v.ballStatus === 'held' && playThrown !== v.playNo && v.t > 1.8 && v.bestOpen) {
        playThrown = v.playNo;
        await p.click(v.bestOpen.sx, v.bestOpen.sy);
        await sleep(80);
        continue;
      }
      if (!v.carrier.isQB && v.stickOrigin && v.runDir && !opts.holdPassOnly) {
        const origin = v.stickOrigin, d = v.runDir;
        if (!stick) { await p.mouseDown(origin.x, origin.y); stick = { x: origin.x, y: origin.y }; }
        const target = { x: Math.round(origin.x + d.vx * 50), y: Math.round(origin.y + d.vy * 50) };
        await p.mouseMove(target.x, target.y);
        stick.x = target.x; stick.y = target.y;
      }
    } else if (stick) await up();
    await sleep(40);
  }
  await up();
  return await p.eval(snap);
}

async function main() {
  const srv = await serve(ROOT);
  const b = await launch({ width: 1280, height: 800 });
  const p = b.page;
  const fails = [];
  try {
    await p.goto(srv.url);
    await sleep(700);
    // 通过首页「只打进攻」真实点击进比赛，先选“我方”先进攻
    await clickEl(p, '.tile', '只打进攻');
    await sleep(300);
    await clickEl(p, '.modal .seg button', '入门'); // 实拍用入门防守，保证能拍到跑传完整链路
    await clickEl(p, '.modal .seg button', '我方');
    await clickEl(p, '.modal .btn', '开始');
    await sleep(900);
    const st0 = await p.eval(() => ({ hasMatch: !!YQ.App._match, V: Array.from(document.querySelectorAll('script[src]')).map((s) => s.src).find((s) => s.includes('render.js')) }));
    if (!st0.hasMatch) throw new Error('没进入比赛：' + JSON.stringify(st0));

    // 1. 开球前战术板与选中卡
    await clickEl(p, '.playcard:not(.def)', '双外切');
    await sleep(250);
    await p.shot('pow_01_presnap');
    await clickEl(p, '.tray .btn', '开球');

    // 2. 鼠标悬停接球人：蓄力弧线 + 锁定环
    await p.until(() => { const m = YQ.App._match; return m && m.g.phase === 'live' && m.sim && m.sim.t > 1.6; }, 8000);
    let v = await p.eval(snap);
    if (v.bestOpen) { await p.mouseMove(v.bestOpen.sx, v.bestOpen.sy); await sleep(200); await p.shot('pow_02_aim'); }
    // 悬停后点击出手：球在空中的尾迹与落点准星
    v = await p.eval(snap);
    if (v.bestOpen && v.phase === 'live') { await p.mouseDown(v.bestOpen.sx, v.bestOpen.sy); await sleep(40); await p.mouseUp(v.bestOpen.sx, v.bestOpen.sy); }
    const flightOk = await p.until(() => { const m = YQ.App._match; return m && m.sim && m.sim.ball.status === 'air' && m.sim.ball.t > m.sim.ball.dur * 0.3; }, 4000);
    if (flightOk) { await sleep(30); await p.shot('pow_03_flight'); }
    else fails.push('没有拍到球在空中的瞬间');

    // 3. 拿球后按住摇杆冲跑（机械摇杆力度环 + 速度线 + 受控光环），一路跑到被拔旗抓冲击瞬间
    const vRun = await playUntil(p, (x) => (x.carrier && !x.carrier.isQB && x.ballStatus === 'held'), { maxMs: 8000 });
    let gotStick = false, gotPull = false;
    const tRun = Date.now();
    let stick = null;
    while (Date.now() - tRun < 18000) {
      const vNow = await p.eval(snap);
      if (!vNow) break;
      if (vNow.events.includes('flagPull')) {
        await p.mouseUp(stick ? stick.x : 400, stick ? stick.y : 300).catch(() => {});
        stick = null;
        // 冲击特效在 flagPull 后尽快抓：冲击波未散、旗布飞起、大字已弹
        await sleep(25);
        await p.shot('pow_05_flagpull');
        gotPull = true;
        break;
      }
      if (vNow.phase !== 'live') { if (stick) { await p.mouseUp(stick.x, stick.y); stick = null; } await sleep(100); if (Date.now() - tRun > 6000 && !stick) { const s2 = await playUntil(p, (x) => (x.events || []).includes('flagPull'), { maxMs: 10000 }); gotPull = (s2.events || []).includes('flagPull'); if (gotPull) { await sleep(40); await p.shot('pow_05_flagpull'); } break; } continue; }
      const cv = await p.eval(() => { const r = document.querySelector('canvas.field').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
      const ox = cv.x + cv.w * 0.38, oy = cv.y + cv.h * 0.62;
      if (!stick) { await p.mouseDown(ox, oy); stick = { x: ox, y: oy }; }
      const dx = ox + 54, dy = oy - (vNow.carrier && vNow.carrier.y < 12.5 ? 24 : -24);
      await p.mouseMove(dx, dy);
      stick.x = dx; stick.y = dy;
      if (!gotStick && stick && vNow.carrier && (vNow.carrier.speed || 0) > 2.5) {
        await sleep(120);
        await p.shot('pow_04_stick_run');
        gotStick = true;
      }
      await sleep(40);
    }
    if (stick) await p.mouseUp(stick.x, stick.y);
    if (!gotPull) fails.push('没在时限内拍到拔旗冲击瞬间');
    if (!gotStick) fails.push('没在时限内拍到摇杆冲刺瞬间');

    // 4. 追达阵：优先拍「我方达阵」，校验中央大字与横幅主语一致（防对方达阵写「达阵！！」）
    const tdHit = await playUntil(p, (x) => x && x.off === 'A' && x.events && x.events.includes('touchdown'), { maxMs: 150000, cardText: '停球' });
    if (tdHit && tdHit.events && tdHit.events.includes('touchdown')) {
      const vtd = await p.eval(snap);
      if (vtd.bigMsg && vtd.bannerBig) {
        const oppBig = vtd.bigMsg.includes('对方'), oppBan = vtd.bannerBig.includes('对方');
        if (oppBig !== oppBan) fails.push('达阵文案主语不一致：大字「' + vtd.bigMsg + '」 vs 横幅「' + vtd.bannerBig + '」');
      }
      await p.shot('pow_06_touchdown');
      await sleep(500);
      await p.shot('pow_07_banner_td');
    } else fails.push('240 秒内没打出达阵，没能拍到庆祝画面');
    const errList = await p.eval(() => window.__yqErrs || []);

    // 5. 小屏横屏触摸：机械摇杆不挡视线、递球按钮与提示协调
    await p.viewport(844, 390, 1, true);
    await p.goto(srv.url);
    await sleep(700);
    await clickEl(p, '.tile', '只打进攻');
    await sleep(300);
    await clickEl(p, '.modal .seg button', '我方');
    await clickEl(p, '.modal .btn', '开始');
    await sleep(900);
    await clickEl(p, '.tray .btn', '开球');
    await sleep(1500);
    // 用 touchStart/touchMove 按住摇杆并截图
    await p.c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 320, y: 220, radiusX: 12, radiusY: 12, force: 1, id: 1 }] });
    await p.c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 366, y: 196, radiusX: 12, radiusY: 12, force: 1, id: 1 }] });
    await sleep(250);
    const stickInfo = await p.eval(() => { const s = document.querySelector('.stick'), k = s && s.querySelector('i'); const cs = s && getComputedStyle(s), ka = k && getComputedStyle(k, '::after'); return { show: s && s.className, p: cs && cs.getPropertyValue('--p'), ang: cs && cs.getPropertyValue('--ang'), kTr: k && k.style.transform, afterTr: ka && ka.transform }; });
    console.log('触屏摇杆实测参数：' + JSON.stringify(stickInfo));
    await p.shot('pow_08_touch_stick_844');
    await p.c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    const realErrors = p.errors.filter((e) => e.kind !== 'console.warning');
    console.log('新加视觉文件脚本加载检查：' + JSON.stringify(st0.V));
    console.log('本轮问题 ' + fails.length + ' 条：' + fails.join(' | '));
    console.log('控制台错误/异常 ' + realErrors.length + ' 条：');
    for (const e of realErrors.slice(0, 8)) console.log('  ! ' + e.kind + ': ' + e.text.slice(0, 300));
    if (fails.length || realErrors.length) process.exitCode = 1;
  } catch (err) {
    console.error('实拍脚本异常：', err && (err.stack || err.message));
    try { await p.shot('pow_error'); } catch (e) { /* ignore */ }
    process.exitCode = 1;
  } finally {
    await b.close();
    await srv.close();
  }
}
main();
