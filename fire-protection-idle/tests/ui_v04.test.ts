// v0.4 browser checks: new panels, header buttons, ⓘ buttons, tutorial covers every button, tap flood, title/menu/bubble.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import lines from '../src/data/lines.json' with { type: 'json' };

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
const SIZES: [number, number][] = [[390, 844], [412, 915], [915, 412], [360, 740]];

// Checks every visible button inside `root` is big enough and on screen horizontally.
const CHECK = `((root, minH) => {
  const out = []; const vw = innerWidth;
  for (const e of document.querySelectorAll(root + ' button')) {
    if (e.offsetParent === null) continue;
    const r = e.getBoundingClientRect();
    const label = (e.getAttribute('aria-label') || e.innerText || e.id).trim().slice(0, 30);
    if (r.height < minH || r.width < minH) out.push('small "' + label + '" ' + Math.round(r.width) + 'x' + Math.round(r.height));
    if (r.left < -1 || r.right > vw + 1) out.push('off screen "' + label + '"');
  }
  if (document.documentElement.scrollWidth > vw + 1) out.push('sideways scroll');
  return out;
})`;

test('v0.4: header Speed + Menu buttons are >=44px; every ⓘ is >=40px; new panels (GC offer, Kyle, Mike choice) fit', async () => {
  const problems: string[] = [];
  for (const [w, h] of SIZES) await withPage(w, h, async (p, errs) => {
    const tag = `[${w}x${h}]`;
    for (const x of await p.evaluate(`${CHECK}('header', 44)`)) if (!/costs/.test(x)) problems.push(tag + ' header ' + x);
    for (const x of await p.evaluate(`${CHECK}('main', 40)`)) problems.push(tag + ' main ' + x);
    const infos = await p.evaluate(`document.querySelectorAll('.info-btn').length`);
    if (infos < 8) problems.push(tag + ' only ' + infos + ' ⓘ buttons');
    await p.evaluate(() => { const f = (window as any).__fci; f.debugShowGC(); f.debugShowKyle(); f.debugShowMike(true); });
    await p.waitForTimeout(150);
    for (const id of ['gc', 'kyle', 'mike-call']) {
      const r = await p.evaluate((id: string) => { const e = document.getElementById(id)!; const q = e.getBoundingClientRect(); return { vis: e.offsetParent !== null && q.height > 8, sw: e.scrollWidth, cw: e.clientWidth }; }, id);
      if (!r.vis) problems.push(`${tag} #${id} not shown`);
      if (r.sw > r.cw + 1) problems.push(`${tag} #${id} clipped sideways`);
    }
    const acts = await p.evaluate(`[...document.querySelectorAll('#gc button, #kyle button, #mike-call button')].filter(e => e.offsetParent).map(e => e.dataset.act).join(',')`);
    for (const a of ['gc-accept', 'gc-decline', 'kyle-find', 'kyle-fire', 'mike-talk', 'mike-send']) if (!acts.includes(a)) problems.push(`${tag} ${a} button missing`);
    for (const x of await p.evaluate(`${CHECK}('main', 40)`)) problems.push(tag + ' panels ' + x);
    if (errs.length) problems.push(tag + ' errors: ' + errs.join(' | '));
  });
  assert.deepEqual(problems, []);
});

test('v0.4: the first-time tutorial explains every button on the screen (each button sits inside a step target)', async () => {
  await withPage(412, 915, async (p, errs) => {
    await p.evaluate(() => { const f = (window as any).__fci; f.debugLateGame(); f.debugShowGC(); f.debugShowKyle(); f.debugShowMike(true); f.debugShowRush(); });
    await p.waitForTimeout(150);
    const sels = (lines as any).tutorial.map((s: any) => s.sel);
    const missing = await p.evaluate((sels: string[]) => {
      const out: string[] = [];
      for (const e of document.querySelectorAll('header button, main button, footer button')) {
        if (!sels.some((s) => e.matches(s) || e.closest(s))) out.push((e.id || (e as HTMLElement).dataset.act || (e as HTMLElement).innerText).slice(0, 30));
      }
      return [...new Set(out)];
    }, sels);
    assert.deepEqual(missing, [], 'buttons with no tutorial step');
    // Walk the tutorial start to finish through the real buttons.
    await p.evaluate(() => (window as any).__fci.startTutorial());
    let steps = 0;
    for (; steps < 40; steps++) {
      const shown = await p.evaluate(`document.getElementById('tut').classList.contains('show')`);
      if (!shown) break;
      const box = await p.evaluate(`(() => { const r = document.querySelector('#tut .tbox').getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top >= 0 && r.right <= innerWidth + 1; })()`);
      assert.ok(box, 'tutorial box on screen at step ' + steps);
      await p.tap('#tut-next');
    }
    assert.equal(steps, (lines as any).tutorial.length);
    assert.equal(await p.evaluate(`window.__fci.state.tutorial`), -1);
    assert.deepEqual(errs, []);
  });
});

