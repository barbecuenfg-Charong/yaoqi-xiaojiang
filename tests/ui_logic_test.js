/* 界面层的纯逻辑测试（不需要浏览器）：口令码往返、赛季积分与排名。
 * 运行：node tests/ui_logic_test.js
 */
const fs = require('fs');
const path = require('path');
const { load, ROOT } = require('./load');

const YQ = load(['js/core/codec.js', 'js/ui/fx.js', 'js/ui/guide.js', 'js/ui/tutflow.js']);
let pass = 0, fail = 0;
const fails = [];
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; fails.push(name + ' :: ' + e.message); }
}
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ': ' : '') + '期望 ' + JSON.stringify(b) + '，实际 ' + JSON.stringify(a)); }

const P = YQ.PLAYS, C = YQ.Codec;

/* ================= 口令码 ================= */
test('每张战术卡（含镜像）编码后都能解回同样的路线', () => {
  let n = 0;
  for (const c of P.cards) {
    for (const mirror of [false, true]) {
      const code = C.encode(Object.assign({}, c, { mirror }));
      const d = C.decode(code);
      ok(d, '解不开：' + c.id + ' ' + code);
      eq(d.card.type, c.type, c.id + ' 类型');
      eq(d.card.formation, c.base || c.formation, c.id + ' 阵型');
      const back = d.routes;
      const orig = C.cardRoutes(Object.assign({}, c, { mirror: false }));
      eq(Object.keys(back).sort(), Object.keys(orig).sort(), c.id + ' 有路线的角色');
      for (const r of Object.keys(orig)) {
        eq(back[r].length, orig[r].length, c.id + ' ' + r + ' 点数');
        orig[r].forEach(([dx, dy], i) => {
          ok(Math.abs(back[r][i][0] - dx) <= 0.51 && Math.abs(back[r][i][1] - dy) <= 0.51, c.id + ' ' + r + ' 第 ' + i + ' 个点：原 ' + dx + ',' + dy + ' 解回 ' + back[r][i]);
        });
      }
      n++;
    }
  }
  ok(n >= 24, '战术卡数量');
});

test('口令码大小写都认，乱码要拒绝', () => {
  const code = C.encode(P.cardById.go_go);
  ok(C.decode(code.toUpperCase()), '大写也要能导入');
  ok(C.decode('  ' + code + '  '), '前后空格没关系');
  for (const bad of ['', 'hello', 'YQP1-X0P', 'YQP1-S9P', 'YQP1-S0P-WR1abc', 'YQP1-S0P-WR9', 'YQP2-S0P', 'YQP1-S0']) ok(C.decode(bad) === null, '应当拒绝：' + bad);
});

test('口令（念给人听的）里没有 NaN', () => {
  for (const c of P.cards) {
    const s = C.readable(c);
    ok(s && !/NaN|undefined/.test(s), c.id + '：' + s);
  }
});

test('自定义战术（绝对码数的路线）也能编成口令码再解回来', () => {
  const routes = { WR1: [[6, 2], [14, 2]], WR2: [[3, -3], [3, -9]], C: [[2, 4], [8, 6]] };
  const id = 'c_test01';
  const card = C.install({ id, formation: 'spread', mirror: false, type: 'pass' }, routes, '测试战术');
  const rt = C.cardRoutes(Object.assign({}, card, { mirror: false }));
  for (const r of Object.keys(routes)) eq(rt[r], routes[r], r + ' 绝对路线保持不变');
  const d = C.decode(C.encode(card));
  ok(d, '自定义战术的口令码能解开');
  for (const r of Object.keys(routes)) eq(d.routes[r], routes[r], r + ' 往返一致');
  ok(!/NaN/.test(C.readable(card)), '口令：' + C.readable(card));
  // 导入的路线真的能跑：注册后 Sim 能解析
  const sim = new YQ.Sim(5);
  sim.setup({ los: 20, offCall: { cardId: id, mirror: false }, defCall: { id: 'man' }, human: {}, levels: { def: 1, off: 1 } });
  const wr = sim.players.find((p) => p.role === 'WR1');
  const pts = sim.resolvePts(P.routes[card.assign.WR1].pts, wr, 1), last = pts[pts.length - 1];
  ok(pts.length >= 2, '解析出的点不少于两个：' + pts.length);
  ok(Math.abs(last.x - (20 + 14)) < 0.01 && Math.abs(last.y - (wr.y + 2)) < 0.01, '路线终点落在画的地方（开球线前 14 码、站位向右 2 码）：' + JSON.stringify(last) + ' 站位 ' + wr.x + ',' + wr.y);
});

