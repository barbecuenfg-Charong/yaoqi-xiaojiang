/* 规则单元测试 + 无人对局不变量校验。运行：node tests/run_tests.js [对局数] */
const { load } = require('./load');
const YQ = load();

let pass = 0, fail = 0;
const fails = [];
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; fails.push(name + ' :: ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + '期望 ' + JSON.stringify(b) + '，实际 ' + JSON.stringify(a)); }
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }
function near(a, b, tol, msg) { if (Math.abs(a - b) > tol) throw new Error((msg ? msg + ': ' : '') + '期望 ' + b + '±' + tol + '，实际 ' + a); }

const DT = YQ.SIM.DT;
function runTicks(sim, n, untilDead) {
  for (let i = 0; i < n; i++) { sim.tick(); if (untilDead && sim.phase === 'dead') return i; }
  return n;
}
function mkSim(los, offCall, defCall, human, levels, seed) {
  const sim = new YQ.Sim(seed == null ? 12345 : seed);
  sim.setup({ los, offCall, defCall, human: human || { O: false, D: false }, levels: levels || { def: 1, off: 1 } });
  sim.snap();
  return sim;
}
function mkMatch(cfg) {
  return new YQ.Match(Object.assign({ ctl: { A: 'ai', B: 'ai' }, levels: { def: 2, off: 2 }, seed: 11 }, cfg || {}));
}

/* ================= 一档球规则 ================= */
test('7 秒没出手：损失一档，在开球线', () => {
  const sim = mkSim(20, { cardId: 'slants' }, { id: 'man' }, { O: true, D: false });
  runTicks(sim, 600, true);
  eq(sim.phase, 'dead');
  eq(sim.result.kind, 'foul');
  eq(sim.result.foul, 'delay_of_pass');
  near(sim.t, 7, 0.05, '7 秒');
  eq(YQ.RULES.FOULS.delay_of_pass.lod, true);
});

test('7 秒内出手不算犯规', () => {
  let fouls = 0;
  for (let s = 1; s <= 40; s++) {
    const sim = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: false, D: false }, { def: 1, off: 3 }, s);
    runTicks(sim, 600, true);
    if (sim.result.kind === 'foul') fouls++;
  }
  ok(fouls <= 1, '电脑四分卫不该经常超时，实际犯规 ' + fouls);
});

test('四分卫带球过线：非法跑球，5 码 + 损失一档', () => {
  const sim = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: false });
  sim.setInput('O', { mx: 1, my: 0, active: true });
  runTicks(sim, 300, true);
  eq(sim.result.kind, 'foul');
  eq(sim.result.foul, 'illegal_run_qb');
  const f = YQ.RULES.FOULS.illegal_run_qb;
  eq(f.yards, 5); eq(f.lod, true); eq(f.spot, 'SL');
});

test('四分卫在线后左右移动不出事', () => {
  const sim = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: false });
  sim.setInput('O', { mx: 0, my: 1, active: true });
  for (let i = 0; i < 120; i++) { sim.tick(); if (sim.phase === 'dead') break; }
  if (sim.phase === 'dead') { ok(sim.result.foul === 'delay_of_pass' || sim.result.kind === 'flagPull', '只可能是被按死或超时，实际 ' + JSON.stringify(sim.result.foul)); }
});

test('无跑区：递球后跑过开球线 = 非法跑球', () => {
  const sim = mkSim(47, { cardId: 'run_mid' }, { id: 'man' }, { O: true, D: false });
  ok(sim.noRun, '47 码线在无跑区');
  let handed = false;
  for (let i = 0; i < 300 && !handed; i++) { sim.tick(); handed = sim.ball.holder === sim.rb.id; if (sim.phase === 'dead') break; }
  ok(handed, '应当完成递球：' + JSON.stringify(sim.result));
  eq(sim.ctrl.O, sim.rb.id, '递球后玩家控制跑锋');
  for (const d of sim.defenders()) { d.x = sim.los - 8; }
  sim.carrierRef.x = sim.los - 0.3;
  sim.setInput('O', { mx: 1, my: 0, active: true });
  runTicks(sim, 60, true);
  eq(sim.result.kind, 'foul');
  eq(sim.result.foul, 'illegal_run_zone');
});

test('无跑区外递球跑过线合法', () => {
  const sim = mkSim(40, { cardId: 'run_mid' }, { id: 'man' }, { O: true, D: false });
  for (let i = 0; i < 300 && sim.ball.holder !== sim.rb.id; i++) { sim.tick(); if (sim.phase === 'dead') break; }
  eq(sim.phase, 'live');
  sim.setInput('O', { mx: 1, my: 0, active: true });
  runTicks(sim, 200, true);
  ok(sim.result.kind !== 'foul', '不该犯规，实际 ' + JSON.stringify(sim.result));
});

// 在无跑区找到一次接住：catchSpot='beyond' 要求接住点在开球线后，'behind' 要求在开球线后
function noRunCatch(catchSpot, seedFrom, seedTo) {
  for (let s = seedFrom; s < seedTo; s++) {
    const sim = mkSim(47, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: false }, { def: 1, off: 2 }, s);
    const wr = sim.eligible.find((p) => p.role === 'WR1');
    sim.setInput('O', { action: 'throw', targetId: wr.id, active: false });
    sim.setInput('D', { active: false });
    let caught = false;
    for (let i = 0; i < 400; i++) {
      sim.tick();
      const ce = sim.events.find((e) => e.type === 'catch');
      if (ce) {
        const beyond = ce.x > sim.los + 0.05;
        if (catchSpot === 'beyond' && beyond) { caught = true; break; }
        if (catchSpot === 'behind' && !beyond) { caught = true; break; }
        caught = false; break;
      }
      if (sim.phase === 'dead') break;
    }
    if (caught && sim.phase === 'live') return sim;
  }
  return null;
}

test('无跑区里接住点过了开球线后跑过线合法（传球已过线，AR 7-1-3-V 反例）', () => {
  const sim = noRunCatch('beyond', 100, 220);
  ok(sim, '没找到接住点在开球线后的种子');
  for (const d of sim.defenders()) d.x = sim.los + 12;
  sim.setInput('O', { mx: 1, my: 0, active: true });
  runTicks(sim, 300, true);
  ok(sim.result.foul !== 'illegal_run_zone', '传球接住点过线后不该判非法跑球，实际 ' + JSON.stringify(sim.result));
});

test('无跑区：接住点在开球线后、传球未过线就往前跑 = 非法跑球（AR 7-1-3-V）', () => {
  // 双外切的接住点总在开球线后；改用内切战术把球立刻扔给向后绕出的跑锋（swing），接住点天然在线后
  let sim = null;
  for (let s = 300; s < 420 && !sim; s++) {
    const sm = mkSim(47, { cardId: 'slants' }, { id: 'man' }, { O: true, D: false }, { def: 1, off: 2 }, s);
    const rb = sm.byId[sm.rb.id];
    let caught = false;
    for (let i = 0; i < 400; i++) {
      sm.setInput('O', { action: 'throw', targetId: rb.id, active: false });
      sm.setInput('D', { active: false });
      sm.tick();
      const ce = sm.events.find((e) => e.type === 'catch');
      if (ce) { if (ce.x <= sm.los + 0.05) caught = true; break; }
      if (sm.phase === 'dead') break;
    }
    if (caught && sm.phase === 'live') sim = sm;
  }
  ok(sim, '没找到接住点在开球线后的种子（跑锋 swing 接住点总过线）');
  for (const d of sim.defenders()) d.x = sim.los + 12;
  sim.setInput('O', { mx: 1, my: 0, active: true });
  runTicks(sim, 300, true);
  eq(sim.result.kind, 'foul');
  eq(sim.result.foul, 'illegal_run_zone');
});