test('v0.4: tap flood (300 fast taps) keeps floating text merged (<=6 on screen), no freeze, cash adds up', async () => {
  await withPage(412, 915, async (p, errs) => {
    const t0 = Date.now();
    const r = await p.evaluate(async () => {
      const b = document.querySelector('[data-act="tap"][data-id="ext"]') as HTMLButtonElement;
      const before = (window as any).__fci.state.cash;
      let maxF = 0;
      for (let i = 0; i < 300; i++) { b.click(); maxF = Math.max(maxF, (window as any).__fci.floatCount()); }
      await new Promise((r) => requestAnimationFrame(() => r(0)));
      return { maxF, gained: (window as any).__fci.state.cash - before, dom: document.querySelectorAll('#floats > *').length };
    });
    assert.ok(Date.now() - t0 < 4000, 'tap flood took too long');
    assert.ok(r.maxF <= 6, 'floats ' + r.maxF);
    assert.ok(r.dom <= 6, 'float nodes ' + r.dom);
    assert.ok(r.gained > 0);
    const txt = await p.evaluate(`document.getElementById('floats').innerText`);
    assert.match(txt, /×\d+/, 'merged float shows a count');
    assert.deepEqual(errs, []);
  });
});

test('v0.4: long rush title clamps to 2 lines; title screen, menu sheet, info card, first-buy bubble all fit on screen', async () => {
  for (const [w, h] of SIZES) await withPage(w, h, async (p, errs) => {
    const tag = `[${w}x${h}]`;
    await p.evaluate(() => (window as any).__fci.debugShowRush('Sprinkler head knocked off by a forklift driver who swears it was already like that when he got there this morning honest'));
    const rush = await p.evaluate(`(() => { const e = document.getElementById('rush-text'); const lh = parseFloat(getComputedStyle(e).lineHeight) || 18; return e.getBoundingClientRect().height <= lh * 2 + 2; })()`);
    assert.ok(rush, tag + ' rush text more than 2 lines');
    const onScreen = (id: string) => p.evaluate((id: string) => { const e = document.getElementById(id)!; const r = e.getBoundingClientRect(); return e.offsetParent !== null || getComputedStyle(e).position === 'fixed' ? (r.width > 0 && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1) : false; }, id);
    await p.evaluate(() => (window as any).__fci.showTitle());
    assert.ok(await onScreen('title-go'), tag + ' title button');
    assert.ok(await onScreen('title-howto'), tag + ' v0.5 "Watch how to play" button');
    await p.tap('#title-go');
    await p.evaluate(() => (window as any).__fci.openMenu());
    assert.ok(await onScreen('sheet-btns'), tag + ' menu');
    const labels = await p.evaluate(`document.getElementById('sheet-btns').innerText`);
    for (const l of ['Achievements', 'Stats', 'How to play', 'Credits', 'Reset']) assert.match(labels, new RegExp(l), tag + ' menu ' + l);
    await p.tap('#sheet-btns button:first-child');
    assert.match(await p.evaluate(`document.getElementById('sheet-title').innerText`), /Achievements/);
    assert.ok(await onScreen('sheet-close'), tag + ' long achievements list must keep Close on screen (list scrolls)');
    await p.evaluate(() => (window as any).__fci.info('manager'));
    assert.ok(await onScreen('sheet-body'), tag + ' info card');
    await p.evaluate(`document.getElementById('sheet').click()`);
    await p.evaluate(() => (window as any).__fci.debugBubble('pickup'));
    assert.ok(await onScreen('bubble'), tag + ' bubble');
    assert.deepEqual(errs, [], tag);
  });
});

test('v0.5: speed button cycles 1x→2x→5x→10x→1x and the menu Reset needs two taps', async () => {
  await withPage(412, 915, async (p, errs) => {
    const sp = [];
    for (let i = 0; i < 4; i++) { await p.tap('#speed'); sp.push(await p.evaluate(`window.__fci.state.speed`)); }
    assert.deepEqual(sp, [2, 5, 10, 1]);
    assert.match(await p.textContent('#speed'), /1x/);
    await p.evaluate(() => (window as any).__fci.debugGiveCash(5000));
    await p.tap('#menu-btn');
    await p.tap('#menu-reset');
    assert.ok(await p.evaluate(`window.__fci.state.cash`) >= 5000, 'one tap must not reset');
    await p.tap('#menu-reset');
    assert.ok(await p.evaluate(`window.__fci.state.cash`) < 100, 'two taps reset');
    assert.deepEqual(errs, []);
  });
});

