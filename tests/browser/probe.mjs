/* 临时探针：打开首页，列出所有可点元素，截图。用来确认驱动可用、认清页面上的真实文案。 */
import { launch, sleep } from './cdp.mjs';

const url = process.argv[2] || 'http://127.0.0.1:8765/';
const b = await launch({ width: 1024, height: 768 });
const p = b.page;
console.log('Chrome', b.version);
const t0 = Date.now();
await p.goto(url);
console.log('loaded in', Date.now() - t0, 'ms');
await sleep(800);
const els = await p.eval(() => Array.from(document.querySelectorAll('button, a, .tile, [role=button]')).map((e) => {
  const r = e.getBoundingClientRect();
  return [e.tagName, Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), e.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)];
}).filter((x) => x[3] > 0));
console.log(JSON.stringify(els));
const info = await p.eval(() => ({ title: document.title, scrollH: document.documentElement.scrollHeight, innerH: innerHeight, yq: Object.keys(YQ).join(','), raf: typeof requestAnimationFrame }));
console.log(JSON.stringify(info));
console.log('shot', await p.shot('probe_home'));
console.log('errors', JSON.stringify(p.errors));
await b.close();
