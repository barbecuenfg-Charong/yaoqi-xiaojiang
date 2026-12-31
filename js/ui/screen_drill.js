/* 腰旗小将 · 训练页：专项训练（五个单项的小游戏）与小裁判（判罚题）
 * 专项训练直接用比赛引擎打一档一档的球，只是每档有固定的身份和计分方式。
 */
(function () {
  const YQ = window.YQ;
  const U = YQ.Util, R = YQ.RULES, P = YQ.PLAYS, L = YQ.LEARN, App = YQ.App, UI = YQ.UI;
  const F = R.FOULS;
  const PASS = P.cards.filter((c) => c.type === 'pass'), RUN = P.cards.filter((c) => c.type === 'run');
  const NOOP = () => null;
  const shuffle = (a, rng) => { for (let i = a.length - 1; i > 0; i--) { const j = rng.int(0, i); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };

  /* ================= 专项训练菜单 ================= */
  function menu(body, st, open) {
    const p = st.get();
    const inner = YQ.h('div', { class: 'page-inner' });
    inner.append(YQ.h('p', { class: 'muted' }, '每项是一组单独的球：只练一件事。拿到两星以上算过关。'));
    inner.append(YQ.h('div', { class: 'list' }, L.DRILLS.map((d) => {
      const best = p.drills[d.id];
      return YQ.h('button', { class: 'item', type: 'button', onclick: () => open(() => runDrill(body, st, d)) },
        YQ.h('span', { class: 'chip orange' }, d.who),
        YQ.h('div', { class: 't' }, d.name, YQ.h('div', { class: 'd' }, d.desc)),
        best ? YQ.h('div', { class: 'stack', style: { alignItems: 'flex-end' } }, UI.stars(best.stars, 3), YQ.h('span', { class: 'small muted' }, '最好：' + best.score + ' ' + d.unit)) : YQ.icon('next'));
    })));
    body.append(inner);
    return NOOP;
  }

  /* ================= 训练 runner ================= */
  const SETUP = {
    qb_read: {
      human: { O: true, D: false }, cards: PASS, defs: ['man', 'man_blitz', 'zone', 'zone_blitz'], level: 2,
      score: (sim, r) => (sim.events.some((e) => e.type === 'catch') ? 1 : 0), text: (v) => (v ? '接住了！' : '没接住'),
    },
    wr_route: {
      human: { O: true, D: false }, cards: PASS, defs: ['man', 'man', 'zone', 'man_blitz'], level: 2,
      init: (sim) => { sim.ctrl.O = sim.byId.O_11.id; sim.keepCtrlO = true; },
      tick: (sim) => { // 电脑四分卫只看你：你跑出空当他才传
        const q = sim.qb;
        if (q.want && q.want.targetId !== 'O_11') q.want = null;
        if (sim.t > 5.4 && sim.carrierRef === sim.qb && !sim.released) q.want = { action: 'throw', targetId: 'O_11' };
      },
      score: (sim, r) => (sim.events.some((e) => e.type === 'catch' && e.player === 'O_11') ? Math.max(0, r.x - sim.los) : 0), text: (v, sim) => (sim.events.some((e) => e.type === 'catch' && e.player === 'O_11') ? '接到球，推进 ' + v + ' 码' : '没传到你 / 没接住'),
    },
    rb_move: {
      human: { O: true, D: false }, cards: RUN, defs: ['man', 'man', 'zone', 'man_blitz'], level: 2,
      score: (sim, r) => (r.team === 'O' ? r.x - sim.los : 0), text: (v) => '推进 ' + v + ' 码',
    },
    rush: {
      human: { O: false, D: true }, cards: PASS, defs: ['man_blitz'], level: 2, los: 25,
      init: (sim) => { sim.lockCtrl = true; sim.ctrl.D = sim.defenders().find((d) => d.rush).id; },
      tick: (sim) => { if (sim.t < 2.2 && sim.qb) sim.qb.want = null; }, // 四分卫前 2.2 秒不出手：留给冲传手时间
      score: (sim, r) => (r.kind === 'flagPull' && !sim.events.some((e) => e.type === 'throw' || e.type === 'handoff') ? 1 : 0), text: (v) => (v ? '擒杀！' : '他出手了'),
    },
    cover: {
      human: { O: false, D: true }, cards: PASS, defs: ['man', 'man', 'zone'], level: 2,
      init: (sim) => { sim.lockCtrl = true; sim.ctrl.D = (sim.defenders().find((d) => d.assign && d.assign.role === 'WR1') || sim.defenders()[0]).id; },
      score: (sim, r) => (sim.events.some((e) => e.type === 'catch') ? Math.max(0, r.x - sim.los) : 0), text: (v, sim) => (sim.events.some((e) => e.type === 'catch') ? '让他推进了 ' + v + ' 码' : '没让他接到'),
    },
  };

  function runDrill(body, st, d) {
    const cfg = SETUP[d.id], page = body.parentNode;
    page.dataset.view = 'drill';
    const inner = YQ.h('div', { class: 'page-inner' });
    const hudN = YQ.h('span', { class: 'chip navy' }), hudS = YQ.h('span', { class: 'n' });
    inner.append(YQ.h('div', { class: 'drill-hud' }, hudN, YQ.h('div', null, hudS, YQ.h('div', { class: 'l' }, d.unit)), YQ.h('div', { class: 'small muted', style: { flex: 1 } }, d.tip)),
      YQ.h('div', { class: 'clipwrap', style: { aspectRatio: '2.1 / 1', maxHeight: '54vh', borderRadius: 'var(--r-lg)' } }, YQ.h('canvas')),
      YQ.h('div', { class: 'row' }, YQ.btn('结束训练', () => finish(true), 'btn-sm'), YQ.h('span', { class: 'small muted' }, '拖动屏幕移动白圈队员；当四分卫时点接球人传球')));
    YQ.clear(body); body.append(inner);
    const canvas = inner.querySelector('canvas');
    const renderer = new YQ.Renderer(canvas);
    renderer.fitYards = 20; renderer.zoomMax = 3; // 画面高度只看 20 码宽，人画大一点
    const boxEl = canvas.parentNode;
    const stickEl = YQ.h('div', { class: 'stick' }, YQ.h('i'));
    if (boxEl) { boxEl.style.touchAction = 'none'; boxEl.appendChild(stickEl); }
    const footHint = body.querySelector('.row .small.muted');
    if (footHint && YQ.touchUI && YQ.touchUI()) footHint.textContent = '按住草地拖出摇杆移动白圈队员；四分卫持球时点接球人传球（按住先看瞄准线、滑到空地取消）';
    const input = new YQ.Input(canvas, renderer, stickEl, stickEl.firstChild);
    input.attach();
    const rng = U.makeRng((Date.now() & 0xffff) ^ U.hashStr(d.id));
    let round = 0, total = 0, sim = null, dead = 0, alive = true, raf = 0, results = [];
    const hook = { cfgId: d.id, human: cfg.human, renderer, get sim() { return sim; }, get round() { return round; } };
    App._drill = hook; // 自动化测试只读检查用
    const colO = '#ff7a1a', colD = '#2f6fed';
    const next = () => {
      round++;
      if (round > d.rounds) return finish(false);
      hudN.textContent = '第 ' + round + ' / ' + d.rounds + ' 次';
      hudS.textContent = Math.round(total * 10) / 10;
      const dir = { init: cfg.init || NOOP, tick: cfg.tick || NOOP };
      sim = new YQ.Sim(rng.int(1, 1e9));
      const los = cfg.los || 20 + rng.int(0, 8);
      sim.setup({ los, offCall: { cardId: rng.pick(cfg.cards).id, mirror: rng.chance(0.5) }, defCall: { id: rng.pick(cfg.defs) }, human: cfg.human, levels: { def: cfg.level, off: cfg.level }, director: dir });
      sim.contactRule = true;
      sim.snap();
      dead = 0;
    };
    const finish = (early) => {
      if (!alive) return;
      alive = false; cancelAnimationFrame(raf); input.detach();
      if (App._drill === hook) App._drill = null;
      const score = Math.round(total * 10) / 10;
      const g = d.goal;
      const hit = (k) => (d.lowerBetter ? score <= g[k] : score >= g[k]);
      const stars = early ? 0 : hit(2) ? 3 : hit(1) ? 2 : hit(0) ? 1 : 0;
      if (!early) st.update((p) => { if (!p.drills[d.id] || p.drills[d.id].stars < stars || (p.drills[d.id].stars === stars && (d.lowerBetter ? score < p.drills[d.id].score : score > p.drills[d.id].score))) p.drills[d.id] = { stars, score }; });
      const p = st.get();
      if (L.DRILLS.every((x) => (p.drills[x.id] || {}).stars >= 2)) YQ.MatchUI.award('b_drill_all');
      if (stars >= 2) YQ.sfx('td');
      const md = YQ.modal({ title: early ? '训练结束' : stars === 3 ? '三星！' : stars === 2 ? '两星，过关！' : stars === 1 ? '一星' : '再练一次', sub: d.name + ' · ' + d.rounds + ' 次' });
      md.body.append(YQ.h('div', { class: 'result-big' }, YQ.h('div', { class: 'n' }, score + ' ' + d.unit), UI.stars(stars, 3)), YQ.h('p', { class: 'small muted' }, '目标：' + (d.lowerBetter ? '不超过 ' : '达到 ') + g[1] + ' ' + d.unit + ' 两星，' + (d.lowerBetter ? '不超过 ' : '达到 ') + g[2] + ' 三星'));
      md.setActions([{ label: '返回列表', icon: 'back', onClick: () => App.go('learn', { tab: 'drills' }) }, { label: '再练一次', cls: 'btn-primary', icon: 'refresh', onClick: () => App.go('learn', { tab: 'drills', drill: d.id }) }]);
    };
    let last = performance.now();
    const frame = (now) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      renderer.resize(); renderer.step(dt);
      const inp = input.poll();
      if (sim && sim.phase === 'live') {
        if (sim.setInput) { sim.setInput('O', cfg.human.O ? inp : null); sim.setInput('D', cfg.human.D ? inp : null); }
        else sim.inputs = { O: cfg.human.O ? inp : null, D: cfg.human.D ? inp : null };
        let acc = dt; let guard = 0;
        while (acc >= YQ.SIM.DT && sim.phase === 'live' && guard++ < 8) { sim.tick(); acc -= YQ.SIM.DT; }
      } else if (sim) {
        dead += dt;
        if (dead > 1.5) next();
      }
      if (sim && sim.phase === 'dead' && !sim._scored) {
        sim._scored = true;
        const v = Math.round(cfg.score(sim, sim.result) * 10) / 10;
        total += v; results.push(v);
        hudS.textContent = Math.round(total * 10) / 10;
        renderer.pop(sim.result.x, sim.result.y, cfg.text(v, sim), v > 0 && !d.lowerBetter ? '#ffd23f' : '#fff', true);
      }
      if (sim) {
        const view = YQ.viewFromSim(sim, { routes: cfg.human.O && sim.carrierRef === sim.qb });
        renderer.camera(25 + 3);
        const opt = { colO, colD, nameO: '进攻', nameD: '防守', showRush: !sim.released, hints: cfg.human.O && App.settings.hints && sim.carrierRef === sim.qb && !sim.released ? sim.eligible.map((q) => q.id) : null };
        if (cfg.human.O && sim.ball.status === 'held' && sim.carrierRef && sim.carrierRef.side === 'O' && input.aim) {
          const fp = renderer.toField(input.aim.sx, input.aim.sy);
          const reach = input.aim.pressing ? Math.max(3.4, 52 / renderer.cam.s) : Math.max(2.4, 38 / renderer.cam.s);
          const best = YQ.FX.resolvePassTarget(view.players, sim.carrierRef.id, input.aim.pressedId, fp.x, fp.y, input.aim.dragPx || 0, reach, YQ.FX.PASS_SLIP_PX);
          if (best) opt.aim = { fromX: sim.carrierRef.x, fromY: sim.carrierRef.y, x: best.x, y: best.y, targetId: best.id, role: best.role, open: true, press: input.aim.pressing };
        }
        opt.touchUI = !!(YQ.touchUI && YQ.touchUI());
        renderer.draw(view, opt);
      }
    };
    input.hitTest = (fx, fy, sx, sy, pointerType) => {
      if (!sim || sim.phase !== 'live' || !cfg.human.O || !sim.carrierRef || sim.carrierRef.side !== 'O' || sim.ball.status !== 'held') return false;
      const reach = pointerType === 'touch' ? Math.max(3.4, 52 / renderer.cam.s) : Math.max(2.4, 38 / renderer.cam.s);
      const q = YQ.FX.nearestReceiver(sim.players, sim.carrierRef.id, fx, fy, reach);
      return q ? { kind: 'pass', id: q.id } : false;
    };
    input.onPassTap = (info) => {
      if (!sim || sim.phase !== 'live' || !cfg.human.O || !sim.carrierRef || sim.ball.status !== 'held') return;
      const reach = Math.max(3.4, 52 / renderer.cam.s);
      const best = YQ.FX.resolvePassTarget(sim.players, sim.carrierRef.id, info.pressedId, info.fx, info.fy, info.dragPx, reach, YQ.FX.PASS_SLIP_PX);
      if (best) { sim.queueCmd('O', { action: 'throw', targetId: best.id }); renderer.ring(best.x, best.y, '#fff'); }
    };
    next();
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); input.detach(); if (App._drill === hook) App._drill = null; };
  }

  /* ================= 小裁判 ================= */
  function refTitle(b) { return b >= 10 ? '国际级' : b >= 8 ? '国家级' : b >= 6 ? '见习' : '新手上岗'; }
  function referee(body, st) {
    const page = body.parentNode;
    delete page.dataset.view;
    const p = st.get();
    const rng = U.makeRng((Date.now() & 0xffff) ^ (p.stats.refs * 7919));
    // 组卷：到期的错题 → 没见过的题 → 其余；保证至少 2 道“合法”题
    const pool = L.QUIZ.slice(), pick = [];
    const take = (q) => { pick.push(q); pool.splice(pool.indexOf(q), 1); };
    const put = (q) => { pool.push(q); pick.splice(pick.indexOf(q), 1); };
    const dueIds = st.dueReviews(4);
    for (const rid of dueIds) { const q = pool.find((x) => x.answer === rid); if (q) take(q); }
    for (const q of shuffle(pool.filter((x) => !x.answer || !p.codex[x.answer]), rng)) if (pick.length < 10) take(q);
    for (const q of shuffle(pool, rng)) if (pick.length < 10) take(q);
    const legalNeed = 2 - pick.filter((q) => !q.answer).length;
    if (legalNeed > 0) {
      const spares = shuffle(pool.filter((x) => !x.answer), rng);
      for (let k = 0; k < legalNeed && k < spares.length; k++) {
        const victim = pick.find((x) => x.answer && !dueIds.includes(x.answer)); // 换掉一道普通犯规题，错题留着
        if (!victim) break;
        put(victim); take(spares[k]);
      }
    }
    shuffle(pick, rng);
    const inner = YQ.h('div', { class: 'page-inner' });
    const bar = YQ.h('i');
    const head = YQ.h('div', { class: 'qcard' },
      YQ.h('div', { class: 'qhead' }, YQ.h('b', null, '第 1 / ' + pick.length + ' 题'), YQ.h('span', { class: 'chip navy' }, '裁判等级：' + refTitle(p.refBest || 0))),
      YQ.h('div', { class: 'qbar' }, bar),
      YQ.h('p', { class: 'muted small' }, '看一段回放，判断为什么吹哨——也许根本没有犯规。答错的规则过几天会再出现。'));
    const host = YQ.h('div', { class: 'stack' });
    const foot = YQ.h('div', { class: 'row' }, YQ.btn('退出', () => App.go('learn', { tab: 'lessons' }), 'btn-sm'));
    inner.append(head, host, foot);
    YQ.clear(body); body.append(inner);
    let i = 0, ok = 0, alive = true, player = null;
    const step = () => {
      if (player) { player.destroy(); player = null; }
      YQ.clear(host);
      if (!alive) return;
      if (i >= pick.length) return result();
      head.querySelector('b').textContent = '第 ' + (i + 1) + ' / ' + pick.length + ' 题 · 已答对 ' + ok;
      bar.style.width = (100 * i) / pick.length + '%';
      const q = pick[i];
      const card = UI.quizCard(q, { title: '你是裁判：该怎么判？', seed: rng.int(1, 1e9) });
      player = card._player;
      host.append(card);
      card.scrollIntoView({ block: 'start' });
      card._done.then(({ ok: good }) => {
        if (!alive) return;
        i++; if (good) ok++;
        if (q.answer) st.markQuiz(q.answer, good);
        st.update((pp) => { pp.stats.refs++; if (good) pp.stats.refsOk++; });
        host.append(YQ.btn(i >= pick.length ? '看成绩' : '下一题', () => step(), 'btn-primary btn-lg', 'next'));
        host.lastChild.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    };
    const result = () => {
      st.update((pp) => { pp.refBest = Math.max(pp.refBest || 0, ok); });
      YQ.MatchUI.checkBadges({ st });
      bar.style.width = '100%';
      if (ok >= 6) YQ.sfx('td'); else YQ.sfx('bad');
      host.append(YQ.h('div', { class: 'result-big' }, YQ.h('div', { class: 'n' }, ok + ' / ' + pick.length), YQ.h('div', { class: 't' }, refTitle(ok) + '裁判 · 历史最好 ' + st.get().refBest + ' 题')),
        YQ.h('p', { class: 'muted' }, ok >= 6 ? '答错的规则会记进错题，过几天再出现。比赛里的“裁判时刻”考的是同样的题。' : '先去上两节规则课，看看“合法”和“犯规”的对比，再来判。'),
        YQ.h('div', { class: 'row' }, YQ.btn('再来一轮', () => App.go('learn', { tab: 'referee' }), 'btn-primary', 'refresh'), YQ.btn('去上规则课', () => App.go('learn', { tab: 'lessons' }), '', 'book')));
    };
    step();
    return () => { alive = false; if (player) player.destroy(); };
  }

  YQ.Drill = { menu, referee, runDrill };
})();
