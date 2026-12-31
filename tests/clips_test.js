/* 教学片段自检：每个片段在多个种子下都必须摆出预期局面。运行：node tests/clips_test.js [种子数] */
const { load } = require('./load');
const YQ = load();
const N = parseInt(process.argv[2] || '20', 10);
let fail = 0, total = 0;
for (const id of Object.keys(YQ.LEARN.CLIPS)) {
  const c = YQ.LEARN.CLIPS[id];
  const bad = [];
  let last = null;
  for (let s = 1; s <= N; s++) {
    total++;
    if (!YQ.Clips.check(c, s)) {
      fail++;
      const r = YQ.Clips.run(c, s);
      bad.push((r.foul ? 'foul:' + r.foul : '') + (r.dead ? ' dead:' + r.dead : '') + ' kind:' + r.kind + ' t=' + r.t.toFixed(2));
    }
    if (s === 1) last = YQ.Clips.run(c, s);
  }
  const t1 = last ? last.t.toFixed(2) : '-';
  console.log((bad.length ? 'X ' : 'OK ') + id.padEnd(14) + ' 期望 ' + c.expect.padEnd(26) + ' 实际(种子1) ' + ((last.foul || '-') + (last.dead ? '+' + last.dead : '') + ' ' + last.kind).padEnd(30) + ' 时长 ' + t1 + 's' + (bad.length ? '   失败种子 ' + bad.length + '/' + N + ' 例: ' + bad.slice(0, 3).join(' | ') : ''));
  if (bad.length) fail = fail;
}
// 内容完整性
const L = YQ.LEARN, F = YQ.RULES.FOULS;
const problems = [];
for (const l of L.LESSONS) {
  for (const r of l.rules) if (!F[r] && !L.CODEX.some((c) => c.id === r)) problems.push(l.id + ' 未知规则 ' + r);
  for (const p of l.pairs) for (const c of p) if (!L.CLIPS[c]) problems.push(l.id + ' 未知片段 ' + c);
  for (const q of l.quiz) if (!L.QUIZ.some((x) => x.id === q)) problems.push(l.id + ' 未知题 ' + q);
  if (!L.SCENARIOS.some((s) => s.id === l.scenario)) problems.push(l.id + ' 未知情景 ' + l.scenario);
}
for (const q of L.QUIZ) if (q.answer && !F[q.answer]) problems.push(q.id + ' 答案未知 ' + q.answer);
for (const s of L.SCENARIOS) { if (!s.state.scores) problems.push(s.id + ' 缺 scores'); }
for (const id of Object.keys(F)) if (!L.COACH[id]) problems.push('犯规缺教法 ' + id);
for (const id of Object.keys(L.COACH)) if (!F[id]) problems.push('教法多出 ' + id);
for (const p of problems) console.log('  内容问题：' + p);
console.log('片段 ' + total + ' 次运行，失败 ' + fail + '；内容问题 ' + problems.length);
process.exit(fail || problems.length ? 1 : 0);
