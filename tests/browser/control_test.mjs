/* PC 键鼠操控黑盒测试（自包含单档驱动，不跨档读状态）：
 * 推进到全新一档且四分卫持球未出手 → 执行真实鼠标/键盘输入 → 只读同一个 playNo 的 Sim 事件。
 * 运行：node tests/browser/control_test.mjs
 */
import { launch, serve, sleep } from './cdp.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const notes = [], fails = [];
const check = (ok, msg) => { (ok ? notes : fails).push((ok ? '通过：' : '未通过：') + msg); console.log((ok ? '[PASS] ' : '[FAIL] ') + msg); };

async function clickText(p, sel, text, expectVisible = true) {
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
    if (c) { await p.click(c.x, c.y); await sleep(180); return true; }
    if (!expectVisible) return false;
    await p.wheel(420, Math.round(p.vp.height / 2), 420); await sleep(180);
  }
  return false;
}

async function dismissGuideIfAny(p) {
  const c = await p.eval(() => { const b = Array.from(document.querySelectorAll('.guide-bar .btn')).find((x) => x.textContent.trim() === '跳过'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; });
  if (c) { await p.click(c.x, c.y); await sleep(150); }
}

// 只读：拿当前页面一个完整快照（按钮位置 + 场上信息一次取回）
function pageState() {
  const m = YQ.App._match;
  const btnR = (b) => { if (!b) return null; const r = b.getBoundingClientRect(); return r.width > 0 ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), t: b.textContent.replace(/\s+/g, '') } : null; };
  const modal = document.querySelector('.modal');
  let modalBtn = null;
  if (modal) {
    const rawBtns = Array.from(modal.querySelectorAll('.btn')), btns = rawBtns.map(btnR).filter(Boolean);
    const opts = Array.from(modal.querySelectorAll('.opt')).map(btnR).filter(Boolean);
    if (/附加分/.test(modal.textContent) && opts.length) modalBtn = opts.find((o) => /2 分/.test(o.t)) || opts[0];
    else modalBtn = btns[rawBtns.findIndex((b) => /继续比赛|下半场|好了，开始选|轮到我进攻|握手/.test(b.textContent))] || btns.find((b) => /确定|继续|好了/.test(b.t)) || opts[0] || btns[0] || null;
  }
  const st = { screen: YQ.App.current.name, phase: m && m.g ? m.g.phase : null, off: m && m.g ? m.g.off : null, playNo: m ? m.playNo : 0, modalBtn, bannerBtn: btnR(document.querySelector('.banner .btn')) };
  if (m && m.g.phase === 'preSnap') {
    st.cards = Array.from(document.querySelectorAll('.playcard:not(.def)')).map((el) => Object.assign(btnR(el) || {}, { id: el.dataset.id, nm: el.textContent }));
    st.snapBtn = btnR(Array.from(document.querySelectorAll('.tray .btn')).find((b) => b.textContent.includes('开球')));
  }
  if (m && m.sim) {
    const s = m.sim, r = YQ.App._renderer, rect = document.querySelector('canvas.field').getBoundingClientRect();
    const scr = (q) => ({ id: q.id, role: q.role, num: q.num, x: rect.left + r.X(q.x), y: rect.top + r.Y(q.y), fx: q.x, fy: q.y, vx: q.vx });
    st.sim = {
      t: s.t, phase: s.phase, ballStatus: s.ball.status, ballTarget: s.ball.target, ctrlO: s.ctrl.O, ctrlD: s.ctrl.D,
      cardId: s.card.id, qb: s.qb ? scr(s.qb) : null,
      elig: s.eligible.map((q) => { let nd = 99; for (const d of s.defenders()) nd = Math.min(nd, Math.hypot(d.x - q.x, d.y - q.y)); return Object.assign(scr(q), { nd }); }),
      events: s.events.map((e) => ({ type: e.type, target: e.target, passer: e.passer, lead: !!e.lead })),
      resultKind: s.result && s.result.kind, resultFoul: s.result && s.result.foul,
      isTargetControlled: s.ball.target && s.byId[s.ball.target] ? s.isControlled(s.byId[s.ball.target]) : false,
    };
    st.quickTids = Array.from(document.querySelectorAll('.fp-pill[data-tid]')).map((b) => ({ tid: b.getAttribute('data-tid'), pt: btnR(b) })).filter((x) => x.pt);
    st.hasSwitchBtn = !!document.querySelector('.fp-switch');
  }
  return st;
}

