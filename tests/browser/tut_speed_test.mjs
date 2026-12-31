/* 教学关体验与游戏速度专项黑盒测试（真实点击/键盘驱动，只读回读状态与速度）：
 * 1) 比赛内调速：默认、弹窗暂停比赛、选 0.5x 后现实推进变慢一半且持久化、恢复 1x；
 * 2) 首页设置里也有游戏速度档位；
 * 3) 教学关体验：默认 0.75x、一键开球钮、传球步场上指定目标示范环、第一档故意不传/犯规后不直接放养，
 *    重练传球后最多 2 档进攻就主动把球权交给对方进入防守教学，防守步有追击引导线。
 */
import { launch, serve, sleep } from './cdp.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const notes = [], fails = [];
const check = (ok, msg) => { (ok ? notes : fails).push((ok ? '通过：' : '未通过：') + msg); console.log((ok ? '[PASS] ' : '[FAIL] ') + msg); };

async function clickText(p, sel, text) {
  for (let i = 0; i < 14; i++) {
    const c = await p.eval((s, t) => {
      for (const e of document.querySelectorAll(s)) {
        if (!t || e.textContent.replace(/\s+/g, '').includes(t)) {
          const r = e.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.top >= -1 && r.bottom <= innerHeight + 1) return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
        }
      }
      return null;
    }, sel, text);
    if (c) { await p.click(c.x, c.y); await sleep(150); return true; }
    await p.wheel(420, Math.round(p.vp.height / 2), 420); await sleep(180);
  }
  return false;
}

async function clickSpeedOpt(p, label) {
  const c = await p.eval((lb) => {
    for (const b of document.querySelectorAll('.spd-opt')) {
      const v = b.querySelector('.v');
      if (v && v.textContent.trim() === lb) { const r = b.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; }
    }
    return null;
  }, label);
  if (!c) throw new Error('调速弹窗里找不到档位按钮：' + label);
  await p.click(c.x, c.y); await sleep(180);
}
async function mustClick(p, sel, text) {
  const ok = await clickText(p, sel, text);
  if (!ok) {
    const snap = await p.eval(() => ({ screen: YQ.App.current ? YQ.App.current.name : '', modal: (document.querySelector('.modal') || {}).textContent || '' }));
    throw new Error('严格点击失败：' + sel + ' 「' + text + '」当前状态 ' + JSON.stringify(snap).slice(0, 200));
  }
  return true;
}

async function handleModalsAndBanners(p) {
  const b = await p.eval(() => {
    const m = document.querySelector('.modal');
    if (m) {
      // 裁判时刻自动答对继续、附加分选 1 分、交接/半场/退出确认点主按钮
      const btns = Array.from(m.querySelectorAll('.btn')).map((el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), t: el.textContent }; });
      const opts = Array.from(m.querySelectorAll('.opt')).map((el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), t: el.textContent }; });
      if (m.textContent.includes('操作指南')) { const x = m.querySelector('.btn-icon'); if (x) { const r = x.getBoundingClientRect(); return { click: { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } }; } }
      if (m.textContent.includes('游戏速度')) return null; // 调速弹窗由测试自己显式选档关闭
      if (m.textContent.includes('裁判时刻')) {
        const go = btns.find((x) => /继续比赛/.test(x.t));
        return { click: go || (opts[0] || btns[0] || null) };
      }
      const hit = btns.find((x) => /确定|下半场|好了，开始选|轮到我进攻|握手|继续/.test(x.t)) || opts[0] || btns[0];
      return hit ? { click: hit } : null;
    }
    const bb = document.querySelector('.banner .btn');
    if (bb) { const r = bb.getBoundingClientRect(); return { click: { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } }; }
    // 教学教练条上的「下一档」「立即开球」便捷按钮（测试里也直接点场上的，保留真实操作多样性）
    return null;
  });
  if (b && b.click) { await p.click(b.click.x, b.click.y); await sleep(180); return true; }
  if (b && b.close) return false;
  return false;
}

