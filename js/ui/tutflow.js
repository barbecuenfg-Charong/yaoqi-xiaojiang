/* 腰旗小将 · 教学关纯状态机（不碰 DOM、不用墙钟，Node 可单测）
 * 教学流程（进攻最多 2 档或达阵就交球权进入防守，绝不「剩下的自己打」打满半场）：
 *   welcome → pick(锁双外切) → snap → throw(场上指定目标教学传球) → [接到] run → pulled → seven(第2档自由进攻) → 交球权
 *   若第一档没接到：throw → pulled（讲档数）→ 下一档 preSnap 回 snap（一键开球）→ throw 再练一次（最多2档后照样进防守）
 *   防守：defpick(锁盯人) → deflive(追击引导线教拔旗) → 一档后 defdone(2.2s自动或点下一步) → done(1.6s或点下一步) → finish
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});
  const copy = (st, extra) => Object.assign({}, st, extra || {});

  function initial() {
    return { id: 'welcome', throwFails: 0, offPlays: 0, gotCatch: false, freeOff: false, autoT: 0, done: false, playThrew: false, switchingToDef: false };
  }

  // 选战术锁定：welcome 与 pick 步锁定「双外切」，defpick 步锁定「盯人·不冲」，其余不锁（按 id 判断，不按数字下标）
  function onlyCard(st) {
    if (!st) return null;
    if (st.id === 'welcome' || st.id === 'pick') return 'quick_out';
    if (st.id === 'defpick') return 'man';
    return null;
  }

  // 教练条按钮动作：welcomeNext（欢迎页「开始」）或 next（尾奏「下一步」）
  function onAction(st, kind) {
    if (!st) return null;
    if (kind === 'welcomeNext' && st.id === 'welcome') return { next: copy(st, { id: 'pick', autoT: 0 }) };
    if (kind === 'next') {
      if (st.id === 'defdone') return { next: copy(st, { id: 'done', autoT: 1.6 }) };
      if (st.id === 'done') return { next: st, finish: true };
      if (st.id === 'pulled') return { next: copy(st, { id: st.gotCatch || st.freeOff ? 'seven' : 'snap', autoT: 0 }) };
    }
    return null;
  }

  function onCard(st, cardId) {
    if (st.id === 'pick' && cardId === 'quick_out') return { next: copy(st, { id: 'snap', autoT: 0 }) };
    return null;
  }

  function onPreSnap(st, info) {
    if (info.needD) {
      if (['defpick', 'deflive', 'defdone', 'done'].indexOf(st.id) >= 0) return null;
      return { next: copy(st, { id: 'defpick', autoT: 0, switchingToDef: false }) };
    }
    if (!info.needO) return null;
    if (st.id === 'welcome' || st.id === 'pick' || st.id === 'done' || st.id === 'defdone') return null;
    if (st.gotCatch || st.freeOff) {
      if (st.id === 'seven') return null;
      return { next: copy(st, { id: 'seven', autoT: 0, freeOff: true, playThrew: false }) };
    }
    // 还在练传球、上一档没接住：回到开球步（配「立即开球」快捷按钮），开球后马上再教传球
    if (st.id === 'snap') return null;
    return { next: copy(st, { id: 'snap', autoT: 0, playThrew: false }) };
  }

  function onSnap(st) {
    if (st.id === 'snap') return { next: copy(st, { id: 'throw', autoT: 0 }) };
    return null;
  }

  function onSnapLive(st, info) {
    if (!info.mine || st.gotCatch) return null;
    if (st.id === 'throw') return null;
    return { next: copy(st, { id: 'throw', autoT: 0 }) };
  }

  function onCatch(st, info) {
    if (info.mine && !st.gotCatch) return { next: copy(st, { id: 'run', gotCatch: true, autoT: 0, freeOff: true }) };
    return null;
  }

  function onDefCard(st, cardId) {
    if (st.id === 'defpick' && cardId === 'man') return { next: copy(st, { id: 'deflive', autoT: 0 }) };
    return null;
  }

  // 一档打完：返回 { next, forceTurnoverToDef }。进攻最多 2 档（或达阵）就交球权进入防守教学
  function onPlayEnd(st, info) {
    if (!info.offIsMine) {
      if (st.id === 'deflive') return { next: copy(st, { id: 'defdone', autoT: 2.2, playThrew: false }), forceTurnoverToDef: false };
      return { next: copy(st, { playThrew: false }), forceTurnoverToDef: false };
    }
    const offPlays = st.offPlays + 1;
    const throwFails = !st.gotCatch && info.thrown ? st.throwFails + 1 : st.throwFails;
    const forceTurnoverToDef = offPlays >= 2 || info.kind === 'touchdown';
    // 第一档没接住时不自动硬跳，让玩家看清结果后主动点「下一档」或等 4 秒（给足读教练话的时间）
    const autoT = forceTurnoverToDef ? 3.0 : 3.5;
    return {
      next: copy(st, { id: 'pulled', autoT, offPlays, throwFails, freeOff: st.freeOff || st.gotCatch || throwFails >= 2, switchingToDef: forceTurnoverToDef, playThrew: false }),
      forceTurnoverToDef,
    };
  }

  // 教学教练条文案：当前偏触屏且有触屏专用文案时用触屏版，键鼠保持原文案
  function textFor(step, touch) {
    if (!step) return '';
    return touch && step.touchText ? step.touchText : step.text;
  }

  YQ.Tut = { initial, onlyCard, onAction, onCard, onPreSnap, onSnap, onSnapLive, onCatch, onDefCard, onPlayEnd, textFor };
})();
