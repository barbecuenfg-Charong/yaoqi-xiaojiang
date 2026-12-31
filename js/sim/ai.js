/* 腰旗小将 · 电脑球员与战术选择
 * 四级电脑防守，每一级专治一种坏习惯（见 DEF_LEVELS）：
 *   入门：松松盯人、几乎不冲传 → 治扎堆、乱扔
 *   进阶：贴身盯人、三档四档常冲传 → 治出手慢、只会一种路线
 *   高手：会区域、会抄短传 → 治不看防守站位、总传同一个人
 *   全国赛：会记你的习惯 → 治打法一成不变
 * 全部决策只读 sim 的状态和 sim.rng，保证可重放。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});
  const U = YQ.Util, R = YQ.RULES, P = YQ.PLAYS;
  const CY = R.FIELD.width / 2;

  const DEF_LEVELS = {
    1: { name: '入门', speed: 0.93, react: 0.50, cushion: 2.4, intSkill: 0.25, breakBall: 0.35, blitzW: [0.04, 0.08, 0.16, 0.25], zoneW: 0.08, adapt: 0 },
    2: { name: '进阶', speed: 0.97, react: 0.30, cushion: 1.5, intSkill: 0.40, breakBall: 0.6, blitzW: [0.08, 0.16, 0.32, 0.48], zoneW: 0.22, adapt: 0 },
    3: { name: '高手', speed: 1.03, react: 0.18, cushion: 1.0, intSkill: 0.55, breakBall: 0.85, blitzW: [0.12, 0.24, 0.42, 0.6], zoneW: 0.4, adapt: 0.5 },
    4: { name: '全国赛', speed: 1.06, react: 0.10, cushion: 0.7, intSkill: 0.70, breakBall: 1.0, blitzW: [0.16, 0.3, 0.5, 0.66], zoneW: 0.5, adapt: 1 },
  };
  const OFF_LEVELS = {
    1: { name: '入门', catchSkill: 0.82, scan: 0.34, chaos: 0.25 },
    2: { name: '进阶', catchSkill: 0.90, scan: 0.28, chaos: 0.12 },
    3: { name: '高手', catchSkill: 0.95, scan: 0.22, chaos: 0.05 },
    4: { name: '全国赛', catchSkill: 0.97, scan: 0.18, chaos: 0 },
  };
  const LV = (sim) => DEF_LEVELS[sim.levels.def] || DEF_LEVELS[1];

  function think(sim, p) {
    const c = sim.carrierRef;
    const live = c && (c !== sim.qb || sim.released);
    if (live && c.side !== p.side) return pursue(sim, p);
    if (live && p === c) return carrier(sim, p);
    if (live && c.side === p.side && p.side === 'D') return escort(sim, p);
    if (p.side === 'O') return offense(sim, p);
    return defense(sim, p);
  }

  /* ---------- 进攻：无球队员跑路线 ---------- */
  function offense(sim, p) {
    const b = sim.ball;
    if (p.handoffTo && sim.carrierRef === sim.qb) { p.target = { x: sim.qb.x, y: sim.qb.y }; return; }
    if (p.role === 'QB' && b.status === 'held' && b.holder === p.id) return qb(sim, p);
    if (b.status === 'air' && b.target === p.id) { p.target = { x: b.toX, y: b.toY }; return; }
    const rt = p.route;
    if (!rt) { p.target = { x: p.x, y: p.y }; return; }
    if (p.routeIdx < rt.length) {
      const wp = rt[p.routeIdx];
      if (U.dist(p.x, p.y, wp.x, wp.y) < 0.45) p.routeIdx++;
      const w = rt[Math.min(p.routeIdx, rt.length - 1)];
      p.target = { x: w.x, y: w.y };
    } else if (p.routeDeep) {
      p.target = { x: Math.min(p.x + 6, Math.min(sim.los + 34, 48)), y: p.y };
    } else if (!sim.director && sim.carrierRef === sim.qb && !sim.released && sim.t > 1.6) {
      // 路线跑完了但球还在四分卫手里：在开球线前 1.5..22 码窗口里横向找空当甩开盯防人（不停桩、不缩回线后）
      scrambleOpen(sim, p);
    } else {
      p.target = { x: p.x, y: p.y };
    }
  }

  // 找空当：候选点 = 当前位置附近横向 ±5 码、纵向 [-2,0,3] 码；避开防守人、避开边线（边线出界球就死了）
  function scrambleOpen(sim, p) {
    if (!p.openSpot || !p.openAt || sim.t >= p.openAt) {
      p.openAt = sim.t + 0.3;
      let best = { x: U.clamp(p.x, sim.los + 1.5, sim.los + 22), y: U.clamp(p.y, 4, 21) }, bestCost = 1e9;
      for (const dx of [-2.5, 0, 3]) {
        for (const dy of [-5, -2.5, 0, 2.5, 5]) {
          const cx = U.clamp(p.x + dx, sim.los + 1.5, sim.los + 22);
          const cy = U.clamp(p.y + dy, 3.8, 21.2);
          let cost = U.dist(cx, cy, p.x, p.y) * 0.45 + Math.abs(cx - (sim.los + 9)) * 0.08;
          if (cy < 4.2 || cy > 20.8) cost += 5;
          for (const d of sim.defenders()) {
            if (d.rush && !sim.released) continue; // 冲传者正在扑四分卫，算接球人头顶压力时别被冲传者吓跑
            const dd = U.dist(d.x, d.y, cx, cy);
            if (dd < 9) cost += 10 / (dd + 0.5);
          }
          if (cost < bestCost) { bestCost = cost; best = { x: cx, y: cy }; }
        }
      }
      p.openSpot = best;
    }
    p.target = { x: p.openSpot.x, y: p.openSpot.y };
  }

  /* ---------- 进攻：电脑四分卫 ---------- */
  function qb(sim, p) {
    const L = OFF_LEVELS[sim.levels.off] || OFF_LEVELS[1];
    if (sim.card.type === 'run') { p.target = { x: p.x, y: p.y }; return; }
    // 后撤步：始终留在开球线后；开球点很靠近本方达阵线时少退两步，别站在端区门口等冲传
    if (sim.t < 0.5) { const dropX = sim.los < 7 ? Math.max(0.8, sim.los - 2.2) : Math.max(0.8, sim.los - 5.4); p.target = { x: Math.min(sim.los - 0.8, dropX), y: p.y }; return; }
    let rush = null, rd = 99;
    for (const d of sim.players) {
      if (d.side !== 'D') continue;
      const dd = U.dist(d.x, d.y, p.x, p.y);
      if (dd < rd) { rd = dd; rush = d; }
    }
    if (rd < 3.0 && sim.t > 0.6) {
      const dir = p.y >= rush.y ? 1 : -1;
      // 只往后或往左右躲、不往前；但不能退进自家端区送安全分：贴近本方达阵线时不再后退，改大幅横移
      const nearGoal = p.x <= 1.6;
      const bx = nearGoal ? p.x : U.clamp(p.x - 0.5, 0.8, Math.max(0.8, sim.los - 0.2));
      p.target = { x: bx, y: U.clamp(p.y + dir * (nearGoal ? 3.2 : 2.4), 1.5, 23.5) };
    } else {
      p.target = { x: p.x, y: p.y };
    }
    if (!p.nextScan || sim.t >= p.nextScan) {
      p.nextScan = sim.t + L.scan;
      // 让路线先跑一会儿；有人冲到面前时才提前出手
      if (sim.t < (rd < 4.5 ? 0.5 : 0.8)) return;
      const cands = bestTargets(sim, p, L);
      const pressured = rd < 3.0;
      for (const c of cands) {
        const depth = c.ax - sim.los;
        // 开球后头 3 秒不急着扔 3 码以内的安全球（除非有人冲到面前），先找能推进的机会
        if (depth < 3 && sim.t < 3.0 && !pressured) continue;
        // 越等要求越低；短传说扔就扔；有人冲传时出手要快
        const thr = Math.max(0.6, 2.6 - (sim.t - 1.0) * 0.5) * (depth < 8 ? 0.62 : 1) * (pressured ? 0.5 : 1);
        if (c.score >= thr || sim.t > 5.8) { p.want = { action: 'throw', targetId: c.p.id }; return; }
      }
    }
  }

  // 给每个接球人打分：球飞到的时候，最近的防守人能贴近接球点多近（nearEst，码），以及能推进多深。按分数从高到低返回。
  function bestTargets(sim, qbP, L) {
    const out = [];
    for (const r of sim.players) {
      if (r.side !== 'O' || r === qbP || r.out) continue;
      const d = U.dist(qbP.x, qbP.y, r.x, r.y);
      const ft = U.clamp(d / 18, 0.45, 1.6);
      const ax = U.clamp(r.x + r.vx * ft * 0.85, 0.5, 49.6);
      const ay = U.clamp(r.y + r.vy * ft * 0.85, 0.8, 24.2);
      let nearEst = 9;
      for (const q of sim.players) {
        if (q.side !== 'D') continue;
        const reach = U.dist(q.x, q.y, ax, ay) - q.maxSpeed * ft;
        nearEst = Math.min(nearEst, Math.max(0, reach));
      }
      const depth = ax - sim.los;
      // 过中线后 4 档要推进 25 码，光靠短传不够：纵深路线的权重大一些
      let score = (nearEst - 0.6) * 1.6 + 0.09 * Math.max(0, depth);
      if (ax < sim.los - 1) score -= 0.5;
      if (sim.noRun && ax <= sim.los + 0.05) score -= 3; // 无跑区：优先选接住点能过线的目标；实在没有时短传接住别过线（见 carrier）
      if (ay < 1.5 || ay > 23.5) score -= 1.0;
      if (L.chaos && sim.rng.chance(L.chaos)) score += sim.rng.range(-1.0, 1.0);
      out.push({ p: r, score: U.clamp(score, -2, 4.5), nearEst, ax });
    }
    out.sort((a, b) => b.score - a.score);
    return out;
  }
  const bestTarget = (sim, qbP, L) => bestTargets(sim, qbP, L)[0] || null;

  /* ---------- 进攻：持球人找空当 ---------- */
  function carrier(sim, p) {
    const F = R.FIELD;
    const fwd = p.side === 'O' ? 1 : -1;
    if (p.runPath && p.pathIdx < p.runPath.length && sim.t < 2.4) {
      // 前瞻式跟线：提前跳到下一个点、目标定在再下一点，免得每个拐点都减速（递球跑动要一口气冲起来）
      while (p.pathIdx < p.runPath.length && U.dist(p.x, p.y, p.runPath[p.pathIdx].x, p.runPath[p.pathIdx].y) < 1.1) p.pathIdx++;
      if (p.pathIdx < p.runPath.length) {
        p.target = p.runPath[Math.min(p.pathIdx + 1, p.runPath.length - 1)];
        // 前方 4.2 码内的防守人提前变向绕开（递球刚完成那半秒最要紧，不能等车道逻辑；等贴到 2.4 码再躲已经来不及）
        let nd = 99, ndp = null;
        for (const d of sim.players) {
          if (d.side === p.side) continue;
          if ((d.x - p.x) * fwd < -0.5) continue;
          const dd = U.dist(d.x, d.y, p.x, p.y);
          if (dd < nd) { nd = dd; ndp = d; }
        }
        if (nd < 4.2 && ndp) {
          const dir = p.y >= ndp.y ? 1 : -1;
          p.target = { x: p.target.x + fwd * 2, y: U.clamp(p.y + dir * 2.8, 1, 24) };
        }
        if (sim.t < 1.0) return;
      }
    }
    if (!p.laneAt || sim.t >= p.laneAt) {
      p.laneAt = sim.t + 0.25;
      const costAt = (y) => {
        let cost = Math.abs(y - p.y) * 0.15 + (y < 3 || y > 22 ? 0.8 : 0);
        for (const d of sim.players) {
          if (d.side === p.side) continue;
          const ahead = (d.x - p.x) * fwd;
          if (ahead < -1 || ahead > 9) continue;
          cost += 5 / (U.hypot((ahead - 6) * 0.9, d.y - y) + 0.6);
        }
        return cost;
      };
      let bestY = p.y, bestCost = 1e9;
      for (const off of [-4.5, -2.2, 0, 2.2, 4.5]) {
        const y = U.clamp(p.y + off, 1.2, 23.8);
        const cost = costAt(y);
        if (cost < bestCost) { bestCost = cost; bestY = y; }
      }
      // 滞后：当前车道没明显变差就继续跑这条（左右翻转会把横向动量抵消、原地被堵住）
      p.laneY = costAt(p.laneY) <= bestCost + 1.2 ? p.laneY : bestY;
    }
    // 目标点要跨过达阵线（进攻 +x 到 52、防守回攻 -x 到 -2），不能停在 49.6 门前半步绕圈不进门
    p.target = { x: U.clamp(p.x + fwd * 8, -2, F.length + 2), y: p.laneY };
    // 无跑区里接住点还没过线时别自己冲过线送犯规：停在开球线后横着找空（真人玩家不受此限，吹了哨当教学）
    if (p.side === 'O' && sim.noRun && !sim.passCrossedLine) p.target.x = Math.min(p.target.x, sim.los - 0.1);
    let nd = 99, ndp = null;
    for (const d of sim.players) {
      if (d.side === p.side) continue;
      const dd = U.dist(d.x, d.y, p.x, p.y);
      if (dd < nd) { nd = dd; ndp = d; }
    }
    if (nd < 1.8 && ndp) {
      const dir = p.y >= ndp.y ? 1 : -1;
      p.target.y = U.clamp(p.y + dir * 2.5, 1, 24);
    }
  }

  /* ---------- 追跑角度：跑向持球人将要到的地方，而不是跟在身后 ---------- */
  function pursue(sim, d) {
    const c = sim.carrierRef;
    if (sim.t < d.pursueAt) {
      // 递球后的阅读时间里先站住看清：不能一边盯人一边全程贴着跑锋（那样递球完成时人已经在拔旗距离里）
      if (d.side === 'D' && sim.handoffAt != null && sim.t - sim.handoffAt < 1.3) { d.target = { x: d.x, y: d.y }; return; }
      if (d.side === 'D') return cover(sim, d); d.target = { x: d.x, y: d.y }; return;
    }
    if (d.side === c.side) return escort(sim, d);
    // 追跑角度按等级打折：低等级防守追“现在的位置”（跟在身后），高等级才提前量拦截——这是难度梯度的一部分
    const predK = U.clamp(1 - LV(sim).react * 1.4, 0.25, 1);
    let tau = 0.4, tx = c.x, ty = c.y;
    for (let i = 0; i < 4; i++) {
      tx = c.x + c.vx * tau * predK;
      ty = c.y + c.vy * tau * predK;
      tau = U.clamp(U.dist(d.x, d.y, tx, ty) / d.maxSpeed, 0, 2.2);
    }
    d.target = { x: tx, y: ty };
  }

  // 同队持球：跑到前面带开空间（腰旗不允许阻挡，所以只是跑位）
  function escort(sim, p) {
    const c = sim.carrierRef;
    const dir = c.side === 'O' ? 1 : -1;
    p.target = { x: c.x + dir * 4, y: U.clamp(c.y + (p.y - c.y) * 0.4, 1, 24) };
  }

  /* ---------- 防守 ---------- */
  function defense(sim, d) {
    const b = sim.ball;
    if (d.rush && sim.carrierRef === sim.qb) {
      const q = sim.qb;
      d.target = { x: q.x + q.vx * 0.15, y: q.y + q.vy * 0.15 };
      return;
    }
    if (b.status === 'air') {
      if (d.breakBall) d.target = { x: b.toX, y: b.toY };
      return;
    }
    cover(sim, d);
  }

  function cover(sim, d) {
    const L = LV(sim);
    let tx, ty;
    if (d.zone) {
      const z = d.zone;
      let best = null;
      for (const r of sim.eligible) {
        if (r.y < z.y0 || r.y > z.y1 || r.x < sim.los - 1) continue;
        if (!best || r.x > best.x) best = r;
      }
      if (best) { tx = best.x + 1.0; ty = best.y; }
      else { tx = sim.los + z.x; ty = (z.y0 + z.y1) / 2; }
    } else if (d.assign) {
      // 盯人：追的是“看到的”位置。等级越低，看到的位置越滞后，所以变向能甩开他
      const r = d.assign;
      const k = Math.min(1, (YQ.SIM.DT * 2) / Math.max(0.08, L.react));
      d.per.x += (r.x - d.per.x) * k;
      d.per.y += (r.y - d.per.y) * k;
      tx = d.per.x + L.cushion * 0.7;
      ty = d.per.y;
    } else {
      // 游卫：主要守中路（盯最深的人，但往中间收），外侧的纵深路线留给角卫一对一
      let deep = null;
      for (const r of sim.eligible) if (!deep || r.x > deep.x) deep = r;
      if (deep && deep.x > sim.los + 2) { tx = Math.max(deep.x + 3, sim.los + 9); ty = U.clamp(deep.y + (CY - deep.y) * 0.65, 1, 24); }
      else { tx = sim.los + 9; ty = sim.qb.y >= CY ? CY - 3 : CY + 3; }
    }
    // 开球瞬间离开球线不足 7 码的人，球没出手前必须留在自己一侧（x 不小于开球线，L1229-1231）
    if (!sim.released && d.preSnapDist < R.FIELD.rushDist) tx = Math.max(tx, sim.los + 0.45);
    d.target = { x: tx, y: ty };
  }

  // 球出手的瞬间决定谁来抢这个点：盯防的人不一定每次都扑得到球，等级越高越会扑
  function onThrow(sim, to, toX, toY) {
    const L = LV(sim);
    for (const d of sim.defenders()) {
      const dd = U.dist(d.x, d.y, toX, toY);
      const mine = d.assign === to && sim.rng.chance(L.breakBall);
      d.breakBall = dd < 7 && (mine || sim.rng.chance(L.breakBall * (1 - dd / 7) * 0.6));
    }
  }

  /* ---------- 战术选择 ---------- */
  function pickOffenseCall(g, level, rng) {
    const noRun = !!g.noRun;
    const late = g.half === 2 && g.clock < 75 && g.scoreDiff < 0 && !g.ot;
    const w = {};
    const base = { run_mid: 1.4, run_sweep: 1.0, quick_out: 1.6, slants: 1.6, curl: 1.3, cross: 1.3, go_go: late ? 2.6 : 1.0, corner_post: 1.0, wheel: 0.7, trips_levels: 1.0, trips_flood: 0.8, bunch_pop: 0.9 };
    for (const id of Object.keys(base)) w[id] = base[id];
    if (g.scoreDiff > 8 && !late) { w.run_mid *= 2; w.run_sweep *= 1.6; w.go_go *= 0.4; }
    if (g.toGo <= 2) { w.run_mid *= 2; w.slants *= 1.8; w.quick_out *= 1.4; w.go_go *= 0.3; w.corner_post *= 0.4; w.wheel *= 0.3; }
    if (g.toGo >= 8) { w.go_go *= 2; w.cross *= 1.5; w.corner_post *= 1.6; w.trips_levels *= 1.6; w.run_sweep *= 1.3; }
    if (g.down === 4 && g.toGo <= 3) { w.run_mid *= 2.5; w.slants *= 2; }
    if (noRun) for (const id of ['run_mid', 'run_sweep']) w[id] = 0;
    if (noRun) { w.quick_out *= 1.8; w.slants *= 1.8; w.curl *= 1.4; w.go_go *= 0.6; }
    const items = Object.keys(w).map((id) => [id, w[id]]);
    return { cardId: rng.weighted(items), mirror: rng.chance(0.5) };
  }

  function pickDefenseCall(g, level, rng, mem) {
    const L = DEF_LEVELS[level] || DEF_LEVELS[1];
    // bias：球队风格（爱冲传 / 爱区域），赛季对手用；不传就是 1，随机数消耗不变
    const bias = (mem && mem.bias) || {};
    const blitzP = L.blitzW[Math.max(0, Math.min(3, (g.down || 1) - 1))] * (bias.blitz || 1);
    let blitz = rng.chance(blitzP);
    let zone = rng.chance(Math.min(0.85, L.zoneW * (bias.zone || 1)));
    if (g.noRun) blitz = rng.chance(Math.max(blitzP, 0.45));
    if (L.adapt > 0 && mem && mem.n >= 6) {
      const runRate = mem.run / mem.n;
      const shortRate = mem.short / Math.max(1, mem.pass);
      if (runRate > 0.45 && g.toGo <= 4 && rng.chance(L.adapt)) blitz = true;
      if (shortRate > 0.55 && rng.chance(L.adapt)) { zone = true; blitz = rng.chance(0.5); }
    }
    return { id: zone ? (blitz ? 'zone_blitz' : 'zone') : blitz ? 'man_blitz' : 'man' };
  }

  YQ.AI = { DEF_LEVELS, OFF_LEVELS, think, onThrow, pickOffenseCall, pickDefenseCall, bestTarget, bestTargets };
})();
