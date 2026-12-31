/* 腰旗小将 · 操作引导
 * 1) 纯函数 stepFor(state) / manualModel()：决定当前阶段该显示哪条操作提示（Node 可单测）。
 * 2) mountMatch(ctx, hooks)：比赛内的分步操作提示条（在球场下方独立一行，不挡场上接球人与摇杆；
 *    带循环手势小动画、对应按钮高亮、「跳过」与「图文说明」入口）。
 * 3) openManual(opts)：随时可查的「怎么玩 · 操作指南」弹窗（三步手势卡 + 球场记号图 + 键盘表 + 核心规则）。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});

  const STEPS = {
    pick: {
      id: 'pick', title: '第一步 · 选战术开球', gesture: 'snap',
      html: '点下方一张<b>战术卡</b>（小图是跑位路线），选好点右下橙色<b>「开球」</b>。',
      keys: '键盘 Enter 开球',
      touchHtml: '点下方一张<b>战术卡</b>（小图是跑位路线；卡多时左右滑卡片），选好点右下橙色<b>「开球」</b>。',
      touchKeys: '点卡即选中 · 左右滑卡片看更多战术',
    },
    offLive: {
      id: 'offLive', title: '第二步 · 传球或自己跑', gesture: 'tap',
      html: '<b>传球</b>：鼠标左键点接球人（或按 <b>1–4</b> 键、点右下号码按钮），<b>右键直塞</b>到身前空当。<br><b>移动</b>：左手按 <b>WASD</b> 移四分卫，传球时点人不影响移动；球一出手立即切给接球人接管！',
      keys: 'WASD 移动 · 1–4 传 · F / 右键直塞 · 触屏：草地拖摇杆 + 点人',
      touchHtml: '<b>传球</b>：右手<b>点接球人</b>或右下号码按钮即传（按住可先瞄）；切右下<b>「直塞模式」</b>再点人可指定直塞。<br><b>移动</b>：<b>左手按住草地拖动</b>移四分卫，传球不影响移动；球一出手立即切给接球人！',
      touchKeys: '左手拖草地出摇杆 · 右手点人传 · 滑到空地松手取消',
    },
    carry: {
      id: 'carry', title: '拿球冲！还能横传接力', gesture: 'lateral',
      html: '现在控制接球人：<b>WASD / 方向键</b>（或拖动摇杆）躲开防守人往黄线/端区跑。<br>线后还能<b>点身后队友横传</b>（按 1–4 或点队友），控制权会立刻接力给下一个人！',
      keys: 'WASD 跑 · 1–4 传 · 5 回传四分卫',
      touchHtml: '现在控制拿球人：<b>按住草地拖动</b>躲开防守人往黄线/端区跑。<br>线后还能<b>点身后队友横传</b>（或点右下号码按钮、含「回传QB」），控制权立刻接力给下一人！',
      touchKeys: '草地拖动跑 · 点队友横传 · 点「回传QB」回传',
    },
    defPick: {
      id: 'defPick', title: '换你防守 · 选防守卡', gesture: 'snap',
      html: '选一张<b>防守卡</b>（盯人或区域、要不要冲传）自动开球。进攻只有传球和无跑区限制时，冲传更凶。',
      keys: '点防守卡即开球',
      touchHtml: '选一张<b>防守卡</b>（盯人或区域、要不要冲传）自动开球。对方在无跑区只能传时，冲传更凶。',
      touchKeys: '点防守卡即自动开球',
    },
    defLive: {
      id: 'defLive', title: '追上持球人，拔掉他的旗！', gesture: 'pull',
      html: '<b>按住草地拖动</b>追拿球的人，贴近就<b>自动拔旗</b>。想换人控制就<b>点一下场上某个防守人</b>。<br>别撞人推人（罚 10 码）；离线不足 7 码的防守人要等球传出才能过线。',
      keys: '开球前看 7 码线 · 只拔旗不撞人',
      touchHtml: '在草地上<b>按住拖动</b>出摇杆追持球人，贴近就<b>自动拔旗</b>。换人：<b>点一下场上其他防守人</b>或右下<b>「换防」</b>。<br>别撞人推人（罚 10 码）；离线不足 7 码的人要等球传出才能过线。',
      touchKeys: '草地拖动追人 · 点防守人立即换人',
    },
  };

  function isTouchNow(t) { return t == null ? !!(YQ.touchUI && YQ.touchUI()) : !!t; }
  function contentFor(id, touch) {
    const st = STEPS[id];
    if (!st) return null;
    const t = isTouchNow(touch);
    return { id: st.id, title: st.title, gesture: st.gesture, html: (t && st.touchHtml) || st.html, keys: (t && st.touchKeys) || st.keys };
  }

  // state: { enabled, tutActive, modalOpen, phase, needO, needD, humanO, humanD, carrierIsQB, holdingBall }
  function stepFor(s) {
    if (!s || !s.enabled || s.tutActive || s.modalOpen) return null;
    const ph = s.phase;
    if (ph === 'preSnap') {
      if (s.needO) return 'pick';
      if (s.needD) return 'defPick';
      return null;
    }
    if (ph === 'live') {
      if (s.humanD) return 'defLive';
      if (s.humanO && s.holdingBall) return s.carrierIsQB ? 'offLive' : 'carry';
    }
    return null;
  }

  function manualModel(touch) {
    if (isTouchNow(touch)) {
      return {
        keyTitle: '触屏操作',
        cards: [
          { gesture: 'snap', title: '1 · 选卡开球', body: '点战术卡选路线（卡多左右滑），再点右下橙色「开球」。' },
          { gesture: 'tap', title: '2 · 左手跑右手传', body: '左手按草地拖出摇杆移动，右手点接球人或右下号码传球。' },
          { gesture: 'pull', title: '3 · 拔旗与直塞横传', body: '贴近自动拔旗；点其他防守人换人。切「直塞模式」可直塞，拿球点队友横传。' },
        ],
        legends: [
          { cls: 'blue', text: '蓝线 = 开球线：这一档球从这里出发，四分卫不能带球过这条线' },
          { cls: 'yellow', text: '黄线 = 首攻线：把球推过它就重新得 4 档（过中场线得一次首攻）' },
          { cls: 'white', text: '白虚线 = 7 码冲传线：开球瞬间站在这条线后的人才能冲四分卫' },
          { cls: 'orange', text: '橙色区 = 无跑区（离对方达阵线 5 码内）：只能传，不能抱着跑过线' },
          { cls: 'green', text: '绿圈 = 空当接球人：脚下圈越绿越没人防，放心传；红圈是被盯死' },
          { cls: 'gold', text: '白圈 + 头顶金箭头 = 你现在控制的人；脚下圆环数字 = 7 秒出手倒计时' },
        ],
        keys: [
          { k: '草地拖动', what: '左手按住草地拖出摇杆移动' },
          { k: '点人 / 号码钮', what: '传球；滑到空地松手可取消' },
          { k: '直塞模式', what: '先点它开启，再点人直塞身前' },
          { k: '点防守人 / 换防', what: '防守换人防；右下钮可轮转' },
          { k: '速度按钮', what: '右上调速慢练，规则不变' },
        ],
        rules: [
          '每轮 4 档：本方 5 码线开球，4 档内推过黄线续命，打进端区得 6 分。四档失败对方从自己 5 码线打（没有弃踢）。',
          '附加分：1 分在 5 码线只能传；2 分在 10 码线能跑也能传。',
          '防守只拔旗：撞人、推人罚 10 码还送首攻；拿球不能用手臂护旗。',
        ],
      };
    }
    return {
      keyTitle: '键盘操作',
      cards: [
        { gesture: 'snap', title: '1 · 选卡开球', body: '开球前不限时：点一张战术卡，看下方小图选路线，再点「开球」。' },
        { gesture: 'tap', title: '2 · 点人传球 / 拖动跑', body: '进攻时你是四分卫：点脚下有圈的接球人传球（绿圈最空）；按住球场拖动就是自己跑。' },
        { gesture: 'pull', title: '3 · 拔旗防守 / 拿球冲', body: '球传出去后你变成拿球人，拖动往端区跑（可点身后队友横传）。防守时拖动靠近持球人，贴近自动拔旗。' },
      ],
      legends: [
        { cls: 'blue', text: '蓝线 = 开球线：这一档球从这里出发，四分卫不能带球过这条线' },
        { cls: 'yellow', text: '黄线 = 首攻线：把球推过它就重新得 4 档（过中场线得一次首攻）' },
        { cls: 'white', text: '白虚线 = 7 码冲传线：开球瞬间站在这条线后的人才能冲四分卫' },
        { cls: 'orange', text: '橙色区 = 无跑区（离对方达阵线 5 码内）：只能传，不能抱着跑过线' },
        { cls: 'green', text: '绿圈 = 空当接球人：脚下圈越绿越没人防，放心传；红圈是被盯死' },
        { cls: 'gold', text: '白圈 + 头顶金箭头 = 你现在控制的人；脚下圆环数字 = 7 秒出手倒计时' },
      ],
      keys: [
        { k: 'WASD / 方向键', what: '移动你当前控制的人（传球时可一直按着）' },
        { k: '左键点人 / 1–4', what: '传球（1–4 对应接球人头顶固定数字角标，永不换）' },
        { k: '右键点人 / F', what: '直塞身前空当；按 F 自动直塞给当前最空的人' },
        { k: '空格 / Enter', what: '空格递球给跑锋 · Enter 开球' },
        { k: 'Q / Tab', what: '防守时切到下一个防守人（虚线圈预览要切谁）' },
      ],
      rules: [
        '每轮 4 档：本方 5 码线开球，4 档内推过黄线续命，打进端区得 6 分。四档失败对方从自己 5 码线打（没有弃踢）。',
        '附加分：1 分在 5 码线只能传；2 分在 10 码线能跑也能传。',
        '防守只拔旗：撞人、推人罚 10 码还送首攻；拿球不能用手臂护旗。',
      ],
    };
  }

  /* ================= 内联 SVG 手势小动画与球场图 ================= */
  const CURSOR = '<path d="M3 1 L3 23 L8.5 18 L13 26 L16.2 24.2 L11.6 16.4 L19 16.4 Z" fill="#fff" stroke="#15253f" stroke-width="2" stroke-linejoin="round"/>';
  function gestureSvg(type) {
    let inner = '';
    if (type === 'tap') {
      inner = '<circle cx="36" cy="26" r="14" fill="#ff7a1a" stroke="#15253f" stroke-width="3"/><text x="36" y="30" text-anchor="middle" font-size="12" font-weight="900" fill="#fff">11</text><circle class="gg-ring" cx="36" cy="26" r="20" fill="none" stroke="#12a39a" stroke-width="3"/><g class="gg-finger">' + CURSOR + '</g>';
    } else if (type === 'drag' || type === 'lateral') {
      inner = '<circle cx="22" cy="28" r="15" fill="rgba(255,255,255,.35)" stroke="#fff" stroke-width="2"/><g class="gg-drag"><circle cx="22" cy="28" r="8" fill="#ff7a1a" stroke="#15253f" stroke-width="2.5"/></g><path d="M34 28 L52 28" stroke="#ffd23f" stroke-width="4" stroke-linecap="round"/><path d="M48 22 L56 28 L48 34" fill="none" stroke="#ffd23f" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>';
      if (type === 'lateral') inner = '<circle cx="40" cy="26" r="11" fill="#ff7a1a" stroke="#15253f" stroke-width="2.5"/><circle cx="20" cy="34" r="9" fill="#ff7a1a" stroke="#15253f" stroke-width="2.5"/><path d="M40 14 Q26 2 20 22" fill="none" stroke="#ffd23f" stroke-width="3" stroke-dasharray="4 3"/><path d="M14 18 L20 24 L26 19" fill="none" stroke="#ffd23f" stroke-width="3" stroke-linecap="round"/>';
    } else if (type === 'pull') {
      inner = '<circle cx="38" cy="26" r="13" fill="#ff7a1a" stroke="#15253f" stroke-width="3"/><rect x="27" y="34" width="12" height="6" rx="2" fill="#ffd23f" stroke="#8a6500" stroke-width="1.5"/><circle cx="24" cy="38" r="10" fill="#2f6fed" stroke="#15253f" stroke-width="2.5" class="gg-pull"/>';
    } else { // snap
      inner = '<rect x="6" y="8" width="26" height="34" rx="5" fill="#fffdf7" stroke="#15253f" stroke-width="2.5"/><path d="M12 32 L22 16" stroke="#12a39a" stroke-width="3" stroke-linecap="round"/><rect x="38" y="18" width="22" height="22" rx="6" fill="#ff7a1a" stroke="#15253f" stroke-width="2.5"/><path d="M46 24 L54 29 L46 34 Z" fill="#fff"/><g class="gg-finger">' + CURSOR + '</g>';
    }
    return '<svg viewBox="0 0 64 48" aria-hidden="true">' + inner + '</svg>';
  }
  function gestureNode(type) {
    const d = document.createElement('div');
    d.className = 'g-gest g-' + type;
    d.innerHTML = gestureSvg(type);
    return d;
  }
  function fieldSvg() {
    return '<svg viewBox="0 0 560 118" class="guide-field" aria-label="球场记号示意图">'
      + '<rect x="2" y="2" width="556" height="114" rx="8" fill="#3ea36a" stroke="#15253f" stroke-width="3"/>'
      + '<rect x="2" y="2" width="52" height="114" fill="#ff7a1a" opacity=".88"/><rect x="506" y="2" width="52" height="114" fill="#2f6fed" opacity=".88"/>'
      + '<rect x="461" y="2" width="45" height="114" fill="rgba(255,140,40,.3)"/>'
      + '<g fill="rgba(255,255,255,.5)" font-size="12" font-weight="800" text-anchor="middle"><text x="145" y="18">10</text><text x="235" y="18">20</text><text x="326" y="18">30</text><text x="416" y="18">40</text></g>'
      + '<g stroke="rgba(255,255,255,.32)" stroke-width="2"><line x1="145" y1="2" x2="145" y2="116"/><line x1="235" y1="2" x2="235" y2="116"/><line x1="326" y1="2" x2="326" y2="116"/><line x1="416" y1="2" x2="416" y2="116"/></g>'
      + '<line x1="99" y1="2" x2="99" y2="116" stroke="#6fd6ff" stroke-width="4"/><line x1="280" y1="2" x2="280" y2="116" stroke="#ffe14d" stroke-width="4"/>'
      + '<line x1="162" y1="2" x2="162" y2="116" stroke="#fff" stroke-width="3" stroke-dasharray="7 6"/>'
      + '<circle cx="68" cy="72" r="19" fill="none" stroke="#fff" stroke-width="4"/><circle cx="68" cy="72" r="11" fill="#ff7a1a" stroke="#15253f" stroke-width="2"/><text x="68" y="44" text-anchor="middle" font-size="14" font-weight="900" fill="#fff" stroke="#15253f" stroke-width="3" paint-order="stroke">7</text>'
      + '<circle cx="315" cy="74" r="16" fill="#ff7a1a" stroke="#15253f" stroke-width="2"/><text x="315" y="79" text-anchor="middle" font-size="12" font-weight="900" fill="#fff">11</text><circle cx="315" cy="74" r="23" fill="none" stroke="#7dffb0" stroke-width="4"/>'
      + '<circle cx="200" cy="44" r="9" fill="#2f6fed" stroke="#15253f" stroke-width="2"/><circle cx="345" cy="94" r="9" fill="#2f6fed" stroke="#15253f" stroke-width="2"/>'
      + '</svg>';
  }

  /* ================= 图文操作手册弹窗 ================= */
  function openManual(opts) {
    opts = opts || {};
    const M = manualModel(opts.touch);
    const md = YQ.modal({
      title: '怎么玩 · 操作指南',
      sub: opts.inMatch ? '比赛已暂停，看完关闭就接着打。' : '三步上手：选卡开球 → 点人传球 / 拖动跑 → 贴近拔旗',
      wide: true, closable: true, dismissable: true,
      onClose: () => { if (opts.onClose) opts.onClose(); },
    });
    const m = M;
    md.body.style.gap = '0.5rem';
    // 三步手势卡（小动画在左、文字在右，紧凑不浪费版面）
    const cards = YQ.h('div', { class: 'guide-cards' }, m.cards.map((c) => {
      const node = gestureNode(c.gesture);
      return YQ.h('div', { class: 'gcard' }, node, YQ.h('div', { class: 'gcard-txt' }, YQ.h('div', { class: 'gt' }, c.title), YQ.h('div', { class: 'gb' }, c.body)));
    }));
    // 球场图 + 记号图例
    const fieldBox = YQ.h('div', { class: 'gfield-box' });
    fieldBox.innerHTML = fieldSvg();
    const legendList = YQ.h('div', { class: 'glegend' }, m.legends.map((l) => YQ.h('div', { class: 'gl' }, YQ.h('i', { class: 'dot ' + l.cls }), YQ.h('span', null, l.text))));
    // 键盘（仅电脑屏幕较宽或用户有键盘时同样有参考）与规则
    const keyTable = YQ.h('div', { class: 'gkeys' }, m.keys.map((k) => YQ.h('div', { class: 'gk' }, YQ.h('kbd', null, k.k), YQ.h('span', null, k.what))));
    const rulesList = YQ.h('ul', { class: 'grules' }, m.rules.map((r) => YQ.h('li', null, r)));
    md.body.append(
      cards,
      YQ.h('div', { class: 'gcols' },
        YQ.h('div', null, YQ.h('h3', { class: 'gh3' }, '球场上的线和圈'), fieldBox, legendList),
        YQ.h('div', null, YQ.h('h3', { class: 'gh3' }, M.keyTitle), keyTable, YQ.h('h3', { class: 'gh3' }, '记住三条就能打'), rulesList)));
    const actions = [];
    if (opts.inMatch) {
      actions.push({ label: opts.guideRunning ? '关闭操作提示' : '开启分步提示', icon: 'bulb', onClick: (mm) => { if (opts.onToggleGuide) opts.onToggleGuide(); mm.close(); } });
    }
    actions.push({ label: '进教学局练一遍', icon: 'coach', onClick: (mm) => { mm.close(); if (opts.onTutorial) opts.onTutorial(); } });
    actions.push({ label: '知道了，开练！', cls: 'btn-primary', icon: 'play', onClick: (mm) => mm.close() });
    md.setActions(actions);
    return md;
  }

  /* ================= 比赛内分步引导条 ================= */
  function mountMatch(ctx, hooks) {
    hooks = hooks || {};
    const tray = ctx.tray;
    const host = YQ.h('div', { class: 'guide-host' });
    tray.parentNode.insertBefore(host, tray);
    let curId = null, curTouch = null, forceEnabled = !!hooks.forceEnabled;

    function clearHighlights() {
      if (!ctx.root.querySelectorAll) return;
      ctx.root.querySelectorAll('.guide-hl').forEach((el) => el.classList.remove('guide-hl'));
    }
    function applyHighlights(id) {
      clearHighlights();
      if (!id) return;
      if (id === 'pick') {
        // 还没选战术卡时高亮选卡区；已选好就高亮开球按钮
        const sel = tray.querySelector('.playcard.sel:not(.def)');
        const snap = Array.from(tray.querySelectorAll('.btn')).find((b) => b.textContent.includes('开球'));
        if (snap) snap.classList.add('guide-hl');
        if (sel) sel.classList.add('guide-hl');
      } else if (id === 'defPick') {
        tray.querySelectorAll('.playcard.def').forEach((el) => el.classList.add('guide-hl'));
      }
    }

    function show(id) {
      curId = id;
      if (!id) { curTouch = null; YQ.clear(host); clearHighlights(); if (tray && tray.classList) tray.classList.remove('guide-on'); return; }
      const touch = isTouchNow(null);
      curTouch = touch;
      const st = contentFor(id, touch);
      const right = YQ.h('div', { class: 'guide-side' },
        YQ.btn('看全图', () => hooks.openManual && hooks.openManual(), 'btn-sm'),
        YQ.btn('跳过', () => { forceEnabled = false; hooks.onSkip && hooks.onSkip(); show(null); }, 'btn-sm btn-ghost'));
      const box = YQ.h('div', { class: 'guide-bar' },
        gestureNode(st.gesture),
        YQ.h('div', { class: 'guide-txt' },
          YQ.h('div', { class: 'guide-tt' }, YQ.h('span', { class: 'guide-tag' }, '引导'), st.title),
          YQ.h('div', { class: 'guide-bd', html: st.html }),
          YQ.h('div', { class: 'guide-kb' }, st.keys)),
        right);
      YQ.clear(host);
      host.append(box);
      if (tray && tray.classList) tray.classList.add('guide-on'); // 引导条已讲清时收起底部那行重复灰字
      applyHighlights(id);
    }

    return {
      host,
      tick(s) {
        const id = stepFor(Object.assign({}, s, { enabled: s.enabled || forceEnabled }));
        if (id !== curId || (id && isTouchNow(null) !== curTouch)) show(id);
        if (id) applyHighlights(id);
        return id;
      },
      isOn() { return !!curId; },
      setForce(v) { forceEnabled = !!v; if (!v) show(null); },
    };
  }

  YQ.Guide = { STEPS, stepFor, contentFor, manualModel, openManual, mountMatch };
})();
