/* 诊断脚本：打印自动对局里的安全分、抄截等关键事件的现场。运行：node tests/diag.js [局数] */
const { load } = require('./load');
const YQ = load();
const N = parseInt(process.argv[2] || '3', 10);

for (let s = 1; s <= N; s++) {
  const m = new YQ.Match({ seed: 2000 + s, packId: 'u10', levels: { def: 2, off: 2 }, ctl: { A: 'ai', B: 'ai' }, maxPlays: 400 });
  const log = [];
  let cur = null;
  m.on((e) => {
    if (e.type === 'snapReady') cur = { off: e.off, offCall: e.offCall, defCall: e.defCall, los: m.g.yardline, ev: [] };
    if (e.type === 'sim' && cur && ['handoff', 'throw', 'catch', 'interception', 'flagPull', 'incomplete', 'foul'].includes(e.type)) {
      const sim = m.sim;
      cur.ev.push(e.type + (e.type === 'flagPull' ? '(victim ' + e.victim + '@' + e.x.toFixed(1) + ',by ' + e.by + ')' : '') + (e.type === 'throw' ? '->' + e.target + '@' + e.toX.toFixed(1) : '') + (e.type === 'catch' || e.type === 'interception' ? '@' + e.x.toFixed(1) : ''));
    }
    if (e.type === 'playEnd' && (e.kind === 'safety' || e.kind === 'touchback' || e.kind === 'interception')) {
      log.push('安全分/回阵 球队=' + e.team + ' x=' + e.x.toFixed(1) + ' los=' + cur.los.toFixed(1) + ' 战术=' + cur.offCall.cardId + ' 防守=' + cur.defCall.id + ' t=' + m.sim.t.toFixed(1) + ' | ' + cur.ev.join(' '));
    }
  });
  YQ.autoplay(m);
  const kinds = {};
  for (const r of m.records) kinds[r.result.kind] = (kinds[r.result.kind] || 0) + 1;
  console.log('--- 第 ' + s + ' 局 ' + m.g.scores.A + ':' + m.g.scores.B + '，' + m.records.length + ' 档，' + JSON.stringify(kinds));
  for (const l of log.slice(0, 12)) console.log('  ' + l);
}
