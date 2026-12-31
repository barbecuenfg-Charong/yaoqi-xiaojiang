/* 腰旗小将 · 赛季：新手赛 → 城市赛 → 全国赛，每级 4 队单循环，前两名晋级
 * 积分：胜 3、平 2、负 1（中橄协 U 系列竞赛规程）；同分依次比相互胜负、净胜分、总得分。
 * 你打你的那场，同组另一场由电脑对打（真的跑一遍比赛引擎）。
 */
(function () {
  const YQ = window.YQ;
  const U = YQ.Util, App = YQ.App, S = YQ.SEASON;
  const MY = 'A';
  // 四队单循环的三轮对阵（用球队 id）：[ [a,b], [c,d] ]，下一轮交换主客
  const pairsOf = (g) => [[[g[0], g[1]], [g[2], g[3]]], [[g[0], g[2]], [g[3], g[1]]], [[g[0], g[3]], [g[1], g[2]]]];
  const LV = (n) => (YQ.AI.DEF_LEVELS[n] || YQ.AI.DEF_LEVELS[1]).name;

  function blank(tier) {
    const T = S.TIERS[tier];
    const group = [MY].concat(T.teams.slice());
    const table = {};
    for (const id of group) table[id] = { pts: 0, pf: 0, pa: 0, w: 0, d: 0, l: 0 };
    return { tier, round: 0, group, table, results: [], status: 'playing' };
  }
  const nameOf = (id) => (id === MY ? App.store.get().name + '的球队' : S.TEAMS[id].name);
  const teamOf = (id) => (id === MY ? { name: nameOf(id), abbr: '我', color: '#ff7a1a', color2: '#fff1dc' } : Object.assign({ abbr: S.TEAMS[id].name.slice(1, 2) }, S.TEAMS[id]));
  function record(season, home, away, hs, as) {
    const th = season.table[home], ta = season.table[away];
    th.pf += hs; th.pa += as; ta.pf += as; ta.pa += hs;
    if (hs > as) { th.pts += 3; th.w++; ta.pts += 1; ta.l++; } else if (hs < as) { ta.pts += 3; ta.w++; th.pts += 1; th.l++; } else { th.pts += 2; ta.pts += 2; th.d++; ta.d++; }
    season.results.push({ home, away, hs, as });
  }
  // 排名：积分 → 相互胜负（两两）→ 净胜分 → 总得分
  function rank(season) {
    const ids = season.group.slice();
    const beat = (a, b) => season.results.some((r) => (r.home === a && r.away === b && r.hs > r.as) || (r.home === b && r.away === a && r.as > r.hs));
    return ids.sort((a, b) => {
      const ta = season.table[a], tb = season.table[b];
      if (tb.pts !== ta.pts) return tb.pts - ta.pts;
      if (beat(a, b) && !beat(b, a)) return -1;
      if (beat(b, a) && !beat(a, b)) return 1;
      if (tb.pf - tb.pa !== ta.pf - ta.pa) return tb.pf - tb.pa - (ta.pf - ta.pa);
      return tb.pf - ta.pf;
    });
  }
  function simOther(season, home, away) {
    const lh = home === MY ? 2 : S.TEAMS[home].level, la = away === MY ? 2 : S.TEAMS[away].level;
    const m = new YQ.Match({ seed: (Math.random() * 1e9) >>> 0, ctl: { A: 'ai', B: 'ai' }, levels: { def: Math.round((lh + la) / 2), off: Math.round((lh + la) / 2) }, teamB: away === MY ? {} : Object.assign({}, S.TEAMS[away]), defBias: away === MY ? null : S.TEAMS[away].bias });
    YQ.autoplay(m);
    record(season, home, away, m.g.scores.A, m.g.scores.B);
  }

  /* ---------- 一场打完后结算：记你的比分 → 电脑打同轮另一场 → 进入下一轮 ---------- */
  YQ.Season = {};
  YQ.Season.blank = blank; YQ.Season.record = record; YQ.Season.rank = rank; // 自动测试用
  YQ.Season.afterMyMatch = function (e) {
    const st = App.store, p = st.get();
    const sea = p.season;
    if (!sea) return App.go('season');
    const r = sea.round, pairs = pairsOf(sea.group)[r];
    const mine = pairs.find((x) => x.includes(MY));
    const oppId = mine[0] === MY ? mine[1] : mine[0];
    const iAmHome = mine[0] === MY;
    record(sea, iAmHome ? MY : oppId, iAmHome ? oppId : MY, iAmHome ? e.scores.A : e.scores.B, iAmHome ? e.scores.B : e.scores.A);
    const other = pairs.find((x) => !x.includes(MY));
    simOther(sea, other[0], other[1]);
    sea.round++;
    if (sea.round >= 3) {
      const rk = rank(sea).indexOf(MY) + 1;
      sea.finalRank = rk;
      if (rk <= 2) {
        if (sea.tier === 0) { YQ.MatchUI.award('b_season1'); sea.status = 'promoted'; }
        else if (sea.tier === 1) { YQ.MatchUI.award('b_season2'); sea.status = 'promoted'; }
        else sea.status = rk === 1 ? 'champion' : 'runnerup';
        if (rk === 1 && sea.tier === 2) YQ.MatchUI.award('b_champ');
      } else sea.status = 'out';
    }
    st.save();
    App.go('season');
  };

  function mount(root) {
    const st = App.store, p = st.get();
    const page = YQ.h('div', { class: 'page' });
    const body = YQ.h('div', { class: 'page-body' });
    page.append(YQ.h('div', { class: 'page-top' }, YQ.btn(null, () => App.go('home'), 'btn-ghost btn-icon', 'back'), YQ.h('div', { class: 'title' }, '赛季')), body);
    root.append(page);
    const inner = YQ.h('div', { class: 'page-inner' });
    body.append(inner);
    const sea = p.season;
    // 阶梯
    const steps = S.TIERS.map((t, i) => {
      const stCls = !sea ? '' : i < sea.tier || (sea.status === 'promoted' && i === sea.tier) ? 'done' : i === sea.tier ? 'on' : '';
      return [i ? YQ.icon('next') : null, YQ.h('span', { class: 'step ' + stCls }, t.cup + ' ' + t.name + '（' + t.sub + '）')];
    });
    inner.append(YQ.h('div', { class: 'panel' }, YQ.h('div', { class: 'tier' }, steps)));
    if (!sea) {
      inner.append(YQ.h('div', { class: 'panel' }, YQ.h('h3', null, '从新手赛开始'), YQ.h('p', { class: 'muted' }, '每一级和三支球队单循环，前三名有两张晋级票。积分：胜 3、平 2、负 1。对手一场比一场难，还会带上自己的打法。'),
        YQ.h('div', { class: 'row' }, YQ.btn('开始新赛季', () => { st.update((pp) => { pp.season = blank(0); }); App.go('season'); }, 'btn-primary btn-lg', 'trophy'))));
      return () => {};
    }
    const T = S.TIERS[sea.tier], rk = rank(sea);
    // 结算
    if (sea.status !== 'playing') {
      const ok = sea.status !== 'out';
      inner.append(YQ.h('div', { class: 'panel ' + (ok ? 'teal' : 'orange') },
        YQ.h('h3', null, sea.status === 'champion' ? '🏆 全国赛冠军！' : sea.status === 'runnerup' ? '全国赛亚军' : sea.status === 'promoted' ? T.name + '出线！' : T.name + '没出线'),
        YQ.h('p', null, sea.status === 'champion' ? '从新手赛一路打到全国赛第一。你已经是一个会读防守、会叫战术的小将了。' : sea.status === 'runnerup' ? '只差一步。再打一个赛季，把冠军拿回来。' : sea.status === 'promoted' ? '小组第 ' + sea.finalRank + '，晋级下一级。下一级的对手会新的打法。' : '小组第 ' + sea.finalRank + '。回到「专项训练」和「情景挑战」补一补，再来。'),
        YQ.h('div', { class: 'row' },
          sea.status === 'promoted' ? YQ.btn('进入' + S.TIERS[sea.tier + 1].name, () => { st.update((pp) => { pp.season = blank(sea.tier + 1); }); App.go('season'); }, 'btn-primary btn-lg', 'next') : null,
          sea.status !== 'promoted' ? YQ.btn(sea.status === 'out' ? '这一级再打一次' : '再打一个赛季', () => { st.update((pp) => { pp.season = blank(sea.status === 'out' ? sea.tier : 0); }); App.go('season'); }, 'btn-primary btn-lg', 'refresh') : null,
          YQ.btn('先去练练', () => App.go('home'), '', 'coach'))));
    }
    // 小组积分榜
    const teamCell = (id) => { const t = teamOf(id); return YQ.h('span', { class: 'tn' }, YQ.h('span', { class: 'jersey', style: { background: t.color, width: '1.1em', height: '1.1em' } }), id === MY ? t.name : t.name, YQ.h('span', { class: 'chip' }, id === MY ? '你' : LV(S.TEAMS[id].level))); };
    inner.append(YQ.h('div', { class: 'panel' }, YQ.h('h3', null, T.name + ' · 小组积分榜'),
      YQ.h('table', { class: 'table' }, YQ.h('tr', null, YQ.h('th', null, '球队'), YQ.h('th', null, '胜'), YQ.h('th', null, '平'), YQ.h('th', null, '负'), YQ.h('th', null, '得/失'), YQ.h('th', null, '积分')),
        rk.map((id, i) => { const t = sea.table[id]; return YQ.h('tr', { style: id === MY ? { background: 'var(--orange-soft)' } : null }, YQ.h('td', null, (i + 1) + '. ', teamCell(id)), YQ.h('td', null, t.w), YQ.h('td', null, t.d), YQ.h('td', null, t.l), YQ.h('td', null, t.pf + ' / ' + t.pa), YQ.h('td', { style: { fontWeight: 800 } }, t.pts)); })),
      YQ.h('p', { class: 'small muted' }, '同分先比相互胜负，再比净胜分、总得分。')));
    // 赛程
    const list = YQ.h('div', { class: 'list' });
    pairsOf(sea.group).forEach((pairs, r) => {
      list.append(YQ.h('div', { class: 'small muted', style: { marginTop: '0.3rem' } }, '第 ' + (r + 1) + ' 轮'));
      for (const [h, a] of pairs) {
        const res = sea.results.find((x) => x.home === h && x.away === a);
        const mine = h === MY || a === MY;
        const oppId = h === MY ? a : h;
        list.append(YQ.h('div', { class: 'fixture' + (mine ? ' mine' : '') },
          YQ.h('div', { class: 'tn' }, teamOf(h).name, h === MY ? YQ.h('span', { class: 'chip orange' }, '你') : null),
          res ? YQ.h('div', { class: 'sc' }, res.hs + ' : ' + res.as) : mine && r === sea.round ? YQ.btn('开打', () => start(oppId, h === MY), 'btn-primary btn-sm', 'play') : YQ.h('div', { class: 'sc next' }, mine ? '待打' : '同轮自动进行'),
          YQ.h('div', { class: 'tn r' }, a === MY ? YQ.h('span', { class: 'chip orange' }, '你') : null, teamOf(a).name)));
        if (mine && !res) { const o = S.TEAMS[oppId]; if (o) list.append(YQ.h('div', { class: 'small muted', style: { padding: '0 0.3rem' } }, '对手「' + o.name + '」：' + o.tip)); }
      }
    });
    inner.append(YQ.h('div', { class: 'panel' }, YQ.h('h3', null, '赛程'), list));
    inner.append(YQ.h('p', { class: 'small muted' }, '重新开始会清掉本赛季成绩。'), YQ.btn('重新开始赛季', () => YQ.confirm('重新开始赛季？', '本赛季的成绩会清掉。').then((ok) => { if (ok) { st.update((pp) => { pp.season = blank(0); }); App.go('season'); } }), 'btn-sm'));
    return () => {};
  }
  function start(oppId, iAmHome) {
    const o = S.TEAMS[oppId];
    const opp = { name: o.name, abbr: o.abbr, color: o.color, color2: o.color2 };
    const params = { mode: 'season', level: o.level, teamB: opp, defBias: o.bias, ot: true, onEnd: (e) => YQ.Season.afterMyMatch(e), intro: S.TIERS[App.store.get().season.tier].name + '：对阵 ' + o.name + '（' + LV(o.level) + '）' };
    App.go('match', iAmHome ? params : Object.assign({}, params, { firstOff: 'B' }));
  }

  YQ.App.screens.season = { mount };
})();
