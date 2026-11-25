// Enemy ids are unique finite integers after the night-raid/bestiary spawnEnemy wrappers,
// and homing tower shots (arrows/fire) can find and hit their target again.
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'url';
const url = pathToFileURL(process.argv[2] || '/workspace/medieval-game/src/realm-of-iron.src.html').href;
const SHOT = process.argv[3] || null, TAG = process.argv[4] || 'after';
const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
function check(c, m) { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) errors.push(m); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'], headless: true });
const ctx = await browser.newContext({ viewport: { width: 393, height: 851 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('realm-of-iron-no-install-prompt', '1'); });
await page.goto(url); await page.waitForFunction(() => window.__game && document.readyState === 'complete'); await sleep(500);
const G = (fn, a) => page.evaluate(fn, a);
await G(() => { const g = window.__game; g.start({ difficulty: 'normal', slot: 1 }); try { g.skipTutorial(); } catch (e) {} try { g.setMuted(true); } catch (e) {} g.tab('defence'); g.setSpeed(4); g.setGold(99999); g.setWood && g.setWood(9999); });
const placed = await G(() => [0, 1, 2, 3].map(i => window.__game.placeTower(i, i % 2 ? 'mage' : 'archer')));
check(placed.filter(Boolean).length >= 2, 'archer/mage towers placed by the path: ' + JSON.stringify(placed));
await G(() => { for (let i = 0; i < 6; i++) window.__game.spawnEnemy('peasant', 1); window.__game.spawnEnemy('gorefang', 1); });
const ids0 = await G(() => (window.__game.serialize().liveWave || { enemies: [] }).enemies.map(e => e.id === undefined ? 'missing(NaN)' : e.id));
const finite = ids0.filter(x => typeof x === 'number' && Number.isInteger(x));
check(ids0.length >= 7 && finite.length === ids0.length, 'every enemy has an integer id: ' + JSON.stringify(ids0));
check(new Set(finite).size === finite.length, 'enemy ids are unique');
const boss0 = await G(() => { const e = (window.__game.serialize().liveWave || { enemies: [] }).enemies.find(x => x.type === 'gorefang'); return e && e.hp; });
await sleep(5000);
if (SHOT) await page.screenshot({ path: `${SHOT}/enemy-ids-towers-393-${TAG}.png` });
const boss1 = await G(() => { const e = (window.__game.serialize().liveWave || { enemies: [] }).enemies.find(x => x.type === 'gorefang'); return e ? e.hp : 0; });
const bossX = await G(() => { const e = (window.__game.serialize().liveWave || { enemies: [] }).enemies.find(x => x.type === 'gorefang'); return e ? [Math.round(e.x), Math.round(e.y), e.wp] : null; });
check(boss1 < boss0, `towers damage Gorefang (${boss0} -> ${boss1}, at ${JSON.stringify(bossX)})`);
// more spawns later still get fresh unique ids
await G(() => { for (let i = 0; i < 3; i++) window.__game.spawnEnemy('goblin', 1); });
const ids1 = await G(() => (window.__game.serialize().liveWave || { enemies: [] }).enemies.map(e => e.id));
check(ids1.every(x => Number.isInteger(x)) && new Set(ids1).size === ids1.length, 'later spawns keep ids unique: ' + JSON.stringify(ids1));
console.log(errors.length ? 'FAILED ' + errors.length : 'ALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
