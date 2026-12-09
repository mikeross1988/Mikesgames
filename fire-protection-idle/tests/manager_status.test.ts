import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import * as G from '../src/logic/game.ts';
import { serialize, deserialize } from '../src/logic/save.ts';
import { setCrew } from './helpers.ts';
import balance from '../src/data/balance.json' with { type: 'json' };

const T0 = 1_700_000_000_000;
const WAIT = (balance as any).estimator.waitSeconds ?? 90;

function blockedState(seed: number, managerLv: number, accLv: number, mid = false) {
  const s = G.newGame(T0, seed);
  s.upgrades.manager = managerLv;
  s.upgrades.accountant = accLv;
  if (mid) {
    G.addRep(s, G.clientRepNeeded('plaza'));
    s.jobs.ext.techs = 8;
    s.jobs.fa.techs = 8; // v0.5: one fire alarm crew (emergency-light checks + plaza quarterlies)
  } else {
    s.jobs.ext.techs = 3;
    s.jobs.fa.techs = 3;
  }
  s.jobs.ext.out = 0;
  if (s.jobs.fa) s.jobs.fa.out = 0;
  const costs: number[] = [];
  for (const j of G.JOBS) {
    const c = G.hireCost(s, j.id);
    if (Number.isFinite(c)) costs.push(c);
  }
  for (const u of G.UPGRADES) {
    if (u.kind !== 'speed' && u.kind !== 'value') continue;
    if (!G.upgradeAvailable(s, u.id)) continue;
    const c = G.upgradeCost(s, u.id);
    if (Number.isFinite(c)) costs.push(c);
  }
  const cost = Math.min(...costs);
  s.cash = cost * 1.5; // enough to pay, not enough for the 50% budget rule
  s.estClock = 0;
  s.managerWait = 0;
  return { s, cost, cash0: s.cash };
}

test('data: manager waitSeconds is in balance.json', () => {
  assert.equal((balance as any).estimator.waitSeconds, 90);
});

test('manager stall: cash does not stack with no purchase while something useful is affordable (fresh and mid-game, manager 1-5, accountant 0-3)', () => {
  const cases: string[] = [];
  for (const mid of [false, true]) {
    for (const lv of [1, 2, 3, 4, 5]) {
      for (const acc of [0, 1, 2, 3]) {
        const { s, cash0 } = blockedState(11, lv, acc, mid);
        assert.ok(G.JOBS.some((j) => G.hireCost(s, j.id) <= s.cash), 'a hire is affordable with cash on hand');
        assert.equal(G.estimatorStep(s), null, 'first tick still respects the budget');
        s.cash = cash0;
        s.managerWait = 0;
        G.simulate(s, WAIT / 2);
        assert.equal(s.cash, cash0, `should still be waiting at ${WAIT / 2}s mid=${mid} lv=${lv} acc=${acc}`);
        G.simulate(s, WAIT + 60);
        if (!(s.buyLog && s.buyLog.length > 0)) cases.push(`mid=${mid} manager=${lv} accountant=${acc} cash ${s.cash} vs ${cash0} log=${(s.buyLog||[]).length}`);
      }
    }
  }
  assert.deepEqual(cases, []);
});

test('manager status text for each state (v0.4: last buy + next target; reserve is a sub-note)', () => {
  const s = G.newGame(T0, 1);
  assert.equal(G.managerStatus(s), 'Not hired yet');

  s.upgrades.manager = 1;
  s.cash = 1000;
  s.estClock = 48;
  assert.match(G.managerStatus(s), /^Last: nothing yet · Next: .+\(\$.+\) in 12s$/);

  s.estClock = 0;
  s.jobs.ext.techs = 3;
  s.jobs.ext.out = 0;
  s.jobs.fa.techs = 3;
  s.cash = 0;
  assert.match(G.managerStatus(s), /Next: .+\(\$.+\) saving/);

  setCrew(s, 'ext', 20);
  s.upgrades.accountant = 1;
  s.cash = 1e6;
  assert.match(G.managerNote(s), /^Keeping \$.+ reserve \(Accountant\)$/);
  G.estimatorStep(s);
  assert.match(G.managerStatus(s), /^Last: .+ · Next: /);

  for (const j of G.JOBS) { s.jobs[j.id].techs = G.BALANCE.maxTechsPerJob; s.jobs[j.id].sen = G.BALANCE.maxTechsPerJob; s.jobs[j.id].out = 0; } // v0.5: all senior = nothing to train
  for (const u of G.UPGRADES) s.upgrades[u.id] = u.maxLevel;
  s.cash = 1e12;
  assert.equal(G.managerStatus(s), 'Nothing left to buy');
});

