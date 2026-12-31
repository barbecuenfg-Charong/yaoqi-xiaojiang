/* 腰旗小将 · 表现层纯函数（操作感与力量感）
 * 全部纯计算、无 DOM 依赖：摇杆力度、震屏包络、演出时间流速、传球蓄力弧线、粒子初值、找接球人。
 * 规则与引擎不动；画面与声音负责把“出手、接住、拔旗、达阵”演出来。
 * 尊重 prefers-reduced-motion 与设置里的“慢动作”开关。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});
  const U = YQ.Util;

  function prefersReduced() {
    try { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (err) { return false; }
  }

  // 摇杆力度：返回 { power: 0..1, nx, ny, angle }
  function powerInfo(mx, my, maxLen) {
    const L = maxLen || 58;
    const d = Math.hypot(mx || 0, my || 0);
    if (d < 1e-6) return { power: 0, nx: 0, ny: 0, angle: 0 };
    const power = U.clamp(d / L, 0, 1);
    return { power, nx: (mx / d) * power, ny: (my / d) * power, angle: Math.atan2(my, mx) };
  }

  // 震屏包络：线性平方衰减，末段归零；结果不超过 amp
  function shakeAmp(t, dur, amp) {
    if (!(dur > 0) || t < 0 || t >= dur) return 0;
    const k = 1 - t / dur;
    return amp * k * k;
  }
  // 震屏位移：由时间决定（同一时刻截图/回放不闪不同位置）；reduced motion 恒为 0
  function shakeOffset(t, dur, amp, reduced) {
    const a = reduced ? 0 : shakeAmp(t, dur, amp);
    if (a <= 0) return { x: 0, y: 0 };
    const p = t * 95;
    return { x: Math.sin(p * 1.13 + 0.7) * a, y: Math.cos(p * 1.47) * a * 0.75 };
  }

  // 演出时间流速：濒临拔旗慢镜（原有）、拔旗冲击短慢镜、达阵庆祝慢镜；开关关闭或 reduced motion 时一律原速
  function dramaRate(opts) {
    if (!opts || !opts.slowMo || opts.reduced) return 1;
    if ((opts.celebrateTimer || 0) > 0.35) return 0.36;
    if ((opts.hitTimer || 0) > 0) return 0.34;
    if (opts.pullThreat) return 0.55;
    return 1;
  }

  // 传球蓄力弧线：屏幕坐标，从 (x0,y0) 到 (x1,y1)，中点向上拱起（弧线高度随距离增长）
  function aimCurve(x0, y0, x1, y1, steps) {
    const n = Math.max(2, steps || 12);
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const lift = Math.min(70, dist * 0.18);
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      pts.push({ x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k - lift * 4 * k * (1 - k) });
    }
    return pts;
  }

  // 粒子爆发：确定性（mulberry32）；kind='spark' 火花短线 / 'flag' 腰旗布条 / 'turf' 草屑
  function burstItems(x, y, n, seed, opt) {
    opt = opt || {};
    const rnd = U.mulberry32(seed == null ? 7 : seed);
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + (rnd() - 0.5) * 0.5;
      const sp = (opt.speed || 260) * (0.45 + rnd() * 0.85);
      let kind = 'spark';
      if (opt.flags) kind = i % 3 === 0 ? 'flag' : i % 5 === 0 ? 'turf' : 'spark';
      out.push({
        kind, x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (kind === 'flag' ? 70 : 30),
        size: kind === 'flag' ? 14 + rnd() * 7 : kind === 'turf' ? 6 + rnd() * 4 : 7 + rnd() * 8,
        rot: rnd() * Math.PI * 2,
        vr: (rnd() - 0.5) * 18,
        grav: kind === 'flag' ? 520 : kind === 'turf' ? 700 : 260,
        drag: kind === 'flag' ? 2.4 : 1.2,
      });
    }
    return out;
  }

  // 找点击/悬停附近的进攻方接球人（排除持球人与已出界者）
  function nearestReceiver(players, carrierId, fx, fy, reach) {
    let best = null, bd = reach;
    for (const p of players) {
      if (!p || p.side !== 'O' || p.id === carrierId || p.out) continue;
      const d = U.dist(p.x, p.y, fx, fy);
      if (d <= bd) { bd = d; best = p; }
    }
    return best;
  }

  // 固定传球键位：按角色固定顺序映射 1–4（不按实时 x/y 位置排序，跑位交叉后键位永不变）
  const SLOT_ORDER = { WR1: 0, WR2: 1, WR3: 2, RB: 3, C: 4 };
  function receiverSlots(players) {
    return (players || [])
      .filter((p) => p && p.side === 'O' && p.role !== 'QB')
      .slice()
      .sort((a, b) => (SLOT_ORDER[a.role] != null ? SLOT_ORDER[a.role] : 9) - (SLOT_ORDER[b.role] != null ? SLOT_ORDER[b.role] : 9) || a.num - b.num)
      .slice(0, 4)
      .map((p, i) => ({ id: p.id, key: String(i + 1), role: p.role, num: p.num, ref: p }));
  }

  const SPEED_STEPS = [0.5, 0.75, 1, 1.25, 1.5];
  function speedLabel(v) { return String(Number(Number(v).toFixed(2))) + 'x'; }

  // 传球松手选人（键鼠/触屏共用）：位移不超过容差传「按下的人」；滑到另一队友传队友；滑到空地取消（返回 null）
  const PASS_SLIP_PX = 24;
  function resolvePassTarget(players, carrierId, pressedId, endFx, endFy, dragPx, reachYards, slipPx) {
    const slip = slipPx == null ? PASS_SLIP_PX : slipPx;
    if (dragPx <= slip && pressedId) {
      const p = (players || []).find((q) => q && q.id === pressedId && q.id !== carrierId && !q.out);
      if (p) return p;
    }
    return nearestReceiver(players, carrierId, endFx, endFy, reachYards);
  }

  // 自动直塞选人：排除当前持球人与已出界者（不给 QB 专属限制，横传后持球人也能用），在空当与纵深间权衡
  function bestLeadTarget(players, carrierId, defenders) {
    const carrier = (players || []).find((q) => q && q.id === carrierId);
    const ds = (defenders || []).filter((d) => d && !d.out);
    const baseX = carrier ? carrier.x : 0;
    let best = null, bestSc = -99;
    for (const p of players || []) {
      if (!p || p.side !== 'O' || p.out || p.id === carrierId || p.role === 'QB') continue;
      let nd = 99;
      for (const d of ds) nd = Math.min(nd, U.dist(d.x, d.y, p.x, p.y));
      const sc = nd + (p.x - baseX) * 0.12;
      if (sc > bestSc) { bestSc = sc; best = p; }
    }
    return best;
  }

  // 右下快捷传球按钮项：接球手键位 1–4；非 QB 持球时附带「回传 QB」（对应键盘 5），且排除当前持球人自己
  function passMenuTargets(players, carrierId) {
    const items = receiverSlots(players)
      .filter((s) => s.id !== carrierId)
      .map((s) => ({ id: s.id, key: s.key, role: s.role, num: s.num, isQB: false }));
    if (carrierId) {
      const carrier = (players || []).find((q) => q && q.id === carrierId);
      const qb = (players || []).find((q) => q && q.side === 'O' && q.role === 'QB' && !q.out);
      if (carrier && carrier.role !== 'QB' && qb) items.push({ id: qb.id, key: 'QB', role: 'QB', num: qb.num, isQB: true });
    }
    return items;
  }

  // 当前界面文案偏向触屏还是键鼠：最近一次真实输入优先，否则看指针粗细
  function preferTouchUI(lastInput, coarse, fine) {
    if (lastInput === 'touch') return true;
    if (lastInput === 'mouse' || lastInput === 'keyboard') return false;
    return !!coarse && !fine;
  }
  YQ.noteInputType = function (type) {
    if (type === 'touch') YQ._lastInputType = 'touch';
    else if (type === 'mouse' || type === 'pen') YQ._lastInputType = 'mouse';
    else if (type === 'keyboard') YQ._lastInputType = 'keyboard';
  };
  YQ.touchUI = function () {
    let coarse = false, fine = true;
    try {
      if (typeof root.matchMedia === 'function') {
        coarse = root.matchMedia('(pointer: coarse)').matches;
        fine = root.matchMedia('(pointer: fine)').matches;
      }
    } catch (err) { coarse = false; fine = true; }
    return preferTouchUI(YQ._lastInputType || null, coarse, fine);
  };

  YQ.FX = { powerInfo, shakeAmp, shakeOffset, dramaRate, aimCurve, burstItems, nearestReceiver, receiverSlots, prefersReduced, SPEED_STEPS, speedLabel, resolvePassTarget, bestLeadTarget, passMenuTargets, PASS_SLIP_PX, preferTouchUI };
})();
