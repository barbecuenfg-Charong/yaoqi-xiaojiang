/* 腰旗小将 · 回放 / 教学片段播放器
 * 两种素材：
 *   片段（clip）：现场用 Sim + 导演脚本演一遍，可以循环（规则课、小裁判题）。
 *   历史（meta）：比赛里刚打完的一档（Sim.record 的历史帧），用于裁判时刻回放、复盘重演。
 * 画面复用 Renderer；哨响前自动放慢，哨响处冻结并亮出“哨响”标签。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});
  const U = YQ.Util;
  const DT = YQ.SIM.DT;

  // 把刚结束的一档打包成可回放的素材
  YQ.metaFromSim = function (sim, opt) {
    opt = opt || {};
    const evs = sim.events.map((e) => Object.assign({}, e));
    const foul = sim.fouls && sim.fouls[0];
    let foulSpot = null;
    if (foul) {
      const row = sim.history[sim.history.length - 1];
      let best = null, bd = 99;
      if (row) {
        const n = sim.players.length;
        for (let i = 0; i < n; i++) {
          const x = row[4 + i * 5], y = row[5 + i * 5];
          const d = Math.abs(x - foul.spotX) + Math.abs(y - (opt.foulY != null ? opt.foulY : YQ.SIM.CY)) * 0.2;
          if (d < bd) { bd = d; best = { x: foul.spotX, y }; }
        }
      } else {
        // 开球前就吹了：还没有任何一帧，标在犯规队员站的位置
        const who = sim.players.find((q) => q.id === foul.offender || q.id === foul.player);
        best = { x: foul.spotX, y: who ? who.y : (opt.foulY != null ? opt.foulY : YQ.SIM.CY) };
      }
      foulSpot = best;
    }
    return {
      players: sim.players.map((p) => ({ id: p.id, side: p.side, role: p.role, num: p.num, girl: p.girl, skin: p.skin, rush: !!p.rush })),
      los: sim.los, toGoX: sim.toGoX, noRun: sim.noRun, isTry: sim.isTry, history: sim.history.slice(),
      events: evs, foulT: foul ? foul.t : null, foulId: foul ? foul.id : null, foulSpot, duration: sim.t,
    };
  };

  class ClipPlayer {
    constructor(canvas, opt) {
      this.canvas = canvas;
      this.opt = Object.assign({ colO: '#ff7a1a', colD: '#2f6fed', nameO: '进攻', nameD: '防守', loop: false, seed: 7, speed: 1, sound: true, showClock: true }, opt || {});
      this.renderer = new YQ.Renderer(canvas);
      this.renderer.follow = true; // 镜头跟着球 / 犯规点走，看得清人
      this.renderer.fitYards = 17; this.renderer.zoomMax = 3; // 画面高度只看 17 码宽：人大，动作看得清
      this.t = 0; this.acc = 0; this.idx = 0; this.playing = true; this.raf = 0; this.last = 0;
      this.mode = null; this.hold = 0; this.whistle = false; this.restarts = 0;
      this.onEvent = null; this.onEnd = null;
      this.badge = null;
      this.loopEl = null;
    }

    setBadge(el) { this.badge = el; }
    showWhistle(on, text) {
      this.whistle = on;
      if (this.badge) { this.badge.style.display = on ? 'flex' : 'none'; this.badge.lastChild.textContent = text || '哨响！'; }
    }

    /* ---------- 载入 ---------- */
    loadClip(clip, opts) {
      this.mode = 'clip'; this.clip = clip; this.t = 0; this.hold = 0; this.restarts = 0; this.pre = 0;
      if (opts) Object.assign(this.opt, opts);
      this.build();
      this.showWhistle(false);
      this.start();
      return this;
    }
    build() {
      const clip = this.clip;
      this.dir = YQ.Clips.make(clip);
      this.sim = new YQ.Sim(this.opt.seed);
      this.sim.setup({ los: clip.los == null ? 25 : clip.los, offCall: { cardId: clip.card, mirror: !!clip.mirror }, defCall: { id: clip.def || 'man' }, human: {}, levels: Object.assign({ def: 2, off: 2 }, clip.levels), director: this.dir });
      this.sim.contactRule = true;
      this.sim.on((e) => this.event(e));
      this.evIdx = 0;
      this.preFrom = null;
      if (clip.pre) {
        // 开球前的小动作：从原位置平滑挪到脚本位置，再开球
        this.preFrom = clip.pre.map((a) => {
          const p = YQ.Clips.resolve(this.sim, a.who);
          const m = /^los([+-]?\d*\.?\d*)$/.exec(String(a.x));
          return { p, x: p.x, y: p.y, tx: m ? this.sim.los + (m[1] ? parseFloat(m[1]) : 0) : a.x };
        });
      }
      this.snapped = false;
    }
    loadHistory(meta, opts) {
      this.mode = 'history'; this.meta = meta; this.t = 0; this.idx = 0; this.hold = 0; this.restarts = 0; this.whistle = false; this.snapT = 0;
      if (opts) Object.assign(this.opt, opts);
      this.snapAt = meta.events.find((e) => e.type === 'snap');
      this.showWhistle(false);
      this.start();
      return this;
    }
    restart() {
      this.restarts++;
      if (this.mode === 'clip') { this.build(); this.spot = null; } else { this.t = 0; this.idx = 0; }
      this.evIdx = 0;
      this.hold = 0; this.playing = true; this.showWhistle(false);
    }

    start() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); } }
    stop() { this.playing = false; }
    destroy() { cancelAnimationFrame(this.raf); this.raf = 0; }
    frame = (now) => {
      this.raf = requestAnimationFrame(this.frame);
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.step(dt);
    };
    resize() { this.renderer.resize(); }

    event(e) {
      const S = this.opt.sound ? YQ.sfx : () => {};
      const pops = [];
      switch (e.type) {
        case 'throw': S('throw'); break;
        case 'catch': S('catch'); if (this.renderer.cam.s) this.renderer.ring(e.x, e.y, '#fff'); break;
        case 'drop': S('drop'); break;
        case 'flagPull': S('rip'); S('thud'); this.renderer.impact(e.x, e.y, e.illegal ? '#ff5a5f' : '#ffd23f', { flags: !e.illegal }); this.renderer.kickShake(8, 0.24); this.renderer.pop(e.x, e.y, e.illegal ? '拔错旗！' : '拔旗！', e.illegal ? '#ff5a5f' : '#ffd23f', true); break;
        case 'interception': S('int'); S('thud', 0.8); this.renderer.impact(e.x, e.y, '#6fd6ff', { flags: false }); this.renderer.kickShake(7, 0.25); this.renderer.pop(e.x, e.y, '抄截！', '#6fd6ff', true); break;
        case 'touchdown': S('td'); S('crowd'); this.renderer.confetti(60); this.renderer.celebrateStart(); this.renderer.kickShake(9, 0.32); this.renderer.flashNow('#fff'); break;
        case 'foul': S('whistle', true); this.renderer.kickShake(7, 0.28); break;
        case 'handoff': break;
        default: break;
      }
      if (this.onEvent) this.onEvent(e);
    }

    /* ---------- 每帧 ---------- */
    step(dt) {
      const R = this.renderer;
      R.resize();
      R.step(dt);
      let view = null;
      if (this.mode === 'clip') {
        const sim = this.sim;
        if (this.preFrom && !this.snapped) {
          this.pre = Math.min(1, this.pre + dt / YQ.LEARN.PRE_SECONDS);
          const k = this.pre < 0.5 ? 2 * this.pre * this.pre : 1 - Math.pow(-2 * this.pre + 2, 2) / 2;
          for (const pf of this.preFrom) { pf.p.x = U.lerp(pf.x, pf.tx, k); pf.p.y = pf.y; }
          if (this.pre >= 1) { this.snapped = true; this.dir.preSnap(sim); }
        } else if (!this.snapped) { this.snapped = true; sim.snap(); }
        else if (this.playing && sim.phase === 'live') {
          this.acc += dt * this.opt.speed;
          let guard = 0;
          while (this.acc >= DT && sim.phase === 'live' && guard++ < 8) { sim.tick(); this.acc -= DT; }
        } else if (sim.phase !== 'live') {
          this.hold += dt;
          if (!this.whistle && (sim.result.kind === 'foul' || sim.deadFouls.length)) this.showWhistle(true);
          if (this.opt.loop && this.hold > 1.6) { this.restart(); return; }
          if (!this.opt.loop && this.hold > 3.4 && this.restarts < 2) { this.restart(); return; }
        }
        view = YQ.viewFromSim(sim);
        this.focus = (this.clip.los == null ? 25 : this.clip.los) + 4;
        if (sim.phase === 'dead' && !this.spot && (sim.fouls.length || sim.deadFouls.length)) this.spot = YQ.metaFromSim(sim).foulSpot;
      } else {
        const m = this.meta;
        if (this.playing) {
          let sp = this.opt.speed;
          if (m.foulT != null && this.t > m.foulT - 1.1 && this.t < m.foulT) sp *= 0.3;
          if (m.foulT != null && this.t >= m.foulT) { this.t = m.foulT; this.playing = false; this.showWhistle(true); }
          else this.t = Math.min(m.duration, this.t + dt * sp);
        } else {
          this.hold += dt;
          if (this.opt.loop && this.hold > 1.8) { this.restart(); return; }
        }
        const h = m.history;
        while (this.idx < h.length - 1 && h[this.idx + 1][0] <= this.t) this.idx++;
        while (this.idx > 0 && h[this.idx][0] > this.t) this.idx--;
        view = YQ.viewFromFrame(m, h[this.idx]);
        this.focus = m.foulSpot && this.t >= (m.foulT || 0) ? m.foulSpot.x : view.ball.x;
        // 回放里的音效与字幕按时间触发
        for (; this.evIdx < m.events.length && m.events[this.evIdx].t <= this.t; this.evIdx++) {
          const e = m.events[this.evIdx];
          if (e.type !== 'snap' && e.type !== 'deadBall' && e.type !== 'arrive') this.event(e);
        }
      }
      R.camera(this.focus == null ? 25 : this.focus);
      const sim = this.sim;
      const opt = {
        colO: this.opt.colO, colD: this.opt.colD, nameO: this.opt.nameO, nameD: this.opt.nameD,
        showClock: this.opt.showClock, showRoutes: false,
      };
      opt.showRush = this.mode === 'clip' ? !sim.released && sim.phase === 'live' || !this.snapped
        : !this.meta.events.some((e) => (e.type === 'throw' || e.type === 'handoff') && e.t <= this.t);
      if (this.mode === 'history' && this.meta.foulSpot && this.t >= (this.meta.foulT || 0)) opt.marks = [this.meta.foulSpot];
      if (this.mode === 'clip' && this.spot && sim.phase === 'dead') opt.marks = [this.spot];
      R.draw(view, opt);
    }
  }

  YQ.ClipPlayer = ClipPlayer;
})();