/* ================= 赛季积分与排名 ================= */
globalThis.window = globalThis;
YQ.App = YQ.App || { screens: {} };
YQ.MatchUI = YQ.MatchUI || { award() {} };
require('vm').runInThisContext(fs.readFileSync(path.join(ROOT, 'js/ui/screen_season.js'), 'utf8'), { filename: 'js/ui/screen_season.js' });
const S = YQ.Season;

test('积分：胜 3、平 2、负 1（中橄协 U 系列竞赛规程）', () => {
  const sea = S.blank(0), [a, b] = sea.group;
  S.record(sea, a, b, 20, 6); S.record(sea, b, a, 6, 6);
  eq(sea.table[a].pts, 5, '一胜一平'); eq(sea.table[b].pts, 3, '一负一平');
  eq(sea.table[a].pf, 26, '得分'); eq(sea.table[a].pa, 12, '失分');
  eq([sea.table[a].w, sea.table[a].d, sea.table[a].l], [1, 1, 0], '胜平负');
});

test('排名：积分 → 相互胜负 → 净胜分 → 总得分', () => {
  const sea = S.blank(0), [a, b, c, d] = sea.group;
  // a、b 同为 3 分：a 赢过 b（只赢 1 分），b 净胜分大得多——同分先看相互胜负，a 在前
  S.record(sea, a, b, 13, 12); S.record(sea, b, c, 40, 0); S.record(sea, d, a, 20, 0); S.record(sea, c, d, 6, 6);
  // 现在的积分：d 5、a 4、b 4、c 3
  eq(S.rank(sea), [d, a, b, c], '积分优先；a、b 同分，a 赢过 b（净胜分反而更差）→ a 在前');
  // 同分、没交过手：比净胜分
  const s2 = S.blank(0), [a2, b2, c2, d2] = s2.group;
  S.record(s2, c2, a2, 30, 0); S.record(s2, d2, b2, 14, 0);
  eq(S.rank(s2).slice(0, 2), [c2, d2], '同分没交过手：净胜分多的在前');
  // 同分、没交过手、净胜分相同：比总得分
  const s3 = S.blank(0), [a3, b3, c3, d3] = s3.group;
  S.record(s3, c3, a3, 30, 0); S.record(s3, d3, b3, 40, 10);
  eq(S.rank(s3).slice(0, 2), [d3, c3], '净胜分也相同：总得分多的在前（40 > 30）');
});

test('一整个赛季跑下来：每轮两场都有比分，积分总和守恒，有结论', () => {
  const st = { data: null, get() { return this.data; }, save() {}, update(fn) { fn(this.data); }, award() { return false; } };
  const went = [];
  YQ.App.store = st; YQ.App.go = (name) => went.push(name);
  st.data = { id: 'p1', name: '测试', season: S.blank(0), badges: {}, stats: {} };
  for (let round = 0; round < 3; round++) {
    YQ.Season.afterMyMatch({ scores: { A: 12 + round, B: 6 } });
    eq(st.data.season.round, round + 1, '轮次');
  }
  const sea = st.data.season;
  eq(sea.results.length, 6, '三轮共 6 场');
  for (const r of sea.results) ok(Number.isInteger(r.hs) && Number.isInteger(r.as), '比分是整数');
  const mine = sea.results.filter((r) => r.home === 'A' || r.away === 'A');
  eq(mine.length, 3, '我打了三场');
  eq(mine.map((r) => (r.home === 'A' ? r.hs : r.as)), [12, 13, 14], '我的比分都记上了');
  const sum = Object.values(sea.table).reduce((n, t) => n + t.pts, 0);
  ok(sum === 6 * 4, '每场双方积分之和恒为 4（胜 3+负 1 或平 2+2），实际总和 ' + sum);
  ok(['promoted', 'out', 'champion', 'runnerup'].includes(sea.status), '赛季有结论：' + sea.status);
  ok(sea.finalRank >= 1 && sea.finalRank <= 4, '最终名次 ' + sea.finalRank);
  ok(went.length === 3 && went.every((x) => x === 'season'), '每场结算后回到赛季页');
});