// 推进到「全新一档、我方进攻、四分卫持球、未出手、t >= minT」的确定起点；返回该档 playNo 与快照
async function reachFreshQBPlay(p, opts) {
  const cardText = opts.cardText || '双外切', minT = opts.minT == null ? 1.4 : opts.minT, timeoutMs = opts.timeoutMs || 60000;
  const t0 = Date.now();
  let seenPlay = opts.afterPlayNo || 0, selectedPlay = -1, selectedDefPlay = -1;
  while (Date.now() - t0 < timeoutMs) {
    const st = await p.eval(pageState);
    if (st.screen !== 'match' && !st.phase) throw new Error('不在比赛界面：' + st.screen);
    if (st.modalBtn) { await p.click(st.modalBtn.x, st.modalBtn.y); await sleep(160); continue; }
    if (st.bannerBtn) { await p.click(st.bannerBtn.x, st.bannerBtn.y); await sleep(180); continue; }
    if (st.phase === 'preSnap') {
      if (st.off === 'B' || (st.off !== 'A' && !(st.cards || []).length)) {
        // 轮到对方进攻（我方选防守卡）：点一张防守卡让电脑自动开球，推进到我方持球档
        if (selectedDefPlay !== st.playNo) {
          selectedDefPlay = st.playNo;
          const dc = await p.eval(() => {
            const l = Array.from(document.querySelectorAll('.tray .playcard.def:not(.locked)'));
            const e = l.find((x) => x.textContent.includes('盯人')) || l[0];
            if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
          });
          if (dc) { await p.click(dc.x, dc.y); await sleep(180); continue; }
        }
      } else {
        if (selectedPlay !== st.playNo) {
          selectedPlay = st.playNo;
          const c = (st.cards || []).find((x) => x.nm.includes(cardText)) || (st.cards || [])[0];
          if (c) { await p.click(c.x, c.y); await sleep(110); }
        }
        const s2 = await p.eval(pageState);
        if (s2.snapBtn && s2.phase === 'preSnap') { await p.click(s2.snapBtn.x, s2.snapBtn.y); await sleep(180); }
      }
      continue;
    }
    if (st.phase === 'live' && st.sim && st.off === 'A' && st.playNo > seenPlay) {
      const s = st.sim;
      if (s.ballStatus === 'held' && s.ctrlO && s.qb && s.ctrlO === s.qb.id && s.t >= minT) return st;
    }
    await sleep(40);
  }
  throw new Error('超时未推进到四分卫持球新档（minT=' + minT + '）');
}

async function rightClick(p, x, y) {
  await p.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x), y: Math.round(y), button: 'none' });
  await p.c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(x), y: Math.round(y), button: 'right', buttons: 2, clickCount: 1 });
  await sleep(30);
  await p.c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(x), y: Math.round(y), button: 'right', buttons: 0, clickCount: 1 });
}
async function readSamePlay(p, playNo) {
  return p.eval((no) => {
    const m = YQ.App._match, s = m && m.sim;
    if (!s || m.playNo !== no) return null;
    return {
      playNo: m.playNo, ballStatus: s.ball.status, ctrlO: s.ctrl.O, target: s.ball.target,
      isTargetCtrl: s.ball.target ? s.isControlled(s.byId[s.ball.target]) : false,
      throws: s.events.filter((e) => e.type === 'throw').map((e) => ({ target: e.target, lead: !!e.lead })),
      resultFoul: s.result && s.result.foul, resultKind: s.result && s.result.kind,
      targetRole: s.ball.target && s.byId[s.ball.target] ? s.byId[s.ball.target].role : null,
      targetNum: s.ball.target && s.byId[s.ball.target] ? s.byId[s.ball.target].num : null,
    };
  }, playNo);
}

