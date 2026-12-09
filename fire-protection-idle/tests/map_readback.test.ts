// Stephanie (c): the map probe's getContext must ask for willReadFrequently so Chrome stops warning about readbacks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const HTML = new URL('../play/fire-chief-idle.html', import.meta.url).pathname;
async function chromium() {
  try { return (await import('playwright-core')).chromium; } catch {}
  const req = createRequire(import.meta.url);
  let p = process.env.PLAYWRIGHT_CORE_PATH;
  if (!p) { try { p = req.resolve('playwright-core'); } catch {} }
  if (!p) p = execSync('ls -d /usr/local/lib/pnpm/*/.pnpm/playwright-core@*/node_modules/playwright-core@*/node_modules/playwright-core/index.js /usr/local/lib/pnpm/*/.pnpm/playwright-core@*/node_modules/playwright-core/index.js 2>/dev/null | tail -1').toString().trim();
  return (await import(pathToFileURL(p).href)).default?.chromium ?? (await import(pathToFileURL(p).href)).chromium;
}

test('(c) source: the map canvas and its probe ask for willReadFrequently', () => {
  const src = readFileSync(new URL('../src/render/map.ts', import.meta.url), 'utf8');
  assert.match(src, /ctx = c\.getContext\('2d', \{ willReadFrequently: true \}\)/);
  assert.match(src, /if \(!ctx\) ctx = canvas\.getContext\('2d', \{ willReadFrequently: true \}\)/);
});

test('(c) file://: no willReadFrequently warning, the map draws, and the SVG fallback still works', async () => {
  const cr = await chromium();
  const b = await cr.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
  try {
    const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 });
    const p = await ctx.newPage(); const msgs: string[] = [];
    p.on('console', (m: any) => msgs.push(m.type() + ': ' + m.text()));
    p.on('pageerror', (e: any) => msgs.push('pageerror: ' + e.message));
    await p.goto('file://' + HTML);
    await p.waitForFunction(() => (window as any).__fci.spritesReady());
    await p.waitForTimeout(4000);
    const stats = () => p.evaluate(() => { const c = document.getElementById('map') as HTMLCanvasElement, sv = document.getElementById('map-fallback')!; const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; const set = new Set<number>(); for (let i = 0; i < d.length; i += 44) set.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4); return { colors: set.size, fb: (window as any).__fci.mapDebug.fallback(), svg: getComputedStyle(sv).display !== 'none' }; });
    const m = await stats();
    assert.ok(m.colors >= 12 && !m.fb, 'canvas map drawn: ' + JSON.stringify(m));
    await p.evaluate(() => { const f = (window as any).__fci; f.mapDebug.failCanvas = true; f.resizeMap(); });
    await p.waitForTimeout(800);
    const f = await stats();
    assert.ok(f.fb && f.svg, 'fallback shown: ' + JSON.stringify(f));
    await p.evaluate(() => { (window as any).__fci.mapDebug.failCanvas = false; });
    await p.waitForTimeout(6000);
    const r = await stats();
    assert.ok(!r.fb && r.colors >= 12, 'recovered: ' + JSON.stringify(r));
    assert.deepEqual(msgs.filter((x) => /willReadFrequently/.test(x)), [], 'no readback warning');
    assert.deepEqual(msgs.filter((x) => /^(error|pageerror)/.test(x)), []);
  } finally { await b.close(); }
});
