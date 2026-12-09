// v0.6 screen tests at 412x915, 360x740, 1366x768: title with both buttons, trade cards (simple vs ladder), the map on
// file:// with a migrated save, and the map after hide/show. Screenshots go to /tmp/shots-v06 (inspected by eye; 3 are kept).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { V4 } from './v4save.ts';

const HTML = new URL('../play/fire-chief-idle.html', import.meta.url).pathname;
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const OUT = process.env.SHOTS || '/tmp/shots-v06';
mkdirSync(OUT, { recursive: true });
async function chromium() {
  try { return (await import('playwright-core')).chromium; } catch {}
  const req = createRequire(import.meta.url);
  let p = process.env.PLAYWRIGHT_CORE_PATH;
  if (!p) { try { p = req.resolve('playwright-core'); } catch {} }
  if (!p) p = execSync('ls -d /usr/local/lib/pnpm/*/.pnpm/playwright-core@*/node_modules/playwright-core/index.js | tail -1').toString().trim();
  return (await import(pathToFileURL(p).href)).default?.chromium ?? (await import(pathToFileURL(p).href)).chromium;
}
const SIZES: [number, number][] = [[412, 915], [360, 740], [1366, 768]];
async function open(w: number, h: number, save: string | null) {
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  const mobile = w < 800;
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });
  if (save) await ctx.addInitScript((s: string) => { try { if (!localStorage.getItem('__seeded')) { localStorage.setItem('fireChiefIdle.save', s); localStorage.setItem('__seeded', '1'); } } catch {} }, save);
  const p = await ctx.newPage();
  const errs: string[] = [];
  p.on('pageerror', (e: any) => errs.push(String(e)));
  await p.goto('file://' + HTML);
  await p.waitForFunction(() => (window as any).__fci?.spritesReady?.());
  await p.waitForTimeout(400);
  return { b, p, errs };
}
/** Close the 'Welcome back' modal and any toasts, so shots show the screen itself. */
async function clear(p: any) {
  await p.evaluate(() => { document.getElementById('title')?.classList.remove('show'); const ok = document.getElementById('modal-ok'); if (ok && getComputedStyle(document.getElementById('modal')!).display !== 'none') ok.click(); for (let i = 0; i < 8; i++) (window as any).__fci.dismissToast?.(); });
  await p.waitForTimeout(250);
}
const inView = (id: string) => `(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return r.width > 0 && r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5; })()`;

test('title: both buttons, tagline fits, for a new player and for a returning player, at 3 sizes', async () => {
  for (const [w, h] of SIZES) for (const returning of [false, true]) {
    const { b, p, errs } = await open(w, h, returning ? V4 : null);
    try {
      await p.evaluate((r: boolean) => (window as any).__fci.showTitle(), returning);
      await p.waitForTimeout(150);
      const r = await p.evaluate(`(() => { const t = document.getElementById('title-tag'); const bt = (id) => document.getElementById(id).textContent;
        return { how: bt('title-howto'), go: bt('title-go'), tag: t.textContent, tagFits: t.scrollWidth <= t.clientWidth + 1 && t.getBoundingClientRect().right <= innerWidth, tagLines: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight || '16') ) }; })()`) as any;
      assert.ok(await p.evaluate(inView('title-howto')), `${w}x${h} how-to button on screen`);
      assert.ok(await p.evaluate(inView('title-go')), `${w}x${h} go button on screen`);
      assert.match(r.how, /how to play/i); assert.equal(r.go, returning ? 'Continue' : 'Just start');
      assert.equal(r.tag, 'Extinguishers, alarms, sprinklers, electricians. Tags and paperwork. No sirens.');
      assert.ok(r.tagFits, `${w}x${h} tagline fits`);
      assert.ok(!/Tap to continue/i.test(await p.evaluate(`document.getElementById('title').innerText`)));
      await p.screenshot({ path: `${OUT}/title-${returning ? 'continue' : 'new'}-${w}x${h}.png` });
      assert.deepEqual(errs, []);
    } finally { await b.close(); }
  }
});

