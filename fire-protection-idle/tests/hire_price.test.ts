// v0.6.0 fixes (Stephanie, first option): a migrated ranked Extinguisher crew keeps its value (30 ranked -> 55 plain techs for income)
// but the next hire costs what it did before migration, i.e. priced off the old headcount of 30, not 55.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import * as S from '../src/logic/save.ts';

const MON = new Date(2026, 11, 7, 9).getTime();
const base = G.JOBS.find((j) => j.id === 'ext')!.hireBase, g = G.BALANCE.hireGrowth;
const v5RankedExt = (techs = 30, cred = 10, sen = 5, out = 26) => JSON.stringify({ v: 5, cash: 3.5e8, rep: 5e9, totalEarned: 4e10, lastSeen: MON, rng: 5, jobs: { ext: { unlocked: true, techs, out, cred, sen }, fa: { unlocked: true, techs: 15, out: 15, cred: 5, sen: 3 } }, upgrades: { manager: 1 }, clients: { corner: true, plaza: true }, tutorial: -1 });

// v0.6.0 final (small crews): the 55-tech value no longer becomes 55 heads. The crew is fitted to the cap (25
// extinguisher techs without vans) and the rest of its earning power is a crew bonus, so income is kept.
const plainIncome = (st: G.GameState, n: number) => { const c = structuredClone(st); c.jobs.ext.techs = n; c.jobs.ext.out = n; c.jobs.ext.mult = 1; return G.jobRate(c, 'ext'); };
test('v0.6.0 fixes: migrated ranked extinguisher crew: fitted to the cap, income keeps the 55-tech value, hire says crew full', () => {
  const raw = JSON.parse(v5RankedExt()); raw.jobs.ext.out = 30;
  const s = S.deserialize(JSON.stringify(raw), MON).state;
  assert.equal(s.jobs.ext.techs, G.crewCap(s, 'ext'));
  assert.ok(G.jobRate(s, 'ext') >= plainIncome(s, 55) * 0.999, 'income = 55 plain techs');
  assert.equal(G.hireCost(s, 'ext'), Infinity, 'crew full: no price, no NaN');
  assert.equal(15 + 10 * 2 + 5 * 4, 55);
});
test('v0.6.0 fixes: round trip through save keeps the fitted crew and its income', () => {
  const s = S.deserialize(v5RankedExt(), MON).state;
  const back = S.deserialize(S.serialize(s), MON);
  assert.ok(back.ok);
  assert.equal(back.state.jobs.ext.techs, s.jobs.ext.techs);
  assert.ok(Math.abs(G.jobRate(back.state, 'ext') - G.jobRate(s, 'ext')) <= G.jobRate(s, 'ext') * 1e-9);
});
test('v0.6.0 fixes: fresh save and crews under the cap are unaffected', () => {
  const f = G.newGame(MON, 3);
  assert.equal(G.hireCost(f, 'ext'), base);
  f.jobs.ext.techs = 20;
  assert.equal(G.hireCost(f, 'ext'), Math.ceil(base * Math.pow(g, 20)));
  const u = S.deserialize(v5RankedExt(20, 0, 0, 20), MON).state;
  assert.equal(u.jobs.ext.techs, 20); assert.equal(u.jobs.ext.mult || 1, 1); assert.equal(G.hireCost(u, 'ext'), Math.ceil(base * Math.pow(g, 20)));
});

test('v0.6.0 fixes: the hire button says crew full on a migrated ranked extinguisher save (file://, 412x915 and 360x740)', async () => {
  const { createRequire } = await import('node:module');
  const { pathToFileURL } = await import('node:url');
  const { execSync } = await import('node:child_process');
  let cr: any;
  try { cr = (await import('playwright-core')).chromium; } catch { const req = createRequire(import.meta.url); let pth = process.env.PLAYWRIGHT_CORE_PATH; if (!pth) pth = execSync('ls -d /usr/local/lib/pnpm/*/.pnpm/playwright-core@*/node_modules/playwright-core/index.js | tail -1').toString().trim(); cr = (await import(pathToFileURL(pth).href)).default?.chromium ?? (await import(pathToFileURL(pth).href)).chromium; }
  const HTML = new URL('../play/fire-chief-idle.html', import.meta.url).pathname;
  const fmt = (n: number) => n; void fmt;
  for (const [w, h] of [[412, 915], [360, 740]]) {
    const b = await cr.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
    try {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 });
      const p = await ctx.newPage(); const errs: string[] = [];
      p.on('pageerror', (e: any) => errs.push(String(e))); p.on('console', (m: any) => { if (m.type() === 'error') errs.push(m.text()); });
      await p.addInitScript((s: string) => { try { if (!localStorage.getItem('__seeded')) { localStorage.setItem('fireChiefIdle.save', s); localStorage.setItem('__seeded', '1'); } } catch {} }, v5RankedExt());
      await p.goto('file://' + HTML); await p.waitForTimeout(700);
      const r = await p.evaluate(`(() => { const f = window.__fci; const b = document.querySelector('[data-act="hire"][data-id="ext"]'); return { txt: b.innerText.replace(/\\n/g, ' '), cost: f.state.jobs.ext.techs, off: f.state.jobs.ext.hireOff, cash: f.state.cash, ranks: document.querySelector('#jobs .card[data-id="ext"] .ranks').innerText }; })()`) as any;
      // v0.6.0 final: fitted to the 25 cap; the button says the crew is full (never a NaN or unpayable price)
      // (the save's manager may buy a van right after loading, which makes room: then it shows a real price)
      assert.equal(r.cost, 25); assert.match(r.ranks.trim(), /^25\/(25|30) techs$/);
      assert.ok(/Crew full 25\/25/.test(r.txt) || (/ranks/ && /25\/30/.test(r.ranks) && /\$\d/.test(r.txt)), `${w}x${h}: hire button "${r.txt}" ${r.ranks}`);
      assert.ok(!/NaN|Infinity|e\+/.test(r.txt));
      assert.deepEqual(errs, []);
    } finally { await b.close(); }
  }
});
