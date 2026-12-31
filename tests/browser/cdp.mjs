/* 浏览器冒烟测试的最小驱动：用本机 Chrome 的无头模式 + CDP，只发真实的鼠标 / 键盘 / 触摸事件。
 * 用法：const b = await launch({ width, height }); const p = b.page; await p.goto(url); await p.click(x, y); await p.shot('name'); await b.close();
 * 页面里的脚本只允许只读读取（p.eval），不允许改状态——保证测到的是玩家真正会遇到的路径。
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
export const SHOTS = join(dirname(fileURLToPath(import.meta.url)), 'shots');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const KEYS = {
  ' ': { code: 'Space', vk: 32, text: ' ' }, enter: { code: 'Enter', vk: 13, key: 'Enter', text: '\r' }, escape: { code: 'Escape', vk: 27, key: 'Escape' },
  arrowup: { code: 'ArrowUp', vk: 38, key: 'ArrowUp' }, arrowdown: { code: 'ArrowDown', vk: 40, key: 'ArrowDown' }, arrowleft: { code: 'ArrowLeft', vk: 37, key: 'ArrowLeft' }, arrowright: { code: 'ArrowRight', vk: 39, key: 'ArrowRight' },
  w: { code: 'KeyW', vk: 87 }, a: { code: 'KeyA', vk: 65 }, s: { code: 'KeyS', vk: 83 }, d: { code: 'KeyD', vk: 68 },
};
for (const [k, v] of Object.entries(KEYS)) if (!v.key) v.key = k;

class Client {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.handlers = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id) {
        const p = this.pending.get(msg.id); this.pending.delete(msg.id);
        if (!p) return;
        if (msg.error) p.rej(new Error(msg.error.message)); else p.res(msg.result);
      } else for (const h of this.handlers) h(msg);
    };
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => { this.pending.set(id, { res, rej }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
}

export class Page {
  constructor(client, opts) {
    this.c = client; this.opts = opts; this.errors = []; this.label = ''; this.dialogTexts = []; this.dialogs = [];
    client.handlers.push((msg) => this.onEvent(msg));
  }
  onEvent(msg) {
    const p = msg.params;
    const push = (kind, text) => { this.errors.push({ label: this.label, kind, text: String(text).slice(0, 400) }); };
    if (msg.method === 'Runtime.exceptionThrown') push('exception', (p.exceptionDetails.exception && p.exceptionDetails.exception.description) || p.exceptionDetails.text);
    else if (msg.method === 'Runtime.consoleAPICalled' && (p.type === 'error' || p.type === 'assert' || p.type === 'warning')) push('console.' + p.type, p.args.map((a) => a.value !== undefined ? a.value : (a.description || a.type)).join(' '));
    else if (msg.method === 'Log.entryAdded' && p.entry.level === 'error') push('log', p.entry.text + (p.entry.url ? ' @ ' + p.entry.url : ''));
    else if (msg.method === 'Network.responseReceived' && p.response.status >= 400) push('http ' + p.response.status, p.response.url);
    else if (msg.method === 'Network.loadingFailed' && !p.canceled) push('loadFailed', p.errorText);
    else if (msg.method === 'Page.javascriptDialogOpening') {
      const text = this.dialogTexts.length ? this.dialogTexts.shift() : '冒烟测试';
      this.dialogs.push({ type: p.type, message: p.message, text });
      this.c.send('Page.handleJavaScriptDialog', { accept: true, promptText: text }).catch(() => {});
    }
  }
  async init() {
    const c = this.c;
    await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Log.enable'); await c.send('Network.enable');
    await this.viewport(this.opts.width, this.opts.height, this.opts.scale, this.opts.mobile);
  }
  async viewport(width, height, scale = 1, mobile = false) {
    await this.c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
    await this.c.send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: 5 });
    this.vp = { width, height, scale, mobile };
  }
  // 只读执行：fn 在页面里跑，必须只读
  async eval(fn, ...args) {
    const r = await this.c.send('Runtime.evaluate', {
      expression: '(' + fn.toString() + ')(' + args.map((a) => JSON.stringify(a === undefined ? null : a)).join(',') + ')',
      returnByValue: true, awaitPromise: true,
    });
    if (r.exceptionDetails) throw new Error('page eval failed: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
    return r.result.value;
  }
  async goto(url) {
    const loaded = new Promise((res) => { const h = (msg) => { if (msg.method === 'Page.loadEventFired') { res(); } }; this.c.handlers.push(h); });
    await this.c.send('Page.navigate', { url });
    await Promise.race([loaded, sleep(15000)]);
    await this.waitFor(() => document.readyState === 'complete' && document.querySelector('#app') && document.querySelector('#app').childElementCount > 0, 10000, '页面加载');
  }
  async waitFor(fn, timeout = 8000, what = '条件', ...args) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      if (await this.eval(fn, ...args)) return true;
      await sleep(80);
    }
    throw new Error('等待超时：' + what);
  }
  // 等到 fn 返回真，或超时；超时返回 false 不抛错
  async until(fn, timeout = 8000, ...args) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      try { if (await this.eval(fn, ...args)) return true; } catch (err) { /* 页面切换瞬间读不到，下一轮再看 */ }
      await sleep(80);
    }
    return false;
  }
  async mouseMove(x, y, extra) { await this.c.send('Input.dispatchMouseEvent', Object.assign({ type: 'mouseMoved', x: Math.round(x), y: Math.round(y), button: 'none' }, extra)); }
  async mouseDown(x, y) {
    await this.mouseMove(x, y);
    await this.c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(x), y: Math.round(y), button: 'left', buttons: 1, clickCount: 1 });
  }
  async mouseUp(x, y) { await this.c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(x), y: Math.round(y), button: 'left', buttons: 0, clickCount: 1 }); }
  async click(x, y, hold = 45) {
    await this.mouseDown(x, y); await sleep(hold);
    await this.mouseUp(x, y);
    await sleep(60);
  }
  // 触摸点按（手机 / 平板）
  async tap(x, y, hold = 60) {
    const pt = { x: Math.round(x), y: Math.round(y), radiusX: 12, radiusY: 12, force: 1, id: 1 };
    await this.c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt] });
    await sleep(hold);
    await this.c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(60);
  }
  async drag(x1, y1, x2, y2, ms = 400, hold = 0) {
    await this.mouseDown(x1, y1);
    const n = Math.max(2, Math.round(ms / 16));
    for (let i = 1; i <= n; i++) { await this.mouseMove(x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n, { button: 'left', buttons: 1 }); await sleep(16); }
    if (hold) await sleep(hold);
    await this.mouseUp(x2, y2);
    await sleep(40);
  }
  async wheel(x, y, deltaY) {
    await this.mouseMove(x, y);
    await this.c.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: Math.round(x), y: Math.round(y), deltaX: 0, deltaY });
    await sleep(120);
  }
  async key(k, hold = 60) {
    const def = KEYS[k] || (k.length === 1 ? { code: (/^[0-9]$/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase()), vk: k.toUpperCase().charCodeAt(0), key: k, text: k } : null);
    if (!def) throw new Error('未知按键 ' + k);
    const base = { key: def.key, code: def.code, windowsVirtualKeyCode: def.vk, nativeVirtualKeyCode: def.vk };
    await this.c.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown' }, base, def.text ? { text: def.text, unmodifiedText: def.text } : {}));
    await sleep(hold);
    await this.c.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
    await sleep(30);
  }
  async type(text) { await this.c.send('Input.insertText', { text }); await sleep(60); }
  // 组合键（如全选：hotkey('a', 'ctrl')）
  async hotkey(k, mod) {
    const def = KEYS[k] || (k.length === 1 ? { code: (/^[0-9]$/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase()), vk: k.toUpperCase().charCodeAt(0), key: k } : null);
    const mask = { alt: 1, ctrl: 2, meta: 4, shift: 8 }[mod] || 0;
    const base = { key: def.key, code: def.code, windowsVirtualKeyCode: def.vk, nativeVirtualKeyCode: def.vk, modifiers: mask };
    await this.c.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown' }, base));
    await sleep(40);
    await this.c.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
    await sleep(80);
  }
  // 触摸拖动（虚拟摇杆）
  async touchDrag(x1, y1, x2, y2, ms = 400) {
    const pt = (x, y) => ({ x: Math.round(x), y: Math.round(y), radiusX: 12, radiusY: 12, force: 1, id: 2 });
    await this.c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(x1, y1)] });
    const n = Math.max(2, Math.round(ms / 16));
    for (let i = 1; i <= n; i++) { await this.c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt(x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n)] }); await sleep(16); }
    await this.c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(60);
  }
  // 截图存到 tests/browser/shots/<name>.png，返回路径
  async shot(name) {
    mkdirSync(SHOTS, { recursive: true });
    const r = await this.c.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const file = join(SHOTS, name + '.png');
    writeFileSync(file, Buffer.from(r.data, 'base64'));
    return file;
  }
  // 元素中心点（整数屏幕坐标）；找不到返回 null
  async center(sel, text) {
    return this.eval((s, t) => {
      const list = Array.from(document.querySelectorAll(s)).filter((e) => (!t || e.textContent.replace(/\s+/g, '').includes(t.replace(/\s+/g, ''))) && !e.disabled);
      const e = list[0]; if (!e) return null;
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), n: list.length, w: Math.round(r.width), h: Math.round(r.height), text: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) };
    }, sel, text);
  }
  // 找到可见元素并真实点击；找不到返回 false
  async clickEl(sel, text, waitMs = 6000) {
    const t0 = Date.now();
    while (Date.now() - t0 < waitMs) {
      const c = await this.center(sel, text);
      if (c && c.w > 0 && c.h > 0 && c.y > 0 && c.y < this.vp.height && c.x > 0 && c.x < this.vp.width) { await this.click(c.x, c.y); return c; }
      await sleep(100);
    }
    return false;
  }
  clearErrors() { this.errors.length = 0; }
  newErrors() { return this.errors.slice(); }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
