/* 腰旗小将 · 单档球模拟内核
 * 纯逻辑、确定性：同样种子 + 同样输入 = 同样结果。画面与输入都在外面。
 * 坐标：x 沿场地长边，进攻方向为正（0 = 进攻方达阵线，50 = 对方达阵线，端区在 0 以下与 50 以上）；
 *       y 为宽度方向 0..25。换攻防时由 Match 把坐标镜像。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});
  const U = YQ.Util, R = YQ.RULES, P = YQ.PLAYS;

  const DT = 1 / 60;
  const CY = R.FIELD.width / 2;
  const PULL_DIST = 0.95; // 防守队员拔旗距离（码）
  const PULL_DIST_HUMAN = 1.1; // 玩家控制的防守队员略宽，手感优先
  const CATCH_RADIUS = 1.35;
  const HAND_DIST = 1.5;
  const BALL_SPEED = 18; // 球速（码/秒）
  const SEP = 0.6;

  // U10 孩子的跑速（码/秒）：后卫慢一些，接球手和跑锋快一些
  const OFF_NUM = { QB: 1, C: 55, WR1: 11, WR2: 12, WR3: 13, RB: 21 };
  const OFF_SPEED = { QB: 4.7, C: 5.0, WR1: 5.2, WR2: 5.2, WR3: 5.2, RB: 5.3 };
  const DEF_SPEED = 5.1;
  const CARRY_FACTOR = 0.95; // 拿着球跑略慢

  class Sim {
    constructor(seed) {
      this.seed = seed == null ? ((Math.random() * 4294967295) >>> 0) : seed >>> 0;
      this.rng = U.makeRng(this.seed);
      this.listeners = [];
      this.events = [];
      this.history = [];
      this.inputs = { O: null, D: null };
      this.pendingCmd = { O: null, D: null }; this.curIn = null;
      this.phase = 'idle';
      this.t = 0;
    }

    on(fn) { this.listeners.push(fn); }
    emit(type, data) {
      const e = Object.assign({ type, t: this.t }, data || {});
      this.events.push(e);
      for (const f of this.listeners) f(e);
    }

    /* ---------- 布阵 ---------- */

    setup(ctx) {
      this.ctx = ctx;
      const F = R.FIELD;
      this.los = ctx.los;
      this.noRun = this.los >= F.length - F.noRun;
      this.toGoX = ctx.toGoX != null ? ctx.toGoX : F.length;
      this.isTry = !!ctx.isTry;
      this.levels = ctx.levels || { def: 1, off: 1 };
      this.human = ctx.human || { O: false, D: false };
      this.director = ctx.director || null;
      this.t = 0; this.phase = 'preSnap'; this.result = null;
      this.fouls = []; this.deadFouls = [];
      this.released = false; this.releasedAt = -1; this.forwardPassThrown = false;
      this.passCrossedLine = false; this.beyondLineSeen = false; this.qbReturned = false;
      this.changeOfPoss = false; this.intX = null;
      this.switchAssist = 0.28; this.chaseAt = 0; this.airSwitchDone = false;
      this.events = []; this.history = []; this.groundFlags = [];
      this.inputs = { O: null, D: null }; this.pendingCmd = { O: null, D: null }; this.curIn = null;
      this.handoffWanted = false; this.lockD = false; this.contactRule = false; this.lockCtrl = false;

      this.card = P.cardById[ctx.offCall.cardId];
      this.def = P.defById[ctx.defCall.id];
      const m = ctx.offCall.mirror ? -1 : 1;
      this.mirror = m;
      const form = P.formations[this.card.formation].slots;
      this.players = []; this.byId = {};
      for (const role of Object.keys(form)) {
        // 开球点很靠近本方达阵线时，后卫不至于站进端区，但始终留在开球线后
        const back = Math.min(this.los - 0.3, Math.max(this.los + form[role][0], 0.5));
        const p = this.mk('O', role, form[role][0] >= 0 ? this.los : back, CY + m * form[role][1], OFF_NUM[role]);
        p.maxSpeed = OFF_SPEED[role];
        if (role === 'QB') continue;
        if (this.card.type === 'run' && role === 'RB') p.runPath = this.resolvePts(P.rbPaths[this.card.rbPath], p, m);
        else p.route = this.resolvePts(P.routes[(this.card.assign && this.card.assign[role]) || 'stay'].pts, p, m);
        if (p.route) p.routeDeep = !!(P.routes[(this.card.assign && this.card.assign[role]) || 'stay'].deep);
      }
      this.qb = this.players.find((p) => p.role === 'QB');
      this.rb = this.players.find((p) => p.role === 'RB') || null;
      this.eligible = this.players.filter((p) => p.side === 'O' && p.role !== 'QB');
      this.ball = { status: 'held', holder: this.qb.id, x: this.qb.x, y: this.qb.y, z: 1.1 };
      this.carrierRef = this.qb;
      this.buildDefense();
      for (const p of this.players) p.control = this.human[p.side] ? 'human' : 'ai';
      // 防守初始受控：冲传战术默认就是冲传者本人（开球即冲）；非冲传默认控线卫 LB（一线中路，而不是深区游卫）
      const rusherD = this.defenders().find((d) => d.rush) || null;
      const lbD = this.defenders().find((d) => d.job === 'LB') || this.safety || null;
      this.ctrl = { O: this.human.O ? this.qb.id : null, D: this.human.D ? (rusherD ? rusherD.id : lbD ? lbD.id : null) : null };
      if (this.director && this.director.init) this.director.init(this);
      return this;
    }

    mk(side, role, x, y, num) {
      const p = {
        id: side + '_' + num, side, role, num, x, y, vx: 0, vy: 0, maxSpeed: 6.8, speed: 0, flags: 2,
        control: 'ai', target: { x, y }, route: null, routeIdx: 1, routeDeep: false, runPath: null, pathIdx: 1,
        want: null, nextScan: 0, laneAt: 0, laneY: y, canPullAt: 0, pursueAt: 0, perceiveAt: 0, switchT: null, switchDir: null,
        per: { x, y }, job: null, assign: null, zone: null, preSnapDist: 0, rush: false,
        breakBall: false, foulAct: null, foulActT: 0, screen: false, victimId: null, forceContactId: null, tossFlag: false,
        anim: { run: 0, throw: 0, pull: 0, pulled: 0, jump: 0, dive: 0, guard: 0 },
        girl: num % 2 === 0, skin: num % 3,
      };
      this.players.push(p);
      this.byId[p.id] = p;
      return p;
    }

    // 路线/跑动路径的横向偏移：数字在镜像时翻转；mid 朝中线、out 朝边线、left/right 为阵型坐标
    lateral(dy, p, m) {
      if (typeof dy === 'number') return dy * m;
      const parts = String(dy).split(' ');
      const tag = parts[0];
      const v = parseFloat(parts[1]) || 0;
      const towardMid = p.y <= CY ? 1 : -1;
      if (tag === 'mid') return towardMid * v;
      if (tag === 'out') return -towardMid * v;
      if (tag === 'left') return -v * m;
      if (tag === 'right') return v * m;
      return 0;
    }

    resolvePts(def, p, m) {
      const pts = [{ x: p.x, y: p.y }];
      for (const [dx, dy] of def) {
        // 横向点不退进本方端区（本方 5 码线附近的绕出路线原本会退到达阵线后面）
        pts.push({ x: Math.max(this.los + dx, 1.0), y: U.clamp(p.y + this.lateral(dy, p, m), 0.8, 24.2) });
      }
      return pts;
    }

    buildDefense() {
      const L = YQ.AI.DEF_LEVELS[this.levels.def] || YQ.AI.DEF_LEVELS[1];
      const elig = this.eligible;
      const left = elig.reduce((a, b) => (b.y < a.y ? b : a));
      const right = elig.reduce((a, b) => (b.y > a.y ? b : a));
      const others = elig.filter((p) => p !== left && p !== right).sort((a, b) => Math.abs(a.y - CY) - Math.abs(b.y - CY));
      const speed = DEF_SPEED * L.speed;
      let n = 20;
      const mkD = (job, x, y, assign, zone) => {
        const d = this.mk('D', job, x, y, n++);
        d.maxSpeed = speed;
        d.job = job;
        d.assign = assign || null;
        d.zone = zone || null;
        return d;
      };
      const cush = Math.min(L.cushion, 6.4);
      // 防守方站在开球线前面（x 大于开球线，也就是进攻方要打过去的方向）；冲传者站在线前 7 码外
      if (!this.def.zone) {
        mkD('CB', this.los + cush, left.y, left);
        mkD('CB', this.los + cush, right.y, right);
        mkD('LB', this.los + 3.2, others[0] ? others[0].y : CY, others[0] || null);
        mkD('NB', this.los + 5.0, others[1] ? others[1].y : CY, others[1] || null);
        this.safety = mkD('S', this.los + 7.6, CY, null);
      } else {
        const z = this.def.blitz
          ? [{ y0: 0, y1: 8.4, x: 9 }, { y0: 16.6, y1: 25, x: 9 }, { y0: 8.4, y1: 16.6, x: 4.5 }, { y0: 8.4, y1: 16.6, x: 15 }]
          : [{ y0: 0, y1: 9, x: 11 }, { y0: 16, y1: 25, x: 11 }, { y0: 7, y1: 12.5, x: 5 }, { y0: 12.5, y1: 18, x: 5 }, { y0: 6, y1: 19, x: 15 }];
        const ys = [5.5, 19.5, 9.5, 16, CY];
        mkD('CB', this.los + cush, ys[0], null, z[0]);
        mkD('CB', this.los + cush, ys[1], null, z[1]);
        mkD('LB', this.los + 3.2, ys[2], null, z[2]);
        if (!this.def.blitz) mkD('NB', this.los + 4.6, ys[3], null, z[3]);
        this.safety = mkD('S', this.los + 7.6, ys[4], null, this.def.blitz ? null : z[4]);
      }
      for (const d of this.players) {
        if (d.side !== 'D') continue;
        d.preSnapDist = d.x - this.los;
        d.rush = this.def.blitz && d === this.safety;
      }
    }

    isControlled(p) { return !!(p && this.human && this.human[p.side] && this.ctrl[p.side] === p.id); }
    defenders() { return this.players.filter((p) => p.side === 'D'); }

    /* ---------- 开球 ---------- */

    snap() {
      this.phase = 'live';
      this.t = 0;
      const L = YQ.AI.DEF_LEVELS[this.levels.def] || YQ.AI.DEF_LEVELS[1];
      // 开球前越位：开球瞬间防守人已经站到开球线的进攻一侧（只有导演脚本能摆出这个局面）
      for (const d of this.defenders()) {
        if (d.x < this.los - 0.05) { this.emit('snap'); this.raise('offside', 'D', d.x, { timing: 'preSnap' }); return; }
      }
      for (const d of this.defenders()) {
        d.canPullAt = 0.15 + L.react;
        if (d.rush) d.canPullAt = 0.1;
        d.per = d.assign ? { x: d.assign.x, y: d.assign.y } : { x: d.x, y: d.y };
        d.perceiveAt = L.react * (0.5 + this.rng.next());
      }
      this.emit('snap');
      this.record();
    }

    // 持续移动输入（active/mx/my）存 inputs；一次性动作（传球/递球）转入 pendingCmd，直到 tick 消费
    setInput(side, inp) {
      this.inputs[side] = inp ? { active: !!inp.active, mx: inp.mx || 0, my: inp.my || 0 } : null;
      if (inp && inp.action) this.queueCmd(side, { action: inp.action, targetId: inp.targetId, lead: !!inp.lead });
    }

    queueCmd(side, cmd) {
      if (!cmd || this.phase !== 'live') return false;
      this.pendingCmd[side] = { action: cmd.action, targetId: cmd.targetId, lead: !!cmd.lead };
      return true;
    }

    _tickInput(side) {
      const src = this.inputs[side];
      const base = src ? { active: !!src.active, mx: src.mx || 0, my: src.my || 0 } : null;
      let cmd = this.pendingCmd[side];
      this.pendingCmd[side] = null;
      if (!cmd && src && src.action) { cmd = { action: src.action, targetId: src.targetId, lead: !!src.lead }; src.action = null; }
      if (!base && !cmd) return null;
      return Object.assign({ active: false, mx: 0, my: 0 }, base || {}, cmd || {});
    }

    /* ---------- 每帧 ---------- */

    tick() {
      if (this.phase !== 'live') return;
      const dt = DT;
      this.t += dt;
      this.curIn = { O: this._tickInput('O'), D: this._tickInput('D') };
      if (this.director && this.director.tick) this.director.tick(this, dt);
      for (const p of this.players) {
        if (p.control === 'human' && this.isControlled(p)) this.humanIntent(p);
        else YQ.AI.think(this, p);
      }
      // 教学脚本可以把某个队员钉在指定位置（摆犯规局面用）；正常比赛不设这个字段
      for (const p of this.players) if (p.forceTarget) p.target = p.forceTarget;
      this.move(dt);
      if (this.carrierRef && this.carrierRef.side === 'O' && this.ball.status === 'held' && this.carrierRef.x > this.los + 0.05) this.beyondLineSeen = true;
      this.record();
      if (this.phase === 'live' && this.carrierRef === this.qb && this.ball.holder === this.qb.id) this.qbRules();
      if (this.phase === 'live' && this.ball.status === 'air') this.flyBall(dt);
      if (this.phase === 'live' && !this.released) this.rushRules();
      if (this.phase === 'live' && this.carrierRef) this.carrierRules();
      if (this.phase === 'live') this.scriptRules();
      if (this.phase === 'live') this.updateCtrlD();
    }

    humanIntent(p) {
      const inp = this.curIn ? this.curIn[p.side] : this.inputs[p.side];
      const want = inp && inp.action ? inp : null;
      const stick = !!(inp && inp.active);
      if (this.carrierRef === p) {
        if (!stick) p.target = { x: p.x, y: p.y };
        p.want = want || null;
        if (want && want.action === 'handoff') this.handoffWanted = true;
      } else if (p.side === 'D') {
        if (!stick) p.target = { x: p.x, y: p.y };
      } else {
        if (!stick) p.target = { x: p.x, y: p.y };
      }
    }

    move(dt) {
      for (const p of this.players) {
        let dx = 0, dy = 0;
        const inp = this.curIn ? this.curIn[p.side] : this.inputs[p.side];
        const top = p.maxSpeed * (p === this.carrierRef && this.released ? CARRY_FACTOR : 1);
        const humanCtl = p.control === 'human' && this.isControlled(p);
        if (humanCtl) {
          let ix = 0, iy = 0, hasIn = false;
          if (inp && inp.active) {
            let mx = inp.mx || 0, my = inp.my || 0;
            const ml = Math.hypot(mx, my);
            if (ml > 1e-6) { if (ml > 1) { mx /= ml; my /= ml; } ix = mx; iy = my; hasIn = true; }
          }
          // 换人惯性保护（FIFA Auto Switching Move Assistance）：刚接管时先沿原方向滑一小段，再平滑接到玩家摇杆
          const sinceSw = p.switchT != null ? this.t - p.switchT : 99;
          if (sinceSw >= 0 && sinceSw < this.switchAssist) {
            const k = 1 - sinceSw / this.switchAssist;
            const sd = p.switchDir || { x: 0, y: 0 }, sl = Math.hypot(sd.x, sd.y);
            if (sl > 0.2) { ix = ix * (1 - k) + (sd.x / sl) * k; iy = iy * (1 - k) + (sd.y / sl) * k; hasIn = true; }
          }
          if (hasIn) {
            const il = Math.hypot(ix, iy); if (il > 1) { ix /= il; iy /= il; }
            dx = ix * top; dy = iy * top;
          } else if (p !== this.carrierRef && this.ball.status === 'air' && this.ball.target === p.id) {
            // 球正在飞向受控接球人且玩家没推摇杆：自动向落点迎球跑（不站桩），越接近落点越收步
            const bx = this.ball.toX - p.x, by = this.ball.toY - p.y, bd = Math.hypot(bx, by);
            if (bd > 0.2) { const sp = Math.min(top, bd * 6); dx = (bx / bd) * sp; dy = (by / bd) * sp; }
          }
        } else {
          const ex = p.target.x - p.x, ey = p.target.y - p.y;
          const d = Math.hypot(ex, ey);
          if (d > 0.03) {
            const sp = Math.min(top, d * 8);
            dx = (ex / d) * sp;
            dy = (ey / d) * sp;
          }
        }
        const k = Math.min(1, dt * 10);
        p.vx += (dx - p.vx) * k;
        p.vy += (dy - p.vy) * k;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.speed = Math.hypot(p.vx, p.vy);
        p.anim.run += p.speed * dt * 1.6;
        p.anim.throw = Math.max(0, p.anim.throw - dt);
        p.anim.pull = Math.max(0, p.anim.pull - dt);
        p.anim.pulled = Math.max(0, p.anim.pulled - dt);
        if (p.foulAct === 'jump') p.anim.jump += dt; else p.anim.jump = 0;
        if (p.foulAct === 'dive') p.anim.dive += dt; else p.anim.dive = 0;
        if (p.foulAct === 'flag_guarding') p.anim.guard += dt; else p.anim.guard = 0;
      }
      // 软分离：非持球人之间不重叠；持球人不受推挤
      for (let i = 0; i < this.players.length; i++) {
        for (let j = i + 1; j < this.players.length; j++) {
          const a = this.players[i], b = this.players[j];
          if (a === this.carrierRef || b === this.carrierRef) continue;
          const ddx = b.x - a.x, ddy = b.y - a.y;
          const d = Math.hypot(ddx, ddy);
          if (d > 0.001 && d < SEP) {
            const push = (SEP - d) / 2;
            const nx = ddx / d, ny = ddy / d;
            a.x -= nx * push; a.y -= ny * push;
            b.x += nx * push; b.y += ny * push;
          }
        }
      }
      for (const p of this.players) {
        if (p === this.carrierRef) continue;
        p.y = U.clamp(p.y, 0.2, 24.8);
      }
      // 球没出手前，离开球线不足 7 码的电脑防守人不会被接球人挤过线（规则要求他留在自己一侧）；玩家控制的照样判
      if (!this.released && !this.changeOfPoss) {
        for (const d of this.defenders()) {
          if (d.preSnapDist < R.FIELD.rushDist && d.x < this.los && !(d.control === 'human' && this.isControlled(d))) d.x = this.los;
        }
      }
      const b = this.ball;
      if (b.status === 'held' && this.carrierRef) { b.x = this.carrierRef.x; b.y = this.carrierRef.y; }
    }

    // 历史帧（回放用）：[t, 球x, 球y, 球z, 每人 x,y,jump,dive,guard, …, 每人旗数 …, 持球人序号(-1 无), 球的状态(0 拿着 1 在空中)]
    record() {
      const h = this.history, b = this.ball;
      if (h.length >= 600) h.shift();
      const row = [this.t, b.x, b.y, b.z];
      for (const p of this.players) row.push(p.x, p.y, p.anim.jump, p.anim.dive, p.anim.guard);
      for (const p of this.players) row.push(p.flags);
      row.push(this.carrierRef ? this.players.indexOf(this.carrierRef) : -1, b.status === 'held' ? 0 : 1);
      h.push(row);
    }

    /* ---------- 四分卫持球时的规则 ---------- */

    qbRules() {
      const qb = this.qb;
      if (this.t >= R.FIELD.passClock) { this.raise('delay_of_pass', 'O', this.los); return; }
      // 例外（7-1-3-e）：球曾独自被另一名进攻队员持有又回到四分卫手里时，四分卫可以自己跑过线（横传回四分卫）
      if (qb.x > this.los + 0.05 && !this.qbReturned) { this.raise('illegal_run_qb', 'O', qb.x); return; }
      const want = qb.want;
      const auto = this.card.type === 'run' && this.rb;
      const wantHand = this.handoffWanted || (want && want.action === 'handoff');
      if (auto || wantHand) {
        let tgt = this.rb;
        if (want && want.action === 'handoff' && want.targetId && this.byId[want.targetId]) tgt = this.byId[want.targetId];
        if (tgt && tgt.side === 'O' && tgt !== qb) {
          if (U.dist(qb.x, qb.y, tgt.x, tgt.y) <= HAND_DIST) { this.handoff(qb, tgt); return; }
          tgt.handoffTo = true; // 跑锋过来接递球
        }
      }
      if (want && want.action === 'throw') {
        const tgt = this.byId[want.targetId];
        if (tgt && tgt.side === 'O' && tgt !== qb && !tgt.out) { this.throwBall(qb, tgt, undefined, !!want.lead); }
      }
    }

    handoff(from, to) {
      if (to.x > this.los + 0.05 || from.x > this.los + 0.05) { this.raise('illegal_handoff', 'O', from.x); return; }
      if (to.role === 'C' && to.x > from.x) { this.raise('illegal_handoff', 'O', from.x); return; } // 中锋不能接向前递球（L1238）
      const L = YQ.AI.DEF_LEVELS[this.levels.def] || YQ.AI.DEF_LEVELS[1];
      this.ball.status = 'held'; this.ball.holder = to.id;
      this.carrierRef = to;
      this.released = true; this.releasedAt = this.t;
      to.handoffTo = false;
      this.handoffWanted = false;
      from.control = 'ai';
      to.control = this.human.O ? 'human' : 'ai';
      this.ctrl.O = this.human.O ? to.id : null;
      if (this.human.O) { to.switchT = this.t; to.switchDir = { x: to.vx, y: to.vy }; } // 递球换手同样加惯性缓冲
      from.want = null;
      if (to === this.qb) this.qbReturned = true;
      this.handoffAt = this.t;
      this._maybeSwitchToCarrier(to);
      for (const d of this.defenders()) {
        // 递球后，防守要先读清是跑是传：这段时间不能拔旗、追跑晚半拍（追赶角度另按等级打折，见 AI.pursue）
        d.canPullAt = Math.max(d.canPullAt, this.t + 0.95 + L.react * 0.5);
        d.pursueAt = this.t + L.react + (d.rush ? 0 : 0.95);
      }
      this.emit('handoff', { from: from.id, to: to.id, x: to.x, y: to.y });
    }

    // 落点预估：普通传球往脚下/迎球（速度系数 0.8）；直塞 lead 给更大提前量并往前方空当领球（只用于向前传）
    landingFor(from, to, lead, backward) {
      const d = U.dist(from.x, from.y, to.x, to.y);
      const dur = U.clamp(d / BALL_SPEED, 0.45, 1.6);
      const isLead = !!lead && !backward;
      const leadExtra = isLead ? Math.min(3.5, 1.8 + d * 0.08) : 0;
      const k = isLead ? 1.15 : 0.8;
      return { dur, toX: U.clamp(to.x + to.vx * dur * k + leadExtra, this.los - 6, 59), toY: U.clamp(to.y + to.vy * dur * k, 0.5, 24.5), lead: isLead };
    }

    // kind='forward' 向前传（每档一次）；kind='backward' 向后传/横传（不占向前传名额，未完成按最后持球点）
    // lead=true 为直塞：往接球人身前空当提前量传，落点更靠前。
    throwBall(from, to, kind, lead) {
      const backward = kind === 'backward';
      if (!backward && (from.x > this.los + 0.05 || this.forwardPassThrown)) { this.raise('illegal_forward_pass', 'O', from.x); return; }
      const L = this.landingFor(from, to, lead, backward);
      const dur = L.dur, toX = L.toX, toY = L.toY, isLead = L.lead;
      this.ball = { status: 'air', holder: null, x: from.x, y: from.y, z: 1.5, fromX: from.x, fromY: from.y, toX, toY, t: 0, dur, passer: from.id, target: to.id, defTouched: false, backward, lead: isLead };
      this.released = true; this.releasedAt = this.t;
      if (!backward) this.forwardPassThrown = true;
      this.carrierRef = null;
      from.anim.throw = 0.3;
      if (this.human.O && !this.keepCtrlO && to.side === 'O') {
        // 球离手立即切给目标接球人（FIFA 空中球自动切 / NBA Receiver Control）：球还在飞就能接管跑位，落地不再二次换手
        from.control = 'ai'; from.want = null;
        to.control = 'human';
        to.switchT = this.t; to.switchDir = { x: to.vx, y: to.vy };
        this.ctrl.O = to.id;
      } else if (!this.keepCtrlO && !this.human.O) {
        // 非玩家进攻侧时目标仍由 AI 跑向落点（保持原行为）
      }
      this.emit('throw', { passer: from.id, target: to.id, toX, toY, dur, backward, lead: isLead, ctrlSwitched: this.ctrl.O === to.id });
      YQ.AI.onThrow(this, to, toX, toY);
    }

    // 非四分卫持球人想传球：按落点相对出手点分向前/向后，再按规则判合法性。
    // 向前传：全场只能有一次，且必须在任何人带球越过开球线之前、出手的人在线后（7-3-2）。
    // 向后传：球此前不能被带过开球线，且必须在球权转换之前（7-2-1）。
    carrierThrow(c) {
      const tgt = c.want && c.want.targetId ? this.byId[c.want.targetId] : null;
      let kind = 'forward';
      if (tgt) {
        const toX = this.landingFor(c, tgt, c.want && c.want.lead, false).toX;
        kind = toX <= c.x + 0.05 ? 'backward' : 'forward';
      }
      if (kind === 'backward') {
        if (this.beyondLineSeen || c.x > this.los + 0.05) { this.raise('illegal_backward_pass', 'O', c.x); return; }
      } else if (c.x > this.los + 0.05 || this.beyondLineSeen || this.forwardPassThrown || this.changeOfPoss) {
        this.raise('illegal_forward_pass', 'O', c.x); return;
      }
      if (tgt && tgt.side === 'O' && tgt !== c && !tgt.out) this.throwBall(c, tgt, kind, !!(c.want && c.want.lead));
    }

    flyBall(dt) {
      const b = this.ball;
      b.t += dt;
      const k = Math.min(1, b.t / b.dur);
      b.x = U.lerp(b.fromX, b.toX, k);
      b.y = U.lerp(b.fromY, b.toY, k);
      b.z = 1.5 + 3.4 * 4 * k * (1 - k) * Math.min(1, b.dur);
      if (k >= 1) this.arrive();
    }

    arrive() {
      const b = this.ball;
      const L = YQ.AI.DEF_LEVELS[this.levels.def] || YQ.AI.DEF_LEVELS[1];
      const O = YQ.AI.OFF_LEVELS[this.levels.off] || YQ.AI.OFF_LEVELS[1];
      const INT_RADIUS = 1.3;
      const rx = [], dx = [], ix = [];
      let near = Infinity;
      for (const p of this.players) {
        const d = U.dist(p.x, p.y, b.toX, b.toY);
        if (p.side === 'D') {
          if (p.out) continue;
          near = Math.min(near, d);
          if (d <= CATCH_RADIUS) { dx.push({ p, d }); if (p.x > this.los + 0.05) this.passCrossedLine = true; } // 防守队员在开球线后碰到球，这次传球也算越过开球线（AR 7-1-3-VI）
          if (d <= INT_RADIUS) ix.push({ p, d });
        } else if (p.id !== b.passer && d <= CATCH_RADIUS) rx.push({ p, d });
      }
      rx.sort((a, c) => a.d - c.d);
      ix.sort((a, c) => a.d - c.d);
      // 抄截：离落点越近越可能
      for (const { p, d } of ix) {
        let pi = L.intSkill * Math.pow(1 - d / INT_RADIUS, 1.2) * 0.5;
        if (p.control === 'human' && this.isControlled(p)) pi = Math.max(pi, 0.15 + 0.7 * (1 - d / INT_RADIUS));
        if (this.rng.chance(pi)) { this.intercept(p); return; }
      }
      if (rx.length) {
        const { p } = rx[0];
        // 防守压力看离落点最近的防守人有多近：空当球（1.5 码外没人）稳稳接住，手感清脆；
        // 掉球主要来自传进贴身/人堆（<1.5 码）或没人跑到落点，而不是空当里掷骰子随机脱手
        const press = near < 0.55 ? 0.45 : near < 1.1 ? 0.7 : near < 1.5 ? 0.9 : 0.99;
        const skill = this.human.O ? 0.98 : O.catchSkill;
        let pc = skill * press;
        if (p.control === 'human' && this.isControlled(p) && this.tapCatch) pc = this.catchTapOk ? 0.95 * press + 0.03 : 0.06;
        this.emit('arrive', { near, defenders: ix.length, press, target: p.id });
        if (this.rng.chance(pc)) { this.complete(p); return; }
        this.emit('drop', { player: p.id, x: p.x, y: p.y });
      }
      this.emit('incomplete', { toX: b.toX, toY: b.toY, target: b.target });
      // 向前传未完成回到开球线；向后传未完成/掉球在最后持球点（7-2-3）
      this.dead({ kind: 'incomplete', x: b.backward ? b.fromX : this.los, y: b.toY, team: 'O', target: b.target, backward: !!b.backward });
    }

    complete(p) {
      if (!this.ball.backward && p.x > this.los + 0.05) this.passCrossedLine = true; // 接住点过了开球线，这次传球才算越过开球线
      if (p === this.qb && this.ball.passer && this.ball.passer !== this.qb.id) this.qbReturned = true; // 横传回到四分卫手里：四分卫可行使带球过线例外（7-1-3-e）
      const L = YQ.AI.DEF_LEVELS[this.levels.def] || YQ.AI.DEF_LEVELS[1];
      this.ball.status = 'held'; this.ball.holder = p.id; this.ball.z = 1.1;
      this.carrierRef = p;
      p.control = this.human.O ? 'human' : 'ai';
      this.ctrl.O = this.human.O ? p.id : null;
      // 接球后，防守人要先反应、再收步贴近，才能拔旗
      for (const d of this.defenders()) { d.canPullAt = this.t + 0.45 + L.react; d.pursueAt = this.t + L.react; }
      this.emit('catch', { player: p.id, x: p.x, y: p.y, gain: p.x - this.los });
      this._maybeSwitchToCarrier(p);
    }

    intercept(p) {
      const L = YQ.AI.DEF_LEVELS[this.levels.def] || YQ.AI.DEF_LEVELS[1];
      this.ball.status = 'held'; this.ball.holder = p.id; this.ball.z = 1.1;
      this.carrierRef = p;
      this.changeOfPoss = true;
      this.intX = p.x;
      p.control = this.human.D ? 'human' : 'ai';
      this.ctrl.D = this.human.D ? p.id : null;
      this.lockD = true;
      for (const o of this.players) if (o.side === 'O') { o.control = 'ai'; o.canPullAt = this.t + 0.3 + L.react * 0.5; o.pursueAt = this.t + L.react; }
      this.emit('interception', { player: p.id, x: p.x, y: p.y });
    }

    /* ---------- 冲传限制：开球瞬间不足 7 码的人，球没出手前不能过线 ---------- */
    rushRules() {
      if (this.released || this.changeOfPoss) return;
      for (const d of this.defenders()) {
        if (d.preSnapDist < R.FIELD.rushDist - 1e-6 && d.x < this.los - 0.05) { this.raise('illegal_rush', 'D', this.los); return; }
      }
    }

    /* ---------- 持球人 ---------- */
    carrierRules() {
      const c = this.carrierRef;
      const F = R.FIELD;
      // 导演脚本安排的犯规动作（护旗、跳跃、鱼跃）
      if (c.foulAct) {
        c.foulActT += DT;
        let near = 99;
        for (const p of this.players) if (p.side !== c.side) near = Math.min(near, U.dist(p.x, p.y, c.x, c.y));
        if (c.foulActT > 0.45 && (near < 3.5 || c.foulActT > 0.9)) { this.raise(c.foulAct, c.side, c.x); return; }
      }
      // 持球人（非四分卫）想传球：线后横传或全场唯一一次向前传；判法见 carrierThrow
      if (c !== this.qb && c.side === 'O' && !this.changeOfPoss && c.want && c.want.action === 'throw') { this.carrierThrow(c); return; }
      if (c.side === 'O') {
        if (c.x >= F.length) { this.emit('touchdown', { team: 'O', player: c.id }); this.dead({ kind: 'touchdown' }); return; }
        // 无跑区：必须完成一次越过开球线的向前传才算打了传球战术；接住点在线后就推进仍是非法跑球（AR 7-1-3-V）
        if (this.noRun && !this.passCrossedLine && c !== this.qb && c.x > this.los + 0.05) { this.raise('illegal_run_zone', 'O', c.x); return; }
      } else {
        if (c.x <= 0) { this.emit('touchdown', { team: 'D', player: c.id }); this.dead({ kind: 'touchdown' }); return; }
        // 抄截者在本方端区里站住不动 = 单膝跪地，球在那里死掉：动量带进去算回阵，否则安全分
        if (c.x >= F.length && c.speed < 0.6) {
          c.ezStill = (c.ezStill || 0) + DT;
          if (c.ezStill >= 0.5) { this.deadInEZ(c, { kind: 'kneel' }); return; }
        } else c.ezStill = 0;
        // 回阵和安全分不在这里判：持球人站在端区里不算，球在端区里死掉才算（L1356-1360、L1375-1381）
      }
      if (c.y <= 0 || c.y >= F.width) {
        this.emit('outOfBounds', { player: c.id, x: c.x, y: c.y });
        this.deadInEZ(c, { kind: 'outOfBounds' });
        return;
      }
      // 拔旗：球还没递出或传出时，只有安排了冲传的人能按死四分卫（其余人必须留在线后，L1229-1231）
      for (const d of this.players) {
        if (d.side === c.side || d.out) continue;
        if (!this.released && !d.rush) continue;
        const dd = U.dist(d.x, d.y, c.x, c.y);
        const reach = d.control === 'human' && this.isControlled(d) ? PULL_DIST_HUMAN : PULL_DIST;
        if (dd <= reach && this.t >= d.canPullAt) { this.pullFlag(d, c); return; }
      }
      // 玩家控制的防守人撞到站定的无球队员：非法接触（站定者有位置权，L926-931、L1399）
      if (this.contactRule) {
        const hd = this.ctrl.D ? this.byId[this.ctrl.D] : null;
        if (hd && hd.control === 'human' && hd.speed > 2.4) {
          for (const o of this.players) {
            if (o.side !== 'O' || o === c || o.speed > 0.7) continue;
            // 判定距离要略大于软分离距离 SEP：两人贴身时最近的距离就是 SEP，再近就是在推搡
            if (U.dist(hd.x, hd.y, o.x, o.y) <= SEP + 0.06) { this.raise('illegal_contact', 'D', o.x); return; }
          }
        }
      }
    }

    // 教学脚本专用的局面（正常比赛不设这些字段）：强制接触、掩护挡人、拔错旗。球在空中时也要查，所以单独成一个函数。
    scriptRules() {
      const c = this.carrierRef;
      for (const d of this.defenders()) {
        if (!d.forceContactId) continue;
        const v = this.byId[d.forceContactId];
        if (v && v !== c && U.dist(d.x, d.y, v.x, v.y) <= SEP + 0.06) { this.raise(this.ball.status === 'air' ? 'dpi' : 'illegal_contact', 'D', v.x); return; }
      }
      for (const o of this.players) {
        if (o.side !== 'O' || !o.screen || o === c) continue;
        for (const d of this.defenders()) {
          if (d.speed > 1.5 && U.dist(d.x, d.y, o.x, o.y) <= 0.85) { this.raise('shielding', 'O', o.x); return; }
        }
      }
      for (const d of this.defenders()) {
        if (!d.victimId) continue;
        const v = this.byId[d.victimId];
        if (v && v !== c && U.dist(d.x, d.y, v.x, v.y) <= PULL_DIST) {
          v.flags--;
          this.dropFlag(v);
          this.emit('flagPull', { by: d.id, victim: v.id, x: v.x, y: v.y, illegal: true });
          this.raise('illegal_flag_pull', 'D', v.x);
          return;
        }
      }
    }

    // 死球点在持球人自己的端区里：安全分；抄截者在本方端区被按死：动量带进去算回阵，否则安全分（L1356-1360、L1375-1383）
    deadInEZ(c, info) {
      const F = R.FIELD;
      if (c.side === 'O' && c.x <= 0) {
        this.emit('safety', { team: 'O', player: c.id });
        this.dead(Object.assign({}, info, { kind: 'safety' }));
        return true;
      }
      if (c.side === 'D' && c.x >= F.length) {
        const tb = this.intX != null && this.intX >= F.length - F.noRun;
        this.emit(tb ? 'touchback' : 'safety', { team: 'D', player: c.id });
        this.dead(Object.assign({}, info, { kind: tb ? 'touchback' : 'safety' }));
        return true;
      }
      this.dead(info);
      return false;
    }

    // 拔下来的旗要么马上还给对方，要么放在拔旗点附近（L1423-1428）；画面上旗留在地上
    dropFlag(c, tossed) {
      const k = this.groundFlags.length % 2 ? 1 : -1;
      this.groundFlags.push({ x: c.x + (tossed ? 1.2 : 0), y: c.y + k * 0.55, rot: this.rng.range(-0.8, 0.8), toss: !!tossed });
    }

    pullFlag(d, c) {
      c.flags = Math.max(0, c.flags - 1);
      d.anim.pull = 0.4;
      c.anim.pulled = 0.6;
      this.dropFlag(c, d.tossFlag);
      this.emit('flagPull', { by: d.id, victim: c.id, x: c.x, y: c.y, side: d.side });
      if (d.tossFlag) this.deadFouls.push({ id: 'unsport_flag', team: 'D' });
      this.deadInEZ(c, { kind: 'flagPull', puller: d.id });
    }

    // 下一个要切换到的防守人：按离球距离排序的循环轮转（连按 Q 可以依次轮完 5 人，只在两人间死循环除外）
    nextDefender() {
      if (!this.human.D) return null;
      const b = this.ball, c = this.carrierRef;
      const fx = b.status === 'air' ? b.toX : c ? c.x : this.los;
      const fy = b.status === 'air' ? b.toY : c ? c.y : CY;
      const ds = this.defenders().filter((d) => !d.out).sort((a, b2) => U.dist(a.x, a.y, fx, fy) - U.dist(b2.x, b2.y, fx, fy));
      if (!ds.length) return null;
      const idx = ds.findIndex((d) => d.id === this.ctrl.D);
      return ds[(idx + 1) % ds.length];
    }
    switchDefender() {
      const next = this.nextDefender();
      if (!next) return false;
      this.ctrl.D = next.id;
      this.lockCtrl = true;
      next.switchT = this.t; next.switchDir = { x: next.vx, y: next.vy };
      return true;
    }

    // 防守自动切人（FIFA Auto Switching 离散事件思路）：绝不在活球跑动中按“谁离球近”每帧抢控制权！
    // 只在「传球在空中」切一次到接应落点的防守人；手动锁定（玩家按过 Q/Tab 或点过人）全程优先不换。
    updateCtrlD() {
      if (!this.human.D) return;
      const b = this.ball;
      if (b.status === 'air') {
        if (this.airSwitchDone || this.lockCtrl || this.lockD) return;
        this.airSwitchDone = true;
        let best = null, bd = 99;
        for (const d of this.defenders()) { if (d.out) continue; const dd = U.dist(d.x, d.y, b.toX, b.toY); if (dd < bd) { bd = dd; best = d; } }
        if (best && best.id !== this.ctrl.D) { this.ctrl.D = best.id; best.switchT = this.t; best.switchDir = { x: best.vx, y: best.vy }; }
        return;
      }
      // 球不在空中：重置本次空中标记，下一次横传/传球再允许切一次；其它活球状态一律不换人
      this.airSwitchDone = false;
    }

    // 新持球人产生（接球/递球）时的离散判断：我就在他附近（<=5.5 码）绝不动；离得远且队友明显更近才切一次；手动锁定优先
    _maybeSwitchToCarrier(p) {
      this.airSwitchDone = false;
      if (!this.human.D || this.lockCtrl || this.lockD || !p) return;
      const cur = this.ctrl.D ? this.byId[this.ctrl.D] : null;
      if (cur === p) return;
      const dCur = cur ? U.dist(cur.x, cur.y, p.x, p.y) : 999;
      if (dCur <= 5.5) return; // 我就在持球人附近，玩家自己追，不换人！
      let best = null, bd = 999;
      for (const d of this.defenders()) { if (d.out) continue; const dd = U.dist(d.x, d.y, p.x, p.y); if (dd < bd) { bd = dd; best = d; } }
      if (best && best !== cur && bd + 3 < dCur) { this.ctrl.D = best.id; best.switchT = this.t; best.switchDir = { x: best.vx, y: best.vy }; }
    }

    /* ---------- 死球与犯规 ---------- */

    raise(id, team, spotX, extra) {
      const spec = R.FOULS[id];
      if (!spec) throw new Error('unknown foul ' + id);
      const timing = (extra && extra.timing) || spec.timing;
      const f = Object.assign({ id, team, spotX, t: this.t, timing }, extra || {});
      this.fouls.push(f);
      this.emit('foul', { foul: id, team, spotX });
      this.dead(Object.assign({ kind: 'foul', foul: id, foulTeam: team, foulSpotX: spotX, foulTiming: timing }, extra || {}));
    }

    dead(info) {
      if (this.phase !== 'live') return;
      this.phase = 'dead';
      const c = this.carrierRef;
      this.result = Object.assign({ team: c ? c.side : 'O', x: c ? c.x : this.ball.x, y: c ? c.y : this.ball.y, deadSpotX: c ? c.x : this.los }, info);
      this.emit('deadBall', this.result);
    }
  }

  YQ.Sim = Sim;
  YQ.SIM = { DT, PULL_DIST, CATCH_RADIUS, CY };
})();