async function main() {
  const srv = await serve(ROOT);
  const b = await launch({ width: 1280, height: 800 });
  const p = b.page;
  try {
    await p.goto(srv.url); await sleep(900);

    /* ===== A. 调速（用普通快速比赛测速率缩放） ===== */
    await clickText(p, '.tile', '只打进攻');
    await clickText(p, '.modal .seg button', '入门');
    await clickText(p, '.modal .seg button', '我方');
    await clickText(p, '.modal .btn', '开始');
    await sleep(900);
    const spdDef = await p.eval(() => ({ label: (document.querySelector('.spd-btn') || {}).textContent || '', scale: YQ.App._match.cfg.timeScale }));
    check(/速度 1x/.test(spdDef.label) && spdDef.scale === 1, '普通比赛默认速度按钮显示「速度 1x」（实际 ' + spdDef.label + '）');

    await clickText(p, '.tray .btn', '开球');
    await p.until(() => { const m = YQ.App._match; return m && m.g.phase === 'live' && m.sim && m.sim.t > 0.3; }, 6000);
    await clickText(p, '.spd-btn', '');
    const spModal = await p.eval(() => ({ opts: document.querySelectorAll('.spd-opt').length, t: YQ.App._match.sim.t }));
    await sleep(600);
    const spT2 = await p.eval(() => (YQ.App._match.sim ? YQ.App._match.sim.t : -1));
    check(spModal.opts === 5 && spT2 === spModal.t, '点击速度按钮弹出 5 档选择面板，且比赛完全暂停（0.6 秒模拟时间不推进）');
    await p.shot('ts_01_speed_modal');

    await clickText(p, '.spd-opt', '0.5x');
    await sleep(200);
    const after05 = await p.eval(() => ({ scale: YQ.App._match.cfg.timeScale, label: document.querySelector('.spd-btn').textContent, saved: YQ.App.settings.speed, modal: !!document.querySelector('.modal') }));
    check(after05.scale === 0.5 && /0\.5x/.test(after05.label) && after05.saved === 0.5 && !after05.modal, '选 0.5x 立即生效、关闭面板并写入设置（' + JSON.stringify(after05) + '）');

    // 实测现实推进速度比：先等这一档回到活球；若死球就推下一档
    async function waitLiveQB() {
      const t0 = Date.now();
      while (Date.now() - t0 < 25000) {
        const ph = await p.eval(() => { const m = YQ.App._match; return { phase: m.g.phase, live: m.sim && m.sim.phase === 'live', off: m.g.off, held: m.sim && m.sim.ball.status === 'held', qb: m.sim && m.sim.carrierRef === m.sim.qb }; });
        if (ph.phase === 'live' && ph.live && ph.held && ph.qb) return true;
        await handleModalsAndBanners(p);
        if (ph.phase === 'preSnap') { await clickText(p, '.tray .btn', '开球'); await sleep(200); }
        await sleep(100);
      }
      return false;
    }
    await waitLiveQB();
    const tA0 = await p.eval(() => YQ.App._match.sim ? YQ.App._match.sim.t : -1);
    await sleep(1000);
    const tA1 = await p.eval((t0) => (YQ.App._match.g.phase === 'live' && YQ.App._match.sim && YQ.App._match.sim.t > t0 ? YQ.App._match.sim.t : -1), tA0);
    // 切回 1x 再测一次同窗口速率
    await clickSpeedOpt ? null : null;
    await clickText(p, '.spd-btn', '');
    await clickSpeedOpt(p, '1x');
    await waitLiveQB();
    const tB0 = await p.eval(() => YQ.App._match.sim.t);
    await sleep(1000);
    const tB1 = await p.eval(() => YQ.App._match.sim ? YQ.App._match.sim.t : -1);
    const d05 = tA1 > tA0 ? tA1 - tA0 : -1, d10 = tB1 - tB0;
    check(d05 > 0.25 && d05 < 0.8 && d10 > 0.65 && d10 < 1.35, `现实流速缩放实测：0.5x 下 1 秒现实走 ${d05.toFixed(2)} 秒模拟，1x 下走 ${d10.toFixed(2)} 秒模拟（7秒规则本身不改）`);

    // 首页设置里也有速度档位
    await clickText(p, '.topbar .btn', ''); await sleep(300);
    await mustClick(p, '.modal .btn', '确定');
    await p.until(() => YQ.App.current.name === 'home', 5000);
    await sleep(500);
    await mustClick(p, '.home-head .btn-icon', '');
    await sleep(350);
    const hasSetSpeed = await p.eval(() => document.querySelectorAll('.modal .seg button').length >= 5 && document.querySelector('.modal').textContent.includes('游戏速度'));
    check(hasSetSpeed, '首页设置里也有五档游戏速度选择（并标「规则不变」）');
    await p.shot('ts_02_home_settings_speed');
    await clickText(p, '.modal .btn', '完成');
    await sleep(400);

    /* ===== B. 教学关体验（新档案，教学局默认 0.75x） ===== */
    // 通过档案页新建一个干净档案，保证从欢迎步开始且 guideDone=false
    await mustClick(p, '.profile-chip', ''); await sleep(300);
    const hasNew = await p.eval(() => !!document.getElementById('np-name'));
    if (hasNew) {
      await p.clickEl('#np-name', '', 2000);
      await p.type('测试教练');
      await clickText(p, '.modal .btn', '新建档案');
      await sleep(500);
    }
    await mustClick(p, '.cta', '教学局'); // 新档案首页主按钮就是「教学局」
    await sleep(900);
    const tutInit = await p.eval(() => ({ coach: (document.querySelector('.coachbar') || {}).textContent || '', spd: document.querySelector('.spd-btn').textContent, tutId: YQ.App._match && YQ.App._match.g ? 'ok' : '', scale: YQ.App._match.cfg.timeScale, locked: document.querySelectorAll('.playcard.locked').length }));
    check(tutInit.scale === 0.75 && /0\.75x/.test(tutInit.spd) && tutInit.locked >= 11, '教学局默认 0.75x 慢速教学，开场锁定只给双外切（实际 scale=' + tutInit.scale + '）');
    await p.shot('ts_03_tut_welcome');

    await clickText(p, '.coachbar .btn', '开始');
    await clickText(p, '.playcard', '双外切');
    // 点教练条上的「立即开球」便捷按钮开球
    const quickSnap = await clickText(p, '.coachbar .btn', '立即开球');
    check(quickSnap, '教练条「立即开球」按钮可直接开球');
    const gotThrow = await p.until(() => { const b = document.querySelector('.coachbar'); return b && b.textContent.includes('点一下接球人'); }, 6000);
    check(gotThrow, '进入传球教学，提示结合键盘与球离手切人');
    await sleep(1400);
    await p.shot('ts_04_tut_throw_target');

    // 故意第一档不传：按 W/S 横移或 D 前进导致被拔旗/犯规，不用力传球，让这一档自然死掉
    const t0 = Date.now();
    await p.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD' });
    let sawPulledNoGiveUp = false, sawSelfPlayText = false;
    while (Date.now() - t0 < 22000) {
      await p.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD' });
      const st = await p.eval(() => {
        const m = YQ.App._match, c = document.querySelector('.coachbar');
        return { phase: m.g.phase, txt: c ? c.textContent : '', coachDone: !!(m && document.querySelector('.coachbar')) };
      });
      if (st.txt.includes('剩下的档数自己打')) sawSelfPlayText = true;
      if (st.txt.includes('这一档打完了')) { sawPulledNoGiveUp = true; break; }
      await handleModalsAndBanners(p);
      await sleep(150);
    }
    await p.c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD' });
    check(sawPulledNoGiveUp && !sawSelfPlayText, '第一档没传球就结束时：显示「这一档打完了」，绝不再说「剩下的档数自己打」');

    // 点「下一档」立即进入重练传球（开球提示 + 一键开球），再开球回到传球教学
    await clickText(p, '.coachbar .btn', '下一档');
    await sleep(400);
    await handleModalsAndBanners(p);
    const retryState = await p.eval(() => (document.querySelector('.coachbar') || {}).textContent || '');
    check(retryState.includes('开球'), '没接到后下一档回到「开球」重练提示（配一键开球），不是放养：' + retryState.slice(0, 70));
    await clickText(p, '.coachbar .btn', '立即开球');
    await p.until(() => { const b = document.querySelector('.coachbar'); return b && b.textContent.includes('点一下接球人'); }, 6000);

    // 这次按 1 键（或点推荐目标）练习传球，随后自由推进，验证最多第 2 档进攻后主动把球权交给对方进入防守教学
    await sleep(1500);
    await p.key('1'); // 传给角标 1 的接球人
    const tDefStart = Date.now();
    let reachedDefPick = false, myOffPlaysBeforeDef = -1, offWhenDef = '';
    while (Date.now() - tDefStart < 90000) {
      const st = await p.eval(() => {
        const m = YQ.App._match, c = document.querySelector('.coachbar');
        const myOffPlays = m.records.filter((r) => r.off === 'A').length;
        return { txt: c ? c.textContent : '', off: m.g.off, phase: m.g.phase, myOffPlays, hasDefCard: document.querySelectorAll('.playcard.def:not(.locked)').length };
      });
      if (st.txt.includes('换你防守了') && st.hasDefCard === 1) { reachedDefPick = true; myOffPlaysBeforeDef = st.myOffPlays; offWhenDef = st.off; break; }
      if (st.phase === 'preSnap' && st.off === 'A') {
        // 自由进攻档：点一张传球卡并开球
        await clickText(p, '.playcard:not(.def):not(.locked)', '');
        await clickText(p, '.tray .btn', '开球');
      } else if (st.phase === 'live' && st.off === 'A') {
        // 传球键随机打一个（键 1）或简单带球跑（键盘 d）
        await p.key('1');
      }
      await handleModalsAndBanners(p);
      await sleep(180);
    }
    check(reachedDefPick && offWhenDef === 'B' && myOffPlaysBeforeDef <= 2, `最多 2 档进攻就主动交球权进入防守教学（实际我方进攻档数=${myOffPlaysBeforeDef}，当前球权=${offWhenDef}，已到防守选卡步=${reachedDefPick}）`);
    await p.shot('ts_05_tut_defpick');

    await clickText(p, '.playcard.def', '盯人');
    const gotDefLive = await p.until(() => { const b = document.querySelector('.coachbar'); return b && b.textContent.includes('自动拔旗'); }, 5000);
    check(gotDefLive, '防守步提示追击拔旗与 Q/Tab 换人');
    await sleep(1600);
    await p.shot('ts_06_tut_deflive_guide');

    const errs = p.errors.filter((e) => e.kind !== 'console.warning');
    check(errs.length === 0, '全流程控制台 0 报错（' + errs.length + (errs[0] ? '：' + errs[0].text.slice(0, 200) : '') + '）');
  } catch (err) {
    console.error('测试异常：', err && (err.stack || err.message));
    try { await p.shot('ts_error'); } catch (e) { /* ignore */ }
    fails.push('异常中断：' + (err && err.message));
  } finally { await b.close(); await srv.close(); }
  console.log(`\n合计：通过 ${notes.length}，失败 ${fails.length}`);
  process.exit(fails.length ? 1 : 0);
}
main();