// 测试自带的静态服务器：只听本机，不缓存
export async function serve(root, port = 0) {
  const srv = createServer(async (req, res) => {
    try {
      const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const f = join(root, u === '/' ? 'index.html' : u);
      if (!f.startsWith(root)) { res.writeHead(403); res.end(); return; }
      const data = await readFile(f);
      res.writeHead(200, { 'Content-Type': MIME[extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    } catch (err) { res.writeHead(404); res.end('not found'); }
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  return { url: 'http://127.0.0.1:' + srv.address().port + '/', close: () => new Promise((r) => srv.close(r)) };
}

export async function launch({ width = 1024, height = 768, scale = 1, mobile = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'yq-chrome-'));
  const port = 9400 + Math.floor(Math.random() * 500);
  const args = ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--window-size=' + width + ',' + height, 'about:blank'];
  const proc = spawn(CHROME, args, { stdio: 'ignore', windowsHide: true });
  let ver = null;
  for (let i = 0; i < 150 && !ver; i++) { try { ver = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); } catch (err) { await sleep(100); } }
  if (!ver) { proc.kill(); throw new Error('Chrome 没起来（端口 ' + port + '）'); }
  const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const target = list.find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CDP 连接失败')); });
  const client = new Client(ws);
  const page = new Page(client, { width, height, scale, mobile });
  await page.init();
  const close = async () => {
    try { ws.close(); } catch (err) { /* 已断开 */ }
    proc.kill();
    await sleep(300);
    try { rmSync(dir, { recursive: true, force: true }); } catch (err) { /* 临时目录稍后被系统清理 */ }
  };
  return { page, close, version: ver.Browser };
}
