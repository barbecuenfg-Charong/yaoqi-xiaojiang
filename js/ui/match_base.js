/* 腰旗小将 · 比赛界面（一）：骨架、主循环、选战术、操作、结果卡、常规对话框
 * 一个界面承载所有“真打一场”的模式：quick 快速比赛 / offense 只打进攻 / defense 只打防守 / coach 教练模式 /
 * p2 同屏双人 / season 赛季 / scenario 情景挑战 / daily 每日挑战 / tutorial 教学局。
 * 裁判时刻、教学局、情景在 match_teach.js；战报与复盘在 match_report.js。
 */
(function () {
  const YQ = window.YQ;
  const U = YQ.Util, R = YQ.RULES, P = YQ.PLAYS, App = YQ.App;
  const F = R.FOULS;
  const MY = 'A';
  const other = (s) => (s === 'A' ? 'B' : 'A');
  const LV = (n) => (YQ.AI.DEF_LEVELS[n] || YQ.AI.DEF_LEVELS[1]).name;
  const UI = (YQ.UI = {});

  /* ---------- 共用文案 ---------- */
  UI.penaltyText = function (spec) {
    if (!spec) return '';
    const parts = [spec.yards ? '罚 ' + spec.yards + ' 码' : '不罚码'];
    if (spec.lod) parts.push('损失一档');
    if (spec.afd) parts.push('自动首攻');
    if (spec.timing === 'dead') parts.push('死球后执行');
    return parts.join(' · ');
  };
  UI.nextText = function (pv, my) {
    if (!pv) return '';
    if (pv.kind === 'try') return (pv.team === my ? '选附加分：1 分只能传 · 2 分可跑可传' : '对方选择附加分');
    if (pv.kind === 'afterTry') return '附加分结束，交换球权';
    if (pv.kind === 'end') return '比赛结束';
    if (pv.kind === 'series') {
      const why = { downs: '4 档失败', interception: '抄截', touchback: '回阵', safety: '安全分', half: '半场交换', afterTry: '附加分后', penalty: '犯规', start: '开场', ot: '加时', otTry: '加时' }[pv.reason] || '';
      return (pv.off === my ? '你方' : '对方') + '进攻 · 第 1 档' + (why ? '（' + why + '）' : '');
    }
    if (pv.isTry) return '重打附加分';
    return (pv.first ? '首攻！' : '第 ' + pv.down + ' 档') + ' · 差 ' + Math.max(0, Math.round(pv.toGo)) + ' 码';
  };
  UI.resultText = function (e, evs, my) {
    const mine = e.off === my;
    const gain = Math.round(e.gain);
    const threw = evs.some((x) => x.type === 'throw'), handed = evs.some((x) => x.type === 'handoff');
    const T = (big, sub, cls, icon) => ({ big, sub, cls: cls || '', icon: icon || null });
    // 注意：e.team 是相对进攻方向（'O'=进攻方、'D'=防守方），不是 A/B 队；得分归属要换算成「你方 / 对方」
    const scorerMine = e.team === 'O' ? mine : !mine; // team='O' 表示本档进攻方得分；team='D' 表示防守方抢断/回攻得分
    const whoScore = (pts, kindName) => (scorerMine ? '你方' : '对方') + kindName + (pts != null ? '，得 ' + pts + ' 分' : '');
    switch (e.kind) {
      case 'touchdown':
        if (e.isTry) {
          if (e.team === 'O') return T(scorerMine ? '附加分打成！' : '对方附加分打成', whoScore(null, '拿下附加分'), scorerMine ? 'td' : 'bad', 'check');
          return T(scorerMine ? '附加分防守达阵！' : '对方附加分防守达阵', whoScore(2, '防守达阵'), scorerMine ? 'td' : 'bad', 'shield');
        }
        return e.team === 'O'
          ? T(scorerMine ? '达阵！！' : '对方达阵', scorerMine ? '漂亮！' : '', scorerMine ? 'td' : 'bad', 'trophy')
          : T(scorerMine ? '抄截回攻达阵！！' : '对方抄截回攻达阵', scorerMine ? '你的防守立功了！' : '被对方抢断回攻', scorerMine ? 'td' : 'bad', 'handoff');
      case 'safety': {
        // 安全分的分归「持球被按死一方的对手」（match.js resolvePlay / resolveTry）：
        // 附加分里由防守方 def 得 1 分；常规安全分按 carrier 属于进攻还是防守换算
        const sMine = e.isTry ? !mine : (e.team === 'O' ? !mine : mine);
        const sTxt = (sMine ? '你方得 ' : '对方得 ') + (e.isTry ? '1' : '2') + ' 分 · 球在本方端区被按死（安全分）';
        return T(sMine ? (e.isTry ? '附加分安全分！' : '安全分！') : (e.isTry ? '对方附加分安全分' : '对方安全分'), sTxt, sMine ? (e.isTry ? 'good' : 'td') : 'bad', 'shield');
      }
      case 'touchback': return T('回阵', '抄截后在端区站住，球放回本方 5 码线', '', 'flag');
      case 'incomplete': return T('传球未完成', mine ? '位置不变，进入下一档' : '', '', 'x');
      case 'outOfBounds': return e.team === 'O' ? T((mine ? '出界' : '对方出界') + '，推进 ' + gain + ' 码', '', mine ? 'good' : 'bad', 'flag') : T('抄截后出界', '攻防互换', '', 'flag');
      case 'flagPull': default: {
        if (e.team !== 'O') return T('抄截！回攻被按死', '攻防互换', mine ? 'bad' : 'good', 'handoff');
        if (!threw && !handed) return T(mine ? '被擒杀！' : '擒杀！', '四分卫没出手，损失 ' + (-gain) + ' 码', mine ? 'bad' : 'good', 'target');
        if (gain >= 15) return T('大码数！+' + gain + ' 码', '', mine ? 'good' : 'bad', 'flash');
        return T((mine ? '被拔旗，推进 ' : '对方推进 ') + gain + ' 码', '', mine ? 'good' : 'bad', 'flag');
      }
    }
  };
  // 规则卡：名称、判罚、手势、一句话、口诀
  UI.ruleCard = function (id, opt) {
    const f = F[id];
    if (!f) return null;
    const c = YQ.LEARN.COACH[id] || {};
    return YQ.h('div', { class: 'rulecard' },
      YQ.h('div', { class: 'row between' }, YQ.h('span', { class: 'rt' }, f.name), R.SIGNALS[f.signal] ? YQ.h('span', { class: 'chip flag' }, f.signal + ' 手势：' + R.SIGNALS[f.signal]) : null),
      YQ.h('div', { class: 'rp' }, UI.penaltyText(f)),
      YQ.h('div', { class: 'rr' }, f.summary),
      c.motto ? YQ.h('div', { class: 'rr' }, '口诀：' + c.motto) : null,
      opt && opt.source ? YQ.h('div', { class: 'rr muted' }, '依据《国际腰旗橄榄球规则 2023》' + f.ref + '（原文 ' + f.lines + '）') : null);
  };
  UI.stars = function (n, max) {
    max = max || 5;
    let s = '';
    for (let i = 0; i < max; i++) s += i < n ? '★' : '<i>★</i>';
    return YQ.h('span', { class: 'stars', html: s });
  };
  // 区域防守的区域（和 Sim.buildDefense 同一套数）
  UI.zonesOf = function (defId) {
    const d = P.defById[defId];
    if (!d || !d.zone) return null;
    const z = d.blitz
      ? [{ y0: 0, y1: 8.4, x: 9 }, { y0: 16.6, y1: 25, x: 9 }, { y0: 8.4, y1: 16.6, x: 4.5 }, { y0: 8.4, y1: 16.6, x: 15 }]
      : [{ y0: 0, y1: 9, x: 11 }, { y0: 16, y1: 25, x: 11 }, { y0: 7, y1: 12.5, x: 5 }, { y0: 12.5, y1: 18, x: 5 }, { y0: 6, y1: 19, x: 15 }];
    return z.map((q) => ({ x0: 0, x1: q.x, y0: q.y0, y1: q.y1 }));
  };

  /* ---------- 比赛界面 ---------- */
  function mount(root, params) {
    const mode = params.mode || 'quick';
    const st = App.store, set = App.settings, prof = st.get();
    YQ.Codec.reloadCustom(); // 这个队员档案里的自定义战术（战术板画的、口令码导入的）
    const myCards = () => P.cards.filter((c) => !c.owner || !prof || c.owner === prof.id).sort((a, b) => (!!b.owner) - (!!a.owner)); // 自己的战术排最前面
    const myTeam = Object.assign({ name: (prof ? prof.name : '我') + '的球队', abbr: '我', color: '#ff7a1a', color2: '#fff1dc' }, params.teamA || {});
    const opp = Object.assign({ name: '蓝鹰队', abbr: '鹰', color: '#2f6fed', color2: '#e3ecfd' }, params.teamB || {});
    const level = params.level || 2;
    const seed = params.seed != null ? params.seed : (Math.random() * 4294967295) >>> 0;
    const m = new YQ.Match({
      seed, packId: params.pack || set.pack, levels: { def: level, off: level },
      ctl: { A: mode === 'coach' ? 'coach' : 'human', B: mode === 'p2' ? 'p2' : 'ai' },
      teamA: myTeam, teamB: opp, ot: params.ot !== false, startState: params.startState || null, firstOff: params.firstOff,
      halfMinutes: params.halfMinutes || 0, defBias: params.defBias || null, realPlayClock: !!set.realClock,
      ot: params.ot !== false && !params.scenario, // 情景挑战不打加时：到时间按目标判定
      teaching: set.refMoments && !params.noRef && !params.tutorial ? { refMoments: true, maxRef: 3 } : {},
      snapDelay: 0.9, // 双方先列队 0.9 秒再开球
    });
    const S = {
      mode, sel: null, mirror: false, defSel: null, preview: null, lastCall: null, needO: false, needD: false, p2: null,
      blocked: 0, bannerOn: false, bannerT: 0, bannerMs: 0, bigT: 0, meta: {}, finished: false, exited: false, lockT: 0,
      humanPulls: 0, minDiff2: 0, maxGain: 0, longTd: false, tut: null, sc: null, foulsSeen: [], ready: false, hitT: 0, celebT: 0,
      guideForce: false, pausedByGuide: false, guideAcc: 0, pausedBySpeed: false, leadMode: false,
    };
    const iAmOff = () => m.g.off === MY;
    const myManual = () => m.ctl.A === 'human'; // 操作队员；p2 和 coach 只选战术，队员由电脑执行
    const iCtrlO = () => m.g.phase === 'live' && iAmOff() && myManual();
    const iCtrlD = () => m.g.phase === 'live' && !iAmOff() && myManual();
    const oppName = () => (mode === 'p2' ? opp.name : opp.name + ' · ' + LV(level));

    /* ---------- DOM ---------- */
    const canvas = YQ.h('canvas', { class: 'field' });
    const stickEl = YQ.h('div', { class: 'stick' }, YQ.h('i'));
    const knobEl = stickEl.firstChild;
    const handoffBtn = YQ.btn('递球', () => handoff(), 'btn-primary float-btn fb-handoff', 'handoff');
    handoffBtn.style.display = 'none';
    const quickBox = YQ.h('div', { class: 'quick-box' }); // 场上右下快捷传球/直塞/切人按钮组（不点移动小人也能一键操作）
    let qSig = '';
    const bannerHost = YQ.h('div', null);
    const bigHost = YQ.h('div', { class: 'big-msg' });
    const coachHost = YQ.h('div', { class: 'coach-row' }); // 教学条单独占一行，不挡球场
    const jersey = (t) => YQ.h('span', { class: 'jersey', style: { background: t.color } });
    const possA = YQ.h('span', { class: 'poss', style: { visibility: 'hidden' } }), possB = YQ.h('span', { class: 'poss', style: { visibility: 'hidden' } });
    const scoreA = YQ.h('span', { class: 'score' }, '0'), scoreB = YQ.h('span', { class: 'score' }, '0');
    const dotsA = YQ.h('span', { class: 'tdots' }), dotsB = YQ.h('span', { class: 'tdots' });
    const clockEl = YQ.h('div', { class: 'clock' }, '0:00'), halfEl = YQ.h('div', { class: 'half' }, '');
    const timeoutBtn = YQ.btn(null, () => doTimeout(), 'btn-ghost btn-icon', 'clock');
    const sndBtn = YQ.btn(null, () => { set.sound = !set.sound; App.saveSettings(); sndBtn.innerHTML = ''; sndBtn.append(YQ.icon(set.sound ? 'sound' : 'mute')); }, 'btn-ghost btn-icon', set.sound ? 'sound' : 'mute');
    const guideBtn = YQ.btn(null, () => openGuideModal(), 'btn-ghost btn-icon guide-btn', 'help');
    guideBtn.setAttribute('aria-label', '操作引导'); guideBtn.title = '操作引导';
    const statusL = YQ.h('span', null), statusR = YQ.h('span', { class: 'row', style: { gap: '0.4em' } });
    const spdBtn = YQ.h('button', { type: 'button', class: 'spd-btn' });
    const spdHost = YQ.h('div', { class: 'spd-host' }, spdBtn);
    const tray = YQ.h('div', { class: 'tray scroll' });
    root.append(
      YQ.h('div', { class: 'topbar' },
        YQ.btn(null, () => exit(), 'btn-ghost btn-icon', 'back'),
        YQ.h('div', { class: 'scorebar' },
          YQ.h('div', { class: 'team' }, possA, jersey(myTeam), YQ.h('span', { class: 'tname' }, myTeam.name), scoreA, dotsA),
          YQ.h('div', { class: 'clockbox' }, clockEl, halfEl),
          YQ.h('div', { class: 'team right' }, dotsB, scoreB, YQ.h('span', { class: 'tname' }, opp.name), jersey(opp), possB)),
        timeoutBtn, sndBtn, guideBtn),
      YQ.h('div', { class: 'statusbar' }, statusL, statusR, spdHost),
      YQ.h('div', { class: 'match-body' },
        YQ.h('div', { class: 'field-wrap' }, canvas, stickEl, handoffBtn, quickBox, bannerHost, bigHost),
        coachHost, tray));
    const renderer = new YQ.Renderer(canvas);
    document.body.classList.add('in-match'); // 提示条让开比分下面的状态行
    App._match = m; App._renderer = renderer; // 自动化测试只读检查用
    const input = new YQ.Input(canvas, renderer, stickEl, knobEl);
    input.attach();
    const ctx = { root, params, mode, m, S, st, settings: set, renderer, input, tray, bannerHost, bigHost, coachHost, handoffBtn, myTeam, opp, level, iAmOff, myManual, iCtrlO, iCtrlD };
    Object.assign(ctx, { renderTray, updatePreview, proceedNow, showBanner, big, hud, myCards, doSnap }); // 供教学局、情景、战报模块调用

    // 游戏速度（只缩放现实流速 m.cfg.timeScale，规则数字如 7 秒传球、跑速比例不变）
    let curSpeed = params.speed || (params.tutorial ? 0.75 : (set.speed || 1));
    function applySpeed(v, persist) {
      curSpeed = v;
      m.cfg.timeScale = v;
      YQ.clear(spdBtn);
      spdBtn.append(YQ.icon('timer'), YQ.h('span', null, '速度 ' + YQ.FX.speedLabel(v)));
      if (persist) { set.speed = v; App.saveSettings(); }
    }
    function openSpeedModal() {
      const was = S.pausedBySpeed || S.pausedByGuide;
      S.pausedBySpeed = true;
      input.cancel();
      const md = YQ.modal({
        title: '游戏速度', sub: '比赛已暂停。只改现实播放速度，规则一个数字都不改（7 秒传球规则、跑速比例、传球判定都不变）。觉得手忙就选慢一档。',
        wide: true, closable: true, dismissable: true,
        onClose: () => { S.pausedBySpeed = false; if (!was) S.pausedByGuide = false; },
      });
      const desc = { '0.5': '慢动作练手，最适合刚学传球跑位', '0.75': '比标准慢一点，读防守更从容', '1': '正常比赛节奏', '1.25': '节奏稍快，练出手反应', '1.5': '快节奏对抗，适合熟悉操作后挑战' };
      const grid = YQ.h('div', { class: 'spd-grid' }, YQ.FX.SPEED_STEPS.map((v) => {
        const b = YQ.h('button', {
          type: 'button', class: 'spd-opt btn' + (Math.abs(curSpeed - v) < 0.001 ? ' btn-primary' : ''),
          onclick: () => { applySpeed(v, true); md.close(); },
        }, YQ.h('div', { class: 'v' }, YQ.FX.speedLabel(v)), YQ.h('div', { class: 'd' }, desc[String(v)] || ''));
        return b;
      }));
      md.body.append(grid);
    }
    spdBtn.onclick = () => openSpeedModal();
    applySpeed(curSpeed, false);

    // 操作引导：顶栏 ? 或「看全图」打开手册（打开时暂停比赛），「开启分步提示」按阶段亮提示条
    const guide = YQ.Guide.mountMatch({ root, tray }, {
      openManual: () => openGuideModal(),
      onSkip: () => { S.guideForce = false; st.update((p) => { p.guideDone = true; }); },
    });
    function openGuideModal() {
      const was = S.pausedByGuide;
      S.pausedByGuide = true;
      input.cancel();
      YQ.Guide.openManual({
        inMatch: true,
        guideRunning: S.guideForce || guide.isOn(),
        onToggleGuide: () => {
          const next = !(S.guideForce || guide.isOn());
          S.guideForce = next;
          guide.setForce(next);
          if (next && set.guide === false) { set.guide = true; App.saveSettings(); }
        },
        onTutorial: () => { App.go('match', { mode: 'tutorial', tutorial: true, level: 1, halfMinutes: 4, intro: '教学局：跟着教练条一步步来' }); },
        onClose: () => { S.pausedByGuide = was; },
      });
    }
    function guideState() {
      const g = m.g, sim = m.sim, prof = st.get();
      const enabled = S.guideForce || (set.guide !== false && !(prof && prof.guideDone));
      return {
        enabled,
        tutActive: !!(S.tut && !S.tut.done),
        modalOpen: S.pausedByGuide || S.pausedBySpeed || !!document.querySelector('.modal'),
        phase: g.phase,
        needO: S.needO && (mode !== 'p2' || S.p2 === 'O'),
        needD: S.needD && (mode !== 'p2' || S.p2 === 'D'),
        humanO: iCtrlO(), humanD: iCtrlD(),
        carrierIsQB: !!(sim && sim.carrierRef === sim.qb),
        holdingBall: !!(sim && sim.ball.status === 'held'),
      };
    }

    /* ---------- 每帧刷新的记分区 ---------- */
    function hud() {
      const g = m.g;
      scoreA.textContent = g.scores.A; scoreB.textContent = g.scores.B;
      clockEl.textContent = g.phase === 'done' ? '0:00' : U.fmtClock(g.clock);
      halfEl.textContent = g.ot ? (g.ot.period > 1 ? '加时 ' + g.ot.period : '加时') : g.half === 1 ? '上半场' : '下半场';
      possA.style.visibility = g.off === 'A' && g.phase !== 'done' ? 'visible' : 'hidden';
      possB.style.visibility = g.off === 'B' && g.phase !== 'done' ? 'visible' : 'hidden';
      const dots = (el, n) => { if (el.childElementCount !== 2) { el.innerHTML = ''; el.append(YQ.h('i'), YQ.h('i')); } for (let i = 0; i < 2; i++) el.children[i].className = i < n ? '' : 'off'; };
      if (g.ot) { dotsA.style.visibility = dotsB.style.visibility = 'hidden'; } else { dotsA.style.visibility = dotsB.style.visibility = ''; dots(dotsA, g.timeouts.A[g.half - 1]); dots(dotsB, g.timeouts.B[g.half - 1]); }
      const toGo = Math.max(0, Math.round(g.toGo));
      if (g.phase === 'done') statusL.textContent = '比赛结束';
      else if (g.isTry) statusL.textContent = '附加分 · ' + g.tryValue + ' 分' + (g.ot ? '（加时）' : '');
      else if (g.ot) statusL.textContent = '加时 · 第 ' + g.down + ' 档' + (g.toGo > 0 ? ' · 差 ' + toGo + ' 码' : '');
      else statusL.textContent = '第 ' + g.down + ' 档 · ' + (g.lineToGain >= 50 ? '到达阵' : '差 ' + toGo + ' 码') + ' · ' + U.spotName(g.yardline);
      statusR.innerHTML = '';
      if (g.phase !== 'done') {
        const role = mode === 'p2' ? (iAmOff() ? myTeam.name + ' 进攻' : opp.name + ' 进攻') : mode === 'coach' ? '你是教练' : iAmOff() ? '你进攻' : '你防守';
        statusR.append(YQ.h('span', { class: 'chip ' + (iAmOff() ? 'orange' : 'teal') }, role));
        if (S.sc) statusR.append(YQ.h('span', { class: 'chip navy' }, '目标：' + S.sc.label + ' · 已用 ' + S.sc.plays + ' 档'));
        else if (g.yardline >= 45 && !g.isTry && iAmOff()) statusR.append(YQ.h('span', { class: 'chip orange' }, '无跑区 · 只能传'));
        if (S.sc) statusR.append(YQ.btn('提示', () => YQ.toast('提示：' + S.sc.sc.hint, '', 6000), 'btn-sm', 'bulb'));
      }
      timeoutBtn.style.display = !g.ot && !g.isTry && g.phase !== 'done' && m.pack.timeouts ? '' : 'none';
      timeoutBtn.style.opacity = g.timeouts.A[g.half - 1] > 0 ? '1' : '0.35';
      // 开球后谁控制谁
      handoffBtn.style.display = iCtrlO() && m.sim && m.sim.carrierRef === m.sim.qb && m.sim.card.type === 'pass' && m.sim.ball.status === 'held' ? '' : 'none';
      updateQuick();
      tray.classList.toggle('live', g.phase === 'live' || g.phase === 'dead' || g.phase === 'refMoment');
    }

    /* ---------- 战术选择 ---------- */
    function mini(el, spec) { requestAnimationFrame(() => { try { YQ.drawPlayMini(el, spec); } catch (err) { /* 画面没布局好时下一帧再画 */ } }); }
    function cardEl(card, kind) {
      const norun = kind === 'O' && card.type === 'run' && m.g.yardline >= R.FIELD.length - R.FIELD.noRun;
      const tutOnly = YQ.MatchUI.tutOnly(ctx, kind);
      const locked = norun || (tutOnly && tutOnly !== card.id);
      const selId = kind === 'O' ? S.sel : S.defSel;
      const el = YQ.h('button', { class: 'playcard ' + (kind === 'D' ? 'def ' : '') + (locked ? 'locked' : '') + ((kind === 'O' ? card.id === selId : card.id === selId) ? ' sel' : ''), type: 'button' },
        YQ.h('canvas'), YQ.h('div', { class: 'nm' }, kind === 'O' ? card.name : card.name), YQ.h('div', { class: 'tp' }, kind === 'O' ? (card.type === 'run' ? '跑球 · ' : '传球 · ') + card.tip : card.tip),
        locked ? YQ.h('span', { class: 'lock' }, YQ.icon('lock')) : null);
      el.addEventListener('click', () => {
        if (locked) {
          YQ.sfx('bad');
          YQ.toast(tutOnly ? '教学局里先按教练说的选「' + P.cardById[tutOnly].name + '」' : '无跑区：这里只能打传球战术', 'bad');
          return;
        }
        if (kind === 'O') selectCard(card.id); else pickDefense(card.id);
      });
      mini(el.querySelector('canvas'), kind === 'O' ? { card, mirror: S.mirror } : { card: P.cardById.quick_out, defense: card.id, level, dark: true });
      return el;
    }
    function updatePreview() {
      const g = m.g;
      if (g.phase !== 'preSnap') { S.preview = null; return; }
      // 预览也标出开球线、首攻线、无跑区
      if (S.needO && (mode !== 'p2' || S.p2 === 'O')) {
        const card = P.cardById[S.sel || (S.lastCall && S.lastCall.cardId) || 'quick_out'];
        S.preview = YQ.formationView(card, S.mirror, g.yardline, null, undefined, g.lineToGain);
        S.preview.phase = 'preSnap';
        S.previewRoutes = true;
        S.previewZones = null;
      } else if (S.needD && (mode !== 'p2' || S.p2 === 'D') && (m.calls.O || S.sel)) {
        const oc = m.calls.O || { cardId: S.sel, mirror: S.mirror };
        S.preview = YQ.formationView(P.cardById[oc.cardId], oc.mirror, g.yardline, S.defSel || null, level, g.lineToGain);
        S.preview.phase = 'preSnap';
        S.previewRoutes = false;
        S.previewZones = S.defSel ? UI.zonesOf(S.defSel) : null;
      } else if (g.phase === 'preSnap') { S.preview = YQ.formationView(P.cardById.quick_out, false, g.yardline, null); S.preview.phase = 'preSnap'; S.previewRoutes = false; S.previewZones = null; }
    }
    function selectCard(id) {
      if (m.g.phase !== 'preSnap' || !S.needO) return;
      S.sel = id;
      for (const el of tray.querySelectorAll('.playcard')) el.classList.toggle('sel', el.dataset.id === id);
      updatePreview();
      if (S.tut) YQ.MatchUI.tutEvent(ctx, 'card', id);
    }
    function pickDefense(id) {
      if (m.g.phase !== 'preSnap' || !S.needD) return;
      if (mode === 'p2') { S.defSel = id; renderTray(); updatePreview(); return; } // 设备交回进攻方、点开球时才生效
      S.defSel = id;
      m.submitCall('D', { id });
      YQ.autoCall(m);
      if (S.tut) YQ.MatchUI.tutEvent(ctx, 'defCard', id);
    }
    function doSnap() {
      if (m.g.phase !== 'preSnap' || !S.needO || (mode === 'p2' && !S.defSel)) return;
      const call = { cardId: S.sel, mirror: S.mirror };
      if (mode === 'p2' && !m.calls.D) m.submitCall('D', { id: S.defSel }); // 同屏双人：防守方先选好，这里才生效
      if (!m.submitCall('O', call)) return;
      S.lastCall = call;
      YQ.autoCall(m);
      if (S.tut) YQ.MatchUI.tutEvent(ctx, 'snap');
    }
    function renderTray() {
      const g = m.g;
      YQ.clear(tray);
      if (g.phase === 'set') {
        tray.append(YQ.h('div', { class: 'tray-side', style: { margin: '0 auto', flexDirection: 'row', alignItems: 'center' } }, YQ.h('span', { class: 'small muted' }, mode === 'coach' ? '双方列队…' : iAmOff() ? '准备… 开球后点接球人传球' : '准备… 开球后去拔旗')));
      } else if (g.phase === 'preSnap' && (S.needO || S.needD)) {
        const showO = S.needO && (mode !== 'p2' || S.p2 === 'O');
        const showD = S.needD && (mode !== 'p2' || S.p2 === 'D');
        const cards = YQ.h('div', { class: 'cards' });
        tray.append(cards); // 卡片区可以左右滑，右边的按钮始终露在外面
        if (showD) {
          for (const d of P.defense) { const el = cardEl(d, 'D'); el.dataset.id = d.id; cards.append(el); }
          if (mode === 'p2') {
            const back = YQ.btn('选好了，交回进攻方', () => YQ.MatchUI.p2Pass(ctx, 'O'), 'btn-primary', 'swap');
            back.disabled = !S.defSel;
            tray.append(YQ.h('div', { class: 'tray-side' }, YQ.h('div', { class: 'small muted' }, S.defSel ? '记好了。进攻方看不到你的选择。' : '进攻方已经列队（只看得到阵型），选一个防守战术'), back));
          } else {
            tray.append(YQ.h('div', { class: 'tray-side' }, YQ.h('div', { class: 'small muted' }, '对方已经列队，选一个防守战术'), YQ.h('div', { class: 'row' }, YQ.btn('提示：看阵型', () => YQ.toast(g.yardline >= 45 ? '无跑区：对方只能传，可以大胆冲传' : '阵型松就盯人，阵型紧就区域', '', 'bulb'), 'btn-sm', 'bulb'))));
          }
        } else if (showO) {
          for (const c of myCards()) { const el = cardEl(c, 'O'); el.dataset.id = c.id; cards.append(el); }
          const mirrorBtn = YQ.btn(S.mirror ? '已镜像' : '左右镜像', () => { S.mirror = !S.mirror; renderTray(); updatePreview(); }, 'btn-sm' + (S.mirror ? ' btn-navy' : ''), 'swap');
          const repeatBtn = YQ.btn('重复上一战术', () => { if (!S.lastCall) return; S.sel = S.lastCall.cardId; S.mirror = S.lastCall.mirror; doSnap(); }, 'btn-sm', 'repeat');
          repeatBtn.style.display = S.lastCall ? '' : 'none';
          const main = mode === 'p2' && !S.defSel ? YQ.btn('选好了，交给防守方', () => YQ.MatchUI.p2Pass(ctx, 'D'), 'btn-primary btn-lg', 'swap')
            : YQ.btn(mode === 'coach' ? '开球（电脑执行）' : '开球', () => doSnap(), 'btn-primary btn-lg', 'play');
          tray.append(YQ.h('div', { class: 'tray-side' }, YQ.h('div', { class: 'row' }, mirrorBtn, repeatBtn), main));
          if (!S.sel && S.lastCall) S.sel = S.lastCall.cardId;
          if (!S.sel) S.sel = 'quick_out';
          for (const el of tray.querySelectorAll('.playcard')) el.classList.toggle('sel', el.dataset.id === S.sel);
        }
        if (mode === 'p2' && !S.p2) YQ.MatchUI.p2Pass(ctx, 'O');
      } else if (g.phase === 'live') {
        const touch = !!(YQ.touchUI && YQ.touchUI());
        const tip = touch
          ? (iCtrlO() ? (m.sim && m.sim.carrierRef === m.sim.qb ? '左手拖草地移动 · 右手点人传球 · 右下切「直塞模式」点人直塞' : '草地拖动跑 · 点队友/右下号码横传 · 右下可「回传QB」') : iCtrlD() ? '草地拖动追球拔旗 · 点场上防守人或右下「换防」换人' : mode === 'coach' ? '队员正在执行你的战术' : mode === 'p2' && !iAmOff() ? '防守战术由电脑队员执行' : '电脑替你打这一档')
          : (iCtrlO() ? (m.sim && m.sim.carrierRef === m.sim.qb ? '左键点人 / 1-4 = 传球 · 右键 / F = 直塞 · 草地拖动或 WASD = 自己跑' : 'WASD / 拖动 = 跑 · 点队友 / 1-4 = 横传 · 5 = 回传QB') : iCtrlD() ? 'WASD / 拖动追球拔旗 · Q / Tab 或点人换人' : mode === 'coach' ? '队员正在执行你的战术' : mode === 'p2' && !iAmOff() ? '防守战术由电脑队员执行' : '电脑替你打这一档');
        if (!(S.tut && !S.tut.done)) tray.append(YQ.h('div', { class: 'tray-side', style: { margin: '0 auto', flexDirection: 'row', alignItems: 'center' } }, YQ.h('span', { class: 'small muted' }, tip))); // 教学局里教练条已经在讲怎么做
      } else if (g.phase === 'dead') {
        tray.append(YQ.h('div', { class: 'tray-side', style: { margin: '0 auto', flexDirection: 'row', alignItems: 'center' } }, YQ.h('span', { class: 'small muted' }, S.finished ? '' : '准备下一档…')));
      }
    }

    /* ---------- 操作（键鼠双通道 + 触屏） ---------- */
    function passReach() { return Math.max(2.8, 44 / renderer.cam.s); }
    function touchPassReach() { return Math.max(3.6, 52 / renderer.cam.s); } // 触屏点按容差更大（手指比鼠标指针粗）
    function setLeadMode(v) { S.leadMode = !!v; }
    function handoff() {
      if (!iCtrlO() || !m.sim || !m.sim.rb) return;
      if (m.sim.carrierRef !== m.sim.qb || m.sim.ball.status !== 'held') return;
      if (m.queueAction) m.queueAction('O', { action: 'handoff', targetId: m.sim.rb.id });
      else input.pending = { action: 'handoff', targetId: m.sim.rb.id };
    }
    function throwToId(targetId, lead) {
      const sim = m.sim;
      if (!iCtrlO() || !sim || m.g.phase !== 'live' || sim.phase !== 'live') return false;
      if (!sim.carrierRef || sim.carrierRef.side !== 'O' || sim.ball.status !== 'held' || sim.changeOfPoss) return false;
      const p = sim.byId[targetId];
      if (!p || p.side !== 'O' || p === sim.carrierRef || p.out) return false;
      if (m.queueAction) m.queueAction('O', { action: 'throw', targetId: p.id, lead: !!lead });
      else input.pending = { action: 'throw', targetId: p.id, lead: !!lead };
      renderer.ring(p.x, p.y, lead ? '#6fd6ff' : '#fff');
      return true;
    }
    function leadBest() {
      const sim = m.sim;
      if (!iCtrlO() || !sim || !sim.carrierRef || sim.carrierRef.side !== 'O' || sim.ball.status !== 'held') return false;
      const best = YQ.FX.bestLeadTarget(sim.players, sim.carrierRef.id, sim.defenders());
      if (best) return throwToId(best.id, true);
      return false;
    }
    function switchDef() {
      const sim = m.sim;
      if (!iCtrlD() || !sim) return;
      if (sim.switchDefender()) {
        S.lockT = 1.4;
        const nc = sim.byId[sim.ctrl.D];
        if (nc) renderer.ring(nc.x, nc.y, '#ffd23f');
        YQ.sfx('click');
      }
    }

    // 右下角固定快捷按钮（按下即生效）：号码传球 / 直塞模式（指定人直塞）/ 最空直塞 / 防守换人
    function updateQuick() {
      const sim = m.sim, tutActive = !!(S.tut && !S.tut.done);
      const okOff = iCtrlO() && !tutActive && sim && sim.phase === 'live' && sim.ball.status === 'held' && sim.carrierRef && sim.carrierRef.side === 'O' && !sim.changeOfPoss;
      const okDef = iCtrlD() && !tutActive;
      const touch = !!(YQ.touchUI && YQ.touchUI());
      quickBox.classList.toggle('low', !okOff);
      if (!okOff && !okDef) { if (qSig !== 'none') { YQ.clear(quickBox); qSig = 'none'; } return; }
      const items = okOff ? YQ.FX.passMenuTargets(sim.players, sim.carrierRef.id) : [];
      const sig = (okDef ? 'D|' : 'O|') + (touch ? 'T|' : 'M|') + items.map((s) => s.id + ':' + (s.isQB ? 'Q' : s.key)).join(',');
      if (sig !== qSig) {
        qSig = sig;
        YQ.clear(quickBox);
        if (okDef) {
          const b = YQ.h('button', { type: 'button', class: 'fp-pill fp-switch' }, touch ? '换防' : '切人 Q / Tab');
          b.title = touch ? '切到下一个防守人' : '切到下一个防守人（键盘 Q / Tab）';
          b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); switchDef(); });
          quickBox.append(b);
        } else {
          const row = YQ.h('div', { class: 'fp-row' });
          for (const it of items) {
            const b = it.isQB
              ? YQ.h('button', { type: 'button', class: 'fp-pill fp-qb', 'data-tid': it.id }, '回传QB', YQ.h('i', { class: 'sdot ok' }))
              : YQ.h('button', { type: 'button', class: 'fp-pill', 'data-tid': it.id }, YQ.h('span', { class: 'k' }, it.key), it.num, YQ.h('i', { class: 'sdot ok' }));
            b.title = it.isQB ? '横传回四分卫（回传后四分卫可以带球跑）' : (touch ? '传给 ' + it.num + ' 号' : '传给 ' + it.num + ' 号（键盘 ' + it.key + '）');
            b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); passFromButton(it.id); });
            row.append(b);
          }
          const mb = YQ.h('button', { type: 'button', class: 'fp-pill fp-mode', 'aria-pressed': 'false' }, '直塞模式');
          mb.title = '切换直塞模式：开启后点接球人就往他身前直塞，传完自动切回普通传球';
          mb.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); setLeadMode(!S.leadMode); YQ.sfx('click'); });
          row.append(mb);
          const lb = YQ.h('button', { type: 'button', class: 'fp-pill fp-lead' }, touch ? '最空直塞' : '直塞 F');
          lb.title = '自动直塞给当前最空的接球人（键盘 F 或 Shift+数字）';
          lb.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); leadBest(); });
          row.append(lb);
          quickBox.append(row);
        }
      }
      const modeBtn = quickBox.querySelector('.fp-mode');
      if (modeBtn) {
        modeBtn.classList.toggle('on', !!S.leadMode);
        modeBtn.setAttribute('aria-pressed', S.leadMode ? 'true' : 'false');
      }
      if (okOff) {
        quickBox.querySelectorAll('.fp-pill[data-tid]').forEach((el) => {
          const p = sim.byId[el.getAttribute('data-tid')];
          if (!p) return;
          let nd = 99;
          for (const d of sim.defenders()) if (!d.out) nd = Math.min(nd, U.dist(d.x, d.y, p.x, p.y));
          const dot = el.querySelector('.sdot');
          if (dot) dot.className = 'sdot ' + (nd >= 2.4 ? 'ok' : nd >= 1.2 ? 'mid' : 'bad');
          el.classList.toggle('open', nd >= 2.4);
        });
      }
    }

    function passFromButton(id) {
      const ok = throwToId(id, S.leadMode);
      if (ok && S.leadMode) setLeadMode(false);
    }
    function selectDefender(d) {
      if (!d || !m.sim) return;
      m.sim.ctrl.D = d.id; m.sim.lockCtrl = true;
      d.switchT = m.sim.t; d.switchDir = { x: d.vx, y: d.vy };
      renderer.ring(d.x, d.y, '#fff');
    }

    // 按下点意图识别：进攻持球时指向接球人（触屏容差更大）→ 传球按压；触屏防守点中防守人 → 换人按压（不弹摇杆）
    input.hitTest = (fx, fy, sx, sy, pointerType) => {
      const sim = m.sim;
      if (!sim || m.g.phase !== 'live' || sim.phase !== 'live') return false;
      if (iCtrlO() && sim.ball.status === 'held' && sim.carrierRef && sim.carrierRef.side === 'O' && !sim.changeOfPoss) {
        const rch = pointerType === 'touch' ? touchPassReach() : passReach();
        const p = YQ.FX.nearestReceiver(sim.players, sim.carrierRef.id, fx, fy, rch);
        return p ? { kind: 'pass', id: p.id } : false;
      }
      if (pointerType === 'touch' && iCtrlD()) {
        let best = null, bd = Infinity;
        for (const d of sim.defenders()) { if (d.out) continue; const dd = U.dist(d.x, d.y, fx, fy); if (dd < bd) { bd = dd; best = d; } }
        if (best && bd <= Math.max(2.8, 46 / renderer.cam.s)) return { kind: 'switch', id: best.id };
      }
      return false;
    };

    input.onPassTap = (info) => {
      const sim = m.sim;
      if (!sim || m.g.phase !== 'live' || sim.phase !== 'live' || sim.ball.status !== 'held' || !sim.carrierRef || sim.carrierRef.side !== 'O' || sim.changeOfPoss) return;
      // 与画面蓄力线同一个函数同一个半径：微滑传原目标、拖到谁传谁、拖到空地取消
      const p = YQ.FX.resolvePassTarget(sim.players, sim.carrierRef.id, info.pressedId, info.fx, info.fy, info.dragPx, touchPassReach(), YQ.FX.PASS_SLIP_PX);
      if (!p) { renderer.pop(info.fx, info.fy, '取消传球', '#e8f0ff', false); return; }
      const ok = throwToId(p.id, S.leadMode);
      if (ok && S.leadMode) setLeadMode(false);
    };
    input.onSwitch = (id) => {
      if (!m.sim || m.g.phase !== 'live' || !iCtrlD()) return;
      selectDefender(m.sim.byId[id]);
    };
    input.onRightTap = (fx, fy) => {
      // 鼠标右键直塞：点谁就往谁身前提前量传；点在某个接球人身前空当也认给他
      const sim = m.sim;
      if (!iCtrlO() || !sim || sim.ball.status !== 'held' || !sim.carrierRef || sim.carrierRef.side !== 'O' || sim.changeOfPoss) return;
      const reach = Math.max(6, 110 / renderer.cam.s);
      const p = YQ.FX.nearestReceiver(sim.players, sim.carrierRef.id, fx, fy, reach);
      if (p) throwToId(p.id, true);
    };
    input.onTap = (fx, fy) => {
      // 草地轻拍：防守时用来点人换人；进攻时静默（传球走左键点人 / 数字键 / 快捷按钮）
      const sim = m.sim;
      if (m.g.phase !== 'live' || !sim || !iCtrlD()) return;
      let best = null, bd = 99;
      for (const d of sim.defenders()) { const dd = U.dist(d.x, d.y, fx, fy); if (dd < bd) { bd = dd; best = d; } }
      if (best && bd <= Math.max(2.5, 40 / renderer.cam.s)) selectDefender(best);
    };
    input.onKey = (k, ev) => {
      if (m.g.phase === 'preSnap' && (k === 'enter' || k === ' ') && S.needO && (mode !== 'p2' || S.p2 === 'O')) { doSnap(); return; }
      if (m.g.phase !== 'live' || !m.sim) return;
      if (k === ' ') { handoff(); return; }
      if (k === 'q' || k === 'tab') { switchDef(); return; }
      if (k === 'f') { leadBest(); return; }
      if (!iCtrlO()) return;
      const n = parseInt(k, 10);
      if (n >= 1 && n <= 4) {
        // 固定角色键位（永不随位置交叉互换）：Shift+数字 = 直塞给他
        const slot = YQ.FX.receiverSlots(m.sim.players)[n - 1];
        if (slot) throwToId(slot.id, !!(ev && ev.shiftKey));
      } else if (n === 5 && m.sim.qb) {
        throwToId(m.sim.qb.id, false); // 5 = 回传四分卫（横传回 QB 后 QB 有带球过线例外）
      }
    };
    function doTimeout() {
      if (!m.callTimeout(MY)) { YQ.sfx('bad'); YQ.toast(m.g.timeouts.A[m.g.half - 1] > 0 ? '现在不能叫暂停' : '这个半场的暂停用完了', 'bad'); return; }
      YQ.sfx('whistle'); YQ.vibrate(30);
    }

    /* ---------- 结果卡 / 大字 ---------- */
    function big(text, ms) { YQ.clear(bigHost); bigHost.append(YQ.h('span', null, text)); S.bigT = (ms || 1200) / 1000; }
    function showBanner(o) {
      YQ.clear(bannerHost);
      const b = YQ.h('div', { class: 'banner ' + (o.cls || '') }, o.icon ? YQ.icon(o.icon) : null, YQ.h('div', null, YQ.h('div', { class: 'big' }, o.big), o.sub ? YQ.h('div', { class: 'sub' }, o.sub) : null), YQ.btn('继续', () => proceedNow(), 'btn-sm btn-primary', 'next'));
      bannerHost.append(b);
      const ms = (o.ms || 2000) / 1000;
      S.bannerOn = true; S.bannerT = 0; S.bannerMs = S.tut && !S.tut.done ? Math.max(ms, 4.5) : ms; // 教学局里结果卡多停一会儿，留时间读教练的话
    }
    function proceedNow() {
      if (m.g.phase !== 'dead' || S.finished || S.blocked > 0) return;
      if (S.sc && S.sc.done) { YQ.MatchUI.scenarioResult(ctx); return; } // 情景已经出结果：直接看结果
      S.bannerOn = false; YQ.clear(bannerHost);
      m.proceed();
      renderTray();
    }
    function exit() {
      YQ.confirm('退出比赛？', '这一场的进度不会保存。').then((ok) => { if (ok) { S.exited = true; App.go('home'); } });
    }

    /* ---------- 事件 ---------- */
    m.on((e) => {
      const g = m.g;
      // Sim 的事件由 Match 原样转发（类型名就是 throw / catch / flagPull …），落在 default 里
      switch (e.type) {
        case 'start': break;
        case 'series':
          if (mode === 'offense' || mode === 'defense') m.ctl.A = mode === 'offense' ? (g.off === MY ? 'human' : 'ai') : (g.off === MY ? 'ai' : 'human');
          if (S.sc) YQ.MatchUI.scenarioEvent(ctx, e);
          break;
        case 'preSnap':
          S.leadMode = false;
          S.needO = !!e.needO; S.needD = !!e.needD; S.p2 = null; S.bannerOn = false; YQ.clear(bannerHost); S.defSel = null;
          if (mode === 'p2') { m.ctl[g.off] = 'human'; m.ctl[other(g.off)] = 'p2'; } // 同屏双人：拿球的一方操作队员，另一方只当防守教练
          if (S.lastCall) S.mirror = S.lastCall.mirror;
          renderTray(); updatePreview();
          if (mode !== 'p2') YQ.autoCall(m);
          if (S.tut) YQ.MatchUI.tutEvent(ctx, 'preSnap', e);
          if (S.sc) YQ.MatchUI.scenarioEvent(ctx, e);
          break;
        case 'snapReady': S.preview = null; S.needO = S.needD = false; renderTray(); break;
        case 'playEnd': onPlayEnd(e); break;
        case 'refMoment': YQ.MatchUI.refMoment(ctx, e); break;
        case 'deadFoul': YQ.toast('追加判罚：' + F[e.foul].name + '（罚 10 码）', 'bad', 2600); st.markSeen(e.foul); if (!S.foulsSeen.includes(e.foul)) S.foulsSeen.push(e.foul); break;
        case 'preSnapFoul': YQ.sfx('whistle', true); YQ.toast('拖延比赛：25 秒内必须开球（罚 5 码）', 'bad', 2600); st.markSeen(e.foul); renderTray(); break;
        case 'firstDown': if (e.off === MY) { big('首攻！', 900); YQ.sfx('ding'); } break;
        case 'turnoverDowns': break;
        case 'score': if (g.half === 2 && !g.ot) S.minDiff2 = Math.min(S.minDiff2, g.scores.A - g.scores.B); break;
        case 'twoMinute': YQ.toast('⏱ 最后 2 分钟' + (e.running ? '（分差 30 分以上，不停表）' : ''), '', 2400); YQ.sfx('tick'); break;
        case 'timeout': YQ.toast((e.side === MY ? '你方' : '对方') + '叫了暂停，还剩 ' + e.left + ' 次', '', 2000); break;
        case 'tryOffer': YQ.MatchUI.tryChoice(ctx, e); break;
        case 'trySet': YQ.toast((e.team === MY ? '你方' : '对方') + '选择打 ' + e.pts + ' 分附加分', '', 1600); break;
        case 'halftime': YQ.MatchUI.halftime(ctx, e); break;
        case 'otStart': if (e.human) YQ.MatchUI.otChoice(ctx, e); else YQ.toast('进入加时', '', 1600); break;
        case 'otOrder': YQ.toast('加时：' + (e.order[0] === MY ? '你方' : '对方') + '先进攻', '', 2000); break;
        case 'otPeriod': YQ.toast('加时第 ' + e.period + ' 轮：轮流打附加分', '', 2000); break;
        case 'gameEnd': YQ.MatchUI.finish(ctx, e); break;
        case 'snap': YQ.sfx('tap'); YQ.sfx('thud', 0.4); renderer.kickShake(3.5, 0.14); YQ.vibrate(20); renderTray(); if (S.tut) YQ.MatchUI.tutEvent(ctx, 'snapLive', e); break;
        default: onSim(e, m.sim); break;
      }
    });

    function onSim(e, sim) {
      const mine = iAmOff();
      switch (e.type) {
        case 'throw': {
          YQ.sfx('throw');
          const p = sim.byId[e.passer];
          if (p) { renderer.ring(p.x, p.y, '#fff'); renderer.burst(p.x, p.y, 6, '#ffffff', { flags: false, speed: 120 }); }
          // 球离手控制权已切给目标接球人：在目标身上立刻给一圈绿环提示“现在轮到你了”
          if (e.ctrlSwitched) { const t = sim.byId[e.target]; if (t) renderer.ring(t.x, t.y, '#7dffb0'); }
          if (e.lead) { const t = sim.byId[e.target]; if (t) renderer.pop(t.x, t.y, '直塞！', '#6fd6ff', false); }
          break;
        }
        case 'catch':
          YQ.sfx('catch'); YQ.sfx('thud', 0.35); renderer.ring(e.x, e.y, '#fff'); renderer.burst(e.x, e.y, 12, '#ffffff', { flags: false, speed: 200 }); renderer.kickShake(3.5, 0.14);
          break;
        case 'drop': YQ.sfx('drop'); renderer.burst(e.x, e.y, 8, '#ffd23f', { flags: false, speed: 150 }); break;
        case 'interception':
          YQ.sfx('int'); YQ.sfx('thud', 0.8); renderer.impact(e.x, e.y, '#6fd6ff', { flags: false }); renderer.kickShake(8, 0.28); renderer.kickZoom(0.07); S.hitT = 0.2;
          renderer.pop(e.x, e.y, '抄截！', '#6fd6ff', true); big(mine ? '被抄截！' : '抄截！', 1100); renderer.flashNow('#6fd6ff');
          break;
        case 'flagPull': {
          YQ.sfx('rip'); YQ.sfx('thud', 1); YQ.vibrate([20, 25, 35]);
          renderer.impact(e.x, e.y, '#ffd23f', { flags: true }); renderer.kickShake(9, 0.26); renderer.kickZoom(0.06); S.hitT = 0.24;
          if (!e.illegal) {
            const byHuman = sim.byId[e.by] && sim.byId[e.by].control === 'human';
            if (byHuman && !mine) S.humanPulls++;
            renderer.pop(e.x, e.y, byHuman ? '拔掉了！' : '拔旗！', '#ffd23f', !!byHuman);
          }
          break;
        }
        case 'touchdown': {
          YQ.sfx('td'); YQ.sfx('crowd'); renderer.confetti(90, myTeam.color); renderer.celebrateStart(); renderer.kickShake(11, 0.38); renderer.kickZoom(0.12); S.celebT = 1.4;
          renderer.flashNow('#fff');
          const scorer = sim.byId[e.player] || sim.carrierRef || sim.qb;
          if (scorer) renderer.impact(scorer.x, scorer.y, '#ffd23f', { flags: false, r: 6 });
          big(e.team === 'O' ? (mine ? '达阵！！' : '对方达阵') : (mine ? '对方抄截达阵！' : '抄截回攻达阵！！'), 1500);
          break;
        }
        case 'safety': YQ.sfx('thud', 0.9); renderer.kickShake(8, 0.3); renderer.celebrateStart(); big('安全分！', 1300); break;
        case 'foul':
          YQ.sfx('whistle', true); renderer.kickShake(7, 0.3);
          if (sim.fouls.length) { const f = sim.fouls[0]; renderer.pop(f.spotX, sim.qb.y, F[f.id].name, '#ffe14d', true); }
          break;
        default: break;
      }
      if (S.tut) YQ.MatchUI.tutEvent(ctx, 'sim', e);
    }

    function onPlayEnd(e) {
      const evs = m.lastSim ? m.lastSim.events : [];
      S.meta[e.n] = YQ.metaFromSim(m.lastSim);
      for (const f of m.lastSim.fouls) { st.markSeen(f.id); if (!S.foulsSeen.includes(f.id)) S.foulsSeen.push(f.id); }
      if (e.off === MY && e.team === 'O') { S.maxGain = Math.max(S.maxGain, e.gain); if (e.kind === 'touchdown' && e.gain >= 25 && evs.some((x) => x.type === 'catch')) S.longTd = true; }
      if (S.tut) YQ.MatchUI.tutEvent(ctx, 'playEnd', e);
      if (S.sc) YQ.MatchUI.scenarioEvent(ctx, e);
      const t = UI.resultText(e, evs, MY);
      const pv = e.preview;
      const sub = UI.nextText(pv, MY);
      if (e.foul) {
        const f = F[e.foul];
        const who = e.off === MY ? (e.foulTeam === 'O' ? '你方' : '对方') : (e.foulTeam === 'O' ? '对方' : '你方');
        showBanner({ cls: 'foul', icon: 'flag', big: '犯规：' + f.name, sub: who + '犯规 · ' + (e.penalty ? '罚 ' + e.penalty.yards + ' 码' : '') + ' · ' + sub, ms: 3600 });
        return;
      }
      const cls = t.cls || ''; // 样式跟结果卡归属走：我方得分才用橙色庆祝，对方得分用 bad 红底
      showBanner({ cls, icon: t.icon, big: t.big, sub: [t.sub, sub].filter(Boolean).join(' · '), ms: e.kind === 'touchdown' || e.kind === 'safety' ? 3000 : 2100 });
      if (e.kind === 'touchdown' && !e.isTry) YQ.vibrate([40, 60, 40]);
    }

    /* ---------- 主循环 ---------- */
    let raf = 0, last = performance.now();
    function frame(now) {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      step(dt);
    }
    function drama() {
      let pullThreat = false;
      if (m.sim && m.sim.carrierRef) {
        const c = m.sim.carrierRef;
        for (const p of m.sim.players) if (p.side !== c.side && U.dist(p.x, p.y, c.x, c.y) < 1.7) { pullThreat = true; break; }
      }
      return YQ.FX.dramaRate({ slowMo: !!set.slowMo, reduced: YQ.FX.prefersReduced(), pullThreat, hitTimer: S.hitT, celebrateTimer: S.celebT });
    }
    function step(dt) {
      if (S.exited) return;
      const g = m.g;
      // 操作引导条按阶段刷新（0.12 秒一次足够，重开 tray 后高亮也跟着恢复）
      S.guideAcc += dt;
      if (S.guideAcc >= 0.12 || S.pausedByGuide) { S.guideAcc = 0; guide.tick(guideState()); }
      if (S.pausedByGuide || S.pausedBySpeed) {
        // 看操作指南或选速度时比赛真正停住：不走表、不出手、不推进防守、不跑教练计时
        input.poll();
        renderer.step(dt * 0.2);
        hud(); draw();
        return;
      }
      if ((g.phase === 'live' || g.phase === 'set') && !S.finished && !(S.sc && S.sc.done)) {
        const inp = input.poll();
        m.setInput('O', iCtrlO() ? inp : null);
        m.setInput('D', iCtrlD() ? inp : null);
        // 手动切人后的 lockCtrl 保持到本档结束（下一档会新建 Sim 实例自动重置），不再 1.4 秒后自动解锁跳人
        const k = drama();
        S.hitT = Math.max(0, S.hitT - dt); S.celebT = Math.max(0, S.celebT - dt);
        m.update(dt * k);
        renderer.step(dt * (S.celebT > 0.35 || S.hitT > 0 ? 0.7 : 1)); // 演出时粒子也别飞太快，让眼睛看得清
      } else { S.hitT = Math.max(0, S.hitT - dt); S.celebT = Math.max(0, S.celebT - dt); input.poll(); renderer.step(dt); }
      if (S.tut && !S.tut.done && YQ.MatchUI.tutTick) YQ.MatchUI.tutTick(ctx, dt);
      if (S.bigT > 0) { S.bigT -= dt; if (S.bigT <= 0) YQ.clear(bigHost); }
      if (S.bannerOn && g.phase === 'dead' && S.blocked === 0) {
        S.bannerT += dt;
        if (S.bannerT >= S.bannerMs) { if (S.sc && S.sc.done) YQ.MatchUI.scenarioResult(ctx); else proceedNow(); }
      }
      hud();
      draw();
    }
    function draw() {
      const g = m.g, sim = m.sim;
      renderer.resize();
      // 端区涂色跟着攻防走：左边是进攻方的端区，右边是要得分的端区
      const offTeam = iAmOff() ? myTeam : opp, defTeam = iAmOff() ? opp : myTeam;
      const base = { colO: offTeam.color, colD: defTeam.color, nameO: offTeam.name, nameD: defTeam.name, showClock: true };
      let view, opt = Object.assign({}, base);
      if (g.phase === 'preSnap' && S.preview) {
        view = S.preview;
        opt.showRoutes = S.previewRoutes; opt.showClock = false;
        if (S.previewZones) opt.zones = S.previewZones;
        renderer.camera(g.yardline + 6);
      } else if (sim) {
        view = YQ.viewFromSim(sim, { routes: true });
        opt.showRush = !sim.released && g.phase !== 'dead' && !sim.releasedAt;
        opt.showRoutes = iAmOff() && myManual() && !sim.released && sim.carrierRef === sim.qb;
        if (iCtrlO() && set.hints && sim.carrierRef === sim.qb && !sim.released) opt.hints = sim.eligible.map((p) => p.id);
        // 操作感：鼠标悬停 / 触屏按住某个接球人时，先亮出蓄力传球线（按下到松手之间你就知道要传给谁）
        if (iCtrlO() && sim.phase === 'live' && sim.ball.status === 'held' && sim.carrierRef && sim.carrierRef.side === 'O' && !sim.changeOfPoss && input.aim) {
          const fp = renderer.toField(input.aim.sx, input.aim.sy);
          const reach = input.aim.pressing ? touchPassReach() : passReach();
          const best = YQ.FX.resolvePassTarget(view.players, sim.carrierRef.id, input.aim.pressedId, fp.x, fp.y, input.aim.dragPx || 0, reach, YQ.FX.PASS_SLIP_PX);
          if (best) {
            let nd = 99;
            for (const d of view.players) if (d.side !== 'O') nd = Math.min(nd, U.dist(d.x, d.y, best.x, best.y));
            opt.aim = { fromX: sim.carrierRef.x, fromY: sim.carrierRef.y, x: best.x, y: best.y, targetId: best.id, role: best.role, open: nd >= 2.2, press: input.aim.pressing };
          }
        }
        // 教学关专属示范：传球步标出推荐接球目标，防守步画出追击引导线
        if (S.tut && !S.tut.done && sim.phase === 'live') {
          if (S.tut.id === 'throw' && sim.carrierRef === sim.qb && sim.ball.status === 'held') {
            const pref = YQ.FX.receiverSlots(sim.players).map((s) => sim.byId[s.id]).find((p) => p && !p.out);
            if (pref) {
              opt.tutTargetId = pref.id;
              if (!opt.aim) {
                let nd = 99;
                for (const d of view.players) if (d.side !== 'O') nd = Math.min(nd, U.dist(d.x, d.y, pref.x, pref.y));
                opt.aim = { fromX: sim.qb.x, fromY: sim.qb.y, x: pref.x, y: pref.y, targetId: pref.id, role: pref.role, open: nd >= 2.2, press: false };
              }
            }
          } else if (S.tut.id === 'deflive' && sim.carrierRef) {
            const cd = sim.ctrl.D && sim.byId[sim.ctrl.D];
            if (cd && cd !== sim.carrierRef) opt.tutChase = { fromX: cd.x, fromY: cd.y, toX: sim.carrierRef.x, toY: sim.carrierRef.y };
          }
        }
        renderer.camera(sim.ball.x);
      } else { view = YQ.formationView(P.cardById.quick_out, false, g.yardline, null); renderer.camera(g.yardline + 6); }
      // 接球人固定键号角标（1–4 按角色绑定，跑位交叉也不变）；防守下一个切换对象预览虚线环
      if (myManual() && (g.phase === 'preSnap' || g.phase === 'live') && (g.phase === 'preSnap' ? S.needO : iCtrlO())) {
        const km = {};
        for (const s of YQ.FX.receiverSlots(view.players)) km[s.id] = s.key;
        opt.keyMap = km;
      }
      if (iCtrlD() && sim) { const nd = sim.nextDefender(); if (nd) opt.nextSwitchId = nd.id; }
      opt.touchUI = !!(YQ.touchUI && YQ.touchUI());
      canvas.style.cursor = iCtrlO() ? 'crosshair' : '';
      renderer.draw(view, opt);
    }

    /* ---------- 启动 ---------- */
    if (params.scenario) S.sc = YQ.MatchUI.scenarioStart(ctx, params.scenario);
    if (params.tutorial) S.tut = YQ.MatchUI.tutStart(ctx);
    if (mode === 'offense' || mode === 'defense') m.ctl.A = mode === 'offense' ? (m.g.off === MY ? 'human' : 'ai') : (m.g.off === MY ? 'ai' : 'human');
    renderer.resize();
    hud(); renderTray();
    m.start();
    if (mode !== 'p2' && m.g.phase === 'preSnap') YQ.autoCall(m);
    raf = requestAnimationFrame(frame);
    if (params.intro) YQ.toast(params.intro, '', 3000);
    return () => { S.exited = true; document.body.classList.remove('in-match'); cancelAnimationFrame(raf); input.detach(); if (App._match === m) { App._match = null; App._renderer = null; } };
  }

  YQ.MatchUI = YQ.MatchUI || {};
  YQ.MatchUI.mount = mount;
  YQ.App.screens.match = { mount };
})();