test('v0.5 (item 8): first launch asks "Watch how to play" or "Just start"; Skip ends it for good; replay stays in the menu', async () => {
  await withPage(390, 844, async (p, errs) => {
    // "Just start": no tutorial, and it stays off
    await p.evaluate(() => (window as any).__fci.showTitle());
    assert.ok(await p.evaluate(`getComputedStyle(document.getElementById('title-howto')).display !== 'none'`), 'new player gets the choice');
    await p.tap('#title-go');
    assert.ok(!(await p.evaluate(`document.getElementById('tut').classList.contains('show')`)), 'Just start = no tutorial');
    assert.equal(await p.evaluate(`window.__fci.state.tutorial`), -1);
  });
  await withPage(390, 844, async (p, errs) => {
    await p.evaluate(() => (window as any).__fci.showTitle());
    await p.tap('#title-howto');
    assert.ok(await p.evaluate(`document.getElementById('tut').classList.contains('show')`), 'tutorial after "Watch how to play"');
    await p.tap('#tut-skip');
    assert.equal(await p.evaluate(`window.__fci.state.tutorial`), -1);
    await p.evaluate(() => (window as any).__fci.saveNow());
    await p.reload();
    await p.evaluate(() => (window as any).__fci.showTitle());
    assert.ok(await p.evaluate(`getComputedStyle(document.getElementById('title-howto')).display !== 'none'`), 'v0.6: returning players still get the choice');
    assert.equal(await p.evaluate(`document.getElementById('title-go').textContent`), 'Continue');
    assert.match(await p.evaluate(`document.getElementById('title-howto').textContent`), /How to play/);
    assert.ok(!/Tap to continue/.test(await p.evaluate(`document.getElementById('title').innerText`)));
    await p.tap('#title-howto');
    assert.ok(await p.evaluate(`document.getElementById('tut').classList.contains('show')`), 'returning player can watch how to play again');
    await p.tap('#tut-skip');
    await p.evaluate(() => (window as any).__fci.showTitle());
    await p.tap('#title-go');
    assert.ok(!(await p.evaluate(`document.getElementById('tut').classList.contains('show')`)), 'no tutorial once skipped');
    await p.evaluate(() => (window as any).__fci.openMenu());
    assert.match(await p.evaluate(`document.getElementById('sheet-btns').innerText`), /How to play/);
    assert.deepEqual(errs, []);
  });
});

test('v0.4.0.1: the tutorial bubble never sits on top of the thing it points at (every step, both screens)', async () => {
  for (const [w, h] of [[412, 915], [915, 412]]) {
    await withPage(w, h, async (p) => {
      await p.evaluate(() => (window as any).__fci.startTutorial());
      const n = (lines as any).tutorial.length;
      const bad: string[] = [];
      for (let i = 0; i < n; i++) {
        await p.waitForTimeout(40);
        const r = await p.evaluate(() => {
          const hl = document.querySelector('.tut-hl') as HTMLElement | null;
          const box = (document.querySelector('#tut .tbox') as HTMLElement).getBoundingClientRect();
          const t = hl ? hl.getBoundingClientRect() : null;
          if (!t) return { title: document.getElementById('tut-title')!.innerText, missing: true, cover: 0, onscreen: false };
          const ix = Math.max(0, Math.min(t.right, box.right) - Math.max(t.left, box.left)), iy = Math.max(0, Math.min(t.bottom, box.bottom) - Math.max(t.top, box.top));
          // tall targets (a whole card list on a landscape phone) only need their visible part to be uncovered
          const visH = Math.max(0, Math.min(t.bottom, innerHeight) - Math.max(t.top, 0)), visArea = t.width * visH;
          const iyv = Math.max(0, Math.min(t.bottom, box.bottom, innerHeight) - Math.max(t.top, box.top, 0));
          const fits = t.height <= innerHeight - box.height - 8; // a list taller than the room above the bubble must be partly covered
          const cover = visArea && fits ? (ix * iyv) / visArea : 0;
          return { title: document.getElementById('tut-title')!.innerText, missing: false, cover, onscreen: visH >= Math.min(t.height, 20) - 1 };
        });
        if (r.missing || r.cover > 0.2 || !r.onscreen) bad.push(`${w}x${h} step ${i + 1} "${r.title}": missing=${r.missing} covered=${Math.round(r.cover * 100)}% onscreen=${r.onscreen}`);
        await p.click('#tut-next');
      }
      assert.deepEqual(bad, []);
    });
  }
});
