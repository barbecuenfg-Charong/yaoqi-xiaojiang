/* 平衡调参报告：按防守等级打印自动对局的各项指标。运行：node tests/tune.js [每级局数] */
const { load } = require('./load');
const YQ = load();
const N = parseInt(process.argv[2] || '30', 10);
const pack = process.argv[3] || 'u10';

const med = (arr) => { if (!arr.length) return NaN; const a = arr.slice().sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };

for (let lv = 1; lv <= 4; lv++) {
  const t = { games: 0, plays: 0, pts: 0, td: 0, att: 0, comp: 0, ints: 0, big: 0, gain: [], near: [], saf: 0, run: 0, runYds: 0, sacks: 0, yac: [], firstDown: 0, series: 0, turnoverDowns: 0, score: [] };
  for (let s = 1; s <= N; s++) {
    const m = new YQ.Match({ seed: 5000 + s * 7 + lv, packId: pack, levels: { def: lv, off: Math.min(4, lv + 1) }, ctl: { A: 'ai', B: 'ai' }, maxPlays: 400, ot: false });
    let thrown = null;
    m.on((e) => {
      if (e.type === 'sim') {
        if (e.type === 'throw') thrown = { x: e.passer ? m.sim.byId[e.passer].x : 0, to: e.toX };
        return;
      }
      if (e.type !== 'playEnd') return;
      const r = m.sim.result;
      const c = m.playStats(m.sim);
      t.att += c.throw; t.comp += c.catch; t.ints += c.int; t.run += c.handoff;
      for (const ev of m.sim.events) {
        if (ev.type === 'throw') thrown = { x: m.sim.byId[ev.passer].x, to: ev.toX };
        if (ev.type === 'arrive') t.near.push(ev.near);
        if (ev.type === 'catch') t.yac.push(r.x - ev.x);
        if (ev.type === 'handoff') t.runYds += r.x - ev.x;
      }
      if (e.kind === 'touchdown' && e.team === 'O' && !e.isTry) t.td++;
      if (e.kind === 'safety') t.saf++;
      if (e.team === 'O' && e.gain >= 20) t.big++;
      if (e.team === 'O' && e.kind === 'flagPull' && e.gain < 0 && c.throw === 0 && c.handoff === 0) t.sacks++;
    });
    m.on((e) => { if (e.type === 'series') t.series++; if (e.type === 'turnoverDowns') t.turnoverDowns++; });
    YQ.autoplay(m);
    if (m.g.phase !== 'done') continue;
    t.games++;
    t.plays += m.records.length;
    t.pts += m.g.scores.A + m.g.scores.B;
    t.score.push(m.g.scores.A, m.g.scores.B);
  }
  const g = t.games || 1;
  console.log(
    '等级 ' + lv + ' ' + YQ.AI.DEF_LEVELS[lv].name + '：' + g + ' 局 | 场均 ' + (t.plays / g).toFixed(0) + ' 档，总得分 ' + (t.pts / g).toFixed(1) + '（单队中位 ' + med(t.score) + '），进攻达阵 ' + (t.td / g).toFixed(1) +
    ' | 传球 ' + (t.att / g).toFixed(1) + ' 次/场，命中率 ' + (t.att ? (100 * t.comp / t.att).toFixed(0) : 0) + '%，接球后均推进 ' + (t.yac.length ? (t.yac.reduce((a, b) => a + b, 0) / t.yac.length).toFixed(1) : '-') +
    ' | 抄截 ' + (t.ints / g).toFixed(1) + '，20 码以上 ' + (t.big / g).toFixed(1) + '，按死 ' + (t.sacks / g).toFixed(1) +
    ' | 跑球 ' + (t.run / g).toFixed(1) + ' 次均 ' + (t.run ? (t.runYds / t.run).toFixed(1) : '-') + ' 码 | 安全分 ' + (t.saf / g).toFixed(2) +
    ' | 系列数 ' + (t.series / g).toFixed(1) + '，四档失败 ' + (t.turnoverDowns / g).toFixed(1) + ' | 落点最近防守人中位 ' + med(t.near).toFixed(2) + ' 码'
  );
}