/* ================= 操作感与力量感：纯表现函数 ================= */
test('摇杆力度：长度与方向归一，超出 maxLen 不超 1', () => {
  ok(YQ.FX, '缺少 YQ.FX 表现模块');
  const z = YQ.FX.powerInfo(0, 0, 58);
  eq(z.power, 0, '零向量力度为 0');
  const half = YQ.FX.powerInfo(29, 0, 58);
  ok(Math.abs(half.power - 0.5) < 1e-9, '推一半力度为 0.5：' + half.power);
  const big = YQ.FX.powerInfo(200, 0, 58);
  eq(big.power, 1, '超出 maxLen 力度封顶 1');
  eq(big.nx, 1, '方向 nx');
  const diag = YQ.FX.powerInfo(0, -29, 58);
  ok(Math.abs(diag.ny + 0.5) < 1e-9, '向上为负 ny');
});

test('震屏：reduced 或减少时间为 0 不动；振幅包络随时间衰减', () => {
  const FX = YQ.FX;
  const r0 = FX.shakeOffset(0.01, 0.3, 10, true);
  eq(r0, { x: 0, y: 0 }, 'reduced motion 不震');
  const rEnd = FX.shakeOffset(0.31, 0.3, 10, false);
  eq(rEnd, { x: 0, y: 0 }, '结束后不震');
  const a0 = FX.shakeOffset(0, 0.3, 10, false), a1 = FX.shakeOffset(0.28, 0.3, 10, false);
  const m0 = Math.hypot(a0.x, a0.y), m1 = Math.hypot(a1.x, a1.y);
  ok(m0 > 3, '刚开始有震幅：' + m0);
  ok(m0 > m1 * 2, '后期震幅明显小于初期：' + m0 + ' vs ' + m1);
  const a0b = FX.shakeOffset(0, 0.3, 10, false);
  eq(a0, a0b, '同一时刻震屏位移确定（截图不跳）');
});

test('慢镜与演出时间流速：尊重 slowMo 开关与 reduced motion', () => {
  const FX = YQ.FX;
  eq(FX.dramaRate({ slowMo: false, pullThreat: true, hitTimer: 0.2 }), 1, '关闭慢动作就没有慢镜');
  eq(FX.dramaRate({ slowMo: true, reduced: true, pullThreat: true }), 1, 'reduced motion 不做慢镜');
  eq(FX.dramaRate({ slowMo: true, pullThreat: true }), 0.55, '濒临拔旗保留 0.55 慢镜');
  const hit = FX.dramaRate({ slowMo: true, hitTimer: 0.25 });
  ok(hit < 0.5 && hit > 0.1, '拔旗瞬间短促重击慢镜：' + hit);
  const td = FX.dramaRate({ slowMo: true, celebrateTimer: 0.9 });
  ok(td < 0.6, '达阵庆祝慢镜：' + td);
});

test('传球蓄力弧线：首尾落在传接点，中间向上拱起', () => {
  const pts = YQ.FX.aimCurve(100, 200, 300, 200, 8);
  eq(pts.length, 9, 'n+1 个点');
  ok(pts[0].x === 100 && pts[0].y === 200 && pts[8].x === 300 && pts[8].y === 200, '首尾精确');
  const mid = pts[4];
  ok(mid.y < 195 && mid.x === 200, '中点向上拱起（屏幕 y 变小）：' + JSON.stringify(mid));
});

