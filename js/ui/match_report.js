/* 腰旗小将 · 比赛界面（三）：赛后——握手致谢、战报、徽章、每日挑战记录、复盘与“换个战术会怎样”
 * 复盘用 Sim 的历史帧原样重播；“换个战术”用同一个随机种子重打这一档（电脑执行），只比较战术本身的差别。
 */
(function () {
  const YQ = window.YQ;
  const U = YQ.Util, R = YQ.RULES, P = YQ.PLAYS, App = YQ.App;
  const F = R.FOULS, UI = YQ.UI, M = YQ.MatchUI;
  const MY = 'A';

  function open(ctx, opt) {
    ctx.S.blocked++;
    return YQ.modal(Object.assign({ onClose: () => { ctx.S.blocked = Math.max(0, ctx.S.blocked - 1); } }, opt));
  }
  M.open = open;

  /* ---------- 比赛结束 ---------- */
  M.finish = function (ctx, e) {
    const m = ctx.m, S = ctx.S, st = ctx.st, mode = ctx.mode, params = ctx.params;
    S.finished = true;
    if (S.sc) return M.scenarioGameEnd(ctx, e);
    if (S.tut && !S.tut.done) M.tutSkip(ctx, true);
    const A = e.scores.A, B = e.scores.B;
    const res = A > B ? 'win' : A < B ? 'loss' : 'draw';
    const sa = e.stats.A, sb = e.stats.B;
    st.recordGame({ win: res === 'win', draw: res === 'draw', tds: sa.td, passYds: sa.passYds, runYds: sa.runYds, pulls: sa.pulls, ints: sa.ints, plays: sa.plays, fouls: sa.fouls, mode });
    if (res === 'win') M.award('b_first');
    if (st.get().stats.plays >= 100) M.award('b_50');
    if (sa.fouls === 0 && sa.plays >= 8) M.award('b_clean');
    if (S.longTd) M.award('b_long');
    if (sa.ints >= 1) M.award('b_int');
    if (S.humanPulls >= 5) M.award('b_pull5');
    if (res === 'win' && S.minDiff2 <= -8) M.award('b_comeback');
    M.checkBadges(ctx);
    if (mode === 'daily') {
      // 每日挑战得分：胜负 + 净胜分 + 零犯规奖励
      const pts = (res === 'win' ? 10 : res === 'draw' ? 5 : 0) + Math.min(7, Math.abs(A - B)) + (sa.fouls === 0 ? 3 : 0);
      st.update((p) => {
        const today = U.ymd();
        if (!p.daily || p.daily.date !== today) {
          const y = new Date(); y.setDate(y.getDate() - 1);
          p.daily = { date: today, score: pts, streak: p.daily && p.daily.date === U.ymd(y) ? p.daily.streak + 1 : 1, best: pts };
        } else { p.daily.score = Math.max(p.daily.score, pts); p.daily.best = Math.max(p.daily.best || 0, pts); }
        if (p.daily.streak >= 7) p._daily7 = true;
      });
      if (st.get()._daily7) M.award('b_daily7');
    }
    // 先握手，再看战报；带 onEnd 的模式（赛季、每日挑战）在战报点“继续”时才结算
    const md = open(ctx, { title: '比赛结束', sub: '不管输赢，先握手——这是腰旗橄榄球的规矩', closable: false });
    md.body.append(
      YQ.h('div', { class: 'panel navy', style: { textAlign: 'center' } },
        YQ.h('div', { class: 'row', style: { justifyContent: 'center', gap: '1.2em', fontSize: '1.7rem', fontFamily: 'var(--font-display)' } }, ctx.myTeam.name, A + ' : ' + B, ctx.opp.name)),
      YQ.h('div', { class: 'row', style: { justifyContent: 'center', fontSize: '3rem', margin: '0.2rem 0' } }, YQ.icon('shake')),
      YQ.h('div', { class: 'muted', style: { textAlign: 'center' } }, ctx.myTeam.name + ' ⇄ ' + ctx.opp.name));
    md.setActions([{ label: '握手致谢', cls: 'btn-primary', icon: 'shake', onClick: (mm) => { M.award('b_shake'); YQ.sfx('cheer'); mm.close(); setTimeout(() => M.report(ctx, e, res), 250); } }]);
  };

  /* ---------- 战报 ---------- */
  M.report = function (ctx, e, res) {
    const m = ctx.m, S = ctx.S, st = ctx.st, sa = e.stats.A, sb = e.stats.B, LVN = (YQ.AI.DEF_LEVELS[ctx.level] || {}).name;
    const md = open(ctx, { title: res === 'win' ? '胜利！' : res === 'draw' ? '平局' : '惜败', wide: true, closable: true });
    const rows = [
      ['达阵', sa.td + (sa.defTd6 || 0), sb.td + (sb.defTd6 || 0)],
      ['传球（完成 / 出手）', sa.passComp + ' / ' + sa.passAtt, sb.passComp + ' / ' + sb.passAtt],
      ['传球码数', Math.round(sa.passYds), Math.round(sb.passYds)],
      ['跑球（次数 / 码）', sa.runPlays + ' / ' + Math.round(sa.runYds), sb.runPlays + ' / ' + Math.round(sb.runYds)],
      ['抄截', sa.ints, sb.ints],
      ['拔旗', sa.pulls, sb.pulls],
      ['四档转换', sa.fourthConv + ' / ' + sa.fourthAtt, sb.fourthConv + ' / ' + sb.fourthAtt],
      ['犯规', sa.fouls, sb.fouls],
    ];
    const hi = [];
    if (S.maxGain >= 8) hi.push('单档最长推进 ' + Math.round(S.maxGain) + ' 码');
    if (S.humanPulls) hi.push('亲手拔旗 ' + S.humanPulls + ' 次');
    if (sa.fourthConv) hi.push('四档转换 ' + sa.fourthConv + ' 次');
    if (sa.fouls === 0 && sa.plays >= 8) hi.push('全场零犯规');
    if (!hi.length) hi.push('全场打完，没有犯规就是好球');
    const fouls = [];
    for (const r of m.records) for (const f of r.fouls) if (!fouls.includes(f)) fouls.push(f);
    md.body.append(
      YQ.h('div', { class: 'panel navy', style: { textAlign: 'center' } },
        YQ.h('div', { style: { fontSize: '2.6rem', fontFamily: 'var(--font-display)', lineHeight: 1.1 } }, e.scores.A + ' : ' + e.scores.B),
        YQ.h('div', null, ctx.myTeam.name + ' 对 ' + ctx.opp.name + (e.ot ? '（加时）' : '')),
        YQ.h('div', { class: 'small', style: { color: '#cfd9ea' } }, m.pack.name + ' · 对手：' + LVN + ' · 共 ' + e.plays + ' 档')),
      YQ.h('table', { class: 'table' },
        YQ.h('tr', null, YQ.h('th'), YQ.h('th', null, ctx.myTeam.name), YQ.h('th', null, ctx.opp.name)),
        rows.map((r) => YQ.h('tr', null, YQ.h('td', null, r[0]), YQ.h('td', { style: { fontWeight: 700 } }, r[1]), YQ.h('td', null, r[2])))),
      YQ.h('div', { class: 'panel orange' }, YQ.h('b', null, '亮点：'), hi.join(' · ')),
      YQ.h('div', { class: 'panel' },
        YQ.h('b', null, fouls.length ? '这一场遇到的规则：' : '这一场很干净'),
        fouls.length ? YQ.h('div', { class: 'row', style: { marginTop: '0.3em' } }, fouls.map((f) => YQ.h('span', { class: 'chip red' }, F[f].name, ' ', UI.stars(st.mastery(f), 3)))) : YQ.h('span', { class: 'muted' }, '没有犯规。到「规则图鉴」里看看还没遇到的规则吧。')),
      YQ.h('p', { class: 'muted small' }, '复盘里可以重播关键档，也可以换个战术看看结果有什么不同。'));
    const again = { label: '再来一局', icon: 'refresh', onClick: () => App.go('match', Object.assign({}, ctx.params, { onEnd: null, intro: null })) };
    md.setActions([again,
      { label: '复盘关键档', icon: 'repeat', onClick: (mm) => { mm.close(); M.review(ctx, { onBack: () => M.report(ctx, e, res) }); } },
      { label: ctx.params.onEnd ? '继续' : '返回首页', cls: 'btn-primary', icon: ctx.params.onEnd ? 'next' : 'home', onClick: (mm) => { const f = ctx.params.onEnd; mm.close(); if (f) f(e); else App.go('home'); } }]);
  };

  /* ---------- 复盘 ---------- */
  const keyPlay = (r) => r.fouls.length > 0 || ['touchdown', 'safety', 'interception'].includes(r.result && r.result.kind) || (r.result && r.result.kind === 'flagPull' && r.result.team !== 'O') || r.down === 4 || r.isTry;
  M.review = function (ctx, opt) {
    opt = opt || {};
    const m = ctx.m, S = ctx.S;
    let keyOnly = opt.keyOnly !== false;
    const md = open(ctx, { title: '复盘', sub: '每一档都能重播；你做决定的档位，还可以换个战术重打一遍', wide: true });
    const list = YQ.h('div', { class: 'list' });
    const drawList = () => {
      YQ.clear(list);
      const rs = m.records.filter((r) => !keyOnly || keyPlay(r));
      if (!rs.length) list.append(YQ.h('div', { class: 'empty' }, YQ.icon('info'), '没有关键档'));
      for (const r of rs) list.append(rowEl(r));
    };
    const rowEl = (r) => {
      const e = pseudo(m, S, r);
      const t = UI.resultText(e, (S.meta[r.n] || {}).events || [], MY);
      const mine = r.off === MY;
      return YQ.h('div', { class: 'item', style: { cursor: 'default' } },
        YQ.h('span', { class: 'chip ' + (r.fouls.length ? 'red' : r.result.kind === 'touchdown' ? 'orange' : '') }, r.isTry ? '附加分' : '第 ' + r.down + ' 档'),
        YQ.h('div', { class: 't' }, t.big, YQ.h('div', { class: 'd' }, (mine ? '你方进攻' : '你方防守') + ' · ' + (r.isTry ? '' : '差 ' + Math.round(r.toGo) + ' 码 · ') + P.cardById[r.offCall.cardId].name + ' 对 ' + P.defById[r.defCall.id].name + (r.fouls.length ? ' · ' + r.fouls.map((f) => F[f].name).join('、') : ''))),
        mine ? YQ.btn('换个战术', () => M.whatIf(ctx, r), 'btn-sm', 'swap') : null,
        YQ.btn('重播', () => M.replay(ctx, r), 'btn-sm btn-teal', 'play'));
    };
    md.body.append(YQ.h('div', { class: 'seg' },
      YQ.h('button', { class: keyOnly ? 'on' : '', type: 'button', onclick: (ev) => { keyOnly = true; sync(ev); } }, '只看关键档'),
      YQ.h('button', { class: keyOnly ? '' : 'on', type: 'button', onclick: (ev) => { keyOnly = false; sync(ev); } }, '全部')), list);
    const sync = (ev) => { for (const b of ev.currentTarget.parentNode.children) b.classList.remove('on'); ev.currentTarget.classList.add('on'); drawList(); };
    drawList();
    md.setActions([{ label: opt.onBack ? '返回战报' : '关闭', cls: 'btn-primary', icon: 'check', onClick: (mm) => { mm.close(); if (opt.onBack) opt.onBack(); } }]);
  };
  // 把一档的记录还原成 resultText 需要的形状
  function pseudo(m, S, r) {
    return { kind: r.result.kind, off: r.off, team: r.result.team, gain: r.result.team === 'O' ? r.result.x - r.yardline : 0, isTry: r.isTry, preview: r.preview, foul: r.result.foul || null, foulTeam: r.result.foulTeam || null };
  }
  M.replay = function (ctx, r) {
    const md = open(ctx, { title: '重播：第 ' + r.n + ' 档', sub: '第 ' + r.down + ' 档 · ' + P.cardById[r.offCall.cardId].name + ' 对 ' + P.defById[r.defCall.id].name });
    const wrap = YQ.h('div', { class: 'clipwrap' }, YQ.h('canvas'), YQ.h('div', { class: 'tag' }, '重播'));
    md.body.append(wrap);
    const offTeam = r.off === MY ? ctx.myTeam : ctx.opp;
    const cp = new YQ.ClipPlayer(wrap.querySelector('canvas'), { colO: offTeam.color, colD: r.off === MY ? ctx.opp.color : ctx.myTeam.color, nameO: offTeam.name, nameD: r.off === MY ? ctx.opp.name : ctx.myTeam.name, loop: true });
    cp.loadHistory(ctx.S.meta[r.n]);
    M.onModalGone(md, () => cp.destroy());
    md.setActions([{ label: '关闭', cls: 'btn-primary', icon: 'check' }]);
  };

  /* ---------- 换个战术会怎样 ---------- */
  M.whatIf = function (ctx, r) {
    const m = ctx.m;
    const md = open(ctx, { title: '换个战术会怎样？', sub: '同一个局面、同一个随机种子，电脑替你把这一档重打一遍——只比较战术本身的差别', wide: true });
    const mineOff = r.off === MY;
    const orig = pseudo(m, ctx.S, r);
    const origText = UI.resultText(orig, (ctx.S.meta[r.n] || {}).events || [], MY).big;
    md.body.append(YQ.h('p', null, '第 ' + r.n + ' 档（' + (mineOff ? '你进攻，选了「' + P.cardById[r.offCall.cardId].name : '你防守，选了「' + P.defById[r.defCall.id].name) + '」）：' + origText + (orig.gain > 0 && mineOff ? '，推进 ' + Math.round(orig.gain) + ' 码' : '')));
    const out = YQ.h('div', { class: 'stack' });
    const grid = YQ.h('div', { class: 'grid ' + (mineOff ? 'cols-4' : 'cols-2') });
    const offPool = ctx.myCards ? ctx.myCards() : P.cards; // 只用这个档案自己的战术卡，别的档案的自定义战术不出现
    const opts = mineOff ? offPool.map((c) => [c.id, c.name]).filter((x) => x[0] !== r.offCall.cardId) : P.defense.map((d) => [d.id, d.name]).filter((x) => x[0] !== r.defCall.id);
    for (const [id, name] of opts) {
      grid.append(YQ.btn(name, () => {
        const res = runAlt(ctx, r, mineOff ? { cardId: id, mirror: r.offCall.mirror } : r.offCall, mineOff ? r.defCall : { id });
        YQ.clear(out);
        const e2 = { kind: res.kind, off: r.off, team: res.team, gain: res.gain, isTry: r.isTry, preview: null };
        const t2 = UI.resultText(e2, res.events, MY);
        out.append(YQ.h('div', { class: 'panel ' + (better(res, orig, mineOff) ? 'teal' : 'orange') },
          YQ.h('b', null, '换成「' + name + '」：' + t2.big),
          YQ.h('div', { class: 'small muted' }, res.foul ? '出现犯规：' + F[res.foul].name : (res.gain > 0 ? '推进 ' + Math.round(res.gain) + ' 码' : '没有推进'))),
          YQ.h('div', { class: 'row' }, YQ.btn('看重播', () => M.replayMeta(ctx, res.meta, '重播：换成「' + name + '」'), 'btn-sm btn-teal', 'play'), YQ.h('span', { class: 'small muted' }, '一次重打有偶然性，换个战术不代表一定更好')));
        YQ.sfx('swoosh');
      }, 'btn-sm'));
    }
    md.body.append(grid, out);
    md.setActions([{ label: '关闭', cls: 'btn-primary', icon: 'check' }]);
  };
  function better(res, orig, mineOff) {
    if (mineOff) return res.kind === 'touchdown' || (res.gain > orig.gain + 3 && !res.foul);
    return (res.gain < orig.gain - 3 && !res.foul) || (res.team !== 'O' && orig.team === 'O');
  }
  // 用同一个随机种子把这一档重打一遍（全部由电脑执行）
  function runAlt(ctx, r, offCall, defCall) {
    const m = ctx.m;
    const sim = new YQ.Sim(U.hashStr(m.cfg.seed + ':sim:' + r.n));
    sim.setup({ los: r.yardline, toGoX: r.toGoX, offCall, defCall, human: { O: false, D: false }, levels: { def: m.cfg.levels.def, off: m.cfg.levels.off }, isTry: r.isTry });
    sim.contactRule = true;
    sim.snap();
    let guard = 0;
    while (sim.phase === 'live' && guard++ < 3000) sim.tick();
    return { meta: YQ.metaFromSim(sim), kind: sim.result.kind, team: sim.result.team, gain: sim.result.team === 'O' ? sim.result.x - r.yardline : 0, foul: sim.result.foul || null, events: sim.events };
  }
  M.replayMeta = function (ctx, meta, title) {
    const md = open(ctx, { title: title || '重播' });
    const wrap = YQ.h('div', { class: 'clipwrap' }, YQ.h('canvas'));
    md.body.append(wrap);
    const cp = new YQ.ClipPlayer(wrap.querySelector('canvas'), { loop: true });
    cp.loadHistory(meta);
    M.onModalGone(md, () => cp.destroy());
    md.setActions([{ label: '关闭', cls: 'btn-primary', icon: 'check' }]);
  };
})();
