/* 浏览器冒烟测试（第二批）：学习页、小裁判、专项训练、情景挑战、教练工具、赛季、同屏双人、各模式、每日挑战、档案设置、图鉴徽章。
 * 共用 smoke.mjs 里的工具（真实点击 / 拖动、只读视图、自动驾驶）。运行方式不变：
 *   node tests/browser/smoke.mjs                      全部
 *   node tests/browser/smoke.mjs --skip-tut -- T8 T10 只跑某几项（预置“教学局已完成”）
 */
export async function register(H) {
  const { p, view, drive, test, shot, check, clickVisible, waitView, throwToOpen, runDir, chaseDir, norm, rnd, sleep, BASE, curScreen } = H;

  // 找一个能点的元素：返回中心点，并说明它有没有被别的东西盖住
  const FIND = (sel, text, index) => {
    const tt = (e) => e.textContent.replace(/\s+/g, '');
    const list = Array.from(document.querySelectorAll(sel)).filter((e) => !e.disabled && (!text || tt(e).includes(text.replace(/\s+/g, ''))));
    const info = (e) => {
      const r = e.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
      const top = y > 0 && y < innerHeight && x > 0 && x < innerWidth ? document.elementFromPoint(x, y) : null;
      const covered = !!(top && top !== e && !e.contains(top));
      let wheel = null, sc = e.parentElement;
      while (sc && sc !== document.body && sc !== document.documentElement) {
        const cs = getComputedStyle(sc);
        if (/(auto|scroll)/.test(cs.overflowY) && sc.scrollHeight > sc.clientHeight + 4) {
          const sr = sc.getBoundingClientRect(), wy = Math.round(sr.top + sr.height * 0.42);
          const dir = (r.bottom > sr.bottom - 8 || (covered && r.top >= sr.top + sr.height * 0.42)) ? 280 : -280;
          wheel = { wx: Math.round(sr.left + sr.width / 2), wy, deltaY: dir };
          break;
        }
        sc = sc.parentElement;
      }
      return { x, y, w: Math.round(r.width), h: Math.round(r.height), n: list.length, covered, wheel, t: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 50) };
    };
    const e = list[index || 0];
    if (!e) return null;
    const a = info(e);
    if (a.covered) { const alt = list.map(info).find((q) => !q.covered && q.y > 0 && q.y < innerHeight - 4); if (alt) return alt; } // 同名元素里先点露在外面的那个
    return a;
  };
  // 一道判罚题：按“要答对 / 要答错”挑一个选项
  const QUIZPICK = (wantRight, k) => {
    const card = Array.from(document.querySelectorAll('.qcard')).find((c) => c.querySelector('.opt'));
    if (!card) return null;
    const btns = Array.from(card.querySelectorAll('.opt')).filter((b) => !b.disabled);
    if (!btns.length) return null;
    let ans = null;
    const pl = card._player;
    if (pl && pl.clip) { const e = (YQ.LEARN.CLIPS[pl.clip.id] || {}).expect; if (e && e.indexOf('foul:') === 0) ans = e.slice(5); }
    else { const st = card.querySelector('.still'); if (st) { const tx = st.textContent; const q = YQ.LEARN.QUIZ.find((x) => x.still && tx.indexOf(x.still) >= 0); if (q) ans = q.answer; } }
    const right = btns.find((b) => (b._id || null) === (ans || null));
    const wrongs = btns.filter((b) => b !== right);
    const b = wantRight ? (right || btns[k % btns.length]) : (wrongs.length ? wrongs[k % wrongs.length] : btns[0]);
    const r = b.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2), top = y > 0 && y < innerHeight ? document.elementFromPoint(x, y) : null;
    return { x, y, covered: !!(top && top !== b && !b.contains(top)), right: !!right, t: b.textContent.trim().slice(0, 40) };
  };
  // 滚到能点为止（真实的滚轮），再真实点击
  const trace = []; // 每次点击都记一笔，测试没过时带出来方便定位
  async function clickWith(find, ...args) {
    const label = String(args[0] || (find === QUIZPICK ? '判罚题选项' : find.name));
    const log = [];
    for (let i = 0; i < 16; i++) {
      const c = await p.eval(find, ...args);
      log.push(JSON.stringify(c));
      if (i === 3) log.shift(); // 只留最近几步
      if (c && !c.covered && (c.w == null || c.w > 0) && (c.h == null || c.h > 0) && c.x > 2 && c.x < p.vp.width - 2 && c.y > 0 && c.y < p.vp.height - 4) { await p.click(c.x, c.y); return c; }
      if (c && (c.w == null || c.w > 0) && (c.y >= p.vp.height - 4 || c.y < 90 || c.covered)) {
        if (c.wheel) await p.wheel(c.wheel.wx, c.wheel.wy, c.wheel.deltaY);
        else await p.wheel(p.vp.width / 2, p.vp.height / 2, c.y >= p.vp.height - 4 ? 280 : -280);
      }
      await sleep(140);
    }
    trace.push('点不到 ' + label + '「' + (args[1] || '') + '」：' + log.join(' › '));
    return false;
  }
  const clickSel = (sel, text, index) => clickWith(FIND, sel, text || '', index || 0);
  // 包一层：没过的时候把最后几次点击的情况写进备注
  const run = (id, name, fn) => test(id, name, async (r) => {
    trace.length = 0;
    try { await fn(r); } finally { if (trace.length) r.notes.push('最后几次点击：' + trace.slice(-6).join(' ｜  ')); }
  });
  const answerQuiz = (wantRight, k) => clickWith(QUIZPICK, !!wantRight, k || 0);

  async function goHome() { await p.goto(BASE); await sleep(500); }
  async function openTile(title) {
    await goHome();
    if (!(await clickSel('.home .tile:not(.cta)', title))) throw new Error('首页找不到「' + title + '」');
    await sleep(500);
  }
  async function exitMatch() {
    await sleep(500);
    await clickSel('.topbar .btn-icon', '', 0); await sleep(300);
    await clickSel('.modal .btn', '确定', 0);
    await waitView(() => (YQ.App.current ? YQ.App.current.name : '') === 'home', 6000, '退出比赛回到首页');
  }
  const inMatch = () => !!YQ.App._match;

  /* ---------- 专项训练：像孩子一样操作（点接球人 / 拖动）把一项训练打完 ---------- */
  async function playDrill(r, tag) {
    let stick = null, thrown = -1, lastRound = -1, liveShot = false;
    const t0 = Date.now();
    const endStick = async () => { if (stick) { await p.mouseUp(stick.x, stick.y); stick = null; } };
    const steer = async (pt, dir, gain) => {
      if (!pt) return;
      const to = { x: pt.x + dir.x * 54, y: pt.y + dir.y * 54 };
      if (!stick) { await p.mouseDown(pt.x, pt.y); stick = to; }
      else if (Math.abs(to.x - stick.x) + Math.abs(to.y - stick.y) > gain) { await p.mouseMove(to.x, to.y); stick = to; }
    };
    while (Date.now() - t0 < 220000) {
      if (await p.eval(() => !!document.querySelector('.modal'))) break;
      const v = await view();
      if (v.errors && v.errors.length) throw new Error('页面报错：' + v.errors.join(' | '));
      const L = v.live, id = v.drill && v.drill.id;
      if (!L) { await endStick(); await sleep(110); continue; }
      if (v.drill.round !== lastRound) { lastRound = v.drill.round; thrown = -1; await endStick(); }
      if (!liveShot && L.t > 0.9) { liveShot = true; r.shots.push(await p.shot(tag + '_live')); }
      if (id === 'qb_read') {
        await endStick();
        if (L.humanO && L.carrier && L.carrier.isQB && L.held && thrown !== lastRound && L.t > 1.3) { thrown = lastRound; await throwToOpen(v); }
      } else if (id === 'wr_route') {
        const me = L.meO;
        if (me) {
          let nd = null, bd = 99;
          for (const q of L.defs) { const dd = Math.hypot(q.x - me.x, q.y - me.y); if (dd < bd) { bd = dd; nd = q; } }
          let vx = 1.6, vy = me.y >= 12.5 ? 1 : -1;
          if (nd && bd < 2.6) { vx = 0.3; vy = me.y - nd.y >= 0 ? 1 : -1; } // 有人贴上来：往离他远的一侧切
          if (L.carrier && L.carrier.id === me.id) { vx = 3; vy = (12.5 - me.y) * 0.15; } // 接到球：往右跑
          await steer(v.stickPt, norm(vx, vy), 10);
        }
      } else if (id === 'rb_move') {
        if (L.humanO && L.carrier && !L.carrier.isQB && !L.carrier.out) await steer(v.stickPt, runDir(L.carrier, L.defs), 6); else await endStick();
      } else {
        const me = L.me, tgt = L.carrier;
        if (me && tgt) await steer(v.stickPt, chaseDir(me, tgt), 6); else await endStick();
      }
      await sleep(90);
    }
    await endStick();
    return lastRound;
  }

  /* ================= T4 规则课 ================= */
  await run('T4', '规则课：看对比 → 你来判 → 上场试', async (r) => {
    await openTile('规则课');
    await sleep(300); await shot(r, 't4_01_lessons');
    const n = await p.eval(() => ({ items: document.querySelectorAll('.page-body .list .item').length, lessons: YQ.LEARN.LESSONS.length }));
    check(r, n.items === n.lessons, '规则课列表（' + n.items + ' 节）');
    await clickSel('.page-body .list .item', '', 0); await sleep(1300);
    check(r, (await p.eval(() => document.querySelectorAll('.pair-tabs button').length)) >= 2, '进入一节课：有“看对比”');
    await shot(r, 't4_02_lesson_legal');
    await clickSel('.pair-tabs button', '✗', 0); await sleep(1700); await shot(r, 't4_03_lesson_foul');
    await clickSel('.btn', '暂停 / 继续'); await sleep(200); await clickSel('.btn', '重播'); await sleep(300);
    let answered = 0;
    for (let i = 0; i < 6; i++) {
      if (!(await p.eval(() => !!document.querySelector('.qcard .opt:not(:disabled)')))) break;
      await sleep(900); // 先看一会儿回放
      const c = await answerQuiz(i % 2 === 0, i);
      if (!c) throw new Error('第 ' + (i + 1) + ' 道判罚题点不了');
      answered++;
      if (i === 0) { await sleep(300); await shot(r, 't4_04_quiz_feedback'); }
      const next = await p.eval(() => { const b = Array.from(document.querySelectorAll('.btn')).find((x) => /下一题|看结果/.test(x.textContent)); return b ? b.textContent.trim() : null; });
      if (!next) throw new Error('答完没有出现“下一题 / 看结果”');
      if (!(await clickSel('.btn', next))) throw new Error('点不了「' + next + '」');
      await sleep(300);
    }
    await shot(r, 't4_05_lesson_result');
    const rec = await p.eval(() => Object.keys(YQ.App.store.get().lessons));
    check(r, answered === 3 && rec.length === 1, '三道题答完，这一课记进档案（答了 ' + answered + ' 道）');
    if (!(await clickSel('.btn', '上场试'))) throw new Error('没有“上场试”按钮');
    await waitView(inMatch, 6000, '进入情景');
    await sleep(400); await shot(r, 't4_06_scenario_intro');
    await clickSel('.modal .btn', '开始', 0);
    if (await clickSel('.statusbar .btn', '提示', 0)) { await sleep(250); await shot(r, 't4_07_scenario_hint'); }
    await drive(r, { maxMs: 240000, until: (x) => !!x.modal && /挑战成功|没成/.test(x.modal.text) });
    await sleep(300);
    const v = await view();
    await shot(r, 't4_08_scenario_result');
    check(r, !!v.modal && /挑战成功|没成/.test(v.modal.text), '情景有结论');
    await clickSel('.modal .btn', '返回情景列表', 0); await sleep(400);
    check(r, (await curScreen()) === 'learn', '回到情景列表');
  });

  /* ================= T5 小裁判 ================= */
  await run('T5', '小裁判：一轮 10 道判罚题', async (r) => {
    await openTile('小裁判');
    await waitView(() => document.querySelectorAll('.qcard .opt').length >= 3, 6000, '第一道判罚题');
    await sleep(1200); await shot(r, 't5_01_question');
    let n = 0, lastBtn = '';
    for (; n < 12; n++) {
      if (!(await answerQuiz(n % 3 !== 2, n))) throw new Error('第 ' + (n + 1) + ' 题点不了');
      if (n === 0) { await sleep(300); await shot(r, 't5_02_answered'); }
      lastBtn = await p.eval(() => { const b = Array.from(document.querySelectorAll('.btn')).find((x) => /下一题|看成绩/.test(x.textContent)); return b ? b.textContent.trim() : ''; });
      if (!lastBtn) throw new Error('第 ' + (n + 1) + ' 题答完没有出现“下一题 / 看成绩”');
      if (!(await clickSel('.btn', lastBtn, 0))) throw new Error('点不了「' + lastBtn + '」');
      await sleep(500);
      if (lastBtn === '看成绩') break;
    }
    await shot(r, 't5_03_result');
    check(r, n === 9, '一轮正好 10 题（实际 ' + (n + 1) + '）');
    const st = await p.eval(() => ({ best: YQ.App.store.get().refBest || 0, refs: YQ.App.store.get().stats.refs || 0 }));
    check(r, st.refs >= 10 && st.best >= 1, '裁判成绩记进档案（本轮答对 ' + st.best + '）');
    await clickSel('.btn', '去上规则课', 0); await sleep(400);
    check(r, (await p.eval(() => document.querySelectorAll('.page-body .list .item').length)) >= 8, '“去上规则课”回到规则课列表');
  });

  /* ================= T6 专项训练 ================= */
  await run('T6', '专项训练：五个单项各打完一轮', async (r) => {
    const info = JSON.parse(await p.eval(() => JSON.stringify(YQ.LEARN.DRILLS.map((d) => [d.id, d.rounds]))));
    for (let i = 0; i < info.length; i++) {
      await openTile('专项训练');
      if (i === 0) { await sleep(300); await shot(r, 't6_01_menu'); }
      await clickSel('.page-body .list .item', '', i);
      await waitView(() => !!document.querySelector('.drill-hud'), 5000, '进入训练');
      if (i === 0) { await sleep(500); await shot(r, 't6_02_drill_start'); }
      const rounds = await playDrill(r, 't6_' + info[i][0]);
      await sleep(300);
      const v = await view();
      check(r, !!v.modal && rounds === info[i][1], info[i][0] + '：打完 ' + rounds + '/' + info[i][1] + ' 次并结算');
      if (i === 0) await shot(r, 't6_03_drill_result');
      await clickSel('.modal .btn', '返回列表', 0); await sleep(400);
    }
    const dr = await p.eval(() => Object.keys(YQ.App.store.get().drills).length);
    check(r, dr === 5, '五项训练的成绩都记进档案（' + dr + ' 项）');
  });

  /* ================= T7 情景挑战 ================= */
  await run('T7', '情景挑战：列表、提示、结算', async (r) => {
    await openTile('情景挑战'); await sleep(300); await shot(r, 't7_01_list');
    const n = await p.eval(() => document.querySelectorAll('.page-body .grid .item').length);
    check(r, n >= 20, '情景列表（' + n + ' 个）');
    await clickSel('.page-body .grid .item', '', n - 1); // 防守类的最后一个
    await waitView(() => { const md = document.querySelector('.modal'); return !!md && /情景/.test(md.textContent); }, 6000, '情景说明');
    await sleep(300); await shot(r, 't7_02_intro');
    await clickSel('.modal .btn', '开始', 0);
    if (await clickSel('.statusbar .btn', '提示', 0)) { await sleep(250); await shot(r, 't7_03_hint'); }
    await drive(r, { maxMs: 240000, until: (x) => !!x.modal && /挑战成功|没成/.test(x.modal.text) });
    await sleep(300);
    const v = await view();
    await shot(r, 't7_04_result');
    check(r, !!v.modal && /挑战成功|没成/.test(v.modal.text), '情景有结论');
    const rec = await p.eval(() => YQ.App.store.get().scenarios[YQ.App.params.scenario.id]);
    check(r, rec === 'ok' || rec === 'fail', '情景结果记进档案（' + rec + '）');
    await clickSel('.modal .btn', '返回情景列表', 0); await sleep(400);
    check(r, (await curScreen()) === 'learn', '回到情景列表');
  });

  /* ================= T8 教练工具 ================= */
  await run('T8', '教练工具：战术板、口令码、掌握度、场地练习', async (r) => {
    await openTile('战术板'); await sleep(700);
    let v = await view();
    check(r, !!v.board && v.board.players.length === 5, '战术板画出 5 个进攻队员');
    await shot(r, 't8_01_board');
    const P1 = v.board.players.find((q) => q.role === 'WR1'), P2 = v.board.players.find((q) => q.role === 'WR2'), s = v.board.s;
    await p.drag(P1.x, P1.y, P1.x + 10 * s, P1.y, 700);
    v = await view();
    const rt = JSON.parse(v.board.routes);
    check(r, !!rt.WR1 && rt.WR1.length >= 3, '从接球人身上拖动画出路线（' + (rt.WR1 ? rt.WR1.length : 0) + ' 个点）');
    await shot(r, 't8_02_route_drawn');
    await clickSel('.board-tools .btn', '挪站位', 0); await p.drag(P2.x, P2.y, P2.x, P2.y + 1.6 * s, 400);
    v = await view();
    check(r, !!JSON.parse(v.board.slots).WR2, '“挪站位”能拖动队员');
    await clickSel('.board-tools .btn', '左右镜像', 0); v = await view();
    check(r, v.board.mirror === true, '左右镜像');
    await clickSel('.board-tools .btn', '左右镜像', 0);
    await clickSel('.board-tools .btn', '清空路线', 0); v = await view();
    check(r, v.board.routes === '{}', '清空路线');
    await clickSel('.board-tools .btn', '画路线', 0); await p.drag(P1.x, P1.y, P1.x + 12 * s, P1.y - 2 * s, 700);
    v = await view();
    check(r, !!JSON.parse(v.board.routes).WR1, '切回“画路线”后能重新画');
    await clickSel('.btn', '让电脑打一遍', 0); await sleep(2600); await shot(r, 't8_03_arena');
    await clickSel('.modal .btn', '对「区域」打', 0); await sleep(2000);
    await clickSel('.modal .btn', '关闭', 0); await sleep(300);
    p.dialogTexts = ['测试战术']; // 接下来弹出的起名字对话框
    await clickSel('.btn', '存进战术册', 0); await sleep(500);
    const saved = await p.eval(() => ({ n: (YQ.App.store.get().customPlays || []).length, card: !!YQ.PLAYS.cards.find((c) => c.name === '测试战术') }));
    check(r, saved.n === 1 && saved.card, '自定义战术存进战术册');
    await clickSel('.btn', '口令与口令码', 0); await sleep(400);
    const cc = await p.eval(() => { const ta = document.querySelector('.modal textarea.code'); const pn = document.querySelector('.modal .panel'); return { code: ta ? ta.value : null, say: pn ? pn.textContent.replace(/\s+/g, ' ').slice(0, 90) : '' }; });
    await shot(r, 't8_04_call_code');
    check(r, !!cc.code && /^YQP1-/.test(cc.code) && cc.say.length > 14, '生成口令和口令码：' + cc.say);
    await clickSel('.modal .btn', '关闭', 0); await sleep(300);
    await clickSel('.page-top .seg button', '口令码', 0); await sleep(500); await shot(r, 't8_05_code_view');
    await clickSel('.playsheet .playcard', '纵深', 0); await sleep(300);
    const c2 = await p.eval(() => document.querySelectorAll('.panel textarea.code')[0].value);
    check(r, /^YQP1-/.test(c2) && c2.length > 12, '选一张战术卡就生成口令码：' + c2);
    if (!(await clickSel('.panel.orange textarea.code', '', 0))) throw new Error('找不到导入框');
    await p.type('YQP1-abc');
    await clickSel('.btn', '导入到战术册', 0); await sleep(150); await shot(r, 't8_06_code_bad');
    v = await view();
    check(r, !!v.toasts && v.toasts.some((x) => /口令码不对/.test(x)), '错的口令码会被拒绝');
    await clickSel('.panel.orange textarea.code', '', 0); await p.hotkey('a', 'ctrl'); await p.type(cc.code.toUpperCase()); // 故意全用大写
    p.dialogTexts = ['口令导入'];
    await clickSel('.btn', '导入到战术册', 0); await sleep(700);
    const imp = await p.eval(() => ({ n: (YQ.App.store.get().customPlays || []).length, card: !!YQ.PLAYS.cards.find((c) => c.name === '口令导入'), screen: YQ.App.current.name }));
    check(r, imp.n === 2 && imp.card && imp.screen === 'coach', '大写的口令码也能导入（战术册里现在 ' + imp.n + ' 个自定义战术）');
    await clickSel('.page-top .seg button', '掌握度', 0); await sleep(400); await shot(r, 't8_07_mastery');
    const tb = await p.eval(() => ({ tr: document.querySelectorAll('.table tr').length, codex: YQ.LEARN.CODEX.length }));
    check(r, tb.tr === tb.codex + 1, '掌握度表每条规则一行（' + tb.tr + ' 行）');
    await clickSel('.page-top .seg button', '场地练习', 0); await sleep(300); await shot(r, 't8_08_field_drills');
    const it = await p.eval(() => document.querySelectorAll('.page-body .list .item').length);
    check(r, it === 8, '每节课对应一个场上练习（' + it + ' 条）');
  });

  /* ================= T9 赛季 ================= */
  await run('T9', '赛季：开始 → 打一轮 → 积分榜更新 → 重新开始', async (r) => {
    await openTile('赛季'); await sleep(300); await shot(r, 't9_01_start');
    await clickSel('.btn', '开始新赛季', 0); await sleep(500); await shot(r, 't9_02_table');
    const t0 = await p.eval(() => ({ tr: document.querySelectorAll('.table tr').length, fx: document.querySelectorAll('.fixture').length }));
    check(r, t0.tr === 5 && t0.fx === 6, '四队积分榜 + 六场赛程');
    await clickSel('.btn', '开打', 0);
    await waitView(inMatch, 6000, '进入赛季比赛');
    await drive(r, { maxMs: 480000, ref: 'right', shots: { 进攻选卡: 't9_03_season_pick' } });
    await sleep(400); await shot(r, 't9_04_report');
    await clickVisible('.modal .btn', '继续'); await sleep(600);
    check(r, (await curScreen()) === 'season', '点“继续”回到赛季页');
    await shot(r, 't9_05_after_round');
    const sea = await p.eval(() => { const s = YQ.App.store.get().season; return { round: s.round, results: s.results.length, plays: s.results.map((x) => x.hs + ':' + x.as).join(' ') }; });
    check(r, sea.round === 1 && sea.results === 2, '这一轮两场都有结果、进入下一轮（' + sea.plays + '）');
    await clickSel('.btn', '重新开始赛季', 0); await sleep(300); await clickSel('.modal .btn', '确定', 0); await sleep(400);
    const sea2 = await p.eval(() => { const s = YQ.App.store.get().season; return { round: s.round, results: s.results.length }; });
    check(r, sea2.round === 0 && sea2.results === 0, '确认“重新开始”后赛季清零');
  });

  /* ================= T10 同屏双人 ================= */
  await run('T10', '同屏双人：交接设备、双方各选战术、开球', async (r) => {
    await openTile('同屏双人'); await sleep(300); await clickSel('.modal .btn', '开始', 0);
    await waitView(inMatch, 6000, '进入同屏双人');
    await drive(r, { maxMs: 150000, shots: { 交接: 't10_01_handover', 交给防守方: 't10_02_offense_picked', 交回进攻方: 't10_03_defense_picked', 场上: 't10_04_live' }, until: (x) => x.playNo >= 4 && x.phase === 'preSnap' && !x.modal });
    const st = await p.eval(() => YQ.App._match.playNo);
    check(r, st >= 4, '同屏双人打了 4 档以上（这一场打了 ' + st + ' 档）');
    await shot(r, 't10_05_after4');
    await exitMatch();
  });

  /* ================= T11 只打进攻 / 只打防守 / 教练模式 ================= */
  await run('T11', '只打进攻 / 只打防守 / 教练模式', async (r) => {
    const seen = { O: false, D: false, who: {}, nA: 0, nB: 0, cur: null, ids: new Set() };
    const watch = (x) => {
      for (const c of x.cards || []) seen.ids.add(c.id);
      if (!x.live) { seen.cur = null; return; }
      if (seen.cur !== 'P' + x.playNo) { seen.cur = 'P' + x.playNo; if (x.off === 'A') seen.nA++; else seen.nB++; } // 我拿球 / 对方拿球 各打了多少档
      if (x.live.humanO) seen.O = true;
      if (x.live.humanD) seen.D = true;
      seen.who[x.off + '拿球'] = (x.ctl || []).join('/');
    };
    const reset = () => { seen.O = seen.D = false; seen.nA = seen.nB = 0; seen.cur = null; };
    if (!(await p.eval(() => (YQ.App.store.get().customPlays || []).length))) { // 单独跑 T11 时战术册是空的：先存一个自定义战术
      await openTile('战术板'); await sleep(700);
      const bv = await view(); const q = bv.board.players.find((z) => z.role === 'WR1');
      await p.drag(q.x, q.y, q.x + 10 * bv.board.s, q.y, 700);
      p.dialogTexts = ['模式测试战术'];
      await clickSel('.btn', '存进战术册', 0); await sleep(500);
      check(r, (await p.eval(() => (YQ.App.store.get().customPlays || []).length)) === 1, '先在战术板存一个自定义战术');
      await goHome();
    }
    // 截一张“自定义战术排最前面”的选战术画面
    await clickSel('.cta', '', 0); await clickSel('.modal .btn', '开始', 0);
    await waitView(inMatch, 6000, '进入快速比赛看选战术'); await sleep(900);
    await shot(r, 't11_00_custom_first');
    await exitMatch();
    await openTile('只打进攻'); await clickSel('.modal .btn', '开始', 0);
    await waitView(inMatch, 6000, '进入只打进攻');
    await drive(r, { maxMs: 240000, shots: { 进攻选卡: 't11_01_offense_pick' }, on: watch, until: (x) => seen.O && seen.nA >= 4 && seen.nB >= 2 && x.phase === 'preSnap' && x.off === 'A' && (x.cards || []).length > 0 });
    check(r, seen.O && !seen.D && seen.nA >= 4 && seen.nB >= 2, '只打进攻：我进攻时自己操作（' + seen.nA + ' 档），防守交给电脑（' + seen.nB + ' 档）' + JSON.stringify(seen.who));
    const allIds = await p.eval(() => Array.from(document.querySelectorAll('.tray .playcard')).map((c) => c.dataset.id));
    check(r, allIds.some((x) => /^c_/.test(x)) && /^c_/.test(allIds[0] || ''), '战术册里的自定义战术排在选战术的卡最前面（共 ' + allIds.length + ' 张：' + allIds.slice(0, 3).join(', ') + '…）');
    await exitMatch();
    await openTile('只打防守'); await clickSel('.modal .btn', '开始', 0);
    await waitView(inMatch, 6000, '进入只打防守');
    reset();
    await drive(r, { maxMs: 240000, shots: { 防守选卡: 't11_02_defense_pick' }, on: watch, until: (x) => seen.D && seen.nB >= 4 && seen.nA >= 2 && x.phase === 'preSnap' });
    check(r, seen.D && !seen.O && seen.nB >= 4 && seen.nA >= 2, '只打防守：对方进攻时自己操作（' + seen.nB + ' 档），轮到我进攻交给电脑（' + seen.nA + ' 档）' + JSON.stringify(seen.who));
    await exitMatch();
    await openTile('教练模式'); await clickSel('.modal .btn', '开始', 0);
    await waitView(inMatch, 6000, '进入教练模式');
    reset();
    await drive(r, { maxMs: 150000, shots: { 进攻选卡: 't11_03_coach_pick' }, on: watch, until: (x) => x.playNo >= 5 && x.phase === 'preSnap' });
    check(r, !seen.O && !seen.D, '教练模式：只叫战术，不操作队员');
    await exitMatch();
  });

  /* ================= T12 每日挑战 + 挑战码与备份 ================= */
  await run('T12', '每日挑战 + 挑战码与备份', async (r) => {
    await openTile('每日挑战');
    await waitView(inMatch, 6000, '进入每日挑战');
    await drive(r, { maxMs: 360000, ref: 'right' });
    await sleep(300); await clickVisible('.modal .btn', '继续'); await sleep(500);
    let v = await view();
    check(r, !!v.modal && /每日挑战完成/.test(v.modal.text), '每日挑战结算');
    await shot(r, 't12_01_daily_result');
    const code = await p.eval(() => { const ta = document.querySelector('.modal textarea.code'); return ta ? ta.value : ''; });
    check(r, /^YQC1\./.test(code), '生成挑战码');
    await clickSel('.modal .btn', '回到首页', 0); await sleep(400);
    check(r, (await curScreen()) === 'home', '回到首页');
    await shot(r, 't12_02_home_daily_done');
    await clickSel('.home .foot .btn', '', 0); await sleep(300); await shot(r, 't12_03_codes');
    if (!(await clickSel('.modal textarea.code', '', 0))) throw new Error('找不到输入框');
    await p.type('随便写的');
    await clickSel('.modal .btn', '识别', 0); await sleep(150); await shot(r, 't12_04_codes_unknown');
    v = await view();
    check(r, !!v.toasts && v.toasts.some((x) => /没认出来/.test(x)), '认不出的码会提示该怎么写');
    const backup = await p.eval(() => { const ta = Array.from(document.querySelectorAll('.modal textarea.code')).filter((x) => x.readOnly); return ta.length ? ta[0].value : ''; });
    check(r, /^YQSVE1\./.test(backup) && backup.length > 60, '导出备份码（' + backup.length + ' 字）');
    await clickSel('.modal textarea.code', '', 0); await p.hotkey('a', 'ctrl'); await p.type(backup);
    await clickSel('.modal .btn', '识别', 0); await sleep(500);
    v = await view();
    check(r, !!v.toasts && v.toasts.some((x) => /备份已恢复/.test(x)) && !v.modal, '自己的备份码能恢复');
    // 挑战码：大家打同一场
    await clickSel('.home .foot .btn', '', 0); await sleep(300);
    await clickSel('.modal textarea.code', '', 0); await p.type('YQC1.bad');
    await clickSel('.modal .btn', '识别', 0); await sleep(200);
    v = await view();
    check(r, !!v.toasts && v.toasts.some((x) => /挑战码不对/.test(x)), '坏的挑战码会被拒绝');
    await clickSel('.modal textarea.code', '', 0); await p.hotkey('a', 'ctrl'); await p.type(code);
    await clickSel('.modal .btn', '识别', 0);
    await waitView(inMatch, 6000, '用挑战码再打同一场');
    await sleep(600); await shot(r, 't12_05_daily_from_code');
    await exitMatch();
    // 口令码也能从这里进
    await clickSel('.home .foot .btn', '', 0); await sleep(300);
    await clickSel('.modal textarea.code', '', 0); await p.type('YQP1-S0P');
    await clickSel('.modal .btn', '识别', 0); await sleep(600);
    const imp = await p.eval(() => ({ screen: YQ.App.current.name, filled: (document.querySelector('.panel.orange textarea.code') || {}).value || '' }));
    check(r, imp.screen === 'coach' && imp.filled === 'YQP1-S0P', '粘贴口令码会跳到口令码页并填好');
  });

  /* ================= T13 队员档案与设置 ================= */
  await run('T13', '队员档案与设置', async (r) => {
    await goHome();
    const before = await p.eval(() => ({ n: YQ.App.store.data.profiles.length, id: YQ.App.store.data.currentId }));
    await clickSel('.profile-chip', '', 0); await sleep(300); await shot(r, 't13_01_profiles');
    await clickSel('#np-name', '', 0); await p.type('小明');
    await clickSel('.modal .btn', '新建档案', 0); await sleep(500);
    const now = await p.eval(() => ({ n: YQ.App.store.data.profiles.length, name: YQ.App.store.get().name }));
    check(r, now.n === before.n + 1 && now.name === '小明', '新建队员档案并切换过去');
    const cta = await p.eval(() => { const c = document.querySelector('.cta'); return c ? c.textContent : ''; });
    check(r, cta.indexOf('教学局') >= 0, '新队员从「教学局」开始');
    await shot(r, 't13_02_new_profile');
    const rowBtn = (name, label) => {
      const row = Array.from(document.querySelectorAll('.modal .item')).find((x) => x.querySelector('.t') && x.querySelector('.t').firstChild && x.querySelector('.t').firstChild.textContent === name);
      const b = row && Array.from(row.querySelectorAll('.btn')).find((x) => x.textContent.trim() === label);
      if (!b) return null;
      const rc = b.getBoundingClientRect(), x = Math.round(rc.left + rc.width / 2), y = Math.round(rc.top + rc.height / 2), top = document.elementFromPoint(x, y);
      return { x, y, w: Math.round(rc.width), h: Math.round(rc.height), covered: !(top === b || b.contains(top)) };
    };
    await clickSel('.profile-chip', '', 0); await sleep(300);
    p.dialogTexts = ['小明二号'];
    await clickWith(rowBtn, '小明', '改名'); await sleep(500);
    const renamed = await p.eval(() => YQ.App.store.get().name);
    check(r, renamed === '小明二号', '改名生效（' + renamed + '）');
    await clickSel('.profile-chip', '', 0); await sleep(300);
    await clickWith(rowBtn, '小明二号', '删除'); await sleep(300); await shot(r, 't13_03_delete_confirm');
    await clickSel('.modal .btn', '确定', 0); await sleep(400);
    const after = await p.eval(() => ({ n: YQ.App.store.data.profiles.length, id: YQ.App.store.data.currentId }));
    check(r, after.n === before.n && after.id === before.id, '删除档案后回到原来的队员');
    await clickSel('.home-head .btn-icon', '', 0); await sleep(300); await shot(r, 't13_04_settings');
    const s0 = await p.eval(() => ({ sound: YQ.App.settings.sound, classroom: YQ.App.settings.classroom }));
    await clickSel('.modal label.switch', '课堂模式', 0); await clickSel('.modal label.switch', '音效', 0);
    const s1 = await p.eval(() => ({ sound: YQ.App.settings.sound, classroom: YQ.App.settings.classroom, saved: (JSON.parse(localStorage.getItem('yaoqi_xiaojiang_v1') || '{}').settings || {}).classroom }));
    check(r, s1.sound !== s0.sound && s1.classroom !== s0.classroom && s1.saved === true, '设置开关即时生效并存下来');
    await clickSel('.modal .btn', '完成', 0); await sleep(500);
    await shot(r, 't13_05_classroom_mode');
    await clickSel('.home-head .btn-icon', '', 0); await sleep(300);
    await clickSel('.modal label.switch', '课堂模式', 0); await clickSel('.modal label.switch', '音效', 0); await clickSel('.modal .btn', '完成', 0); await sleep(300);
  });

  /* ================= T14 规则图鉴与徽章 ================= */
  await run('T14', '规则图鉴与徽章', async (r) => {
    await openTile('规则图鉴'); await sleep(300); await shot(r, 't14_01_codex');
    const n = await p.eval(() => ({ cards: document.querySelectorAll('.codex-card').length, codex: YQ.LEARN.CODEX.length, core: YQ.LEARN.CODEX.filter((c) => c.teach === 'core').length }));
    check(r, n.cards === n.codex, '规则图鉴 ' + n.codex + ' 条（画出 ' + n.cards + ' 张）');
    await clickSel('.page-body .seg button', '必学', 0); await sleep(200);
    const nc = await p.eval(() => document.querySelectorAll('.codex-card').length);
    check(r, nc === n.core, '筛选“必学”后剩 ' + nc + ' 条');
    await clickSel('.codex-card', '', 0); await sleep(400); await shot(r, 't14_02_entry');
    if (await clickSel('.modal .btn', '看判罚片段', 0)) { await sleep(1800); await shot(r, 't14_03_clip'); await clickSel('.modal .btn', '关闭', 0); await sleep(300); }
    await clickSel('.modal .btn', '关闭', 0); await sleep(300);
    await clickSel('.page-top .btn-icon', '', 0); await sleep(300);
    await clickSel('.home .tile:not(.cta)', '徽章', 0); await sleep(400); await shot(r, 't14_04_badges');
    const nb = await p.eval(() => ({ all: document.querySelectorAll('.badge').length, screen: YQ.App.current.name, got: document.querySelectorAll('.badge:not(.locked)').length, total: YQ.SEASON.BADGES.length }));
    check(r, nb.all === nb.total, '徽章墙 ' + nb.total + ' 枚，已获得 ' + nb.got + ' 枚（页面 ' + nb.screen + ' 上有 ' + nb.all + ' 个）');
  });
}