test('持球人传球：两条非法传球犯规现在引擎自动判', () => {
  eq(YQ.RULES.FOULS.illegal_backward_pass.engine, true, '过线后向后传应由引擎判');
  eq(YQ.RULES.FOULS.illegal_forward_pass.engine, true, '非法向前传应由引擎判');
});

// 递球之后把球传出去（每 tick 重新挂输入，因为 action 只消费一次）；一出手就停，不替调用方继续推进时间
function carrierThrow(sim, targetId, ticks) {
  const before = sim.events.filter((e) => e.type === 'throw').length;
  for (let i = 0; i < (ticks || 240) && sim.phase === 'live'; i++) {
    if (sim.events.filter((e) => e.type === 'throw').length > before) return true;
    sim.setInput('O', { action: 'throw', targetId, active: false });
    sim.tick();
  }
  return sim.events.filter((e) => e.type === 'throw').length > before;
}
function handoffToHumanRb(sim) {
  for (let i = 0; i < 300 && sim.phase === 'live'; i++) {
    sim.tick();
    if (sim.ball.holder === sim.rb.id) return true;
  }
  return false;
}

test('跑锋在开球线后横传（向后传）合法且球能到队友手里或成未完成', () => {
  const sim = mkSim(20, { cardId: 'run_mid' }, { id: 'man' }, { O: true, D: false }, { def: 2, off: 2 }, 77);
  ok(handoffToHumanRb(sim), '应当完成递球');
  const behind = sim.qb;
  behind.x = sim.carrierRef.x - 2; behind.y = sim.carrierRef.y; behind.vx = 0; behind.vy = 0;
  const threw = carrierThrow(sim, behind.id);
  ok(threw, '持球人的横传应当真的出手（现在不执行）');
  runTicks(sim, 300, true);
  const th = sim.events.find((e) => e.type === 'throw');
  eq(th.backward, true, '向后传应标 backward');
  ok(!(sim.result && sim.result.foul === 'illegal_backward_pass'), '线后横传不该犯规：' + JSON.stringify(sim.result));
  ok(!(sim.result && sim.result.foul === 'illegal_forward_pass'), '线后横传不该判非法向前传：' + JSON.stringify(sim.result));
});

test('持球人过线后向后横传 = 非法向后传，不是非法向前传', () => {
  const sim = mkSim(20, { cardId: 'run_mid' }, { id: 'man' }, { O: true, D: false }, { def: 1, off: 1 }, 77);
  ok(handoffToHumanRb(sim), '应当完成递球');
  sim.carrierRef.x = sim.los + 2;
  carrierThrow(sim, sim.qb.id, 120);
  eq(sim.result.kind, 'foul');
  eq(sim.result.foul, 'illegal_backward_pass');
});

test('递球后跑锋向前传算全场唯一一次向前传；接球人再向前传判非法', () => {
  let done = false;
  for (let s = 200; s < 280 && !done; s++) {
    const sim = mkSim(20, { cardId: 'run_mid' }, { id: 'man' }, { O: true, D: false }, { def: 1, off: 2 }, s);
    if (!handoffToHumanRb(sim) || sim.phase === 'dead') continue;
    const wr = sim.eligible.find((p) => p.role === 'WR1');
    if (wr.x <= sim.carrierRef.x) continue;
    const threw = carrierThrow(sim, wr.id, 120);
    if (!threw) continue;
    const th = sim.events.find((e) => e.type === 'throw');
    if (!th || th.backward) continue;
    for (let i = 0; i < 200 && sim.phase === 'live' && !sim.events.some((e) => e.type === 'catch'); i++) { sim.setInput('O', { active: false }); sim.tick(); }
    if (!sim.events.some((e) => e.type === 'catch')) continue;
    if (sim.phase === 'dead') continue;
    const other = sim.eligible.find((p) => p !== sim.carrierRef && p.role.startsWith('WR'));
    carrierThrow(sim, other.id, 120);
    eq(sim.result.kind, 'foul');
    eq(sim.result.foul, 'illegal_forward_pass');
    done = true;
  }
  ok(done, '没找到跑锋向前传被接住的种子');
});

test('横传未完成：死球点在最后持球人位置（传球点），不是开球线', () => {
  const sim = mkSim(20, { cardId: 'run_mid' }, { id: 'man' }, { O: true, D: false }, { def: 1, off: 1 }, 77);
  ok(handoffToHumanRb(sim), '应当完成递球');
  const behind = sim.qb;
  behind.x = sim.carrierRef.x - 2; behind.y = sim.carrierRef.y; behind.vx = 0; behind.vy = 0;
  const releaseX = sim.carrierRef.x;
  const threw = carrierThrow(sim, behind.id, 30); // 只挂意愿，立刻检查出手
  ok(threw, '横传应出手');
  const ball = sim.ball;
  ok(ball.backward, '应是向后传');
  // 把接球点的人和防守人都挪开，让横传无人够到
  for (const p of sim.players) { if (p !== sim.carrierRef) { p.x = sim.los + 15; p.y = 3; p.control = 'ai'; } }
  sim.setInput('O', { active: false });
  runTicks(sim, 300, true);
  eq(sim.result.kind, 'incomplete');
  near(sim.result.x, ball.fromX, 0.01, '未完成横传死球点应为最后持球处');
  ok(Math.abs(ball.fromX - sim.los) > 0.5, '传球点应与开球线不同，否则测不出区别：fromX=' + ball.fromX);
});

test('AI 四分卫在自家 5 码线不会自己退进端区送安全分（120 档）', () => {
  let safeties = 0, minQbX = 99;
  for (let s = 1; s <= 120; s++) {
    const sim = mkSim(5, { cardId: ['quick_out', 'curl', 'go_go', 'slants'][s % 4] }, { id: s % 2 ? 'man_blitz' : 'zone_blitz' }, { O: false, D: false }, { def: (s % 4) + 1, off: (s % 4) + 1 }, 5000 + s);
    for (let i = 0; i < 700 && sim.phase === 'live'; i++) { sim.tick(); if (sim.qb.x < minQbX) minQbX = sim.qb.x; }
    if (sim.result && sim.result.kind === 'safety') safeties++;
  }
  eq(safeties, 0, 'AI 四分卫自送安全分 ' + safeties + ' 次，minQbX=' + minQbX.toFixed(2));
});

test('接球力量感：没人贴身（落点 1.6 码内无人）的球接住率>=90%，贴身对抗（0.5 码）明显难接', () => {
  // 直接驱动 arrive()，构造“球到落点、接球人就站在落点”的局面，排除跑位因素单测接球判定
  function catchRate(sep, seeds) {
    let n = 0, caught = 0;
    for (let s = 1; s <= seeds; s++) {
      const sim = new YQ.Sim(700000 + s * 13);
      sim.setup({ los: 20, offCall: { cardId: 'quick_out' }, defCall: { id: 'man' }, human: { O: true, D: false }, levels: { def: 2, off: 2 } });
      sim.phase = 'live'; sim.t = 2;
      const wr = sim.eligible[0];
      // 把接球人摆在落点 (25, 12.5)，其他进攻人挪远，防守人按 sep 码围在落点外侧（不在 INT_RADIUS 1.3 内，排除抄截干扰）
      for (const p of sim.players) { if (p.id !== wr.id) { p.x = 2; p.y = p.side === 'D' ? 1 : 24; p.control = 'ai'; } }
      wr.x = 25; wr.y = 12.5; wr.vx = 0; wr.vy = 0; wr.control = 'ai';
      const d = sep <= 1.6 ? 1.3 : sep; // 0.5 码用贴身 special 摆法：见下面贴身单测
      sim.defenders().forEach((df, i) => { const a = i * Math.PI / 2.5; df.x = 25 + Math.cos(a) * Math.max(1.31, sep); df.y = 12.5 + Math.sin(a) * Math.max(1.31, sep); });
      if (sep < 1.31) {
        // 贴身：让最近防守人在 sep 码但不进抄截圈改为直接跑完整 arrive（接受少量抄截计入未接住，反映传进人堆代价）
        sim.defenders()[0].x = 25 + sep; sim.defenders()[0].y = 12.5;
      }
      sim.ball = { status: 'air', holder: null, x: 22, y: 12.5, z: 2, fromX: 15, fromY: 12.5, toX: 25, toY: 12.5, t: 0.9, dur: 0.9, passer: sim.qb.id, target: wr.id, defTouched: false };
      n++;
      sim.arrive();
      if (sim.ball.holder === wr.id && sim.carrierRef === wr) caught++;
    }
    return caught / n;
  }
  const openRate = catchRate(1.6, 300);
  ok(openRate >= 0.9, '落点 1.6 码才有人（没贴身）的球接住率应>=90%，实际 ' + (100 * openRate).toFixed(1) + '%（现在靠随机掉球）');
  const tightRate = catchRate(0.5, 300);
  ok(tightRate < openRate - 0.2, '贴身对抗球应明显比空当球难接：空当 ' + openRate.toFixed(2) + ' 贴身 ' + tightRate.toFixed(2));
});

