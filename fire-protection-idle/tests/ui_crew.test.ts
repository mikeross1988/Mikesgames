// v0.6.0 final: ladder cards show the crew as named people with ranks; Train acts on a person; cap shows "Crew full".
// 412x915 and 360x740, fresh and migrated saves. Shots go to /tmp/shots-crew (inspected by eye; 2 kept).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { V4 } from './v4save.ts';

const HTML = new URL('../play/fire-chief-idle.html', import.meta.url).pathname;
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const OUT = process.env.SHOTS || '/tmp/shots-crew';
mkdirSync(OUT, { recursive: true });
async function chromium() {
  try { return (await import('playwright-core')).chromium; } catch {}
  const req = createRequire(import.meta.url);
  let p = process.env.PLAYWRIGHT_CORE_PATH;
  if (!p) { try { p = req.resolve('playwright-core'); } catch {} }
  if (!p) p = execSync('ls -d /usr/local/lib/pnpm/*/.pnpm/playwright-core@*/node_modules/playwright-core/index.js | tail -1').toString().trim();
  return (await import(pathToFileURL(p).href)).default?.chromium ?? (await import(pathToFileURL(p).href)).chromium;
}
async function open(w: number, h: number, save: string | null) {
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  if (save) await ctx.addInitScript((s: string) => { try { if (!localStorage.getItem('__seeded')) { localStorage.setItem('fireChiefIdle.save', s); localStorage.setItem('__seeded', '1'); } } catch {} }, save);
  const p = await ctx.newPage();
  const errs: string[] = [];
  p.on('pageerror', (e: any) => errs.push(String(e)));
  await p.goto('file://' + HTML);
  await p.waitForFunction(() => (window as any).__fci?.spritesReady?.());
  await p.evaluate(() => { document.getElementById('title')?.classList.remove('show'); const ok = document.getElementById('modal-ok'); if (ok && getComputedStyle(document.getElementById('modal')!).display !== 'none') ok.click(); });
  await p.waitForTimeout(300);
  return { b, p, errs };
}
const card = (id: string) => `#jobs .card[data-id="${id}"]`;
async function look(p: any, id: string) {
  return p.evaluate((sel: string) => {
    const c = document.querySelector(sel) as HTMLElement;
    const ppl = [...c.querySelectorAll('.person')] as HTMLElement[];
    const btns = [...c.querySelectorAll('button')] as HTMLElement[];
    return {
      people: ppl.map((x) => x.innerText), picked: ppl.filter((x) => x.classList.contains('pick')).map((x) => x.innerText),
      ranks: (c.querySelector('.ranks') as HTMLElement).innerText,
      hire: (c.querySelector('[data-act=hire]') as HTMLElement).innerText.replace(/\n/g, ' '), hireOff: (c.querySelector('[data-act=hire]') as HTMLButtonElement).disabled,
      train1: (c.querySelector('[data-act=train][data-id$=":1"]') as HTMLElement)?.innerText.replace(/\n/g, ' '),
      train2: (c.querySelector('[data-act=train][data-id$=":2"]') as HTMLElement)?.innerText.replace(/\n/g, ' '),
      wide: c.scrollWidth > c.clientWidth + 1 || btns.some((b) => b.getBoundingClientRect().right > innerWidth + 0.5 || b.scrollWidth > b.clientWidth + 2),
      small: btns.filter((b) => !b.hasAttribute('data-info') && b.getBoundingClientRect().height < 43.5).map((b) => b.innerText.slice(0, 20)),
    };
  }, card(id));
}

