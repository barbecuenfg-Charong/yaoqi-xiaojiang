/* 腰旗小将 · 一整场比赛：档数、时钟、得分、附加分、加时、判罚执行
 * 流程：beginDown（收集战术）→ snap → update 驱动 Sim → endDown（结算）→ playEnd 事件
 *      → 界面调 proceed() 进入下一档。需要人来选的时刻停在 preSnap / tryOffer / otChoice / refMoment。
 * 规则依据行号见 js/core/rules.js 及各函数注释（指 reference/raw/ifaf/ifaf_b.txt）。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});
  const U = YQ.Util, R = YQ.RULES, P = YQ.PLAYS;
  const other = (s) => (s === 'A' ? 'B' : 'A');

  const emptyStats = () => ({ plays: 0, passAtt: 0, passComp: 0, passYds: 0, runPlays: 0, runYds: 0, td: 0, pat: 0, defTd6: 0, defPatPts: 0, safety: 0, ints: 0, pulls: 0, fouls: 0, firstDowns: 0, fourthConv: 0, fourthAtt: 0, sacks: 0 });

  class Match {
    constructor(cfg) {
      cfg = cfg || {};
      this.cfg = Object.assign({ seed: 7, packId: 'u10', clockScale: 0, huddleSeconds: 15, ot: true, timeScale: 1, levels: { def: 2, off: 2 }, teaching: {}, realPlayClock: false, maxPlays: 900, trySeconds: 25 }, cfg);
      if (!this.cfg.levels) this.cfg.levels = { def: 2, off: 2 };
      this.pack = R.PACKS[this.cfg.packId] || R.PACKS.u10;
      if (!this.cfg.clockScale) this.cfg.clockScale = this.pack.clockScale;
      if (cfg.halfMinutes) this.pack = Object.assign({}, this.pack, { halfMinutes: cfg.halfMinutes }); // 教学局、每日挑战用短半场
      this.rng = U.makeRng(this.cfg.seed);
      this.listeners = [];
      this.playNo = 0;
      this.records = [];
      this.calls = {};
      this.mem = { run: 0, pass: 0, short: 0, n: 0 };
      // 对手球队风格（赛季用）：{blitz: 1.6, zone: 0.5} 之类；只在对手防守时生效
      this.defBias = Object.assign({ blitz: 1, zone: 1 }, cfg.defBias || {});
      this.teams = {
        A: Object.assign({ name: '我队', abbr: '我', color: '#ff7a1a', color2: '#fff1dc' }, cfg.teamA || {}),
        B: Object.assign({ name: '对手', abbr: '对', color: '#2f6fed', color2: '#e3ecfd' }, cfg.teamB || {}),
      };
      this.ctl = Object.assign({ A: 'ai', B: 'ai' }, cfg.ctl || {});
      const T = this.pack.timeouts;
      this.g = {
        half: 1, clock: this.pack.halfMinutes * 60, scores: { A: 0, B: 0 }, off: cfg.firstOff || 'A', down: 1, toGo: 20,
        yardline: R.FIELD.startYard, lineToGain: 25, midTaken: false, timeouts: { A: [T, T], B: [T, T] }, phase: 'idle',
        isTry: false, tryValue: 0, ot: null, clockStopped: true, notified: false, runningClock: false, extend: false,
        playClock: R.FIELD.playClock,
      };
      this.stats = { A: emptyStats(), B: emptyStats() };
      this.humanInput = { O: null, D: null };
      this.clockRunning = false;
      this.clockEvent = null;
      this.nextAction = null;
      this.pendingPenalty = null;
      this.rec = null; this.sim = null; this.lastSim = null;
      this.refCount = 0;
      this.acc = 0;
      this.afterRef = null;
      if (cfg.startState) this.applyStart(cfg.startState);
    }

    on(fn) { this.listeners.push(fn); }
    emit(type, data) { for (const f of this.listeners) f(Object.assign({ type }, data || {})); }

    // 防守方是电脑时的选战术依据：习惯记忆 + 球队风格（玩家自己防守时不带风格，保持纯等级难度）
    defMemo(def) {
      return this.ctl[def] === 'ai' ? Object.assign({}, this.mem, { bias: this.defBias }) : Object.assign({}, this.mem, { bias: null });
    }

    /* ---------- 控制方式 ---------- */
    isManual(side) { return this.ctl[side] === 'human' || this.ctl[side] === 'p2'; }
    // 操作队员的只有 'human'；'p2'（同屏双人的防守方）和 'coach' 只选战术，队员由电脑执行
    controls(side) { return this.ctl[side] === 'human'; }
    wantsPick(side) { return this.isManual(side) || this.ctl[side] === 'coach'; }
    setInput(side, inp) {
      this.humanInput[side] = inp ? { active: !!inp.active, mx: inp.mx || 0, my: inp.my || 0 } : null;
      if (inp && inp.action) this.queueAction(side, { action: inp.action, targetId: inp.targetId, lead: !!inp.lead });
    }
    queueAction(side, act) {
      if (!this.sim || this.g.phase !== 'live' || this.sim.phase !== 'live') return false;
      return this.sim.queueCmd(side, act);
    }

    applyStart(s) {
      const g = this.g;
      if (s.half) g.half = s.half;
      if (s.clock != null) g.clock = s.clock;
      if (s.scores) { g.scores.A = s.scores.A || 0; g.scores.B = s.scores.B || 0; }
      if (s.off) g.off = s.off;
      if (s.down) g.down = s.down;
      if (s.yardline != null) g.yardline = s.yardline;
      if (s.lineToGain != null) { g.lineToGain = s.lineToGain; g.midTaken = s.lineToGain === 50; }
      if (s.isTry) { g.isTry = true; g.tryValue = s.tryValue || 1; g.lineToGain = 50; g.midTaken = true; g.down = 1; }
      if (s.timeouts) for (const k of ['A', 'B']) if (s.timeouts[k] != null) g.timeouts[k] = [s.timeouts[k], s.timeouts[k]];
      g.notified = g.clock <= 120;
    }

    start() {
      this.firstOff = this.g.off;
      this.emit('start', this.view());
      // 普通比赛从本方 5 码线开始；情景挑战沿用起始状态里的档数和位置
      if (!this.cfg.startState) this.newSeries(this.g.off, R.FIELD.startYard, 'start');
      this.beginDown();
    }

    view() {
      const g = this.g;
      return {
        half: g.half, clock: g.clock, scores: Object.assign({}, g.scores), off: g.off, down: g.down, toGo: g.toGo, yardline: g.yardline,
        lineToGain: g.lineToGain, isTry: g.isTry, tryValue: g.tryValue, ot: g.ot ? { period: g.ot.period, idx: g.ot.idx, order: g.ot.order && g.ot.order.slice() } : null,
        timeouts: { A: g.timeouts.A.slice(), B: g.timeouts.B.slice() }, phase: g.phase, playClock: g.playClock,
        teams: { A: this.teams.A, B: this.teams.B }, pack: this.pack,
      };
    }

    callInfo(side) {
      const g = this.g;
      const isOff = g.off === side;
      const diff = g.scores[side] - g.scores[other(side)];
      return {
        down: g.down, toGo: Math.max(0, g.lineToGain - g.yardline), yardline: g.yardline, noRun: g.yardline >= R.FIELD.length - R.FIELD.noRun,
        scoreDiff: isOff ? diff : -diff, clock: g.clock, half: g.half, ot: !!g.ot, isOff,
      };
    }

    /* ---------- 一档球 ---------- */

    beginDown() {
      const g = this.g;
      if (this.playNo >= this.cfg.maxPlays) return this.endGame();
      g.phase = 'preSnap';
      this.calls = {};
      this.nextAction = null;
      this.pendingPenalty = null;
      g.toGo = Math.max(0, g.lineToGain - g.yardline);
      g.playClock = R.FIELD.playClock;
      const off = g.off, def = other(off);
      this.emit('preSnap', {
        off, down: g.down, toGo: g.toGo, yardline: g.yardline, lineToGain: g.lineToGain, isTry: g.isTry, tryValue: g.tryValue,
        noRun: g.yardline >= R.FIELD.length - R.FIELD.noRun, needO: this.wantsPick(off), needD: this.wantsPick(def),
        timeoutsLeft: g.timeouts[off][g.half - 1], view: this.view(),
      });
      if (!this.wantsPick(off)) this.calls.O = YQ.AI.pickOffenseCall(this.callInfo(off), this.cfg.levels.off, this.rng);
      if (!this.wantsPick(def)) this.calls.D = YQ.AI.pickDefenseCall(this.callInfo(def), this.cfg.levels.def, this.rng, this.defMemo(def));
      if (this.calls.O && this.calls.D) this.snap();
    }

    submitCall(sideKey, call) {
      if (this.g.phase !== 'preSnap' || this.calls[sideKey]) return false;
      if (sideKey === 'O' && !P.cardById[call.cardId]) return false;
      if (sideKey === 'D' && !P.defById[call.id]) return false;
      this.calls[sideKey] = Object.assign({}, call);
      if (this.calls.O && this.calls.D) this.snap();
      return true;
    }

    snap() {
      const g = this.g;
      const off = g.off, def = other(off);
      const sim = new YQ.Sim(U.hashStr(this.cfg.seed + ':sim:' + this.playNo + 1));
      sim.setup({
        los: g.yardline, toGoX: g.lineToGain, offCall: this.calls.O, defCall: this.calls.D,
        human: { O: this.controls(off), D: this.controls(def) }, levels: { def: this.cfg.levels.def, off: this.cfg.levels.off }, isTry: g.isTry,
      });
      sim.contactRule = true;
      sim.on((e) => this.emit('sim', e));
      this.sim = sim;
      this.playNo++;
      this.rec = {
        n: this.playNo, half: g.half, clock: g.clock, down: g.down, toGo: g.toGo, yardline: g.yardline, toGoX: g.lineToGain, off,
        offCall: Object.assign({}, this.calls.O), defCall: Object.assign({}, this.calls.D), isTry: g.isTry, fouls: [], result: null,
        cardType: P.cardById[this.calls.O.cardId].type,
      };
      // 比赛时钟在开球时启动（停表只管死球那段时间）；附加分和加时不走表
      this.clockRunning = !g.isTry && !g.ot && g.clock > 0;
      g.clockStopped = false;
      this.clockEvent = null;
      if (this.cfg.snapDelay > 0) g.phase = 'set'; // 先让双方列队站好
      this.emit('snapReady', { off, offCall: this.calls.O, defCall: this.calls.D });
      if (g.phase === 'set') { g.setTimer = this.cfg.snapDelay; return; }
      g.phase = 'live';
      sim.snap();
      if (sim.phase === 'dead') this.endDown();
    }

    // 列队结束，真正开球
    doSnap() {
      const g = this.g;
      if (g.phase !== 'set' || !this.sim) return;
      g.phase = 'live';
      g.setTimer = 0;
      this.sim.snap();
      if (this.sim.phase === 'dead') this.endDown();
    }

    update(dt) {
      const g = this.g;
      if (g.phase === 'preSnap' && this.cfg.realPlayClock && !g.ot && (this.wantsPick(g.off) || this.wantsPick(other(g.off)))) {
        g.playClock -= dt;
        if (g.playClock <= 0) this.preSnapFoul('delay_of_game', 'O');
        return;
      }
      if (g.phase === 'set') { g.setTimer -= dt; if (g.setTimer <= 0) this.doSnap(); return; }
      if (g.phase !== 'live' || !this.sim) return;
      this.sim.inputs = this.humanInput;
      this.acc += Math.min(dt, 0.1) * this.cfg.timeScale;
      let guard = 0;
      while (this.acc >= YQ.SIM.DT && this.sim.phase === 'live' && guard++ < 12) {
        this.sim.tick();
        if (this.clockRunning) g.clock = Math.max(0, g.clock - YQ.SIM.DT * this.cfg.clockScale);
        this.acc -= YQ.SIM.DT;
      }
      if (guard >= 12) this.acc = 0;
      if (this.sim.phase === 'dead') this.endDown();
    }

    endDown() {
      const g = this.g, r = this.sim.result;
      g.phase = 'dead';
      this.clockRunning = false;
      this.lastSim = this.sim;
      this.rec.result = { kind: r.kind, x: r.x, y: r.y, team: r.team, puller: r.puller || null, backward: !!r.backward };
      this.nextAction = null;
      if (r.kind === 'foul') { this.resolveFoul(r); return; }
      this.resolvePlay(r);
      for (const f of this.sim.deadFouls) this.enforceDeadFoul(f);
      this.finishPlay();
    }

    // 普通死球（非犯规）
    resolvePlay(r) {
      const g = this.g;
      const off = g.off, def = other(off);
      this.countMem(r);
      if (g.isTry) return this.resolveTry(r);
      switch (r.kind) {
        case 'touchdown': {
          const scorer = r.team === 'O' ? off : def;
          if (g.ot && g.ot.idx === 0 && scorer !== off) { // 加时第一个系列里防守得分：加时结束（L1166-1167）
            this.addScore(scorer, 6, 'td');
            this.nextAction = { type: 'end' };
            break;
          }
          this.addScore(scorer, 6, r.team === 'O' ? 'td' : 'defTd');
          this.clockEvent = 'score';
          this.nextAction = { type: 'tryChoice', team: scorer };
          break;
        }
        case 'safety': {
          const victim = r.team === 'O' ? off : def;
          const scorer = other(victim);
          this.addScore(scorer, 2, 'safety');
          // 得分方在本方 5 码线开球（L1370-1371）
          this.nextAction = { type: 'newSeries', off: scorer, yardline: R.FIELD.startYard, reason: 'safety', turnover: true };
          break;
        }
        case 'touchback':
          this.nextAction = { type: 'newSeries', off: def, yardline: R.FIELD.startYard, reason: 'touchback', turnover: true };
          break;
        case 'incomplete':
          // 向前传未完成在开球线；横传未完成在最后持球点（可能比开球线后很多）
          this.nextAction = { type: 'down', spot: r.backward ? U.clamp(r.x, 0.5, R.FIELD.length - 0.1) : g.yardline, advance: true, reason: 'incomplete' };
          this.clockEvent = 'incomplete';
          break;
        case 'flagPull':
        case 'outOfBounds': {
          if (r.team === 'O') {
            this.nextAction = { type: 'down', spot: Math.min(r.x, R.FIELD.length - 0.1), advance: true, reason: r.kind };
          } else {
            // 抄截回攻被按死：原防守方在死球点开始新一轮（L1084）
            this.nextAction = { type: 'newSeries', off: def, yardline: U.clamp(R.FIELD.length - r.x, 0.5, 49.5), reason: 'interception', turnover: true };
          }
          if (r.kind === 'outOfBounds') this.clockEvent = 'oob';
          break;
        }
        default:
          this.nextAction = { type: 'down', spot: g.yardline, advance: true, reason: r.kind };
      }
    }

    resolveTry(r) {
      const g = this.g;
      const off = g.off, def = other(off);
      const defScored = r.kind === 'touchdown' ? r.team === 'D' : r.kind === 'safety';
      if (r.kind === 'touchdown') {
        if (r.team === 'O') this.addScore(off, g.tryValue, 'pat');
        else this.addScore(def, 2, 'defPat'); // 附加分中防守达阵得 2 分（L1322）
      } else if (r.kind === 'safety') {
        this.addScore(def, 1, 'defPat'); // 附加分中的安全分得 1 分（L1324）
      }
      // 附加分轮次里，防守在第一个系列得分：加时直接结束（L1173-1174）
      if (g.ot && g.ot.period >= 2 && g.ot.idx === 0 && defScored) { g.isTry = false; this.nextAction = { type: 'end' }; return; }
      g.isTry = false;
      this.wasTry = true;
      this.nextAction = { type: 'afterTry', turnover: true };
      this.clockEvent = 'score';
    }

    countMem(r) {
      const rec = this.rec;
      this.mem.n++;
      if (rec.cardType === 'run') this.mem.run++;
      else { this.mem.pass++; if (['quick_out', 'slants', 'curl', 'cross'].includes(rec.offCall.cardId)) this.mem.short++; }
    }

    addScore(team, pts, kind) {
      const g = this.g;
      g.scores[team] += pts;
      const st = this.stats[team];
      // 得分恒等式（测试用）：总分 = 6×达阵 + 附加分得分 + 6×防守达阵 + 附加分中防守得分 + 2×安全分
      if (kind === 'td') st.td += 1;
      else if (kind === 'defTd') st.defTd6 += 1;
      else if (kind === 'pat') st.pat += pts;
      else if (kind === 'defPat') st.defPatPts += pts;
      else if (kind === 'safety') st.safety += 1;      this.emit('score', { team, pts, total: g.scores[team], kind });
    }

    /* ---------- 犯规 ---------- */

    computePenalty(r, spec) {
      const g = this.g;
      const offIsOffender = r.foulTeam === 'O';
      let base;
      if (spec.spot === 'SL') base = g.yardline;
      else if (spec.spot === 'SF') base = U.clamp(r.foulSpotX != null ? r.foulSpotX : g.yardline, 0, R.FIELD.length);
      else if (spec.spot === 'DB') base = r.foulTiming === 'preSnap' ? g.yardline : g.yardline;
      else {
        // 基准点：进攻犯规取开球线与犯规点中较差者，防守犯规取开球线与死球点（L1669-1676、L1542-1550）
        const db = r.deadSpotX != null ? U.clamp(r.deadSpotX, 0, R.FIELD.length) : g.yardline;
        const sf = U.clamp(r.foulSpotX != null ? r.foulSpotX : g.yardline, 0, R.FIELD.length);
        base = offIsOffender ? Math.min(g.yardline, sf) : Math.max(g.yardline, db);
      }
      let yards = spec.yards;
      // 半距规则：罚码数不超过到犯规方达阵线距离的一半（L1568-1570）
      yards = offIsOffender ? Math.min(yards, base / 2) : Math.min(yards, (R.FIELD.length - base) / 2);
      const spot = offIsOffender ? base - yards : base + yards;
      return { base, yards, spot };
    }

    resolveFoul(r) {
      const g = this.g;
      const spec = R.FOULS[r.foul];
      const offender = r.foulTeam === 'O' ? g.off : other(g.off);
      const enf = this.computePenalty(r, spec);
      this.pendingPenalty = { r, spec, offender, enf };
      const t = this.cfg.teaching || {};
      if (t.refMoments && spec.teach !== 'ref' && this.refCount < (t.maxRef || 3)) {
        g.phase = 'refMoment';
        this.refCount++;
        this.afterRef = null;
        this.emit('refMoment', { foul: r.foul, offender, foulTeam: r.foulTeam, history: this.sim.history, options: this.refOptions(r.foul), offenderSide: r.foulTeam });
        return;
      }
      this.applyPenalty();
      this.finishPlay();
    }

    refOptions(foulId) {
      const cat = R.FOULS[foulId].cat;
      const core = Object.keys(R.FOULS).filter((id) => id !== foulId && R.FOULS[id].teach !== 'ref');
      let pool = core.filter((id) => R.FOULS[id].cat === cat);
      if (pool.length < 2) pool = pool.concat(core.filter((id) => R.FOULS[id].cat !== cat));
      const picks = [];
      while (picks.length < 2 && pool.length) picks.push(pool.splice(this.rng.int(0, pool.length - 1), 1)[0]);
      const opts = [foulId].concat(picks).map((id) => ({ id, label: R.FOULS[id].name }));
      for (let i = opts.length - 1; i > 0; i--) {
        const j = this.rng.int(0, i);
        const t = opts[i]; opts[i] = opts[j]; opts[j] = t;
      }
      return opts;
    }

    answerRef(answerId) {
      if (this.g.phase !== 'refMoment') return null;
      const p = this.pendingPenalty;
      const correct = answerId === p.r.foul;
      if (this.cfg.onRefAnswer) this.cfg.onRefAnswer(p.r.foul, correct, p.offender);
      this.applyPenalty();
      if (this.afterRef) { const f = this.afterRef; this.afterRef = null; f(); } else this.finishPlay();
      return correct;
    }

    // 执行判罚：改开球点、档数，给出下一步
    applyPenalty() {
      const p = this.pendingPenalty;
      if (!p) return;
      const g = this.g, spec = p.spec, r = p.r;
      const off = g.off, def = other(off);
      const offIsOffender = r.foulTeam === 'O';
      g.yardline = U.clamp(p.enf.spot, 0.5, R.FIELD.length - 0.5);
      this.clockEvent = 'penalty';
      this.foulThisPlay = r.foulTiming !== 'preSnap' && !g.isTry;
      // 时间已到且判了活球犯规：半场延长一个干净的档（L990-1092）
      if (g.clock <= 0 && !g.ot && this.foulThisPlay) g.extend = true;
      this.stats[p.offender].fouls += 1;
      if (this.rec) this.rec.fouls.push(r.foul);
      let out;
      if (g.isTry) {
        if (offIsOffender && spec.lod) out = { type: 'afterTry', turnover: true };
        else out = { type: 'sameDown' }; // 防守犯规或无损档：重打附加分（L1346-1348）
      } else if (r.foulTiming === 'preSnap') {
        out = { type: 'sameDown' };
      } else if (offIsOffender) {
        if (spec.lod) g.down += 1; // 损失一档（L1660）
        if (g.down > 4) {
          g.down = 4;
          out = { type: 'newSeries', off: def, yardline: R.FIELD.startYard, reason: 'downs', turnover: true };
        } else out = { type: 'down', spot: g.yardline, advance: false, penalized: true };
      } else {
        // 防守犯规自动首攻（L1660）
        if (spec.afd) { g.down = 1; out = { type: 'newSeries', off, yardline: g.yardline, reason: 'penalty' }; }
        else out = { type: 'down', spot: g.yardline, advance: false, penalized: true };
      }
      this.nextAction = out;
    }

    // 死球后的犯规（非体育道德）：在下一个开球点执行 10 码（L1427-1428）
    enforceDeadFoul(f) {
      const g = this.g;
      const spec = R.FOULS[f.id];
      const off = g.off, def = other(off);
      const offender = f.team === 'O' ? off : def;
      this.stats[offender].fouls += 1;
      const na = this.nextAction || { type: 'down', spot: g.yardline, advance: true };
      if (na.type === 'down') {
        let base = na.spot;
        const half = offender === off ? base / 2 : (R.FIELD.length - base) / 2;
        const y = Math.min(spec.yards, half);
        na.spot = offender === off ? base - y : base + y;
        this.nextAction = na;
      }
      if (this.rec) this.rec.fouls.push(f.id);
      this.emit('deadFoul', { foul: f.id, offender });
    }

    preSnapFoul(id, team) {
      const g = this.g;
      const spec = R.FOULS[id];
      const r = { foul: id, foulTeam: team, foulSpotX: g.yardline, foulTiming: 'preSnap' };
      this.pendingPenalty = { r, spec, offender: team === 'O' ? g.off : other(g.off), enf: this.computePenalty(r, spec) };
      const resume = () => { this.calls = {}; g.phase = 'preSnap'; this.emit('preSnapFoul', { foul: id, view: this.view() }); };
      const t = this.cfg.teaching || {};
      if (t.refMoments && this.refCount < (t.maxRef || 3)) {
        g.phase = 'refMoment';
        this.refCount++;
        this.afterRef = resume;
        this.emit('refMoment', { foul: id, offender: this.pendingPenalty.offender, foulTeam: team, history: [], options: this.refOptions(id), offenderSide: team });
        return;
      }
      this.applyPenalty();
      resume();
    }

    /* ---------- 出牌后的汇总 ---------- */

    // 下一档是什么（给结果卡用）
    preview() {
      const g = this.g, na = this.nextAction;
      if (!na) return null;
      if (na.type === 'tryChoice') return { kind: 'try', team: na.team };
      if (na.type === 'end') return { kind: 'end' };
      if (na.type === 'afterTry') return { kind: 'afterTry' };
      if (na.type === 'newSeries') {
        const lt = na.yardline >= 25 ? 50 : 25;
        return { kind: 'series', off: na.off, down: 1, yardline: na.yardline, toGo: Math.max(0, lt - na.yardline), reason: na.reason, turnover: !!na.turnover };
      }
      if (na.type === 'sameDown') return { kind: 'down', down: g.down, yardline: g.yardline, toGo: Math.max(0, g.lineToGain - g.yardline), off: g.off, isTry: g.isTry };
      const y = Math.min(na.spot, R.FIELD.length - 0.1);
      let down = g.down, first = false, lt = g.lineToGain;
      if (!g.ot && !g.isTry && g.lineToGain === 25 && !g.midTaken && y >= 25) { down = 1; first = true; lt = 50; }
      else if (na.advance) down = g.down + 1;
      if (down > 4) return { kind: 'series', off: other(g.off), down: 1, yardline: R.FIELD.startYard, toGo: 20, reason: 'downs', turnover: true };
      return { kind: 'down', down, yardline: y, toGo: Math.max(0, lt - y), off: g.off, first, isTry: g.isTry };
    }

    // 一档球里的事件计数（出手、接住、抄截、递球、拔旗）
    playStats(sim) {
      const c = { throw: 0, catch: 0, int: 0, handoff: 0, pull: 0 };
      for (const e of sim.events) {
        if (e.type === 'throw') c.throw++;
        else if (e.type === 'catch') c.catch++;
        else if (e.type === 'interception') c.int++;
        else if (e.type === 'handoff') c.handoff++;
        else if (e.type === 'flagPull' && !e.illegal) c.pull++;
      }
      return c;
    }

    finishPlay() {
      const g = this.g;
      g.phase = 'dead';
      const rec = this.rec, r = this.sim.result;
      rec.fouls = this.sim.fouls.map((f) => f.id);
      rec.preview = this.preview();
      rec.penalty = this.pendingPenalty ? { foul: this.pendingPenalty.r.foul, yards: this.pendingPenalty.enf.yards, spot: this.pendingPenalty.enf.spot } : null;
      this.records.push(rec);
      const off = g.off;
      const so = this.stats[off], sd = this.stats[other(off)];
      const c = this.playStats(this.sim);
      so.plays += 1;
      so.passAtt += c.throw;
      so.passComp += c.catch;
      sd.ints += c.int;
      sd.pulls += c.pull;
      if (r.team === 'O') {
        const gain = r.x - rec.yardline;
        if (c.handoff) { so.runPlays += 1; so.runYds += gain; }
        if (c.catch) so.passYds += gain;
        if (r.kind === 'flagPull' && r.x < rec.yardline && c.handoff === 0 && c.throw === 0) sd.sacks += 1;
      }
      if (rec.down === 4 && !rec.isTry) {
        so.fourthAtt += 1;
        const pv = rec.preview;
        if (pv && (pv.kind === 'try' || (pv.kind === 'down' && pv.first))) so.fourthConv += 1;
      }
      this.emit('playEnd', this.playSummary());
    }

    playSummary() {
      const g = this.g, rec = this.rec, r = this.sim.result;
      return {
        n: rec.n, kind: r.kind, team: r.team, x: r.x, y: r.y, puller: r.puller || null, target: r.target || null,
        gain: r.team === 'O' ? r.x - rec.yardline : 0, off: rec.off, offCall: rec.offCall, defCall: rec.defCall, isTry: rec.isTry,
        foul: r.foul || null, foulTeam: r.foulTeam || null, preview: rec.preview, penalty: rec.penalty,
        scores: Object.assign({}, g.scores), history: this.sim.history,
      };
    }

    /* ---------- 进入下一档 / 下一个阶段 ---------- */

    proceed() {
      const g = this.g;
      if (g.phase !== 'dead') return false;
      this.manageClock();
      const na = this.nextAction || { type: 'down', spot: g.yardline, advance: true };
      this.nextAction = null;
      if (na.type === 'tryChoice') { this.offerTry(na.team); return true; }
      if (g.ot) { this.otProceed(na); return true; }
      if (g.clock <= 0) { this.endHalf(); return true; }
      // 附加分打完：对方在本方 5 码线开始新一轮（L1350-1352）
      if (na.type === 'afterTry') return this.newSeries(other(g.off), R.FIELD.startYard, 'afterTry'), g.phase !== 'done' && this.beginDown(), true;
      this.applyNext(na);
      if (g.phase !== 'done') this.beginDown();
      return true;
    }

    applyNext(na) {
      const g = this.g;
      if (na.type === 'newSeries') return this.newSeries(na.off, na.yardline, na.reason);
      if (na.type === 'sameDown') return;
      this.advanceDown(na);
    }

    advanceDown(na) {
      const g = this.g;
      g.yardline = Math.min(na.spot, R.FIELD.length - 0.1);
      if (g.ot) {
        if (na.advance) g.down += 1;
        return;
      }
      if (!g.isTry && g.lineToGain === 25 && !g.midTaken && g.yardline >= 25) {
        // 过中场线才有首攻，而且一轮只给一次（L1075-1080）
        g.down = 1; g.lineToGain = 50; g.midTaken = true;
        this.stats[g.off].firstDowns += 1;
        this.clockEvent = 'firstDown';
        this.emit('firstDown', { off: g.off });
      } else if (na.advance) {
        g.down += 1;
        if (g.down > 4) {
          g.down = 4;
          this.emit('turnoverDowns', { off: g.off });
          return this.newSeries(other(g.off), R.FIELD.startYard, 'downs'); // 四档失败：对方在本方 5 码线开球（L1082-1083）
        }
      }
    }

    newSeries(off, yardline, reason) {
      const g = this.g;
      g.off = off;
      g.yardline = yardline;
      g.down = 1;
      g.isTry = false;
      g.lineToGain = yardline >= 25 ? 50 : 25;
      g.midTaken = yardline >= 25;
      if (['downs', 'interception', 'touchback', 'safety', 'half', 'afterTry', 'penalty'].includes(reason)) this.clockEvent = 'turnover';
      this.emit('series', { off, yardline, reason });
    }

    manageClock() {
      const g = this.g;
      if (g.ot || g.isTry) return;
      // 第一次到 2 分钟：停表提示；分差 30 分以上此后不停表（L1013-1028、L1055-1058）
      if (!g.notified && g.clock <= 120) {
        g.notified = true;
        g.runningClock = Math.abs(g.scores.A - g.scores.B) >= 30;
        g.clockStopped = true;
        this.emit('twoMinute', { running: g.runningClock });
      }
      if (this.pack.stopClock && !g.runningClock && g.clock <= 120 && this.clockEvent) g.clockStopped = true;
      // 走表时每档之间加一段固定的暂停时间；附加分另加 15 秒
      if (!g.clockStopped) g.clock = Math.max(0, g.clock - this.cfg.huddleSeconds - (this.wasTry ? 15 : 0));
      this.wasTry = false;
      this.clockEvent = null;
    }

    callTimeout(side) {
      const g = this.g;
      if (g.ot || g.isTry || g.clock <= 0) return false;
      if (g.phase !== 'preSnap' && g.phase !== 'dead') return false;
      if (g.timeouts[side][g.half - 1] <= 0) return false;
      g.timeouts[side][g.half - 1] -= 1;
      g.clockStopped = true;
      this.emit('timeout', { side, left: g.timeouts[side][g.half - 1] });
      return true;
    }

    offerTry(team) {
      const g = this.g;
      g.off = team;
      if (this.wantsPick(team)) { g.phase = 'tryOffer'; this.emit('tryOffer', { team, scores: Object.assign({}, g.scores), ot: !!g.ot, period: g.ot ? g.ot.period : 0 }); return; }
      this.chooseTry(this.autoTry(team));
    }

    autoTry(team) {
      const g = this.g;
      const diff = g.scores[other(team)] - g.scores[team]; // 达阵加分后的分差，正数 = 落后
      const late = !g.ot && g.half === 2 && g.clock < 90;
      if (g.ot && g.ot.period === 1 && (diff === 1 || diff === 2)) return 2;
      if (diff === 2 || (diff === 1 && late)) return 2;
      return 1;
    }

    chooseTry(pts) {
      const g = this.g;
      g.tryValue = pts;
      g.isTry = true;
      // 附加分在对方的 5 码线（1 分）或 10 码线（2 分）开球（L1343-1344）；yardline 是离本方达阵线的码数
      g.yardline = R.FIELD.length - R.FIELD.tryMarks[pts];
      g.down = 1;
      g.lineToGain = 50;
      g.midTaken = true;
      this.emit('trySet', { team: g.off, pts });
      this.beginDown();
    }

    endHalf() {
      const g = this.g;
      if (g.extend) { g.extend = false; g.clockStopped = true; this.beginDown(); return; }
      if (g.half === 1) {
        g.half = 2;
        g.clock = this.pack.halfMinutes * 60;
        g.notified = false; g.runningClock = false; g.extend = false; g.clockStopped = true; g.isTry = false;
        this.emit('halftime', { scores: Object.assign({}, g.scores) });
        // 下半场由上半场没先进攻的队在本方 5 码线开球（L953-956）
        this.newSeries(other(this.firstOff || 'A'), R.FIELD.startYard, 'half');
        this.beginDown();
      } else if (g.scores.A === g.scores.B && this.cfg.ot) {
        this.startOvertime();
      } else this.endGame();
    }

    /* ---------- 加时（L957-975） ---------- */

    startOvertime() {
      const g = this.g;
      const winner = this.rng.chance(0.5) ? 'A' : 'B';
      g.ot = { period: 1, idx: 0, order: null, choice: winner };
      g.timeouts = { A: [0, 0], B: [0, 0] }; // 加时不给暂停（L1163）
      if (this.wantsPick(winner)) { g.phase = 'otChoice'; this.emit('otStart', { team: winner, human: true }); return; }
      this.setOTOrder(true);
    }

    setOTOrder(wantsOffense) {
      const g = this.g, o = g.ot;
      const first = wantsOffense ? o.choice : other(o.choice);
      o.order = [first, other(first)];
      o.idx = 0;
      g.phase = 'dead';
      this.emit('otOrder', { order: o.order.slice(), period: o.period });
      this.newSeries(o.order[0], 25, 'ot');
      this.beginDown();
    }

    otProceed(na) {
      const g = this.g, o = g.ot;
      if (na.type === 'end') return this.endGame();
      if (na.type === 'sameDown') { this.beginDown(); return; }
      if (na.type === 'down' && g.down + (na.advance ? 1 : 0) <= 4) {
        this.advanceDown(na);
        this.beginDown();
        return;
      }
      if (na.type === 'afterTry') { this.otAfterSeries(true); return; }
      // 系列结束（没得分）：四档用完，或球权转换后死球
      this.otAfterSeries(false);
    }

    otAfterSeries(scored) {
      const g = this.g, o = g.ot;
      if (o.idx === 0) {
        o.idx = 1;
        if (o.period === 1) { this.newSeries(o.order[1], 25, 'ot'); this.beginDown(); return; }
        this.startTry(o.order[1]);
        return;
      }
      if (g.scores.A !== g.scores.B) return this.endGame();
      o.period += 1;
      o.idx = 0;
      this.emit('otPeriod', { period: o.period });
      this.startTry(o.order[0]);
    }

    startTry(team) {
      const g = this.g;
      this.newSeries(team, R.FIELD.tryMarks[1], 'otTry');
      this.chooseTry(1);
    }

    endGame() {
      const g = this.g;
      if (g.isTry) g.isTry = false;
      g.phase = 'done';
      this.emit('gameEnd', this.summary());
    }

    /* ---------- 汇总 ---------- */

    summary() {
      const g = this.g;
      return {
        scores: Object.assign({}, g.scores), winner: g.scores.A === g.scores.B ? null : g.scores.A > g.scores.B ? 'A' : 'B',
        ot: !!g.ot, plays: this.records.length, stats: JSON.parse(JSON.stringify(this.stats)),
        teams: { A: this.teams.A, B: this.teams.B },
        fouls: this.records.filter((r) => r.fouls.length).map((r) => ({ n: r.n, off: r.off, fouls: r.fouls })),
      };
    }
  }

  YQ.Match = Match;

  // 电脑一方替自己选战术（只打进攻 / 只打防守 / 教练模式时用）。人选好战术后界面调一次，两边都齐了就开球。
  YQ.autoCall = function (match) {
    const g = match.g;
    if (g.phase !== 'preSnap') return;
    const off = g.off, def = off === 'A' ? 'B' : 'A';
    if (!match.calls.O && !match.wantsPick(off)) match.submitCall('O', YQ.AI.pickOffenseCall(match.callInfo(off), match.cfg.levels.off, match.rng));
    if (!match.calls.D && !match.wantsPick(def)) match.submitCall('D', YQ.AI.pickDefenseCall(match.callInfo(def), match.cfg.levels.def, match.rng, match.defMemo(def)));
  };

  // 无人值守跑完整场：所有决定都由电脑代做（测试、只打进攻/防守时替另一方打）
  YQ.autoplay = function (match, opts) {
    opts = opts || {};
    const O = YQ.SIM.DT;
    let guard = 0;
    const max = opts.maxSteps || 400000;
    while (match.g.phase !== 'done' && guard++ < max) {
      const ph = match.g.phase;
      if (ph === 'preSnap') YQ.autoCall(match);
      else if (ph === 'set') match.update(O);
      else if (ph === 'refMoment') match.answerRef(match.pendingPenalty.r.foul);
      else if (ph === 'tryOffer') match.chooseTry(match.autoTry(match.g.off));
      else if (ph === 'otChoice') match.setOTOrder(true);
      else if (ph === 'idle') match.start();
      else if (ph === 'dead') match.proceed();
      else if (ph === 'live') match.update(O);
      else break;
    }
    return match.g.phase === 'done';
  };
})();