test('粒子爆发：同种子同结果，粒子向外散开、包含腰旗布条', () => {
  const a = YQ.FX.burstItems(0, 0, 18, 42, { flags: true }), b = YQ.FX.burstItems(0, 0, 18, 42, { flags: true });
  eq(a, b, '同种子同粒子');
  ok(a.some((p) => p.kind === 'flag'), '拔旗要有腰旗布条飞散');
  ok(a.every((p) => Math.hypot(p.vx, p.vy) > 30), '粒子有初速度向外飞');
});

test('选接球人（含横传）：排除自己、排除非进攻方、超出范围返回 null', () => {
  const players = [
    { id: 'O1', side: 'O', x: 10, y: 10, out: false }, // 持球人
    { id: 'O2', side: 'O', x: 7, y: 10, out: false },  // 身后 3 码（横传目标）
    { id: 'O3', side: 'O', x: 20, y: 10, out: false }, // 前面 10 码
    { id: 'D1', side: 'D', x: 10.5, y: 10, out: false },
    { id: 'O4', side: 'O', x: 11, y: 10, out: true },
  ];
  const hit = YQ.FX.nearestReceiver(players, 'O1', 7.2, 10.1, 3);
  ok(hit && hit.id === 'O2', '点身后选到身后的队友（横传）：' + JSON.stringify(hit));
  const miss = YQ.FX.nearestReceiver(players, 'O1', 20, 10, 2.2);
  ok(miss && miss.id === 'O3', '点前面选 O3');
  eq(YQ.FX.nearestReceiver(players, 'O1', 14, 10, 1.5), null, '离队友太远返回 null，不弹空传');
});

/* ================= 结果卡得分归属文案（玩家一眼看懂谁得分） ================= */
require('vm').runInThisContext(fs.readFileSync(path.join(ROOT, 'js/ui/match_base.js'), 'utf8'), { filename: 'js/ui/match_base.js' });
const MUI = YQ.UI;

test('结果卡：对方进攻方达阵时大字就是「对方达阵」，不写「达阵！！」', () => {
  ok(MUI && MUI.resultText, 'match_base 应暴露 UI.resultText');
  const r = MUI.resultText({ kind: 'touchdown', off: 'B', team: 'O', gain: 50 }, [], 'A');
  ok(r.big.indexOf('对方') >= 0, '大字应标明对方达阵，实际：' + r.big);
  eq(r.cls, 'bad');
});

test('结果卡：我方防守抄截回攻达阵标我方得分样式，对方抄截达阵标对方', () => {
  const mine = MUI.resultText({ kind: 'touchdown', off: 'B', team: 'D', gain: 0 }, [], 'A');
  eq(mine.cls, 'td', '我方抄截回攻达阵用 td 样式');
  ok(mine.big.indexOf('抄截') >= 0, '应写抄截回攻：' + mine.big);
  const theirs = MUI.resultText({ kind: 'touchdown', off: 'A', team: 'D', gain: 0 }, [], 'A');
  ok(theirs.big.indexOf('对方') >= 0 && theirs.cls === 'bad', '对方抄截我方的球回攻达阵要写明对方：' + theirs.big);
});

test('结果卡：安全分文案标明谁得 2 分（防守方得分），不能写反', () => {
  // off=A 的我方在自家端区被按死（team='O'）→ 对方得 2 分、我方受损失（bad）
  const a = MUI.resultText({ kind: 'safety', off: 'A', team: 'O', gain: 0 }, [], 'A');
  ok(a.sub.indexOf('对方得 2 分') >= 0 && a.cls === 'bad', '我方被安全分：' + JSON.stringify(a));
  // off=B 的对方在自家端区被按死（team='O'）→ 我方防守拿安全分，得 2 分（good/td）
  const b = MUI.resultText({ kind: 'safety', off: 'B', team: 'O', gain: 0 }, [], 'A');
  ok(b.sub.indexOf('你方得 2 分') >= 0 && b.cls !== 'bad', '我方防守拿安全分应写明我方得 2 分：' + JSON.stringify(b));
});

test('结果卡：附加分中的安全分得 1 分（IFAF L1324），不是 2 分', () => {
  const r = MUI.resultText({ kind: 'safety', off: 'B', team: 'O', isTry: true, gain: 0 }, [], 'A');
  ok(r.sub.indexOf('1 分') >= 0 && r.sub.indexOf('2 分') < 0, '附加分安全分应得 1 分：' + r.sub);
});