for (const [w, h] of [[412, 915], [360, 740]] as const) {
  test(`${w}x${h} fresh save: hire apprentices, they show by name; Train names the next in line; picking a person trains him`, async () => {
    const { b, p, errs } = await open(w, h, null);
    try {
      await p.evaluate(() => { const f = (window as any).__fci; f.state.tutorial = -1; f.state.cash = 1e6; f.state.clients.plaza = true; });
      for (let i = 0; i < 3; i++) await p.click(`${card('fa')} [data-act=hire]`);
      await p.waitForTimeout(150);
      let r = await look(p, 'fa');
      assert.equal(r.people.length, 3);
      assert.ok(r.people.every((t: string) => / · Apprentice$/.test(t)), r.people.join('|'));
      assert.match(r.ranks, /^Crew 3\/4 · 3 Apprentice/);
      const first = r.people[0].split(' · ')[0];
      assert.match(r.train1, new RegExp(`^Train ${first} → CFAA Tech`));
      await p.evaluate(() => { for (let i = 0; i < 8; i++) (window as any).__fci.dismissToast?.(); });
      await p.click(`${card('fa')} [data-act=train][data-id="fa:1"]`);
      await p.waitForTimeout(150);
      r = await look(p, 'fa');
      assert.match(r.people[0], /🎓 .* · CFAA Tech/);
      const toast = await p.evaluate(`window.__fci.toastInfo ? JSON.stringify(window.__fci.toastInfo()) : document.getElementById('toast').innerText`);
      assert.ok(String(toast).includes(first), 'promotion line names him: ' + toast);
      // pick the third person and train him
      const third = r.people[2].split(' · ')[0];
      await p.click(`${card('fa')} .person >> nth=2`);
      await p.waitForTimeout(100);
      r = await look(p, 'fa');
      assert.equal(r.picked.length, 1); assert.match(r.train1, new RegExp(`^Train ${third} `));
      await p.click(`${card('fa')} [data-act=train][data-id="fa:1"]`);
      await p.waitForTimeout(150);
      r = await look(p, 'fa');
      assert.match(r.people[2], /CFAA Tech/); assert.match(r.people[1], /Apprentice/);
      await p.click(`${card('fa')} [data-act=hire]`); await p.waitForTimeout(120);
      r = await look(p, 'fa');
      assert.match(r.hire, /Crew full 4\/4/); assert.equal(r.hireOff, true);
      assert.equal(r.wide, false, 'nothing overflows'); assert.deepEqual(r.small, [], 'tap targets');
      const ext = await look(p, 'ext');
      assert.equal(ext.people.length, 0); assert.match(ext.ranks, /\/25 techs?$/);
      await p.evaluate((s: string) => document.querySelector(s)!.scrollIntoView({ block: 'start' }), card('fa'));
      await p.evaluate(() => { for (let i = 0; i < 8; i++) (window as any).__fci.dismissToast?.(); });
      await p.waitForTimeout(200);
      await p.screenshot({ path: `${OUT}/fresh-cap-${w}x${h}.png` });
      assert.deepEqual(errs, []);
    } finally { await b.close(); }
  });
  test(`${w}x${h} migrated save: big old crews arrive as a small named crew at the cap, no overflow`, async () => {
    const { b, p, errs } = await open(w, h, V4);
    try {
      for (const id of ['fa', 'spr']) {
        const r = await look(p, id);
        const [n, cap] = r.ranks.match(/^Crew (\d+)\/(\d+)/)!.slice(1).map(Number);
        assert.ok(r.people.length >= 4 && r.people.length <= 12, id + ' ' + r.people.length);
        assert.equal(r.people.length, n); assert.ok(n <= cap && cap <= 12);
        // fitted to the cap at load; the save's manager may buy a van right after, which makes room
        assert.ok(n === cap ? /Crew full/.test(r.hire) : /\$\d/.test(r.hire), JSON.stringify(r)); assert.equal(r.wide, false, id + " overflow"); assert.deepEqual(r.small, []);
        assert.ok(r.people.some((t: string) => /⭐/.test(t)), 'seniors');
        assert.ok(!/NaN|Infinity/.test(r.hire + r.train1 + r.train2 + r.ranks));
      }
      await p.evaluate((s: string) => document.querySelector(s)!.scrollIntoView({ block: 'start' }), card('fa'));
      await p.evaluate(() => { for (let i = 0; i < 8; i++) (window as any).__fci.dismissToast?.(); });
      await p.waitForTimeout(200);
      await p.screenshot({ path: `${OUT}/migrated-${w}x${h}.png` });
      assert.deepEqual(errs, []);
    } finally { await b.close(); }
  });
}