test('接球人跑完路线后不停桩、不退回开球线后：继续横向找空当甩开盯防', () => {
  const sim = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: false }, { def: 1, off: 2 }, 4321);
  sim.director = null;
  // 四分卫在线后左右挪动躲着不出手，看接球人 3.5~5.0 秒的表现
  const posAt = (targetT) => { while (sim.phase === 'live' && sim.t < targetT) { sim.setInput('O', { mx: 0, my: Math.sin(sim.t * 1.3) * 0.4, active: true }); sim.tick(); } return sim.eligible.map((p) => ({ id: p.id, x: p.x, y: p.y })); };
  const before = posAt(3.5);
  const after = posAt(5.0);
  const disp = before.reduce((s, a) => { const b = after.find((q) => q.id === a.id); return s + Math.hypot(b.x - a.x, b.y - a.y); }, 0) / before.length;
  const meanRelX = after.reduce((s, a) => s + (a.x - sim.los), 0) / after.length;
  const sidelineStuck = after.filter((a) => a.y < 1.5 || a.y > 23.5).length;
  ok(disp >= 1.2, '3.5→5.0 秒接球人平均位移太小（站桩了）：' + disp.toFixed(2) + ' 码');
  ok(meanRelX >= 0.5, '过半时间接球人退回开球线后，平均相对开球线位置：' + meanRelX.toFixed(2));
  ok(sidelineStuck === 0, '有接球人贴死在边线上：' + sidelineStuck);
});

/* ================= 传球切人与接力操控（FIFA Auto Switching / NBA Receiver Control 思路） ================= */
test('球一出手立即把控制权切给目标接球人，不用等落地；原四分卫交回 AI', () => {
  const sim = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: false }, { def: 1, off: 2 }, 12345);
  const wr = sim.eligible.find((p) => p.role === 'WR1');
  wr.x = 28; wr.y = 12; wr.vx = 0; wr.vy = 0; wr.control = 'ai';
  sim.throwBall(sim.qb, wr, 'forward');
  eq(sim.ball.status, 'air', '球已出手在空中');
  eq(sim.ctrl.O, wr.id, '球还在飞，控制权就已切给目标接球人');
  ok(sim.isControlled(wr), '目标接球人现在就是玩家受控人');
  eq(sim.qb.control, 'ai', '原四分卫交回 AI');
});

test('球在飞玩家不推摇杆时，受控目标接球人自动朝落点迎球跑（不站桩漏球）', () => {
  const sim = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: false }, { def: 1, off: 2 }, 12345);
  const wr = sim.eligible.find((p) => p.role === 'WR1');
  wr.x = 26; wr.y = 8; wr.vx = 4; wr.vy = -2; wr.control = 'ai'; // 正斜向跑动，提前量落点在他前方
  sim.qb.x = 18; sim.qb.y = 12; sim.qb.vx = 0; sim.qb.vy = 0;
  for (const d of sim.defenders()) { d.x = 45; d.y = 2; d.rush = false; } // 防守挪远，保证球飞到
  sim.throwBall(sim.qb, wr, 'forward');
  const b = sim.ball;
  ok(sim.isControlled(wr) && wr.control === 'human', '前置：球飞途中目标接球人必须由玩家控制（否则测不到受控自动迎球）');
  const d0 = Math.hypot(wr.x - b.toX, wr.y - b.toY);
  ok(d0 > 1.0, '夹具前置：落点应离接球人当前位置有一定距离，d0=' + d0.toFixed(2));
  sim.setInput('O', { active: false }); // 玩家不推摇杆
  for (let i = 0; i < 15 && sim.phase === 'live'; i++) sim.tick();
  const d1 = Math.hypot(wr.x - b.toX, wr.y - b.toY);
  ok(d1 < d0 - 0.5, '受控接球人在球未落地时已主动向落点靠近：初始距落点 ' + d0.toFixed(2) + ' 码，0.25秒后 ' + d1.toFixed(2) + ' 码');
});

test('切人惯性缓冲：刚传给向左跑的目标后玩家立刻反推右摇杆，前 0.28 秒不瞬间掉头', () => {
  const sim = mkSim(20, { cardId: 'slants' }, { id: 'man' }, { O: true, D: false }, { def: 1, off: 2 }, 12345);
  const wr = sim.eligible.find((p) => p.role === 'WR1');
  sim.qb.x = 20; sim.qb.y = 12; sim.qb.vx = 0; sim.qb.vy = 0;
  wr.x = 18; wr.y = 12; wr.vx = -4; wr.vy = 0; wr.control = 'ai'; // 接球人正向左跑
  for (const d of sim.defenders()) { d.x = 5; d.y = 24; } // 远离
  sim.throwBall(sim.qb, wr, 'backward');
  eq(sim.ctrl.O, wr.id, '切人已发生（未切人时这条先失败）');
  // 玩家上一帧还在往右推（ mx = +1 ）
  sim.setInput('O', { mx: 1, my: 0, active: true });
  for (let i = 0; i < 6; i++) sim.tick(); // 0.1 秒
  ok(wr.vx < -1.5, '切人 0.1 秒时应仍保留向左惯性滑步，实际 vx=' + wr.vx.toFixed(2));
  sim.setInput('O', { mx: 1, my: 0, active: true });
  for (let i = 0; i < 30 && sim.phase === 'live'; i++) { sim.tick(); sim.setInput('O', { mx: 1, my: 0, active: true }); } // 到 0.6 秒
  ok(wr.vx > 0.5, '0.28 秒惯性保护期过后应完全响应玩家右推，实际 vx=' + wr.vx.toFixed(2));
});

test('连续传接接力：QB 传给 A 控制权给 A，A 再横传给 C 控制权立即给 C', () => {
  const sim = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: false }, { def: 1, off: 2 }, 12345);
  const a = sim.eligible.find((p) => p.role === 'WR1');
  const c = sim.eligible.find((p) => p.role === 'RB') || sim.eligible[1];
  sim.throwBall(sim.qb, a, 'forward');
  eq(sim.ctrl.O, a.id);
  // 模拟 A 接住球
  sim.ball.status = 'held'; sim.ball.holder = a.id; sim.complete(a);
  eq(sim.ctrl.O, a.id);
  // A 还在开球线后，向后横传给在身后的 C（注意：带球过了开球线再横传是非法的，有专门用例覆盖）
  a.x = sim.los - 0.8; a.y = 12; a.vx = 0; a.vy = 0;
  c.x = sim.los - 3.0; c.y = 12; c.vx = 0; c.vy = 0;
  sim.beyondLineSeen = false;
  sim.carrierRef = a; sim.ball.holder = a.id;
  sim.carrierThrow(Object.assign(a, { want: { action: 'throw', targetId: c.id } }));
  eq(sim.ball.status, 'air', 'A 的横传已出手');
  eq(sim.ctrl.O, c.id, '横传一出手控制权立即切给 C');
  ok(sim.isControlled(c) && a.control === 'ai', '现在由玩家控制 C，A 交回 AI');
});