test('下一档预告：附加分预告写明是对方还是你方达阵', () => {
  const t = MUI.nextText({ kind: 'try', team: 'B' }, 'A');
  ok(t.indexOf('对方') >= 0, '对方达阵后的附加分预告应写对方：' + t);
});

/* ================= 新手操作引导：何时显示哪条 ================= */
test('操作引导：各比赛阶段映射到对应引导步骤', () => {
  const G = YQ.Guide;
  ok(G && typeof G.stepFor === 'function', 'guide.js 应提供纯函数 YQ.Guide.stepFor(state)');
  const base = { enabled: true, tutActive: false, phase: 'preSnap', needO: false, needD: false, humanO: false, humanD: false, carrierIsQB: false, holdingBall: false };
  eq(G.stepFor(Object.assign({}, base, { needO: true })), 'pick', '开球前选进攻战术');
  eq(G.stepFor(Object.assign({}, base, { phase: 'live', humanO: true, carrierIsQB: true, holdingBall: true })), 'offLive', '四分卫持球');
  eq(G.stepFor(Object.assign({}, base, { phase: 'live', humanO: true, carrierIsQB: false, holdingBall: true })), 'carry', '接球后拿球人持球');
  eq(G.stepFor(Object.assign({}, base, { needD: true })), 'defPick', '开球前选防守战术');
  eq(G.stepFor(Object.assign({}, base, { phase: 'live', humanD: true })), 'defLive', '玩家控制防守队员');
});

test('操作引导：教学局、裁判时刻/死球、球在空中、关闭提示、未轮到玩家时不弹', () => {
  const G = YQ.Guide, base = { enabled: true, tutActive: false, phase: 'live', needO: false, needD: false, humanO: true, humanD: false, carrierIsQB: true, holdingBall: true };
  eq(G.stepFor(Object.assign({}, base, { tutActive: true })), null, '教学局有自己的教练条，不叠加弹');
  eq(G.stepFor(Object.assign({}, base, { enabled: false })), null, '设置关闭后不弹');
  eq(G.stepFor(Object.assign({}, base, { phase: 'refMoment' })), null, '裁判时刻不弹');
  eq(G.stepFor(Object.assign({}, base, { phase: 'dead' })), null, '死球结算时不弹');
  eq(G.stepFor(Object.assign({}, base, { holdingBall: false })), null, '球在空中或没人持球时不弹传球引导');
  eq(G.stepFor(Object.assign({}, base, { humanO: false })), null, '轮到电脑进攻且我没在防守时不弹');
  eq(G.stepFor(Object.assign({}, base, { modalOpen: true })), null, '有弹层打开时不弹');
});

test('操作引导：手册数据完整（核心手势、线位图例、键盘键都有说明）', () => {
  const G = YQ.Guide;
  ok(typeof G.manualModel === 'function', 'guide.js 应提供 manualModel() 返回手册内容');
  const m = G.manualModel();
  ok(m.cards.length >= 3 && m.legends.length >= 5 && m.keys.length >= 4 && m.rules.length >= 3, '手册模型条数齐全');
  ok(m.cards.every((c) => c.title && c.body && c.gesture), '每张大卡都有标题、说明和手势动画类型');
});

