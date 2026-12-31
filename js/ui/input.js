/* 腰旗小将 · 输入：触控 / 鼠标 / 键盘 → 模拟输入
 * 双通道约定：
 *   移动：草地按住拖动 = 浮动摇杆（谁按下的摇杆只有谁能移动/松开它）；键盘 WASD / 方向键 = 直接移动（优先于摇杆）。
 *   传球按压：按下点在接球人（hitTest 返回 {kind:'pass',id}）上不启动摇杆、亮蓄力线；
 *     - 松手时位移 ≤ PASS_SLIP_PX：传按下的那个人（防手指微抖）；
 *     - 位移 > PASS_SLIP_PX：手指当前瞄到谁传给谁（所见即所传），拖到空地松手 = 取消传球。
 *   触屏换人按压：防守时点防守人（hitTest 返回 {kind:'switch',id}）不弹摇杆，松手即换人防；拖远超过阈值则转成摇杆追人。
 *   鼠标右键 = 直塞（onRightTap）；多指操作时摇杆手指不会覆盖传球手指的瞄准线。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});
  const TAP_MOVE = 20;     // 像素：草地轻点判为点击的微动上限
  const SWITCH_DRAG = 34;  // 像素：防守「点换人」滑出这么远就转成摇杆

  class Input {
    constructor(canvas, renderer, stickEl, knobEl) {
      this.canvas = canvas; this.renderer = renderer;
      this.stickEl = stickEl; this.knobEl = knobEl;
      this.ptrs = new Map();
      this.stick = { active: false, id: null, sx: 0, sy: 0, mx: 0, my: 0, power: 0, angle: 0 };
      this.aim = null;
      this.keys = new Set();
      this.pending = null;
      this.onTap = null;
      this.onPassTap = null;
      this.onSwitch = null;
      this.onRightTap = null;
      this.hitTest = null;
      this.onKey = null;
      this.enabled = true;
      this.maxLen = 58;
      this._mousePos = null; this._mouseIn = false;
    }

    listen(target, type, fn, opt) {
      target.addEventListener(type, fn, opt);
      this.offs.push(() => target.removeEventListener(type, fn, opt));
    }
    detach() {
      for (const f of this.offs) f();
      this.offs = [];
      this.onTap = null; this.onPassTap = null; this.onSwitch = null; this.onRightTap = null; this.hitTest = null; this.onKey = null;
      this.endStick(); this.ptrs.clear(); this.aim = null;
    }
    updateAim() {
      for (const pt of this.ptrs.values()) {
        if (!pt.stick) { this.aim = { sx: pt.x, sy: pt.y, pressing: true, dragPx: Math.hypot(pt.x - pt.sx, pt.y - pt.sy), pressedId: pt.kind === 'pass' ? pt.targetId : null }; return; }
      }
      if (this._mouseIn && this._mousePos && !this.stick.active) this.aim = { sx: this._mousePos.x, sy: this._mousePos.y, pressing: false };
      else this.aim = null;
    }

    attach() {
      const c = this.canvas;
      this.offs = [];
      this.listen(c, 'pointerdown', (e) => {
        if (root.YQ && YQ.noteInputType) YQ.noteInputType(e.pointerType);
        if (!this.enabled) return;
        try { c.setPointerCapture(e.pointerId); } catch (err) { /* 不支持捕获 */ }
        const r = c.getBoundingClientRect();
        const sx = e.clientX - r.left, sy = e.clientY - r.top;
        const pt = { sx, sy, x: sx, y: sy, moved: false, kind: null, stick: false, targetId: null, rightBtn: false };
        this.ptrs.set(e.pointerId, pt);
        if (e.pointerType === 'mouse') { this._mouseIn = true; this._mousePos = { x: sx, y: sy }; }
        if (e.button === 2) {
          pt.rightBtn = true;
          this.updateAim(); e.preventDefault(); return;
        }
        const f = this.renderer.toField(sx, sy);
        const hit = this.hitTest ? this.hitTest(f.x, f.y, sx, sy, e.pointerType) : false;
        if (hit && typeof hit === 'object' && hit.kind) {
          pt.kind = hit.kind; pt.targetId = hit.id || null;
        } else if (hit) {
          pt.kind = 'pass'; // 兼容旧版布尔 hitTest
        } else if (!this.stick.active) {
          pt.kind = 'stick'; pt.stick = true;
          this.beginStick(sx, sy, e.pointerId);
        }
        this.updateAim();
        e.preventDefault();
      });
      this.listen(c, 'pointermove', (e) => {
        const r = c.getBoundingClientRect();
        const pt = this.ptrs.get(e.pointerId);
        if (e.pointerType === 'mouse') { this._mouseIn = true; this._mousePos = { x: e.clientX - r.left, y: e.clientY - r.top }; }
        if (pt) {
          pt.x = e.clientX - r.left; pt.y = e.clientY - r.top;
          const dist = Math.hypot(pt.x - pt.sx, pt.y - pt.sy);
          if (dist > TAP_MOVE) pt.moved = true;
          if (pt.kind === 'switch' && !pt.stick && dist > SWITCH_DRAG && !this.stick.active) {
            pt.kind = 'stick'; pt.stick = true;
            this.beginStick(pt.sx, pt.sy, e.pointerId);
          }
          if (pt.stick && this.stick.active && this.stick.id === e.pointerId) this.moveStick(pt.x, pt.y);
        }
        this.updateAim();
        e.preventDefault();
      });
      const up = (e) => {
        const pt = this.ptrs.get(e.pointerId);
        if (!pt) return;
        this.ptrs.delete(e.pointerId);
        if (pt.stick && this.stick.active && this.stick.id === e.pointerId) this.endStick();
        if (e.pointerType === 'mouse') { this._mousePos = { x: pt.x, y: pt.y }; this._mouseIn = true; }
        const fStart = this.renderer.toField(pt.sx, pt.sy);
        const fEnd = this.renderer.toField(pt.x, pt.y);
        const dragPx = Math.hypot(pt.x - pt.sx, pt.y - pt.sy);
        if (pt.rightBtn) {
          if (this.onRightTap && this.enabled) this.onRightTap(fStart.x, fStart.y, pt.sx, pt.sy);
        } else if (pt.kind === 'pass') {
          if (this.enabled && this.onPassTap) this.onPassTap({ pressedId: pt.targetId, fx: fEnd.x, fy: fEnd.y, startFx: fStart.x, startFy: fStart.y, dragPx, sx: pt.sx, sy: pt.sy, pointerType: e.pointerType });
        } else if (pt.kind === 'switch') {
          if (this.enabled && !pt.stick && dragPx <= SWITCH_DRAG) {
            if (this.onSwitch && pt.targetId) this.onSwitch(pt.targetId);
            else if (this.onTap) this.onTap(fStart.x, fStart.y);
          }
        } else if (!pt.stick && !pt.moved && this.onTap && this.enabled) {
          this.onTap(fStart.x, fStart.y);
        }
        this.updateAim();
      };
      this.listen(c, 'pointerup', up);
      this.listen(c, 'pointercancel', (e) => {
        const pt = this.ptrs.get(e.pointerId);
        if (pt && pt.stick && this.stick.active && this.stick.id === e.pointerId) this.endStick();
        this.ptrs.delete(e.pointerId);
        this.updateAim();
      });
      this.listen(c, 'pointerleave', (e) => { if (e.pointerType === 'mouse') { this._mouseIn = false; if (!this.ptrs.size) this.updateAim(); } });
      this.listen(c, 'contextmenu', (e) => e.preventDefault());

      this.listen(window, 'keydown', (e) => {
        if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
        if (YQ.noteInputType) YQ.noteInputType('keyboard');
        const k = e.key.toLowerCase();
        if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', ' ', 'tab'].includes(k)) e.preventDefault();
        if (this.keys.has(k)) return;
        this.keys.add(k);
        if (this.onKey) this.onKey(k, e);
      });
      this.listen(window, 'keyup', (e) => this.keys.delete(e.key.toLowerCase()));
      // 切后台/失焦时松掉摇杆，防止平板切回应用后小人一直自己跑
      this.listen(window, 'blur', () => { this.keys.clear(); this.endStick(); });
      this.listen(document, 'visibilitychange', () => { if (document.hidden) { this.keys.clear(); this.endStick(); this.ptrs.clear(); } });
    }

    beginStick(x, y, id) {
      this.stick = { active: true, id: id == null ? null : id, sx: x, sy: y, mx: 0, my: 0 };
      if (this.stickEl) {
        const R = this.maxLen + 25;
        this.stickEl.style.width = (R * 2) + 'px'; this.stickEl.style.height = (R * 2) + 'px';
        this.stickEl.style.margin = (-R) + 'px 0 0 ' + (-R) + 'px';
        this.stickEl.style.left = x + 'px'; this.stickEl.style.top = y + 'px';
        this.stickEl.classList.add('show'); this.moveStick(x, y);
      }
    }
    moveStick(x, y) {
      const dx = x - this.stick.sx, dy = y - this.stick.sy, d = Math.hypot(dx, dy);
      const k = d > this.maxLen ? this.maxLen / d : 1;
      this.stick.mx = (dx * k) / this.maxLen; this.stick.my = (dy * k) / this.maxLen;
      const info = YQ.FX ? YQ.FX.powerInfo(dx * k, dy * k, this.maxLen) : { power: Math.hypot(this.stick.mx, this.stick.my), angle: Math.atan2(dy, dx) };
      this.stick.power = info.power; this.stick.angle = info.angle;
      if (this.knobEl) { this.knobEl.style.transform = `translate(${dx * k}px, ${dy * k}px)`; }
      if (this.stickEl) { this.stickEl.style.setProperty('--p', info.power.toFixed(3)); this.stickEl.style.setProperty('--ang', (info.angle + Math.PI / 2) + 'rad'); }
    }
    endStick() {
      this.stick.active = false; this.stick.id = null; this.stick.mx = 0; this.stick.my = 0; this.stick.power = 0;
      if (this.stickEl) { this.stickEl.classList.remove('show'); this.stickEl.style.setProperty('--p', '0'); }
    }

    poll() {
      let mx = 0, my = 0, active = false;
      if (this.keys.size) {
        if (this.keys.has('arrowleft') || this.keys.has('a')) mx -= 1;
        if (this.keys.has('arrowright') || this.keys.has('d')) mx += 1;
        if (this.keys.has('arrowup') || this.keys.has('w')) my -= 1;
        if (this.keys.has('arrowdown') || this.keys.has('s')) my += 1;
        if (mx || my) { const d = Math.hypot(mx, my); mx /= d; my /= d; active = true; }
      }
      if (!active && this.stick.active && (this.stick.mx || this.stick.my)) { mx = this.stick.mx; my = this.stick.my; active = true; }
      const pend = this.pending; this.pending = null;
      if (!active && !pend) return null;
      return Object.assign({ active, mx, my }, pend || {});
    }
    cancel() { this.endStick(); this.ptrs.clear(); this.pending = null; this.keys.clear(); this.updateAim(); }
  }

  YQ.Input = Input;
})();
