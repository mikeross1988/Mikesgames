// Repro helper: open the built HTML as file:// with a migrated Day-28 save; print errors and map pixel stats.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
const req = createRequire(import.meta.url);
let p; try { p = req.resolve('playwright-core'); } catch { p = execSync('ls -d /usr/local/lib/pnpm/*/.pnpm/playwright-core@*/node_modules/playwright-core/index.js | tail -1').toString().trim(); }
const m = await import(pathToFileURL(p).href); const chromium = m.default?.chromium ?? m.chromium;
const [w = 412, h = 915, dsf = 2.6, ver = 4] = process.argv.slice(2).map(Number);
const now = Date.now();
const v4 = { v: 4, cash: 1.03e8, rep: 1.872e7, totalEarned: 9e9, lastSeen: now - 1800e3, rng: 77, gameClock: 28 * 480,
  jobs: { extinguisher: { unlocked: true, techs: 480, out: 470 }, alarm: { unlocked: true, techs: 310, out: 300 }, annual: { unlocked: true, techs: 220, out: 220 }, sprinkler: { unlocked: true, techs: 95, out: 90 }, nfpa25q: { unlocked: true, techs: 40, out: 40 }, nfpa25a: { unlocked: true, techs: 20, out: 20 }, pump: { unlocked: true, techs: 5, out: 5 } },
  upgrades: { manager: 3, truck: 20, tools: 18, hands: 12, pickup: 1, cargo: 1, kit: 1, gauges: 1, admin: 4, coordinator: 5 },
  clients: { corner: true, plaza: true, school: true, office: true, factory: true, hospital: true }, estClock: 12, rushIn: 30, tutorial: -1, speed: 1 };
export const SAVE = JSON.stringify(v4);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: dsf });
await ctx.addInitScript((s) => { try { if (!localStorage.getItem('__seeded')) { localStorage.setItem('fireChiefIdle.save', s); localStorage.setItem('__seeded', '1'); } } catch {} }, SAVE);
const page = await ctx.newPage(); const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e).split('\n').slice(0, 3).join(' <- ')));
page.on('console', (c) => { if (c.type() === 'error' || c.type() === 'warning') errs.push('console: ' + c.text()); });
page.on('requestfailed', (r) => errs.push('reqfail ' + r.url().slice(0, 80)));
await page.goto('file://' + new URL('../play/fire-chief-idle.html', import.meta.url).pathname);
const stat = () => page.evaluate(() => { const c = document.getElementById('map'); const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let nz = 0, bg = 0; for (let i = 0; i < d.length; i += 16) { if (d[i + 3] === 0) continue; if (d[i] === 0x3f && d[i + 1] === 0x5a) bg++; else nz++; } return { w: c.width, h: c.height, nonGround: nz, ground: bg, info: window.__fci.mapRenderInfo(), ver: window.__fci.state.jobs.fa.techs, key: Object.keys(localStorage) }; });
const brief = async (tag) => { const r = await stat(); console.log(tag, 'canvas', r.w + 'x' + r.h, 'nonGround', r.nonGround, 'resumes', await page.evaluate(() => window.__fci.mapDebug.resumes())); };
await page.waitForTimeout(1500); await brief('load');
await page.evaluate(() => { window.__fci.state.speed = 10; });
await page.waitForTimeout(15000); await brief('15s@10x');
for (let i = 0; i < 5; i++) {
  await page.evaluate(() => { const w = window; w.__hid = true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => w.__hid }); document.dispatchEvent(new Event('visibilitychange')); window.__fci.mapDebug.discard(); });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__hid = false; document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event('pageshow')); dispatchEvent(new Event('focus')); });
  await page.waitForTimeout(1500); await brief('cycle' + i);
}
await page.waitForTimeout(5000); await brief('idle5s');
console.log('errors:', errs.length ? errs.join('\n') : 'none');
await b.close();
