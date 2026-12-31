/* 腰旗小将 · 教练工具：战术板、口令码、掌握度查看、场地练习对照
 * 战术板画出来的战术存进当前队员档案：保存时注册成一个新阵型 + 新路线，比赛里的战术卡就会多出这些“自定义战术”。
 */
(function () {
  const YQ = window.YQ;
  const U = YQ.Util, R = YQ.RULES, P = YQ.PLAYS, L = YQ.LEARN, App = YQ.App, UI = YQ.UI;
  const F = R.FOULS, CY = R.FIELD.width / 2;
  const NOOP = () => null;
  const LOS = 20;
  const abs = (pts) => (pts || []).map(([dx, dy]) => [dx, { tag: 'abs', dy }]);

  /* ---------- 自定义战术的注册与恢复 ---------- */
  // saved = {id, name, base, type, slots, routes, rbPathPts}
  function register(saved) {
    const fid = 'f_' + saved.id;
    P.formations[fid] = { name: saved.name, slots: JSON.parse(JSON.stringify(saved.slots)) };
    const card = { id: saved.id, name: saved.name, formation: fid, base: saved.base, type: saved.type, tip: '教练的自定义战术', assign: {} };
    for (const role of Object.keys(saved.routes || {})) {
      const rk = 'u_' + saved.id + '_' + role;
      P.routes[rk] = { pts: abs(saved.routes[role]), deep: false };
      card.assign[role] = rk;
    }
    if (saved.type === 'run') { card.rbPath = 'u_' + saved.id + '_rb'; P.rbPaths[card.rbPath] = abs(saved.rbPathPts || P.rbPaths.inside); }
    if (!P.cardById[card.id]) { P.cards.push(card); P.cardById[card.id] = card; } else Object.assign(P.cardById[card.id], card);
    return card;
  }
  YQ.Codec.reloadCustom = function () {
    const p = App.store.get();
    if (!p || !p.customPlays) return;
    for (const cp of p.customPlays) {
      if (cp.slots) register(cp).owner = p.id; // 战术板上画的（带站位）
      else YQ.Codec.install({ id: cp.id, formation: cp.base || 'spread', mirror: false, type: cp.type || 'pass' }, cp.routes || {}, cp.name).owner = p.id; // 口令码导入的
    }
  };

  /* ---------- 页面 ---------- */
  function mount(root, params) {
    const st = App.store;
    YQ.Codec.reloadCustom();
    const TABS = [['board', '战术板'], ['code', '口令码'], ['mastery', '掌握度'], ['drills', '场地练习']];
    let tab = params.tab || 'board';
    const page = YQ.h('div', { class: 'page' });
    const body = YQ.h('div', { class: 'page-body' });
    const tabs = YQ.h('div', { class: 'seg', style: { flex: 'none' } });
    page.append(YQ.h('div', { class: 'page-top' }, YQ.btn(null, () => App.go('home'), 'btn-ghost btn-icon', 'back'), YQ.h('div', { class: 'title' }, '教练工具'), tabs), body);
    root.append(page);
    let cleanup = null;
    const show = (t) => {
      if (cleanup) { cleanup(); cleanup = null; }
      tab = t; YQ.clear(tabs); YQ.clear(body);
      for (const [id, name] of TABS) tabs.append(YQ.h('button', { class: id === t ? 'on' : '', type: 'button', onclick: () => show(id) }, name));
      cleanup = ({ board: boardView, code: codeView, mastery: masteryView, drills: drillsView })[t](body, st, params || {});
    };
    show(tab);
    return () => { if (cleanup) cleanup(); };
  }

  /* ---------- 在一块画布上让电脑打一档（战术板演示、口令码预览共用） ---------- */
  function arena(canvas, opt, md) {
    if (canvas._stop) canvas._stop();
    const r = new YQ.Renderer(canvas);
    r.fitYards = 20; r.zoomMax = 3; // 画面高度只看 20 码宽，人画大一点
    const sim = new YQ.Sim((Math.random() * 1e9) >>> 0);
    sim.setup({ los: opt.los || 25, offCall: { cardId: opt.card.id, mirror: !!opt.mirror }, defCall: { id: opt.defId || 'man' }, human: { O: false, D: false }, levels: { def: opt.level || 2, off: opt.level || 2 } });
    sim.contactRule = true;
    sim.snap();
    let alive = true, raf = 0, hold = 0, last = performance.now();
    const stop = () => { alive = false; cancelAnimationFrame(raf); canvas._stop = null; };
    canvas._stop = stop;
    sim.on((e) => { if (e.type === 'flagPull') YQ.sfx('rip'); if (e.type === 'catch') YQ.sfx('catch'); if (e.type === 'touchdown') YQ.sfx('td'); });
    const frame = (now) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      r.resize(); r.step(dt);
      let acc = dt, guard = 0;
      while (acc >= YQ.SIM.DT && sim.phase === 'live' && guard++ < 8) { sim.tick(); acc -= YQ.SIM.DT; }
      if (sim.phase !== 'live') {
        hold += dt;
        if (hold > 0.3 && !sim._pop) {
          sim._pop = true;
          const res = sim.result;
          const txt = res.foul ? F[res.foul].name : res.kind === 'touchdown' ? '达阵！' : res.kind === 'flagPull' ? (res.team === 'O' ? '被拔旗，推进 ' + Math.round(res.x - sim.los) + ' 码' : '拔旗！') : '传球未完成';
          r.pop(res.x, res.y, txt, '#fff', true);
        }
      }
      r.camera(sim.ball ? sim.ball.x : 25);
      r.draw(YQ.viewFromSim(sim, { routes: true }), { colO: '#ff7a1a', colD: '#2f6fed', nameO: '进攻', nameD: '防守', showRush: !sim.released, showRoutes: !sim.released && sim.t < 0.5 });
    };
    raf = requestAnimationFrame(frame);
    if (md) YQ.MatchUI.onModalGone(md, stop);
    return stop;
  }
  function playModal(title, sub, opt) {
    const md = YQ.modal({ title, sub, wide: true });
    const w = YQ.h('div', { class: 'clipwrap' }, YQ.h('canvas'));
    md.body.append(w);
    arena(w.querySelector('canvas'), opt, md);
    md.setActions([
      { label: '对「盯人」打', onClick: () => arena(w.querySelector('canvas'), Object.assign({}, opt, { defId: 'man' }), md) },
      { label: '对「冲传」打', onClick: () => arena(w.querySelector('canvas'), Object.assign({}, opt, { defId: 'man_blitz' }), md) },
      { label: '对「区域」打', onClick: () => arena(w.querySelector('canvas'), Object.assign({}, opt, { defId: 'zone' }), md) },
      { label: '关闭', cls: 'btn-primary', icon: 'check' }]);
    return md;
  }

  /* ================= 战术板 ================= */
  function boardView(body, st) {
    const edit = { base: 'spread', formation: 'spread', type: 'pass', mirror: false, slots: {}, routes: {}, rbPath: null, name: '', id: null };
    const inner = YQ.h('div', { class: 'page-inner' });
    const canvas = YQ.h('canvas');
    const wrap = YQ.h('div', { class: 'board-wrap' }, canvas);
    const renderer = new YQ.Renderer(canvas);
    renderer.fitYards = 26; renderer.zoomMax = 3.2;
    let tool = 'route', defId = 'man', selRole = null, drag = null, alive = true, raf = 0;
    const nameEl = YQ.h('span', { class: 'chip flag', style: { fontSize: 'var(--fs-base)' } });
    const sheetEl = YQ.h('div', { class: 'playsheet' });
    const toolBtns = {};
    const defBtns = [];
    const sync = () => {
      for (const k of Object.keys(toolBtns)) toolBtns[k].classList.toggle('btn-navy', tool === k);
      for (const b of defBtns) b.classList.toggle('on', b._id === defId);
      nameEl.textContent = edit.name || '（未命名战术）';
    };
    const slotsNow = () => Object.assign({}, P.formations[edit.formation].slots, edit.slots);
    const view = () => {
      const v = YQ.formationView({ id: 'draft', name: '草稿', formation: edit.formation, type: edit.type }, edit.mirror, LOS, defId, 2);
      const m = edit.mirror ? -1 : 1;
      const simLike = Object.create(YQ.Sim.prototype);
      simLike.los = LOS;
      for (const q of v.players) {
        const s = edit.slots[q.role];
        if (!s) continue;
        const back = Math.min(LOS - 0.3, Math.max(LOS + s[0], 0.5));
        q.x = s[0] >= 0 ? LOS : back; q.y = CY + m * s[1];
      }
      v.routes = [];
      for (const role of Object.keys(edit.routes)) {
        const q = v.players.find((x) => x.role === role);
        if (q && edit.routes[role].length) v.routes.push({ role, pts: simLike.resolvePts(abs(edit.routes[role]), q, m) });
      }
      if (edit.rbPath) { const q = v.players.find((x) => x.role === 'RB'); if (q) v.routes.push({ role: 'RB', run: true, pts: simLike.resolvePts(abs(edit.rbPath), q, m) }); }
      for (const q of v.players) q.ctrl = q.side === 'O' && q.role === selRole;
      return v;
    };
    App._board = { renderer, get edit() { return edit; }, view }; // 自动化测试只读检查用
    const draw = () => {
      renderer.resize();
      renderer.camera(LOS + 9); // 右边露出对方端区，画路线时看得到达阵区
      renderer.draw(view(), { colO: '#ff7a1a', colD: '#2f6fed', nameO: '进攻', nameD: '防守', showRoutes: true, zones: UI.zonesOf(defId) });
    };
    const frame = (now) => { if (!alive) return; raf = requestAnimationFrame(frame); renderer.step(0.016); draw(); };
    // 画布上的拖动：画路线 / 挪站位
    const toField = (e) => { const r = canvas.getBoundingClientRect(); return renderer.toField(e.clientX - r.left, e.clientY - r.top); };
    const posOf = (role) => {
      const s = slotsNow()[role];
      return { x: s[0] >= 0 ? LOS : Math.min(LOS - 0.3, Math.max(LOS + s[0], 0.5)), y: CY + (edit.mirror ? -1 : 1) * s[1] };
    };
    canvas.addEventListener('pointerdown', (e) => {
      const f = toField(e);
      let best = null, bd = 2.2;
      for (const role of Object.keys(slotsNow())) { const q = posOf(role); const d = U.dist(q.x, q.y, f.x, f.y); if (d < bd) { bd = d; best = role; } }
      if (!best) return;
      selRole = best;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      if (tool === 'route') {
        if (best === 'QB') { YQ.toast('四分卫开球后自己跑，不用画路线'); return; }
        if (edit.type === 'run' && best !== 'RB') { YQ.toast('跑球战术只画跑锋的路线'); return; }
        drag = { role: best, pts: [] };
        if (edit.type === 'run' && best === 'RB') edit.rbPath = []; else edit.routes[best] = [];
      } else drag = { role: best, pts: null };
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const f = toField(e), m = edit.mirror ? -1 : 1;
      const rel = [Math.round((f.x - LOS) * 2) / 2, Math.round((f.y - CY) * m * 2) / 2];
      if (drag.pts) {
        const last = drag.pts[drag.pts.length - 1] || posOf(drag.role);
        if (U.dist(last.x, last.y, f.x, f.y) >= 0.9) {
          drag.pts.push({ x: f.x, y: f.y });
          if (edit.type === 'run' && drag.role === 'RB') edit.rbPath.push(rel); else edit.routes[drag.role].push(rel);
        }
      } else {
        edit.slots[drag.role] = rel;
        if (rel[0] >= -0.3 && drag.role !== 'C') YQ.toast(drag.role + ' 站到了开球线上或前面：开球后他就是合法的接球人', '', 1500);
      }
      e.preventDefault();
    });
    const up = () => {
      if (!drag) return;
      if (drag.pts && !drag.pts.length) { if (edit.type === 'run' && drag.role === 'RB') edit.rbPath = null; else delete edit.routes[drag.role]; }
      drag = null;
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    // 把编辑中的内容做成一张能打的卡（不进战术册，只用于演示和生成口令码）
    const build = (id) => {
      const saved = { id, name: edit.name || '草稿', base: edit.base, type: edit.type, slots: slotsNow(), routes: JSON.parse(JSON.stringify(edit.routes)), rbPathPts: edit.rbPath ? JSON.parse(JSON.stringify(edit.rbPath)) : null };
      const card = register(saved);
      const i = P.cards.indexOf(card);
      if (i >= 0) P.cards.splice(i, 1); // 临时卡：能被 Sim 找到，但不进战术册
      P.formations['f_' + id].name = saved.name;
      return card;
    };
    const sheet = () => {
      YQ.clear(sheetEl);
      for (const c of P.cards) {
        const el = YQ.h('button', { class: 'playcard' + (edit.id === c.id ? ' sel' : ''), type: 'button', onclick: () => load(c) }, YQ.h('canvas'), YQ.h('div', { class: 'nm' }, c.name), YQ.h('div', { class: 'tp' }, c.type === 'run' ? '跑球' : '传球'));
        sheetEl.append(el);
        requestAnimationFrame(() => YQ.drawPlayMini(el.querySelector('canvas'), { card: c }));
      }
    };
    const load = (c) => {
      edit.id = c.id; edit.name = c.name; edit.formation = c.formation; edit.base = c.base || c.formation; edit.type = c.type; edit.mirror = false;
      edit.slots = {};
      edit.routes = YQ.Codec.cardRoutes(Object.assign({}, c, { mirror: false }));
      edit.rbPath = edit.type === 'run' && edit.routes.RB ? edit.routes.RB : null;
      if (edit.type === 'run') delete edit.routes.RB;
      sheet(); sync();
    };
    const save = () => {
      const name = window.prompt('给这个战术起个名字（8 个字以内）', edit.name || '');
      if (name == null) return;
      if (!name.trim()) return YQ.toast('名字不能为空', 'bad');
      const id = edit.id && edit.id.startsWith('c_') ? edit.id : 'c_' + Math.random().toString(36).slice(2, 8);
      const saved = { id, name: name.trim().slice(0, 8), base: edit.base, type: edit.type, slots: slotsNow(), routes: JSON.parse(JSON.stringify(edit.routes)), rbPathPts: edit.rbPath ? JSON.parse(JSON.stringify(edit.rbPath)) : null };
      register(saved).owner = (st.get() || {}).id || null;
      edit.id = id; edit.name = saved.name;
      st.update((pp) => { pp.customPlays = (pp.customPlays || []).filter((x) => x.id !== id); pp.customPlays.push(saved); });
      YQ.toast('已存进战术册：比赛选战术时能选到', 'good');
      sheet(); sync();
    };
    const tools = YQ.h('div', { class: 'board-tools' });
    const mkTool = (id, label, icon) => { const b = YQ.btn(label, () => { tool = id; sync(); }, 'btn-sm', icon); toolBtns[id] = b; return b; };
    tools.append(mkTool('route', '画路线', 'pencil'), mkTool('move', '挪站位', 'run'), YQ.btn('左右镜像', () => { edit.mirror = !edit.mirror; }, 'btn-sm', 'swap'),
      YQ.btn('清空路线', () => { edit.routes = {}; edit.rbPath = null; }, 'btn-sm', 'x'), YQ.h('span', { class: 'small muted' }, '对方防守：'));
    const defSeg = YQ.h('div', { class: 'seg' });
    for (const d of P.defense) { const b = YQ.h('button', { type: 'button', onclick: () => { defId = d.id; sync(); } }, d.short); b._id = d.id; defBtns.push(b); defSeg.append(b); }
    tools.append(defSeg);
    const segForm = YQ.h('div', { class: 'seg' }), segType = YQ.h('div', { class: 'seg' });
    for (const [fid, f] of Object.entries(P.formations)) {
      if (fid.startsWith('f_')) continue;
      const b = YQ.h('button', { type: 'button', onclick: (e) => { edit.formation = fid; edit.base = fid; edit.id = null; edit.slots = {}; for (const x of segForm.children) x.classList.remove('on'); e.currentTarget.classList.add('on'); } }, f.name);
      if (fid === 'spread') b.classList.add('on');
      segForm.append(b);
    }
    [['pass', '传球'], ['run', '跑球']].forEach(([k, n], i) => segType.append(YQ.h('button', { type: 'button', class: i === 0 ? 'on' : '', onclick: (e) => { edit.type = k; edit.id = null; for (const x of segType.children) x.classList.remove('on'); e.currentTarget.classList.add('on'); } }, n)));
    inner.append(
      YQ.h('div', { class: 'row between' }, nameEl, YQ.h('div', { class: 'row' }, YQ.h('span', { class: 'small muted' }, '阵型'), segForm, segType)),
      wrap, tools,
      YQ.h('p', { class: 'board-help' }, '「画路线」：从一个队员身上按住拖动，路线跟着手指画出来。「挪站位」：拖动队员改站位。画完让电脑打一遍看看效果。'),
      YQ.h('div', { class: 'row' }, YQ.btn('让电脑打一遍', () => playModal('电脑打一遍：' + (edit.name || '草稿'), '可以换不同的防守打法看效果', { los: LOS + 5, card: build('draft'), defId, level: 2 }), 'btn-primary', 'play'),
        YQ.btn('存进战术册', () => save(), 'btn-teal', 'check'),
        YQ.btn('口令与口令码', () => { const c = build('draft'); const md = YQ.modal({ title: '口令与口令码', sub: '口令念给队员听；口令码可以发到另一台设备导入' }); md.body.append(YQ.h('div', { class: 'panel' }, YQ.h('b', null, '口令：'), YQ.Codec.readable(c)), YQ.h('p', { class: 'small muted' }, '口令码（不含改过的站位）：'), YQ.h('textarea', { class: 'code', readonly: true, value: YQ.Codec.encode(c) })); md.setActions([{ label: '关闭', cls: 'btn-primary', icon: 'check' }]); }, '', 'share')),
      YQ.h('div', { class: 'sec-title' }, YQ.h('h2', null, '战术册'), YQ.h('span', null, '点一张载入，改完另存')),
      sheetEl);
    YQ.clear(body); body.append(inner);
    load(P.cardById.quick_out);
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); if (App._board && App._board.renderer === renderer) App._board = null; };
  }

  /* ================= 口令码 ================= */
  function codeView(body, st, params) {
    const inner = YQ.h('div', { class: 'page-inner' });
    let cur = P.cardById.quick_out;
    const codeTa = YQ.h('textarea', { class: 'code', readonly: true });
    const sayEl = YQ.h('p', { style: { fontSize: '1.15rem' } });
    const inTa = YQ.h('textarea', { class: 'code', placeholder: 'YQP1-…' });
    const sheet = YQ.h('div', { class: 'playsheet' });
    const pick = (c) => { cur = c; for (const b of sheet.children) b.classList.toggle('sel', b._id === c.id); sayEl.textContent = YQ.Codec.readable(c); codeTa.value = YQ.Codec.encode(c); };
    for (const c of P.cards) {
      const el = YQ.h('button', { class: 'playcard', type: 'button', onclick: () => pick(c) }, YQ.h('canvas'), YQ.h('div', { class: 'nm' }, c.name));
      el._id = c.id;
      sheet.append(el);
      requestAnimationFrame(() => YQ.drawPlayMini(el.querySelector('canvas'), { card: c }));
    }
    inner.append(YQ.h('div', { class: 'panel' }, YQ.h('h3', null, '① 选一张战术'), sheet),
      YQ.h('div', { class: 'panel' }, YQ.h('h3', null, '② 口令（念给队员听）'), sayEl,
        YQ.h('p', { class: 'small muted', style: { marginTop: '0.5rem' } }, '口令码（发到另一台设备，在下面粘贴就能导入）：'), codeTa,
        YQ.h('div', { class: 'row', style: { marginTop: '0.4rem' } }, YQ.btn('复制口令码', async () => { try { await navigator.clipboard.writeText(codeTa.value); YQ.toast('已复制', 'good'); } catch (err) { YQ.toast('请长按上方文字复制'); } }, '', 'share'),
          YQ.btn('让电脑打一遍', () => playModal('电脑打一遍：' + cur.name, '', { los: 25, card: cur, defId: 'man', level: 2 }), 'btn-teal', 'play'))),
      YQ.h('div', { class: 'panel orange' }, YQ.h('h3', null, '③ 导入口令码'), inTa,
        YQ.btn('导入到战术册', () => {
          const d = YQ.Codec.decode(inTa.value);
          if (!d) return YQ.toast('口令码不对', 'bad');
          const name = window.prompt('给这个战术起个名字', '口令战术');
          if (name == null) return;
          const card = YQ.Codec.install(d.card, d.routes, name);
          card.owner = (st.get() || {}).id || null;
          st.update((pp) => { pp.customPlays = (pp.customPlays || []).concat([{ id: card.id, name: card.name, base: card.formation, type: card.type, routes: d.routes, rbPathPts: card.type === 'run' ? d.routes.RB || null : null }]); });
          YQ.toast('已导入：' + card.name, 'good');
          App.go('coach', { tab: 'code' });
        }, 'btn-primary', 'share')));
    YQ.clear(body); body.append(inner);
    pick(cur);
    if (params.import) inTa.value = params.import;
    return NOOP;
  }

  /* ================= 掌握度 ================= */
  const CELL = ['#fff', '#d8e4f5', '#bfe8e4', '#ffd9a8', '#ff9a52'];
  const masteryOf = (st, pr, ruleId) => st.masteryFor(pr.id, ruleId);
  function masteryView(body, st) {
    const inner = YQ.h('div', { class: 'page-inner' });
    const profs = st.data.profiles;
    const core = Object.keys(F).filter((id) => F[id].teach === 'core');
    inner.append(YQ.h('div', { class: 'panel' }, YQ.h('h3', null, '全班掌握度'), YQ.h('p', { class: 'small muted' }, '阶梯：没遇到 → 见过 → 会判（小裁判 / 裁判时刻答对）→ 会做 → 稳。'),
      YQ.h('div', { class: 'row', style: { marginTop: '0.3rem' } }, L.LADDER.map((n, i) => YQ.h('span', { class: 'chip', style: { background: CELL[i] } }, n)))));
    const head = YQ.h('tr', null, YQ.h('th', null, '规则'));
    for (const pr of profs) head.append(YQ.h('th', null, pr.name));
    const rows = L.CODEX.map((c) => {
      const tr = YQ.h('tr', null, YQ.h('td', null, c.title));
      for (const pr of profs) {
        const m = c.kind === 'foul' ? masteryOf(st, pr, c.id) : 0;
        tr.append(YQ.h('td', { style: { background: CELL[m] } }, m ? L.LADDER[m] : '—'));
      }
      return tr;
    });
    inner.append(YQ.h('div', { class: 'panel', style: { overflowX: 'auto' } }, YQ.h('table', { class: 'table' }, head, rows)));
    inner.append(YQ.h('div', { class: 'grid cols-2' }, profs.map((pr) => {
      const ok = core.filter((id) => masteryOf(st, pr, id) >= 2).length;
      const wrong = (pr.wrong || []).map((w) => (F[w.ruleId] ? F[w.ruleId].name : '')).filter(Boolean);
      return YQ.h('div', { class: 'panel' }, YQ.h('b', null, pr.name),
        YQ.h('div', { class: 'kv' }, '必学规则达到“会判”', YQ.h('b', null, ok + ' / ' + core.length)),
        YQ.h('div', { class: 'kv' }, '比赛', YQ.h('b', null, pr.stats.games + ' 场（' + pr.stats.wins + ' 胜 ' + pr.stats.draws + ' 平 ' + pr.stats.losses + ' 负）')),
        YQ.h('div', { class: 'kv' }, '裁判题答对', YQ.h('b', null, (pr.stats.refsOk || 0) + ' / ' + (pr.stats.refs || 0))),
        wrong.length ? YQ.h('div', { class: 'small', style: { marginTop: '0.2rem' } }, YQ.h('b', null, '待复习：'), wrong.join('、')) : null);
    })));
    YQ.clear(body); body.append(inner);
    return NOOP;
  }

  /* ================= 场地练习对照 ================= */
  function drillsView(body) {
    const inner = YQ.h('div', { class: 'page-inner' });
    inner.append(YQ.h('p', { class: 'muted' }, '每节规则课对应一个场上练习。训练课的顺序：游戏里上 5 分钟课 → 场上做练习 → 打一场；遇到判罚，让孩子自己说为什么吹哨。'));
    inner.append(YQ.h('div', { class: 'list' }, L.LESSONS.map((l) => YQ.h('div', { class: 'item', style: { cursor: 'default', alignItems: 'flex-start' } },
      YQ.h('span', { class: 'chip orange' }, String(l.no).padStart(2, '0')),
      YQ.h('div', { class: 't' }, YQ.h('b', null, l.title), YQ.h('div', { class: 'd' }, l.points.join(' ')),
        YQ.h('div', { class: 'd', style: { marginTop: '0.2em' } }, YQ.h('b', null, '场上练习：'), l.drill),
        YQ.h('div', { class: 'd' }, l.rules.map((r) => (F[r] ? F[r].name + '：' + ((L.COACH[r] || {}).drill || '') : (L.CODEX.find((c) => c.id === r) || {}).drill || '')).filter((x) => x.length > 3).join('；'))),
      YQ.btn('课堂演示', () => App.go('learn', { tab: 'lessons', lesson: l.id }), 'btn-sm', 'play')))));
    YQ.clear(body); body.append(inner);
    return NOOP;
  }

  YQ.App.screens.coach = { mount };
})();