test('固定传球键位 receiverSlots：按角色绑定 1–4，跑位交叉换位后键位永不改变', () => {
  ok(typeof YQ.FX.receiverSlots === 'function', 'FX 应提供 receiverSlots(players) 纯函数');
  const ps = [
    { id: 'O1', side: 'O', role: 'QB', num: 1, x: 20, y: 12 },
    { id: 'O11', side: 'O', role: 'WR1', num: 11, x: 25, y: 3 },
    { id: 'O12', side: 'O', role: 'WR2', num: 12, x: 26, y: 22 },
    { id: 'O21', side: 'O', role: 'RB', num: 21, x: 17, y: 9 },
    { id: 'O55', side: 'O', role: 'C', num: 55, x: 20, y: 12.5 },
    { id: 'D1', side: 'D', role: 'CB', num: 20, x: 28, y: 3 },
  ];
  const a = YQ.FX.receiverSlots(ps);
  eq(a.map((x) => x.role + ':' + x.key), ['WR1:1', 'WR2:2', 'RB:3', 'C:4'], '固定角色顺序键位 1–4');
  // 交叉跑动：WR2 跑到最上面、WR1 跑到最下面，键位仍然不变
  const swapped = ps.map((p) => (p.role === 'WR2' ? Object.assign({}, p, { y: 2 }) : p.role === 'WR1' ? Object.assign({}, p, { y: 24 }) : p));
  const b = YQ.FX.receiverSlots(swapped);
  eq(b.map((x) => x.id + ':' + x.key), a.map((x) => x.id + ':' + x.key), '交叉换位后键位与球衣号绑定不变');
  eq(a.length, 4, 'QB 和防守人不在传球键位里');
});

/* ================= 教学关纯状态机 + 调速 ================= */
test('速度显示格式整洁：1 显示 1x，0.75 显示 0.75x，不带多余小数', () => {
  ok(typeof YQ.FX.speedLabel === 'function', 'FX 应提供 speedLabel');
  eq(YQ.FX.speedLabel(1), '1x');
  eq(YQ.FX.speedLabel(0.75), '0.75x');
  eq(YQ.FX.speedLabel(0.5), '0.5x');
  eq(YQ.FX.speedLabel(1.5), '1.5x');
  ok(Array.isArray(YQ.FX.SPEED_STEPS) && YQ.FX.SPEED_STEPS.length === 5, '五档调速常量');
});

test('教学状态机：welcome → pick（只锁双外切）→ 选卡后 snap；tutOnly 按 id 而非下标', () => {
  const T = YQ.Tut;
  ok(T && typeof T.initial === 'function', 'tutflow.js 应提供 YQ.Tut.initial() 等纯函数');
  let st = T.initial();
  eq(st.id, 'welcome');
  eq(T.onlyCard(st), 'quick_out', '欢迎步起就锁定双外切（与原教学局开场锁卡一致）');
  const r1 = T.onAction(st, 'welcomeNext');
  eq(r1.next.id, 'pick'); eq(T.onlyCard(r1.next), 'quick_out', 'pick 步只锁双外切');
  eq(T.onCard(r1.next, 'go_go'), null, '选其它卡（正常 UI 已锁）不推进');
  eq(T.onCard(r1.next, 'quick_out').next.id, 'snap', '选双外切进入开球步');
  eq(T.onlyCard(T.onCard(r1.next, 'quick_out').next), null, '过了 pick 步后不再锁进攻卡');
});

test('教学传球未接住：第一档结束回到可一键开球重练传球，不直接放养打半场', () => {
  const T = YQ.Tut;
  let st = Object.assign(T.initial(), { id: 'throw' });
  const pe = T.onPlayEnd(st, { offIsMine: true, thrown: true, kind: 'incomplete' });
  ok(pe && pe.next, '第一档没接住要有后续处理');
  eq(pe.next.id, 'pulled', '先讲这一档结果与档数');
  eq(pe.next.offPlays, 1, '记录已打进攻档数=1');
  eq(pe.forceTurnoverToDef, false, '第一档没接住不该马上交球权，但也绝不应无限打半场');
  const pre = T.onPreSnap(pe.next, { needO: true, needD: false });
  eq(pre.next.id, 'snap', '下一档提示再次开球（配一键开球），马上重练传球');
  eq(T.onSnap(pre.next).next.id, 'throw', '再开球后回到传球教学（不是“剩下的自己打”）');
});

