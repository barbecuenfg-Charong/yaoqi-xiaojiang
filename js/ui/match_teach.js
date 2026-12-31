/* 腰旗小将 · 比赛界面（二）：裁判时刻、常规对话框、同屏双人交接、教学局、情景挑战
 * 裁判时刻：比赛里真吹了哨 → 回放 → 玩家当裁判选判罚 → 规则卡。答对答错都记进规则图鉴的掌握度。
 */
(function () {
  const YQ = window.YQ;
  const U = YQ.Util, R = YQ.RULES, P = YQ.PLAYS, L = YQ.LEARN, App = YQ.App;
  const F = R.FOULS, UI = YQ.UI, M = YQ.MatchUI;
  const MY = 'A';

  // 弹层打开期间，结果卡不自动进入下一档
  function open(ctx, opt) {
    ctx.S.blocked++;
    return YQ.modal(Object.assign({ onClose: () => { ctx.S.blocked = Math.max(0, ctx.S.blocked - 1); } }, opt));
  }
  M.award = function (id) {
    const b = YQ.SEASON.badgeById[id];
    if (!b) return false;
    if (App.store.award(id)) { YQ.sfx('ding'); YQ.toast('🏅 获得徽章：' + b.name, 'good', 3200); return true; }
    return false;
  };
  // 规则类徽章：看图鉴掌握度
  M.checkBadges = function (ctx) {
    const st = ctx.st;
    for (const rule of Object.keys(YQ.SEASON.RULE_BADGE)) {
      const badge = YQ.SEASON.RULE_BADGE[rule];
      if (st.mastery(rule) >= (badge === 'b_rule_flag' ? 3 : 4)) M.award(badge);
    }
    const p = st.get();
    const core = Object.keys(F).filter((id) => F[id].teach === 'core');
    if (core.every((id) => st.mastery(id) >= 2)) M.award('b_allrules');
    if (p.refBest >= 6) M.award('b_ref1');
    if (p.refBest >= 8) M.award('b_ref2');
    if (p.refBest >= 10) M.award('b_ref3');
  };

  // 弹层从页面上消失时收尾（停掉里面的回放）
  M.onModalGone = function (md, fn) {
    const host = document.getElementById('modal-root');
    const obs = new MutationObserver(() => {
      if (!host.contains(md.el)) { obs.disconnect(); fn(); }
    });
    obs.observe(host, { childList: true });
  };

  /* ---------- 裁判时刻 ---------- */
  M.refMoment = function (ctx, e) {
    const m = ctx.m, st = ctx.st, set = ctx.settings;
    const g = m.g, offTeam = g.off === MY ? ctx.myTeam : ctx.opp, defTeam = g.off === MY ? ctx.opp : ctx.myTeam;
    const md = open(ctx, { title: '裁判时刻', sub: '哨响了！先看回放，你来当裁判：这一下该怎么判？', wide: true });
    const whistle = YQ.h('div', { class: 'whistle' }, YQ.icon('whistle'), YQ.h('span', null, '哨响！'));
    const wrap = YQ.h('div', { class: 'clipwrap' }, YQ.h('canvas'), YQ.h('div', { class: 'tag' }, '回放'), whistle);
    const fb = YQ.h('div', { class: 'stack' });
    const optsEl = YQ.h('div', { class: 'opts' });
    md.body.append(wrap, fb, optsEl);
    const cp = new YQ.ClipPlayer(wrap.querySelector('canvas'), { colO: offTeam.color, colD: defTeam.color, nameO: offTeam.name, nameD: defTeam.name, loop: true });
    cp.setBadge(whistle);
    cp.loadHistory(YQ.metaFromSim(m.lastSim));
    M.onModalGone(md, () => cp.destroy());
    let answered = false;
    const btns = e.options.map((o) => {
      const b = YQ.h('button', { class: 'opt', type: 'button' }, YQ.icon('whistle'), o.label);
      b._id = o.id;
      b.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        const ok = b._id === e.foul;
        st.markQuiz(e.foul, ok);
        st.update((p) => { p.stats.refs++; if (ok) p.stats.refsOk++; });
        YQ.sfx(ok ? 'ding' : 'bad');
        if (!ok) YQ.vibrate(80);
        for (const x of btns) {
          x.disabled = true;
          if (x._id === e.foul) x.classList.add('correct'); else if (x === b) x.classList.add('wrong'); else x.classList.add('dim');
        }
        fb.append(YQ.h('div', { class: 'panel ' + (ok ? 'teal' : 'orange') }, YQ.h('b', null, ok ? '判对了！' : '正确答案是「' + F[e.foul].name + '」')));
        const rc = UI.ruleCard(e.foul, { source: !!set.classroom });
        if (rc) fb.append(rc);
        if (set.voice) YQ.audio.speak((ok ? '判对了。' : '再想想。') + F[e.foul].name + '。' + F[e.foul].summary);
        M.checkBadges(ctx);
        md.setActions([{ label: '继续比赛', cls: 'btn-primary', icon: 'next', onClick: (mm) => { mm.close(); m.answerRef(b._id); } }]);
        md.body.scrollTop = md.body.scrollHeight; // 滚到下面的判罚说明
      });
      return b;
    });
    optsEl.append(...btns);
  };

  /* ---------- 常规对话框 ---------- */
  M.tryChoice = function (ctx, e) {
    const m = ctx.m;
    const suggest = m.autoTry(e.team);
    const md = open(ctx, { title: '达阵！打几分附加分？', sub: '1 分：在对方 5 码线开球（无跑区，只能传） · 2 分：在对方 10 码线开球', closable: false });
    const mk = (pts, desc) => YQ.h('button', { class: 'opt', type: 'button', onclick: () => { md.close(); m.chooseTry(pts); } },
      pts === suggest ? YQ.h('span', { class: 'chip flag' }, '建议') : null, YQ.h('span', { style: { fontSize: '1.6em' } }, pts + ' 分'), YQ.h('small', null, desc));
    md.body.append(YQ.h('div', { class: 'big-choice' }, mk(1, '离达阵近，成功率高'), mk(2, '更难，但一分顶两分')));
  };
  M.halftime = function (ctx, e) {
    const m = ctx.m, s = m.stats;
    const md = open(ctx, { title: '半场结束', sub: '下半场由上半场没先进攻的队开球', actions: [{ label: '下半场开始', cls: 'btn-primary', icon: 'play' }] });
    const a = ctx.myTeam.name, b = ctx.opp.name;
    md.body.append(YQ.h('div', { class: 'panel navy', style: { textAlign: 'center' } },
      YQ.h('div', { style: { display: 'flex', justifyContent: 'center', alignItems: 'baseline', gap: '0.8em', fontSize: '1.5rem', fontFamily: 'var(--font-display)' } }, a, YQ.h('b', { style: { fontSize: '1.9rem', padding: '0 0.25em' } }, e.scores.A + ' : ' + e.scores.B), b)),
      YQ.h('table', { class: 'table' }, YQ.h('tr', null, YQ.h('th'), YQ.h('th', null, a), YQ.h('th', null, b)),
        YQ.h('tr', null, YQ.h('td', null, '达阵'), YQ.h('td', null, s.A.td), YQ.h('td', null, s.B.td)),
        YQ.h('tr', null, YQ.h('td', null, '传球码'), YQ.h('td', null, Math.round(s.A.passYds)), YQ.h('td', null, Math.round(s.B.passYds))),
        YQ.h('tr', null, YQ.h('td', null, '拔旗'), YQ.h('td', null, s.A.pulls), YQ.h('td', null, s.B.pulls)),
        YQ.h('tr', null, YQ.h('td', null, '犯规'), YQ.h('td', null, s.A.fouls), YQ.h('td', null, s.B.fouls))));
    if (ctx.S.tut && !ctx.S.tut.done) YQ.MatchUI.tutSkip(ctx, true);
  };
  M.otChoice = function (ctx, e) {
    const m = ctx.m;
    const md = open(ctx, { title: '平局！进入加时', sub: '猜硬币你赢了——每队从中场打一轮，得分多的赢。加时没有暂停。', closable: false });
    md.body.append(YQ.h('div', { class: 'big-choice' },
      YQ.h('button', { class: 'opt', type: 'button', onclick: () => { md.close(); m.setOTOrder(true); } }, YQ.icon('play'), YQ.h('span', null, '先进攻')),
      YQ.h('button', { class: 'opt', type: 'button', onclick: () => { md.close(); m.setOTOrder(false); } }, YQ.icon('shield'), YQ.h('span', null, '先防守'))));
  };
  // 同屏双人：进攻方先选（并全程操作），防守方只看到阵型后选防守战术，队员由电脑执行
  M.p2Pass = function (ctx, to) {
    const off = ctx.m.g.off === MY ? ctx.myTeam : ctx.opp, def = ctx.m.g.off === MY ? ctx.opp : ctx.myTeam;
    const back = to === 'O' && !!ctx.S.defSel; // 防守方选完了，把设备交回进攻方开球
    const who = to === 'O' ? off.name : def.name;
    const md = open(ctx, {
      title: back ? '把设备交回「' + who + '」' : '把设备交给「' + who + '」',
      sub: to === 'O' ? (back ? '防守方已经选好战术（你看不到）。选好或换一张卡，就开球！' : '进攻方：选战术、开球后操作队员') : '防守方：只看得到对方的阵型，选一个防守战术；你的队员由电脑执行',
      actions: [{ label: back ? '轮到我进攻了' : '好了，开始选', cls: 'btn-primary', icon: 'check', onClick: (mm) => { mm.close(); ctx.S.p2 = to; ctx.renderTray(); ctx.updatePreview(); } }],
    });
  };

  /* ---------- 教学局（由 YQ.Tut 纯状态机驱动，不用墙钟 setTimeout） ---------- */
  const SMAP = {};
  for (const s of L.TUTORIAL) SMAP[s.id] = s;
  const TSEQ = ['welcome', 'pick', 'snap', 'throw', 'run', 'pulled', 'seven', 'defpick', 'deflive', 'defdone', 'done'];
  const otherSide = (s) => (s === MY ? 'B' : 'A');

  function tutShow(ctx, id, extra) {
    const host = ctx.coachHost, t = ctx.S.tut;
    YQ.clear(host);
    if (!t || t.done || !id) return;
    t.id = id;
    const step = SMAP[id] || L.TUTORIAL[0];
    const pvDown = ctx.m.rec && ctx.m.rec.preview && ctx.m.rec.preview.down != null ? ctx.m.rec.preview.down : (extra && extra.down != null ? extra.down : (ctx.m.g.down || 1));
    const rawText = YQ.Tut && YQ.Tut.textFor ? YQ.Tut.textFor(step, !!(YQ.touchUI && YQ.touchUI())) : step.text;
    let text = rawText.replace('{down}', pvDown);
    if (id === 'pulled' && t.switchingToDef) text = '<b>进攻练好了！</b>我把球交给对手，接下来<b>换你防守</b>，试试追上去拔旗。';
    const total = 8, pos = Math.max(1, Math.min(TSEQ.indexOf(id), total));

    const btns = [];
    if (step.wait === 'tap') {
      btns.push(YQ.btn('开始', () => doTutAction(ctx, 'welcomeNext'), 'btn-sm btn-primary', 'play'));
    } else if (id === 'snap') {
      btns.push(YQ.btn('立即开球', () => { if (ctx.m.g.phase === 'preSnap' && ctx.doSnap) ctx.doSnap(); }, 'btn-sm btn-primary', 'play'));
    } else if (id === 'pulled') {
      btns.push(YQ.btn('下一档', () => advanceAndProceed(ctx), 'btn-sm btn-primary', 'next'));
    } else if (id === 'defdone' || id === 'done') {
      btns.push(YQ.btn('下一步', () => doTutAction(ctx, 'next'), 'btn-sm btn-primary', 'next'));
    }
    btns.push(YQ.btn('跳过教学', () => M.tutSkip(ctx, false, true), 'btn-sm btn-ghost'));

    const bar = YQ.h('div', { class: 'coachbar' },
      YQ.h('div', { class: 'face' }, YQ.icon('whistle')),
      YQ.h('div', { class: 'txt' }, YQ.h('span', { class: 'step' }, '教学局 · 阶段 ' + pos + '/' + total), YQ.h('span', { html: text })));
    for (const b of btns) bar.append(b);
    host.append(bar);
    ctx.renderTray();
    ctx.updatePreview();
  }

  function applyTutRes(ctx, res, extra) {
    const t = ctx.S.tut;
    if (!t || t.done || !res || !res.next) return false;
    Object.assign(t, res.next);
    tutShow(ctx, t.id, extra);
    return true;
  }
  function doTutAction(ctx, kind) {
    const t = ctx.S.tut;
    const r = YQ.Tut.onAction(t, kind);
    if (!r) return;
    if (r.finish) return M.tutSkip(ctx, false);
    applyTutRes(ctx, r);
  }
  function advanceAndProceed(ctx) {
    // 「下一档」按钮：立即更新教练条，并在比赛处于结算（dead）时立刻推进到下一档，不用干等横幅倒计时
    doTutAction(ctx, 'next');
    if (ctx.m.g.phase === 'dead' && ctx.proceedNow) ctx.proceedNow();
  }

  // 主循环驱动（不走 setTimeout）：只在结算死球阶段倒数自动前进，弹层或暂停时不会乱触发
  M.tutTick = function (ctx, dt) {
    const t = ctx.S.tut;
    if (!t || t.done || !(t.autoT > 0)) return;
    // 只在尾奏讲解步倒数（不绑死比赛 dead 阶段，避免比赛自动推进到 preSnap/附加分后计时器永久冻结）
    if (t.id !== 'pulled' && t.id !== 'defdone' && t.id !== 'done') return;
    t.autoT -= dt;
    if (t.autoT <= 0) {
      t.autoT = 0;
      const idBefore = t.id;
      doTutAction(ctx, 'next'); // pulled → snap/seven；defdone → done；done → finish → tutSkip 收起教练条
      // 只有还没推进、且仍停在 dead 时才帮比赛推进下一档；若比赛早已自动进入 preSnap/tryOffer 绝不强行推
      if (idBefore === 'pulled' && ctx.m.g.phase === 'dead' && ctx.proceedNow) ctx.proceedNow();
    }
  };

  M.tutSkip = function (ctx, silent, skipped) {
    const t = ctx.S.tut;
    if (!t || t.done) return;
    t.done = true;
    t.autoT = 0;
    YQ.clear(ctx.coachHost);
    ctx.st.update((p) => { p.tutorialDone = true; });
    M.award('b_tutor');
    ctx.m.cfg.teaching = ctx.settings.refMoments ? { refMoments: true, maxRef: 3 } : {}; // 教练讲完，之后的判罚交给玩家来判断
    if (!silent) YQ.toast(skipped ? '已跳过教学。以后随时可以从首页「教学局」再跟教练练一遍' : '教学局完成！以后遇到判罚，会请你当裁判判断为什么吹哨', 'good', 3400);
    ctx.renderTray();
  };
  M.tutStart = function (ctx) {
    const st = YQ.Tut.initial();
    ctx.S.tut = st;
    tutShow(ctx, st.id);
    return st;
  };
  M.tutOnly = function (ctx, kind) {
    const t = ctx.S.tut;
    if (!t || t.done) return null;
    const only = YQ.Tut.onlyCard(t);
    if (!only) return null;
    const sameKind = kind === 'D' ? !!P.defById[only] : !P.defById[only];
    return sameKind ? only : null;
  };
  M.tutEvent = function (ctx, type, e) {
    const t = ctx.S.tut;
    if (!t || t.done) return;
    const mine = ctx.m.g.off === MY;
    if (type === 'preSnap') { applyTutRes(ctx, YQ.Tut.onPreSnap(t, { needO: !!e.needO, needD: !!e.needD })); return; }
    if (type === 'card') { applyTutRes(ctx, YQ.Tut.onCard(t, e)); return; }
    if (type === 'snap') { applyTutRes(ctx, YQ.Tut.onSnap(t)); return; }
    if (type === 'snapLive') { applyTutRes(ctx, YQ.Tut.onSnapLive(t, { mine })); return; }
    if (type === 'defCard') { applyTutRes(ctx, YQ.Tut.onDefCard(t, e)); return; }
    if (type === 'sim') {
      if (e.type === 'throw') t.playThrew = true;
      if (e.type === 'catch') applyTutRes(ctx, YQ.Tut.onCatch(t, { mine }));
      return;
    }
    if (type === 'playEnd') {
      const res = YQ.Tut.onPlayEnd(t, { offIsMine: e.off === MY, thrown: !!t.playThrew, kind: e.kind });
      if (res && res.forceTurnoverToDef) {
        // 主动交球权给对手进入防守教学（走引擎官方 nextAction，横幅下一档提示同步重算，绝不撒谎）
        ctx.m.nextAction = { type: 'newSeries', off: otherSide(ctx.m.g.off), yardline: 5, reason: 'turnover' };
        if (ctx.m.rec) { ctx.m.rec.preview = ctx.m.preview(); e.preview = ctx.m.rec.preview; }
      }
      applyTutRes(ctx, res);
      return;
    }
  };

  /* ---------- 情景挑战 ---------- */
  const GOAL_LABEL = { firstDown: '拿到首攻', score: '得分', stop: '防住这一轮', sack: '擒杀四分卫', advance: '推进码数', hold: '守住领先' };
  M.scenarioStart = function (ctx, sc) {
    return { sc, goal: sc.goal, plays: 0, gained: 0, done: false, shown: false, shownModal: false, prevA: 0, prevB: 0, label: GOAL_LABEL[sc.goal.type] + (sc.goal.plays && sc.goal.type !== 'hold' ? '（' + sc.goal.plays + ' 档内）' : ''), startLine: ctx.m.g.yardline };
  };
  M.scenarioEvent = function (ctx, e) {
    const s = ctx.S.sc, m = ctx.m, g = m.g, G = s.goal;
    if (!s || s.done) return;
    if (e.type === 'preSnap') {
      s.prevA = g.scores.A; s.prevB = g.scores.B;
      if (!s.shownModal) {
        s.shownModal = true;
        const md = open(ctx, { title: '情景 ' + s.sc.no + '：' + s.sc.title, sub: s.sc.cat + ' · ' + (s.sc.side === 'O' ? '你进攻' : '你防守'), actions: [{ label: '开始', cls: 'btn-primary', icon: 'play' }] });
        md.body.append(YQ.h('p', { style: { fontSize: '1.15rem' } }, s.sc.desc), YQ.h('div', { class: 'panel orange' }, YQ.h('b', null, '目标：'), s.label), YQ.h('p', { class: 'muted small' }, '卡住了就点右上角的「提示」。'));
      }
      return;
    }
    if (e.type !== 'playEnd') return;
    s.plays++;
    const evs = m.lastSim.events, mine = e.off === MY;
    const scoredA = g.scores.A > s.prevA, scoredB = g.scores.B > s.prevB;
    if (mine && e.team === 'O' && e.gain > 0) s.gained += e.gain;
    const pv = e.preview;
    const gainedBall = !mine && pv && ((pv.kind === 'series' && pv.off === MY) || (e.isTry && pv.kind === 'afterTry'));
    const lostBall = mine && pv && pv.kind === 'series' && pv.off !== MY;
    let ok = null, why = '';
    if (scoredB) { ok = false; why = '对方得分了。' + s.sc.teach; }
    else if (G.type === 'score' && scoredA) { ok = true; why = '分进了！' + s.sc.teach; }
    else if (G.type === 'firstDown' && mine && pv && (pv.first || (pv.kind === 'series' && pv.off === MY && pv.reason === 'penalty'))) { ok = true; why = '拿到首攻，重新得 4 档。' + s.sc.teach; }
    else if (G.type === 'sack' && !mine && e.kind === 'flagPull' && !evs.some((x) => x.type === 'throw' || x.type === 'handoff')) { ok = true; why = '四分卫没出手就被按死，这一档白丢。' + s.sc.teach; }
    else if (G.type === 'stop' && gainedBall) { ok = true; why = '防住了！球权回到你手里。' + s.sc.teach; }
    else if (G.type === 'advance' && s.gained >= G.yards) { ok = true; why = '离开端区了。' + s.sc.teach; }
    else if (e.kind === 'safety' && e.team === 'O' && mine) { ok = false; why = '在本方端区被按死，送了对方 2 分。' + s.sc.teach; }
    else if (lostBall && G.type !== 'hold') { ok = false; why = '球权丢了。' + s.sc.teach; }
    else if (G.type !== 'hold' && s.plays >= G.plays) { ok = false; why = '机会用完了。' + s.sc.teach; }
    else if (G.type === 'sack' && s.plays >= 1 && !mine && e.kind !== 'flagPull') { /* 还有机会 */ }
    if (ok === null) {
      if (G.type !== 'hold' && G.plays - s.plays === 1) YQ.toast('最后一档机会！', 'bad', 1800);
      return;
    }
    s.done = true; s.ok = ok; s.why = why;
  };
  M.scenarioGameEnd = function (ctx, e) {
    const s = ctx.S.sc, G = s.goal, g = ctx.m.g;
    let ok;
    if (G.type === 'hold') ok = g.scores.A > g.scores.B;
    else ok = false;
    s.done = true; s.ok = ok; s.byTime = true;
    s.why = G.type === 'hold' ? (ok ? '时间耗完，领先守住了。' + s.sc.teach : '时间走完前被反超了。' + s.sc.teach) : '时间到了。' + s.sc.teach;
    M.scenarioResult(ctx);
  };
  M.scenarioResult = function (ctx) {
    const s = ctx.S.sc, st = ctx.st, sc = s.sc;
    if (!s || s.shown) return;
    s.shown = true;
    ctx.S.finished = true;
    YQ.clear(ctx.bannerHost);
    const list = L.SCENARIOS, idx = list.indexOf(sc), next = list[idx + 1];
    st.update((p) => {
      const prev = p.scenarios[sc.id];
      p.scenarios[sc.id] = s.ok ? 'ok' : 'fail';
    });
    if (s.ok) { YQ.sfx('td'); ctx.renderer.confetti(50); if (Object.values(st.get().scenarios).filter((v) => v === 'ok').length >= 10) M.award('b_scen10'); }
    else YQ.sfx('bad');
    const md = open(ctx, { title: s.ok ? '挑战成功！' : '没成，再来一次', sub: '情景 ' + sc.no + '：' + sc.title });
    md.body.append(
      YQ.h('p', { style: { fontSize: '1.1rem' } }, s.why),
      YQ.h('div', { class: 'row' }, YQ.h('span', { class: 'chip ' + (s.ok ? 'green' : 'red') }, s.ok ? '通过' : '未通过'), YQ.h('span', { class: 'chip' }, '用了 ' + s.plays + ' 档'), showGain(s) ? YQ.h('span', { class: 'chip' }, '推进 ' + Math.round(s.gained) + ' 码') : null),
      YQ.h('details', { class: 'panel' }, YQ.h('summary', null, '💡 提示'), YQ.h('p', { class: 'small' }, sc.hint)),
      YQ.h('p', { class: 'muted small' }, '对应规则课：' + (L.LESSONS.find((l) => l.scenario === sc.id) || {}).title));
    const again = { label: '再试一次', icon: 'refresh', onClick: () => App.go('match', { mode: 'scenario', scenario: sc, level: ctx.params.level }) };
    md.setActions([{ label: '返回情景列表', icon: 'back', onClick: () => App.go('learn', { tab: 'scenarios' }) }, Object.assign({}, again, s.ok ? {} : { cls: 'btn-primary' })]
      .concat(s.ok && next ? [{ label: '下一关', cls: 'btn-primary', icon: 'next', onClick: () => App.go('match', { mode: 'scenario', scenario: next, level: ctx.params.level }) }] : []));
  }
  const showGain = (s) => s.goal.type === 'advance' || s.sc.side === 'O';
})();
