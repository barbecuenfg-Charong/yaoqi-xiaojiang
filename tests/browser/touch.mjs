/* 真多点触控驱动器：直接通过 CDP Input.dispatchTouchEvent 发送触摸，维护全部活动触点。
 * 不用鼠标事件模拟触摸，保证测到的是触屏 pointerType === 'touch' 的真实路径。
 * 每次派发 touchPoints 都包含当前仍按住的所有触点（CDP 会按差值自动合成按下/移动/抬起事件）。
 */
import { sleep } from './cdp.mjs';

export function createTouch(page) {
  const active = new Map(); // id -> { x, y }
  let nextId = 0;
  const pack = () => Array.from(active.entries()).map(([id, v]) => ({
    id, x: Math.round(v.x), y: Math.round(v.y), radiusX: 11, radiusY: 11, force: 1,
  }));
  const send = async (type) => {
    await page.c.send('Input.dispatchTouchEvent', { type, touchPoints: pack() });
  };
  return {
    allocId() {
      for (let i = 0; i < 16; i++) { const id = nextId++ % 16; if (!active.has(id)) return id; }
      return nextId++ % 16;
    },
    async down(id, x, y) {
      if (active.has(id)) throw new Error('触点 ' + id + ' 已经按下');
      active.set(id, { x, y });
      await send('touchStart');
    },
    async move(id, x, y) {
      if (!active.has(id)) throw new Error('触点 ' + id + ' 未按下');
      active.set(id, { x, y });
      await send('touchMove');
    },
    async slide(id, x1, y1, x2, y2, ms = 300) {
      const n = Math.max(2, Math.round(ms / 20));
      for (let i = 1; i <= n; i++) {
        await this.move(id, x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n);
        await sleep(20);
      }
    },
    // CDP 实测语义：touchEnd 的 touchPoints 是要「结束」的触点（空数组 = 全部结束）；
    // touchStart / touchMove 的 touchPoints 是当前「仍按住」的全部触点。
    async up(id) {
      const p = active.get(id);
      if (!p) return;
      await page.c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ id, x: Math.round(p.x), y: Math.round(p.y), radiusX: 11, radiusY: 11, force: 1 }] });
      active.delete(id);
    },
    async tap(x, y, hold = 55) {
      const id = this.allocId();
      await this.down(id, x, y);
      await sleep(hold);
      await this.up(id);
      await sleep(60);
    },
    async swipe(x1, y1, x2, y2, ms = 360) {
      const id = this.allocId();
      await this.down(id, x1, y1);
      await sleep(40);
      await this.slide(id, x1, y1, x2, y2, ms);
      await this.up(id);
      await sleep(140);
    },
    async cancelAll() {
      if (!active.size) return;
      active.clear();
      try { await page.c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } catch (err) { /* 已无触点 */ }
      await sleep(30);
    },
    count() { return active.size; },
  };
}

// 在视口内、未被遮挡、可真实点中的位置找元素；找不到返回 null
export async function findTappable(page, sel, text) {
  return page.eval((s, t) => {
    const norm = (x) => x.replace(/\s+/g, '');
    const list = Array.from(document.querySelectorAll(s)).filter((e) => !e.disabled && (!t || norm(e.textContent).includes(norm(t))));
    for (const e of list) {
      const r = e.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const x = Math.round(Math.max(4, Math.min(innerWidth - 4, r.left + r.width / 2)));
      const yLo = Math.max(Math.ceil(r.top + Math.min(8, r.height * 0.2)), 4);
      const yHi = Math.min(Math.floor(r.bottom - Math.min(8, r.height * 0.2)), innerHeight - 4);
      if (yLo > yHi) continue; // 这一行根本没露出来
      const y = Math.round(Math.min(yHi, Math.max(yLo, (yLo + yHi) / 2)));
      const hit = document.elementFromPoint(x, y);
      if (hit && (hit === e || e.contains(hit))) {
        return { x, y, w: Math.round(r.width), h: Math.round(r.height), txt: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 40) };
      }
    }
    return null;
  }, sel, text || '');
}

// 等所有滚动容器的滚动位置稳定下来（触屏滑动惯性没停时点击只会刹停滚动、不触发 click）
export async function waitScrollIdle(page, timeout = 1500) {
  const t0 = Date.now();
  let prev = '';
  let stable = 0;
  while (Date.now() - t0 < timeout) {
    const cur = await page.eval(() => Array.from(document.querySelectorAll('*')).filter((e) => e.scrollTop > 0 || e.scrollLeft > 0).map((e) => (e.className || e.id || e.tagName) + ':' + Math.round(e.scrollTop) + ',' + Math.round(e.scrollLeft)).join('|'));
    if (cur === prev) { stable++; if (stable >= 2) return true; } else stable = 0;
    prev = cur;
    await sleep(90);
  }
  return false;
}

// 真实触摸点击指定文字元素；不在可点位置时先在所属滚动容器里触屏滑动找它（卡片托盘横滑）
export async function tapText(page, touch, sel, text, opts = {}) {
  for (let k = 0; k < (opts.maxScrolls == null ? 12 : opts.maxScrolls); k++) {
    const c = await findTappable(page, sel, text);
    if (c) { await waitScrollIdle(page); const again = await findTappable(page, sel, text); if (!again) continue; await touch.tap(again.x, again.y, opts.hold || 55); return again; }
    if (opts.scroll === false) return null;
    const info = await page.eval((s) => {
      const candidates = ['.modal .stack', '.home', '.page-body', '.tray .cards'];
      for (const cs of candidates) {
        const sc = document.querySelector(cs);
        if (!sc) continue;
        const sx = sc.scrollWidth - sc.clientWidth, sy = sc.scrollHeight - sc.clientHeight;
        if (sx <= 2 && sy <= 2) continue;
        const r = sc.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        // 如果目标在 DOM 里且不在这个滚动容器里，跳过
        const target = Array.from(document.querySelectorAll(s)).find((e) => e.getBoundingClientRect().width > 0);
        if (target && !sc.contains(target)) continue;
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), sx, sy, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) };
      }
      return null;
    }, sel, text || '');
    if (!info) return null;
    if (info.sx > 2 && info.sy <= 2) {
      const span = Math.min(info.sx, Math.max(120, (info.right - info.left) * 0.55));
      // 若目标在右边，往左滑（露出右侧）
      const targetLeft = await page.eval((s, t) => {
        const norm = (x) => x.replace(/\s+/g, '');
        const list = Array.from(document.querySelectorAll(s)).filter((e) => !t || norm(e.textContent).includes(norm(t)));
        const off = list.find((e) => e.getBoundingClientRect().width > 0);
        return off ? off.getBoundingClientRect().left : null;
      }, sel, text || '');
      const goLeft = targetLeft != null && targetLeft > info.right - 30;
      const y = Math.round(Math.max(info.top + 10, Math.min(info.bottom - 10, info.y)));
      await touch.swipe(goLeft ? info.right - 30 : info.left + 30, y, goLeft ? info.left + 30 : info.right - 30, y, 260);
    } else {
      await touch.swipe(info.x, Math.round(info.y + (info.bottom - info.top) * 0.2), info.x, Math.round(info.y - (info.bottom - info.top) * 0.2), 260);
    }
    await waitScrollIdle(page);
    await sleep(160);
  }
  const info = await findTappable(page, sel, text);
  if (!info) return null;
  await touch.tap(info.x, info.y, opts.hold || 55);
  return info;
}
