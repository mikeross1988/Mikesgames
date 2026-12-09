import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import { ISO } from '../src/logic/iso.ts';
import { ISO_RECTS } from '../src/render/isoart.ts';

const HTML = new URL('../play/fire-chief-idle.html', import.meta.url).pathname;
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';

async function chromium() {
  try { return (await import('playwright-core')).chromium; } catch {}
  const req = createRequire(import.meta.url);
  let p = process.env.PLAYWRIGHT_CORE_PATH;
  if (!p) { try { p = req.resolve('playwright-core'); } catch {} }
  if (!p) p = execSync('ls -d /usr/local/lib/pnpm/*/.pnpm/playwright-core@*/node_modules/playwright-core/index.js | tail -1').toString().trim();
  return (await import(pathToFileURL(p).href)).default?.chromium ?? (await import(pathToFileURL(p).href)).chromium;
}

const SIZES: [string, number, number][] = [
  ['412x915 portrait', 412, 915], ['915x412 landscape', 915, 412],
  ['360x740 small portrait', 360, 740], ['740x360 small landscape', 740, 360],
];

const MEASURE = `(() => {
  const out = [];
  const vw = innerWidth;
  if (document.documentElement.scrollWidth > vw + 1) out.push('sideways scroll ' + document.documentElement.scrollWidth + '>' + vw);
  const els = [...document.querySelectorAll('button, .stat, .card-name, .card-tag, .btn-sub, h1')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  for (const e of els) {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const label = (e.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 30);
    if (r.right > vw + 1 || r.left < -1) out.push('off-screen "' + label + '" ' + Math.round(r.left) + '..' + Math.round(r.right));
    if (e.scrollWidth > e.clientWidth + 1) out.push('clipped text "' + label + '" ' + e.scrollWidth + '>' + e.clientWidth);
    if (e.tagName === 'BUTTON' && (r.height < 40 || r.width < 40)) out.push('too small to tap "' + label + '" ' + Math.round(r.width) + 'x' + Math.round(r.height));
  }
  // button text must fit inside the button vertically too
  for (const b of document.querySelectorAll('button')) {
    if (b.getClientRects().length && b.scrollHeight > b.clientHeight + 1) out.push('button text overflows: ' + (b.innerText || '').slice(0, 24));
  }
  return out;
})()`;

test('layout at Samsung phone sizes (portrait + landscape), normal and huge numbers', async () => {
  assert.ok(existsSync(HTML), 'build first: ' + HTML);
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  const problems: string[] = [];
  try {
    for (const [name, w, h] of SIZES) {
      for (const mode of ['new', 'late-game']) {
        const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
        const p = await ctx.newPage();
        const errs: string[] = [];
        p.on('pageerror', (e) => errs.push(String(e)));
        await p.goto('file://' + HTML);
        if (mode === 'late-game') {
          await p.evaluate(() => (window as any).__fci.debugLateGame());
        }
        await p.waitForTimeout(150);
        const r: string[] = await p.evaluate(MEASURE);
        for (const x of r) problems.push(`[${name} ${mode}] ${x}`);
        // every button reachable by scrolling and fully on screen horizontally; first job tap visible
        const n = await p.evaluate(() => document.querySelectorAll('button').length);
        if (n < 8) problems.push(`[${name} ${mode}] only ${n} buttons`);
        const header = await p.evaluate(() => { const e = document.querySelector('#cash'); const q = e!.getBoundingClientRect(); return [q.top, q.bottom]; });
        if (header[0] < 0 || header[1] > h) problems.push(`[${name} ${mode}] cash readout not on screen`);
        const tapBtn = await p.evaluate(() => { const e = document.querySelector('[data-act="tap"][data-id="ext"]') as HTMLElement; e.scrollIntoView({ block: 'center' }); const q = e.getBoundingClientRect(); return [q.top, q.bottom, q.left, q.right]; });
        if (tapBtn[0] < 0 || tapBtn[1] > h || tapBtn[2] < 0 || tapBtn[3] > w) problems.push(`[${name} ${mode}] tap button not fully on screen after scroll`);
        for (const e of errs) problems.push(`[${name} ${mode}] page error: ${e}`);
        await ctx.close();
      }
    }
  } finally { await b.close(); }
  assert.deepEqual(problems, []);
});

test('phone safety: opens and plays when localStorage throws (content:// / private mode)', async () => {
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  try {
    const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    await ctx.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } });
    });
    const p = await ctx.newPage();
    const errs: string[] = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto('file://' + HTML);
    await p.tap('[data-act="tap"][data-id="ext"]');
    await p.tap('[data-act="tap"][data-id="ext"]');
    const cash = await p.textContent('#cash');
    assert.ok(/[1-9]/.test(cash || ''), 'cash did not change: ' + cash);
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

