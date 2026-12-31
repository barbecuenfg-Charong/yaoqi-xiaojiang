/* 腰旗小将 · 教学片段（导演脚本）
 * 一个片段 = 一档 Sim + 一份脚本。脚本按时间（at 秒）或事件（on: 'handoff' | 'throw' | 'catch' …）触发动作，
 * 把局面摆成要教的样子。用于：规则课对比演示、小裁判判罚题、情景挑战的开场说明。
 * 正常比赛不会加载脚本；脚本里指定的犯规动作由 Sim 的规则照常判罚，所以片段里“哨响”的原因就是规则本身。
 *
 * 动作（do）：
 *   stick   摇杆：who 一侧的受控队员按 (mx,my) 方向跑，直到 until 秒或 untilX 位置
 *   aim     受控队员朝 target 跑（每帧重算方向），直到 until
 *   throw   四分卫传给 to（to 省略 = 持球人试图传球，只用来演示“过线后不能传”）
 *   handoff 递球给 to；handoffNear = 靠近到递球距离时才递
 *   act     给队员安排护旗动作：guard / jump / dive
 *   place   立即摆位置（x 可写 'los+8'，y 可写 'same' 保持不变）
 *   pin     把队员钉在某处（AI 队员每帧朝这里走）
 *   contact 防守人扑向 victim（贴到 0.55 码内判非法接触 / 传球干扰）
 *   screen  无球进攻队员站到冲传者与四分卫之间（掩护挡人）
 *   wrongFlag 防守人去拔没拿球的 victim 的旗
 *   toss    防守人拔旗后把旗扔掉
 *   ctrl    切换 who 一侧受控队员为 id
 *   end     结束片段
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});

  function resolve(sim, who) {
    if (!who) return null;
    if (sim.byId[who]) return sim.byId[who];
    const m = /^(CB|LB|NB|S)(\d?)$/.exec(who);
    if (m) {
      const list = sim.defenders().filter((d) => d.job === m[1]);
      return list[Math.max(0, (parseInt(m[2] || '1', 10)) - 1)] || list[0] || null;
    }
    return sim.players.find((p) => p.role === who) || null;
  }
  function num(sim, v, p) {
    if (typeof v === 'function') return v(sim, p);
    if (typeof v === 'string') {
      const m = /^los([+-]?\d*\.?\d*)$/.exec(v);
      if (m) return sim.los + (m[1] ? parseFloat(m[1]) : 0);
    }
    return v;
  }

  function make(clip) {
    const st = { evIdx: 0, done: false };
    const ACTS = clip.acts || [];
    const ctrlOf = (sim, side) => (sim.ctrl[side] ? sim.byId[sim.ctrl[side]] : null);
    const dir = {};

    dir.init = function (sim) {
      sim.clip = clip;
      sim.contactRule = true;
      sim.lockCtrl = true;
      sim.lockD = true;
      const h = clip.human || [];
      sim.human = { O: h.includes('O'), D: h.includes('D') };
      for (const p of sim.players) p.control = sim.human[p.side] ? 'human' : 'ai';
      sim.ctrl.O = sim.human.O ? (resolve(sim, clip.ctrlO) || sim.qb).id : null;
      sim.ctrl.D = sim.human.D ? (resolve(sim, clip.ctrlD) || sim.safety || sim.defenders()[0]).id : null;
      for (const a of ACTS) {
        a._f = false;
        if (a.at === 0) fire(sim, a);
      }
    };

    function fire(sim, a, e) {
      a._f = true;
      const p = resolve(sim, a.who);
      switch (a.do) {
        case 'place': {
          if (!p) return;
          const nx = num(sim, a.x, p);
          if (nx != null) p.x = nx;
          if (a.y != null && a.y !== 'same') p.y = num(sim, a.y, p);
          p.vx = p.vy = 0;
          return;
        }
        case 'act': {
          const id = { guard: 'flag_guarding', jump: 'jumping', dive: 'diving' }[a.act];
          if (p && id) { p.foulAct = id; p.foulActT = 0; }
          return;
        }
        case 'toss': if (p) p.tossFlag = true; return;
        case 'screen': if (p) p.screen = true; return;
        case 'contact': if (p) p.forceContactId = a.victim; return;
        case 'wrongFlag': if (p) p.victimId = a.victim; return;
        case 'ctrl': { const q = resolve(sim, a.id); if (q) sim.ctrl[q.side] = q.id; return; }
        case 'throw': {
          // to: 'best' = 传给此刻最空的接球人（和电脑四分卫同一套打分）
          if (a.to === 'best') {
            const L = YQ.AI.OFF_LEVELS[sim.levels.off] || YQ.AI.OFF_LEVELS[1];
            const list = YQ.AI.bestTargets(sim, sim.qb, L).filter((c) => c.ax - sim.los >= (a.minDepth || -99));
            const bt = list[0];
            if (bt) a = Object.assign({}, a, { to: bt.p.role });
            else return;
          }
          const qb = ctrlOf(sim, 'O');
          if (qb && qb.control === 'human') dir.once = Object.assign({ action: 'throw' }, a.to ? { targetId: resolve(sim, a.to).id } : {});
          else if (sim.qb && sim.carrierRef === sim.qb) sim.qb.want = a.to ? { action: 'throw', targetId: resolve(sim, a.to).id } : { action: 'throw' };
          else if (sim.carrierRef) sim.carrierRef.want = { action: 'throw' };
          return;
        }
        case 'handoff': case 'handoffNear': {
          const c = ctrlOf(sim, 'O');
          const to = resolve(sim, a.to);
          if (a.do === 'handoff') {
            if (c && c.control === 'human' && to) dir.once = { action: 'handoff', targetId: to.id };
            else if (sim.qb) { sim.handoffWanted = true; if (to) sim.qb.want = { action: 'handoff', targetId: to.id }; }
          }
          if (a.do === 'handoffNear') dir.nearHand = to;
          return;
        }
        case 'want': dir.want = true; return; // 持球人一直想传球（演示“过线后不能传”）
        case 'end': sim.dead({ kind: 'clipEnd' }); return;
        default: return; // stick / aim / pin 每帧处理
      }
    }

    dir.tick = function (sim, dt) {
      if (sim.phase !== 'live' || st.done) return;
      for (; st.evIdx < sim.events.length; st.evIdx++) {
        const e = sim.events[st.evIdx];
        for (const a of ACTS) if (a.on && a.on === e.type && !a._f) fire(sim, a, e);
      }
      for (const a of ACTS) if (a.at != null && !a._f && sim.t >= a.at) fire(sim, a);
      if (dir.nearHand && sim.qb) {
        if (U2.dist(sim.qb.x, sim.qb.y, dir.nearHand.x, dir.nearHand.y) <= 1.4) {
          dir.once = { action: 'handoff', targetId: dir.nearHand.id }; dir.nearHand = null;
        }
      }
      const inp = { O: null, D: null };
      for (const a of ACTS) {
        if (!a._f || a.at == null && !a.on) continue;
        if (a.until != null && sim.t > a.until) continue;
        const side = a.who === 'O' || a.who === 'D' ? a.who : null;
        const c = side ? ctrlOf(sim, side) : resolve(sim, a.who);
        if (a.do === 'stick' && side && c) {
          if (a.untilX != null) { const ux = num(sim, a.untilX, c); if ((c.x - ux) * Math.sign(a.mx || 1) >= 0) continue; }
          if (a.untilY != null) { const uy = num(sim, a.untilY, c); if (Math.abs(c.y - uy) < 0.5) continue; }
          inp[side] = Object.assign(inp[side] || { active: false, mx: 0, my: 0 }, { active: true, mx: a.mx, my: a.my });
        } else if (a.do === 'aim' && c) {
          let t = resolve(sim, a.target);
          if (a.target === 'carrier') t = sim.carrierRef;
          if (a.target === 'qb') t = sim.qb;
          if (!t) continue;
          if (a.maxDist != null && U2.dist(c.x, c.y, t.x, t.y) < a.maxDist) continue;
          const dx = t.x - c.x, dy = t.y - c.y, d = Math.hypot(dx, dy) || 1;
          const k = a.speed || 1;
          if (c.control === 'human') inp[c.side] = Object.assign(inp[c.side] || { active: false, mx: 0, my: 0 }, { active: true, mx: (dx / d) * k, my: (dy / d) * k });
          else c.forceTarget = { x: t.x, y: t.y };
        } else if (a.do === 'pin' && c) {
          c.forceTarget = { x: num(sim, a.x, c), y: a.y === 'same' || a.y == null ? c.y : num(sim, a.y, c) };
          if (a.now) { c.x = c.forceTarget.x; c.y = c.forceTarget.y; }
        } else if ((a.do === 'contact' || a.do === 'wrongFlag') && c) {
          const v = sim.byId[a.victim];
          if (v) c.forceTarget = { x: v.x, y: v.y };
        } else if (a.do === 'screen' && c) {
          // 站到冲传者的必经之路：开球线前 dx 码、与四分卫同一条横向线上
          c.forceTarget = { x: sim.los + (a.dx == null ? 2.0 : a.dx), y: sim.qb.y };
        }
      }
      if (dir.want && sim.carrierRef && sim.carrierRef.control === 'human') {
        const s = sim.carrierRef.side;
        inp[s] = Object.assign(inp[s] || { active: false, mx: 0, my: 0 }, { action: 'throw' });
      }
      if (dir.once) { inp.O = Object.assign(inp.O || { active: false, mx: 0, my: 0 }, dir.once); dir.once = null; }
      sim.inputs = inp;
    };

    // 开球前的“小动作”演示：把队员挪到位后开球（越位）或直接鸣哨（假启动等）
    dir.preSnap = function (sim) {
      for (const a of clip.pre || []) {
        const p = resolve(sim, a.who);
        if (!p) continue;
        p.x = num(sim, a.x, p); if (a.y != null && a.y !== 'same') p.y = num(sim, a.y, p);
      }
      if (clip.preFoul) {
        sim.phase = 'live';
        sim.emit('snap');
        const p = clip.preTeam === 'O' ? sim.qb : sim.defenders()[0];
        sim.raise(clip.preFoul, clip.preTeam || 'D', clip.preFoul === 'offside' ? p.x : sim.los, { timing: 'preSnap' });
      } else sim.snap();
    };
    return dir;
  }

  const U2 = { dist: (x0, y0, x1, y1) => Math.hypot(x1 - x0, y1 - y0) };

  // 跑完一个片段（测试和“换你判”自动演示用）：返回 {foul|null, kind, t, events}
  YQ.Clips = {
    make,
    resolve,
    run(clip, seed) {
      const sim = new YQ.Sim(seed == null ? 11 : seed);
      const dir = make(clip);
      sim.setup({ los: clip.los == null ? 25 : clip.los, offCall: { cardId: clip.card, mirror: !!clip.mirror }, defCall: { id: clip.def || 'man' }, human: { O: false, D: false }, levels: Object.assign({ def: 2, off: 2 }, clip.levels), director: dir });
      if (clip.pre) dir.preSnap(sim); else sim.snap();
      let guard = 0;
      while (sim.phase === 'live' && guard++ < 60 * 12) sim.tick();
      const dead = sim.deadFouls && sim.deadFouls[0] ? sim.deadFouls[0].id : null;
      return { foul: sim.result && sim.result.foul || null, dead, kind: sim.result && sim.result.kind, t: sim.t, events: sim.events, sim };
    },
    // 对照测试断言：expect = 'foul:<id>' | 'dead:<id>' | 'kind:<结果>' | 'none'
    check(clip, seed) {
      const r = YQ.Clips.run(clip, seed);
      const e = clip.expect || 'none';
      if (e === 'none') return !r.foul && !r.dead;
      if (e.startsWith('foul:')) return r.foul === e.slice(5);
      if (e.startsWith('dead:')) return r.dead === e.slice(5) && r.foul == null;
      if (e.startsWith('kind:')) return r.foul == null && r.dead == null && r.kind === e.slice(5);
      return false;
    },
  };
})();
