/* 腰旗小将 · 教学页：规则课（看对比 → 你来判 → 上场试）、情景挑战列表
 * 专项训练和小裁判在 screen_drill.js。
 */
(function () {
  const YQ = window.YQ;
  const U = YQ.Util, R = YQ.RULES, P = YQ.PLAYS, L = YQ.LEARN, App = YQ.App, UI = YQ.UI;
  const F = R.FOULS;

  /* ---------- 出题共用 ---------- */
  const shuffle = (a, rng) => { for (let i = a.length - 1; i > 0; i--) { const j = rng.int(0, i); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  UI.quizOptions = function (q, rng) {
    const ids = Object.keys(F);
    let opts;
    if (q.answer) {
      const cat = F[q.answer].cat;
      let pool = ids.filter((id) => id !== q.answer && F[id].teach !== 'ref' && F[id].cat === cat);
      if (pool.length < 2) pool = pool.concat(shuffle(ids.filter((id) => id !== q.answer && F[id].teach === 'core' && !pool.includes(id)), rng));
      opts = [q.answer].concat(pool.slice(0, 2)).map((id) => ({ id, label: F[id].name }));
    } else {
      opts = shuffle(ids.filter((id) => F[id].teach !== 'ref'), rng).slice(0, 3).map((id) => ({ id, label: F[id].name }));
    }
    opts.push({ id: null, label: '合法，比赛继续' });
    return shuffle(opts, rng);
  };
  // 一道题：片段（或文字卡）+ 选项；答完返回 {ok, picked}
  UI.quizCard = function (q, opt) {
    opt = opt || {};
    const rng = U.makeRng(U.hashStr(q.id) ^ (opt.seed || 7));
    const el = YQ.h('div', { class: 'qcard' });
    let resolve;
    const done = new Promise((r) => (resolve = r));
    const media = YQ.h('div', null);
    const optsEl = YQ.h('div', { class: 'opts' });
    const fb = YQ.h('div', { class: 'stack' });
    let cp = null;
    if (q.clip) {
      const clip = L.CLIPS[q.clip];
      const whistle = YQ.h('div', { class: 'whistle' }, YQ.icon('whistle'), YQ.h('span', null, '哨响！'));
      const wrap = YQ.h('div', { class: 'clipwrap' }, YQ.h('canvas'), YQ.h('div', { class: 'tag' }, '裁判视角'), whistle);
      const cap = YQ.h('span', { class: 'cap muted' }, '看完了就判断：为什么吹哨？');
      media.append(wrap, YQ.h('div', { class: 'clipctl' }, cap, YQ.btn('再看一遍', () => cp.restart(), 'btn-sm', 'refresh')));
      cp = new YQ.ClipPlayer(wrap.querySelector('canvas'), { loop: false, sound: false });
      cp.setBadge(whistle);
      cp.loadClip(clip);
      el._player = cp;
    } else {
      media.append(YQ.h('div', { class: 'still' }, YQ.h('span', { class: 'big' }, '📣'), q.still));
    }
    const btns = UI.quizOptions(q, rng).map((o) => {
      const b = YQ.h('button', { class: 'opt', type: 'button', onclick: () => {
        for (const x of btns) { x.disabled = true; if (x._id === q.answer) x.classList.add('correct'); else if (x === b) x.classList.add('wrong'); else x.classList.add('dim'); }
        const ok = o.id === q.answer;
        YQ.sfx(ok ? 'ding' : 'bad');
        fb.append(YQ.h('div', { class: 'panel ' + (ok ? 'teal' : 'orange') }, YQ.h('b', null, ok ? '判对了！' : '不对。' + (q.answer ? '这是「' + F[q.answer].name + '」' : '其实没有犯规，比赛继续')), q.answer ? UI.ruleCard(q.answer) : YQ.h('div', { class: 'small' }, q.why)));
        if (YQ.App.settings.voice) YQ.audio.speak(ok ? '判对了。' : '不对。' + (q.answer ? F[q.answer].name : '没有犯规'));
        resolve({ ok, picked: o.id });
      } }, o.label);
      b._id = o.id;
      return b;
    });
    el.append(media, YQ.h('div', { class: 'qhead' }, YQ.h('b', null, opt.title || '你是裁判：该怎么判？')));
    optsEl.append(...btns);
    el.append(optsEl, fb);
    el._done = done;
    return el;
  };

  /* ================= 页面 ================= */
  function mount(root, params) {
    const st = App.store;
    let tab = params.tab || 'lessons';
    const page = YQ.h('div', { class: 'page' });
    const body = YQ.h('div', { class: 'page-body' });
    const tabs = YQ.h('div', { class: 'seg', style: { flex: 'none' } });
    page.append(YQ.h('div', { class: 'page-top' },
      YQ.btn(null, () => (page.dataset.view === 'lesson' || page.dataset.view === 'drill' ? show(tab) : App.go('home')), 'btn-ghost btn-icon', 'back'),
      YQ.h('div', { class: 'title' }, '学规则'), tabs), body);
    root.append(page);
    const TABS = [['lessons', '规则课'], ['referee', '小裁判'], ['drills', '专项训练'], ['scenarios', '情景挑战']];
    let alive = true, cleanupFn = null;
    // 从列表点进一节课 / 一项训练：先收掉上一个视图，再登记新的清理函数
    const open = (fn) => { if (cleanupFn) cleanupFn(); cleanupFn = fn() || null; };
    const show = (t) => {
      open(() => null);
      tab = t; page.dataset.view = t;
      YQ.clear(tabs); YQ.clear(body);
      for (const [id, name] of TABS) tabs.append(YQ.h('button', { class: id === t ? 'on' : '', type: 'button', onclick: () => show(id) }, name));
      cleanupFn = (VIEWS[t] || VIEWS.lessons)(body, st, open) || null;
    };
    const VIEWS = { lessons: lessonsView, referee: (b, s) => YQ.Drill.referee(b, s), drills: (b, s) => YQ.Drill.menu(b, s, open), scenarios: scenariosView };
    show(tab);
    if (params.lesson) { const l = L.LESSONS.find((x) => x.id === params.lesson); if (l) open(() => lessonView(body, st, l)); }
    if (params.drill) { const d = L.DRILLS.find((x) => x.id === params.drill); if (d) open(() => YQ.Drill.runDrill(body, st, d)); }
    return () => { alive = false; if (cleanupFn) cleanupFn(); };
  }
  const done = () => null;

  /* ---------- 规则课列表 ---------- */
  function lessonsView(body, st, open) {
    const p = st.get();
    const inner = YQ.h('div', { class: 'page-inner' });
    inner.append(YQ.h('p', { class: 'muted' }, '每节课三步：', YQ.h('b', null, '看对比'), '（同一种局面，合法的和犯规的各演一遍）→ ', YQ.h('b', null, '你来判'), '（当裁判）→ ', YQ.h('b', null, '上场试'), '（打一个情景）。'));
    const list = YQ.h('div', { class: 'list' });
    for (const l of L.LESSONS) {
      const rec = p.lessons[l.id];
      list.append(YQ.h('button', { class: 'item', type: 'button', onclick: () => open(() => lessonView(body, st, l)) },
        YQ.h('span', { class: 'chip ' + (rec ? 'green' : 'orange') }, String(l.no).padStart(2, '0')),
        YQ.h('div', { class: 't' }, l.title, YQ.h('div', { class: 'd' }, l.goal)),
        rec ? UI.stars(rec.stars, 3) : YQ.icon('next')));
    }
    inner.append(list);
    body.append(inner);
    return done;
  }

  /* ---------- 一节课 ---------- */
  function lessonView(body, st, l) {
    const page = body.parentNode;
    page.dataset.view = 'lesson';
    const inner = YQ.h('div', { class: 'page-inner' });
    const players = [];
    inner.append(YQ.h('div', { class: 'lesson-head' },
      YQ.h('div', { class: 'no' }, l.no),
      YQ.h('div', null, YQ.h('h2', null, l.title), YQ.h('p', { class: 'muted' }, l.goal)),
      YQ.h('div', { class: 'rulechips', style: { marginLeft: 'auto' } }, l.rules.map((r) => YQ.h('span', { class: 'chip', onclick: () => UI.codexEntry(r), style: { cursor: 'pointer' } }, F[r] ? F[r].name : L.CODEX.find((c) => c.id === r).title)))));
    // 看对比
    const wrap = YQ.h('div', { class: 'clipwrap' }, YQ.h('canvas'), YQ.h('div', { class: 'tag' }));
    const whistle = YQ.h('div', { class: 'whistle' }, YQ.icon('whistle'), YQ.h('span', null, '哨响！'));
    wrap.append(whistle);
    const tabsEl = YQ.h('div', { class: 'pair-tabs' });
    const cap = YQ.h('span', { class: 'cap' });
    let cp = null, pairIdx = 0, sideIdx = 0;
    const playPair = (pi, si) => {
      pairIdx = pi; sideIdx = si;
      const id = l.pairs[pi][si], clip = L.CLIPS[id], bad = !!clip.expect && clip.expect !== 'none';
      for (const b of tabsEl.children) b.classList.toggle('on', b.dataset.k === pi + ':' + si);
      wrap.querySelector('.tag').textContent = (si === 0 ? '✓ 合法：' : '✗ 犯规：') + clip.title;
      cap.textContent = clip.say + (bad ? '（' + UI.penaltyText(F[clip.expect.slice(5)]) + '）' : '');
      if (cp) cp.destroy();
      cp = new YQ.ClipPlayer(wrap.querySelector('canvas'), { loop: true, sound: false });
      cp.setBadge(whistle);
      cp.loadClip(clip);
      players.push(cp);
    };
    l.pairs.forEach((pair, pi) => pair.forEach((cid, si) => {
      const b = YQ.h('button', { type: 'button', onclick: () => playPair(pi, si) }, (si === 0 ? '✓ ' : '✗ ') + L.CLIPS[cid].title);
      b.dataset.k = pi + ':' + si;
      tabsEl.append(b);
    }));
    inner.append(YQ.h('div', { class: 'panel' }, YQ.h('h3', null, '① 看对比'), tabsEl, wrap, YQ.h('div', { class: 'clipctl', style: { marginTop: '0.4rem' } }, cap,
      YQ.btn('暂停 / 继续', () => { cp.playing = !cp.playing; }, 'btn-sm', 'pause'), YQ.btn('重播', () => cp.restart(), 'btn-sm', 'refresh'))));
    playPair(0, 0);
    // 你来判
    const qs = l.quiz.map((id) => L.QUIZ.find((q) => q.id === id));
    const qHost = YQ.h('div', { class: 'stack' });
    const counter = YQ.h('span', { class: 'chip' }, '0 / ' + qs.length);
    let okCount = 0, answered = 0;
    const ask = (i) => {
      if (i >= qs.length) return finishLesson();
      const q = qs[i];
      const card = UI.quizCard(q, { title: '② 你来判（' + (i + 1) + '/' + qs.length + '）' });
      players.push(card._player);
      YQ.clear(qHost); qHost.append(card);
      card.scrollIntoView({ block: 'start' });
      card._done.then(({ ok }) => {
        answered++; if (ok) okCount++;
        counter.textContent = answered + ' / ' + qs.length;
        if (q.answer) st.markQuiz(q.answer, ok);
        qHost.append(YQ.btn(i + 1 >= qs.length ? '看结果' : '下一题', () => ask(i + 1), 'btn-primary', 'next'));
      });
    };
    const finishLesson = () => {
      const rec = st.get().lessons[l.id];
      if (!rec || okCount > rec.stars) st.update((p) => { p.lessons[l.id] = { done: Date.now(), stars: okCount }; });
      for (const r of l.rules) if (F[r]) st.markSeen(r);
      YQ.MatchUI.checkBadges({ st });
      YQ.clear(qHost);
      qHost.append(YQ.h('div', { class: 'result-big' }, YQ.h('div', { class: 'n' }, okCount + ' / ' + qs.length), YQ.h('div', { class: 't' }, ['再看看上面的对比', '不错，规则记住了', '很好，判得又快又准', '满分裁判！'][okCount])),
        YQ.btn('上场试：情景「' + L.SCENARIOS.find((s) => s.id === l.scenario).title + '」', () => App.go('match', { mode: 'scenario', scenario: L.SCENARIOS.find((s) => s.id === l.scenario), level: Math.min(3, 1 + Math.floor((l.no - 1) / 3)) }), 'btn-primary btn-lg', 'play'));
    };
    inner.append(YQ.h('div', { class: 'panel' }, YQ.h('div', { class: 'row between' }, YQ.h('h3', null, '② 你来判'), counter), qHost));
    ask(0);
    inner.append(YQ.h('div', { class: 'panel' }, YQ.h('h3', null, '要点'), YQ.h('ol', { class: 'points' }, l.points.map((x) => YQ.h('li', null, x)))),
      YQ.h('div', { class: 'panel teal' }, YQ.h('b', null, '场上练习：'), l.drill));
    YQ.clear(body); body.append(inner);
    return () => { for (const c of players) c.destroy(); };
  }
  UI.codexEntry = (r) => {
    const c = L.CODEX.find((x) => x.id === r);
    if (c) UI.entryModal(c);
  };

  /* ---------- 情景挑战 ---------- */
  function scenariosView(body, st) {
    const p = st.get();
    const inner = YQ.h('div', { class: 'page-inner' });
    inner.append(YQ.h('p', { class: 'muted' }, '带着一个目标打几个球。成不成，看你会不会选战术。'));
    for (const cat of ['入门', '进攻', '防守']) {
      const list = L.SCENARIOS.filter((s) => s.cat === cat);
      if (!list.length) continue;
      inner.append(YQ.h('div', { class: 'sec-title' }, YQ.h('h2', null, cat)), YQ.h('div', { class: 'grid cols-2' }, list.map((s) => {
        const got = p.scenarios[s.id];
        return YQ.h('button', { class: 'item', type: 'button', onclick: () => App.go('match', { mode: 'scenario', scenario: s, level: 2 }) },
          YQ.h('span', { class: 'chip ' + (got === 'ok' ? 'green' : got === 'fail' ? 'red' : 'orange') }, String(s.no).padStart(2, '0')),
          YQ.h('div', { class: 't' }, s.title, YQ.h('div', { class: 'd' }, s.desc)),
          got === 'ok' ? YQ.icon('check') : YQ.icon('next'));
      })));
    }
    body.append(inner);
    return done;
  }

  YQ.App.screens.learn = { mount };
})();
