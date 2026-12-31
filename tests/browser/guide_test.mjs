/* 新手操作引导黑盒测试：真实点击走「首页怎么玩 → 教学局互斥 → 正式比赛自动分步提示 → 打开手册暂停/恢复 → 跳过持久化 → 手机触屏布局」。
 * 运行：node tests/browser/guide_test.mjs
 */
import { launch, serve, sleep } from './cdp.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const notes = [], fails = [];
const check = (ok, msg) => { (ok ? notes : fails).push((ok ? '通过：' : '未通过：') + msg); console.log((ok ? '[PASS] ' : '[FAIL] ') + msg); };

async function clickByText(p, sel, text) {
  for (let i = 0; i < 12; i++) {
    const c = await p.eval((s, t) => {
      const els = Array.from(document.querySelectorAll(s));
      for (const e of els) {
        if (e.textContent.replace(/\s+/g, '').includes(t.replace(/\s+/g, ''))) {
          const r = e.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.top > 0 && r.bottom < innerHeight) return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
        }
      }
      return null;
    }, sel, text);
    if (c) { await p.click(c.x, c.y); await sleep(180); return true; }
    await p.wheel(420, Math.round(p.vp.height / 2), 420);
    await sleep(200);
  }
  return false;
}
const evalState = (p, fn, ...a) => p.eval(fn, ...a);

async function desktop(srv) {
  const b = await launch({ width: 1280, height: 800 });
  const p = b.page;
  try {
    await p.goto(srv.url); await sleep(800);
    const hasEntry = await p.eval(() => { const b = document.querySelector('.guide-entry'); return !!(b && b.textContent.includes('怎么玩')); });
    check(hasEntry, '首页有「怎么玩」入口按钮');

    check(await clickByText(p, '.guide-entry', '怎么玩'), '点击首页「怎么玩」');
    const m1 = await p.eval(() => ({ title: (document.querySelector('.modal h2') || {}).textContent || '', cards: document.querySelectorAll('.gcard').length, legends: document.querySelectorAll('.gl').length, text: (document.querySelector('.modal') || {}).textContent || '' }));
    check(/操作指南/.test(m1.title) && m1.cards === 3 && m1.legends === 6, '手册弹窗有三步卡、六条球场记号图例');
    const fit = await p.eval(() => { const s = document.querySelector('.modal > .stack'); return s ? { sh: s.scrollHeight, ch: s.clientHeight, fit: s.scrollHeight <= s.clientHeight + 2 } : { fit: false }; });
    check(fit.fit, '桌面 1280×800 下操作手册全部内容一屏完整显示、不被底部按钮裁切（' + JSON.stringify(fit) + '）');
    await p.shot('g_01_home_manual');
    check(await clickByText(p, '.modal .btn', '知道了，开练'), '关闭首页手册');
    check(await p.eval(() => !document.querySelector('.modal')), '手册已关闭');

    // 从手册进教学局：验证教学局自己的教练条显示，操作引导不叠加
    await clickByText(p, '.guide-entry', '怎么玩');
    check(await clickByText(p, '.modal .btn', '进教学局'), '从手册点「进教学局练一遍」');
    await sleep(1000);
    const tut = await p.eval(() => ({ tut: !!document.querySelector('.coachbar'), guide: !!document.querySelector('.guide-bar') }));
    check(tut.tut && !tut.guide, '教学局里显示原教练条，不叠加分步引导条');
    // 退出教学局（不完成）
    await p.click(40, 35); await sleep(350);
    await clickByText(p, '.modal .btn', '确定');
    await sleep(500);

    // 正式比赛「只打进攻」：新档案 guideDone=false 应自动出现分步引导
    await clickByText(p, '.tile', '只打进攻');
    await clickByText(p, '.modal .seg button', '我方');
    await clickByText(p, '.modal .btn', '开始');
    await sleep(1000);
    const pre = await p.eval(() => ({
      txt: (document.querySelector('.guide-bar') || {}).textContent || '',
      hlCard: !!document.querySelector('.playcard.guide-hl'),
      hlBtn: !!document.querySelector('.tray .btn.guide-hl'),
    }));
    check(/第一步 · 选战术开球/.test(pre.txt) && pre.hlCard && pre.hlBtn, '正式比赛开球前自动显示选卡开球提示并高亮战术卡与开球按钮');
    await p.shot('g_02_guide_pick');

    await clickByText(p, '.tray .btn', '开球');
    const gotLive = await p.until(() => { const g = document.querySelector('.guide-bar'); return !!(g && g.textContent.includes('传球或自己跑')); }, 6000);
    check(gotLive, '开球后引导自动切到「传球或自己跑」');
    await sleep(1200); // 让手指动画动一下
    await p.shot('g_03_guide_offlive');

    // 打开比赛内 ? 手册：验证比赛暂停（时钟与 sim.t 不动），关闭后恢复
    await p.clickEl('.topbar .guide-btn', '', 3000);
    await sleep(250);
    const before = await p.eval(() => { const m = YQ.App._match; return { clock: m.g.clock, t: m.sim ? m.sim.t : 0, modal: !!document.querySelector('.modal'), barShown: !!document.querySelector('.guide-bar'), txt: (document.querySelector('.modal') || {}).textContent || '' }; });
    await sleep(800);
    const during = await p.eval(() => { const m = YQ.App._match; return { clock: m.g.clock, t: m.sim ? m.sim.t : 0 }; });
    check(before.modal && before.txt.includes('比赛已暂停') && before.clock === during.clock && before.t === during.t, '打开比赛内操作指南时比赛真正暂停（时钟和模拟时间都不走），且提示条自动让位');
    check(!before.barShown, '手册打开时球场上不再叠引导条');
    await p.shot('g_04_inmatch_manual');
    await clickByText(p, '.modal .btn', '知道了，开练');
    await sleep(200);
    const tAfter0 = await p.eval(() => (YQ.App._match.sim ? YQ.App._match.sim.t : 0));
    await sleep(500);
    const tAfter1 = await p.eval(() => (YQ.App._match.sim ? YQ.App._match.sim.t : 0));
    check(tAfter1 > tAfter0, '关掉手册后比赛恢复推进');

    // 「跳过」持久化：再开一阶段或本场，引导不再自动弹，guideDone 落盘为 true
    // 先让球死一次进入选战术阶段以验证提示条会随阶段切换；直接点跳过：
    const canSkip = await clickByText(p, '.guide-bar .btn', '跳过');
    await sleep(300);
    const afterSkip = await p.eval(() => ({ bar: !!document.querySelector('.guide-bar'), done: YQ.App.store.get().guideDone === true }));
    check(canSkip && !afterSkip.bar && afterSkip.done, '点「跳过」后提示条收起且档案 guideDone 落盘为 true');

    const errs = p.errors.filter((e) => e.kind !== 'console.warning');
    check(errs.length === 0, '桌面流程控制台 0 报错（实际 ' + errs.length + (errs[0] ? '：' + errs[0].text.slice(0, 200) : '') + '）');
  } finally { await b.close(); }
}