test('real taps: tap, hire, upgrade through the UI; save survives reload', async () => {
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  try {
    const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    const errs: string[] = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto('file://' + HTML);
    for (let i = 0; i < 6; i++) await p.tap('[data-act="tap"][data-id="ext"]');
    await p.evaluate(() => (window as any).__fci.debugGiveCash(1000));
    await p.tap('[data-act="hire"][data-id="ext"]');
    const techs = await p.textContent('[data-id="ext"] .techs');
    assert.match(techs || '', /1/);
    await p.tap('[data-act="upgrade"][data-id="hands"]');
    await p.evaluate(() => (window as any).__fci.saveNow());
    await p.reload();
    const techs2 = await p.textContent('[data-id="ext"] .techs');
    assert.match(techs2 || '', /1/);
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

// ---------------- v0.2: map, dispatch board, popup ----------------
import map from '../src/data/map.json' with { type: 'json' };

test('v0.3 city map: canvas fits, is drawn, buildings/vans are big enough on screen, nothing overlaps it (4 sizes)', async () => {
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  const problems: string[] = [];
  try {
    for (const [name, w, h] of [...SIZES, ['412x915 portrait', 412, 915], ['915x412 landscape', 915, 412]] as [string, number, number][]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      const errs: string[] = [];
      p.on('pageerror', (e) => errs.push(String(e)));
      await p.goto('file://' + HTML);
      await p.evaluate(() => (window as any).__fci.debugLateGame());
      await p.waitForFunction(() => (window as any).__fci.spritesReady(), null, { timeout: 3000 });
      await p.waitForTimeout(400);
      const info = await p.evaluate(() => {
        const c = document.querySelector('#map') as HTMLCanvasElement;
        const r = c.getBoundingClientRect();
        const g = c.getContext('2d')!;
        const d = g.getImageData(0, 0, c.width, c.height).data;
        const colors = new Set<number>();
        for (let i = 0; i < d.length; i += 4 * 37) colors.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
        // overlap with any other visible interactive/text block
        const over: string[] = [];
        for (const e of document.querySelectorAll('button, h2, .card, #rush')) {
          const q = e.getBoundingClientRect();
          if (!q.width || !q.height || getComputedStyle(e).display === 'none') continue;
          if (q.left < r.right - 1 && r.left < q.right - 1 && q.top < r.bottom - 1 && r.top < q.bottom - 1) over.push((e as HTMLElement).innerText?.slice(0, 20) || e.tagName);
        }
        return { left: r.left, right: r.right, top: r.top, w: r.width, h: r.height, cw: c.width, ch: c.height, colors: colors.size, over };
      });
      if (info.left < -1 || info.right > w + 1) problems.push(`[${name}] map off screen ${info.left}..${info.right}`);
      if (info.top < 0) problems.push(`[${name}] map above the page`);
      if (info.h > h * 0.7) problems.push(`[${name}] map too tall ${info.h} of ${h}`);
      if (info.colors < 8) problems.push(`[${name}] map looks blank (${info.colors} colours)`);
      if (info.over.length) problems.push(`[${name}] map overlaps: ${info.over.join(', ')}`);
      const k = info.w / ISO.w; // iso picture: sprites drawn at native size x k CSS px
      if (ISO_RECTS.van_sw[2] * k < 20) problems.push(`[${name}] vans too small: ${(ISO_RECTS.van_sw[2] * k).toFixed(0)}px`);
      for (const bl of map.buildings) { const r = ISO_RECTS['b_' + bl.id]; if (r[2] * k < 34 || r[3] * k < 28) problems.push(`[${name}] building ${bl.id} too small ${(r[2] * k).toFixed(0)}x${(r[3] * k).toFixed(0)}`); }
      if (Math.abs(info.w / info.h - ISO.w / ISO.h) > 0.05) problems.push(`[${name}] map aspect ratio squashed`);
      for (const e of errs) problems.push(`[${name}] page error: ${e}`);
      await ctx.close();
    }
  } finally { await b.close(); }
  assert.deepEqual(problems, []);
});

test('v0.2 board: Dispatch, Send, Clients, Rush and Estimator controls exist and fit at phone sizes', async () => {
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  const problems: string[] = [];
  try {
    for (const [name, w, h] of SIZES) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      await p.goto('file://' + HTML);
      await p.evaluate(() => { (window as any).__fci.debugLateGame(); (window as any).__fci.debugShowRush(); });
      await p.waitForTimeout(200);
      for (const sel of ['[data-act="send"][data-id="fa"]', '[data-act="sendall"]', '#clients .card[data-id="plaza"]', '[data-act="rush"]', '[data-act="upgrade"][data-id="manager"]', '[data-act="tap"][data-id="fa"]']) {
        const ok = await p.evaluate((s) => !!document.querySelector(s), sel);
        if (!ok) problems.push(`[${name}] missing ${sel}`);
      }
      const r: string[] = await p.evaluate(MEASURE);
      for (const x of r) problems.push(`[${name} v0.2 late+rush] ${x}`);
      const txt = await p.textContent('body');
      if (!/Annuals \(S536\)|S536/.test(txt || '')) problems.push(`[${name}] annual (S536) work label missing`);
      for (const sel of ['[data-act="train"][data-id="fa:1"]', '[data-act="train"][data-id="spr:2"]', '[data-act="hire"][data-id="elec"]']) if (!(await p.evaluate((q) => !!document.querySelector(q), sel))) problems.push(`[${name}] missing ${sel}`);
      await ctx.close();
    }
  } finally { await b.close(); }
  assert.deepEqual(problems, []);
});

test('v0.2 popup: tapping outside the welcome-back popup closes it; tapping inside does not; log fits', async () => {
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  const problems: string[] = [];
  try {
    for (const [name, w, h] of SIZES) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      await p.goto('file://' + HTML);
      await p.evaluate(() => (window as any).__fci.debugShowWelcome());
      const vis = () => p.evaluate(() => getComputedStyle(document.querySelector('#modal')!).display !== 'none');
      if (!(await vis())) problems.push(`[${name}] popup did not open`);
      const box = await p.evaluate(() => { const q = document.querySelector('#modal .box')!.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; });
      if (box[0] < 0 || box[2] > w + 1 || box[1] < 0 || box[3] > h + 1) problems.push(`[${name}] popup box off screen ${box.map(Math.round)}`);
      const inner = await p.evaluate(() => { const q = document.querySelector('#modal .box')!; return q.scrollWidth > q.clientWidth + 1; });
      if (inner) problems.push(`[${name}] popup text clipped sideways`);
      await p.touchscreen.tap((box[0] + box[2]) / 2, (box[1] + box[3]) / 2);
      if (!(await vis())) problems.push(`[${name}] popup closed when tapping INSIDE`);
      await p.touchscreen.tap(Math.max(2, box[0] / 2), 2 + 0);
      await p.waitForTimeout(100);
      if (await vis()) problems.push(`[${name}] popup did not close on outside tap`);
      // button still works
      await p.evaluate(() => (window as any).__fci.debugShowWelcome());
      await p.tap('#modal-ok');
      if (await vis()) problems.push(`[${name}] OK button did not close popup`);
      await ctx.close();
    }
  } finally { await b.close(); }
  assert.deepEqual(problems, []);
});

test('v0.2: a v0.1 save in localStorage loads in the page', async () => {
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  try {
    const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    const errs: string[] = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    await ctx.addInitScript(() => localStorage.setItem('fireChiefIdle.save', JSON.stringify({ v: 1, cash: 777, totalEarned: 5000, lastSeen: Date.now() - 1000, rng: 5,
      jobs: { extinguisher: { unlocked: true, techs: 6 }, alarm: { unlocked: false, techs: 0 }, sprinkler: { unlocked: false, techs: 0 }, pump: { unlocked: false, techs: 0 } },
      upgrades: { truck: 1, tools: 0, hands: 0 } })));
    await p.goto('file://' + HTML);
    const t = await p.textContent('[data-id="ext"] .techs');
    assert.match(t || '', /6/);
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

// ---------------- v0.3: crisp city render at phone pixel densities ----------------
test('v0.3 crisp render: DPR 1/2/3 at 412x915, 915x412, 360x740 use an integer scale, no smoothing, whole-pixel sprites, not blank', async () => {
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  const problems: string[] = [];
  try {
    for (const dpr of [1, 2, 3]) for (const [w, h] of [[412, 915], [915, 412], [360, 740]]) {
      const name = `${w}x${h}@${dpr}x`;
      const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      await p.goto('file://' + HTML);
      await p.evaluate(() => (window as any).__fci.debugLateGame());
      await p.waitForFunction(() => (window as any).__fci.spritesReady(), null, { timeout: 3000 });
      await p.waitForTimeout(300);
      const i = await p.evaluate(() => {
        const info = (window as any).__fci.mapRenderInfo();
        const c = document.querySelector('#map') as HTMLCanvasElement;
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        const colors = new Set<number>();
        for (let k = 0; k < d.length; k += 4 * 41) colors.add((d[k] << 16) | (d[k + 1] << 8) | d[k + 2]);
        return { ...info, colors: colors.size, ir: getComputedStyle(c).imageRendering, r: c.getBoundingClientRect().right };
      });
      if (!Number.isInteger(i.scale) || i.scale < 1) problems.push(`[${name}] scale ${i.scale} not an integer`);
      if (i.dpr !== dpr) problems.push(`[${name}] dpr seen ${i.dpr}`);
      if (i.canvasW !== i.nativeW * i.scale || i.canvasH !== i.nativeH * i.scale) problems.push(`[${name}] backing store ${i.canvasW}x${i.canvasH} not native x scale`);
      if (Math.abs(i.cssW * dpr - i.canvasW) > 1) problems.push(`[${name}] css ${i.cssW} x dpr != ${i.canvasW} (would resample)`);
      if (i.smoothing !== false) problems.push(`[${name}] imageSmoothingEnabled is on`);
      if (!i.spritesInteger) problems.push(`[${name}] sprites drawn off the pixel grid`);
      if (!/pixelated|crisp/.test(i.ir)) problems.push(`[${name}] image-rendering ${i.ir}`);
      if (i.colors < 8) problems.push(`[${name}] map looks blank`);
      if (i.r > w + 1) problems.push(`[${name}] map off screen`);
      if (dpr >= 2 && i.scale < 2) problems.push(`[${name}] map scale ${i.scale} too small for a sharp phone screen`);
      await ctx.close();
    }
  } finally { await b.close(); }
  assert.deepEqual(problems, []);
});