test('buy log is capped at 10; old v3 saves still load', () => {
  const s = G.newGame(T0, 2);
  s.upgrades.manager = 5;
  s.cash = 1e7;
  setCrew(s, 'ext', 4);
  for (let i = 0; i < 16; i++) G.estimatorStep(s);
  assert.ok(s.buyLog.length <= 10, 'log cap ' + s.buyLog.length);
  assert.equal(s.buyLog.length, 10);
  const raw = JSON.parse(serialize(s));
  assert.equal(raw.v, 5); // v0.5 save version (trades)
  assert.equal(raw.buyLog.length, 10);
  const l = deserialize(serialize(s), T0);
  assert.equal(l.ok, true);
  assert.equal(l.state.buyLog.length, 10);
  assert.equal(l.state.buyLog[0].text, s.buyLog[0].text);

  const v3 = JSON.stringify({
    v: 3, cash: 4242, rep: 100, totalEarned: 9000, lastSeen: T0, rng: 4,
    jobs: { extinguisher: { unlocked: true, techs: 5, out: 4 } },
    upgrades: { manager: 1 }, clients: { corner: true }, estClock: 0, rushIn: 20,
  });
  const old = deserialize(v3, T0);
  assert.equal(old.ok, true);
  assert.equal(old.state.cash, 4242);
  assert.equal(old.state.upgrades.manager, 1);
  assert.deepEqual(old.state.buyLog, []);
  assert.equal(old.state.managerWait, 0);
});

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

