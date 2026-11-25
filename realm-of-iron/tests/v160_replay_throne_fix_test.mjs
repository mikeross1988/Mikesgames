// 1.6.0 fixes: replay keeps sprite sheets (P1), Continue hidden during replay (P2),
// Marshal Rhea's throne-room line fits at 393x851 (P2). Usage: node test.mjs [html] [shotDir] [tag]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'url';
import { mkdirSync } from 'fs';
const url = pathToFileURL(process.argv[2] || '/workspace/medieval-game/src/realm-of-iron.src.html').href;
const SHOT = process.argv[3] || '/workspace/kelly/evidence';
const TAG = process.argv[4] || 'after';
mkdirSync(SHOT, { recursive: true });
const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
function check(c, m) { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) errors.push(m); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'], headless: true });
const ctx = await browser.newContext({ viewport: { width: 393, height: 851 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('realm-of-iron-no-install-prompt', '1'); });
await page.goto(url + '?dev=1');
await page.waitForFunction(() => window.__game);
await sleep(1500);
const G = (fn, a) => page.evaluate(fn, a);
const ids = () => G(() => window.__game.uiButtons().map(b => b.id));
const btn = id => G(id => window.__game.uiButtons().find(b => b.id === id) || null, id);
await G(() => { window.__game.start({ difficulty: 'normal', slot: 1 }); try { window.__game.skipTutorial(); } catch (e) {} try { window.__game.setMuted(true); } catch (e) {} });
await sleep(300);

// ---- Throne room (Marshal Rhea text) ----
await G(() => window.__game.openThrone());
await sleep(300);
await page.screenshot({ path: `${SHOT}/throne-393-${TAG}.png` });
// Measure the advisor lines as drawn: hook fillText during one frame.
const throneText = await G(async () => {
  const calls = [];
  const P = CanvasRenderingContext2D.prototype, orig = P.fillText;
  P.fillText = function (txt, x, y) {
    const tr = this.getTransform();
    calls.push({ txt: String(txt), x0: tr.a * x + tr.e, x1: tr.a * (x + this.measureText(txt).width) + tr.e, cw: this.canvas.width });
    return orig.apply(this, arguments);
  };
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  P.fillText = orig;
  return calls;
});
const rheaWords = ['Veterans', 'lists', 'sieges.'];
const rhea = throneText.filter(c => rheaWords.some(w => c.txt.includes(w)));
const joined = rhea.map(c => c.txt).join(' ');
check(rheaWords.every(w => joined.includes(w)), 'Marshal Rhea line fully drawn: ' + JSON.stringify(rhea.map(c => c.txt)));
check(rhea.length > 0 && rhea.every(c => c.x0 >= 0 && c.x1 <= c.cw - 4), 'Rhea text stays inside the screen: ' + JSON.stringify(rhea.map(c => [Math.round(c.x0), Math.round(c.x1), c.cw])));
const advAll = throneText.filter(c => /Aldwyn|Rhea|Eva|Io\b|ledgers|tiers|fog|stir|Faith/.test(c.txt));
check(advAll.every(c => c.x1 <= c.cw - 4), 'all advisor text on screen: ' + advAll.filter(c => c.x1 > c.cw - 4).map(c => c.txt).join(' | '));
await G(() => window.__game.handleBtn('throne-close'));

// ---- Field battle -> result -> replay ----
await G(() => { window.__game.skipToIntermission && window.__game.skipToIntermission(); window.__game.setTroops && window.__game.setTroops({ swordsman: 8, archer: 4, knight: 3 }); });
await sleep(800);
const opened = await G(() => { const o = window.__game.attack('greenvale'); const fb = window.__game.fieldBattle(); return { o, phase: fb && fb.phase }; });
check(opened.phase === 'deploy', 'field battle opened: ' + JSON.stringify(opened));
await G(() => { window.__game.fieldAutoPlace(); window.__game.fieldFight(); window.__game.fieldOrders && window.__game.fieldOrders('charge'); });
const live = await G(() => window.__game.fieldBattle().soldiers.filter(s => s.type !== 'hero').map(s => s.sheet));
check(live.length > 0 && live.every(Boolean), `live fight soldiers have sheets (${live.length})`);
await G(() => { for (let i = 0; i < 120; i++) { const r = window.__game.fieldStep(1); if (r && r.phase === 'result') break; } });
await sleep(300);
const resIds = await ids();
check(resIds.includes('field-confirm'), 'result screen shows Continue');
await G(() => window.__game.startReplay());
await G(() => window.__game.setReplaySpeed(1));
const rs = await G(() => window.__game.replayState());
await sleep(Math.min(2500, (rs.end || 4) * 500));
const rep = await G(() => { const fb = window.__game.fieldBattle(); return { phase: fb.phase, soldiers: fb.soldiers.map(s => ({ type: s.type, sheet: s.sheet })) }; });
const nonHero = rep.soldiers.filter(s => s.type !== 'hero');
check(rep.phase === 'replay' && nonHero.length > 0, `replay running with ${nonHero.length} non-hero units`);
check(nonHero.every(s => !!s.sheet), 'every replayed non-hero unit keeps its sprite sheet: missing=' + JSON.stringify(nonHero.filter(s => !s.sheet).slice(0, 5)));
await page.screenshot({ path: `${SHOT}/replay-1x-mid-393-${TAG}.png` });
const repIds = await ids();
check(!repIds.includes('field-confirm'), 'Continue hidden during replay: ' + JSON.stringify(repIds));
check(['replay-1x', 'replay-2x', 'replay-4x', 'replay-back'].every(i => repIds.includes(i)), 'replay 1x/2x/4x/Back present');
const ctl = await G(() => window.__game.uiButtons().filter(b => /^replay-|^field-confirm$/.test(b.id)));
const overl = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const conf = ctl.find(b => b.id === 'field-confirm');
check(!conf || !ctl.some(b => b.id !== 'field-confirm' && overl(b, conf)), 'nothing covers the replay controls');
for (const sp of [2, 4]) { await G(n => window.__game.handleBtn('replay-' + n + 'x'), sp); await sleep(400); }
await page.screenshot({ path: `${SHOT}/replay-4x-393-${TAG}.png` });
await G(() => window.__game.handleBtn('replay-back'));
await sleep(300);
const backIds = await ids();
const backPhase = await G(() => (window.__game.fieldBattle() || {}).phase);
check(backPhase === 'result' && backIds.includes('field-confirm'), 'Back returns to the result screen with Continue: ' + backPhase);
console.log(errors.length ? 'FAILED ' + errors.length : 'ALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
