/* 腰旗小将 · 通用工具（纯函数，浏览器与 Node 测试共用） */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});
  const U = {};

  U.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
  U.hypot = Math.hypot;

  // 确定性随机数（mulberry32）：同一种子必得同一局，复盘里的“同种子重演”靠它
  U.mulberry32 = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  U.hashStr = function (s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  };
  U.makeRng = function (seed) {
    const r = U.mulberry32(seed >>> 0);
    return {
      next: r,
      range: (a, b) => a + (b - a) * r(),
      int: (a, b) => Math.floor(a + (b - a + 1) * r()),
      chance: (p) => r() < p,
      pick: (arr) => arr[Math.floor(r() * arr.length)],
      // 加权抽取：items = [[值, 权重], ...]
      weighted: (items) => {
        let sum = 0;
        for (const it of items) sum += Math.max(0, it[1]);
        if (sum <= 0) return items.length ? items[0][0] : undefined;
        let x = r() * sum;
        for (const it of items) {
          x -= Math.max(0, it[1]);
          if (x <= 0) return it[0];
        }
        return items[items.length - 1][0];
      },
    };
  };

  U.fmtClock = function (sec) {
    sec = Math.max(0, Math.ceil(sec));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  };

  // 场地位置的说法：yardline = 离本方达阵线的码数（0..50）
  U.spotName = function (yardline) {
    const y = Math.round(yardline); // 报整码：口播、记分牌都用整码
    if (y === 25) return '中场线';
    if (y > 25) return '对方 ' + (50 - y) + ' 码线';
    return '本方 ' + y + ' 码线';
  };
  U.ymd = function (d) {
    d = d || new Date();
    const p = (n) => (n < 10 ? '0' : '') + n;
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  };
  U.todaySeed = function () {
    return U.hashStr('daily-' + U.ymd());
  };
  U.deepClone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));

  U.EventBus = function () {
    const map = {};
    return {
      on(type, fn) {
        (map[type] = map[type] || []).push(fn);
        return () => this.off(type, fn);
      },
      off(type, fn) {
        if (!map[type]) return;
        map[type] = map[type].filter((f) => f !== fn);
      },
      emit(type, data) {
        (map[type] || []).slice().forEach((f) => f(data));
      },
    };
  };

  YQ.Util = U;
})();