test('直塞传球（lead）落点比脚下传球更靠前，且计入每档唯一一次向前传', () => {
  const make = () => { const s = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: false }, { def: 1, off: 2 }, 999); const wr = s.eligible.find((p) => p.role === 'WR1'); wr.x = 26; wr.vx = 0; wr.vy = 0; return { s, wr }; };
  const a = make(), b = make();
  a.s.throwBall(a.s.qb, a.wr, 'forward', false);
  b.s.throwBall(b.s.qb, b.wr, 'forward', true);
  ok(b.s.ball.toX - a.s.ball.toX >= 1.5, '直塞落点应比普通球至少靠前 1.5 码：普通 ' + a.s.ball.toX.toFixed(2) + ' 直塞 ' + b.s.ball.toX.toFixed(2));
  eq(b.s.ball.lead, true, '球对象标 lead');
  eq(b.s.forwardPassThrown, true, '直塞也是向前传，算用掉唯一一次名额');
});

test('防守切人 switchDefender：切到离球最近的另一名防守人；非玩家控制防守时不切', () => {
  const s = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: false, D: true }, { def: 2, off: 2 }, 12345);
  const far = s.defenders().reduce((a, b) => (b.x > a.x ? b : a));
  s.ctrl.D = far.id;
  const okSwitch = s.switchDefender();
  eq(okSwitch, true);
  ok(s.ctrl.D !== far.id, '切到了另一个防守人');
  const sO = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: false }, { def: 2, off: 2 }, 12345);
  const before = sO.ctrl.D;
  eq(sO.switchDefender(), false, '玩家不在防守侧不执行 switchDefender');
  eq(sO.ctrl.D, before, 'ctrl.D 不被乱改');
});

/* ================= 防守控制权稳定性（不抢玩家控制、不来回跳人） ================= */
test('防守开球后 1.5 秒不自动换人：冲传战术一直控冲传者、普通防守一直控开球选的那个人', () => {
  // 冲传战术：玩家开了「盯人·冲传」，开球后应一直控制自己冲的四分卫的人，不该被离球更近的角卫抢走
  const b = mkSim(20, { cardId: 'quick_out' }, { id: 'man_blitz' }, { O: false, D: true }, { def: 2, off: 2 }, 321);
  const initial = b.ctrl.D;
  const rusher = b.defenders().find((d) => d.rush);
  eq(initial, rusher.id, '冲传战术开球默认控制冲传者本人');
  simSetIdleD(b);
  runTicks(b, 90); // 1.5 秒（不超出 7 秒）
  eq(b.ctrl.D, initial, '冲传战术 1.5 秒内控制权没被自动切走');

  // 普通盯人：初始给一个默认防守人，手动把人定到角卫 CB1，模拟开球后一直没按切换，其他角卫离球更近也不该抢走
  const m = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: false, D: true }, { def: 2, off: 2 }, 322);
  const cbs = m.defenders().filter((d) => d.job === 'CB');
  m.ctrl.D = cbs[0].id;
  // 人为让另一个防守人明显离 QB 更近，旧代码会立刻跳走
  m.defenders()[2].x = m.qb.x + 1; m.defenders()[2].y = m.qb.y;
  simSetIdleD(m);
  runTicks(m, 90);
  eq(m.ctrl.D, cbs[0].id, '普通防守开球后不因为别人离球更近而突然换人');
});
function simSetIdleD(sim) { sim.setInput('D', { active: false, mx: 0, my: 0 }); }

test('球在空中不每帧跳人：只在出手瞬间切到接应位置一次，飞行途中有人更靠近落点也不抢控制权', () => {
  const sim = mkSim(20, { cardId: 'go_go' }, { id: 'man' }, { O: false, D: true }, { def: 1, off: 2 }, 555);
  sim.qb.x = 18; sim.qb.y = 12; sim.qb.vx = 0; sim.qb.vy = 0;
  const wr = sim.eligible.find((p) => p.role === 'WR1');
  wr.x = 32; wr.y = 10; wr.vx = 0; wr.vy = 0;
  sim.throwBall(sim.qb, wr, 'forward');
  // 模拟刚出手那一帧的离散自动切
  if (sim.updateCtrlD) sim.updateCtrlD(true);
  const lockedByEvent = sim.ctrl.D;
  // 人为把另一名防守人挪到离落点更近（追球交叉场景）
  const other = sim.defenders().find((d) => d.id !== sim.ctrl.D);
  other.x = sim.ball.toX; other.y = sim.ball.toY; other.vx = 0; other.vy = 0;
  sim.updateCtrlD();
  eq(sim.ctrl.D, lockedByEvent, '球飞行途中别的防守人更靠近落点也不该抢走控制权');
});

test('接球瞬间：当前受控防守人离接球人很近（<5.5码）就保持不换；隔很远（>8码）才切一次给最近防守人', () => {
  const nearSim = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: false, D: true }, { def: 1, off: 2 }, 777);
  const wr = nearSim.eligible[0];
  wr.x = 30; wr.y = 12;
  // 当前受控人就在接球人 2 码处，另一个防守人虽然在 1 码处也不许抢
  const cur = nearSim.defenders()[0], other = nearSim.defenders()[1];
  cur.x = wr.x + 2; cur.y = wr.y; other.x = wr.x + 0.8; other.y = wr.y;
  nearSim.ctrl.D = cur.id; nearSim.lockCtrl = false;
  nearSim.complete(wr);
  eq(nearSim.ctrl.D, cur.id, '我就在接球人身旁时不该被换人');

  const farSim = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: false, D: true }, { def: 1, off: 2 }, 778);
  const wr2 = farSim.eligible[0];
  wr2.x = 32; wr2.y = 12;
  const curFar = farSim.defenders()[0];
  curFar.x = 15; curFar.y = 12; // 我控的人在 17 码外！
  farSim.ctrl.D = curFar.id; farSim.lockCtrl = false;
  farSim.complete(wr2);
  ok(farSim.ctrl.D !== curFar.id, '球传到了离我十万八千里的另一人手里，应该自动切到接应防守人');
});

test('手动切人（Q/Tab）锁定优先：切完后本档内即使传球、接球也不会被自动切走', () => {
  const sim = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: false, D: true }, { def: 1, off: 2 }, 888);
  sim.nextDefender(); sim.switchDefender();
  const manualPick = sim.ctrl.D;
  eq(sim.lockCtrl, true, '手动切人应设手动锁定');
  const wr = sim.eligible.find((p) => p.x > 30) || sim.eligible[0];
  wr.x = 40; wr.y = 22;
  sim.lockCtrl = true; // 保持锁定（UI 不再 1.4 秒解锁）
  sim.throwBall(sim.qb, wr, 'forward');
  if (sim.updateCtrlD) sim.updateCtrlD();
  eq(sim.ctrl.D, manualPick, '手动选定的防守人不因传球出手被自动换掉');
  sim.complete(wr);
  eq(sim.ctrl.D, manualPick, '手动选定的防守人不因别人接球被自动换掉（离我太远时按设定检查）');
});

test('防守 Q 切人是按距离顺序轮转：连按 5 次能轮到全部 5 名防守人各一次，不只两人在来回', () => {
  const sim = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: false, D: true }, { def: 2, off: 2 }, 999);
  sim.lockCtrl = false;
  const seen = [];
  for (let i = 0; i < 5; i++) { sim.switchDefender(); seen.push(sim.ctrl.D); }
  eq(new Set(seen).size, 5, '连按 5 次应覆盖全部 5 名防守人，实际只切到：' + Array.from(new Set(seen)).join(','));
});

