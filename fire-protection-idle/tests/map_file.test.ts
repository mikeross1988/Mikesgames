// v0.6 item 1 (blocker): Mike's phone showed the Service map as a WHITE box with a broken-image icon (no city, no vans).
// Chrome draws exactly that for a <canvas> whose backing store is too big / fails to allocate. These tests open the
// BUILT html as file:// (no server) and look at what is really on screen (a screenshot of the map box), not at our own state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import balance from '../src/data/balance.json' with { type: 'json' };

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
import { V4, now } from './v4save.ts';
async function open(save: string | null, w = 412, h = 915, dsf = 2.6) {
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: dsf });
  if (save) await ctx.addInitScript((s: string) => { try { if (!localStorage.getItem('__seeded')) { localStorage.setItem('fireChiefIdle.save', s); localStorage.setItem('__seeded', '1'); } } catch {} }, save);
  const p = await ctx.newPage();
  const errs: string[] = [];
  p.on('pageerror', (e: any) => errs.push(String(e)));
  await p.goto('file://' + HTML);
  await p.waitForFunction(() => (window as any).__fci?.spritesReady?.());
  await p.waitForTimeout(400);
  return { b, p, errs };
}
/** Screenshot the map box and count pixels that are neither white-ish nor flat map-grey/green: a city has many colours. */
async function seen(p: any) {
  await p.evaluate(() => document.getElementById('map')!.scrollIntoView({ block: 'center' }));
  await p.waitForTimeout(250);
  const box = await p.evaluate(() => { const e = (document.getElementById('map-fallback') && getComputedStyle(document.getElementById('map-fallback')!).display !== 'none' ? document.getElementById('map-fallback') : document.getElementById('map'))!; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; });
  const png = (await p.screenshot({ clip: box })).toString('base64');
  return p.evaluate(async (b64: string) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let white = 0, other = 0; const colours = new Set<number>();
    for (let i = 0; i < d.length; i += 4) { if (d[i] > 240 && d[i + 1] > 240 && d[i + 2] > 240) white++; else other++; colours.add(((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4)); }
    return { w: c.width, h: c.height, whiteShare: white / (d.length / 4), colours: colours.size, other };
  }, png);
}
const showsCity = (r: any, tag: string) => {
  assert.ok(r.w > 150 && r.h > 80, `${tag}: map box has a size (${r.w}x${r.h})`);
  assert.ok(r.whiteShare < 0.2, `${tag}: map is a white box (${(r.whiteShare * 100).toFixed(0)}% white)`);
  assert.ok(r.colours >= 12, `${tag}: no city on the map (${r.colours} colours)`);
};
const hideShow = (p: any, discard = true) => p.evaluate(async (d: boolean) => {
  const w = window as any; w.__hid = true;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => w.__hid });
  document.dispatchEvent(new Event('visibilitychange')); if (d) w.__fci.mapDebug.discard();
  await new Promise((r) => setTimeout(r, 400));
  w.__hid = false; document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event('pageshow')); dispatchEvent(new Event('focus'));
}, discard);

test('v0.6 map: file:// with a migrated Day-28 save shows the city and vans, no errors', async () => {
  const { b, p, errs } = await open(V4);
  try {
    showsCity(await seen(p), 'migrated');
    assert.equal(await p.evaluate(`window.__fci.state.jobs.fa.techs`) > 0, true, 'save really migrated');
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

test('v0.6 map: a fresh save, and the same at 360x740 and 1366x768, draw the city', async () => {
  for (const [w, h, d] of [[412, 915, 2.6], [360, 740, 3], [1366, 768, 1]]) {
    const { b, p } = await open(null, w, h, d);
    try { showsCity(await seen(p), `fresh ${w}x${h}`); } finally { await b.close(); }
  }
});

test('v0.6 map: long session at 10x with hide/show cycles (canvases dropped) keeps the city on screen', async () => {
  const { b, p, errs } = await open(V4);
  try {
    await p.evaluate(() => { (window as any).__fci.state.speed = 10; });
    for (let i = 0; i < 4; i++) { await p.waitForTimeout(2500); await hideShow(p); await p.waitForTimeout(300); showsCity(await seen(p), 'cycle ' + i); }
    assert.ok(await p.evaluate(`window.__fci.mapDebug.resumes()`) < 40, 'the map caches are not rebuilt over and over');
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

// THE BUG: a backing store that is too big (very high devicePixelRatio / zoom, or a failed allocation) is drawn by
// Chrome as a white box with a broken-image icon. The size is capped now, and a failed canvas falls back to a code-drawn map.
test('v0.6 map: absurd devicePixelRatio / page zoom does not produce an oversize canvas (white box + broken icon)', async () => {
  const { b, p } = await open(V4);
  try {
    await p.evaluate(() => { Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => 60 }); dispatchEvent(new Event('resize')); });
    await p.waitForTimeout(500);
    const px = await p.evaluate(() => { const c = document.getElementById('map') as HTMLCanvasElement; return c.width * c.height; });
    assert.ok(px <= balance.map.maxCanvasPixels, `canvas is ${px} px, cap ${balance.map.maxCanvasPixels}`);
    showsCity(await seen(p), 'dpr 60');
  } finally { await b.close(); }
});

test('v0.6 map: if the canvas cannot be allocated the map falls back to a code-drawn city, then retries the canvas', async () => {
  const { b, p, errs } = await open(V4);
  try {
    await p.evaluate(() => { (window as any).__fci.mapDebug.failCanvas = true; (window as any).__fci.mapResume(true); });
    await p.waitForTimeout(600);
    assert.equal(await p.evaluate(`getComputedStyle(document.getElementById('map-fallback')).display`) !== 'none', true, 'fallback is showing');
    showsCity(await seen(p), 'fallback');
    await p.evaluate(() => { (window as any).__fci.mapDebug.failCanvas = false; });
    await p.waitForTimeout(balance.map.retrySeconds * 1000 + 1500);
    assert.equal(await p.evaluate(`getComputedStyle(document.getElementById('map-fallback')).display`), 'none', 'canvas is back after the retry');
    showsCity(await seen(p), 'after retry');
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

test('v0.6 map: no <img> on the page has an empty/broken source', async () => {
  const { b, p } = await open(V4);
  try {
    const bad = await p.evaluate(() => [...document.images].filter((i) => !i.getAttribute('src') || (i.complete && i.naturalWidth === 0)).map((i) => i.id || i.className));
    assert.deepEqual(bad, []);
  } finally { await b.close(); }
});