test('manager status, toast on buy, and Recent buys list fit at 412x915 and 915x412', async () => {
  assert.ok(existsSync(HTML), 'build first: ' + HTML);
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  const problems: string[] = [];
  try {
    for (const [name, w, h] of [['412x915 portrait', 412, 915], ['915x412 landscape', 915, 412]] as [string, number, number][]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      const errs: string[] = [];
      p.on('pageerror', (e) => errs.push(String(e)));
      await p.goto('file://' + HTML);
      const notHired = await p.evaluate(() => (document.getElementById('mgr-status') as HTMLElement)?.innerText || '');
      if (notHired.trim() !== 'Not hired yet') problems.push(`[${name}] expected Not hired yet, got ${JSON.stringify(notHired)}`);
      await p.evaluate(() => (window as any).__fci.debugManagerBuy());
      await p.waitForTimeout(100);
      const toast = await p.evaluate(() => (document.getElementById('toast') as HTMLElement)?.innerText || '');
      if (!/Service manager bought:/i.test(toast)) problems.push(`[${name}] toast missing: ${toast}`);
      await p.evaluate(() => (window as any).__fci.debugShowBuyLog());
      await p.waitForTimeout(150);
      await p.evaluate(() => document.getElementById('buy-log')!.scrollIntoView({ block: 'nearest' }));
      const info = await p.evaluate(({ vw, vh }) => {
        const status = (document.getElementById('mgr-status') as HTMLElement)?.innerText || '';
        const log = document.getElementById('buy-log')!;
        const toggle = document.getElementById('buy-log-toggle') as HTMLButtonElement;
        const r = log.getBoundingClientRect();
        const tr = toggle.getBoundingClientRect();
        const sr = document.getElementById('mgr-status')!.getBoundingClientRect();
        const clip = [...log.querySelectorAll('li, button, .mgr-status, #mgr-status')].some((e) => (e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 1);
        const off = (el: DOMRect) => el.left < -1 || el.right > vw + 1;
        const n = log.querySelectorAll('li').length;
        const open = getComputedStyle(log).display !== 'none';
        return { status, n, open, clip, offLog: off(r), offToggle: off(tr), offStatus: off(sr), tw: tr.width, th: tr.height, bottom: r.bottom, text: log.innerText };
      }, { vw: w, vh: h });
      if (info.n !== 10) problems.push(`[${name}] buy list should be 10, got ${info.n}`);
      if (!info.open) problems.push(`[${name}] Recent buys not open`);
      if (info.clip) problems.push(`[${name}] text clipped`);
      if (info.offLog || info.offToggle || info.offStatus) problems.push(`[${name}] status or list off screen horizontally`);
      if (info.th < 40 || info.tw < 40) problems.push(`[${name}] Recent buys tap target ${Math.round(info.tw)}x${Math.round(info.th)}`);
      if (!/\$[0-9]/.test(info.text)) problems.push(`[${name}] list empty-looking: ${info.text.slice(0, 80)}`);
      for (const e of errs) problems.push(`[${name}] page error: ${e}`);
      await ctx.close();
    }
  } finally { await b.close(); }
  assert.deepEqual(problems, []);
});

test('live tick toasts a manager buy; offline catch-up does not (welcome-back only)', async () => {
  assert.ok(existsSync(HTML), 'build first: ' + HTML);
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  try {
    const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    const errs: string[] = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto('file://' + HTML);
    await p.waitForTimeout(150);

    await p.evaluate(() => {
      const w = window as any;
      w.__toastLog = [];
      const el = document.getElementById('toast') as HTMLElement;
      const orig = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent')!;
      Object.defineProperty(el, 'textContent', {
        configurable: true,
        get() { return orig.get!.call(this); },
        set(v) { w.__toastLog.push(String(v ?? '')); orig.set!.call(this, v); },
      });
    });

    // Live tick: manager is due to buy on the next ~1s catch-up.
    await p.evaluate(() => {
      const s = (window as any).__fci.state;
      s.upgrades.manager = 2;
      s.upgrades.accountant = 0;
      s.jobs.ext.unlocked = true;
      s.jobs.ext.techs = 3;
      s.jobs.ext.out = 3;
      s.rep = 0;
      s.cash = 5000;
      s.estClock = 29; // lv 2 interval is 30s
      s.managerWait = 0;
      s.buyLog = [];
      s.lastSeen = Date.now() - 1000;
      // v0.5: toasts are queued with a minimum read time; clear the queue through the tap-to-dismiss path
      for (let i = 0; i < 10 && (window as any).__fci.toastInfo().queued; i++) (window as any).__fci.dismissToast();
      (window as any).__toastLog = [];
    });
    await p.waitForTimeout(350);
    const live = await p.evaluate(() => {
      const t = document.getElementById('toast') as HTMLElement;
      const modal = document.getElementById('modal') as HTMLElement;
      const s = (window as any).__fci.state;
      return {
        toast: t.innerText || '',
        display: getComputedStyle(t).display,
        log: (window as any).__toastLog as string[],
        buy: s.buyLog[0] || null,
        modal: getComputedStyle(modal).display,
      };
    });
    assert.ok(live.buy, `live tick should buy, got ${JSON.stringify(live)}`);
    assert.match(live.toast, /Service manager bought:/i, `live toast text: ${JSON.stringify(live.toast)} log=${JSON.stringify(live.log)}`);
    assert.ok(live.display !== 'none', 'live toast should be visible');
    assert.ok(live.buy.text && live.toast.includes(live.buy.text), `toast should name the buy: toast=${JSON.stringify(live.toast)} buy=${JSON.stringify(live.buy)}`);
    assert.equal(live.modal, 'none', 'a 1s tick must not open welcome-back');

    // Offline catch-up: buys go on the welcome-back screen, not a toast burst.
    await p.evaluate(() => {
      const s = (window as any).__fci.state;
      s.upgrades.manager = 2;
      s.upgrades.accountant = 1;
      s.jobs.ext.unlocked = true;
      s.jobs.ext.techs = 8;
      s.jobs.ext.out = 7;
      s.jobs.fa.unlocked = true;
      s.jobs.fa.techs = 3;
      s.jobs.fa.out = 3;
      s.clients.corner = true;
      s.clients.plaza = true;
      s.rep = 1e12; // already past unlocks so announceUnlocks will not toast
      s.cash = 25000;
      s.estClock = 0;
      s.managerWait = 0;
      s.buyLog = [];
      // v0.5: toasts are queued with a minimum read time; clear the queue through the tap-to-dismiss path
      for (let i = 0; i < 10 && (window as any).__fci.toastInfo().queued; i++) (window as any).__fci.dismissToast();
      (window as any).__toastLog = [];
      s.lastSeen = Date.now() - 2 * 3600 * 1000;
    });
    await p.waitForTimeout(350);
    const off = await p.evaluate(() => {
      const t = document.getElementById('toast') as HTMLElement;
      const modal = document.getElementById('modal') as HTMLElement;
      const s = (window as any).__fci.state;
      return {
        toast: t.innerText || '',
        display: getComputedStyle(t).display,
        log: (window as any).__toastLog as string[],
        toastNodes: document.querySelectorAll('#toast, .toast').length,
        modal: getComputedStyle(modal).display,
        body: document.getElementById('modal-body')?.innerText || '',
        buys: s.buyLog.length,
      };
    });
    assert.ok(off.buys > 0, `offline should buy, got ${JSON.stringify(off)}`);
    assert.notEqual(off.modal, 'none', 'offline catch-up should open welcome-back');
    assert.match(off.body, /Away /);
    assert.match(off.body, /Manager hired|best return/);
    const mgrToasts = off.log.filter((x) => /Service manager bought:/i.test(x));
    assert.equal(mgrToasts.length, 0, `offline must not toast manager buys (welcome-back only); log=${JSON.stringify(off.log)} toast=${JSON.stringify(off.toast)}`);
    assert.equal(off.toastNodes, 1, 'must not stack toast nodes');
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});