test('游戏速度调节只缩放现实流速：0.5x 时同样模拟秒数吹 7 秒犯规，但需要的现实步数翻倍', () => {
  const runWithScale = (ts) => {
    const m = new YQ.Match({ seed: 777, ctl: { A: 'human', B: 'ai' }, levels: { def: 1, off: 1 }, teaching: {} });
    m.g.off = 'A';
    m.cfg.timeScale = ts;
    m.start();
    m.submitCall('O', { cardId: 'go_go' });
    // 手动驱动 live（若有列队 set 阶段也一起推）
    let frames = 0;
    while (m.g.phase !== 'dead' && frames < 4000) { m.update(1 / 30); frames++; }
    return { frames, simT: m.sim.t, foul: m.sim.result && m.sim.result.foul, kind: m.sim.result && m.sim.result.kind };
  };
  const a = runWithScale(1), b = runWithScale(0.5);
  eq(a.kind, 'foul'); eq(b.kind, 'foul');
  near(a.simT, 7, 0.05, '1x 下仍在模拟 7 秒犯规'); near(b.simT, 7, 0.05, '0.5x 下依然严格在模拟 7 秒犯规（规则没变）');
  ok(b.frames > a.frames * 1.7 && b.frames < a.frames * 2.3, '0.5x 现实推进速度约为一半（帧数比 ' + (b.frames / a.frames).toFixed(2) + '）');
});

test('电脑跑球不是必丢档：200 档平均推进>=2.5码且至少两成推进4码以上', () => {
  // 基线（改前）：均 0.36 码、九成档 <=0。改后实测均约 3.3 码、约四分之一档 >=4 码；AI 对 AI 的跑球达阵仍罕见（真人摇杆另算），故不断言达阵次数
  let n = 0, gain = 0, ge4 = 0;
  for (let s = 1; s <= 200; s++) {
    const los = 12 + (s % 33); // 12..44：含靠近达阵线的短码数跑球（45+ 无跑区不跑）
    const sim = mkSim(los, { cardId: s % 2 ? 'run_mid' : 'run_sweep' }, { id: ['man', 'man_blitz', 'zone', 'zone_blitz'][s % 4] }, { O: false, D: false }, { def: (s % 2) + 1, off: 2 }, 9000 + s);
    runTicks(sim, 600, true);
    n++;
    if (sim.result && sim.result.team === 'O') {
      const g = sim.result.x - los;
      gain += g;
      if (g >= 4) ge4++;
    }
  }
  const avg = gain / n;
  ok(avg >= 2.5, '跑球平均推进太低：' + avg.toFixed(2) + ' 码（' + n + ' 档）');
  ok(ge4 >= n * 0.2, '跑球能推进 4 码以上的档太少：' + ge4 + '/' + n);
});

test('开球瞬间不足 7 码的防守人提前过线：非法冲传 5 码', () => {
  const sim = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: true });
  const cb = sim.defenders().find((d) => d.job === 'CB');
  ok(cb.preSnapDist < 7, '角卫离线不足 7 码');
  ok(cb.x > sim.los, '防守人站在开球线前面（进攻方要打的那一侧）');
  ok(sim.safety.x > sim.los + 7, '游卫站在 7 码外');
  sim.ctrl.D = cb.id;
  sim.setInput('D', { mx: -1, my: 0, active: true }); // 朝开球线冲过去
  runTicks(sim, 300, true);
  eq(sim.result.kind, 'foul');
  eq(sim.result.foul, 'illegal_rush');
  eq(YQ.RULES.FOULS.illegal_rush.yards, 5);
  eq(YQ.RULES.FOULS.illegal_rush.afd, false);
});

test('7 码外的冲传者可以过线', () => {
  const sim = mkSim(20, { cardId: 'quick_out' }, { id: 'man_blitz' }, { O: true, D: false });
  const s = sim.safety;
  ok(s.preSnapDist > 7, '冲传者离线超过 7 码');
  runTicks(sim, 240, true);
  ok(sim.result.foul !== 'illegal_rush', '7 码外冲传不该判非法冲传');
});

test('电脑防守从不非法冲传（100 档）', () => {
  let bad = 0;
  for (let s = 1; s <= 100; s++) {
    const sim = mkSim(10 + (s % 35), { cardId: s % 2 ? 'quick_out' : 'slants' }, { id: s % 3 ? 'man' : 'zone' }, { O: false, D: false }, { def: (s % 4) + 1, off: 2 }, s);
    // 球传出后跑锋回攻超过 7 秒是合法的，给最多 20 秒跑完这一档，并在球未死时正确判空
    runTicks(sim, 1200, true);
    if (sim.result && sim.result.foul === 'illegal_rush') bad++;
  }
  eq(bad, 0, '电脑不该非法冲传');
});

test('达阵：持球人越过对方达阵线', () => {
  const sim = mkSim(40, { cardId: 'run_sweep' }, { id: 'man' }, { O: true, D: false });
  for (let i = 0; i < 300 && sim.ball.holder !== sim.rb.id; i++) sim.tick();
  sim.carrierRef.x = 50.3;
  sim.tick();
  eq(sim.phase, 'dead');
  eq(sim.result.kind, 'touchdown');
  eq(sim.result.team, 'O');
});

test('安全分：在本方端区被按死', () => {
  const sim = mkSim(4, { cardId: 'quick_out' }, { id: 'man_blitz' }, { O: true, D: false });
  sim.qb.x = -0.3; sim.qb.y = 12.5;
  const s = sim.safety; s.x = -0.9; s.y = 12.5; s.canPullAt = 0;
  sim.setInput('O', { mx: 0, my: 0, active: true });
  sim.tick();
  eq(sim.result.kind, 'safety');
});

test('出界即死球', () => {
  const sim = mkSim(20, { cardId: 'run_mid' }, { id: 'man' }, { O: true, D: false });
  for (let i = 0; i < 300 && sim.ball.holder !== sim.rb.id; i++) sim.tick();
  sim.carrierRef.y = -0.2;
  sim.tick();
  eq(sim.result.kind, 'outOfBounds');
});

test('拔旗即死球，旗子少一条', () => {
  const sim = mkSim(20, { cardId: 'run_mid' }, { id: 'man' }, { O: true, D: false }, { def: 4, off: 4 });
  for (let i = 0; i < 300 && sim.ball.holder !== sim.rb.id; i++) sim.tick();
  eq(sim.phase, 'live');
  const c = sim.carrierRef; const d = sim.defenders()[0];
  d.x = c.x - 0.3; d.y = c.y; d.canPullAt = 0;
  sim.tick();
  eq(sim.result.kind, 'flagPull');
  eq(c.flags, 1);
});

test('抄截：防守人变成持球人，可以回攻达阵', () => {
  const sim = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: true });
  const d = sim.defenders()[0];
  sim.ball.status = 'air';
  sim.intercept(d);
  ok(sim.changeOfPoss, '球权已转换');
  eq(sim.carrierRef.id, d.id);
  eq(sim.ctrl.D, d.id, '玩家防守时控制抄截者');
  sim.carrierRef.x = -0.2;
  sim.tick();
  eq(sim.result.kind, 'touchdown');
  eq(sim.result.team, 'D');
});

