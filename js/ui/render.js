/* 腰旗小将 · 球场渲染器
 * 俯视卡通画风：草皮条纹 + 端区涂色，队员是带号码和两面腰旗的小人。
 * 只负责画：输入一个“画面视图”（view），不依赖 Sim 的内部结构，所以回放、教学片段、实战共用一套画法。
 * 坐标：x 沿场地长边（-10..60，含端区），y 0..25，单位码。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});
  const U = YQ.Util, R = YQ.RULES, P = YQ.PLAYS;
  const F = R.FIELD;
  const FONT = '"Microsoft YaHei UI","PingFang SC","Segoe UI",system-ui,sans-serif';
  const DISP = '"Yuanti SC","YouYuan","幼圆","Microsoft YaHei UI","PingFang SC",sans-serif';
  const COL = {
    surround: '#2b8049', turfA: '#45aa72', turfB: '#3ea36a', line: 'rgba(255,255,255,.88)', lineSoft: 'rgba(255,255,255,.5)',
    los: '#6fd6ff', gain: '#ffe14d', norun: 'rgba(255,122,26,.2)', rush: 'rgba(255,255,255,.62)',
    ball: '#8a4b22', ballDark: '#5b2f14',
  };
  const SKIN = ['#ffdcc0', '#eebd93', '#b9805a'];
  const HAIR = ['#2b2118', '#4a2c17', '#15120f', '#6b3b1f'];

  const clamp = U.clamp;
  function ellipse(g, x, y, rx, ry) { g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2); g.fill(); }
  function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2); g.fill(); }
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.round(clamp(k < 0 ? v * (1 + k) : v + (255 - v) * k, 0, 255));
    return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }
  function rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function arrow(g, x0, y0, x1, y1, size) {
    const a = Math.atan2(y1 - y0, x1 - x0);
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - Math.cos(a - 0.5) * size, y1 - Math.sin(a - 0.5) * size); g.lineTo(x1 - Math.cos(a + 0.5) * size, y1 - Math.sin(a + 0.5) * size); g.closePath(); g.fill();
  }
  function dashed(g, pts, color, width, dash) {
    g.save(); g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash(dash || [7, 6]);
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.stroke(); g.restore();
  }

  /* ---------- 从 Sim 取出画面所需 ---------- */
  YQ.viewFromSim = function (sim, opt) {
    opt = opt || {};
    const players = sim.players.map((p) => ({
      id: p.id, side: p.side, role: p.role, num: p.num, x: p.x, y: p.y, vx: p.vx, vy: p.vy, speed: p.speed, flags: p.flags,
      anim: p.anim, girl: p.girl, skin: p.skin, ctrl: sim.isControlled(p), rush: !!p.rush, out: !!p.out,
    }));
    return {
      los: sim.los, toGoX: sim.toGoX, noRun: sim.noRun, isTry: sim.isTry, t: sim.t, phase: sim.phase, players,
      ball: sim.ball, carrier: sim.carrierRef ? sim.players.indexOf(sim.carrierRef) : -1, groundFlags: sim.groundFlags || [],
      passClock: opt.passClock != null ? opt.passClock : sim.phase === 'live' && sim.carrierRef === sim.qb && !sim.released ? Math.max(0, R.FIELD.passClock - sim.t) : null,
      routes: opt.routes === true ? simRoutes(sim) : opt.routes || null,
    };
  };

  // 开球后还在跑的路线（给真人四分卫看）
  function simRoutes(sim) {
    const out = [];
    for (const p of sim.players) {
      if (p.runPath && p.pathIdx < p.runPath.length) out.push({ role: p.role, run: true, pts: [ { x: p.x, y: p.y } ].concat(p.runPath.slice(p.pathIdx)) });
      else if (p.route) out.push({ role: p.role, pts: p.route, deep: p.routeDeep });
    }
    return out;
  }

  // 回放帧 → 视图。meta 记录队员身份，row 是 Sim.record() 的历史帧
  YQ.viewFromFrame = function (meta, row) {
    const n = meta.players.length, players = [];
    for (let i = 0; i < n; i++) {
      const m = meta.players[i], o = 4 + i * 5;
      players.push({
        id: m.id, side: m.side, role: m.role, num: m.num, x: row[o], y: row[o + 1], vx: 0, vy: 0, speed: 0, flags: row[4 + n * 5 + i],
        anim: { run: row[o] * 2, throw: 0, pull: 0, pulled: 0, jump: row[o + 2], dive: row[o + 3], guard: row[o + 4] },
        girl: m.girl, skin: m.skin, ctrl: false, rush: !!m.rush,
      });
    }
    const ci = row[4 + n * 6];
    return {
      los: meta.los, toGoX: meta.toGoX, noRun: meta.noRun, isTry: meta.isTry, t: row[0], phase: 'replay', players,
      ball: { x: row[1], y: row[2], z: row[3], status: row[4 + n * 6 + 1] ? 'air' : 'held', toX: meta.toX, toY: meta.toY }, carrier: ci, groundFlags: [],
      passClock: null, routes: null,
    };
  };

  // 教学片段、战术板用：不跑 Sim 也能排出阵型和路线
  YQ.formationView = function (card, mirror, los, defId, level, toGoX) {
    const m = mirror ? -1 : 1, CY = F.width / 2, players = [];
    const form = P.formations[card.formation].slots;
    const num = { QB: 1, C: 55, WR1: 11, WR2: 12, WR3: 13, RB: 21 };
    const simLike = Object.create(YQ.Sim.prototype); // 借 Sim 的路线解算（resolvePts 里要用 this.lateral 和 this.los）
    simLike.los = los || 0;
    const routes = [];
    for (const role of Object.keys(form)) {
      const back = Math.min((los || 0) - 0.3, Math.max((los || 0) + form[role][0], 0.5));
      const p = { id: 'O_' + num[role], side: 'O', role, num: num[role], x: form[role][0] >= 0 ? los || 0 : back, y: CY + m * form[role][1], flags: 2, girl: num[role] % 2 === 0, skin: num[role] % 3 };
      p.anim = { run: 0, throw: 0, pull: 0, pulled: 0, jump: 0, dive: 0, guard: 0 };
      players.push(p);
      if (role === 'QB') continue;
      if (card.type === 'run' && role === 'RB') routes.push({ role, run: true, pts: simLike.resolvePts(P.rbPaths[card.rbPath], p, m) });
      else {
        const rk = (card.assign && card.assign[role]) || 'stay';
        const pts = simLike.resolvePts(P.routes[rk].pts, p, m);
        if (pts.length > 1) routes.push({ role, pts, deep: !!P.routes[rk].deep });
      }
    }
    if (defId) {
      const L = YQ.AI.DEF_LEVELS[level || 2] || YQ.AI.DEF_LEVELS[1];
      const d = P.defById[defId];
      const cush = Math.min(L.cushion, 6.4), X = los || 0;
      const zs = [5.5, 19.5, 9.5, 16, CY];
      const put = (dx, y) => {
        const q = { id: 'D_' + players.length, side: 'D', role: 'D', num: players.length - 4, x: X + dx, y, flags: 2, girl: false, skin: 0, rush: false };
        q.anim = { run: 0, throw: 0, pull: 0, pulled: 0, jump: 0, dive: 0, guard: 0 };
        players.push(q);
        return q;
      };
      if (!d.zone) { put(cush, CY - 7.5); put(cush, CY + 7.5); put(3.2, CY); put(5.0, CY); const s = put(7.6, CY); s.rush = !!d.blitz; }
      else {
        put(cush, zs[0]); put(cush, zs[1]); put(3.2, zs[2]); if (!d.blitz) put(4.6, zs[3]); put(7.6, zs[4]);
      }
    }
    return { los: los || 0, toGoX: toGoX != null ? toGoX : F.length, noRun: false, isTry: false, t: 0, phase: 'diagram', players, ball: { x: 0, y: 0, z: 0, status: 'none' }, carrier: -1, groundFlags: [], passClock: null, routes };
  };

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = 1; this.w = 0; this.h = 0;
      this.cam = { s: 20, x0: -11.5, y0: -2, mode: 'fit', cx: 25 };
      this.time = 0;
      this.fx = [];
      this.bits = [];
      this.flash = 0; this.flashCol = '#fff';
      this.shake = 0; // 兼容旧调用（秒）
      this.shakeT = 0; this.shakeDur = 0; this.shakeAmp = 0;
      this.zoomKick = 0;
      this.celebrate = 0;
      this.bursts = [];
      this.key = '';
      this.layer = null;
      this.follow = true;
      this.camReady = false;
    }

    resize() {
      const r = this.canvas.getBoundingClientRect();
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.w = Math.max(10, Math.round(r.width)); this.h = Math.max(10, Math.round(r.height));
      this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
      this.key = '';
      return this.w > 10 && this.h > 10;
    }

    // 取景：整场放得下就整场（fit）；否则跟着球走（follow）
    camera(focusX) {
      const M = 1.5, totalW = F.length + 2 * (F.endZone + M), totalH = F.width + 2 * M;
      const fit = Math.min(this.w / totalW, this.h / totalH);
      const c = this.cam;
      // 想放多大：画面高度上只看 fitYards 码（默认 22 码，比场地整宽略窄，人大一点），不超过整场的 zoomMax 倍
      const zoom = this.follow ? clamp(this.h / (this.fitYards || 22), fit, fit * (this.zoomMax || 1.45)) : fit;
      // 力量感：关键事件推镜（拔旗/达阵的 zoomKick）叠加在基础缩放之上
      const zoomRaw = zoom * (1 + (this.zoomKick || 0));
      // 放大倍数平滑过渡：开球前后下面的战术盘高度会变，画面不要“跳”
      if (!this.camReady) { c.s = zoomRaw; this.camReady = true; }
      c.s = Math.abs(zoomRaw - c.s) < 0.03 ? zoomRaw : U.lerp(c.s, zoomRaw, 0.22);
      if (focusX == null || totalW * c.s <= this.w + 1) {
        // 整场放得下：居中
        c.mode = 'fit';
        c.x0 = -(F.endZone + M) - (this.w / c.s - totalW) / 2;
        c.y0 = -M - (this.h / c.s - totalH) / 2;
        c.cx = 25;
      } else {
        c.mode = 'follow';
        const vis = this.w / c.s;
        const target = clamp(focusX + 3, -F.endZone - M + vis / 2, F.length + F.endZone + M - vis / 2);
        c.cx = Math.abs(target - c.cx) > 40 ? target : U.lerp(c.cx, target, 0.1);
        c.x0 = c.cx - vis / 2;
        c.y0 = -M + (totalH - this.h / c.s) / 2;
      }
    }
    X(x) { return (x - this.cam.x0) * this.cam.s; }
    Y(y) { return (y - this.cam.y0) * this.cam.s; }
    toField(px, py) { return { x: px / this.cam.s + this.cam.x0, y: py / this.cam.s + this.cam.y0 }; }

    /* ---------- 静态草皮层：相机和球队颜色不变就复用 ---------- */
    fieldLayer(opt) {
      const c = this.cam, s = c.s;
      const key = [s.toFixed(2), opt.colO, opt.colD, opt.nameO, opt.nameD].join('|');
      if (this.key === key && this.layer) return this.layer;
      const M = 1.5, x0 = -F.endZone - M, y0 = -M;
      const cv = document.createElement('canvas');
      cv.width = Math.ceil((F.length + 2 * (F.endZone + M)) * s) + 1; cv.height = Math.ceil((F.width + 2 * M) * s) + 1;
      const g = cv.getContext('2d');
      const X = (x) => (x - x0) * s, Y = (y) => (y - y0) * s;
      g.fillStyle = COL.surround; g.fillRect(0, 0, cv.width, cv.height);
      // 外场斜纹
      g.save(); g.beginPath(); g.rect(0, 0, cv.width, cv.height); g.clip();
      g.fillStyle = 'rgba(255,255,255,.035)';
      for (let i = -20; i < cv.width / s + 20; i += 4) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo((i + 2) * s, 0); g.lineTo((i + 2) * s - cv.height, cv.height); g.lineTo(i * s - cv.height, cv.height); g.fill(); }
      g.restore();
      // 端区：左边是进攻方的端区，右边是要得分的端区
      const zones = [[-F.endZone, 0, opt.colO, opt.nameO], [F.length, F.length + F.endZone, opt.colD, opt.nameD]];
      for (const [a, b, col, name] of zones) {
        g.fillStyle = col; g.fillRect(X(a), Y(0), (b - a) * s, F.width * s);
        g.save(); g.beginPath(); g.rect(X(a), Y(0), (b - a) * s, F.width * s); g.clip();
        g.fillStyle = 'rgba(255,255,255,.09)';
        for (let i = -14; i < 6; i++) { g.beginPath(); g.moveTo(X(a) + i * s * 2, Y(0)); g.lineTo(X(a) + (i + 1) * s * 2, Y(0)); g.lineTo(X(a) + (i + 1) * s * 2 - F.width * s, Y(F.width)); g.lineTo(X(a) + i * s * 2 - F.width * s, Y(F.width)); g.fill(); }
        g.restore();
        if (s >= 9) {
          g.save(); g.translate(X((a + b) / 2), Y(F.width / 2)); g.rotate(-Math.PI / 2);
          g.font = `800 ${Math.max(10, s * 2.3)}px ${DISP}`; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.lineWidth = Math.max(2, s * 0.3); g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineJoin = 'round';
          g.strokeText(name, 0, 0); g.fillStyle = 'rgba(255,255,255,.95)'; g.fillText(name, 0, 0);
          g.restore();
        }
      }
      // 场内条纹
      for (let x = 0; x < F.length; x += 5) { g.fillStyle = (x / 5) % 2 ? COL.turfA : COL.turfB; g.fillRect(X(x), Y(0), 5 * s, F.width * s); }
      // 码线与整码刻度
      g.fillStyle = COL.lineSoft;
      for (let x = 5; x < F.length; x += 5) g.fillRect(X(x) - s * 0.06, Y(0), s * 0.12, F.width * s);
      for (let x = 1; x < F.length; x++) {
        if (x % 5 === 0) continue;
        g.fillRect(X(x) - s * 0.05, Y(7.2), s * 0.1, s * 0.55); g.fillRect(X(x) - s * 0.05, Y(17.25), s * 0.1, s * 0.55);
      }
      // 号码
      if (s >= 9) {
        g.font = `800 ${Math.max(9, s * 1.5)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        for (const x of [10, 20, 30, 40]) {
          const t = String(x);
          g.fillStyle = 'rgba(255,255,255,.55)'; g.fillText(t, X(x), Y(3.0)); g.fillText(t, X(x), Y(F.width - 3.0));
        }
      }
      // 中线 + 中圈标记
      g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(X(25) - s * 0.08, Y(0), s * 0.16, F.width * s);
      // 边线、达阵线、端线
      const lw = Math.max(1.5, s * 0.2);
      g.fillStyle = COL.line;
      g.fillRect(X(0), Y(0) - lw / 2, F.length * s, lw); g.fillRect(X(0), Y(F.width) - lw / 2, F.length * s, lw);
      g.fillRect(X(0) - lw / 2, Y(0), lw, F.width * s); g.fillRect(X(F.length) - lw / 2, Y(0), lw, F.width * s);
      for (const x of [-F.endZone, F.length + F.endZone]) g.fillRect(X(x) - lw / 2, Y(0), lw, F.width * s);
      g.fillRect(X(-F.endZone), Y(0) - lw / 2, F.endZone * s, lw); g.fillRect(X(-F.endZone), Y(F.width) - lw / 2, F.endZone * s, lw);
      g.fillRect(X(F.length), Y(0) - lw / 2, F.endZone * s, lw); g.fillRect(X(F.length), Y(F.width) - lw / 2, F.endZone * s, lw);
      // 无跑区（靠近达阵区的 5 码）
      const nr = F.length - F.noRun;
      g.fillStyle = 'rgba(255,122,26,.2)'; g.fillRect(X(nr), Y(0), F.noRun * s, F.width * s);
      g.save(); g.beginPath(); g.rect(X(nr), Y(0), F.noRun * s, F.width * s); g.clip();
      g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = Math.max(1, s * 0.08);
      for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(X(nr) + i * s, Y(0)); g.lineTo(X(nr) + i * s - F.width * s, Y(F.width)); g.stroke(); }
      g.restore();
      this.key = key; this.layer = cv; this.layerX0 = x0; this.layerY0 = y0;
      return cv;
    }

    /* ---------- 一帧 ---------- */
    draw(view, opt) {
      opt = opt || {};
      const g = this.ctx, dpr = this.dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = COL.surround; g.fillRect(0, 0, this.w, this.h);
      if (this.shakeT < this.shakeDur && this.shakeAmp > 0) {
        const sh = YQ.FX ? YQ.FX.shakeOffset(this.shakeT, this.shakeDur, this.shakeAmp, this.reducedMotion) : { x: 0, y: 0 };
        g.translate(sh.x, sh.y);
      } else if (this.shake > 0 && !(this.reducedMotion)) {
        const sh = YQ.FX ? YQ.FX.shakeOffset((0.3 - this.shake), 0.3, this.shake * 22, false) : { x: 0, y: 0 };
        g.translate(sh.x, sh.y);
      }
      const layer = this.fieldLayer(opt);
      g.drawImage(layer, (this.layerX0 - this.cam.x0) * this.cam.s, (this.layerY0 - this.cam.y0) * this.cam.s);
      const s = this.cam.s, X = (x) => this.X(x), Y = (y) => this.Y(y);
      const inField = (x, y) => x > this.cam.x0 - 2 && x < this.cam.x0 + this.w / s + 2 && y > this.cam.y0 - 2 && y < this.cam.y0 + this.h / s + 2;

      // 开球时处在无跑区：整块高亮 + 提示
      if (view.noRun) {
        g.fillStyle = 'rgba(255,140,40,.16)';
        g.fillRect(X(F.length - F.noRun), Y(0), F.noRun * s, F.width * s);
        this.pill(X(F.length - F.noRun / 2), Y(1.6), '无跑区 · 只能传', '#ff7a1a', '#fff', s);
      }
      // 首攻线 / 达阵线高亮
      if (view.phase !== 'diagram') {
        const pulse = 0.65 + 0.25 * Math.sin(this.time * 4);
        if (view.toGoX < F.length - 0.01) {
          g.fillStyle = COL.gain; g.globalAlpha = pulse; g.fillRect(X(view.toGoX) - s * 0.1, Y(0), s * 0.2, F.width * s); g.globalAlpha = 1;
        } else {
          g.fillStyle = COL.gain; g.globalAlpha = 0.35 + 0.25 * Math.sin(this.time * 4);
          g.fillRect(X(F.length) - s * 0.45, Y(0), s * 0.9, F.width * s); g.globalAlpha = 1;
        }
        g.fillStyle = COL.los; g.fillRect(X(view.los) - s * 0.1, Y(0), s * 0.2, F.width * s);
      }
      // 7 码冲传线（球出手前）
      if (opt.showRush) {
        const rx = view.los + F.rushDist;
        if (rx < F.length + 2) {
          g.save(); g.strokeStyle = COL.rush; g.lineWidth = Math.max(1.5, s * 0.12); g.setLineDash([s * 0.5, s * 0.4]);
          g.beginPath(); g.moveTo(X(rx), Y(0)); g.lineTo(X(rx), Y(F.width)); g.stroke(); g.restore();
          if (s >= 9) this.pill(X(rx), Y(F.width - 1.1), '7码', 'rgba(21,37,63,.78)', '#fff', s);
        }
      }
      // 战术路线
      if (view.routes && opt.showRoutes) this.routes(g, view, opt);
      if (opt.zones) for (const z of opt.zones) {
        g.fillStyle = 'rgba(255,255,255,.13)'; g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1.5; g.setLineDash([5, 4]);
        g.fillRect(X(view.los + z.x0), Y(z.y0), (z.x1 - z.x0) * s, (z.y1 - z.y0) * s);
        g.strokeRect(X(view.los + z.x0), Y(z.y0), (z.x1 - z.x0) * s, (z.y1 - z.y0) * s); g.setLineDash([]);
      }
      if (opt.coverLines) for (const cl of opt.coverLines) {
        const a = view.players.find((p) => p.id === cl[0]), b = view.players.find((p) => p.id === cl[1]);
        if (a && b) dashed(g, [[X(a.x), Y(a.y)], [X(b.x), Y(b.y)]], 'rgba(255,255,255,.45)', 1.5, [3, 5]);
      }
      // 地上的旗
      for (const f of view.groundFlags) {
        g.save(); g.translate(X(f.x), Y(f.y)); g.rotate(f.rot || 0);
        g.fillStyle = '#ffd23f'; g.strokeStyle = '#b98a00'; g.lineWidth = 1;
        rr(g, -s * 0.35, -s * 0.14, s * 0.7, s * 0.28, s * 0.08); g.fill(); g.stroke(); g.restore();
      }
      // 空当提示
      if (opt.hints) for (const hId of opt.hints) {
        const p = view.players.find((q) => q.id === hId);
        if (!p || (opt.aim && p.id === opt.aim.targetId)) continue;
        let near = 99;
        for (const d of view.players) if (d.side !== p.side) near = Math.min(near, U.dist(d.x, d.y, p.x, p.y));
        const col = near >= 2.4 ? 'rgba(126,255,170,.85)' : near >= 1.3 ? 'rgba(255,225,80,.85)' : 'rgba(255,90,90,.7)';
        g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); g.arc(X(p.x), Y(p.y) + s * 0.5, Math.max(9, s * 0.95), 0, Math.PI * 2); g.stroke();
      }
      // 出手蓄力线（按住/悬停某个接球人时显示：这球要传给谁、接的人空不空）
      if (opt.aim && opt.aim.targetId != null && YQ.FX) {
        const x0 = X(opt.aim.fromX), y0 = Y(opt.aim.fromY) - s * 0.2, x1 = X(opt.aim.x), y1 = Y(opt.aim.y);
        const curve = YQ.FX.aimCurve(x0, y0, x1, y1, 18);
        const col = opt.aim.open === false ? '#ffd23f' : '#7dffb0';
        const trace = () => { g.beginPath(); g.moveTo(curve[0].x, curve[0].y); for (let i = 1; i < curve.length; i++) g.lineTo(curve[i].x, curve[i].y); };
        g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
        // 外发光 + 深色包边 + 实色主光束 + 流动白芯（和路线虚线一眼区分开）
        trace(); g.strokeStyle = opt.aim.open === false ? 'rgba(255,210,63,.25)' : 'rgba(125,255,176,.3)'; g.lineWidth = Math.max(18, s * 1.15); g.stroke();
        trace(); g.strokeStyle = '#15253f'; g.lineWidth = Math.max(10, s * 0.62); g.stroke();
        trace(); g.strokeStyle = col; g.lineWidth = Math.max(6, s * 0.34); g.stroke();
        trace(); g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(2, s * 0.1); g.setLineDash([s * 0.7, s * 1.5]); g.lineDashOffset = -this.time * s * 22; g.stroke();
        g.setLineDash([]);
        // 大箭头（深色包边 + 实心填色）
        const e0 = curve[curve.length - 3], e1 = curve[curve.length - 1];
        const ang = Math.atan2(e1.y - e0.y, e1.x - e0.x), asz = Math.max(16, s * 1.15);
        g.save(); g.translate(e1.x - Math.cos(ang) * s * 0.9, e1.y - Math.sin(ang) * s * 0.9); g.rotate(ang);
        g.beginPath(); g.moveTo(0, 0); g.lineTo(-asz, -asz * 0.55); g.lineTo(-asz * 0.72, 0); g.lineTo(-asz, asz * 0.55); g.closePath();
        g.fillStyle = col; g.fill(); g.lineWidth = 3; g.strokeStyle = '#15253f'; g.stroke();
        g.restore();
        // 目标脚下的锁定环 + 四个准星角
        const pr = Math.max(15, s * 1.15) * (1 + 0.08 * Math.sin(this.time * 18));
        const cy = y1 + s * 0.35;
        g.strokeStyle = '#15253f'; g.lineWidth = 7; g.beginPath(); g.arc(x1, cy, pr, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = col; g.lineWidth = 3.5; g.beginPath(); g.arc(x1, cy, pr, 0, Math.PI * 2); g.stroke();
        g.lineWidth = 4; g.strokeStyle = '#fff';
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI / 2 + Math.PI / 4;
          g.beginPath(); g.moveTo(x1 + Math.cos(a) * pr * 1.15, cy + Math.sin(a) * pr * 1.15); g.lineTo(x1 + Math.cos(a) * pr * 1.6, cy + Math.sin(a) * pr * 1.6); g.stroke();
        }
        g.restore();
      }
      // 教学防守追击引导：持球人脚下金色大环 + 一条从人头顶上方跨过的弧线箭头（不穿人堆、不被身体挡住）
      if (opt.tutChase && YQ.FX) {
        const x0 = X(opt.tutChase.fromX), y0 = Y(opt.tutChase.fromY) - s * 0.3, x1 = X(opt.tutChase.toX), y1 = Y(opt.tutChase.toY) - s * 0.3;
        const L = Math.hypot(x1 - x0, y1 - y0);
        if (L > s * 1.2) {
          // 反向拱起一点（向上拱起）用 aimCurve 的曲线即可
          const curve = YQ.FX.aimCurve(x0, y0, x1, y1, 16);
          // 收短首尾，别戳进两人身体中心
          const sub = curve.slice(2, curve.length - 2);
          const trace = () => { g.beginPath(); g.moveTo(sub[0].x, sub[0].y); for (let i = 1; i < sub.length; i++) g.lineTo(sub[i].x, sub[i].y); };
          g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
          trace(); g.strokeStyle = '#15253f'; g.lineWidth = Math.max(7, s * 0.44); g.stroke();
          trace(); g.strokeStyle = '#ffd23f'; g.lineWidth = Math.max(3.5, s * 0.24); g.stroke();
          const e0 = sub[sub.length - 2], e1 = sub[sub.length - 1];
          const ang = Math.atan2(e1.y - e0.y, e1.x - e0.x), asz = Math.max(13, s * 0.85);
          g.save(); g.translate(e1.x, e1.y); g.rotate(ang);
          g.beginPath(); g.moveTo(0, 0); g.lineTo(-asz, -asz * 0.58); g.lineTo(-asz * 0.7, 0); g.lineTo(-asz, asz * 0.58); g.closePath();
          g.fillStyle = '#ffd23f'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#15253f'; g.stroke();
          g.restore();
          // 持球人脚下的金色目标环
          const cx = x1, cy = y1 + s * 0.35, pr = Math.max(16, s * 1.2) * (1 + 0.08 * Math.sin(this.time * 10));
          g.strokeStyle = '#15253f'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, pr, 0, Math.PI * 2); g.stroke();
          g.strokeStyle = '#ffd23f'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, pr, 0, Math.PI * 2); g.stroke();
          g.restore();
        }
      }
      // 防守「下一个要切到谁」的预览虚线环（FIFA Next Player Switch Indicator 思路）
      if (opt.nextSwitchId) {
        const ns = view.players.find((q) => q.id === opt.nextSwitchId);
        if (ns) {
          g.save(); g.strokeStyle = 'rgba(255,210,63,.9)'; g.lineWidth = 2.2; g.setLineDash([5, 4]);
          g.beginPath(); g.arc(X(ns.x), Y(ns.y) + s * 0.35, Math.max(10, s * 0.95), 0, Math.PI * 2); g.stroke();
          g.restore();
        }
      }
      // 落点标记：接球人身上的目标光圈 + 落点准星十字（一眼看出这一球是扔给谁的）
      if (view.ball.status === 'air' && view.ball.toX != null) {
        const pr = s * (0.95 + 0.12 * Math.sin(this.time * 14));
        const tx = X(view.ball.toX), ty = Y(view.ball.toY);
        g.save();
        g.strokeStyle = 'rgba(21,37,63,.65)'; g.lineWidth = 4.5;
        g.beginPath(); g.ellipse(tx, ty, pr, pr * 0.62, 0, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = '#ffe14d'; g.lineWidth = 2.5;
        g.beginPath(); g.ellipse(tx, ty, pr, pr * 0.62, 0, 0, Math.PI * 2); g.stroke();
        g.lineWidth = 3; g.strokeStyle = '#fff';
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.beginPath(); g.moveTo(tx + dx * pr * 0.65, ty + dy * pr * 0.42); g.lineTo(tx + dx * pr * 1.35, ty + dy * pr * 0.85); g.stroke(); }
        if (view.ball.target) {
          const tp = view.players.find((q) => q.id === view.ball.target);
          if (tp) {
            const rx = X(tp.x), ry = Y(tp.y) + s * 0.45;
            g.strokeStyle = 'rgba(255,225,77,.95)'; g.lineWidth = 3;
            g.beginPath(); g.arc(rx, ry, s * 0.95, 0, Math.PI * 2); g.stroke();
            // 球到接球人的引导细线
            g.strokeStyle = 'rgba(255,225,77,.35)'; g.lineWidth = 1.5; g.setLineDash([3, 5]);
            g.beginPath(); g.moveTo(tx, ty); g.lineTo(tp.x != null ? X(tp.x) : rx, Y(tp.y)); g.stroke(); g.setLineDash([]);
          }
        }
        g.restore();
      }
      // 队员（按 y 排序，下面的盖住上面的）
      const ps = view.players.slice().sort((a, b) => a.y - b.y);
      ps.forEach((p, i) => { if (inField(p.x, p.y)) this.player(g, p, view, opt, s); });
      // 教学指定目标大光环 + 明示标签（画在人身上方，一眼知道该传给谁）
      if (opt.tutTargetId) {
        const tp = view.players.find((q) => q.id === opt.tutTargetId);
        if (tp) {
          const tx = X(tp.x), ty = Y(tp.y), rr3 = Math.max(22, s * 1.65) * (1 + 0.1 * Math.sin(this.time * 8));
          g.save();
          g.strokeStyle = 'rgba(21,37,63,.85)'; g.lineWidth = 6; g.beginPath(); g.arc(tx, ty + s * 0.3, rr3, 0, Math.PI * 2); g.stroke();
          g.strokeStyle = '#ffd23f'; g.lineWidth = 3.5; g.beginPath(); g.arc(tx, ty + s * 0.3, rr3, 0, Math.PI * 2); g.stroke();
          g.restore();
          const lbl = opt.touchUI ? '点我传球' : '点我传球（或按 1）';
          if (ty - s * 2.7 > 40) this.pill(tx, ty - s * 2.7, lbl, '#ffd23f', '#15253f', s);
          else this.pill(tx, ty + s * 2.8, lbl, '#ffd23f', '#15253f', s);
        }
      }
      this.ball(g, view, opt, s);
      // 7 秒倒计时环（最后 2.5 秒脚下红光压迫）
      if (view.passClock != null && opt.showClock !== false) {
        const qb = view.players.find((p) => p.role === 'QB' && view.carrier === view.players.indexOf(p));
        if (qb) {
          if (view.passClock < 2.5) {
            const warn = 0.22 + 0.18 * Math.sin(this.time * 16);
            const gx = X(qb.x), gy = Y(qb.y) + s * 0.25;
            const gr = g.createRadialGradient(gx, gy, s * 0.3, gx, gy, s * 3.2);
            gr.addColorStop(0, 'rgba(229,72,77,' + warn.toFixed(2) + ')'); gr.addColorStop(1, 'rgba(229,72,77,0)');
            g.fillStyle = gr; g.beginPath(); g.arc(gx, gy, s * 3.2, 0, Math.PI * 2); g.fill();
          }
          const frac = clamp(view.passClock / R.FIELD.passClock, 0, 1);
          const col = view.passClock < 2 ? '#ff5a5f' : view.passClock < 4 ? '#ffc233' : '#ffffff';
          const cx = X(qb.x), cy = Y(qb.y), rr2 = Math.max(12, s * 1.25);
          g.lineWidth = Math.max(3, s * 0.22); g.lineCap = 'round';
          g.strokeStyle = 'rgba(21,37,63,.35)'; g.beginPath(); g.arc(cx, cy, rr2, 0, Math.PI * 2); g.stroke();
          g.strokeStyle = col; g.beginPath(); g.arc(cx, cy, rr2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); g.stroke();
          if (s >= 9) {
            g.font = `800 ${Math.max(10, s * 1.1)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
            const txt = Math.ceil(view.passClock).toString();
            g.lineWidth = 3; g.strokeStyle = 'rgba(21,37,63,.7)'; g.strokeText(txt, cx, cy - rr2 - s * 0.9); g.fillStyle = col; g.fillText(txt, cx, cy - rr2 - s * 0.9);
          }
        }
      }
      // 犯规点标记
      if (opt.marks) for (const m of opt.marks) {
        const mx = X(m.x), my = Y(m.y), pr = s * (1.0 + 0.2 * Math.sin(this.time * 8));
        g.strokeStyle = '#ffe14d'; g.lineWidth = 3; g.beginPath(); g.arc(mx, my, pr, 0, Math.PI * 2); g.stroke();
        g.save(); g.translate(mx, my - s * 1.5); g.fillStyle = '#ffd23f'; g.strokeStyle = '#8a6500'; g.lineWidth = 1.5;
        rr(g, -s * 0.35, -s * 0.22, s * 0.7, s * 0.44, s * 0.1); g.fill(); g.stroke();
        g.fillStyle = '#1d2a3d'; g.font = `800 ${Math.max(10, s * 0.75)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', 0, 1);
        g.restore();
      }
      // 脚下光效与冲击特效
      for (const f of this.fx) {
        const k = f.t / f.dur;
        if (f.type === 'ring') {
          g.strokeStyle = f.color; g.globalAlpha = 1 - k; g.lineWidth = 3;
          g.beginPath(); g.arc(X(f.x), Y(f.y), s * (0.6 + k * 2.2), 0, Math.PI * 2); g.stroke();
        } else if (f.type === 'shock') {
          // 双层冲击波：外圈快而细，内圈厚、前冲后散
          const ease = 1 - Math.pow(1 - Math.min(1, k), 3);
          const cx = X(f.x), cy = Y(f.y), r = s * (0.5 + ease * (f.r || 4.2));
          g.save();
          g.globalAlpha = Math.max(0, 1 - k * 1.05);
          g.strokeStyle = 'rgba(21,37,63,.85)'; g.lineWidth = Math.max(5, s * 0.6 * (1 - k * 0.6));
          g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
          g.strokeStyle = f.color; g.lineWidth = Math.max(3, s * 0.36 * (1 - k * 0.5));
          g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
          if (k < 0.45) {
            const rays = f.rays || 14;
            g.strokeStyle = f.color; g.lineWidth = Math.max(2, s * 0.22);
            for (let i = 0; i < rays; i++) {
              const a = (Math.PI * 2 * i) / rays + f.seedRot;
              const r0 = r * 0.65, r1 = r * (1.08 + (i % 2) * 0.18);
              g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke();
            }
          }
          g.restore();
        } else if (f.type === 'pop') {
          const bounce = k < 0.14 ? 0.55 + (k / 0.14) * 0.6 : k < 0.24 ? 1.15 - ((k - 0.14) / 0.1) * 0.15 : 1;
          g.globalAlpha = k < 0.08 ? k / 0.08 : 1 - Math.max(0, (k - 0.6) / 0.4);
          const px = U.clamp(X(f.x), 64, this.w - 64), py = Math.max(36, Y(f.y) - s * 1.8 - Math.min(k, 0.4) * s * 2.6);
          const fsz = Math.max(14, s * (f.big ? 2.25 : 1.45)) * bounce;
          g.save(); g.translate(px, py); g.rotate(-0.05);
          g.font = `900 ${fsz}px ${DISP}`; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.lineWidth = Math.max(4, fsz * 0.24); g.strokeStyle = '#15253f'; g.lineJoin = 'round';
          g.strokeText(f.text, 0, 0);
          g.fillStyle = f.color; g.fillText(f.text, 0, 0);
          g.restore();
        }
        g.globalAlpha = 1;
      }
      // 粒子（火花、草屑、腰旗布条）
      for (const b of this.bursts) {
        const k = b.t / b.dur;
        g.save(); g.translate(b.sx, b.sy); g.rotate(b.rot); g.globalAlpha = clamp(1.3 - k * 1.3, 0, 1);
        if (b.kind === 'flag') {
          g.fillStyle = '#ffd23f'; g.strokeStyle = '#8a6500'; g.lineWidth = 1.2;
          rr(g, -b.size * 0.5, -b.size * 0.24, b.size, b.size * 0.48, b.size * 0.14); g.fill(); g.stroke();
        } else if (b.kind === 'turf') {
          g.fillStyle = '#5fd18c'; g.fillRect(-b.size * 0.5, -b.size * 0.3, b.size, b.size * 0.6);
        } else {
          g.fillStyle = b.color; ellipse(g, 0, 0, b.size * 0.5 * (1 - k * 0.6), b.size * 0.34 * (1 - k * 0.6));
        }
        g.restore();
      }
      // 彩纸
      for (const b of this.bits) {
        g.save(); g.translate(b.x, b.y); g.rotate(b.rot); g.globalAlpha = clamp(1.5 - b.t, 0, 1);
        g.fillStyle = b.color; g.fillRect(-4, -2.5, 8, 5); g.restore();
      }
      g.globalAlpha = 1;
      // 达阵暗角：四周压暗 + 一圈暖金描边，让大字与彩纸成为唯一焦点
      if (this.celebrate > 0.01) {
        g.save();
        const gr = g.createRadialGradient(this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.25, this.w / 2, this.h / 2, Math.hypot(this.w, this.h) * 0.62);
        gr.addColorStop(0, 'rgba(21,37,63,0)'); gr.addColorStop(1, 'rgba(21,37,63,' + (0.52 * this.celebrate).toFixed(2) + ')');
        g.fillStyle = gr; g.fillRect(0, 0, this.w, this.h);
        g.strokeStyle = 'rgba(255,210,63,' + (0.75 * this.celebrate).toFixed(2) + ')'; g.lineWidth = 6;
        g.strokeRect(3, 3, this.w - 6, this.h - 6);
        g.restore();
      }
      if (this.flash > 0) { g.fillStyle = this.flashCol; g.globalAlpha = this.flash * 0.45; g.fillRect(-20, -20, this.w + 40, this.h + 40); g.globalAlpha = 1; }
    }

    pill(x, y, text, bg, fg, s) {
      const g = this.ctx;
      g.font = `800 ${Math.max(9, s * 0.85)}px ${FONT}`;
      const w = g.measureText(text).width + s * 0.9, h = Math.max(15, s * 1.35);
      g.fillStyle = bg; rr(g, x - w / 2, y - h / 2, w, h, h / 2); g.fill();
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y + 1);
    }

    routes(g, view, opt) {
      const s = this.cam.s, X = (x) => this.X(x), Y = (y) => this.Y(y);
      const qb = view.players.find((p) => p.role === 'QB');
      for (const r of view.routes) {
        const p = view.players.find((q) => q.role === r.role);
        if (!p || r.pts.length < 2) continue;
        if (opt.aim && opt.aim.role === r.role) continue; // 正在瞄的人用粗蓄力线表示，不再画虚线路线抢视线
        const pts = r.pts.map((q) => [X(q.x), Y(q.y)]);
        const col = r.run ? 'rgba(255,255,255,.75)' : opt.colO2 || '#fff';
        dashed(g, pts, 'rgba(21,37,63,.45)', Math.max(3, s * 0.3), [8, 7]);
        dashed(g, pts, col, Math.max(2, s * 0.16), [8, 7]);
        const a = pts[pts.length - 1], b = pts[pts.length - 2];
        if (r.deep) { const ang = Math.atan2(a[1] - b[1], a[0] - b[0]); pts.push([a[0] + Math.cos(ang) * s * 2, a[1] + Math.sin(ang) * s * 2]); }
        g.fillStyle = col; arrow(g, b[0], b[1], pts[pts.length - 1][0], pts[pts.length - 1][1], Math.max(6, s * 0.6));
        if (r.run && qb) dashed(g, [[X(qb.x), Y(qb.y)], [X(p.x), Y(p.y)]], 'rgba(255,255,255,.8)', 2, [2, 5]);
      }
    }

    player(g, p, view, opt, s) {
      const x = this.X(p.x), y = this.Y(p.y), r = Math.max(10, 0.74 * s);
      const mine = p.side === 'O';
      const col = mine ? opt.colO : opt.colD, dark = shade(col, -0.45);
      const a = p.anim || {};
      const sp = Math.hypot(p.vx || 0, p.vy || 0);
      const hd = sp > 0.35 ? Math.atan2(p.vy, p.vx) : mine ? 0 : Math.PI;
      const jump = clamp((a.jump || 0) * 4, 0, 1), dive = clamp((a.dive || 0) * 5, 0, 1);
      const lift = jump * r * 0.6;
      const fx = Math.cos(hd), fy = Math.sin(hd), px = -fy, py = fx; // (px,py) = 右肩横向单位向量
      // 地面投影
      g.fillStyle = 'rgba(8,38,22,.3)';
      ellipse(g, x, y + r * 0.5 + lift * 0.3, r * 1.05 * (1 + dive * 0.4), r * 0.5);
      // 冲刺速度线（尾流）：越猛越长，受控与持球人粗白尾流一眼看清
      if (sp > 3.1) {
        const hasBall = view.carrier === view.players.indexOf(p);
        const vlen = Math.hypot(p.vx, p.vy) || 1, ux = p.vx / vlen, uy = p.vy / vlen;
        const len = r * (1.2 + clamp((sp - 3) * 0.45, 0, 1.8));
        g.save(); g.lineCap = 'round';
        g.strokeStyle = p.ctrl || hasBall ? 'rgba(255,255,255,.92)' : 'rgba(255,255,255,.5)';
        g.lineWidth = p.ctrl || hasBall ? 4.5 : 3;
        for (const [side, back] of [[-0.5, 0.85], [0, 1.15], [0.5, 0.85]]) {
          const ox = px * side * r, oy = py * side * r;
          g.beginPath(); g.moveTo(x + ox - ux * r * 0.8, y + oy - uy * r * 0.8); g.lineTo(x + ox - ux * len * back, y + oy - uy * len * back); g.stroke();
        }
        g.restore();
      }
      // 两面黄色腰旗：拖在身体两侧后方飘动（屏幕方向直接画，不穿模）
      for (const k of [-1, 1]) {
        if (p.flags < 2 && k === 1) continue;
        const wave = Math.sin(this.time * 12 + p.num + k) * r * 0.14 * (0.4 + clamp(sp / 3, 0, 1));
        g.save(); g.translate(x + px * k * r * 0.88, y - lift + py * k * r * 0.88); g.rotate(hd + Math.PI + k * 0.25);
        g.fillStyle = '#ffd23f'; g.strokeStyle = '#8a6500'; g.lineWidth = 1.4; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(0, -r * 0.17); g.lineTo(r * 0.72, -r * 0.2 + wave); g.lineTo(r * 0.68, r * 0.2 + wave); g.lineTo(0, r * 0.17); g.closePath(); g.fill(); g.stroke();
        g.restore();
      }
      // 身体局部坐标系：local -y = 朝向（前），local +x = 右肩（垂直于跑动方向）——肩宽永远横着，人不会侧倒
      g.save(); g.translate(x, y - lift); g.rotate(hd + Math.PI / 2);
      const stride = Math.sin((a.run || 0) * 6.283) * r * 0.32 * clamp(sp / 2.5, 0, 1);
      g.fillStyle = '#fff'; g.strokeStyle = 'rgba(21,37,63,.5)'; g.lineWidth = 1.2;
      ellipse(g, -r * 0.34, r * 0.48 + stride, r * 0.22, r * 0.17); ellipse(g, r * 0.34, r * 0.48 - stride, r * 0.22, r * 0.17);
      // 手
      const spread = a.guard ? 1.28 : 0.92;
      g.fillStyle = SKIN[p.skin % 3]; g.strokeStyle = dark; g.lineWidth = 1.4;
      circle(g, -r * spread, -r * 0.08, r * 0.21); circle(g, r * spread, -r * 0.08, r * 0.21);
      g.strokeStyle = 'rgba(21,37,63,.3)'; g.lineWidth = 1.2;
      circle(g, -r * spread, -r * 0.08, r * 0.21); circle(g, r * spread, -r * 0.08, r * 0.21);
      // 肩膀与球衣（宽 x 窄 y：肩宽在横向）
      g.fillStyle = col; g.strokeStyle = dark; g.lineWidth = Math.max(2, r * 0.13);
      g.beginPath(); g.ellipse(0, 0, r * (0.94 - dive * 0.1), r * (0.68 + dive * 0.3), 0, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.2)'; ellipse(g, 0, -r * 0.14, r * 0.64, r * 0.26);
      // 头（在身体前方 local -y）
      const hr = r * 0.43;
      g.fillStyle = HAIR[p.girl ? 1 : p.skin % 3]; circle(g, 0, -r * 0.34, hr);
      if (p.girl) ellipse(g, 0, r * 0.22, hr * 0.48, hr * 0.34);
      g.fillStyle = SKIN[p.skin % 3]; circle(g, 0, -r * 0.4, hr * 0.72);
      // 球抱在身体侧前方
      if (view.carrier === view.players.indexOf(p)) {
        g.save(); g.translate(r * 0.48, -r * 0.5); g.rotate(Math.PI / 2);
        g.fillStyle = COL.ball; g.strokeStyle = COL.ballDark; g.lineWidth = 1.6;
        g.beginPath(); g.ellipse(0, 0, r * 0.48, r * 0.31, 0, 0, Math.PI * 2); g.fill(); g.stroke();
        g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-r * 0.18, 0); g.lineTo(r * 0.18, 0); g.stroke();
        g.restore();
      }
      g.restore();
      // 号码：永远正立居中在球衣胸口，不跟身体转（跑什么方向都一眼认得出号码）
      const nr = Math.max(10, r * 0.72);
      g.font = `900 ${nr}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineJoin = 'round'; g.lineWidth = Math.max(3, r * 0.24); g.strokeStyle = 'rgba(21,37,63,.88)';
      const ny = y - lift + r * 0.12;
      g.strokeText(String(p.num), x, ny); g.fillStyle = '#fff'; g.fillText(String(p.num), x, ny);
      // 正在控制的队员：金色地光 + 旋转弧段的白色重光环 + 立体箭头（任何时候一眼找到“我是谁”）
      if (p.ctrl) {
        const pr = r + 4 + Math.sin(this.time * 7) * 1.3;
        g.fillStyle = 'rgba(255,210,63,.22)';
        ellipse(g, x, y + r * 0.42, pr * 1.2, pr * 0.56);
        g.strokeStyle = '#15253f'; g.lineWidth = 5.5;
        g.beginPath(); g.arc(x, y, pr, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = '#fff'; g.lineWidth = 3;
        g.beginPath(); g.arc(x, y, pr, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = '#ffd23f'; g.lineWidth = 3.5; g.lineCap = 'round';
        for (let i = 0; i < 4; i++) {
          const a = this.time * 3.2 + i * Math.PI / 2;
          g.beginPath(); g.arc(x, y, pr + 5, a, a + 0.55); g.stroke();
        }
        const ty = y - lift - r * 1.45 - Math.sin(this.time * 6) * 2.2;
        g.fillStyle = '#ffd23f'; g.strokeStyle = '#15253f'; g.lineWidth = 2.5; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(x - 9, ty - 12); g.lineTo(x + 9, ty - 12); g.lineTo(x, ty - 1); g.closePath(); g.fill(); g.stroke();
      }
      // 固定传球键号角标（1–4）：深色小圆牌在右肩上方，永不因跑位换位而改变（NBA Icon Pass 思路）
      if (opt.keyMap && opt.keyMap[p.id]) {
        const bx = x + r * 1.12, by = y - lift - r * 1.05, br = Math.max(8, r * 0.52);
        g.fillStyle = '#15253f'; g.strokeStyle = '#ffffff'; g.lineWidth = 1.8;
        circle(g, bx, by, br); g.beginPath(); g.arc(bx, by, br, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#ffd23f'; g.font = `900 ${Math.round(br * 1.35)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(opt.keyMap[p.id], bx, by + 0.5);
      }
    }

    ball(g, view, opt, s) {
      const b = view.ball;
      if (b.status !== 'air') return;
      const x = this.X(b.x), y = this.Y(b.y), z = b.z || 0;
      const pr = Math.max(6.5, s * 0.52);
      // 地面投影跟着高度缩淡，球越高影子越虚，距离感更准
      const shScale = clamp(1 - z * 0.065, 0.42, 1);
      g.fillStyle = 'rgba(8,38,22,' + (0.34 * shScale).toFixed(2) + ')';
      ellipse(g, x, y + s * 0.32, pr * 0.95 * shScale, pr * 0.5 * shScale);
      // 抛物线切线方向的粗尾迹（流星尾巴），越远越细越淡
      let ux = 1, uy = 0;
      if (b.fromX != null && b.toX != null) {
        const dx = b.toX - b.fromX, dy = b.toY - b.fromY, L = Math.hypot(dx, dy) || 1;
        ux = dx / L; uy = dy / L;
      }
      const by = y - z * 0.45 * s - s * 0.25;
      g.save(); g.lineCap = 'round';
      for (const [w, col] of [[pr * 1.6, 'rgba(255,210,63,.28)'], [pr * 0.95, 'rgba(255,255,255,.55)']]) {
        g.strokeStyle = col; g.lineWidth = w;
        for (let i = 1; i <= 5; i++) {
          const d0 = i * pr * 0.85, d1 = (i + 0.9) * pr * 0.85;
          const sag = Math.sin((b.t / (b.dur || 1)) * Math.PI) * s * 0.35;
          g.beginPath(); g.moveTo(x - ux * d0, by - uy * d0 + sag * (i / 6)); g.lineTo(x - ux * d1, by - uy * d1 + sag * ((i + 1) / 6)); g.stroke();
        }
      }
      g.restore();
      g.save(); g.translate(x, by); g.rotate(Math.atan2(uy, ux) + Math.PI / 2 + Math.sin(this.time * 22) * 0.4);
      g.fillStyle = COL.ball; g.strokeStyle = COL.ballDark; g.lineWidth = 2;
      g.beginPath(); g.ellipse(0, 0, pr, pr * 0.64, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(-pr * 0.45, 0); g.lineTo(pr * 0.45, 0); g.stroke();
      g.restore();
    }

    /* ---------- 动效 ---------- */
    kickShake(amp, dur) {
      if (!YQ.FX || YQ.FX.prefersReduced()) return;
      this.shakeT = 0;
      this.shakeDur = dur || 0.25;
      this.shakeAmp = amp || 8;
    }
    kickZoom(amount) { if (!YQ.FX.prefersReduced()) this.zoomKick = Math.max(this.zoomKick, amount || 0.06); }
    burst(x, y, n, color, opt) {
      if (!YQ.FX || YQ.FX.prefersReduced()) return;
      const items = YQ.FX.burstItems(x, y, n || 16, (this.time * 9973) | 0, opt || {});
      for (const it of items) {
        this.bursts.push(Object.assign({ sx: this.X(it.x), sy: this.Y(it.y), color: it.kind === 'spark' ? (color || '#fff') : null, t: 0, dur: it.kind === 'flag' ? 1.05 : 0.6 }, it));
      }
      if (this.bursts.length > 240) this.bursts.splice(0, this.bursts.length - 240);
    }
    // 重击时刻：双层冲击波 + 放射线 + 粒子/腰旗布条 + 震屏
    impact(x, y, color, opt) {
      opt = opt || {};
      this.fx.push({ type: 'shock', x, y, color: color || '#ffd23f', r: opt.r || 4.2, rays: 16, seedRot: (this.time * 3) % 1, t: 0, dur: 0.36 });
      this.ring(x, y, color || '#ffd23f');
      this.burst(x, y, opt.flags !== false ? 22 : 14, color, { flags: opt.flags !== false, speed: opt.flags !== false ? 260 : 210 });
    }
    celebrateStart() {
      this.celebrate = 1;
      this.confetti(70);
    }
    step(dt) {
      this.time += dt;
      for (const f of this.fx) f.t += dt;
      this.fx = this.fx.filter((f) => f.t < f.dur);
      for (const b of this.bursts) {
        b.t += dt;
        const damp = Math.max(0, 1 - b.drag * dt);
        b.vx *= damp; b.vy = b.vy * damp + b.grav * dt;
        b.sx += b.vx * dt; b.sy += b.vy * dt; b.rot += b.vr * dt;
      }
      this.bursts = this.bursts.filter((b) => b.t < b.dur);
      for (const b of this.bits) { b.t += dt; b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.vr * dt; }
      this.bits = this.bits.filter((b) => b.t < 1.6 && b.y < this.h + 30);
      this.flash = Math.max(0, this.flash - dt * 3.5);
      this.shake = Math.max(0, this.shake - dt);
      this.shakeT += dt;
      if (this.shakeT >= this.shakeDur) { this.shakeDur = 0; this.shakeAmp = 0; }
      this.zoomKick = Math.max(0, this.zoomKick - dt * 0.32);
      this.celebrate = Math.max(0, this.celebrate - dt * 0.65);
    }
    pop(x, y, text, color, big) { this.fx.push({ type: 'pop', x, y, text, color: color || '#fff', t: 0, dur: big ? 1.3 : 0.95, big: !!big }); }
    ring(x, y, color) { this.fx.push({ type: 'ring', x, y, color: color || '#fff', t: 0, dur: 0.45 }); }
    confetti(n, color) {
      const pal = ['#ffd23f', '#ff7a1a', '#fff', color || '#2f6fed', '#7dffb0'];
      for (let i = 0; i < n; i++) this.bits.push({ x: this.w * (0.3 + Math.random() * 0.4), y: this.h * 0.45, vx: (Math.random() - 0.5) * 520, vy: -Math.random() * 620 - 120, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, t: Math.random() * 0.15, color: pal[i % pal.length] });
    }
    flashNow(color) { this.flash = 0.6; this.flashCol = color || '#fff'; }
  }

  /* ---------- 战术小图（战术卡、战术板、规则课配图共用） ---------- */
  // spec: {card, mirror, defense, routes: {role: [[dx,dy],…]}, losFrac, dark, ghost}
  YQ.drawPlayMini = function (canvas, spec) {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(40, Math.round((r.width || 150) * dpr)), H = Math.max(30, Math.round((r.height || 76) * dpr));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const g = canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    const dark = !!spec.dark;
    g.fillStyle = dark ? '#1c3055' : '#2f8a53'; g.fillRect(0, 0, W, H);
    if (!dark) for (let i = 0; i < 6; i++) { if (i % 2) continue; g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect((i * W) / 6, 0, W / 6, H); }
    const view = spec.view || YQ.formationView(spec.card, spec.mirror, 0, spec.defense, spec.level);
    if (spec.routes) {
      view.routes = [];
      const simLike = Object.create(YQ.Sim.prototype);
      simLike.los = 0;
      for (const role of Object.keys(spec.routes)) {
        const p = view.players.find((q) => q.role === role);
        if (p) view.routes.push({ role, pts: simLike.resolvePts(spec.routes[role], p, spec.mirror ? -1 : 1) });
      }
    }
    const losF = spec.losFrac || 0.34;
    const sx = W / 30, sy = H / 30;
    const X = (x) => W * losF + x * sx, Y = (y) => H / 2 + (y - F.width / 2) * sy;
    // 码线
    g.fillStyle = 'rgba(255,255,255,.16)';
    for (const x of [5, 10, 15, 20]) g.fillRect(X(x), 0, Math.max(1, sx * 0.08), H);
    g.fillStyle = '#fff'; g.fillRect(X(0), 0, Math.max(2, sx * 0.16), H);
    if (spec.goal) { g.fillStyle = 'rgba(255,225,77,.9)'; g.fillRect(X(spec.goal), 0, Math.max(1.5, sx * 0.14), H); }
    const rr2 = Math.min(W, H) * 0.09;
    for (const rt of view.routes) {
      if (rt.pts.length < 2) continue;
      g.strokeStyle = rt.run ? '#fff' : '#ffe9a8'; g.lineWidth = Math.max(2, rr2 * 0.42); g.setLineDash(rt.run ? [4, 4] : []); g.lineJoin = 'round'; g.lineCap = 'round';
      g.beginPath(); g.moveTo(X(rt.pts[0].x), Y(rt.pts[0].y));
      for (let i = 1; i < rt.pts.length; i++) g.lineTo(X(rt.pts[i].x), Y(rt.pts[i].y));
      g.stroke(); g.setLineDash([]);
      const a = rt.pts[rt.pts.length - 1], b = rt.pts[rt.pts.length - 2];
      const dx = a.x - b.x, dy = a.y - b.y, L = Math.hypot(dx, dy) || 1;
      arrow(g, X(b.x), Y(b.y), X(a.x) + (dx / L) * rr2 * 0.9, Y(a.y) + (dy / L) * rr2 * 0.9, rr2 * 0.95);
    }
    const qb = view.players.find((p) => p.role === 'QB');
    for (const p of view.players) {
      const mine = p.side === 'O';
      g.fillStyle = mine ? (spec.ghost ? 'rgba(255,255,255,.5)' : '#ff7a1a') : (dark ? '#6fd6ff' : '#2f6fed');
      g.strokeStyle = 'rgba(21,37,63,.7)'; g.lineWidth = Math.max(1, rr2 * 0.3);
      g.beginPath(); g.arc(X(p.x), Y(p.y), rr2 * (p.role === 'QB' || p.rush ? 1.12 : 1), 0, Math.PI * 2); g.fill(); g.stroke();
      if (p.role === 'QB') { g.fillStyle = '#fff'; g.font = `800 ${rr2 * 1.2}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Q', X(p.x), Y(p.y) + 1); }
      if (mine && !spec.ghost && p.num !== 1) { g.fillStyle = '#fff'; g.font = `800 ${rr2 * 1.05}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(p.num), X(p.x), Y(p.y) + 1); }
      if (p.side === 'D' && qb && p.rush) {
        g.strokeStyle = '#ff5a5f'; g.lineWidth = rr2 * 0.35; g.setLineDash([3, 3]);
        g.beginPath(); g.moveTo(X(p.x), Y(p.y)); g.lineTo(X(qb.x + 0.8), Y(qb.y)); g.stroke(); g.setLineDash([]);
      }
    }
    if (spec.zones) for (const z of spec.zones) {
      g.fillStyle = 'rgba(111,214,255,.2)'; g.fillRect(X(z.x0), Y(z.y0), (z.x1 - z.x0) * sx, (z.y1 - z.y0) * sy);
    }
  };

  YQ.Renderer = Renderer;
  YQ.shade = shade;
})();
