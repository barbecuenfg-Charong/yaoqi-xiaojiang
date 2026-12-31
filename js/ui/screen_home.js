/* 腰旗小将 · 首页、档案、设置、规则图鉴、徽章、挑战码 */
(function () {
  const YQ = window.YQ;
  const U = YQ.Util, R = YQ.RULES, P = YQ.PLAYS, L = YQ.LEARN, App = YQ.App, UI = YQ.UI;
  const F = R.FOULS, S = YQ.SEASON;
  const LV = (n) => (YQ.AI.DEF_LEVELS[n] || YQ.AI.DEF_LEVELS[1]).name;

  const BALL = '<svg class="ball" viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="32" cy="34" rx="25" ry="16" transform="rotate(-28 32 34)" fill="#8a4b22" stroke="#4a2610" stroke-width="2.5"/><path d="M19 44l24-14" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M24 38l4.4 3.2M29.4 34.8l4.4 3.2M34.8 31.6l4.4 3.2" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><ellipse cx="24" cy="27" rx="7" ry="3.4" transform="rotate(-28 24 27)" fill="#fff" opacity=".22"/></svg>';
  const refTitle = (best) => (best >= 10 ? '国际级裁判' : best >= 8 ? '国家级裁判' : best >= 6 ? '见习裁判' : '还没当过裁判');
  const coreRules = () => Object.keys(F).filter((id) => F[id].teach === 'core');
  const coreOk = (st) => coreRules().filter((id) => st.mastery(id) >= 2).length;

  function tile(it) {
    return YQ.h('button', { class: 'tile ' + (it.cls || ''), type: 'button', onclick: () => YQ.tap() || it.onClick() },
      it.badge ? YQ.h('span', { class: 'badge-n' }, it.badge) : null,
      it.icon ? YQ.h('div', { class: 'tico' }, YQ.icon(it.icon)) : null,
      YQ.h('h3', null, it.title), it.desc ? YQ.h('p', null, it.desc) : null);
  }

  /* ================= 首页 ================= */
  function home(root) {
    const st = App.store, p = st.get(), s = p.stats, set = App.settings;
    const home = YQ.h('div', { class: 'home' });
    const inner = YQ.h('div', { class: 'home-inner' });
    home.append(inner);
    root.append(home);
    const badgeN = Object.keys(p.badges).length, tut = !p.tutorialDone;
    const passed = Object.values(p.scenarios || {}).filter((v) => v === 'ok').length;
    const drillStars = L.DRILLS.map((d) => (p.drills[d.id] ? p.drills[d.id].stars : 0));
    const dailyDone = p.daily && p.daily.date === U.ymd();

    inner.append(YQ.h('div', { class: 'home-head' },
      YQ.h('div', { class: 'logo' }, YQ.h('div', { html: BALL }), YQ.h('div', null, YQ.h('h1', null, '腰旗小将'), YQ.h('span', { class: 'tag' }, 'U10 五人制腰旗橄榄球 · 练规则感，练思路'))),
      YQ.h('div', { class: 'right' },
        YQ.h('button', { class: 'profile-chip', type: 'button', onclick: () => profilesModal() },
          YQ.h('span', { class: 'avatar', style: { background: p.color } }, p.name.slice(0, 1)), p.name, YQ.icon('next')),
        YQ.btn('怎么玩', () => YQ.Guide.openManual({ inMatch: false, onTutorial: () => App.go('match', { mode: 'tutorial', tutorial: true, level: 1, halfMinutes: 4, intro: '教学局：跟着教练条一步步来' }) }), 'btn btn-teal guide-entry', 'help'),
        YQ.btn(null, () => settingsModal(), 'btn btn-icon', 'settings'))));

    inner.append(YQ.h('section', { class: 'stadium' },
      YQ.h('div', { class: 'scoreboard' },
        YQ.h('div', { class: 'sb-row' }, '战绩', YQ.h('b', null, s.games ? s.wins + ' 胜 ' + s.draws + ' 平 ' + s.losses + ' 负' : '还没打过比赛')),
        YQ.h('div', { class: 'sb-row' }, '规则掌握（必学）', YQ.h('b', null, coreOk(st) + ' / ' + coreRules().length)),
        YQ.h('div', { class: 'sb-row' }, '裁判', YQ.h('b', null, refTitle(p.refBest || 0))),
        YQ.h('div', { class: 'sb-row' }, '徽章', YQ.h('b', null, badgeN + ' / ' + S.BADGES.length)),
        YQ.h('div', { class: 'sb-row' }, '今日挑战', YQ.h('b', { class: 'clockish' }, dailyDone ? p.daily.score + ' 分' : '未完成'))),
      YQ.h('button', { class: 'tile primary cta', type: 'button', onclick: () => YQ.tap() || (tut ? App.go('match', { mode: 'tutorial', tutorial: true, level: 1, halfMinutes: 4, intro: '教学局：跟着教练条一步步来' }) : quickSetup('quick')) },
        YQ.h('div', { class: 'tico' }, YQ.icon(tut ? 'coach' : 'play')),
        YQ.h('h3', null, tut ? '教学局' : '快速比赛'),
        YQ.h('p', null, tut ? '第一次来？跟着教练打一场，几分钟就会' : '5 对 5 整场：你选战术、你来打'),
        !tut && s.games ? YQ.h('span', { class: 'note' }, '对手：' + LV(App._lastLevel || 2)) : null)));

    const sec = (title, sub, items) => {
      inner.append(YQ.h('div', { class: 'sec-title' }, YQ.h('h2', null, title), sub ? YQ.h('span', null, sub) : null), YQ.h('section', { class: 'sec-grid' }, items.map(tile)));
    };
    sec('学规则', '先看对比，再自己判，最后上场试', [
      { icon: 'book', title: '规则课', cls: 'navy', badge: Object.keys(p.lessons).length + '/' + L.LESSONS.length, desc: L.LESSONS[0].title + '：' + L.LESSONS[0].goal, onClick: () => App.go('learn', { tab: 'lessons' }) },
      { icon: 'whistle', title: '小裁判', badge: p.refBest >= 6 ? refTitle(p.refBest) : '未上岗', desc: '看一段回放，你来判：' + L.QUIZ.length + ' 道判罚题', onClick: () => App.go('learn', { tab: 'referee' }) },
      { icon: 'grid', title: '规则图鉴', badge: coreOk(st) + '/' + coreRules().length, desc: L.CODEX.length + ' 条规则，每条一句口诀、一个场上练习', onClick: () => App.go('codex') },
    ]);
    sec('练本事', '带着目标打几个球', [
      { icon: 'target', title: '专项训练', desc: '四分卫、接球手、跑锋、冲传、盯人各一项', onClick: () => App.go('learn', { tab: 'drills' }) },
      { icon: 'bulb', title: '情景挑战', badge: passed + '/' + L.SCENARIOS.length, desc: '三档两码、两分钟追分……带着目标打', onClick: () => App.go('learn', { tab: 'scenarios' }) },
      { icon: 'calendar', title: '每日挑战', desc: dailyDone ? '今天完成了 ' + p.daily.score + ' 分，连续 ' + p.daily.streak + ' 天' : '每天一场同题赛，和同学比分数', onClick: () => startDaily() },
    ]);
    sec('打比赛', '换一种身份上场', [
      { icon: 'play', title: '只打进攻', desc: '防守交给电脑，专心练四分卫', onClick: () => quickSetup('offense') },
      { icon: 'shield', title: '只打防守', desc: '进攻交给电脑，专心练拔旗', onClick: () => quickSetup('defense') },
      { icon: 'coach', title: '教练模式', desc: '只叫战术，不碰队员：练“叫暂停和选战术”', onClick: () => quickSetup('coach') },
      { icon: 'users', title: '同屏双人', desc: '一人当进攻方操作，一人当防守教练', onClick: () => quickSetup('p2') },
      { icon: 'trophy', title: '赛季', badge: p.season ? S.TIERS[p.season.tier].name : '3 级', desc: p.season ? '进行中：' + S.TIERS[p.season.tier].name + ' 第 ' + ((p.season.round || 0) + 1) + ' 轮' : '新手赛 → 城市赛 → 全国赛，10 支球队', onClick: () => App.go('season') },
      { icon: 'flag', title: '教学局', cls: '', desc: tut ? '还没完成' : '再跟教练打一遍', onClick: () => App.go('match', { mode: 'tutorial', tutorial: true, level: 1, halfMinutes: 4 }) },
    ]);
    sec('教练工具', '训练课上投屏用', [
      { icon: 'board', title: '战术板', desc: '画路线、存战术、让电脑打给你看', onClick: () => App.go('coach', { tab: 'board' }) },
      { icon: 'share', title: '口令码', desc: '把战术编成一句口令，念给队员听', onClick: () => App.go('coach', { tab: 'code' }) },
      { icon: 'medal', title: '掌握度', desc: '每个孩子每条规则到了哪一级', onClick: () => App.go('coach', { tab: 'mastery' }) },
      { icon: 'users', title: '场地练习对照', desc: '每节课对应的场上练习', onClick: () => App.go('coach', { tab: 'drills' }) },
      { icon: 'eye', title: '课堂模式', desc: set.classroom ? '已开启：字更大，适合投屏' : '字更大、投影看得清', onClick: () => { set.classroom = !set.classroom; App.saveSettings(); App.go('home'); } },
      { icon: 'medal', title: '徽章', desc: badgeN + ' / ' + S.BADGES.length + ' 枚', onClick: () => App.go('badges') },
    ]);
    inner.append(YQ.h('div', { class: 'foot' },
      YQ.h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => codesModal() }, YQ.icon('share'), '挑战码与备份'),
      YQ.h('div', null, '规则依据：《国际腰旗橄榄球规则 2023》与中橄协 U 系列竞赛规程 · 犯规条目均标注原文行号'),
      YQ.h('div', null, '成绩只存在本机浏览器里，换设备请用“备份”带走')));
    return () => {};
  }

  function startDaily(code) {
    const st = App.store;
    let seed = U.todaySeed(), level = 1 + (new Date().getDay() % 4), pack = App.settings.pack, tag = '今天的挑战';
    if (code) { seed = code.seed; level = code.level; pack = code.pack || pack; tag = code.d === U.ymd() ? '今天的挑战' : code.d + ' 的挑战（重打）'; }
    App.go('match', {
      mode: 'daily', seed, level, pack, halfMinutes: code ? code.half || 6 : 6,
      intro: '每日挑战 · ' + tag + '：对手是「' + LV(level) + '」。大家用同一个种子，比谁分高。',
      onEnd: (e) => dailyResult(e, seed, level, pack),
    });
  }
  function dailyResult(e, seed, level, pack) {
    const st = App.store, d = st.get().daily || {};
    const code = 'YQC1.' + btoa(unescape(encodeURIComponent(JSON.stringify({ d: U.ymd(), seed, level, pack, half: 6 }))));
    const md = YQ.modal({ title: '每日挑战完成', sub: U.ymd() + ' · 同一个种子，大家可以比分数' });
    md.body.append(
      YQ.h('div', { class: 'result-big' }, YQ.h('div', { class: 'n' }, (d.score || 0) + ' 分'), YQ.h('div', { class: 't' }, e.scores.A + ' : ' + e.scores.B + ' · 连续 ' + (d.streak || 1) + ' 天')),
      YQ.h('div', { class: 'panel' }, YQ.h('b', null, '计分：'), '胜 10 / 平 5 / 负 0，再加净胜分（最多 7）和零犯规 3 分'),
      YQ.h('div', null, YQ.h('div', { class: 'small muted' }, '挑战码（发给同学，大家打同一场）：'), YQ.h('textarea', { class: 'code', readonly: true, value: code })));
    md.setActions([{ label: '回到首页', cls: 'btn-primary', icon: 'home', onClick: () => App.go('home') }]);
  }

  function segEl(opts, val, onPick) {
    const el = YQ.h('div', { class: 'seg' });
    const draw = () => {
      YQ.clear(el);
      for (const o of opts) el.append(YQ.h('button', { class: o.v === val() ? 'on' : '', type: 'button', onclick: () => { onPick(o.v); draw(); } }, o.label));
    };
    draw();
    return el;
  }
  function quickSetup(mode) {
    const set = App.settings;
    const v = { level: App._lastLevel || 2, pack: set.pack, first: 'coin' };
    const names = { quick: '快速比赛', offense: '只打进攻', defense: '只打防守', coach: '教练模式', p2: '同屏双人' };
    const md = YQ.modal({ title: names[mode] || '开始比赛', sub: { quick: '整场 5 对 5，你选战术、你操作队员。', offense: '你有球权时你打；换成防守就交给电脑。', defense: '对方进攻时你来防；轮到你进攻就交给电脑。', coach: '你只负责选战术和叫暂停，队员由电脑执行。', p2: '进攻方选战术并操作；防守方只看得到阵型，选防守战术，防守队员由电脑执行。' }[mode] });
    const row = (label, ctrl) => YQ.h('div', { class: 'row between', style: { gap: 'var(--sp-3)' } }, YQ.h('b', null, label), ctrl);
    const lvSeg = segEl([1, 2, 3, 4].map((n) => ({ v: n, label: LV(n) })), () => v.level, (x) => { v.level = x; });
    const pkSeg = segEl([{ v: 'u10', label: 'U10 赛事 2×12 分' }, { v: 'official', label: '官方标准 2×20 分' }], () => v.pack, (x) => { v.pack = x; });
    const fpSeg = segEl([{ v: 'coin', label: '猜硬币' }, { v: 'A', label: '我方' }, { v: 'B', label: '对方' }], () => v.first, (x) => { v.first = x; });
    md.body.append(row('对手水平', lvSeg), row('规则包', pkSeg), row('谁先进攻', fpSeg));
    md.setActions([{ label: '开始', cls: 'btn-primary', icon: 'play', onClick: () => {
      App._lastLevel = v.level;
      md.close();
      App.go('match', { mode, level: v.level, pack: v.pack, firstOff: v.first === 'coin' ? (Math.random() < 0.5 ? 'A' : 'B') : v.first });
    } }]);
  }

  /* ================= 弹层：档案 / 设置 / 挑战码 ================= */
  function profilesModal() {
    const st = App.store;
    const md = YQ.modal({ title: '谁来训练？', sub: '每个孩子一份档案：规则掌握度、徽章、赛季各自记录', closable: true, wide: true });
    const list = YQ.h('div', { class: 'list' });
    const draw = () => {
      YQ.clear(list);
      for (const p of st.data.profiles) {
        const cur = p.id === st.data.currentId;
        list.append(YQ.h('div', { class: 'item', style: cur ? { border: '2px solid var(--orange)' } : null, onclick: () => { st.switchProfile(p.id); draw(); } },
          YQ.h('span', { class: 'avatar', style: { background: p.color } }, p.name.slice(0, 1)),
          YQ.h('div', { class: 't' }, p.name, YQ.h('div', { class: 'd' }, '比赛 ' + p.stats.games + ' 场 · 徽章 ' + Object.keys(p.badges).length + ' 枚 · 规则 ' + coreRules().filter((id) => st.masteryFor(p.id, id) >= 2).length + '/' + coreRules().length)),
          YQ.btn('改名', () => { const n = window.prompt('新名字（8 个字以内）', p.name); if (n != null) { st.renameProfile(p.id, n); draw(); if (cur) App.go('home'); } }, 'btn-sm'),
          st.data.profiles.length > 1 ? YQ.btn('删除', () => YQ.confirm('删除「' + p.name + '」的档案？', '规则掌握度、徽章、赛季都会清掉，不能恢复。').then((ok) => { if (ok) { st.removeProfile(p.id); draw(); App.go('home'); } }), 'btn-sm btn-danger') : null));
      }
    };
    draw();
    md.body.append(list, YQ.h('div', { class: 'row' },
      YQ.h('input', { type: 'text', id: 'np-name', placeholder: '新队员名字', maxlength: '8' }),
      YQ.btn('新建档案', () => { const el = document.getElementById('np-name'); if (!el.value.trim()) return YQ.toast('先起个名字'); st.addProfile(el.value.trim()); md.close(); YQ.toast('欢迎，' + st.get().name + '！', 'good'); App.go('home'); }, 'btn-primary', 'user')));
    md.setActions([{ label: '关闭', cls: 'btn-primary', icon: 'check' }]);
  }

  function settingsModal() {
    const set = App.settings;
    const md = YQ.modal({ title: '设置', wide: true });
    const sw = (label, key, desc) => YQ.h('label', { class: 'switch', style: { justifyContent: 'space-between', width: '100%', padding: '0.35em 0', borderBottom: '1px dashed var(--line)' } },
      YQ.h('span', null, YQ.h('b', { style: { display: 'block' } }, label), desc ? YQ.h('span', { class: 'small muted' }, desc) : null),
      YQ.h('input', { type: 'checkbox', checked: set[key], onchange: (e) => { set[key] = e.target.checked; App.saveSettings(); } }));
    md.body.append(
      YQ.h('div', { class: 'panel' }, YQ.h('h3', null, '声音'), sw('音效', 'sound', '哨声、拔旗、达阵'), sw('读规则', 'voice', '裁判时刻和规则卡用语音读出来')),
      YQ.h('div', { class: 'panel' }, YQ.h('h3', null, '辅助'),
        YQ.h('div', { class: 'row between', style: { gap: 'var(--sp-3)', padding: '0.35em 0', flexWrap: 'wrap' } },
          YQ.h('b', null, '游戏速度（规则不变）'),
          segEl(YQ.FX.SPEED_STEPS.map((v) => ({ v, label: YQ.FX.speedLabel(v) + (v === 0.5 ? ' 慢练' : v === 1 ? ' 标准' : '') })), () => set.speed || 1, (x) => { set.speed = x; App.saveSettings(); })),
        sw('新手操作提示', 'guide', '没看过引导的档案打比赛时，自动显示怎么传、怎么跑、怎么拔旗的分步提示'), sw('空当提示', 'hints', '持球时，脚下有绿圈的接球人是空的'), sw('慢动作', 'slowMo', '快要被拔旗时放慢'), sw('裁判时刻', 'refMoments', '吹哨后请你当裁判（每场最多 3 次）')),
      YQ.h('div', { class: 'panel' }, YQ.h('h3', null, '比赛'), YQ.h('div', { class: 'row between' }, YQ.h('b', null, '默认规则包'), segEl([{ v: 'u10', label: 'U10 赛事' }, { v: 'official', label: '官方标准' }], () => set.pack, (x) => { set.pack = x; App.saveSettings(); })), sw('真实 25 秒开球', 'realClock', '打开后选战术超过 25 秒判拖延比赛'), sw('课堂模式', 'classroom', '字更大，适合投影到教室大屏')));
    md.setActions([{ label: '完成', cls: 'btn-primary', icon: 'check', onClick: () => App.go('home') }]);
  }

  function codesModal() {
    const st = App.store;
    const md = YQ.modal({ title: '挑战码与备份', sub: '挑战码：把一场比赛或每日挑战发给同学，大家打同一场。备份：把全部档案导出成一段文字。', wide: true });
    const ta = YQ.h('textarea', { class: 'code', placeholder: '把挑战码或备份码粘到这里' });
    md.body.append(
      YQ.h('div', { class: 'panel' }, YQ.h('h3', null, '输入'), ta,
        YQ.h('div', { class: 'row', style: { marginTop: '0.5em' } }, YQ.btn('识别', () => {
          const t = ta.value.trim();
          if (t.startsWith('YQSVE1.')) { if (st.importText(t)) { YQ.toast('备份已恢复', 'good'); md.close(); App.go('home'); } else YQ.toast('备份码不对', 'bad'); return; }
          if (t.startsWith('YQC1.')) {
            try { const c = JSON.parse(decodeURIComponent(escape(atob(t.slice(5))))); if (c.seed == null) throw 0; md.close(); startDaily(c); } catch (err) { YQ.toast('挑战码不对', 'bad'); }
            return;
          }
          if (t.startsWith('YQP1-')) { const d = YQ.Codec.decode(t); if (!d) return YQ.toast('口令码不对', 'bad'); md.close(); App.go('coach', { tab: 'code', import: t }); return; }
          YQ.toast('没认出来：挑战码以 YQC1. 开头，备份码以 YQSVE1. 开头，口令码以 YQP1- 开头', 'bad', 4000);
        }, 'btn-primary', 'check'), YQ.btn('粘贴', async () => { try { ta.value = await navigator.clipboard.readText(); } catch (err) { YQ.toast('这个浏览器不让自动粘贴，请长按输入框粘贴'); } }, '', 'share'))),
      YQ.h('div', { class: 'panel' }, YQ.h('h3', null, '导出备份'), YQ.h('p', { class: 'small muted' }, '包含所有队员档案。换设备时在新设备上粘贴这段文字。'), YQ.h('textarea', { class: 'code', readonly: true, value: st.exportText() }),
        YQ.h('div', { class: 'row', style: { marginTop: '0.5em' } }, YQ.btn('复制', async () => { try { await navigator.clipboard.writeText(st.exportText()); YQ.toast('已复制', 'good'); } catch (err) { YQ.toast('请长按上方文字全选复制'); } }, '', 'share'))));
    md.setActions([{ label: '关闭', cls: 'btn-primary', icon: 'check' }]);
  }

  /* ================= 规则图鉴 ================= */
  function codex(root) {
    const st = App.store;
    const page = YQ.h('div', { class: 'page' });
    const body = YQ.h('div', { class: 'page-body' });
    page.append(YQ.h('div', { class: 'page-top' }, YQ.btn(null, () => App.go('home'), 'btn-ghost btn-icon', 'back'), YQ.h('div', { class: 'title' }, '规则图鉴'), YQ.btn('小裁判', () => App.go('learn', { tab: 'referee' }), 'btn-sm', 'whistle')), body);
    root.append(page);
    let filter = 'all';
    const inner = YQ.h('div', { class: 'page-inner' });
    const grid = YQ.h('div', { class: 'codex-grid' });
    const draw = () => {
      YQ.clear(grid);
      const list = L.CODEX.filter((c) => filter === 'all' || (filter === 'core' ? c.teach === 'core' : filter === 'extra' ? c.teach === 'extra' : filter === 'concept' ? c.kind === 'concept' : true))
        .sort((a, b) => (st.mastery(a.id) - st.mastery(b.id)) || (a.kind === 'concept') - (b.kind === 'concept'));
      for (const c of list) {
        const m = c.kind === 'foul' ? st.mastery(c.id) : 0;
        grid.append(YQ.h('button', { class: 'codex-card' + (m ? '' : ' locked'), type: 'button', onclick: () => UI.entryModal(c) },
          YQ.h('div', { class: 'top' }, YQ.h('h4', null, c.title), c.kind === 'foul' ? YQ.h('span', { class: 'chip ' + (c.teach === 'core' ? 'orange' : '') }, c.teach === 'core' ? '必学' : c.teach === 'extra' ? '进阶' : '裁判') : YQ.h('span', { class: 'chip teal' }, '概念')),
          YQ.h('div', { class: 'tx' }, m || c.kind === 'concept' ? c.text : '还没遇到过。比赛里遇到、或者上规则课，就会解锁。'),
          c.kind === 'foul' ? YQ.h('div', { class: 'foot' }, YQ.h('span', { class: 'small muted' }, UI.penaltyText(c.penalty)), UI.stars(m, 3)) : null));
      }
    };
    inner.append(YQ.h('div', { class: 'row between' }, YQ.h('p', { class: 'muted' }, '掌握度：', YQ.h('b', null, coreOk(st) + ' / ' + coreRules().length), ' 条必学规则达到“会判”'), segEl([{ v: 'all', label: '全部' }, { v: 'core', label: '必学' }, { v: 'extra', label: '进阶' }, { v: 'concept', label: '概念' }], () => filter, (x) => { filter = x; draw(); })), grid);
    body.append(inner);
    draw();
    return () => {};
  }
  UI.entryModal = function (c) {
    const st = App.store;
    const md = YQ.modal({ title: c.title, sub: c.kind === 'foul' ? (c.teach === 'core' ? '必学' : c.teach === 'extra' ? '进阶' : '裁判也要知道') + ' · 掌握度：' + L.LADDER[st.mastery(c.id)] : '基础概念', wide: true });
    md.body.append(YQ.h('p', { style: { fontSize: '1.1rem' } }, c.text));
    if (c.kind === 'foul') {
      const rc = UI.ruleCard(c.id, { source: true });
      if (rc) md.body.append(rc);
      const clip = Object.keys(L.CLIPS).find((k) => L.CLIPS[k].expect.slice(5) === c.id);
      if (clip) md.body.append(YQ.h('div', { class: 'row' }, YQ.btn('看判罚片段', () => UI.clipModal(L.CLIPS[clip], { question: true }), 'btn-teal', 'play')));
    }
    if (c.motto) md.body.append(YQ.h('div', { class: 'panel orange' }, YQ.h('b', null, '口诀：'), c.motto));
    if (c.more) md.body.append(YQ.h('div', { class: 'panel' }, YQ.h('b', null, '给教练：'), c.more));
    if (c.drill) md.body.append(YQ.h('div', { class: 'panel teal' }, YQ.h('b', null, '场上练习：'), c.drill));
    md.setActions([{ label: '关闭', cls: 'btn-primary', icon: 'check' }]);
  }

  /* ================= 徽章 ================= */
  function badges(root) {
    const st = App.store, p = st.get();
    const page = YQ.h('div', { class: 'page' });
    const body = YQ.h('div', { class: 'page-body' });
    page.append(YQ.h('div', { class: 'page-top' }, YQ.btn(null, () => App.go('home'), 'btn-ghost btn-icon', 'back'), YQ.h('div', { class: 'title' }, '徽章'), YQ.h('span', { class: 'chip flag' }, Object.keys(p.badges).length + ' / ' + S.BADGES.length)), body);
    root.append(page);
    const cats = [...new Set(S.BADGES.map((b) => b.cat))];
    for (const cat of cats) {
      body.append(YQ.h('div', { class: 'sec-title' }, YQ.h('h2', null, cat)), YQ.h('div', { class: 'badge-grid' }, S.BADGES.filter((b) => b.cat === cat).map((b) => {
        const got = p.badges[b.id];
        return YQ.h('div', { class: 'badge' + (got ? '' : ' locked') }, YQ.h('div', { class: 'medal' }, b.icon), YQ.h('h4', null, b.name), YQ.h('p', null, got ? b.desc + ' · ' + got : b.desc));
      })));
    }
    return () => {};
  }

  // 给别的页面用的“看片段”弹层
  UI.clipModal = function (clip, opt) {
    opt = opt || {};
    const md = YQ.modal({ title: clip.title, sub: clip.say, wide: true });
    const whistle = YQ.h('div', { class: 'whistle' }, YQ.icon('whistle'), YQ.h('span', null, '哨响！'));
    const bad = !!clip.expect && clip.expect !== 'none';
    const wrap = YQ.h('div', { class: 'clipwrap' }, YQ.h('canvas'), YQ.h('div', { class: 'tag' }, bad ? '看看哪里不对' : '这是合法动作'), whistle);
    md.body.append(wrap);
    const cp = new YQ.ClipPlayer(wrap.querySelector('canvas'), { loop: true });
    cp.setBadge(whistle);
    cp.loadClip(clip);
    YQ.MatchUI.onModalGone(md, () => cp.destroy());
    md.setActions([{ label: '再看一遍', onClick: () => cp.restart() }, { label: '关闭', cls: 'btn-primary', icon: 'check' }]);
    return md;
  };

  YQ.App.screens.home = { mount: home };
  YQ.App.screens.codex = { mount: codex };
  YQ.App.screens.badges = { mount: badges };
  YQ.quickSetup = quickSetup;
  YQ.startDaily = startDaily;
})();