test('回阵：在本方 5 码线后抄截、动量带进端区被按死', () => {
  const sim = mkSim(46, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: true });
  const d = sim.defenders()[0];
  sim.released = true; sim.forwardPassThrown = true;
  d.x = 48; d.y = 12;
  sim.ball.status = 'air';
  sim.intercept(d);
  sim.carrierRef.x = 51; sim.carrierRef.vx = 0; sim.carrierRef.vy = 0;
  runTicks(sim, 60, true);
  eq(sim.result.kind, 'touchback');
  const sim2 = mkSim(20, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: true });
  sim2.released = true; sim2.forwardPassThrown = true;
  const d2 = sim2.defenders()[0];
  d2.x = 20; d2.y = 12;
  sim2.ball.status = 'air';
  sim2.intercept(d2);
  sim2.carrierRef.x = 51; sim2.carrierRef.vx = 0; sim2.carrierRef.vy = 0;
  runTicks(sim2, 60, true);
  eq(sim2.result.kind, 'safety', '在中场附近抄截却被按死在自己端区 = 安全分');
});

test('传球未完成：回到原开球点', () => {
  const sim = mkSim(20, { cardId: 'go_go' }, { id: 'zone' }, { O: false, D: false });
  runTicks(sim, 600, true);
  if (sim.result.kind === 'incomplete') eq(sim.result.x, 20);
});

test('受控标记只给真人控制侧：玩家进攻时电脑防守游卫不带受控标记', () => {
  const sO = mkSim(20, { cardId: 'slants' }, { id: 'man' }, { O: true, D: false });
  ok(sO.isControlled(sO.qb), '进攻玩家控制 QB');
  ok(!sO.isControlled(sO.safety), '电脑游卫不能被显示为玩家受控');
  const sD = mkSim(20, { cardId: 'slants' }, { id: 'man' }, { O: false, D: true });
  ok(!sD.isControlled(sD.qb), '玩家防守时 QB 不由玩家控制');
  const initD = sD.byId[sD.ctrl.D];
  ok(initD && initD.side === 'D' && sD.isControlled(initD), '防守玩家初始受控人是防守方队员且与 ctrl.D 一致');
});

/* ================= 比赛流程 ================= */
test('四档失败：对方在本方 5 码线开球', () => {
  const m = mkMatch({ startState: { down: 4, yardline: 10, lineToGain: 25 }, ctl: { A: 'human', B: 'ai' } });
  m.start();
  ok(m.submitCall('O', { cardId: 'slants' }), '玩家选战术');
  // 玩家不出手：第四档 7 秒违例，损失一档 = 丢球权
  for (let i = 0; i < 2000 && m.g.phase === 'live'; i++) m.update(DT);
  eq(m.g.phase, 'dead');
  m.proceed();
  eq(m.g.off, 'B', '球权给对方');
  eq(m.g.yardline, 5);
  eq(m.g.down, 1);
});

test('过中场线才有首攻，一轮只给一次', () => {
  const m = mkMatch({});
  m.g.off = 'A'; m.g.down = 2; m.g.lineToGain = 25; m.g.midTaken = false;
  m.advanceDown({ type: 'down', spot: 30, advance: true });
  eq(m.g.down, 1, '过线拿首攻');
  eq(m.g.lineToGain, 50);
  m.advanceDown({ type: 'down', spot: 20, advance: true });
  eq(m.g.down, 2, '退回线后');
  m.advanceDown({ type: 'down', spot: 32, advance: true });
  eq(m.g.down, 3, '同一轮第二次过线不再给首攻');
});

test('四档用完转换球权', () => {
  const m = mkMatch({});
  m.g.off = 'A'; m.g.down = 4; m.g.lineToGain = 50; m.g.midTaken = true; m.g.yardline = 60;
  m.g.yardline = 20;
  m.advanceDown({ type: 'down', spot: 22, advance: true });
  eq(m.g.off, 'B');
  eq(m.g.yardline, 5);
  eq(m.g.down, 1);
});

test('判罚：半距规则', () => {
  const m = mkMatch({});
  m.g.yardline = 40;
  let e = m.computePenalty({ foul: 'illegal_contact', foulTeam: 'D', foulSpotX: 30, deadSpotX: 40 }, YQ.RULES.FOULS.illegal_contact);
  near(e.spot, 45, 1e-9, '防守犯规在 40 码线：最多罚到距达阵线一半');
  m.g.yardline = 3;
  e = m.computePenalty({ foul: 'illegal_run_qb', foulTeam: 'O', foulSpotX: 3 }, YQ.RULES.FOULS.illegal_run_qb);
  near(e.spot, 1.5, 1e-9, '进攻犯规在本方 3 码线：最多罚一半');
  m.g.yardline = 20;
  e = m.computePenalty({ foul: 'illegal_rush', foulTeam: 'D', foulSpotX: 20 }, YQ.RULES.FOULS.illegal_rush);
  near(e.spot, 25, 1e-9, '普通 5 码');
});

test('判罚：防守 10 码犯规自动首攻', () => {
  const m = mkMatch({});
  m.g.off = 'A'; m.g.down = 3; m.g.yardline = 10; m.g.lineToGain = 25; m.g.midTaken = false;
  m.pendingPenalty = { r: { foul: 'illegal_contact', foulTeam: 'D', foulSpotX: 12, foulTiming: 'live' }, spec: YQ.RULES.FOULS.illegal_contact, offender: 'B', enf: { spot: 20, yards: 10, base: 10 } };
  m.applyPenalty();
  eq(m.nextAction.type, 'newSeries');
  eq(m.g.down, 1);
});

test('判罚：损失一档，第四档犯规丢球权', () => {
  const m = mkMatch({});
  m.g.off = 'A'; m.g.down = 3; m.g.yardline = 20;
  m.pendingPenalty = { r: { foul: 'delay_of_pass', foulTeam: 'O', foulTiming: 'live' }, spec: YQ.RULES.FOULS.delay_of_pass, offender: 'A', enf: { spot: 20, yards: 0, base: 20 } };
  m.applyPenalty();
  eq(m.g.down, 4);
  eq(m.nextAction.type, 'down');
  m.g.down = 4;
  m.applyPenalty();
  eq(m.nextAction.type, 'newSeries', '第四档再损失一档 = 丢球权');
  eq(m.nextAction.off, 'B');
});

test('附加分：1 分在对方 5 码线（无跑区里），2 分在对方 10 码线', () => {
  const m = mkMatch({});
  m.g.off = 'A';
  m.chooseTry(1);
  eq(m.g.yardline, 45, '对方 5 码线');
  ok(m.g.yardline >= 45, '处于无跑区');
  m.g.isTry = false;
  m.chooseTry(2);
  eq(m.g.yardline, 40, '对方 10 码线');
  ok(m.g.yardline < 45, '不在无跑区');
});

test('下半场由另一队开球', () => {
  const seen = [];
  const m = mkMatch({});
  m.on((e) => { if (e.type === 'halftime') seen.push(m.g.clock); });
  YQ.autoplay(m);
  ok(seen.length === 1, '打完上半场');
  eq(m.g.half, 2);
});

test('时钟：官方规则最后 2 分钟传球未完成停表', () => {
  const m = mkMatch({ packId: 'official' });
  m.g.half = 2; m.g.clock = 100; m.g.notified = true; m.g.clockStopped = false;
  m.clockEvent = 'incomplete';
  m.manageClock();
  eq(m.g.clock, 100, '停表，不扣暂停时间');
  ok(m.g.clockStopped);
  m.g.clockStopped = false; m.g.clock = 500;
  m.clockEvent = 'incomplete';
  m.manageClock();
  eq(m.g.clock, 500 - m.cfg.huddleSeconds, '前 18 分钟不停表，扣暂停时间');
});

test('时钟：U10 赛事全程不停表', () => {
  const m = mkMatch({ packId: 'u10' });
  m.g.half = 2; m.g.clock = 100; m.g.notified = true; m.g.clockStopped = false;
  m.clockEvent = 'incomplete';
  m.manageClock();
  eq(m.g.clock, 100 - m.cfg.huddleSeconds);
});

test('暂停每半场 2 次，用完不能再叫', () => {
  const m = mkMatch({});
  m.g.phase = 'preSnap';
  eq(m.callTimeout('A'), true);
  eq(m.callTimeout('A'), true);
  eq(m.callTimeout('A'), false);
});