test('trade cards: Extinguisher is plain techs (no ranks, no train row); Fire Alarm, Sprinkler, Electrician show the ladder; explained in info', async () => {
  for (const [w, h] of SIZES) {
    const { b, p, errs } = await open(w, h, V4);
    try {
      await clear(p);
      await p.evaluate(() => document.getElementById('jobs')!.scrollIntoView({ block: 'start' }));
      await p.waitForTimeout(300);
      const r = await p.evaluate(`(() => [...document.querySelectorAll('#jobs .card')].map((c) => ({ id: c.dataset.id, ranks: c.querySelector('.ranks').textContent, train: !!c.querySelector('[data-act=train]'), hire: c.querySelector('[data-act=hire]').textContent, wide: c.scrollWidth > c.clientWidth + 1 })))()`) as any[];
      assert.deepEqual(r.map((x) => x.id), ['ext', 'fa', 'spr', 'elec']);
      assert.deepEqual(r.map((x) => x.train), [false, true, true, true]);
      assert.match(r[0].ranks, /^\d[\d,.]*\S* techs?$/); assert.ok(!/Apprentice|Senior/.test(r[0].ranks));
      for (const x of r.slice(1)) assert.match(x.ranks, /Apprentice.*Senior/);
      assert.match(r[0].hire, /Hire tech/); assert.match(r[1].hire, /Hire apprentice/);
      assert.ok(r.every((x) => !x.wide), 'no card overflows sideways');
      await p.screenshot({ path: `${OUT}/trades-${w}x${h}.png` });
      // info panels: ladder trades explain the trade and licence in plain words
      for (const [id, re] of [['fa', /CFAA/], ['spr', /427A/], ['elec', /309A/]] as const) {
        await p.evaluate((i: string) => (window as any).__fci.info?.('job:' + i), id);
        const t = await p.evaluate(`document.getElementById('sheet-body').innerText`) as string;
        assert.match(t, re, id + ' info'); assert.match(t, /Apprentices? work/i, id + ' info explains apprentices');
        await p.evaluate(() => document.getElementById('sheet')!.classList.remove('show'));
      }
      assert.deepEqual(errs, []);
    } finally { await b.close(); }
  }
});

test('map: on file:// with a migrated save shows a city, again after hide/show cycles, at 3 sizes', async () => {
  for (const [w, h] of SIZES) {
    const { b, p, errs } = await open(w, h, V4);
    try {
      await clear(p);
      const colours = async (tag: string) => {
        await clear(p);
        await p.evaluate(() => document.getElementById('map')!.scrollIntoView({ block: 'center' }));
        await p.waitForTimeout(300);
        const box = await p.evaluate(`(() => { const e = document.getElementById('map-fallback') && getComputedStyle(document.getElementById('map-fallback')).display !== 'none' ? document.getElementById('map-fallback') : document.getElementById('map'); const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`) as any;
        assert.ok(box.width > 150 && box.height > 80, `${tag} map box ${box.width}x${box.height}`);
        const png = await p.screenshot({ clip: box, path: `${OUT}/map-${tag}.png` });
        return p.evaluate(async (b64: string) => {
          const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
          const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
          const d = g.getImageData(0, 0, c.width, c.height).data; const set = new Set<number>(); let white = 0;
          for (let i = 0; i < d.length; i += 4 * 7) { set.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4)); if (d[i] > 240 && d[i + 1] > 240 && d[i + 2] > 240) white++; }
          return { colours: set.size, whiteShare: white / (d.length / 28) };
        }, png.toString('base64')) as Promise<any>;
      };
      const a = await colours(`${w}x${h}-migrated`);
      assert.ok(a.colours > 20 && a.whiteShare < 0.2, `migrated ${w}x${h}: ${JSON.stringify(a)}`);
      for (let i = 0; i < 4; i++) {
        await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
        await p.waitForTimeout(120);
        await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
        await p.waitForTimeout(200);
      }
      const c = await colours(`${w}x${h}-after-hide-show`);
      assert.ok(c.colours > 20 && c.whiteShare < 0.2, `after hide/show ${w}x${h}: ${JSON.stringify(c)}`);
      assert.deepEqual(errs, []);
    } finally { await b.close(); }
  }
});
