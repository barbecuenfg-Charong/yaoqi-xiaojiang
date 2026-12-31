/* 腰旗小将 · 战术册（进攻阵型、路线、战术卡；防守呼叫）
 * 坐标：x 沿场地长边（进攻方向为正），y 为阵型里的横向偏移（以场地中线为 0，负=上/左）。
 * 路线点写作 [向前码数, 横向]；横向可以是数字（镜像时翻转）或：
 *   'mid N' 朝场地中线方向跑 N 码 / 'out N' 朝最近边线跑 N 码 / 'left N' 'right N' 阵型坐标下的绝对方向（镜像时翻转）
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});

  const formations = {
    spread: { name: '一字展开', slots: { C: [0, 0], QB: [-2.6, 0], WR1: [0, -7.5], WR2: [0, 7.5], RB: [-4, -3] } },
    trips: { name: '三人一侧', slots: { C: [0, 0], QB: [-2.6, 0], WR1: [0, -7.5], WR2: [0, -3], WR3: [0, 7.5] } },
    bunch: { name: '三人扎堆', slots: { C: [0, 0], QB: [-3.2, 0], WR1: [-0.6, -2.4], WR2: [-0.6, 2.4], WR3: [-0.2, 7.8] } },
  };

  const routes = {
    go: { pts: [[26, 0]], deep: true },
    post: { pts: [[9, 0], [26, 'mid 9']], deep: true },
    corner: { pts: [[8, 0], [19, 'out 7']], deep: true },
    seam: { pts: [[8, 0], [20, 'mid 2']], deep: true },
    wheel: { pts: [[0, 'out 3'], [9, 'out 5'], [24, 'out 3']], deep: true },
    out: { pts: [[4.5, 0], [5, 'out 4.2']] },
    dig: { pts: [[6, 0], [11, 'mid 5']] },
    slant: { pts: [[2, 0], [7, 'mid 4.5']] },
    drag: { pts: [[1.5, 0], [2.5, 'mid 15']] },
    cdrag: { pts: [[1.5, 0], [2.5, 'right 7']] },
    curl: { pts: [[5.5, 0], [4.6, 'out 0.6']] },
    flat: { pts: [[0.3, 0], [0.6, 'out 5']] },
    swing: { pts: [[-0.5, 'out 3'], [-1.6, 'out 7']] },
    shoot: { pts: [[0.5, 0], [0.8, 'left 6']] },
    stay: { pts: [[0.6, 0]] },
  };

  // 跑锋递球后的跑动路线（相对跑锋起点；数字横向偏移在镜像时翻转）
  const rbPaths = {
    inside: [[0, 0], [1.3, 2.6], [2.6, 2.6], [4.6, 0.6], [12, -0.8], [26, -1.6]],
    sweep: [[0, 0], [0.6, 2.5], [1.2, 4.4], [4.5, 7.2], [10, 5.2], [20, 1.2]],
  };

  const cards = [
    { id: 'run_mid', name: '递球·中路', type: 'run', formation: 'spread', rbPath: 'inside', tip: '跑锋从中锋旁边的空当穿过去' },
    { id: 'run_sweep', name: '递球·外侧', type: 'run', formation: 'spread', rbPath: 'sweep', tip: '先绕到外侧，再沿边线往前' },
    { id: 'quick_out', name: '双外切', type: 'pass', formation: 'spread', assign: { C: 'cdrag', WR1: 'out', WR2: 'out', RB: 'flat' }, tip: '对方退着防的时候，短传好使' },
    { id: 'slants', name: '双内切', type: 'pass', formation: 'spread', assign: { C: 'stay', WR1: 'slant', WR2: 'slant', RB: 'swing' }, tip: '有人冲传时，快传内切' },
    { id: 'go_go', name: '纵深', type: 'pass', formation: 'spread', assign: { C: 'cdrag', WR1: 'go', WR2: 'go', RB: 'flat' }, tip: '对方贴得近，就往深了打' },
    { id: 'cross', name: '交叉', type: 'pass', formation: 'spread', assign: { C: 'seam', WR1: 'drag', WR2: 'drag', RB: 'flat' }, tip: '两个人交叉跑，打乱盯人' },
    { id: 'corner_post', name: '角路线', type: 'pass', formation: 'spread', assign: { C: 'cdrag', WR1: 'corner', WR2: 'post', RB: 'flat' }, tip: '先直跑，再斜着切' },
    { id: 'curl', name: '停球', type: 'pass', formation: 'spread', assign: { C: 'cdrag', WR1: 'curl', WR2: 'curl', RB: 'flat' }, tip: '跑几步停下来，回身接球' },
    { id: 'wheel', name: '跑锋轮子', type: 'pass', formation: 'spread', assign: { C: 'cdrag', WR1: 'go', WR2: 'slant', RB: 'wheel' }, tip: '跑锋先横跑，再沿边线冲' },
    { id: 'trips_levels', name: '三人层次', type: 'pass', formation: 'trips', assign: { C: 'stay', WR1: 'go', WR2: 'dig', WR3: 'drag' }, tip: '同一边深、中、浅各一个人' },
    { id: 'trips_flood', name: '三人压边', type: 'pass', formation: 'trips', assign: { C: 'shoot', WR1: 'corner', WR2: 'out', WR3: 'stay' }, tip: '三个人压向同一条边线' },
    { id: 'bunch_pop', name: '扎堆散开', type: 'pass', formation: 'bunch', assign: { C: 'cdrag', WR1: 'slant', WR2: 'corner', WR3: 'go' }, tip: '堆在一起的三个人朝三个方向散开' },
  ];

  const defense = [
    { id: 'man', name: '盯人·不冲', short: '盯人', blitz: false, zone: false, tip: '四个人各盯一个接球人，中间留一个游卫' },
    { id: 'man_blitz', name: '盯人·冲传', short: '冲传', blitz: true, zone: false, tip: '一人从 7 码线冲四分卫' },
    { id: 'zone', name: '区域·不冲', short: '区域', blitz: false, zone: true, tip: '各守一块地方，不怕交叉跑' },
    { id: 'zone_blitz', name: '区域·冲传', short: '区域冲传', blitz: true, zone: true, tip: '冲传加区域，专治短传' },
  ];

  const cardById = {};
  for (const c of cards) cardById[c.id] = c;
  const defById = {};
  for (const d of defense) defById[d.id] = d;

  YQ.PLAYS = { formations, routes, rbPaths, cards, defense, cardById, defById };
})();