test('平局进加时，加时一定分出胜负', () => {
  let finished = 0, tied = 0;
  for (let s = 1; s <= 12; s++) {
    const m = mkMatch({ seed: 100 + s, startState: { half: 2, clock: 2, scores: { A: 6, B: 6 } }, maxPlays: 200 });
    YQ.autoplay(m);
    if (m.g.phase !== 'done') continue;
    finished++;
    if (m.g.scores.A === m.g.scores.B) tied++;
    ok(m.g.ot, '应当进入加时');
    ok(m.g.ot.order && m.g.ot.order.length === 2, '加时猜币定顺序');
  }
  ok(finished >= 10, '加时应当能打完，实际完成 ' + finished);
  eq(tied, 0, '加时后不该平局');
});

test('小组赛允许平局（不加时）', () => {
  const m = mkMatch({ ot: false, startState: { half: 2, clock: 2, scores: { A: 6, B: 6 } }, maxPlays: 60 });
  YQ.autoplay(m);
  eq(m.g.phase, 'done');
  eq(m.g.ot, null);
});

test('裁判时刻：答对答错都继续比赛，每局不超过上限', () => {
  const asked = [];
  const m = mkMatch({ startState: { down: 4, yardline: 10, lineToGain: 25 }, ctl: { A: 'human', B: 'ai' }, teaching: { refMoments: true, maxRef: 3 }, onRefAnswer: (f, c) => asked.push([f, c]) });
  m.start();
  let guard = 0;
  while (m.g.phase !== 'done' && asked.length < 4 && guard++ < 40000) {
    if (m.g.phase === 'refMoment') { const r = m.answerRef('wrong-answer'); eq(r, false, '答错返回 false'); }
    else if (m.g.phase === 'dead') m.proceed();
    else if (m.g.phase === 'preSnap') {
      if (m.g.off === 'A') m.submitCall('O', { cardId: 'slants' });
      else m.submitCall('D', { id: 'man' });
    } else m.update(DT);
  }
  eq(asked.length, 3, '最多问 3 次');
  // 不再断言每次都是 7 秒违例：对方回合也可能有真实犯规进裁判时刻（如贴身撞到站定接球人判非法接触），只要问的是合法犯规 id 即可
  ok(asked.every((a) => a[0] && YQ.RULES.FOULS[a[0]]), '问的应是真实犯规：' + JSON.stringify(asked));
  ok(asked.some((a) => a[0] === 'delay_of_pass'), '至少应有一道 7 秒违例题（玩家第四档不处理球）：' + JSON.stringify(asked));
});

/* ================= 犯规目录完整性 ================= */
test('犯规目录：每条都有手势、条款、行号、教学等级', () => {
  let n = 0;
  for (const id of Object.keys(YQ.RULES.FOULS)) {
    const f = YQ.RULES.FOULS[id];
    n++;
    ok(YQ.RULES.SIGNALS[f.signal], id + ' 的手势 ' + f.signal + ' 不在手势表里');
    ok(/^\d+-\d+-\d+/.test(f.ref), id + ' 条款号格式');
    ok(/^L\d+/.test(f.lines), id + ' 缺原文行号');
    ok(['core', 'extra', 'ref'].includes(f.teach), id + ' 教学等级');
    ok(['SL', 'SF', 'BS', 'DB'].includes(f.spot), id + ' 执行地点');
    ok(['live', 'preSnap', 'dead'].includes(f.timing), id + ' 时机');
    ok(f.name && f.summary, id + ' 缺名称或说明');
    ok([0, 5, 10].includes(f.yards), id + ' 码数');
  }
  ok(n >= 28, '条目数 ' + n);
});
test('判罚总表对照：码数、损失一档、自动首攻与原文一致', () => {
  const F = YQ.RULES.FOULS;
  const row = (id, yards, lod, afd) => { eq(F[id].yards, yards, id + ' 码数'); eq(F[id].lod, lod, id + ' 损失一档'); eq(F[id].afd, afd, id + ' 自动首攻'); };
  row('dpi', 10, true, true); row('illegal_contact', 10, true, true); row('game_interference', 10, true, true);
  row('unsport_flag', 10, false, false); row('unsport_other', 10, false, false);
  row('illegal_kick', 5, true, false); row('illegal_run_qb', 5, true, false); row('illegal_run_zone', 5, true, false);
  row('illegal_handoff', 5, true, false); row('illegal_backward_pass', 5, true, false); row('illegal_forward_pass', 5, true, false);
  row('jumping', 5, true, false); row('diving', 5, true, false); row('flag_guarding', 5, true, false);
  row('illegal_snap', 5, false, false); row('delay_of_game', 5, false, false); row('false_start', 5, false, false);
  row('illegal_motion', 5, false, false); row('offside', 5, false, false); row('illegal_blitz_signal', 5, false, false);
  row('illegal_rush', 5, false, false); row('shielding', 5, false, false); row('illegal_flag_pull', 5, false, false);
  row('kick_pass', 5, false, false); row('illegal_participation', 5, false, false); row('sideline_interference', 5, false, false);
  row('delay_of_pass', 0, true, false); row('illegal_touching', 0, true, false);
});

/* ================= 无人对局：不变量 ================= */
const N = parseInt(process.argv[2] || '60', 10);
test('同种子两局完全一致', () => {
  const a = mkMatch({ seed: 4242 }); const b = mkMatch({ seed: 4242 });
  YQ.autoplay(a); YQ.autoplay(b);
  eq(a.g.scores.A, b.g.scores.A); eq(a.g.scores.B, b.g.scores.B);
  eq(a.records.length, b.records.length);
  eq(JSON.stringify(a.records.map((r) => [r.off, r.down, r.yardline, r.result && r.result.kind, r.result && r.result.x.toFixed(3)])), JSON.stringify(b.records.map((r) => [r.off, r.down, r.yardline, r.result && r.result.kind, r.result && r.result.x.toFixed(3)])));
});