async function mobile(srv) {
  const b = await launch({ width: 844, height: 390, mobile: true });
  const p = b.page;
  try {
    await p.goto(srv.url); await sleep(800);
    await p.until(() => { const s = document.querySelector('.screen'); return s && getComputedStyle(s).transform === 'none'; }, 3000);
    await sleep(200);
    const overflow = await p.eval(() => document.documentElement.scrollWidth > innerWidth + 1);
    check(!overflow, '手机横屏首页无横向溢出');
    await p.shot('g_05_mobile_home');
    await clickByText(p, '.tile', '只打进攻');
    await clickByText(p, '.modal .seg button', '我方');
    await clickByText(p, '.modal .btn', '开始');
    await sleep(1000);
    const layout = await p.eval(() => {
      const bar = document.querySelector('.guide-bar');
      const sb = Array.from(document.querySelectorAll('.tray .btn')).find((x) => x.textContent.includes('开球'));
      const br = bar && bar.getBoundingClientRect(), sr = sb && sb.getBoundingClientRect();
      return { hasBar: !!bar, barH: br ? Math.round(br.height) : 0, barTop: br ? Math.round(br.top) : 0, snapBottom: sr ? Math.round(sr.bottom) : 0, snapTop: sr ? Math.round(sr.top) : 0, vh: innerHeight, covered: br && sr ? br.bottom > sr.top + 2 : false };
    });
    check(layout.hasBar && !layout.covered && layout.snapBottom <= layout.vh + 1, '手机横屏提示条不挡「开球」按钮，开球按钮完整在屏内：' + JSON.stringify(layout));
    await clickByText(p, '.tray .btn', '开球');
    const liveGuide = await p.until(() => { const g = document.querySelector('.guide-bar'); return !!(g && g.textContent.includes('传球或自己跑')); }, 6000);
    check(liveGuide, '手机横屏开球后也切到传球/跑动提示');
    await sleep(600);
    await p.shot('g_06_mobile_guide_live');
    const errs = p.errors.filter((e) => e.kind !== 'console.warning');
    check(errs.length === 0, '手机流程控制台 0 报错（实际 ' + errs.length + (errs[0] ? '：' + errs[0].text.slice(0, 200) : '') + '）');
  } finally { await b.close(); }
}

const srv = await serve(ROOT);
try {
  await desktop(srv);
  await mobile(srv);
} finally { await srv.close(); }
console.log(`\n合计：通过 ${notes.length}，失败 ${fails.length}`);
process.exit(fails.length ? 1 : 0);
