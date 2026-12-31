/* 传球诊断：按出手深度分档统计结果。运行：node tests/diag_pass.js [局数] [防守等级] */
const { load } = require('./load');
const YQ = load();
const N = parseInt(process.argv[2] || '12', 10);
const LV = parseInt(process.argv[3] || '2', 10);

const buckets = {};
const byCard = {};
const samples = [];
for (let s = 1; s <= N; s++) {
  const m = new YQ.Match({ seed: 7000 + s, packId: 'u10', levels: { def: LV, off: Math.min(4, LV + 1) }, ctl: { A: 'ai', B: 'ai' }, maxPlays: 400, ot: false });
  let info = null;
  m.on((e) => {
    if (e.type !== 'playEnd') return;
    const sim = m.sim;
    const rec = m.records[m.records.length - 1];
    const th = sim.events.find((ev) => ev.type === 'throw');
    const card = rec.offCall.cardId;
    const c = byCard[card] || (byCard[card] = { n: 0, throw: 0, catch: 0, yds: 0 });
    c.n++;
    if (!th) return;
    const qb = sim.byId[th.passer];
    const depth = th.toX - rec.yardline;
    const b = depth < 3 ? '0-3' : depth < 8 ? '3-8' : depth < 16 ? '8-16' : '16+';
    const k = buckets[b] || (buckets[b] = { att: 0, catch: 0, int: 0, inc: 0, drop: 0, noRecv: 0, yds: 0, t: 0 });
    k.att++; k.t += th.t; c.throw++;
    const r = e.kind;
    const ev = sim.events;
    if (r === 'flagPull' || r === 'outOfBounds' || r === 'touchdown') { if (ev.some((x) => x.type === 'catch')) { k.catch++; k.yds += e.x - rec.yardline; c.catch++; c.yds += e.x - rec.yardline; } }
    if (r === 'incomplete') {
      k.inc++;
      if (ev.some((x) => x.type === 'drop')) k.drop++;
      else k.noRecv++;
    }
    if (ev.some((x) => x.type === 'interception')) k.int++;
    if (b === '16+' && samples.length < 6) samples.push({ card, def: rec.defCall.id, t: th.t.toFixed(2), depth: depth.toFixed(1), kind: r, target: th.target, evs: ev.filter((x) => ['throw', 'catch', 'drop', 'incomplete', 'interception', 'arrive'].includes(x.type)).map((x) => x.type + (x.type === 'arrive' ? '(' + x.near.toFixed(1) + '/' + x.defenders + ')' : '')).join(' ') });
  });
  YQ.autoplay(m);
}
console.log('防守等级 ' + LV);
for (const b of Object.keys(buckets)) { const k = buckets[b]; console.log('  深度 ' + b + ' 码：出手 ' + k.att + '，接住 ' + k.catch + '（' + (100 * k.catch / k.att).toFixed(0) + '%），抄截 ' + k.int + '，未完成 ' + k.inc + '（脱手 ' + k.drop + '，没人够到 ' + k.noRecv + '），接住后均 ' + (k.catch ? (k.yds / k.catch).toFixed(1) : '-') + ' 码，平均出手时刻 ' + (k.t / k.att).toFixed(2) + ' 秒'); }
for (const c of Object.keys(byCard)) console.log('  战术 ' + c + '：' + byCard[c].n + ' 档，出手 ' + byCard[c].throw + '，接住 ' + byCard[c].catch + '，接住均 ' + (byCard[c].catch ? (byCard[c].yds / byCard[c].catch).toFixed(1) : '-'));
for (const x of samples) console.log('  样本 ' + JSON.stringify(x));