test('教学进攻最多 2 档（或达阵提前）就交球权进入防守教学，绝不无限自己打', () => {
  const T = YQ.Tut;
  // 第一档接住了跑完：offPlays=1，下一档进自由提示 seven
  let st = Object.assign(T.initial(), { id: 'run', gotCatch: true });
  let pe = T.onPlayEnd(st, { offIsMine: true, thrown: true, kind: 'flagPull' });
  eq(pe.forceTurnoverToDef, false, '第 1 档后还不强制换');
  let pre = T.onPreSnap(pe.next, { needO: true, needD: false });
  eq(pre.next.id, 'seven', '第 2 档进入自由进攻提示步');
  // 第 2 档打完：无论结果如何交球权给防守教学
  pe = T.onPlayEnd(pre.next, { offIsMine: true, thrown: false, kind: 'flagPull' });
  eq(pe.forceTurnoverToDef, true, '第 2 档结束必须交球权进入防守教学');
  pre = T.onPreSnap(pe.next, { needO: false, needD: true });
  eq(pre.next.id, 'defpick', '进入防守选卡步');
  eq(T.onlyCard(pre.next), 'man', '防守步只锁「盯人·不冲」');
});

test('教学达阵提前完成进攻目标可直接切防守；防守一档打完走短尾奏并标 finish 收尾', () => {
  const T = YQ.Tut;
  const st = Object.assign(T.initial(), { id: 'run', gotCatch: true });
  eq(T.onPlayEnd(st, { offIsMine: true, thrown: true, kind: 'touchdown' }).forceTurnoverToDef, true, '第 1 档就达阵也算练成，直接教防守');
  let d = Object.assign(T.initial(), { id: 'deflive' });
  const dp = T.onPlayEnd(d, { offIsMine: false, thrown: false, kind: 'flagPull' });
  eq(dp.next.id, 'defdone', '防守一档打完进收尾步');
  ok(dp.next.autoT > 0 && dp.next.autoT <= 3, '尾奏自动时间短（<=3秒，不再等 5~6 秒）');
  const d2 = T.onAction(dp.next, 'next');
  eq(d2.next.id, 'done', '可点击立即跳到完成步');
  eq(T.onAction(d2.next, 'next').finish, true, '完成步点下一步返回 finish=true 让外层收尾');
});

/* ================= 移动平板 / 触屏适配纯逻辑 ================= */
test('传球松手选人：微滑防手抖传原目标，滑到队友传队友，滑到空地取消传球', () => {
  const players = [
    { id: 'qb', side: 'O', role: 'QB', x: 5, y: 12 },
    { id: 'A', side: 'O', role: 'WR1', num: 11, x: 14, y: 6 },
    { id: 'B', side: 'O', role: 'WR2', num: 12, x: 14, y: 18 },
  ];
  const fn = YQ.FX.resolvePassTarget;
  ok(typeof fn === 'function', 'FX.resolvePassTarget 存在');
  eq(fn(players, 'qb', 'A', 14, 18, 12, 2.5, 24).id, 'A', '拖动 12px（<24px 容差）即便手指现在在 B 处也传原目标 A');
  eq(fn(players, 'qb', 'A', 14, 18, 120, 2.5, 24).id, 'B', '滑到 120px 外目标 B 松手传给 B（所见即所传）');
  eq(fn(players, 'qb', 'A', 30, 1, 150, 2.5, 24), null, '滑到远离所有接球人的空地松手返回 null（取消传球，不乱扔）');
});

test('自动直塞选人：排除当前持球人、只挑未出界队友，全不可用时返回 null', () => {
  const fn = (YQ.FX || {}).bestLeadTarget;
  ok(typeof fn === 'function', 'FX.bestLeadTarget 存在');
  const mk = (id, role, x, y, out) => ({ id, role, x, y, side: 'O', out: !!out });
  const ps = [mk('qb', 'QB', 10, 12), mk('w1', 'WR1', 18, 5), mk('w2', 'WR2', 19, 18), mk('rb', 'RB', 8, 12)];
  const ds = [{ x: 18, y: 5 }, { x: 18.2, y: 18.2 }];
  const t1 = fn(ps, 'qb', ds);
  ok(t1 && t1.id !== 'qb', 'QB 持球时不选 QB 自己');
  const t2 = fn(ps, 'w1', ds);
  ok(t2 && t2.id !== 'w1', '横传后由外接手持球时不会把直塞选回自己（排除持球人）');
  const allOut = [mk('qb', 'QB', 10, 12), mk('w1', 'WR1', 18, 5, true)];
  eq(fn(allOut, 'qb', ds), null, '没有其他可用接球人时返回 null');
});

