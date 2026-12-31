/* 腰旗小将 · 应用骨架：DOM 工具、图标、弹层、提示、路由
 * 没有构建步骤：经典 <script> 挂到全局 YQ 上，file:// 双击打开和静态托管都能跑。
 */
(function () {
  const root = window;
  const YQ = (root.YQ = root.YQ || {});
  const U = YQ.Util;

  /* ---------- DOM ---------- */
  // h('div', {class: 'x', onclick: fn, style: {...}}, child, [child2, 'text'])
  YQ.h = function (tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else if (k === 'value') el.value = v;
        else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = !!v;
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (let i = 2; i < arguments.length; i++) {
      let c = arguments[i];
      if (c == null || c === false) continue;
      if (Array.isArray(c)) { for (const x of c) if (x != null && x !== false) el.append(x.nodeType ? x : document.createTextNode(String(x))); }
      else el.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return el;
  };
  YQ.clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  /* ---------- 图标（内联 SVG，线宽统一） ---------- */
  const ICONS = {
    back: 'M15 18l-6-6 6-6', next: 'M9 18l6-6-6-6', home: 'M3 11l9-8 9 8M5 10v10h14V10', play: 'M7 5l12 7-12 7z', pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
    book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19a2 2 0 0 1 2-2h13', whistle: 'M14 9h6M3 12a6 6 0 1 0 12 0 6 6 0 0 0-12 0zM9 6V4M6 7L4.5 5.5',
    trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H4a3 3 0 0 0 3 4M16 6h4a3 3 0 0 1-3 4M12 13v4M8 20h8M9 17h6', coach: 'M9 4h6v3H9zM6 6H5v15h14V6h-1M9 12l2 2 4-4',
    settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
    user: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 4a3 3 0 0 1 0 6M18 15a6 6 0 0 1 4 6',
    sound: 'M4 9h4l5-4v14l-5-4H4zM17 9a4 4 0 0 1 0 6', mute: 'M4 9h4l5-4v14l-5-4H4zM17 9l4 6M21 9l-4 6', refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
    lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3', check: 'M5 13l4 4L19 7', x: 'M6 6l12 12M18 6L6 18', star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
    target: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01', shield: 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z',
    flash: 'M13 2L4 14h7l-1 8 9-12h-7z', eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    run: 'M14 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM9 21l3-6-2-3 3-4 3 3h4M8 9l3-1 3 1', flag: 'M6 21V4M6 5h11l-2 4 2 4H6',
    share: 'M4 12v7h16v-7M12 15V4M8 8l4-4 4 4', help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 1-1 1.7M12 17h.01',
    info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', swap: 'M4 8h14l-3-3M20 16H6l3 3',
    handoff: 'M7 13a5 5 0 0 1 10-1M14 8l3 4-4 2M5 19h14', menu: 'M4 7h16M4 12h16M4 17h16', calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', board: 'M3 5h18v12H3zM8 21l4-4 4 4', bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.5 1 2.5h6c0-1 .4-1.9 1-2.5A6 6 0 0 0 12 3z',
    medal: 'M8 3l4 6 4-6M12 21a5 5 0 1 0 0-10 5 5 0 0 0 0 10z', volume: 'M4 9h4l5-4v14l-5-4H4zM17 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12', shake: 'M3 12l3-3 3 3 3-3 3 3 3-3 3 3M6 12v4l3 3 3-2 3 2 3-3v-4',
    timer: 'M12 9v4l2.5 2.5M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM9 2h6', pencil: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3', tackle: 'M4 20l6-6M9 15l3 3 6-6-3-3M12 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    arrow: 'M5 12h14M13 6l6 6-6 6', repeat: 'M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3',
  };
  YQ.icon = function (name, cls) {
    const d = ICONS[name] || ICONS.info;
    const span = document.createElement('span');
    span.className = 'ico' + (cls ? ' ' + cls : '');
    span.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    return span;
  };

  YQ.btn = function (label, onClick, cls, icon) {
    const b = YQ.h('button', { class: 'btn ' + (cls || ''), type: 'button', onclick: (e) => { YQ.tap(); if (onClick) onClick(e); } }, icon ? YQ.icon(icon) : null, label == null ? null : YQ.h('span', null, label));
    return b;
  };

  /* ---------- 提示条 ---------- */
  YQ.toast = function (text, kind, ms) {
    const t = YQ.h('div', { class: 'toast ' + (kind || '') }, text);
    document.getElementById('toast-root').append(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity 250ms'; }, ms || 1800);
    setTimeout(() => t.remove(), (ms || 1800) + 300);
  };

  /* ---------- 弹层 ---------- */
  // 返回 {el, body, close()}。actions: [{label, cls, icon, onClick(close)}]
  YQ.modal = function (opt) {
    const rootEl = document.getElementById('modal-root');
    const m = { closed: false };
    const bg = YQ.h('div', { class: 'modal-bg' + (rootEl.childElementCount ? ' nested' : '') }); // 上面还有弹层时遮罩调淡
    const box = YQ.h('div', { class: 'modal ' + (opt.wide ? 'wide' : ''), role: 'dialog', 'aria-modal': 'true' });
    m.body = YQ.h('div', { class: 'stack', style: { gap: 'var(--sp-3)' } });
    if (opt.title) box.append(YQ.h('div', { class: 'row between' }, YQ.h('h2', null, opt.title), opt.closable ? YQ.btn(null, () => m.close(), 'btn-ghost btn-icon', 'x') : null));
    if (opt.sub) box.append(YQ.h('p', { class: 'muted small' }, opt.sub));
    box.append(m.body);
    if (opt.actions && opt.actions.length) {
      box.append(YQ.h('div', { class: 'row actions', style: { justifyContent: 'flex-end' } }, opt.actions.map((a) => YQ.btn(a.label, () => (a.onClick ? a.onClick(m) : m.close()), a.cls || 'btn', a.icon))));
    }
    bg.append(box);
    rootEl.append(bg);
    document.body.classList.add('has-modal'); // 提示条挪位用，见 css
    m.el = box;
    m.close = () => { if (m.closed) return; m.closed = true; bg.remove(); if (!rootEl.childElementCount) document.body.classList.remove('has-modal'); if (opt.onClose) opt.onClose(); };
    bg.addEventListener('pointerdown', (e) => { if (e.target === bg && opt.dismissable) m.close(); });
    m.setActions = (acts) => {
      const old = box.querySelector('.row.actions'); if (old) old.remove();
      box.append(YQ.h('div', { class: 'row actions', style: { justifyContent: 'flex-end' } }, acts.map((a) => YQ.btn(a.label, () => (a.onClick ? a.onClick(m) : m.close()), a.cls || 'btn', a.icon))));
    };
    return m;
  };
  YQ.confirm = (title, text) => new Promise((res) => {
    YQ.modal({ title, actions: [
      { label: '取消', onClick: (m) => { m.close(); res(false); } },
      { label: '确定', cls: 'btn-primary', onClick: (m) => { res(true); m.close(); } },
    ] }).body.append(YQ.h('p', null, text));
  });

  /* ---------- 声音 / 震动 ---------- */
  YQ.sfx = (name, ...a) => { if (YQ.App.settings.sound) YQ.audio[name](...a); };
  YQ.tap = () => { YQ.sfx('tap'); };
  YQ.vibrate = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (err) { /* 不支持就算了 */ } };

  /* ---------- 路由 ---------- */
  const App = (YQ.App = { screens: {}, current: null, params: null });
  App.store = new YQ.Store();
  App.settings = App.store.data.settings;
  App.go = function (name, params) {
    if (App.current && App.current.cleanup) App.current.cleanup();
    document.getElementById('modal-root').innerHTML = '';
    document.body.classList.remove('has-modal');
    document.body.classList.toggle('route-match', name === 'match');
    YQ.audio.hush();
    const host = document.getElementById('app');
    YQ.clear(host);
    const scr = YQ.h('div', { class: 'screen slide-in' });
    host.append(scr);
    const inst = App.screens[name];
    if (!inst) throw new Error('no screen ' + name);
    App.current = { name, cleanup: inst.mount(scr, params || {}) || null };
    App.params = params || {};
  };
  App.profile = () => App.store.get();
  App.saveSettings = () => { App.store.save(); document.body.classList.toggle('classroom', !!App.settings.classroom); };
  App.applySettings = () => {
    YQ.audio.on = App.settings.sound; YQ.audio.voice = App.settings.voice;
    document.body.classList.toggle('classroom', !!App.settings.classroom);
  };
  // 第一次触摸：解锁音频
  window.addEventListener('pointerdown', () => YQ.audio.ensure(), { once: true, capture: true });
  window.addEventListener('touchstart', () => YQ.audio.ensure(), { once: true, capture: true, passive: true });
  window.addEventListener('keydown', (e) => YQ.audio.ensure(), { once: true, capture: true });
  // 跟踪最近一次输入方式：触屏操作后界面引导自动换成触屏话术；用鼠标/键盘后自动切回键鼠话术
  window.addEventListener('pointerdown', (e) => { if (YQ.noteInputType) YQ.noteInputType(e.pointerType); }, { capture: true, passive: true });
  window.addEventListener('touchstart', () => { if (YQ.noteInputType) YQ.noteInputType('touch'); }, { capture: true, passive: true });
  window.addEventListener('keydown', () => { if (YQ.noteInputType) YQ.noteInputType('keyboard'); }, { capture: true, passive: true });
  // iPad/iPhone Safari 双指手势与按钮长按菜单防护（不影响画布摇杆和按钮点击）
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('contextmenu', (e) => { if (e.target && e.target.closest && e.target.closest('button, canvas.field')) e.preventDefault(); });
  const rotBack = document.getElementById('rotate-back');
  if (rotBack) rotBack.addEventListener('click', () => { YQ.tap(); App.go('home'); });
  App.applySettings();
})();
