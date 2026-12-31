/* 腰旗小将 · 战术口令码
 * 把一张战术卡编成一小段文字（口令码），教练念、孩子记，也能在设备之间导入导出。
 * 格式：YQP1-<阵型><镜像>-<角色><路线>…   例：YQP1-S0-C2a.WR1:…  （字符表见 X）
 *   位置点两个字符：第一个 = 向前码数 + 8（-8..27 → 0-9a-z），第二个 = 横向码数 + 16（-16..19）
 *   横向在这里统一成阵型坐标（左负右正，镜像由镜像位处理），所以 'mid/out' 这类相对写法导入后变成绝对码数。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});
  const X = '0123456789abcdefghijklmnopqrstuvwxyz';
  const FORM = { spread: 'S', trips: 'T', bunch: 'B' };
  const FORM_R = { s: 'spread', t: 'trips', b: 'bunch' };
  const ROLES = ['C', 'WR1', 'WR2', 'WR3', 'RB'];

  function enc(n) { return X[Math.max(0, Math.min(35, Math.round(n)))]; }
  function dec(ch) { const i = X.indexOf(ch); return i < 0 ? null : i; }
  // 路线定义里的横向标签 → 绝对码数（需要知道这个队员站在中线哪一侧）
  function lateralAbs(tag, py, m) {
    if (typeof tag === 'number') return tag * m;
    if (tag && typeof tag === 'object') return tag.tag === 'abs' ? tag.dy : 0; // 自定义战术：已经是绝对码数
    const parts = String(tag).split(' ');
    const v = parseFloat(parts[1]) || 0;
    const towardMid = py <= YQ.RULES.FIELD.width / 2 ? 1 : -1;
    if (parts[0] === 'mid') return towardMid * v;
    if (parts[0] === 'out') return -towardMid * v;
    if (parts[0] === 'left') return -v * m;
    if (parts[0] === 'right') return v * m;
    return 0;
  }

  // 把战术卡变成“每个角色的绝对路线点”（相对开球线、相对阵型原点、未镜像）
  function cardRoutes(card) {
    const m = card.mirror ? -1 : 1;
    const form = YQ.PLAYS.formations[card.formation].slots;
    const out = {};
    for (const role of ROLES) {
      if (!form[role]) continue;
      const py = YQ.RULES.FIELD.width / 2 + m * form[role][1];
      let def = null;
      if (card.type === 'run' && role === 'RB') def = YQ.PLAYS.rbPaths[card.rbPath];
      else if (card.assign && card.assign[role]) def = YQ.PLAYS.routes[card.assign[role]].pts;
      if (!def) continue;
      out[role] = def.map(([dx, dy]) => [dx, lateralAbs(dy, py, m)]);
    }
    return out;
  }

  const NUM = { C: '中锋', WR1: '11 号', WR2: '12 号', WR3: '13 号', RB: '跑锋' };
  const ROUTE_NAME = { go: '冲纵深', slant: '内切', out: '外切', curl: '停球', corner: '角路线', post: '柱路线', drag: '横穿', flat: '平底', wheel: '轮子', seam: '直缝', dig: '回勾', cdrag: '横穿', swing: '绕出', shoot: '斜进', stay: '站住' };
  // 口令：念给队员听的一句话
  function readable(card) {
    const parts = [];
    const routes = card.routes || cardRoutes(Object.assign({}, card, { mirror: false }));
    for (const role of Object.keys(routes)) {
      const rk = card.assign && card.assign[role];
      if (rk && ROUTE_NAME[rk]) { parts.push(NUM[role] + ROUTE_NAME[rk]); continue; }
      const pts = routes[role];
      if (!pts || !pts.length) continue;
      const last = pts[pts.length - 1];
      parts.push(NUM[role] + '向前 ' + Math.max(0, Math.round(last[0])) + ' 码' + (last[1] ? (last[1] > 0 ? '，向右 ' : '，向左 ') + Math.abs(Math.round(last[1])) + ' 码' : ''));
    }
    return parts.join('；');
  }

  const Codec = {
    cardRoutes,
    readable,
    encode(card, opt) {
      opt = opt || {};
      const routes = card.routes || cardRoutes(Object.assign({}, card, { mirror: false }));
      // 自定义战术带 base（原阵型）：口令码只编路线，不编改过的站位
      const head = 'YQP1-' + (FORM[card.base || card.formation] || 'S') + (card.mirror || opt.mirror ? 1 : 0) + (card.type === 'run' ? 'R' : 'P');
      const body = ROLES.filter((r) => routes[r] && routes[r].length).map((r) => r + (routes[r].map(([dx, dy]) => enc(dx + 8) + enc(dy + 16)).join('')));
      return body.length ? head + '-' + body.join('.') : head;
    },
    decode(code) {
      // 统一成小写再认：字母表是小写的，玩家粘贴成大写也要认得
      const t = String(code || '').trim().toLowerCase().replace(/\s+/g, '');
      const mm = /^yqp1-([stb])([01])([rp])(?:-([^.]+(?:\.[^.]+)*))?$/.exec(t);
      if (!mm) return null;
      const card = { id: 'c_' + Math.random().toString(36).slice(2, 8), formation: FORM_R[mm[1]], mirror: mm[2] === '1', type: mm[3] === 'r' ? 'run' : 'pass' };
      const routes = {};
      if (mm[4]) {
        for (const seg of mm[4].split('.')) {
          const sm = /^(wr[123]|rb|c)([0-9a-z]+)$/.exec(seg);
          if (!sm) return null;
          const pts = [];
          for (let i = 0; i < sm[2].length; i += 2) {
            const a = dec(sm[2][i]), b = dec(sm[2][i + 1]);
            if (a == null || b == null) return null;
            pts.push([a - 8, b - 16]);
          }
          routes[sm[1].toUpperCase()] = pts;
        }
      }
      return { card, routes };
    },
    // 把解码结果注册成一张能打的战术卡（路线写进 YQ.PLAYS.routes）
    install(card, routes, name) {
      const assign = {};
      for (const role of Object.keys(routes)) {
        const rk = 'x_' + card.id + '_' + role;
        YQ.PLAYS.routes[rk] = { pts: routes[role].map(([dx, dy]) => [dx, { tag: 'abs', dy }]), deep: false };
        assign[role] = rk;
      }
      // 路线里的横向统一按阵型坐标解释：给 Sim 的 lateral() 补一个 'abs' 标签
      if (!YQ.Sim.prototype._absTag) {
        const orig = YQ.Sim.prototype.lateral;
        YQ.Sim.prototype.lateral = function (dy, p, m) {
          if (dy && typeof dy === 'object' && dy.tag === 'abs') return dy.dy * m;
          return orig.call(this, dy, p, m);
        };
        YQ.Sim.prototype._absTag = true;
      }
      card.name = String(name || '自定义战术').slice(0, 8);
      card.tip = '教练口令码战术';
      card.assign = card.type === 'pass' ? assign : {};
      if (card.type === 'run') { card.rbPath = 'x_' + card.id + '_RB'; YQ.PLAYS.rbPaths[card.rbPath] = routes.RB ? routes.RB.map(([dx, dy]) => [dx, { tag: 'abs', dy }]) : YQ.PLAYS.rbPaths.inside; }
      if (!YQ.PLAYS.cardById[card.id]) { YQ.PLAYS.cards.push(card); YQ.PLAYS.cardById[card.id] = card; }
      return card;
    },
  };
  YQ.Codec = Codec;
})();
