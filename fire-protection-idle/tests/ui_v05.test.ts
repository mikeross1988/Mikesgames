// v0.5 browser checks: trade layout, text timing (queue + tap to dismiss), map after an app switch, footer version, grumble.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';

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
import version from '../src/data/version.json' with { type: 'json' };

async function withPage(w: number, h: number, fn: (p: any, errs: string[]) => Promise<void>) {
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  try {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    const errs: string[] = [];
    p.on('pageerror', (e: any) => errs.push(String(e)));
    p.on('console', (m: any) => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto('file://' + HTML);
    await fn(p, errs);
  } finally { await b.close(); }
}

test('item 1: the board is the 4 trades; hire by trade; train buttons; Emergency Light Check is under Fire Alarm; electrician = hire/train only', async () => {
  for (const [w, h] of [[412, 915], [360, 740], [1366, 768]]) await withPage(w, h, async (p, errs) => {
    const r = await p.evaluate(() => {
      const cards = [...document.querySelectorAll('#jobs .card')] as HTMLElement[];
      const has = (c: Element, sel: string) => !!c.querySelector(sel);
      return {
        ids: cards.map((c) => c.dataset.id),
        names: cards.map((c) => c.querySelector('.card-name')!.textContent),
        hire: cards.map((c) => has(c, '[data-act="hire"]')),
        train: cards.map((c) => has(c, '[data-act="train"]')),
        elecTap: has(cards[3], '[data-act="tap"]') || has(cards[3], '[data-act="send"]'),
        faChips: cards[1].querySelector('.chips')!.textContent,
        elecChips: cards[3].querySelector('.chips')!.textContent,
        wide: cards.some((c) => c.scrollWidth > c.clientWidth + 1),
      };
    });
    assert.deepEqual(r.ids, ['ext', 'fa', 'spr', 'elec']);
    assert.deepEqual(r.names, ['Extinguisher Techs', 'Fire Alarm Techs', 'Sprinkler Techs', 'Electricians']);
    assert.ok(r.hire.every(Boolean));
    assert.deepEqual(r.train, [false, true, true, true], 'v0.6: only fire alarm, sprinkler and electrician train; extinguisher is plain techs');
    assert.equal(r.elecTap, false, 'electricians only work GC projects');
    assert.match(r.faChips, /Em\. lighting/);
    assert.doesNotMatch(r.elecChips, /inspection/i);
    assert.equal(r.wide, false, `[${w}x${h}] a trade card overflows sideways`);
    // hire then train through the real buttons
    await p.evaluate(() => (window as any).__fci.debugGiveCash(1e6));
    await p.tap('[data-act="hire"][data-id="fa"]');
    await p.tap('[data-act="train"][data-id="fa:1"]');
    const st = await p.evaluate(`window.__fci.state.jobs.fa`);
    assert.equal(st.techs, 1); assert.equal(st.cred, 1);
    assert.match(await p.textContent('#jobs .card[data-id="fa"] .ranks'), /1 CFAA Tech/);
    assert.deepEqual(errs, []);
  });
});

test('item 7: toasts stay up 2.5 s + 60 ms/char, queue (no overwrite), and a tap dismisses', async () => {
  await withPage(412, 915, async (p, errs) => {
    await p.evaluate(() => { const f = (window as any).__fci; while (f.toastInfo().queued) f.dismissToast(); f.toast('Twenty characters!!'); f.toast('Second toast'); });
    const want = 2500 + 60 * 19;
    await p.waitForTimeout(want - 400);
    assert.equal(await p.textContent('#toast'), 'Twenty characters!!', 'still up before its read time');
    await p.waitForTimeout(700);
    assert.equal(await p.textContent('#toast'), 'Second toast', 'the queued one follows, not overwritten');
    await p.tap('#toast');
    await p.waitForTimeout(50);
    assert.equal(await p.evaluate(`getComputedStyle(document.getElementById('toast')).display`), 'none', 'tap dismisses');
    assert.deepEqual(errs, []);
  });
});

test('item 9: map after an app switch (hide, canvases dropped, resize while hidden, show) draws exactly like a fresh load', async () => {
  for (const [w, h] of [[412, 915], [360, 740]]) await withPage(w, h, async (p, errs) => {
    await p.waitForFunction(() => (window as any).__fci.spritesReady());
    await p.evaluate(() => { const s = (window as any).__fci.state; s.jobs.ext.techs = s.jobs.ext.out = 4; s.jobs.fa.techs = s.jobs.fa.out = 3; });
    const T = 1_765_000_000_000;
    const fresh = await p.evaluate((T: number) => { const f = (window as any).__fci; return { h: f.mapDebug.hash(f.state, T), info: f.mapRenderInfo() }; }, T);
    // the bug, reproduced: Android drops the offscreen canvases while we are in the background
    const broken = await p.evaluate((T: number) => { const f = (window as any).__fci; f.mapDebug.discard(); return f.mapDebug.hash(f.state, T); }, T);
    assert.notEqual(broken, fresh.h, 'harness reproduces the blank-ground / missing-van frame');
    // full cycle: hidden -> canvases dropped -> resized while hidden -> visible + pageshow + focus
    await p.evaluate(() => {
      const w = window as any; w.__hid = true;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => w.__hid });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (w.__hid ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
      w.__fci.mapDebug.discard();
    });
    await p.setViewportSize({ width: 200, height: 120 });
    await p.waitForTimeout(100);
    assert.equal(await p.evaluate(`window.__fci.mapRenderInfo().canvasW`), fresh.info.canvasW, 'no re-measure while hidden');
    await p.setViewportSize({ width: w, height: h });
    await p.evaluate(() => { const w = window as any; w.__hid = false; document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pageshow')); window.dispatchEvent(new Event('focus')); });
    await p.waitForTimeout(100);
    const after = await p.evaluate((T: number) => { const f = (window as any).__fci; return { h: f.mapDebug.hash(f.state, T), info: f.mapRenderInfo() }; }, T);
    assert.deepEqual(after.info, fresh.info, 'same size and scale as a fresh load');
    assert.equal(after.h, fresh.h, 'pixel-identical to a fresh load');
    // and if the browser drops them while we think we're visible, the once-a-second check repairs it
    await p.evaluate(() => (window as any).__fci.mapDebug.discard());
    await p.waitForTimeout(1500);
    assert.equal(await p.evaluate((T: number) => { const f = (window as any).__fci; return f.mapDebug.hash(f.state, T); }, T), fresh.h, 'self-repair without an event');
    assert.deepEqual(errs, []);
  });
});

test('Kelly: footer and title show the real version; a Mike grumble toasts and shakes', async () => {
  await withPage(412, 915, async (p, errs) => {
    assert.match(await p.textContent('#version'), new RegExp('v' + version.version.replace(/\./g, '\\.')));
    assert.match(await p.evaluate(`document.querySelector('#title .ver').textContent`), new RegExp(version.version.replace(/\./g, '\\.')));
    await p.evaluate(() => { const f = (window as any).__fci; while (f.toastInfo().queued) f.dismissToast(); f.debugGrumble(); });
    assert.match(await p.textContent('#toast'), /Mike/);
    assert.ok(await p.evaluate(`document.body.classList.contains('mike-shake') || matchMedia('(prefers-reduced-motion: reduce)').matches`));
    assert.deepEqual(errs, []);
  });
});

// v0.5.0.1 (Stephanie, screenshots-v05/02): a "New client" toast sat over the Inspect and Hire buttons of the top trade card.
// A fixed overlay cannot avoid buttons at every scroll position, so the toast must move to a button-free spot.
test('Kelly: a toast never covers a visible button, at 412x915 and 360x740, at every scroll position', async () => {
  for (const [w, h] of [[412, 915], [360, 740]]) await withPage(w, h, async (p, errs) => {
    await p.evaluate(() => { const f = (window as any).__fci; while (f.toastInfo().queued) f.dismissToast(); f.toast('⭐ New client: Strip Plaza! New work: Fire Alarm, Repairs'); });
    const sh = await p.evaluate(`document.documentElement.scrollHeight`);
    const bad: string[] = [];
    for (let y = 0; y + h <= sh; y += 97) {
      await p.evaluate((y: number) => window.scrollTo(0, y), y);
      await p.waitForTimeout(60);
      const hits = await p.evaluate(() => {
        const t = document.getElementById('toast')!; const tr = t.getBoundingClientRect(); const out: string[] = [];
        if (getComputedStyle(t).display === 'none') return ['toast vanished'];
        for (const e of document.querySelectorAll('button, [data-act]')) {
          if (t.contains(e)) continue;
          const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          const ix = Math.min(r.right, tr.right) - Math.max(r.left, tr.left), iy = Math.min(r.bottom, tr.bottom) - Math.max(r.top, tr.top);
          if (ix > 1 && iy > 1) out.push((e as HTMLElement).id || (e as HTMLElement).dataset.act + ':' + (e as HTMLElement).dataset.id);
        }
        if (tr.top < 0 || tr.bottom > innerHeight) out.push('toast off-screen');
        return out;
      });
      if (hits.length) bad.push(`${w}x${h} scrollY=${y}: ${hits.join(',')}`);
    }
    assert.deepEqual(bad, [], 'toast over buttons:\n' + bad.slice(0, 6).join('\n'));
    assert.deepEqual(errs, []);
  });
});
