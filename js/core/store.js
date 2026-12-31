/* 腰旗小将 · 存档（localStorage）
 * 一份档案库：多个孩子档案 + 全局设置。带版本号，结构升级走 migrate。
 * 不存任何账号或个人信息，只是名字和一个头像颜色；可以整体导出成一段文字（挑战码同通道）备份。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});
  const U = YQ.Util;
  const KEY = 'yaoqi_xiaojiang_v1';
  const VERSION = 1;
  const AVATARS = ['#ff7a1a', '#2f6fed', '#12a39a', '#e5484d', '#7a5af5', '#e0900a', '#2e9e5b', '#d44a9a'];

  function blankProfile(name, color) {
    return {
      id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
      name: name || '小将', color: color || AVATARS[Math.floor(Math.random() * AVATARS.length)],
      created: U.ymd(),
      codex: {},      // 规则图鉴：{ruleId: {seen: 遇到次数, quizOk: 判对次数, quizBad: 判错次数, playOk: 做对次数, playBad: 做错次数, last: 时间}}
      badges: {},     // {badgeId: 日期}
      stats: { games: 0, wins: 0, draws: 0, losses: 0, tds: 0, passYds: 0, runYds: 0, pulls: 0, ints: 0, refs: 0, refsOk: 0, lessons: 0, plays: 0, cleanGames: 0 },
      wrong: [],      // 判罚错题：{ruleId, due: 时间戳, n}
      season: null,   // {tier, round, table: {...}, history: []}
      drills: {},     // {drillId: best}
      daily: null,    // {date, score, done}
      tutorialDone: false,
      guideDone: false, // 跳过或看过比赛内分步操作引导后记 true，之后不再自动弹，顶栏 ? 仍可随时打开
      customPlays: [],
      refLevel: { best: 0, streak: 0 },
      scenarios: {},  // {id: 'ok' | 'fail'}
      lessons: {},    // {id: {done: 时间, stars}}
    };
  }

  class Store {
    constructor() {
      this.data = null;
      this.listeners = [];
      this.load();
    }
    defaults() {
      return {
        version: VERSION,
        currentId: null,
        profiles: [],
        settings: { sound: true, voice: false, hints: true, slowMo: true, pack: 'u10', realClock: false, hand: 'right', refMoments: true, bigText: false, classroom: false, guide: true, speed: 1 },
      };
    }
    load() {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
          const d = JSON.parse(raw);
          this.data = Object.assign(this.defaults(), d);
          this.data.settings = Object.assign(this.defaults().settings, d.settings || {});
          if (!Array.isArray(this.data.profiles)) this.data.profiles = [];
          for (const p of this.data.profiles) {
            const b = blankProfile();
            for (const k of Object.keys(b)) if (p[k] === undefined) p[k] = b[k];
            p.stats = Object.assign({}, b.stats, p.stats || {});
          }
          if (!this.get()) {
            const p = blankProfile();
            this.data.profiles.push(p); this.data.currentId = p.id;
          }
          return;
        }
      } catch (err) { /* 存档坏了就从头来 */ }
      this.data = this.defaults();
      const p = blankProfile();
      this.data.profiles.push(p); this.data.currentId = p.id;
      this.save();
    }
    save() {
      try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (err) { /* 隐私模式等存不下：本次仍可玩 */ }
      for (const f of this.listeners) f(this.data);
    }
    onChange(fn) { this.listeners.push(fn); }
    get() { return this.data.profiles.find((p) => p.id === this.data.currentId) || null; }
    set settings(v) { this.data.settings = v; }
    get settings() { return this.data.settings; }

    addProfile(name, color) {
      const p = blankProfile((name || '').trim().slice(0, 8) || '小将', color);
      this.data.profiles.push(p); this.data.currentId = p.id; this.save();
      return p;
    }
    switchProfile(id) { if (this.data.profiles.some((p) => p.id === id)) { this.data.currentId = id; this.save(); } }
    renameProfile(id, name) { const p = this.data.profiles.find((q) => q.id === id); if (p) { p.name = String(name || '').trim().slice(0, 8) || p.name; this.save(); } }
    removeProfile(id) {
      const i = this.data.profiles.findIndex((p) => p.id === id);
      if (i < 0 || this.data.profiles.length <= 1) return;
      this.data.profiles.splice(i, 1);
      if (this.data.currentId === id) this.data.currentId = this.data.profiles[0].id;
      this.save();
    }
    update(fn) { const p = this.get(); if (!p) return; fn(p); this.save(); }

    /* ---------- 规则掌握度 ---------- */
    // 阶梯：没遇到 → 见过 → 会判 → 会做 → 稳
    markSeen(ruleId) { this.update((p) => { const c = p.codex[ruleId] || (p.codex[ruleId] = { seen: 0 }); c.seen = (c.seen || 0) + 1; c.last = Date.now(); }); }
    markQuiz(ruleId, ok) {
      this.update((p) => {
        const c = p.codex[ruleId] || (p.codex[ruleId] = { seen: 0 });
        c.seen = (c.seen || 0) + 1;
        if (ok) c.quizOk = (c.quizOk || 0) + 1; else c.quizBad = (c.quizBad || 0) + 1;
        c.last = Date.now();
        if (ok) p.wrong = p.wrong.filter((w) => w.ruleId !== ruleId);
        else {
          const w = p.wrong.find((x) => x.ruleId === ruleId);
          if (w) { w.n++; w.due = Date.now() + Math.min(7 * 864e5, 864e5 * w.n); } else p.wrong.push({ ruleId, due: Date.now() + 864e5, n: 1 });
        }
      });
    }
    markPlay(ruleId, ok) {
      this.update((p) => {
        const c = p.codex[ruleId] || (p.codex[ruleId] = { seen: 0 });
        c.seen = (c.seen || 0) + 1;
        if (ok) c.playOk = (c.playOk || 0) + 1; else c.playBad = (c.playBad || 0) + 1;
        c.last = Date.now();
      });
    }
    // 0 没遇到 1 见过 2 会判 3 会做 4 稳
    mastery(ruleId) {
      const p = this.get(); if (!p) return 0;
      const c = p.codex[ruleId];
      if (!c || !c.seen) return 0;
      const F = YQ.RULES.FOULS[ruleId];
      if (!F) return c.seen ? 1 : 0;
      let m = 1;
      if ((c.quizOk || 0) >= 1 && !((c.quizBad || 0) >= 2 && c.quizBad > c.quizOk)) m = 2; // 错得比对得多，不算“会判”
      const good = (c.playOk || 0) + (c.quizOk || 0);
      const bad = (c.playBad || 0) + (c.quizBad || 0);
      if (m === 2 && F.teach === 'do' && good >= 2 && bad <= good - 2) m = 3;
      if (m === 2 && F.teach !== 'do' && good >= 2 && bad <= good - 2) m = 3;
      if (m === 3 && good >= 4 && bad <= 1 && c.last && Date.now() - c.last < 30 * 864e5) m = 4;
      return m;
    }
    // 看别的队员档案的掌握度（教练工具的掌握度表用）
    masteryFor(profId, ruleId) {
      if (!this.data.profiles.some((q) => q.id === profId)) return 0;
      const cur = this.data.currentId;
      this.data.currentId = profId;
      const m = this.mastery(ruleId);
      this.data.currentId = cur;
      return m;
    }
    dueReviews(limit) {
      const p = this.get(); if (!p) return [];
      const now = Date.now();
      return p.wrong.filter((w) => w.due <= now).slice(0, limit || 8).map((w) => w.ruleId);
    }

    /* ---------- 徽章 / 成长 ---------- */
    award(badgeId) {
      const p = this.get(); if (!p) return false;
      if (p.badges[badgeId]) return false;
      p.badges[badgeId] = U.ymd(); this.save();
      return true;
    }
    recordGame(result) {
      // result: {win|draw|loss, tds, passYds, runYds, pulls, ints, plays, fouls, mode}
      this.update((p) => {
        const s = p.stats;
        s.games++; if (result.win) s.wins++; else if (result.draw) s.draws++; else s.losses++;
        s.tds += result.tds || 0; s.passYds += result.passYds || 0; s.runYds += result.runYds || 0;
        s.pulls += result.pulls || 0; s.ints += result.ints || 0; s.plays += result.plays || 0;
        if (!result.fouls && result.plays >= 8) s.cleanGames++;
      });
    }
    exportText() { return 'YQSVE1.' + btoa(unescape(encodeURIComponent(JSON.stringify(this.data)))); }
    importText(text) {
      try {
        const t = String(text || '').trim();
        if (!t.startsWith('YQSVE1.')) return false;
        const d = JSON.parse(decodeURIComponent(escape(atob(t.slice(7)))));
        if (!d || !Array.isArray(d.profiles)) return false;
        this.data = Object.assign(this.defaults(), d);
        this.save();
        return true;
      } catch (err) { return false; }
    }
  }

  YQ.Store = Store;
  YQ.AVATARS = AVATARS;
})();