test(N + ' 局自动对局：记分与统计自洽、状态不越界、能打完', () => {
  let games = 0, zeroZero = 0, ptsA = 0, ptsB = 0, plays = 0, ots = 0, maxPts = 0, foulsTotal = 0;
  const kinds = {};
  const foulKinds = {};
  const byLevel = {};
  const byPack = {};
  for (let s = 1; s <= N; s++) {
    const lv = (s % 4) + 1;
    const pack = s % 3 === 0 ? 'official' : 'u10';
    const m = mkMatch({ seed: 1000 + s, packId: pack, levels: { def: lv, off: lv }, maxPlays: 500 });
    const errs = [];
    m.on((e) => {
      if (e.type === 'preSnap') {
        const g = m.g;
        if (!(g.down >= 1 && g.down <= 4)) errs.push('档数越界 ' + g.down);
        if (!(g.yardline >= 0 && g.yardline < 50)) errs.push('开球点越界 ' + g.yardline);
        if (!(g.toGo >= 0)) errs.push('差码数为负 ' + g.toGo);
        if (g.clock < 0) errs.push('时钟为负');
        for (const k of ['A', 'B']) if (g.timeouts[k][g.half - 1] < 0 || g.timeouts[k][g.half - 1] > 2) errs.push('暂停数越界');
        if (!g.ot && !(g.half === 1 || g.half === 2)) errs.push('半场数越界');
      }
      if (e.type === 'playEnd') kinds[e.kind] = (kinds[e.kind] || 0) + 1;
    });
    YQ.autoplay(m);
    if (errs.length) throw new Error('种子 ' + s + '：' + errs[0]);
    if (m.g.phase !== 'done') throw new Error('种子 ' + s + ' 没打完，停在 ' + m.g.phase);
    const sum = m.summary();
    const st = sum.stats;
    for (const k of ['A', 'B']) {
      const x = st[k];
      const calc = x.td * 6 + x.pat + x.defTd6 * 6 + x.defPatPts + x.safety * 2;
      near(m.g.scores[k], calc, 1e-9, '种子 ' + s + ' ' + k + ' 的得分和统计对不上');
      if (m.g.scores[k] < 0) throw new Error('得分为负');
    }
    games++; plays += sum.plays;
    for (const fr of sum.fouls) for (const f of fr.fouls) { foulKinds[f] = (foulKinds[f] || 0) + 1; foulsTotal++; }
    const bp = byPack[pack] || (byPack[pack] = { pts: 0, n: 0, plays: 0 });
    bp.n++; bp.pts += m.g.scores.A + m.g.scores.B; bp.plays += sum.plays;
    ptsA += m.g.scores.A; ptsB += m.g.scores.B;
    maxPts = Math.max(maxPts, m.g.scores.A, m.g.scores.B);
    if (m.g.scores.A === 0 && m.g.scores.B === 0) zeroZero++;
    if (m.g.ot) ots++;
    const b = byLevel[lv] || (byLevel[lv] = { pts: 0, n: 0, td: 0, passAtt: 0, passComp: 0, ints: 0, run: 0 });
    b.n++; b.pts += m.g.scores.A + m.g.scores.B;
    for (const k of ['A', 'B']) { b.td += st[k].td; b.passAtt += st[k].passAtt; b.passComp += st[k].passComp; b.ints += st[k].ints; b.run += st[k].runPlays; }
  }
  console.log('  自动对局 ' + games + ' 局：场均 ' + (plays / games).toFixed(1) + ' 档，场均比分 ' + (ptsA / games).toFixed(1) + ':' + (ptsB / games).toFixed(1) + '，0:0 有 ' + zeroZero + ' 局，加时 ' + ots + ' 局，单队最高 ' + maxPts + ' 分');
  for (const lv of Object.keys(byLevel)) {
    const b = byLevel[lv];
    console.log('  等级 ' + lv + '：场均总得分 ' + (b.pts / b.n).toFixed(1) + '，命中率 ' + (b.passAtt ? (100 * b.passComp / b.passAtt).toFixed(0) : 0) + '%，抄截 ' + (b.ints / b.n).toFixed(1) + '/场，跑球 ' + (b.run / b.n).toFixed(1) + '/场');
  }
  const ks = Object.keys(kinds).sort((a, b) => kinds[b] - kinds[a]).map((k) => k + ' ' + kinds[k]).join('，');
  console.log('  死球类型：' + ks);
  for (const p of Object.keys(byPack)) console.log('  规则包 ' + p + '：场均 ' + (byPack[p].plays / byPack[p].n).toFixed(1) + ' 档，场均总得分 ' + (byPack[p].pts / byPack[p].n).toFixed(1));
  console.log('  犯规（每场）：' + Object.keys(foulKinds).sort((a, b) => foulKinds[b] - foulKinds[a]).map((k) => k + ' ' + (foulKinds[k] / games).toFixed(2)).join('，'));
  ok(games === N);
  ok(zeroZero <= Math.ceil(N * 0.15), '0:0 太多：' + zeroZero);
  ok(plays / games >= 25 && plays / games <= 70, '场均档数异常：' + (plays / games).toFixed(1));
  ok(maxPts <= 70, '单队得分过高：' + maxPts);
  ok(foulsTotal / games <= 0.2, '电脑自己不该犯规，实际每场 ' + (foulsTotal / games).toFixed(2) + ' 次：' + JSON.stringify(foulKinds));
  const intTotal = Object.values(kinds).reduce((a, b) => a + b, 0); // 占位，抄截单独统计
  ok(maxPts >= 12, '单队最高分过低，进攻打不动：' + maxPts);
});

/* ================= 触屏/低帧率下的指令队列可靠性（不丢传球与递球） ================= */
test('回归复现：0 步长渲染帧后被下一次移动 setInput 覆盖也不丢传球指令（旧 setInput 链路）', () => {
  const m = mkMatch({ ctl: { A: 'human', B: 'ai' }, levels: { def: 1, off: 2 }, seed: 33, snapDelay: 0.2 });
  m.start();
  m.submitCall('O', { cardId: 'quick_out' });
  m.submitCall('D', { id: 'man' });
  for (let i = 0; i < 400 && !(m.g.phase === 'live' && m.sim && m.sim.t >= 0.5); i++) m.update(DT);
  ok(m.g.phase === 'live' && m.sim.carrierRef === m.sim.qb, '进入活球且四分卫持球');
  m.cfg.timeScale = 0.5;
  const wr = m.sim.eligible[0];
  // 与 UI 完全相同的输入顺序：第 1 帧 poll 出 action 并 setInput，这一帧只走 2ms 模拟时间（0 个 tick），第 2 帧 poll 为 null 覆盖 setInput
  m.setInput('O', { action: 'throw', targetId: wr.id, active: false });
  m.update(0.004);
  m.setInput('O', null);
  for (let i = 0; i < 80; i++) m.update(0.004);
  eq(m.sim.events.filter((e) => e.type === 'throw' && e.target === wr.id).length, 1, '传球指令不在跨 0 步长帧时被移动输入覆盖丢掉');
});

test('指令入队不被移动输入冲掉：多次只改移动的渲染帧后，传球只消费一次', () => {
  const sim = mkSim(15, { cardId: 'quick_out' }, { id: 'man' }, { O: true, D: false }, { def: 1, off: 2 }, 77);
  ok(typeof sim.queueCmd === 'function', 'Sim 提供 queueCmd 指令入队接口');
  const wr = sim.eligible[0];
  sim.queueCmd('O', { action: 'throw', targetId: wr.id });
  for (let f = 0; f < 25; f++) sim.setInput('O', { mx: 1, my: 0, active: true }); // 25 个只更新移动、未跑固定步长的帧
  sim.tick();
  eq(sim.events.filter((e) => e.type === 'throw' && e.target === wr.id).length, 1, '下一个 tick 把排队的传球传出去，且只传一次');
  for (let f = 0; f < 10 && sim.phase === 'live'; f++) { sim.setInput('O', { mx: 1, my: 0, active: true }); sim.tick(); }
  eq(sim.events.filter((e) => e.type === 'throw' && e.target === wr.id).length, 1, '后续 tick 不重复触发同一传球');
});

test('半速 0.5x 下 Match 连续 0 步长帧也不丢传球与递球指令', () => {
  const m = mkMatch({ ctl: { A: 'human', B: 'ai' }, levels: { def: 1, off: 2 }, seed: 31, snapDelay: 0.2 });
  m.start();
  m.submitCall('O', { cardId: 'quick_out' });
  m.submitCall('D', { id: 'man' });
  for (let i = 0; i < 400 && !(m.g.phase === 'live' && m.sim && m.sim.t >= 0.5); i++) m.update(DT);
  ok(m.g.phase === 'live' && m.sim.carrierRef === m.sim.qb, '进入四分卫持球活球');
  m.cfg.timeScale = 0.5;
  ok(typeof m.queueAction === 'function', 'Match 提供 queueAction 直接入队接口');
  const wr = m.sim.eligible[0];
  m.queueAction('O', { action: 'throw', targetId: wr.id });
  for (let f = 0; f < 200 && m.g.phase === 'live' && !m.sim.events.some((e) => e.type === 'throw'); f++) m.update(0.004); // 每帧只走 2ms 模拟时间（<16.7ms 步长）
  eq(m.sim.events.filter((e) => e.type === 'throw' && e.target === wr.id).length, 1, '0.5x 半速 4ms 渲染帧下传球指令准确送达一次');
});

console.log('\n通过 ' + pass + '，失败 ' + fail);
for (const f of fails) console.log('  ✗ ' + f);
process.exit(fail ? 1 : 0);