test('快捷传球按钮目标列表：QB 持球出 4 个接球人，非 QB 持球附带「回传 QB」且排除自己', () => {
  const fn = (YQ.FX || {}).passMenuTargets;
  ok(typeof fn === 'function', 'FX.passMenuTargets 存在');
  const ps = [
    { id: 'qb', side: 'O', role: 'QB', num: 1 },
    { id: 'w1', side: 'O', role: 'WR1', num: 11 },
    { id: 'w2', side: 'O', role: 'WR2', num: 12 },
    { id: 'rb', side: 'O', role: 'RB', num: 21 },
    { id: 'c', side: 'O', role: 'C', num: 55 },
  ];
  const q = fn(ps, 'qb');
  eq(q.length, 4, 'QB 持球 4 个传球对象');
  ok(!q.some((x) => x.id === 'qb' || x.isQB), 'QB 自己不在普通传球列表里');
  const l = fn(ps, 'w1');
  eq(l.length, 4, '接球人持球时有 3 个队友 + 1 个 QB = 4 个按钮');
  ok(!l.some((x) => x.id === 'w1'), '当前持球接球人不传给自己');
  ok(l.some((x) => x.id === 'qb' && x.isQB), '包含回传四分卫（isQB=true）按钮项');
});

test('操作引导按输入方式切换文案：触屏文案不含键鼠术语，键鼠文案保持不变', () => {
  const G = YQ.Guide;
  ok(typeof G.contentFor === 'function', 'Guide.contentFor 存在');
  const offT = G.contentFor('offLive', true);
  ok(!/鼠标|左键|右键|WASD/.test(offT.html + ' ' + offT.keys), '触屏传球提示不写鼠标/左键/右键/WASD：' + JSON.stringify(offT));
  ok(/直塞/.test(offT.html), '触屏提示说明怎么直塞');
  const carryT = G.contentFor('carry', true);
  ok(!/W  AS D|WASD|左键|鼠标/.test(carryStr(carryT)), '触屏横传提示不含键盘鼠标话术');
  const mt = G.manualModel(true), mf = G.manualModel(false);
  eq(mt.keyTitle, '触屏操作', '触屏手册标题为触屏操作');
  eq(mf.keyTitle, '键盘操作', '键鼠手册标题保持键盘操作');
  ok(mt.keys.every((k) => !/WASD|左键|右键/.test(k.k)), '触屏手册快捷键列不写键鼠键位');
  eq(mf.keys.length, 5, '键鼠手册仍是 5 行快捷键表');
  function carryStr(o) { return o.html + ' ' + o.keys; }
});

test('教学局触屏文案：保留测试锚点关键词但去掉鼠标/数字键/WASD/Tab 话术', () => {
  const T = YQ.Tut, L = YQ.LEARN;
  ok(T && typeof T.textFor === 'function', 'Tut.textFor 存在');
  const find = (id) => L.TUTORIAL.find((s) => s.id === id);
  const thT = T.textFor(find('throw'), true), thM = T.textFor(find('throw'), false);
  ok(/点一下接球人/.test(thT), '触屏传球教学仍包含「点一下接球人」');
  ok(!/鼠标|左键|数字|WASD/.test(thT), '触屏传球教学不含鼠标/数字/WASD：' + thT);
  eq(thM, find('throw').text, '键鼠传球教学保持原文案');
  const snT = T.textFor(find('snap'), true);
  ok(/开球/.test(snT) && !/Enter/.test(snT), '触屏开球提示不提 Enter 键但保留开球');
  const dfT = T.textFor(find('deflive'), true);
  ok(/控制防守队员/.test(dfT) && !/WASD|Tab/.test(dfT), '触屏防守教学保留「控制防守队员」且不提 WASD/Tab：' + dfT);
});

console.log(fails.map((f) => '  X ' + f).join('\n'));
console.log('\n通过 ' + pass + '，失败 ' + fail);
process.exit(fail ? 1 : 0);