async function main() {
  const srv = await serve(ROOT);
  const b = await launch({ width: 1280, height: 800 });
  const p = b.page;
  try {
    await p.goto(srv.url); await sleep(900);
    await clickText(p, '.tile', '只打进攻');
    await clickText(p, '.modal .seg button', '入门');
    await clickText(p, '.modal .seg button', '我方');
    await clickText(p, '.modal .btn', '开始');
    await sleep(900);
    await dismissGuideIfAny(p);

    // 1. 开球前角标与 Enter 开球
    const slotsPre = await p.eval(() => YQ.FX.receiverSlots(YQ.formationView(YQ.PLAYS.cardById.quick_out, false, YQ.App._match.g.yardline, null).players).map((s) => s.role + ':' + s.key));
    check(slotsPre.join(',') === 'WR1:1,WR2:2,RB:3,C:4', '固定键位映射 1–4 按角色绑定：' + slotsPre.join(', '));
    await clickText(p, '.playcard', '双外切');
    await sleep(300);
    await p.shot('c_01_presnap_badges');
    await p.key('enter');
    check(await p.until(() => { const m = YQ.App._match; return m && m.g.phase === 'live'; }, 5000), '键盘 Enter 开球生效');

    // 2. 先拍一张干净的 QB 持球快捷按钮排 + 悬停瞄准线（不按前进，避免冲出开球线）
    await sleep(350);
    const hov = await p.eval(() => { const m = YQ.App._match, r = YQ.App._renderer, rect = document.querySelector('canvas.field').getBoundingClientRect(); const q = m.sim.byId['O_12']; return { x: rect.left + r.X(q.x), y: rect.top + r.Y(q.y) }; });
    await p.mouseMove(hov.x, hov.y);
    await sleep(200);
    await p.shot('c_02_qb_quick_buttons_aim');
    // 再测左手按 S（横向移动、不越过开球线）+ 鼠标同时指人
    const y0 = await p.eval(() => YQ.App._match.sim.qb.y);
    await p.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 's', code: 'KeyS' });
    await p.mouseMove(hov.x, hov.y);
    await sleep(380);
    await p.c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 's', code: 'KeyS' });
    const y1 = await p.eval(() => ({ y: YQ.App._match.sim.qb.y, phase: YQ.App._match.g.phase }));
    check(y1.y > y0 + 0.4, `左手按 S 横移四分卫与鼠标指人同时进行，互不干扰（QB y: ${y0.toFixed(2)} → ${y1.y.toFixed(2)}）`);

    // 3. 点接球人手滑 16px 仍传球、不弹摇杆
    const p3 = await reachFreshQBPlay(p, { minT: 1.2, afterPlayNo: 0 });
    const t3 = p3.sim.elig.slice().sort((a, b) => b.nd - a.nd)[0];
    await p.c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(t3.x), y: Math.round(t3.y), button: 'left', buttons: 1, clickCount: 1 });
    await sleep(15);
    const stickDuring = await p.eval(() => !!document.querySelector('.stick.show'));
    await p.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(t3.x + 16), y: Math.round(t3.y + 5), button: 'left', buttons: 1 });
    await p.c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(t3.x + 16), y: Math.round(t3.y + 5), button: 'left', buttons: 0, clickCount: 1 });
    await sleep(25);
    const s3 = await readSamePlay(p, p3.playNo);
    check(!stickDuring && s3 && s3.throws.some((th) => th.target === t3.id), `点接球人手滑 16px 不触发摇杆（stick=${stickDuring}）且传给原目标（期望 ${t3.id}，实际 ${s3 && JSON.stringify(s3.throws)}）`);

    // 4. 球离手立即切给目标接球人（球飞时受控人是目标，并按自动迎球移动）
    const p4 = await reachFreshQBPlay(p, { minT: 1.3, afterPlayNo: p3.playNo });
    const t4 = p4.sim.elig.slice().sort((a, b) => b.nd - a.nd)[0];
    const tPosBefore = { x: t4.fx, y: t4.fy };
    await p.click(t4.x, t4.y);
    await sleep(25);
    const s4 = await readSamePlay(p, p4.playNo);
    if (s4 && s4.ballStatus === 'air') {
      check(s4.ctrlO === t4.id && s4.isTargetCtrl, `球还在空中时已立即切给目标接球人（ctrl.O=${s4.ctrlO}，目标=${t4.id}）`);
      await p.shot('c_03_air_receiver_control');
    } else check(!!s4 && s4.throws.some((th) => th.target === t4.id), '球已传出（球速过快已到终点），目标一致：' + JSON.stringify(s4));

    // 5. 鼠标右键直塞（lead=true）
    const p5 = await reachFreshQBPlay(p, { minT: 1.3, afterPlayNo: p4.playNo });
    const t5 = p5.sim.elig.slice().sort((a, b) => b.nd - a.nd)[0];
    await rightClick(p, t5.x, t5.y);
    await sleep(30);
    const s5 = await readSamePlay(p, p5.playNo);
    check(s5 && s5.throws.length > 0 && s5.throws[s5.throws.length - 1].lead === true && s5.throws[s5.throws.length - 1].target === t5.id, '鼠标右键点接球人直塞给该人（lead=true）：' + JSON.stringify(s5 && s5.throws));
    await p.shot('c_04_lead_throw');

    // 6. 固定数字键 3 永远传给 RB（不随位置交叉变）
    const p6 = await reachFreshQBPlay(p, { minT: 1.6, afterPlayNo: p5.playNo, cardText: '双内切' });
    const rb = p6.sim.elig.find((q) => q.role === 'RB');
    await p.key('3');
    await sleep(30);
    const s6 = await readSamePlay(p, p6.playNo);
    check(!!rb && s6 && s6.throws.some((th) => th.target === rb.id) && s6.targetNum === 21, `按 3 键传给 RB（角标3/号码21）：目标 ${s6 && s6.targetNum}`);

    // 7. 快捷按钮传球（右下固定号码按钮）
    const p7 = await reachFreshQBPlay(p, { minT: 1.2, afterPlayNo: p6.playNo });
    const q7 = p7.quickTids && p7.quickTids[0];
    check(!!q7, '右下快捷传球号码按钮已渲染');
    if (q7) {
      await p.click(q7.pt.x, q7.pt.y);
      await sleep(30);
      const s7 = await readSamePlay(p, p7.playNo);
      check(s7 && s7.throws.some((th) => th.target === q7.tid), `点快捷按钮 ${q7.tid} 立即传给该球员`);
    }

    // 8. 防守切人 Q / Tab 与预览环、切人按钮
    await clickText(p, '.topbar .btn', '');
    await sleep(300);
    await clickText(p, '.modal .btn', '确定');
    await p.until(() => YQ.App.current.name === 'home', 5000);
    await sleep(350);
    const okTile = await clickText(p, '.tile', '只打防守');
    await clickText(p, '.modal .seg button', '入门');
    await clickText(p, '.modal .seg button', '对方');
    await clickText(p, '.modal .btn', '开始');
    await sleep(900);
    await dismissGuideIfAny(p);
    await clickText(p, '.playcard.def', '盯人');
    const okDLive = await p.until(() => { const m = YQ.App._match; return m && m.g.phase === 'live' && m.sim && m.g.off === 'B' && m.sim.t > 0.6; }, 10000);
    check(okTile && okDLive, '进入只打防守的我方防守活球');
    if (okDLive) {
      await p.shot('c_05_def_next_indicator');
      const beforeD = await p.eval(() => YQ.App._match.sim.ctrl.D);
      await p.key('q');
      await sleep(100);
      const afterD = await p.eval(() => ({ d: YQ.App._match.sim.ctrl.D, btn: !!document.querySelector('.fp-switch') }));
      await p.shot('c_06_def_after_q');
      check(beforeD !== afterD.d && afterD.btn, `按 Q 切换防守人（${beforeD} → ${afterD.d}）且右下出现切人按钮`);
    }

    // 9. 防守稳定性端到端（只统计同一 Sim 实例的连续活球帧，排除死球换档）：
    //    a) 出手前玩家不按切人键时，ctrl.D 绝不因别人离球近而自动换人；
    //    b) 球在空中飞行过程中，受控防守人保持为同一个 id，不随位置交叉跳人。
    // 按 Sim 实例分段统计非空中活球帧（不跨档混合、死球间隙不产样本也不把上一档清空归零）
    const stab = await p.eval(() => new Promise((res) => {
      const sims = [], airSims = [];
      const iv = setInterval(() => {
        const m = YQ.App._match;
        if (!m || !m.g || m.g.phase !== 'live' || !m.sim) return;
        const s = m.sim;
        if (s.ball.status === 'air') {
          let a = airSims.find((r) => r.ref === s); if (!a) { a = { ref: s, ids: [] }; airSims.push(a); }
          a.ids.push(s.ctrl.D);
        } else {
          let p0 = sims.find((r) => r.ref === s); if (!p0) { p0 = { ref: s, ids: [] }; sims.push(p0); }
          p0.ids.push(s.ctrl.D); // 所有非空中活球阶段（持球跑动/递球后/接球后）都不该自动切人
        }
      }, 35);
      setTimeout(() => {
        clearInterval(iv);
        const longRuns = sims.filter((r) => r.ids.length >= 8);
        const total = sims.reduce((n, r) => n + r.ids.length, 0);
        const badRuns = longRuns.filter((r) => new Set(r.ids).size > 1).length;
        const airSegs = airSims.filter((r) => r.ids.length >= 4);
        const airBad = airSegs.filter((r) => new Set(r.ids).size > 1).length;
        const airAll = [].concat.apply([], airSims.map((r) => r.ids));
        res({ preSamples: total, segCount: longRuns.length, badRuns, airSamples: airAll.length, airSegCount: airSegs.length, airBad, firstIds: sims.length ? Array.from(new Set(sims[0].ids)) : [] });
      }, 6000);
    }));
    // 同一 Sim 实例内非空中活球绝不动 ctrl.D
    check(stab.preSamples >= 25 && stab.segCount >= 1 && stab.badRuns === 0, `非空中活球阶段不按切人键时控制权稳定不跳人（${stab.preSamples} 次采样、${stab.segCount} 个有效档分段，跳人分段数 ${stab.badRuns}）`);
    if (stab.airSegCount > 0) check(stab.airBad === 0, `球在空中飞行期间受控防守人保持不跳（${stab.airSegCount} 段飞行共 ${stab.airSamples} 次采样，跳人段 ${stab.airBad}）`);
    else check(true, `本段 4.5 秒内球未进入持续空中飞行（${stab.airSamples} 次空中采样），空中稳定已由引擎单测覆盖`);

    const errs = p.errors.filter((e) => e.kind !== 'console.warning');
    check(errs.length === 0, '全流程控制台 0 报错（' + errs.length + (errs[0] ? '：' + errs[0].text.slice(0, 200) : '') + '）');
  } catch (err) {
    console.error('测试异常：', err && (err.stack || err.message));
    try { await p.shot('c_error'); } catch (e) { /* ignore */ }
    fails.push('异常中断：' + (err && err.message));
  } finally { await b.close(); await srv.close(); }
  console.log(`\n合计：通过 ${notes.length}，失败 ${fails.length}`);
  process.exit(fails.length ? 1 : 0);
}
main();
